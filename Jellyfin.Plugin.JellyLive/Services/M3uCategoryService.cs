namespace Jellyfin.Plugin.JellyLive.Services;

public sealed record CategorySnapshot(
    DateTimeOffset UpdatedAt,
    IReadOnlyList<string> Categories,
    IReadOnlyDictionary<string, string> ByNumber,
    IReadOnlyDictionary<string, string> ByName,
    int ChannelCount,
    DateTimeOffset? RetryAt = null)
{
    /// <summary>Whether the categories can still be served from memory. After a failed download they are retried early.</summary>
    public bool IsFresh(int cacheMinutes)
        => DateTimeOffset.UtcNow - UpdatedAt < TimeSpan.FromMinutes(cacheMinutes)
            && (RetryAt is null || DateTimeOffset.UtcNow < RetryAt);
}

public sealed partial class M3uCategoryService
{
    private readonly IConfigurationManager _configurationManager;
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly ILogger<M3uCategoryService> _logger;
    private readonly SemaphoreSlim _refreshLock = new(1, 1);

    private CategorySnapshot? _cache;

    public M3uCategoryService(
        IConfigurationManager configurationManager,
        IHttpClientFactory httpClientFactory,
        ILogger<M3uCategoryService> logger)
    {
        _configurationManager = configurationManager;
        _httpClientFactory = httpClientFactory;
        _logger = logger;
    }

    public async Task<CategorySnapshot> GetCategoriesAsync(bool forceRefresh = false, CancellationToken cancellationToken = default)
    {
        var cacheMinutes = Math.Clamp(Plugin.Instance?.Configuration.CategoryCacheMinutes ?? 30, 1, 1440);
        var current = _cache;
        if (!forceRefresh && current is not null && current.IsFresh(cacheMinutes))
        {
            return current;
        }

        await _refreshLock.WaitAsync(cancellationToken).ConfigureAwait(false);
        try
        {
            current = _cache;
            if (!forceRefresh && current is not null && current.IsFresh(cacheMinutes))
            {
                return current;
            }

            var snapshot = await BuildSnapshotAsync(current, cancellationToken).ConfigureAwait(false);
            _cache = snapshot;
            return snapshot;
        }
        finally
        {
            _refreshLock.Release();
        }
    }

    private async Task<CategorySnapshot> BuildSnapshotAsync(CategorySnapshot? previous, CancellationToken cancellationToken)
    {
        var byNumber = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        var byName = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        var categorySet = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var channelCount = 0;
        var failed = 0;

        LiveTvOptions? liveTvOptions = null;
        try
        {
            liveTvOptions = _configurationManager.GetConfiguration<LiveTvOptions>("livetv");
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "JellyLive: unable to read LiveTvOptions from Jellyfin configuration");
        }

        var tuners = liveTvOptions?.TunerHosts?
            .Where(t => string.Equals(t.Type, "m3u", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrWhiteSpace(t.Url))
            .ToList() ?? [];

        foreach (var tuner in tuners)
        {
            try
            {
                var content = await LoadM3uAsync(tuner.Url!, cancellationToken).ConfigureAwait(false);
                if (string.IsNullOrWhiteSpace(content))
                {
                    continue;
                }

                channelCount += ParseM3u(content, byNumber, byName, categorySet);
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                // The page was closed: don't remember a half-loaded list
                throw;
            }
            catch (Exception ex)
            {
                failed++;
                _logger.LogWarning("JellyLive: failed to load M3U tuner from {Host}: {Reason}", HostForLog(tuner.Url), ex.Message);
            }
        }

        var retryAt = failed > 0 ? DateTimeOffset.UtcNow.AddMinutes(2) : (DateTimeOffset?)null;
        if (channelCount == 0 && failed > 0 && previous is { ChannelCount: > 0 })
        {
            // Keep the categories we have until the tuner answers again
            return previous with { UpdatedAt = DateTimeOffset.UtcNow, RetryAt = retryAt };
        }

        var orderedCategories = OrderCategories(categorySet);
        _logger.LogInformation(
            "JellyLive: indexed {ChannelCount} M3U entries across {CategoryCount} categories from {TunerCount} tuner(s)",
            channelCount,
            orderedCategories.Count,
            tuners.Count);

        return new CategorySnapshot(
            DateTimeOffset.UtcNow,
            orderedCategories,
            byNumber,
            byName,
            channelCount,
            retryAt);
    }

    private async Task<string> LoadM3uAsync(string url, CancellationToken cancellationToken)
    {
        if (Uri.TryCreate(url, UriKind.Absolute, out var uri) && (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps))
        {
            using var client = _httpClientFactory.CreateClient();
            client.Timeout = TimeSpan.FromSeconds(20);
            return await client.GetStringAsync(uri, cancellationToken).ConfigureAwait(false);
        }

        if (File.Exists(url))
        {
            return await File.ReadAllTextAsync(url, cancellationToken).ConfigureAwait(false);
        }

        return string.Empty;
    }

    private static int ParseM3u(
        string content,
        Dictionary<string, string> byNumber,
        Dictionary<string, string> byName,
        HashSet<string> categories)
    {
        var count = 0;
        using var reader = new StringReader(content);
        string? line;
        while ((line = reader.ReadLine()) is not null)
        {
            if (!line.StartsWith("#EXTINF:", StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            count++;
            var groupMatch = GroupTitleRegex().Match(line);
            var group = groupMatch.Success ? groupMatch.Groups[1].Value.Trim() : string.Empty;
            if (string.IsNullOrWhiteSpace(group))
            {
                group = "Uncategorized";
            }

            categories.Add(group);

            var chnoMatch = TvgChnoRegex().Match(line);
            if (chnoMatch.Success)
            {
                var num = chnoMatch.Groups[1].Value.Trim();
                if (!string.IsNullOrEmpty(num) && !byNumber.ContainsKey(num))
                {
                    byNumber[num] = group;
                }
            }

            var tvgNameMatch = TvgNameRegex().Match(line);
            if (tvgNameMatch.Success)
            {
                var tvgName = NormalizeName(tvgNameMatch.Groups[1].Value);
                if (!string.IsNullOrEmpty(tvgName) && !byName.ContainsKey(tvgName))
                {
                    byName[tvgName] = group;
                }
            }

            var commaIdx = line.LastIndexOf(',');
            if (commaIdx >= 0 && commaIdx + 1 < line.Length)
            {
                var displayName = NormalizeName(line[(commaIdx + 1)..]);
                if (!string.IsNullOrEmpty(displayName) && !byName.ContainsKey(displayName))
                {
                    byName[displayName] = group;
                }
            }
        }

        return count;
    }

    private static List<string> OrderCategories(HashSet<string> categories)
    {
        var pinnedRaw = Plugin.Instance?.Configuration.PinnedCategories ?? string.Empty;
        var pinnedTokens = pinnedRaw
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .ToList();

        return categories
            .OrderBy(c =>
            {
                for (var i = 0; i < pinnedTokens.Count; i++)
                {
                    if (c.Contains(pinnedTokens[i], StringComparison.OrdinalIgnoreCase))
                    {
                        return i;
                    }
                }

                return int.MaxValue;
            })
            .ThenBy(c => c, StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    /// <summary>Only the host: tuner and guide addresses often contain a login.</summary>
    internal static string HostForLog(string? url)
        => Uri.TryCreate(url, UriKind.Absolute, out var uri) && !string.IsNullOrEmpty(uri.Host) ? uri.Host : "a local file";

    public static string NormalizeName(string raw) =>
        string.Join(' ', raw.Trim().Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));

    [GeneratedRegex(@"group-title=""([^""]*)""", RegexOptions.IgnoreCase)]
    private static partial Regex GroupTitleRegex();

    [GeneratedRegex(@"tvg-chno=""([^""]*)""", RegexOptions.IgnoreCase)]
    private static partial Regex TvgChnoRegex();

    [GeneratedRegex(@"tvg-name=""([^""]*)""", RegexOptions.IgnoreCase)]
    private static partial Regex TvgNameRegex();
}
