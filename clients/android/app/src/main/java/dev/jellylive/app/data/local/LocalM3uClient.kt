package dev.jellylive.app.data.local

import dev.jellylive.app.data.ChannelDto
import dev.jellylive.app.data.RawCategoryDto
import dev.jellylive.app.data.SourceTestResult
import okhttp3.OkHttpClient
import okhttp3.Request
import java.security.MessageDigest

data class LocalM3uChannel(
    val dto: ChannelDto,
    val streamUrl: String,
    val tvgId: String?,
)

data class LocalM3uCatalog(
    val categories: List<RawCategoryDto>,
    val channels: List<LocalM3uChannel>,
)

class LocalM3uClient(private val http: OkHttpClient) {
    private val groupTitleRegex = Regex("""group-title="([^"]*)"""", RegexOption.IGNORE_CASE)
    private val tvgIdRegex = Regex("""tvg-id="([^"]*)"""", RegexOption.IGNORE_CASE)
    private val tvgLogoRegex = Regex("""tvg-logo="([^"]*)"""", RegexOption.IGNORE_CASE)
    private val tvgChnoRegex = Regex("""tvg-chno="([^"]*)"""", RegexOption.IGNORE_CASE)

    fun fetchCatalog(source: LocalSourceConfig): LocalM3uCatalog {
        val url = source.url.trim()
        if (url.isEmpty()) return LocalM3uCatalog(emptyList(), emptyList())
        val ua = source.userAgent.trim().ifEmpty { "JellyLive/2.0" }
        val req = Request.Builder().url(url).header("User-Agent", ua).get().build()
        val body = http.newCall(req).execute().use { resp ->
            if (!resp.isSuccessful) {
                val code = resp.code
                if (code == 404 && LocalAutoDetector.looksLikeXtreamM3uUrl(url)) {
                    throw IllegalStateException("Failed to load M3U (404 Not Found). This looks like an Xtream Codes URL — switch Type to Auto-detect or Xtream Codes.")
                }
                throw IllegalStateException("HTTP $code loading M3U playlist.")
            }
            resp.body?.string().orEmpty().trimStart('\uFEFF')
        }
        return parse(body)
    }

    fun test(source: LocalSourceConfig): SourceTestResult {
        if (source.url.isBlank()) {
            return SourceTestResult(false, "M3U URL is required.")
        }
        return runCatching {
            val catalog = fetchCatalog(source)
            if (catalog.channels.isEmpty()) {
                SourceTestResult(false, "Playlist loaded, but no channels were found.")
            } else {
                SourceTestResult(true, "Loaded ${catalog.channels.size} channels across ${catalog.categories.size} categories.")
            }
        }.getOrElse { ex ->
            SourceTestResult(false, "Failed to load M3U: ${ex.message ?: "error"}")
        }
    }

    fun parse(content: String): LocalM3uCatalog {
        val categories = linkedMapOf<String, RawCategoryDto>()
        val channels = mutableListOf<LocalM3uChannel>()
        var pendingExtinf: String? = null

        content.lineSequence().forEach { rawLine ->
            val line = rawLine.trim()
            if (line.isEmpty()) return@forEach
            if (line.startsWith("#EXTINF:", ignoreCase = true)) {
                pendingExtinf = line
                return@forEach
            }
            if (line.startsWith("#")) return@forEach
            val extinf = pendingExtinf ?: return@forEach

            val group = groupTitleRegex.find(extinf)?.groupValues?.get(1)?.trim().orEmpty()
                .ifEmpty { "Uncategorized" }
            val catId = stableId(group)
            if (!categories.containsKey(catId)) {
                categories[catId] = RawCategoryDto(catId, group)
            }

            val tvgId = tvgIdRegex.find(extinf)?.groupValues?.get(1)?.trim()?.takeIf { it.isNotEmpty() }
            val logo = tvgLogoRegex.find(extinf)?.groupValues?.get(1)?.trim()?.takeIf { it.isNotEmpty() }
            val chno = tvgChnoRegex.find(extinf)?.groupValues?.get(1)?.trim()?.takeIf { it.isNotEmpty() }
            val commaIdx = extinf.lastIndexOf(',')
            val name = if (commaIdx >= 0 && commaIdx + 1 < extinf.length) {
                extinf.substring(commaIdx + 1).trim().ifEmpty { "Channel" }
            } else {
                "Channel"
            }

            channels += LocalM3uChannel(
                dto = ChannelDto(
                    id = stableId("$line|$name"),
                    name = name,
                    number = chno,
                    categoryId = catId,
                    categoryName = group,
                    logoUrl = logo,
                ),
                streamUrl = line,
                tvgId = tvgId,
            )
            pendingExtinf = null
        }

        val orderedCats = categories.values.sortedBy { it.name.lowercase() }
        return LocalM3uCatalog(orderedCats, channels)
    }

    private fun stableId(input: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(input.toByteArray(Charsets.UTF_8))
        return digest.take(6).joinToString("") { "%02x".format(it) }
    }
}
