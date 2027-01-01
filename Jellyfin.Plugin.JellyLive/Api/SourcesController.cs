namespace Jellyfin.Plugin.JellyLive.Api;

[ApiController]
[Route("JellyLive/sources")]
public sealed partial class SourcesController : ControllerBase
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
