package dev.jellylive.app.data.local

import android.net.Uri
import dev.jellylive.app.data.SourceDetectResult

object LocalAutoDetector {
    private val macRegex = Regex("""\b(?:[0-9A-Fa-f]{2}[:\-]){5}[0-9A-Fa-f]{2}\b""")
    private val urlRegex = Regex("""https?://[^\s"'<>]+""", RegexOption.IGNORE_CASE)
    private val userLabelRegex = Regex("""(?:user(?:name)?)\s*[:=]\s*([^\s,;]+)""", RegexOption.IGNORE_CASE)
    private val passLabelRegex = Regex("""(?:pass(?:word)?)\s*[:=]\s*([^\s,;]+)""", RegexOption.IGNORE_CASE)

    fun detect(rawUrl: String?): SourceDetectResult {
        val input = rawUrl?.trim().orEmpty()
        if (input.isEmpty()) {
            return SourceDetectResult(0, "M3u", "", "", "", "", "Empty URL")
        }

        val macMatch = macRegex.find(input)
        val urlMatch = urlRegex.find(input)
        if (macMatch != null && urlMatch != null) {
            val portalUrl = urlMatch.value.trim().trimEnd(',', ';')
            val mac = normalizeMac(macMatch.value)
            return SourceDetectResult(
                type = 2,
                typeName = "Stalker",
                url = portalUrl,
                username = "",
                password = "",
                macAddress = mac,
                reason = "Detected Stalker Portal URL + MAC address.",
            )
        }

        val userLabel = userLabelRegex.find(input)
        val passLabel = passLabelRegex.find(input)
        if (urlMatch != null && userLabel != null && passLabel != null && '\n' in input) {
            val foundUrl = urlMatch.value.trim().trimEnd(',', ';')
            return SourceDetectResult(
                type = 1,
                typeName = "Xtream",
                url = foundUrl,
                username = userLabel.groupValues[1].trim(),
                password = passLabel.groupValues[1].trim(),
                macAddress = "",
                reason = "Detected Xtream Codes credentials - converted automatically.",
            )
        }

        val uri = runCatching { Uri.parse(input) }.getOrNull()
        val scheme = uri?.scheme?.lowercase()
        if (uri != null && (scheme == "http" || scheme == "https") && !uri.host.isNullOrBlank()) {
            val path = uri.path?.lowercase().orEmpty()
            val user = uri.getQueryParameter("username")?.trim().orEmpty()
            val pass = uri.getQueryParameter("password")?.trim().orEmpty()

            val looksLikeXtream = path.endsWith("/get.php")
                || path.endsWith("/player_api.php")
                || path.endsWith("/xmltv.php")

            if (looksLikeXtream && user.isNotEmpty() && pass.isNotEmpty()) {
                val port = uri.port
                val isDefaultPort = port == -1 || (scheme == "http" && port == 80) || (scheme == "https" && port == 443)
                val baseUri = if (isDefaultPort) "$scheme://${uri.host}" else "$scheme://${uri.host}:$port"
                return SourceDetectResult(
                    type = 1,
                    typeName = "Xtream",
                    url = baseUri,
                    username = user,
                    password = pass,
                    macAddress = "",
                    reason = "Detected Xtream Codes credentials - converted automatically.",
                )
            }

            if (path.endsWith("/portal.php")
                || path.endsWith("/server/load.php")
                || path == "/c"
                || path.endsWith("/c/")
            ) {
                return SourceDetectResult(
                    type = 2,
                    typeName = "Stalker",
                    url = input,
                    username = "",
                    password = "",
                    macAddress = "",
                    reason = "Detected Stalker Portal URL - enter your MAC address.",
                )
            }
        }

        return SourceDetectResult(
            type = 0,
            typeName = "M3u",
            url = input,
            username = "",
            password = "",
            macAddress = "",
            reason = "Detected M3U playlist URL.",
        )
    }

    fun looksLikeXtreamM3uUrl(rawUrl: String?): Boolean = detect(rawUrl).type == 1

    fun normalizeMac(raw: String): String {
        val hex = raw.uppercase().filter { it in '0'..'9' || it in 'A'..'F' }
        if (hex.length != 12) return raw.trim().uppercase().replace('-', ':')
        return hex.chunked(2).joinToString(":")
    }
}
