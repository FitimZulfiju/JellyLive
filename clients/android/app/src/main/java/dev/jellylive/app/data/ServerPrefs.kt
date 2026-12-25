package dev.jellylive.app.data

import android.content.Context
import java.util.UUID

class ServerPrefs(context: Context) {
    private val prefs = context.getSharedPreferences("jellylive_prefs", Context.MODE_PRIVATE)

    var serverMode: ServerMode
        get() = ServerMode.fromKey(prefs.getString(KEY_SERVER_MODE, ServerMode.JELLYLIVE.key))
        set(value) { prefs.edit().putString(KEY_SERVER_MODE, value.key).commit() }

    var serverUrl: String
        get() = prefs.getString(KEY_SERVER_URL, "") ?: ""
        set(value) = prefs.edit().putString(KEY_SERVER_URL, value.trim().trimEnd('/')).apply()

    var lastSourceId: String
        get() = prefs.getString(KEY_LAST_SOURCE, "") ?: ""
        set(value) = prefs.edit().putString(KEY_LAST_SOURCE, value).apply()

    var playerMode: PlayerMode
        get() = PlayerMode.fromKey(prefs.getString(KEY_PLAYER_MODE, PlayerMode.JELLYLIVE.key))
        set(value) = prefs.edit().putString(KEY_PLAYER_MODE, value.key).apply()

    var jellyfinUrl: String
        get() = prefs.getString(KEY_JF_URL, "") ?: ""
        set(value) = prefs.edit().putString(KEY_JF_URL, value.trim().trimEnd('/')).apply()

    var jellyfinUsername: String
        get() = prefs.getString(KEY_JF_USER, "") ?: ""
        set(value) = prefs.edit().putString(KEY_JF_USER, value.trim()).apply()

    val deviceId: String
        get() {
            val existing = prefs.getString(KEY_DEVICE_ID, null)
            if (!existing.isNullOrBlank()) return existing
            val created = "jellylive-android-${UUID.randomUUID()}"
            prefs.edit().putString(KEY_DEVICE_ID, created).apply()
            return created
        }

    fun saveJellyfinSession(session: JellyfinSession) {
        prefs.edit()
            .putString(KEY_SERVER_MODE, ServerMode.JELLYFIN.key)
            .putString(KEY_JF_URL, session.serverUrl)
            .putString(KEY_JF_USER, session.username)
            .putString(KEY_JF_USER_ID, session.userId)
            .putString(KEY_JF_TOKEN, session.accessToken)
            .putString(KEY_JF_SERVER_NAME, session.serverName)
            .apply()
    }

    fun loadJellyfinSession(): JellyfinSession? {
        val url = prefs.getString(KEY_JF_URL, null)
        val userId = prefs.getString(KEY_JF_USER_ID, null)
        val token = prefs.getString(KEY_JF_TOKEN, null)
        if (url.isNullOrBlank() || userId.isNullOrBlank() || token.isNullOrBlank()) return null
        return JellyfinSession(
            serverUrl = url,
            serverName = prefs.getString(KEY_JF_SERVER_NAME, "Jellyfin") ?: "Jellyfin",
            userId = userId,
            username = prefs.getString(KEY_JF_USER, "") ?: "",
            accessToken = token,
            deviceId = deviceId,
        )
    }

    fun clearJellyfinSession() {
        prefs.edit()
            .remove(KEY_JF_USER_ID)
            .remove(KEY_JF_TOKEN)
            .remove(KEY_JF_SERVER_NAME)
            .apply()
    }

    fun getFavorites(): Set<String> = prefs.getStringSet(KEY_FAVORITES, emptySet())?.toSet() ?: emptySet()

    fun toggleFavorite(id: String): Set<String> {
        val next = getFavorites().toMutableSet()
        if (!next.add(id)) next.remove(id)
        prefs.edit().putStringSet(KEY_FAVORITES, next).apply()
        return next
    }

    fun getRecents(): List<String> =
        (prefs.getString(KEY_RECENTS, "") ?: "").split(",").filter { it.isNotBlank() }

    fun pushRecent(id: String): List<String> {
        val next = (listOf(id) + getRecents().filter { it != id }).take(30)
        prefs.edit().putString(KEY_RECENTS, next.joinToString(",")).apply()
        return next
    }

    fun clearRecents(): List<String> {
        prefs.edit().remove(KEY_RECENTS).apply()
        return emptyList()
    }

    var themeKey: String
        get() = prefs.getString(KEY_THEME, "default") ?: "default"
        set(value) { prefs.edit().putString(KEY_THEME, value).commit() }

    var defaultTab: String
        get() = prefs.getString(KEY_DEFAULT_TAB, "live") ?: "live"
        set(value) = prefs.edit().putString(KEY_DEFAULT_TAB, value).apply()

    var showVodTab: Boolean
        get() = prefs.getBoolean(KEY_SHOW_VOD, true)
        set(value) = prefs.edit().putBoolean(KEY_SHOW_VOD, value).apply()

    var showEpgTab: Boolean
        get() = prefs.getBoolean(KEY_SHOW_EPG, true)
        set(value) = prefs.edit().putBoolean(KEY_SHOW_EPG, value).apply()

    var epgWindowHours: Int
        get() = prefs.getInt(KEY_EPG_HOURS, 24)
        set(value) = prefs.edit().putInt(KEY_EPG_HOURS, value).apply()

    companion object {
        private const val KEY_SERVER_MODE = "server_mode"
        private const val KEY_SERVER_URL = "server_url"
        private const val KEY_LAST_SOURCE = "last_source_id"
        private const val KEY_PLAYER_MODE = "player_mode"
        private const val KEY_JF_URL = "jf_url"
        private const val KEY_JF_USER = "jf_user"
        private const val KEY_JF_USER_ID = "jf_user_id"
        private const val KEY_JF_TOKEN = "jf_token"
        private const val KEY_JF_SERVER_NAME = "jf_server_name"
        private const val KEY_DEVICE_ID = "device_id"
        private const val KEY_FAVORITES = "favorites"
        private const val KEY_RECENTS = "recents"
        private const val KEY_THEME = "theme_key"
        private const val KEY_DEFAULT_TAB = "default_tab"
        private const val KEY_SHOW_VOD = "show_vod_tab"
        private const val KEY_SHOW_EPG = "show_epg_tab"
        private const val KEY_EPG_HOURS = "epg_window_hours"
    }
}
