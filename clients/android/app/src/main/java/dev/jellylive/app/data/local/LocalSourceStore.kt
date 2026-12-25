package dev.jellylive.app.data.local

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest
import java.util.UUID

data class LocalSourceConfig(
    val id: String = UUID.randomUUID().toString().replace("-", "").take(12),
    val name: String,
    val type: Int, // 0 = M3u, 1 = Xtream, 2 = Stalker
    val url: String,
    val username: String = "",
    val password: String = "",
    val macAddress: String = "",
    val enabled: Boolean = true,
    val userAgent: String = "",
    val disabledCategoryIds: Set<String> = emptySet(),
    val disabledItemIds: Set<String> = emptySet(),
) {
    val typeName: String
        get() = when (type) {
            1 -> "Xtream"
            2 -> "Stalker"
            else -> "M3u"
        }
}

class LocalSourceStore(context: Context) {
    private val prefs = context.getSharedPreferences("jellylive_local_server", Context.MODE_PRIVATE)

    @Synchronized
    fun getSources(): List<LocalSourceConfig> {
        val raw = prefs.getString(KEY_SOURCES, null) ?: return emptyList()
        return runCatching {
            val arr = JSONArray(raw)
            buildList {
                for (i in 0 until arr.length()) {
                    val o = arr.getJSONObject(i)
                    add(
                        LocalSourceConfig(
                            id = o.optString("id").ifBlank { UUID.randomUUID().toString().replace("-", "").take(12) },
                            name = o.optString("name", "IPTV Source"),
                            type = o.optInt("type", 0),
                            url = o.optString("url", ""),
                            username = o.optString("username", ""),
                            password = o.optString("password", ""),
                            macAddress = o.optString("macAddress", ""),
                            enabled = o.optBoolean("enabled", true),
                            userAgent = o.optString("userAgent", ""),
                            disabledCategoryIds = stringSet(o.optJSONArray("disabledCategoryIds")),
                            disabledItemIds = stringSet(o.optJSONArray("disabledItemIds")),
                        )
                    )
                }
            }
        }.getOrDefault(emptyList())
    }

    @Synchronized
    fun getSource(id: String): LocalSourceConfig? =
        getSources().firstOrNull { it.id == id }

    @Synchronized
    fun saveSource(source: LocalSourceConfig): String {
        val list = getSources().toMutableList()
        val idx = list.indexOfFirst { it.id == source.id }
        if (idx >= 0) {
            list[idx] = source
        } else {
            list.add(source)
        }
        writeSources(list)
        return source.id
    }

    @Synchronized
    fun deleteSource(sourceId: String): Boolean {
        val list = getSources().toMutableList()
        val removed = list.removeAll { it.id == sourceId }
        if (removed) writeSources(list)
        return removed
    }

    @Synchronized
    fun saveFilters(sourceId: String, disabledCategoryIds: Set<String>, disabledItemIds: Set<String>) {
        val list = getSources().toMutableList()
        val idx = list.indexOfFirst { it.id == sourceId }
        if (idx < 0) throw IllegalStateException("Source not found.")
        list[idx] = list[idx].copy(
            disabledCategoryIds = disabledCategoryIds,
            disabledItemIds = disabledItemIds,
        )
        writeSources(list)
    }

    @Synchronized
    fun hasPin(): Boolean = !prefs.getString(KEY_FILTER_PIN_HASH, null).isNullOrBlank()

    @Synchronized
    fun verifyPin(pin: String): Boolean {
        val saved = prefs.getString(KEY_FILTER_PIN_HASH, null) ?: return true
        if (saved.isBlank()) return true
        return saved == sha256Hex(pin.trim())
    }

    @Synchronized
    fun updatePin(currentPin: String?, newPin: String): Boolean {
        if (hasPin() && !verifyPin(currentPin.orEmpty())) {
            throw IllegalStateException("Current PIN is incorrect.")
        }
        val cleaned = newPin.trim()
        if (cleaned.isEmpty()) {
            prefs.edit().remove(KEY_FILTER_PIN_HASH).apply()
            return false
        }
        prefs.edit().putString(KEY_FILTER_PIN_HASH, sha256Hex(cleaned)).apply()
        return true
    }

    private fun writeSources(list: List<LocalSourceConfig>) {
        val arr = JSONArray()
        for (s in list) {
            arr.put(
                JSONObject()
                    .put("id", s.id)
                    .put("name", s.name)
                    .put("type", s.type)
                    .put("url", s.url)
                    .put("username", s.username)
                    .put("password", s.password)
                    .put("macAddress", s.macAddress)
                    .put("enabled", s.enabled)
                    .put("userAgent", s.userAgent)
                    .put("disabledCategoryIds", JSONArray(s.disabledCategoryIds.toList()))
                    .put("disabledItemIds", JSONArray(s.disabledItemIds.toList()))
            )
        }
        prefs.edit().putString(KEY_SOURCES, arr.toString()).apply()
    }

    private fun stringSet(arr: JSONArray?): Set<String> {
        if (arr == null) return emptySet()
        return buildSet {
            for (i in 0 until arr.length()) {
                val v = arr.optString(i)
                if (v.isNotBlank()) add(v)
            }
        }
    }

    companion object {
        private const val KEY_SOURCES = "local_sources_json"
        private const val KEY_FILTER_PIN_HASH = "local_filter_pin_hash"

        internal fun sha256Hex(input: String): String {
            val bytes = MessageDigest.getInstance("SHA-256").digest(input.toByteArray(Charsets.UTF_8))
            return bytes.joinToString("") { "%02x".format(it) }
        }
    }
}
