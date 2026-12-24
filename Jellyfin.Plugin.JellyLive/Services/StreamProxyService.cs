namespace Jellyfin.Plugin.JellyLive.Services;

public sealed partial class StreamProxyService
{
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly ILogger<StreamProxyService>? _logger;
    private readonly ConcurrentDictionary<string, TokenEntry> _tokens = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<string, ProbeCacheEntry> _audioProbeCache = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<string, double> _streamDurations = new(StringComparer.OrdinalIgnoreCase);
    private readonly byte[] _hmacKey = RandomNumberGenerator.GetBytes(32);

    private const int MaxRedirects = 5;
    private const int MaxPlaylistBytes = 8 * 1024 * 1024;
    private const string ProxyUserAgent = "VLC/3.0.20 LibVLC/3.0.20";
    private static readonly TimeSpan TokenTtl = TimeSpan.FromHours(6);
    private static readonly TimeSpan ProbeCacheTtl = TimeSpan.FromMinutes(30);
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

    public sealed record StreamDiagnosticResult(
        string Host,
        bool Reachable,
        int? HttpStatus,
        string? ContentType,
        string DetectedFormat,
        string ErrorKind,
        string FriendlyMessage);

    public static string EffectiveUserAgent(string? userAgent)
        => string.IsNullOrWhiteSpace(userAgent) ? ProxyUserAgent : userAgent.Trim();

    public async Task<StreamDiagnosticResult> DiagnoseStreamAsync(
        string targetUrl,
        CancellationToken cancellationToken = default,
        string? userAgent = null,
        IReadOnlyDictionary<string, string>? extraHeaders = null)
    {
        var ua = EffectiveUserAgent(userAgent);
        var host = RedactedHost(targetUrl);
        if (!Uri.TryCreate(targetUrl, UriKind.Absolute, out var uri)
            || (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps))
        {
            return new StreamDiagnosticResult(
                host,
                false,
                null,
                null,
                "unknown",
                "invalid_url",
                "This channel has an invalid or unsupported stream address.");
        }

        var currentUrl = targetUrl;
        HttpResponseMessage? response = null;
        try
        {
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            cts.CancelAfter(TimeSpan.FromSeconds(6));
            var client = _httpClientFactory.CreateClient();
            client.Timeout = TimeSpan.FromSeconds(6);

            for (var redirects = 0; redirects <= MaxRedirects; redirects++)
            {
                if (!Uri.TryCreate(currentUrl, UriKind.Absolute, out var stepUri)
                    || (stepUri.Scheme != Uri.UriSchemeHttp && stepUri.Scheme != Uri.UriSchemeHttps))
                {
                    return new StreamDiagnosticResult(
                        RedactedHost(currentUrl), false, null, null, "unknown", "invalid_url",
                        "This channel redirected to an unsupported stream address.");
                }

                using var req = new HttpRequestMessage(HttpMethod.Get, stepUri);
                req.Headers.TryAddWithoutValidation("User-Agent", ua);
                ApplyExtraHeaders(req, extraHeaders);
                req.Headers.Range = new RangeHeaderValue(0, 1024);
                response = await client.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, cts.Token).ConfigureAwait(false);
                var code = (int)response.StatusCode;
                if (code is 301 or 302 or 303 or 307 or 308 && response.Headers.Location is not null)
                {
                    var nextUri = response.Headers.Location.IsAbsoluteUri
                        ? response.Headers.Location
                        : new Uri(stepUri, response.Headers.Location);
                    response.Dispose();
                    response = null;
                    currentUrl = nextUri.AbsoluteUri;
                    host = RedactedHost(currentUrl);
                    continue;
                }
                break;
            }

            if (response is null)
            {
                return new StreamDiagnosticResult(
                    host, false, null, null, "unknown", "redirect_loop",
                    "The stream server kept redirecting without delivering video.");
            }

            var status = (int)response.StatusCode;
            var contentType = response.Content.Headers.ContentType?.MediaType?.ToLowerInvariant() ?? string.Empty;
            var pathLower = Uri.TryCreate(currentUrl, UriKind.Absolute, out var finalUri)
                ? finalUri.AbsolutePath.ToLowerInvariant()
                : string.Empty;

            if (status is 401 or 403)
            {
                return new StreamDiagnosticResult(
                    host, true, status, contentType, "unknown", "auth",
                    "The provider refused access (credentials expired, IP/VPN blocked, or max connections reached).");
            }
            if (status == 404)
            {
                return new StreamDiagnosticResult(
                    host, true, status, contentType, "unknown", "not_found",
                    "This channel is offline or no longer available from the provider.");
            }
            if (status == 429)
            {
                return new StreamDiagnosticResult(
                    host, true, status, contentType, "unknown", "rate_limit",
                    "Too many requests or active connections to the provider. Close other streams and retry.");
            }
            if (status >= 500)
            {
                return new StreamDiagnosticResult(
                    host, true, status, contentType, "unknown", "server_error",
                    "The provider's server returned an error. This channel is likely down on their side.");
            }
            if (contentType.Contains("text/html", StringComparison.Ordinal))
            {
                return new StreamDiagnosticResult(
                    host, true, status, contentType, "html", "html_block",
                    "The provider returned a web page instead of a video stream (possibly geo-blocked or login expired).");
            }

            var format = contentType.Contains("mpegurl", StringComparison.Ordinal)
                ? "hls"
                : contentType.Contains("mp2t", StringComparison.Ordinal)
                    ? "mpegts"
                    : contentType.Contains("matroska", StringComparison.Ordinal)
                        ? "mkv"
                        : contentType.Contains("mp4", StringComparison.Ordinal)
                            ? "mp4"
                            : pathLower.EndsWith(".m3u8", StringComparison.Ordinal)
                                ? "hls"
                                : pathLower.EndsWith(".ts", StringComparison.Ordinal)
                                    ? "mpegts"
                                    : pathLower.EndsWith(".mkv", StringComparison.Ordinal)
                                        ? "mkv"
                                        : pathLower.EndsWith(".mp4", StringComparison.Ordinal)
                                            ? "mp4"
                                            : "unknown";

            var friendly = format == "mpegts"
                ? "The stream is online (MPEG-TS), but your browser couldn't decode it. Check codec support or try standard Jellyfin Live TV."
                : format == "mkv"
                    ? "The stream is online (MKV), which this browser cannot play directly."
                    : format == "hls"
                        ? "The stream is online (HLS), but playback stalled or the video/audio codec isn't supported in this browser."
                        : "The provider responded, but the stream format or codec could not be played in this browser.";

            return new StreamDiagnosticResult(host, true, status, contentType, format, "ok", friendly);
        }
        catch (OperationCanceledException)
        {
            return new StreamDiagnosticResult(
                host, false, null, null, "unknown", "timeout",
                "The provider took too long to respond (timed out after 6s). It may be offline or blocked without a VPN.");
        }
        catch (HttpRequestException ex)
        {
            return new StreamDiagnosticResult(
                host, false, null, null, "unknown", "network",
                $"Could not reach the stream server ({ex.Message}). Check your server's internet/VPN connection.");
        }
        catch (Exception ex)
        {
            return new StreamDiagnosticResult(
                host, false, null, null, "unknown", "error",
                $"Stream check failed ({ex.GetType().Name}).");
        }
        finally
        {
            response?.Dispose();
        }
    }

    private static string RedactedHost(string rawUrl)
        => Uri.TryCreate(rawUrl, UriKind.Absolute, out var u) ? $"{u.Scheme}://{u.Host}" : "(invalid-url)";

    public static bool NeedsAudioTranscode(string? codec)
        => !string.IsNullOrWhiteSpace(codec) && IncompatibleAudioCodecs.Contains(codec.Trim());

    public static string? FindToolPath(string toolName)
    {
        string[] candidates =
        [
            $"/usr/lib/jellyfin-ffmpeg/{toolName}",
            $"/usr/bin/{toolName}",
            $"/usr/local/bin/{toolName}"
        ];
        foreach (var path in candidates)
        {
            if (File.Exists(path)) return path;
        }

        var pathEnv = Environment.GetEnvironmentVariable("PATH") ?? string.Empty;
        var ext = OperatingSystem.IsWindows() ? ".exe" : string.Empty;
        foreach (var dir in pathEnv.Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            var full = Path.Combine(dir, toolName + ext);
            if (File.Exists(full)) return full;
        }

        return null;
    }

    public async Task<(string? Codec, double? Duration, bool NeedsTranscode, bool FfmpegAvailable)> ProbeAudioCodecAsync(
        string targetUrl,
        CancellationToken cancellationToken = default,
        string? userAgent = null)
    {
        var ua = EffectiveUserAgent(userAgent);
        var ffmpegPath = FindToolPath("ffmpeg");
        var ffprobePath = FindToolPath("ffprobe");
        if (string.IsNullOrEmpty(ffprobePath) || string.IsNullOrEmpty(ffmpegPath))
        {
            return (null, null, false, !string.IsNullOrEmpty(ffmpegPath));
        }

        var key = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(targetUrl)));
        if (_audioProbeCache.TryGetValue(key, out var cached) && cached.ExpiresAt > DateTimeOffset.UtcNow)
        {
            return (cached.Codec, cached.Duration, NeedsAudioTranscode(cached.Codec), true);
        }

        try
        {
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            cts.CancelAfter(TimeSpan.FromSeconds(8));

            var psi = new System.Diagnostics.ProcessStartInfo
            {
                FileName = ffprobePath,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                UseShellExecute = false,
                CreateNoWindow = true
            };
            psi.ArgumentList.Add("-v");
            psi.ArgumentList.Add("error");
            psi.ArgumentList.Add("-select_streams");
            psi.ArgumentList.Add("a:0");
            psi.ArgumentList.Add("-show_entries");
            psi.ArgumentList.Add("stream=codec_name:format=duration");
            psi.ArgumentList.Add("-of");
            psi.ArgumentList.Add("default=noprint_wrappers=1");
            psi.ArgumentList.Add("-rw_timeout");
            psi.ArgumentList.Add("6000000");
            psi.ArgumentList.Add("-user_agent");
            psi.ArgumentList.Add(ua);
            psi.ArgumentList.Add("-i");
            psi.ArgumentList.Add(targetUrl);

            using var proc = System.Diagnostics.Process.Start(psi);
            if (proc is null) return (null, null, false, true);

            var output = await proc.StandardOutput.ReadToEndAsync(cts.Token).ConfigureAwait(false);
            await proc.WaitForExitAsync(cts.Token).ConfigureAwait(false);

            string? codec = null;
            double? duration = null;
            foreach (var rawLine in output.Split(['\r', '\n'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            {
                if (rawLine.StartsWith("codec_name=", StringComparison.OrdinalIgnoreCase))
                {
                    codec ??= rawLine["codec_name=".Length..].Trim().ToLowerInvariant();
                }
                else if (rawLine.StartsWith("duration=", StringComparison.OrdinalIgnoreCase)
                    && double.TryParse(rawLine["duration=".Length..].Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out var parsedDur)
                    && parsedDur > 0 && double.IsFinite(parsedDur))
                {
                    duration = parsedDur;
                }
            }

            _audioProbeCache[key] = new ProbeCacheEntry(codec, duration, DateTimeOffset.UtcNow.Add(ProbeCacheTtl));
            return (codec, duration, NeedsAudioTranscode(codec), true);
        }
        catch
        {
            return (null, null, false, true);
        }
    }

    public double? GetCachedStreamDuration(string? key)
        => !string.IsNullOrEmpty(key) && _streamDurations.TryGetValue(key, out var d) && d > 0 ? d : null;

    public async Task ProxyAudioTranscodeAsync(
        HttpContext httpContext,
        string targetUrl,
        double startSeconds = 0,
        CancellationToken cancellationToken = default,
        string? userAgent = null,
        string? durationCacheKey = null)
    {
        var ua = EffectiveUserAgent(userAgent);
        var ffmpegPath = FindToolPath("ffmpeg");
        if (string.IsNullOrEmpty(ffmpegPath))
        {
            await ProxyAsync(httpContext, targetUrl, cancellationToken, ua).ConfigureAwait(false);
            return;
        }

        if (!Uri.TryCreate(targetUrl, UriKind.Absolute, out var uri)
            || (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps))
        {
            httpContext.Response.StatusCode = StatusCodes.Status400BadRequest;
            await httpContext.Response.WriteAsync("Unsupported stream URL scheme.", cancellationToken).ConfigureAwait(false);
            return;
        }

        var psi = new System.Diagnostics.ProcessStartInfo
        {
            FileName = ffmpegPath,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true
        };
        psi.ArgumentList.Add("-hide_banner");
        psi.ArgumentList.Add("-loglevel");
        psi.ArgumentList.Add("info");
        psi.ArgumentList.Add("-user_agent");
        psi.ArgumentList.Add(ua);
        psi.ArgumentList.Add("-reconnect");
        psi.ArgumentList.Add("1");
        psi.ArgumentList.Add("-reconnect_streamed");
        psi.ArgumentList.Add("1");
        psi.ArgumentList.Add("-reconnect_delay_max");
        psi.ArgumentList.Add("2");
        if (startSeconds > 0.5 && double.IsFinite(startSeconds))
        {
            psi.ArgumentList.Add("-ss");
            psi.ArgumentList.Add(Math.Floor(startSeconds).ToString(CultureInfo.InvariantCulture));
        }
        psi.ArgumentList.Add("-i");
        psi.ArgumentList.Add(targetUrl);
        psi.ArgumentList.Add("-map");
        psi.ArgumentList.Add("0:v:0");
        psi.ArgumentList.Add("-map");
        psi.ArgumentList.Add("0:a:0?");
        psi.ArgumentList.Add("-c:v");
        psi.ArgumentList.Add("copy");
        psi.ArgumentList.Add("-c:a");
        psi.ArgumentList.Add("aac");
        psi.ArgumentList.Add("-b:a");
        psi.ArgumentList.Add("192k");
        psi.ArgumentList.Add("-ac");
        psi.ArgumentList.Add("2");
        psi.ArgumentList.Add("-movflags");
        psi.ArgumentList.Add("frag_keyframe+empty_moov+default_base_moof");
        psi.ArgumentList.Add("-f");
        psi.ArgumentList.Add("mp4");
        psi.ArgumentList.Add("pipe:1");

        using var proc = System.Diagnostics.Process.Start(psi);
        if (proc is null)
        {
            httpContext.Response.StatusCode = StatusCodes.Status502BadGateway;
            return;
        }

        if (!string.IsNullOrEmpty(durationCacheKey))
        {
            var errReader = proc.StandardError;
            _ = Task.Run(async () =>
            {
                try
                {
                    string? line;
                    while ((line = await errReader.ReadLineAsync().ConfigureAwait(false)) is not null)
                    {
                        var secs = ParseFfmpegDurationSeconds(line);
                        if (secs.HasValue)
                        {
                            _streamDurations[durationCacheKey] = secs.Value;
                            break;
                        }
                    }
                }
                catch { /* ignore stderr reader exit */ }
            });
        }

        try
        {
            httpContext.Response.StatusCode = StatusCodes.Status200OK;
            httpContext.Response.ContentType = "video/mp4";
            await proc.StandardOutput.BaseStream.CopyToAsync(httpContext.Response.Body, cancellationToken).ConfigureAwait(false);
        }
        catch (OperationCanceledException)
        {
            // Client closed stream
        }
        finally
        {
            try
            {
                if (!proc.HasExited) proc.Kill(entireProcessTree: true);
            }
            catch
            {
                /* noop */
            }
        }
    }

    private sealed record ProbeCacheEntry(string? Codec, double? Duration, DateTimeOffset ExpiresAt);

    public string RegisterSegmentToken(string absoluteUrl, string? userAgent = null, IReadOnlyDictionary<string, string>? extraHeaders = null)
    {
        PruneExpiredTokens();
        var hash = HMACSHA256.HashData(_hmacKey, Encoding.UTF8.GetBytes(absoluteUrl));
        var token = Convert.ToHexString(hash)[..24].ToLowerInvariant();
        _tokens[token] = new TokenEntry(absoluteUrl, string.IsNullOrWhiteSpace(userAgent) ? null : userAgent.Trim(), extraHeaders, DateTimeOffset.UtcNow.Add(TokenTtl));
        return token;
    }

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
        string? durationCacheKey = null)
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
                var isUnsupportedContainer = contentType.Contains("matroska", StringComparison.Ordinal)
                    || contentType.Contains("x-msvideo", StringComparison.Ordinal);
                if (isVodOrEp
                    && isUnsupportedContainer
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

            if (maybePlaylist && response.IsSuccessStatusCode && !HttpMethods.IsHead(httpContext.Request.Method))
            {
                var rawBytes = await response.Content.ReadAsByteArrayAsync(cancellationToken).ConfigureAwait(false);
                if (rawBytes.Length <= MaxPlaylistBytes)
                {
                    var rawText = Encoding.UTF8.GetString(rawBytes);
                    var output = rawText.TrimStart().StartsWith("#EXTM3U", StringComparison.OrdinalIgnoreCase)
                        ? RewriteHlsPlaylist(rawText, currentUrl, url => $"/JellyLive/stream/seg/{RegisterSegmentToken(url, ua, extraHeaders)}")
                        : rawText;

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
            httpContext.Response.ContentType = string.IsNullOrEmpty(contentType) ? "video/mp2t" : contentType;

            if (response.Content.Headers.ContentLength.HasValue)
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

            if (Uri.TryCreate(trimmed, UriKind.Absolute, out var abs))
            {
                return urlWrapper(abs.AbsoluteUri);
            }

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

    private sealed record TokenEntry(string Url, string? UserAgent, IReadOnlyDictionary<string, string>? ExtraHeaders, DateTimeOffset ExpiresAt);

    public static double? ParseFfmpegDurationSeconds(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return null;
        var m = FfmpegDurationRegex().Match(text);
        if (!m.Success) return null;
        if (!int.TryParse(m.Groups[1].Value, NumberStyles.Integer, CultureInfo.InvariantCulture, out var h)) return null;
        if (!int.TryParse(m.Groups[2].Value, NumberStyles.Integer, CultureInfo.InvariantCulture, out var min)) return null;
        if (!double.TryParse(m.Groups[3].Value, NumberStyles.Float, CultureInfo.InvariantCulture, out var sec)) return null;
        var total = (h * 3600.0) + (min * 60.0) + sec;
        return total > 0 && double.IsFinite(total) ? total : null;
    }

    [GeneratedRegex(@"Duration:\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)", RegexOptions.IgnoreCase)]
    private static partial Regex FfmpegDurationRegex();

    [GeneratedRegex(@"URI=""([^""]+)""", RegexOptions.IgnoreCase)]
    private static partial Regex UriAttrRegex();
}
