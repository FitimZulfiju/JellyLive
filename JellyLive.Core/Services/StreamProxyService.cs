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

    /// <summary>
    /// The status a browser may see for a provider status. Browsers treat a 407 as a broken connection
    /// and hide it from the page, so the player could never tell the user what happened.
    /// </summary>
    public static int ClientStatusCode(int providerStatus)
        => providerStatus == StatusCodes.Status407ProxyAuthenticationRequired ? StatusCodes.Status403Forbidden : providerStatus;

    /// <summary>What a provider status means for the user, or null when it is not an error.</summary>
    public static (string Kind, string Message)? ExplainHttpError(int status) => status switch
    {
        401 or 403 => ("auth", "The provider refused access (credentials expired, IP/VPN blocked, or max connections reached)."),
        407 or 456 or 458 or 460 or 461 => ("auth",
            $"The provider refused this stream (HTTP {status}). Common reasons: all allowed connections are in use, the subscription expired, or your IP address is blocked. Close other players and retry."),
        404 or 410 => ("not_found", "This channel is offline or no longer available from the provider."),
        429 => ("rate_limit", "Too many requests or active connections to the provider. Close other streams and retry."),
        451 => ("auth", "The provider does not offer this stream in your region (HTTP 451)."),
        511 => ("auth", "The provider blocked this network/VPN IP (HTTP 511). Try turning VPN off or switching servers."),
        >= 500 => ("server_error", "The provider's server returned an error. This channel is likely down on their side."),
        >= 400 => ("refused", $"The provider rejected the request for this stream (HTTP {status})."),
        _ => null
    };

    public async Task<StreamDiagnosticResult> DiagnoseStreamAsync(
        string targetUrl,
        CancellationToken cancellationToken = default,
        string? userAgent = null,
        IReadOnlyDictionary<string, string>? extraHeaders = null)
    {
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        cts.CancelAfter(DiagnoseTimeout);
        return await DiagnoseUrlAsync(targetUrl, EffectiveUserAgent(userAgent), extraHeaders, MaxPlaylistDepth, cts.Token).ConfigureAwait(false);
    }

    private async Task<StreamDiagnosticResult> DiagnoseUrlAsync(
        string targetUrl,
        string ua,
        IReadOnlyDictionary<string, string>? extraHeaders,
        int playlistDepth,
        CancellationToken cancellationToken)
    {
        var host = RedactedHost(targetUrl);
        var currentUrl = targetUrl;
        HttpResponseMessage? response = null;
        try
        {
            var client = _httpClientFactory.CreateClient();

            for (var redirects = 0; redirects <= MaxRedirects; redirects++)
            {
                if (!Uri.TryCreate(currentUrl, UriKind.Absolute, out var stepUri)
                    || (stepUri.Scheme != Uri.UriSchemeHttp && stepUri.Scheme != Uri.UriSchemeHttps))
                {
                    return new StreamDiagnosticResult(
                        host, false, null, null, "unknown", "invalid_url",
                        redirects == 0
                            ? "This channel has an invalid or unsupported stream address."
                            : "This channel redirected to an unsupported stream address.");
                }

                using var req = new HttpRequestMessage(HttpMethod.Get, stepUri);
                req.Headers.TryAddWithoutValidation("User-Agent", ua);
                ApplyExtraHeaders(req, extraHeaders);
                if (!HasPlaylistPath(stepUri))
                {
                    req.Headers.Range = new RangeHeaderValue(0, 1023);
                }
                response = await client.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, cancellationToken).ConfigureAwait(false);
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
            if (ExplainHttpError(status) is { } httpError)
            {
                return new StreamDiagnosticResult(host, true, status, contentType, "unknown", httpError.Kind, httpError.Message);
            }

            // A provider can answer "200 OK" and still send nothing, or a web page: only the content tells
            var head = await ReadStartAsync(response.Content, 512, cancellationToken).ConfigureAwait(false);
            if (head.Length == 0)
            {
                return new StreamDiagnosticResult(
                    host, true, status, contentType, "unknown", "no_data",
                    "The provider accepted the request but sent no video. This channel is most likely off air right now.");
            }

            var pathLower = Uri.TryCreate(currentUrl, UriKind.Absolute, out var finalUri)
                ? finalUri.AbsolutePath.ToLowerInvariant()
                : string.Empty;
            var format = DetectFormat(head, contentType, pathLower);
            if (format == "html")
            {
                return new StreamDiagnosticResult(
                    host, true, status, contentType, "html", "html_block",
                    "The provider returned a web page instead of a video stream (possibly geo-blocked or login expired).");
            }

            if (format == "hls" && playlistDepth > 0 && Encoding.UTF8.GetString(head).TrimStart('\uFEFF', ' ', '\r', '\n').StartsWith("#EXTM3U", StringComparison.OrdinalIgnoreCase))
            {
                var rest = await ReadStartAsync(response.Content, MaxDiagnosePlaylistBytes, cancellationToken).ConfigureAwait(false);
                var entry = FindPlaylistEntry(Encoding.UTF8.GetString([.. head, .. rest]), currentUrl);
                if (entry is null)
                {
                    return new StreamDiagnosticResult(
                        host, true, status, contentType, "hls", "no_data",
                        "The provider sent an empty playlist. This channel is most likely off air right now.");
                }

                // Close this connection first: some providers allow only one
                response.Dispose();
                response = null;
                var inner = await DiagnoseUrlAsync(entry, ua, extraHeaders, playlistDepth - 1, cancellationToken).ConfigureAwait(false);
                if (inner.ErrorKind != "ok")
                {
                    return inner with { DetectedFormat = "hls" };
                }
            }

            var friendly = format switch
            {
                "mpegts" => "The stream is online (MPEG-TS), but your browser couldn't decode it. Check codec support or try standard Jellyfin Live TV.",
                "mkv" => "The stream is online (MKV), which this browser cannot play directly.",
                "hls" => "The stream is online (HLS), but playback stalled or the video/audio codec isn't supported in this browser.",
                _ => "The provider responded, but the stream format or codec could not be played in this browser."
            };

            return new StreamDiagnosticResult(host, true, status, contentType, format, "ok", friendly);
        }
        catch (OperationCanceledException) when (response is not null)
        {
            return new StreamDiagnosticResult(
                host, true, (int)response.StatusCode, response.Content.Headers.ContentType?.MediaType, "unknown", "no_data",
                "The provider accepted the request but sent no video. This channel is most likely off air right now.");
        }
        catch (OperationCanceledException)
        {
            return new StreamDiagnosticResult(
                host, false, null, null, "unknown", "timeout",
                $"The provider took too long to respond (timed out after {DiagnoseTimeout.TotalSeconds:0}s). It may be offline or blocked without a VPN.");
        }
        catch (Exception ex) when (ex is HttpRequestException or IOException)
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

    private static bool HasPlaylistPath(Uri uri)
        => uri.AbsolutePath.EndsWith(".m3u8", StringComparison.OrdinalIgnoreCase)
            || uri.AbsolutePath.EndsWith(".m3u", StringComparison.OrdinalIgnoreCase);

    private static async Task<byte[]> ReadStartAsync(HttpContent content, int maxBytes, CancellationToken cancellationToken)
    {
        // The content hands out the same stream every time, so a second call reads on from here
        var stream = await content.ReadAsStreamAsync(cancellationToken).ConfigureAwait(false);
        var buffer = new byte[maxBytes];
        var length = await stream.ReadAtLeastAsync(buffer, maxBytes, throwOnEndOfStream: false, cancellationToken).ConfigureAwait(false);
        return buffer[..length];
    }

    private static string DetectFormat(ReadOnlySpan<byte> head, string contentType, string pathLower)
    {
        var start = Encoding.ASCII.GetString(head[..Math.Min(head.Length, 64)]).TrimStart('?', ' ', '\t', '\r', '\n');
        if (start.StartsWith("#EXTM3U", StringComparison.OrdinalIgnoreCase)) return "hls";
        if (head[0] == 0x47 && (head.Length <= 188 || head[188] == 0x47)) return "mpegts";
        if (head.StartsWith((ReadOnlySpan<byte>)[0x1A, 0x45, 0xDF, 0xA3])) return "mkv";
        if (head.Length >= 8 && head[4..8].SequenceEqual("ftyp"u8)) return "mp4";
        if (start.StartsWith('<')
            || (contentType.Contains("text/html", StringComparison.Ordinal) && !head.Contains((byte)0)))
        {
            return "html";
        }

        if (contentType.Contains("mpegurl", StringComparison.Ordinal)) return "hls";
        if (contentType.Contains("mp2t", StringComparison.Ordinal)) return "mpegts";
        if (contentType.Contains("matroska", StringComparison.Ordinal)) return "mkv";
        if (contentType.Contains("mp4", StringComparison.Ordinal)) return "mp4";
        return Path.GetExtension(pathLower) switch
        {
            ".m3u8" => "hls",
            ".ts" => "mpegts",
            ".mkv" => "mkv",
            ".mp4" => "mp4",
            _ => "unknown"
        };
    }

    /// <summary>The first variant of a master playlist, or the newest segment of a media playlist.</summary>
    private static string? FindPlaylistEntry(string playlist, string baseUrl)
    {
        var entries = playlist.Split('\n', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries)
            .Where(line => !line.StartsWith('#'))
            .ToList();
        if (entries.Count == 0) return null;
        // The last line can be cut off when the server only sent the requested range
        var complete = playlist.EndsWith('\n') || entries.Count == 1 ? entries : entries[..^1];
        var entry = playlist.Contains("#EXT-X-STREAM-INF", StringComparison.OrdinalIgnoreCase) ? complete[0] : complete[^1];
        return Uri.TryCreate(new Uri(baseUrl), entry, out var absolute) ? absolute.AbsoluteUri : null;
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
        psi.ArgumentList.Add("-nostats");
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

        // Read stderr to the end, also after the duration was found: when its pipe is full, ffmpeg stops
        // writing the video too and playback freezes after a few minutes.
        var errReader = proc.StandardError;
        _ = Task.Run(async () =>
        {
            try
            {
                var wanted = !string.IsNullOrEmpty(durationCacheKey);
                string? line;
                while ((line = await errReader.ReadLineAsync().ConfigureAwait(false)) is not null)
                {
                    if (!wanted) continue;
                    if (ParseFfmpegDurationSeconds(line) is not { } secs) continue;
                    _streamDurations[durationCacheKey!] = secs;
                    wanted = false;
                }
            }
            catch { /* ffmpeg exited */ }
        });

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
            // Some providers label video as HTML. A real web page from them must not run on this site either.
            httpContext.Response.ContentType = contentType switch
            {
                "" => "video/mp2t",
                "text/html" or "application/xhtml+xml" => "application/octet-stream",
                _ => contentType
            };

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

    private sealed class HlsRemuxSession
    {
        public required string Token { get; init; }
        public required string Key { get; init; }
        public required string Directory { get; init; }
        public required System.Diagnostics.Process Process { get; init; }
        public DateTimeOffset LastAccessUtc { get; set; } = DateTimeOffset.UtcNow;

        public bool IsAlive
        {
            get
            {
                try { return !Process.HasExited; }
                catch { return false; }
            }
        }

        public void DisposeSafe()
        {
            try
            {
                if (!Process.HasExited)
                {
                    Process.Kill(entireProcessTree: true);
                }
            }
            catch { /* best effort */ }
            try { Process.Dispose(); } catch { /* best effort */ }
            try
            {
                if (System.IO.Directory.Exists(Directory))
                {
                    System.IO.Directory.Delete(Directory, recursive: true);
                }
            }
            catch { /* best effort */ }
        }
    }

    private void PruneHlsSessions()
    {
        var cutoff = DateTimeOffset.UtcNow - HlsIdleTimeout;
        foreach (var (token, sess) in _hlsSessionsByToken)
        {
            if (sess.LastAccessUtc < cutoff || !sess.IsAlive)
            {
                if (_hlsSessionsByToken.TryRemove(token, out var removed))
                {
                    if (_hlsTokenByKey.TryGetValue(removed.Key, out var cur) && string.Equals(cur, token, StringComparison.Ordinal))
                    {
                        _hlsTokenByKey.TryRemove(removed.Key, out _);
                    }
                    removed.DisposeSafe();
                }
            }
        }
    }

    public async Task<(string? Playlist, string? Error)> GetOrStartHlsRemuxPlaylistAsync(
        string sessionKey,
        string targetUrl,
        string? userAgent,
        string segmentBasePath,
        CancellationToken cancellationToken)
    {
        PruneHlsSessions();
        var ffmpegPath = FindToolPath("ffmpeg");
        if (string.IsNullOrEmpty(ffmpegPath))
        {
            return (null, "FFmpeg is not available on the Jellyfin server.");
        }

        if (!Uri.TryCreate(targetUrl, UriKind.Absolute, out var uri)
            || (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps))
        {
            return (null, "Unsupported stream URL scheme.");
        }

        HlsRemuxSession? sess = null;
        await _hlsLock.WaitAsync(cancellationToken).ConfigureAwait(false);
        try
        {
            PruneHlsSessions();
            if (_hlsTokenByKey.TryGetValue(sessionKey, out var existingToken)
                && _hlsSessionsByToken.TryGetValue(existingToken, out var existing)
                && existing.IsAlive)
            {
                existing.LastAccessUtc = DateTimeOffset.UtcNow;
                sess = existing;
            }
            else
            {
                var token = Guid.NewGuid().ToString("N");
                var dir = Path.Combine(Path.GetTempPath(), "jellylive-hls", token);
                Directory.CreateDirectory(dir);
                var playlistPath = Path.Combine(dir, "live.m3u8");
                var segPattern = Path.Combine(dir, "seg%05d.ts");
                var ua = EffectiveUserAgent(userAgent);

                var psi = new System.Diagnostics.ProcessStartInfo
                {
                    FileName = ffmpegPath,
                    RedirectStandardOutput = false,
                    RedirectStandardError = true,
                    UseShellExecute = false,
                    CreateNoWindow = true
                };
                psi.ArgumentList.Add("-hide_banner");
                psi.ArgumentList.Add("-loglevel");
                psi.ArgumentList.Add("warning");
                psi.ArgumentList.Add("-user_agent");
                psi.ArgumentList.Add(ua);
                psi.ArgumentList.Add("-reconnect");
                psi.ArgumentList.Add("1");
                psi.ArgumentList.Add("-reconnect_streamed");
                psi.ArgumentList.Add("1");
                psi.ArgumentList.Add("-reconnect_delay_max");
                psi.ArgumentList.Add("2");
                psi.ArgumentList.Add("-fflags");
                psi.ArgumentList.Add("+genpts+discardcorrupt");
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
                psi.ArgumentList.Add("128k");
                psi.ArgumentList.Add("-ac");
                psi.ArgumentList.Add("2");
                psi.ArgumentList.Add("-f");
                psi.ArgumentList.Add("hls");
                psi.ArgumentList.Add("-hls_time");
                psi.ArgumentList.Add("2");
                psi.ArgumentList.Add("-hls_list_size");
                psi.ArgumentList.Add("6");
                psi.ArgumentList.Add("-hls_flags");
                psi.ArgumentList.Add("delete_segments+append_list+independent_segments");
                psi.ArgumentList.Add("-hls_segment_filename");
                psi.ArgumentList.Add(segPattern);
                psi.ArgumentList.Add(playlistPath);

                var proc = System.Diagnostics.Process.Start(psi);
                if (proc is null)
                {
                    try { Directory.Delete(dir, recursive: true); } catch { /* best effort */ }
                    return (null, "Failed to start FFmpeg remux process.");
                }

                // Drain stderr asynchronously so ffmpeg never blocks on pipe buffer
                _ = Task.Run(async () =>
                {
                    try
                    {
                        var err = await proc.StandardError.ReadToEndAsync().ConfigureAwait(false);
                        if (!string.IsNullOrWhiteSpace(err))
                        {
                            _logger?.LogWarning("JellyLive HLS remux stderr ({Key}): {Err}", sessionKey, err.Length > 400 ? err[..400] : err);
                        }
                    }
                    catch { /* ignore */ }
                });

                sess = new HlsRemuxSession
                {
                    Token = token,
                    Key = sessionKey,
                    Directory = dir,
                    Process = proc,
                    LastAccessUtc = DateTimeOffset.UtcNow
                };
                _hlsSessionsByToken[token] = sess;
                _hlsTokenByKey[sessionKey] = token;
            }
        }
        finally
        {
            _hlsLock.Release();
        }

        // Wait up to 14s for live.m3u8 to contain at least one .ts segment
        var m3u8Path = Path.Combine(sess.Directory, "live.m3u8");
        var deadline = DateTimeOffset.UtcNow.AddSeconds(14);
        string? rawPlaylist = null;
        while (DateTimeOffset.UtcNow < deadline && !cancellationToken.IsCancellationRequested)
        {
            sess.LastAccessUtc = DateTimeOffset.UtcNow;
            if (File.Exists(m3u8Path))
            {
                try
                {
                    var text = await File.ReadAllTextAsync(m3u8Path, cancellationToken).ConfigureAwait(false);
                    if (text.Contains(".ts", StringComparison.OrdinalIgnoreCase))
                    {
                        rawPlaylist = text;
                        break;
                    }
                }
                catch (IOException)
                {
                    // Being written by ffmpeg right now; retry
                }
            }
            if (!sess.IsAlive)
            {
                break;
            }
            await Task.Delay(250, cancellationToken).ConfigureAwait(false);
        }

        if (string.IsNullOrEmpty(rawPlaylist))
        {
            if (!sess.IsAlive)
            {
                PruneHlsSessions();
                return (null, "FFmpeg exited before producing HLS segments.");
            }
            return (null, "Timed out waiting for HLS segments from FFmpeg.");
        }

        var prefix = $"{segmentBasePath.TrimEnd('/')}/{sess.Token}/";
        var lines = rawPlaylist.Split('\n');
        var sb = new StringBuilder(rawPlaylist.Length + 256);
        foreach (var raw in lines)
        {
            var line = raw.TrimEnd('\r');
            if (line.Length > 0 && !line.StartsWith('#') && line.EndsWith(".ts", StringComparison.OrdinalIgnoreCase))
            {
                var safeName = Path.GetFileName(line);
                sb.Append(prefix).Append(safeName).Append('\n');
            }
            else if (line.Length > 0)
            {
                sb.Append(line).Append('\n');
            }
        }
        return (sb.ToString(), null);
    }

    public bool TryGetHlsSegmentPath(string token, string fileName, out string fullPath, out string contentType)
    {
        fullPath = string.Empty;
        contentType = "video/mp2t";
        if (string.IsNullOrWhiteSpace(token) || string.IsNullOrWhiteSpace(fileName))
        {
            return false;
        }
        if (!_hlsSessionsByToken.TryGetValue(token, out var sess))
        {
            return false;
        }
        var safeName = Path.GetFileName(fileName);
        if (!string.Equals(safeName, fileName, StringComparison.Ordinal)
            || (!HlsSegmentFileRegex().IsMatch(safeName) && !string.Equals(safeName, "live.m3u8", StringComparison.OrdinalIgnoreCase)))
        {
            return false;
        }
        var candidate = Path.Combine(sess.Directory, safeName);
        if (!File.Exists(candidate))
        {
            return false;
        }
        sess.LastAccessUtc = DateTimeOffset.UtcNow;
        fullPath = candidate;
        contentType = safeName.EndsWith(".m3u8", StringComparison.OrdinalIgnoreCase)
            ? "application/vnd.apple.mpegurl"
            : "video/mp2t";
        return true;
    }

    [GeneratedRegex(@"^seg\d+\.ts$", RegexOptions.IgnoreCase)]
    private static partial Regex HlsSegmentFileRegex();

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

    public sealed record IcyMetadataResult(
        string? LiveInfo,
        string? StationName,
        string? Genre,
        int? BitrateKbps,
        string? Codec,
        string? StreamUrl);

    [GeneratedRegex(@"StreamTitle='([^']*)'", RegexOptions.IgnoreCase)]
    private static partial Regex IcyStreamTitleRegex();

    public async Task<IcyMetadataResult> FetchIcyMetadataAsync(
        string targetUrl,
        CancellationToken cancellationToken = default,
        string? userAgent = null)
    {
        if (!Uri.TryCreate(targetUrl, UriKind.Absolute, out var initUri)
            || (initUri.Scheme != Uri.UriSchemeHttp && initUri.Scheme != Uri.UriSchemeHttps))
        {
            return new IcyMetadataResult(null, null, null, null, null, null);
        }

        var ua = EffectiveUserAgent(userAgent);
        var currentUrl = targetUrl;
        HttpResponseMessage? response = null;
        try
        {
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            cts.CancelAfter(TimeSpan.FromSeconds(4));
            var client = _httpClientFactory.CreateClient();
            client.Timeout = TimeSpan.FromSeconds(4);

            for (var redirects = 0; redirects <= MaxRedirects; redirects++)
            {
                if (!Uri.TryCreate(currentUrl, UriKind.Absolute, out var stepUri)
                    || (stepUri.Scheme != Uri.UriSchemeHttp && stepUri.Scheme != Uri.UriSchemeHttps))
                {
                    return new IcyMetadataResult(null, null, null, null, null, null);
                }

                using var req = new HttpRequestMessage(HttpMethod.Get, stepUri);
                req.Headers.TryAddWithoutValidation("User-Agent", ua);
                req.Headers.TryAddWithoutValidation("Icy-MetaData", "1");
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
                    continue;
                }
                break;
            }

            if (response is null || !response.IsSuccessStatusCode)
            {
                return new IcyMetadataResult(null, null, null, null, null, null);
            }

            static string? FirstHeader(HttpResponseMessage r, string name)
                => r.Headers.TryGetValues(name, out var vals)
                    ? vals.FirstOrDefault(v => !string.IsNullOrWhiteSpace(v))?.Trim()
                    : null;

            var stationName = FirstHeader(response, "icy-name");
            var genre = FirstHeader(response, "icy-genre");
            var streamUrl = FirstHeader(response, "icy-url");
            var brRaw = FirstHeader(response, "icy-br");
            var bitrateKbps = int.TryParse(brRaw, NumberStyles.Integer, CultureInfo.InvariantCulture, out var brVal) && brVal > 0
                ? brVal
                : (int?)null;
            var ct = response.Content.Headers.ContentType?.MediaType?.ToLowerInvariant() ?? string.Empty;
            var codec = ct switch
            {
                var s when s.Contains("aac") || s.Contains("mp4") => "AAC",
                var s when s.Contains("mpeg") || s.Contains("mp3") => "MP3",
                var s when s.Contains("ogg") || s.Contains("vorbis") => "OGG",
                var s when s.Contains("opus") => "OPUS",
                var s when s.Contains("flac") => "FLAC",
                _ => null
            };

            string? liveInfo = null;
            var metaIntRaw = FirstHeader(response, "icy-metaint");
            if (int.TryParse(metaIntRaw, NumberStyles.Integer, CultureInfo.InvariantCulture, out var metaInt)
                && metaInt > 0 && metaInt <= 131072)
            {
                await using var stream = await response.Content.ReadAsStreamAsync(cts.Token).ConfigureAwait(false);
                var skipBuf = new byte[Math.Min(metaInt, 8192)];
                var remaining = metaInt;
                while (remaining > 0)
                {
                    var n = await stream.ReadAsync(skipBuf.AsMemory(0, Math.Min(remaining, skipBuf.Length)), cts.Token).ConfigureAwait(false);
                    if (n <= 0) break;
                    remaining -= n;
                }

                if (remaining == 0)
                {
                    var lenBuf = new byte[1];
                    var gotLen = await stream.ReadAsync(lenBuf.AsMemory(0, 1), cts.Token).ConfigureAwait(false);
                    if (gotLen == 1 && lenBuf[0] > 0)
                    {
                        var metaLen = lenBuf[0] * 16;
                        var metaBuf = new byte[metaLen];
                        var offset = 0;
                        while (offset < metaLen)
                        {
                            var n = await stream.ReadAsync(metaBuf.AsMemory(offset, metaLen - offset), cts.Token).ConfigureAwait(false);
                            if (n <= 0) break;
                            offset += n;
                        }
                        if (offset > 0)
                        {
                            var metaText = Encoding.UTF8.GetString(metaBuf, 0, offset).TrimEnd('\0');
                            var m = IcyStreamTitleRegex().Match(metaText);
                            if (m.Success)
                            {
                                var candidate = m.Groups[1].Value.Trim();
                                if (!string.IsNullOrWhiteSpace(candidate)
                                    && !string.Equals(candidate, "-", StringComparison.Ordinal))
                                {
                                    liveInfo = candidate;
                                }
                            }
                        }
                    }
                }
            }

            return new IcyMetadataResult(liveInfo, stationName, genre, bitrateKbps, codec, streamUrl);
        }
        catch
        {
            return new IcyMetadataResult(null, null, null, null, null, null);
        }
        finally
        {
            response?.Dispose();
        }
    }
}
