namespace Jellyfin.Plugin.JellyLive.Services;

public sealed record AutoDetectResult(
    IptvSourceType Type,
    string NormalizedUrl,
    string Username,
    string Password,
    string Reason,
    string MacAddress = "");

public static partial class SourceAutoDetector
{
    public static AutoDetectResult Detect(string? rawUrl)
    {
        var input = (rawUrl ?? string.Empty).Trim();
        if (string.IsNullOrEmpty(input))
        {
            return new AutoDetectResult(IptvSourceType.M3u, string.Empty, string.Empty, string.Empty, "Empty URL");
        }

        // Multi-line or labeled text block (e.g. "Portal : http://.../c/\nMAC Addr: 00:1A:79:...")
        var macMatch = MacRegex().Match(input);
        var urlMatch = UrlRegex().Match(input);
        var extractedUrl = urlMatch.Success ? CleanExtractedUrl(urlMatch.Value) : string.Empty;
        if (macMatch.Success && urlMatch.Success)
        {
            var mac = StalkerClient.NormalizeMac(macMatch.Value);
            return new AutoDetectResult(
                IptvSourceType.Stalker,
                extractedUrl,
                string.Empty,
                string.Empty,
                "Detected Stalker Portal URL + MAC address.",
                MacAddress: mac);
        }

        // Match labeled User:/Pass: credentials outside the URL so query strings like
        // ?username=...&password=... fall through to the Xtream endpoint normalizer.
        var inputWithoutUrl = urlMatch.Success ? input.Replace(urlMatch.Value, " ", StringComparison.Ordinal) : input;
        var userLabel = UserLabelRegex().Match(inputWithoutUrl);
        var passLabel = PassLabelRegex().Match(inputWithoutUrl);
        if (urlMatch.Success && userLabel.Success && passLabel.Success)
        {
            return new AutoDetectResult(
                IptvSourceType.Xtream,
                extractedUrl,
                userLabel.Groups[1].Value.Trim(),
                passLabel.Groups[1].Value.Trim(),
                "Detected Xtream Codes credentials - converted automatically.");
        }

        // Parse the extracted URL when there is text before/after it (e.g. "My TV: http://...")
        var uriCandidate = urlMatch.Success ? extractedUrl : input;
        if (Uri.TryCreate(uriCandidate, UriKind.Absolute, out var uri)
            && (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps))
        {
            var path = uri.AbsolutePath.ToLowerInvariant();
            var query = HttpUtility.ParseQueryString(uri.Query);
            var user = (query["username"] ?? string.Empty).Trim();
            var pass = (query["password"] ?? string.Empty).Trim();

            var looksLikeXtreamEndpoint = path.EndsWith("/get.php", StringComparison.Ordinal)
                || path.EndsWith("/player_api.php", StringComparison.Ordinal)
                || path.EndsWith("/xmltv.php", StringComparison.Ordinal);

            if (looksLikeXtreamEndpoint && !string.IsNullOrEmpty(user) && !string.IsNullOrEmpty(pass))
            {
                var baseUri = uri.IsDefaultPort
                    ? $"{uri.Scheme}://{uri.Host}"
                    : $"{uri.Scheme}://{uri.Host}:{uri.Port}";
                return new AutoDetectResult(
                    IptvSourceType.Xtream,
                    baseUri,
                    user,
                    pass,
                    "Detected Xtream Codes credentials - converted automatically.");
            }

            if (path.EndsWith("/portal.php", StringComparison.Ordinal)
                || path.EndsWith("/server/load.php", StringComparison.Ordinal)
                || path == "/c"
                || path.EndsWith("/c/", StringComparison.Ordinal))
            {
                return new AutoDetectResult(
                    IptvSourceType.Stalker,
                    uriCandidate,
                    string.Empty,
                    string.Empty,
                    "Detected Stalker Portal URL - enter your MAC address.");
            }

            return new AutoDetectResult(IptvSourceType.M3u, uriCandidate, string.Empty, string.Empty, "Detected M3U playlist URL or file path.");
        }

        return new AutoDetectResult(IptvSourceType.M3u, input, string.Empty, string.Empty, "Detected M3U playlist URL or file path.");
    }

    private static string CleanExtractedUrl(string raw)
        => raw.Trim().TrimEnd(',', ';', '.', ')', ']', '}', '"', '\'');

    public static bool LooksLikeXtreamM3uUrl(string? rawUrl)
        => Detect(rawUrl).Type == IptvSourceType.Xtream;

    [GeneratedRegex(@"\b(?:[0-9A-Fa-f]{2}[:\-]){5}[0-9A-Fa-f]{2}\b")]
    private static partial Regex MacRegex();

    [GeneratedRegex(@"https?://[^\s""'<>]+", RegexOptions.IgnoreCase)]
    private static partial Regex UrlRegex();

    [GeneratedRegex(@"(?:user(?:name)?)\s*[:=]\s*([^\s,;]+)", RegexOptions.IgnoreCase)]
    private static partial Regex UserLabelRegex();

    [GeneratedRegex(@"(?:pass(?:word)?)\s*[:=]\s*([^\s,;]+)", RegexOptions.IgnoreCase)]
    private static partial Regex PassLabelRegex();
}
