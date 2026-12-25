package dev.jellylive.app.ui.screens

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.FormatListBulleted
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
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import dev.jellylive.app.R
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import coil.compose.AsyncImage
import dev.jellylive.app.data.*
import dev.jellylive.app.ui.theme.*
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private enum class HomeTab(val label: String) {
    LIVE("Live TV"),
    MOVIES("Movies"),
    SERIES("Series"),
    EPG("EPG"),
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(
    client: JellyLiveApiClient?,
    jellyfinSession: JellyfinSession?,
    serverInfo: ServerInfo?,
    initialSourceId: String,
    settings: UserSettingsState,
    favorites: Set<String>,
    recents: List<String>,
    onToggleFavorite: (String) -> Unit,
    onPushRecent: (String) -> Unit,
    onClearRecents: () -> Unit,
    onSaveSettings: (UserSettingsState) -> Unit,
    onSourceSelected: (String) -> Unit,
    onPlay: (PlaybackTarget, List<PlaybackTarget>) -> Unit,
    onAddSource: () -> Unit,
    onRequireAddSource: () -> Unit,
    savedJellyLiveUrl: String,
    savedJellyfinLabel: String?,
    onSwitchToJellyLive: () -> Unit,
    onSwitchToJellyfin: () -> Unit,
    onChangeServer: () -> Unit,
    onPlayingStateChanged: (Boolean) -> Unit = {},
    inPipMode: Boolean = false,
    onEnterPip: (() -> Unit)? = null,
) {
    val context = LocalContext.current
    val jfClient = remember(jellyfinSession?.deviceId) {
        jellyfinSession?.let { JellyfinClient(it.deviceId) }
    }

    val playerMode = settings.playerMode
    var sources by remember { mutableStateOf<List<SourceDto>>(emptyList()) }
    var activeSource by remember { mutableStateOf<SourceDto?>(null) }
    var tab by remember {
        mutableStateOf(
            when (settings.defaultTab) {
                "movies" -> HomeTab.MOVIES
                "series" -> HomeTab.SERIES
                "epg" -> HomeTab.EPG
                else -> HomeTab.LIVE
            }
        )
    }
    var search by remember { mutableStateOf("") }
    var showSearch by remember { mutableStateOf(false) }
    var showPaneSearch by remember { mutableStateOf(false) }
    val paneSearchFocus = remember { FocusRequester() }
    var viewMode by remember { mutableIntStateOf(0) } // 0 = list, 1 = compact grid (3), 2 = large grid (2)
    var selectedCategory by remember { mutableStateOf<String?>(null) }

    var channels by remember { mutableStateOf<List<ChannelDto>>(emptyList()) }
    var movies by remember { mutableStateOf<List<VodItemDto>>(emptyList()) }
    var seriesList by remember { mutableStateOf<List<VodItemDto>>(emptyList()) }
    var liveLimit by remember { mutableIntStateOf(60) }
    var moviesLimit by remember { mutableIntStateOf(60) }
    var seriesLimit by remember { mutableIntStateOf(60) }
    var epgLimit by remember { mutableIntStateOf(60) }
    var loadedTabs by remember { mutableStateOf<Set<HomeTab>>(emptySet()) }
    var cachedSourceId by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(cachedSourceId, selectedCategory, search) {
        liveLimit = 60
        moviesLimit = 60
        seriesLimit = 60
        epgLimit = 60
    }

    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    var activeSeries by remember { mutableStateOf<SeriesInfoDto?>(null) }
    var activeSeriesId by remember { mutableStateOf<String?>(null) }
    var lastSeriesInfo by remember { mutableStateOf<SeriesInfoDto?>(null) }
    var seriesLoading by remember { mutableStateOf(false) }
    var seriesError by remember { mutableStateOf<String?>(null) }

    var showSourceMenu by remember { mutableStateOf(false) }
    var showSettingsModal by remember { mutableStateOf(false) }
    var showCategoryPopover by remember { mutableStateOf(false) }
    var showManageCategories by remember { mutableStateOf(false) }
    var showVodPopover by remember { mutableStateOf(false) }
    var showVodDetailsDialog by remember { mutableStateOf(false) }
    var showSortMenu by remember { mutableStateOf(false) }
    var showLiveGuideSheet by remember { mutableStateOf(false) }
    var liveGuideEntries by remember { mutableStateOf<List<EpgEntryDto>>(emptyList()) }
    var liveGuideLoading by remember { mutableStateOf(false) }
    var liveGuideError by remember { mutableStateOf<String?>(null) }

    // Per-tab sort & filter state (mirrors plugin 06b3-sort-search.js)
    var liveSort by remember { mutableStateOf("default") }
    var liveFavOnly by remember { mutableStateOf(false) }
    var liveEpgOnly by remember { mutableStateOf(false) }
    var vodSort by remember { mutableStateOf("default") }
    var vodMinRating by remember { mutableIntStateOf(0) }
    var vodFavOnly by remember { mutableStateOf(false) }

    // Inline 16:9 player stage state (used by both Live TV and VOD)
    var stageTarget by remember { mutableStateOf<PlaybackTarget?>(null) }
    var stageQueue by remember { mutableStateOf<List<PlaybackTarget>>(emptyList()) }
    var stagePlaying by remember { mutableStateOf(false) }
    var stageBuffering by remember { mutableStateOf(false) }
    var stageMuted by remember { mutableStateOf(false) }
    var stageError by remember { mutableStateOf<String?>(null) }
    var stageMime by remember { mutableStateOf<String?>(null) }
    var stageTriedTs by remember { mutableStateOf(false) }
    var stagePosMs by remember { mutableLongStateOf(0L) }
    var stageDurMs by remember { mutableLongStateOf(0L) }

    val scope = rememberCoroutineScope()

    val inlineHttpFactory = remember(context) {
        androidx.media3.datasource.DefaultHttpDataSource.Factory()
            .setAllowCrossProtocolRedirects(true)
            .setUserAgent("JellyLive/2.0")
            .setConnectTimeoutMs(15_000)
            .setReadTimeoutMs(25_000)
    }

    val inlinePlayer = remember(context) {
        val mediaSourceFactory = androidx.media3.exoplayer.source.DefaultMediaSourceFactory(inlineHttpFactory)
        ExoPlayer.Builder(context)
            .setMediaSourceFactory(mediaSourceFactory)
            .build()
            .apply { playWhenReady = true }
    }

    DisposableEffect(inlinePlayer) {
        val listener = object : Player.Listener {
            override fun onIsPlayingChanged(playing: Boolean) { stagePlaying = playing }
            override fun onPlaybackStateChanged(playbackState: Int) {
                stageBuffering = playbackState == Player.STATE_BUFFERING
                if (playbackState == Player.STATE_READY) {
                    val trackSummary = inlinePlayer.currentTracks.groups.joinToString(",") { g ->
                        val fmt = if (g.length > 0) g.getTrackFormat(0) else null
                        "${g.type}:${fmt?.sampleMimeType}:${g.isSelected}:${if (g.length > 0) g.isTrackSupported(0) else false}"
                    }
                    android.util.Log.d(
                        "JellyLive",
                        "Inline STATE_READY isLive=${stageTarget?.isLive} mime=$stageMime dur=${inlinePlayer.duration} size=${inlinePlayer.videoSize.width}x${inlinePlayer.videoSize.height} playing=${inlinePlayer.isPlaying} tracks=[$trackSummary]",
                    )
                    if (inlinePlayer.videoSize.width == 0 && inlinePlayer.videoSize.height == 0) {
                        val unsupportedVideo = inlinePlayer.currentTracks.groups
                            .firstOrNull { g -> g.type == androidx.media3.common.C.TRACK_TYPE_VIDEO && g.length > 0 && !g.isTrackSupported(0) }
                            ?.getTrackFormat(0)?.sampleMimeType
                        if (!unsupportedVideo.isNullOrBlank()) {
                            stageBuffering = false
                            stageError = "Unsupported codec ($unsupportedVideo) — try External Player (VLC / mpv)."
                        }
                    }
                    if (inlinePlayer.duration > 0L) stageDurMs = inlinePlayer.duration
                } else if (playbackState == Player.STATE_ENDED) {
                    android.util.Log.d("JellyLive", "Inline STATE_ENDED isLive=${stageTarget?.isLive} pos=${inlinePlayer.currentPosition}")
                }
            }
            override fun onRenderedFirstFrame() {
                android.util.Log.d("JellyLive", "Inline player onRenderedFirstFrame size=${inlinePlayer.videoSize.width}x${inlinePlayer.videoSize.height}")
            }
            override fun onPlayerError(error: PlaybackException) {
                val t = stageTarget
                val effectiveMime = stageMime ?: t?.let { JellyLiveApiClient.initialMimeType(it) }
                if (t != null && t.isLive && !stageTriedTs && effectiveMime == MimeTypes.APPLICATION_M3U8) {
                    stageTriedTs = true
                    stageMime = MimeTypes.VIDEO_MP2T
                    return
                }
                android.util.Log.w("JellyLive", "Inline player error code=${error.errorCodeName} mime=$effectiveMime cause=${error.cause?.javaClass?.simpleName}")
                stageBuffering = false
                stageError = "Diagnosing stream error (${error.errorCodeName})…"
                if (t != null && client != null && t.directUrl == null) {
                    scope.launch {
                        val diag = runCatching { client.diagnose(t) }.getOrNull()
                        if (diag != null && stageTarget == t) {
                            val meta = listOfNotNull(
                                diag.host.takeIf { it.isNotBlank() },
                                diag.httpStatus?.let { "HTTP $it" },
                                diag.detectedFormat.takeIf { it.isNotBlank() && it != "unknown" },
                            ).joinToString(" · ")
                            stageError = if (meta.isNotBlank()) "${diag.friendlyMessage}\n$meta" else diag.friendlyMessage
                        } else if (stageTarget == t) {
                            stageError = "Stream unavailable (${error.errorCodeName})"
                        }
                    }
                } else {
                    stageError = "Stream unavailable (${error.errorCodeName})"
                }
            }
        }
        inlinePlayer.addListener(listener)
        onDispose {
            inlinePlayer.removeListener(listener)
            inlinePlayer.release()
        }
    }

    val mediaSessionHelper = remember(context, inlinePlayer) {
        MediaSessionHelper(context.applicationContext, inlinePlayer)
    }
    DisposableEffect(mediaSessionHelper) {
        onDispose { mediaSessionHelper.release() }
    }
    LaunchedEffect(stageTarget) {
        mediaSessionHelper.updateTarget(stageTarget)
    }

    LaunchedEffect(inlinePlayer, stageTarget) {
        if (stageTarget == null || stageTarget?.isLive == true) {
            stagePosMs = 0L; stageDurMs = 0L; return@LaunchedEffect
        }
        while (true) {
            stagePosMs = inlinePlayer.currentPosition.coerceAtLeast(0L)
            if (inlinePlayer.duration > 0L) stageDurMs = inlinePlayer.duration
            delay(500L)
        }
    }

    LaunchedEffect(stageTarget, stageMime) {
        val t = stageTarget
        if (t == null) {
            inlinePlayer.stop()
            inlinePlayer.clearMediaItems()
            stagePlaying = false; stageBuffering = false; stageError = null
            return@LaunchedEffect
        }
        stageBuffering = true; stageError = null
        val url = t.directUrl ?: runCatching { client?.resolveStreamUrl(t, audioAac = false).orEmpty() }
            .onFailure { ex ->
                android.util.Log.w("JellyLive", "resolveStreamUrl failed: ${ex.javaClass.simpleName}: ${ex.message?.replace(Regex("https?://\\S+"), "<URL>")}")
                stageBuffering = false
                stageError = ex.message ?: "Could not resolve stream URL."
            }
            .getOrDefault("")
        if (url.isBlank()) {
            stageBuffering = false
            return@LaunchedEffect
        }
        val headers = client?.getStreamHeaders(t.sourceId).orEmpty()
        if (headers.isNotEmpty()) {
            headers["User-Agent"]?.let { inlineHttpFactory.setUserAgent(it) }
            inlineHttpFactory.setDefaultRequestProperties(headers)
        } else {
            inlineHttpFactory.setUserAgent("JellyLive/2.0")
            inlineHttpFactory.setDefaultRequestProperties(emptyMap())
        }
        val builder = MediaItem.Builder().setUri(url)
        val mime = stageMime ?: JellyLiveApiClient.initialMimeType(t)
        if (!mime.isNullOrBlank()) builder.setMimeType(mime)
        inlinePlayer.setMediaItem(builder.build())
        inlinePlayer.prepare()
        inlinePlayer.playWhenReady = true
    }

    LaunchedEffect(stageMuted) { inlinePlayer.volume = if (stageMuted) 0f else 1f }
    LaunchedEffect(stagePlaying, stageTarget) { onPlayingStateChanged(stagePlaying && stageTarget != null) }

    fun playInline(target: PlaybackTarget, queue: List<PlaybackTarget>, seriesId: String? = null) {
        onPushRecent(if (target.kind == "episode" && !seriesId.isNullOrBlank()) seriesId else target.itemId)
        activeSeriesId = if (target.kind == "episode") seriesId else null
        if (playerMode == PlayerMode.EXTERNAL) {
            onPlay(target, queue)
            return
        }
        stageQueue = queue
        stageTriedTs = false
        stageMime = JellyLiveApiClient.initialMimeType(target)
        stageTarget = target
    }

    fun stopInlineStage() {
        inlinePlayer.stop()
        inlinePlayer.clearMediaItems()
        stageTarget = null
        stageError = null
        stageBuffering = false
        stagePosMs = 0L
        stageDurMs = 0L
    }

    fun openFullscreenStage() {
        val t = stageTarget ?: return
        inlinePlayer.stop()
        inlinePlayer.clearMediaItems()
        val q = stageQueue
        stageTarget = null
        onPlay(t, q)
    }

    fun loadTab(source: SourceDto, targetTab: HomeTab, force: Boolean = false) {
        val normTab = if (targetTab == HomeTab.EPG) HomeTab.LIVE else targetTab
        val sourceChanged = cachedSourceId != source.id
        if (sourceChanged) {
            cachedSourceId = source.id
            stopInlineStage()
            stageQueue = emptyList()
            stageMime = null
            stageTriedTs = false
            channels = emptyList()
            movies = emptyList()
            seriesList = emptyList()
            loadedTabs = emptySet()
            activeSeriesId = null
            activeSeries = null
            lastSeriesInfo = null
            seriesError = null
            search = ""
            showSearch = false
            showPaneSearch = false
            seriesLimit = 60
            liveGuideEntries = emptyList()
            liveGuideError = null
            showLiveGuideSheet = false
            showVodDetailsDialog = false
            showCategoryPopover = false
            showVodPopover = false
        }
        error = null
        selectedCategory = null
        if (!force && !sourceChanged && loadedTabs.contains(normTab)) {
            loading = false
            return
        }
        loading = true
        scope.launch {
            runCatching {
                if (jellyfinSession != null && jfClient != null) {
                    when (normTab) {
                        HomeTab.LIVE, HomeTab.EPG -> channels = jfClient.getLiveChannels(jellyfinSession)
                        HomeTab.MOVIES -> movies = jfClient.getItems(jellyfinSession, "Movie")
                        HomeTab.SERIES -> seriesList = jfClient.getItems(jellyfinSession, "Series")
                    }
                } else if (client != null) {
                    when (normTab) {
                        HomeTab.LIVE, HomeTab.EPG -> channels = client.getLiveChannels(source.id)
                        HomeTab.MOVIES -> movies = client.getVodItems(source.id)
                        HomeTab.SERIES -> seriesList = client.getSeriesItems(source.id)
                    }
                }
                loadedTabs = loadedTabs + normTab
            }.onFailure { ex -> error = ex.message ?: "Failed to load ${targetTab.label}" }
            loading = false
        }
    }

    LaunchedEffect(client, jellyfinSession, initialSourceId) {
        error = null
        val activeId = if (jellyfinSession != null) "jellyfin" else initialSourceId
        if (cachedSourceId != activeId) {
            stageTarget = null
        }
        if (jellyfinSession != null) {
            val jfSource = SourceDto("jellyfin", jellyfinSession.serverName, "jellyfin", true, true, true)
            sources = listOf(jfSource); activeSource = jfSource
            loadTab(jfSource, HomeTab.LIVE)
            // Quietly prefetch VOD counts once per source (no spinner, cached until source switch/refresh)
            scope.launch {
                if (!loadedTabs.contains(HomeTab.MOVIES)) {
                    runCatching { movies = jfClient!!.getItems(jellyfinSession, "Movie"); loadedTabs = loadedTabs + HomeTab.MOVIES }
                }
                if (!loadedTabs.contains(HomeTab.SERIES)) {
                    runCatching { seriesList = jfClient!!.getItems(jellyfinSession, "Series"); loadedTabs = loadedTabs + HomeTab.SERIES }
                }
            }
            return@LaunchedEffect
        }
        if (client == null) { loading = false; return@LaunchedEffect }
        runCatching {
            val list = client.getSources().filter { it.enabled }
            sources = list
            if (list.isEmpty()) { loading = false; onRequireAddSource(); return@LaunchedEffect }
            val chosen = list.firstOrNull { it.id == initialSourceId } ?: list.first()
            activeSource = chosen; onSourceSelected(chosen.id)
            loadTab(chosen, HomeTab.LIVE)
            // Quietly prefetch VOD counts once per source (no spinner, cached until source switch/refresh)
            scope.launch {
                if (chosen.supportsVod && !loadedTabs.contains(HomeTab.MOVIES)) {
                    runCatching { movies = client.getVodItems(chosen.id); loadedTabs = loadedTabs + HomeTab.MOVIES }
                }
                if (chosen.supportsSeries && !loadedTabs.contains(HomeTab.SERIES)) {
                    runCatching { seriesList = client.getSeriesItems(chosen.id); loadedTabs = loadedTabs + HomeTab.SERIES }
                }
            }
        }.onFailure { ex -> error = ex.message ?: "Failed to load sources"; loading = false }
    }

    val categoryCounts: List<Pair<String, Int>> = remember(tab, channels, movies, seriesList) {
        val raw = when (tab) {
            HomeTab.LIVE, HomeTab.EPG -> channels.mapNotNull { it.categoryName ?: it.categoryId.takeIf(String::isNotBlank) }
            HomeTab.MOVIES -> movies.mapNotNull { it.categoryName ?: it.categoryId.takeIf(String::isNotBlank) }
            HomeTab.SERIES -> seriesList.mapNotNull { it.categoryName ?: it.categoryId.takeIf(String::isNotBlank) }
        }
        raw.groupingBy { it }.eachCount().entries.sortedBy { it.key }.map { it.key to it.value }
    }

    val q = search.trim()
    val filteredLive = remember(channels, selectedCategory, q, favorites, recents, liveSort, liveFavOnly) {
        val base = channels.filter { c ->
            val catMatch = when (selectedCategory) {
                null -> true
                "__fav__" -> favorites.contains(c.id)
                "__recent__" -> recents.contains(c.id)
                else -> (c.categoryName ?: c.categoryId) == selectedCategory
            }
            val favMatch = !liveFavOnly || favorites.contains(c.id)
            catMatch && favMatch && (q.isBlank() || c.name.contains(q, ignoreCase = true))
        }
        when (liveSort) {
            "name-asc" -> base.sortedBy { it.name.lowercase() }
            "name-desc" -> base.sortedByDescending { it.name.lowercase() }
            "number-asc" -> base.sortedBy { it.number?.toIntOrNull() ?: Int.MAX_VALUE }
            "number-desc" -> base.sortedByDescending { it.number?.toIntOrNull() ?: -1 }
            else -> base
        }
    }
    val filteredMovies = remember(movies, selectedCategory, q, favorites, recents, vodSort, vodMinRating, vodFavOnly) {
        val base = movies.filter { m ->
            val catMatch = when (selectedCategory) {
                null -> true
                "__fav__" -> favorites.contains(m.id)
                "__recent__" -> recents.contains(m.id)
                else -> (m.categoryName ?: m.categoryId) == selectedCategory
            }
            val ratingOk = vodMinRating <= 0 || (parseVodRating(m.rating) ?: 0.0) >= vodMinRating
            val favOk = !vodFavOnly || favorites.contains(m.id)
            catMatch && ratingOk && favOk && (q.isBlank() || m.name.contains(q, ignoreCase = true))
        }
        sortVodList(base, vodSort)
    }
    val filteredSeries = remember(seriesList, selectedCategory, q, favorites, recents, vodSort, vodMinRating, vodFavOnly) {
        val base = seriesList.filter { s ->
            val catMatch = when (selectedCategory) {
                null -> true
                "__fav__" -> favorites.contains(s.id)
                "__recent__" -> recents.contains(s.id)
                else -> (s.categoryName ?: s.categoryId) == selectedCategory
            }
            val ratingOk = vodMinRating <= 0 || (parseVodRating(s.rating) ?: 0.0) >= vodMinRating
            val favOk = !vodFavOnly || favorites.contains(s.id)
            catMatch && ratingOk && favOk && (q.isBlank() || s.name.contains(q, ignoreCase = true))
        }
        sortVodList(base, vodSort)
    }

    val stageIdx = stageTarget?.let { t -> stageQueue.indexOfFirst { it.itemId == t.itemId } } ?: -1
    val canPrev = stageIdx > 0
    val canNext = stageIdx in 0 until stageQueue.lastIndex

    val isLivePlaying = stagePlaying && stageTarget?.isLive == true
    val isVodPlaying = stagePlaying && stageTarget?.isLive == false
    val indicatorColor = when {
        isLivePlaying -> Color(0xFFEF4444)
        isVodPlaying -> Color(0xFF22C55E)
        stageError != null -> JellyDanger
        stageBuffering && stageTarget != null -> JellyWarn
        else -> Color(0xFF94A3B8).copy(alpha = 0.45f)
    }
    val pulseTransition = rememberInfiniteTransition(label = "livePulse")
    val livePulseAlpha by pulseTransition.animateFloat(
        initialValue = 1f,
        targetValue = 0.65f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 900, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "livePulseAlpha",
    )
    val effectiveIndicatorColor = if (isLivePlaying || isVodPlaying) indicatorColor.copy(alpha = livePulseAlpha) else indicatorColor

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(JellyBg)
            .safeDrawingPadding(),
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
        // ── 1. Top Toolbar (Logo + Playing Dot, Search, Grid, Refresh, Filter, Source, Settings) ──
        Row(
            modifier = Modifier.fillMaxWidth().background(JellySurface).padding(horizontal = 8.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            HomeHeaderLogo(effectiveIndicatorColor)

            if (showSearch) {
                val topSearchFocus = remember { FocusRequester() }
                LaunchedEffect(Unit) { runCatching { topSearchFocus.requestFocus() } }
                Surface(
                    color = JellySurfaceHigh,
                    shape = RoundedCornerShape(8.dp),
                    border = BorderStroke(1.dp, JellyAccentBorder),
                    modifier = Modifier.weight(1f).height(32.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxSize().padding(horizontal = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Icon(
                            Icons.Rounded.Search,
                            contentDescription = "Apply search",
                            tint = JellyAccent,
                            modifier = Modifier.size(15.dp).clickable { showSearch = false },
                        )
                        Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                            if (search.isEmpty()) {
                                Text(
                                    "Search ${tab.label.lowercase()}...",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = JellyMuted,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            BasicTextField(
                                value = search,
                                onValueChange = { search = it },
                                singleLine = true,
                                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                                keyboardActions = KeyboardActions(onSearch = { showSearch = false }),
                                textStyle = MaterialTheme.typography.bodySmall.copy(color = JellyText),
                                cursorBrush = SolidColor(JellyAccent),
                                modifier = Modifier.fillMaxWidth().focusRequester(topSearchFocus),
                            )
                        }
                        Icon(
                            Icons.Rounded.Close,
                            contentDescription = "Clear and close search",
                            tint = JellyMuted,
                            modifier = Modifier.size(15.dp).clickable {
                                search = ""
                                showSearch = false
                            },
                        )
                    }
                }
            } else {
                Spacer(Modifier.weight(1f))
                SmallToolBtn(Icons.Rounded.Search, "Search", active = search.isNotBlank(), badge = search.isNotBlank()) { showSearch = true }
                Spacer(Modifier.weight(1f))

                SmallToolBtn(Icons.Rounded.Refresh, "Refresh") { activeSource?.let { loadTab(it, tab, force = true) } }
                val hasCategoryFilter = selectedCategory != null && selectedCategory != "__fav__" && selectedCategory != "__recent__"
                SmallToolBtn(Icons.Rounded.FilterAlt, "Manage categories", active = hasCategoryFilter, badge = hasCategoryFilter) {
                    if (client != null && activeSource != null && jellyfinSession == null) showManageCategories = true
                    else showCategoryPopover = true
                }
            }

            Box {
                Surface(
                    color = JellySurfaceHigh,
                    shape = RoundedCornerShape(8.dp),
                    border = BorderStroke(1.dp, JellyBorder),
                    modifier = Modifier.height(32.dp).clickable(enabled = sources.isNotEmpty()) { showSourceMenu = true },
                ) {
                    Row(
                        modifier = Modifier.fillMaxHeight().padding(horizontal = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        Text(
                            text = activeSource?.name ?: "Source",
                            style = MaterialTheme.typography.labelSmall,
                            color = JellyText,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.widthIn(max = 90.dp),
                        )
                        Icon(Icons.Rounded.KeyboardArrowDown, null, tint = JellyMuted, modifier = Modifier.size(14.dp))
                    }
                }
                DropdownMenu(expanded = showSourceMenu, onDismissRequest = { showSourceMenu = false }, containerColor = JellySurface) {
                    sources.forEach { s ->
                        DropdownMenuItem(
                            text = { Text((if (activeSource?.id == s.id) "✓ " else "") + s.name, color = if (activeSource?.id == s.id) JellyAccent else JellyText) },
                            onClick = {
                                val changed = activeSource?.id != s.id
                                activeSource = s
                                onSourceSelected(s.id)
                                showSourceMenu = false
                                loadTab(s, tab, force = changed)
                            },
                        )
                    }
                    if (jellyfinSession == null) {
                        HorizontalDivider(color = JellyBorder)
                        DropdownMenuItem(text = { Text("+ Add source…", color = JellyAccent) }, onClick = { showSourceMenu = false; onAddSource() })
                    }
                }
            }

            SmallToolBtn(Icons.Rounded.Settings, "Settings") { showSettingsModal = true }
        }

        // ── 2. EPG View (Image 4) ─────────────────────────────────────────────
        if (tab == HomeTab.EPG) {
            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                val src = activeSource
                EpgGridPane(
                    channels = filteredLive,
                    categories = categoryCounts,
                    selectedCategory = selectedCategory,
                    limit = epgLimit,
                    onLoadMore = { epgLimit += 60 },
                    onLoadAll = { epgLimit = filteredLive.size },
                    onOpenCategoryPicker = { showCategoryPopover = true },
                    onWatchChannel = { ch ->
                        if (src != null) {
                            tab = HomeTab.LIVE
                            val t = PlaybackTarget(
                                sourceId = src.id, sourceName = src.name, kind = "live", itemId = ch.id,
                                title = ch.name, subtitle = ch.categoryName,
                                ext = if (src.type.equals("xtream", true)) "ts" else null, isLive = true,
                                directUrl = if (jellyfinSession != null && jfClient != null) jfClient.buildPlaybackUrl(jellyfinSession, ch.id, true) else null,
                            )
                            playInline(t, listOf(t))
                        }
                    },
                )
            }
        } else {
            // ── 2b. Embedded 16:9 Stage (Live TV + VOD, Images 1 & 3) ─────────
            val isVod = tab == HomeTab.MOVIES || tab == HomeTab.SERIES
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 8.dp, vertical = 6.dp)
                    .aspectRatio(16f / 9f)
                    .clip(RoundedCornerShape(10.dp))
                    .background(Color.Black),
            ) {
                if (stageTarget != null) {
                    AndroidView(
                        modifier = Modifier.fillMaxSize(),
                        factory = { ctx -> PlayerView(ctx).apply { useController = false; player = inlinePlayer } },
                        update = { view -> view.player = inlinePlayer },
                    )
                } else {
                    Text(
                        text = if (isVod) "Pick a movie or series from the list to start watching." else "Pick a channel from the list to start watching live.",
                        style = MaterialTheme.typography.bodySmall,
                        color = JellyMuted,
                        modifier = Modifier.align(Alignment.Center),
                    )
                }
                if (stageTarget != null && stageBuffering && stageError == null) {
                    CircularProgressIndicator(modifier = Modifier.align(Alignment.Center).size(28.dp), color = JellyAccent, strokeWidth = 2.5.dp)
                } else if (stageError != null) {
                    Column(
                        modifier = Modifier.align(Alignment.Center).padding(12.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Text(stageError ?: "", color = JellyDanger, style = MaterialTheme.typography.labelSmall)
                        TextButton(onClick = ::openFullscreenStage) { Text("Diagnose", color = JellyAccent) }
                    }
                }

                Column(
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .fillMaxWidth()
                        .background(Brush.verticalGradient(listOf(Color.Transparent, Color(0xCC000000))))
                        .padding(horizontal = 8.dp, vertical = 2.dp),
                ) {
                    if (isVod) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            val posSec = stagePosMs / 1000L
                            Text("%d:%02d".format(posSec / 60L, posSec % 60L), style = MaterialTheme.typography.labelSmall, color = Color.White)
                            val max = if (stageDurMs > 0L) stageDurMs.toFloat() else 1f
                            Slider(
                                value = if (stageDurMs > 0L) stagePosMs.toFloat().coerceIn(0f, max) else 0f,
                                valueRange = 0f..max,
                                enabled = stageDurMs > 0L,
                                onValueChange = { inlinePlayer.seekTo(it.toLong()) },
                                modifier = Modifier.weight(1f).height(22.dp),
                                colors = SliderDefaults.colors(thumbColor = JellyAccent, activeTrackColor = JellyAccent),
                            )
                        }
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                            IconButton(
                                onClick = { if (stageTarget != null) { if (inlinePlayer.isPlaying) inlinePlayer.pause() else inlinePlayer.play() } },
                                modifier = Modifier.size(32.dp),
                            ) {
                                Icon(if (stagePlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow, null, tint = Color.White, modifier = Modifier.size(20.dp))
                            }
                            IconButton(onClick = { stageTarget = null }, modifier = Modifier.size(32.dp)) {
                                Icon(Icons.Rounded.Stop, null, tint = Color.White, modifier = Modifier.size(18.dp))
                            }
                            if (!isVod) {
                                Surface(color = JellyDanger.copy(alpha = 0.25f), shape = RoundedCornerShape(6.dp)) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                                    ) {
                                        Box(Modifier.size(5.dp).clip(CircleShape).background(JellyDanger))
                                        Text("LIVE", style = MaterialTheme.typography.labelSmall, color = Color.White, fontWeight = FontWeight.Bold)
                                    }
                                }
                            }
                        }
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            stageTarget?.let { t ->
                                val isFav = favorites.contains(t.itemId)
                                IconButton(onClick = { onToggleFavorite(t.itemId) }, modifier = Modifier.size(32.dp)) {
                                    Icon(if (isFav) Icons.Rounded.Favorite else Icons.Rounded.FavoriteBorder, null, tint = if (isFav) JellyDanger else Color.White, modifier = Modifier.size(17.dp))
                                }
                            }
                            IconButton(onClick = { stageMuted = !stageMuted }, modifier = Modifier.size(32.dp)) {
                                Icon(if (stageMuted) Icons.AutoMirrored.Rounded.VolumeOff else Icons.AutoMirrored.Rounded.VolumeUp, null, tint = Color.White, modifier = Modifier.size(17.dp))
                            }
                            IconButton(onClick = ::openFullscreenStage, modifier = Modifier.size(32.dp)) {
                                Icon(Icons.Rounded.Fullscreen, null, tint = Color.White, modifier = Modifier.size(19.dp))
                            }
                        }
                    }
                }
            }

            // ── 3. Info Bar (Live TV: Prev/Next/Fullscreen | VOD: Select a title + Fullscreen) ──
            Surface(
                color = JellySurface,
                shape = RoundedCornerShape(10.dp),
                border = BorderStroke(1.dp, JellyBorder),
                modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp),
            ) {
                if (isVod) {
                    val activeVodItem = remember(stageTarget, activeSeriesId, movies, seriesList) {
                        val t = stageTarget ?: return@remember null
                        when (t.kind) {
                            "episode" -> seriesList.firstOrNull { it.id == activeSeriesId }
                            "series" -> seriesList.firstOrNull { it.id == t.itemId }
                            else -> movies.firstOrNull { it.id == t.itemId }
                        }
                    }
                    Row(
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(stageTarget?.title ?: "Select a title", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, color = JellyText, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            val vodMetaSub = if (stageTarget != null) {
                                val typeLabel = if (stageTarget!!.kind == "series" || stageTarget!!.kind == "episode") "Series" else "Movie"
                                val yr = activeVodItem?.let(::displayVodYear)
                                val rt = formatVodRating(activeVodItem?.rating)?.let { "★ $it" }
                                listOfNotNull(typeLabel, yr, rt).joinToString(" · ")
                            } else {
                                "VOD powered by JellyLive"
                            }
                            Text(vodMetaSub, style = MaterialTheme.typography.labelSmall, color = JellyMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        if (stageTarget != null) {
                            Surface(
                                color = JellySurfaceHigh,
                                shape = RoundedCornerShape(8.dp),
                                border = BorderStroke(1.dp, JellyBorder),
                                modifier = Modifier.size(width = 34.dp, height = 30.dp).clickable { stopInlineStage() },
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Icon(Icons.Rounded.Stop, "Stop", tint = JellyDanger, modifier = Modifier.size(16.dp))
                                }
                            }
                        }
                        if (tab == HomeTab.SERIES && stageTarget?.kind == "episode" && lastSeriesInfo != null) {
                            Surface(
                                color = JellySurfaceHigh,
                                shape = RoundedCornerShape(8.dp),
                                border = BorderStroke(1.dp, JellyBorder),
                                modifier = Modifier.size(width = 34.dp, height = 30.dp).clickable { activeSeries = lastSeriesInfo },
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Icon(Icons.AutoMirrored.Rounded.FormatListBulleted, "Episodes", tint = JellyAccent, modifier = Modifier.size(16.dp))
                                }
                            }
                        }
                        Surface(
                            color = if (showVodDetailsDialog) JellyAccentSoft else JellySurfaceHigh,
                            shape = RoundedCornerShape(8.dp),
                            border = BorderStroke(1.dp, if (showVodDetailsDialog) JellyAccentBorder else JellyBorder),
                            modifier = Modifier.size(width = 34.dp, height = 30.dp).clickable(enabled = stageTarget != null && (activeVodItem != null || lastSeriesInfo != null || activeSeries != null)) { showVodDetailsDialog = true },
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(Icons.Rounded.Info, "Details", tint = if (stageTarget != null) JellyAccent else JellyMuted, modifier = Modifier.size(16.dp))
                            }
                        }
                        Surface(
                            color = if (stageTarget != null) JellyAccentSoft else JellySurfaceHigh,
                            shape = RoundedCornerShape(8.dp),
                            border = BorderStroke(1.dp, if (stageTarget != null) JellyAccentBorder else JellyBorder),
                            modifier = Modifier.size(width = 34.dp, height = 30.dp).clickable(enabled = stageTarget != null) { openFullscreenStage() },
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(Icons.Rounded.OpenInFull, "Fullscreen", tint = if (stageTarget != null) JellyAccent else JellyMuted, modifier = Modifier.size(16.dp))
                            }
                        }
                    }
                } else {
                    Row(
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(stageTarget?.title ?: "Select a channel", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, color = JellyText, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(stageTarget?.subtitle ?: "Live TV powered by JellyLive", style = MaterialTheme.typography.labelSmall, color = JellyMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        if (stageTarget != null) {
                            Surface(
                                color = JellySurfaceHigh,
                                shape = RoundedCornerShape(8.dp),
                                border = BorderStroke(1.dp, JellyBorder),
                                modifier = Modifier.size(width = 32.dp, height = 30.dp).clickable { stopInlineStage() },
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Icon(Icons.Rounded.Stop, "Stop", tint = JellyDanger, modifier = Modifier.size(16.dp))
                                }
                            }
                        }
                        Surface(
                            color = if (showLiveGuideSheet) JellyAccentSoft else JellySurfaceHigh,
                            shape = RoundedCornerShape(8.dp),
                            border = BorderStroke(1.dp, if (showLiveGuideSheet) JellyAccentBorder else JellyBorder),
                            modifier = Modifier.size(width = 32.dp, height = 30.dp).clickable {
                                showLiveGuideSheet = !showLiveGuideSheet
                                val t = stageTarget
                                val src = activeSource
                                if (showLiveGuideSheet && t != null && src != null && client != null && jellyfinSession == null) {
                                    liveGuideLoading = true
                                    liveGuideError = null
                                    liveGuideEntries = emptyList()
                                    scope.launch {
                                        runCatching { client.getChannelEpg(src.id, t.itemId, limit = 12) }
                                            .onSuccess { liveGuideEntries = it }
                                            .onFailure { liveGuideError = it.message ?: "Could not load program guide." }
                                        liveGuideLoading = false
                                    }
                                }
                            },
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(Icons.Rounded.CalendarMonth, "Program Guide", tint = if (showLiveGuideSheet) JellyAccent else JellyText, modifier = Modifier.size(16.dp))
                            }
                        }
                        Surface(
                            color = JellySurfaceHigh,
                            shape = RoundedCornerShape(8.dp),
                            border = BorderStroke(1.dp, JellyBorder),
                            modifier = Modifier.size(width = 32.dp, height = 30.dp).clickable(enabled = canPrev) { if (canPrev) playInline(stageQueue[stageIdx - 1], stageQueue) },
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(Icons.Rounded.KeyboardArrowUp, "Prev", tint = if (canPrev) JellyText else JellyMuted.copy(alpha = 0.4f), modifier = Modifier.size(18.dp))
                            }
                        }
                        Surface(
                            color = JellySurfaceHigh,
                            shape = RoundedCornerShape(8.dp),
                            border = BorderStroke(1.dp, JellyBorder),
                            modifier = Modifier.size(width = 32.dp, height = 30.dp).clickable(enabled = canNext) { if (canNext) playInline(stageQueue[stageIdx + 1], stageQueue) },
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(Icons.Rounded.KeyboardArrowDown, "Next", tint = if (canNext) JellyText else JellyMuted.copy(alpha = 0.4f), modifier = Modifier.size(18.dp))
                            }
                        }
                        Surface(
                            color = if (stageTarget != null) JellyAccentSoft else JellySurfaceHigh,
                            shape = RoundedCornerShape(8.dp),
                            border = BorderStroke(1.dp, if (stageTarget != null) JellyAccentBorder else JellyBorder),
                            modifier = Modifier.size(width = 32.dp, height = 30.dp).clickable(enabled = stageTarget != null) { openFullscreenStage() },
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(Icons.Rounded.OpenInFull, "Fullscreen", tint = if (stageTarget != null) JellyAccent else JellyMuted, modifier = Modifier.size(16.dp))
                            }
                        }
                    }
                }
            }

            // ── 4. Segmented Pane Toolbar (Image 2) ───────────────────────────
            val isGroupedVod = (tab == HomeTab.MOVIES || tab == HomeTab.SERIES) &&
                (selectedCategory == "__recent__" || selectedCategory == "__fav__")
            val paneLabel = when {
                isGroupedVod && selectedCategory == "__recent__" -> "RECENT"
                isGroupedVod && selectedCategory == "__fav__" -> "FAVORITES"
                tab == HomeTab.LIVE -> "CHANNELS"
                tab == HomeTab.MOVIES -> "MOVIES"
                tab == HomeTab.SERIES -> "SERIES"
                else -> "EPG"
            }
            val countPill = when {
                isGroupedVod -> "%,d ITEMS".format(filteredLive.size + filteredMovies.size + filteredSeries.size)
                tab == HomeTab.LIVE -> "%,d CH".format(filteredLive.size)
                tab == HomeTab.MOVIES -> "%,d TITLES".format(filteredMovies.size)
                tab == HomeTab.SERIES -> "%,d TITLES".format(filteredSeries.size)
                else -> ""
            }
            LaunchedEffect(showPaneSearch) {
                if (showPaneSearch) {
                    runCatching { paneSearchFocus.requestFocus() }
                }
            }
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                if (showPaneSearch) {
                    // Inline pane header search (mirrors plugin wirePaneHeaderSearch in 06b3-sort-search.js)
                    Surface(
                        color = JellyBg,
                        shape = RoundedCornerShape(8.dp),
                        border = BorderStroke(1.dp, JellyAccentBorder),
                        modifier = Modifier.weight(1f).height(32.dp),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxSize().padding(horizontal = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Icon(
                                Icons.Rounded.Search, "Apply search",
                                tint = JellyAccent,
                                modifier = Modifier.size(15.dp).clickable { showPaneSearch = false },
                            )
                            Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                                if (search.isEmpty()) {
                                    Text("Search ${paneLabel.lowercase()}...", style = MaterialTheme.typography.bodySmall, color = JellyMuted, maxLines = 1)
                                }
                                BasicTextField(
                                    value = search,
                                    onValueChange = { search = it },
                                    singleLine = true,
                                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                                    keyboardActions = KeyboardActions(onSearch = { showPaneSearch = false }),
                                    textStyle = MaterialTheme.typography.bodySmall.copy(color = JellyText),
                                    cursorBrush = SolidColor(JellyAccent),
                                    modifier = Modifier.fillMaxWidth().focusRequester(paneSearchFocus),
                                )
                            }
                            Icon(
                                Icons.Rounded.Close, "Clear and close search",
                                tint = JellyMuted,
                                modifier = Modifier.size(16.dp).clickable {
                                    search = ""
                                    showPaneSearch = false
                                },
                            )
                        }
                    }
                } else {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Icon(if (isVod) Icons.Rounded.Movie else Icons.Rounded.Tv, null, tint = JellyMuted, modifier = Modifier.size(15.dp))
                        Text(paneLabel, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, color = JellyMuted)
                    }
                    Spacer(Modifier.weight(1f))
                    SmallToolBtn(Icons.Rounded.Search, "Search", active = search.isNotBlank(), badge = search.isNotBlank()) { showPaneSearch = true }
                }
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    // Segmented [List | Compact Grid | Large Grid | Filter]
                    Surface(color = JellySurface, shape = RoundedCornerShape(8.dp), border = BorderStroke(1.dp, JellyBorder)) {
                        Row(
                            modifier = Modifier.padding(2.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            SegBtn(Icons.AutoMirrored.Rounded.FormatListBulleted, active = viewMode == 0) { viewMode = 0 }
                            SegBtn(Icons.Rounded.Apps, active = viewMode == 1) { viewMode = 1 }
                            SegBtn(Icons.Rounded.GridView, active = viewMode == 2) { viewMode = 2 }
                            Box(
                                modifier = Modifier
                                    .padding(horizontal = 2.dp)
                                    .width(1.dp)
                                    .height(18.dp)
                                    .background(JellyBorder),
                            )
                            val sortActive = if (isVod) {
                                vodSort != "default" || vodMinRating > 0 || vodFavOnly
                            } else {
                                liveSort != "default" || liveFavOnly || liveEpgOnly
                            }
                            SegBtn(Icons.Rounded.Tune, active = sortActive, badge = sortActive) { showSortMenu = true }
                        }
                    }
                    Surface(color = JellySurfaceHigh, shape = RoundedCornerShape(999.dp)) {
                        Text(countPill, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.SemiBold, color = JellyText, modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp))
                    }
                }
            }
            HorizontalDivider(color = JellyBorder)

            // ── 5. List / Grid Body ───────────────────────────────────────────
            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                if (loading) {
                    CircularProgressIndicator(modifier = Modifier.align(Alignment.Center), color = JellyAccent)
                } else if (error != null) {
                    Text(error ?: "", color = JellyDanger, modifier = Modifier.align(Alignment.Center).padding(16.dp))
                } else if (activeSource != null) {
                    val src = activeSource!!
                    val openSeries: (VodItemDto) -> Unit = { s ->
                        seriesLoading = true; seriesError = null
                        activeSeries = SeriesInfoDto(s.id, s.name, s.plot, s.posterUrl, emptyList())
                        scope.launch {
                            runCatching {
                                if (jellyfinSession != null && jfClient != null) jfClient.getSeriesEpisodes(jellyfinSession, s.id, s.name)
                                else client!!.getSeriesInfo(src.id, s.id)
                            }.onSuccess { activeSeries = it; lastSeriesInfo = it }
                                .onFailure { seriesError = it.message ?: "Could not load episodes." }
                            seriesLoading = false
                        }
                    }
                    if (isGroupedVod) {
                        val liveQueue = filteredLive.map { c ->
                            PlaybackTarget(
                                sourceId = src.id, sourceName = src.name, kind = "live", itemId = c.id,
                                title = c.name, subtitle = c.categoryName,
                                ext = if (src.type.equals("xtream", true)) "ts" else null, isLive = true,
                                directUrl = if (jellyfinSession != null && jfClient != null) jfClient.buildPlaybackUrl(jellyfinSession, c.id, true) else null,
                            )
                        }
                        if (filteredLive.isEmpty() && filteredMovies.isEmpty() && filteredSeries.isEmpty()) {
                            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                                Text(
                                    text = if (selectedCategory == "__recent__") "No recent channels, movies, or series yet." else "No favorite channels, movies, or series yet.",
                                    color = JellyMuted,
                                    style = MaterialTheme.typography.bodySmall,
                                )
                            }
                        } else if (viewMode == 0) {
                            LazyColumn(modifier = Modifier.fillMaxSize()) {
                                if (filteredLive.isNotEmpty()) {
                                    item(key = "grp-live-hdr") {
                                        GroupedVodHeader(Icons.Rounded.Tv, "LIVE TV", filteredLive.size)
                                    }
                                    items(filteredLive.size, key = { "gl-${filteredLive[it].id}" }) { idx ->
                                        val ch = filteredLive[idx]
                                        val isActive = stageTarget?.itemId == ch.id
                                        ChannelCard(
                                            index = ch.number ?: (idx + 1).toString(), title = ch.name, category = ch.categoryName, logoUrl = ch.logoUrl,
                                            active = isActive, isPlaying = isActive && stagePlaying, isFav = favorites.contains(ch.id),
                                            onToggleFav = { onToggleFavorite(ch.id) }, onClick = { playInline(liveQueue[idx], liveQueue) },
                                        )
                                        if (idx < filteredLive.lastIndex) {
                                            HorizontalDivider(
                                                color = JellyBorder.copy(alpha = 0.65f),
                                                thickness = 0.5.dp,
                                                modifier = Modifier.padding(start = 78.dp, end = 12.dp),
                                            )
                                        }
                                    }
                                }
                                if (filteredMovies.isNotEmpty()) {
                                    item(key = "grp-movies-hdr") {
                                        GroupedVodHeader(Icons.Rounded.Movie, "MOVIES", filteredMovies.size)
                                    }
                                    items(filteredMovies.size, key = { "gm-${filteredMovies[it].id}" }) { idx ->
                                        val m = filteredMovies[idx]
                                        val mt = PlaybackTarget(
                                            sourceId = src.id, sourceName = src.name, kind = "vod", itemId = m.id,
                                            title = m.name, subtitle = displayVodYear(m), ext = m.containerExtension, isLive = false,
                                            knownDurationSeconds = JellyLiveApiClient.parseDurationSeconds(m.duration),
                                            directUrl = if (jellyfinSession != null && jfClient != null) jfClient.buildPlaybackUrl(jellyfinSession, m.id, false) else null,
                                        )
                                        val isActive = stageTarget?.itemId == m.id
                                        VodListRow(
                                            title = m.name,
                                            meta = listOfNotNull(displayVodYear(m), m.duration, m.categoryName).joinToString(" · "),
                                            imageUrl = m.posterUrl,
                                            rating = formatVodRating(m.rating),
                                            active = isActive,
                                            isPlaying = isActive && stagePlaying,
                                            isFav = favorites.contains(m.id),
                                            onToggleFav = { onToggleFavorite(m.id) },
                                            onClick = { playInline(mt, listOf(mt)) },
                                        )
                                        if (idx < filteredMovies.lastIndex) {
                                            HorizontalDivider(
                                                color = JellyBorder.copy(alpha = 0.65f),
                                                thickness = 0.5.dp,
                                                modifier = Modifier.padding(start = 58.dp, end = 12.dp),
                                            )
                                        }
                                    }
                                }
                                if (filteredSeries.isNotEmpty()) {
                                    item(key = "grp-series-hdr") {
                                        GroupedVodHeader(Icons.Rounded.Layers, "SERIES", filteredSeries.size)
                                    }
                                    items(filteredSeries.size, key = { "gs-${filteredSeries[it].id}" }) { idx ->
                                        val s = filteredSeries[idx]
                                        val isActive = activeSeriesId == s.id
                                        VodListRow(
                                            title = s.name,
                                            meta = listOfNotNull(displayVodYear(s), s.categoryName).joinToString(" · "),
                                            imageUrl = s.posterUrl,
                                            rating = formatVodRating(s.rating),
                                            active = isActive,
                                            isPlaying = isActive && stagePlaying,
                                            isFav = favorites.contains(s.id),
                                            onToggleFav = { onToggleFavorite(s.id) },
                                            onClick = { openSeries(s) },
                                        )
                                        if (idx < filteredSeries.lastIndex) {
                                            HorizontalDivider(
                                                color = JellyBorder.copy(alpha = 0.65f),
                                                thickness = 0.5.dp,
                                                modifier = Modifier.padding(start = 58.dp, end = 12.dp),
                                            )
                                        }
                                    }
                                }
                            }
                        } else {
                            val cols = if (viewMode == 1) 4 else 2
                            LazyVerticalGrid(
                                columns = GridCells.Fixed(cols),
                                modifier = Modifier.fillMaxSize().padding(horizontal = 8.dp),
                                verticalArrangement = Arrangement.spacedBy(10.dp),
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                                contentPadding = PaddingValues(vertical = 8.dp),
                            ) {
                                if (filteredLive.isNotEmpty()) {
                                    item(key = "gg-live-hdr", span = { GridItemSpan(cols) }) {
                                        GroupedVodHeader(Icons.Rounded.Tv, "LIVE TV", filteredLive.size)
                                    }
                                    items(filteredLive.size, key = { "ggl-${filteredLive[it].id}" }) { idx ->
                                        val ch = filteredLive[idx]
                                        val isActive = stageTarget?.itemId == ch.id
                                        Surface(
                                            color = if (isActive) JellyAccentSoft else JellySurface,
                                            shape = RoundedCornerShape(10.dp),
                                            border = BorderStroke(1.dp, if (isActive) JellyAccentBorder else JellyBorder),
                                            modifier = Modifier.clickable { playInline(liveQueue[idx], liveQueue) },
                                        ) {
                                            Column(modifier = Modifier.padding(8.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                                if (!ch.logoUrl.isNullOrBlank()) AsyncImage(ch.logoUrl, ch.name, contentScale = ContentScale.Fit, modifier = Modifier.height(32.dp).fillMaxWidth())
                                                else Icon(Icons.Rounded.Tv, null, tint = JellyAccent, modifier = Modifier.size(26.dp))
                                                Text(ch.name, style = MaterialTheme.typography.labelSmall, color = JellyText, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            }
                                        }
                                    }
                                }
                                if (filteredMovies.isNotEmpty()) {
                                    item(key = "gg-movies-hdr", span = { GridItemSpan(cols) }) {
                                        GroupedVodHeader(Icons.Rounded.Movie, "MOVIES", filteredMovies.size)
                                    }
                                    items(filteredMovies, key = { "ggm-${it.id}" }) { m ->
                                        val isActive = stageTarget?.itemId == m.id
                                        PosterCard(
                                            title = m.name, meta = listOfNotNull(displayVodYear(m), m.duration).joinToString(" · "),
                                            imageUrl = m.posterUrl, rating = formatVodRating(m.rating),
                                            active = isActive,
                                            isPlaying = isActive && stagePlaying,
                                            isFav = favorites.contains(m.id), onToggleFav = { onToggleFavorite(m.id) },
                                            onClick = {
                                                val mt = PlaybackTarget(
                                                    sourceId = src.id, sourceName = src.name, kind = "vod", itemId = m.id,
                                                    title = m.name, subtitle = displayVodYear(m), ext = m.containerExtension, isLive = false,
                                                    knownDurationSeconds = JellyLiveApiClient.parseDurationSeconds(m.duration),
                                                    directUrl = if (jellyfinSession != null && jfClient != null) jfClient.buildPlaybackUrl(jellyfinSession, m.id, false) else null,
                                                )
                                                playInline(mt, listOf(mt))
                                            },
                                        )
                                    }
                                }
                                if (filteredSeries.isNotEmpty()) {
                                    item(key = "gg-series-hdr", span = { GridItemSpan(cols) }) {
                                        GroupedVodHeader(Icons.Rounded.Layers, "SERIES", filteredSeries.size)
                                    }
                                    items(filteredSeries, key = { "ggs-${it.id}" }) { s ->
                                        val isActive = activeSeriesId == s.id
                                        PosterCard(
                                            title = s.name, meta = displayVodYear(s).orEmpty(), imageUrl = s.posterUrl, rating = formatVodRating(s.rating),
                                            active = isActive,
                                            isPlaying = isActive && stagePlaying,
                                            isFav = favorites.contains(s.id), onToggleFav = { onToggleFavorite(s.id) },
                                            onClick = { openSeries(s) },
                                        )
                                    }
                                }
                            }
                        }
                    } else when (tab) {
                        HomeTab.LIVE -> {
                            val queue = remember(filteredLive, src.id, src.name, src.type, jellyfinSession) {
                                filteredLive.map { c ->
                                    PlaybackTarget(
                                        sourceId = src.id, sourceName = src.name, kind = "live", itemId = c.id,
                                        title = c.name, subtitle = c.categoryName,
                                        ext = if (src.type.equals("xtream", true)) "ts" else null, isLive = true,
                                        directUrl = if (jellyfinSession != null && jfClient != null) jfClient.buildPlaybackUrl(jellyfinSession, c.id, true) else null,
                                    )
                                }
                            }
                            val shownLive = filteredLive.take(liveLimit)
                            if (viewMode == 0) {
                                LazyColumn(modifier = Modifier.fillMaxSize()) {
                                    items(shownLive.size, key = { shownLive[it].id }) { idx ->
                                        val ch = shownLive[idx]
                                        val isActive = stageTarget?.itemId == ch.id
                                        ChannelCard(
                                            index = ch.number ?: (idx + 1).toString(), title = ch.name, category = ch.categoryName, logoUrl = ch.logoUrl,
                                            active = isActive, isPlaying = isActive && stagePlaying, isFav = favorites.contains(ch.id),
                                            onToggleFav = { onToggleFavorite(ch.id) }, onClick = { playInline(queue[idx], queue) },
                                        )
                                        if (idx < shownLive.lastIndex) {
                                            HorizontalDivider(
                                                color = JellyBorder.copy(alpha = 0.65f),
                                                thickness = 0.5.dp,
                                                modifier = Modifier.padding(start = 78.dp, end = 12.dp),
                                            )
                                        }
                                    }
                                    if (shownLive.size < filteredLive.size) {
                                        item(key = "live-load-more") {
                                            LoadMoreBar(
                                                shown = shownLive.size,
                                                total = filteredLive.size,
                                                onLoadMore = { liveLimit += 60 },
                                                onLoadAll = { liveLimit = filteredLive.size },
                                            )
                                        }
                                    }
                                }
                            } else {
                                val cols = if (viewMode == 1) 4 else 2
                                LazyVerticalGrid(
                                    columns = GridCells.Fixed(cols), modifier = Modifier.fillMaxSize().padding(horizontal = 8.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    contentPadding = PaddingValues(vertical = 8.dp),
                                ) {
                                    items(shownLive.size, key = { shownLive[it].id }) { idx ->
                                        val ch = shownLive[idx]
                                        Surface(
                                            color = if (stageTarget?.itemId == ch.id) JellyAccentSoft else JellySurface,
                                            shape = RoundedCornerShape(10.dp),
                                            border = BorderStroke(1.dp, if (stageTarget?.itemId == ch.id) JellyAccentBorder else JellyBorder),
                                            modifier = Modifier.clickable { playInline(queue[idx], queue) },
                                        ) {
                                            Column(modifier = Modifier.padding(8.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                                if (!ch.logoUrl.isNullOrBlank()) AsyncImage(ch.logoUrl, ch.name, contentScale = ContentScale.Fit, modifier = Modifier.height(32.dp).fillMaxWidth())
                                                else Icon(Icons.Rounded.Tv, null, tint = JellyAccent, modifier = Modifier.size(26.dp))
                                                Text(ch.name, style = MaterialTheme.typography.labelSmall, color = JellyText, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            }
                                        }
                                    }
                                    if (shownLive.size < filteredLive.size) {
                                        item(key = "live-grid-load-more", span = { GridItemSpan(cols) }) {
                                            LoadMoreBar(
                                                shown = shownLive.size,
                                                total = filteredLive.size,
                                                onLoadMore = { liveLimit += 60 },
                                                onLoadAll = { liveLimit = filteredLive.size },
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        HomeTab.MOVIES -> {
                            val shownMovies = filteredMovies.take(moviesLimit)
                            if (viewMode == 0) {
                                LazyColumn(modifier = Modifier.fillMaxSize()) {
                                    items(shownMovies.size, key = { shownMovies[it].id }) { idx ->
                                        val m = shownMovies[idx]
                                        val mt = PlaybackTarget(
                                            sourceId = src.id, sourceName = src.name, kind = "vod", itemId = m.id,
                                            title = m.name, subtitle = displayVodYear(m), ext = m.containerExtension, isLive = false,
                                            knownDurationSeconds = JellyLiveApiClient.parseDurationSeconds(m.duration),
                                            directUrl = if (jellyfinSession != null && jfClient != null) jfClient.buildPlaybackUrl(jellyfinSession, m.id, false) else null,
                                        )
                                        val isActive = stageTarget?.itemId == m.id
                                        VodListRow(
                                            title = m.name,
                                            meta = listOfNotNull(displayVodYear(m), m.duration, m.categoryName).joinToString(" · "),
                                            imageUrl = m.posterUrl,
                                            rating = formatVodRating(m.rating),
                                            active = isActive,
                                            isPlaying = isActive && stagePlaying,
                                            isFav = favorites.contains(m.id),
                                            onToggleFav = { onToggleFavorite(m.id) },
                                            onClick = { playInline(mt, listOf(mt)) },
                                        )
                                        if (idx < shownMovies.lastIndex) {
                                            HorizontalDivider(
                                                color = JellyBorder.copy(alpha = 0.65f),
                                                thickness = 0.5.dp,
                                                modifier = Modifier.padding(start = 58.dp, end = 12.dp),
                                            )
                                        }
                                    }
                                    if (shownMovies.size < filteredMovies.size) {
                                        item(key = "movies-load-more") {
                                            LoadMoreBar(
                                                shown = shownMovies.size,
                                                total = filteredMovies.size,
                                                onLoadMore = { moviesLimit += 60 },
                                                onLoadAll = { moviesLimit = filteredMovies.size },
                                            )
                                        }
                                    }
                                }
                            } else {
                                val cols = if (viewMode == 1) 4 else 2
                                LazyVerticalGrid(
                                    columns = GridCells.Fixed(cols), modifier = Modifier.fillMaxSize().padding(horizontal = 8.dp),
                                    verticalArrangement = Arrangement.spacedBy(10.dp), horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    contentPadding = PaddingValues(vertical = 8.dp),
                                ) {
                                    items(shownMovies, key = { it.id }) { m ->
                                        val isActive = stageTarget?.itemId == m.id
                                        PosterCard(
                                            title = m.name, meta = listOfNotNull(displayVodYear(m), m.duration).joinToString(" · "),
                                            imageUrl = m.posterUrl, rating = formatVodRating(m.rating),
                                            active = isActive,
                                            isPlaying = isActive && stagePlaying,
                                            isFav = favorites.contains(m.id), onToggleFav = { onToggleFavorite(m.id) },
                                            onClick = {
                                                val mt = PlaybackTarget(
                                                    sourceId = src.id, sourceName = src.name, kind = "vod", itemId = m.id,
                                                    title = m.name, subtitle = displayVodYear(m), ext = m.containerExtension, isLive = false,
                                                    knownDurationSeconds = JellyLiveApiClient.parseDurationSeconds(m.duration),
                                                    directUrl = if (jellyfinSession != null && jfClient != null) jfClient.buildPlaybackUrl(jellyfinSession, m.id, false) else null,
                                                )
                                                playInline(mt, listOf(mt))
                                            },
                                        )
                                    }
                                    if (shownMovies.size < filteredMovies.size) {
                                        item(key = "movies-grid-load-more", span = { GridItemSpan(cols) }) {
                                            LoadMoreBar(
                                                shown = shownMovies.size,
                                                total = filteredMovies.size,
                                                onLoadMore = { moviesLimit += 60 },
                                                onLoadAll = { moviesLimit = filteredMovies.size },
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        HomeTab.SERIES -> {
                            val shownSeries = filteredSeries.take(seriesLimit)
                            if (viewMode == 0) {
                                LazyColumn(modifier = Modifier.fillMaxSize()) {
                                    items(shownSeries.size, key = { shownSeries[it].id }) { idx ->
                                        val s = shownSeries[idx]
                                        val isActive = activeSeriesId == s.id
                                        VodListRow(
                                            title = s.name,
                                            meta = listOfNotNull(displayVodYear(s), s.categoryName).joinToString(" · "),
                                            imageUrl = s.posterUrl,
                                            rating = formatVodRating(s.rating),
                                            active = isActive,
                                            isPlaying = isActive && stagePlaying,
                                            isFav = favorites.contains(s.id),
                                            onToggleFav = { onToggleFavorite(s.id) },
                                            onClick = { openSeries(s) },
                                        )
                                        if (idx < shownSeries.lastIndex) {
                                            HorizontalDivider(
                                                color = JellyBorder.copy(alpha = 0.65f),
                                                thickness = 0.5.dp,
                                                modifier = Modifier.padding(start = 58.dp, end = 12.dp),
                                            )
                                        }
                                    }
                                    if (shownSeries.size < filteredSeries.size) {
                                        item(key = "series-load-more") {
                                            LoadMoreBar(
                                                shown = shownSeries.size,
                                                total = filteredSeries.size,
                                                onLoadMore = { seriesLimit += 60 },
                                                onLoadAll = { seriesLimit = filteredSeries.size },
                                            )
                                        }
                                    }
                                }
                            } else {
                                val cols = if (viewMode == 1) 4 else 2
                                LazyVerticalGrid(
                                    columns = GridCells.Fixed(cols), modifier = Modifier.fillMaxSize().padding(horizontal = 8.dp),
                                    verticalArrangement = Arrangement.spacedBy(10.dp), horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    contentPadding = PaddingValues(vertical = 8.dp),
                                ) {
                                    items(shownSeries, key = { it.id }) { s ->
                                        val isActive = activeSeriesId == s.id
                                        PosterCard(
                                            title = s.name, meta = displayVodYear(s).orEmpty(), imageUrl = s.posterUrl, rating = formatVodRating(s.rating),
                                            active = isActive,
                                            isPlaying = isActive && stagePlaying,
                                            isFav = favorites.contains(s.id), onToggleFav = { onToggleFavorite(s.id) },
                                            onClick = { openSeries(s) },
                                        )
                                    }
                                    if (shownSeries.size < filteredSeries.size) {
                                        item(key = "series-grid-load-more", span = { GridItemSpan(cols) }) {
                                            LoadMoreBar(
                                                shown = shownSeries.size,
                                                total = filteredSeries.size,
                                                onLoadMore = { seriesLimit += 60 },
                                                onLoadAll = { seriesLimit = filteredSeries.size },
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        HomeTab.EPG -> {}
                    }
                }
            }
        }

        // ── 6. Bottom Navigation Bar (left Live TV, wide center VOD, right EPG) ──
        HorizontalDivider(color = JellyBorder)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(JellySurface)
                .padding(horizontal = 8.dp, vertical = 5.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            val liveActive = tab == HomeTab.LIVE
            val liveLabel = if (selectedCategory == null || tab != HomeTab.LIVE) {
                "Live TV"
            } else {
                val raw = when (selectedCategory) {
                    "__fav__" -> "Favorites"
                    "__recent__" -> "Recent"
                    else -> selectedCategory!!
                }
                if (raw.length > 12) raw.take(11) + "…" else raw
            }
            Surface(
                color = if (liveActive) JellyAccentSoft else Color.Transparent,
                shape = RoundedCornerShape(10.dp),
                modifier = Modifier.height(38.dp).clickable {
                    showVodPopover = false
                    if (liveActive) showCategoryPopover = true
                    else { tab = HomeTab.LIVE; activeSource?.let { loadTab(it, HomeTab.LIVE) } }
                },
            ) {
                Row(modifier = Modifier.padding(horizontal = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Icon(Icons.Rounded.Tv, null, tint = if (liveActive) JellyAccent else JellyMuted, modifier = Modifier.size(16.dp))
                    Text(liveLabel, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, color = if (liveActive) JellyAccent else JellyMuted, maxLines = 1)
                    Icon(
                        imageVector = if (showCategoryPopover) Icons.Rounded.KeyboardArrowDown else Icons.Rounded.KeyboardArrowUp,
                        contentDescription = null,
                        tint = if (liveActive) JellyAccent else JellyMuted,
                        modifier = Modifier.size(18.dp),
                    )
                }
            }

            if (settings.showVodTab) {
                val vodActive = tab == HomeTab.MOVIES || tab == HomeTab.SERIES
                val vodEnabled = activeSource?.supportsVod == true || activeSource?.supportsSeries == true
                val vodIds = remember(channels, movies, seriesList) {
                    (channels.map { it.id } + movies.map { it.id } + seriesList.map { it.id }).toSet()
                }
                val vodLabel = when {
                    vodActive && selectedCategory == "__fav__" -> "VOD · Favorites"
                    vodActive && selectedCategory == "__recent__" -> "VOD · Recent"
                    tab == HomeTab.MOVIES -> "VOD · Movies"
                    tab == HomeTab.SERIES -> "VOD · Series"
                    else -> "VOD"
                }
                val vodCount = when {
                    vodActive && selectedCategory == "__fav__" -> favorites.count { vodIds.contains(it) }
                    vodActive && selectedCategory == "__recent__" -> recents.count { vodIds.contains(it) }
                    tab == HomeTab.MOVIES -> movies.size
                    tab == HomeTab.SERIES -> seriesList.size
                    else -> 0
                }
                Surface(
                    color = if (vodActive) JellyAccentSoft else Color.Transparent,
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.weight(1f).height(38.dp).clickable(enabled = vodEnabled) {
                        showCategoryPopover = false
                        showVodPopover = !showVodPopover
                    },
                ) {
                    Row(modifier = Modifier.fillMaxSize().padding(horizontal = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center) {
                        Icon(Icons.Rounded.VideoLibrary, null, tint = if (vodActive) JellyAccent else if (vodEnabled) JellyMuted else JellyMuted.copy(alpha = 0.35f), modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(5.dp))
                        Text(vodLabel, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, color = if (vodActive) JellyAccent else if (vodEnabled) JellyMuted else JellyMuted.copy(alpha = 0.35f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                        if (vodActive && vodCount > 0) {
                            Spacer(Modifier.width(5.dp))
                            Surface(color = JellySurface, shape = RoundedCornerShape(999.dp)) {
                                Text("%,d".format(vodCount), style = MaterialTheme.typography.labelSmall, color = JellyAccent, modifier = Modifier.padding(horizontal = 6.dp, vertical = 1.dp))
                            }
                        }
                        Spacer(Modifier.width(2.dp))
                        Icon(
                            imageVector = if (showVodPopover) Icons.Rounded.KeyboardArrowDown else Icons.Rounded.KeyboardArrowUp,
                            contentDescription = null,
                            tint = if (vodActive) JellyAccent else JellyMuted,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }
            }

            if (settings.showEpgTab) {
                val epgActive = tab == HomeTab.EPG
                Surface(
                    color = if (epgActive) JellyAccentSoft else Color.Transparent,
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.height(38.dp).clickable {
                        showVodPopover = false
                        showCategoryPopover = false
                        tab = HomeTab.EPG
                        if (channels.isEmpty()) activeSource?.let { loadTab(it, HomeTab.EPG) }
                    },
                ) {
                    Row(modifier = Modifier.padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                        Icon(Icons.Rounded.CalendarMonth, null, tint = if (epgActive) JellyAccent else JellyMuted, modifier = Modifier.size(16.dp))
                        Text("EPG", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, color = if (epgActive) JellyAccent else JellyMuted)
                    }
                }
            }
        }
        }

        // Exact mirror of plugin .lf-vod-sheet (bottom: 54dp, max-width 360dp, centered; hides empty buttons)
        if (showVodPopover) {
            val vodIds = remember(channels, movies, seriesList) {
                (channels.map { it.id } + movies.map { it.id } + seriesList.map { it.id }).toSet()
            }
            val vodFavCount = favorites.count { vodIds.contains(it) }
            val vodRecentCount = recents.count { vodIds.contains(it) }
            val showMoviesBtn = activeSource?.supportsVod == true
            val showSeriesBtn = activeSource?.supportsSeries == true
            val showFavBtn = vodFavCount > 0
            val showRecentBtn = vodRecentCount > 0

            data class VodBtnSpec(
                val icon: androidx.compose.ui.graphics.vector.ImageVector,
                val label: String,
                val count: Int?,
                val active: Boolean,
                val onClick: () -> Unit,
            )

            val visibleBtns = buildList {
                if (showMoviesBtn) add(VodBtnSpec(Icons.Rounded.Movie, "Movies", movies.size.takeIf { it > 0 }, tab == HomeTab.MOVIES && selectedCategory == null) {
                    tab = HomeTab.MOVIES; selectedCategory = null; showVodPopover = false
                    activeSource?.let { loadTab(it, HomeTab.MOVIES) }
                })
                if (showSeriesBtn) add(VodBtnSpec(Icons.Rounded.Layers, "Series", seriesList.size.takeIf { it > 0 }, tab == HomeTab.SERIES && selectedCategory == null) {
                    tab = HomeTab.SERIES; selectedCategory = null; showVodPopover = false
                    activeSource?.let { loadTab(it, HomeTab.SERIES) }
                })
                if (showFavBtn) add(VodBtnSpec(Icons.Rounded.StarBorder, "Favorites", vodFavCount, (tab == HomeTab.MOVIES || tab == HomeTab.SERIES) && selectedCategory == "__fav__") {
                    if (tab != HomeTab.MOVIES && tab != HomeTab.SERIES) {
                        tab = HomeTab.MOVIES
                        activeSource?.let { loadTab(it, HomeTab.MOVIES) }
                    }
                    selectedCategory = "__fav__"; showVodPopover = false
                })
                if (showRecentBtn) add(VodBtnSpec(Icons.Rounded.History, "Recent", vodRecentCount, (tab == HomeTab.MOVIES || tab == HomeTab.SERIES) && selectedCategory == "__recent__") {
                    if (tab != HomeTab.MOVIES && tab != HomeTab.SERIES) {
                        tab = HomeTab.MOVIES
                        activeSource?.let { loadTab(it, HomeTab.MOVIES) }
                    }
                    selectedCategory = "__recent__"; showVodPopover = false
                })
            }

            if (visibleBtns.isNotEmpty()) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .clickable(
                            indication = null,
                            interactionSource = remember { androidx.compose.foundation.interaction.MutableInteractionSource() },
                            onClick = { showVodPopover = false },
                        )
                        .padding(start = 10.dp, end = 10.dp, bottom = 54.dp),
                    contentAlignment = Alignment.BottomCenter,
                ) {
                    Surface(
                        color = JellySurface,
                        shape = RoundedCornerShape(14.dp),
                        border = BorderStroke(1.dp, JellyBorder),
                        shadowElevation = 12.dp,
                        modifier = Modifier
                            .widthIn(max = 360.dp)
                            .fillMaxWidth()
                            .clickable(
                                indication = null,
                                interactionSource = remember { androidx.compose.foundation.interaction.MutableInteractionSource() },
                                onClick = {},
                            ),
                    ) {
                        Column(
                            modifier = Modifier.padding(10.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            visibleBtns.chunked(2).forEach { rowItems ->
                                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    rowItems.forEach { spec ->
                                        VodOverlayTile(
                                            modifier = Modifier.weight(1f),
                                            icon = spec.icon,
                                            label = spec.label,
                                            count = spec.count,
                                            active = spec.active,
                                            enabled = true,
                                            onClick = spec.onClick,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showSortMenu) {
        if (tab == HomeTab.MOVIES || tab == HomeTab.SERIES) {
            VodSortMenuDialog(
                minRating = vodMinRating,
                favOnly = vodFavOnly,
                sort = vodSort,
                onMinRating = { vodMinRating = it },
                onToggleFav = { vodFavOnly = !vodFavOnly },
                onSort = { vodSort = it },
                onReset = { vodSort = "default"; vodMinRating = 0; vodFavOnly = false },
                onDismiss = { showSortMenu = false },
            )
        } else {
            LiveSortMenuDialog(
                favOnly = liveFavOnly,
                epgOnly = liveEpgOnly,
                sort = liveSort,
                onToggleFav = { liveFavOnly = !liveFavOnly },
                onToggleEpg = { liveEpgOnly = !liveEpgOnly },
                onSort = { liveSort = it },
                onReset = { liveSort = "default"; liveFavOnly = false; liveEpgOnly = false },
                onDismiss = { showSortMenu = false },
            )
        }
    }

    if (showManageCategories && client != null && activeSource != null && jellyfinSession == null) {
        val src = activeSource!!
        val initialKind = when (tab) {
            HomeTab.MOVIES -> "vod"
            HomeTab.SERIES -> "series"
            else -> "live"
        }
        ManageCategoriesModal(
            client = client,
            sourceId = src.id,
            initialKind = initialKind,
            supportsVod = src.supportsVod,
            supportsSeries = src.supportsSeries,
            onSaved = {
                showManageCategories = false
                loadedTabs = emptySet()
                loadTab(src, tab, force = true)
                scope.launch {
                    if (src.supportsVod && tab != HomeTab.MOVIES) {
                        runCatching { movies = client.getVodItems(src.id); loadedTabs = loadedTabs + HomeTab.MOVIES }
                    }
                    if (src.supportsSeries && tab != HomeTab.SERIES) {
                        runCatching { seriesList = client.getSeriesItems(src.id); loadedTabs = loadedTabs + HomeTab.SERIES }
                    }
                }
            },
            onDismiss = { showManageCategories = false },
        )
    }

    if (showVodDetailsDialog && stageTarget != null) {
        val t = stageTarget!!
        val isEpisode = t.kind == "episode"
        val isSeriesItem = isEpisode || t.kind == "series"
        val item = if (isSeriesItem) {
            seriesList.firstOrNull { it.id == (if (isEpisode) activeSeriesId else t.itemId) }
        } else {
            movies.firstOrNull { it.id == t.itemId }
        }
        val seriesMeta = activeSeries ?: lastSeriesInfo
        val activeEp = if (isEpisode) seriesMeta?.seasons?.flatMap { it.episodes }?.firstOrNull { it.id == t.itemId } else null
        val title = if (isEpisode) (activeEp?.let { formatEpisodeTitle(it.episodeNum, it.title) } ?: t.title) else (item?.name ?: t.title)
        val poster = if (isEpisode) (seriesMeta?.posterUrl ?: item?.posterUrl) else item?.posterUrl
        val plot = if (isEpisode) {
            activeEp?.overview?.takeIf { it.isNotBlank() } ?: seriesMeta?.plot ?: item?.plot
        } else {
            item?.plot
        }
        VodDetailsDialog(
            title = title,
            isSeries = isSeriesItem,
            posterUrl = poster,
            year = item?.let(::displayVodYear),
            rating = formatVodRating(item?.rating),
            duration = if (isEpisode) (activeEp?.duration ?: item?.duration) else item?.duration,
            category = item?.categoryName ?: t.subtitle,
            plot = plot,
            onDismiss = { showVodDetailsDialog = false },
        )
    }

    if (showSettingsModal) {
        SettingsModal(
            initial = settings,
            recentCount = recents.size,
            isJellyfinMode = jellyfinSession != null,
            savedJellyfinLabel = savedJellyfinLabel,
            sources = sources,
            activeSourceId = activeSource?.id.orEmpty(),
            onDeleteSource = if (client is dev.jellylive.app.data.local.LocalJellyLiveClient) { srcToDelete ->
                scope.launch {
                    client.deleteSource(srcToDelete.id)
                    val remaining = runCatching { client.getSources() }.getOrDefault(emptyList())
                    sources = remaining
                    if (activeSource?.id == srcToDelete.id) {
                        stopInlineStage()
                        channels = emptyList()
                        movies = emptyList()
                        seriesList = emptyList()
                        loadedTabs = emptySet()
                        val next = remaining.firstOrNull()
                        activeSource = next
                        if (next != null) {
                            onSourceSelected(next.id)
                            loadTab(next, tab, force = true)
                        } else {
                            onSourceSelected("")
                            showSettingsModal = false
                            onRequireAddSource()
                        }
                    }
                }
            } else null,
            onSave = { updated ->
                onSaveSettings(updated)
                showSettingsModal = false
            },
            onRefreshEpg = {
                runCatching {
                    epgLimit = 60
                    val c = client
                    val s = activeSource
                    val t = stageTarget
                    if (c != null && s != null && t != null && t.kind == "live") {
                        liveGuideEntries = c.getChannelEpg(s.id, t.itemId, limit = 12)
                        liveGuideError = null
                        "EPG listings refreshed (${liveGuideEntries.size} programs loaded)."
                    } else {
                        "EPG listings refreshed."
                    }
                }
            },
            onClearRecents = onClearRecents,
            onSwitchToJellyLive = onSwitchToJellyLive,
            onSwitchToJellyfin = onSwitchToJellyfin,
            onAddSource = onAddSource,
            onManageServers = onChangeServer,
            onDismiss = { showSettingsModal = false },
        )
    }

    if (showCategoryPopover) {
        val total = when (tab) {
            HomeTab.LIVE, HomeTab.EPG -> channels.size
            HomeTab.MOVIES -> movies.size
            HomeTab.SERIES -> seriesList.size
        }
        val titleAll = when (tab) {
            HomeTab.LIVE, HomeTab.EPG -> "All Channels"
            HomeTab.MOVIES -> "All Movies"
            HomeTab.SERIES -> "All Series"
        }
        CategoriesPopoverDialog(
            titleAll = titleAll, totalCount = total, favCount = favorites.size, recentCount = recents.size,
            selectedCategory = selectedCategory, categories = categoryCounts,
            onSelect = { selectedCategory = it }, onDismiss = { showCategoryPopover = false },
        )
    }

    if (showLiveGuideSheet) {
        val t = stageTarget
        val nowSec = System.currentTimeMillis() / 1000L
        ModalBottomSheet(onDismissRequest = { showLiveGuideSheet = false }, containerColor = JellySurface) {
            Column(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp).padding(bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.weight(1f)) {
                        Icon(Icons.Rounded.CalendarMonth, null, tint = JellyAccent, modifier = Modifier.size(18.dp))
                        Column {
                            Text("Program Guide (Now & Next)", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = JellyText)
                            if (t != null) Text(t.title, style = MaterialTheme.typography.labelSmall, color = JellyMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                    OutlinedButton(
                        onClick = {
                            showLiveGuideSheet = false
                            tab = HomeTab.EPG
                            if (channels.isEmpty()) activeSource?.let { loadTab(it, HomeTab.EPG) }
                        },
                        shape = RoundedCornerShape(8.dp),
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                        modifier = Modifier.height(30.dp),
                    ) {
                        Text("Full EPG", style = MaterialTheme.typography.labelSmall, color = JellyText)
                    }
                }
                HorizontalDivider(color = JellyBorder)
                when {
                    t == null -> Text("Pick a channel to view its program guide.", color = JellyMuted, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(vertical = 12.dp))
                    liveGuideLoading -> Box(Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = JellyAccent) }
                    liveGuideError != null -> Text(liveGuideError!!, color = JellyDanger, style = MaterialTheme.typography.bodySmall)
                    liveGuideEntries.isEmpty() -> Text("No program guide entries available for this channel.", color = JellyMuted, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(vertical = 12.dp))
                    else -> LazyColumn(modifier = Modifier.heightIn(max = 360.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        items(liveGuideEntries.size, key = { "$it-${liveGuideEntries[it].startTimestamp}" }) { idx ->
                            val e = liveGuideEntries[idx]
                            val isNow = e.startTimestamp > 0 && e.endTimestamp > 0 && nowSec in e.startTimestamp..e.endTimestamp
                            Surface(
                                color = if (isNow) JellyAccentSoft else JellySurfaceHigh,
                                shape = RoundedCornerShape(8.dp),
                                border = BorderStroke(1.dp, if (isNow) JellyAccentBorder else JellyBorder),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                        if (isNow) {
                                            Surface(color = JellyAccent, shape = RoundedCornerShape(4.dp)) {
                                                Text("NOW", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, color = Color.White, modifier = Modifier.padding(horizontal = 5.dp, vertical = 1.dp))
                                            }
                                        }
                                        Text(e.title, color = if (isNow) JellyAccent else JellyText, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                                    }
                                    val timeRange = listOfNotNull(e.start, e.end).joinToString(" – ")
                                    if (timeRange.isNotBlank()) {
                                        Text(timeRange, style = MaterialTheme.typography.labelSmall, color = JellyMuted)
                                    }
                                    if (!e.description.isNullOrBlank()) {
                                        Text(e.description, style = MaterialTheme.typography.labelSmall, color = JellyMuted, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    val currentSeries = activeSeries
    val currentSource = activeSource
    if (currentSeries != null && currentSource != null) {
        val epSheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        ModalBottomSheet(
            onDismissRequest = { activeSeries = null },
            sheetState = epSheetState,
            containerColor = JellySurface,
        ) {
            Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp).padding(bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(currentSeries.name, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, color = JellyText)
                val seriesPlot = currentSeries.plot?.takeIf { it.isNotBlank() }
                if (seriesPlot != null) {
                    var seriesPlotExpanded by remember(currentSeries.id) { mutableStateOf(false) }
                    Text(
                        seriesPlot,
                        style = MaterialTheme.typography.bodySmall,
                        color = JellyMuted,
                        maxLines = if (seriesPlotExpanded) Int.MAX_VALUE else 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { seriesPlotExpanded = !seriesPlotExpanded },
                    )
                }
                if (seriesLoading) {
                    Box(Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = JellyAccent) }
                } else if (seriesError != null) {
                    Text(seriesError ?: "", color = JellyDanger)
                } else if (currentSeries.seasons.isNotEmpty()) {
                    var selectedSeasonNum by remember(currentSeries.id) {
                        mutableIntStateOf(currentSeries.seasons.first().seasonNumber)
                    }
                    val activeSeasonObj = currentSeries.seasons.firstOrNull { it.seasonNumber == selectedSeasonNum }
                        ?: currentSeries.seasons.first()
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        currentSeries.seasons.forEach { season ->
                            val isSelected = season.seasonNumber == activeSeasonObj.seasonNumber
                            Surface(
                                color = if (isSelected) JellyAccentSoft else JellySurfaceHigh,
                                shape = RoundedCornerShape(999.dp),
                                border = BorderStroke(1.dp, if (isSelected) JellyAccentBorder else JellyBorder),
                                modifier = Modifier.clickable { selectedSeasonNum = season.seasonNumber },
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Icon(
                                        Icons.Rounded.Layers,
                                        contentDescription = null,
                                        tint = if (isSelected) JellyAccent else JellyMuted,
                                        modifier = Modifier.size(13.dp),
                                    )
                                    Text(
                                        season.name.uppercase(),
                                        style = MaterialTheme.typography.labelSmall,
                                        fontWeight = FontWeight.Bold,
                                        color = if (isSelected) JellyAccent else JellyText,
                                        maxLines = 1,
                                    )
                                    Surface(
                                        color = if (isSelected) JellyBg else JellySurface,
                                        shape = RoundedCornerShape(999.dp),
                                    ) {
                                        Text(
                                            text = "%,d".format(season.episodes.size),
                                            style = MaterialTheme.typography.labelSmall,
                                            color = if (isSelected) JellyAccent else JellyMuted,
                                            modifier = Modifier.padding(horizontal = 6.dp, vertical = 1.dp),
                                        )
                                    }
                                }
                            }
                        }
                    }
                    LazyColumn(
                        modifier = Modifier.weight(1f, fill = false),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        val season = activeSeasonObj
                        items(season.episodes.size, key = { "ep-${season.episodes[it].id}" }) { idx ->
                                val ep = season.episodes[idx]
                                val epActive = stageTarget?.itemId == ep.id
                                Surface(
                                    color = if (epActive) JellyAccentSoft else JellySurfaceHigh,
                                    shape = RoundedCornerShape(8.dp),
                                    border = BorderStroke(1.dp, if (epActive) JellyAccentBorder else JellyBorder),
                                    modifier = Modifier.fillMaxWidth().clickable {
                                        activeSeries = null
                                        val eq = season.episodes.map { e ->
                                            PlaybackTarget(
                                                sourceId = currentSource.id, sourceName = currentSource.name, kind = "episode", itemId = e.id,
                                                title = "${currentSeries.name} · S${season.seasonNumber}E${e.episodeNum}", subtitle = e.title,
                                                ext = e.containerExtension, isLive = false,
                                                knownDurationSeconds = JellyLiveApiClient.parseDurationSeconds(e.duration),
                                                directUrl = if (jellyfinSession != null && jfClient != null) jfClient.buildPlaybackUrl(jellyfinSession, e.id, false) else null,
                                            )
                                        }
                                        playInline(eq[idx], eq, seriesId = currentSeries.id)
                                    },
                                ) {
                                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                            if (epActive && stagePlaying) {
                                                Box(Modifier.size(6.dp).clip(CircleShape).background(Color(0xFF22C55E)))
                                            }
                                            Text(
                                                formatEpisodeTitle(ep.episodeNum, ep.title),
                                                color = if (epActive) JellyAccent else JellyText,
                                                fontWeight = if (epActive) FontWeight.Bold else FontWeight.Normal,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                                modifier = Modifier.weight(1f),
                                            )
                                            ep.duration?.let { Text(it, style = MaterialTheme.typography.labelSmall, color = JellyMuted, modifier = Modifier.padding(start = 8.dp)) }
                                        }
                                        if (!ep.overview.isNullOrBlank()) {
                                            var descExpanded by remember(ep.id) { mutableStateOf(false) }
                                            Text(
                                                ep.overview,
                                                style = MaterialTheme.typography.labelSmall,
                                                color = JellyMuted,
                                                maxLines = if (descExpanded) Int.MAX_VALUE else 2,
                                                overflow = TextOverflow.Ellipsis,
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .clickable { descExpanded = !descExpanded },
                                            )
                                        }
                                    }
                                }
                            }
                    }
                }
            }
        }
        if (inPipMode && stageTarget != null) {
            PipVideoOverlay(inlinePlayer)
        }
    }
}

@Composable
private fun HomeHeaderLogo(indicatorColor: Color) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Box(
            modifier = Modifier
                .size(36.dp)
                .border(2.dp, indicatorColor, RoundedCornerShape(10.dp))
                .padding(3.dp),
            contentAlignment = Alignment.Center,
        ) {
            Image(
                painter = painterResource(R.drawable.jellylive_logo),
                contentDescription = "JellyLive",
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize().clip(RoundedCornerShape(6.dp)),
            )
        }
        Box(Modifier.size(9.dp).clip(CircleShape).background(indicatorColor))
    }
}

@Composable
private fun PipVideoOverlay(player: ExoPlayer) {
    Box(modifier = Modifier.fillMaxSize().background(Color.Black)) {
        AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = { ctx -> PlayerView(ctx).apply { useController = false; this.player = player } },
            update = { view -> view.player = player },
        )
    }
}

@Composable
private fun LoadMoreBar(
    shown: Int,
    total: Int,
    onLoadMore: () -> Unit,
    onLoadAll: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 10.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        OutlinedButton(
            onClick = onLoadMore,
            shape = RoundedCornerShape(8.dp),
            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
            modifier = Modifier.height(34.dp),
        ) {
            Text("Show more (%,d remaining)".format((total - shown).coerceAtLeast(0)), style = MaterialTheme.typography.labelSmall, color = JellyText)
        }
        Button(
            onClick = onLoadAll,
            shape = RoundedCornerShape(8.dp),
            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
            modifier = Modifier.height(34.dp),
        ) {
            Text("Show all (%,d)".format(total), style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.SemiBold)
        }
    }
}

private val EP_CODE_SPLIT_REGEX = Regex("""S\d{1,2}E\d{1,3}\s*[-–:|]\s*""", RegexOption.IGNORE_CASE)

private fun formatEpisodeTitle(epNum: Int, rawTitle: String): String {
    val clean = EP_CODE_SPLIT_REGEX.split(rawTitle, limit = 2).let { parts ->
        if (parts.size == 2 && parts[1].isNotBlank()) parts[1].trim() else rawTitle.trim()
    }
    return "E%02d · %s".format(java.util.Locale.US, epNum, clean)
}

private val VOD_YEAR_REGEX = Regex("""\b((?:19|20)\d{2})\b""")

private fun extractVodYear(item: VodItemDto): Int {
    val fromYear = item.year?.let { VOD_YEAR_REGEX.find(it)?.groupValues?.getOrNull(1)?.toIntOrNull() }
    if (fromYear != null && fromYear in 1900..2100) return fromYear
    val fromName = VOD_YEAR_REGEX.findAll(item.name).lastOrNull()?.groupValues?.getOrNull(1)?.toIntOrNull()
    return if (fromName != null && fromName in 1900..2100) fromName else 0
}

private fun parseVodRating(raw: String?): Double? {
    val cleaned = raw?.trim()?.replace(',', '.') ?: return null
    val v = cleaned.toDoubleOrNull() ?: return null
    return if (v > 0.0) v else null
}

private fun formatVodRating(raw: String?): String? {
    val v = parseVodRating(raw) ?: return null
    return String.format(java.util.Locale.US, "%.1f", v)
}

private fun displayVodYear(item: VodItemDto): String? {
    val y = extractVodYear(item)
    return if (y > 0) y.toString() else item.year?.takeIf { it.isNotBlank() }
}

private fun sortVodList(items: List<VodItemDto>, vodSort: String): List<VodItemDto> = when (vodSort) {
    "name-asc" -> items.sortedBy { it.name.lowercase() }
    "name-desc" -> items.sortedByDescending { it.name.lowercase() }
    "rating-desc" -> items.sortedByDescending { parseVodRating(it.rating) ?: -1.0 }
    "rating-asc" -> items.sortedBy { parseVodRating(it.rating) ?: Double.MAX_VALUE }
    "year-desc" -> items.sortedWith(compareByDescending<VodItemDto> { val y = extractVodYear(it); if (y > 0) y else -1 }.thenBy { it.name.lowercase() })
    "year-asc" -> items.sortedWith(compareBy<VodItemDto> { val y = extractVodYear(it); if (y > 0) y else Int.MAX_VALUE }.thenBy { it.name.lowercase() })
    else -> items
}

@Composable
private fun GroupedVodHeader(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    count: Int,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .background(JellySurface)
            .padding(horizontal = 10.dp, vertical = 3.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
    ) {
        HorizontalDivider(modifier = Modifier.width(48.dp), color = JellyBorder)
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Icon(icon, null, tint = JellyAccent, modifier = Modifier.size(13.dp))
            Text(label, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, color = JellyAccent)
            Surface(color = JellySurfaceHigh, shape = RoundedCornerShape(999.dp)) {
                Text(
                    text = "%,d".format(count),
                    style = MaterialTheme.typography.labelSmall,
                    color = JellyText,
                    modifier = Modifier.padding(horizontal = 6.dp, vertical = 0.dp),
                )
            }
        }
        HorizontalDivider(modifier = Modifier.width(48.dp), color = JellyBorder)
    }
}

@Composable
private fun VodOverlayTile(
    modifier: Modifier,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    count: Int?,
    active: Boolean,
    enabled: Boolean,
    onClick: () -> Unit,
) {
    Surface(
        modifier = modifier.clickable(enabled = enabled, onClick = onClick),
        color = if (active) JellyAccentSoft else JellySurfaceHigh,
        shape = RoundedCornerShape(10.dp),
        border = BorderStroke(1.dp, if (active) JellyAccentBorder else JellyBorder),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Center,
        ) {
            Icon(icon, null, tint = if (active) JellyAccent else JellyText, modifier = Modifier.size(17.dp))
            Spacer(Modifier.width(6.dp))
            Text(label, color = if (active) JellyAccent else JellyText, fontWeight = FontWeight.SemiBold)
            if (count != null) {
                Spacer(Modifier.width(6.dp))
                Surface(color = JellySurface, shape = RoundedCornerShape(999.dp)) {
                    Text(
                        text = "%,d".format(count),
                        style = MaterialTheme.typography.labelSmall,
                        color = JellyText,
                        modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun SmallToolBtn(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    desc: String,
    active: Boolean = false,
    badge: Boolean = false,
    onClick: () -> Unit,
) {
    Surface(
        color = if (active) JellyAccentSoft else JellySurfaceHigh,
        shape = RoundedCornerShape(8.dp),
        border = BorderStroke(1.dp, if (active) JellyAccentBorder else JellyBorder),
        modifier = Modifier.size(32.dp).clickable(onClick = onClick),
    ) {
        Box(modifier = Modifier.fillMaxSize()) {
            Icon(icon, contentDescription = desc, tint = if (active) JellyAccent else JellyText, modifier = Modifier.size(17.dp).align(Alignment.Center))
            if (badge) {
                Box(
                    modifier = Modifier
                        .size(7.dp)
                        .align(Alignment.TopEnd)
                        .offset(x = (-3).dp, y = 3.dp)
                        .clip(CircleShape)
                        .background(JellyAccent),
                )
            }
        }
    }
}

@Composable
private fun SegBtn(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    active: Boolean,
    badge: Boolean = false,
    onClick: () -> Unit,
) {
    Surface(
        color = if (active) JellyAccentSoft else Color.Transparent,
        shape = RoundedCornerShape(6.dp),
        modifier = Modifier.size(28.dp).clickable(onClick = onClick),
    ) {
        Box(modifier = Modifier.fillMaxSize()) {
            Icon(icon, null, tint = if (active) JellyAccent else JellyMuted, modifier = Modifier.size(16.dp).align(Alignment.Center))
            if (badge) {
                Box(
                    modifier = Modifier
                        .size(6.dp)
                        .align(Alignment.TopEnd)
                        .offset(x = (-2).dp, y = 2.dp)
                        .clip(CircleShape)
                        .background(JellyAccent),
                )
            }
        }
    }
}

@Composable
private fun PillBtn(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    accent: Boolean = false,
    enabled: Boolean = true,
    onClick: () -> Unit,
) {
    Surface(
        color = if (accent && enabled) JellyAccentSoft else JellySurfaceHigh,
        shape = RoundedCornerShape(8.dp),
        border = BorderStroke(1.dp, if (accent && enabled) JellyAccentBorder else JellyBorder),
        modifier = Modifier.height(30.dp).clickable(enabled = enabled, onClick = onClick),
    ) {
        Row(
            modifier = Modifier.fillMaxHeight().padding(horizontal = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Icon(icon, contentDescription = label, tint = if (accent && enabled) JellyAccent else if (enabled) JellyText else JellyMuted, modifier = Modifier.size(15.dp))
            Text(label, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.SemiBold, color = if (accent && enabled) JellyAccent else if (enabled) JellyText else JellyMuted)
        }
    }
}

@Composable
private fun ChannelCard(
    index: String,
    title: String,
    category: String?,
    logoUrl: String?,
    active: Boolean,
    isPlaying: Boolean,
    isFav: Boolean,
    onToggleFav: () -> Unit,
    onClick: () -> Unit,
) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .background(if (active) JellyAccentSoft else Color.Transparent)
            .clickable(onClick = onClick),
    ) {
        if (active) {
            Box(
                modifier = Modifier
                    .align(Alignment.CenterStart)
                    .width(3.dp)
                    .height(42.dp)
                    .clip(RoundedCornerShape(topEnd = 3.dp, bottomEnd = 3.dp))
                    .background(JellyAccent),
            )
        }
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = 8.dp, end = 6.dp, top = 4.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(1.dp),
                modifier = Modifier.width(58.dp),
            ) {
                Text(
                    text = index,
                    style = MaterialTheme.typography.labelSmall,
                    color = if (active) JellyAccent else JellyMuted,
                    fontWeight = if (active) FontWeight.Bold else FontWeight.Normal,
                    maxLines = 1,
                )
                val logoBorderColor = when {
                    isPlaying -> Color(0xFFEF4444)
                    active -> JellyAccent
                    else -> Color.Transparent
                }
                Box(
                    modifier = Modifier
                        .size(width = 58.dp, height = 36.dp)
                        .clip(RoundedCornerShape(6.dp))
                        .background(JellySurfaceHigh),
                    contentAlignment = Alignment.Center,
                ) {
                    if (!logoUrl.isNullOrBlank()) {
                        AsyncImage(
                            model = logoUrl,
                            contentDescription = title,
                            contentScale = ContentScale.Fit,
                            modifier = Modifier.fillMaxSize().padding(3.dp),
                        )
                    } else {
                        Icon(Icons.Rounded.Tv, null, tint = if (isPlaying) Color(0xFFEF4444) else JellyAccent, modifier = Modifier.size(18.dp))
                    }
                    if (isPlaying || active) {
                        Box(
                            modifier = Modifier
                                .matchParentSize()
                                .border(2.5.dp, logoBorderColor, RoundedCornerShape(6.dp)),
                        )
                    }
                }
            }
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                Text(
                    text = title,
                    color = if (active) JellyAccent else JellyText,
                    fontWeight = if (active) FontWeight.Bold else FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                if (!category.isNullOrBlank()) {
                    Text(category, style = MaterialTheme.typography.labelSmall, color = JellyMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            IconButton(onClick = onToggleFav, modifier = Modifier.size(34.dp)) {
                Icon(if (isFav) Icons.Rounded.Star else Icons.Rounded.StarBorder, "Favorite", tint = if (isFav) JellyWarn else JellyMuted, modifier = Modifier.size(19.dp))
            }
        }
    }
}

@Composable
private fun VodListRow(
    title: String,
    meta: String,
    imageUrl: String?,
    rating: String?,
    active: Boolean,
    isPlaying: Boolean = false,
    isFav: Boolean,
    onToggleFav: () -> Unit,
    onClick: () -> Unit,
) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .background(if (active) JellyAccentSoft else Color.Transparent)
            .clickable(onClick = onClick),
    ) {
        if (active) {
            Box(
                modifier = Modifier
                    .align(Alignment.CenterStart)
                    .width(3.dp)
                    .height(44.dp)
                    .clip(RoundedCornerShape(topEnd = 3.dp, bottomEnd = 3.dp))
                    .background(JellyAccent),
            )
        }
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = 10.dp, end = 6.dp, top = 5.dp, bottom = 5.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            val posterBorderColor = when {
                isPlaying -> Color(0xFF22C55E)
                active -> JellyAccent
                else -> Color.Transparent
            }
            Box(
                modifier = Modifier
                    .size(width = 38.dp, height = 52.dp)
                    .clip(RoundedCornerShape(6.dp))
                    .background(JellySurfaceHigh),
                contentAlignment = Alignment.Center,
            ) {
                if (!imageUrl.isNullOrBlank()) {
                    AsyncImage(
                        model = imageUrl,
                        contentDescription = title,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize(),
                    )
                } else {
                    Icon(Icons.Rounded.Movie, null, tint = if (isPlaying) Color(0xFF22C55E) else JellyMuted, modifier = Modifier.size(18.dp))
                }
                if (isPlaying || active) {
                    Box(
                        modifier = Modifier
                            .matchParentSize()
                            .border(2.5.dp, posterBorderColor, RoundedCornerShape(6.dp)),
                    )
                }
            }
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    text = title,
                    color = if (active) JellyAccent else JellyText,
                    fontWeight = if (active) FontWeight.Bold else FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (!rating.isNullOrBlank()) {
                        Text("★ $rating", style = MaterialTheme.typography.labelSmall, color = JellyWarn, fontWeight = FontWeight.SemiBold)
                    }
                    if (meta.isNotBlank()) {
                        Text(meta, style = MaterialTheme.typography.labelSmall, color = JellyMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
            IconButton(onClick = onToggleFav, modifier = Modifier.size(34.dp)) {
                Icon(if (isFav) Icons.Rounded.Star else Icons.Rounded.StarBorder, "Favorite", tint = if (isFav) JellyWarn else JellyMuted, modifier = Modifier.size(19.dp))
            }
        }
    }
}

@Composable
private fun PosterCard(
    title: String,
    meta: String,
    imageUrl: String?,
    rating: String?,
    active: Boolean = false,
    isPlaying: Boolean = false,
    isFav: Boolean,
    onToggleFav: () -> Unit,
    onClick: () -> Unit,
) {
    val posterBorderColor = when {
        isPlaying -> Color(0xFF22C55E)
        active -> JellyAccent
        else -> Color.Transparent
    }
    Surface(
        color = if (active) JellyAccentSoft else Color.Transparent,
        shape = RoundedCornerShape(10.dp),
        modifier = Modifier.fillMaxWidth().clickable(onClick = onClick),
    ) {
        Column(modifier = Modifier.fillMaxWidth().padding(3.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .aspectRatio(0.68f)
                    .clip(RoundedCornerShape(8.dp))
                    .background(JellySurfaceHigh),
            ) {
                if (!imageUrl.isNullOrBlank()) AsyncImage(imageUrl, title, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                else Icon(Icons.Rounded.Movie, null, tint = if (isPlaying) Color(0xFF22C55E) else JellyMuted, modifier = Modifier.align(Alignment.Center).size(28.dp))
                Box(Modifier.fillMaxWidth().height(38.dp).align(Alignment.BottomCenter).background(Brush.verticalGradient(listOf(Color.Transparent, Color(0xCC000000)))))
                if (!rating.isNullOrBlank()) {
                    Surface(color = Color(0xCC101010), shape = RoundedCornerShape(6.dp), modifier = Modifier.align(Alignment.TopEnd).padding(5.dp)) {
                        Text("★ $rating", style = MaterialTheme.typography.labelSmall, color = JellyWarn, modifier = Modifier.padding(horizontal = 5.dp, vertical = 2.dp))
                    }
                }
                if (isPlaying || active) {
                    Box(
                        modifier = Modifier
                            .matchParentSize()
                            .border(2.5.dp, posterBorderColor, RoundedCornerShape(8.dp)),
                    )
                }
            }
            Text(
                title,
                style = MaterialTheme.typography.labelMedium,
                color = if (active) JellyAccent else JellyText,
                fontWeight = if (active) FontWeight.Bold else FontWeight.Medium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                Text(meta, style = MaterialTheme.typography.labelSmall, color = JellyMuted, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                Icon(
                    imageVector = if (isFav) Icons.Rounded.Star else Icons.Rounded.StarBorder,
                    contentDescription = "Favorite",
                    tint = if (isFav) JellyWarn else JellyMuted,
                    modifier = Modifier.size(16.dp).clickable(onClick = onToggleFav),
                )
            }
        }
    }
}
