package dev.jellylive.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import coil.compose.AsyncImage
import dev.jellylive.app.data.ChannelDto
import dev.jellylive.app.ui.theme.*
import java.util.Calendar

@Composable
fun CategoriesPopoverDialog(
    titleAll: String,
    totalCount: Int,
    favCount: Int,
    recentCount: Int,
    selectedCategory: String?,
    categories: List<Pair<String, Int>>,
    onSelect: (String?) -> Unit,
    onDismiss: () -> Unit,
) {
    var filter by remember { mutableStateOf("") }
    val filtered = remember(categories, filter) {
        val q = filter.trim()
        if (q.isBlank()) categories else categories.filter { it.first.contains(q, ignoreCase = true) }
    }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Surface(
            color = JellySurface,
            shape = RoundedCornerShape(14.dp),
            border = BorderStroke(1.dp, JellyBorder),
            modifier = Modifier.fillMaxWidth(0.85f).fillMaxHeight(0.85f),
        ) {
            Column(
                modifier = Modifier.fillMaxSize().padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Surface(
                    color = JellyBg,
                    shape = RoundedCornerShape(8.dp),
                    border = BorderStroke(1.dp, JellyBorder),
                    modifier = Modifier.fillMaxWidth().height(40.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxSize().padding(horizontal = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Icon(Icons.Rounded.Search, null, tint = JellyMuted, modifier = Modifier.size(16.dp))
                        Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                            if (filter.isEmpty()) {
                                Text("Filter categories...", style = MaterialTheme.typography.bodySmall, color = JellyMuted)
                            }
                            BasicTextField(
                                value = filter,
                                onValueChange = { filter = it },
                                singleLine = true,
                                textStyle = MaterialTheme.typography.bodySmall.copy(color = JellyText),
                                cursorBrush = SolidColor(JellyAccent),
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                        if (filter.isNotEmpty()) {
                            Icon(
                                Icons.Rounded.Close, "Clear",
                                tint = JellyMuted,
                                modifier = Modifier.size(16.dp).clickable { filter = "" },
                            )
                        }
                    }
                }

                LazyColumn(
                    modifier = Modifier.fillMaxWidth().weight(1f),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    item {
                        CategoryRow(
                            label = titleAll,
                            count = totalCount,
                            active = selectedCategory == null,
                            icon = null,
                            onClick = { onSelect(null); onDismiss() },
                        )
                    }
                    item {
                        CategoryRow(
                            label = "Favorites",
                            count = favCount,
                            active = selectedCategory == "__fav__",
                            icon = Icons.Rounded.Star,
                            onClick = { onSelect("__fav__"); onDismiss() },
                        )
                    }
                    item {
                        CategoryRow(
                            label = "Recently Watched",
                            count = recentCount,
                            active = selectedCategory == "__recent__",
                            icon = Icons.Rounded.History,
                            onClick = { onSelect("__recent__"); onDismiss() },
                        )
                    }
                    item { HorizontalDivider(color = JellyBorder, modifier = Modifier.padding(vertical = 4.dp)) }
                    items(filtered, key = { it.first }) { (cat, count) ->
                        CategoryRow(
                            label = cat,
                            count = count,
                            active = selectedCategory == cat,
                            icon = null,
                            onClick = { onSelect(cat); onDismiss() },
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun CategoryRow(
    label: String,
    count: Int,
    active: Boolean,
    icon: androidx.compose.ui.graphics.vector.ImageVector?,
    onClick: () -> Unit,
) {
    Surface(
        color = if (active) JellyAccentSoft else JellySurface,
        shape = RoundedCornerShape(8.dp),
        modifier = Modifier.fillMaxWidth().clickable(onClick = onClick),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 9.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.weight(1f),
            ) {
                if (icon != null) {
                    Icon(icon, contentDescription = null, tint = if (active) JellyAccent else JellyMuted, modifier = Modifier.size(16.dp))
                }
                Text(
                    text = label,
                    color = if (active) JellyText else JellyText.copy(alpha = 0.9f),
                    fontWeight = if (active) FontWeight.Bold else FontWeight.Normal,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Surface(
                color = if (active) JellySurface else JellySurfaceHigh,
                shape = RoundedCornerShape(999.dp),
            ) {
                Text(
                    text = "%,d".format(count),
                    style = MaterialTheme.typography.labelSmall,
                    color = if (active) JellyText else JellyMuted,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp),
                )
            }
        }
    }
}

@Composable
fun VodSwitcherPopoverDialog(
    moviesCount: Int,
    seriesCount: Int,
    isMoviesActive: Boolean,
    isSeriesActive: Boolean,
    isFavoritesActive: Boolean,
    isRecentActive: Boolean,
    moviesEnabled: Boolean,
    seriesEnabled: Boolean,
    onSelectMovies: () -> Unit,
    onSelectSeries: () -> Unit,
    onSelectFavorites: () -> Unit,
    onSelectRecent: () -> Unit,
    onDismiss: () -> Unit,
) {
    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .safeDrawingPadding()
                .clickable(
                    indication = null,
                    interactionSource = remember { androidx.compose.foundation.interaction.MutableInteractionSource() },
                    onClick = onDismiss,
                )
                .padding(start = 12.dp, end = 12.dp, bottom = 58.dp),
            contentAlignment = Alignment.BottomCenter,
        ) {
            Surface(
                color = JellySurface,
                shape = RoundedCornerShape(14.dp),
                border = BorderStroke(1.dp, JellyBorder),
                shadowElevation = 10.dp,
                modifier = Modifier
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
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        PopoverTile(
                            modifier = Modifier.weight(1f),
                            icon = Icons.Rounded.Movie,
                            label = "Movies",
                            count = moviesCount.takeIf { it > 0 },
                            active = isMoviesActive,
                            enabled = moviesEnabled,
                            onClick = { onSelectMovies(); onDismiss() },
                        )
                        PopoverTile(
                            modifier = Modifier.weight(1f),
                            icon = Icons.Rounded.Layers,
                            label = "Series",
                            count = seriesCount.takeIf { it > 0 },
                            active = isSeriesActive,
                            enabled = seriesEnabled,
                            onClick = { onSelectSeries(); onDismiss() },
                        )
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        PopoverTile(
                            modifier = Modifier.weight(1f),
                            icon = Icons.Rounded.StarBorder,
                            label = "Favorites",
                            count = null,
                            active = isFavoritesActive,
                            enabled = true,
                            onClick = { onSelectFavorites(); onDismiss() },
                        )
                        PopoverTile(
                            modifier = Modifier.weight(1f),
                            icon = Icons.Rounded.History,
                            label = "Recent",
                            count = null,
                            active = isRecentActive,
                            enabled = true,
                            onClick = { onSelectRecent(); onDismiss() },
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun PopoverTile(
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
fun EpgGridPane(
    channels: List<ChannelDto>,
    categories: List<Pair<String, Int>>,
    selectedCategory: String?,
    limit: Int,
    onLoadMore: () -> Unit,
    onLoadAll: () -> Unit,
    onOpenCategoryPicker: () -> Unit,
    onWatchChannel: (ChannelDto) -> Unit,
) {
    val hScroll = rememberScrollState()
    val startHour = remember { Calendar.getInstance().get(Calendar.HOUR_OF_DAY) }
    val hours = remember(startHour) { (0 until 6).map { (startHour + it) % 24 } }
    val catLabel = when (selectedCategory) {
        null -> "All Channels (${channels.size})"
        "__fav__" -> "Favorites (${channels.size})"
        "__recent__" -> "Recently Watched (${channels.size})"
        else -> "$selectedCategory (${channels.size})"
    }

    Column(modifier = Modifier.fillMaxSize()) {
        // Category dropdown pill at top of EPG
        Surface(
            color = JellySurface,
            shape = RoundedCornerShape(10.dp),
            border = BorderStroke(1.dp, JellyBorder),
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 8.dp, vertical = 6.dp)
                .clickable(onClick = onOpenCategoryPicker),
        ) {
            Row(
                modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(catLabel, color = JellyText, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Icon(Icons.Rounded.KeyboardArrowDown, null, tint = JellyMuted)
            }
        }

        val visible = channels.take(limit)
        // Grid header row
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(JellySurface)
                .padding(vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = "CHANNELS (${visible.size}/${channels.size})",
                style = MaterialTheme.typography.labelSmall,
                fontWeight = FontWeight.Bold,
                color = JellyMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.width(126.dp).padding(horizontal = 8.dp),
            )
            Row(modifier = Modifier.horizontalScroll(hScroll)) {
                hours.forEach { h ->
                    Text(
                        text = "%02d:00".format(h),
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Bold,
                        color = JellyText,
                        modifier = Modifier.width(150.dp).padding(horizontal = 8.dp),
                    )
                }
            }
        }
        HorizontalDivider(color = JellyBorder)

        LazyColumn(modifier = Modifier.fillMaxSize()) {
            items(visible.size, key = { visible[it].id }) { idx ->
                val ch = visible[idx]
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { onWatchChannel(ch) }
                        .padding(vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(
                        modifier = Modifier.width(126.dp).padding(horizontal = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        if (!ch.logoUrl.isNullOrBlank()) {
                            AsyncImage(
                                model = ch.logoUrl,
                                contentDescription = ch.name,
                                contentScale = ContentScale.Fit,
                                modifier = Modifier.size(26.dp).clip(RoundedCornerShape(4.dp)).background(JellySurfaceHigh),
                            )
                        } else {
                            Box(Modifier.size(26.dp).clip(RoundedCornerShape(4.dp)).background(JellySurfaceHigh), contentAlignment = Alignment.Center) {
                                Icon(Icons.Rounded.Tv, null, tint = JellyAccent, modifier = Modifier.size(14.dp))
                            }
                        }
                        Text(
                            text = "${ch.number ?: (idx + 1)} · ${ch.name}",
                            style = MaterialTheme.typography.labelSmall,
                            color = JellyText,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Row(modifier = Modifier.horizontalScroll(hScroll)) {
                        Surface(
                            color = JellySurfaceHigh,
                            shape = RoundedCornerShape(8.dp),
                            border = BorderStroke(1.dp, JellyBorder),
                            modifier = Modifier.width(300.dp).padding(horizontal = 6.dp),
                        ) {
                            Column(modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp)) {
                                Text("No EPG available", style = MaterialTheme.typography.labelSmall, color = JellyText, fontWeight = FontWeight.SemiBold)
                                Text("Tap to watch live", style = MaterialTheme.typography.labelSmall, color = JellyMuted)
                            }
                        }
                    }
                }
                HorizontalDivider(color = JellyBorder)
            }
            if (visible.size < channels.size) {
                item(key = "__epg_more__") {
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
                            Text(
                                "Show more (%,d remaining)".format((channels.size - visible.size).coerceAtLeast(0)),
                                style = MaterialTheme.typography.labelSmall,
                                color = JellyText,
                            )
                        }
                        Button(
                            onClick = onLoadAll,
                            shape = RoundedCornerShape(8.dp),
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
                            modifier = Modifier.height(34.dp),
                        ) {
                            Text(
                                "Show all (%,d)".format(channels.size),
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun LiveSortMenuDialog(
    favOnly: Boolean,
    epgOnly: Boolean,
    sort: String, // "default", "name-asc", "name-desc", "number-asc", "number-desc"
    onToggleFav: () -> Unit,
    onToggleEpg: () -> Unit,
    onSort: (String) -> Unit,
    onReset: () -> Unit,
    onDismiss: () -> Unit,
) {
    val hasActive = sort != "default" || favOnly || epgOnly
    Dialog(onDismissRequest = onDismiss) {
        Surface(
            color = JellySurface,
            shape = RoundedCornerShape(14.dp),
            border = BorderStroke(1.dp, JellyBorder),
            modifier = Modifier.fillMaxWidth().widthIn(max = 320.dp),
        ) {
            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("FILTER", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, color = JellyMuted, modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp))
                SortMenuItem("With EPG only", epgOnly, "") { onToggleEpg(); onDismiss() }
                SortMenuItem("★ Favorites only", favOnly, "") { onToggleFav(); onDismiss() }
                HorizontalDivider(color = JellyBorder, modifier = Modifier.padding(vertical = 4.dp))
                Text("SORT", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, color = JellyMuted, modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp))
                SortMenuItem("Default", sort == "default", if (sort == "default") "✓" else "") { onSort("default"); onDismiss() }
                val nameActive = sort == "name-asc" || sort == "name-desc"
                SortMenuItem(
                    label = if (sort == "name-desc") "Name (Z → A)" else "Name (A → Z)",
                    active = nameActive,
                    badge = if (nameActive) (if (sort == "name-desc") "↓" else "↑") else "",
                ) { onSort(if (sort == "name-asc") "name-desc" else "name-asc"); onDismiss() }
                val numActive = sort == "number-asc" || sort == "number-desc"
                SortMenuItem(
                    label = if (sort == "number-desc") "Channel # (High → Low)" else "Channel # (Low → High)",
                    active = numActive,
                    badge = if (numActive) (if (sort == "number-desc") "↓" else "↑") else "",
                ) { onSort(if (sort == "number-asc") "number-desc" else "number-asc"); onDismiss() }
                HorizontalDivider(color = JellyBorder, modifier = Modifier.padding(vertical = 4.dp))
                TextButton(enabled = hasActive, onClick = { onReset(); onDismiss() }, modifier = Modifier.fillMaxWidth()) {
                    Text("Reset filters", color = if (hasActive) JellyAccent else JellyMuted)
                }
            }
        }
    }
}

@Composable
fun VodSortMenuDialog(
    minRating: Int, // 0, 6, 7, 8
    favOnly: Boolean,
    sort: String, // "default", "name-asc", "name-desc", "rating-desc", "rating-asc", "year-desc", "year-asc"
    onMinRating: (Int) -> Unit,
    onToggleFav: () -> Unit,
    onSort: (String) -> Unit,
    onReset: () -> Unit,
    onDismiss: () -> Unit,
) {
    val hasActive = sort != "default" || minRating > 0 || favOnly
    Dialog(onDismissRequest = onDismiss) {
        Surface(
            color = JellySurface,
            shape = RoundedCornerShape(14.dp),
            border = BorderStroke(1.dp, JellyBorder),
            modifier = Modifier.fillMaxWidth().widthIn(max = 320.dp),
        ) {
            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("MIN RATING", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, color = JellyMuted, modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp))
                Row(modifier = Modifier.fillMaxWidth().padding(bottom = 4.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf(0, 6, 7, 8).forEach { v ->
                        val active = minRating == v
                        Surface(
                            color = if (active) JellyAccentSoft else JellySurfaceHigh,
                            shape = RoundedCornerShape(8.dp),
                            border = BorderStroke(1.dp, if (active) JellyAccentBorder else JellyBorder),
                            modifier = Modifier.weight(1f).clickable { onMinRating(v); onDismiss() },
                        ) {
                            Box(modifier = Modifier.padding(vertical = 7.dp), contentAlignment = Alignment.Center) {
                                Text(if (v == 0) "All" else "$v+", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, color = if (active) JellyAccent else JellyText)
                            }
                        }
                    }
                }
                SortMenuItem("★ Favorites only", favOnly, "") { onToggleFav(); onDismiss() }
                HorizontalDivider(color = JellyBorder, modifier = Modifier.padding(vertical = 4.dp))
                Text("SORT", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, color = JellyMuted, modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp))
                SortMenuItem("Default", sort == "default", if (sort == "default") "✓" else "") { onSort("default"); onDismiss() }
                val nameActive = sort == "name-asc" || sort == "name-desc"
                SortMenuItem(
                    label = if (sort == "name-desc") "Name (Z → A)" else "Name (A → Z)",
                    active = nameActive,
                    badge = if (nameActive) (if (sort == "name-desc") "↓" else "↑") else "",
                ) { onSort(if (sort == "name-asc") "name-desc" else "name-asc"); onDismiss() }
                val ratingActive = sort == "rating-desc" || sort == "rating-asc"
                SortMenuItem(
                    label = if (sort == "rating-asc") "Rating (Low → High)" else "Rating (High → Low)",
                    active = ratingActive,
                    badge = if (ratingActive) (if (sort == "rating-asc") "↑" else "↓") else "",
                ) { onSort(if (sort == "rating-desc") "rating-asc" else "rating-desc"); onDismiss() }
                val yearActive = sort == "year-desc" || sort == "year-asc"
                SortMenuItem(
                    label = if (sort == "year-asc") "Year (Old → New)" else "Year (New → Old)",
                    active = yearActive,
                    badge = if (yearActive) (if (sort == "year-asc") "↑" else "↓") else "",
                ) { onSort(if (sort == "year-desc") "year-asc" else "year-desc"); onDismiss() }
                HorizontalDivider(color = JellyBorder, modifier = Modifier.padding(vertical = 4.dp))
                TextButton(enabled = hasActive, onClick = { onReset(); onDismiss() }, modifier = Modifier.fillMaxWidth()) {
                    Text("Reset filters", color = if (hasActive) JellyAccent else JellyMuted)
                }
            }
        }
    }
}

@Composable
private fun SortMenuItem(label: String, active: Boolean, badge: String, onClick: () -> Unit) {
    Surface(
        color = if (active) JellyAccentSoft else JellySurface,
        shape = RoundedCornerShape(8.dp),
        modifier = Modifier.fillMaxWidth().clickable(onClick = onClick),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 9.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(label, color = if (active) JellyAccent else JellyText, fontWeight = if (active) FontWeight.Bold else FontWeight.Medium)
            if (badge.isNotBlank()) Text(badge, color = JellyAccent, fontWeight = FontWeight.Bold)
        }
    }
}

@Composable
fun VodDetailsDialog(
    title: String,
    isSeries: Boolean,
    posterUrl: String?,
    year: String?,
    rating: String?,
    duration: String?,
    category: String?,
    plot: String?,
    onDismiss: () -> Unit,
) {
    val chips = buildList {
        if (!year.isNullOrBlank()) add(year)
        add(if (isSeries) "Series" else "Movie")
        if (!rating.isNullOrBlank() && rating != "0" && rating != "0.0") add("★ $rating")
        if (!duration.isNullOrBlank()) add(duration)
        if (!category.isNullOrBlank()) add(category)
    }
    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Surface(
            color = JellySurface,
            shape = RoundedCornerShape(14.dp),
            border = BorderStroke(1.dp, JellyBorder),
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
                .heightIn(max = 560.dp),
        ) {
            Column(modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(JellySurfaceHigh)
                        .padding(14.dp),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    verticalAlignment = Alignment.Top,
                ) {
                    if (!posterUrl.isNullOrBlank()) {
                        AsyncImage(
                            model = posterUrl,
                            contentDescription = title,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier
                                .width(78.dp)
                                .height(114.dp)
                                .clip(RoundedCornerShape(8.dp))
                                .background(JellySurface),
                        )
                    } else {
                        Box(
                            modifier = Modifier
                                .width(78.dp)
                                .height(114.dp)
                                .clip(RoundedCornerShape(8.dp))
                                .background(JellySurface),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                if (isSeries) Icons.Rounded.Layers else Icons.Rounded.Movie,
                                contentDescription = null,
                                tint = JellyAccent,
                                modifier = Modifier.size(28.dp),
                            )
                        }
                    }
                    Column(
                        modifier = Modifier.weight(1f),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.Top,
                        ) {
                            Text(
                                text = title,
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.Bold,
                                color = JellyText,
                                modifier = Modifier.weight(1f).padding(end = 6.dp),
                            )
                            IconButton(
                                onClick = onDismiss,
                                modifier = Modifier.size(28.dp),
                            ) {
                                Icon(Icons.Rounded.Close, "Close", tint = JellyMuted, modifier = Modifier.size(18.dp))
                            }
                        }
                        if (chips.isNotEmpty()) {
                            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                chips.chunked(3).forEach { rowChips ->
                                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                        rowChips.forEach { chip ->
                                            Surface(
                                                color = JellySurface,
                                                shape = RoundedCornerShape(6.dp),
                                                border = BorderStroke(1.dp, JellyBorder),
                                            ) {
                                                Text(
                                                    text = chip,
                                                    style = MaterialTheme.typography.labelSmall,
                                                    color = if (chip.startsWith("★")) JellyAccent else JellyMuted,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis,
                                                    modifier = Modifier.padding(horizontal = 7.dp, vertical = 3.dp),
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                HorizontalDivider(color = JellyBorder)
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .verticalScroll(rememberScrollState())
                        .padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Text(
                        text = if (!plot.isNullOrBlank()) plot else "No synopsis available.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = if (!plot.isNullOrBlank()) JellyText else JellyMuted,
                    )
                }
            }
        }
    }
}
