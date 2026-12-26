using JellyLive.Server;

var builder = WebApplication.CreateBuilder(args);
var corsOrigins = Environment.GetEnvironmentVariable("JELLYLIVE_CORS_ORIGINS");
builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
    {
        if (string.IsNullOrWhiteSpace(corsOrigins) || corsOrigins.Trim() == "*")
        {
            policy.AllowAnyOrigin().AllowAnyHeader().AllowAnyMethod()
                .WithExposedHeaders("X-JellyLive-Format");
        }
        else
        {
            var origins = corsOrigins.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
            policy.WithOrigins(origins).AllowAnyHeader().AllowAnyMethod()
                .WithExposedHeaders("X-JellyLive-Format");
        }
    });
});
builder.Services.AddHttpClient();
builder.Services.AddSingleton<ServerConfigStore>();
builder.Services.AddSingleton<JellyLiveDb>();
builder.Services.AddSingleton<M3uSourceClient>();
builder.Services.AddSingleton<XtreamClient>();
builder.Services.AddSingleton<StalkerClient>();
builder.Services.AddSingleton<StreamProxyService>();

var app = builder.Build();
var db = app.Services.GetRequiredService<JellyLiveDb>();
db.EnsureSeedAdminFromEnv();
app.UseCors();
app.UseDefaultFiles();
app.UseStaticFiles();

var adminToken = Environment.GetEnvironmentVariable("JELLYLIVE_ADMIN_TOKEN");

bool IsAuthEnabled() => !string.IsNullOrWhiteSpace(adminToken) || db.HasAnyUsers();

static string? ExtractToken(HttpRequest req)
{
    var header = req.Headers["X-JellyLive-Token"].FirstOrDefault();
    if (!string.IsNullOrWhiteSpace(header)) return header.Trim();

    var auth = req.Headers.Authorization.FirstOrDefault();
    if (!string.IsNullOrWhiteSpace(auth) && auth.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
        return auth["Bearer ".Length..].Trim();

    var q = req.Query["token"].FirstOrDefault();
    if (!string.IsNullOrWhiteSpace(q)) return q.Trim();

    return null;
}

AuthPrincipal? GetPrincipal(HttpRequest req)
{
    var token = ExtractToken(req);
    if (string.IsNullOrWhiteSpace(token)) return null;

    if (!string.IsNullOrWhiteSpace(adminToken))
    {
        var a = Encoding.UTF8.GetBytes(adminToken);
        var b = Encoding.UTF8.GetBytes(token);
        if (a.Length == b.Length && CryptographicOperations.FixedTimeEquals(a, b))
            return new AuthPrincipal("env-admin", "admin", UserRoles.Admin, IsEnvToken: true);
    }

    return db.ResolveSession(token);
}

bool TryAuthorizeUser(HttpRequest req, out AuthPrincipal? principal)
{
    principal = GetPrincipal(req);
    if (principal is not null) return true;
    return !IsAuthEnabled();
}

bool TryAuthorizeRole(HttpRequest req, Func<string, bool> roleCheck, out AuthPrincipal? principal, out bool isForbidden)
{
    isForbidden = false;
    principal = GetPrincipal(req);
    if (principal is not null)
    {
        if (roleCheck(principal.Role)) return true;
        isForbidden = true;
        return false;
    }
    return !IsAuthEnabled();
}

bool IsAuthorizedAdmin(HttpRequest req) =>
    TryAuthorizeRole(req, UserRoles.CanManageSources, out _, out _);

bool IsAuthorizedFilterManager(HttpRequest req, out bool isForbidden) =>
    TryAuthorizeRole(req, UserRoles.CanManageFilters, out _, out isForbidden);

bool IsSourceAllowedForUser(IptvSourceConfig src, AuthPrincipal? principal, out SourceViewConfig? userView)
{
    userView = null;
    if (principal is null || principal.Role is UserRoles.Admin or UserRoles.Manager) return true;

    var access = db.GetUserSourceAccess(principal.UserId);
    if (access.Count == 0) return true;

    var match = access.FirstOrDefault(a => string.Equals(a.SourceId, src.Id, StringComparison.OrdinalIgnoreCase));
    if (match is null) return false;

    userView = new SourceViewConfig
    {
        SourceId = match.SourceId,
        DisabledCategoryIds = match.DisabledCategoryIds,
        DisabledItemIds = match.DisabledItemIds
    };
    return true;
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

// Health & Backend API Info (for frontend feature detection across web, mobile & TV clients)
app.MapGet("/health", () => Results.Ok(new { status = "healthy", service = "JellyLive.Server", version = typeof(ServerConfigStore).Assembly.GetName().Version?.ToString() }));

app.MapGet("/api/info", () => Results.Ok(new
{
    service = "JellyLive.Server",
    apiVersion = "1.0",
    version = typeof(ServerConfigStore).Assembly.GetName().Version?.ToString(),
    capabilities = new
    {
        live = true,
        vod = true,
        series = true,
        stalkerSeries = true,
        diagnostics = true,
        duration = true,
        autoRemux = true,
        audioTranscode = true,
        hdHomeRun = true,
        m3uExport = true,
        auth = true,
        multiUser = true,
        roles = UserRoles.All
    }
}));

// ── Authentication & Multi-User RBAC (SQLite) ────────────────────────────────
app.MapGet("/api/auth/status", () =>
{
    var userCount = db.CountUsers();
    var hasEnvToken = !string.IsNullOrWhiteSpace(adminToken);
    return Results.Ok(new
    {
        initialized = userCount > 0 || hasEnvToken,
        authRequired = userCount > 0 || hasEnvToken,
        allowBootstrap = userCount == 0,
        userCount,
        roles = UserRoles.All
    });
});

app.MapPost("/api/auth/setup", (AuthSetupRequest req) =>
{
    if (db.HasAnyUsers())
        return Results.Conflict(new { error = "Server is already initialized. Sign in instead." });

    var username = (req.Username ?? string.Empty).Trim();
    var password = req.Password ?? string.Empty;
    if (username.Length < 2 || username.Length > 64)
        return Results.BadRequest(new { error = "Username must be 2–64 characters." });
    if (password.Length < 8)
        return Results.BadRequest(new { error = "Password must be at least 8 characters." });

    try
    {
        var user = db.CreateUser(username, password, UserRoles.Admin);
        var session = db.CreateSession(user, req.DeviceName);
        return Results.Ok(session);
    }
    catch (Exception ex) when (ex.Message.Contains("UNIQUE", StringComparison.OrdinalIgnoreCase))
    {
        return Results.Conflict(new { error = "Username already exists." });
    }
});

app.MapPost("/api/auth/login", (AuthLoginRequest req) =>
{
    var user = db.VerifyCredentials(req.Username ?? string.Empty, req.Password ?? string.Empty);
    if (user is null)
        return Results.Json(new { error = "Invalid username or password." }, statusCode: 401);

    var session = db.CreateSession(user, req.DeviceName);
    return Results.Ok(session);
});

app.MapPost("/api/auth/logout", (HttpRequest req) =>
{
    var token = ExtractToken(req);
    if (!string.IsNullOrWhiteSpace(token))
        db.RevokeSession(token);
    return Results.Ok(new { ok = true });
});

app.MapGet("/api/auth/me", (HttpRequest req) =>
{
    var principal = GetPrincipal(req);
    if (principal is null)
        return Results.Unauthorized();

    var assigned = principal.IsEnvToken
        ? []
        : db.GetUserSourceAccess(principal.UserId);
    return Results.Ok(new
    {
        user = new
        {
            id = principal.UserId,
            username = principal.Username,
            role = principal.Role,
            isEnvToken = principal.IsEnvToken
        },
        assignedSources = assigned
    });
});

app.MapPut("/api/auth/password", (HttpRequest req, ChangePasswordRequest body) =>
{
    var principal = GetPrincipal(req);
    if (principal is null) return Results.Unauthorized();
    if (principal.IsEnvToken) return Results.BadRequest(new { error = "Env-token admin password cannot be changed here." });

    var next = body.NewPassword ?? string.Empty;
    if (next.Length < 8)
        return Results.BadRequest(new { error = "New password must be at least 8 characters." });

    var ok = db.ChangePassword(principal.UserId, body.CurrentPassword ?? string.Empty, next);
    return ok ? Results.Ok(new { ok = true }) : Results.Json(new { error = "Current password is incorrect." }, statusCode: 403);
});

app.MapGet("/api/roles", (HttpRequest req) =>
{
    if (!TryAuthorizeUser(req, out _)) return Results.Unauthorized();
    return Results.Ok(new { roles = db.ListRoles() });
});

app.MapGet("/api/users", (HttpRequest req) =>
{
    if (!TryAuthorizeRole(req, UserRoles.CanManageUsers, out _, out var forbidden))
        return forbidden ? Results.Json(new { error = "Forbidden." }, statusCode: StatusCodes.Status403Forbidden) : Results.Unauthorized();
    return Results.Ok(new { users = db.ListUsers(), roles = db.ListRoles() });
});

app.MapPost("/api/users", (HttpRequest req, CreateUserRequest body) =>
{
    if (!TryAuthorizeRole(req, UserRoles.CanManageUsers, out _, out var forbidden))
        return forbidden ? Results.Json(new { error = "Forbidden." }, statusCode: StatusCodes.Status403Forbidden) : Results.Unauthorized();

    var username = (body.Username ?? string.Empty).Trim();
    var password = body.Password ?? string.Empty;
    if (username.Length < 2 || username.Length > 64)
        return Results.BadRequest(new { error = "Username must be 2–64 characters." });
    if (password.Length < 8)
        return Results.BadRequest(new { error = "Password must be at least 8 characters." });
    if (!UserRoles.IsValid(body.Role))
        return Results.BadRequest(new { error = $"Role must be one of: {string.Join(", ", UserRoles.All)}." });

    try
    {
        var created = db.CreateUser(username, password, body.Role!);
        return Results.Ok(new { ok = true, user = created });
    }
    catch (Exception ex) when (ex.Message.Contains("UNIQUE", StringComparison.OrdinalIgnoreCase))
    {
        return Results.Conflict(new { error = "Username already exists." });
    }
});

app.MapPut("/api/users/{userId}", (HttpRequest req, string userId, UpdateUserRequest body) =>
{
    if (!TryAuthorizeRole(req, UserRoles.CanManageUsers, out _, out var forbidden))
        return forbidden ? Results.Json(new { error = "Forbidden." }, statusCode: StatusCodes.Status403Forbidden) : Results.Unauthorized();

    if (body.Role is not null && !UserRoles.IsValid(body.Role))
        return Results.BadRequest(new { error = $"Role must be one of: {string.Join(", ", UserRoles.All)}." });
    if (body.Password is not null && body.Password.Length < 8)
        return Results.BadRequest(new { error = "Password must be at least 8 characters." });

    try
    {
        var updated = db.UpdateUser(userId, body.Role, body.IsActive, body.Password);
        return updated ? Results.Ok(new { ok = true, user = db.GetUserById(userId) }) : Results.NotFound();
    }
    catch (InvalidOperationException ex)
    {
        return Results.BadRequest(new { error = ex.Message });
    }
});

app.MapDelete("/api/users/{userId}", (HttpRequest req, string userId) =>
{
    if (!TryAuthorizeRole(req, UserRoles.CanManageUsers, out _, out var forbidden))
        return forbidden ? Results.Json(new { error = "Forbidden." }, statusCode: StatusCodes.Status403Forbidden) : Results.Unauthorized();

    try
    {
        var deleted = db.DeleteUser(userId);
        return deleted ? Results.Ok(new { ok = true }) : Results.NotFound();
    }
    catch (InvalidOperationException ex)
    {
        return Results.BadRequest(new { error = ex.Message });
    }
});

app.MapGet("/api/users/{userId}/sources", (HttpRequest req, string userId) =>
{
    if (!TryAuthorizeRole(req, UserRoles.CanManageUsers, out _, out var forbidden))
        return forbidden ? Results.Json(new { error = "Forbidden." }, statusCode: StatusCodes.Status403Forbidden) : Results.Unauthorized();

    if (db.GetUserById(userId) is null) return Results.NotFound();
    return Results.Ok(new { sources = db.GetUserSourceAccess(userId) });
});

app.MapPut("/api/users/{userId}/sources", (HttpRequest req, string userId, SetUserSourcesRequest body) =>
{
    if (!TryAuthorizeRole(req, UserRoles.CanManageUsers, out _, out var forbidden))
        return forbidden ? Results.Json(new { error = "Forbidden." }, statusCode: StatusCodes.Status403Forbidden) : Results.Unauthorized();

    if (db.GetUserById(userId) is null) return Results.NotFound();
    db.SetUserSourceAccess(userId, body.Sources ?? []);
    return Results.Ok(new { ok = true, sources = db.GetUserSourceAccess(userId) });
});

app.MapGet("/api/user/state", (HttpRequest req) =>
{
    var principal = GetPrincipal(req);
    if (principal is null) return Results.Unauthorized();
    if (principal.IsEnvToken) return Results.Ok(new UserStateDto([], [], new Dictionary<string, JsonElement>()));
    return Results.Ok(db.GetUserState(principal.UserId));
});

app.MapPut("/api/user/state", (HttpRequest req, UserStateDto body) =>
{
    var principal = GetPrincipal(req);
    if (principal is null) return Results.Unauthorized();
    if (!principal.IsEnvToken)
        db.SaveUserState(principal.UserId, body);
    return Results.Ok(new { ok = true });
});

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
        FirmwareVersion = typeof(ServerConfigStore).Assembly.GetName().Version?.ToString(3) ?? "2.5.2",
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
app.MapGet("/api/sources", (HttpRequest req, ServerConfigStore store) =>
{
    if (!TryAuthorizeUser(req, out var principal)) return Results.Unauthorized();
    var pub = store.Current.Sources
        .Where(s => IsSourceAllowedForUser(s, principal, out _))
        .Select(s => new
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

app.MapGet("/api/sources/{sourceId}", (HttpRequest req, string sourceId, ServerConfigStore store) =>
{
    if (!TryAuthorizeRole(req, UserRoles.CanManageSources, out _, out var forbidden))
        return forbidden ? Results.Json(new { error = "Forbidden." }, statusCode: StatusCodes.Status403Forbidden) : Results.Unauthorized();
    var src = store.Current.Sources.FirstOrDefault(s => string.Equals(s.Id, sourceId, StringComparison.OrdinalIgnoreCase));
    return src is null ? Results.NotFound() : Results.Ok(src);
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
    if (!TryAuthorizeRole(req, UserRoles.CanManageSources, out _, out var forbidden))
        return forbidden ? Results.Json(new { error = "Forbidden." }, statusCode: StatusCodes.Status403Forbidden) : Results.Unauthorized();
    store.Save(cfg =>
    {
        cfg.Sources.RemoveAll(s => string.Equals(s.Id, sourceId, StringComparison.OrdinalIgnoreCase));
        cfg.SourceViews.RemoveAll(v => string.Equals(v.SourceId, sourceId, StringComparison.OrdinalIgnoreCase));
    });
    db.DeleteSourceAccessBySourceId(sourceId);
    return Results.Ok(new { ok = true });
});

async Task<Dictionary<string, string>> BuildCategoryMapAsync(
    IptvSourceConfig src,
    string kind,
    M3uSourceClient m3u,
    XtreamClient xt,
    StalkerClient st,
    CancellationToken ct)
{
    var map = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
    try
    {
        IReadOnlyList<SourceCategoryDto> cats = src.Type switch
        {
            IptvSourceType.M3u => kind == "live" ? (await m3u.FetchCatalogAsync(src, ct).ConfigureAwait(false)).Categories : [],
            IptvSourceType.Xtream => await xt.GetCategoriesAsync(src, kind, ct).ConfigureAwait(false),
            IptvSourceType.Stalker => await st.GetCategoriesAsync(src, kind, ct).ConfigureAwait(false),
            _ => []
        };
        foreach (var cat in cats)
        {
            if (!string.IsNullOrWhiteSpace(cat.Id) && !string.IsNullOrWhiteSpace(cat.Name))
                map[cat.Id] = cat.Name;
        }
    }
    catch { /* keep raw ids if category lookup fails */ }
    return map;
}

app.MapGet("/api/sources/{sourceId}/live/channels", async (
    HttpRequest req,
    string sourceId,
    ServerConfigStore store,
    M3uSourceClient m3u,
    XtreamClient xt,
    StalkerClient st,
    CancellationToken ct) =>
{
    if (!TryAuthorizeUser(req, out var principal)) return Results.Unauthorized();
    var src = store.Current.Sources.FirstOrDefault(s => s.Enabled && string.Equals(s.Id, sourceId, StringComparison.OrdinalIgnoreCase));
    if (src is null) return Results.NotFound();
    if (!IsSourceAllowedForUser(src, principal, out var userView)) return Results.Json(new { error = "Forbidden." }, statusCode: StatusCodes.Status403Forbidden);
    var raw = await FetchChannelsAsync(src, m3u, xt, st, ct).ConfigureAwait(false);
    var catMap = await BuildCategoryMapAsync(src, "live", m3u, xt, st, ct).ConfigureAwait(false);
    var safe = ApplyFilters(raw, src, userView).Select(c => new
    {
        c.Id,
        c.Name,
        c.Number,
        c.CategoryId,
        CategoryName = catMap.TryGetValue(c.CategoryId, out var mapped) ? mapped : c.CategoryId,
        c.LogoUrl,
        c.TvgId,
        StreamUrl = string.Empty,
    }).ToList();
    return Results.Ok(new { count = safe.Count, channels = safe });
});

app.MapGet("/api/sources/{sourceId}/vod/items", async (
    HttpRequest req,
    string sourceId,
    ServerConfigStore store,
    M3uSourceClient m3u,
    XtreamClient xt,
    StalkerClient st,
    CancellationToken ct) =>
{
    if (!TryAuthorizeUser(req, out var principal)) return Results.Unauthorized();
    var src = store.Current.Sources.FirstOrDefault(s => s.Enabled && string.Equals(s.Id, sourceId, StringComparison.OrdinalIgnoreCase));
    if (src is null) return Results.NotFound();
    if (!IsSourceAllowedForUser(src, principal, out var userView)) return Results.Json(new { error = "Forbidden." }, statusCode: StatusCodes.Status403Forbidden);
    IReadOnlyList<SourceVodItemDto> items = src.Type switch
    {
        IptvSourceType.Xtream => await xt.GetVodStreamsAsync(src, null, ct).ConfigureAwait(false),
        IptvSourceType.Stalker => await st.GetVodItemsAsync(src, "vod", null, ct).ConfigureAwait(false),
        _ => []
    };
    var catMap = await BuildCategoryMapAsync(src, "vod", m3u, xt, st, ct).ConfigureAwait(false);
    var disCats = new HashSet<string>(src.DisabledCategoryIds ?? [], StringComparer.OrdinalIgnoreCase);
    foreach (var c in userView?.DisabledCategoryIds ?? []) disCats.Add(c);
    var disItems = new HashSet<string>(src.DisabledItemIds ?? [], StringComparer.OrdinalIgnoreCase);
    foreach (var i in userView?.DisabledItemIds ?? []) disItems.Add(i);
    var safe = items
        .Where(i => !disCats.Contains($"vod:{i.CategoryId}") && !disCats.Contains(i.CategoryId) && !disItems.Contains($"vod:{i.Id}") && !disItems.Contains(i.Id))
        .Select(i => new
        {
            i.Id,
            i.Name,
            i.CategoryId,
            CategoryName = catMap.TryGetValue(i.CategoryId, out var mapped) ? mapped : i.CategoryId,
            i.PosterUrl,
            i.Year,
            i.Rating,
            i.Plot,
            i.Duration,
            i.ContainerExtension,
            StreamUrl = string.Empty,
        }).ToList();
    return Results.Ok(new { count = safe.Count, items = safe });
});

app.MapGet("/api/sources/{sourceId}/series/items", async (
    HttpRequest req,
    string sourceId,
    ServerConfigStore store,
    M3uSourceClient m3u,
    XtreamClient xt,
    StalkerClient st,
    CancellationToken ct) =>
{
    if (!TryAuthorizeUser(req, out var principal)) return Results.Unauthorized();
    var src = store.Current.Sources.FirstOrDefault(s => s.Enabled && string.Equals(s.Id, sourceId, StringComparison.OrdinalIgnoreCase));
    if (src is null) return Results.NotFound();
    if (!IsSourceAllowedForUser(src, principal, out var userView)) return Results.Json(new { error = "Forbidden." }, statusCode: StatusCodes.Status403Forbidden);
    IReadOnlyList<SourceVodItemDto> items = src.Type switch
    {
        IptvSourceType.Xtream => await xt.GetSeriesAsync(src, null, ct).ConfigureAwait(false),
        IptvSourceType.Stalker => await st.GetVodItemsAsync(src, "series", null, ct).ConfigureAwait(false),
        _ => []
    };
    var catMap = await BuildCategoryMapAsync(src, "series", m3u, xt, st, ct).ConfigureAwait(false);
    var disCats = new HashSet<string>(src.DisabledCategoryIds ?? [], StringComparer.OrdinalIgnoreCase);
    foreach (var c in userView?.DisabledCategoryIds ?? []) disCats.Add(c);
    var disItems = new HashSet<string>(src.DisabledItemIds ?? [], StringComparer.OrdinalIgnoreCase);
    foreach (var i in userView?.DisabledItemIds ?? []) disItems.Add(i);
    var safe = items
        .Where(i => !disCats.Contains($"series:{i.CategoryId}") && !disCats.Contains(i.CategoryId) && !disItems.Contains($"series:{i.Id}") && !disItems.Contains(i.Id))
        .Select(i => new
        {
            i.Id,
            i.Name,
            i.CategoryId,
            CategoryName = catMap.TryGetValue(i.CategoryId, out var mapped) ? mapped : i.CategoryId,
            i.PosterUrl,
            i.Year,
            i.Rating,
            i.Plot,
            i.Duration,
            i.ContainerExtension,
            StreamUrl = string.Empty,
        }).ToList();
    return Results.Ok(new { count = safe.Count, items = safe });
});

app.MapGet("/api/sources/{sourceId}/raw-categories", async (
    HttpRequest req,
    string sourceId,
    string? kind,
    ServerConfigStore store,
    M3uSourceClient m3u,
    XtreamClient xt,
    StalkerClient st,
    CancellationToken ct) =>
{
    if (!IsAuthorizedFilterManager(req, out var forbidden))
        return forbidden ? Results.Json(new { error = "Forbidden." }, statusCode: StatusCodes.Status403Forbidden) : Results.Unauthorized();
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
        disabledItemIds = src.DisabledItemIds ?? [],
        hasPin = !string.IsNullOrEmpty(store.Current.FilterPinHash)
    });
});

app.MapGet("/api/sources/{sourceId}/raw-items", async (
    HttpRequest req,
    string sourceId,
    string? kind,
    string? categoryId,
    ServerConfigStore store,
    M3uSourceClient m3u,
    XtreamClient xt,
    StalkerClient st,
    CancellationToken ct) =>
{
    if (!IsAuthorizedFilterManager(req, out var forbidden))
        return forbidden ? Results.Json(new { error = "Forbidden." }, statusCode: StatusCodes.Status403Forbidden) : Results.Unauthorized();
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
        ? src.Type switch
        {
            IptvSourceType.Xtream => await xt.GetSeriesAsync(src, categoryId, ct).ConfigureAwait(false),
            IptvSourceType.Stalker => await st.GetVodItemsAsync(src, "series", categoryId, ct).ConfigureAwait(false),
            _ => []
        }
        : src.Type switch
        {
            IptvSourceType.Xtream => await xt.GetVodStreamsAsync(src, categoryId, ct).ConfigureAwait(false),
            IptvSourceType.Stalker => await st.GetVodItemsAsync(src, "vod", categoryId, ct).ConfigureAwait(false),
            _ => []
        };
    var vitems = vlist.Select(i => new { id = i.Id, name = i.Name, categoryId = i.CategoryId }).ToList();
    return Results.Ok(new { count = vitems.Count, items = vitems });
});

app.MapPut("/api/sources/{sourceId}/filters", (
    HttpRequest req,
    string sourceId,
    FilterUpdateRequest body,
    ServerConfigStore store) =>
{
    if (!IsAuthorizedFilterManager(req, out var forbidden))
        return forbidden ? Results.Json(new { error = "Forbidden." }, statusCode: StatusCodes.Status403Forbidden) : Results.Unauthorized();
    var pinHash = store.Current.FilterPinHash;
    if (!string.IsNullOrEmpty(pinHash) && !VerifyFilterPin(pinHash, body.Pin))
        return Results.Json(new { error = "Filter PIN required or incorrect." }, statusCode: 403);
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

app.MapPost("/api/sources/filters/pin", (HttpRequest req, FilterPinRequest body, ServerConfigStore store) =>
{
    if (!IsAuthorizedAdmin(req)) return Results.Unauthorized();
    var existing = store.Current.FilterPinHash;
    if (!string.IsNullOrEmpty(existing) && !VerifyFilterPin(existing, body.CurrentPin))
        return Results.Json(new { error = "Current PIN is incorrect." }, statusCode: 403);

    var trimmed = (body.Pin ?? string.Empty).Trim();
    if (trimmed.Length == 0)
    {
        store.Save(cfg => cfg.FilterPinHash = null);
        return Results.Ok(new { hasPin = false });
    }
    if (trimmed.Length < 4 || trimmed.Length > 12 || !trimmed.All(char.IsAsciiDigit))
        return Results.BadRequest(new { error = "PIN must be 4-12 digits." });

    var nextHash = HashFilterPin(trimmed);
    store.Save(cfg => cfg.FilterPinHash = nextHash);
    return Results.Ok(new { hasPin = true });
});

app.MapPost("/api/sources/filters/pin/verify", (FilterPinVerifyRequest body, ServerConfigStore store) =>
{
    var existing = store.Current.FilterPinHash;
    if (string.IsNullOrEmpty(existing) || VerifyFilterPin(existing, body.Pin))
        return Results.Ok(new { ok = true, hasPin = !string.IsNullOrEmpty(existing) });
    return Results.Json(new { error = "Incorrect PIN." }, statusCode: 403);
});

static string HashFilterPin(string pin)
{
    var bytes = System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes("jellylive-pin:" + pin));
    return Convert.ToHexString(bytes);
}

static bool VerifyFilterPin(string storedHash, string? candidate)
{
    if (string.IsNullOrWhiteSpace(candidate)) return false;
    var a = System.Text.Encoding.UTF8.GetBytes(storedHash);
    var b = System.Text.Encoding.UTF8.GetBytes(HashFilterPin(candidate.Trim()));
    return a.Length == b.Length && System.Security.Cryptography.CryptographicOperations.FixedTimeEquals(a, b);
}

app.MapGet("/api/sources/{sourceId}/epg/{channelId}", async (
    HttpRequest req,
    string sourceId,
    string channelId,
    int? limit,
    ServerConfigStore store,
    XtreamClient xt,
    CancellationToken ct) =>
{
    if (!TryAuthorizeUser(req, out var principal)) return Results.Unauthorized();
    var src = store.Current.Sources.FirstOrDefault(s => s.Enabled && string.Equals(s.Id, sourceId, StringComparison.OrdinalIgnoreCase));
    if (src is null) return Results.NotFound();
    if (!IsSourceAllowedForUser(src, principal, out _)) return Results.Json(new { error = "Forbidden." }, statusCode: StatusCodes.Status403Forbidden);
    var take = Math.Clamp(limit ?? 12, 1, 50);
    IReadOnlyList<SourceEpgEntryDto> entries = src.Type switch
    {
        IptvSourceType.Xtream => await xt.GetShortEpgAsync(src, channelId, take, ct).ConfigureAwait(false),
        _ => []
    };
    return Results.Ok(new { count = entries.Count, entries });
});

app.MapGet("/api/sources/{sourceId}/series/{seriesId}", async (
    HttpRequest req,
    string sourceId,
    string seriesId,
    ServerConfigStore store,
    XtreamClient xt,
    StalkerClient st,
    CancellationToken ct) =>
{
    if (!TryAuthorizeUser(req, out var principal)) return Results.Unauthorized();
    var src = store.Current.Sources.FirstOrDefault(s => s.Enabled && string.Equals(s.Id, sourceId, StringComparison.OrdinalIgnoreCase));
    if (src is null) return Results.NotFound();
    if (!IsSourceAllowedForUser(src, principal, out _)) return Results.Json(new { error = "Forbidden." }, statusCode: StatusCodes.Status403Forbidden);
    SourceSeriesInfoDto? info = src.Type switch
    {
        IptvSourceType.Xtream => await xt.GetSeriesInfoAsync(src, seriesId, ct).ConfigureAwait(false),
        IptvSourceType.Stalker => await st.GetSeriesInfoAsync(src, seriesId, ct).ConfigureAwait(false),
        _ => null
    };
    if (info is null) return src.Type is IptvSourceType.Xtream or IptvSourceType.Stalker
        ? Results.NotFound()
        : Results.BadRequest(new { error = "Episode browsing is supported for Xtream and Stalker sources." });
    var safeSeasons = info.Seasons.Select(se => se with
    {
        Episodes = se.Episodes.Select(ep => ep with { StreamUrl = string.Empty }).ToList()
    }).ToList();
    return Results.Ok(info with { Seasons = safeSeasons });
});

async Task<(string? TargetUrl, string? UserAgent)> ResolveStreamTargetAsync(
    IptvSourceConfig src,
    string kind,
    string itemId,
    string? ext,
    M3uSourceClient m3u,
    XtreamClient xt,
    StalkerClient st,
    CancellationToken ct)
{
    var normKind = kind.Trim().ToLowerInvariant();
    string? targetUrl = null;
    if (normKind == "live")
    {
        if (src.Type == IptvSourceType.Xtream)
        {
            targetUrl = XtreamClient.BuildLiveStreamUrl(src, itemId, string.IsNullOrWhiteSpace(ext) ? "m3u8" : ext.Trim().TrimStart('.'));
        }
        else
        {
            var raw = await FetchChannelsAsync(src, m3u, xt, st, ct).ConfigureAwait(false);
            var urlOrCmd = raw.FirstOrDefault(c => string.Equals(c.Id, itemId, StringComparison.OrdinalIgnoreCase))?.StreamUrl;
            targetUrl = src.Type == IptvSourceType.Stalker && !string.IsNullOrWhiteSpace(urlOrCmd)
                ? await st.CreateLinkAsync(src, "live", urlOrCmd, ct, fallbackStreamId: itemId).ConfigureAwait(false)
                : urlOrCmd;
        }
    }
    else if (normKind is "vod" or "movie")
    {
        if (src.Type == IptvSourceType.Xtream)
        {
            targetUrl = XtreamClient.BuildVodStreamUrl(src, itemId, string.IsNullOrWhiteSpace(ext) ? "mp4" : ext.Trim().TrimStart('.'));
        }
        else if (src.Type == IptvSourceType.Stalker)
        {
            var items = await st.GetVodItemsAsync(src, "vod", null, ct).ConfigureAwait(false);
            var cmd = items.FirstOrDefault(i => string.Equals(i.Id, itemId, StringComparison.OrdinalIgnoreCase))?.StreamUrl;
            if (!string.IsNullOrWhiteSpace(cmd))
                targetUrl = await st.CreateLinkAsync(src, "vod", cmd, ct).ConfigureAwait(false);
        }
    }
    else if (normKind is "series" or "episode")
    {
        if (src.Type == IptvSourceType.Xtream)
        {
            targetUrl = XtreamClient.BuildEpisodeStreamUrl(src, itemId, string.IsNullOrWhiteSpace(ext) ? "mp4" : ext.Trim().TrimStart('.'));
        }
        else if (src.Type == IptvSourceType.Stalker)
        {
            targetUrl = await st.ResolveSeriesEpisodeAsync(src, itemId, ct).ConfigureAwait(false);
        }
    }

    // Stalker media stream fetches expect a plain player UA with no portal Cookie/X-User-Agent headers.
    var effectiveUa = src.Type == IptvSourceType.Stalker ? null : src.UserAgent;
    return (targetUrl, effectiveUa);
}

app.MapGet("/api/stream/{sourceId}/{kind}/{itemId}/diagnose", async (
    HttpRequest req,
    string sourceId,
    string kind,
    string itemId,
    string? ext,
    ServerConfigStore store,
    M3uSourceClient m3u,
    XtreamClient xt,
    StalkerClient st,
    StreamProxyService proxy,
    CancellationToken ct) =>
{
    if (!TryAuthorizeUser(req, out var principal)) return Results.Unauthorized();
    var src = store.Current.Sources.FirstOrDefault(s => s.Enabled && string.Equals(s.Id, sourceId, StringComparison.OrdinalIgnoreCase));
    if (src is null)
        return Results.NotFound(new { reachable = false, errorKind = "not_found", friendlyMessage = "Source not found or disabled." });
    if (!IsSourceAllowedForUser(src, principal, out _)) return Results.Json(new { error = "Forbidden." }, statusCode: StatusCodes.Status403Forbidden);

    string? targetUrl;
    string? userAgent;
    try
    {
        (targetUrl, userAgent) = await ResolveStreamTargetAsync(src, kind, itemId, ext, m3u, xt, st, ct).ConfigureAwait(false);
    }
    catch (HttpRequestException ex)
    {
        var code = ex.StatusCode.HasValue ? (int?)ex.StatusCode.Value : null;
        var errorKind = code switch
        {
            401 or 403 or 456 or 460 or 461 or 511 => "auth",
            429 => "rate_limit",
            404 => "not_found",
            >= 500 => "server_error",
            _ => "network"
        };
        var msg = code switch
        {
            429 => "Too many requests to the provider (HTTP 429). Wait a minute and retry.",
            456 or 460 or 461 => $"The provider rejected this stream session (HTTP {code}). Close other apps or check account/IP status.",
            511 => "The provider blocked this network/VPN IP (HTTP 511). Try turning VPN off or switching servers.",
            _ => $"The provider returned an error while resolving this stream{(code.HasValue ? $" (HTTP {code})" : "")}."
        };
        return Results.Ok(new
        {
            host = "(portal)",
            reachable = true,
            httpStatus = code,
            contentType = string.Empty,
            detectedFormat = "unknown",
            errorKind,
            friendlyMessage = msg
        });
    }

    if (string.IsNullOrWhiteSpace(targetUrl))
        return Results.NotFound(new { reachable = false, errorKind = "not_found", friendlyMessage = "This stream could not be resolved." });

    var result = await proxy.DiagnoseStreamAsync(targetUrl, ct, userAgent).ConfigureAwait(false);
    return Results.Ok(result);
});

app.MapGet("/api/stream/{sourceId}/{kind}/{itemId}/duration", (
    HttpRequest req,
    string sourceId,
    string kind,
    string itemId,
    StreamProxyService proxy) =>
{
    if (!TryAuthorizeUser(req, out _)) return Results.Unauthorized();
    var normKind = kind.Trim().ToLowerInvariant();
    var duration = proxy.GetCachedStreamDuration($"{sourceId}|{normKind}|{itemId}");
    return Results.Ok(new { duration });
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
    if (!TryAuthorizeUser(ctx.Request, out var principal)) { ctx.Response.StatusCode = 401; return; }
    var src = store.Current.Sources.FirstOrDefault(s => s.Enabled && string.Equals(s.Id, sourceId, StringComparison.OrdinalIgnoreCase));
    if (src is null) { ctx.Response.StatusCode = 404; return; }
    if (!IsSourceAllowedForUser(src, principal, out _)) { ctx.Response.StatusCode = 403; return; }

    string? targetUrl;
    string? userAgent;
    try
    {
        (targetUrl, userAgent) = await ResolveStreamTargetAsync(src, kind, itemId, ext, m3u, xt, st, ct).ConfigureAwait(false);
    }
    catch (HttpRequestException ex)
    {
        ctx.Response.StatusCode = ex.StatusCode.HasValue ? (int)ex.StatusCode.Value : StatusCodes.Status502BadGateway;
        return;
    }

    if (string.IsNullOrWhiteSpace(targetUrl)) { ctx.Response.StatusCode = 404; return; }
    var normKind = kind.Trim().ToLowerInvariant();
    var durKey = $"{sourceId}|{normKind}|{itemId}";
    if (string.Equals(audio, "aac", StringComparison.OrdinalIgnoreCase)
        && normKind is "vod" or "movie" or "series" or "episode"
        && !HttpMethods.IsHead(ctx.Request.Method))
    {
        await proxy.ProxyAudioTranscodeAsync(ctx, targetUrl, start ?? 0, ct, userAgent, durKey).ConfigureAwait(false);
        return;
    }
    await proxy.ProxyAsync(ctx, targetUrl, ct, userAgent, durationCacheKey: durKey).ConfigureAwait(false);
});

app.MapMethods("/api/stream/seg/{token}", ["GET", "HEAD"], async (HttpContext ctx, string token, StreamProxyService proxy, CancellationToken ct) =>
{
    if (!proxy.TryResolveToken(token, out var url, out var userAgent, out var extraHeaders)) { ctx.Response.StatusCode = 404; return; }
    await proxy.ProxyAsync(ctx, url, ct, userAgent, extraHeaders).ConfigureAwait(false);
});

// StreamProxyService rewrites HLS segments to /JellyLive/stream/seg/{token}
app.MapMethods("/JellyLive/stream/seg/{token}", ["GET", "HEAD"], async (HttpContext ctx, string token, StreamProxyService proxy, CancellationToken ct) =>
{
    if (!proxy.TryResolveToken(token, out var url, out var userAgent, out var extraHeaders)) { ctx.Response.StatusCode = 404; return; }
    await proxy.ProxyAsync(ctx, url, ct, userAgent, extraHeaders).ConfigureAwait(false);
});

app.Run();

sealed record DetectRequest(string? Raw);
sealed record FilterUpdateRequest(List<string>? DisabledCategoryIds, List<string>? DisabledItemIds, string? Pin = null);
sealed record FilterPinRequest(string? CurrentPin, string? Pin);
sealed record FilterPinVerifyRequest(string? Pin);
sealed record AuthSetupRequest(string? Username, string? Password, string? DeviceName = null);
sealed record AuthLoginRequest(string? Username, string? Password, string? DeviceName = null);
sealed record ChangePasswordRequest(string? CurrentPassword, string? NewPassword);
sealed record CreateUserRequest(string? Username, string? Password, string? Role);
sealed record UpdateUserRequest(string? Role = null, bool? IsActive = null, string? Password = null);
sealed record SetUserSourcesRequest(List<UserSourceAccessDto>? Sources);

public partial class Program { }
