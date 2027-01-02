namespace Jellyfin.Plugin.JellyLive.Api;

public sealed partial class SourcesController
{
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

    /// <summary>Radio stations and music channels that a TV source has among its live channels.</summary>
    [HttpGet("{sourceId}/audio/items")]
    [Authorize]
    public async Task<IActionResult> GetMusicItems(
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
                var pg = await _catalog.GetMusicPageAsync(sourceId, categoryId, page.Value, cancellationToken, access, uf).ConfigureAwait(false);
                return (object)new { count = pg.Items.Count, totalItems = pg.TotalItems, page = pg.Page, pageSize = pg.PageSize, hasMore = pg.HasMore, items = pg.Items };
            }
            var items = await _catalog.GetMusicItemsAsync(sourceId, categoryId, search, cancellationToken, access, uf).ConfigureAwait(false);
            return new { count = items.Count, totalItems = items.Count, page = 1, pageSize = items.Count, hasMore = false, items };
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

    /// <summary>Everything the provider and TMDB (when it is set up) know about one movie or series.</summary>
    [HttpGet("{sourceId}/details/{kind:regex(^(vod|series)$)}/{itemId}")]
    [Authorize]
    public async Task<IActionResult> GetTitleDetails(
        string sourceId,
        string kind,
        string itemId,
        [FromServices] TmdbMetadataService tmdb,
        [FromQuery] string? title = null,
        [FromQuery] string? year = null,
        CancellationToken cancellationToken = default)
    {
        var access = RestrictedUserId();
        return await WrapAsync(async () =>
        {
            var provider = await _catalog.GetTitleDetailsAsync(sourceId, kind, itemId, title, cancellationToken, access).ConfigureAwait(false);
            var fromTmdb = await tmdb.GetDetailsAsync(title ?? provider?.Title, kind, provider?.Year ?? year, provider?.TmdbId, cancellationToken).ConfigureAwait(false);
            return TitleDetails.Merge(provider, fromTmdb);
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
}
