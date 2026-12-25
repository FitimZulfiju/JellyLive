package dev.jellylive.app.data.local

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
import java.util.concurrent.ConcurrentHashMap

class LocalStalkerClient(private val http: OkHttpClient) {
    private data class CachedToken(val token: String, val expiresAtMs: Long)
    private data class CachedLink(val url: String, val expiresAtMs: Long)
    private data class CachedEpisodeCmd(val cmd: String, val episodeNumber: Int?)

    private val tokens = ConcurrentHashMap<String, CachedToken>()
    private val links = ConcurrentHashMap<String, CachedLink>()
    private val resolvedEndpoints = ConcurrentHashMap<String, String>()
    private val channelCmds = ConcurrentHashMap<String, String>()
    private val vodCmds = ConcurrentHashMap<String, String>()
    private val episodeCmds = ConcurrentHashMap<String, CachedEpisodeCmd>()

    fun test(source: LocalSourceConfig): SourceTestResult {
        if (source.url.isBlank() || source.macAddress.isBlank()) {
            return SourceTestResult(false, "Portal URL and MAC address are required.")
        }
        return runCatching {
            val token = getToken(source, forceRefresh = true)
            if (token.isBlank()) {
                return@runCatching SourceTestResult(false, "Portal responded, but refused to issue a token. Check your MAC address.")
            }
            val profile = callPortal(source, token, "type=stb&action=get_profile&hd=1&ver=ImageDescription&num_banks=2&JsHttpRequest=1-xml")
            val status = profile.optJSONObject("js")?.optString("status")?.takeIf { it.isNotBlank() } ?: "Active"
            SourceTestResult(true, "Connected ($status).")
        }.getOrElse { ex ->
            SourceTestResult(false, "Stalker connection failed: ${ex.message ?: "error"}")
        }
    }

    fun getCategories(source: LocalSourceConfig, kind: String): List<RawCategoryDto> {
        val token = getToken(source, false)
        val query = when (kind.lowercase()) {
            "vod" -> "type=vod&action=get_categories&JsHttpRequest=1-xml"
            "series" -> "type=series&action=get_categories&JsHttpRequest=1-xml"
            else -> "type=itv&action=get_genres&JsHttpRequest=1-xml"
        }
        val arr = callPortal(source, token, query).optJSONArray("js") ?: return emptyList()
        return buildList {
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                val id = o.optString("id").trim()
                val title = o.optString("title").trim()
                if (id.isNotEmpty() && title.isNotEmpty() && id != "*") {
                    add(RawCategoryDto(id, title))
                }
            }
        }
    }

    fun getLiveChannels(source: LocalSourceConfig): List<ChannelDto> {
        val token = getToken(source, false)
        val catNames = runCatching { getCategories(source, "live").associate { it.id to it.name } }.getOrDefault(emptyMap())
        val json = callPortal(source, token, "type=itv&action=get_all_channels&force_ch_link_check=&JsHttpRequest=1-xml")
        val data = json.optJSONObject("js")?.optJSONArray("data") ?: return emptyList()
        return buildList {
            for (i in 0 until data.length()) {
                val o = data.optJSONObject(i) ?: continue
                val id = o.optString("id").trim()
                if (id.isEmpty()) continue
                val cmd = o.optString("cmd").trim()
                if (cmd.isNotEmpty()) channelCmds["${source.id}:$id"] = cmd
                val catId = o.optString("tv_genre_id").trim()
                add(
                    ChannelDto(
                        id = id,
                        name = o.optString("name", "Channel").trim(),
                        number = o.optString("number").trim().ifEmpty { null },
                        categoryId = catId,
                        categoryName = catNames[catId],
                        logoUrl = o.optStringOrNull("logo"),
                    )
                )
            }
        }
    }

    fun getVodItems(source: LocalSourceConfig): List<VodItemDto> {
        val token = getToken(source, false)
        val catNames = runCatching { getCategories(source, "vod").associate { it.id to it.name } }.getOrDefault(emptyMap())
        val result = mutableListOf<VodItemDto>()
        for (page in 1..15) {
            val json = callPortal(source, token, "type=vod&action=get_ordered_list&category=*&sortby=added&p=$page&JsHttpRequest=1-xml")
            val js = json.optJSONObject("js") ?: break
            val data = js.optJSONArray("data") ?: break
            if (data.length() == 0) break
            for (i in 0 until data.length()) {
                val o = data.optJSONObject(i) ?: continue
                val id = o.optString("id").trim()
                if (id.isEmpty()) continue
                val cmd = o.optString("cmd").trim()
                if (cmd.isNotEmpty()) vodCmds["${source.id}:$id"] = cmd
                val catId = o.optString("category_id").trim()
                result += VodItemDto(
                    id = id,
                    name = o.optString("name", "Movie").trim(),
                    categoryId = catId,
                    categoryName = catNames[catId],
                    posterUrl = o.optStringOrNull("screenshot_uri"),
                    year = o.optStringOrNull("year"),
                    rating = o.optStringOrNull("rating_imdb") ?: o.optStringOrNull("rating"),
                    plot = o.optStringOrNull("description"),
                    duration = o.optStringOrNull("time"),
                    containerExtension = "mp4",
                )
            }
            val total = js.optInt("total_items", 0)
            if (total > 0 && result.size >= total) break
        }
        return result
    }

    fun getSeriesItems(source: LocalSourceConfig): List<VodItemDto> {
        val token = getToken(source, false)
        val catNames = runCatching { getCategories(source, "series").associate { it.id to it.name } }.getOrDefault(emptyMap())
        val result = mutableListOf<VodItemDto>()
        for (page in 1..10) {
            val json = callPortal(source, token, "type=series&action=get_ordered_list&category=*&sortby=added&p=$page&JsHttpRequest=1-xml")
            val js = json.optJSONObject("js") ?: break
            val data = js.optJSONArray("data") ?: break
            if (data.length() == 0) break
            for (i in 0 until data.length()) {
                val o = data.optJSONObject(i) ?: continue
                val id = o.optString("id").trim()
                if (id.isEmpty()) continue
                val catId = o.optString("category_id").trim()
                result += VodItemDto(
                    id = id,
                    name = o.optString("name", "Series").trim(),
                    categoryId = catId,
                    categoryName = catNames[catId],
                    posterUrl = o.optStringOrNull("screenshot_uri"),
                    year = o.optStringOrNull("year"),
                    rating = o.optStringOrNull("rating_imdb") ?: o.optStringOrNull("rating"),
                    plot = o.optStringOrNull("description"),
                    duration = null,
                    containerExtension = null,
                )
            }
            val total = js.optInt("total_items", 0)
            if (total > 0 && result.size >= total) break
        }
        return result
    }

    fun getSeriesInfo(source: LocalSourceConfig, seriesId: String): SeriesInfoDto {
        val token = getToken(source, false)
        val json = callPortal(source, token, "type=series&action=get_ordered_list&movie_id=${enc(seriesId)}&p=1&JsHttpRequest=1-xml")
        val data = json.optJSONObject("js")?.optJSONArray("data") ?: JSONArray()
        val seasons = mutableListOf<SeasonDto>()
        for (i in 0 until data.length()) {
            val sObj = data.optJSONObject(i) ?: continue
            val seasonId = sObj.optString("id").trim()
            val seasonCmd = sObj.optString("cmd").trim()
            val seasonNum = sObj.optString("season_number").toIntOrNull() ?: (i + 1)
            val seasonName = sObj.optStringOrNull("name") ?: "Season $seasonNum"
            val seriesArr = sObj.optJSONArray("series")
            val eps = if (seasonCmd.isNotEmpty() && seriesArr != null && seriesArr.length() > 0) {
                buildList {
                    for (j in 0 until seriesArr.length()) {
                        val epNum = seriesArr.optInt(j, j + 1).takeIf { it > 0 } ?: (j + 1)
                        val epId = "$seasonId:$epNum"
                        episodeCmds["${source.id}:$epId"] = CachedEpisodeCmd(seasonCmd, epNum)
                        add(
                            EpisodeDto(
                                id = epId,
                                title = "Episode $epNum",
                                episodeNum = epNum,
                                containerExtension = "mp4",
                                duration = null,
                                overview = null,
                            )
                        )
                    }
                }
            } else {
                val epsJson = callPortal(source, token, "type=series&action=get_ordered_list&movie_id=${enc(seriesId)}&season_id=${enc(seasonId)}&p=1&JsHttpRequest=1-xml")
                val epsArr = epsJson.optJSONObject("js")?.optJSONArray("data") ?: JSONArray()
                buildList {
                    for (j in 0 until epsArr.length()) {
                        val eObj = epsArr.optJSONObject(j) ?: continue
                        val epId = eObj.optString("id").trim().ifEmpty { "${seasonId}_$j" }
                        val epCmd = eObj.optString("cmd").trim()
                        val epNum = eObj.optString("series_number").toIntOrNull()
                            ?: eObj.optString("number").toIntOrNull()
                            ?: (j + 1)
                        if (epCmd.isNotEmpty()) {
                            episodeCmds["${source.id}:$epId"] = CachedEpisodeCmd(epCmd, null)
                        } else if (seasonCmd.isNotEmpty()) {
                            episodeCmds["${source.id}:$epId"] = CachedEpisodeCmd(seasonCmd, epNum)
                        }
                        add(
                            EpisodeDto(
                                id = epId,
                                title = eObj.optStringOrNull("name") ?: "Episode $epNum",
                                episodeNum = epNum,
                                containerExtension = "mp4",
                                duration = eObj.optStringOrNull("time"),
                                overview = eObj.optStringOrNull("description"),
                            )
                        )
                    }
                }
            }
            seasons += SeasonDto(seasonNum, seasonName, eps)
        }
        return SeriesInfoDto(id = seriesId, name = "Series", plot = null, posterUrl = null, seasons = seasons)
    }

    fun resolveStreamUrl(source: LocalSourceConfig, kind: String, itemId: String): String {
        val epEntry = if (kind == "episode") episodeCmds["${source.id}:$itemId"] else null
        val rawCmd = when (kind) {
            "live" -> channelCmds["${source.id}:$itemId"] ?: "ffrt http://localhost/ch/$itemId"
            "episode" -> epEntry?.cmd
            else -> vodCmds["${source.id}:$itemId"]
        } ?: throw IllegalStateException("Channel command not cached — refresh source first.")
        val seriesEpNum = epEntry?.episodeNumber
        val stalkerType = if (kind == "live") "itv" else "vod"
        val cacheKey = "${source.id}|$stalkerType|$itemId|${seriesEpNum ?: ""}"
        val nowMs = System.currentTimeMillis()
        links[cacheKey]?.takeIf { it.expiresAtMs > nowMs }?.let { return it.url }

        val effectiveCmd = if (stalkerType == "itv" && rawCmd.contains("/play/live.php", ignoreCase = true)) {
            "ffrt http://localhost/ch/$itemId"
        } else {
            rawCmd
        }
        val mac = LocalAutoDetector.normalizeMac(source.macAddress)
        val cmdCandidates = buildList {
            add(effectiveCmd)
            if (stalkerType == "itv") {
                val canonical = "ffrt http://localhost/ch/$itemId"
                if (canonical != effectiveCmd) add(canonical)
            }
        }
        val seriesPart = if (seriesEpNum != null && seriesEpNum > 0) "&series=$seriesEpNum" else ""
        var lastError: Exception? = null
        for (candidateCmd in cmdCandidates) {
            val query = "type=$stalkerType&action=create_link&cmd=${enc(candidateCmd)}&mac=${enc(mac)}$seriesPart&JsHttpRequest=1-xml"
            for (attempt in 0..1) {
                val token = getToken(source, forceRefresh = attempt > 0)
                val json = try {
                    callPortal(source, token, query)
                } catch (ex: IllegalStateException) {
                    lastError = ex
                    if (attempt == 0 && (ex.message?.contains("403") == true || ex.message?.contains("401") == true)) {
                        tokens.remove(source.id)
                        continue
                    }
                    break
                }
                val lastRaw = json.optJSONObject("js")?.optString("cmd").orEmpty().trim()
                var cleaned = cleanStalkerStreamUrl(lastRaw)
                if (!cleaned.isNullOrBlank()
                    && stalkerType == "itv"
                    && cleaned.contains("/play/live.php", ignoreCase = true)
                    && (cleaned.contains("stream=&", ignoreCase = true) || cleaned.endsWith("stream=", ignoreCase = true))
                ) {
                    cleaned = Regex("""([?&])stream=(?=&|$)""", RegexOption.IGNORE_CASE)
                        .replace(cleaned, "$1stream=${enc(itemId)}")
                }
                android.util.Log.d(
                    "JellyLive",
                    "Stalker create_link kind=$kind attempt=$attempt hasUrl=${!cleaned.isNullOrBlank()} isLivePhp=${cleaned?.contains("/play/live.php", true) == true}",
                )
                if (!cleaned.isNullOrBlank()) {
                    links[cacheKey] = CachedLink(cleaned, System.currentTimeMillis() + 15_000L)
                    return cleaned
                }
            }
        }
        val fallback = cleanStalkerStreamUrl(rawCmd)
        if (!fallback.isNullOrBlank() && !fallback.contains("localhost", ignoreCase = true)) {
            android.util.Log.d("JellyLive", "Stalker using direct cmd URL fallback kind=$kind")
            links[cacheKey] = CachedLink(fallback, System.currentTimeMillis() + 15_000L)
            return fallback
        }
        throw lastError ?: IllegalStateException("Portal did not return a playable stream URL.")
    }

    private fun cleanStalkerStreamUrl(rawCmd: String?): String? {
        if (rawCmd.isNullOrBlank()) return null
        val s = rawCmd.trim()
        val httpIdx = s.indexOf("http://", ignoreCase = true)
            .takeIf { it >= 0 }
            ?: s.indexOf("https://", ignoreCase = true)
        if (httpIdx >= 0) return s.substring(httpIdx).trim()
        return null
    }

    fun getShortEpg(source: LocalSourceConfig, channelId: String, limit: Int): List<EpgEntryDto> {
        val token = getToken(source, false)
        val json = callPortal(source, token, "type=itv&action=get_short_epg&ch_id=${enc(channelId)}&size=${limit.coerceIn(1, 20)}&JsHttpRequest=1-xml")
        val arr = json.optJSONArray("js") ?: return emptyList()
        val outFmt = SimpleDateFormat("HH:mm", Locale.getDefault())
        return buildList {
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                val title = o.optString("name").trim()
                if (title.isEmpty()) continue
                val startTs = o.optLong("start_timestamp", 0L)
                val endTs = o.optLong("stop_timestamp", 0L)
                add(
                    EpgEntryDto(
                        title = title,
                        description = o.optStringOrNull("descr"),
                        start = if (startTs > 0L) outFmt.format(Date(startTs * 1000L)) else null,
                        end = if (endTs > 0L) outFmt.format(Date(endTs * 1000L)) else null,
                        startTimestamp = startTs,
                        endTimestamp = endTs,
                    )
                )
            }
        }
    }

    private fun getToken(source: LocalSourceConfig, forceRefresh: Boolean): String {
        val key = source.id
        if (!forceRefresh) {
            tokens[key]?.takeIf { it.expiresAtMs > System.currentTimeMillis() }?.let { return it.token }
        }
        val candidates = buildCandidateEndpoints(source.url)
        var lastError: Exception? = null
        for (endpoint in candidates) {
            try {
                val sep = if ('?' in endpoint) "&" else "?"
                val url = "${endpoint}${sep}type=stb&action=handshake&token=&JsHttpRequest=1-xml"
                val json = fetchJson(source, url, token = null)
                val tok = json.optJSONObject("js")?.optString("token").orEmpty().trim()
                if (tok.isNotEmpty()) {
                    resolvedEndpoints[key] = endpoint
                    tokens[key] = CachedToken(tok, System.currentTimeMillis() + 25 * 60_000L)
                    // Bind the session via get_profile so portals accept create_link play tokens
                    runCatching {
                        val profileUrl = "${endpoint}${sep}type=stb&action=get_profile&hd=1&stb_type=MAG250&auth_second_step=0&JsHttpRequest=1-xml"
                        fetchJson(source, profileUrl, tok)
                    }
                    return tok
                }
            } catch (ex: Exception) {
                lastError = ex
            }
        }
        throw lastError ?: IllegalStateException("Could not handshake with Stalker portal.")
    }

    private fun callPortal(source: LocalSourceConfig, token: String, query: String): JSONObject {
        val endpoint = resolvedEndpoints[source.id] ?: buildCandidateEndpoints(source.url).first()
        val sep = if ('?' in endpoint) "&" else "?"
        return fetchJson(source, "$endpoint$sep$query", token)
    }

    private fun fetchJson(source: LocalSourceConfig, url: String, token: String?): JSONObject {
        val mac = LocalAutoDetector.normalizeMac(source.macAddress)
        val ua = source.userAgent.trim().ifEmpty {
            "Mozilla/5.0 (QtEmbedded; U; Linux; C) AppleWebKit/533.3 (KHTML, like Gecko) MAG200 stbapp ver: 2 rev: 250 Safari/533.3"
        }
        val cookie = "mac=${enc(mac)}; stb_lang=en; timezone=UTC"
        val reqBuilder = Request.Builder()
            .url(url)
            .header("User-Agent", ua)
            .header("X-User-Agent", "Model: MAG250; Link: WiFi")
            .header("Accept", "*/*")
            .header("Cookie", cookie)
        runCatching {
            val uri = java.net.URI(url)
            val port = if (uri.port != -1) ":${uri.port}" else ""
            if (!uri.scheme.isNullOrBlank() && !uri.host.isNullOrBlank()) {
                reqBuilder.header("Referer", "${uri.scheme}://${uri.host}$port/c/")
            }
        }
        if (!token.isNullOrBlank()) reqBuilder.header("Authorization", "Bearer $token")
        http.newCall(reqBuilder.get().build()).execute().use { resp ->
            if (!resp.isSuccessful) {
                val action = Regex("""[?&]action=([^&]+)""").find(url)?.groupValues?.get(1) ?: "unknown"
                val hasCmdPrefix = Regex("""[?&]cmd=([^&]{0,18})""").find(url)?.groupValues?.get(1).orEmpty()
                android.util.Log.w("JellyLive", "Stalker HTTP ${resp.code} action=$action hasToken=${!token.isNullOrBlank()} cmdHint=${hasCmdPrefix.take(12)}")
                throw IllegalStateException("HTTP ${resp.code} from Stalker portal ($action)")
            }
            val body = resp.body?.string().orEmpty().trimStart('\uFEFF').trim()
            if (!body.startsWith("{")) throw IllegalStateException("Non-JSON response from Stalker portal")
            return JSONObject(body)
        }
    }

    private fun buildCandidateEndpoints(rawUrl: String): List<String> {
        val clean = rawUrl.trim().trimEnd('/')
        if (clean.endsWith("/portal.php", true) || clean.endsWith("/server/load.php", true)) {
            return listOf(clean)
        }
        val base = clean.removeSuffix("/c").trimEnd('/')
        return listOf(
            "$clean/portal.php",
            "$base/portal.php",
            "$base/server/load.php",
            "$base/stalker_portal/server/load.php",
        ).distinct()
    }

    fun buildStreamHeaders(source: LocalSourceConfig): Map<String, String> {
        val mac = LocalAutoDetector.normalizeMac(source.macAddress)
        val ua = source.userAgent.trim().ifEmpty {
            "Mozilla/5.0 (QtEmbedded; U; Linux; C) AppleWebKit/533.3 (KHTML, like Gecko) MAG200 stbapp ver: 2 rev: 250 Safari/533.3"
        }
        val headers = linkedMapOf(
            "User-Agent" to ua,
            "X-User-Agent" to "Model: MAG250; Link: WiFi",
            "Accept" to "*/*",
            "Cookie" to "mac=${enc(mac)}; stb_lang=en; timezone=UTC",
        )
        runCatching {
            val uri = java.net.URI(source.url.trim())
            val port = if (uri.port != -1) ":${uri.port}" else ""
            if (!uri.scheme.isNullOrBlank() && !uri.host.isNullOrBlank()) {
                headers["Referer"] = "${uri.scheme}://${uri.host}$port/c/"
            }
        }
        return headers
    }

    private fun enc(v: String): String = URLEncoder.encode(v, "UTF-8").replace("+", "%20")
    private fun JSONObject.optStringOrNull(key: String): String? {
        if (isNull(key)) return null
        return optString(key).trim().takeIf { it.isNotEmpty() && !it.equals("null", ignoreCase = true) }
    }
}
