namespace Jellyfin.Plugin.JellyLive;

public sealed class Plugin : BasePlugin<PluginConfiguration>, IHasWebPages
{
    public static readonly Guid PluginGuid = Guid.Parse("7f4c9a2e-3b18-4d6f-9e52-8a1c6d4b2f90");

    public Plugin(IApplicationPaths applicationPaths, IXmlSerializer xmlSerializer)
        : base(applicationPaths, xmlSerializer)
    {
        Instance = this;
    }

    public static Plugin? Instance { get; private set; }

    public override string Name => "JellyLive";

    public override Guid Id => PluginGuid;

    public override string Description => "Fast, theme-adaptive Live TV, VOD Movies/Series, and EPG Guide UI for Jellyfin. Connect direct M3U, Xtream Codes, and Stalker Portal (MAC) sources with smart auto-detect and category filtering - no native tuner setup required - plus native Jellyfin Live TV support, optional XMLTV fallback EPG, TMDB metadata enrichment, custom hover-reveal player controls (-10s/+10s, Prev/Next Episode, speed, Stop, PiP, multi-device Cast picker), instant in-memory tab switching, and per-user synced Favorites & Recently Watched.";

    public IEnumerable<PluginPageInfo> GetPages()
    {
        return
        [
            new PluginPageInfo
            {
                Name = Name,
                DisplayName = "JellyLive",
                EnableInMainMenu = true,
                MenuIcon = "live_tv",
                EmbeddedResourcePath = string.Format(
                    CultureInfo.InvariantCulture,
                    "{0}.Configuration.configPage.html",
                    GetType().Namespace)
            }
        ];
    }
}
