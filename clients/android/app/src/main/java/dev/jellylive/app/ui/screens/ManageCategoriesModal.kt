package dev.jellylive.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import dev.jellylive.app.data.JellyLiveApiClient
import dev.jellylive.app.data.RawCategoryDto
import dev.jellylive.app.data.RawItemDto
import dev.jellylive.app.ui.theme.*
import kotlinx.coroutines.launch

@Composable
fun ManageCategoriesModal(
    client: JellyLiveApiClient,
    sourceId: String,
    initialKind: String,
    supportsVod: Boolean,
    supportsSeries: Boolean,
    onSaved: () -> Unit,
    onDismiss: () -> Unit,
) {
    var kind by remember { mutableStateOf(initialKind) } // "live", "vod", "series"
    var categories by remember { mutableStateOf<List<RawCategoryDto>>(emptyList()) }
    var disabledCats by remember { mutableStateOf<Set<String>>(emptySet()) }
    var disabledItems by remember { mutableStateOf<Set<String>>(emptySet()) }

    var catSearch by remember { mutableStateOf("") }
    var itemSearch by remember { mutableStateOf("") }
    var activeCatId by remember { mutableStateOf<String?>(null) }
    var items by remember { mutableStateOf<List<RawItemDto>>(emptyList()) }

    var loadingCats by remember { mutableStateOf(true) }
    var loadingItems by remember { mutableStateOf(false) }
    var filtersLoaded by remember { mutableStateOf(false) }
    var hasPin by remember { mutableStateOf(false) }
    var unlockedPin by remember { mutableStateOf<String?>(null) }
    var showPinDialog by remember { mutableStateOf(false) }
    var pinDialogMode by remember { mutableStateOf("set") } // "set" | "unlock_save" | "unlock_pin"
    var pinInput by remember { mutableStateOf("") }
    var pinError by remember { mutableStateOf<String?>(null) }
    var pinBusy by remember { mutableStateOf(false) }
    var pinStatus by remember { mutableStateOf<String?>(null) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    val scope = rememberCoroutineScope()

    fun catKey(id: String) = "$kind:$id"
    fun itemKey(id: String) = "$kind:$id"

    fun isCatDisabled(id: String) = disabledCats.contains(catKey(id)) || disabledCats.contains(id)
    fun isItemDisabled(id: String) = disabledItems.contains(itemKey(id)) || disabledItems.contains(id)

    fun loadCategories(targetKind: String) {
        loadingCats = true; error = null; activeCatId = null; items = emptyList(); itemSearch = ""
        scope.launch {
            runCatching { client.getRawCategories(sourceId, targetKind) }
                .onSuccess { res ->
                    if (kind != targetKind) return@onSuccess
                    categories = res.categories
                    if (!filtersLoaded) {
                        disabledCats = res.disabledCategoryIds
                        disabledItems = res.disabledItemIds
                        hasPin = res.hasPin
                        filtersLoaded = true
                    }
                    loadingCats = false
                }
                .onFailure { ex ->
                    if (kind != targetKind) return@onFailure
                    error = ex.message ?: "Failed to load categories."
                    loadingCats = false
                }
        }
    }

    fun loadItems(catId: String) {
        activeCatId = catId
        loadingItems = true
        val reqKind = kind
        scope.launch {
            runCatching { client.getRawItems(sourceId, reqKind, catId) }
                .onSuccess { list ->
                    if (kind == reqKind && activeCatId == catId) items = list
                }
                .onFailure {
                    if (kind == reqKind && activeCatId == catId) items = emptyList()
                }
            if (kind == reqKind && activeCatId == catId) loadingItems = false
        }
    }

    val isLocked = filtersLoaded && hasPin && unlockedPin.isNullOrBlank()

    LaunchedEffect(sourceId, kind) { loadCategories(kind) }

    val filteredCats = remember(categories, catSearch) {
        val q = catSearch.trim()
        if (q.isBlank()) categories else categories.filter { it.name.contains(q, ignoreCase = true) }
    }
    val filteredItems = remember(items, itemSearch) {
        val q = itemSearch.trim()
        if (q.isBlank()) items else items.filter { it.name.contains(q, ignoreCase = true) }
    }
    val selectedCatCount = categories.count { !isCatDisabled(it.id) }

    if (!filtersLoaded && loadingCats) {
        Dialog(onDismissRequest = onDismiss) {
            Surface(color = JellySurface, shape = RoundedCornerShape(14.dp), border = BorderStroke(1.dp, JellyBorder)) {
                Box(Modifier.padding(24.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = JellyAccent, modifier = Modifier.size(28.dp))
                }
            }
        }
        return
    }

    if (isLocked && !showPinDialog) {
        AlertDialog(
            onDismissRequest = { if (!pinBusy) onDismiss() },
            containerColor = JellySurface,
            title = {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Icon(Icons.Rounded.Lock, null, tint = JellyAccent, modifier = Modifier.size(18.dp))
                    Text("Filter PIN Required", style = MaterialTheme.typography.titleMedium, color = JellyText)
                }
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        "Enter your 4-12 digit PIN to open Manage categories.",
                        style = MaterialTheme.typography.bodySmall,
                        color = JellyMuted,
                    )
                    OutlinedTextField(
                        value = pinInput,
                        onValueChange = { if (it.length <= 12 && it.all(Char::isDigit)) { pinInput = it; pinError = null } },
                        leadingIcon = { Icon(Icons.Rounded.Pin, null, tint = JellyMuted, modifier = Modifier.size(18.dp)) },
                        placeholder = { Text("4-12 digits") },
                        singleLine = true,
                        visualTransformation = PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    if (!pinError.isNullOrBlank()) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            Icon(Icons.Rounded.ErrorOutline, null, tint = JellyDanger, modifier = Modifier.size(15.dp))
                            Text(pinError!!, color = JellyDanger, style = MaterialTheme.typography.labelSmall)
                        }
                    }
                }
            },
            dismissButton = {
                OutlinedButton(enabled = !pinBusy, onClick = onDismiss) {
                    Icon(Icons.Rounded.Close, contentDescription = null, modifier = Modifier.size(16.dp), tint = JellyText)
                    Spacer(Modifier.width(4.dp))
                    Text("Cancel", color = JellyText)
                }
            },
            confirmButton = {
                Button(
                    enabled = !pinBusy,
                    onClick = {
                        val trimmed = pinInput.trim()
                        if (trimmed.isEmpty()) { pinError = "Enter your PIN."; return@Button }
                        pinBusy = true
                        scope.launch {
                            val ok = runCatching { client.verifyFilterPin(trimmed) }.getOrDefault(false)
                            pinBusy = false
                            if (!ok) {
                                pinError = "Incorrect PIN."
                            } else {
                                unlockedPin = trimmed
                                pinInput = ""
                                pinError = null
                            }
                        }
                    },
                ) {
                    if (!pinBusy) {
                        Icon(Icons.Rounded.LockOpen, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(5.dp))
                    }
                    Text(if (pinBusy) "Checking…" else "Unlock")
                }
            },
        )
        return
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
                .padding(horizontal = 10.dp, vertical = 18.dp)
                .fillMaxHeight(0.9f),
        ) {
            Column(modifier = Modifier.fillMaxSize()) {
                // Header
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.weight(1f)) {
                        Icon(Icons.Rounded.FilterAlt, null, tint = JellyText, modifier = Modifier.size(20.dp))
                        Column {
                            Text("Manage categories", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = JellyText)
                            Text("Choose which categories and items this source shows", style = MaterialTheme.typography.labelSmall, color = JellyMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                    Surface(
                        color = JellySurfaceHigh, shape = RoundedCornerShape(8.dp),
                        border = BorderStroke(1.dp, JellyBorder),
                        modifier = Modifier.size(32.dp).clickable(onClick = onDismiss),
                    ) {
                        Box(contentAlignment = Alignment.Center) { Icon(Icons.Rounded.Close, "Close", tint = JellyText, modifier = Modifier.size(18.dp)) }
                    }
                }
                HorizontalDivider(color = JellyBorder)

                Column(
                    modifier = Modifier.weight(1f).fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    // Top buttons all in one row: [Live TV | Movies | Series]  ...  | [SelectAll | Deselect]
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        KindPill(Icons.Rounded.Tv, "Live TV", kind == "live", true) { kind = "live" }
                        KindPill(Icons.Rounded.Movie, "Movies", kind == "vod", supportsVod) { kind = "vod" }
                        KindPill(Icons.Rounded.Layers, "Series", kind == "series", supportsSeries) { kind = "series" }
                        Spacer(Modifier.weight(1f))
                        MiniIconAction(Icons.Rounded.SelectAll, "Select all") {
                            val remove = categories.flatMap { listOf(it.id, catKey(it.id)) }.toSet()
                            disabledCats = disabledCats - remove
                        }
                        MiniIconAction(Icons.Rounded.Deselect, "Deselect all") {
                            disabledCats = disabledCats + categories.map { catKey(it.id) }
                        }
                    }

                    Text("Total selected: $selectedCatCount / ${categories.size}", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, color = JellyText)

                    CompactSearchField(
                        value = catSearch,
                        onValueChange = { catSearch = it },
                        placeholder = "Search categories...",
                    )

                    // Categories box
                    Surface(
                        color = JellyBg, shape = RoundedCornerShape(10.dp),
                        border = BorderStroke(1.dp, JellyBorder),
                        modifier = Modifier.fillMaxWidth().weight(1f),
                    ) {
                        when {
                            loadingCats -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = JellyAccent, modifier = Modifier.size(26.dp)) }
                            error != null -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Text(error ?: "", color = JellyDanger, style = MaterialTheme.typography.bodySmall) }
                            filteredCats.isEmpty() -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Text("No categories found.", color = JellyMuted, style = MaterialTheme.typography.bodySmall) }
                            else -> LazyColumn(contentPadding = PaddingValues(4.dp), verticalArrangement = Arrangement.spacedBy(0.dp)) {
                                items(filteredCats, key = { it.id }) { cat ->
                                    val checked = !isCatDisabled(cat.id)
                                    val selected = activeCatId == cat.id
                                    Surface(
                                        color = if (selected) JellyAccentSoft else JellyBg,
                                        shape = RoundedCornerShape(6.dp),
                                        modifier = Modifier.fillMaxWidth().clickable { loadItems(cat.id) },
                                    ) {
                                        Row(modifier = Modifier.padding(horizontal = 4.dp, vertical = 1.dp), verticalAlignment = Alignment.CenterVertically) {
                                            Checkbox(
                                                checked = checked,
                                                onCheckedChange = { isChecked ->
                                                    disabledCats = if (isChecked) disabledCats - cat.id - catKey(cat.id)
                                                    else disabledCats + catKey(cat.id)
                                                },
                                                colors = CheckboxDefaults.colors(checkedColor = JellyAccent),
                                                modifier = Modifier.size(28.dp),
                                            )
                                            Spacer(Modifier.width(4.dp))
                                            Text(cat.name, style = MaterialTheme.typography.bodySmall, color = JellyText, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                                        }
                                    }
                                }
                            }
                        }
                    }

                    // Items section
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            text = if (activeCatId == null) "Tap a category to filter items" else "Items (${filteredItems.size})",
                            style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, color = JellyText,
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                            MiniIconAction(Icons.Rounded.SelectAll, "Select all") {
                                val remove = items.flatMap { listOf(it.id, itemKey(it.id)) }.toSet()
                                disabledItems = disabledItems - remove
                            }
                            MiniIconAction(Icons.Rounded.Deselect, "Deselect all") {
                                disabledItems = disabledItems + items.map { itemKey(it.id) }
                            }
                        }
                    }

                    CompactSearchField(
                        value = itemSearch,
                        onValueChange = { itemSearch = it },
                        placeholder = "Search channels or titles...",
                    )

                    Surface(
                        color = JellyBg, shape = RoundedCornerShape(10.dp),
                        border = BorderStroke(1.dp, JellyBorder),
                        modifier = Modifier.fillMaxWidth().weight(0.9f),
                    ) {
                        when {
                            activeCatId == null -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Text("Click a category above to show or hide items.", color = JellyMuted, style = MaterialTheme.typography.bodySmall) }
                            loadingItems -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = JellyAccent, modifier = Modifier.size(24.dp)) }
                            filteredItems.isEmpty() -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Text("No items in this category.", color = JellyMuted, style = MaterialTheme.typography.bodySmall) }
                            else -> LazyColumn(contentPadding = PaddingValues(4.dp), verticalArrangement = Arrangement.spacedBy(0.dp)) {
                                items(filteredItems, key = { it.id }) { item ->
                                    val checked = !isItemDisabled(item.id)
                                    Row(
                                        modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 1.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Checkbox(
                                            checked = checked,
                                            onCheckedChange = { isChecked ->
                                                disabledItems = if (isChecked) disabledItems - item.id - itemKey(item.id)
                                                else disabledItems + itemKey(item.id)
                                            },
                                            colors = CheckboxDefaults.colors(checkedColor = JellyAccent),
                                            modifier = Modifier.size(28.dp),
                                        )
                                        Spacer(Modifier.width(4.dp))
                                        Text(item.name, style = MaterialTheme.typography.bodySmall, color = JellyText, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                                    }
                                }
                            }
                        }
                    }
                }

                // Footer
                if (!pinStatus.isNullOrBlank()) {
                    Text(
                        pinStatus!!,
                        style = MaterialTheme.typography.labelSmall,
                        color = JellyAccent,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 2.dp),
                    )
                }
                HorizontalDivider(color = JellyBorder)
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                        OutlinedButton(
                            onClick = { disabledCats = emptySet(); disabledItems = emptySet() },
                            shape = RoundedCornerShape(8.dp),
                            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                            modifier = Modifier.height(34.dp),
                        ) {
                            Icon(Icons.Rounded.Refresh, null, tint = JellyText, modifier = Modifier.size(14.dp))
                            Spacer(Modifier.width(3.dp))
                            Text("Reset", style = MaterialTheme.typography.labelSmall, color = JellyText)
                        }
                        OutlinedButton(
                            onClick = {
                                pinInput = ""
                                pinError = null
                                pinDialogMode = if (hasPin && unlockedPin.isNullOrBlank()) "unlock_pin" else "set"
                                showPinDialog = true
                            },
                            shape = RoundedCornerShape(8.dp),
                            border = BorderStroke(1.dp, if (hasPin) JellyAccentBorder else JellyBorder),
                            colors = ButtonDefaults.outlinedButtonColors(containerColor = if (hasPin) JellyAccentSoft else JellySurface),
                            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                            modifier = Modifier.height(34.dp),
                        ) {
                            Icon(Icons.Rounded.Lock, null, tint = if (hasPin) JellyAccent else JellyText, modifier = Modifier.size(14.dp))
                            Spacer(Modifier.width(3.dp))
                            Text(if (hasPin) "PIN" else "Set PIN", style = MaterialTheme.typography.labelSmall, color = if (hasPin) JellyAccent else JellyText)
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        OutlinedButton(
                            onClick = onDismiss,
                            shape = RoundedCornerShape(8.dp),
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                            modifier = Modifier.height(34.dp),
                        ) {
                            Icon(Icons.Rounded.Close, null, tint = JellyText, modifier = Modifier.size(14.dp))
                            Spacer(Modifier.width(3.dp))
                            Text("Close", style = MaterialTheme.typography.labelSmall, color = JellyText)
                        }
                        Button(
                            enabled = !saving,
                            onClick = {
                                if (hasPin && unlockedPin.isNullOrBlank()) {
                                    pinInput = ""; pinError = null; pinDialogMode = "unlock_save"; showPinDialog = true
                                    return@Button
                                }
                                saving = true
                                scope.launch {
                                    runCatching { client.saveFilters(sourceId, disabledCats, disabledItems, unlockedPin) }
                                        .onSuccess { saving = false; onSaved() }
                                        .onFailure { ex -> saving = false; error = ex.message ?: "Failed to save filters." }
                                }
                            },
                            shape = RoundedCornerShape(8.dp),
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                            modifier = Modifier.height(34.dp),
                        ) {
                            Icon(Icons.Rounded.Check, null, modifier = Modifier.size(14.dp))
                            Spacer(Modifier.width(3.dp))
                            Text(if (saving) "Saving…" else "Save", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
        }
    }

    if (showPinDialog) {
        val isUnlock = pinDialogMode == "unlock_save" || pinDialogMode == "unlock_pin"
        AlertDialog(
            onDismissRequest = { if (!pinBusy) showPinDialog = false },
            containerColor = JellySurface,
            title = {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Icon(Icons.Rounded.Lock, null, tint = JellyAccent, modifier = Modifier.size(18.dp))
                    Text(
                        when {
                            isUnlock -> "Enter Filter PIN"
                            hasPin -> "Change / Remove PIN"
                            else -> "Set Filter PIN"
                        },
                        style = MaterialTheme.typography.titleMedium,
                        color = JellyText,
                    )
                }
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        when {
                            isUnlock -> "Enter your current 4-12 digit PIN to continue."
                            hasPin -> "Enter a new 4-12 digit PIN, or leave blank to remove it."
                            else -> "Enter a 4-12 digit PIN to lock editing of categories and items."
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = JellyMuted,
                    )
                    OutlinedTextField(
                        value = pinInput,
                        onValueChange = { if (it.length <= 12 && it.all(Char::isDigit)) { pinInput = it; pinError = null } },
                        placeholder = { Text("4-12 digits") },
                        singleLine = true,
                        visualTransformation = PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    if (!pinError.isNullOrBlank()) {
                        Text(pinError!!, color = JellyDanger, style = MaterialTheme.typography.labelSmall)
                    }
                }
            },
            dismissButton = {
                OutlinedButton(enabled = !pinBusy, onClick = { showPinDialog = false }) {
                    Icon(Icons.Rounded.Close, contentDescription = null, modifier = Modifier.size(16.dp), tint = JellyText)
                    Spacer(Modifier.width(4.dp))
                    Text("Cancel", color = JellyText)
                }
            },
            confirmButton = {
                Button(
                    enabled = !pinBusy,
                    onClick = {
                        val trimmed = pinInput.trim()
                        if (isUnlock) {
                            if (trimmed.isEmpty()) { pinError = "Enter your PIN."; return@Button }
                            pinBusy = true
                            scope.launch {
                                val ok = runCatching { client.verifyFilterPin(trimmed) }.getOrDefault(false)
                                pinBusy = false
                                if (!ok) { pinError = "Incorrect PIN."; return@launch }
                                unlockedPin = trimmed
                                if (pinDialogMode == "unlock_pin") {
                                    pinInput = ""; pinError = null; pinDialogMode = "set"
                                } else {
                                    showPinDialog = false
                                    saving = true
                                    runCatching { client.saveFilters(sourceId, disabledCats, disabledItems, trimmed) }
                                        .onSuccess { saving = false; onSaved() }
                                        .onFailure { ex -> saving = false; error = ex.message ?: "Failed to save filters." }
                                }
                            }
                        } else {
                            if (trimmed.isNotEmpty() && (trimmed.length < 4 || trimmed.length > 12)) {
                                pinError = "PIN must be 4-12 digits."
                                return@Button
                            }
                            pinBusy = true
                            scope.launch {
                                runCatching { client.updateFilterPin(unlockedPin, trimmed) }
                                    .onSuccess { nowHasPin ->
                                        hasPin = nowHasPin
                                        unlockedPin = if (nowHasPin) trimmed else null
                                        pinStatus = if (nowHasPin) "Filter PIN saved." else "Filter PIN removed."
                                        pinBusy = false
                                        showPinDialog = false
                                    }
                                    .onFailure { ex ->
                                        pinError = ex.message ?: "Failed to update PIN."
                                        pinBusy = false
                                    }
                            }
                        }
                    },
                ) {
                    val btnIcon = when {
                        isUnlock -> Icons.Rounded.LockOpen
                        hasPin && pinInput.isBlank() -> Icons.Rounded.DeleteOutline
                        else -> Icons.Rounded.Lock
                    }
                    if (!pinBusy) {
                        Icon(btnIcon, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(5.dp))
                    }
                    Text(if (pinBusy) "Checking…" else if (isUnlock) "Unlock" else if (hasPin && pinInput.isBlank()) "Remove PIN" else "Save PIN")
                }
            },
        )
    }
}

@Composable
private fun CompactSearchField(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
) {
    Surface(
        color = JellyBg,
        shape = RoundedCornerShape(8.dp),
        border = BorderStroke(1.dp, JellyBorder),
        modifier = Modifier.fillMaxWidth().height(36.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxSize().padding(horizontal = 9.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Icon(Icons.Rounded.Search, null, tint = JellyMuted, modifier = Modifier.size(15.dp))
            Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                if (value.isEmpty()) {
                    Text(placeholder, style = MaterialTheme.typography.bodySmall, color = JellyMuted)
                }
                BasicTextField(
                    value = value,
                    onValueChange = onValueChange,
                    singleLine = true,
                    textStyle = MaterialTheme.typography.bodySmall.copy(color = JellyText),
                    cursorBrush = SolidColor(JellyAccent),
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            if (value.isNotEmpty()) {
                Icon(
                    Icons.Rounded.Close, "Clear",
                    tint = JellyMuted,
                    modifier = Modifier.size(15.dp).clickable { onValueChange("") },
                )
            }
        }
    }
}

@Composable
private fun KindPill(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    selected: Boolean,
    enabled: Boolean,
    onClick: () -> Unit,
) {
    val tint = if (selected) JellyAccent else if (enabled) JellyText else JellyMuted.copy(alpha = 0.4f)
    Surface(
        color = if (selected) JellyAccentSoft else JellySurfaceHigh,
        shape = RoundedCornerShape(999.dp),
        border = BorderStroke(1.dp, if (selected) JellyAccentBorder else JellyBorder),
        modifier = Modifier.clickable(enabled = enabled, onClick = onClick),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 9.dp, vertical = 5.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Icon(icon, null, tint = tint, modifier = Modifier.size(14.dp))
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall,
                fontWeight = FontWeight.SemiBold,
                color = tint,
                maxLines = 1,
            )
        }
    }
}

@Composable
private fun MiniIconAction(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    description: String,
    onClick: () -> Unit,
) {
    Surface(
        color = JellySurfaceHigh,
        shape = RoundedCornerShape(6.dp),
        border = BorderStroke(1.dp, JellyBorder),
        modifier = Modifier.size(28.dp).clickable(onClick = onClick),
    ) {
        Box(contentAlignment = Alignment.Center) {
            Icon(icon, contentDescription = description, tint = JellyText, modifier = Modifier.size(16.dp))
        }
    }
}
