namespace Jellyfin.Plugin.JellyLive.Services;

public sealed partial class SourceCatalogService
{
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

    /// <summary>What the provider knows about one movie (kind "vod") or series; null when it has nothing or does not answer.</summary>
    public async Task<TitleDetailsDto?> GetTitleDetailsAsync(
        string sourceId,
        string kind,
        string itemId,
        string? title,
        CancellationToken cancellationToken = default,
        string? userId = null)
    {
        var (source, _) = ResolveAccess(sourceId, userId);
        if (!await IsItemAllowedForUserAsync(sourceId, kind, itemId, userId, cancellationToken).ConfigureAwait(false))
        {
            throw new KeyNotFoundException($"Title '{itemId}' not found.");
        }

        try
        {
            return source.Type switch
            {
                IptvSourceType.Xtream => await _xtreamClient.GetTitleDetailsAsync(source, kind, itemId, cancellationToken).ConfigureAwait(false),
                IptvSourceType.Stalker when _stalkerClient is not null => await _stalkerClient.GetTitleDetailsAsync(source, kind, itemId, title, cancellationToken).ConfigureAwait(false),
                _ => null
            };
        }
        catch (Exception ex) when (ex is HttpRequestException or Newtonsoft.Json.JsonException or IOException or InvalidOperationException
            || (ex is OperationCanceledException && !cancellationToken.IsCancellationRequested))
        {
            return null; // the popup still shows what the list and TMDB have
        }
    }
}
