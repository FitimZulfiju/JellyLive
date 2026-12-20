namespace Jellyfin.Plugin.JellyLive.Services;

public sealed class SourceCatalogService
{
    private readonly M3uSourceClient _m3uClient;
    private readonly XtreamClient _xtreamClient;
    private readonly StalkerClient? _stalkerClient;
    private readonly Func<IReadOnlyList<IptvSourceConfig>> _sourceProvider;
    private readonly ConcurrentDictionary<string, CacheEntry<object>> _cache = new(StringComparer.OrdinalIgnoreCase);
    private readonly ConcurrentDictionary<string, SourceSyncStatusDto> _syncStatus = new(StringComparer.OrdinalIgnoreCase);
    private readonly ConcurrentDictionary<string, CancellationTokenSource> _syncTokens = new(StringComparer.OrdinalIgnoreCase);

    public SourceCatalogService(M3uSourceClient m3uClient, XtreamClient xtreamClient, StalkerClient stalkerClient)
        : this(m3uClient, xtreamClient, stalkerClient, () => Plugin.Instance?.Configuration.Sources ?? [])
    {
    }

    public SourceCatalogService(
        M3uSourceClient m3uClient,
        XtreamClient xtreamClient,
        Func<IReadOnlyList<IptvSourceConfig>> sourceProvider)
        : this(m3uClient, xtreamClient, null, sourceProvider)
    {
    }

    public SourceCatalogService(
        M3uSourceClient m3uClient,
        XtreamClient xtreamClient,
        StalkerClient? stalkerClient,
        Func<IReadOnlyList<IptvSourceConfig>> sourceProvider)
    {
        _m3uClient = m3uClient;
        _xtreamClient = xtreamClient;
        _stalkerClient = stalkerClient;
        _sourceProvider = sourceProvider;
    }

    public IReadOnlyList<IptvSourcePublicDto> GetPublicSources()
    {
        return _sourceProvider()
            .Where(s => s is not null && !string.IsNullOrWhiteSpace(s.Id))
            .Select(s => new IptvSourcePublicDto(
                Id: s.Id,
                Name: string.IsNullOrWhiteSpace(s.Name) ? s.Type.ToString() : s.Name,
                Type: s.Type.ToString().ToLowerInvariant(),
                Enabled: s.Enabled,
                SupportsVod: s.Type is IptvSourceType.Xtream or IptvSourceType.Stalker,
                SupportsSeries: s.Type is IptvSourceType.Xtream or IptvSourceType.Stalker,
                SupportsEpg: s.Type is IptvSourceType.Xtream or IptvSourceType.Stalker || !string.IsNullOrWhiteSpace(s.EpgUrl),
                AutoEpg: s.AutoEpg,
                EpgUrl: s.EpgUrl ?? string.Empty,
                DisabledCategoryCount: s.DisabledCategoryIds?.Count ?? 0,
                DisabledLiveCount: s.DisabledCategoryIds?.Count(id => id.StartsWith("live:", StringComparison.OrdinalIgnoreCase)) ?? 0,
                DisabledVodCount: s.DisabledCategoryIds?.Count(id => id.StartsWith("vod:", StringComparison.OrdinalIgnoreCase)) ?? 0,
                DisabledSeriesCount: s.DisabledCategoryIds?.Count(id => id.StartsWith("series:", StringComparison.OrdinalIgnoreCase)) ?? 0))
            .ToList();
    }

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

        throw new NotSupportedException($"Source type '{source.Type}' is not supported.");
    }

    public async Task<IReadOnlyList<SourceCategoryDto>> GetCategoriesAsync(
        string sourceId,
        string kind,
        CancellationToken cancellationToken = default)
    {
        var source = RequireSource(sourceId);
        var normKind = NormalizeKind(kind);
        var cats = await GetRawCategoriesAsync(sourceId, normKind, cancellationToken).ConfigureAwait(false);
        return ApplyCategoryFilter(cats, source, normKind);
    }

    public async Task<IReadOnlyList<SourceChannelDto>> GetLiveChannelsAsync(
        string sourceId,
        string? categoryId = null,
        string? search = null,
        CancellationToken cancellationToken = default)
    {
        var source = RequireSource(sourceId);
        IReadOnlyList<SourceChannelDto> list;

        if (source.Type == IptvSourceType.M3u)
        {
            var m3u = await GetM3uCatalogCachedAsync(source, cancellationToken).ConfigureAwait(false);
            list = m3u.Channels;
        }
        else if (source.Type == IptvSourceType.Xtream)
        {
            list = await GetCachedAsync(
                source,
                "live:all",
                () => _xtreamClient.GetLiveStreamsAsync(source, null, cancellationToken)).ConfigureAwait(false);
        }
        else if (source.Type == IptvSourceType.Stalker && _stalkerClient is not null)
        {
            list = await GetCachedAsync(
                source,
                "live:all",
                () => _stalkerClient.GetLiveChannelsAsync(source, cancellationToken)).ConfigureAwait(false);
        }
        else
        {
            throw new NotSupportedException($"Source type '{source.Type}' is not supported.");
        }

        IEnumerable<SourceChannelDto> filtered = list;
        if (HasCategoryOrNameFilters(source))
        {
            HashSet<string>? allowedCatIds = null;
            if (HasCategoryFilters(source))
            {
                var allowedCats = await GetCategoriesAsync(sourceId, "live", cancellationToken).ConfigureAwait(false);
                allowedCatIds = allowedCats.Select(c => c.Id).ToHashSet(StringComparer.OrdinalIgnoreCase);
            }

            filtered = filtered.Where(c =>
                (allowedCatIds is null || allowedCatIds.Contains(c.CategoryId))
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
        CancellationToken cancellationToken = default)
    {
        var source = RequireSource(sourceId);
        var normKind = string.Equals(kind, "series", StringComparison.OrdinalIgnoreCase) ? "series" : "vod";
        var safePage = Math.Max(1, page);

        if (source.Type == IptvSourceType.Stalker && _stalkerClient is not null)
        {
            var pg = await _stalkerClient.GetVodPageAsync(source, normKind, categoryId, safePage, cancellationToken).ConfigureAwait(false);
            if (!string.IsNullOrWhiteSpace(source.ExcludeChannelPatterns))
            {
                var cleaned = pg.Items.Where(i => SourceFilterHelper.IsChannelNameAllowed(i.Name, source.ExcludeChannelPatterns)).ToList();
                return pg with { Items = cleaned };
            }
            return pg;
        }

        var all = normKind == "series"
            ? await GetSeriesItemsAsync(sourceId, categoryId, null, cancellationToken).ConfigureAwait(false)
            : await GetVodItemsAsync(sourceId, categoryId, null, cancellationToken).ConfigureAwait(false);
        const int pageSize = 60;
        var skip = (safePage - 1) * pageSize;
        var slice = all.Skip(skip).Take(pageSize).ToList();
        return new SourceVodPageDto(slice, all.Count, safePage, pageSize, skip + slice.Count < all.Count);
    }

    public async Task<IReadOnlyList<SourceVodItemDto>> GetVodItemsAsync(
        string sourceId,
        string? categoryId = null,
        string? search = null,
        CancellationToken cancellationToken = default)
    {
        var source = RequireSource(sourceId);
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
        else
        {
            return [];
        }

        return await ApplyVodFilterAsync(sourceId, source, "vod", list, categoryId, search, cancellationToken).ConfigureAwait(false);
    }

    public async Task<IReadOnlyList<SourceVodItemDto>> GetSeriesItemsAsync(
        string sourceId,
        string? categoryId = null,
        string? search = null,
        CancellationToken cancellationToken = default)
    {
        var source = RequireSource(sourceId);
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

        return await ApplyVodFilterAsync(sourceId, source, "series", list, categoryId, search, cancellationToken).ConfigureAwait(false);
    }

    public async Task<SourceSeriesInfoDto?> GetSeriesInfoAsync(
        string sourceId,
        string seriesId,
        CancellationToken cancellationToken = default)
    {
        var source = RequireSource(sourceId);
        if (source.Type != IptvSourceType.Xtream)
        {
            return null;
        }

        return await _xtreamClient.GetSeriesInfoAsync(source, seriesId, cancellationToken).ConfigureAwait(false);
    }

    public async Task<IReadOnlyList<SourceEpgEntryDto>> GetShortEpgAsync(
        string sourceId,
        string streamId,
        int limit = 12,
        CancellationToken cancellationToken = default)
    {
        var source = RequireSource(sourceId);
        if (!source.AutoEpg || source.Type != IptvSourceType.Xtream)
        {
            return [];
        }

        return await _xtreamClient.GetShortEpgAsync(source, streamId, limit, cancellationToken).ConfigureAwait(false);
    }

    public Task<SourceTestResultDto> TestSourceAsync(IptvSourceConfig config, CancellationToken cancellationToken = default)
    {
        return config.Type switch
        {
            IptvSourceType.M3u => _m3uClient.TestAsync(config, cancellationToken),
            IptvSourceType.Xtream => _xtreamClient.TestAccountAsync(config, cancellationToken),
            IptvSourceType.Stalker when _stalkerClient is not null => _stalkerClient.TestAccountAsync(config, cancellationToken),
            _ => Task.FromResult(new SourceTestResultDto(false, $"Source type '{config.Type}' is not supported."))
        };
    }

    public async Task<string?> ResolveStalkerStreamAsync(
        string sourceId,
        string kind,
        string cmd,
        CancellationToken cancellationToken = default)
    {
        var source = GetSourceById(sourceId);
        if (source is null || source.Type != IptvSourceType.Stalker || _stalkerClient is null)
        {
            return null;
        }

        return await _stalkerClient.CreateLinkAsync(source, kind, cmd, cancellationToken).ConfigureAwait(false);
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
            _syncStatus.Clear();
            return;
        }

        _stalkerClient?.InvalidateToken(sourceId);
        _syncStatus.TryRemove(sourceId, out _);
        var prefix = $"{sourceId}:";
        foreach (var key in _cache.Keys.Where(k => k.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)).ToList())
        {
            _cache.TryRemove(key, out _);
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

        var value = await loader().ConfigureAwait(false);
        _cache[cacheKey] = new CacheEntry<object>(DateTimeOffset.UtcNow, value);
        return value;
    }

    private IptvSourceConfig RequireSource(string sourceId)
        => GetSourceById(sourceId) ?? throw new KeyNotFoundException($"Source '{sourceId}' not found or disabled.");

    private static string NormalizeKind(string kind) => (kind ?? "live").Trim().ToLowerInvariant() switch
    {
        "vod" or "movie" or "movies" => "vod",
        "series" or "tvshows" or "shows" => "series",
        _ => "live"
    };

    private static bool HasCategoryFilters(IptvSourceConfig source)
        => !string.IsNullOrWhiteSpace(source.IncludeCategories)
            || !string.IsNullOrWhiteSpace(source.ExcludeCategories)
            || (source.DisabledCategoryIds is { Count: > 0 });

    private static bool HasCategoryOrNameFilters(IptvSourceConfig source)
        => HasCategoryFilters(source) || !string.IsNullOrWhiteSpace(source.ExcludeChannelPatterns);

    private static IReadOnlyList<SourceCategoryDto> ApplyCategoryFilter(
        IReadOnlyList<SourceCategoryDto> categories,
        IptvSourceConfig source,
        string normKind)
    {
        if (!HasCategoryFilters(source))
        {
            return categories;
        }

        var disabled = source.DisabledCategoryIds is { Count: > 0 }
            ? source.DisabledCategoryIds.ToHashSet(StringComparer.OrdinalIgnoreCase)
            : null;

        return categories
            .Where(c =>
                (disabled is null || (!disabled.Contains($"{normKind}:{c.Id}") && !disabled.Contains(c.Id)))
                && SourceFilterHelper.IsCategoryAllowed(c.Name, source.IncludeCategories, source.ExcludeCategories))
            .ToList();
    }

    private async Task<IReadOnlyList<SourceVodItemDto>> ApplyVodFilterAsync(
        string sourceId,
        IptvSourceConfig source,
        string kind,
        IReadOnlyList<SourceVodItemDto> list,
        string? categoryId,
        string? search,
        CancellationToken cancellationToken)
    {
        IEnumerable<SourceVodItemDto> filtered = list;
        if (HasCategoryOrNameFilters(source))
        {
            HashSet<string>? allowedCatIds = null;
            if (HasCategoryFilters(source))
            {
                var allowedCats = await GetCategoriesAsync(sourceId, kind, cancellationToken).ConfigureAwait(false);
                allowedCatIds = allowedCats.Select(c => c.Id).ToHashSet(StringComparer.OrdinalIgnoreCase);
            }

            filtered = filtered.Where(i =>
                (allowedCatIds is null || allowedCatIds.Contains(i.CategoryId))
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
