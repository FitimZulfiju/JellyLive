namespace Jellyfin.Plugin.JellyLive.Services;

public sealed class SourceCatalogService
{
    private readonly M3uSourceClient _m3uClient;
    private readonly XtreamClient _xtreamClient;
    private readonly StalkerClient? _stalkerClient;
    private readonly RadioBrowserClient _radioClient = new();
    private readonly AudiusClient _audiusClient = new();
    private readonly XmltvEpgService? _xmltvEpg;
    private readonly Func<IReadOnlyList<IptvSourceConfig>> _sourceProvider;
    private readonly Func<IReadOnlyList<SourceViewConfig>> _viewProvider;
    private readonly ConcurrentDictionary<string, CacheEntry<object>> _cache = new(StringComparer.OrdinalIgnoreCase);
    private readonly ConcurrentDictionary<string, SemaphoreSlim> _cacheLocks = new(StringComparer.OrdinalIgnoreCase);
    private readonly ConcurrentDictionary<string, int> _stalkerPageSizes = new(StringComparer.OrdinalIgnoreCase);
    private readonly ConcurrentDictionary<string, SourceSyncStatusDto> _syncStatus = new(StringComparer.OrdinalIgnoreCase);
    private readonly ConcurrentDictionary<string, CancellationTokenSource> _syncTokens = new(StringComparer.OrdinalIgnoreCase);
    // Which series an episode belongs to, so episodes of a hidden series stay hidden too
    private readonly ConcurrentDictionary<string, string> _episodeSeries = new(StringComparer.OrdinalIgnoreCase);

    public SourceCatalogService(M3uSourceClient m3uClient, XtreamClient xtreamClient, StalkerClient stalkerClient, XmltvEpgService xmltvEpg)
        : this(
            m3uClient,
            xtreamClient,
            stalkerClient,
            () => Plugin.Instance?.Configuration.Sources ?? [],
            () => Plugin.Instance?.Configuration.SourceViews ?? [],
            xmltvEpg)
    {
    }

    public SourceCatalogService(M3uSourceClient m3uClient, XtreamClient xtreamClient, StalkerClient stalkerClient)
        : this(
            m3uClient,
            xtreamClient,
            stalkerClient,
            () => Plugin.Instance?.Configuration.Sources ?? [],
            () => Plugin.Instance?.Configuration.SourceViews ?? [],
            null)
    {
    }

    public SourceCatalogService(
        M3uSourceClient m3uClient,
        XtreamClient xtreamClient,
        Func<IReadOnlyList<IptvSourceConfig>> sourceProvider)
        : this(m3uClient, xtreamClient, null, sourceProvider, () => [])
    {
    }

    public SourceCatalogService(
        M3uSourceClient m3uClient,
        XtreamClient xtreamClient,
        StalkerClient? stalkerClient,
        Func<IReadOnlyList<IptvSourceConfig>> sourceProvider)
        : this(m3uClient, xtreamClient, stalkerClient, sourceProvider, () => [])
    {
    }

    public SourceCatalogService(
        M3uSourceClient m3uClient,
        XtreamClient xtreamClient,
        StalkerClient? stalkerClient,
        Func<IReadOnlyList<IptvSourceConfig>> sourceProvider,
        Func<IReadOnlyList<SourceViewConfig>> viewProvider,
        XmltvEpgService? xmltvEpg = null,
        RadioBrowserClient? radioClient = null,
        AudiusClient? audiusClient = null)
    {
        _m3uClient = m3uClient;
        _xtreamClient = xtreamClient;
        _stalkerClient = stalkerClient;
        _radioClient = radioClient ?? new RadioBrowserClient();
        _audiusClient = audiusClient ?? new AudiusClient();
        _xmltvEpg = xmltvEpg;
        _sourceProvider = sourceProvider;
        _viewProvider = viewProvider;
    }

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

    public static bool IsRadioBrowserUrl(string? url)
        => !string.IsNullOrWhiteSpace(url) && url.Contains("radio-browser.info", StringComparison.OrdinalIgnoreCase);

    public static bool IsAudiusUrl(string? url)
        => !string.IsNullOrWhiteSpace(url) && url.Contains("audius.co", StringComparison.OrdinalIgnoreCase);

    public static bool IsRadioSource(IptvSourceConfig source)
        => source.Type == IptvSourceType.Custom && IsRadioBrowserUrl(source.Url);

    public static bool IsAudiusSource(IptvSourceConfig source)
        => source.Type == IptvSourceType.Custom && IsAudiusUrl(source.Url);

    private static string NormalizeUserId(string? userId)
        => (userId ?? string.Empty).Replace("-", string.Empty, StringComparison.Ordinal).Trim();

    public IptvSourceConfig? GetSourceById(string sourceId)
    {
        if (string.IsNullOrWhiteSpace(sourceId)) return null;
        return _sourceProvider().FirstOrDefault(s =>
            s.Enabled && string.Equals(s.Id, sourceId, StringComparison.OrdinalIgnoreCase));
    }

    public async Task<IReadOnlyList<SourceCategoryDto>> GetRawCategoriesAsync(
        string sourceId,
        string kind,
        CancellationToken cancellationToken = default)
    {
        var source = RequireSource(sourceId);
        var normKind = NormalizeKind(kind);

        if (source.Type == IptvSourceType.M3u)
        {
            if (normKind != "live") return [];
            var m3u = await GetM3uCatalogCachedAsync(source, cancellationToken).ConfigureAwait(false);
            return m3u.Categories;
        }

        if (source.Type == IptvSourceType.Xtream)
        {
            return await GetCachedAsync(
                source,
                $"cats:{normKind}",
                () => _xtreamClient.GetCategoriesAsync(source, normKind, cancellationToken)).ConfigureAwait(false);
        }

        if (source.Type == IptvSourceType.Stalker && _stalkerClient is not null)
        {
            return await GetCachedAsync(
                source,
                $"cats:{normKind}",
                () => _stalkerClient.GetCategoriesAsync(source, normKind, cancellationToken)).ConfigureAwait(false);
        }

        if (IsRadioSource(source))
        {
            if (normKind != "live") return [];
            var radio = await GetCachedAsync(
                source,
                "radio:catalog",
                () => _radioClient.GetCatalogAsync(source, cancellationToken: cancellationToken)).ConfigureAwait(false);
            return radio.Categories;
        }

        if (IsAudiusSource(source))
        {
            if (normKind != "vod") return [];
            var audius = await GetCachedAsync(
                source,
                "audius:catalog",
                () => _audiusClient.GetCatalogAsync(source, cancellationToken: cancellationToken)).ConfigureAwait(false);
            return audius.Categories;
        }

        throw new NotSupportedException($"Source type '{source.Type}' is not supported.");
    }

    public async Task<IReadOnlyList<SourceCategoryDto>> GetCategoriesAsync(
        string sourceId,
        string kind,
        CancellationToken cancellationToken = default,
        string? userId = null,
        UserSourceFilterConfig? userFilter = null)
    {
        var (source, view) = ResolveAccess(sourceId, userId);
        var normKind = NormalizeKind(kind);
        var cats = await GetRawCategoriesAsync(source.Id, normKind, cancellationToken).ConfigureAwait(false);
        return ApplyCategoryFilter(cats, source, view, normKind, userFilter);
    }

    public async Task<IReadOnlyList<object>> GetFilterCatalogAsync(
        string sourceId,
        string kind,
        CancellationToken cancellationToken = default,
        string? userId = null)
    {
        var normKind = NormalizeKind(kind);
        var allowedCats = await GetCategoriesAsync(sourceId, normKind, cancellationToken, userId).ConfigureAwait(false);
        var counts = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);

        if (normKind == "live")
        {
            var items = await GetLiveChannelsAsync(sourceId, null, null, cancellationToken, userId).ConfigureAwait(false);
            foreach (var it in items)
            {
                var cid = it.CategoryId ?? string.Empty;
                counts[cid] = counts.TryGetValue(cid, out var c) ? c + 1 : 1;
            }
        }
        else if (normKind == "series")
        {
            var items = await GetSeriesItemsAsync(sourceId, null, null, cancellationToken, userId).ConfigureAwait(false);
            foreach (var it in items)
            {
                var cid = it.CategoryId ?? string.Empty;
                counts[cid] = counts.TryGetValue(cid, out var c) ? c + 1 : 1;
            }
        }
        else
        {
            var items = await GetVodItemsAsync(sourceId, null, null, cancellationToken, userId).ConfigureAwait(false);
            foreach (var it in items)
            {
                var cid = it.CategoryId ?? string.Empty;
                counts[cid] = counts.TryGetValue(cid, out var c) ? c + 1 : 1;
            }
        }

        return allowedCats
            .Select(c => (object)new
            {
                id = c.Id,
                name = c.Name,
                kind = normKind,
                itemCount = counts.TryGetValue(c.Id, out var cnt) ? cnt : 0
            })
            .ToList();
    }

    public async Task<IReadOnlyList<object>> GetFilterItemsForCategoryAsync(
        string sourceId,
        string kind,
        string categoryId,
        CancellationToken cancellationToken = default,
        string? userId = null)
    {
        var normKind = NormalizeKind(kind);
        if (normKind == "live")
        {
            var items = await GetLiveChannelsAsync(sourceId, categoryId, null, cancellationToken, userId).ConfigureAwait(false);
            return items
                .Select(c => (object)new { id = c.Id, name = c.Name, categoryId = c.CategoryId, number = c.Number, kind = "live" })
                .ToList();
        }

        var vitems = normKind == "series"
            ? await GetSeriesItemsAsync(sourceId, categoryId, null, cancellationToken, userId).ConfigureAwait(false)
            : await GetVodItemsAsync(sourceId, categoryId, null, cancellationToken, userId).ConfigureAwait(false);

        return vitems
            .Select(i => (object)new { id = i.Id, name = i.Name, categoryId = i.CategoryId, year = i.Year, kind = normKind })
            .ToList();
    }

    public async Task<IReadOnlyList<object>> GetRawItemsForCategoryAsync(
        string sourceId,
        string kind,
        string categoryId,
        CancellationToken cancellationToken = default)
    {
        var source = RequireSource(sourceId);
        var normKind = NormalizeKind(kind);
        if (normKind == "live")
        {
            IReadOnlyList<SourceChannelDto> list;
            if (source.Type == IptvSourceType.M3u)
                list = (await GetM3uCatalogCachedAsync(source, cancellationToken).ConfigureAwait(false)).Channels;
            else if (source.Type == IptvSourceType.Xtream)
                list = await GetCachedAsync(source, "live:all", () => _xtreamClient.GetLiveStreamsAsync(source, null, cancellationToken)).ConfigureAwait(false);
            else if (source.Type == IptvSourceType.Stalker && _stalkerClient is not null)
                list = await GetCachedAsync(source, "live:all", () => _stalkerClient.GetLiveChannelsAsync(source, cancellationToken)).ConfigureAwait(false);
            else if (IsRadioSource(source))
                list = (await GetCachedAsync(source, "radio:catalog", () => _radioClient.GetCatalogAsync(source, cancellationToken: cancellationToken)).ConfigureAwait(false)).Channels;
            else
                return [];

            return list
                .Where(c => string.IsNullOrWhiteSpace(categoryId) || string.Equals(c.CategoryId, categoryId, StringComparison.OrdinalIgnoreCase))
                .Select(c => (object)new { id = c.Id, name = c.Name, categoryId = c.CategoryId, number = c.Number, kind = "live" })
                .ToList();
        }

        IReadOnlyList<SourceVodItemDto> vlist;
        if (normKind == "series")
        {
            vlist = source.Type == IptvSourceType.Xtream
                ? await GetCachedAsync(source, "series:all", () => _xtreamClient.GetSeriesAsync(source, null, cancellationToken)).ConfigureAwait(false)
                : (source.Type == IptvSourceType.Stalker && _stalkerClient is not null
                    ? await GetCachedAsync(source, "series:all", () => _stalkerClient.GetVodItemsAsync(source, "series", null, cancellationToken)).ConfigureAwait(false)
                    : []);
        }
        else
        {
            vlist = source.Type == IptvSourceType.Xtream
                ? await GetCachedAsync(source, "vod:all", () => _xtreamClient.GetVodStreamsAsync(source, null, cancellationToken)).ConfigureAwait(false)
                : (source.Type == IptvSourceType.Stalker && _stalkerClient is not null
                    ? await GetCachedAsync(source, "vod:all", () => _stalkerClient.GetVodItemsAsync(source, "vod", null, cancellationToken)).ConfigureAwait(false)
                    : (IsAudiusSource(source)
                        ? (await GetCachedAsync(source, "audius:catalog", () => _audiusClient.GetCatalogAsync(source, cancellationToken: cancellationToken)).ConfigureAwait(false)).Tracks
                        : []));
        }

        return vlist
            .Where(i => string.IsNullOrWhiteSpace(categoryId) || string.Equals(i.CategoryId, categoryId, StringComparison.OrdinalIgnoreCase))
            .Select(i => (object)new { id = i.Id, name = i.Name, categoryId = i.CategoryId, year = i.Year, kind = normKind })
            .ToList();
    }

    public async Task<IReadOnlyList<SourceChannelDto>> GetLiveChannelsAsync(
        string sourceId,
        string? categoryId = null,
        string? search = null,
        CancellationToken cancellationToken = default,
        string? userId = null,
        UserSourceFilterConfig? userFilter = null)
    {
        var (source, view) = ResolveAccess(sourceId, userId);
        IReadOnlyList<SourceChannelDto> list;

        if (source.Type == IptvSourceType.M3u)
        {
            var m3u = await GetM3uCatalogCachedAsync(source, cancellationToken).ConfigureAwait(false);
            list = m3u.Channels;
        }
        else if (source.Type == IptvSourceType.Xtream)
        {
            var fullLiveKey = $"{source.Id}:live:all";
            if (!string.IsNullOrWhiteSpace(categoryId)
                && (!_cache.TryGetValue(fullLiveKey, out var cachedLive) || (DateTimeOffset.UtcNow - cachedLive.CreatedAt) > TimeSpan.FromMinutes(Math.Clamp(source.CacheMinutes <= 0 ? 30 : source.CacheMinutes, 1, 1440))))
            {
                list = await _xtreamClient.GetLiveStreamsAsync(source, categoryId, cancellationToken).ConfigureAwait(false);
            }
            else
            {
                list = await GetCachedAsync(
                    source,
                    "live:all",
                    () => _xtreamClient.GetLiveStreamsAsync(source, null, cancellationToken)).ConfigureAwait(false);
            }
        }
        else if (source.Type == IptvSourceType.Stalker && _stalkerClient is not null)
        {
            list = await GetCachedAsync(
                source,
                "live:all",
                () => _stalkerClient.GetLiveChannelsAsync(source, cancellationToken)).ConfigureAwait(false);
        }
        else if (IsRadioSource(source))
        {
            list = (await GetCachedAsync(
                source,
                "radio:catalog",
                () => _radioClient.GetCatalogAsync(source, cancellationToken: cancellationToken)).ConfigureAwait(false)).Channels;
        }
        else if (IsAudiusSource(source))
        {
            return [];
        }
        else
        {
            throw new NotSupportedException($"Source type '{source.Type}' is not supported.");
        }

        IEnumerable<SourceChannelDto> filtered = list;
        if (HasEffectiveFilters(source, view, userFilter))
        {
            HashSet<string>? allowedCatIds = null;
            if (HasCategoryFilters(source, view, userFilter))
            {
                var allowedCats = await GetCategoriesAsync(sourceId, "live", cancellationToken, userId, userFilter).ConfigureAwait(false);
                allowedCatIds = allowedCats.Select(c => c.Id).ToHashSet(StringComparer.OrdinalIgnoreCase);
            }

            filtered = filtered.Where(c =>
                (allowedCatIds is null || allowedCatIds.Contains(c.CategoryId))
                && !IsItemExplicitlyDisabled(source, view, "live", c.Id, userFilter)
                && SourceFilterHelper.IsChannelNameAllowed(c.Name, source.ExcludeChannelPatterns));
        }

        if (!string.IsNullOrWhiteSpace(categoryId))
        {
            filtered = filtered.Where(c => string.Equals(c.CategoryId, categoryId, StringComparison.OrdinalIgnoreCase));
        }
        if (!string.IsNullOrWhiteSpace(search))
        {
            var q = search.Trim();
            filtered = filtered.Where(c =>
                c.Name.Contains(q, StringComparison.OrdinalIgnoreCase)
                || (c.Number?.Contains(q, StringComparison.OrdinalIgnoreCase) ?? false));
        }

        return filtered.ToList();
    }

    public async Task<SourceVodPageDto> GetVodPageAsync(
        string sourceId,
        string kind,
        string? categoryId = null,
        int page = 1,
        CancellationToken cancellationToken = default,
        string? userId = null,
        UserSourceFilterConfig? userFilter = null)
    {
        var (source, view) = ResolveAccess(sourceId, userId);
        var normKind = string.Equals(kind, "series", StringComparison.OrdinalIgnoreCase) ? "series" : "vod";
        var safePage = Math.Max(1, page);

        if (source.Type == IptvSourceType.Stalker && _stalkerClient is not null)
        {
            const int targetPageSize = 60;
            HashSet<string>? allowedCatIds = null;
            if (HasCategoryFilters(source, view, userFilter))
            {
                var allowedCats = await GetCategoriesAsync(sourceId, normKind, cancellationToken, userId, userFilter).ConfigureAwait(false);
                allowedCatIds = allowedCats.Select(c => c.Id).ToHashSet(StringComparer.OrdinalIgnoreCase);
                if (!string.IsNullOrWhiteSpace(categoryId) && !allowedCatIds.Contains(categoryId))
                {
                    return new SourceVodPageDto([], 0, safePage, targetPageSize, false);
                }
            }

            var psKey = $"{source.Id}:{normKind}:{categoryId ?? "*"}";
            SourceVodPageDto? first = null;
            if (!_stalkerPageSizes.TryGetValue(psKey, out var portalPageSize) || portalPageSize <= 0)
            {
                first = await _stalkerClient.GetVodPageAsync(source, normKind, categoryId, 1, cancellationToken).ConfigureAwait(false);
                portalPageSize = Math.Max(1, first.PageSize);
                _stalkerPageSizes[psKey] = portalPageSize;
            }

            var globalSkip = (safePage - 1) * targetPageSize;
            var startPortalPage = (globalSkip / portalPageSize) + 1;
            var skipInFirst = globalSkip % portalPageSize;
            var pagesNeeded = (int)Math.Ceiling((skipInFirst + targetPageSize) / (double)portalPageSize);

            var pageNumbers = Enumerable.Range(startPortalPage, pagesNeeded).ToArray();
            var fetched = await Task.WhenAll(pageNumbers.Select(p =>
                p == 1 && first is not null
                    ? Task.FromResult(first)
                    : _stalkerClient.GetVodPageAsync(source, normKind, categoryId, p, cancellationToken))).ConfigureAwait(false);

            var aggregated = new List<SourceVodItemDto>(targetPageSize);
            var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var totalItems = first?.TotalItems ?? 0;
            var hasMore = false;

            for (var idx = 0; idx < fetched.Length; idx++)
            {
                var pg = fetched[idx];
                totalItems = Math.Max(totalItems, pg.TotalItems);
                var batch = idx == 0 && skipInFirst > 0 ? pg.Items.Skip(skipInFirst) : pg.Items;
                foreach (var item in batch)
                {
                    if (seen.Add(item.Id))
                    {
                        aggregated.Add(item);
                        if (aggregated.Count >= targetPageSize) break;
                    }
                }
                hasMore = globalSkip + aggregated.Count < totalItems;
                if (aggregated.Count >= targetPageSize || !pg.HasMore || pg.Items.Count == 0) break;
            }

            if (HasEffectiveFilters(source, view, userFilter))
            {
                aggregated = aggregated.Where(i =>
                    (allowedCatIds is null || !string.IsNullOrWhiteSpace(categoryId) || allowedCatIds.Contains(i.CategoryId))
                    && !IsItemExplicitlyDisabled(source, view, normKind, i.Id, userFilter)
                    && SourceFilterHelper.IsChannelNameAllowed(i.Name, source.ExcludeChannelPatterns)).ToList();
            }

            return new SourceVodPageDto(aggregated, totalItems, safePage, targetPageSize, hasMore);
        }

        // Fast first-page path for Xtream: when the full VOD/Series catalog isn't cached yet,
        // return the first allowed category immediately and warm the full catalog in the background
        // so the UI never blocks on downloading tens of thousands of titles.
        const int pageSize = 60;
        if (source.Type == IptvSourceType.Xtream
            && safePage == 1
            && string.IsNullOrWhiteSpace(categoryId))
        {
            var fullKeySuffix = normKind == "series" ? "series:all" : "vod:all";
            var fullCacheKey = $"{source.Id}:{fullKeySuffix}";
            if (!_cache.TryGetValue(fullCacheKey, out var cachedFull) || (DateTimeOffset.UtcNow - cachedFull.CreatedAt) > TimeSpan.FromMinutes(Math.Clamp(source.CacheMinutes <= 0 ? 30 : source.CacheMinutes, 1, 1440)))
            {
                var allowedCats = await GetCategoriesAsync(sourceId, normKind, cancellationToken, userId, userFilter).ConfigureAwait(false);
                if (allowedCats.Count > 0)
                {
                    var firstCatId = allowedCats[0].Id;
                    var firstCatItems = normKind == "series"
                        ? await _xtreamClient.GetSeriesAsync(source, firstCatId, cancellationToken).ConfigureAwait(false)
                        : await _xtreamClient.GetVodStreamsAsync(source, firstCatId, cancellationToken).ConfigureAwait(false);
                    var filteredFirst = await ApplyVodFilterAsync(sourceId, source, view, normKind, firstCatItems, firstCatId, null, cancellationToken, userId, userFilter).ConfigureAwait(false);
                    var fastSlice = filteredFirst.Take(pageSize).ToList();
                    _ = Task.Run(async () =>
                    {
                        try
                        {
                            if (normKind == "series")
                                await GetSeriesItemsAsync(sourceId, null, null, CancellationToken.None, userId, userFilter).ConfigureAwait(false);
                            else
                                await GetVodItemsAsync(sourceId, null, null, CancellationToken.None, userId, userFilter).ConfigureAwait(false);
                        }
                        catch
                        {
                            // Best-effort background warmup
                        }
                    });
                    return new SourceVodPageDto(
                        fastSlice,
                        filteredFirst.Count,
                        1,
                        pageSize,
                        HasMore: allowedCats.Count > 1 || filteredFirst.Count > pageSize);
                }
            }
        }

        var all = normKind == "series"
            ? await GetSeriesItemsAsync(sourceId, categoryId, null, cancellationToken, userId, userFilter).ConfigureAwait(false)
            : await GetVodItemsAsync(sourceId, categoryId, null, cancellationToken, userId, userFilter).ConfigureAwait(false);
        var skip = (safePage - 1) * pageSize;
        var slice = all.Skip(skip).Take(pageSize).ToList();
        return new SourceVodPageDto(slice, all.Count, safePage, pageSize, skip + slice.Count < all.Count);
    }

    public async Task<IReadOnlyList<SourceVodItemDto>> GetVodItemsAsync(
        string sourceId,
        string? categoryId = null,
        string? search = null,
        CancellationToken cancellationToken = default,
        string? userId = null,
        UserSourceFilterConfig? userFilter = null)
    {
        var (source, view) = ResolveAccess(sourceId, userId);
        IReadOnlyList<SourceVodItemDto> list;
        if (source.Type == IptvSourceType.Xtream)
        {
            list = await GetCachedAsync(
                source,
                "vod:all",
                () => _xtreamClient.GetVodStreamsAsync(source, null, cancellationToken)).ConfigureAwait(false);
        }
        else if (source.Type == IptvSourceType.Stalker && _stalkerClient is not null)
        {
            list = await GetCachedAsync(
                source,
                "vod:all",
                () => _stalkerClient.GetVodItemsAsync(source, "vod", null, cancellationToken)).ConfigureAwait(false);
        }
        else if (IsAudiusSource(source))
        {
            list = (await GetCachedAsync(
                source,
                "audius:catalog",
                () => _audiusClient.GetCatalogAsync(source, cancellationToken: cancellationToken)).ConfigureAwait(false)).Tracks;
        }
        else
        {
            return [];
        }

        return await ApplyVodFilterAsync(sourceId, source, view, "vod", list, categoryId, search, cancellationToken, userId, userFilter).ConfigureAwait(false);
    }

    public async Task<IReadOnlyList<SourceVodItemDto>> GetSeriesItemsAsync(
        string sourceId,
        string? categoryId = null,
        string? search = null,
        CancellationToken cancellationToken = default,
        string? userId = null,
        UserSourceFilterConfig? userFilter = null)
    {
        var (source, view) = ResolveAccess(sourceId, userId);
        IReadOnlyList<SourceVodItemDto> list;
        if (source.Type == IptvSourceType.Xtream)
        {
            list = await GetCachedAsync(
                source,
                "series:all",
                () => _xtreamClient.GetSeriesAsync(source, null, cancellationToken)).ConfigureAwait(false);
        }
        else if (source.Type == IptvSourceType.Stalker && _stalkerClient is not null)
        {
            list = await GetCachedAsync(
                source,
                "series:all",
                () => _stalkerClient.GetVodItemsAsync(source, "series", null, cancellationToken)).ConfigureAwait(false);
        }
        else
        {
            return [];
        }

        return await ApplyVodFilterAsync(sourceId, source, view, "series", list, categoryId, search, cancellationToken, userId, userFilter).ConfigureAwait(false);
    }

    public async Task<SourceSeriesInfoDto?> GetSeriesInfoAsync(
        string sourceId,
        string seriesId,
        CancellationToken cancellationToken = default,
        string? userId = null)
    {
        var (source, _) = ResolveAccess(sourceId, userId);
        if (source.Type != IptvSourceType.Xtream && source.Type != IptvSourceType.Stalker)
        {
            return null;
        }

        if (!await IsItemAllowedForUserAsync(sourceId, "series", seriesId, userId, cancellationToken).ConfigureAwait(false))
        {
            return null;
        }

        var info = source.Type == IptvSourceType.Stalker && _stalkerClient is not null
            ? await _stalkerClient.GetSeriesInfoAsync(source, seriesId, cancellationToken).ConfigureAwait(false)
            : await _xtreamClient.GetSeriesInfoAsync(source, seriesId, cancellationToken).ConfigureAwait(false);

        foreach (var episode in info?.Seasons.SelectMany(s => s.Episodes) ?? [])
        {
            _episodeSeries[$"{source.Id}|{episode.Id}"] = seriesId;
        }

        return info;
    }

    public async Task<IReadOnlyList<SourceEpgEntryDto>> GetShortEpgAsync(
        string sourceId,
        string streamId,
        int limit = 12,
        CancellationToken cancellationToken = default,
        string? userId = null)
    {
        var (source, _) = ResolveAccess(sourceId, userId);
        if (!source.AutoEpg)
        {
            return [];
        }

        if (!await IsItemAllowedForUserAsync(sourceId, "live", streamId, userId, cancellationToken).ConfigureAwait(false))
        {
            return [];
        }

        if (source.Type == IptvSourceType.Xtream)
        {
            return await _xtreamClient.GetShortEpgAsync(source, streamId, limit, cancellationToken).ConfigureAwait(false);
        }

        if (source.Type == IptvSourceType.M3u && _xmltvEpg is not null)
        {
            var m3u = await GetM3uCatalogCachedAsync(source, cancellationToken).ConfigureAwait(false);
            var epgUrls = new List<string>();
            if (!string.IsNullOrWhiteSpace(source.EpgUrl))
            {
                epgUrls.Add(source.EpgUrl.Trim());
            }
            if (m3u.EpgUrls is not null)
            {
                epgUrls.AddRange(m3u.EpgUrls);
            }
            if (epgUrls.Count == 0)
            {
                return [];
            }

            var channel = m3u.Channels.FirstOrDefault(c => string.Equals(c.Id, streamId, StringComparison.OrdinalIgnoreCase));
            if (channel is null)
            {
                return [];
            }

            var snapshot = await _xmltvEpg.GetEpgFromUrlsAsync(epgUrls, forceRefresh: false, cancellationToken).ConfigureAwait(false);
            var now = DateTimeOffset.UtcNow;
            List<EpgProgramDto>? found = null;
            if (!string.IsNullOrWhiteSpace(channel.TvgId))
            {
                var tvgKey = XmltvEpgService.NormalizeChannelKey(channel.TvgId);
                if (snapshot.ByNormalizedName.TryGetValue(tvgKey, out var byTvg) && byTvg.Count > 0)
                {
                    found = byTvg;
                }
            }
            if (found is null && !string.IsNullOrWhiteSpace(channel.Name))
            {
                var nameKey = XmltvEpgService.NormalizeChannelKey(channel.Name);
                if (snapshot.ByNormalizedName.TryGetValue(nameKey, out var byName) && byName.Count > 0)
                {
                    found = byName;
                }
            }

            if (found is null || found.Count == 0)
            {
                return [];
            }

            return found
                .Where(p => p.EndDate > now)
                .Take(Math.Clamp(limit, 1, 50))
                .Select(p => new SourceEpgEntryDto(p.Title, p.Overview, p.StartDate, p.EndDate))
                .ToList();
        }

        return [];
    }

    public Task<SourceTestResultDto> TestSourceAsync(IptvSourceConfig config, CancellationToken cancellationToken = default)
    {
        return config.Type switch
        {
            IptvSourceType.M3u => _m3uClient.TestAsync(config, cancellationToken),
            IptvSourceType.Xtream => _xtreamClient.TestAccountAsync(config, cancellationToken),
            IptvSourceType.Stalker when _stalkerClient is not null => _stalkerClient.TestAccountAsync(config, cancellationToken),
            IptvSourceType.Custom when IsRadioSource(config) => _radioClient.TestAsync(config, cancellationToken),
            IptvSourceType.Custom when IsAudiusSource(config) => _audiusClient.TestAsync(config, cancellationToken),
            _ => Task.FromResult(new SourceTestResultDto(false, $"Source type '{config.Type}' is not supported."))
        };
    }

    public async Task<string?> ResolveRadioStreamAsync(string sourceId, string stationUuid, CancellationToken cancellationToken = default)
    {
        var source = GetSourceById(sourceId);
        if (source is null || !IsRadioSource(source)) return null;
        return await _radioClient.ResolveStreamUrlAsync(source, stationUuid, cancellationToken).ConfigureAwait(false);
    }

    public string? ResolveAudiusStream(string sourceId, string trackId)
    {
        var source = GetSourceById(sourceId);
        if (source is null || !IsAudiusSource(source)) return null;
        return _audiusClient.ResolveStreamUrl(source, trackId);
    }

    public async Task<string?> ResolveStalkerEpisodeAsync(
        string sourceId,
        string episodeId,
        CancellationToken cancellationToken = default)
    {
        var source = GetSourceById(sourceId);
        if (source is null || source.Type != IptvSourceType.Stalker || _stalkerClient is null)
        {
            return null;
        }

        return await _stalkerClient.ResolveSeriesEpisodeAsync(source, episodeId, cancellationToken).ConfigureAwait(false);
    }

    public async Task<string?> ResolveStalkerStreamAsync(
        string sourceId,
        string kind,
        string cmd,
        CancellationToken cancellationToken = default,
        string? fallbackStreamId = null)
    {
        var source = GetSourceById(sourceId);
        if (source is null || source.Type != IptvSourceType.Stalker || _stalkerClient is null)
        {
            return null;
        }

        return await _stalkerClient.CreateLinkAsync(source, kind, cmd, cancellationToken, fallbackStreamId).ConfigureAwait(false);
    }

    public SourceSyncStatusDto GetSyncStatus(string sourceId)
        => _syncStatus.TryGetValue(sourceId, out var status)
            ? status
            : new SourceSyncStatusDto(sourceId, "idle", "Idle", 0, string.Empty);

    public bool CancelSync(string sourceId)
    {
        if (_syncTokens.TryRemove(sourceId, out var cts))
        {
            try { cts.Cancel(); } catch { /* noop */ }
            _syncStatus[sourceId] = new SourceSyncStatusDto(sourceId, "cancelled", "Sync stopped", 0, "Cancelled by admin.");
            return true;
        }
        return false;
    }

    public async Task PrewarmSourceAsync(string sourceId, CancellationToken cancellationToken = default)
    {
        // Cancel any previous sync for this source
        if (_syncTokens.TryRemove(sourceId, out var oldCts))
        {
            try { oldCts.Cancel(); oldCts.Dispose(); } catch { /* noop */ }
        }

        using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        _syncTokens[sourceId] = cts;
        var ct = cts.Token;

        try
        {
            _syncStatus[sourceId] = new SourceSyncStatusDto(sourceId, "running", "Fetching live categories...", 20, "Preparing faster source switching for the next visit.");
            var cats = await GetCategoriesAsync(sourceId, "live", ct).ConfigureAwait(false);
            ct.ThrowIfCancellationRequested();

            _syncStatus[sourceId] = new SourceSyncStatusDto(sourceId, "running", "Fetching live channels...", 60, $"{cats.Count:N0} categories loaded.");
            var channels = await GetLiveChannelsAsync(sourceId, cancellationToken: ct).ConfigureAwait(false);
            ct.ThrowIfCancellationRequested();

            _syncStatus[sourceId] = new SourceSyncStatusDto(sourceId, "done", "Source synced", 100, $"{channels.Count:N0} channels across {cats.Count:N0} categories ready.");
        }
        catch (OperationCanceledException)
        {
            _syncStatus[sourceId] = new SourceSyncStatusDto(sourceId, "cancelled", "Sync stopped", 0, "Cancelled by admin.");
        }
        catch (Exception ex)
        {
            _syncStatus[sourceId] = new SourceSyncStatusDto(sourceId, "error", "Sync failed", 100, ex.Message);
        }
        finally
        {
            if (_syncTokens.TryGetValue(sourceId, out var current) && ReferenceEquals(current, cts))
            {
                _syncTokens.TryRemove(sourceId, out _);
            }
        }
    }

    public void InvalidateSource(string? sourceId = null)
    {
        if (string.IsNullOrWhiteSpace(sourceId))
        {
            _cache.Clear();
            _stalkerPageSizes.Clear();
            _syncStatus.Clear();
            return;
        }

        // Views share the cache of their base source
        sourceId = GetViewById(sourceId)?.SourceId ?? sourceId;
        _stalkerClient?.InvalidateSource(sourceId);
        _syncStatus.TryRemove(sourceId, out _);
        var prefix = $"{sourceId}:";
        foreach (var key in _cache.Keys.Where(k => k.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)).ToList())
        {
            _cache.TryRemove(key, out _);
        }
        foreach (var key in _stalkerPageSizes.Keys.Where(k => k.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)).ToList())
        {
            _stalkerPageSizes.TryRemove(key, out _);
        }
    }

    private async Task<M3uSourceCatalog> GetM3uCatalogCachedAsync(IptvSourceConfig source, CancellationToken cancellationToken)
    {
        return await GetCachedAsync(
            source,
            "m3u:catalog",
            () => _m3uClient.FetchCatalogAsync(source, cancellationToken)).ConfigureAwait(false);
    }

    private async Task<T> GetCachedAsync<T>(IptvSourceConfig source, string keySuffix, Func<Task<T>> loader) where T : class
    {
        var cacheKey = $"{source.Id}:{keySuffix}";
        var ttl = TimeSpan.FromMinutes(Math.Clamp(source.CacheMinutes, 1, 1440));
        if (_cache.TryGetValue(cacheKey, out var existing) && (DateTimeOffset.UtcNow - existing.CreatedAt) < ttl && existing.Value is T typed)
        {
            return typed;
        }

        var gate = _cacheLocks.GetOrAdd(cacheKey, _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync().ConfigureAwait(false);
        try
        {
            if (_cache.TryGetValue(cacheKey, out existing) && (DateTimeOffset.UtcNow - existing.CreatedAt) < ttl && existing.Value is T typedAfterWait)
            {
                return typedAfterWait;
            }

            var value = await loader().ConfigureAwait(false);
            _cache[cacheKey] = new CacheEntry<object>(DateTimeOffset.UtcNow, value);
            return value;
        }
        finally
        {
            gate.Release();
        }
    }

    private IptvSourceConfig RequireSource(string sourceId)
        => GetSourceById(sourceId) ?? throw new KeyNotFoundException($"Source '{sourceId}' not found or disabled.");

    private static string NormalizeKind(string kind) => (kind ?? "live").Trim().ToLowerInvariant() switch
    {
        "vod" or "movie" or "movies" => "vod",
        "series" or "tvshows" or "shows" => "series",
        _ => "live"
    };

    private static bool HasCategoryFilters(IptvSourceConfig source, SourceViewConfig? view, UserSourceFilterConfig? userFilter = null)
        => !string.IsNullOrWhiteSpace(source.IncludeCategories)
            || !string.IsNullOrWhiteSpace(source.ExcludeCategories)
            || (source.DisabledCategoryIds is { Count: > 0 })
            || (view?.DisabledCategoryIds is { Count: > 0 })
            || (userFilter?.DisabledCategoryIds is { Count: > 0 });

    private static bool HasSeriesFilters(IptvSourceConfig source, SourceViewConfig? view)
    {
        static bool ConcernsSeries(List<string>? ids) => ids?.Any(id =>
            !id.StartsWith("live:", StringComparison.OrdinalIgnoreCase)
            && !id.StartsWith("vod:", StringComparison.OrdinalIgnoreCase)) ?? false;

        return !string.IsNullOrWhiteSpace(source.IncludeCategories)
            || !string.IsNullOrWhiteSpace(source.ExcludeCategories)
            || !string.IsNullOrWhiteSpace(source.ExcludeChannelPatterns)
            || ConcernsSeries(source.DisabledCategoryIds)
            || ConcernsSeries(source.DisabledItemIds)
            || ConcernsSeries(view?.DisabledCategoryIds)
            || ConcernsSeries(view?.DisabledItemIds);
    }

    private static bool HasEffectiveFilters(IptvSourceConfig source, SourceViewConfig? view, UserSourceFilterConfig? userFilter = null)
        => HasCategoryFilters(source, view, userFilter)
            || !string.IsNullOrWhiteSpace(source.ExcludeChannelPatterns)
            || (source.DisabledItemIds is { Count: > 0 })
            || (view?.DisabledItemIds is { Count: > 0 })
            || (userFilter?.DisabledItemIds is { Count: > 0 });

    private static bool IsItemExplicitlyDisabled(IptvSourceConfig source, SourceViewConfig? view, string normKind, string itemId, UserSourceFilterConfig? userFilter = null)
    {
        var key = $"{normKind}:{itemId}";
        if (source.DisabledItemIds is { Count: > 0 }
            && source.DisabledItemIds.Any(id => string.Equals(id, key, StringComparison.OrdinalIgnoreCase) || string.Equals(id, itemId, StringComparison.OrdinalIgnoreCase)))
        {
            return true;
        }

        if (view?.DisabledItemIds is { Count: > 0 }
            && view.DisabledItemIds.Any(id => string.Equals(id, key, StringComparison.OrdinalIgnoreCase) || string.Equals(id, itemId, StringComparison.OrdinalIgnoreCase)))
        {
            return true;
        }

        if (userFilter?.DisabledItemIds is { Count: > 0 }
            && userFilter.DisabledItemIds.Any(id => string.Equals(id, key, StringComparison.OrdinalIgnoreCase) || string.Equals(id, itemId, StringComparison.OrdinalIgnoreCase)))
        {
            return true;
        }

        return false;
    }

    private static IReadOnlyList<SourceCategoryDto> ApplyCategoryFilter(
        IReadOnlyList<SourceCategoryDto> categories,
        IptvSourceConfig source,
        SourceViewConfig? view,
        string normKind,
        UserSourceFilterConfig? userFilter = null)
    {
        if (!HasCategoryFilters(source, view, userFilter))
        {
            return categories;
        }

        var disabled = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        if (source.DisabledCategoryIds is { Count: > 0 })
        {
            foreach (var d in source.DisabledCategoryIds) disabled.Add(d);
        }
        if (view?.DisabledCategoryIds is { Count: > 0 })
        {
            foreach (var d in view.DisabledCategoryIds) disabled.Add(d);
        }
        if (userFilter?.DisabledCategoryIds is { Count: > 0 })
        {
            foreach (var d in userFilter.DisabledCategoryIds) disabled.Add(d);
        }

        return categories
            .Where(c =>
                (!disabled.Contains($"{normKind}:{c.Id}") && !disabled.Contains(c.Id))
                && SourceFilterHelper.IsCategoryAllowed(c.Name, source.IncludeCategories, source.ExcludeCategories))
            .ToList();
    }

    private async Task<IReadOnlyList<SourceVodItemDto>> ApplyVodFilterAsync(
        string sourceId,
        IptvSourceConfig source,
        SourceViewConfig? view,
        string kind,
        IReadOnlyList<SourceVodItemDto> list,
        string? categoryId,
        string? search,
        CancellationToken cancellationToken,
        string? userId = null,
        UserSourceFilterConfig? userFilter = null)
    {
        IEnumerable<SourceVodItemDto> filtered = list;
        if (HasEffectiveFilters(source, view, userFilter))
        {
            HashSet<string>? allowedCatIds = null;
            if (HasCategoryFilters(source, view, userFilter))
            {
                var allowedCats = await GetCategoriesAsync(sourceId, kind, cancellationToken, userId, userFilter).ConfigureAwait(false);
                allowedCatIds = allowedCats.Select(c => c.Id).ToHashSet(StringComparer.OrdinalIgnoreCase);
            }

            filtered = filtered.Where(i =>
                (allowedCatIds is null || allowedCatIds.Contains(i.CategoryId))
                && !IsItemExplicitlyDisabled(source, view, kind, i.Id, userFilter)
                && SourceFilterHelper.IsChannelNameAllowed(i.Name, source.ExcludeChannelPatterns));
        }

        return FilterVodItems(filtered.ToList(), categoryId, search);
    }

    private static List<SourceVodItemDto> FilterVodItems(IReadOnlyList<SourceVodItemDto> list, string? categoryId, string? search)
    {
        IEnumerable<SourceVodItemDto> filtered = list;
        if (!string.IsNullOrWhiteSpace(categoryId))
        {
            filtered = filtered.Where(i => string.Equals(i.CategoryId, categoryId, StringComparison.OrdinalIgnoreCase));
        }
        if (!string.IsNullOrWhiteSpace(search))
        {
            var q = search.Trim();
            filtered = filtered.Where(i => i.Name.Contains(q, StringComparison.OrdinalIgnoreCase));
        }

        return filtered.ToList();
    }

    private sealed record CacheEntry<T>(DateTimeOffset CreatedAt, T Value);
}
