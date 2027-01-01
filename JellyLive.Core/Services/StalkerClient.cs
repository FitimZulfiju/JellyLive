namespace Jellyfin.Plugin.JellyLive.Services;

public sealed class StalkerClient
{
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly ILogger<StalkerClient>? _logger;
    private readonly ConcurrentDictionary<string, CachedToken> _tokens = new(StringComparer.OrdinalIgnoreCase);
    private readonly ConcurrentDictionary<string, CachedLink> _links = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<string, CachedEpisodeCmd> _seriesEpisodes = new(StringComparer.OrdinalIgnoreCase);
    private readonly ConcurrentDictionary<string, string> _resolvedEndpoints = new(StringComparer.OrdinalIgnoreCase);
    private static readonly TimeSpan TokenTtl = TimeSpan.FromMinutes(25);
    private static readonly TimeSpan LinkCacheTtl = TimeSpan.FromSeconds(15);

    [ActivatorUtilitiesConstructor]
    public StalkerClient(IHttpClientFactory httpClientFactory, ILogger<StalkerClient> logger)
    {
        _httpClientFactory = httpClientFactory;
        _logger = logger;
    }

    public StalkerClient(IHttpClientFactory httpClientFactory)
    {
        _httpClientFactory = httpClientFactory;
    }

    public async Task<SourceTestResultDto> TestAccountAsync(IptvSourceConfig source, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(source.Url) || string.IsNullOrWhiteSpace(source.MacAddress))
        {
            return new SourceTestResultDto(false, "Portal URL and MAC address are required.");
        }

        try
        {
            var token = await GetTokenAsync(source, forceRefresh: true, cancellationToken, initializeProfile: false).ConfigureAwait(false);
            if (string.IsNullOrWhiteSpace(token))
            {
                var safeEp = SafeEndpoint(_resolvedEndpoints.TryGetValue(source.Id, out var known) ? known : source.Url);
                _logger?.LogWarning("JellyLive Stalker test failed: endpoint={Endpoint} status=no-token", safeEp);
                return new SourceTestResultDto(
                    false,
                    $"Portal responded, but refused to issue a token. Check that the MAC address is registered with your provider, or fill in Device ID / Serial Number / portal login under Additional Portal Settings. (Diagnostic: endpoint={safeEp}, status=no-token)");
            }

            var profile = await CallPortalAsync(source, token, BuildProfileQuery(source), cancellationToken).ConfigureAwait(false);
            var status = profile["js"]?["status"]?.ToString();
            var expRaw = profile["js"]?["expire_billing_date"]?.ToString();
            DateTimeOffset? expires = DateTimeOffset.TryParse(expRaw, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var parsedExp)
                ? parsedExp
                : null;

            return new SourceTestResultDto(
                true,
                $"Connected via {SafeEndpoint(_resolvedEndpoints.TryGetValue(source.Id, out var ep) ? ep : source.Url)}.",
                AccountStatus: string.IsNullOrWhiteSpace(status) ? "Active" : status,
                ExpiresAt: expires);
        }
        catch (Exception ex)
        {
            var safeEp = SafeEndpoint(_resolvedEndpoints.TryGetValue(source.Id, out var known) ? known : source.Url);
            var statusCode = ex is HttpRequestException hre && hre.StatusCode.HasValue ? ((int)hre.StatusCode.Value).ToString(CultureInfo.InvariantCulture) : "error";
            var friendly = DescribeStalkerError(ex, safeEp);
            _logger?.LogWarning("JellyLive Stalker test failed: endpoint={Endpoint} status={Status} reason={Reason}", safeEp, statusCode, ex.GetType().Name);
            return new SourceTestResultDto(false, friendly);
        }
    }

    public static string SafeEndpoint(string? url)
    {
        if (string.IsNullOrWhiteSpace(url)) return "(empty)";
        if (Uri.TryCreate(url.Trim(), UriKind.Absolute, out var uri))
        {
            return $"{uri.Scheme}://{uri.Authority}{uri.AbsolutePath}";
        }
        var qIdx = url.IndexOf('?');
        return qIdx >= 0 ? url[..qIdx].Trim() : url.Trim();
    }

    public static string DescribeStalkerError(Exception ex, string safeEndpoint)
    {
        var msg = ex.Message ?? string.Empty;
        var httpStatus = ex is HttpRequestException hre && hre.StatusCode.HasValue ? (int?)hre.StatusCode.Value : null;
        if (httpStatus is 401 or 403 || msg.Contains("HTTP 401", StringComparison.Ordinal) || msg.Contains("HTTP 403", StringComparison.Ordinal))
        {
            var code = httpStatus ?? (msg.Contains("401", StringComparison.Ordinal) ? 401 : 403);
            return $"Portal rejected the request (HTTP {code}). Your MAC address may be unregistered/blocked, your token expired, or the portal requires a custom User-Agent or Device ID under Additional Portal Settings. (Diagnostic: endpoint={safeEndpoint}, status={code})";
        }
        if (httpStatus == 404 || msg.Contains("HTTP 404", StringComparison.Ordinal))
        {
            return $"Portal endpoint was not found (HTTP 404). Try a URL ending in /c/, /portal.php, or /server/load.php. (Diagnostic: endpoint={safeEndpoint}, status=404)";
        }
        if (msg.Contains("Non-JSON", StringComparison.OrdinalIgnoreCase))
        {
            return $"Portal returned HTML or non-JSON instead of a Stalker API response. Double-check the portal URL path or check if Cloudflare/a login page is blocking requests. (Diagnostic: endpoint={safeEndpoint}, status=non-json)";
        }
        if (ex is TaskCanceledException)
        {
            return $"Portal timed out while connecting. Verify the host is reachable from the Jellyfin server. (Diagnostic: endpoint={safeEndpoint}, status=timeout)";
        }
        if (httpStatus.HasValue)
        {
            return $"Portal returned HTTP {httpStatus.Value}. Verify the URL and try again later. (Diagnostic: endpoint={safeEndpoint}, status={httpStatus.Value})";
        }
        return $"Could not connect to portal ({ex.GetType().Name}). Verify the URL, scheme (http/https), and port from the Jellyfin server. (Diagnostic: endpoint={safeEndpoint}, status=network-error)";
    }

    public async Task<IReadOnlyList<SourceCategoryDto>> GetCategoriesAsync(
        IptvSourceConfig source,
        string kind,
        CancellationToken cancellationToken = default)
    {
        var token = await GetTokenAsync(source, forceRefresh: false, cancellationToken).ConfigureAwait(false);
        var normKind = kind.ToLowerInvariant();
        var query = normKind switch
        {
            "vod" => "type=vod&action=get_categories&JsHttpRequest=1-xml",
            "series" => "type=series&action=get_categories&JsHttpRequest=1-xml",
            _ => "type=itv&action=get_genres&JsHttpRequest=1-xml"
        };

        var json = await CallPortalAsync(source, token, query, cancellationToken).ConfigureAwait(false);
        if (json["js"] is not JArray arr) return [];

        var result = new List<SourceCategoryDto>(arr.Count);
        foreach (var item in arr)
        {
            var id = item["id"]?.ToString()?.Trim();
            var title = item["title"]?.ToString()?.Trim();
            if (!string.IsNullOrEmpty(id) && !string.IsNullOrEmpty(title) && !string.Equals(id, "*", StringComparison.Ordinal))
            {
                result.Add(new SourceCategoryDto(id, title, normKind));
            }
        }

        return result;
    }

    public async Task<IReadOnlyList<SourceChannelDto>> GetLiveChannelsAsync(
        IptvSourceConfig source,
        CancellationToken cancellationToken = default)
    {
        var token = await GetTokenAsync(source, forceRefresh: false, cancellationToken).ConfigureAwait(false);
        var json = await CallPortalAsync(source, token, "type=itv&action=get_all_channels&JsHttpRequest=1-xml", cancellationToken).ConfigureAwait(false);
        var data = json["js"]?["data"] as JArray ?? json["js"] as JArray;
        if (data is null) return [];

        var result = new List<SourceChannelDto>(data.Count);
        foreach (var item in data)
        {
            var id = item["id"]?.ToString()?.Trim();
            if (string.IsNullOrEmpty(id)) continue;

            var name = item["name"]?.ToString()?.Trim() ?? "Channel";
            var genreId = item["tv_genre_id"]?.ToString()?.Trim() ?? string.Empty;
            var num = item["number"]?.ToString()?.Trim();
            var logo = item["logo"]?.ToString()?.Trim();
            var cmd = item["cmd"]?.ToString()?.Trim() ?? string.Empty;

            result.Add(new SourceChannelDto(
                SourceId: source.Id,
                Id: id,
                Name: name,
                CategoryId: genreId,
                Number: string.IsNullOrEmpty(num) ? null : num,
                LogoUrl: string.IsNullOrEmpty(logo) ? null : logo,
                TvgId: id,
                HasArchive: (item["enable_tv_archive"]?.Value<int?>() ?? 0) == 1,
                ArchiveDays: item["tv_archive_duration"]?.Value<int?>() ?? 0,
                StreamUrl: cmd));
        }

        return result;
    }

    public async Task<string?> CreateLinkAsync(
        IptvSourceConfig source,
        string type,
        string cmd,
        CancellationToken cancellationToken = default,
        string? fallbackStreamId = null,
        int? seriesEpisode = null)
    {
        if (string.IsNullOrWhiteSpace(cmd)) return null;
        var stalkerType = type.ToLowerInvariant() switch
        {
            "vod" or "movie" => "vod",
            "series" or "episode" => "vod",
            _ => "itv"
        };

        // Reuse the resolved play_token briefly so hls.js -> mpegts.js -> /diagnose
        // do not hammer create_link 3 times in <300ms and trigger HTTP 429.
        var cacheKey = $"{source.Id}|{stalkerType}|{cmd}|{seriesEpisode?.ToString(CultureInfo.InvariantCulture) ?? ""}";
        var now = DateTimeOffset.UtcNow;
        if (_links.TryGetValue(cacheKey, out var cachedLink) && cachedLink.ExpiresAt > now)
        {
            return cachedLink.Url;
        }

        // Some Stalker/XUI portals return a pre-resolved /play/live.php?... URL in get_all_channels cmd.
        // Passing that stale URL back to create_link can cause HTTP 460/520; using the canonical
        // ffrt http://localhost/ch/{id} form produces a fresh working play_token (matching IPTVnator).
        var effectiveCmd = cmd;
        if (stalkerType == "itv"
            && !string.IsNullOrWhiteSpace(fallbackStreamId)
            && cmd.Contains("/play/live.php", StringComparison.OrdinalIgnoreCase))
        {
            effectiveCmd = $"ffrt http://localhost/ch/{fallbackStreamId.Trim()}";
        }

        var token = await GetTokenAsync(source, forceRefresh: false, cancellationToken).ConfigureAwait(false);
        var mac = NormalizeMac(source.MacAddress);
        var seriesPart = seriesEpisode.HasValue && seriesEpisode.Value > 0
            ? $"&series={seriesEpisode.Value.ToString(CultureInfo.InvariantCulture)}"
            : string.Empty;
        var query = $"type={stalkerType}&action=create_link&cmd={Uri.EscapeDataString(effectiveCmd)}&mac={Uri.EscapeDataString(mac)}{seriesPart}&JsHttpRequest=1-xml";
        var json = await CallPortalAsync(source, token, query, cancellationToken).ConfigureAwait(false);
        var rawLink = json["js"]?["cmd"]?.ToString()?.Trim();
        var cleaned = CleanStalkerStreamUrl(rawLink);
        if (!string.IsNullOrEmpty(cleaned)
            && stalkerType == "itv"
            && cleaned.Contains("/play/live.php", StringComparison.OrdinalIgnoreCase)
            && (cleaned.Contains("stream=&", StringComparison.OrdinalIgnoreCase)
                || cleaned.EndsWith("stream=", StringComparison.OrdinalIgnoreCase)))
        {
            var sid = !string.IsNullOrWhiteSpace(fallbackStreamId) ? fallbackStreamId.Trim() : null;
            if (!string.IsNullOrEmpty(sid))
            {
                cleaned = System.Text.RegularExpressions.Regex.Replace(
                    cleaned,
                    @"([?&])stream=(?=&|$)",
                    $"$1stream={Uri.EscapeDataString(sid)}",
                    System.Text.RegularExpressions.RegexOptions.IgnoreCase);
            }
        }
        if (!string.IsNullOrEmpty(cleaned))
        {
            if (_links.Count > 200)
            {
                foreach (var (k, v) in _links)
                {
                    if (v.ExpiresAt <= now) _links.TryRemove(k, out _);
                }
            }
            _links[cacheKey] = new CachedLink(cleaned, now.Add(LinkCacheTtl));
        }
        return cleaned;
    }

    public async Task<SourceSeriesInfoDto?> GetSeriesInfoAsync(
        IptvSourceConfig source,
        string seriesId,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(seriesId)) return null;
        var token = await GetTokenAsync(source, forceRefresh: false, cancellationToken).ConfigureAwait(false);
        var mid = Uri.EscapeDataString(seriesId.Trim());
        var query = $"type=series&action=get_ordered_list&movie_id={mid}&season_id=0&episode_id=0&p=1&JsHttpRequest=1-xml";
        var json = await CallPortalAsync(source, token, query, cancellationToken).ConfigureAwait(false);
        var data = json["js"]?["data"] as JArray;
        if (data is null || data.Count == 0) return null;

        var seasons = new List<SourceSeasonDto>(data.Count);
        var idx = 0;
        foreach (var seasonObj in data)
        {
            idx++;
            var seasonId = seasonObj["id"]?.ToString()?.Trim() ?? idx.ToString(CultureInfo.InvariantCulture);
            var seasonName = seasonObj["name"]?.ToString()?.Trim();
            if (string.IsNullOrWhiteSpace(seasonName)) seasonName = $"Season {idx}";
            var seasonNum = ParseTrailingInt(seasonName) ?? ParseTrailingInt(seasonId) ?? idx;
            var seasonCmd = seasonObj["cmd"]?.ToString()?.Trim() ?? string.Empty;
            var seasonTime = seasonObj["time"]?.ToString()?.Trim();

            var episodes = new List<SourceEpisodeDto>();
            if (seasonObj["series"] is JArray epArr && epArr.Count > 0 && !string.IsNullOrEmpty(seasonCmd))
            {
                foreach (var epToken in epArr)
                {
                    if (!int.TryParse(epToken?.ToString()?.Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out var epNum) || epNum <= 0)
                    {
                        continue;
                    }

                    var epId = $"{seasonId}:{epNum}";
                    _seriesEpisodes[$"{source.Id}|{epId}"] = new CachedEpisodeCmd(seasonCmd, epNum);
                    episodes.Add(new SourceEpisodeDto(
                        Id: epId,
                        SeasonNumber: seasonNum,
                        EpisodeNumber: epNum,
                        Title: $"Episode {epNum}",
                        Overview: null,
                        Duration: string.IsNullOrWhiteSpace(seasonTime) ? null : seasonTime,
                        ContainerExtension: null,
                        StreamUrl: epId));
                }
            }
            else
            {
                // Fallback for portals that nest episodes under season_id
                try
                {
                    var epQuery = $"type=series&action=get_ordered_list&movie_id={mid}&season_id={Uri.EscapeDataString(seasonId)}&episode_id=0&p=1&JsHttpRequest=1-xml";
                    var epJson = await CallPortalAsync(source, token, epQuery, cancellationToken).ConfigureAwait(false);
                    if (epJson["js"]?["data"] is JArray nestedArr)
                    {
                        var epIdx = 0;
                        foreach (var epObj in nestedArr)
                        {
                            epIdx++;
                            var rawEpId = epObj["id"]?.ToString()?.Trim() ?? $"{seasonId}:{epIdx}";
                            var epCmd = epObj["cmd"]?.ToString()?.Trim() ?? seasonCmd;
                            if (string.IsNullOrEmpty(epCmd)) continue;
                            var epTitle = epObj["name"]?.ToString()?.Trim();
                            if (string.IsNullOrWhiteSpace(epTitle)) epTitle = $"Episode {epIdx}";
                            var epNum = int.TryParse(epObj["series_number"]?.ToString(), NumberStyles.Integer, CultureInfo.InvariantCulture, out var sn) && sn > 0
                                ? sn
                                : epIdx;
                            var epId = rawEpId;
                            _seriesEpisodes[$"{source.Id}|{epId}"] = new CachedEpisodeCmd(epCmd, null);
                            episodes.Add(new SourceEpisodeDto(
                                Id: epId,
                                SeasonNumber: seasonNum,
                                EpisodeNumber: epNum,
                                Title: epTitle,
                                Overview: epObj["description"]?.ToString()?.Trim(),
                                Duration: epObj["time"]?.ToString()?.Trim(),
                                ContainerExtension: null,
                                StreamUrl: epId));
                        }
                    }
                }
                catch
                {
                    // Skip unreadable season
                }
            }

            if (episodes.Count > 0)
            {
                seasons.Add(new SourceSeasonDto(seasonNum, seasonName, episodes));
            }
        }

        if (seasons.Count == 0) return null;
        var first = data[0];
        var plot = first["description"]?.ToString()?.Trim();
        var poster = first["screenshot_uri"]?.ToString()?.Trim() ?? first["pic"]?.ToString()?.Trim();
        var year = first["year"]?.ToString()?.Trim();
        double? rating = double.TryParse(first["rating_imdb"]?.ToString()?.Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out var r) && r > 0 ? r : null;
        var title = first["o_name"]?.ToString()?.Trim();
        if (string.IsNullOrWhiteSpace(title)) title = first["name"]?.ToString()?.Trim() ?? "Series";

        return new SourceSeriesInfoDto(
            SourceId: source.Id,
            Id: seriesId,
            Name: title,
            Plot: string.IsNullOrWhiteSpace(plot) ? null : plot,
            PosterUrl: string.IsNullOrWhiteSpace(poster) ? null : poster,
            BackdropUrl: null,
            Year: string.IsNullOrWhiteSpace(year) ? null : year,
            Rating: rating,
            Seasons: seasons);
    }

    /// <summary>
    /// All details the portal has about one movie (kind "vod") or series. Portals have no request for a single title,
    /// so this searches for its name and takes the result with the same id.
    /// </summary>
    public async Task<TitleDetailsDto?> GetTitleDetailsAsync(
        IptvSourceConfig source,
        string kind,
        string id,
        string? name,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(name)) return null;
        var isSeries = kind == "series";
        var token = await GetTokenAsync(source, forceRefresh: false, cancellationToken).ConfigureAwait(false);
        var query = $"type={(isSeries ? "series" : "vod")}&action=get_ordered_list&category=*&search={Uri.EscapeDataString(name.Trim())}&sortby=added&p=1&JsHttpRequest=1-xml";
        var json = await CallPortalAsync(source, token, query, cancellationToken).ConfigureAwait(false);
        var match = (json["js"] as JObject)?["data"] is JArray data
            ? data.OfType<JObject>().FirstOrDefault(item => string.Equals(item["id"]?.ToString()?.Trim(), id, StringComparison.OrdinalIgnoreCase))
            : null;
        return match is null ? null : TitleDetails.FromStalker(match, isSeries);
    }

    public async Task<string?> ResolveSeriesEpisodeAsync(
        IptvSourceConfig source,
        string episodeId,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(episodeId)) return null;
        if (_seriesEpisodes.TryGetValue($"{source.Id}|{episodeId.Trim()}", out var entry))
        {
            return await CreateLinkAsync(source, "vod", entry.Cmd, cancellationToken, null, entry.EpisodeNumber).ConfigureAwait(false);
        }

        return null;
    }

    private static int? ParseTrailingInt(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return null;
        var m = System.Text.RegularExpressions.Regex.Match(raw, @"(\d+)\s*$");
        return m.Success && int.TryParse(m.Groups[1].Value, NumberStyles.Integer, CultureInfo.InvariantCulture, out var n) && n > 0 ? n : null;
    }

    public async Task<SourceVodPageDto> GetVodPageAsync(
        IptvSourceConfig source,
        string kind,
        string? categoryId = null,
        int page = 1,
        CancellationToken cancellationToken = default)
    {
        var token = await GetTokenAsync(source, forceRefresh: false, cancellationToken).ConfigureAwait(false);
        var normKind = kind.ToLowerInvariant() == "series" ? "series" : "vod";
        var catPart = string.IsNullOrWhiteSpace(categoryId) ? "*" : Uri.EscapeDataString(categoryId);
        var safePage = Math.Max(1, page);

        var query = $"type={normKind}&action=get_ordered_list&category={catPart}&sortby=added&p={safePage}&JsHttpRequest=1-xml";
        var json = await CallPortalAsync(source, token, query, cancellationToken).ConfigureAwait(false);
        var js = json["js"];
        var data = js?["data"] as JArray;
        if (data is null || data.Count == 0)
        {
            return new SourceVodPageDto([], 0, safePage, 14, false);
        }

        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var items = new List<SourceVodItemDto>(data.Count);
        AppendVodPage(data, source.Id, normKind, seen, items);

        var totalItems = js?["total_items"]?.Value<int?>() ?? items.Count;
        var pageSize = Math.Max(1, js?["max_page_items"]?.Value<int?>() ?? items.Count);
        var hasMore = safePage * pageSize < totalItems;

        return new SourceVodPageDto(items, totalItems, safePage, pageSize, hasMore);
    }

    public async Task<IReadOnlyList<SourceVodItemDto>> GetVodItemsAsync(
        IptvSourceConfig source,
        string kind,
        string? categoryId = null,
        CancellationToken cancellationToken = default,
        int maxPages = 20)
    {
        var token = await GetTokenAsync(source, forceRefresh: false, cancellationToken).ConfigureAwait(false);
        var normKind = kind.ToLowerInvariant() == "series" ? "series" : "vod";
        var catPart = string.IsNullOrWhiteSpace(categoryId) ? "*" : Uri.EscapeDataString(categoryId);

        var firstQuery = $"type={normKind}&action=get_ordered_list&category={catPart}&sortby=added&p=1&JsHttpRequest=1-xml";
        var firstJson = await CallPortalAsync(source, token, firstQuery, cancellationToken).ConfigureAwait(false);
        var firstJs = firstJson["js"];
        var firstData = firstJs?["data"] as JArray;
        if (firstData is null || firstData.Count == 0) return [];

        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var result = new List<SourceVodItemDto>();
        AppendVodPage(firstData, source.Id, normKind, seen, result);

        var totalItems = firstJs?["total_items"]?.Value<int?>() ?? firstData.Count;
        var pageSize = Math.Max(1, firstJs?["max_page_items"]?.Value<int?>() ?? firstData.Count);
        var totalPages = Math.Min(Math.Max(1, maxPages), (int)Math.Ceiling(totalItems / (double)pageSize));

        if (totalPages > 1)
        {
            const int batchSize = 4;
            for (var start = 2; start <= totalPages; start += batchSize)
            {
                var end = Math.Min(totalPages, start + batchSize - 1);
                var tasks = new List<Task<JObject>>(end - start + 1);
                for (var p = start; p <= end; p++)
                {
                    var q = $"type={normKind}&action=get_ordered_list&category={catPart}&sortby=added&p={p}&JsHttpRequest=1-xml";
                    tasks.Add(CallPortalAsync(source, token, q, cancellationToken));
                }

                var pages = await Task.WhenAll(tasks).ConfigureAwait(false);
                foreach (var pg in pages)
                {
                    if (pg["js"]?["data"] is JArray pageArr && pageArr.Count > 0)
                    {
                        AppendVodPage(pageArr, source.Id, normKind, seen, result);
                    }
                }
            }
        }

        return result;
    }

    private static void AppendVodPage(
        JArray data,
        string sourceId,
        string normKind,
        HashSet<string> seen,
        List<SourceVodItemDto> target)
    {
        foreach (var item in data)
        {
            var id = item["id"]?.ToString()?.Trim();
            if (string.IsNullOrEmpty(id) || !seen.Add(id)) continue;
            var ratingRaw = item["rating_imdb"]?.ToString() ?? item["rating"]?.ToString();
            double? rating = double.TryParse(ratingRaw, NumberStyles.Any, CultureInfo.InvariantCulture, out var r) && r > 0 ? r : null;
            target.Add(new SourceVodItemDto(
                SourceId: sourceId,
                Id: id,
                Name: item["name"]?.ToString()?.Trim() ?? "Untitled",
                Kind: normKind,
                CategoryId: item["category_id"]?.ToString()?.Trim() ?? string.Empty,
                PosterUrl: item["screenshot_uri"]?.ToString()?.Trim(),
                BackdropUrl: null,
                Plot: item["description"]?.ToString()?.Trim(),
                Year: item["year"]?.ToString()?.Trim(),
                Rating: rating,
                ContainerExtension: "mp4",
                StreamUrl: item["cmd"]?.ToString()?.Trim(),
                Duration: item["time"]?.ToString()?.Trim()));
        }
    }

    public int InvalidateSource(string sourceId)
    {
        var cleared = 0;
        if (_tokens.TryRemove(sourceId, out _)) cleared++;
        if (_resolvedEndpoints.TryRemove(sourceId, out _)) cleared++;

        var colonPrefix = sourceId + ":";
        var pipePrefix = sourceId + "|";
        foreach (var key in _links.Keys)
        {
            if (key.StartsWith(colonPrefix, StringComparison.OrdinalIgnoreCase)
                || key.StartsWith(pipePrefix, StringComparison.OrdinalIgnoreCase))
            {
                if (_links.TryRemove(key, out _)) cleared++;
            }
        }

        foreach (var key in _seriesEpisodes.Keys)
        {
            if (key.StartsWith(colonPrefix, StringComparison.OrdinalIgnoreCase)
                || key.StartsWith(pipePrefix, StringComparison.OrdinalIgnoreCase))
            {
                if (_seriesEpisodes.TryRemove(key, out _)) cleared++;
            }
        }

        return cleared;
    }

    public void InvalidateToken(string sourceId)
    {
        _tokens.TryRemove(sourceId, out _);
        _resolvedEndpoints.TryRemove(sourceId, out _);
    }

    public static string NormalizeMac(string? raw)
    {
        var s = (raw ?? string.Empty).Trim().Replace('-', ':').Replace('.', ':').ToUpperInvariant();
        return s;
    }

    public static string NormalizePortalUrl(string raw)
    {
        var trimmed = (raw ?? string.Empty).Trim().TrimEnd('/', '\\');
        if (string.IsNullOrEmpty(trimmed)) return string.Empty;
        if (trimmed.EndsWith("/portal.php", StringComparison.OrdinalIgnoreCase)
            || trimmed.EndsWith("/server/load.php", StringComparison.OrdinalIgnoreCase))
        {
            return trimmed;
        }

        return $"{trimmed}/portal.php";
    }

    public static IReadOnlyList<string> BuildEndpointCandidates(string raw)
    {
        var trimmed = (raw ?? string.Empty).Trim().TrimEnd('/', '\\');
        if (string.IsNullOrEmpty(trimmed)) return [];
        if (trimmed.EndsWith("/portal.php", StringComparison.OrdinalIgnoreCase)
            || trimmed.EndsWith("/server/load.php", StringComparison.OrdinalIgnoreCase))
        {
            return [trimmed];
        }

        var root = trimmed;
        if (root.EndsWith("/c", StringComparison.OrdinalIgnoreCase))
        {
            var baseHost = root[..^2].TrimEnd('/', '\\');
            return
            [
                $"{root}/portal.php",
                $"{baseHost}/portal.php",
                $"{baseHost}/server/load.php",
                $"{baseHost}/stalker_portal/server/load.php"
            ];
        }

        return
        [
            $"{root}/portal.php",
            $"{root}/server/load.php",
            $"{root}/stalker_portal/server/load.php"
        ];
    }

    public static string? CleanStalkerStreamUrl(string? rawCmd)
    {
        if (string.IsNullOrWhiteSpace(rawCmd)) return null;
        var s = rawCmd.Trim();
        // Stalker often returns commands like "ffmpeg http://...", "ffrt http://...", or "auto http://..."
        var httpIdx = s.IndexOf("http://", StringComparison.OrdinalIgnoreCase);
        if (httpIdx < 0) httpIdx = s.IndexOf("https://", StringComparison.OrdinalIgnoreCase);
        if (httpIdx >= 0) return s[httpIdx..].Trim();

        var spaceIdx = s.IndexOf(' ');
        if (spaceIdx > 0 && s[..spaceIdx].ToLowerInvariant() is "ffrt" or "ffmpeg" or "auto")
        {
            return s[(spaceIdx + 1)..].Trim();
        }

        return s;
    }

    private async Task<string> GetTokenAsync(IptvSourceConfig source, bool forceRefresh, CancellationToken cancellationToken, bool initializeProfile = true)
    {
        if (!forceRefresh && _tokens.TryGetValue(source.Id, out var cached) && cached.ExpiresAt > DateTimeOffset.UtcNow)
        {
            return cached.Token;
        }

        var candidates = _resolvedEndpoints.TryGetValue(source.Id, out var known) && !forceRefresh
            ? [known]
            : BuildEndpointCandidates(source.Url);

        Exception? lastErr = null;
        using var client = _httpClientFactory.CreateClient();
        client.Timeout = TimeSpan.FromSeconds(25);

        foreach (var endpoint in candidates)
        {
            try
            {
                var sep = endpoint.Contains('?') ? '&' : '?';
                var url = $"{endpoint}{sep}type=stb&action=handshake&token=&JsHttpRequest=1-xml";
                using var req = new HttpRequestMessage(HttpMethod.Get, url);
                ApplyStalkerHeaders(req, source, endpoint, token: null);

                using var resp = await client.SendAsync(req, cancellationToken).ConfigureAwait(false);
                if (!resp.IsSuccessStatusCode)
                {
                    lastErr = new HttpRequestException($"HTTP {(int)resp.StatusCode} from {SafeEndpoint(endpoint)}", null, resp.StatusCode);
                    continue;
                }

                var text = (await resp.Content.ReadAsStringAsync(cancellationToken).ConfigureAwait(false)).TrimStart('\uFEFF').Trim();
                if (string.IsNullOrWhiteSpace(text) || !text.StartsWith('{'))
                {
                    lastErr = new InvalidOperationException($"Non-JSON handshake response from {SafeEndpoint(endpoint)}");
                    continue;
                }

                var json = ParseStalkerJson(text, (int)resp.StatusCode, SafeEndpoint(endpoint));
                var token = json["js"]?["token"]?.ToString()?.Trim() ?? string.Empty;
                if (!string.IsNullOrEmpty(token))
                {
                    _resolvedEndpoints[source.Id] = endpoint;
                    _tokens[source.Id] = new CachedToken(token, DateTimeOffset.UtcNow.Add(TokenTtl));
                    if (initializeProfile)
                    {
                        // Many Stalker/Ministra portals require get_profile after handshake to bind the session
                        // before create_link play_tokens will be accepted by /play/live.php.
                        try
                        {
                            var profileUrl = $"{endpoint}{sep}{BuildProfileQuery(source)}";
                            using var profileReq = new HttpRequestMessage(HttpMethod.Get, profileUrl);
                            ApplyStalkerHeaders(profileReq, source, endpoint, token);
                            using var _ = await client.SendAsync(profileReq, cancellationToken).ConfigureAwait(false);
                        }
                        catch
                        {
                            // Non-fatal: some portals omit or reject get_profile
                        }
                    }
                    return token;
                }
            }
            catch (Exception ex)
            {
                lastErr = ex;
            }
        }

        if (lastErr is not null) throw lastErr;
        return string.Empty;
    }

    private async Task<JObject> CallPortalAsync(IptvSourceConfig source, string token, string query, CancellationToken cancellationToken)
    {
        var endpoint = _resolvedEndpoints.TryGetValue(source.Id, out var known)
            ? known
            : NormalizePortalUrl(source.Url);
        var sep = endpoint.Contains('?') ? '&' : '?';
        var url = $"{endpoint}{sep}{query}";

        using var client = _httpClientFactory.CreateClient();
        client.Timeout = TimeSpan.FromSeconds(30);
        using var req = new HttpRequestMessage(HttpMethod.Get, url);
        ApplyStalkerHeaders(req, source, endpoint, token);

        using var resp = await client.SendAsync(req, cancellationToken).ConfigureAwait(false);
        if (resp.StatusCode is System.Net.HttpStatusCode.Unauthorized or System.Net.HttpStatusCode.Forbidden)
        {
            // Retry once with a fresh handshake token
            _tokens.TryRemove(source.Id, out _);
            var fresh = await GetTokenAsync(source, forceRefresh: true, cancellationToken).ConfigureAwait(false);
            if (!string.IsNullOrWhiteSpace(fresh))
            {
                using var retryReq = new HttpRequestMessage(HttpMethod.Get, url);
                ApplyStalkerHeaders(retryReq, source, endpoint, fresh);
                using var retryResp = await client.SendAsync(retryReq, cancellationToken).ConfigureAwait(false);
                retryResp.EnsureSuccessStatusCode();
                var retryText = await retryResp.Content.ReadAsStringAsync(cancellationToken).ConfigureAwait(false);
                return ParseStalkerJson(retryText, (int)retryResp.StatusCode, SafeEndpoint(endpoint));
            }
        }

        resp.EnsureSuccessStatusCode();
        var text = await resp.Content.ReadAsStringAsync(cancellationToken).ConfigureAwait(false);
        return ParseStalkerJson(text, (int)resp.StatusCode, SafeEndpoint(endpoint));
    }

    public static JObject ParseStalkerJson(string? raw, int status, string safeEndpoint)
    {
        var text = (raw ?? string.Empty).TrimStart('\uFEFF').Trim();
        if (string.IsNullOrEmpty(text)) return new JObject();
        if (!text.StartsWith('{'))
        {
            throw new InvalidOperationException(
                $"Non-JSON response from Stalker portal (HTTP {status}) at {safeEndpoint}");
        }

        try
        {
            return JObject.Parse(text);
        }
        catch (Exception ex)
        {
            throw new InvalidOperationException(
                $"Invalid JSON from Stalker portal (HTTP {status}, {ex.GetType().Name}) at {safeEndpoint}");
        }
    }

    public static string BuildProfileQuery(IptvSourceConfig source)
    {
        var parts = new List<string>
        {
            "type=stb",
            "action=get_profile",
            $"hd=1",
            $"stb_type=MAG250",
            $"auth_second_step=0"
        };
        if (!string.IsNullOrWhiteSpace(source.SerialNumber))
            parts.Add($"sn={Uri.EscapeDataString(source.SerialNumber.Trim())}");
        if (!string.IsNullOrWhiteSpace(source.DeviceId))
            parts.Add($"device_id={Uri.EscapeDataString(source.DeviceId.Trim())}");
        if (!string.IsNullOrWhiteSpace(source.DeviceId2))
            parts.Add($"device_id2={Uri.EscapeDataString(source.DeviceId2.Trim())}");
        if (!string.IsNullOrWhiteSpace(source.Signature))
            parts.Add($"signature={Uri.EscapeDataString(source.Signature.Trim())}");
        if (!string.IsNullOrWhiteSpace(source.Signature2))
            parts.Add($"signature2={Uri.EscapeDataString(source.Signature2.Trim())}");
        parts.Add("JsHttpRequest=1-xml");
        return string.Join("&", parts);
    }

    public const string DefaultUserAgent = "Mozilla/5.0 (QtEmbedded; U; Linux; C) AppleWebKit/533.3 (KHTML, like Gecko) MAG200 stbapp ver: 2 rev: 250 Safari/533.3";

    public static string EffectiveUserAgent(IptvSourceConfig source)
        => string.IsNullOrWhiteSpace(source.UserAgent) ? DefaultUserAgent : source.UserAgent.Trim();

    public static Dictionary<string, string> BuildStreamHeaders(IptvSourceConfig source)
    {
        var headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            ["X-User-Agent"] = "Model: MAG250; Link: WiFi",
            ["Accept"] = "*/*"
        };
        if (Uri.TryCreate(source.Url, UriKind.Absolute, out var uri))
        {
            headers["Referer"] = $"{uri.Scheme}://{uri.Authority}/c/";
        }

        var mac = NormalizeMac(source.MacAddress);
        var lang = string.IsNullOrWhiteSpace(source.Language) ? "en" : source.Language.Trim();
        var tz = string.IsNullOrWhiteSpace(source.Timezone) ? "UTC" : source.Timezone.Trim();
        var cookies = new List<string>
        {
            $"mac={Uri.EscapeDataString(mac)}",
            $"stb_lang={Uri.EscapeDataString(lang)}",
            $"timezone={Uri.EscapeDataString(tz)}"
        };
        if (!string.IsNullOrWhiteSpace(source.SerialNumber))
            cookies.Add($"sn={Uri.EscapeDataString(source.SerialNumber.Trim())}");
        if (!string.IsNullOrWhiteSpace(source.DeviceId))
            cookies.Add($"device_id={Uri.EscapeDataString(source.DeviceId.Trim())}");
        if (!string.IsNullOrWhiteSpace(source.DeviceId2))
            cookies.Add($"device_id2={Uri.EscapeDataString(source.DeviceId2.Trim())}");
        headers["Cookie"] = string.Join("; ", cookies);
        return headers;
    }

    private static void ApplyStalkerHeaders(HttpRequestMessage req, IptvSourceConfig source, string endpoint, string? token)
    {
        var mac = NormalizeMac(source.MacAddress);
        var ua = EffectiveUserAgent(source);
        var lang = string.IsNullOrWhiteSpace(source.Language) ? "en" : source.Language.Trim();
        var tz = string.IsNullOrWhiteSpace(source.Timezone) ? "UTC" : source.Timezone.Trim();

        req.Headers.TryAddWithoutValidation("User-Agent", ua);
        req.Headers.TryAddWithoutValidation("X-User-Agent", "Model: MAG250; Link: WiFi");
        req.Headers.TryAddWithoutValidation("Accept", "*/*");
        if (Uri.TryCreate(endpoint, UriKind.Absolute, out var uri))
        {
            req.Headers.TryAddWithoutValidation("Referer", $"{uri.Scheme}://{uri.Authority}/c/");
        }

        var cookies = new List<string>
        {
            $"mac={Uri.EscapeDataString(mac)}",
            $"stb_lang={Uri.EscapeDataString(lang)}",
            $"timezone={Uri.EscapeDataString(tz)}"
        };
        if (!string.IsNullOrWhiteSpace(source.SerialNumber))
            cookies.Add($"sn={Uri.EscapeDataString(source.SerialNumber.Trim())}");
        if (!string.IsNullOrWhiteSpace(source.DeviceId))
            cookies.Add($"device_id={Uri.EscapeDataString(source.DeviceId.Trim())}");
        if (!string.IsNullOrWhiteSpace(source.DeviceId2))
            cookies.Add($"device_id2={Uri.EscapeDataString(source.DeviceId2.Trim())}");
        req.Headers.TryAddWithoutValidation("Cookie", string.Join("; ", cookies));

        if (!string.IsNullOrWhiteSpace(token))
        {
            req.Headers.TryAddWithoutValidation("Authorization", $"Bearer {token}");
        }
    }

    private sealed record CachedToken(string Token, DateTimeOffset ExpiresAt);
    private sealed record CachedLink(string Url, DateTimeOffset ExpiresAt);
    private sealed record CachedEpisodeCmd(string Cmd, int? EpisodeNumber);
}
