namespace Jellyfin.Plugin.JellyLive.Api;

public sealed partial class SourcesController
{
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

    public sealed class SaveSourceViewRequest
    {
        public string? Name { get; set; }
        public bool? Enabled { get; set; }
        public string? CopyFromViewId { get; set; }
        public List<string>? AssignedUserIds { get; set; }
        public List<string>? DisabledCategoryIds { get; set; }
        public List<string>? DisabledItemIds { get; set; }
    }
}
