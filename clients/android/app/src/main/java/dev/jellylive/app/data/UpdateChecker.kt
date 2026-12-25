package dev.jellylive.app.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.util.concurrent.TimeUnit

data class AppUpdateInfo(
    val latestVersion: String,
    val currentVersion: String,
    val apkUrl: String,
    val releaseUrl: String,
    val releaseNotes: String,
    val isUpdateAvailable: Boolean,
)

object UpdateChecker {
    private const val LATEST_RELEASE_API = "https://api.github.com/repos/FitimZulfiju/JellyLive/releases/latest"
    private const val RELEASES_PAGE = "https://github.com/FitimZulfiju/JellyLive/releases/latest"
    private val apkVersionRegex = Regex("""jellylive-android-v(\d+(?:\.\d+)*)\.apk""", RegexOption.IGNORE_CASE)

    private val http = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(12, TimeUnit.SECONDS)
        .build()

    suspend fun checkForUpdate(currentVersion: String): Result<AppUpdateInfo> = withContext(Dispatchers.IO) {
        runCatching {
            val req = Request.Builder()
                .url(LATEST_RELEASE_API)
                .header("Accept", "application/vnd.github+json")
                .header("User-Agent", "JellyLive-Android/$currentVersion")
                .get()
                .build()
            http.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) throw IllegalStateException("GitHub returned HTTP ${resp.code}")
                val json = JSONObject(resp.body?.string().orEmpty())
                val htmlUrl = json.optString("html_url").ifBlank { RELEASES_PAGE }
                val body = json.optString("body").trim()
                val assets = json.optJSONArray("assets")

                var apkVersion = ""
                var apkUrl = ""
                if (assets != null) {
                    for (i in 0 until assets.length()) {
                        val asset = assets.optJSONObject(i) ?: continue
                        val name = asset.optString("name")
                        val match = apkVersionRegex.find(name) ?: continue
                        apkVersion = match.groupValues[1]
                        apkUrl = asset.optString("browser_download_url")
                        break
                    }
                }

                if (apkVersion.isBlank()) {
                    return@use AppUpdateInfo(
                        latestVersion = currentVersion,
                        currentVersion = currentVersion,
                        apkUrl = "",
                        releaseUrl = htmlUrl,
                        releaseNotes = "",
                        isUpdateAvailable = false,
                    )
                }

                val available = compareVersions(apkVersion, currentVersion) > 0
                AppUpdateInfo(
                    latestVersion = apkVersion,
                    currentVersion = currentVersion,
                    apkUrl = apkUrl.ifBlank { htmlUrl },
                    releaseUrl = htmlUrl,
                    releaseNotes = body.lineSequence()
                        .filter { it.isNotBlank() }
                        .take(8)
                        .joinToString("\n"),
                    isUpdateAvailable = available,
                )
            }
        }
    }

    internal fun compareVersions(a: String, b: String): Int {
        val pa = a.trim().removePrefix("v").split('.').map { it.toIntOrNull() ?: 0 }
        val pb = b.trim().removePrefix("v").split('.').map { it.toIntOrNull() ?: 0 }
        val len = maxOf(pa.size, pb.size)
        for (i in 0 until len) {
            val va = pa.getOrElse(i) { 0 }
            val vb = pb.getOrElse(i) { 0 }
            if (va != vb) return va.compareTo(vb)
        }
        return 0
    }
}
