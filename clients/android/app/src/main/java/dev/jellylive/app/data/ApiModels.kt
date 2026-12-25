package dev.jellylive.app.data

data class ServerInfo(
    val service: String,
    val apiVersion: String,
    val version: String,
    val supportsDiagnostics: Boolean,
    val supportsDuration: Boolean,
    val supportsStalkerSeries: Boolean,
)

data class SourceDto(
    val id: String,
    val name: String,
    val type: String,
    val enabled: Boolean,
    val supportsVod: Boolean,
    val supportsSeries: Boolean,
)

data class ChannelDto(
    val id: String,
    val name: String,
    val number: String?,
    val categoryId: String,
    val categoryName: String?,
    val logoUrl: String?,
)

data class VodItemDto(
    val id: String,
    val name: String,
    val categoryId: String,
    val categoryName: String?,
    val posterUrl: String?,
    val year: String?,
    val rating: String?,
    val plot: String?,
    val duration: String?,
    val containerExtension: String?,
)

data class EpisodeDto(
    val id: String,
    val title: String,
    val episodeNum: Int,
    val containerExtension: String?,
    val duration: String?,
    val overview: String? = null,
)

data class SeasonDto(
    val seasonNumber: Int,
    val name: String,
    val episodes: List<EpisodeDto>,
)

data class SeriesInfoDto(
    val id: String,
    val name: String,
    val plot: String?,
    val posterUrl: String?,
    val seasons: List<SeasonDto>,
)

data class DiagnosticDto(
    val host: String,
    val reachable: Boolean,
    val httpStatus: Int?,
    val contentType: String,
    val detectedFormat: String,
    val errorKind: String,
    val friendlyMessage: String,
)

data class PlaybackTarget(
    val sourceId: String,
    val sourceName: String,
    val kind: String, // "live", "vod", "episode"
    val itemId: String,
    val title: String,
    val subtitle: String? = null,
    val ext: String? = null,
    val isLive: Boolean = kind == "live",
    val knownDurationSeconds: Double? = null,
    val directUrl: String? = null,
)

enum class PlayerMode(val key: String, val label: String, val subtitle: String) {
    JELLYLIVE("jellylive", "JellyLive OSD", "Custom Media3 player with zapping & diagnostics"),
    NATIVE("native", "Native ExoPlayer UI", "Built-in Media3 native player controls"),
    EXTERNAL("external", "External Player", "Open in VLC, MX Player, mpv, or Just Player");

    companion object {
        fun fromKey(key: String?): PlayerMode =
            entries.firstOrNull { it.key.equals(key, ignoreCase = true) } ?: JELLYLIVE
    }
}

data class SourceDetectResult(
    val type: Int, // 0 = M3u, 1 = Xtream, 2 = Stalker
    val typeName: String,
    val url: String,
    val username: String,
    val password: String,
    val macAddress: String,
    val reason: String,
)

data class SourceTestResult(
    val ok: Boolean,
    val message: String,
)

data class SourceSaveRequest(
    val name: String,
    val type: Int,
    val url: String,
    val username: String = "",
    val password: String = "",
    val macAddress: String = "",
    val enabled: Boolean = true,
    val id: String = "",
)

enum class ServerMode(val key: String, val label: String) {
    LOCAL("local", "On Device"),
    JELLYLIVE("jellylive", "JellyLive.Server"),
    JELLYFIN("jellyfin", "Jellyfin Server");

    companion object {
        fun fromKey(key: String?): ServerMode =
            entries.firstOrNull { it.key.equals(key, ignoreCase = true) } ?: JELLYLIVE
    }
}

data class JellyfinSession(
    val serverUrl: String,
    val serverName: String,
    val userId: String,
    val username: String,
    val accessToken: String,
    val deviceId: String,
)

data class RawCategoryDto(
    val id: String,
    val name: String,
)

data class RawCategoriesResponse(
    val kind: String,
    val categories: List<RawCategoryDto>,
    val disabledCategoryIds: Set<String>,
    val disabledItemIds: Set<String>,
    val hasPin: Boolean = false,
)

data class EpgEntryDto(
    val title: String,
    val description: String?,
    val start: String?,
    val end: String?,
    val startTimestamp: Long,
    val endTimestamp: Long,
)

data class RawItemDto(
    val id: String,
    val name: String,
    val categoryId: String,
)
