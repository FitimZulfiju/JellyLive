package dev.jellylive.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.Login
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import dev.jellylive.app.R
import dev.jellylive.app.data.JellyLiveApiClient
import dev.jellylive.app.data.JellyfinClient
import dev.jellylive.app.data.JellyfinSession
import dev.jellylive.app.data.ServerInfo
import dev.jellylive.app.data.ServerMode
import dev.jellylive.app.ui.theme.*
import kotlinx.coroutines.launch

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ConnectScreen(
    initialMode: ServerMode,
    initialUrl: String,
    initialJellyfinUrl: String,
    initialJellyfinUser: String,
    deviceId: String,
    onConnectedLocal: () -> Unit,
    onConnectedServer: (JellyLiveApiClient, ServerInfo) -> Unit,
    onConnectedJellyfin: (JellyfinSession) -> Unit,
    onBack: (() -> Unit)? = null,
) {
    var mode by remember { mutableStateOf(initialMode) }
    var serverUrl by remember { mutableStateOf(initialUrl) }
    var jfUrl by remember { mutableStateOf(initialJellyfinUrl) }
    var jfUser by remember { mutableStateOf(initialJellyfinUser) }
    var jfPassword by remember { mutableStateOf("") }

    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    fun connect() {
        error = null
        if (mode == ServerMode.LOCAL) {
            onConnectedLocal()
            return
        }
        if (mode == ServerMode.JELLYLIVE) {
            val cleaned = serverUrl.trim()
            if (cleaned.isBlank()) {
                error = "Enter your JellyLive.Server address."
                return
            }
            loading = true
            scope.launch {
                runCatching {
                    val client = JellyLiveApiClient(cleaned)
                    client to client.getInfo()
                }.onSuccess { (client, info) ->
                    loading = false
                    onConnectedServer(client, info)
                }.onFailure { ex ->
                    loading = false
                    error = "Could not connect: ${ex.message ?: "server unreachable"}"
                }
            }
        } else {
            val cleaned = jfUrl.trim()
            if (cleaned.isBlank() || jfUser.isBlank()) {
                error = "Enter your Jellyfin server URL and username."
                return
            }
            loading = true
            scope.launch {
                runCatching {
                    JellyfinClient(deviceId).authenticateByName(cleaned, jfUser, jfPassword)
                }.onSuccess { session ->
                    loading = false
                    onConnectedJellyfin(session)
                }.onFailure { ex ->
                    loading = false
                    error = ex.message ?: "Could not sign in to Jellyfin."
                }
            }
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(JellyBg)
            .padding(24.dp),
        contentAlignment = Alignment.Center,
    ) {
        Surface(
            modifier = Modifier.widthIn(max = 440.dp).fillMaxWidth(),
            color = JellySurface,
            shape = RoundedCornerShape(16.dp),
            border = BorderStroke(1.dp, JellyBorder),
        ) {
            Column(
                modifier = Modifier.padding(24.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    if (onBack != null) {
                        IconButton(onClick = onBack, modifier = Modifier.size(36.dp)) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                                contentDescription = "Back",
                                tint = JellyText,
                            )
                        }
                    }
                    Image(
                        painter = painterResource(R.drawable.jellylive_logo),
                        contentDescription = "JellyLive",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.size(36.dp).clip(RoundedCornerShape(9.dp)),
                    )
                    Column {
                        Text(
                            text = "JellyLive",
                            style = MaterialTheme.typography.headlineSmall,
                            fontWeight = FontWeight.Bold,
                            color = JellyText,
                        )
                        Text(
                            text = when (mode) {
                                ServerMode.LOCAL -> "Use built-in on-device server (no external host)"
                                ServerMode.JELLYFIN -> "Sign in to Jellyfin"
                                ServerMode.JELLYLIVE -> "Connect to JellyLive.Server"
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = JellyMuted,
                        )
                    }
                }

                // Server mode switcher
                FlowRow(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    ServerMode.entries.forEach { m ->
                        val icon = when (m) {
                            ServerMode.LOCAL -> Icons.Rounded.PhoneAndroid
                            ServerMode.JELLYFIN -> Icons.Rounded.LiveTv
                            ServerMode.JELLYLIVE -> Icons.Rounded.Dns
                        }
                        FilterChip(
                            selected = mode == m,
                            onClick = { mode = m; error = null },
                            leadingIcon = { Icon(icon, contentDescription = null, modifier = Modifier.size(15.dp)) },
                            label = { Text(m.label, maxLines = 1) },
                        )
                    }
                }

                if (mode == ServerMode.LOCAL) {
                    Surface(
                        color = JellyBg,
                        shape = RoundedCornerShape(10.dp),
                        border = BorderStroke(1.dp, JellyBorder),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier.padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Text(
                                text = "Built-in standalone mode",
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.SemiBold,
                                color = JellyText,
                            )
                            Text(
                                text = "Runs M3U, Xtream Codes, and Stalker Portal directly on this phone or TV — no external PC or Jellyfin server needed.",
                                style = MaterialTheme.typography.bodySmall,
                                color = JellyMuted,
                            )
                        }
                    }
                } else if (mode == ServerMode.JELLYLIVE) {
                    OutlinedTextField(
                        value = serverUrl,
                        onValueChange = { serverUrl = it; error = null },
                        modifier = Modifier.fillMaxWidth(),
                        leadingIcon = { Icon(Icons.Rounded.Link, contentDescription = null, tint = JellyMuted, modifier = Modifier.size(18.dp)) },
                        label = { Text("Server URL") },
                        placeholder = { Text("http://192.168.1.x:8080") },
                        singleLine = true,
                        shape = RoundedCornerShape(10.dp),
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Uri,
                            imeAction = ImeAction.Go,
                        ),
                        keyboardActions = KeyboardActions(onGo = { if (!loading) connect() }),
                    )
                } else {
                    OutlinedTextField(
                        value = jfUrl,
                        onValueChange = { jfUrl = it; error = null },
                        modifier = Modifier.fillMaxWidth(),
                        leadingIcon = { Icon(Icons.Rounded.Link, contentDescription = null, tint = JellyMuted, modifier = Modifier.size(18.dp)) },
                        label = { Text("Jellyfin Server URL") },
                        placeholder = { Text("http://192.168.1.x:8097") },
                        singleLine = true,
                        shape = RoundedCornerShape(10.dp),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri, imeAction = ImeAction.Next),
                    )
                    OutlinedTextField(
                        value = jfUser,
                        onValueChange = { jfUser = it; error = null },
                        modifier = Modifier.fillMaxWidth(),
                        leadingIcon = { Icon(Icons.Rounded.Person, contentDescription = null, tint = JellyMuted, modifier = Modifier.size(18.dp)) },
                        label = { Text("Username") },
                        singleLine = true,
                        shape = RoundedCornerShape(10.dp),
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Next),
                    )
                    OutlinedTextField(
                        value = jfPassword,
                        onValueChange = { jfPassword = it; error = null },
                        modifier = Modifier.fillMaxWidth(),
                        leadingIcon = { Icon(Icons.Rounded.Lock, contentDescription = null, tint = JellyMuted, modifier = Modifier.size(18.dp)) },
                        label = { Text("Password") },
                        singleLine = true,
                        shape = RoundedCornerShape(10.dp),
                        visualTransformation = PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Password,
                            imeAction = ImeAction.Go,
                        ),
                        keyboardActions = KeyboardActions(onGo = { if (!loading) connect() }),
                    )
                }

                error?.let {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(JellyDanger.copy(alpha = 0.14f), RoundedCornerShape(8.dp))
                            .padding(10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Icon(Icons.Rounded.ErrorOutline, contentDescription = null, tint = JellyDanger, modifier = Modifier.size(18.dp))
                        Text(text = it, style = MaterialTheme.typography.bodySmall, color = JellyDanger)
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    if (onBack != null) {
                        OutlinedButton(
                            onClick = onBack,
                            enabled = !loading,
                            modifier = Modifier.weight(1f).height(48.dp),
                            shape = RoundedCornerShape(10.dp),
                        ) {
                            Icon(Icons.Rounded.Close, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(5.dp))
                            Text("Cancel")
                        }
                    }
                    Button(
                        onClick = ::connect,
                        enabled = !loading,
                        modifier = Modifier.weight(if (onBack != null) 1.3f else 1f).height(48.dp),
                        shape = RoundedCornerShape(10.dp),
                    ) {
                        if (loading) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(18.dp),
                                strokeWidth = 2.dp,
                                color = MaterialTheme.colorScheme.onPrimary,
                            )
                        } else {
                            Icon(
                                imageVector = when (mode) {
                                    ServerMode.LOCAL -> Icons.Rounded.PhoneAndroid
                                    ServerMode.JELLYFIN -> Icons.AutoMirrored.Rounded.Login
                                    ServerMode.JELLYLIVE -> Icons.Rounded.Bolt
                                },
                                contentDescription = null,
                                modifier = Modifier.size(18.dp),
                            )
                            Spacer(Modifier.width(6.dp))
                            Text(
                                text = when (mode) {
                                    ServerMode.LOCAL -> "Use On Device"
                                    ServerMode.JELLYFIN -> "Sign In"
                                    ServerMode.JELLYLIVE -> "Connect"
                                },
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                }
            }
        }
    }
}
