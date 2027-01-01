namespace Jellyfin.Plugin.JellyLive.Api;

public sealed partial class SourcesController
{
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
}
