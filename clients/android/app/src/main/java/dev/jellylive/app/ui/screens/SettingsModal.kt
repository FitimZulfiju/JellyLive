package dev.jellylive.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import dev.jellylive.app.data.AppUpdateInfo
import dev.jellylive.app.data.PlayerMode
import dev.jellylive.app.data.SourceDto
import dev.jellylive.app.data.UpdateChecker
import dev.jellylive.app.ui.theme.*
import kotlinx.coroutines.launch

data class UserSettingsState(
    val theme: AppTheme,
    val playerMode: PlayerMode,
    val defaultTab: String,
    val showVodTab: Boolean,
    val showEpgTab: Boolean,
    val epgWindowHours: Int,
)

@Composable
fun SettingsModal(
    initial: UserSettingsState,
    recentCount: Int,
    isJellyfinMode: Boolean,
    savedJellyfinLabel: String?,
    sources: List<SourceDto> = emptyList(),
    activeSourceId: String = "",
    onDeleteSource: ((SourceDto) -> Unit)? = null,
    onSave: (UserSettingsState) -> Unit,
    onRefreshEpg: suspend () -> Result<String>,
    onClearRecents: () -> Unit,
    onSwitchToJellyLive: () -> Unit,
    onSwitchToJellyfin: () -> Unit,
    onAddSource: () -> Unit,
    onManageServers: () -> Unit,
    onDismiss: () -> Unit,
) {
    var draft by remember(initial) { mutableStateOf(initial) }
    var showPlayerMenu by remember { mutableStateOf(false) }
    var showEpgMenu by remember { mutableStateOf(false) }
    var epgRefreshing by remember { mutableStateOf(false) }
    var epgStatusText by remember { mutableStateOf<String?>(null) }
    var epgStatusError by remember { mutableStateOf(false) }
    var showAboutDialog by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val appVersion = remember(context) {
        runCatching { context.packageManager.getPackageInfo(context.packageName, 0).versionName }
            .getOrNull()
            ?.takeIf { it.isNotBlank() }
            ?: "1.0"
    }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Surface(
            color = JellySurface,
            shape = RoundedCornerShape(16.dp),
            border = BorderStroke(1.dp, JellyBorder),
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 20.dp)
                .heightIn(max = 720.dp),
        ) {
            Column(modifier = Modifier.fillMaxWidth()) {
                // Header
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Icon(Icons.Rounded.Settings, null, tint = JellyText, modifier = Modifier.size(20.dp))
                        Text("JellyLive Settings", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = JellyText)
                    }
                    Surface(
                        color = JellySurfaceHigh,
                        shape = RoundedCornerShape(8.dp),
                        border = BorderStroke(1.dp, JellyBorder),
                        modifier = Modifier.size(32.dp).clickable(onClick = onDismiss),
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(Icons.Rounded.Close, "Close", tint = JellyText, modifier = Modifier.size(18.dp))
                        }
                    }
                }
                HorizontalDivider(color = JellyBorder)

                // Scrollable body
                Column(
                    modifier = Modifier
                        .weight(1f, fill = false)
                        .verticalScroll(rememberScrollState())
                        .padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    // Theme 2-column grid
                    Text("Theme", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, color = JellyText)
                    val rows = AppTheme.entries.chunked(2)
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        rows.forEach { pair ->
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                pair.forEach { theme ->
                                    val selected = draft.theme == theme
                                    Surface(
                                        color = if (selected) JellyAccentSoft else JellySurfaceHigh,
                                        shape = RoundedCornerShape(10.dp),
                                        border = BorderStroke(if (selected) 1.5.dp else 1.dp, if (selected) JellyAccentBorder else JellyBorder),
                                        modifier = Modifier.weight(1f).clickable { draft = draft.copy(theme = theme) },
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 9.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        ) {
                                            Row(horizontalArrangement = Arrangement.spacedBy((-4).dp)) {
                                                Box(Modifier.size(14.dp).clip(CircleShape).background(theme.palette.bg))
                                                Box(Modifier.size(14.dp).clip(CircleShape).background(theme.palette.accent))
                                            }
                                            Text(
                                                text = theme.label,
                                                style = MaterialTheme.typography.labelMedium,
                                                fontWeight = FontWeight.SemiBold,
                                                color = JellyText,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }

                    // Player dropdown
                    DropdownField(
                        label = "Player",
                        value = draft.playerMode.label,
                        helper = draft.playerMode.subtitle,
                        expanded = showPlayerMenu,
                        onOpen = { showPlayerMenu = true },
                        onDismiss = { showPlayerMenu = false },
                    ) {
                        PlayerMode.entries.forEach { mode ->
                            DropdownMenuItem(
                                text = { Text((if (draft.playerMode == mode) "✓ " else "") + mode.label, color = if (draft.playerMode == mode) JellyAccent else JellyText) },
                                onClick = { draft = draft.copy(playerMode = mode); showPlayerMenu = false },
                            )
                        }
                    }

                    // EPG Guide Window
                    val epgOptions = listOf(6, 12, 24)
                    DropdownField(
                        label = "EPG Guide Window",
                        value = "${draft.epgWindowHours} hours",
                        helper = null,
                        expanded = showEpgMenu,
                        onOpen = { showEpgMenu = true },
                        onDismiss = { showEpgMenu = false },
                    ) {
                        epgOptions.forEach { hrs ->
                            DropdownMenuItem(
                                text = { Text((if (draft.epgWindowHours == hrs) "✓ " else "") + "$hrs hours", color = if (draft.epgWindowHours == hrs) JellyAccent else JellyText) },
                                onClick = { draft = draft.copy(epgWindowHours = hrs); showEpgMenu = false },
                            )
                        }
                    }

                    HorizontalDivider(color = JellyBorder)

                    // Server quick actions (tight equal vertical & horizontal gaps)
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("Server & Sources", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, color = JellyText)
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            OutlinedButton(
                                onClick = { onDismiss(); onSwitchToJellyLive() },
                                modifier = Modifier.weight(1f).height(36.dp),
                                shape = RoundedCornerShape(10.dp),
                                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                                border = BorderStroke(1.dp, if (!isJellyfinMode) JellyAccentBorder else JellyBorder),
                            ) {
                                Text("JellyLive.Server", maxLines = 1, color = if (!isJellyfinMode) JellyAccent else JellyText)
                            }
                            OutlinedButton(
                                onClick = { onDismiss(); onSwitchToJellyfin() },
                                modifier = Modifier.weight(1f).height(36.dp),
                                shape = RoundedCornerShape(10.dp),
                                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                                border = BorderStroke(1.dp, if (isJellyfinMode) JellyAccentBorder else JellyBorder),
                            ) {
                                Text(if (savedJellyfinLabel != null) "Jellyfin" else "Jellyfin…", maxLines = 1, color = if (isJellyfinMode) JellyAccent else JellyText)
                            }
                        }
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            if (!isJellyfinMode) {
                                OutlinedButton(
                                    onClick = { onDismiss(); onAddSource() },
                                    modifier = Modifier.weight(1f).height(36.dp),
                                    shape = RoundedCornerShape(10.dp),
                                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                                ) {
                                    Text("+ Add Source", maxLines = 1)
                                }
                            }
                            OutlinedButton(
                                onClick = { onDismiss(); onManageServers() },
                                modifier = Modifier.weight(1f).height(36.dp),
                                shape = RoundedCornerShape(10.dp),
                                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                            ) {
                                Text("Manage / Sign Out", maxLines = 1)
                            }
                        }
                    }

                    // EPG Data & History (50 / 50 split with vertical divider)
                    HorizontalDivider(color = JellyBorder)
                    Row(
                        modifier = Modifier.fillMaxWidth().height(IntrinsicSize.Min),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Column(
                            modifier = Modifier.weight(1f),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Text("EPG Data", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, color = JellyText)
                            OutlinedButton(
                                onClick = {
                                    if (epgRefreshing) return@OutlinedButton
                                    epgRefreshing = true
                                    epgStatusError = false
                                    epgStatusText = "Reloading…"
                                    scope.launch {
                                        val res = onRefreshEpg()
                                        res.onSuccess { msg ->
                                            epgStatusError = false
                                            epgStatusText = msg
                                        }.onFailure { err ->
                                            epgStatusError = true
                                            epgStatusText = err.message ?: "Failed to refresh EPG."
                                        }
                                        epgRefreshing = false
                                    }
                                },
                                enabled = !epgRefreshing,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(10.dp),
                                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 7.dp),
                            ) {
                                if (epgRefreshing) {
                                    CircularProgressIndicator(
                                        modifier = Modifier.size(13.dp),
                                        strokeWidth = 2.dp,
                                        color = JellyAccent,
                                    )
                                } else {
                                    Icon(Icons.Rounded.Refresh, null, modifier = Modifier.size(15.dp))
                                }
                                Spacer(Modifier.width(5.dp))
                                Text("Refresh EPG", maxLines = 1, style = MaterialTheme.typography.labelMedium)
                            }
                            Text(
                                text = epgStatusText ?: "Reloads EPG listings.",
                                style = MaterialTheme.typography.labelSmall,
                                color = when {
                                    epgStatusError -> MaterialTheme.colorScheme.error
                                    epgStatusText != null && !epgRefreshing -> JellyAccent
                                    else -> JellyMuted
                                },
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }

                        VerticalDivider(
                            color = JellyBorder,
                            modifier = Modifier.fillMaxHeight(),
                        )

                        Column(
                            modifier = Modifier.weight(1f),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Text("History", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, color = JellyText)
                            OutlinedButton(
                                onClick = onClearRecents,
                                enabled = recentCount > 0,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(10.dp),
                                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 7.dp),
                            ) {
                                Text("Clear Recents ($recentCount)", maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.labelMedium)
                            }
                            Text(
                                text = if (recentCount > 0) "Removes saved history." else "No saved history.",
                                style = MaterialTheme.typography.labelSmall,
                                color = JellyMuted,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }

                // Footer
                HorizontalDivider(color = JellyBorder)
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Surface(
                        color = JellySurfaceHigh,
                        shape = RoundedCornerShape(8.dp),
                        border = BorderStroke(1.dp, JellyBorder),
                        modifier = Modifier
                            .height(30.dp)
                            .clip(RoundedCornerShape(8.dp))
                            .clickable { showAboutDialog = true },
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                            modifier = Modifier.padding(horizontal = 9.dp),
                        ) {
                            Icon(Icons.Rounded.Info, "About JellyLive", tint = JellyAccent, modifier = Modifier.size(14.dp))
                            Text(
                                "v$appVersion · About",
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.SemiBold,
                                color = JellyText,
                            )
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(
                            onClick = onDismiss,
                            shape = RoundedCornerShape(8.dp),
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
                            modifier = Modifier.height(32.dp),
                        ) {
                            Text("× Cancel", color = JellyText, style = MaterialTheme.typography.labelMedium)
                        }
                        Button(
                            onClick = { onSave(draft) },
                            shape = RoundedCornerShape(8.dp),
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
                            modifier = Modifier.height(32.dp),
                        ) {
                            Text("✓ Save", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.labelMedium)
                        }
                    }
                }
            }
        }
    }

    if (showAboutDialog) {
        AboutDialog(
            versionName = appVersion,
            isJellyfinMode = isJellyfinMode,
            onDismiss = { showAboutDialog = false },
        )
    }
}

@Composable
private fun AboutDialog(
    versionName: String,
    isJellyfinMode: Boolean,
    onDismiss: () -> Unit,
) {
    val uriHandler = LocalUriHandler.current
    val repoUrl = "https://github.com/FitimZulfiju/JellyLive"
    val scope = rememberCoroutineScope()
    var checkingUpdate by remember { mutableStateOf(false) }
    var updateInfo by remember { mutableStateOf<AppUpdateInfo?>(null) }
    var updateStatus by remember { mutableStateOf<String?>(null) }
    var updateIsError by remember { mutableStateOf(false) }

    Dialog(onDismissRequest = onDismiss) {
        Surface(
            color = JellySurface,
            shape = RoundedCornerShape(16.dp),
            border = BorderStroke(1.dp, JellyBorder),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Icon(Icons.Rounded.Info, null, tint = JellyAccent, modifier = Modifier.size(18.dp))
                        Text("About JellyLive", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = JellyText)
                    }
                    Surface(
                        color = JellySurfaceHigh,
                        shape = RoundedCornerShape(8.dp),
                        border = BorderStroke(1.dp, JellyBorder),
                        modifier = Modifier.size(28.dp).clickable(onClick = onDismiss),
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(Icons.Rounded.Close, "Close", tint = JellyText, modifier = Modifier.size(16.dp))
                        }
                    }
                }
                HorizontalDivider(color = JellyBorder)
                Column(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Surface(
                            color = JellyAccentSoft,
                            shape = RoundedCornerShape(10.dp),
                            border = BorderStroke(1.dp, JellyAccentBorder),
                            modifier = Modifier.size(40.dp),
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(Icons.Rounded.LiveTv, null, tint = JellyAccent, modifier = Modifier.size(22.dp))
                            }
                        }
                        Column {
                            Text("JellyLive", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = JellyText)
                            Text(
                                text = "v$versionName · ${if (isJellyfinMode) "Jellyfin" else "JellyLive.Server"}",
                                style = MaterialTheme.typography.labelSmall,
                                color = JellyMuted,
                            )
                        }
                    }
                    Text(
                        text = "Fast Live TV, EPG & VOD client for Jellyfin and direct IPTV sources.",
                        style = MaterialTheme.typography.bodySmall,
                        color = JellyMuted,
                    )
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        OutlinedButton(
                            onClick = {
                                if (checkingUpdate) return@OutlinedButton
                                checkingUpdate = true
                                updateStatus = null
                                updateIsError = false
                                scope.launch {
                                    UpdateChecker.checkForUpdate(versionName)
                                        .onSuccess { info ->
                                            updateInfo = info
                                            updateIsError = false
                                            updateStatus = if (info.isUpdateAvailable) {
                                                "Update available: v${info.latestVersion}"
                                            } else {
                                                "You're up to date (v$versionName)."
                                            }
                                        }
                                        .onFailure { ex ->
                                            updateIsError = true
                                            updateStatus = ex.message ?: "Could not check for updates."
                                        }
                                    checkingUpdate = false
                                }
                            },
                            enabled = !checkingUpdate,
                            modifier = Modifier.weight(1f).height(34.dp),
                            shape = RoundedCornerShape(8.dp),
                            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                        ) {
                            Text(
                                text = if (checkingUpdate) "Checking…" else "Check for Updates",
                                maxLines = 1,
                                style = MaterialTheme.typography.labelMedium,
                            )
                        }
                        updateInfo?.takeIf { it.isUpdateAvailable }?.let { info ->
                            Button(
                                onClick = { uriHandler.openUri(info.apkUrl.ifBlank { info.releaseUrl }) },
                                modifier = Modifier.weight(1f).height(34.dp),
                                shape = RoundedCornerShape(8.dp),
                                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                            ) {
                                Text("Download v${info.latestVersion}", maxLines = 1, style = MaterialTheme.typography.labelMedium)
                            }
                        }
                    }
                    updateStatus?.let { msg ->
                        Text(
                            text = msg,
                            style = MaterialTheme.typography.labelSmall,
                            color = if (updateIsError) JellyDanger else if (updateInfo?.isUpdateAvailable == true) JellyAccent else JellyMuted,
                        )
                    }
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Button(
                            onClick = { uriHandler.openUri(repoUrl) },
                            modifier = Modifier.weight(1f).height(34.dp),
                            shape = RoundedCornerShape(8.dp),
                            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                        ) {
                            Text("GitHub", maxLines = 1, style = MaterialTheme.typography.labelMedium)
                        }
                        OutlinedButton(
                            onClick = { uriHandler.openUri("$repoUrl/releases") },
                            modifier = Modifier.weight(1f).height(34.dp),
                            shape = RoundedCornerShape(8.dp),
                            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                        ) {
                            Text("Releases", maxLines = 1, style = MaterialTheme.typography.labelMedium)
                        }
                        OutlinedButton(
                            onClick = { uriHandler.openUri("$repoUrl/issues") },
                            modifier = Modifier.weight(1f).height(34.dp),
                            shape = RoundedCornerShape(8.dp),
                            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                        ) {
                            Text("Issues", maxLines = 1, style = MaterialTheme.typography.labelMedium)
                        }
                    }
                }
                HorizontalDivider(color = JellyBorder)
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text("Fitim Zulfiju · MIT License", style = MaterialTheme.typography.labelSmall, color = JellyMuted)
                    OutlinedButton(
                        onClick = onDismiss,
                        shape = RoundedCornerShape(8.dp),
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
                        modifier = Modifier.height(30.dp),
                    ) {
                        Text("Close", color = JellyText, style = MaterialTheme.typography.labelMedium)
                    }
                }
            }
        }
    }
}

@Composable
private fun DropdownField(
    label: String,
    value: String,
    helper: String?,
    expanded: Boolean,
    onOpen: () -> Unit,
    onDismiss: () -> Unit,
    items: @Composable ColumnScope.() -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(label, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, color = JellyText)
        Box {
            Surface(
                color = JellySurfaceHigh,
                shape = RoundedCornerShape(10.dp),
                border = BorderStroke(1.dp, JellyBorder),
                modifier = Modifier.fillMaxWidth().clickable(onClick = onOpen),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(value, color = JellyText, style = MaterialTheme.typography.bodyMedium)
                    Icon(Icons.Rounded.KeyboardArrowDown, null, tint = JellyMuted, modifier = Modifier.size(18.dp))
                }
            }
            DropdownMenu(expanded = expanded, onDismissRequest = onDismiss, containerColor = JellySurface, content = items)
        }
        if (!helper.isNullOrBlank()) {
            Text(helper, style = MaterialTheme.typography.labelSmall, color = JellyMuted)
        }
    }
}
