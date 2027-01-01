namespace Jellyfin.Plugin.JellyLive.Services;

public sealed partial class StreamProxyService
{
    public sealed record StreamDiagnosticResult(
        string Host,
        bool Reachable,
        int? HttpStatus,
        string? ContentType,
        string DetectedFormat,
        string ErrorKind,
        string FriendlyMessage);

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
                "mpegts" => "The channel is online, but the player couldn't play it. Press Retry. If it keeps happening, its video or sound format is probably not supported here.",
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
}
