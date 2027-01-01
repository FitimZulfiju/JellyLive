namespace Jellyfin.Plugin.JellyLive.Models;

public enum IptvSourceType
{
    M3u = 0,
    Xtream = 1,
    Stalker = 2,
    Custom = 3
}

public sealed class IptvSourceConfig
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N")[..12];
    public string Name { get; set; } = string.Empty;
    public IptvSourceType Type { get; set; } = IptvSourceType.M3u;
    public bool Enabled { get; set; } = true;

    /// <summary>
    /// M3U URL/file path, Xtream base URL (e.g. http://host:port), or Stalker portal URL.
    /// </summary>
    public string Url { get; set; } = string.Empty;

    /// <summary>
    /// Xtream Codes username (optional for M3U/Stalker).
    /// </summary>
    public string Username { get; set; } = string.Empty;

    /// <summary>
    /// Xtream Codes password (never exposed to non-admin clients).
    /// </summary>
    public string Password { get; set; } = string.Empty;

    /// <summary>
    /// Stalker Portal MAC address (e.g. 00:1A:79:XX:XX:XX).
    /// </summary>
    public string MacAddress { get; set; } = string.Empty;

    /// <summary>
    /// Optional Stalker hardware serial number (sn).
    /// </summary>
    public string SerialNumber { get; set; } = string.Empty;

    /// <summary>
    /// Optional Stalker device_id.
    /// </summary>
    public string DeviceId { get; set; } = string.Empty;

    /// <summary>
    /// Optional Stalker device_id2.
    /// </summary>
    public string DeviceId2 { get; set; } = string.Empty;

    /// <summary>
    /// Optional Stalker device signature 1.
    /// </summary>
    public string Signature { get; set; } = string.Empty;

    /// <summary>
    /// Optional Stalker device signature 2.
    /// </summary>
    public string Signature2 { get; set; } = string.Empty;

    /// <summary>
    /// Optional Stalker/MAG User-Agent override.
    /// </summary>
    public string UserAgent { get; set; } = string.Empty;

    /// <summary>
    /// Optional Stalker timezone cookie (default UTC).
    /// </summary>
    public string Timezone { get; set; } = "UTC";

    /// <summary>
    /// Optional Stalker STB language cookie (default en).
    /// </summary>
    public string Language { get; set; } = "en";

    /// <summary>
    /// Automatically query provider EPG (Xtream/Stalker) before fallback XMLTV.
    /// When false, use manual XMLTV EPG only.
    /// </summary>
    public bool AutoEpg { get; set; } = true;

    /// <summary>
    /// Optional XMLTV EPG URL associated with this source.
    /// </summary>
    public string EpgUrl { get; set; } = string.Empty;

    /// <summary>
    /// Optional comma-separated category whitelist (empty = allow all).
    /// </summary>
    public string IncludeCategories { get; set; } = string.Empty;

    /// <summary>
    /// Optional comma-separated category blacklist (overrides IncludeCategories).
    /// </summary>
    public string ExcludeCategories { get; set; } = string.Empty;

    /// <summary>
    /// Optional comma-separated channel/title name substrings to hide (e.g. ###, ---, INFO:).
    /// </summary>
    public string ExcludeChannelPatterns { get; set; } = string.Empty;

    /// <summary>
    /// Category IDs explicitly disabled via the interactive category picker (e.g. "live:12", "vod:5").
    /// Empty means all categories enabled by default (including newly added provider categories).
    /// </summary>
    public List<string> DisabledCategoryIds { get; set; } = [];

    /// <summary>
    /// Individual channel/VOD/series IDs explicitly disabled (e.g. "live:104", "vod:22").
    /// </summary>
    public List<string> DisabledItemIds { get; set; } = [];

    /// <summary>
    /// In-memory catalog cache duration in minutes.
    /// </summary>
    public int CacheMinutes { get; set; } = 30;
}

/// <summary>
/// A lightweight named view/profile referencing a base IptvSourceConfig (same credentials &amp; cache, zero duplicate sync).
/// </summary>
public sealed class SourceViewConfig
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N")[..12];
    public string SourceId { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public bool Enabled { get; set; } = true;
    public List<string> AssignedUserIds { get; set; } = [];
    public List<string> DisabledCategoryIds { get; set; } = [];
    public List<string> DisabledItemIds { get; set; } = [];
}

public sealed record IptvSourcePublicDto(
    string Id,
    string Name,
    string Type,
    bool Enabled,
    bool SupportsVod,
    bool SupportsSeries,
    bool SupportsEpg,
    bool AutoEpg = true,
    string EpgUrl = "",
    int DisabledCategoryCount = 0,
    int DisabledLiveCount = 0,
    int DisabledVodCount = 0,
    int DisabledSeriesCount = 0,
    string BaseSourceId = "",
    bool IsView = false,
    int DisabledItemCount = 0);

public sealed record SourceViewDto(
    string Id,
    string SourceId,
    string Name,
    bool Enabled,
    IReadOnlyList<string> AssignedUserIds,
    int DisabledCategoryCount,
    int DisabledItemCount,
    int DisabledLiveCount,
    int DisabledVodCount,
    int DisabledSeriesCount);

public sealed record SourceCategoryDto(
    string Id,
    string Name,
    string Kind);

public sealed record SourceChannelDto(
    string SourceId,
    string Id,
    string Name,
    string CategoryId,
    string? Number,
    string? LogoUrl,
    string? TvgId,
    bool HasArchive,
    int ArchiveDays,
    string StreamUrl,
    string? Codec = null,
    int? BitrateKbps = null,
    string? Tags = null,
    string? Country = null);

public sealed record SourceVodItemDto(
    string SourceId,
    string Id,
    string Name,
    string Kind,
    string CategoryId,
    string? PosterUrl,
    string? BackdropUrl,
    string? Plot,
    string? Year,
    double? Rating,
    string? ContainerExtension,
    string? StreamUrl,
    string? Duration = null,
    string? Artist = null,
    string? Genre = null,
    string? Codec = null,
    int? BitrateKbps = null);

public sealed record SourceVodPageDto(
    IReadOnlyList<SourceVodItemDto> Items,
    int TotalItems,
    int Page,
    int PageSize,
    bool HasMore);

public sealed record SourceEpisodeDto(
    string Id,
    int SeasonNumber,
    int EpisodeNumber,
    string Title,
    string? Overview,
    string? Duration,
    string? ContainerExtension,
    string StreamUrl,
    string? AirDate = null,
    double? Rating = null,
    string? ImageUrl = null,
    string? Video = null,
    string? Audio = null);

public sealed record SourceSeasonDto(
    int SeasonNumber,
    string Name,
    IReadOnlyList<SourceEpisodeDto> Episodes);

public sealed record SourceSeriesInfoDto(
    string SourceId,
    string Id,
    string Name,
    string? Plot,
    string? PosterUrl,
    string? BackdropUrl,
    string? Year,
    double? Rating,
    IReadOnlyList<SourceSeasonDto> Seasons);

public sealed record SourceEpgEntryDto(
    string Title,
    string? Description,
    DateTimeOffset StartDate,
    DateTimeOffset EndDate,
    string? EpisodeTitle = null,
    int? SeasonNumber = null,
    int? EpisodeNumber = null);

public sealed record SourceTestResultDto(
    bool Ok,
    string Message,
    string? AccountStatus = null,
    DateTimeOffset? ExpiresAt = null,
    int? ActiveConnections = null,
    int? MaxConnections = null,
    int? ChannelCount = null);

public sealed record SourceSyncStatusDto(
    string SourceId,
    string State,
    string Step,
    int Percent,
    string Detail);
