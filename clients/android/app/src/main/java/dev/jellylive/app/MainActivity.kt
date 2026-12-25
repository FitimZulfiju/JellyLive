package dev.jellylive.app

import android.app.PictureInPictureParams
import android.content.res.Configuration
import android.os.Build
import android.os.Bundle
import android.util.Rational
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import dev.jellylive.app.data.AppUpdateInfo
import dev.jellylive.app.data.JellyLiveApiClient
import dev.jellylive.app.data.JellyfinSession
import dev.jellylive.app.data.PlaybackTarget
import dev.jellylive.app.data.ServerInfo
import dev.jellylive.app.data.ServerMode
import dev.jellylive.app.data.ServerPrefs
import dev.jellylive.app.data.UpdateChecker
import dev.jellylive.app.data.local.LocalJellyLiveClient
import dev.jellylive.app.ui.screens.AddSourceScreen
import dev.jellylive.app.ui.screens.ConnectScreen
import dev.jellylive.app.ui.screens.HomeScreen
import dev.jellylive.app.ui.screens.PlayerScreen
import dev.jellylive.app.ui.screens.UserSettingsState
import dev.jellylive.app.ui.theme.AppTheme
import dev.jellylive.app.ui.theme.JellyAccent
import dev.jellylive.app.ui.theme.JellyBorder
import dev.jellylive.app.ui.theme.JellyLiveTheme
import dev.jellylive.app.ui.theme.JellyMuted
import dev.jellylive.app.ui.theme.JellySurface
import dev.jellylive.app.ui.theme.JellyText
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    private var isVideoPlaying = false
    private val inPipModeState = mutableStateOf(false)

    private fun buildPipParams(autoEnter: Boolean): PictureInPictureParams? {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return null
        val builder = PictureInPictureParams.Builder()
            .setAspectRatio(Rational(16, 9))
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            builder.setAutoEnterEnabled(autoEnter)
            builder.setSeamlessResizeEnabled(true)
        }
        return builder.build()
    }

    private fun updatePipState(playing: Boolean) {
        isVideoPlaying = playing
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            runCatching { buildPipParams(false)?.let { setPictureInPictureParams(it) } }
        }
    }

    private fun enterPipNow() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            runCatching { buildPipParams(false)?.let { enterPictureInPictureMode(it) } }
        }
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
    }

    override fun onPictureInPictureModeChanged(isInPictureInPictureMode: Boolean, newConfig: Configuration) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        inPipModeState.value = isInPictureInPictureMode
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            runCatching {
                requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS), 1001)
            }
        }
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
                val uriHandler = LocalUriHandler.current
                val currentVersion = remember {
                    runCatching { packageManager.getPackageInfo(packageName, 0).versionName }
                        .getOrNull()
                        ?.takeIf { it.isNotBlank() }
                        ?: "1.0"
                }
                var pendingUpdate by remember { mutableStateOf<AppUpdateInfo?>(null) }

                LaunchedEffect(Unit) {
                    UpdateChecker.checkForUpdate(currentVersion)
                        .onSuccess { info ->
                            if (info.isUpdateAvailable) pendingUpdate = info
                        }
                }

                var activeMode by remember { mutableStateOf(prefs.serverMode) }
                val localClient = remember { LocalJellyLiveClient(applicationContext) }
                var localInfo by remember { mutableStateOf<ServerInfo?>(null) }
                var client by remember { mutableStateOf<JellyLiveApiClient?>(null) }
                var serverInfo by remember { mutableStateOf<ServerInfo?>(null) }
                var jellyfinSession by remember { mutableStateOf(prefs.loadJellyfinSession()) }
                var showConnect by remember {
                    mutableStateOf(
                        when (prefs.serverMode) {
                            ServerMode.LOCAL -> false
                            ServerMode.JELLYFIN -> prefs.loadJellyfinSession() == null
                            ServerMode.JELLYLIVE -> prefs.serverUrl.isBlank()
                        }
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
                    if (activeMode == ServerMode.LOCAL && localInfo == null) {
                        localInfo = localClient.getInfo()
                    } else if (activeMode == ServerMode.JELLYLIVE && client == null && prefs.serverUrl.isNotBlank() && !showConnect) {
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

                val currentClient = when (activeMode) {
                    ServerMode.LOCAL -> localClient
                    ServerMode.JELLYLIVE -> client
                    ServerMode.JELLYFIN -> null
                }
                val currentInfo = when (activeMode) {
                    ServerMode.LOCAL -> localInfo
                    ServerMode.JELLYLIVE -> serverInfo
                    ServerMode.JELLYFIN -> null
                }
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
                            onPlayingStateChanged = ::updatePipState,
                            inPipMode = inPipModeState.value,
                            onEnterPip = ::enterPipNow,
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
                            onPlayingStateChanged = ::updatePipState,
                            inPipMode = inPipModeState.value,
                            onEnterPip = ::enterPipNow,
                        )
                    }

                    else -> {
                        val canGoBack = localInfo != null || (client != null && serverInfo != null) || jellyfinSession != null
                        if (canGoBack) BackHandler { showConnect = false }
                        ConnectScreen(
                            initialMode = activeMode,
                            initialUrl = prefs.serverUrl,
                            initialJellyfinUrl = prefs.jellyfinUrl,
                            initialJellyfinUser = prefs.jellyfinUsername,
                            deviceId = prefs.deviceId,
                            onConnectedLocal = {
                                activeMode = ServerMode.LOCAL
                                prefs.serverMode = ServerMode.LOCAL
                                scope.launch {
                                    localInfo = localClient.getInfo()
                                    showConnect = false
                                }
                            },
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

                pendingUpdate?.let { update ->
                    Dialog(onDismissRequest = { pendingUpdate = null }) {
                        Surface(
                            color = JellySurface,
                            shape = RoundedCornerShape(16.dp),
                            border = BorderStroke(1.dp, JellyBorder),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(
                                modifier = Modifier.fillMaxWidth().padding(18.dp),
                                verticalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Text(
                                    text = "Update Available",
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Bold,
                                    color = JellyText,
                                )
                                Text(
                                    text = "JellyLive v${update.latestVersion} is available (installed: v${update.currentVersion}).",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = JellyAccent,
                                )
                                if (update.releaseNotes.isNotBlank()) {
                                    Text(
                                        text = update.releaseNotes,
                                        style = MaterialTheme.typography.labelSmall,
                                        color = JellyMuted,
                                        maxLines = 6,
                                    )
                                }
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    OutlinedButton(
                                        onClick = { pendingUpdate = null },
                                        modifier = Modifier.weight(1f).height(40.dp),
                                        shape = RoundedCornerShape(10.dp),
                                    ) {
                                        Text("Later", color = JellyText)
                                    }
                                    Button(
                                        onClick = {
                                            uriHandler.openUri(update.apkUrl.ifBlank { update.releaseUrl })
                                            pendingUpdate = null
                                        },
                                        modifier = Modifier.weight(1.3f).height(40.dp),
                                        shape = RoundedCornerShape(10.dp),
                                    ) {
                                        Text("Download APK", fontWeight = FontWeight.SemiBold)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
