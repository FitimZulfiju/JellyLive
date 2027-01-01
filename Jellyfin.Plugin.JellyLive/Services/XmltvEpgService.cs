namespace Jellyfin.Plugin.JellyLive.Services;

public sealed record EpgProgramDto(
    string Title,
    string? Overview,
    DateTimeOffset StartDate,
    DateTimeOffset EndDate,
    string? EpisodeTitle = null,
    int? SeasonNumber = null,
    int? EpisodeNumber = null);

public sealed record EpgSnapshot(
    DateTimeOffset UpdatedAt,
    int FeedCount,
    int MatchedChannelCount,
    int ProgramCount,
    IReadOnlyDictionary<string, List<EpgProgramDto>> ByNormalizedName,
    DateTimeOffset? RetryAt = null)
{
    /// <summary>Whether the guide can still be served from memory. After a failed download it is retried early.</summary>
    public bool IsFresh(int cacheMinutes)
        => DateTimeOffset.UtcNow - UpdatedAt < TimeSpan.FromMinutes(cacheMinutes)
            && (RetryAt is null || DateTimeOffset.UtcNow < RetryAt);
}

public sealed partial class XmltvEpgService
{
    // The guide can show up to 24 hours ahead
    private const int WindowHours = 25;
    private const int MaxProgramsPerChannel = 60;
    private static readonly TimeSpan RetryDelay = TimeSpan.FromMinutes(2);

    private readonly IHttpClientFactory _httpClientFactory;
    private readonly ILogger<XmltvEpgService> _logger;
    private readonly SemaphoreSlim _refreshLock = new(1, 1);

    private EpgSnapshot? _cache;
    private readonly ConcurrentDictionary<string, EpgSnapshot> _urlSetCache = new(StringComparer.OrdinalIgnoreCase);

    public XmltvEpgService(IHttpClientFactory httpClientFactory, ILogger<XmltvEpgService> logger)
    {
        _httpClientFactory = httpClientFactory;
        _logger = logger;
    }

    public async Task<EpgSnapshot> GetEpgFromUrlsAsync(
        IReadOnlyList<string> rawUrls,
        bool forceRefresh = false,
        CancellationToken cancellationToken = default)
    {
        var urls = (rawUrls ?? [])
            .Select(u => (u ?? string.Empty).Trim())
            .Where(u => Uri.TryCreate(u, UriKind.Absolute, out var uri) && (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .OrderBy(u => u, StringComparer.OrdinalIgnoreCase)
            .ToList();

        if (urls.Count == 0)
        {
            return EmptySnapshot();
        }

        var cacheKey = string.Join('|', urls);
        var cacheMinutes = Math.Clamp(Plugin.Instance?.Configuration.EpgCacheMinutes ?? 120, 5, 1440);
        if (!forceRefresh && _urlSetCache.TryGetValue(cacheKey, out var cached) && cached.IsFresh(cacheMinutes))
        {
            return cached;
        }

        await _refreshLock.WaitAsync(cancellationToken).ConfigureAwait(false);
        try
        {
            if (!forceRefresh && _urlSetCache.TryGetValue(cacheKey, out cached) && cached.IsFresh(cacheMinutes))
            {
                return cached;
            }

            _urlSetCache.TryGetValue(cacheKey, out var previous);
            var snapshot = await LoadFeedsAsync(urls, previous, cancellationToken).ConfigureAwait(false);
            _urlSetCache[cacheKey] = snapshot;
            return snapshot;
        }
        finally
        {
            _refreshLock.Release();
        }
    }

    public async Task<EpgSnapshot> GetEpgAsync(bool forceRefresh = false, CancellationToken cancellationToken = default)
    {
        var cacheMinutes = Math.Clamp(Plugin.Instance?.Configuration.EpgCacheMinutes ?? 120, 5, 1440);
        var current = _cache;
        if (!forceRefresh && current is not null && current.IsFresh(cacheMinutes))
        {
            return current;
        }

        await _refreshLock.WaitAsync(cancellationToken).ConfigureAwait(false);
        try
        {
            current = _cache;
            if (!forceRefresh && current is not null && current.IsFresh(cacheMinutes))
            {
                return current;
            }

            var snapshot = await BuildSnapshotAsync(current, cancellationToken).ConfigureAwait(false);
            _cache = snapshot;
            return snapshot;
        }
        finally
        {
            _refreshLock.Release();
        }
    }

    private async Task<EpgSnapshot> BuildSnapshotAsync(EpgSnapshot? previous, CancellationToken cancellationToken)
    {
        var rawUrls = Plugin.Instance?.Configuration.FallbackXmltvUrls ?? string.Empty;
        var urls = rawUrls
            .Split(['\r', '\n', ','], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Where(u => Uri.TryCreate(u, UriKind.Absolute, out var uri) && (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();
        if (urls.Count == 0)
        {
            return EmptySnapshot();
        }

        var snapshot = await LoadFeedsAsync(urls, previous, cancellationToken).ConfigureAwait(false);
        _logger.LogInformation(
            "JellyLive: loaded {ProgramCount} fallback EPG programs across {ChannelCount} channel keys from {FeedCount} feed(s)",
            snapshot.ProgramCount,
            snapshot.MatchedChannelCount,
            urls.Count);
        return snapshot;
    }

    private static EpgSnapshot EmptySnapshot()
        => new(DateTimeOffset.UtcNow, 0, 0, 0, new Dictionary<string, List<EpgProgramDto>>(StringComparer.OrdinalIgnoreCase));

    private async Task<EpgSnapshot> LoadFeedsAsync(IReadOnlyList<string> urls, EpgSnapshot? previous, CancellationToken cancellationToken)
    {
        var byName = new Dictionary<string, List<EpgProgramDto>>(StringComparer.OrdinalIgnoreCase);
        var windowStart = DateTimeOffset.UtcNow.AddHours(-2);
        var windowEnd = DateTimeOffset.UtcNow.AddHours(WindowHours);
        var totalPrograms = 0;
        var failed = 0;

        foreach (var url in urls)
        {
            try
            {
                totalPrograms += await ParseFeedAsync(url, windowStart, windowEnd, byName, cancellationToken).ConfigureAwait(false);
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                // The page was closed: don't remember a half-loaded guide
                throw;
            }
            catch (Exception ex)
            {
                failed++;
                _logger.LogWarning("JellyLive: failed to load XMLTV feed from {Host}: {Reason}", M3uCategoryService.HostForLog(url), ex.Message);
            }
        }

        var retryAt = failed > 0 ? DateTimeOffset.UtcNow + RetryDelay : (DateTimeOffset?)null;
        if (totalPrograms == 0 && failed > 0 && previous is { ProgramCount: > 0 })
        {
            // Keep showing the guide we have until the feed answers again
            return previous with { UpdatedAt = DateTimeOffset.UtcNow, RetryAt = retryAt };
        }

        foreach (var list in byName.Values)
        {
            list.Sort((a, b) => a.StartDate.CompareTo(b.StartDate));
        }

        return new EpgSnapshot(DateTimeOffset.UtcNow, urls.Count, byName.Count, totalPrograms, byName, retryAt);
    }

    private async Task<int> ParseFeedAsync(
        string url,
        DateTimeOffset windowStart,
        DateTimeOffset windowEnd,
        Dictionary<string, List<EpgProgramDto>> byName,
        CancellationToken cancellationToken)
    {
        using var client = _httpClientFactory.CreateClient();
        client.Timeout = TimeSpan.FromSeconds(45);
        using var response = await client.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, cancellationToken).ConfigureAwait(false);
        response.EnsureSuccessStatusCode();

        await using var rawStream = await response.Content.ReadAsStreamAsync(cancellationToken).ConfigureAwait(false);
        Stream xmlStream = rawStream;
        var isGzip = url.EndsWith(".gz", StringComparison.OrdinalIgnoreCase)
            || response.Content.Headers.ContentEncoding.Any(e => e.Equals("gzip", StringComparison.OrdinalIgnoreCase))
            || string.Equals(response.Content.Headers.ContentType?.MediaType, "application/gzip", StringComparison.OrdinalIgnoreCase);

        using var gzStream = isGzip ? new GZipStream(rawStream, CompressionMode.Decompress, leaveOpen: true) : null;
        if (gzStream is not null)
        {
            xmlStream = gzStream;
        }

        var channelIdToNames = new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);
        var programCount = 0;

        var settings = new XmlReaderSettings
        {
            Async = true,
            IgnoreComments = true,
            IgnoreWhitespace = true,
            DtdProcessing = DtdProcessing.Ignore
        };

        using var reader = XmlReader.Create(xmlStream, settings);
        while (await reader.ReadAsync().ConfigureAwait(false))
        {
            if (reader.NodeType != XmlNodeType.Element)
            {
                continue;
            }

            if (reader.Name.Equals("channel", StringComparison.OrdinalIgnoreCase))
            {
                var chId = reader.GetAttribute("id");
                if (string.IsNullOrWhiteSpace(chId))
                {
                    continue;
                }

                var names = new List<string> { NormalizeChannelKey(chId) };
                using var sub = reader.ReadSubtree();
                var hasName = await sub.ReadAsync().ConfigureAwait(false);
                while (hasName)
                {
                    if (sub.NodeType == XmlNodeType.Element && sub.Name.Equals("display-name", StringComparison.OrdinalIgnoreCase))
                    {
                        // Reading the text already moves on to the next element, so don't advance again
                        var text = await sub.ReadElementContentAsStringAsync().ConfigureAwait(false);
                        var norm = NormalizeChannelKey(text);
                        if (!string.IsNullOrEmpty(norm) && !names.Contains(norm, StringComparer.OrdinalIgnoreCase))
                        {
                            names.Add(norm);
                        }
                        hasName = !sub.EOF;
                        continue;
                    }

                    hasName = await sub.ReadAsync().ConfigureAwait(false);
                }

                channelIdToNames[chId] = names;
            }
            else if (reader.Name.Equals("programme", StringComparison.OrdinalIgnoreCase))
            {
                var chId = reader.GetAttribute("channel");
                var startRaw = reader.GetAttribute("start");
                var stopRaw = reader.GetAttribute("stop");
                if (string.IsNullOrWhiteSpace(chId) || !TryParseXmltvDate(startRaw, out var start) || !TryParseXmltvDate(stopRaw, out var stop))
                {
                    continue;
                }

                if (stop < windowStart || start > windowEnd)
                {
                    continue;
                }

                string? title = null;
                string? desc = null;
                string? episodeTitle = null;
                (int? Season, int? Episode) number = default;
                using var sub = reader.ReadSubtree();
                var hasNode = await sub.ReadAsync().ConfigureAwait(false);
                while (hasNode)
                {
                    if (sub.NodeType == XmlNodeType.Element && title is null && sub.Name.Equals("title", StringComparison.OrdinalIgnoreCase))
                    {
                        title = (await sub.ReadElementContentAsStringAsync().ConfigureAwait(false)).Trim();
                        hasNode = !sub.EOF;
                        continue;
                    }
                    if (sub.NodeType == XmlNodeType.Element && desc is null && sub.Name.Equals("desc", StringComparison.OrdinalIgnoreCase))
                    {
                        desc = (await sub.ReadElementContentAsStringAsync().ConfigureAwait(false)).Trim();
                        hasNode = !sub.EOF;
                        continue;
                    }
                    if (sub.NodeType == XmlNodeType.Element && episodeTitle is null && sub.Name.Equals("sub-title", StringComparison.OrdinalIgnoreCase))
                    {
                        episodeTitle = (await sub.ReadElementContentAsStringAsync().ConfigureAwait(false)).Trim();
                        hasNode = !sub.EOF;
                        continue;
                    }
                    if (sub.NodeType == XmlNodeType.Element && number.Episode is null && sub.Name.Equals("episode-num", StringComparison.OrdinalIgnoreCase))
                    {
                        var system = sub.GetAttribute("system");
                        number = ParseEpisodeNumber(system, await sub.ReadElementContentAsStringAsync().ConfigureAwait(false));
                        hasNode = !sub.EOF;
                        continue;
                    }

                    hasNode = await sub.ReadAsync().ConfigureAwait(false);
                }

                if (string.IsNullOrWhiteSpace(title))
                {
                    continue;
                }

                var dto = new EpgProgramDto(title, desc, start, stop, string.IsNullOrEmpty(episodeTitle) ? null : episodeTitle, number.Season, number.Episode);
                var keys = channelIdToNames.TryGetValue(chId, out var mapped) ? mapped : [NormalizeChannelKey(chId)];
                foreach (var key in keys)
                {
                    if (string.IsNullOrEmpty(key)) continue;
                    if (!byName.TryGetValue(key, out var list))
                    {
                        list = [];
                        byName[key] = list;
                    }

                    if (list.Count < MaxProgramsPerChannel)
                    {
                        list.Add(dto);
                    }
                }

                programCount++;
            }
        }

        return programCount;
    }

    public static string NormalizeChannelKey(string raw)
    {
        var cleaned = M3uCategoryService.NormalizeName(raw).ToLowerInvariant();
        // Strip leading 2-3 letter country prefix like "uk:", "us|", "de -"
        if (cleaned.Length > 4)
        {
            var sep = cleaned.IndexOfAny([':', '|']);
            if (sep is 2 or 3 && cleaned[..sep].All(char.IsLetter))
            {
                cleaned = cleaned[(sep + 1)..].Trim();
            }
        }

        // Strip common quality/tag suffixes repeatedly (e.g. "FHD HEVC", "HD 50FPS")
        string[] suffixes = [" fhd", " uhd", " 4k", " hd", " sd", " hevc", " raw", " h265", " 50fps", " 60fps", " vip", " backup"];
        var changed = true;
        while (changed)
        {
            changed = false;
            foreach (var suffix in suffixes)
            {
                if (cleaned.EndsWith(suffix, StringComparison.Ordinal))
                {
                    cleaned = cleaned[..^suffix.Length].Trim();
                    changed = true;
                }
            }
        }

        return cleaned;
    }

    /// <summary>Reads "4.11.0/1" (xmltv_ns, counted from 0) and "S05E12" (all other systems).</summary>
    private static (int? Season, int? Episode) ParseEpisodeNumber(string? system, string raw)
    {
        if (string.Equals(system, "xmltv_ns", StringComparison.OrdinalIgnoreCase))
        {
            var parts = raw.Split('.');
            return (FromZeroBased(parts[0]), parts.Length > 1 ? FromZeroBased(parts[1]) : null);
        }

        var match = EpisodeCodeRegex().Match(raw);
        if (!match.Success)
        {
            return (null, null);
        }

        return (int.Parse(match.Groups[1].Value, CultureInfo.InvariantCulture), int.Parse(match.Groups[2].Value, CultureInfo.InvariantCulture));
    }

    // "4/10" means the fifth of ten
    private static int? FromZeroBased(string part)
        => int.TryParse(part.Split('/')[0], NumberStyles.Integer, CultureInfo.InvariantCulture, out var number) && number is >= 0 and < 100000 ? number + 1 : null;

    [GeneratedRegex(@"S\s*([0-9]{1,4})\s*E\s*([0-9]{1,5})", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex EpisodeCodeRegex();

    private static bool TryParseXmltvDate(string? raw, out DateTimeOffset result)
    {
        result = default;
        if (string.IsNullOrWhiteSpace(raw)) return false;
        var s = raw.Trim();
        string[] formats =
        [
            "yyyyMMddHHmmss zzz",
            "yyyyMMddHHmmss zz",
            "yyyyMMddHHmmss",
            "yyyyMMddHHmm zzz",
            "yyyyMMddHHmm"
        ];
        if (DateTimeOffset.TryParseExact(s, formats, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out result))
        {
            return true;
        }

        return DateTimeOffset.TryParse(s, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out result);
    }
}
