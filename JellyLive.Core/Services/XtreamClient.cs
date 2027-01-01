namespace Jellyfin.Plugin.JellyLive.Services;

public sealed class XtreamClient
{
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly ILogger<XtreamClient>? _logger;

    [Microsoft.Extensions.DependencyInjection.ActivatorUtilitiesConstructor]
    public XtreamClient(IHttpClientFactory httpClientFactory, ILogger<XtreamClient> logger)
    {
        _httpClientFactory = httpClientFactory;
        _logger = logger;
    }

    public XtreamClient(IHttpClientFactory httpClientFactory)
    {
        _httpClientFactory = httpClientFactory;
    }

    public async Task<SourceTestResultDto> TestAccountAsync(IptvSourceConfig source, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(source.Url) || string.IsNullOrWhiteSpace(source.Username) || string.IsNullOrWhiteSpace(source.Password))
        {
            return new SourceTestResultDto(false, "Server URL, username, and password are required.");
        }

        try
        {
            var url = BuildApiUrl(source, action: null);
            var json = await GetJsonAsync(source, url, cancellationToken).ConfigureAwait(false);
            var userInfo = json["user_info"];
            if (userInfo is null || userInfo.Type != JTokenType.Object)
            {
                return new SourceTestResultDto(false, "Unexpected response from Xtream server.");
            }

            var auth = userInfo["auth"]?.Value<int?>() ?? 0;
            var status = userInfo["status"]?.Value<string>() ?? "Unknown";
            if (auth != 1 && !string.Equals(status, "Active", StringComparison.OrdinalIgnoreCase))
            {
                return new SourceTestResultDto(false, $"Authentication failed (status: {status}).", AccountStatus: status);
            }

            DateTimeOffset? expires = null;
            if (long.TryParse(userInfo["exp_date"]?.ToString(), NumberStyles.Integer, CultureInfo.InvariantCulture, out var expUnix) && expUnix > 0)
            {
                expires = DateTimeOffset.FromUnixTimeSeconds(expUnix);
            }

            int.TryParse(userInfo["active_cons"]?.ToString(), NumberStyles.Integer, CultureInfo.InvariantCulture, out var active);
            int.TryParse(userInfo["max_connections"]?.ToString(), NumberStyles.Integer, CultureInfo.InvariantCulture, out var max);

            return new SourceTestResultDto(
                true,
                $"Connected ({status}).",
                AccountStatus: status,
                ExpiresAt: expires,
                ActiveConnections: active,
                MaxConnections: max);
        }
        catch (Exception ex)
        {
            return new SourceTestResultDto(false, $"Xtream connection failed: {ex.Message}");
        }
    }

    public async Task<IReadOnlyList<SourceCategoryDto>> GetCategoriesAsync(
        IptvSourceConfig source,
        string kind,
        CancellationToken cancellationToken = default)
    {
        var action = kind.ToLowerInvariant() switch
        {
            "vod" => "get_vod_categories",
            "series" => "get_series_categories",
            _ => "get_live_categories"
        };

        var arr = await GetJsonArrayAsync(source, BuildApiUrl(source, action), cancellationToken).ConfigureAwait(false);
        var result = new List<SourceCategoryDto>(arr.Count);
        foreach (var item in arr)
        {
            var id = item["category_id"]?.ToString()?.Trim();
            var name = item["category_name"]?.ToString()?.Trim();
            if (!string.IsNullOrEmpty(id) && !string.IsNullOrEmpty(name))
            {
                result.Add(new SourceCategoryDto(id, name, kind.ToLowerInvariant()));
            }
        }

        return result;
    }

    public async Task<IReadOnlyList<SourceChannelDto>> GetLiveStreamsAsync(
        IptvSourceConfig source,
        string? categoryId = null,
        CancellationToken cancellationToken = default)
    {
        var extra = string.IsNullOrWhiteSpace(categoryId)
            ? null
            : new Dictionary<string, string> { ["category_id"] = categoryId! };

        var arr = await GetJsonArrayAsync(source, BuildApiUrl(source, "get_live_streams", extra), cancellationToken).ConfigureAwait(false);
        var result = new List<SourceChannelDto>(arr.Count);
        foreach (var item in arr)
        {
            var streamId = item["stream_id"]?.ToString()?.Trim();
            if (string.IsNullOrEmpty(streamId)) continue;

            var name = item["name"]?.ToString()?.Trim() ?? "Channel";
            var catId = item["category_id"]?.ToString()?.Trim() ?? string.Empty;
            var num = item["num"]?.ToString()?.Trim();
            var logo = item["stream_icon"]?.ToString()?.Trim();
            var tvgId = item["epg_channel_id"]?.ToString()?.Trim();
            var hasArchive = (item["tv_archive"]?.Value<int?>() ?? 0) == 1;
            var archiveDays = item["tv_archive_duration"]?.Value<int?>() ?? 0;

            result.Add(new SourceChannelDto(
                SourceId: source.Id,
                Id: streamId,
                Name: name,
                CategoryId: catId,
                Number: string.IsNullOrEmpty(num) ? null : num,
                LogoUrl: string.IsNullOrEmpty(logo) ? null : logo,
                TvgId: string.IsNullOrEmpty(tvgId) ? null : tvgId,
                HasArchive: hasArchive,
                ArchiveDays: archiveDays,
                StreamUrl: BuildLiveStreamUrl(source, streamId, "m3u8")));
        }

        return result;
    }

    public async Task<IReadOnlyList<SourceVodItemDto>> GetVodStreamsAsync(
        IptvSourceConfig source,
        string? categoryId = null,
        CancellationToken cancellationToken = default)
    {
        var extra = string.IsNullOrWhiteSpace(categoryId)
            ? null
            : new Dictionary<string, string> { ["category_id"] = categoryId! };

        var arr = await GetJsonArrayAsync(source, BuildApiUrl(source, "get_vod_streams", extra), cancellationToken).ConfigureAwait(false);
        var result = new List<SourceVodItemDto>(arr.Count);
        foreach (var item in arr)
        {
            var id = item["stream_id"]?.ToString()?.Trim();
            if (string.IsNullOrEmpty(id)) continue;

            var ext = item["container_extension"]?.ToString()?.Trim();
            if (string.IsNullOrEmpty(ext)) ext = "mp4";

            result.Add(new SourceVodItemDto(
                SourceId: source.Id,
                Id: id,
                Name: item["name"]?.ToString()?.Trim() ?? "Movie",
                Kind: "movie",
                CategoryId: item["category_id"]?.ToString()?.Trim() ?? string.Empty,
                PosterUrl: EmptyToNull(item["stream_icon"]?.ToString()),
                BackdropUrl: null,
                Plot: EmptyToNull(item["plot"]?.ToString()),
                Year: EmptyToNull(item["year"]?.ToString())
                    ?? EmptyToNull(item["releaseDate"]?.ToString())
                    ?? EmptyToNull(item["release_date"]?.ToString())
                    ?? EmptyToNull(item["releasedate"]?.ToString()),
                Rating: ParseDouble(item["rating"]?.ToString()),
                ContainerExtension: ext,
                StreamUrl: BuildVodStreamUrl(source, id, ext)));
        }

        return result;
    }

    public async Task<IReadOnlyList<SourceVodItemDto>> GetSeriesAsync(
        IptvSourceConfig source,
        string? categoryId = null,
        CancellationToken cancellationToken = default)
    {
        var extra = string.IsNullOrWhiteSpace(categoryId)
            ? null
            : new Dictionary<string, string> { ["category_id"] = categoryId! };

        var arr = await GetJsonArrayAsync(source, BuildApiUrl(source, "get_series", extra), cancellationToken).ConfigureAwait(false);
        var result = new List<SourceVodItemDto>(arr.Count);
        foreach (var item in arr)
        {
            var id = item["series_id"]?.ToString()?.Trim();
            if (string.IsNullOrEmpty(id)) continue;

            var backdrop = item["backdrop_path"] is JArray bp && bp.Count > 0
                ? EmptyToNull(bp[0]?.ToString())
                : EmptyToNull(item["backdrop_path"]?.ToString());

            result.Add(new SourceVodItemDto(
                SourceId: source.Id,
                Id: id,
                Name: item["name"]?.ToString()?.Trim() ?? "Series",
                Kind: "series",
                CategoryId: item["category_id"]?.ToString()?.Trim() ?? string.Empty,
                PosterUrl: EmptyToNull(item["cover"]?.ToString()),
                BackdropUrl: backdrop,
                Plot: EmptyToNull(item["plot"]?.ToString()),
                Year: EmptyToNull(item["releaseDate"]?.ToString())
                    ?? EmptyToNull(item["release_date"]?.ToString())
                    ?? EmptyToNull(item["releasedate"]?.ToString())
                    ?? EmptyToNull(item["year"]?.ToString()),
                Rating: ParseDouble(item["rating"]?.ToString()),
                ContainerExtension: null,
                StreamUrl: null));
        }

        return result;
    }

    private static int? ParseSeason(string? raw) =>
        int.TryParse(raw, NumberStyles.Integer, CultureInfo.InvariantCulture, out var n) ? n : null;

    public async Task<SourceSeriesInfoDto?> GetSeriesInfoAsync(
        IptvSourceConfig source,
        string seriesId,
        CancellationToken cancellationToken = default)
    {
        var json = await GetJsonAsync(
            source,
            BuildApiUrl(source, "get_series_info", new Dictionary<string, string> { ["series_id"] = seriesId }),
            cancellationToken).ConfigureAwait(false);

        var info = json["info"] as JObject; // PHP panels send [] when it is empty
        var seasonsMap = new SortedDictionary<int, List<SourceEpisodeDto>>();

        // Usually an object keyed by season number; some panels send an array of seasons or a flat episode list.
        IEnumerable<(int? Season, JArray? Episodes)> groups = json["episodes"] switch
        {
            JObject bySeason => bySeason.Properties().Select(p => (ParseSeason(p.Name), p.Value as JArray)),
            JArray list when list.Any(x => x is JArray) => list.Select((x, i) => ((int?)(ParseSeason((x as JArray)?.FirstOrDefault()?["season"]?.ToString()) ?? i + 1), x as JArray)),
            JArray flat => [(null, flat)],
            _ => []
        };
        foreach (var (groupSeason, epArr) in groups)
        {
            if (epArr is null) continue;
            foreach (var ep in epArr)
            {
                var seasonNum = groupSeason ?? ParseSeason(ep["season"]?.ToString()) ?? 1;
                if (!seasonsMap.TryGetValue(seasonNum, out var list))
                {
                    list = [];
                    seasonsMap[seasonNum] = list;
                }

                var epId = ep["id"]?.ToString()?.Trim();
                if (string.IsNullOrEmpty(epId)) continue;

                var ext = EmptyToNull(ep["container_extension"]?.ToString()) ?? "mp4";
                int.TryParse(ep["episode_num"]?.ToString(), NumberStyles.Integer, CultureInfo.InvariantCulture, out var epNum);
                var epInfo = ep["info"] as JObject;

                list.Add(new SourceEpisodeDto(
                    Id: epId,
                    SeasonNumber: seasonNum,
                    EpisodeNumber: epNum,
                    Title: EmptyToNull(ep["title"]?.ToString()) ?? $"Episode {epNum}",
                    Overview: EmptyToNull(epInfo?["plot"]?.ToString()),
                    Duration: EmptyToNull(epInfo?["duration"]?.ToString()) ?? SecondsToDuration(epInfo?["duration_secs"]?.ToString()),
                    ContainerExtension: ext,
                    StreamUrl: BuildEpisodeStreamUrl(source, epId, ext),
                    AirDate: TitleDetails.Text(epInfo, "releasedate", "release_date", "air_date"),
                    Rating: TitleDetails.Rating(TitleDetails.Text(epInfo, "rating")),
                    ImageUrl: TitleDetails.WebUrl(TitleDetails.Text(epInfo, "movie_image", "cover_big")),
                    Video: TitleDetails.DescribeVideo(epInfo?["video"]),
                    Audio: TitleDetails.DescribeAudio(epInfo?["audio"])));
            }
        }

        var seasons = seasonsMap
            .Select(kvp => new SourceSeasonDto(
                kvp.Key,
                $"Season {kvp.Key}",
                kvp.Value.OrderBy(e => e.EpisodeNumber).ToList()))
            .ToList();

        var backdrop = info?["backdrop_path"] is JArray bp && bp.Count > 0
            ? EmptyToNull(bp[0]?.ToString())
            : EmptyToNull(info?["backdrop_path"]?.ToString());

        return new SourceSeriesInfoDto(
            SourceId: source.Id,
            Id: seriesId,
            Name: EmptyToNull(info?["name"]?.ToString()) ?? "Series",
            Plot: EmptyToNull(info?["plot"]?.ToString()),
            PosterUrl: EmptyToNull(info?["cover"]?.ToString()),
            BackdropUrl: backdrop,
            Year: EmptyToNull(info?["releaseDate"]?.ToString()),
            Rating: ParseDouble(info?["rating"]?.ToString()),
            Seasons: seasons);
    }

    /// <summary>All details the panel has about one movie (kind "vod") or series.</summary>
    public async Task<TitleDetailsDto?> GetTitleDetailsAsync(
        IptvSourceConfig source,
        string kind,
        string id,
        CancellationToken cancellationToken = default)
    {
        var isSeries = kind == "series";
        var url = BuildApiUrl(source, isSeries ? "get_series_info" : "get_vod_info", new Dictionary<string, string> { [isSeries ? "series_id" : "vod_id"] = id });
        return TitleDetails.FromXtream(await GetJsonAsync(source, url, cancellationToken).ConfigureAwait(false), isSeries);
    }

    public async Task<IReadOnlyList<SourceEpgEntryDto>> GetShortEpgAsync(
        IptvSourceConfig source,
        string streamId,
        int limit = 12,
        CancellationToken cancellationToken = default)
    {
        var json = await GetJsonAsync(
            source,
            BuildApiUrl(source, "get_short_epg", new Dictionary<string, string>
            {
                ["stream_id"] = streamId,
                ["limit"] = Math.Clamp(limit, 1, 50).ToString(CultureInfo.InvariantCulture)
            }),
            cancellationToken).ConfigureAwait(false);

        var result = new List<SourceEpgEntryDto>();
        if (json["epg_listings"] is not JArray listings)
        {
            return result;
        }

        foreach (var item in listings)
        {
            var title = DecodeMaybeBase64(item["title"]?.ToString());
            if (string.IsNullOrWhiteSpace(title)) continue;

            var desc = DecodeMaybeBase64(item["description"]?.ToString());
            if (!TryParseUnixOrDate(item["start_timestamp"]?.ToString(), item["start"]?.ToString(), out var start)
                || !TryParseUnixOrDate(item["stop_timestamp"]?.ToString(), item["end"]?.ToString(), out var end))
            {
                continue;
            }

            result.Add(new SourceEpgEntryDto(title, string.IsNullOrWhiteSpace(desc) ? null : desc, start, end));
        }

        return result.OrderBy(e => e.StartDate).ToList();
    }

    public static string NormalizeBaseUrl(string? url)
        => (url ?? string.Empty).Trim().TrimEnd('/', '\\');

    public static string BuildApiUrl(IptvSourceConfig source, string? action, IDictionary<string, string>? extra = null)
    {
        var baseUrl = NormalizeBaseUrl(source.Url);
        var parts = new List<string>
        {
            $"username={Uri.EscapeDataString(source.Username)}",
            $"password={Uri.EscapeDataString(source.Password)}"
        };
        if (!string.IsNullOrWhiteSpace(action))
        {
            parts.Add($"action={Uri.EscapeDataString(action)}");
        }
        if (extra is not null)
        {
            foreach (var (k, v) in extra)
            {
                parts.Add($"{Uri.EscapeDataString(k)}={Uri.EscapeDataString(v)}");
            }
        }

        return $"{baseUrl}/player_api.php?{string.Join('&', parts)}";
    }

    public static string BuildLiveStreamUrl(IptvSourceConfig source, string streamId, string extension = "m3u8")
        => $"{NormalizeBaseUrl(source.Url)}/live/{Uri.EscapeDataString(source.Username)}/{Uri.EscapeDataString(source.Password)}/{Uri.EscapeDataString(streamId)}.{extension}";

    public static string BuildVodStreamUrl(IptvSourceConfig source, string streamId, string extension = "mp4")
        => $"{NormalizeBaseUrl(source.Url)}/movie/{Uri.EscapeDataString(source.Username)}/{Uri.EscapeDataString(source.Password)}/{Uri.EscapeDataString(streamId)}.{extension}";

    public static string BuildEpisodeStreamUrl(IptvSourceConfig source, string episodeId, string extension = "mp4")
        => $"{NormalizeBaseUrl(source.Url)}/series/{Uri.EscapeDataString(source.Username)}/{Uri.EscapeDataString(source.Password)}/{Uri.EscapeDataString(episodeId)}.{extension}";

    public static string DecodeMaybeBase64(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return string.Empty;
        var s = raw.Trim();
        if (s.Length >= 4 && s.Length % 4 == 0 && !s.Contains(' ') && s.All(c => char.IsLetterOrDigit(c) || c is '+' or '/' or '='))
        {
            try
            {
                var bytes = Convert.FromBase64String(s);
                var decoded = Encoding.UTF8.GetString(bytes);
                if (decoded.All(c => !char.IsControl(c) || c is '\r' or '\n' or '\t'))
                {
                    return decoded.Trim();
                }
            }
            catch
            {
                /* not base64 */
            }
        }

        return s;
    }

    private async Task<JObject> GetJsonAsync(IptvSourceConfig source, string url, CancellationToken cancellationToken)
    {
        var (status, contentType, text) = await FetchBodyAsync(source, url, TimeSpan.FromSeconds(30), cancellationToken).ConfigureAwait(false);
        var endpoint = SafeEndpointLabel(url);
        if (!text.StartsWith('{'))
        {
            var snippet = RedactSnippet(text, source, 200);
            _logger?.LogWarning("JellyLive: Xtream non-JSON response (HTTP {Status}, {ContentType}) at {Endpoint}: {Snippet}", status, contentType, endpoint, snippet);
            throw new InvalidOperationException(
                $"Xtream server returned non-JSON response (HTTP {status}, {contentType}) at {endpoint}: {snippet}");
        }

        try
        {
            return JObject.Parse(text);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            var snippet = RedactSnippet(text, source, 200);
            _logger?.LogWarning("JellyLive: Xtream invalid JSON (HTTP {Status}, {ContentType}) at {Endpoint}: {Snippet}", status, contentType, endpoint, snippet);
            throw new InvalidOperationException(
                $"Invalid JSON from Xtream server (HTTP {status}, {contentType}) at {endpoint}: {snippet}");
        }
    }

    private async Task<JArray> GetJsonArrayAsync(IptvSourceConfig source, string url, CancellationToken cancellationToken)
    {
        var (status, contentType, text) = await FetchBodyAsync(source, url, TimeSpan.FromSeconds(45), cancellationToken).ConfigureAwait(false);
        var endpoint = SafeEndpointLabel(url);
        if (!text.StartsWith('[') && !text.StartsWith('{'))
        {
            var snippet = RedactSnippet(text, source, 200);
            _logger?.LogWarning("JellyLive: Xtream non-JSON list response (HTTP {Status}, {ContentType}) at {Endpoint}: {Snippet}", status, contentType, endpoint, snippet);
            throw new InvalidOperationException(
                $"Xtream server returned non-JSON response (HTTP {status}, {contentType}) at {endpoint}: {snippet}");
        }

        try
        {
            var token = JToken.Parse(text);
            if (token is JArray arr) return arr;
            if (token is JObject obj)
            {
                if (obj["user_info"] is JObject ui)
                {
                    var uiStatus = ui["status"]?.ToString() ?? "Unknown";
                    throw new InvalidOperationException(
                        $"Xtream server returned account info instead of list data (HTTP {status}, status: {uiStatus}) at {endpoint}.");
                }

                // Some Xtream panels serialize indexed lists as {"0": {...}, "1": {...}}
                var mapped = new JArray();
                foreach (var prop in obj.Properties())
                {
                    if (prop.Value is JObject item) mapped.Add(item);
                }
                return mapped;
            }
        }
        catch (InvalidOperationException)
        {
            throw;
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            var snippet = RedactSnippet(text, source);
            throw new InvalidOperationException(
                $"Invalid JSON from Xtream server (HTTP {status}, {contentType}) at {endpoint}: {snippet}");
        }

        throw new InvalidOperationException(
            $"Unexpected JSON format from Xtream server (HTTP {status}, {contentType}) at {endpoint}: {RedactSnippet(text, source)}");
    }

    private async Task<(int Status, string ContentType, string Body)> FetchBodyAsync(
        IptvSourceConfig source,
        string url,
        TimeSpan timeout,
        CancellationToken cancellationToken)
    {
        using var client = _httpClientFactory.CreateClient();
        client.Timeout = timeout;
        using var req = new HttpRequestMessage(HttpMethod.Get, url);
        var ua = string.IsNullOrWhiteSpace(source.UserAgent) ? "JellyLive/2.0" : source.UserAgent.Trim();
        req.Headers.TryAddWithoutValidation("User-Agent", ua);
        req.Headers.TryAddWithoutValidation("Accept", "application/json, */*");
        req.Headers.TryAddWithoutValidation("Accept-Encoding", "gzip, deflate, br");

        using var resp = await client.SendAsync(req, cancellationToken).ConfigureAwait(false);
        var status = (int)resp.StatusCode;
        var contentType = resp.Content.Headers.ContentType?.MediaType ?? "unknown";
        var charSet = resp.Content.Headers.ContentType?.CharSet;
        var contentEncodings = resp.Content.Headers.ContentEncoding.ToList();
        var encodingLabel = contentEncodings.Count > 0 ? string.Join(", ", contentEncodings) : "none";
        var rawBytes = await resp.Content.ReadAsByteArrayAsync(cancellationToken).ConfigureAwait(false);
        var endpoint = SafeEndpointLabel(url);

        var decodedBytes = DecompressIfNeeded(rawBytes, contentEncodings);
        var encoding = ResolveTextEncoding(charSet);
        var raw = encoding.GetString(decodedBytes);
        var text = raw.TrimStart('\uFEFF').Trim();

        if (!resp.IsSuccessStatusCode)
        {
            var snippet = string.IsNullOrEmpty(text)
                ? "(empty body)"
                : LooksBinary(text)
                    ? $"(binary data, {rawBytes.Length} bytes, magic: {FormatHexPrefix(rawBytes)})"
                    : RedactSnippet(text, source, 200);
            _logger?.LogWarning(
                "JellyLive: Xtream HTTP {Status} ({ContentType}, encoding: {Encoding}, {Bytes} bytes) at {Endpoint}: {Snippet}",
                status,
                contentType,
                encodingLabel,
                rawBytes.Length,
                endpoint,
                snippet);
            throw new InvalidOperationException(
                $"Xtream server returned HTTP {status} ({contentType}) at {endpoint}: {snippet}");
        }

        if (string.IsNullOrEmpty(text))
        {
            _logger?.LogWarning(
                "JellyLive: Xtream empty response (HTTP {Status}, {ContentType}, encoding: {Encoding}) at {Endpoint}",
                status,
                contentType,
                encodingLabel,
                endpoint);
            throw new InvalidOperationException(
                $"Xtream server returned an empty response (HTTP {status}, {contentType}) at {endpoint}. Check the server URL, port, and provider compatibility.");
        }

        if (LooksBinary(text))
        {
            var hex = FormatHexPrefix(rawBytes);
            _logger?.LogWarning(
                "JellyLive: Xtream returned binary/undecodable payload (HTTP {Status}, {ContentType}, encoding: {Encoding}, {Bytes} bytes, magic: {Hex}) at {Endpoint}",
                status,
                contentType,
                encodingLabel,
                rawBytes.Length,
                hex,
                endpoint);
            throw new InvalidOperationException(
                $"Xtream server returned binary/undecodable data (HTTP {status}, {contentType}, encoding: {encodingLabel}, {rawBytes.Length} bytes, magic: {hex}) at {endpoint}. Try setting a custom User-Agent or verify the provider does not encrypt/compress list endpoints with an unsupported format.");
        }

        return (status, contentType, text);
    }

    internal static byte[] DecompressIfNeeded(byte[] rawBytes, IReadOnlyList<string> contentEncodings)
    {
        if (rawBytes.Length == 0)
        {
            return rawBytes;
        }

        // Apply declared Content-Encoding headers in reverse order
        var current = rawBytes;
        for (var i = contentEncodings.Count - 1; i >= 0; i--)
        {
            var enc = (contentEncodings[i] ?? string.Empty).Trim().ToLowerInvariant();
            if (enc is "gzip" or "x-gzip")
            {
                if (TryDecompressGzip(current, out var gzOut)) current = gzOut;
            }
            else if (enc == "br")
            {
                if (TryDecompressBrotli(current, out var brOut)) current = brOut;
            }
            else if (enc == "deflate")
            {
                if (TryDecompressZlibOrDeflate(current, out var dfOut)) current = dfOut;
            }
        }

        // Magic-byte fallback for panels that compress bodies without setting Content-Encoding
        if (ReferenceEquals(current, rawBytes) || current.SequenceEqual(rawBytes))
        {
            if (current.Length >= 2 && current[0] == 0x1F && current[1] == 0x8B && TryDecompressGzip(current, out var gzMagic))
            {
                return gzMagic;
            }

            if (current.Length >= 2 && current[0] == 0x78 && current[1] is 0x01 or 0x5E or 0x9C or 0xDA && TryDecompressZlibOrDeflate(current, out var zlMagic))
            {
                return zlMagic;
            }
        }

        return current;
    }

    private static bool TryDecompressGzip(byte[] input, out byte[] output)
    {
        try
        {
            using var ms = new MemoryStream(input);
            using var gz = new GZipStream(ms, CompressionMode.Decompress);
            using var outMs = new MemoryStream();
            gz.CopyTo(outMs);
            output = outMs.ToArray();
            return output.Length > 0;
        }
        catch
        {
            output = input;
            return false;
        }
    }

    private static bool TryDecompressBrotli(byte[] input, out byte[] output)
    {
        try
        {
            using var ms = new MemoryStream(input);
            using var br = new BrotliStream(ms, CompressionMode.Decompress);
            using var outMs = new MemoryStream();
            br.CopyTo(outMs);
            output = outMs.ToArray();
            return output.Length > 0;
        }
        catch
        {
            output = input;
            return false;
        }
    }

    private static bool TryDecompressZlibOrDeflate(byte[] input, out byte[] output)
    {
        try
        {
            using var ms = new MemoryStream(input);
            using var zl = new ZLibStream(ms, CompressionMode.Decompress);
            using var outMs = new MemoryStream();
            zl.CopyTo(outMs);
            output = outMs.ToArray();
            return output.Length > 0;
        }
        catch
        {
            try
            {
                using var ms = new MemoryStream(input);
                using var df = new DeflateStream(ms, CompressionMode.Decompress);
                using var outMs = new MemoryStream();
                df.CopyTo(outMs);
                output = outMs.ToArray();
                return output.Length > 0;
            }
            catch
            {
                output = input;
                return false;
            }
        }
    }

    private static Encoding ResolveTextEncoding(string? charSet)
    {
        if (!string.IsNullOrWhiteSpace(charSet))
        {
            try
            {
                return Encoding.GetEncoding(charSet.Trim().Trim('"'));
            }
            catch
            {
                /* fallback to UTF-8 */
            }
        }

        return Encoding.UTF8;
    }

    internal static bool LooksBinary(string text)
    {
        var sampleLen = Math.Min(text.Length, 256);
        var bad = 0;
        for (var i = 0; i < sampleLen; i++)
        {
            var c = text[i];
            if (c == '\uFFFD' || (c < 0x20 && c is not '\r' and not '\n' and not '\t'))
            {
                bad++;
                if (bad >= 3)
                {
                    return true;
                }
            }
        }

        return false;
    }

    private static string FormatHexPrefix(byte[] bytes, int maxBytes = 12)
    {
        if (bytes.Length == 0) return "(empty)";
        var len = Math.Min(bytes.Length, maxBytes);
        return Convert.ToHexString(bytes.AsSpan(0, len));
    }

    public static string SafeEndpointLabel(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri)) return "player_api.php";
        var q = uri.Query;
        var actionIdx = q.IndexOf("action=", StringComparison.OrdinalIgnoreCase);
        if (actionIdx >= 0)
        {
            var end = q.IndexOf('&', actionIdx);
            var actionPart = end >= 0 ? q[actionIdx..end] : q[actionIdx..];
            return $"{uri.Scheme}://{uri.Authority}{uri.AbsolutePath}?{actionPart}";
        }
        return $"{uri.Scheme}://{uri.Authority}{uri.AbsolutePath}";
    }

    public static string RedactSnippet(string raw, IptvSourceConfig source, int maxLen = 120)
    {
        var s = (raw ?? string.Empty).Replace('\r', ' ').Replace('\n', ' ').Trim();
        if (!string.IsNullOrEmpty(source.Password)) s = s.Replace(source.Password, "***", StringComparison.Ordinal);
        if (!string.IsNullOrEmpty(source.Username)) s = s.Replace(source.Username, "***", StringComparison.Ordinal);
        return s.Length <= maxLen ? s : s[..maxLen] + "...";
    }

    private static string? EmptyToNull(string? raw) =>
        string.IsNullOrWhiteSpace(raw) ? null : raw.Trim();

    private static string? SecondsToDuration(string? raw) =>
        int.TryParse(raw, NumberStyles.None, CultureInfo.InvariantCulture, out var seconds) && seconds > 0
            ? $"{seconds / 3600:00}:{seconds / 60 % 60:00}:{seconds % 60:00}"
            : null;

    private static double? ParseDouble(string? raw) =>
        double.TryParse(raw, NumberStyles.Float, CultureInfo.InvariantCulture, out var val) ? val : null;

    private static bool TryParseUnixOrDate(string? unixRaw, string? dateRaw, out DateTimeOffset result)
    {
        result = default;
        if (long.TryParse(unixRaw, NumberStyles.Integer, CultureInfo.InvariantCulture, out var ts) && ts > 0)
        {
            result = DateTimeOffset.FromUnixTimeSeconds(ts);
            return true;
        }

        return DateTimeOffset.TryParse(dateRaw, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out result);
    }
}
