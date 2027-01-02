namespace Jellyfin.Plugin.JellyLive.Services;

public sealed partial class StreamProxyService
{
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly ILogger<StreamProxyService>? _logger;
    private readonly ConcurrentDictionary<string, TokenEntry> _tokens = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<string, ProbeCacheEntry> _audioProbeCache = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<string, double> _streamDurations = new(StringComparer.OrdinalIgnoreCase);
    private readonly ConcurrentDictionary<string, HlsRemuxSession> _hlsSessionsByToken = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<string, string> _hlsTokenByKey = new(StringComparer.OrdinalIgnoreCase);
    private readonly SemaphoreSlim _hlsLock = new(1, 1);
    private readonly byte[] _hmacKey = RandomNumberGenerator.GetBytes(32);

    private const int MaxRedirects = 5;
    private const int MaxPlaylistBytes = 8 * 1024 * 1024;
    private const int MaxDiagnosePlaylistBytes = 1024 * 1024;
    private const int MaxPlaylistDepth = 2;
    private const string ProxyUserAgent = "VLC/3.0.20 LibVLC/3.0.20";
    private static readonly TimeSpan DiagnoseTimeout = TimeSpan.FromSeconds(10);
    private static readonly TimeSpan TokenTtl = TimeSpan.FromHours(6);
    private static readonly TimeSpan ProbeCacheTtl = TimeSpan.FromMinutes(30);
    private static readonly TimeSpan HlsIdleTimeout = TimeSpan.FromSeconds(45);

    /// <summary>Long enough for a pause: Safari reads nothing while it is paused.</summary>
    private static readonly TimeSpan HlsAbandonedTimeout = TimeSpan.FromMinutes(5);
    private static readonly HashSet<string> IncompatibleAudioCodecs = new(StringComparer.OrdinalIgnoreCase)
    {
        "ac3", "eac3", "ec3", "ac4", "dts", "dca", "truehd", "mlp", "lpcm",
        "pcm_s16le", "pcm_s24le", "pcm_s32le", "pcm_alaw", "pcm_mulaw",
        "mp2", "wmav1", "wmav2", "wmapro", "wmalossless", "amr_nb", "amr_wb"
    };

    public StreamProxyService(IHttpClientFactory httpClientFactory, ILogger<StreamProxyService>? logger = null)
    {
        _httpClientFactory = httpClientFactory;
        _logger = logger;
    }

    public static string EffectiveUserAgent(string? userAgent)
        => string.IsNullOrWhiteSpace(userAgent) ? ProxyUserAgent : userAgent.Trim();

    /// <summary>
    /// The status a browser may see for a provider status. Browsers treat a 407 as a broken connection
    /// and hide it from the page, so the player could never tell the user what happened.
    /// </summary>
    public static int ClientStatusCode(int providerStatus)
        => providerStatus == StatusCodes.Status407ProxyAuthenticationRequired ? StatusCodes.Status403Forbidden : providerStatus;

    public string RegisterSegmentToken(string absoluteUrl, string? userAgent = null, IReadOnlyDictionary<string, string>? extraHeaders = null, string? stationKey = null)
    {
        PruneExpiredTokens();
        var hash = HMACSHA256.HashData(_hmacKey, Encoding.UTF8.GetBytes(absoluteUrl));
        var token = Convert.ToHexString(hash)[..24].ToLowerInvariant();
        _tokens[token] = new TokenEntry(absoluteUrl, string.IsNullOrWhiteSpace(userAgent) ? null : userAgent.Trim(), extraHeaders, DateTimeOffset.UtcNow.Add(TokenTtl), stationKey);
        return token;
    }

    public string? StationKeyOfToken(string token) => _tokens.TryGetValue(token, out var entry) ? entry.StationKey : null;

    public bool TryResolveToken(string token, out string url)
        => TryResolveToken(token, out url, out _, out _);

    public bool TryResolveToken(string token, out string url, out string? userAgent)
        => TryResolveToken(token, out url, out userAgent, out _);

    public bool TryResolveToken(string token, out string url, out string? userAgent, out IReadOnlyDictionary<string, string>? extraHeaders)
    {
        url = string.Empty;
        userAgent = null;
        extraHeaders = null;
        if (string.IsNullOrWhiteSpace(token)) return false;
        if (_tokens.TryGetValue(token, out var entry) && entry.ExpiresAt > DateTimeOffset.UtcNow)
        {
            url = entry.Url;
            userAgent = entry.UserAgent;
            extraHeaders = entry.ExtraHeaders;
            return true;
        }

        _tokens.TryRemove(token, out _);
        return false;
    }

    public async Task ProxyAsync(
        HttpContext httpContext,
        string targetUrl,
        CancellationToken cancellationToken = default,
        string? userAgent = null,
        IReadOnlyDictionary<string, string>? extraHeaders = null,
        string? durationCacheKey = null,
        string? stationKey = null,
        bool isStationPiece = false)
    {
        var ua = EffectiveUserAgent(userAgent);
        var currentUrl = targetUrl;
        HttpResponseMessage? response = null;

        try
        {
            for (var redirects = 0; redirects <= MaxRedirects; redirects++)
            {
                if (!Uri.TryCreate(currentUrl, UriKind.Absolute, out var uri)
                    || (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps))
                {
                    httpContext.Response.StatusCode = StatusCodes.Status400BadRequest;
                    await httpContext.Response.WriteAsync("Unsupported stream URL scheme.", cancellationToken).ConfigureAwait(false);
                    return;
                }

                var method = HttpMethods.IsHead(httpContext.Request.Method) ? HttpMethod.Head : HttpMethod.Get;
                using var req = new HttpRequestMessage(method, uri);
                req.Headers.TryAddWithoutValidation("User-Agent", ua);
                ApplyExtraHeaders(req, extraHeaders);
                if (httpContext.Request.Headers.TryGetValue("Range", out var rangeVal)
                    && RangeHeaderValue.TryParse(rangeVal.ToString(), out var parsedRange))
                {
                    req.Headers.Range = parsedRange;
                }
                if (stationKey is not null && !isStationPiece) req.Headers.TryAddWithoutValidation(IcyRequestHeader, "1");

                var client = _httpClientFactory.CreateClient();
                client.Timeout = TimeSpan.FromSeconds(30);
                // Note: HttpClientHandler may follow redirects automatically; handle manual 3xx too
                response = await client.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, cancellationToken).ConfigureAwait(false);

                var code = (int)response.StatusCode;
                if (code is 301 or 302 or 303 or 307 or 308 && response.Headers.Location is not null)
                {
                    var nextUri = response.Headers.Location.IsAbsoluteUri
                        ? response.Headers.Location
                        : new Uri(uri, response.Headers.Location);
                    response.Dispose();
                    response = null;
                    currentUrl = nextUri.AbsoluteUri;
                    continue;
                }

                break;
            }

            if (response is null)
            {
                httpContext.Response.StatusCode = StatusCodes.Status502BadGateway;
                await httpContext.Response.WriteAsync("Too many redirects from upstream stream.", cancellationToken).ConfigureAwait(false);
                return;
            }

            var contentType = response.Content.Headers.ContentType?.MediaType?.ToLowerInvariant() ?? string.Empty;
            if (!response.IsSuccessStatusCode)
            {
                var finalReqUri = response.RequestMessage?.RequestUri;
                var loggedHost = finalReqUri is not null ? RedactedHost(finalReqUri.AbsoluteUri) : RedactedHost(currentUrl);
                _logger?.LogWarning(
                    "JellyLive stream proxy non-2xx from {Host}: HTTP {Status} (Content-Type: {ContentType}, UA: {UserAgent})",
                    loggedHost,
                    (int)response.StatusCode,
                    string.IsNullOrEmpty(contentType) ? "none" : contentType,
                    ua);
                // The body is the provider's error page, which nobody needs and which must not run on this site
                httpContext.Response.StatusCode = ClientStatusCode((int)response.StatusCode);
                httpContext.Response.Headers["X-JellyLive-Upstream-Status"] = ((int)response.StatusCode).ToString(CultureInfo.InvariantCulture);
                httpContext.Response.Headers.CacheControl = "no-store";
                httpContext.Response.Headers["Access-Control-Allow-Origin"] = "*";
                return;
            }
            else
            {
                var reqExt = httpContext.Request.Query["ext"].ToString();
                var isLiveReq = httpContext.Request.Path.Value?.Contains("/live/", StringComparison.OrdinalIgnoreCase) == true;
                var isTsReq = string.Equals(reqExt, "ts", StringComparison.OrdinalIgnoreCase);
                _logger?.LogDebug(
                    "JellyLive stream proxy {Status} from {Host} (Content-Type: {ContentType}, reqExt: {ReqExt})",
                    (int)response.StatusCode,
                    RedactedHost(response.RequestMessage?.RequestUri?.AbsoluteUri ?? currentUrl),
                    string.IsNullOrEmpty(contentType) ? "none" : contentType,
                    string.IsNullOrEmpty(reqExt) ? "none" : reqExt);
                if (isLiveReq && !isTsReq && contentType.Contains("mp2t", StringComparison.Ordinal))
                {
                    httpContext.Response.StatusCode = StatusCodes.Status415UnsupportedMediaType;
                    httpContext.Response.Headers["X-JellyLive-Format"] = "mpegts";
                    httpContext.Response.Headers.CacheControl = "no-store";
                    httpContext.Response.Headers["Access-Control-Allow-Origin"] = "*";
                    return;
                }
                var isVodOrEp = httpContext.Request.Path.Value?.Contains("/vod/", StringComparison.OrdinalIgnoreCase) == true
                    || httpContext.Request.Path.Value?.Contains("/episode/", StringComparison.OrdinalIgnoreCase) == true;
                if (isVodOrEp
                    && NeedsConversion(contentType, httpContext.Request.Query["original"].ToString())
                    && !HttpMethods.IsHead(httpContext.Request.Method)
                    && !string.Equals(httpContext.Request.Query["audio"].ToString(), "aac", StringComparison.OrdinalIgnoreCase)
                    && !string.IsNullOrEmpty(FindToolPath("ffmpeg")))
                {
                    var remuxTarget = response.RequestMessage?.RequestUri?.AbsoluteUri ?? currentUrl;
                    response.Dispose();
                    response = null;
                    double.TryParse(httpContext.Request.Query["start"].ToString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var startSec);
                    await ProxyAudioTranscodeAsync(httpContext, remuxTarget, startSec, cancellationToken, ua, durationCacheKey).ConfigureAwait(false);
                    return;
                }
            }
            var pathLower = Uri.TryCreate(currentUrl, UriKind.Absolute, out var finalUri)
                ? finalUri.AbsolutePath.ToLowerInvariant()
                : string.Empty;

            var maybePlaylist = pathLower.EndsWith(".m3u8", StringComparison.Ordinal)
                || pathLower.EndsWith(".m3u", StringComparison.Ordinal)
                || contentType.Contains("mpegurl", StringComparison.Ordinal);

            byte[] firstBytes = [];
            if (maybePlaylist && response.IsSuccessStatusCode && !HttpMethods.IsHead(httpContext.Request.Method))
            {
                // Some providers answer with the channel itself, which never ends, so only a real playlist is read as a whole
                var body = await response.Content.ReadAsStreamAsync(cancellationToken).ConfigureAwait(false);
                firstBytes = new byte[32];
                var count = await body.ReadAtLeastAsync(firstBytes, firstBytes.Length, throwOnEndOfStream: false, cancellationToken).ConfigureAwait(false);
                firstBytes = firstBytes[..count];
                var isPlaylist = Encoding.UTF8.GetString(firstBytes).TrimStart('\uFEFF', ' ', '\t', '\r', '\n').StartsWith("#EXTM3U", StringComparison.OrdinalIgnoreCase);
                if (isPlaylist)
                {
                    using var whole = new MemoryStream();
                    whole.Write(firstBytes);
                    await body.CopyToAsync(whole, cancellationToken).ConfigureAwait(false);
                    firstBytes = whole.ToArray();
                }
                if (isPlaylist && firstBytes.Length <= MaxPlaylistBytes)
                {
                    var output = RewriteHlsPlaylist(
                        Encoding.UTF8.GetString(firstBytes),
                        currentUrl,
                        url => $"/JellyLive/stream/seg/{RegisterSegmentToken(url, ua, extraHeaders, stationKey)}");

                    var outBytes = Encoding.UTF8.GetBytes(output);
                    httpContext.Response.StatusCode = StatusCodes.Status200OK;
                    httpContext.Response.ContentType = "application/vnd.apple.mpegurl; charset=utf-8";
                    httpContext.Response.ContentLength = outBytes.Length;
                    httpContext.Response.Headers.CacheControl = "no-store";
                    httpContext.Response.Headers["Access-Control-Allow-Origin"] = "*";
                    await httpContext.Response.Body.WriteAsync(outBytes, cancellationToken).ConfigureAwait(false);
                    return;
                }
            }

            httpContext.Response.StatusCode = (int)response.StatusCode;
            httpContext.Response.Headers.CacheControl = "no-store";
            httpContext.Response.Headers["Access-Control-Allow-Origin"] = "*";
            // Some providers label video as HTML. A real web page from them must not run on this site either.
            httpContext.Response.ContentType = contentType switch
            {
                "" => "video/mp2t",
                "text/html" or "application/xhtml+xml" => "application/octet-stream",
                _ => contentType
            };

            var (stationInfo, titleDistance) = stationKey is null || isStationPiece ? (IcyMetadataResult.None, 0) : ReadStationHeaders(response);
            if (response.Content.Headers.ContentLength.HasValue && titleDistance == 0)
            {
                httpContext.Response.ContentLength = response.Content.Headers.ContentLength.Value;
            }
            if (response.Content.Headers.ContentRange is not null)
            {
                httpContext.Response.Headers.ContentRange = response.Content.Headers.ContentRange.ToString();
            }
            if (response.Headers.AcceptRanges.Count > 0)
            {
                httpContext.Response.Headers.AcceptRanges = string.Join(", ", response.Headers.AcceptRanges);
            }

            if (!HttpMethods.IsHead(httpContext.Request.Method))
            {
                await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken).ConfigureAwait(false);
                if (stationKey is not null)
                {
                    var station = isStationPiece ? ContinueStation(stationKey) : StartStation(stationKey, stationInfo);
                    try
                    {
                        await CopyStationAsync(firstBytes, stream, httpContext.Response.Body, titleDistance, station, cancellationToken).ConfigureAwait(false);
                    }
                    finally
                    {
                        if (!isStationPiece) EndStation(stationKey, station);
                    }
                    return;
                }
                await httpContext.Response.Body.WriteAsync(firstBytes, cancellationToken).ConfigureAwait(false);
                await stream.CopyToAsync(httpContext.Response.Body, cancellationToken).ConfigureAwait(false);
            }
        }
        catch (OperationCanceledException)
        {
            // Client disconnected / zapped channel
        }
        catch (Exception ex)
        {
            _logger?.LogWarning(
                "JellyLive stream proxy failed for {Host} (UA: {UserAgent}): {ErrorType} - {Message}",
                RedactedHost(currentUrl),
                ua,
                ex.GetType().Name,
                ex.Message);
            if (!httpContext.Response.HasStarted)
            {
                httpContext.Response.StatusCode = StatusCodes.Status502BadGateway;
                await httpContext.Response.WriteAsync($"Stream proxy error: {ex.Message}", cancellationToken).ConfigureAwait(false);
            }
        }
        finally
        {
            response?.Dispose();
        }
    }

    /// <summary>
    /// Browsers can't play MKV and AVI, so these are converted. Nobody can jump in the converted stream, which has no length:
    /// it has to be opened again with "start". Players that can play everything ask for the file as it is with "original=1".
    /// </summary>
    public static bool NeedsConversion(string contentType, string? original)
        => original != "1" && (contentType.Contains("matroska", StringComparison.Ordinal) || contentType.Contains("x-msvideo", StringComparison.Ordinal));

    public static string RewriteHlsPlaylist(string playlist, string baseUrl, Func<string, string> urlWrapper)
    {
        if (string.IsNullOrEmpty(playlist) || !Uri.TryCreate(baseUrl, UriKind.Absolute, out var baseUri))
        {
            return playlist;
        }

        string ResolveAndWrap(string rawRef)
        {
            var trimmed = rawRef.Trim();
            if (string.IsNullOrEmpty(trimmed) || trimmed.StartsWith("data:", StringComparison.OrdinalIgnoreCase))
            {
                return trimmed;
            }

            // Always from the playlist's own address: on Linux "/a.ts" alone counts as the absolute file file:///a.ts
            return Uri.TryCreate(baseUri, trimmed, out var resolved)
                ? urlWrapper(resolved.AbsoluteUri)
                : trimmed;
        }

        var lines = playlist.Split(["\r\n", "\n"], StringSplitOptions.None);
        for (var i = 0; i < lines.Length; i++)
        {
            var trimmed = lines[i].Trim();
            if (string.IsNullOrEmpty(trimmed)) continue;

            if (trimmed.StartsWith('#'))
            {
                lines[i] = UriAttrRegex().Replace(lines[i], m => $"URI=\"{ResolveAndWrap(m.Groups[1].Value)}\"");
            }
            else
            {
                lines[i] = ResolveAndWrap(trimmed);
            }
        }

        return string.Join('\n', lines);
    }

    private void PruneExpiredTokens()
    {
        if (_tokens.Count < 500) return;
        var now = DateTimeOffset.UtcNow;
        foreach (var (k, v) in _tokens)
        {
            if (v.ExpiresAt <= now)
            {
                _tokens.TryRemove(k, out _);
            }
        }
    }

    private static void ApplyExtraHeaders(HttpRequestMessage req, IReadOnlyDictionary<string, string>? extraHeaders)
    {
        if (extraHeaders is null) return;
        foreach (var (k, v) in extraHeaders)
        {
            if (!string.IsNullOrWhiteSpace(k) && !string.IsNullOrWhiteSpace(v))
            {
                req.Headers.TryAddWithoutValidation(k, v);
            }
        }
    }

    private sealed record TokenEntry(string Url, string? UserAgent, IReadOnlyDictionary<string, string>? ExtraHeaders, DateTimeOffset ExpiresAt, string? StationKey);

    [GeneratedRegex(@"URI=""([^""]+)""", RegexOptions.IgnoreCase)]
    private static partial Regex UriAttrRegex();
}
