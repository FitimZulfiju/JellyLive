namespace Jellyfin.Plugin.JellyLive.Api;

[ApiController]
[Route("JellyLive")]
public sealed class JellyLiveController : ControllerBase
{
    private readonly M3uCategoryService _categoryService;
    private readonly XmltvEpgService _epgService;

    public JellyLiveController(M3uCategoryService categoryService, XmltvEpgService epgService)
    {
        _categoryService = categoryService;
        _epgService = epgService;
    }

    private static readonly Lazy<byte[]> CombinedJs = new(() => LoadCombinedAssets("Jellyfin.Plugin.JellyLive.Web.js.", ".js"));
    private static readonly Lazy<byte[]> CombinedCss = new(() => LoadCombinedAssets("Jellyfin.Plugin.JellyLive.Web.styles.", ".css"));

    [HttpGet("app.js")]
    [AllowAnonymous]
    [Produces("application/javascript")]
    public IActionResult GetScript()
    {
        Response.Headers.CacheControl = "no-cache, must-revalidate";
        return File(new MemoryStream(CombinedJs.Value, writable: false), "application/javascript; charset=utf-8");
    }

    [HttpGet("app.css")]
    [AllowAnonymous]
    [Produces("text/css")]
    public IActionResult GetStyles()
    {
        Response.Headers.CacheControl = "no-cache, must-revalidate";
        return File(new MemoryStream(CombinedCss.Value, writable: false), "text/css; charset=utf-8");
    }

    private static byte[] LoadCombinedAssets(string prefix, string extension)
    {
        var asm = typeof(Plugin).Assembly;
        var names = asm.GetManifestResourceNames()
            .Where(n => n.StartsWith(prefix, StringComparison.Ordinal) && n.EndsWith(extension, StringComparison.Ordinal))
            .OrderBy(n => n, StringComparer.Ordinal)
            .ToArray();

        using var ms = new MemoryStream();
        foreach (var name in names)
        {
            using var s = asm.GetManifestResourceStream(name);
            if (s is null) continue;
            s.CopyTo(ms);
            ms.WriteByte((byte)'\n');
        }

        return ms.ToArray();
    }

    [HttpGet("logo.png")]
    [AllowAnonymous]
    [Produces("image/png")]
    public IActionResult GetLogo() => ServeEmbedded("Jellyfin.Plugin.JellyLive.Web.logo.png", "image/png");

    [HttpGet("fonts/{name}.woff2")]
    [AllowAnonymous]
    [Produces("font/woff2")]
    public IActionResult GetFont(string name)
    {
        if (name is not ("symbols" or "symbols-more"))
        {
            return NotFound();
        }

        Response.Headers.CacheControl = "public, max-age=86400";
        return ServeEmbedded($"Jellyfin.Plugin.JellyLive.Web.fonts.{name}.woff2", "font/woff2");
    }

    [HttpGet("vendor/hls.min.js")]
    [AllowAnonymous]
    [Produces("application/javascript")]
    public IActionResult GetVendorHls()
    {
        Response.Headers.CacheControl = "public, max-age=86400";
        return ServeEmbedded("Jellyfin.Plugin.JellyLive.Web.vendor.hls.min.js", "application/javascript; charset=utf-8");
    }

    [HttpGet("vendor/mpegts.min.js")]
    [AllowAnonymous]
    [Produces("application/javascript")]
    public IActionResult GetVendorMpegts()
    {
        Response.Headers.CacheControl = "public, max-age=86400";
        return ServeEmbedded("Jellyfin.Plugin.JellyLive.Web.vendor.mpegts.min.js", "application/javascript; charset=utf-8");
    }

    [HttpGet("bootstrap")]
    [Authorize]
    public async Task<IActionResult> GetBootstrap(CancellationToken cancellationToken)
    {
        var cfg = Plugin.Instance?.Configuration;
        var snapshot = await _categoryService.GetCategoriesAsync(forceRefresh: false, cancellationToken).ConfigureAwait(false);
        var epg = await _epgService.GetEpgAsync(forceRefresh: false, cancellationToken).ConfigureAwait(false);

        return Ok(new
        {
            version = typeof(JellyLiveController).Assembly.GetName().Version?.ToString() ?? "0.0.0.0",
            enabled = cfg?.Enabled ?? true,
            replaceDefaultLiveTvView = cfg?.ReplaceDefaultLiveTvView ?? true,
            defaultTab = cfg?.DefaultTab ?? "live",
            showVodTab = cfg?.ShowVodTab ?? true,
            vodLibraryMode = cfg?.VodLibraryMode ?? "iptv_only",
            customVodLibraries = cfg?.CustomVodLibraries ?? string.Empty,
            showEpgTab = cfg?.ShowEpgTab ?? true,
            hasFallbackEpg = epg.ProgramCount > 0,
            updatedAt = snapshot.UpdatedAt,
            channelCount = snapshot.ChannelCount,
            categories = snapshot.Categories,
            byNumber = snapshot.ByNumber,
            byName = snapshot.ByName
        });
    }

    [HttpGet("epg")]
    [Authorize]
    public async Task<IActionResult> GetFallbackEpg([FromQuery] string? names, CancellationToken cancellationToken)
    {
        var snapshot = await _epgService.GetEpgAsync(forceRefresh: false, cancellationToken).ConfigureAwait(false);
        if (snapshot.ProgramCount == 0)
        {
            return Ok(new { programsByKey = new Dictionary<string, object>(), programCount = 0 });
        }

        if (string.IsNullOrWhiteSpace(names))
        {
            return Ok(new
            {
                updatedAt = snapshot.UpdatedAt,
                feedCount = snapshot.FeedCount,
                programCount = snapshot.ProgramCount,
                channelCount = snapshot.MatchedChannelCount
            });
        }

        var requested = names
            .Split('|', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Distinct(StringComparer.OrdinalIgnoreCase);

        var result = new Dictionary<string, List<EpgProgramDto>>(StringComparer.OrdinalIgnoreCase);
        foreach (var raw in requested)
        {
            var key = XmltvEpgService.NormalizeChannelKey(raw);
            if (snapshot.ByNormalizedName.TryGetValue(key, out var list) && list.Count > 0)
            {
                result[raw] = list;
            }
        }

        return Ok(new
        {
            updatedAt = snapshot.UpdatedAt,
            programCount = snapshot.ProgramCount,
            programsByKey = result
        });
    }

    [HttpGet("status")]
    [Authorize]
    public async Task<IActionResult> GetStatus(CancellationToken cancellationToken)
    {
        var cats = await _categoryService.GetCategoriesAsync(forceRefresh: false, cancellationToken).ConfigureAwait(false);
        var epg = await _epgService.GetEpgAsync(forceRefresh: false, cancellationToken).ConfigureAwait(false);

        return Ok(new
        {
            version = typeof(Plugin).Assembly.GetName().Version?.ToString() ?? "0.4.0.0",
            channelCount = cats.ChannelCount,
            categoryCount = cats.Categories.Count,
            categoriesUpdatedAt = cats.UpdatedAt,
            epgFeedCount = epg.FeedCount,
            epgChannelCount = epg.MatchedChannelCount,
            epgProgramCount = epg.ProgramCount,
            epgUpdatedAt = epg.UpdatedAt
        });
    }

    [HttpPost("refresh-categories")]
    [Authorize]
    public async Task<IActionResult> RefreshCategories(CancellationToken cancellationToken)
    {
        var snapshot = await _categoryService.GetCategoriesAsync(forceRefresh: true, cancellationToken).ConfigureAwait(false);
        return Ok(new
        {
            updatedAt = snapshot.UpdatedAt,
            channelCount = snapshot.ChannelCount,
            categoryCount = snapshot.Categories.Count
        });
    }

    [HttpPost("refresh-epg")]
    [Authorize]
    public async Task<IActionResult> RefreshEpg(CancellationToken cancellationToken)
    {
        var snapshot = await _epgService.GetEpgAsync(forceRefresh: true, cancellationToken).ConfigureAwait(false);
        return Ok(new
        {
            updatedAt = snapshot.UpdatedAt,
            feedCount = snapshot.FeedCount,
            channelCount = snapshot.MatchedChannelCount,
            programCount = snapshot.ProgramCount
        });
    }

    private IActionResult ServeEmbedded(string resourceName, string contentType)
    {
        var stream = typeof(Plugin).Assembly.GetManifestResourceStream(resourceName);
        if (stream is null)
        {
            return NotFound();
        }

        // Keep the longer cache time of the vendor scripts
        if (string.IsNullOrEmpty(Response.Headers.CacheControl))
        {
            Response.Headers.CacheControl = "no-cache, must-revalidate";
        }
        return File(stream, contentType);
    }
}
