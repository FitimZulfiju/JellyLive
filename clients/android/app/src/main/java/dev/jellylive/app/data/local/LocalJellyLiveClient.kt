package dev.jellylive.app.data.local

import android.content.Context
import dev.jellylive.app.data.ChannelDto
import dev.jellylive.app.data.DiagnosticDto
import dev.jellylive.app.data.EpgEntryDto
import dev.jellylive.app.data.JellyLiveApiClient
import dev.jellylive.app.data.PlaybackTarget
import dev.jellylive.app.data.RawCategoriesResponse
import dev.jellylive.app.data.RawItemDto
import dev.jellylive.app.data.SeriesInfoDto
import dev.jellylive.app.data.ServerInfo
import dev.jellylive.app.data.SourceDetectResult
import dev.jellylive.app.data.SourceDto
import dev.jellylive.app.data.SourceSaveRequest
import dev.jellylive.app.data.SourceTestResult
import dev.jellylive.app.data.VodItemDto
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit

class LocalJellyLiveClient(context: Context) : JellyLiveApiClient("http://local.device") {
    private val store = LocalSourceStore(context.applicationContext)
    private val http = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .followRedirects(true)
        .build()

    private val m3u = LocalM3uClient(http)
    private val xtream = LocalXtreamClient(http)
    private val stalker = LocalStalkerClient(http)
    private val m3uCatalogCache = ConcurrentHashMap<String, LocalM3uCatalog>()

    override suspend fun getInfo(): ServerInfo = ServerInfo(
        service = "JellyLive On-Device",
        apiVersion = "1.0",
        version = "built-in",
        supportsDiagnostics = true,
        supportsDuration = false,
        supportsStalkerSeries = true,
    )

    override suspend fun getSources(): List<SourceDto> = withContext(Dispatchers.IO) {
        store.getSources().filter { it.enabled }.map { s ->
            SourceDto(
                id = s.id,
                name = s.name,
                type = s.typeName,
                enabled = s.enabled,
                supportsVod = s.type == 1 || s.type == 2,
                supportsSeries = s.type == 1 || s.type == 2,
            )
        }
    }

    override suspend fun getLiveChannels(sourceId: String): List<ChannelDto> = withContext(Dispatchers.IO) {
        val source = requireSource(sourceId)
        val raw = when (source.type) {
            1 -> xtream.getLiveChannels(source)
            2 -> stalker.getLiveChannels(source)
            else -> getM3uCatalog(source).channels.map { it.dto }
        }
        raw.filter { it.categoryId !in source.disabledCategoryIds && it.id !in source.disabledItemIds }
    }

    override suspend fun getVodItems(sourceId: String): List<VodItemDto> = withContext(Dispatchers.IO) {
        val source = requireSource(sourceId)
        val raw = when (source.type) {
            1 -> xtream.getVodItems(source)
            2 -> stalker.getVodItems(source)
            else -> emptyList()
        }
        raw.filter { it.categoryId !in source.disabledCategoryIds && it.id !in source.disabledItemIds }
    }

    override suspend fun getSeriesItems(sourceId: String): List<VodItemDto> = withContext(Dispatchers.IO) {
        val source = requireSource(sourceId)
        val raw = when (source.type) {
            1 -> xtream.getSeriesItems(source)
            2 -> stalker.getSeriesItems(source)
            else -> emptyList()
        }
        raw.filter { it.categoryId !in source.disabledCategoryIds && it.id !in source.disabledItemIds }
    }

    override suspend fun getSeriesInfo(sourceId: String, seriesId: String): SeriesInfoDto = withContext(Dispatchers.IO) {
        val source = requireSource(sourceId)
        when (source.type) {
            1 -> xtream.getSeriesInfo(source, seriesId)
            2 -> stalker.getSeriesInfo(source, seriesId)
            else -> SeriesInfoDto(seriesId, "Series", null, null, emptyList())
        }
    }

    override fun getStreamHeaders(sourceId: String): Map<String, String> {
        val source = store.getSource(sourceId) ?: return emptyMap()
        return when (source.type) {
            2 -> stalker.buildStreamHeaders(source)
            else -> mapOf(
                "User-Agent" to source.userAgent.trim().ifEmpty { "JellyLive/2.0" },
                "Accept" to "*/*",
            )
        }
    }

    override fun buildStreamUrl(target: PlaybackTarget, audioAac: Boolean): String {
        target.directUrl?.takeIf { it.isNotBlank() }?.let { return it }
        val source = store.getSource(target.sourceId) ?: return ""
        val ext = target.ext?.trim()?.trimStart('.')?.ifBlank { null }
        return when (source.type) {
            1 -> when (target.kind) {
                "live" -> xtream.buildLiveStreamUrl(source, target.itemId, ext ?: "m3u8")
                "episode" -> xtream.buildEpisodeStreamUrl(source, target.itemId, ext ?: "mp4")
                else -> xtream.buildVodStreamUrl(source, target.itemId, ext ?: "mp4")
            }
            2 -> stalker.resolveStreamUrl(source, target.kind, target.itemId)
            else -> {
                val catalog = m3uCatalogCache[source.id] ?: m3u.fetchCatalog(source).also { m3uCatalogCache[source.id] = it }
                catalog.channels.firstOrNull { it.dto.id == target.itemId }?.streamUrl.orEmpty()
            }
        }
    }

    override suspend fun diagnose(target: PlaybackTarget): DiagnosticDto = withContext(Dispatchers.IO) {
        val url = try {
            target.directUrl?.takeIf { it.isNotBlank() } ?: resolveStreamUrl(target, audioAac = false)
        } catch (ex: Exception) {
            return@withContext DiagnosticDto(
                host = "on-device",
                reachable = false,
                httpStatus = Regex("""HTTP (\d{3})""").find(ex.message.orEmpty())?.groupValues?.get(1)?.toIntOrNull(),
                contentType = "",
                detectedFormat = "unknown",
                errorKind = "resolve_error",
                friendlyMessage = ex.message?.replace(Regex("https?://\\S+"), "<URL>")
                    ?: "Could not resolve stream URL from the provider.",
            )
        }
        val safeHost = runCatching { java.net.URI(url).host.orEmpty() }.getOrDefault("").ifBlank { "provider" }
        val probeHttp = http.newBuilder()
            .connectTimeout(8, TimeUnit.SECONDS)
            .readTimeout(8, TimeUnit.SECONDS)
            .build()
        val reqBuilder = okhttp3.Request.Builder()
            .url(url)
            .header("Range", "bytes=0-2047")
        getStreamHeaders(target.sourceId).forEach { (k, v) -> reqBuilder.header(k, v) }
        try {
            probeHttp.newCall(reqBuilder.get().build()).execute().use { resp ->
                val code = resp.code
                val contentType = resp.header("Content-Type").orEmpty().substringBefore(';').trim()
                val buf = ByteArray(512)
                val read = runCatching { resp.body?.byteStream()?.read(buf) ?: 0 }.getOrDefault(0)
                val headText = if (read > 0) String(buf, 0, read, Charsets.ISO_8859_1).trimStart() else ""
                val detectedFormat = when {
                    headText.startsWith("#EXTM3U", ignoreCase = true) -> "hls"
                    read > 0 && buf[0] == 0x47.toByte() -> "mpegts"
                    read > 3 && buf[0] == 0x1A.toByte() && buf[1] == 0x45.toByte() && buf[2] == 0xDF.toByte() -> "mkv"
                    read > 7 && String(buf, 4, 4, Charsets.ISO_8859_1) == "ftyp" -> "mp4"
                    headText.startsWith("<html", true) || headText.startsWith("<!doctype", true) -> "html"
                    contentType.contains("mpegurl", true) -> "hls"
                    contentType.contains("mp2t", true) -> "mpegts"
                    read == 0 -> "empty"
                    else -> "unknown"
                }
                val (kind, msg) = when {
                    code == 401 -> "http_401" to "Provider rejected credentials or session (HTTP 401)."
                    code == 403 -> "http_403" to "Provider refused access to this stream (HTTP 403 — check MAC/account or active connection limit)."
                    code == 404 -> "http_404" to "Stream not found on provider (HTTP 404)."
                    code == 429 -> "http_429" to "Too many requests to provider (HTTP 429 — wait a moment and retry)."
                    code !in 200..299 -> "http_$code" to "Provider returned HTTP $code."
                    detectedFormat == "html" -> "html_error" to "Provider returned an HTML page instead of video."
                    detectedFormat == "empty" -> "empty_body" to "Provider returned an empty stream (0 bytes)."
                    else -> "codec_or_format" to "Stream reachable ($detectedFormat, HTTP $code), but ExoPlayer could not play it — try External Player."
                }
                DiagnosticDto(
                    host = safeHost,
                    reachable = true,
                    httpStatus = code,
                    contentType = contentType,
                    detectedFormat = detectedFormat,
                    errorKind = kind,
                    friendlyMessage = msg,
                )
            }
        } catch (ex: java.net.SocketTimeoutException) {
            DiagnosticDto(
                host = safeHost,
                reachable = false,
                httpStatus = null,
                contentType = "",
                detectedFormat = "unknown",
                errorKind = "timeout",
                friendlyMessage = "Connection to $safeHost timed out.",
            )
        } catch (ex: Exception) {
            DiagnosticDto(
                host = safeHost,
                reachable = false,
                httpStatus = null,
                contentType = "",
                detectedFormat = "unknown",
                errorKind = "unreachable",
                friendlyMessage = "Could not reach $safeHost (${ex.javaClass.simpleName}).",
            )
        }
    }

    override suspend fun getDurationSeconds(target: PlaybackTarget): Double? = null

    override suspend fun detectSource(raw: String): SourceDetectResult = LocalAutoDetector.detect(raw)

    override suspend fun testSource(req: SourceSaveRequest): SourceTestResult = withContext(Dispatchers.IO) {
        val temp = LocalSourceConfig(
            id = "test",
            name = req.name.ifBlank { "Test" },
            type = req.type,
            url = req.url.trim(),
            username = req.username.trim(),
            password = req.password.trim(),
            macAddress = req.macAddress.trim(),
        )
        when (temp.type) {
            1 -> xtream.test(temp)
            2 -> stalker.test(temp)
            else -> m3u.test(temp)
        }
    }

    override suspend fun saveSource(req: SourceSaveRequest): String = withContext(Dispatchers.IO) {
        val id = req.id.trim().ifBlank { java.util.UUID.randomUUID().toString().replace("-", "").take(12) }
        val existing = store.getSource(id)
        val config = LocalSourceConfig(
            id = id,
            name = req.name.trim().ifBlank { "IPTV Source" },
            type = req.type,
            url = req.url.trim(),
            username = req.username.trim(),
            password = req.password.trim(),
            macAddress = req.macAddress.trim(),
            enabled = req.enabled,
            userAgent = existing?.userAgent.orEmpty(),
            disabledCategoryIds = existing?.disabledCategoryIds.orEmpty(),
            disabledItemIds = existing?.disabledItemIds.orEmpty(),
        )
        m3uCatalogCache.remove(config.id)
        store.saveSource(config)
    }

    override suspend fun getSourceDetails(sourceId: String): SourceSaveRequest? = withContext(Dispatchers.IO) {
        val s = store.getSource(sourceId) ?: return@withContext null
        SourceSaveRequest(
            id = s.id,
            name = s.name,
            type = s.type,
            url = s.url,
            username = s.username,
            password = s.password,
            macAddress = s.macAddress,
            enabled = s.enabled,
        )
    }

    override suspend fun deleteSource(sourceId: String): Boolean = withContext(Dispatchers.IO) {
        m3uCatalogCache.remove(sourceId)
        store.deleteSource(sourceId)
    }

    override suspend fun getRawCategories(sourceId: String, kind: String): RawCategoriesResponse = withContext(Dispatchers.IO) {
        val source = requireSource(sourceId)
        val cats = when (source.type) {
            1 -> xtream.getCategories(source, kind)
            2 -> stalker.getCategories(source, kind)
            else -> if (kind.equals("live", true)) getM3uCatalog(source).categories else emptyList()
        }
        RawCategoriesResponse(
            kind = kind,
            categories = cats,
            disabledCategoryIds = source.disabledCategoryIds,
            disabledItemIds = source.disabledItemIds,
            hasPin = store.hasPin(),
        )
    }

    override suspend fun getRawItems(sourceId: String, kind: String, categoryId: String): List<RawItemDto> = withContext(Dispatchers.IO) {
        val source = requireSource(sourceId)
        when (kind.lowercase()) {
            "vod" -> {
                val items = when (source.type) {
                    1 -> xtream.getVodItems(source)
                    2 -> stalker.getVodItems(source)
                    else -> emptyList()
                }
                items.filter { it.categoryId == categoryId }.map { RawItemDto(it.id, it.name, it.categoryId) }
            }
            "series" -> {
                val items = when (source.type) {
                    1 -> xtream.getSeriesItems(source)
                    2 -> stalker.getSeriesItems(source)
                    else -> emptyList()
                }
                items.filter { it.categoryId == categoryId }.map { RawItemDto(it.id, it.name, it.categoryId) }
            }
            else -> {
                val items = when (source.type) {
                    1 -> xtream.getLiveChannels(source)
                    2 -> stalker.getLiveChannels(source)
                    else -> getM3uCatalog(source).channels.map { it.dto }
                }
                items.filter { it.categoryId == categoryId }.map { RawItemDto(it.id, it.name, it.categoryId) }
            }
        }
    }

    override suspend fun saveFilters(
        sourceId: String,
        disabledCategoryIds: Set<String>,
        disabledItemIds: Set<String>,
        pin: String?,
    ) = withContext(Dispatchers.IO) {
        if (store.hasPin() && !store.verifyPin(pin.orEmpty())) {
            throw IllegalStateException("Filter PIN required or incorrect.")
        }
        store.saveFilters(sourceId, disabledCategoryIds, disabledItemIds)
    }

    override suspend fun updateFilterPin(currentPin: String?, newPin: String): Boolean = withContext(Dispatchers.IO) {
        store.updatePin(currentPin, newPin)
    }

    override suspend fun verifyFilterPin(pin: String): Boolean = withContext(Dispatchers.IO) {
        store.verifyPin(pin)
    }

    override suspend fun getChannelEpg(sourceId: String, channelId: String, limit: Int): List<EpgEntryDto> = withContext(Dispatchers.IO) {
        val source = requireSource(sourceId)
        when (source.type) {
            1 -> xtream.getShortEpg(source, channelId, limit)
            2 -> stalker.getShortEpg(source, channelId, limit)
            else -> emptyList()
        }
    }

    private fun getM3uCatalog(source: LocalSourceConfig): LocalM3uCatalog {
        m3uCatalogCache[source.id]?.let { return it }
        val loaded = m3u.fetchCatalog(source)
        m3uCatalogCache[source.id] = loaded
        return loaded
    }

    private fun requireSource(sourceId: String): LocalSourceConfig =
        store.getSource(sourceId) ?: throw IllegalStateException("Source not found on device.")
}
