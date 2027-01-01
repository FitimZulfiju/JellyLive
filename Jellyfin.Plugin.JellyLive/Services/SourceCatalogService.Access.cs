namespace Jellyfin.Plugin.JellyLive.Services;

public sealed partial class SourceCatalogService
{
    public IReadOnlyList<IptvSourcePublicDto> GetPublicSources()
    {
        return _sourceProvider()
            .Where(s => s is not null && !string.IsNullOrWhiteSpace(s.Id))
            .Select(s => MapPublicSource(s, view: null))
            .ToList();
    }

    public IReadOnlyList<IptvSourcePublicDto> GetPublicSourcesForUser(
        string? userId,
        bool isAdmin = false,
        bool hasNativeLiveTvAccess = false,
        bool inheritNativeAccess = false)
    {
        var normUser = NormalizeUserId(userId);
        var activeViews = _viewProvider().Where(v => v is not null && v.Enabled && !string.IsNullOrWhiteSpace(v.Id)).ToList();
        var sources = _sourceProvider().Where(s => s is not null && !string.IsNullOrWhiteSpace(s.Id)).ToList();

        // Admins (or no user context in unit tests) see base sources
        if (isAdmin || string.IsNullOrEmpty(normUser))
        {
            return sources.Select(s => MapPublicSource(s, view: null)).ToList();
        }

        // If any views exist in the system, enforce explicit View assignments for non-admins
        if (activeViews.Count > 0)
        {
            var assigned = new List<IptvSourcePublicDto>();
            foreach (var s in sources)
            {
                var matches = activeViews.Where(v =>
                    string.Equals(v.SourceId, s.Id, StringComparison.OrdinalIgnoreCase)
                    && (v.AssignedUserIds?.Any(uid => string.Equals(NormalizeUserId(uid), normUser, StringComparison.OrdinalIgnoreCase)) ?? false));
                foreach (var v in matches)
                {
                    assigned.Add(MapPublicSource(s, v));
                }
            }

            if (assigned.Count > 0)
            {
                return assigned;
            }

            // Optional compatibility mode: unassigned users who have native Jellyfin Live TV access see base sources
            if (inheritNativeAccess && hasNativeLiveTvAccess)
            {
                return sources.Select(s => MapPublicSource(s, view: null)).ToList();
            }

            return [];
        }

        // Zero views configured anywhere -> legacy default (all enabled base sources visible)
        return sources.Select(s => MapPublicSource(s, view: null)).ToList();
    }

    public IReadOnlyList<SourceViewDto> GetViewsForSource(string baseSourceId)
    {
        return _viewProvider()
            .Where(v => v is not null && string.Equals(v.SourceId, baseSourceId, StringComparison.OrdinalIgnoreCase))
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
    }

    public SourceViewConfig? GetViewById(string viewId)
    {
        if (string.IsNullOrWhiteSpace(viewId)) return null;
        return _viewProvider().FirstOrDefault(v => v is not null && string.Equals(v.Id, viewId, StringComparison.OrdinalIgnoreCase));
    }

    public bool HasAssignedView(string? userId)
    {
        var normUser = NormalizeUserId(userId);
        return !string.IsNullOrEmpty(normUser)
            && _viewProvider().Any(v => v is not null && v.Enabled && IsAssignedTo(v, normUser));
    }

    /// <summary>The user's own views per base source. Empty when the user works with the base sources directly.</summary>
    public ILookup<string, string> GetAssignedViewIds(string? userId)
    {
        var normUser = NormalizeUserId(userId);
        return _viewProvider()
            .Where(v => !string.IsNullOrEmpty(normUser) && v is not null && v.Enabled && IsAssignedTo(v, normUser))
            .ToLookup(v => v.SourceId, v => v.Id, StringComparer.OrdinalIgnoreCase);
    }

    private static bool IsAssignedTo(SourceViewConfig view, string normUser)
        => view.AssignedUserIds?.Any(uid => string.Equals(NormalizeUserId(uid), normUser, StringComparison.OrdinalIgnoreCase)) ?? false;

    /// <summary>
    /// Resolves a source or view for a user. A null user means no restrictions (see <see cref="SourceAccess"/>).
    /// </summary>
    public (IptvSourceConfig BaseSource, SourceViewConfig? View) ResolveAccess(
        string sourceOrViewId,
        string? userId = null)
    {
        if (string.IsNullOrWhiteSpace(sourceOrViewId))
        {
            throw new KeyNotFoundException("Source ID is required.");
        }

        var normUser = NormalizeUserId(userId);
        var explicitView = _viewProvider().FirstOrDefault(v =>
            v is not null && v.Enabled && string.Equals(v.Id, sourceOrViewId, StringComparison.OrdinalIgnoreCase));

        if (explicitView is not null)
        {
            var baseSrc = GetSourceById(explicitView.SourceId)
                ?? throw new KeyNotFoundException($"Base source for view '{sourceOrViewId}' was not found or is disabled.");

            // Only the users a view is assigned to may open it
            if (!string.IsNullOrEmpty(normUser) && !IsAssignedTo(explicitView, normUser))
            {
                throw new KeyNotFoundException($"View '{sourceOrViewId}' is not accessible to this user.");
            }

            return (baseSrc, explicitView);
        }

        var source = GetSourceById(sourceOrViewId)
            ?? throw new KeyNotFoundException($"Source '{sourceOrViewId}' was not found or is disabled.");

        // Anti-bypass: once views exist, a base source ID only opens the user's own view of that source
        if (!string.IsNullOrEmpty(normUser))
        {
            var activeViews = _viewProvider().Where(v => v is not null && v.Enabled).ToList();
            if (activeViews.Count > 0)
            {
                var userView = activeViews.FirstOrDefault(v =>
                    string.Equals(v.SourceId, source.Id, StringComparison.OrdinalIgnoreCase) && IsAssignedTo(v, normUser))
                    ?? throw new KeyNotFoundException($"Source '{sourceOrViewId}' is not accessible to this user.");
                return (source, userView);
            }
        }

        return (source, null);
    }

    public async Task<bool> IsItemAllowedForUserAsync(
        string sourceOrViewId,
        string kind,
        string itemId,
        string? userId = null,
        CancellationToken cancellationToken = default)
    {
        IptvSourceConfig source;
        SourceViewConfig? view;
        try
        {
            (source, view) = ResolveAccess(sourceOrViewId, userId);
        }
        catch (KeyNotFoundException)
        {
            return false;
        }

        var normKind = kind.Trim().ToLowerInvariant() switch
        {
            "vod" or "movie" => "vod",
            "series" or "episode" => "series",
            _ => "live"
        };

        // Always allow when neither base source nor view has any filters
        if (!HasEffectiveFilters(source, view))
        {
            return true;
        }

        if (normKind == "series" && string.Equals(kind, "episode", StringComparison.OrdinalIgnoreCase))
        {
            if (IsItemExplicitlyDisabled(source, view, "episode", itemId))
            {
                return false;
            }

            if (!HasSeriesFilters(source, view))
            {
                return true;
            }

            // Episodes follow their series. The series is known once its episode list has been opened.
            if (!_episodeSeries.TryGetValue($"{source.Id}|{itemId}", out var seriesId))
            {
                return false;
            }

            itemId = seriesId;
        }

        if (IsItemExplicitlyDisabled(source, view, normKind, itemId))
        {
            return false;
        }

        if (normKind == "live")
        {
            var channels = await GetLiveChannelsAsync(sourceOrViewId, userId: userId, cancellationToken: cancellationToken).ConfigureAwait(false);
            return channels.Any(c => string.Equals(c.Id, itemId, StringComparison.OrdinalIgnoreCase));
        }

        if (normKind == "vod")
        {
            var items = await GetVodItemsAsync(sourceOrViewId, userId: userId, cancellationToken: cancellationToken).ConfigureAwait(false);
            return items.Any(i => string.Equals(i.Id, itemId, StringComparison.OrdinalIgnoreCase));
        }

        var series = await GetSeriesItemsAsync(sourceOrViewId, userId: userId, cancellationToken: cancellationToken).ConfigureAwait(false);
        return series.Any(i => string.Equals(i.Id, itemId, StringComparison.OrdinalIgnoreCase));
    }

    private static IptvSourcePublicDto MapPublicSource(IptvSourceConfig s, SourceViewConfig? view)
    {
        var catCount = view?.DisabledCategoryIds?.Count ?? s.DisabledCategoryIds?.Count ?? 0;
        var itemCount = view?.DisabledItemIds?.Count ?? s.DisabledItemIds?.Count ?? 0;
        var liveCount = (view?.DisabledCategoryIds ?? s.DisabledCategoryIds)?.Count(id => id.StartsWith("live:", StringComparison.OrdinalIgnoreCase)) ?? 0;
        var vodCount = (view?.DisabledCategoryIds ?? s.DisabledCategoryIds)?.Count(id => id.StartsWith("vod:", StringComparison.OrdinalIgnoreCase)) ?? 0;
        var seriesCount = (view?.DisabledCategoryIds ?? s.DisabledCategoryIds)?.Count(id => id.StartsWith("series:", StringComparison.OrdinalIgnoreCase)) ?? 0;

        return new IptvSourcePublicDto(
            Id: view?.Id ?? s.Id,
            Name: view is not null
                ? (string.IsNullOrWhiteSpace(view.Name) ? s.Name : view.Name)
                : (string.IsNullOrWhiteSpace(s.Name) ? s.Type.ToString() : s.Name),
            Type: s.Type.ToString().ToLowerInvariant(),
            Enabled: view?.Enabled ?? s.Enabled,
            SupportsVod: s.Type is IptvSourceType.Xtream or IptvSourceType.Stalker || IsAudiusSource(s),
            SupportsSeries: s.Type is IptvSourceType.Xtream or IptvSourceType.Stalker,
            SupportsEpg: s.Type is IptvSourceType.Xtream or IptvSourceType.Stalker || !string.IsNullOrWhiteSpace(s.EpgUrl),
            AutoEpg: s.AutoEpg,
            EpgUrl: s.EpgUrl ?? string.Empty,
            DisabledCategoryCount: catCount,
            DisabledLiveCount: liveCount,
            DisabledVodCount: vodCount,
            DisabledSeriesCount: seriesCount,
            BaseSourceId: s.Id,
            IsView: view is not null,
            DisabledItemCount: itemCount);
    }

    private static string NormalizeUserId(string? userId)
        => (userId ?? string.Empty).Replace("-", string.Empty, StringComparison.Ordinal).Trim();
}
