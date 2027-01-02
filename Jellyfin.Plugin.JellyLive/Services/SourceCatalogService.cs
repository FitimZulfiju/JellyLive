namespace Jellyfin.Plugin.JellyLive.Services;

public sealed partial class SourceCatalogService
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

    public static bool IsRadioBrowserUrl(string? url)
        => !string.IsNullOrWhiteSpace(url) && url.Contains("radio-browser.info", StringComparison.OrdinalIgnoreCase);

    public static bool IsAudiusUrl(string? url)
        => !string.IsNullOrWhiteSpace(url) && url.Contains("audius.co", StringComparison.OrdinalIgnoreCase);

    public static bool IsRadioSource(IptvSourceConfig source)
        => source.Type == IptvSourceType.Custom && IsRadioBrowserUrl(source.Url);

    public static bool IsAudiusSource(IptvSourceConfig source)
        => source.Type == IptvSourceType.Custom && IsAudiusUrl(source.Url);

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

        if (normKind == "audio")
        {
            var music = await GetRawMusicItemsAsync(source, cancellationToken).ConfigureAwait(false);
            return music.Count == 0 ? [] : ToMusicCategories(music, await GetRawCategoriesAsync(sourceId, "live", cancellationToken).ConfigureAwait(false));
        }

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
                .Select(p => new SourceEpgEntryDto(p.Title, p.Overview, p.StartDate, p.EndDate, p.EpisodeTitle, p.SeasonNumber, p.EpisodeNumber))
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

    private IptvSourceConfig RequireSource(string sourceId)
        => GetSourceById(sourceId) ?? throw new KeyNotFoundException($"Source '{sourceId}' not found or disabled.");

    private static string NormalizeKind(string kind) => (kind ?? "live").Trim().ToLowerInvariant() switch
    {
        "vod" or "movie" or "movies" => "vod",
        "series" or "tvshows" or "shows" => "series",
        "audio" or "music" or "radio" => "audio",
        _ => "live"
    };
}
