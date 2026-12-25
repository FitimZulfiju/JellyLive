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

class JellyfinClient(private val deviceId: String) {
    private val http = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(25, TimeUnit.SECONDS)
        .build()

    suspend fun authenticateByName(rawUrl: String, username: String, password: String): JellyfinSession =
        withContext(Dispatchers.IO) {
            val baseUrl = JellyLiveApiClient.normalizeBaseUrl(rawUrl)
            val serverName = runCatching {
                val info = getJson("$baseUrl/System/Info/Public", null)
                info.optString("ServerName", "Jellyfin")
            }.getOrDefault("Jellyfin")

            val payload = JSONObject()
                .put("Username", username.trim())
                .put("Pw", password)
            val req = Request.Builder()
                .url("$baseUrl/Users/AuthenticateByName")
                .header("Authorization", buildAuthHeader(deviceId, null))
                .post(payload.toString().toRequestBody("application/json; charset=utf-8".toMediaType()))
                .build()

            http.newCall(req).execute().use { resp ->
                val body = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    throw IllegalStateException(
                        if (resp.code == 401) "Invalid Jellyfin username or password."
                        else "Jellyfin returned HTTP ${resp.code}."
                    )
                }
                val json = JSONObject(body)
                val token = json.optString("AccessToken")
                val user = json.optJSONObject("User") ?: JSONObject()
                val userId = user.optString("Id")
                val resolvedName = user.optString("Name", username.trim())
                if (token.isBlank() || userId.isBlank()) {
                    throw IllegalStateException("Unexpected Jellyfin login response.")
                }
                JellyfinSession(
                    serverUrl = baseUrl,
                    serverName = serverName,
                    userId = userId,
                    username = resolvedName,
                    accessToken = token,
                    deviceId = deviceId,
                )
            }
        }

    suspend fun getLiveChannels(session: JellyfinSession): List<ChannelDto> = withContext(Dispatchers.IO) {
        val url = "${session.serverUrl}/LiveTv/Channels?UserId=${enc(session.userId)}&EnableImages=true&Limit=500"
        val arr = getJson(url, session.accessToken).optJSONArray("Items") ?: JSONArray()
        buildList {
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                val id = o.optString("Id")
                val img = if (o.optJSONObject("ImageTags")?.has("Primary") == true) {
                    "${session.serverUrl}/Items/${enc(id)}/Images/Primary?api_key=${enc(session.accessToken)}"
                } else null
                add(
                    ChannelDto(
                        id = id,
                        name = o.optString("Name", "Channel"),
                        number = o.optString("ChannelNumber").takeIf { it.isNotBlank() && it != "null" },
                        categoryId = "live",
                        categoryName = "Live TV",
                        logoUrl = img,
                    )
                )
            }
        }
    }

    suspend fun getItems(session: JellyfinSession, itemType: String): List<VodItemDto> = withContext(Dispatchers.IO) {
        val url = "${session.serverUrl}/Users/${enc(session.userId)}/Items" +
            "?IncludeItemTypes=${enc(itemType)}&Recursive=true" +
            "&Fields=ProductionYear,CommunityRating,RunTimeTicks,Overview&Limit=300"
        val arr = getJson(url, session.accessToken).optJSONArray("Items") ?: JSONArray()
        buildList {
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                val id = o.optString("Id")
                val ticks = o.optLong("RunTimeTicks", 0L)
                val dur = if (ticks > 0L) "${ticks / 600_000_000L} min" else null
                val img = if (o.optJSONObject("ImageTags")?.has("Primary") == true) {
                    "${session.serverUrl}/Items/${enc(id)}/Images/Primary?maxWidth=360&api_key=${enc(session.accessToken)}"
                } else null
                val rating = if (!o.isNull("CommunityRating")) "%.1f".format(o.optDouble("CommunityRating")) else null
                add(
                    VodItemDto(
                        id = id,
                        name = o.optString("Name", "Untitled"),
                        categoryId = itemType.lowercase(),
                        categoryName = itemType,
                        posterUrl = img,
                        year = if (!o.isNull("ProductionYear")) o.optInt("ProductionYear").toString() else null,
                        rating = rating,
                        plot = o.optString("Overview").takeIf { it.isNotBlank() && it != "null" },
                        duration = dur,
                        containerExtension = null,
                    )
                )
            }
        }
    }

    suspend fun getSeriesEpisodes(session: JellyfinSession, seriesId: String, seriesName: String): SeriesInfoDto =
        withContext(Dispatchers.IO) {
            val url = "${session.serverUrl}/Shows/${enc(seriesId)}/Episodes?UserId=${enc(session.userId)}&Fields=RunTimeTicks"
            val arr = getJson(url, session.accessToken).optJSONArray("Items") ?: JSONArray()
            val bySeason = linkedMapOf<Int, MutableList<EpisodeDto>>()
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                val seasonNum = o.optInt("ParentIndexNumber", 1)
                val epNum = o.optInt("IndexNumber", i + 1)
                val ticks = o.optLong("RunTimeTicks", 0L)
                val dur = if (ticks > 0L) "${ticks / 600_000_000L} min" else null
                bySeason.getOrPut(seasonNum) { mutableListOf() }.add(
                    EpisodeDto(
                        id = o.optString("Id"),
                        title = o.optString("Name", "Episode $epNum"),
                        episodeNum = epNum,
                        containerExtension = null,
                        duration = dur,
                    )
                )
            }
            val seasons = bySeason.entries.sortedBy { it.key }.map { (num, eps) ->
                SeasonDto(
                    seasonNumber = num,
                    name = "Season $num",
                    episodes = eps.sortedBy { it.episodeNum },
                )
            }
            SeriesInfoDto(id = seriesId, name = seriesName, plot = null, posterUrl = null, seasons = seasons)
        }

    fun buildPlaybackUrl(session: JellyfinSession, itemId: String, isLive: Boolean): String {
        val base = session.serverUrl
        val key = enc(session.accessToken)
        return if (isLive) {
            "$base/Videos/${enc(itemId)}/master.m3u8?api_key=$key&MediaSourceId=${enc(itemId)}&VideoCodec=h264&AudioCodec=aac"
        } else {
            "$base/Videos/${enc(itemId)}/stream?static=true&api_key=$key"
        }
    }

    private fun getJson(url: String, token: String?): JSONObject {
        val builder = Request.Builder().url(url).get()
            .header("Authorization", buildAuthHeader(deviceId, token))
        http.newCall(builder.build()).execute().use { resp ->
            val body = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) throw IllegalStateException("HTTP ${resp.code} from Jellyfin")
            return JSONObject(body.ifBlank { "{}" })
        }
    }

    companion object {
        fun buildAuthHeader(deviceId: String, token: String?): String {
            val parts = mutableListOf(
                "Client=\"JellyLive\"",
                "Device=\"Android\"",
                "DeviceId=\"$deviceId\"",
                "Version=\"1.1\"",
            )
            if (!token.isNullOrBlank()) parts += "Token=\"$token\""
            return "MediaBrowser ${parts.joinToString(", ")}"
        }

        private fun enc(value: String): String = URLEncoder.encode(value, "UTF-8").replace("+", "%20")
    }
}
