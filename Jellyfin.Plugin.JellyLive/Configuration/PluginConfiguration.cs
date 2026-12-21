namespace Jellyfin.Plugin.JellyLive.Configuration;

public sealed class PluginConfiguration : BasePluginConfiguration
{
    /// <summary>
    /// Enable JellyLive custom Live TV UI injection.
    /// </summary>
    public bool Enabled { get; set; } = true;

    /// <summary>
    /// Automatically open the JellyLive Xtream-style view when navigating to Live TV.
    /// Users can always toggle back to the stock Jellyfin view.
    /// </summary>
    public bool ReplaceDefaultLiveTvView { get; set; } = true;

    /// <summary>
    /// Default tab when opening JellyLive: "live", "vod", or "epg".
    /// </summary>
    public string DefaultTab { get; set; } = "live";

    /// <summary>
    /// Show the VOD tab inside JellyLive.
    /// </summary>
    public bool ShowVodTab { get; set; } = true;

    /// <summary>
    /// Which Jellyfin Movie/TV libraries appear in the VOD tab:
    /// "iptv_only" (libraries named IPTV/VOD), "all" (all Movie/TV libraries), or "custom".
    /// </summary>
    public string VodLibraryMode { get; set; } = "iptv_only";

    /// <summary>
    /// Optional comma-separated list of exact library names when VodLibraryMode is "custom".
    /// </summary>
    public string CustomVodLibraries { get; set; } = string.Empty;

    /// <summary>
    /// Show the EPG Guide tab inside JellyLive.
    /// </summary>
    public bool ShowEpgTab { get; set; } = true;

    /// <summary>
    /// Cache duration in minutes for parsed M3U group-title categories.
    /// </summary>
    public int CategoryCacheMinutes { get; set; } = 30;

    /// <summary>
    /// Optional comma-separated list of category prefixes to pin at the top.
    /// </summary>
    public string PinnedCategories { get; set; } = string.Empty;

    /// <summary>
    /// Optional newline- or comma-separated XMLTV EPG URLs (.xml or .xml.gz)
    /// used as a fallback when Jellyfin's built-in guide has no programs.
    /// </summary>
    public string FallbackXmltvUrls { get; set; } = string.Empty;

    /// <summary>
    /// Cache duration in minutes for parsed fallback XMLTV EPG feeds.
    /// </summary>
    public int EpgCacheMinutes { get; set; } = 120;

    /// <summary>
    /// Enable optional TMDB metadata enrichment for direct VOD Movies and Series.
    /// </summary>
    public bool EnableTmdbMetadata { get; set; } = false;

    /// <summary>
    /// Optional TMDB v3 API key (never exposed to non-admin clients).
    /// </summary>
    public string TmdbApiKey { get; set; } = string.Empty;

    /// <summary>
    /// Preferred TMDB region code (e.g. US, GB, DE).
    /// </summary>
    public string TmdbRegion { get; set; } = "US";

    /// <summary>
    /// Direct external IPTV sources (M3U, Xtream Codes, Stalker Portal) served alongside
    /// Jellyfin's native Live TV and VOD libraries without creating .strm files.
    /// </summary>
    public List<IptvSourceConfig> Sources { get; set; } = [];

    /// <summary>
    /// Lightweight per-user source views referencing a base entry in Sources.
    /// Shares the base source's credentials and catalog cache while applying per-user category and channel filters.
    /// </summary>
    public List<SourceViewConfig> SourceViews { get; set; } = [];

    /// <summary>
    /// Optional compatibility mode for per-user Views.
    /// When false (default, strictest): once any View exists, non-admins see only Views explicitly assigned to them.
    /// When true: non-admins with Jellyfin's native "Allow Live TV access" permission also see base plugin sources
    /// if they have no View assigned, while users without it see only explicitly assigned Views.
    /// </summary>
    public bool InheritNativeLiveTvAccessForUnassignedUsers { get; set; } = false;
}
