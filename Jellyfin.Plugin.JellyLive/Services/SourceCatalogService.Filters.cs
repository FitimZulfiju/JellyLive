namespace Jellyfin.Plugin.JellyLive.Services;

public sealed partial class SourceCatalogService
{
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
}
