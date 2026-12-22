using JellyLive.Server;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddHttpClient();
builder.Services.AddSingleton<ServerConfigStore>();
builder.Services.AddSingleton<M3uSourceClient>();
builder.Services.AddSingleton<XtreamClient>();
builder.Services.AddSingleton<StalkerClient>();
builder.Services.AddSingleton<StreamProxyService>();

var app = builder.Build();
app.UseDefaultFiles();
app.UseStaticFiles();

var adminToken = Environment.GetEnvironmentVariable("JELLYLIVE_ADMIN_TOKEN");
bool IsAuthorizedAdmin(HttpRequest req)
{
    if (string.IsNullOrWhiteSpace(adminToken)) return true;
    var header = req.Headers["X-JellyLive-Token"].FirstOrDefault()
        ?? req.Headers.Authorization.FirstOrDefault()?.Replace("Bearer ", "", StringComparison.OrdinalIgnoreCase);
    return string.Equals(header, adminToken, StringComparison.Ordinal);
}

static string BaseUrl(HttpRequest req) => $"{req.Scheme}://{req.Host}";

static IReadOnlyList<SourceChannelDto> ApplyFilters(IReadOnlyList<SourceChannelDto> channels, IptvSourceConfig src, SourceViewConfig? view)
{
    var disCats = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    foreach (var c in src.DisabledCategoryIds ?? []) disCats.Add(c);
    foreach (var c in view?.DisabledCategoryIds ?? []) disCats.Add(c);

    var disItems = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    foreach (var i in src.DisabledItemIds ?? []) disItems.Add(i);
    foreach (var i in view?.DisabledItemIds ?? []) disItems.Add(i);

    return channels.Where(c =>
        !disCats.Contains($"live:{c.CategoryId}")
        && !disCats.Contains(c.CategoryId)
        && !disItems.Contains($"live:{c.Id}")
        && !disItems.Contains(c.Id)
        && SourceFilterHelper.IsChannelNameAllowed(c.Name, src.ExcludeChannelPatterns)).ToList();
}

async Task<IReadOnlyList<SourceChannelDto>> FetchChannelsAsync(
    IptvSourceConfig src,
    M3uSourceClient m3u,
    XtreamClient xt,
    StalkerClient st,
    CancellationToken ct)
{
    return src.Type switch
    {
        IptvSourceType.M3u => (await m3u.FetchCatalogAsync(src, ct).ConfigureAwait(false)).Channels,
        IptvSourceType.Xtream => await xt.GetLiveStreamsAsync(src, null, ct).ConfigureAwait(false),
        IptvSourceType.Stalker => await st.GetLiveChannelsAsync(src, ct).ConfigureAwait(false),
        _ => []
    };
}

// Health check
app.MapGet("/health", () => Results.Ok(new { status = "healthy", service = "JellyLive.Server", version = typeof(ServerConfigStore).Assembly.GetName().Version?.ToString() }));

// ── Plex / Emby HDHomeRun Emulation ──────────────────────────────────────────
app.MapGet("/discover.json", (HttpRequest req, ServerConfigStore store) =>
{
    var cfg = store.Current;
    var url = BaseUrl(req);
    return Results.Ok(new
    {
        FriendlyName = cfg.FriendlyName,
        Manufacturer = "JellyLive",
        ModelNumber = "HDTC-2US",
        FirmwareName = "jellylive_server",
        TunerCount = cfg.TunerCount,
        FirmwareVersion = "2.2.0",
        DeviceID = cfg.DeviceId,
        DeviceAuth = "jellylive",
        BaseURL = url,
        LineupURL = $"{url}/lineup.json"
    });
});

app.MapGet("/lineup_status.json", () => Results.Ok(new
{
    ScanInProgress = 0,
    ScanPossible = 1,
    Source = "Cable",
    SourceList = new[] { "Cable" }
}));

app.MapGet("/lineup.json", async (
    HttpRequest req,
    ServerConfigStore store,
    M3uSourceClient m3u,
    XtreamClient xt,
    StalkerClient st,
    CancellationToken ct) =>
{
    var baseUrl = BaseUrl(req);
    var lineup = new List<object>();
    var num = 1;
    foreach (var src in store.Current.Sources.Where(s => s.Enabled))
    {
        try
        {
            var raw = await FetchChannelsAsync(src, m3u, xt, st, ct).ConfigureAwait(false);
            foreach (var ch in ApplyFilters(raw, src, null))
            {
                lineup.Add(new
                {
                    GuideNumber = string.IsNullOrWhiteSpace(ch.Number) ? (num++).ToString(CultureInfo.InvariantCulture) : ch.Number,
                    GuideName = ch.Name,
                    URL = $"{baseUrl}/api/stream/{Uri.EscapeDataString(src.Id)}/live/{Uri.EscapeDataString(ch.Id)}"
                });
            }
        }
        catch
        {
            /* skip failing source so other tuners still work */
        }
    }
    return Results.Ok(lineup);
});

// ── Standard M3U Export (works in VLC, Kodi, Threadfin, Dispatcharr, etc.) ───
app.MapGet("/playlist.m3u", async (
    HttpRequest req,
    string? sourceId,
    ServerConfigStore store,
    M3uSourceClient m3u,
    XtreamClient xt,
    StalkerClient st,
    CancellationToken ct) =>
{
    var baseUrl = BaseUrl(req);
    var sb = new StringBuilder("#EXTM3U\n");
    var sources = store.Current.Sources.Where(s => s.Enabled && (string.IsNullOrWhiteSpace(sourceId) || string.Equals(s.Id, sourceId, StringComparison.OrdinalIgnoreCase)));
    foreach (var src in sources)
    {
        var raw = await FetchChannelsAsync(src, m3u, xt, st, ct).ConfigureAwait(false);
        foreach (var ch in ApplyFilters(raw, src, null))
        {
            sb.Append($"#EXTINF:-1 tvg-id=\"{ch.TvgId ?? ""}\" tvg-logo=\"{ch.LogoUrl ?? ""}\" group-title=\"{src.Name}\",{ch.Name}\n");
            sb.Append($"{baseUrl}/api/stream/{Uri.EscapeDataString(src.Id)}/live/{Uri.EscapeDataString(ch.Id)}\n");
        }
    }
    return Results.Text(sb.ToString(), "audio/x-mpegurl; charset=utf-8");
});

// ── Standalone Sources REST API ──────────────────────────────────────────────
app.MapGet("/api/sources", (ServerConfigStore store) =>
{
    var pub = store.Current.Sources.Select(s => new
    {
        s.Id,
        s.Name,
        Type = s.Type.ToString().ToLowerInvariant(),
        s.Enabled,
        SupportsVod = s.Type is IptvSourceType.Xtream or IptvSourceType.Stalker,
        SupportsSeries = s.Type is IptvSourceType.Xtream or IptvSourceType.Stalker
    });
    return Results.Ok(new { sources = pub });
});

app.MapPost("/api/sources/detect", (DetectRequest req) =>
{
    var res = SourceAutoDetector.Detect(req.Raw);
    return Results.Ok(new
    {
        type = (int)res.Type,
        typeName = res.Type.ToString(),
        url = res.NormalizedUrl,
        username = res.Username,
        password = res.Password,
        macAddress = res.MacAddress,
        reason = res.Reason
    });
});

app.MapPost("/api/sources/test", async (
    HttpRequest req,
    IptvSourceConfig input,
    M3uSourceClient m3u,
    XtreamClient xt,
    StalkerClient st,
    CancellationToken ct) =>
{
    if (!IsAuthorizedAdmin(req)) return Results.Unauthorized();
    input.Url = XtreamClient.NormalizeBaseUrl(input.Url);
    SourceTestResultDto res = input.Type switch
    {
        IptvSourceType.Xtream => await xt.TestAccountAsync(input, ct).ConfigureAwait(false),
        IptvSourceType.Stalker => await st.TestAccountAsync(input, ct).ConfigureAwait(false),
        _ => await m3u.TestAsync(input, ct).ConfigureAwait(false)
    };
    return Results.Ok(res);
});

app.MapPost("/api/sources", (HttpRequest req, IptvSourceConfig input, ServerConfigStore store) =>
{
    if (!IsAuthorizedAdmin(req)) return Results.Unauthorized();
    if (string.IsNullOrWhiteSpace(input.Name) || string.IsNullOrWhiteSpace(input.Url))
        return Results.BadRequest(new { error = "Name and URL are required." });

    input.Id = string.IsNullOrWhiteSpace(input.Id) ? Guid.NewGuid().ToString("N")[..12] : input.Id.Trim();
    input.Name = input.Name.Trim();
    input.Url = XtreamClient.NormalizeBaseUrl(input.Url);
    store.Save(cfg =>
    {
        cfg.Sources.RemoveAll(s => string.Equals(s.Id, input.Id, StringComparison.OrdinalIgnoreCase));
        cfg.Sources.Add(input);
    });
    return Results.Ok(new { ok = true, id = input.Id });
});

app.MapDelete("/api/sources/{sourceId}", (HttpRequest req, string sourceId, ServerConfigStore store) =>
{
    if (!IsAuthorizedAdmin(req)) return Results.Unauthorized();
    store.Save(cfg =>
    {
        cfg.Sources.RemoveAll(s => string.Equals(s.Id, sourceId, StringComparison.OrdinalIgnoreCase));
        cfg.SourceViews.RemoveAll(v => string.Equals(v.SourceId, sourceId, StringComparison.OrdinalIgnoreCase));
    });
    return Results.Ok(new { ok = true });
});

app.MapGet("/api/sources/{sourceId}/live/channels", async (
    string sourceId,
    ServerConfigStore store,
    M3uSourceClient m3u,
    XtreamClient xt,
    StalkerClient st,
    CancellationToken ct) =>
{
    var src = store.Current.Sources.FirstOrDefault(s => s.Enabled && string.Equals(s.Id, sourceId, StringComparison.OrdinalIgnoreCase));
    if (src is null) return Results.NotFound();
    var raw = await FetchChannelsAsync(src, m3u, xt, st, ct).ConfigureAwait(false);
    var safe = ApplyFilters(raw, src, null).Select(c => c with { StreamUrl = string.Empty }).ToList();
    return Results.Ok(new { count = safe.Count, channels = safe });
});

app.MapGet("/api/sources/{sourceId}/vod/items", async (
    string sourceId,
    ServerConfigStore store,
    XtreamClient xt,
    StalkerClient st,
    CancellationToken ct) =>
{
    var src = store.Current.Sources.FirstOrDefault(s => s.Enabled && string.Equals(s.Id, sourceId, StringComparison.OrdinalIgnoreCase));
    if (src is null) return Results.NotFound();
    IReadOnlyList<SourceVodItemDto> items = src.Type switch
    {
        IptvSourceType.Xtream => await xt.GetVodStreamsAsync(src, null, ct).ConfigureAwait(false),
        IptvSourceType.Stalker => await st.GetVodItemsAsync(src, "vod", null, ct).ConfigureAwait(false),
        _ => []
    };
    var disCats = new HashSet<string>(src.DisabledCategoryIds ?? [], StringComparer.OrdinalIgnoreCase);
    var disItems = new HashSet<string>(src.DisabledItemIds ?? [], StringComparer.OrdinalIgnoreCase);
    var safe = items
        .Where(i => !disCats.Contains($"vod:{i.CategoryId}") && !disCats.Contains(i.CategoryId) && !disItems.Contains($"vod:{i.Id}") && !disItems.Contains(i.Id))
        .Select(i => i with { StreamUrl = string.Empty }).ToList();
    return Results.Ok(new { count = safe.Count, items = safe });
});

app.MapGet("/api/sources/{sourceId}/series/items", async (
    string sourceId,
    ServerConfigStore store,
    XtreamClient xt,
    StalkerClient st,
    CancellationToken ct) =>
{
    var src = store.Current.Sources.FirstOrDefault(s => s.Enabled && string.Equals(s.Id, sourceId, StringComparison.OrdinalIgnoreCase));
    if (src is null) return Results.NotFound();
    IReadOnlyList<SourceVodItemDto> items = src.Type switch
    {
        IptvSourceType.Xtream => await xt.GetSeriesAsync(src, null, ct).ConfigureAwait(false),
        IptvSourceType.Stalker => await st.GetVodItemsAsync(src, "series", null, ct).ConfigureAwait(false),
        _ => []
    };
    var disCats = new HashSet<string>(src.DisabledCategoryIds ?? [], StringComparer.OrdinalIgnoreCase);
    var disItems = new HashSet<string>(src.DisabledItemIds ?? [], StringComparer.OrdinalIgnoreCase);
    var safe = items
        .Where(i => !disCats.Contains($"series:{i.CategoryId}") && !disCats.Contains(i.CategoryId) && !disItems.Contains($"series:{i.Id}") && !disItems.Contains(i.Id))
        .Select(i => i with { StreamUrl = string.Empty }).ToList();
    return Results.Ok(new { count = safe.Count, items = safe });
});

app.MapGet("/api/sources/{sourceId}/raw-categories", async (
    string sourceId,
    string? kind,
    ServerConfigStore store,
    M3uSourceClient m3u,
    XtreamClient xt,
    StalkerClient st,
    CancellationToken ct) =>
{
    var src = store.Current.Sources.FirstOrDefault(s => s.Enabled && string.Equals(s.Id, sourceId, StringComparison.OrdinalIgnoreCase));
    if (src is null) return Results.NotFound();
    var normKind = (kind ?? "live").Trim().ToLowerInvariant();
    IReadOnlyList<SourceCategoryDto> cats = src.Type switch
    {
        IptvSourceType.M3u => normKind == "live" ? (await m3u.FetchCatalogAsync(src, ct).ConfigureAwait(false)).Categories : [],
        IptvSourceType.Xtream => await xt.GetCategoriesAsync(src, normKind, ct).ConfigureAwait(false),
        IptvSourceType.Stalker => await st.GetCategoriesAsync(src, normKind, ct).ConfigureAwait(false),
        _ => []
    };
    return Results.Ok(new
    {
        kind = normKind,
        categories = cats,
        disabledCategoryIds = src.DisabledCategoryIds ?? [],
        disabledItemIds = src.DisabledItemIds ?? []
    });
});

app.MapGet("/api/sources/{sourceId}/raw-items", async (
    string sourceId,
    string? kind,
    string? categoryId,
    ServerConfigStore store,
    M3uSourceClient m3u,
    XtreamClient xt,
    StalkerClient st,
    CancellationToken ct) =>
{
    var src = store.Current.Sources.FirstOrDefault(s => s.Enabled && string.Equals(s.Id, sourceId, StringComparison.OrdinalIgnoreCase));
    if (src is null) return Results.NotFound();
    var normKind = (kind ?? "live").Trim().ToLowerInvariant();
    if (normKind == "live")
    {
        var chs = await FetchChannelsAsync(src, m3u, xt, st, ct).ConfigureAwait(false);
        var items = chs
            .Where(c => string.IsNullOrWhiteSpace(categoryId) || string.Equals(c.CategoryId, categoryId, StringComparison.OrdinalIgnoreCase))
            .Select(c => new { id = c.Id, name = c.Name, number = c.Number, categoryId = c.CategoryId })
            .ToList();
        return Results.Ok(new { count = items.Count, items });
    }
    IReadOnlyList<SourceVodItemDto> vlist = normKind == "series"
        ? (src.Type == IptvSourceType.Xtream ? await xt.GetSeriesAsync(src, categoryId, ct).ConfigureAwait(false) : [])
        : (src.Type == IptvSourceType.Xtream ? await xt.GetVodStreamsAsync(src, categoryId, ct).ConfigureAwait(false) : []);
    var vitems = vlist.Select(i => new { id = i.Id, name = i.Name, categoryId = i.CategoryId }).ToList();
    return Results.Ok(new { count = vitems.Count, items = vitems });
});

app.MapPut("/api/sources/{sourceId}/filters", (
    HttpRequest req,
    string sourceId,
    FilterUpdateRequest body,
    ServerConfigStore store) =>
{
    if (!IsAuthorizedAdmin(req)) return Results.Unauthorized();
    var found = false;
    store.Save(cfg =>
    {
        var src = cfg.Sources.FirstOrDefault(s => string.Equals(s.Id, sourceId, StringComparison.OrdinalIgnoreCase));
        if (src is null) return;
        found = true;
        src.DisabledCategoryIds = (body.DisabledCategoryIds ?? []).Where(x => !string.IsNullOrWhiteSpace(x)).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        src.DisabledItemIds = (body.DisabledItemIds ?? []).Where(x => !string.IsNullOrWhiteSpace(x)).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
    });
    return found ? Results.Ok(new { ok = true }) : Results.NotFound();
});

app.MapGet("/api/sources/{sourceId}/series/{seriesId}", async (
    string sourceId,
    string seriesId,
    ServerConfigStore store,
    XtreamClient xt,
    CancellationToken ct) =>
{
    var src = store.Current.Sources.FirstOrDefault(s => s.Enabled && string.Equals(s.Id, sourceId, StringComparison.OrdinalIgnoreCase));
    if (src is null) return Results.NotFound();
    if (src.Type != IptvSourceType.Xtream) return Results.BadRequest(new { error = "Episode browsing is supported for Xtream sources." });
    var info = await xt.GetSeriesInfoAsync(src, seriesId, ct).ConfigureAwait(false);
    if (info is null) return Results.NotFound();
    var safeSeasons = info.Seasons.Select(se => se with
    {
        Episodes = se.Episodes.Select(ep => ep with { StreamUrl = string.Empty }).ToList()
    }).ToList();
    return Results.Ok(info with { Seasons = safeSeasons });
});

app.MapMethods("/api/stream/{sourceId}/{kind}/{itemId}", ["GET", "HEAD"], async (
    HttpContext ctx,
    string sourceId,
    string kind,
    string itemId,
    string? ext,
    string? audio,
    double? start,
    ServerConfigStore store,
    M3uSourceClient m3u,
    XtreamClient xt,
    StalkerClient st,
    StreamProxyService proxy,
    CancellationToken ct) =>
{
    var src = store.Current.Sources.FirstOrDefault(s => s.Enabled && string.Equals(s.Id, sourceId, StringComparison.OrdinalIgnoreCase));
    if (src is null) { ctx.Response.StatusCode = 404; return; }

    var normKind = kind.Trim().ToLowerInvariant();
    string? targetUrl = null;
    if (normKind == "live")
    {
        if (src.Type == IptvSourceType.Xtream)
            targetUrl = XtreamClient.BuildLiveStreamUrl(src, itemId, string.IsNullOrWhiteSpace(ext) ? "m3u8" : ext.TrimStart('.'));
        else
        {
            var raw = await FetchChannelsAsync(src, m3u, xt, st, ct).ConfigureAwait(false);
            var urlOrCmd = raw.FirstOrDefault(c => string.Equals(c.Id, itemId, StringComparison.OrdinalIgnoreCase))?.StreamUrl;
            targetUrl = src.Type == IptvSourceType.Stalker && !string.IsNullOrWhiteSpace(urlOrCmd)
                ? await st.CreateLinkAsync(src, "live", urlOrCmd, ct).ConfigureAwait(false)
                : urlOrCmd;
        }
    }
    else if (normKind is "vod" or "movie" && src.Type == IptvSourceType.Xtream)
    {
        targetUrl = XtreamClient.BuildVodStreamUrl(src, itemId, string.IsNullOrWhiteSpace(ext) ? "mp4" : ext.TrimStart('.'));
    }
    else if (normKind is "series" or "episode" && src.Type == IptvSourceType.Xtream)
    {
        targetUrl = XtreamClient.BuildEpisodeStreamUrl(src, itemId, string.IsNullOrWhiteSpace(ext) ? "mp4" : ext.TrimStart('.'));
    }

    if (string.IsNullOrWhiteSpace(targetUrl)) { ctx.Response.StatusCode = 404; return; }
    if (string.Equals(audio, "aac", StringComparison.OrdinalIgnoreCase) && normKind is "vod" or "movie" or "series" or "episode")
    {
        await proxy.ProxyAudioTranscodeAsync(ctx, targetUrl, start ?? 0, ct).ConfigureAwait(false);
        return;
    }
    await proxy.ProxyAsync(ctx, targetUrl, ct).ConfigureAwait(false);
});

app.MapMethods("/api/stream/seg/{token}", ["GET", "HEAD"], async (HttpContext ctx, string token, StreamProxyService proxy, CancellationToken ct) =>
{
    if (!proxy.TryResolveToken(token, out var url)) { ctx.Response.StatusCode = 404; return; }
    await proxy.ProxyAsync(ctx, url, ct).ConfigureAwait(false);
});

// StreamProxyService rewrites HLS segments to /JellyLive/stream/seg/{token}
app.MapMethods("/JellyLive/stream/seg/{token}", ["GET", "HEAD"], async (HttpContext ctx, string token, StreamProxyService proxy, CancellationToken ct) =>
{
    if (!proxy.TryResolveToken(token, out var url)) { ctx.Response.StatusCode = 404; return; }
    await proxy.ProxyAsync(ctx, url, ct).ConfigureAwait(false);
});

app.Run();

sealed record DetectRequest(string? Raw);
sealed record FilterUpdateRequest(List<string>? DisabledCategoryIds, List<string>? DisabledItemIds);
