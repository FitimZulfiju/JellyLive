package dev.jellylive.app.ui.screens

import android.app.Activity
import android.app.PictureInPictureParams
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.content.pm.ActivityInfo
import android.net.Uri
import android.os.Build
import android.util.Rational
import android.view.WindowManager
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.VolumeOff
import androidx.compose.material.icons.automirrored.rounded.VolumeUp
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.Tracks
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import dev.jellylive.app.data.DiagnosticDto
import dev.jellylive.app.data.JellyLiveApiClient
import dev.jellylive.app.data.PlaybackTarget
import dev.jellylive.app.data.PlayerMode
import dev.jellylive.app.ui.theme.*
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private data class TrackOption(
    val label: String,
    val selected: Boolean,
    val group: Tracks.Group,
    val trackIndex: Int,
)

@Composable
fun PlayerScreen(
    client: JellyLiveApiClient?,
    target: PlaybackTarget,
    playerMode: PlayerMode,
    onPlayerModeChange: (PlayerMode) -> Unit,
    onBack: () -> Unit,
    onPrev: (() -> Unit)? = null,
    onNext: (() -> Unit)? = null,
    onPlayingStateChanged: (Boolean) -> Unit = {},
    inPipMode: Boolean = false,
    onEnterPip: (() -> Unit)? = null,
) {
    val context = LocalContext.current
    val activity = remember(context) { context.findActivity() }
    val scope = rememberCoroutineScope()

    var showPlayerMenu by remember { mutableStateOf(false) }

    // External player mode: launch VLC / MX Player / mpv / Just Player via Android Intent.
    if (playerMode == PlayerMode.EXTERNAL) {
        var streamUrl by remember(target) { mutableStateOf(target.directUrl.orEmpty()) }
        var launched by remember(target) { mutableStateOf(false) }
        var launchError by remember(target) { mutableStateOf<String?>(null) }

        fun openExternal(url: String = streamUrl) {
            if (url.isBlank()) return
            runCatching {
                val mime = JellyLiveApiClient.initialMimeType(target) ?: "video/*"
                val intent = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(Uri.parse(url), mime)
                    putExtra("title", target.title)
                }
                val chooser = Intent.createChooser(intent, "Open with player")
                context.startActivity(chooser)
                launched = true
                launchError = null
            }.onFailure { ex ->
                launchError = ex.message ?: "No compatible video player found."
            }
        }

        LaunchedEffect(target) {
            val resolved = target.directUrl ?: runCatching { client?.resolveStreamUrl(target, audioAac = false).orEmpty() }
                .onFailure { ex -> launchError = ex.message ?: "Could not resolve stream URL." }
                .getOrDefault("")
            streamUrl = resolved
            if (resolved.isNotBlank()) openExternal(resolved)
        }

        Box(
            modifier = Modifier.fillMaxSize().background(JellyBg).padding(24.dp),
            contentAlignment = Alignment.Center,
        ) {
            Surface(color = JellySurface, shape = RoundedCornerShape(16.dp), modifier = Modifier.widthIn(max = 440.dp).fillMaxWidth()) {
                Column(modifier = Modifier.padding(22.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(target.title, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, color = JellyText)
                    Text(
                        text = launchError ?: if (launched) "Sent to external player (VLC, MX Player, mpv, etc.)." else "Opening external player...",
                        color = if (launchError != null) JellyDanger else JellyMuted,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(onClick = ::openExternal) { Text("Open Again") }
                        OutlinedButton(onClick = { onPlayerModeChange(PlayerMode.NATIVE) }) { Text("Use Native") }
                        OutlinedButton(onClick = onBack) { Text("Back") }
                    }
                }
            }
        }
        return
    }

    var audioAac by remember(target) { mutableStateOf(false) }
    var retryNonce by remember(target) { mutableIntStateOf(0) }
    var mimeOverride by remember(target, retryNonce, audioAac) {
        mutableStateOf(JellyLiveApiClient.initialMimeType(target))
    }
    var triedTsFallback by remember(target, retryNonce, audioAac) { mutableStateOf(false) }

    var showOsd by remember { mutableStateOf(true) }
    var showInfo by remember { mutableStateOf(false) }
    var showTrackMenu by remember { mutableStateOf(false) }
    var showSpeedMenu by remember { mutableStateOf(false) }

    var isPlaying by remember { mutableStateOf(false) }
    var isBuffering by remember { mutableStateOf(true) }
    var isMuted by remember { mutableStateOf(false) }
    var isLandscape by remember { mutableStateOf(false) }
    var resizeMode by remember { mutableIntStateOf(AspectRatioFrameLayout.RESIZE_MODE_FIT) }
    var speed by remember(target) { mutableFloatStateOf(1.0f) }

    var posMs by remember { mutableLongStateOf(0L) }
    var durationMs by remember(target) { mutableLongStateOf(((target.knownDurationSeconds ?: 0.0) * 1000).toLong()) }
    var serverDurationMs by remember(target) { mutableLongStateOf(((target.knownDurationSeconds ?: 0.0) * 1000).toLong()) }
    var diagnostic by remember(target, retryNonce, audioAac) { mutableStateOf<DiagnosticDto?>(null) }
    var rawError by remember(target, retryNonce, audioAac) { mutableStateOf<String?>(null) }

    var videoTracks by remember { mutableStateOf<List<TrackOption>>(emptyList()) }
    var audioTracks by remember { mutableStateOf<List<TrackOption>>(emptyList()) }
    var streamInfoText by remember { mutableStateOf("") }

    var streamUrl by remember(target, audioAac, retryNonce) { mutableStateOf(target.directUrl.orEmpty()) }

    val playerHttpFactory = remember(context) {
        androidx.media3.datasource.DefaultHttpDataSource.Factory()
            .setAllowCrossProtocolRedirects(true)
            .setUserAgent("JellyLive/2.0")
            .setConnectTimeoutMs(15_000)
            .setReadTimeoutMs(25_000)
    }

    val exoPlayer = remember(context) {
        val mediaSourceFactory = androidx.media3.exoplayer.source.DefaultMediaSourceFactory(playerHttpFactory)
        ExoPlayer.Builder(context)
            .setMediaSourceFactory(mediaSourceFactory)
            .build()
            .apply { playWhenReady = true }
    }

    // Keep screen on & hide system bars while in player; restore on exit.
    DisposableEffect(activity) {
        val window = activity?.window
        window?.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        val controller = window?.let { WindowCompat.getInsetsController(it, it.decorView) }
        controller?.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        controller?.hide(WindowInsetsCompat.Type.systemBars())
        onDispose {
            window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            controller?.show(WindowInsetsCompat.Type.systemBars())
            activity?.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
        }
    }

    fun refreshTracksAndInfo(player: ExoPlayer) {
        val vOpts = mutableListOf<TrackOption>()
        val aOpts = mutableListOf<TrackOption>()
        for (group in player.currentTracks.groups) {
            if (group.type == C.TRACK_TYPE_VIDEO) {
                for (i in 0 until group.length) {
                    if (!group.isTrackSupported(i)) continue
                    val fmt = group.getTrackFormat(i)
                    val label = buildString {
                        if (fmt.height > 0) append("${fmt.height}p") else append("Video ${i + 1}")
                        if (fmt.bitrate > 0) append(" · ${"%.1f".format(fmt.bitrate / 1_000_000f)} Mbps")
                    }
                    vOpts += TrackOption(label, group.isTrackSelected(i), group, i)
                }
            } else if (group.type == C.TRACK_TYPE_AUDIO) {
                for (i in 0 until group.length) {
                    if (!group.isTrackSupported(i)) continue
                    val fmt = group.getTrackFormat(i)
                    val lang = fmt.language?.uppercase(Locale.US) ?: "UND"
                    val codec = fmt.sampleMimeType?.substringAfter('/')?.uppercase(Locale.US) ?: ""
                    val label = listOfNotNull(fmt.label ?: lang, codec.takeIf(String::isNotBlank)).joinToString(" · ")
                    aOpts += TrackOption(label, group.isTrackSelected(i), group, i)
                }
            }
        }
        videoTracks = vOpts.sortedByDescending { it.label }
        audioTracks = aOpts

        val vf = player.videoFormat
        val af = player.audioFormat
        val parts = mutableListOf<String>()
        if (vf != null) {
            if (vf.width > 0 && vf.height > 0) parts += "Video: ${vf.width}×${vf.height}"
            if (vf.frameRate > 0f) parts += "${vf.frameRate.toInt()} fps"
            vf.sampleMimeType?.let { parts += it.substringAfter('/').uppercase(Locale.US) }
            if (vf.bitrate > 0) parts += "${"%.1f".format(vf.bitrate / 1_000_000f)} Mbps"
        }
        if (af != null) {
            af.sampleMimeType?.let { parts += "Audio: ${it.substringAfter('/').uppercase(Locale.US)}" }
            if (af.channelCount > 0) parts += "${af.channelCount}ch"
        }
        parts += "Mode: ${if (mimeOverride == MimeTypes.VIDEO_MP2T) "MPEG-TS" else if (mimeOverride == MimeTypes.APPLICATION_M3U8) "HLS" else "Auto"}"
        streamInfoText = parts.joinToString("  ·  ")
    }

    DisposableEffect(exoPlayer) {
        val listener = object : Player.Listener {
            override fun onIsPlayingChanged(playing: Boolean) {
                isPlaying = playing
                refreshTracksAndInfo(exoPlayer)
            }

            override fun onPlaybackStateChanged(playbackState: Int) {
                isBuffering = playbackState == Player.STATE_BUFFERING
                if (playbackState == Player.STATE_READY) {
                    val d = exoPlayer.duration
                    if (d > 0) durationMs = d
                    refreshTracksAndInfo(exoPlayer)
                }
            }

            override fun onTracksChanged(tracks: Tracks) {
                refreshTracksAndInfo(exoPlayer)
            }

            override fun onPlayerError(error: PlaybackException) {
                val canFallbackToTs = target.isLive &&
                    !triedTsFallback &&
                    mimeOverride == MimeTypes.APPLICATION_M3U8
                if (canFallbackToTs) {
                    triedTsFallback = true
                    mimeOverride = MimeTypes.VIDEO_MP2T
                    return
                }
                isBuffering = false
                rawError = error.errorCodeName
                scope.launch {
                    diagnostic = (if (client != null && target.directUrl == null) {
                        runCatching { client.diagnose(target) }.getOrNull()
                    } else null) ?: DiagnosticDto(
                            host = "unknown",
                            reachable = false,
                            httpStatus = null,
                            contentType = "",
                            detectedFormat = "unknown",
                            errorKind = "player_error",
                            friendlyMessage = error.message ?: "Playback failed.",
                        )
                }
            }
        }
        exoPlayer.addListener(listener)
        onDispose {
            exoPlayer.removeListener(listener)
            exoPlayer.release()
        }
    }

    LaunchedEffect(target, audioAac, retryNonce, mimeOverride) {
        isBuffering = true
        diagnostic = null
        rawError = null
        val resolved = if (streamUrl.isNotBlank()) streamUrl else {
            runCatching { target.directUrl ?: client?.resolveStreamUrl(target, audioAac = audioAac).orEmpty() }
                .onFailure { ex ->
                    isBuffering = false
                    rawError = "RESOLVE_ERROR"
                    diagnostic = DiagnosticDto(
                        host = "on-device",
                        reachable = false,
                        httpStatus = null,
                        contentType = "",
                        detectedFormat = "unknown",
                        errorKind = "resolve_error",
                        friendlyMessage = ex.message ?: "Could not resolve stream URL.",
                    )
                }
                .getOrDefault("")
        }
        if (resolved.isBlank()) return@LaunchedEffect
        streamUrl = resolved
        val headers = client?.getStreamHeaders(target.sourceId).orEmpty()
        if (headers.isNotEmpty()) {
            headers["User-Agent"]?.let { playerHttpFactory.setUserAgent(it) }
            playerHttpFactory.setDefaultRequestProperties(headers)
        } else {
            playerHttpFactory.setUserAgent("JellyLive/2.0")
            playerHttpFactory.setDefaultRequestProperties(emptyMap())
        }
        val itemBuilder = MediaItem.Builder().setUri(resolved)
        if (!mimeOverride.isNullOrBlank()) {
            itemBuilder.setMimeType(mimeOverride)
        }
        exoPlayer.setMediaItem(itemBuilder.build())
        exoPlayer.prepare()
        exoPlayer.playWhenReady = true
    }

    LaunchedEffect(isMuted) {
        exoPlayer.volume = if (isMuted) 0f else 1f
    }

    LaunchedEffect(speed) {
        exoPlayer.setPlaybackSpeed(speed)
    }
    LaunchedEffect(isPlaying) { onPlayingStateChanged(isPlaying) }

    // Poll steady duration fallback from /api/stream/.../duration
    LaunchedEffect(target) {
        if (!target.isLive && serverDurationMs <= 0L && client != null && target.directUrl == null) {
            for (waitMs in listOf(1500L, 3500L, 7000L)) {
                delay(waitMs)
                val sec = client.getDurationSeconds(target)
                if (sec != null && sec > 0) {
                    serverDurationMs = (sec * 1000).toLong()
                    break
                }
            }
        }
    }

    LaunchedEffect(exoPlayer) {
        while (true) {
            posMs = exoPlayer.currentPosition.coerceAtLeast(0L)
            val d = exoPlayer.duration
            if (d > 0L) durationMs = d
            if (showInfo) refreshTracksAndInfo(exoPlayer)
            delay(500L)
        }
    }

    LaunchedEffect(showOsd, isPlaying, diagnostic, showTrackMenu, showSpeedMenu) {
        if (showOsd && isPlaying && diagnostic == null && !showTrackMenu && !showSpeedMenu) {
            delay(4500L)
            showOsd = false
        }
    }

    val effectiveDurationMs = maxOf(durationMs, serverDurationMs)
    val resizeLabel = when (resizeMode) {
        AspectRatioFrameLayout.RESIZE_MODE_FILL -> "Fill"
        AspectRatioFrameLayout.RESIZE_MODE_ZOOM -> "Zoom"
        else -> "Fit"
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black)
            .clickable(
                indication = null,
                interactionSource = remember { MutableInteractionSource() },
            ) { showOsd = !showOsd },
    ) {
        AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = { ctx ->
                PlayerView(ctx).apply {
                    useController = playerMode == PlayerMode.NATIVE
                    this.resizeMode = resizeMode
                    player = exoPlayer
                }
            },
            update = { view ->
                view.useController = playerMode == PlayerMode.NATIVE
                view.player = exoPlayer
                view.resizeMode = resizeMode
            },
        )

        if (isBuffering && diagnostic == null) {
            CircularProgressIndicator(
                modifier = Modifier.align(Alignment.Center),
                color = JellyAccent,
            )
        }

        val diag = diagnostic
        if (diag != null) {
            DiagnosticOverlay(
                diag = diag,
                rawError = rawError,
                onRetry = { retryNonce++ },
                onBack = onBack,
            )
        }

        // Optional Playback Info badge
        if (showInfo && streamInfoText.isNotBlank() && diag == null) {
            Surface(
                color = Color(0xCC0B1220),
                shape = RoundedCornerShape(8.dp),
                modifier = Modifier
                    .align(Alignment.TopStart)
                    .safeDrawingPadding()
                    .padding(top = 64.dp, start = 16.dp, end = 16.dp),
            ) {
                Text(
                    text = streamInfoText,
                    style = MaterialTheme.typography.labelSmall,
                    color = JellyText,
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                )
            }
        }

        // Floating Back + Player Switcher when using built-in Native ExoPlayer UI
        if (playerMode == PlayerMode.NATIVE && diag == null) {
            Row(
                modifier = Modifier
                    .align(Alignment.TopStart)
                    .fillMaxWidth()
                    .safeDrawingPadding()
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                IconButton(
                    onClick = onBack,
                    modifier = Modifier.background(Color(0x88000000), CircleShape),
                ) {
                    Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back", tint = JellyText)
                }
                Box {
                    IconButton(
                        onClick = { showPlayerMenu = true },
                        modifier = Modifier.background(Color(0x88000000), CircleShape),
                    ) {
                        Icon(Icons.Rounded.SmartDisplay, contentDescription = "Switch player", tint = JellyAccent)
                    }
                    DropdownMenu(
                        expanded = showPlayerMenu,
                        onDismissRequest = { showPlayerMenu = false },
                        containerColor = JellySurface,
                    ) {
                        PlayerMode.entries.forEach { mode ->
                            DropdownMenuItem(
                                text = { Text((if (playerMode == mode) "✓ " else "") + mode.label, color = if (playerMode == mode) JellyAccent else JellyText) },
                                onClick = { onPlayerModeChange(mode); showPlayerMenu = false },
                            )
                        }
                    }
                }
            }
        }

        AnimatedVisibility(
            visible = playerMode == PlayerMode.JELLYLIVE && showOsd && diag == null,
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier.fillMaxSize(),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(
                        Brush.verticalGradient(
                            colors = listOf(
                                Color(0xD9000000),
                                Color(0x18000000),
                                Color(0xE0000000),
                            )
                        )
                    )
                    .safeDrawingPadding()
                    .padding(horizontal = 16.dp, vertical = 10.dp),
            ) {
                // ── Top bar ───────────────────────────────────────────────────
                Row(
                    modifier = Modifier.align(Alignment.TopStart).fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back", tint = JellyText)
                    }
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = target.title,
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold,
                            color = JellyText,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        val sub = listOfNotNull(target.sourceName, target.subtitle).joinToString(" · ")
                        if (sub.isNotBlank()) {
                            Text(
                                text = sub,
                                style = MaterialTheme.typography.bodySmall,
                                color = JellyMuted,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }

                    if (target.isLive) {
                        Surface(color = JellyDanger, shape = RoundedCornerShape(6.dp)) {
                            Row(
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                Box(Modifier.size(6.dp).clip(CircleShape).background(Color.White))
                                Text(
                                    text = "LIVE",
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = Color.White,
                                )
                            }
                        }
                    } else {
                        FilterChip(
                            selected = audioAac,
                            onClick = { audioAac = !audioAac },
                            label = { Text(if (audioAac) "AAC On" else "AAC") },
                        )
                    }

                    // Player mode switcher
                    Box {
                        IconButton(onClick = { showPlayerMenu = true }) {
                            Icon(Icons.Rounded.SmartDisplay, contentDescription = "Switch player", tint = JellyAccent)
                        }
                        DropdownMenu(
                            expanded = showPlayerMenu,
                            onDismissRequest = { showPlayerMenu = false },
                            containerColor = JellySurface,
                        ) {
                            PlayerMode.entries.forEach { mode ->
                                DropdownMenuItem(
                                    text = { Text((if (playerMode == mode) "✓ " else "") + mode.label, color = if (playerMode == mode) JellyAccent else JellyText) },
                                    onClick = { onPlayerModeChange(mode); showPlayerMenu = false },
                                )
                            }
                        }
                    }

                    // Stream info toggle
                    IconButton(onClick = {
                        refreshTracksAndInfo(exoPlayer)
                        showInfo = !showInfo
                    }) {
                        Icon(
                            Icons.Rounded.Info,
                            contentDescription = "Playback info",
                            tint = if (showInfo) JellyAccent else JellyText,
                        )
                    }

                    // Quality / audio tracks menu
                    Box {
                        IconButton(onClick = {
                            refreshTracksAndInfo(exoPlayer)
                            showTrackMenu = true
                        }) {
                            Icon(Icons.Rounded.Tune, contentDescription = "Quality & Audio", tint = JellyText)
                        }
                        DropdownMenu(
                            expanded = showTrackMenu,
                            onDismissRequest = { showTrackMenu = false },
                            containerColor = JellySurface,
                        ) {
                            DropdownMenuItem(
                                text = { Text("Quality: Auto", color = JellyAccent) },
                                onClick = {
                                    exoPlayer.trackSelectionParameters = exoPlayer.trackSelectionParameters
                                        .buildUpon()
                                        .clearOverridesOfType(C.TRACK_TYPE_VIDEO)
                                        .build()
                                    showTrackMenu = false
                                },
                            )
                            videoTracks.forEach { opt ->
                                DropdownMenuItem(
                                    text = {
                                        Text(
                                            text = (if (opt.selected) "✓ " else "") + opt.label,
                                            color = if (opt.selected) JellyAccent else JellyText,
                                        )
                                    },
                                    onClick = {
                                        exoPlayer.trackSelectionParameters = exoPlayer.trackSelectionParameters
                                            .buildUpon()
                                            .setOverrideForType(
                                                TrackSelectionOverride(opt.group.mediaTrackGroup, opt.trackIndex)
                                            )
                                            .build()
                                        showTrackMenu = false
                                    },
                                )
                            }
                            if (audioTracks.isNotEmpty()) {
                                HorizontalDivider(color = JellySurfaceHigh)
                                audioTracks.forEach { opt ->
                                    DropdownMenuItem(
                                        text = {
                                            Text(
                                                text = (if (opt.selected) "✓ " else "") + "Audio: " + opt.label,
                                                color = if (opt.selected) JellyAccent else JellyText,
                                            )
                                        },
                                        onClick = {
                                            exoPlayer.trackSelectionParameters = exoPlayer.trackSelectionParameters
                                                .buildUpon()
                                                .setOverrideForType(
                                                    TrackSelectionOverride(opt.group.mediaTrackGroup, opt.trackIndex)
                                                )
                                                .build()
                                            showTrackMenu = false
                                        },
                                    )
                                }
                            }
                        }
                    }
                }

                // ── Center transport controls ─────────────────────────────────
                Row(
                    modifier = Modifier.align(Alignment.Center),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(18.dp),
                ) {
                    if (onPrev != null) {
                        IconButton(
                            onClick = onPrev,
                            modifier = Modifier.size(46.dp).background(Color(0x66000000), CircleShape),
                        ) {
                            Icon(Icons.Rounded.SkipPrevious, contentDescription = "Previous", tint = JellyText)
                        }
                    }
                    if (!target.isLive) {
                        IconButton(
                            onClick = { exoPlayer.seekTo((exoPlayer.currentPosition - 10_000L).coerceAtLeast(0L)) },
                            modifier = Modifier.size(48.dp).background(Color(0x66000000), CircleShape),
                        ) {
                            Icon(Icons.Rounded.Replay10, contentDescription = "Back 10s", tint = JellyText)
                        }
                    }
                    IconButton(
                        onClick = { if (exoPlayer.isPlaying) exoPlayer.pause() else exoPlayer.play() },
                        modifier = Modifier.size(66.dp).background(JellyAccent, CircleShape),
                    ) {
                        Icon(
                            imageVector = if (isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                            contentDescription = if (isPlaying) "Pause" else "Play",
                            tint = Color(0xFF04131A),
                            modifier = Modifier.size(36.dp),
                        )
                    }
                    if (!target.isLive) {
                        IconButton(
                            onClick = { exoPlayer.seekTo(exoPlayer.currentPosition + 10_000L) },
                            modifier = Modifier.size(48.dp).background(Color(0x66000000), CircleShape),
                        ) {
                            Icon(Icons.Rounded.Forward10, contentDescription = "Forward 10s", tint = JellyText)
                        }
                    }
                    if (onNext != null) {
                        IconButton(
                            onClick = onNext,
                            modifier = Modifier.size(46.dp).background(Color(0x66000000), CircleShape),
                        ) {
                            Icon(Icons.Rounded.SkipNext, contentDescription = "Next", tint = JellyText)
                        }
                    }
                }

                // ── Bottom bar ────────────────────────────────────────────────
                Column(
                    modifier = Modifier.align(Alignment.BottomCenter).fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    if (!target.isLive) {
                        val sliderMax = if (effectiveDurationMs > 0L) effectiveDurationMs.toFloat() else 1f
                        Slider(
                            value = if (effectiveDurationMs > 0L) posMs.toFloat().coerceIn(0f, sliderMax) else 0f,
                            valueRange = 0f..sliderMax,
                            enabled = effectiveDurationMs > 0L,
                            onValueChange = { exoPlayer.seekTo(it.toLong()) },
                            colors = SliderDefaults.colors(
                                thumbColor = JellyAccent,
                                activeTrackColor = JellyAccent,
                                inactiveTrackColor = Color(0x55FFFFFF),
                            ),
                        )
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(formatMs(posMs), style = MaterialTheme.typography.labelSmall, color = JellyText)
                            if (effectiveDurationMs > 0L) {
                                val remMs = (effectiveDurationMs - posMs).coerceAtLeast(0L)
                                val endsAt = SimpleDateFormat("HH:mm", Locale.getDefault())
                                    .format(Date(System.currentTimeMillis() + remMs))
                                Text(
                                    text = "-${formatMs(remMs)}  ·  Ends at $endsAt",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = JellyMuted,
                                )
                            } else {
                                Text("--:--", style = MaterialTheme.typography.labelSmall, color = JellyMuted)
                            }
                        }
                    }

                    // Bottom action bar (both Live TV & VOD)
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            IconButton(onClick = { isMuted = !isMuted }) {
                                Icon(
                                    imageVector = if (isMuted) Icons.AutoMirrored.Rounded.VolumeOff else Icons.AutoMirrored.Rounded.VolumeUp,
                                    contentDescription = if (isMuted) "Unmute" else "Mute",
                                    tint = if (isMuted) JellyWarn else JellyText,
                                )
                            }
                            if (!target.isLive) {
                                Box {
                                    TextButton(onClick = { showSpeedMenu = true }) {
                                        Text("${speed}x", color = JellyText, fontWeight = FontWeight.SemiBold)
                                    }
                                    DropdownMenu(
                                        expanded = showSpeedMenu,
                                        onDismissRequest = { showSpeedMenu = false },
                                        containerColor = JellySurface,
                                    ) {
                                        listOf(0.75f, 1.0f, 1.25f, 1.5f, 2.0f).forEach { s ->
                                            DropdownMenuItem(
                                                text = {
                                                    Text(
                                                        text = "${s}x",
                                                        color = if (speed == s) JellyAccent else JellyText,
                                                    )
                                                },
                                                onClick = { speed = s; showSpeedMenu = false },
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            TextButton(onClick = {
                                resizeMode = when (resizeMode) {
                                    AspectRatioFrameLayout.RESIZE_MODE_FIT -> AspectRatioFrameLayout.RESIZE_MODE_FILL
                                    AspectRatioFrameLayout.RESIZE_MODE_FILL -> AspectRatioFrameLayout.RESIZE_MODE_ZOOM
                                    else -> AspectRatioFrameLayout.RESIZE_MODE_FIT
                                }
                            }) {
                                Icon(
                                    Icons.Rounded.AspectRatio,
                                    contentDescription = "Aspect ratio",
                                    tint = JellyText,
                                    modifier = Modifier.size(18.dp),
                                )
                                Spacer(Modifier.width(4.dp))
                                Text(resizeLabel, color = JellyText)
                            }

                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && activity != null) {
                                IconButton(onClick = {
                                    runCatching {
                                        val params = PictureInPictureParams.Builder()
                                            .setAspectRatio(Rational(16, 9))
                                            .build()
                                        activity.enterPictureInPictureMode(params)
                                    }
                                }) {
                                    Icon(Icons.Rounded.PictureInPictureAlt, contentDescription = "PiP", tint = JellyText)
                                }
                            }

                            IconButton(onClick = {
                                val next = !isLandscape
                                isLandscape = next
                                activity?.requestedOrientation = if (next) {
                                    ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                                } else {
                                    ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
                                }
                            }) {
                                Icon(
                                    imageVector = if (isLandscape) Icons.Rounded.FullscreenExit else Icons.Rounded.Fullscreen,
                                    contentDescription = "Toggle landscape",
                                    tint = JellyText,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun DiagnosticOverlay(
    diag: DiagnosticDto,
    rawError: String?,
    onRetry: () -> Unit,
    onBack: () -> Unit,
) {
    val headline = when (diag.errorKind) {
        "auth" -> "Access refused by provider"
        "not_found" -> "Stream is offline"
        "rate_limit" -> "Too many active connections"
        "server_error" -> "Provider server error"
        "html_block" -> "Provider blocked this request"
        "timeout" -> "Stream timed out"
        "network" -> "Could not reach stream server"
        else -> "Unable to play this stream"
    }

    Box(
        modifier = Modifier.fillMaxSize().background(Color(0xE60B1220)).padding(24.dp),
        contentAlignment = Alignment.Center,
    ) {
        Surface(
            color = JellySurface,
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.widthIn(max = 460.dp).fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier.padding(22.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Surface(color = Color(0x33F59E0B), shape = RoundedCornerShape(6.dp)) {
                    Text(
                        text = "PLAYBACK ERROR",
                        style = MaterialTheme.typography.labelSmall,
                        color = JellyWarn,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                    )
                }
                Text(
                    text = headline,
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold,
                    color = JellyText,
                )
                Text(text = diag.friendlyMessage, color = JellyMuted, style = MaterialTheme.typography.bodyMedium)

                val meta = listOfNotNull(
                    diag.detectedFormat.takeIf { it.isNotBlank() && it != "unknown" },
                    diag.httpStatus?.let { "HTTP $it" },
                    diag.host.takeIf { it.isNotBlank() && it != "unknown" },
                    rawError,
                ).joinToString(" · ")
                if (meta.isNotBlank()) {
                    Text(text = meta, style = MaterialTheme.typography.labelSmall, color = JellyMuted)
                }

                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Button(onClick = onRetry, shape = RoundedCornerShape(10.dp)) {
                        Icon(Icons.Rounded.Refresh, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Retry")
                    }
                    OutlinedButton(onClick = onBack, shape = RoundedCornerShape(10.dp)) {
                        Text("Back")
                    }
                }
            }
        }
    }
}

private fun formatMs(ms: Long): String {
    val totalSec = (ms / 1000L).coerceAtLeast(0L)
    val h = totalSec / 3600L
    val m = (totalSec % 3600L) / 60L
    val s = totalSec % 60L
    return if (h > 0L) "%d:%02d:%02d".format(h, m, s) else "%02d:%02d".format(m, s)
}

private tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}
