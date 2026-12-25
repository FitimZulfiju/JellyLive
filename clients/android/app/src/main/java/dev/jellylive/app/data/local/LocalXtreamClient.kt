package dev.jellylive.app.data.local

import android.util.Base64
import dev.jellylive.app.data.ChannelDto
import dev.jellylive.app.data.EpgEntryDto
import dev.jellylive.app.data.EpisodeDto
import dev.jellylive.app.data.RawCategoryDto
import dev.jellylive.app.data.SeasonDto
import dev.jellylive.app.data.SeriesInfoDto
import dev.jellylive.app.data.SourceTestResult
import dev.jellylive.app.data.VodItemDto
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

class LocalXtreamClient(private val http: OkHttpClient) {
    fun test(source: LocalSourceConfig): SourceTestResult {
        if (source.url.isBlank() || source.username.isBlank() || source.password.isBlank()) {
            return SourceTestResult(false, "Server URL, username, and password are required.")
        }
        return runCatching {
            val json = getJson(source, buildApiUrl(source, null))
            val userInfo = json.optJSONObject("user_info")
                ?: return@runCatching SourceTestResult(false, "Unexpected response from Xtream server.")
            val auth = userInfo.optInt("auth", 0)
            val status = userInfo.optString("status", "Unknown")
            if (auth != 1 && !status.equals("Active", ignoreCase = true)) {
                SourceTestResult(false, "Authentication failed (status: $status).")
            } else {
                val active = userInfo.optString("active_cons").toIntOrNull()
                val max = userInfo.optString("max_connections").toIntOrNull()
                val conn = if (active != null && max != null && max > 0) " ($active/$max connections)" else ""
                SourceTestResult(true, "Connected ($status)$conn.")
            }
        }.getOrElse { ex ->
            SourceTestResult(false, "Xtream connection failed: ${ex.message ?: "error"}")
        }
    }

    fun getCategories(source: LocalSourceConfig, kind: String): List<RawCategoryDto> {
        val action = when (kind.lowercase()) {
            "vod" -> "get_vod_categories"
            "series" -> "get_series_categories"
            else -> "get_live_categories"
        }
        val arr = getJsonArray(source, buildApiUrl(source, action))
        return buildList {
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                val id = o.optString("category_id").trim()
                val name = o.optString("category_name").trim()
                if (id.isNotEmpty() && name.isNotEmpty()) {
                    add(RawCategoryDto(id, name))
                }
            }
        }
    }

    fun getLiveChannels(source: LocalSourceConfig): List<ChannelDto> {
        val catNames = runCatching { getCategories(source, "live").associate { it.id to it.name } }.getOrDefault(emptyMap())
        val arr = getJsonArray(source, buildApiUrl(source, "get_live_streams"))
        return buildList {
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                val id = o.optString("stream_id").trim()
                if (id.isEmpty()) continue
                val catId = o.optString("category_id").trim()
                add(
                    ChannelDto(
                        id = id,
                        name = o.optString("name", "Channel").trim(),
                        number = o.optString("num").trim().ifEmpty { null },
                        categoryId = catId,
                        categoryName = catNames[catId],
                        logoUrl = o.optStringOrNull("stream_icon"),
                    )
                )
            }
        }
    }

    fun getVodItems(source: LocalSourceConfig): List<VodItemDto> {
        val catNames = runCatching { getCategories(source, "vod").associate { it.id to it.name } }.getOrDefault(emptyMap())
        val arr = getJsonArray(source, buildApiUrl(source, "get_vod_streams"))
        return buildList {
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                val id = o.optString("stream_id").trim()
                if (id.isEmpty()) continue
                val catId = o.optString("category_id").trim()
                add(
                    VodItemDto(
                        id = id,
                        name = o.optString("name", "Movie").trim(),
                        categoryId = catId,
                        categoryName = catNames[catId],
                        posterUrl = o.optStringOrNull("stream_icon"),
                        year = o.optStringOrNull("year")
                            ?: o.optStringOrNull("releaseDate")
                            ?: o.optStringOrNull("release_date")
                            ?: o.optStringOrNull("releasedate"),
                        rating = o.optStringOrNull("rating"),
                        plot = o.optStringOrNull("plot"),
                        duration = o.optStringOrNull("duration"),
                        containerExtension = o.optStringOrNull("container_extension") ?: "mp4",
                    )
                )
            }
        }
    }

    fun getSeriesItems(source: LocalSourceConfig): List<VodItemDto> {
        val catNames = runCatching { getCategories(source, "series").associate { it.id to it.name } }.getOrDefault(emptyMap())
        val arr = getJsonArray(source, buildApiUrl(source, "get_series"))
        return buildList {
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                val id = o.optString("series_id").trim()
                if (id.isEmpty()) continue
                val catId = o.optString("category_id").trim()
                add(
                    VodItemDto(
                        id = id,
                        name = o.optString("name", "Series").trim(),
                        categoryId = catId,
                        categoryName = catNames[catId],
                        posterUrl = o.optStringOrNull("cover"),
                        year = o.optStringOrNull("releaseDate")
                            ?: o.optStringOrNull("release_date")
                            ?: o.optStringOrNull("releasedate")
                            ?: o.optStringOrNull("year"),
                        rating = o.optStringOrNull("rating"),
                        plot = o.optStringOrNull("plot"),
                        duration = null,
                        containerExtension = null,
                    )
                )
            }
        }
    }

    fun getSeriesInfo(source: LocalSourceConfig, seriesId: String): SeriesInfoDto {
        val json = getJson(source, buildApiUrl(source, "get_series_info", mapOf("series_id" to seriesId)))
        val info = json.optJSONObject("info")
        val seasonsMap = sortedMapOf<Int, MutableList<EpisodeDto>>()
        val epObj = json.optJSONObject("episodes")
        if (epObj != null) {
            val keys = epObj.keys()
            while (keys.hasNext()) {
                val key = keys.next()
                val seasonNum = key.toIntOrNull() ?: 1
                val epArr = epObj.optJSONArray(key) ?: continue
                val list = seasonsMap.getOrPut(seasonNum) { mutableListOf() }
                for (i in 0 until epArr.length()) {
                    val ep = epArr.optJSONObject(i) ?: continue
                    val epId = ep.optString("id").trim()
                    if (epId.isEmpty()) continue
                    val epNum = ep.optString("episode_num").toIntOrNull() ?: (i + 1)
                    val epInfo = ep.optJSONObject("info")
                    list += EpisodeDto(
                        id = epId,
                        title = ep.optStringOrNull("title") ?: "Episode $epNum",
                        episodeNum = epNum,
                        containerExtension = ep.optStringOrNull("container_extension") ?: "mp4",
                        duration = epInfo?.optStringOrNull("duration"),
                        overview = epInfo?.optStringOrNull("plot"),
                    )
                }
            }
        }
        val seasons = seasonsMap.map { (num, eps) ->
            SeasonDto(num, "Season $num", eps.sortedBy { it.episodeNum })
        }
        return SeriesInfoDto(
            id = seriesId,
            name = info?.optStringOrNull("name") ?: "Series",
            plot = info?.optStringOrNull("plot"),
            posterUrl = info?.optStringOrNull("cover"),
            seasons = seasons,
        )
    }

    fun getShortEpg(source: LocalSourceConfig, streamId: String, limit: Int): List<EpgEntryDto> {
        val json = getJson(
            source,
            buildApiUrl(
                source,
                "get_short_epg",
                mapOf("stream_id" to streamId, "limit" to limit.coerceIn(1, 50).toString()),
            )
        )
        val listings = json.optJSONArray("epg_listings") ?: return emptyList()
        val outFmt = SimpleDateFormat("HH:mm", Locale.getDefault())
        return buildList {
            for (i in 0 until listings.length()) {
                val item = listings.optJSONObject(i) ?: continue
                val title = decodeMaybeBase64(item.optString("title"))
                if (title.isBlank()) continue
                val desc = decodeMaybeBase64(item.optString("description")).ifBlank { null }
                val startTs = parseUnixOrDateSeconds(item.optString("start_timestamp"), item.optString("start"))
                val endTs = parseUnixOrDateSeconds(item.optString("stop_timestamp"), item.optString("end"))
                if (startTs <= 0L || endTs <= 0L) continue
                add(
                    EpgEntryDto(
                        title = title,
                        description = desc,
                        start = outFmt.format(Date(startTs * 1000L)),
                        end = outFmt.format(Date(endTs * 1000L)),
                        startTimestamp = startTs,
                        endTimestamp = endTs,
                    )
                )
            }
        }.sortedBy { it.startTimestamp }
    }

    fun buildLiveStreamUrl(source: LocalSourceConfig, streamId: String, ext: String = "m3u8"): String =
        "${normBase(source.url)}/live/${enc(source.username)}/${enc(source.password)}/${enc(streamId)}.$ext"

    fun buildVodStreamUrl(source: LocalSourceConfig, streamId: String, ext: String = "mp4"): String =
        "${normBase(source.url)}/movie/${enc(source.username)}/${enc(source.password)}/${enc(streamId)}.$ext"

    fun buildEpisodeStreamUrl(source: LocalSourceConfig, episodeId: String, ext: String = "mp4"): String =
        "${normBase(source.url)}/series/${enc(source.username)}/${enc(source.password)}/${enc(episodeId)}.$ext"

    private fun buildApiUrl(source: LocalSourceConfig, action: String?, extra: Map<String, String> = emptyMap()): String {
        val parts = mutableListOf(
            "username=${enc(source.username)}",
            "password=${enc(source.password)}",
        )
        if (!action.isNullOrBlank()) parts += "action=${enc(action)}"
        extra.forEach { (k, v) -> parts += "${enc(k)}=${enc(v)}" }
        return "${normBase(source.url)}/player_api.php?${parts.joinToString("&")}"
    }

    private fun getJson(source: LocalSourceConfig, url: String): JSONObject {
        val raw = fetch(source, url)
        return JSONObject(raw.ifBlank { "{}" })
    }

    private fun getJsonArray(source: LocalSourceConfig, url: String): JSONArray {
        val raw = fetch(source, url).trim()
        if (raw.startsWith("[")) return JSONArray(raw)
        return JSONArray()
    }

    private fun fetch(source: LocalSourceConfig, url: String): String {
        val ua = source.userAgent.trim().ifEmpty { "JellyLive/2.0" }
        val req = Request.Builder().url(url).header("User-Agent", ua).get().build()
        http.newCall(req).execute().use { resp ->
            if (!resp.isSuccessful) throw IllegalStateException("HTTP ${resp.code} from Xtream server")
            return resp.body?.string().orEmpty().trimStart('\uFEFF')
        }
    }

    private fun decodeMaybeBase64(raw: String?): String {
        if (raw.isNullOrBlank() || raw == "null") return ""
        val trimmed = raw.trim()
        val decoded = runCatching {
            val bytes = Base64.decode(trimmed, Base64.DEFAULT)
            val str = String(bytes, Charsets.UTF_8)
            if (str.isNotBlank() && str.all { it == '\n' || it == '\r' || it == '\t' || it.code >= 32 }) str else trimmed
        }.getOrNull()
        return if (!decoded.isNullOrBlank() && trimmed.length >= 8 && trimmed.matches(Regex("^[A-Za-z0-9+/=\\r\\n]+$"))) decoded else trimmed
    }

    private fun parseUnixOrDateSeconds(tsRaw: String?, dateRaw: String?): Long {
        tsRaw?.trim()?.toLongOrNull()?.takeIf { it > 0L }?.let { return it }
        if (!dateRaw.isNullOrBlank()) {
            val fmt = SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US).apply {
                timeZone = TimeZone.getTimeZone("UTC")
            }
            runCatching { fmt.parse(dateRaw.trim())?.time?.div(1000L) }.getOrNull()?.let { if (it > 0L) return it }
        }
        return 0L
    }

    private fun normBase(url: String): String = url.trim().trimEnd('/', '\\')
    private fun enc(v: String): String = URLEncoder.encode(v, "UTF-8").replace("+", "%20")
    private fun JSONObject.optStringOrNull(key: String): String? {
        if (isNull(key)) return null
        return optString(key).trim().takeIf { it.isNotEmpty() && !it.equals("null", ignoreCase = true) }
    }
}
