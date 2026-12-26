package dev.jellylive.app.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class JellyLiveApiClientTest {

    @Test
    fun normalizeBaseUrl_handlesSchemesAndSlashes() {
        assertEquals("", JellyLiveApiClient.normalizeBaseUrl("   "))
        assertEquals("http://192.168.1.4:8080", JellyLiveApiClient.normalizeBaseUrl("192.168.1.4:8080/"))
        assertEquals("http://192.168.1.4:8080", JellyLiveApiClient.normalizeBaseUrl("  http://192.168.1.4:8080///  "))
        assertEquals("https://tv.example.com", JellyLiveApiClient.normalizeBaseUrl("https://tv.example.com/"))
    }

    @Test
    fun parseDurationSeconds_parsesValidFormatsAndRejectsInvalid() {
        assertEquals(3661.0, JellyLiveApiClient.parseDurationSeconds("01:01:01")!!, 0.001)
        assertEquals(125.0, JellyLiveApiClient.parseDurationSeconds("02:05")!!, 0.001)
        assertEquals(5700.0, JellyLiveApiClient.parseDurationSeconds("95 min")!!, 0.001)
        assertEquals(5400.0, JellyLiveApiClient.parseDurationSeconds("90")!!, 0.001)
        assertNull(JellyLiveApiClient.parseDurationSeconds("N/a"))
        assertNull(JellyLiveApiClient.parseDurationSeconds(""))
        assertNull(JellyLiveApiClient.parseDurationSeconds(null))
        assertNull(JellyLiveApiClient.parseDurationSeconds("bad"))
        assertNull(JellyLiveApiClient.parseDurationSeconds("00:00:00"))
    }

    @Test
    fun buildStreamUrl_buildsLiveVodAndEncodesParams() {
        val client = JellyLiveApiClient("http://192.168.1.4:8080/")

        val live = PlaybackTarget(
            sourceId = "src 1",
            sourceName = "Test",
            kind = "live",
            itemId = "ch/1",
            title = "Channel 1",
            ext = "ts",
            isLive = true,
        )
        assertEquals(
            "http://192.168.1.4:8080/api/stream/src%201/live/ch%2F1?ext=ts",
            client.buildStreamUrl(live, audioAac = true),
        )

        val vod = PlaybackTarget(
            sourceId = "src1",
            sourceName = "Test",
            kind = "vod",
            itemId = "42",
            title = "Movie",
            ext = "mkv",
            isLive = false,
        )
        assertEquals(
            "http://192.168.1.4:8080/api/stream/src1/vod/42?ext=mkv",
            client.buildStreamUrl(vod, audioAac = false),
        )
        assertEquals(
            "http://192.168.1.4:8080/api/stream/src1/vod/42?ext=mkv&audio=aac",
            client.buildStreamUrl(vod, audioAac = true),
        )
    }

    @Test
    fun initialMimeType_selectsHlsForExtensionlessLive() {
        val m3uLive = PlaybackTarget("s", "S", "live", "1", "Ch", ext = null, isLive = true)
        val tsLive = PlaybackTarget("s", "S", "live", "1", "Ch", ext = "ts", isLive = true)
        val vod = PlaybackTarget("s", "S", "vod", "1", "Mov", ext = "mkv", isLive = false)
        assertEquals("application/x-mpegURL", JellyLiveApiClient.initialMimeType(m3uLive))
        assertEquals("video/mp2t", JellyLiveApiClient.initialMimeType(tsLive))
        assertNull(JellyLiveApiClient.initialMimeType(vod))
    }

    @Test
    fun playerMode_fromKey_defaultsToJellyLive() {
        assertEquals(PlayerMode.JELLYLIVE, PlayerMode.fromKey("jellylive"))
        assertEquals(PlayerMode.NATIVE, PlayerMode.fromKey("native"))
        assertEquals(PlayerMode.EXTERNAL, PlayerMode.fromKey("external"))
        assertEquals(PlayerMode.JELLYLIVE, PlayerMode.fromKey("unknown"))
        assertEquals(PlayerMode.JELLYLIVE, PlayerMode.fromKey(null))
    }

    @Test
    fun jellyfinClient_buildsAuthHeaderAndPlaybackUrls() {
        val anonHeader = JellyfinClient.buildAuthHeader("dev-1", null)
        assertEquals(
            "MediaBrowser Client=\"JellyLive\", Device=\"Android\", DeviceId=\"dev-1\", Version=\"1.2\"",
            anonHeader,
        )
        val authHeader = JellyfinClient.buildAuthHeader("dev-1", "tok123")
        assertEquals(true, authHeader.contains("Token=\"tok123\""))

        val session = JellyfinSession("http://192.168.1.4:8097", "Sandbox", "u1", "fitim", "tok123", "dev-1")
        val client = JellyfinClient("dev-1")
        assertEquals(
            "http://192.168.1.4:8097/Videos/abc/master.m3u8?api_key=tok123&MediaSourceId=abc&VideoCodec=h264&AudioCodec=aac",
            client.buildPlaybackUrl(session, "abc", isLive = true),
        )
        assertEquals(
            "http://192.168.1.4:8097/Videos/xyz/stream?static=true&api_key=tok123",
            client.buildPlaybackUrl(session, "xyz", isLive = false),
        )
    }

    @Test
    fun appTheme_fromKey_mapsAllThemesAndDefaults() {
        assertEquals(dev.jellylive.app.ui.theme.AppTheme.DEFAULT, dev.jellylive.app.ui.theme.AppTheme.fromKey("default"))
        assertEquals(dev.jellylive.app.ui.theme.AppTheme.MIDNIGHT, dev.jellylive.app.ui.theme.AppTheme.fromKey("midnight"))
        assertEquals(dev.jellylive.app.ui.theme.AppTheme.SLATE, dev.jellylive.app.ui.theme.AppTheme.fromKey("slate"))
        assertEquals(dev.jellylive.app.ui.theme.AppTheme.CRIMSON, dev.jellylive.app.ui.theme.AppTheme.fromKey("crimson"))
        assertEquals(dev.jellylive.app.ui.theme.AppTheme.NORDIC, dev.jellylive.app.ui.theme.AppTheme.fromKey("nordic"))
        assertEquals(dev.jellylive.app.ui.theme.AppTheme.DAYLIGHT, dev.jellylive.app.ui.theme.AppTheme.fromKey("daylight"))
        assertEquals(true, dev.jellylive.app.ui.theme.AppTheme.DAYLIGHT.palette.isLight)
        assertEquals(dev.jellylive.app.ui.theme.AppTheme.DEFAULT, dev.jellylive.app.ui.theme.AppTheme.fromKey("unknown"))
    }
}
