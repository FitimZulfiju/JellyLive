namespace Jellyfin.Plugin.JellyLive.Services;

public sealed partial class StreamProxyService
{
    public sealed record IcyMetadataResult(
        string? LiveInfo,
        string? StationName,
        string? Genre,
        int? BitrateKbps,
        string? Codec,
        string? StreamUrl,
        int? SampleRateHz = null,
        int? Channels = null)
    {
        public static readonly IcyMetadataResult None = new(null, null, null, null, null, null);
    }

    // A title may contain an apostrophe, so it ends at the semicolon
    [GeneratedRegex(@"StreamTitle='(.*?)'(?:;|\0|$)", RegexOptions.IgnoreCase | RegexOptions.Singleline)]
    private static partial Regex IcyStreamTitleRegex();

    [GeneratedRegex(@"^(/live)?/[^/]+/[^/]+/\d+(\.\w+)?$", RegexOptions.IgnoreCase)]
    private static partial Regex AccountStreamRegex();

    /// <summary>
    /// /user/password/123.ts belongs to a provider account, also when it comes from an M3U list. Many of them allow
    /// a single connection, and asking for the song title would open a second one.
    /// </summary>
    public static bool IsAccountStream(string? url) =>
        Uri.TryCreate(url, UriKind.Absolute, out var uri) && AccountStreamRegex().IsMatch(uri.AbsolutePath);

    public async Task<IcyMetadataResult> FetchIcyMetadataAsync(
        string targetUrl,
        CancellationToken cancellationToken = default,
        string? userAgent = null)
    {
        if (!Uri.TryCreate(targetUrl, UriKind.Absolute, out var initUri)
            || (initUri.Scheme != Uri.UriSchemeHttp && initUri.Scheme != Uri.UriSchemeHttps)
            || IsAccountStream(targetUrl))
        {
            return IcyMetadataResult.None;
        }

        var ua = EffectiveUserAgent(userAgent);
        var currentUrl = targetUrl;
        HttpResponseMessage? response = null;
        var info = IcyMetadataResult.None;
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
                    return IcyMetadataResult.None;
                }

                using var req = new HttpRequestMessage(HttpMethod.Get, stepUri);
                req.Headers.TryAddWithoutValidation("User-Agent", ua);
                req.Headers.TryAddWithoutValidation(IcyRequestHeader, "1");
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
                return IcyMetadataResult.None;
            }

            (info, var distance) = ReadStationHeaders(response);
            if (distance == 0) return info;

            await using var stream = await response.Content.ReadAsStreamAsync(cts.Token).ConfigureAwait(false);
            var block = new byte[distance + 1];
            await stream.ReadExactlyAsync(block, cts.Token).ConfigureAwait(false);
            var title = new byte[block[distance] * 16];
            await stream.ReadExactlyAsync(title, cts.Token).ConfigureAwait(false);
            return info with { LiveInfo = ReadSongTitle(title) };
        }
        catch
        {
            return info; // without a title
        }
        finally
        {
            response?.Dispose();
        }
    }
}
