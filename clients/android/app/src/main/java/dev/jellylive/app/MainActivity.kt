package dev.jellylive.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.*
import dev.jellylive.app.data.JellyLiveApiClient
import dev.jellylive.app.data.JellyfinSession
import dev.jellylive.app.data.PlaybackTarget
import dev.jellylive.app.data.ServerInfo
import dev.jellylive.app.data.ServerMode
import dev.jellylive.app.data.ServerPrefs
import dev.jellylive.app.ui.screens.AddSourceScreen
import dev.jellylive.app.ui.screens.ConnectScreen
import dev.jellylive.app.ui.screens.HomeScreen
import dev.jellylive.app.ui.screens.PlayerScreen
import dev.jellylive.app.ui.screens.UserSettingsState
import dev.jellylive.app.ui.theme.AppTheme
import dev.jellylive.app.ui.theme.JellyLiveTheme
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val prefs = ServerPrefs(applicationContext)

        setContent {
            var settings by remember {
                mutableStateOf(
                    UserSettingsState(
                        theme = AppTheme.fromKey(prefs.themeKey),
                        playerMode = prefs.playerMode,
                        defaultTab = prefs.defaultTab,
                        showVodTab = prefs.showVodTab,
                        showEpgTab = prefs.showEpgTab,
                        epgWindowHours = prefs.epgWindowHours,
                    )
                )
            }

            fun saveSettings(next: UserSettingsState) {
                settings = next
                prefs.themeKey = next.theme.key
                prefs.playerMode = next.playerMode
                prefs.defaultTab = next.defaultTab
                prefs.showVodTab = next.showVodTab
                prefs.showEpgTab = next.showEpgTab
                prefs.epgWindowHours = next.epgWindowHours
            }

            JellyLiveTheme(theme = settings.theme) {
                val scope = rememberCoroutineScope()
                var activeMode by remember { mutableStateOf(prefs.serverMode) }
                var client by remember { mutableStateOf<JellyLiveApiClient?>(null) }
                var serverInfo by remember { mutableStateOf<ServerInfo?>(null) }
                var jellyfinSession by remember { mutableStateOf(prefs.loadJellyfinSession()) }
                var showConnect by remember {
                    mutableStateOf(
                        if (prefs.serverMode == ServerMode.JELLYFIN) prefs.loadJellyfinSession() == null
                        else prefs.serverUrl.isBlank()
                    )
                }
                var playing by remember { mutableStateOf<PlaybackTarget?>(null) }
                var playlist by remember { mutableStateOf<List<PlaybackTarget>>(emptyList()) }
                var showAddSource by remember { mutableStateOf(false) }
                var isFirstSource by remember { mutableStateOf(false) }
                var activeSourceId by remember { mutableStateOf(prefs.lastSourceId) }
                var favorites by remember { mutableStateOf(prefs.getFavorites()) }
                var recents by remember { mutableStateOf(prefs.getRecents()) }

                LaunchedEffect(activeMode, prefs.serverUrl) {
                    if (activeMode == ServerMode.JELLYLIVE && client == null && prefs.serverUrl.isNotBlank() && !showConnect) {
                        runCatching {
                            val c = JellyLiveApiClient(prefs.serverUrl)
                            c to c.getInfo()
                        }.onSuccess { (c, info) ->
                            client = c; serverInfo = info
                        }.onFailure { showConnect = true }
                    }
                }

                fun switchToJellyLive() {
                    val savedUrl = prefs.serverUrl
                    if (savedUrl.isBlank()) { activeMode = ServerMode.JELLYLIVE; showConnect = true; return }
                    activeMode = ServerMode.JELLYLIVE
                    prefs.serverMode = ServerMode.JELLYLIVE
                    showAddSource = false; isFirstSource = false
                    if (client != null && serverInfo != null) { showConnect = false; return }
                    scope.launch {
                        runCatching {
                            val c = JellyLiveApiClient(savedUrl)
                            c to c.getInfo()
                        }.onSuccess { (c, info) ->
                            client = c; serverInfo = info; showConnect = false
                        }.onFailure { showConnect = true }
                    }
                }

                fun switchToJellyfin() {
                    val saved = jellyfinSession ?: prefs.loadJellyfinSession()
                    activeMode = ServerMode.JELLYFIN
                    showAddSource = false; isFirstSource = false
                    if (saved != null) {
                        jellyfinSession = saved; prefs.serverMode = ServerMode.JELLYFIN; showConnect = false
                    } else {
                        showConnect = true
                    }
                }

                val currentClient = if (activeMode == ServerMode.JELLYLIVE) client else null
                val currentInfo = if (activeMode == ServerMode.JELLYLIVE) serverInfo else null
                val currentJf = if (activeMode == ServerMode.JELLYFIN) jellyfinSession else null
                val currentTarget = playing

                when {
                    currentTarget != null && (currentClient != null || currentJf != null) -> {
                        BackHandler { playing = null }
                        val idx = playlist.indexOfFirst {
                            it.sourceId == currentTarget.sourceId && it.kind == currentTarget.kind && it.itemId == currentTarget.itemId
                        }
                        val prevTarget = if (idx > 0) playlist[idx - 1] else null
                        val nextTarget = if (idx in 0 until playlist.lastIndex) playlist[idx + 1] else null

                        PlayerScreen(
                            client = currentClient,
                            target = currentTarget,
                            playerMode = settings.playerMode,
                            onPlayerModeChange = { saveSettings(settings.copy(playerMode = it)) },
                            onBack = { playing = null },
                            onPrev = prevTarget?.let { p -> { playing = p } },
                            onNext = nextTarget?.let { n -> { playing = n } },
                        )
                    }

                    currentClient != null && showAddSource && !showConnect -> {
                        BackHandler(enabled = !isFirstSource) { showAddSource = false }
                        AddSourceScreen(
                            client = currentClient,
                            isFirstSource = isFirstSource,
                            onSaved = { newId ->
                                if (newId.isNotBlank()) { activeSourceId = newId; prefs.lastSourceId = newId }
                                isFirstSource = false; showAddSource = false
                            },
                            onBack = if (!isFirstSource) ({ showAddSource = false }) else null,
                            onChangeServer = { showAddSource = false; isFirstSource = false; showConnect = true },
                        )
                    }

                    !showConnect && ((currentClient != null && currentInfo != null) || currentJf != null) -> {
                        HomeScreen(
                            client = currentClient,
                            jellyfinSession = currentJf,
                            serverInfo = currentInfo,
                            initialSourceId = activeSourceId,
                            settings = settings,
                            favorites = favorites,
                            recents = recents,
                            onToggleFavorite = { id -> favorites = prefs.toggleFavorite(id) },
                            onPushRecent = { id -> recents = prefs.pushRecent(id) },
                            onClearRecents = { recents = prefs.clearRecents() },
                            onSaveSettings = ::saveSettings,
                            onSourceSelected = { activeSourceId = it; prefs.lastSourceId = it },
                            onPlay = { target, queue -> playlist = queue; playing = target },
                            onAddSource = { isFirstSource = false; showAddSource = true },
                            onRequireAddSource = { isFirstSource = true; showAddSource = true },
                            savedJellyLiveUrl = prefs.serverUrl,
                            savedJellyfinLabel = jellyfinSession?.let { "${it.serverName} · ${it.username}" },
                            onSwitchToJellyLive = ::switchToJellyLive,
                            onSwitchToJellyfin = ::switchToJellyfin,
                            onChangeServer = {
                                playing = null; playlist = emptyList()
                                showAddSource = false; isFirstSource = false; showConnect = true
                            },
                        )
                    }

                    else -> {
                        val canGoBack = (client != null && serverInfo != null) || jellyfinSession != null
                        if (canGoBack) BackHandler { showConnect = false }
                        ConnectScreen(
                            initialMode = activeMode,
                            initialUrl = prefs.serverUrl,
                            initialJellyfinUrl = prefs.jellyfinUrl,
                            initialJellyfinUser = prefs.jellyfinUsername,
                            deviceId = prefs.deviceId,
                            onConnectedServer = { connectedClient, info ->
                                activeMode = ServerMode.JELLYLIVE
                                prefs.serverMode = ServerMode.JELLYLIVE
                                prefs.serverUrl = connectedClient.baseUrl
                                client = connectedClient; serverInfo = info; showConnect = false
                            },
                            onConnectedJellyfin = { session ->
                                activeMode = ServerMode.JELLYFIN
                                prefs.saveJellyfinSession(session)
                                jellyfinSession = session; showConnect = false
                            },
                            onBack = if (canGoBack) ({ showConnect = false }) else null,
                        )
                    }
                }
            }
        }
    }
}
