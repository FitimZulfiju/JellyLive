package dev.jellylive.app.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

open class JellyLiveApiClient(rawBaseUrl: String) {
    val baseUrl: String = normalizeBaseUrl(rawBaseUrl)

    private val http = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(25, TimeUnit.SECONDS)
        .build()

    open suspend fun getInfo(): ServerInfo = withContext(Dispatchers.IO) {
        val json = getJson("$baseUrl/api/info")
        val caps = json.optJSONObject("capabilities") ?: JSONObject()
        ServerInfo(
            service = json.optString("service", "JellyLive.Server"),
            apiVersion = json.optString("apiVersion", "1.0"),
            version = json.optString("version", "unknown"),
            supportsDiagnostics = caps.optBoolean("diagnostics", false),
            supportsDuration = caps.optBoolean("duration", false),
            supportsStalkerSeries = caps.optBoolean("stalkerSeries", false),
        )
    }

    open suspend fun getSources(): List<SourceDto> = withContext(Dispatchers.IO) {
        val json = getJson("$baseUrl/api/sources")
        val arr = json.optJSONArray("sources") ?: JSONArray()
        buildList {
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                add(
                    SourceDto(
                        id = o.optString("id"),
                        name = o.optString("name"),
                        type = o.optString("type"),
                        enabled = o.optBoolean("enabled", true),
                        supportsVod = o.optBoolean("supportsVod", false),
                        supportsSeries = o.optBoolean("supportsSeries", false),
                    )
                )
            }
        }
    }

    open suspend fun getLiveChannels(sourceId: String): List<ChannelDto> = withContext(Dispatchers.IO) {
        val json = getJson("$baseUrl/api/sources/${enc(sourceId)}/live/channels")
        val arr = json.optJSONArray("channels") ?: JSONArray()
        buildList {
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                add(
                    ChannelDto(
                        id = o.optString("id"),
                        name = o.optString("name"),
                        number = o.optStringOrNull("number"),
                        categoryId = o.optString("categoryId"),
                        categoryName = o.optStringOrNull("categoryName"),
                        logoUrl = o.optStringOrNull("logoUrl"),
                    )
                )
            }
        }
    }

    open suspend fun getVodItems(sourceId: String): List<VodItemDto> = withContext(Dispatchers.IO) {
        parseVodList(getJson("$baseUrl/api/sources/${enc(sourceId)}/vod/items"))
    }

    open suspend fun getSeriesItems(sourceId: String): List<VodItemDto> = withContext(Dispatchers.IO) {
        parseVodList(getJson("$baseUrl/api/sources/${enc(sourceId)}/series/items"))
    }

    open suspend fun getSeriesInfo(sourceId: String, seriesId: String): SeriesInfoDto = withContext(Dispatchers.IO) {
        val o = getJson("$baseUrl/api/sources/${enc(sourceId)}/series/${enc(seriesId)}")
        val seasonsArr = o.optJSONArray("seasons") ?: JSONArray()
        val seasons = buildList {
            for (i in 0 until seasonsArr.length()) {
                val s = seasonsArr.getJSONObject(i)
                val epsArr = s.optJSONArray("episodes") ?: JSONArray()
                val episodes = buildList {
                    for (j in 0 until epsArr.length()) {
                        val e = epsArr.getJSONObject(j)
                        add(
                            EpisodeDto(
                                id = e.optString("id"),
                                title = e.optString("title", "Episode ${e.optInt("episodeNumber", e.optInt("episodeNum", j + 1))}"),
                                episodeNum = e.optInt("episodeNumber", e.optInt("episodeNum", j + 1)),
                                containerExtension = e.optStringOrNull("containerExtension"),
                                duration = e.optStringOrNull("duration"),
                                overview = e.optStringOrNull("overview"),
                            )
                        )
                    }
                }
                add(
                    SeasonDto(
                        seasonNumber = s.optInt("seasonNumber", i + 1),
                        name = s.optString("name", "Season ${s.optInt("seasonNumber", i + 1)}"),
                        episodes = episodes,
                    )
                )
            }
        }
        SeriesInfoDto(
            id = o.optString("id", seriesId),
            name = o.optString("name"),
            plot = o.optStringOrNull("plot"),
            posterUrl = o.optStringOrNull("posterUrl"),
            seasons = seasons,
        )
    }

    open fun getStreamHeaders(sourceId: String): Map<String, String> = emptyMap()

    open suspend fun resolveStreamUrl(target: PlaybackTarget, audioAac: Boolean = false): String =
        withContext(Dispatchers.IO) { buildStreamUrl(target, audioAac) }

    open fun buildStreamUrl(target: PlaybackTarget, audioAac: Boolean = false): String {
        val params = mutableListOf<String>()
        if (!target.ext.isNullOrBlank()) params += "ext=${enc(target.ext)}"
        if (audioAac && !target.isLive) params += "audio=aac"
        val query = if (params.isNotEmpty()) "?${params.joinToString("&")}" else ""
        return "$baseUrl/api/stream/${enc(target.sourceId)}/${enc(target.kind)}/${enc(target.itemId)}$query"
    }

    open suspend fun diagnose(target: PlaybackTarget): DiagnosticDto = withContext(Dispatchers.IO) {
        val query = if (!target.ext.isNullOrBlank()) "?ext=${enc(target.ext)}" else ""
        val o = getJson("$baseUrl/api/stream/${enc(target.sourceId)}/${enc(target.kind)}/${enc(target.itemId)}/diagnose$query")
        DiagnosticDto(
            host = o.optString("host", "unknown"),
            reachable = o.optBoolean("reachable", false),
            httpStatus = if (o.isNull("httpStatus")) null else o.optInt("httpStatus"),
            contentType = o.optString("contentType", ""),
            detectedFormat = o.optString("detectedFormat", "unknown"),
            errorKind = o.optString("errorKind", "unknown"),
            friendlyMessage = o.optString("friendlyMessage", "Unable to play this stream."),
        )
    }

    open suspend fun getDurationSeconds(target: PlaybackTarget): Double? = withContext(Dispatchers.IO) {
        runCatching {
            val o = getJson("$baseUrl/api/stream/${enc(target.sourceId)}/${enc(target.kind)}/${enc(target.itemId)}/duration")
            if (o.isNull("duration")) null else o.optDouble("duration").takeIf { it.isFinite() && it > 0.0 }
        }.getOrNull()
    }

    open suspend fun detectSource(raw: String): SourceDetectResult = withContext(Dispatchers.IO) {
        val body = JSONObject().put("raw", raw)
        val o = postJson("$baseUrl/api/sources/detect", body)
        SourceDetectResult(
            type = o.optInt("type", 0),
            typeName = o.optString("typeName", "M3u"),
            url = o.optString("url", ""),
            username = o.optString("username", ""),
            password = o.optString("password", ""),
            macAddress = o.optString("macAddress", ""),
            reason = o.optString("reason", ""),
        )
    }

    open suspend fun testSource(req: SourceSaveRequest): SourceTestResult = withContext(Dispatchers.IO) {
        val o = postJson("$baseUrl/api/sources/test", sourcePayloadJson(req))
        SourceTestResult(
            ok = o.optBoolean("ok", o.optBoolean("success", false)),
            message = o.optString("message", o.optString("error", "Test finished.")),
        )
    }

    open suspend fun saveSource(req: SourceSaveRequest): String = withContext(Dispatchers.IO) {
        val o = postJson("$baseUrl/api/sources", sourcePayloadJson(req))
        o.optString("id", "")
    }

    open suspend fun deleteSource(sourceId: String): Boolean = false

    open suspend fun getSourceDetails(sourceId: String): SourceSaveRequest? = null

    open suspend fun getRawCategories(sourceId: String, kind: String): RawCategoriesResponse = withContext(Dispatchers.IO) {
        val o = getJson("$baseUrl/api/sources/${enc(sourceId)}/raw-categories?kind=${enc(kind)}")
        val catsArr = o.optJSONArray("categories") ?: JSONArray()
        val cats = buildList {
            for (i in 0 until catsArr.length()) {
                val c = catsArr.getJSONObject(i)
                add(RawCategoryDto(c.optString("id"), c.optString("name", c.optString("id"))))
            }
        }
        val disCats = jsonStringSet(o.optJSONArray("disabledCategoryIds"))
        val disItems = jsonStringSet(o.optJSONArray("disabledItemIds"))
        RawCategoriesResponse(
            kind = kind,
            categories = cats,
            disabledCategoryIds = disCats,
            disabledItemIds = disItems,
            hasPin = o.optBoolean("hasPin", false),
        )
    }

    open suspend fun getRawItems(sourceId: String, kind: String, categoryId: String): List<RawItemDto> = withContext(Dispatchers.IO) {
        val o = getJson("$baseUrl/api/sources/${enc(sourceId)}/raw-items?kind=${enc(kind)}&categoryId=${enc(categoryId)}")
        val arr = o.optJSONArray("items") ?: JSONArray()
        buildList {
            for (i in 0 until arr.length()) {
                val item = arr.getJSONObject(i)
                add(RawItemDto(item.optString("id"), item.optString("name"), item.optString("categoryId", categoryId)))
            }
        }
    }

    open suspend fun saveFilters(
        sourceId: String,
        disabledCategoryIds: Set<String>,
        disabledItemIds: Set<String>,
        pin: String? = null,
    ) =
        withContext(Dispatchers.IO) {
            val payload = JSONObject()
                .put("disabledCategoryIds", JSONArray(disabledCategoryIds.toList()))
                .put("disabledItemIds", JSONArray(disabledItemIds.toList()))
            if (!pin.isNullOrBlank()) payload.put("pin", pin)
            val req = Request.Builder()
                .url("$baseUrl/api/sources/${enc(sourceId)}/filters")
                .put(payload.toString().toRequestBody("application/json; charset=utf-8".toMediaType()))
                .build()
            http.newCall(req).execute().use { resp ->
                if (resp.code == 403) throw IllegalStateException("Filter PIN required or incorrect.")
                if (!resp.isSuccessful) throw IllegalStateException("HTTP ${resp.code} saving filters")
            }
        }

    open suspend fun updateFilterPin(currentPin: String?, newPin: String): Boolean = withContext(Dispatchers.IO) {
        val payload = JSONObject()
            .put("currentPin", currentPin ?: "")
            .put("pin", newPin.trim())
        val req = Request.Builder()
            .url("$baseUrl/api/sources/filters/pin")
            .post(payload.toString().toRequestBody("application/json; charset=utf-8".toMediaType()))
            .build()
        http.newCall(req).execute().use { resp ->
            val bodyStr = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) {
                val msg = runCatching { JSONObject(bodyStr).optString("error") }.getOrNull()
                throw IllegalStateException(msg?.takeIf { it.isNotBlank() } ?: "HTTP ${resp.code} updating PIN")
            }
            JSONObject(bodyStr).optBoolean("hasPin", false)
        }
    }

    open suspend fun verifyFilterPin(pin: String): Boolean = withContext(Dispatchers.IO) {
        val payload = JSONObject().put("pin", pin.trim())
        val req = Request.Builder()
            .url("$baseUrl/api/sources/filters/pin/verify")
            .post(payload.toString().toRequestBody("application/json; charset=utf-8".toMediaType()))
            .build()
        http.newCall(req).execute().use { resp -> resp.isSuccessful }
    }

    open suspend fun getChannelEpg(sourceId: String, channelId: String, limit: Int = 12): List<EpgEntryDto> =
        withContext(Dispatchers.IO) {
            val o = getJson("$baseUrl/api/sources/${enc(sourceId)}/epg/${enc(channelId)}?limit=$limit")
            val arr = o.optJSONArray("entries") ?: JSONArray()
            val outFmt = java.text.SimpleDateFormat("HH:mm", java.util.Locale.getDefault())
            val isoParsers = listOf(
                java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ssXXX", java.util.Locale.US),
                java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSXXX", java.util.Locale.US),
                java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", java.util.Locale.US).apply {
                    timeZone = java.util.TimeZone.getTimeZone("UTC")
                },
                java.text.SimpleDateFormat("yyyy-MM-dd HH:mm:ss", java.util.Locale.US),
            )
            fun parseIsoMs(raw: String?): Long {
                if (raw.isNullOrBlank()) return 0L
                val trimmed = raw.trim().replace(Regex("\\.\\d{4,}"), "")
                for (p in isoParsers) {
                    try {
                        val d = p.parse(trimmed)
                        if (d != null) return d.time
                    } catch (_: Exception) { }
                }
                return 0L
            }
            buildList {
                for (i in 0 until arr.length()) {
                    val e = arr.getJSONObject(i)
                    val rawStart = e.optString("startDate").ifBlank { e.optString("start") }.takeIf { it.isNotBlank() }
                    val rawEnd = e.optString("endDate").ifBlank { e.optString("end") }.takeIf { it.isNotBlank() }
                    var startTs = e.optLong("startTimestamp", 0L)
                    var endTs = e.optLong("endTimestamp", 0L)
                    val startMs = if (startTs > 0L) startTs * 1000L else parseIsoMs(rawStart)
                    val endMs = if (endTs > 0L) endTs * 1000L else parseIsoMs(rawEnd)
                    if (startTs == 0L && startMs > 0L) startTs = startMs / 1000L
                    if (endTs == 0L && endMs > 0L) endTs = endMs / 1000L
                    val startFmt = if (startMs > 0L) outFmt.format(java.util.Date(startMs)) else rawStart
                    val endFmt = if (endMs > 0L) outFmt.format(java.util.Date(endMs)) else rawEnd
                    add(
                        EpgEntryDto(
                            title = e.optString("title", "Program"),
                            description = e.optString("description").takeIf { it.isNotBlank() && it != "null" },
                            start = startFmt,
                            end = endFmt,
                            startTimestamp = startTs,
                            endTimestamp = endTs,
                        ),
                    )
                }
            }
        }

    private fun jsonStringSet(arr: JSONArray?): Set<String> {
        if (arr == null) return emptySet()
        return buildSet {
            for (i in 0 until arr.length()) {
                val v = arr.optString(i)
                if (v.isNotBlank()) add(v)
            }
        }
    }

    private fun sourcePayloadJson(req: SourceSaveRequest): JSONObject = JSONObject()
        .put("name", req.name.trim())
        .put("type", req.type)
        .put("url", req.url.trim())
        .put("username", req.username.trim())
        .put("password", req.password.trim())
        .put("macAddress", req.macAddress.trim())
        .put("enabled", req.enabled)

    private fun parseVodList(json: JSONObject): List<VodItemDto> {
        val arr = json.optJSONArray("items") ?: JSONArray()
        return buildList {
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                add(
                    VodItemDto(
                        id = o.optString("id"),
                        name = o.optString("name"),
                        categoryId = o.optString("categoryId"),
                        categoryName = o.optStringOrNull("categoryName"),
                        posterUrl = o.optStringOrNull("posterUrl"),
                        year = o.optStringOrNull("year"),
                        rating = o.optStringOrNull("rating"),
                        plot = o.optStringOrNull("plot"),
                        duration = o.optStringOrNull("duration"),
                        containerExtension = o.optStringOrNull("containerExtension"),
                    )
                )
            }
        }
    }

    private fun getJson(url: String): JSONObject {
        val req = Request.Builder().url(url).get().build()
        http.newCall(req).execute().use { resp ->
            val body = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) {
                throw IllegalStateException("HTTP ${resp.code} from server")
            }
            return JSONObject(body.ifBlank { "{}" })
        }
    }

    private fun postJson(url: String, payload: JSONObject): JSONObject {
        val mediaType = "application/json; charset=utf-8".toMediaType()
        val req = Request.Builder().url(url).post(payload.toString().toRequestBody(mediaType)).build()
        http.newCall(req).execute().use { resp ->
            val body = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) {
                throw IllegalStateException("HTTP ${resp.code} from server")
            }
            return JSONObject(body.ifBlank { "{}" })
        }
    }

    companion object {
        fun normalizeBaseUrl(raw: String): String {
            val trimmed = raw.trim().trimEnd('/')
            if (trimmed.isBlank()) return ""
            return if (trimmed.startsWith("http://", true) || trimmed.startsWith("https://", true)) {
                trimmed
            } else {
                "http://$trimmed"
            }
        }

        fun initialMimeType(target: PlaybackTarget): String? {
            val ext = target.ext?.trim()?.trimStart('.')?.lowercase()
            return when {
                ext == "m3u8" -> "application/x-mpegURL"
                ext == "ts" -> "video/mp2t"
                target.isLive -> "application/x-mpegURL"
                else -> null
            }
        }

        fun parseDurationSeconds(raw: String?): Double? {
            if (raw.isNullOrBlank()) return null
            val s = raw.trim()
            if (s.equals("N/a", ignoreCase = true)) return null
            if (":" in s) {
                val parts = s.split(":").map { it.toDoubleOrNull() ?: return null }
                return when (parts.size) {
                    3 -> parts[0] * 3600 + parts[1] * 60 + parts[2]
                    2 -> parts[0] * 60 + parts[1]
                    else -> null
                }?.takeIf { it > 0.0 }
            }
            val mins = Regex("""^(\d+)\s*(m|min|mins|minutes?)?$""", RegexOption.IGNORE_CASE).find(s)
            return mins?.groupValues?.get(1)?.toDoubleOrNull()?.times(60.0)?.takeIf { it > 0.0 }
        }

        private fun enc(value: String): String = URLEncoder.encode(value, "UTF-8").replace("+", "%20")

        private fun JSONObject.optStringOrNull(key: String): String? {
            if (isNull(key)) return null
            return optString(key).takeIf { it.isNotBlank() && !it.equals("null", ignoreCase = true) }
        }
    }
}
