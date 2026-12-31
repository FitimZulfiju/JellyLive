namespace Jellyfin.Plugin.JellyLive.Services;

public sealed record M3uSourceCatalog(
    DateTimeOffset UpdatedAt,
    IReadOnlyList<SourceCategoryDto> Categories,
    IReadOnlyList<SourceChannelDto> Channels,
    IReadOnlyList<string>? EpgUrls = null);

public sealed partial class M3uSourceClient
{
    private readonly IHttpClientFactory _httpClientFactory;

    public M3uSourceClient(IHttpClientFactory httpClientFactory)
    {
        _httpClientFactory = httpClientFactory;
    }

    public async Task<M3uSourceCatalog> FetchCatalogAsync(IptvSourceConfig source, CancellationToken cancellationToken = default)
    {
        var content = await LoadContentAsync(source.Url, source.UserAgent, cancellationToken).ConfigureAwait(false);
        return Parse(source.Id, content);
    }

    public async Task<SourceTestResultDto> TestAsync(IptvSourceConfig source, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(source.Url))
        {
            return new SourceTestResultDto(false, "M3U URL or file path is required.");
        }

        try
        {
            var catalog = await FetchCatalogAsync(source, cancellationToken).ConfigureAwait(false);
            if (catalog.Channels.Count == 0)
            {
                return new SourceTestResultDto(false, "Playlist loaded, but no channels were found.", ChannelCount: 0);
            }

            return new SourceTestResultDto(
                true,
                $"Loaded {catalog.Channels.Count} channels across {catalog.Categories.Count} categories.",
                ChannelCount: catalog.Channels.Count);
        }
        catch (HttpRequestException ex) when (ex.StatusCode == System.Net.HttpStatusCode.NotFound && SourceAutoDetector.LooksLikeXtreamM3uUrl(source.Url))
        {
            return new SourceTestResultDto(
                false,
                "Failed to load M3U (404 Not Found). This looks like an Xtream Codes URL - switch Type to Auto-detect or Xtream Codes.");
        }
        catch (Exception ex)
        {
            return new SourceTestResultDto(false, $"Failed to load M3U: {ex.Message}");
        }
    }

    private async Task<string> LoadContentAsync(string url, string? userAgent, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(url))
        {
            return string.Empty;
        }

        if (Uri.TryCreate(url, UriKind.Absolute, out var uri) && (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps))
        {
            using var client = _httpClientFactory.CreateClient();
            client.Timeout = TimeSpan.FromSeconds(30);
            using var req = new HttpRequestMessage(HttpMethod.Get, uri);
            var ua = string.IsNullOrWhiteSpace(userAgent) ? "JellyLive/2.0" : userAgent.Trim();
            req.Headers.TryAddWithoutValidation("User-Agent", ua);
            using var resp = await client.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, cancellationToken).ConfigureAwait(false);
            resp.EnsureSuccessStatusCode();
            const long maxBytes = 40L * 1024 * 1024;
            if (resp.Content.Headers.ContentLength is long len && len > maxBytes)
            {
                throw new InvalidOperationException($"M3U playlist is too large ({len / (1024 * 1024)} MB; limit is 40 MB). Use Xtream Codes mode instead for faster filtered loading.");
            }
            await using var stream = await resp.Content.ReadAsStreamAsync(cancellationToken).ConfigureAwait(false);
            using var ms = new MemoryStream();
            var buf = new byte[64 * 1024];
            long total = 0;
            int read;
            while ((read = await stream.ReadAsync(buf, cancellationToken).ConfigureAwait(false)) > 0)
            {
                total += read;
                if (total > maxBytes)
                {
                    throw new InvalidOperationException("M3U playlist exceeded the 40 MB safety limit. Use Xtream Codes mode instead for faster filtered loading.");
                }
                ms.Write(buf, 0, read);
            }
            var raw = Encoding.UTF8.GetString(ms.ToArray());
            return raw.TrimStart('\uFEFF');
        }

        if (File.Exists(url))
        {
            return await File.ReadAllTextAsync(url, cancellationToken).ConfigureAwait(false);
        }

        throw new FileNotFoundException($"M3U source not found: {url}");
    }

    public static M3uSourceCatalog Parse(string sourceId, string content)
    {
        var categories = new Dictionary<string, SourceCategoryDto>(StringComparer.OrdinalIgnoreCase);
        var channels = new List<SourceChannelDto>();
        var epgUrls = new List<string>();

        using var reader = new StringReader(content ?? string.Empty);
        string? line;
        string? pendingExtinf = null;

        while ((line = reader.ReadLine()) is not null)
        {
            var trimmed = line.Trim();
            if (string.IsNullOrEmpty(trimmed)) continue;

            if (trimmed.StartsWith("#EXTM3U", StringComparison.OrdinalIgnoreCase))
            {
                foreach (Match m in TvgUrlRegex().Matches(trimmed))
                {
                    var rawAttr = m.Groups[1].Value;
                    foreach (var part in rawAttr.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
                    {
                        if (Uri.TryCreate(part, UriKind.Absolute, out var u)
                            && (u.Scheme == Uri.UriSchemeHttp || u.Scheme == Uri.UriSchemeHttps)
                            && !epgUrls.Contains(part, StringComparer.OrdinalIgnoreCase))
                        {
                            epgUrls.Add(part);
                        }
                    }
                }
                continue;
            }

            if (trimmed.StartsWith("#EXTINF:", StringComparison.OrdinalIgnoreCase))
            {
                pendingExtinf = trimmed;
                continue;
            }

            if (trimmed.StartsWith('#')) continue;
            if (pendingExtinf is null) continue;

            var streamUrl = trimmed;
            var groupMatch = GroupTitleRegex().Match(pendingExtinf);
            var group = groupMatch.Success ? groupMatch.Groups[1].Value.Trim() : string.Empty;
            if (string.IsNullOrWhiteSpace(group))
            {
                group = "Uncategorized";
            }

            var catId = MakeStableId(group);
            if (!categories.ContainsKey(catId))
            {
                categories[catId] = new SourceCategoryDto(catId, group, "live");
            }

            var tvgIdMatch = TvgIdRegex().Match(pendingExtinf);
            var tvgLogoMatch = TvgLogoRegex().Match(pendingExtinf);
            var chnoMatch = TvgChnoRegex().Match(pendingExtinf);
            var commaIdx = pendingExtinf.LastIndexOf(',');
            var name = commaIdx >= 0 && commaIdx + 1 < pendingExtinf.Length
                ? TextNormalize.NormalizeName(pendingExtinf[(commaIdx + 1)..])
                : "Channel";

            channels.Add(new SourceChannelDto(
                SourceId: sourceId,
                Id: MakeStableId($"{streamUrl}|{name}"),
                Name: name,
                CategoryId: catId,
                Number: chnoMatch.Success ? chnoMatch.Groups[1].Value.Trim() : null,
                LogoUrl: tvgLogoMatch.Success && !string.IsNullOrWhiteSpace(tvgLogoMatch.Groups[1].Value)
                    ? tvgLogoMatch.Groups[1].Value.Trim()
                    : null,
                TvgId: tvgIdMatch.Success && !string.IsNullOrWhiteSpace(tvgIdMatch.Groups[1].Value)
                    ? tvgIdMatch.Groups[1].Value.Trim()
                    : null,
                HasArchive: false,
                ArchiveDays: 0,
                StreamUrl: streamUrl));

            pendingExtinf = null;
        }

        var orderedCategories = categories.Values
            .OrderBy(c => c.Name, StringComparer.OrdinalIgnoreCase)
            .ToList();

        return new M3uSourceCatalog(DateTimeOffset.UtcNow, orderedCategories, channels, epgUrls);
    }

    private static string MakeStableId(string input)
    {
        var hash = SHA256.HashData(Encoding.UTF8.GetBytes(input));
        return Convert.ToHexString(hash)[..12].ToLowerInvariant();
    }

    [GeneratedRegex(@"group-title=""([^""]*)""", RegexOptions.IgnoreCase)]
    private static partial Regex GroupTitleRegex();

    [GeneratedRegex(@"tvg-id=""([^""]*)""", RegexOptions.IgnoreCase)]
    private static partial Regex TvgIdRegex();

    [GeneratedRegex(@"tvg-logo=""([^""]*)""", RegexOptions.IgnoreCase)]
    private static partial Regex TvgLogoRegex();

    [GeneratedRegex(@"tvg-chno=""([^""]*)""", RegexOptions.IgnoreCase)]
    private static partial Regex TvgChnoRegex();

    [GeneratedRegex(@"(?:x-tvg-url|url-tvg)=""([^""]*)""", RegexOptions.IgnoreCase)]
    private static partial Regex TvgUrlRegex();
}
