package com.axiar.music

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.support.v4.media.MediaBrowserCompat
import android.support.v4.media.MediaDescriptionCompat
import android.support.v4.media.MediaMetadataCompat
import android.support.v4.media.session.MediaSessionCompat
import android.support.v4.media.session.PlaybackStateCompat
import androidx.core.app.NotificationCompat
import androidx.media.MediaBrowserServiceCompat
import androidx.media.app.NotificationCompat.MediaStyle
import androidx.media.session.MediaButtonReceiver
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.CopyOnWriteArrayList

data class AutoTrackItem(
    val id: String,
    val title: String,
    val artist: String,
    val album: String,
    val coverUrl: String,
    val durationSec: Long
)

data class AutoMixItem(
    val id: String,
    val title: String,
    val subtitle: String,
    val coverUrl: String,
    val tracks: List<AutoTrackItem>
)

data class AutoNowPlayingState(
    val id: String = "",
    val title: String = "AXIAR",
    val artist: String = "Ready to Drive",
    val album: String = "AXIAR Music",
    val coverUrl: String = "",
    val isPlaying: Boolean = false,
    val isBuffering: Boolean = false,
    val positionSec: Long = 0L,
    val durationSec: Long = 0L,
    val isLiked: Boolean = false
)

/**
 * Shared in-process bridge between MainActivity's WebView and AxiarAutoMediaService
 * so Android Auto head units, Bluetooth car stereos, and lockscreen notifications
 * stay 100% synced in real time.
 */
object AxiarAutoBridgeBus {
    @Volatile
    var nowPlaying: AutoNowPlayingState = AutoNowPlayingState()

    @Volatile
    var isCarConnected: Boolean = false

    val likedTracks = CopyOnWriteArrayList<AutoTrackItem>()
    val recentTracks = CopyOnWriteArrayList<AutoTrackItem>()
    val offlineTracks = CopyOnWriteArrayList<AutoTrackItem>()
    val driveMixes = CopyOnWriteArrayList<AutoMixItem>()

    @Volatile
    var onCommandToWeb: ((JSONObject) -> Unit)? = null

    @Volatile
    var onStateSyncedToService: (() -> Unit)? = null

    fun emitToWeb(type: String, extraKey: String? = null, extraValue: Any? = null) {
        val payload = JSONObject().apply {
            put("type", type)
            if (extraKey != null && extraValue != null) {
                put(extraKey, extraValue)
            }
        }
        onCommandToWeb?.invoke(payload)
    }

    fun updateNowPlayingFromJson(rawJson: String) {
        try {
            val obj = JSONObject(rawJson)
            nowPlaying = AutoNowPlayingState(
                id = obj.optString("id", ""),
                title = obj.optString("title", "AXIAR").ifBlank { "AXIAR" },
                artist = obj.optString("artist", "AXIAR").ifBlank { "AXIAR" },
                album = obj.optString("album", "AXIAR").ifBlank { "AXIAR" },
                coverUrl = obj.optString("coverUrl", ""),
                isPlaying = obj.optBoolean("isPlaying", false),
                isBuffering = obj.optBoolean("isBuffering", false),
                positionSec = obj.optLong("positionSec", 0L).coerceAtLeast(0L),
                durationSec = obj.optLong("durationSec", 0L).coerceAtLeast(0L),
                isLiked = obj.optBoolean("isLiked", false)
            )
            onStateSyncedToService?.invoke()
        } catch (_: Exception) {
            // Ignore malformed JSON payloads from WebView
        }
    }

    fun updateCatalogFromJson(rawJson: String) {
        try {
            val obj = JSONObject(rawJson)
            likedTracks.clear()
            likedTracks.addAll(parseTrackArray(obj.optJSONArray("liked")))

            recentTracks.clear()
            recentTracks.addAll(parseTrackArray(obj.optJSONArray("recent")))

            offlineTracks.clear()
            offlineTracks.addAll(parseTrackArray(obj.optJSONArray("offline")))

            driveMixes.clear()
            val mixesArr = obj.optJSONArray("mixes")
            if (mixesArr != null) {
                for (i in 0 until mixesArr.length()) {
                    val m = mixesArr.optJSONObject(i) ?: continue
                    driveMixes.add(
                        AutoMixItem(
                            id = m.optString("id", "mix-$i"),
                            title = m.optString("title", "Drive Mix"),
                            subtitle = m.optString("subtitle", "AXIAR Mix"),
                            coverUrl = m.optString("coverUrl", ""),
                            tracks = parseTrackArray(m.optJSONArray("tracks"))
                        )
                    )
                }
            }
            onStateSyncedToService?.invoke()
        } catch (_: Exception) {
            // Ignore malformed catalog payloads
        }
    }

    private fun parseTrackArray(arr: JSONArray?): List<AutoTrackItem> {
        if (arr == null) return emptyList()
        val list = ArrayList<AutoTrackItem>(arr.length())
        for (i in 0 until arr.length()) {
            val t = arr.optJSONObject(i) ?: continue
            val id = t.optString("id", "")
            if (id.isBlank()) continue
            list.add(
                AutoTrackItem(
                    id = id,
                    title = t.optString("title", "Untitled"),
                    artist = t.optString("artist", "AXIAR"),
                    album = t.optString("album", "AXIAR"),
                    coverUrl = t.optString("coverUrl", ""),
                    durationSec = t.optLong("durationSec", 0L).coerceAtLeast(0L)
                )
            )
        }
        return list
    }
}

class AxiarAutoMediaService : MediaBrowserServiceCompat() {

    companion object {
        private const val CHANNEL_ID = "axiar_playback_channel"
        private const val NOTIFICATION_ID = 7011
        private const val ROOT_ID = "AXIAR_ROOT"
        private const val NODE_RECENT = "AXIAR_RECENT"
        private const val NODE_LIKED = "AXIAR_LIKED"
        private const val NODE_OFFLINE = "AXIAR_OFFLINE"
        private const val NODE_MIXES = "AXIAR_MIXES"
        private const val MIX_PREFIX = "MIX:"
        private const val TRACK_PREFIX = "TRACK:"
    }

    private lateinit var mediaSession: MediaSessionCompat
    private lateinit var audioManager: AudioManager
    private var focusRequest: AudioFocusRequest? = null
    private var noisyRegistered = false

    private val becomingNoisyReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action == AudioManager.ACTION_AUDIO_BECOMING_NOISY) {
                AxiarAutoBridgeBus.emitToWeb("pause")
            }
        }
    }

    private val audioFocusListener = AudioManager.OnAudioFocusChangeListener { focusChange ->
        when (focusChange) {
            AudioManager.AUDIOFOCUS_LOSS,
            AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> AxiarAutoBridgeBus.emitToWeb("pause")
            AudioManager.AUDIOFOCUS_GAIN -> {
                if (AxiarAutoBridgeBus.nowPlaying.isPlaying) {
                    AxiarAutoBridgeBus.emitToWeb("play")
                }
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        audioManager = getSystemService(Context.AUDIO_SERVICE) as AudioManager
        createNotificationChannel()

        mediaSession = MediaSessionCompat(this, "AxiarAutoMediaSession").apply {
            setCallback(sessionCallback)
            isActive = true
        }
        sessionToken = mediaSession.sessionToken

        AxiarAutoBridgeBus.onStateSyncedToService = {
            syncMediaSessionAndNotification()
            notifyChildrenChanged(ROOT_ID)
            notifyChildrenChanged(NODE_RECENT)
            notifyChildrenChanged(NODE_LIKED)
            notifyChildrenChanged(NODE_OFFLINE)
            notifyChildrenChanged(NODE_MIXES)
        }

        if (!noisyRegistered) {
            registerReceiver(
                becomingNoisyReceiver,
                IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY)
            )
            noisyRegistered = true
        }

        syncMediaSessionAndNotification()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        MediaButtonReceiver.handleIntent(mediaSession, intent)
        return START_STICKY
    }

    override fun onDestroy() {
        AxiarAutoBridgeBus.onStateSyncedToService = null
        AxiarAutoBridgeBus.isCarConnected = false
        if (noisyRegistered) {
            unregisterReceiver(becomingNoisyReceiver)
            noisyRegistered = false
        }
        abandonAudioFocus()
        mediaSession.isActive = false
        mediaSession.release()
        super.onDestroy()
    }

    override fun onGetRoot(
        clientPackageName: String,
        clientUid: Int,
        rootHints: Bundle?
    ): BrowserRoot {
        if (clientPackageName.contains("projection") || clientPackageName.contains("car")) {
            AxiarAutoBridgeBus.isCarConnected = true
        }
        val extras = Bundle().apply {
            putBoolean("android.media.browse.SEARCH_SUPPORTED", true)
            putInt("android.media.browse.CONTENT_STYLE_BROWSABLE_HINT", 2)
            putInt("android.media.browse.CONTENT_STYLE_PLAYABLE_HINT", 1)
        }
        return BrowserRoot(ROOT_ID, extras)
    }

    override fun onLoadChildren(
        parentId: String,
        result: Result<MutableList<MediaBrowserCompat.MediaItem>>
    ) {
        val items = mutableListOf<MediaBrowserCompat.MediaItem>()

        when {
            parentId == ROOT_ID -> {
                items.add(browsableFolder(NODE_RECENT, "Recently Played", "${AxiarAutoBridgeBus.recentTracks.size} songs"))
                items.add(browsableFolder(NODE_LIKED, "Liked Songs", "${AxiarAutoBridgeBus.likedTracks.size} favorites"))
                items.add(browsableFolder(NODE_OFFLINE, "Offline Downloads", "${AxiarAutoBridgeBus.offlineTracks.size} saved offline"))
                items.add(browsableFolder(NODE_MIXES, "AXIAR Drive Mixes", "${AxiarAutoBridgeBus.driveMixes.size} playlists"))
            }
            parentId == NODE_RECENT -> {
                AxiarAutoBridgeBus.recentTracks.forEach { items.add(playableTrack(it)) }
            }
            parentId == NODE_LIKED -> {
                AxiarAutoBridgeBus.likedTracks.forEach { items.add(playableTrack(it)) }
            }
            parentId == NODE_OFFLINE -> {
                AxiarAutoBridgeBus.offlineTracks.forEach { items.add(playableTrack(it)) }
            }
            parentId == NODE_MIXES -> {
                AxiarAutoBridgeBus.driveMixes.forEach { mix ->
                    items.add(browsableFolder("$MIX_PREFIX${mix.id}", mix.title, mix.subtitle, mix.coverUrl))
                }
            }
            parentId.startsWith(MIX_PREFIX) -> {
                val mixId = parentId.removePrefix(MIX_PREFIX)
                val mix = AxiarAutoBridgeBus.driveMixes.firstOrNull { it.id == mixId }
                mix?.tracks?.forEach { items.add(playableTrack(it)) }
            }
        }

        result.sendResult(items)
    }

    private fun browsableFolder(
        mediaId: String,
        title: String,
        subtitle: String,
        iconUrl: String = ""
    ): MediaBrowserCompat.MediaItem {
        val builder = MediaDescriptionCompat.Builder()
            .setMediaId(mediaId)
            .setTitle(title)
            .setSubtitle(subtitle)
        if (iconUrl.startsWith("https://")) {
            builder.setIconUri(Uri.parse(iconUrl))
        }
        return MediaBrowserCompat.MediaItem(
            builder.build(),
            MediaBrowserCompat.MediaItem.FLAG_BROWSABLE
        )
    }

    private fun playableTrack(track: AutoTrackItem): MediaBrowserCompat.MediaItem {
        val builder = MediaDescriptionCompat.Builder()
            .setMediaId("$TRACK_PREFIX${track.id}")
            .setTitle(track.title)
            .setSubtitle(track.artist)
            .setDescription(track.album)
        if (track.coverUrl.startsWith("https://")) {
            builder.setIconUri(Uri.parse(track.coverUrl))
        }
        return MediaBrowserCompat.MediaItem(
            builder.build(),
            MediaBrowserCompat.MediaItem.FLAG_PLAYABLE
        )
    }

    private val sessionCallback = object : MediaSessionCompat.Callback() {
        override fun onPlay() {
            requestAudioFocus()
            AxiarAutoBridgeBus.emitToWeb("play")
        }

        override fun onPause() {
            AxiarAutoBridgeBus.emitToWeb("pause")
        }

        override fun onSkipToNext() {
            AxiarAutoBridgeBus.emitToWeb("next")
        }

        override fun onSkipToPrevious() {
            AxiarAutoBridgeBus.emitToWeb("prev")
        }

        override fun onSeekTo(pos: Long) {
            AxiarAutoBridgeBus.emitToWeb("seek-to", "positionSec", (pos / 1000L).coerceAtLeast(0L))
        }

        override fun onFastForward() {
            AxiarAutoBridgeBus.emitToWeb("seek-by", "deltaSec", 10)
        }

        override fun onRewind() {
            AxiarAutoBridgeBus.emitToWeb("seek-by", "deltaSec", -10)
        }

        override fun onPlayFromMediaId(mediaId: String?, extras: Bundle?) {
            if (mediaId.isNullOrBlank()) return
            requestAudioFocus()
            val cleanId = mediaId.removePrefix(TRACK_PREFIX)
            AxiarAutoBridgeBus.emitToWeb("play-media-id", "mediaId", cleanId)
        }

        override fun onPlayFromSearch(query: String?, extras: Bundle?) {
            requestAudioFocus()
            if (query.isNullOrBlank()) {
                AxiarAutoBridgeBus.emitToWeb("play")
            } else {
                AxiarAutoBridgeBus.emitToWeb("voice-search", "query", query.trim())
            }
        }
    }

    private fun requestAudioFocus() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                        .build()
                )
                .setOnAudioFocusChangeListener(audioFocusListener)
                .build()
            focusRequest = req
            audioManager.requestAudioFocus(req)
        }
    }

    private fun abandonAudioFocus() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            focusRequest?.let { audioManager.abandonAudioFocusRequest(it) }
        }
    }

    private fun syncMediaSessionAndNotification() {
        val state = AxiarAutoBridgeBus.nowPlaying
        val playbackStateCode = when {
            state.isBuffering -> PlaybackStateCompat.STATE_BUFFERING
            state.isPlaying -> PlaybackStateCompat.STATE_PLAYING
            else -> PlaybackStateCompat.STATE_PAUSED
        }

        val actions = PlaybackStateCompat.ACTION_PLAY or
            PlaybackStateCompat.ACTION_PAUSE or
            PlaybackStateCompat.ACTION_PLAY_PAUSE or
            PlaybackStateCompat.ACTION_SKIP_TO_NEXT or
            PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS or
            PlaybackStateCompat.ACTION_SEEK_TO or
            PlaybackStateCompat.ACTION_FAST_FORWARD or
            PlaybackStateCompat.ACTION_REWIND or
            PlaybackStateCompat.ACTION_PLAY_FROM_MEDIA_ID or
            PlaybackStateCompat.ACTION_PLAY_FROM_SEARCH

        mediaSession.setPlaybackState(
            PlaybackStateCompat.Builder()
                .setActions(actions)
                .setState(playbackStateCode, state.positionSec * 1000L, if (state.isPlaying) 1.0f else 0.0f)
                .build()
        )

        val metaBuilder = MediaMetadataCompat.Builder()
            .putString(MediaMetadataCompat.METADATA_KEY_MEDIA_ID, state.id)
            .putString(MediaMetadataCompat.METADATA_KEY_TITLE, state.title)
            .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, state.artist)
            .putString(MediaMetadataCompat.METADATA_KEY_ALBUM, state.album)
            .putLong(MediaMetadataCompat.METADATA_KEY_DURATION, state.durationSec * 1000L)
        if (state.coverUrl.startsWith("https://")) {
            metaBuilder.putString(MediaMetadataCompat.METADATA_KEY_ART_URI, state.coverUrl)
            metaBuilder.putString(MediaMetadataCompat.METADATA_KEY_DISPLAY_ICON_URI, state.coverUrl)
        }
        mediaSession.setMetadata(metaBuilder.build())

        val notification = buildPlaybackNotification(state)
        if (state.isPlaying) {
            startForeground(NOTIFICATION_ID, notification)
        } else {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.notify(NOTIFICATION_ID, notification)
            stopForeground(STOP_FOREGROUND_DETACH)
        }
    }

    private fun buildPlaybackNotification(state: AutoNowPlayingState): Notification {
        val openAppIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val playPauseAction = if (state.isPlaying) {
            NotificationCompat.Action(
                android.R.drawable.ic_media_pause,
                "Pause",
                MediaButtonReceiver.buildMediaButtonPendingIntent(this, PlaybackStateCompat.ACTION_PAUSE)
            )
        } else {
            NotificationCompat.Action(
                android.R.drawable.ic_media_play,
                "Play",
                MediaButtonReceiver.buildMediaButtonPendingIntent(this, PlaybackStateCompat.ACTION_PLAY)
            )
        }

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_axiar_logo)
            .setContentTitle(state.title)
            .setContentText(state.artist)
            .setSubText(state.album)
            .setContentIntent(openAppIntent)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(state.isPlaying)
            .setOnlyAlertOnce(true)
            .addAction(
                android.R.drawable.ic_media_previous,
                "Previous",
                MediaButtonReceiver.buildMediaButtonPendingIntent(this, PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS)
            )
            .addAction(playPauseAction)
            .addAction(
                android.R.drawable.ic_media_next,
                "Next",
                MediaButtonReceiver.buildMediaButtonPendingIntent(this, PlaybackStateCompat.ACTION_SKIP_TO_NEXT)
            )
            .setStyle(
                MediaStyle()
                    .setMediaSession(mediaSession.sessionToken)
                    .setShowActionsInCompactView(0, 1, 2)
            )
            .build()
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                getString(R.string.auto_channel_name),
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = getString(R.string.auto_channel_desc)
                setShowBadge(false)
            }
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.createNotificationChannel(channel)
        }
    }
}
