namespace Jellyfin.Plugin.JellyLive.Api;

[ApiController]
[Route("JellyLive/sources")]
public sealed class SourcesController : ControllerBase
{
    private readonly SourceCatalogService _catalog;
    private readonly UserStateService? _userState;
    private readonly IConfigurationManager? _configurationManager;
    private readonly MediaBrowser.Controller.Library.IUserManager? _userManager;
    private readonly MediaBrowser.Model.Tasks.ITaskManager? _taskManager;

    [Microsoft.Extensions.DependencyInjection.ActivatorUtilitiesConstructor]
    public SourcesController(
        SourceCatalogService catalog,
        UserStateService userState,
        IConfigurationManager configurationManager,
        MediaBrowser.Controller.Library.IUserManager userManager,
        MediaBrowser.Model.Tasks.ITaskManager taskManager)
    {
        _catalog = catalog;
        _userState = userState;
        _configurationManager = configurationManager;
        _userManager = userManager;
        _taskManager = taskManager;
    }

    public SourcesController(SourceCatalogService catalog)
    {
        _catalog = catalog;
    }

    private string? CurrentUserId() => SourceAccess.CurrentUserId(User);

    private string? RestrictedUserId() => SourceAccess.RestrictedUserId(User, _userManager, _catalog);

    [HttpGet]
    [Authorize]
    public IActionResult ListSources()
    {
        var uid = CurrentUserId();
        var isAdmin = SourceAccess.IsAdmin(User);
        var inherit = Plugin.Instance?.Configuration.InheritNativeLiveTvAccessForUnassignedUsers ?? false;
        var hasNative = inherit && !isAdmin && SourceAccess.HasNativeLiveTvAccess(_userManager, uid);
        return Ok(new { sources = _catalog.GetPublicSourcesForUser(uid, isAdmin, hasNative, inherit) });
    }

    [HttpGet("views")]
    [Authorize(Policy = "RequiresElevation")]
    public IActionResult ListAllViews([FromQuery] string? sourceId = null)
    {
        var plugin = Plugin.Instance;
        var views = (plugin?.Configuration.SourceViews ?? [])
            .Where(v => v is not null && (string.IsNullOrWhiteSpace(sourceId) || string.Equals(v.SourceId, sourceId, StringComparison.OrdinalIgnoreCase)))
            .Select(v => new SourceViewDto(
                Id: v.Id,
                SourceId: v.SourceId,
                Name: v.Name,
                Enabled: v.Enabled,
                AssignedUserIds: v.AssignedUserIds ?? [],
                DisabledCategoryCount: v.DisabledCategoryIds?.Count ?? 0,
                DisabledItemCount: v.DisabledItemIds?.Count ?? 0,
                DisabledLiveCount: (v.DisabledCategoryIds?.Count(id => id.StartsWith("live:", StringComparison.OrdinalIgnoreCase)) ?? 0)
                    + (v.DisabledItemIds?.Count(id => id.StartsWith("live:", StringComparison.OrdinalIgnoreCase)) ?? 0),
                DisabledVodCount: (v.DisabledCategoryIds?.Count(id => id.StartsWith("vod:", StringComparison.OrdinalIgnoreCase)) ?? 0)
                    + (v.DisabledItemIds?.Count(id => id.StartsWith("vod:", StringComparison.OrdinalIgnoreCase)) ?? 0),
                DisabledSeriesCount: (v.DisabledCategoryIds?.Count(id => id.StartsWith("series:", StringComparison.OrdinalIgnoreCase)) ?? 0)
                    + (v.DisabledItemIds?.Count(id => id.StartsWith("series:", StringComparison.OrdinalIgnoreCase)) ?? 0)))
            .ToList();
        return Ok(new { views });
    }

    [HttpPost("{sourceId}/views")]
    [Authorize(Policy = "RequiresElevation")]
    public IActionResult CreateSourceView(string sourceId, [FromBody] SaveSourceViewRequest? request)
    {
        var plugin = Plugin.Instance;
        if (plugin is null) return StatusCode(503, new { error = "Plugin instance not initialized." });

        var baseSrc = plugin.Configuration.Sources?.FirstOrDefault(s => string.Equals(s.Id, sourceId, StringComparison.OrdinalIgnoreCase));
        if (baseSrc is null) return NotFound(new { error = $"Source '{sourceId}' not found." });

        List<SourceViewConfig> views = [.. plugin.Configuration.SourceViews ?? []];
        var copyFrom = !string.IsNullOrWhiteSpace(request?.CopyFromViewId)
            ? views.FirstOrDefault(v => string.Equals(v.Id, request.CopyFromViewId, StringComparison.OrdinalIgnoreCase))
            : null;
        var view = new SourceViewConfig
        {
            Id = Guid.NewGuid().ToString("N")[..12],
            SourceId = baseSrc.Id,
            Name = string.IsNullOrWhiteSpace(request?.Name) ? $"{baseSrc.Name} View" : request.Name.Trim(),
            Enabled = request?.Enabled ?? true,
            AssignedUserIds = (request?.AssignedUserIds ?? []).Where(u => !string.IsNullOrWhiteSpace(u)).Distinct(StringComparer.OrdinalIgnoreCase).ToList(),
            DisabledCategoryIds = request?.DisabledCategoryIds is not null
                ? request.DisabledCategoryIds.Where(x => !string.IsNullOrWhiteSpace(x)).Distinct(StringComparer.OrdinalIgnoreCase).ToList()
                : (copyFrom?.DisabledCategoryIds ?? baseSrc.DisabledCategoryIds ?? []).ToList(),
            DisabledItemIds = request?.DisabledItemIds is not null
                ? request.DisabledItemIds.Where(x => !string.IsNullOrWhiteSpace(x)).Distinct(StringComparer.OrdinalIgnoreCase).ToList()
                : (copyFrom?.DisabledItemIds ?? baseSrc.DisabledItemIds ?? []).ToList()
        };

        views.Add(view);
        plugin.Configuration.SourceViews = views;
        plugin.SaveConfiguration();
        return Ok(new { ok = true, view, views = _catalog.GetViewsForSource(baseSrc.Id) });
    }

    [HttpPut("views/{viewId}")]
    [Authorize(Policy = "RequiresElevation")]
    public IActionResult UpdateSourceView(string viewId, [FromBody] SaveSourceViewRequest? request)
    {
        var plugin = Plugin.Instance;
        if (plugin is null) return StatusCode(503, new { error = "Plugin instance not initialized." });

        List<SourceViewConfig> views = [.. plugin.Configuration.SourceViews ?? []];
        var view = views.FirstOrDefault(v => string.Equals(v.Id, viewId, StringComparison.OrdinalIgnoreCase));
        if (view is null) return NotFound(new { error = $"View '{viewId}' not found." });

        if (!string.IsNullOrWhiteSpace(request?.Name)) view.Name = request.Name.Trim();
        if (request?.Enabled.HasValue == true) view.Enabled = request.Enabled.Value;
        if (request?.AssignedUserIds is not null)
        {
            view.AssignedUserIds = request.AssignedUserIds.Where(u => !string.IsNullOrWhiteSpace(u)).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        }
        if (request?.DisabledCategoryIds is not null)
        {
            view.DisabledCategoryIds = request.DisabledCategoryIds.Where(x => !string.IsNullOrWhiteSpace(x)).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        }
        if (request?.DisabledItemIds is not null)
        {
            view.DisabledItemIds = request.DisabledItemIds.Where(x => !string.IsNullOrWhiteSpace(x)).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        }

        plugin.Configuration.SourceViews = views;
        plugin.SaveConfiguration();
        return Ok(new { ok = true, view, views = _catalog.GetViewsForSource(view.SourceId) });
    }

    [HttpDelete("views/{viewId}")]
    [Authorize(Policy = "RequiresElevation")]
    public IActionResult DeleteSourceView(string viewId)
    {
        var plugin = Plugin.Instance;
        if (plugin is null) return StatusCode(503, new { error = "Plugin instance not initialized." });

        List<SourceViewConfig> views = [.. plugin.Configuration.SourceViews ?? []];
        var removed = views.RemoveAll(v => string.Equals(v.Id, viewId, StringComparison.OrdinalIgnoreCase));
        if (removed == 0) return NotFound(new { error = $"View '{viewId}' not found." });

        plugin.Configuration.SourceViews = views;
        plugin.SaveConfiguration();
        _userState?.RemoveActiveSourceReferences(viewId);
        return Ok(new { ok = true });
    }

    [HttpGet("{sourceId}/raw-items")]
    [Authorize(Policy = "RequiresElevation")]
    public async Task<IActionResult> GetRawItemsForCategory(
        string sourceId,
        [FromQuery] string kind = "live",
        [FromQuery] string categoryId = "",
        CancellationToken cancellationToken = default)
    {
        return await WrapAsync(async () =>
        {
            var items = await _catalog.GetRawItemsForCategoryAsync(sourceId, kind, categoryId, cancellationToken).ConfigureAwait(false);
            return new { count = items.Count, items };
        }).ConfigureAwait(false);
    }

    public sealed class SaveSourceViewRequest
    {
        public string? Name { get; set; }
        public bool? Enabled { get; set; }
        public string? CopyFromViewId { get; set; }
        public List<string>? AssignedUserIds { get; set; }
        public List<string>? DisabledCategoryIds { get; set; }
        public List<string>? DisabledItemIds { get; set; }
    }

    [HttpGet("{sourceId}/config")]
    [Authorize(Policy = "RequiresElevation")]
    public IActionResult GetSourceConfigForEdit(string sourceId)
    {
        var list = Plugin.Instance?.Configuration.Sources ?? [];
        var src = list.FirstOrDefault(s => string.Equals(s.Id, sourceId, StringComparison.OrdinalIgnoreCase));
        if (src is null)
        {
            return NotFound(new { error = $"Source '{sourceId}' not found." });
        }

        // Holds the password in clear text so an administrator can look it up, which no cache may keep
        Response.Headers.CacheControl = "no-store";
        return Ok(new
        {
            id = src.Id,
            name = src.Name,
            type = (int)src.Type,
            enabled = src.Enabled,
            url = src.Url,
            username = src.Username,
            password = src.Password,
            macAddress = src.MacAddress,
            serialNumber = src.SerialNumber,
            deviceId = src.DeviceId,
            deviceId2 = src.DeviceId2,
            signature = src.Signature,
            signature2 = src.Signature2,
            userAgent = src.UserAgent,
            timezone = string.IsNullOrWhiteSpace(src.Timezone) ? "UTC" : src.Timezone,
            language = string.IsNullOrWhiteSpace(src.Language) ? "en" : src.Language,
            autoEpg = src.AutoEpg,
            epgUrl = src.EpgUrl,
            includeCategories = src.IncludeCategories,
            excludeCategories = src.ExcludeCategories,
            excludeChannelPatterns = src.ExcludeChannelPatterns,
            cacheMinutes = src.CacheMinutes
        });
    }

    public sealed class SaveUserFiltersRequest
    {
        public List<string>? DisabledCategoryIds { get; set; }
        public List<string>? DisabledItemIds { get; set; }
        public string? Pin { get; set; }
    }

    public sealed class SetFilterPinRequest
    {
        public string? CurrentPin { get; set; }
        public string? Pin { get; set; }
    }

    [HttpGet("{sourceId}/user-filters")]
    [Authorize]
    public IActionResult GetUserFilters(string sourceId)
    {
        var uid = CurrentUserId();
        var filter = !string.IsNullOrWhiteSpace(uid) && _userState is not null
            ? _userState.GetSourceFilter(uid, sourceId)
            : new UserSourceFilterConfig();
        var hasPin = !string.IsNullOrWhiteSpace(uid) && (_userState?.HasFilterPin(uid) ?? false);
        return Ok(new
        {
            sourceId,
            disabledCategoryIds = filter.DisabledCategoryIds,
            disabledItemIds = filter.DisabledItemIds,
            hasPin
        });
    }

    [HttpPut("{sourceId}/user-filters")]
    [Authorize]
    public IActionResult SaveUserFilters(string sourceId, [FromBody] SaveUserFiltersRequest? body)
    {
        var uid = CurrentUserId();
        if (string.IsNullOrWhiteSpace(uid) || _userState is null)
        {
            return Unauthorized(new { error = "User identity required." });
        }

        if (_userState.IsFilterPinLocked(uid))
        {
            return TooManyPinAttempts();
        }

        if (_userState.HasFilterPin(uid) && !_userState.VerifyFilterPin(uid, body?.Pin))
        {
            return StatusCode(403, new { error = "Invalid filter PIN." });
        }

        var saved = _userState.SaveSourceFilter(uid, sourceId, new UserSourceFilterConfig
        {
            DisabledCategoryIds = body?.DisabledCategoryIds ?? [],
            DisabledItemIds = body?.DisabledItemIds ?? []
        });
        return Ok(new
        {
            ok = true,
            sourceId,
            disabledCategoryIds = saved.DisabledCategoryIds,
            disabledItemIds = saved.DisabledItemIds,
            hasPin = _userState.HasFilterPin(uid)
        });
    }

    [HttpPost("user-filters/verify-pin")]
    [Authorize]
    public IActionResult VerifyUserFilterPin([FromBody] SetFilterPinRequest? body)
    {
        var uid = CurrentUserId();
        if (string.IsNullOrWhiteSpace(uid) || _userState is null)
        {
            return Unauthorized(new { error = "User identity required." });
        }

        if (_userState.IsFilterPinLocked(uid))
        {
            return TooManyPinAttempts();
        }

        if (!_userState.VerifyFilterPin(uid, body?.Pin))
        {
            return StatusCode(403, new { ok = false, error = "Invalid filter PIN." });
        }

        return Ok(new { ok = true, hasPin = _userState.HasFilterPin(uid) });
    }

    [HttpPost("user-filters/pin")]
    [Authorize]
    public IActionResult SetUserFilterPin([FromBody] SetFilterPinRequest? body)
    {
        var uid = CurrentUserId();
        if (string.IsNullOrWhiteSpace(uid) || _userState is null)
        {
            return Unauthorized(new { error = "User identity required." });
        }

        if (_userState.IsFilterPinLocked(uid))
        {
            return TooManyPinAttempts();
        }

        if (_userState.HasFilterPin(uid) && !_userState.VerifyFilterPin(uid, body?.CurrentPin))
        {
            return StatusCode(403, new { ok = false, error = "Current PIN is incorrect." });
        }

        var newPin = (body?.Pin ?? string.Empty).Trim();
        if (newPin.Length > 0 && (newPin.Length < 4 || newPin.Length > 12 || !newPin.All(char.IsDigit)))
        {
            return BadRequest(new { ok = false, error = "PIN must be 4-12 digits." });
        }

        _userState.SetFilterPin(uid, newPin);
        return Ok(new { ok = true, hasPin = _userState.HasFilterPin(uid) });
    }

    private ObjectResult TooManyPinAttempts()
        => StatusCode(StatusCodes.Status429TooManyRequests, new { ok = false, error = "Too many wrong PINs. Try again in a few minutes." });

    [HttpGet("{sourceId}/filter-catalog")]
    [Authorize]
    public async Task<IActionResult> GetFilterCatalog(
        string sourceId,
        [FromQuery] string kind = "live",
        CancellationToken cancellationToken = default)
    {
        var access = RestrictedUserId();
        return await WrapAsync(async () =>
        {
            var categories = await _catalog.GetFilterCatalogAsync(sourceId, kind, cancellationToken, access).ConfigureAwait(false);
            return new { count = categories.Count, categories };
        }).ConfigureAwait(false);
    }

    [HttpGet("{sourceId}/filter-items")]
    [Authorize]
    public async Task<IActionResult> GetFilterItems(
        string sourceId,
        [FromQuery] string kind = "live",
        [FromQuery] string categoryId = "",
        CancellationToken cancellationToken = default)
    {
        var access = RestrictedUserId();
        return await WrapAsync(async () =>
        {
            var items = await _catalog.GetFilterItemsForCategoryAsync(sourceId, kind, categoryId, cancellationToken, access).ConfigureAwait(false);
            return new { count = items.Count, items };
        }).ConfigureAwait(false);
    }

    [HttpGet("{sourceId}/live/categories")]
    [Authorize]
    public async Task<IActionResult> GetLiveCategories(string sourceId, CancellationToken cancellationToken)
    {
        var access = RestrictedUserId();
        var uf = CurrentUserFilter(CurrentUserId(), sourceId);
        return await WrapAsync(async () =>
            new { categories = await _catalog.GetCategoriesAsync(sourceId, "live", cancellationToken, access, uf).ConfigureAwait(false) })
            .ConfigureAwait(false);
    }

    [HttpGet("{sourceId}/live/channels")]
    [Authorize]
    public async Task<IActionResult> GetLiveChannels(
        string sourceId,
        [FromQuery] string? categoryId,
        [FromQuery] string? search,
        CancellationToken cancellationToken)
    {
        var access = RestrictedUserId();
        var uf = CurrentUserFilter(CurrentUserId(), sourceId);
        return await WrapAsync(async () =>
        {
            var channels = await _catalog.GetLiveChannelsAsync(sourceId, categoryId, search, cancellationToken, access, uf).ConfigureAwait(false);
            var safeChannels = channels.Select(c => c with { StreamUrl = string.Empty }).ToList();
            return new { count = safeChannels.Count, channels = safeChannels };
        }).ConfigureAwait(false);
    }

    [HttpGet("{sourceId}/vod/categories")]
    [Authorize]
    public async Task<IActionResult> GetVodCategories(string sourceId, CancellationToken cancellationToken)
    {
        var access = RestrictedUserId();
        var uf = CurrentUserFilter(CurrentUserId(), sourceId);
        return await WrapAsync(async () =>
            new { categories = await _catalog.GetCategoriesAsync(sourceId, "vod", cancellationToken, access, uf).ConfigureAwait(false) })
            .ConfigureAwait(false);
    }

    [HttpGet("{sourceId}/vod/items")]
    [Authorize]
    public async Task<IActionResult> GetVodItems(
        string sourceId,
        [FromQuery] string? categoryId,
        [FromQuery] string? search,
        [FromQuery] int? page,
        CancellationToken cancellationToken)
    {
        var access = RestrictedUserId();
        var uf = CurrentUserFilter(CurrentUserId(), sourceId);
        return await WrapAsync(async () =>
        {
            if (page.HasValue && page.Value > 0 && string.IsNullOrWhiteSpace(search))
            {
                var pg = await _catalog.GetVodPageAsync(sourceId, "vod", categoryId, page.Value, cancellationToken, access, uf).ConfigureAwait(false);
                var safePageItems = pg.Items.Select(i => i with { StreamUrl = string.Empty }).ToList();
                return (object)new { count = safePageItems.Count, totalItems = pg.TotalItems, page = pg.Page, pageSize = pg.PageSize, hasMore = pg.HasMore, items = safePageItems };
            }
            var items = await _catalog.GetVodItemsAsync(sourceId, categoryId, search, cancellationToken, access, uf).ConfigureAwait(false);
            var safeItems = items.Select(i => i with { StreamUrl = string.Empty }).ToList();
            return new { count = safeItems.Count, totalItems = safeItems.Count, page = 1, pageSize = safeItems.Count, hasMore = false, items = safeItems };
        }).ConfigureAwait(false);
    }

    [HttpGet("{sourceId}/series/categories")]
    [Authorize]
    public async Task<IActionResult> GetSeriesCategories(string sourceId, CancellationToken cancellationToken)
    {
        var access = RestrictedUserId();
        var uf = CurrentUserFilter(CurrentUserId(), sourceId);
        return await WrapAsync(async () =>
            new { categories = await _catalog.GetCategoriesAsync(sourceId, "series", cancellationToken, access, uf).ConfigureAwait(false) })
            .ConfigureAwait(false);
    }

    [HttpGet("{sourceId}/series/items")]
    [Authorize]
    public async Task<IActionResult> GetSeriesItems(
        string sourceId,
        [FromQuery] string? categoryId,
        [FromQuery] string? search,
        [FromQuery] int? page,
        CancellationToken cancellationToken)
    {
        var access = RestrictedUserId();
        var uf = CurrentUserFilter(CurrentUserId(), sourceId);
        return await WrapAsync(async () =>
        {
            if (page.HasValue && page.Value > 0 && string.IsNullOrWhiteSpace(search))
            {
                var pg = await _catalog.GetVodPageAsync(sourceId, "series", categoryId, page.Value, cancellationToken, access, uf).ConfigureAwait(false);
                var safePageItems = pg.Items.Select(i => i with { StreamUrl = string.Empty }).ToList();
                return (object)new { count = safePageItems.Count, totalItems = pg.TotalItems, page = pg.Page, pageSize = pg.PageSize, hasMore = pg.HasMore, items = safePageItems };
            }
            var items = await _catalog.GetSeriesItemsAsync(sourceId, categoryId, search, cancellationToken, access, uf).ConfigureAwait(false);
            var safeItems = items.Select(i => i with { StreamUrl = string.Empty }).ToList();
            return new { count = safeItems.Count, totalItems = safeItems.Count, page = 1, pageSize = safeItems.Count, hasMore = false, items = safeItems };
        }).ConfigureAwait(false);
    }

    private UserSourceFilterConfig? CurrentUserFilter(string? userId, string sourceId)
        => !string.IsNullOrWhiteSpace(userId) && _userState is not null
            ? _userState.GetSourceFilter(userId, sourceId)
            : null;

    [HttpGet("{sourceId}/series/{seriesId}")]
    [Authorize]
    public async Task<IActionResult> GetSeriesInfo(string sourceId, string seriesId, CancellationToken cancellationToken)
    {
        var access = RestrictedUserId();
        return await WrapAsync(async () =>
        {
            var info = await _catalog.GetSeriesInfoAsync(sourceId, seriesId, cancellationToken, access).ConfigureAwait(false);
            if (info is null) throw new KeyNotFoundException($"Series '{seriesId}' not found.");

            // Stream URLs can contain the provider login; clients play episodes through the stream endpoint
            return info with
            {
                Seasons = info.Seasons
                    .Select(s => s with { Episodes = s.Episodes.Select(e => e with { StreamUrl = string.Empty }).ToList() })
                    .ToList()
            };
        }).ConfigureAwait(false);
    }

    [HttpGet("{sourceId}/epg/{streamId}")]
    [Authorize]
    public async Task<IActionResult> GetShortEpg(
        string sourceId,
        string streamId,
        [FromQuery] int limit = 12,
        CancellationToken cancellationToken = default)
    {
        var access = RestrictedUserId();
        return await WrapAsync(async () =>
        {
            var entries = await _catalog.GetShortEpgAsync(sourceId, streamId, limit, cancellationToken, access).ConfigureAwait(false);
            return new { count = entries.Count, entries };
        }).ConfigureAwait(false);
    }

    [HttpPost("{sourceId}/refresh")]
    [Authorize]
    public IActionResult RefreshSource(string sourceId)
    {
        try
        {
            var (source, _) = _catalog.ResolveAccess(sourceId, RestrictedUserId());
            _catalog.InvalidateSource(source.Id);
            return Ok(new { ok = true, sourceId });
        }
        catch (KeyNotFoundException ex)
        {
            return NotFound(new { error = ex.Message });
        }
    }

    [HttpPost("test")]
    [Authorize(Policy = "RequiresElevation")]
    public async Task<IActionResult> TestSource([FromBody] IptvSourceConfig config, CancellationToken cancellationToken)
    {
        if (config.Type == IptvSourceType.Custom && SourceCatalogService.IsRadioBrowserUrl(config.Url))
        {
            config.Url = RadioBrowserClient.NormalizeBaseUrl(config.Url);
        }
        else if (config.Type == IptvSourceType.Custom && SourceCatalogService.IsAudiusUrl(config.Url))
        {
            config.Url = AudiusClient.NormalizeBaseUrl(config.Url);
        }
        else
        {
            config.Url = XtreamClient.NormalizeBaseUrl(config.Url);
        }

        // A blank password keeps the saved one, so test with the saved one
        if (string.IsNullOrEmpty(config.Password) && !string.IsNullOrWhiteSpace(config.Id))
        {
            config.Password = Plugin.Instance?.Configuration.Sources?
                .FirstOrDefault(s => string.Equals(s.Id, config.Id, StringComparison.OrdinalIgnoreCase))?.Password ?? string.Empty;
        }

        var result = await _catalog.TestSourceAsync(config, cancellationToken).ConfigureAwait(false);
        return Ok(result);
    }

    [HttpPost]
    [Authorize(Policy = "RequiresElevation")]
    public IActionResult SaveSource([FromBody] IptvSourceConfig input)
    {
        var plugin = Plugin.Instance;
        if (plugin is null)
        {
            return StatusCode(503, new { error = "Plugin instance not initialized." });
        }

        if (string.IsNullOrWhiteSpace(input.Name) || string.IsNullOrWhiteSpace(input.Url))
        {
            return BadRequest(new { error = "Name and URL are required." });
        }

        List<IptvSourceConfig> list = [.. plugin.Configuration.Sources ?? []];
        var id = string.IsNullOrWhiteSpace(input.Id) ? Guid.NewGuid().ToString("N")[..12] : input.Id.Trim();
        input.Id = id;
        input.Name = input.Name.Trim();
        input.Url = XtreamClient.NormalizeBaseUrl(input.Url);
        input.Username = (input.Username ?? string.Empty).Trim();
        input.Password = input.Password ?? string.Empty;
        input.MacAddress = (input.MacAddress ?? string.Empty).Trim();
        input.SerialNumber = (input.SerialNumber ?? string.Empty).Trim();
        input.DeviceId = (input.DeviceId ?? string.Empty).Trim();
        input.DeviceId2 = (input.DeviceId2 ?? string.Empty).Trim();
        input.Signature = (input.Signature ?? string.Empty).Trim();
        input.Signature2 = (input.Signature2 ?? string.Empty).Trim();
        input.UserAgent = (input.UserAgent ?? string.Empty).Trim();
        input.Timezone = string.IsNullOrWhiteSpace(input.Timezone) ? "UTC" : input.Timezone.Trim();
        input.Language = string.IsNullOrWhiteSpace(input.Language) ? "en" : input.Language.Trim();
        input.EpgUrl = (input.EpgUrl ?? string.Empty).Trim();
        input.IncludeCategories = (input.IncludeCategories ?? string.Empty).Trim();
        input.ExcludeCategories = (input.ExcludeCategories ?? string.Empty).Trim();
        input.ExcludeChannelPatterns = (input.ExcludeChannelPatterns ?? string.Empty).Trim();
        input.CacheMinutes = Math.Clamp(input.CacheMinutes <= 0 ? 30 : input.CacheMinutes, 1, 1440);

        var idx = list.FindIndex(s => string.Equals(s.Id, id, StringComparison.OrdinalIgnoreCase));
        if (idx >= 0)
        {
            // Keep existing password if blank on edit
            if (string.IsNullOrEmpty(input.Password))
            {
                input.Password = list[idx].Password;
            }
            // Preserve interactive category checkboxes when editing connection details
            if (input.DisabledCategoryIds is null || input.DisabledCategoryIds.Count == 0)
            {
                input.DisabledCategoryIds = list[idx].DisabledCategoryIds ?? [];
            }
            if (input.DisabledItemIds is null || input.DisabledItemIds.Count == 0)
            {
                input.DisabledItemIds = list[idx].DisabledItemIds ?? [];
            }
            list[idx] = input;
        }
        else
        {
            list.Add(input);
        }

        plugin.Configuration.Sources = list;
        plugin.SaveConfiguration();
        _catalog.InvalidateSource(id);
        _ = Task.Run(() => _catalog.PrewarmSourceAsync(id));
        TriggerGuideRefreshIfNoNativeTuner();

        return Ok(new { ok = true, id, sources = _catalog.GetPublicSources() });
    }

    [HttpGet("{sourceId}/sync-status")]
    [Authorize(Policy = "RequiresElevation")]
    public IActionResult GetSyncStatus(string sourceId)
        => Ok(_catalog.GetSyncStatus(sourceId));

    [HttpPost("{sourceId}/stop-sync")]
    [Authorize(Policy = "RequiresElevation")]
    public IActionResult StopSync(string sourceId)
        => Ok(new { ok = _catalog.CancelSync(sourceId) });

    public sealed record CategoryFiltersBody(List<string>? DisabledCategoryIds, List<string>? DisabledItemIds = null);

    [HttpGet("{sourceId}/raw-categories")]
    [Authorize(Policy = "RequiresElevation")]
    public async Task<IActionResult> GetRawCategories(
        string sourceId,
        [FromQuery] string kind = "live",
        CancellationToken cancellationToken = default)
    {
        return await WrapAsync(async () =>
        {
            var view = _catalog.GetViewById(sourceId);
            var baseId = view?.SourceId ?? sourceId;
            var src = (Plugin.Instance?.Configuration.Sources ?? [])
                .FirstOrDefault(s => string.Equals(s.Id, baseId, StringComparison.OrdinalIgnoreCase))
                ?? throw new KeyNotFoundException($"Source '{sourceId}' not found.");
            var categories = await _catalog.GetRawCategoriesAsync(baseId, kind, cancellationToken).ConfigureAwait(false);
            return new
            {
                kind,
                baseSourceId = baseId,
                isView = view is not null,
                categories,
                disabledCategoryIds = view?.DisabledCategoryIds ?? src.DisabledCategoryIds ?? [],
                disabledItemIds = view?.DisabledItemIds ?? src.DisabledItemIds ?? []
            };
        }).ConfigureAwait(false);
    }

    [HttpPut("{sourceId}/category-filters")]
    [Authorize(Policy = "RequiresElevation")]
    public IActionResult SaveCategoryFilters(string sourceId, [FromBody] CategoryFiltersBody body)
    {
        var plugin = Plugin.Instance;
        if (plugin is null)
        {
            return StatusCode(503, new { error = "Plugin instance not initialized." });
        }

        var view = (plugin.Configuration.SourceViews ?? [])
            .FirstOrDefault(v => string.Equals(v.Id, sourceId, StringComparison.OrdinalIgnoreCase));
        if (view is not null)
        {
            view.DisabledCategoryIds = (body.DisabledCategoryIds ?? [])
                .Where(s => !string.IsNullOrWhiteSpace(s))
                .Select(s => s.Trim())
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList();
            if (body.DisabledItemIds is not null)
            {
                view.DisabledItemIds = body.DisabledItemIds
                    .Where(s => !string.IsNullOrWhiteSpace(s))
                    .Select(s => s.Trim())
                    .Distinct(StringComparer.OrdinalIgnoreCase)
                    .ToList();
            }
            plugin.SaveConfiguration();
            return Ok(new { ok = true, disabledCount = view.DisabledCategoryIds.Count, disabledItemCount = view.DisabledItemIds.Count });
        }

        List<IptvSourceConfig> list = [.. plugin.Configuration.Sources ?? []];
        var src = list.FirstOrDefault(s => string.Equals(s.Id, sourceId, StringComparison.OrdinalIgnoreCase));
        if (src is null)
        {
            return NotFound(new { error = $"Source '{sourceId}' not found." });
        }

        src.DisabledCategoryIds = (body.DisabledCategoryIds ?? [])
            .Where(s => !string.IsNullOrWhiteSpace(s))
            .Select(s => s.Trim())
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();
        if (body.DisabledItemIds is not null)
        {
            src.DisabledItemIds = body.DisabledItemIds
                .Where(s => !string.IsNullOrWhiteSpace(s))
                .Select(s => s.Trim())
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList();
        }
        plugin.Configuration.Sources = list;
        plugin.SaveConfiguration();
        _catalog.InvalidateSource(sourceId);

        return Ok(new { ok = true, disabledCount = src.DisabledCategoryIds.Count, disabledItemCount = src.DisabledItemIds.Count });
    }

    [HttpDelete("{sourceId}")]
    [Authorize(Policy = "RequiresElevation")]
    public IActionResult DeleteSource(string sourceId)
    {
        var plugin = Plugin.Instance;
        if (plugin is null)
        {
            return StatusCode(503, new { error = "Plugin instance not initialized." });
        }

        List<IptvSourceConfig> list = [.. plugin.Configuration.Sources ?? []];
        var removed = list.RemoveAll(s => string.Equals(s.Id, sourceId, StringComparison.OrdinalIgnoreCase));
        if (removed == 0)
        {
            return NotFound(new { error = $"Source '{sourceId}' not found." });
        }

        // Cascade-delete any views referencing this base source
        List<SourceViewConfig> views = [.. plugin.Configuration.SourceViews ?? []];
        var removedViews = views.Where(v => string.Equals(v.SourceId, sourceId, StringComparison.OrdinalIgnoreCase)).Select(v => v.Id).ToList();
        if (removedViews.Count > 0)
        {
            views.RemoveAll(v => string.Equals(v.SourceId, sourceId, StringComparison.OrdinalIgnoreCase));
            plugin.Configuration.SourceViews = views;
            foreach (var vid in removedViews)
            {
                _userState?.RemoveActiveSourceReferences(vid);
            }
        }

        plugin.Configuration.Sources = list;
        plugin.SaveConfiguration();
        _catalog.CancelSync(sourceId);
        _catalog.InvalidateSource(sourceId);
        _userState?.RemoveActiveSourceReferences(sourceId);
        TriggerGuideRefreshIfNoNativeTuner();

        return Ok(new { ok = true, sources = _catalog.GetPublicSources() });
    }

    private void TriggerGuideRefreshIfNoNativeTuner()
    {
        if (_taskManager is null || _configurationManager is null)
        {
            return;
        }

        try
        {
            var opts = _configurationManager.GetConfiguration<LiveTvOptions>("livetv");
            if (opts?.TunerHosts is { Length: > 0 })
            {
                return;
            }

            var worker = _taskManager.ScheduledTasks.FirstOrDefault(t =>
                string.Equals(t.ScheduledTask.Key, "RefreshGuide", StringComparison.OrdinalIgnoreCase));
            if (worker is not null && worker.State != MediaBrowser.Model.Tasks.TaskState.Running)
            {
                _taskManager.QueueScheduledTask(worker.ScheduledTask, new MediaBrowser.Model.Tasks.TaskOptions());
            }
        }
        catch
        {
            // Non-fatal: Jellyfin's next scheduled Refresh Guide run will pick up the change.
        }
    }

    [HttpGet("native-live-tv")]
    [Authorize(Policy = "RequiresElevation")]
    public IActionResult GetNativeLiveTvSources()
    {
        if (_configurationManager is null)
        {
            return StatusCode(503, new { error = "Configuration manager not available." });
        }

        LiveTvOptions? liveTvOptions;
        try
        {
            liveTvOptions = _configurationManager.GetConfiguration<LiveTvOptions>("livetv");
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { error = "Unable to read Jellyfin Live TV configuration: " + ex.Message });
        }

        var existingSources = Plugin.Instance?.Configuration.Sources ?? [];
        var xmltvUrls = (liveTvOptions?.ListingProviders ?? [])
            .Where(lp => string.Equals(lp.Type, "xmltv", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrWhiteSpace(lp.Path))
            .Select(lp => lp.Path!.Trim())
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();
        var defaultXmltv = xmltvUrls.FirstOrDefault() ?? string.Empty;

        var tuners = (liveTvOptions?.TunerHosts ?? [])
            .Select((t, idx) =>
            {
                var id = string.IsNullOrWhiteSpace(t.Id) ? $"idx-{idx}" : t.Id.Trim();
                var rawUrl = (t.Url ?? string.Empty).Trim();
                var isM3u = string.Equals(t.Type, "m3u", StringComparison.OrdinalIgnoreCase);
                var supported = isM3u && !string.IsNullOrWhiteSpace(rawUrl);
                var skipReason = !isM3u
                    ? $"Tuner type '{t.Type}' is not an M3U/IPTV source - keep it in native Live TV."
                    : string.IsNullOrWhiteSpace(rawUrl)
                        ? "Tuner has no URL configured."
                        : string.Empty;

                var xBase = string.Empty;
                var xUser = string.Empty;
                var isXtream = supported && TryParseXtreamGetPhp(rawUrl, out xBase, out xUser, out _);
                var alreadyImported = supported && IsNativeTunerAlreadyImported(existingSources, rawUrl, isXtream ? xBase : string.Empty, isXtream ? xUser : string.Empty);

                var name = !string.IsNullOrWhiteSpace(t.FriendlyName)
                    ? t.FriendlyName.Trim()
                    : TryGetHostLabel(rawUrl, isM3u ? "M3U Tuner" : (t.Type ?? "Tuner"));

                return new
                {
                    id,
                    name,
                    type = t.Type ?? string.Empty,
                    supported,
                    skipReason,
                    detectedKind = isXtream ? "xtream" : (isM3u ? "m3u" : "other"),
                    displayUrl = supported ? RedactUrl(rawUrl) : string.Empty,
                    epgUrl = supported && !string.IsNullOrEmpty(defaultXmltv) ? RedactUrl(defaultXmltv) : string.Empty,
                    hasEpg = supported && !string.IsNullOrEmpty(defaultXmltv),
                    alreadyImported
                };
            })
            .ToList();

        return Ok(new
        {
            tuners,
            xmltvCount = xmltvUrls.Count,
            xmltvProviders = xmltvUrls.Select(RedactUrl).ToList()
        });
    }

    [HttpPost("import-native")]
    [Authorize(Policy = "RequiresElevation")]
    public IActionResult ImportNativeLiveTvSources([FromBody] ImportNativeRequest? request)
    {
        var plugin = Plugin.Instance;
        if (plugin is null)
        {
            return StatusCode(503, new { error = "Plugin instance not initialized." });
        }

        if (_configurationManager is null)
        {
            return StatusCode(503, new { error = "Configuration manager not available." });
        }

        var selectedIds = new HashSet<string>(
            (request?.TunerIds ?? []).Where(id => !string.IsNullOrWhiteSpace(id)).Select(id => id.Trim()),
            StringComparer.OrdinalIgnoreCase);

        if (selectedIds.Count == 0)
        {
            return BadRequest(new { error = "Select at least one native Live TV tuner to import." });
        }

        LiveTvOptions? liveTvOptions;
        try
        {
            liveTvOptions = _configurationManager.GetConfiguration<LiveTvOptions>("livetv");
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { error = "Unable to read Jellyfin Live TV configuration: " + ex.Message });
        }

        var convertXtream = request?.ConvertXtream ?? true;
        var attachXmltv = request?.AttachXmltv ?? true;
        var xmltvUrl = attachXmltv
            ? (liveTvOptions?.ListingProviders ?? [])
                .FirstOrDefault(lp => string.Equals(lp.Type, "xmltv", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrWhiteSpace(lp.Path))
                ?.Path?.Trim() ?? string.Empty
            : string.Empty;

        List<IptvSourceConfig> list = [.. plugin.Configuration.Sources ?? []];
        var imported = new List<object>();
        var skipped = 0;

        var tuners = liveTvOptions?.TunerHosts ?? [];
        for (var i = 0; i < tuners.Length; i++)
        {
            var t = tuners[i];
            var tid = string.IsNullOrWhiteSpace(t.Id) ? $"idx-{i}" : t.Id.Trim();
            if (!selectedIds.Contains(tid))
            {
                continue;
            }

            var rawUrl = (t.Url ?? string.Empty).Trim();
            if (!string.Equals(t.Type, "m3u", StringComparison.OrdinalIgnoreCase) || string.IsNullOrWhiteSpace(rawUrl))
            {
                skipped++;
                continue;
            }

            var parsedXtream = TryParseXtreamGetPhp(rawUrl, out var xBase, out var xUser, out var xPass);
            if (IsNativeTunerAlreadyImported(list, rawUrl, parsedXtream ? xBase : string.Empty, parsedXtream ? xUser : string.Empty))
            {
                skipped++;
                continue;
            }

            var name = !string.IsNullOrWhiteSpace(t.FriendlyName)
                ? t.FriendlyName.Trim()
                : TryGetHostLabel(rawUrl, parsedXtream ? "Xtream Source" : "M3U Source");

            var newId = Guid.NewGuid().ToString("N")[..12];
            IptvSourceConfig src;
            if (convertXtream && parsedXtream)
            {
                src = new IptvSourceConfig
                {
                    Id = newId,
                    Name = name,
                    Type = IptvSourceType.Xtream,
                    Enabled = true,
                    Url = xBase,
                    Username = xUser,
                    Password = xPass,
                    AutoEpg = true,
                    EpgUrl = xmltvUrl,
                    CacheMinutes = 30
                };
            }
            else
            {
                src = new IptvSourceConfig
                {
                    Id = newId,
                    Name = name,
                    Type = IptvSourceType.M3u,
                    Enabled = true,
                    Url = XtreamClient.NormalizeBaseUrl(rawUrl),
                    AutoEpg = true,
                    EpgUrl = xmltvUrl,
                    CacheMinutes = 30
                };
            }

            list.Add(src);
            imported.Add(new { id = src.Id, name = src.Name, type = src.Type.ToString() });
        }

        if (imported.Count > 0)
        {
            plugin.Configuration.Sources = list;
            plugin.SaveConfiguration();
            foreach (dynamic item in imported)
            {
                string sid = item.id;
                _catalog.InvalidateSource(sid);
                _ = Task.Run(() => _catalog.PrewarmSourceAsync(sid));
            }
        }

        return Ok(new
        {
            ok = true,
            importedCount = imported.Count,
            skippedCount = skipped,
            imported,
            sources = _catalog.GetPublicSources()
        });
    }

    public sealed class ImportNativeRequest
    {
        public List<string>? TunerIds { get; set; }

        public bool ConvertXtream { get; set; } = true;

        public bool AttachXmltv { get; set; } = true;
    }

    private static bool TryParseXtreamGetPhp(string url, out string baseUrl, out string username, out string password)
    {
        baseUrl = string.Empty;
        username = string.Empty;
        password = string.Empty;

        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri))
        {
            return false;
        }

        if (!uri.AbsolutePath.EndsWith("/get.php", StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }

        var query = HttpUtility.ParseQueryString(uri.Query);
        var u = query["username"];
        var p = query["password"];
        if (string.IsNullOrWhiteSpace(u) || string.IsNullOrWhiteSpace(p))
        {
            return false;
        }

        var builder = new UriBuilder(uri.Scheme, uri.Host, uri.IsDefaultPort ? -1 : uri.Port);
        baseUrl = XtreamClient.NormalizeBaseUrl(builder.Uri.ToString());
        username = u.Trim();
        password = p;
        return true;
    }

    private static bool IsNativeTunerAlreadyImported(
        IEnumerable<IptvSourceConfig> existing,
        string rawUrl,
        string xtreamBase,
        string xtreamUser)
    {
        var normRaw = XtreamClient.NormalizeBaseUrl(rawUrl);
        foreach (var s in existing)
        {
            var normS = XtreamClient.NormalizeBaseUrl(s.Url ?? string.Empty);
            if (!string.IsNullOrEmpty(normS) && string.Equals(normS, normRaw, StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }

            if (!string.IsNullOrEmpty(xtreamBase)
                && s.Type == IptvSourceType.Xtream
                && string.Equals(normS, xtreamBase, StringComparison.OrdinalIgnoreCase)
                && string.Equals((s.Username ?? string.Empty).Trim(), xtreamUser, StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }
        }

        return false;
    }

    private static string RedactUrl(string url)
    {
        if (string.IsNullOrWhiteSpace(url))
        {
            return string.Empty;
        }

        var redacted = Regex.Replace(url, @"([?&](?:password|pass|pwd|token|api_key)=)[^&]*", "$1***", RegexOptions.IgnoreCase);
        redacted = Regex.Replace(redacted, @"(https?://)[^/@:\s]+:[^/@\s]+@", "$1***:***@", RegexOptions.IgnoreCase);
        return redacted;
    }

    private static string TryGetHostLabel(string url, string fallback)
    {
        if (Uri.TryCreate(url, UriKind.Absolute, out var uri) && !string.IsNullOrWhiteSpace(uri.Host))
        {
            return uri.Host;
        }

        return fallback;
    }

    private async Task<IActionResult> WrapAsync<T>(Func<Task<T>> action)
    {
        try
        {
            var data = await action().ConfigureAwait(false);
            return Ok(data);
        }
        catch (KeyNotFoundException ex)
        {
            return NotFound(new { error = ex.Message });
        }
        catch (NotSupportedException ex)
        {
            return BadRequest(new { error = ex.Message });
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException or Newtonsoft.Json.JsonException or IOException or InvalidOperationException)
        {
            return StatusCode(StatusCodes.Status502BadGateway, new { error = "The source could not be loaded from the provider." });
        }
        catch (OperationCanceledException) when (!HttpContext.RequestAborted.IsCancellationRequested)
        {
            return StatusCode(StatusCodes.Status504GatewayTimeout, new { error = "The provider took too long to answer." });
        }
    }
}
