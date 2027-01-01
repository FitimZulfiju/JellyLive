namespace Jellyfin.Plugin.JellyLive.Services;

public sealed partial class StreamProxyService
{
    public sealed record IcyMetadataResult(
        string? LiveInfo,
        string? StationName,
        string? Genre,
        int? BitrateKbps,
        string? Codec,
        string? StreamUrl);

    // A title may contain an apostrophe, so it ends at the semicolon
    [GeneratedRegex(@"StreamTitle='(.*?)'(?:;|\0|$)", RegexOptions.IgnoreCase | RegexOptions.Singleline)]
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
                var s when s.Contains("audio/mpeg") || s.Contains("mp3") => "MP3", // not a playlist (mpegurl)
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
