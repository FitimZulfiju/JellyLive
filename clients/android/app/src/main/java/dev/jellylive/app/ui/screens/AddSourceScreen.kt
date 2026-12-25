package dev.jellylive.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.Label
import androidx.compose.material.icons.automirrored.rounded.PlaylistPlay
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.jellylive.app.data.JellyLiveApiClient
import dev.jellylive.app.data.SourceDto
import dev.jellylive.app.data.SourceSaveRequest
import dev.jellylive.app.data.local.LocalJellyLiveClient
import dev.jellylive.app.ui.theme.*
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AddSourceScreen(
    client: JellyLiveApiClient,
    isFirstSource: Boolean,
    onSaved: (String) -> Unit,
    onBack: (() -> Unit)? = null,
    onChangeServer: (() -> Unit)? = null,
) {
    var pasteInput by remember { mutableStateOf("") }
    var lastAutoDetected by remember { mutableStateOf("") }
    var name by remember { mutableStateOf("") }
    var sourceType by remember { mutableIntStateOf(0) } // 0 = M3u, 1 = Xtream, 2 = Stalker
    var url by remember { mutableStateOf("") }
    var username by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var macAddress by remember { mutableStateOf("") }

    var editingSourceId by remember { mutableStateOf("") }
    var savedSources by remember { mutableStateOf<List<SourceDto>>(emptyList()) }
    var busy by remember { mutableStateOf(false) }
    var detectMessage by remember { mutableStateOf<String?>(null) }
    var statusOk by remember { mutableStateOf<Boolean?>(null) }
    var statusMessage by remember { mutableStateOf<String?>(null) }

    val scope = rememberCoroutineScope()
    val isLocal = client is LocalJellyLiveClient

    fun reloadSources() {
        scope.launch {
            savedSources = runCatching { client.getSources() }.getOrDefault(emptyList())
        }
    }

    LaunchedEffect(client) { reloadSources() }

    fun clearForm() {
        editingSourceId = ""
        pasteInput = ""
        lastAutoDetected = ""
        name = ""
        sourceType = 0
        url = ""
        username = ""
        password = ""
        macAddress = ""
        detectMessage = null
        statusMessage = null
        statusOk = null
    }

    fun startEdit(src: SourceDto) {
        scope.launch {
            val details = client.getSourceDetails(src.id)
            if (details != null) {
                editingSourceId = details.id
                name = details.name
                sourceType = details.type
                url = details.url
                username = details.username
                password = details.password
                macAddress = details.macAddress
                detectMessage = null
                statusOk = null
                statusMessage = null
            } else {
                statusOk = false
                statusMessage = "Edit details are only available for On-Device sources."
            }
        }
    }

    fun deleteSourceItem(src: SourceDto) {
        scope.launch {
            val ok = runCatching { client.deleteSource(src.id) }.getOrDefault(false)
            if (ok) {
                if (editingSourceId == src.id) clearForm()
                statusOk = true
                statusMessage = "Deleted \"${src.name}\"."
                reloadSources()
            } else {
                statusOk = false
                statusMessage = "Could not delete \"${src.name}\"."
            }
        }
    }

    fun currentRequest() = SourceSaveRequest(
        id = editingSourceId,
        name = name.ifBlank {
            runCatching { java.net.URI(url.trim()).host }.getOrNull()?.takeIf { it.isNotBlank() } ?: "IPTV Source"
        },
        type = sourceType,
        url = url.trim(),
        username = username.trim(),
        password = password.trim(),
        macAddress = macAddress.trim(),
        enabled = true,
    )

    fun runDetect() {
        val raw = pasteInput.trim()
        if (raw.isBlank()) return
        lastAutoDetected = raw
        busy = true
        detectMessage = null
        statusMessage = null
        scope.launch {
            runCatching { client.detectSource(raw) }
                .onSuccess { res ->
                    sourceType = res.type
                    if (res.url.isNotBlank()) url = res.url
                    if (res.username.isNotBlank()) username = res.username
                    if (res.password.isNotBlank()) password = res.password
                    if (res.macAddress.isNotBlank()) macAddress = res.macAddress
                    if (name.isBlank() && res.url.isNotBlank()) {
                        name = runCatching { java.net.URI(res.url).host }.getOrNull().orEmpty()
                    }
                    detectMessage = "Detected ${res.typeName}" + if (res.reason.isNotBlank()) " · ${res.reason}" else ""
                }
                .onFailure { ex ->
                    statusOk = false
                    statusMessage = "Auto-detect failed: ${ex.message ?: "unknown error"}"
                }
            busy = false
        }
    }

    // Automatically run detect shortly after pasting a valid URL or MAC address (matches plugin admin page)
    LaunchedEffect(pasteInput) {
        val raw = pasteInput.trim()
        if (raw.isBlank() || raw == lastAutoDetected || busy) return@LaunchedEffect
        val looksLikeSource = raw.contains("http://", ignoreCase = true) ||
            raw.contains("https://", ignoreCase = true) ||
            Regex("([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}").containsMatchIn(raw)
        if (!looksLikeSource) return@LaunchedEffect
        delay(450)
        if (pasteInput.trim() == raw && !busy) {
            runDetect()
        }
    }

    fun runTest() {
        if (url.isBlank()) {
            statusOk = false
            statusMessage = "Enter a source URL first."
            return
        }
        busy = true
        statusMessage = null
        scope.launch {
            runCatching { client.testSource(currentRequest()) }
                .onSuccess { res ->
                    statusOk = res.ok
                    statusMessage = res.message
                }
                .onFailure { ex ->
                    statusOk = false
                    statusMessage = ex.message ?: "Connection test failed."
                }
            busy = false
        }
    }

    fun runSave() {
        if (url.isBlank()) {
            statusOk = false
            statusMessage = "Enter a source URL first."
            return
        }
        busy = true
        statusMessage = null
        scope.launch {
            runCatching { client.saveSource(currentRequest()) }
                .onSuccess { id ->
                    busy = false
                    onSaved(id)
                }
                .onFailure { ex ->
                    busy = false
                    statusOk = false
                    statusMessage = "Could not save: ${ex.message ?: "unknown error"}"
                }
        }
    }

    Scaffold(
        containerColor = JellyBg,
        topBar = {
            TopAppBar(
                colors = TopAppBarDefaults.topAppBarColors(containerColor = JellySurface),
                navigationIcon = {
                    if (onBack != null) {
                        IconButton(onClick = onBack) {
                            Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back", tint = JellyText)
                        }
                    }
                },
                title = {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Icon(Icons.Rounded.LiveTv, contentDescription = null, tint = JellyAccent, modifier = Modifier.size(22.dp))
                        Column {
                            Text(
                                text = when {
                                    editingSourceId.isNotBlank() -> "Edit IPTV Source"
                                    isFirstSource -> "Add Your First Source"
                                    else -> "Add IPTV Source"
                                },
                                fontWeight = FontWeight.Bold,
                                color = JellyText,
                            )
                            Text(
                                text = if (isLocal) "Saved locally on this device" else "Saved directly on JellyLive.Server",
                                style = MaterialTheme.typography.labelSmall,
                                color = JellyMuted,
                            )
                        }
                    }
                },
                actions = {
                    if (onChangeServer != null) {
                        TextButton(onClick = onChangeServer) {
                            Icon(Icons.Rounded.Dns, contentDescription = null, tint = JellyAccent, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Server", color = JellyAccent)
                        }
                    }
                },
            )
        },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            // Smart auto-detect card
            Surface(
                color = JellySurface,
                shape = RoundedCornerShape(14.dp),
                border = BorderStroke(1.dp, JellyBorder),
            ) {
                Column(
                    modifier = Modifier.fillMaxWidth().padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Icon(Icons.Rounded.AutoFixHigh, contentDescription = null, tint = JellyAccent, modifier = Modifier.size(18.dp))
                        Text(
                            text = "Quick Paste (Auto Detect)",
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.SemiBold,
                            color = JellyText,
                        )
                    }
                    OutlinedTextField(
                        value = pasteInput,
                        onValueChange = { pasteInput = it },
                        modifier = Modifier.fillMaxWidth(),
                        leadingIcon = { Icon(Icons.Rounded.ContentPaste, contentDescription = null, tint = JellyMuted, modifier = Modifier.size(18.dp)) },
                        placeholder = { Text("Paste M3U URL, Xtream URL, or Stalker Panel + MAC...") },
                        minLines = 2,
                        maxLines = 4,
                        shape = RoundedCornerShape(10.dp),
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Row(
                            modifier = Modifier.weight(1f),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            if (!detectMessage.isNullOrBlank()) {
                                Icon(Icons.Rounded.CheckCircle, contentDescription = null, tint = JellyAccent, modifier = Modifier.size(15.dp))
                                Text(
                                    text = detectMessage.orEmpty(),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = JellyAccent,
                                )
                            }
                        }
                        Spacer(Modifier.width(8.dp))
                        Button(
                            onClick = ::runDetect,
                            enabled = !busy && pasteInput.isNotBlank(),
                            shape = RoundedCornerShape(8.dp),
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                        ) {
                            Icon(Icons.Rounded.AutoFixHigh, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Auto Detect", maxLines = 1)
                        }
                    }
                }
            }

            // Source form card
            Surface(
                color = JellySurface,
                shape = RoundedCornerShape(14.dp),
                border = BorderStroke(1.dp, JellyBorder),
            ) {
                Column(
                    modifier = Modifier.fillMaxWidth().padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf(
                            Triple(0, "M3U", Icons.AutoMirrored.Rounded.PlaylistPlay),
                            Triple(1, "Xtream", Icons.Rounded.LiveTv),
                            Triple(2, "Stalker", Icons.Rounded.Router),
                        ).forEach { (id, label, icon) ->
                            FilterChip(
                                selected = sourceType == id,
                                onClick = { sourceType = id },
                                leadingIcon = { Icon(icon, contentDescription = null, modifier = Modifier.size(16.dp)) },
                                label = { Text(label) },
                            )
                        }
                    }

                    OutlinedTextField(
                        value = name,
                        onValueChange = { name = it },
                        modifier = Modifier.fillMaxWidth(),
                        leadingIcon = { Icon(Icons.AutoMirrored.Rounded.Label, contentDescription = null, tint = JellyMuted, modifier = Modifier.size(18.dp)) },
                        label = { Text("Source name") },
                        placeholder = { Text("My IPTV") },
                        singleLine = true,
                        shape = RoundedCornerShape(10.dp),
                    )

                    OutlinedTextField(
                        value = url,
                        onValueChange = { url = it; statusMessage = null },
                        modifier = Modifier.fillMaxWidth(),
                        leadingIcon = { Icon(Icons.Rounded.Link, contentDescription = null, tint = JellyMuted, modifier = Modifier.size(18.dp)) },
                        label = { Text(if (sourceType == 2) "Portal URL" else "Server / Playlist URL") },
                        placeholder = {
                            Text(
                                when (sourceType) {
                                    1 -> "http://provider.example:80"
                                    2 -> "http://portal.example/c/"
                                    else -> "https://example.com/playlist.m3u"
                                }
                            )
                        },
                        singleLine = true,
                        shape = RoundedCornerShape(10.dp),
                    )

                    if (sourceType == 1) {
                        OutlinedTextField(
                            value = username,
                            onValueChange = { username = it },
                            modifier = Modifier.fillMaxWidth(),
                            leadingIcon = { Icon(Icons.Rounded.Person, contentDescription = null, tint = JellyMuted, modifier = Modifier.size(18.dp)) },
                            label = { Text("Username") },
                            singleLine = true,
                            shape = RoundedCornerShape(10.dp),
                        )
                        OutlinedTextField(
                            value = password,
                            onValueChange = { password = it },
                            modifier = Modifier.fillMaxWidth(),
                            leadingIcon = { Icon(Icons.Rounded.Lock, contentDescription = null, tint = JellyMuted, modifier = Modifier.size(18.dp)) },
                            label = { Text("Password") },
                            singleLine = true,
                            shape = RoundedCornerShape(10.dp),
                        )
                    } else if (sourceType == 2) {
                        OutlinedTextField(
                            value = macAddress,
                            onValueChange = { macAddress = it },
                            modifier = Modifier.fillMaxWidth(),
                            leadingIcon = { Icon(Icons.Rounded.Memory, contentDescription = null, tint = JellyMuted, modifier = Modifier.size(18.dp)) },
                            label = { Text("MAC Address") },
                            placeholder = { Text("00:1A:79:XX:XX:XX") },
                            singleLine = true,
                            shape = RoundedCornerShape(10.dp),
                        )
                    }

                    statusMessage?.let { msg ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(
                                    color = if (statusOk == true) JellyAccent.copy(alpha = 0.14f) else JellyDanger.copy(alpha = 0.14f),
                                    shape = RoundedCornerShape(8.dp),
                                )
                                .padding(10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Icon(
                                imageVector = if (statusOk == true) Icons.Rounded.CheckCircle else Icons.Rounded.ErrorOutline,
                                contentDescription = null,
                                tint = if (statusOk == true) JellyAccent else JellyDanger,
                                modifier = Modifier.size(18.dp),
                            )
                            Text(
                                text = msg,
                                style = MaterialTheme.typography.bodySmall,
                                color = if (statusOk == true) JellyText else JellyDanger,
                            )
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        OutlinedButton(
                            onClick = ::runTest,
                            enabled = !busy && url.isNotBlank(),
                            modifier = Modifier.weight(1f).height(46.dp),
                            shape = RoundedCornerShape(10.dp),
                        ) {
                            Icon(Icons.Rounded.NetworkCheck, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Test")
                        }
                        Button(
                            onClick = ::runSave,
                            enabled = !busy && url.isNotBlank(),
                            modifier = Modifier.weight(1.4f).height(46.dp),
                            shape = RoundedCornerShape(10.dp),
                        ) {
                            if (busy) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(18.dp),
                                    strokeWidth = 2.dp,
                                    color = MaterialTheme.colorScheme.onPrimary,
                                )
                            } else {
                                Icon(Icons.Rounded.Save, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(6.dp))
                                Text(if (editingSourceId.isNotBlank()) "Update Source" else "Save & Open", fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }

                    if (editingSourceId.isNotBlank()) {
                        TextButton(
                            onClick = ::clearForm,
                            modifier = Modifier.align(Alignment.End),
                        ) {
                            Icon(Icons.Rounded.Close, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Cancel Edit")
                        }
                    }
                }
            }

            if (savedSources.isNotEmpty()) {
                Surface(
                    color = JellySurface,
                    shape = RoundedCornerShape(14.dp),
                    border = BorderStroke(1.dp, JellyBorder),
                ) {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Icon(Icons.Rounded.Storage, contentDescription = null, tint = JellyAccent, modifier = Modifier.size(18.dp))
                            Text(
                                text = "Saved Sources (${savedSources.size})",
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.SemiBold,
                                color = JellyText,
                            )
                        }
                        savedSources.forEach { src ->
                            val isEditing = src.id == editingSourceId
                            Surface(
                                color = if (isEditing) JellyAccentSoft else JellySurfaceHigh,
                                shape = RoundedCornerShape(10.dp),
                                border = BorderStroke(1.dp, if (isEditing) JellyAccentBorder else JellyBorder),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    Icon(
                                        imageVector = when {
                                            src.type.equals("Xtream", true) -> Icons.Rounded.LiveTv
                                            src.type.equals("Stalker", true) -> Icons.Rounded.Router
                                            else -> Icons.AutoMirrored.Rounded.PlaylistPlay
                                        },
                                        contentDescription = null,
                                        tint = if (isEditing) JellyAccent else JellyMuted,
                                        modifier = Modifier.size(18.dp),
                                    )
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = src.name,
                                            style = MaterialTheme.typography.bodyMedium,
                                            fontWeight = FontWeight.SemiBold,
                                            color = JellyText,
                                            maxLines = 1,
                                        )
                                        Text(
                                            text = src.type,
                                            style = MaterialTheme.typography.labelSmall,
                                            color = JellyMuted,
                                        )
                                    }
                                    if (isLocal) {
                                        IconButton(onClick = { startEdit(src) }, modifier = Modifier.size(34.dp)) {
                                            Icon(Icons.Rounded.Edit, contentDescription = "Edit source", tint = JellyAccent, modifier = Modifier.size(18.dp))
                                        }
                                        IconButton(onClick = { deleteSourceItem(src) }, modifier = Modifier.size(34.dp)) {
                                            Icon(Icons.Rounded.DeleteOutline, contentDescription = "Delete source", tint = JellyDanger, modifier = Modifier.size(18.dp))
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
}
