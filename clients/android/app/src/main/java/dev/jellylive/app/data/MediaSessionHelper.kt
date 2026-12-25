package dev.jellylive.app.data

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.os.Build
import androidx.annotation.OptIn
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.session.MediaSession
import androidx.media3.ui.PlayerNotificationManager
import dev.jellylive.app.MainActivity
import dev.jellylive.app.R

@OptIn(UnstableApi::class)
class MediaSessionHelper(
    private val context: Context,
    private val player: Player,
) {
    private var mediaSession: MediaSession? = null
    private var notificationManager: PlayerNotificationManager? = null
    private var currentTitle: String = "JellyLive"
    private var currentSubtitle: String = ""

    init {
        ensureChannel()
        val sessionId = "jellylive_${System.identityHashCode(this)}"
        mediaSession = MediaSession.Builder(context, player)
            .setId(sessionId)
            .setSessionActivity(contentIntent())
            .build()

        notificationManager = PlayerNotificationManager.Builder(context, NOTIFICATION_ID, CHANNEL_ID)
            .setMediaDescriptionAdapter(object : PlayerNotificationManager.MediaDescriptionAdapter {
                override fun getCurrentContentTitle(player: Player): CharSequence = currentTitle
                override fun createCurrentContentIntent(player: Player): PendingIntent = contentIntent()
                override fun getCurrentContentText(player: Player): CharSequence? = currentSubtitle.ifBlank { null }
                override fun getCurrentLargeIcon(
                    player: Player,
                    callback: PlayerNotificationManager.BitmapCallback,
                ): Bitmap? = null
            })
            .setSmallIconResourceId(R.drawable.jellylive_logo)
            .build()
            .apply {
                setUsePreviousAction(true)
                setUseNextAction(true)
                setUsePlayPauseActions(true)
                setUseStopAction(true)
                setUseFastForwardAction(false)
                setUseRewindAction(false)
                mediaSession?.let { setMediaSessionToken(it.platformToken) }
            }
    }

    fun updateTarget(target: PlaybackTarget?) {
        if (target == null) {
            notificationManager?.setPlayer(null)
            return
        }
        currentTitle = target.title
        currentSubtitle = target.subtitle?.takeIf { it.isNotBlank() }
            ?: if (target.isLive) "Live TV · ${target.sourceName}" else target.sourceName
        notificationManager?.setPlayer(player)
        notificationManager?.invalidate()
    }

    fun release() {
        notificationManager?.setPlayer(null)
        notificationManager = null
        mediaSession?.release()
        mediaSession = null
    }

    private fun contentIntent(): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        return PendingIntent.getActivity(
            context,
            0,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val mgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        val ch = NotificationChannel(
            CHANNEL_ID,
            "Now Playing",
            NotificationManager.IMPORTANCE_LOW,
        ).apply {
            description = "Media playback controls for JellyLive"
            setShowBadge(false)
        }
        mgr.createNotificationChannel(ch)
    }

    companion object {
        private const val CHANNEL_ID = "jellylive_playback"
        private const val NOTIFICATION_ID = 4201
    }
}
