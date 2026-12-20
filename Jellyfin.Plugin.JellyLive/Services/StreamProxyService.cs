namespace Jellyfin.Plugin.JellyLive.Services;

public sealed partial class StreamProxyService
{
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly ConcurrentDictionary<string, TokenEntry> _tokens = new(StringComparer.Ordinal);
    private readonly byte[] _hmacKey = RandomNumberGenerator.GetBytes(32);

    private const int MaxRedirects = 5;
    private const int MaxPlaylistBytes = 8 * 1024 * 1024;
    private static readonly TimeSpan TokenTtl = TimeSpan.FromHours(6);

    public StreamProxyService(IHttpClientFactory httpClientFactory)
    {
        _httpClientFactory = httpClientFactory;
    }

    public string RegisterSegmentToken(string absoluteUrl)
    {
        PruneExpiredTokens();
        var hash = HMACSHA256.HashData(_hmacKey, Encoding.UTF8.GetBytes(absoluteUrl));
        var token = Convert.ToHexString(hash)[..24].ToLowerInvariant();
        _tokens[token] = new TokenEntry(absoluteUrl, DateTimeOffset.UtcNow.Add(TokenTtl));
        return token;
    }

    public bool TryResolveToken(string token, out string url)
    {
        url = string.Empty;
        if (string.IsNullOrWhiteSpace(token)) return false;
        if (_tokens.TryGetValue(token, out var entry) && entry.ExpiresAt > DateTimeOffset.UtcNow)
        {
            url = entry.Url;
            return true;
        }

        _tokens.TryRemove(token, out _);
        return false;
    }

    public async Task ProxyAsync(
        HttpContext httpContext,
        string targetUrl,
        CancellationToken cancellationToken = default)
    {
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
                req.Headers.TryAddWithoutValidation("User-Agent", "VLC/3.0.20 LibVLC/3.0.20");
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
                        ? RewriteHlsPlaylist(rawText, currentUrl, url => $"/JellyLive/stream/seg/{RegisterSegmentToken(url)}")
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

    private sealed record TokenEntry(string Url, DateTimeOffset ExpiresAt);

    [GeneratedRegex(@"URI=""([^""]+)""", RegexOptions.IgnoreCase)]
    private static partial Regex UriAttrRegex();
}
