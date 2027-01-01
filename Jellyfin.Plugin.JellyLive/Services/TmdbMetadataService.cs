namespace Jellyfin.Plugin.JellyLive.Services;

public sealed record TmdbMetadataDto(
    string Title,
    string? Overview,
    string? PosterUrl,
    string? BackdropUrl,
    string? ReleaseDate,
    double? Rating,
    int TmdbId);

public sealed partial class TmdbMetadataService
{
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly Func<(bool Enabled, string ApiKey, string Region)> _settingsProvider;
    private readonly ConcurrentDictionary<string, TmdbMetadataDto?> _cache = new(StringComparer.OrdinalIgnoreCase);
    private readonly ConcurrentDictionary<string, TitleDetailsDto> _details = new(StringComparer.Ordinal);

    public TmdbMetadataService(IHttpClientFactory httpClientFactory)
        : this(httpClientFactory, () =>
        {
            var cfg = Plugin.Instance?.Configuration;
            return (cfg?.EnableTmdbMetadata ?? false, cfg?.TmdbApiKey ?? string.Empty, cfg?.TmdbRegion ?? "US");
        })
    {
    }

    public TmdbMetadataService(
        IHttpClientFactory httpClientFactory,
        Func<(bool Enabled, string ApiKey, string Region)> settingsProvider)
    {
        _httpClientFactory = httpClientFactory;
        _settingsProvider = settingsProvider;
    }

    public int CachedCount => _cache.Count + _details.Count + _programs.Count;

    public void ClearCache()
    {
        _cache.Clear();
        _details.Clear();
        _programs.Clear();
    }

    public async Task<(bool Ok, string Message)> TestApiKeyAsync(string? apiKey, CancellationToken cancellationToken = default)
    {
        var key = (apiKey ?? string.Empty).Trim();
        if (string.IsNullOrEmpty(key))
        {
            return (false, "API key is required.");
        }

        try
        {
            var url = $"https://api.themoviedb.org/3/configuration?api_key={Uri.EscapeDataString(key)}";
            using var client = _httpClientFactory.CreateClient();
            client.Timeout = TimeSpan.FromSeconds(10);
            using var resp = await client.GetAsync(url, cancellationToken).ConfigureAwait(false);
            if (resp.IsSuccessStatusCode)
            {
                return (true, "Valid TMDB API key.");
            }
            if (resp.StatusCode == System.Net.HttpStatusCode.Unauthorized)
            {
                return (false, "Invalid TMDB API key (401 Unauthorized).");
            }
            return (false, $"TMDB returned HTTP {(int)resp.StatusCode}.");
        }
        catch (Exception ex)
        {
            return (false, $"Connection failed: {ex.Message}");
        }
    }

    public static (bool Found, string Source, string ApiKey) DetectExistingApiKey(string? pluginsConfigDir)
    {
        if (string.IsNullOrWhiteSpace(pluginsConfigDir) || !Directory.Exists(pluginsConfigDir))
        {
            return (false, string.Empty, string.Empty);
        }

        try
        {
            foreach (var file in Directory.EnumerateFiles(pluginsConfigDir, "*.xml"))
            {
                var name = Path.GetFileNameWithoutExtension(file);
                if (name.Contains("JellyLive", StringComparison.OrdinalIgnoreCase)) continue;
                var text = File.ReadAllText(file);
                var m = TmdbXmlKeyRegex().Match(text);
                if (m.Success && !string.IsNullOrWhiteSpace(m.Groups[1].Value))
                {
                    return (true, name, m.Groups[1].Value.Trim());
                }
            }
        }
        catch
        {
            // Ignore unreadable plugin config files
        }

        return (false, string.Empty, string.Empty);
    }

    [GeneratedRegex(@"<Tmdb(?:Api)?Key>\s*([^<\s]{16,})\s*</Tmdb(?:Api)?Key>", RegexOptions.IgnoreCase)]
    private static partial Regex TmdbXmlKeyRegex();

    public async Task<TmdbMetadataDto?> LookupAsync(
        string rawTitle,
        string kind,
        string? year = null,
        CancellationToken cancellationToken = default)
    {
        var (enabled, apiKey, region) = _settingsProvider();
        if (!enabled || string.IsNullOrWhiteSpace(apiKey) || string.IsNullOrWhiteSpace(rawTitle))
        {
            return null;
        }

        var cleaned = CleanTitle(rawTitle);
        if (string.IsNullOrWhiteSpace(cleaned)) return null;

        var parsedYear = ExtractYear(rawTitle, year);

        var isSeries = string.Equals(kind, "series", StringComparison.OrdinalIgnoreCase)
            || string.Equals(kind, "tv", StringComparison.OrdinalIgnoreCase);
        var endpoint = isSeries ? "tv" : "movie";
        var cacheKey = $"{endpoint}:{cleaned.ToLowerInvariant()}:{parsedYear ?? string.Empty}";
        if (_cache.TryGetValue(cacheKey, out var cached))
        {
            return cached;
        }

        try
        {
            using var client = _httpClientFactory.CreateClient();
            client.Timeout = TimeSpan.FromSeconds(10);

            async Task<JToken?> SearchOnceAsync(string query, string? yrFilter)
            {
                if (string.IsNullOrWhiteSpace(query)) return null;
                var url = $"https://api.themoviedb.org/3/search/{endpoint}?api_key={Uri.EscapeDataString(apiKey.Trim())}&query={Uri.EscapeDataString(query)}&include_adult=false";
                if (!string.IsNullOrWhiteSpace(yrFilter))
                {
                    url += isSeries ? $"&first_air_date_year={yrFilter}" : $"&year={yrFilter}";
                }
                if (!string.IsNullOrWhiteSpace(region))
                {
                    url += $"&region={Uri.EscapeDataString(region.Trim().ToUpperInvariant())}";
                }

                var text = await client.GetStringAsync(url, cancellationToken).ConfigureAwait(false);
                var json = JObject.Parse(text);
                var results = json["results"] as JArray;
                if (results is null || results.Count == 0) return null;

                // Prefer a result that actually has an overview among the top hits
                return results.Take(5).FirstOrDefault(r => !string.IsNullOrWhiteSpace(r["overview"]?.ToString()))
                    ?? results.FirstOrDefault();
            }

            JToken? best = null;
            var candidates = BuildSearchCandidates(cleaned);
            foreach (var candidate in candidates)
            {
                if (!string.IsNullOrWhiteSpace(parsedYear))
                {
                    best = await SearchOnceAsync(candidate, parsedYear).ConfigureAwait(false);
                    if (best is not null) break;
                }

                best = await SearchOnceAsync(candidate, null).ConfigureAwait(false);
                if (best is not null) break;
            }

            if (best is null)
            {
                _cache[cacheKey] = null;
                return null;
            }

            var posterPath = best["poster_path"]?.ToString();
            var backdropPath = best["backdrop_path"]?.ToString();
            var voteAvg = best["vote_average"]?.Value<double?>();
            var dto = new TmdbMetadataDto(
                Title: best[isSeries ? "name" : "title"]?.ToString() ?? cleaned,
                Overview: best["overview"]?.ToString(),
                PosterUrl: string.IsNullOrWhiteSpace(posterPath) ? null : $"https://image.tmdb.org/t/p/w500{posterPath}",
                BackdropUrl: string.IsNullOrWhiteSpace(backdropPath) ? null : $"https://image.tmdb.org/t/p/w1280{backdropPath}",
                ReleaseDate: best[isSeries ? "first_air_date" : "release_date"]?.ToString(),
                Rating: voteAvg.HasValue && voteAvg.Value > 0 ? Math.Round(voteAvg.Value, 1) : null,
                TmdbId: best["id"]?.Value<int?>() ?? 0);

            _cache[cacheKey] = dto;
            return dto;
        }
        catch
        {
            return null;
        }
    }

    /// <summary>
    /// Everything TMDB knows about a title: cast, crew, trailer, age rating and more. Uses the TMDB id the provider
    /// gave, else searches by title. Null when TMDB is turned off or has no match.
    /// </summary>
    public async Task<TitleDetailsDto?> GetDetailsAsync(
        string? rawTitle,
        string kind,
        string? year,
        string? providerTmdbId,
        CancellationToken cancellationToken = default)
    {
        var (enabled, apiKey, region) = _settingsProvider();
        if (!enabled || string.IsNullOrWhiteSpace(apiKey)) return null;

        var isSeries = kind == "series";
        if (int.TryParse(providerTmdbId, NumberStyles.None, CultureInfo.InvariantCulture, out var knownId) && knownId > 0
            && await FetchDetailsAsync(knownId, isSeries, apiKey, region, cancellationToken).ConfigureAwait(false) is { } known)
        {
            return known;
        }

        var found = await LookupAsync(rawTitle ?? string.Empty, kind, year, cancellationToken).ConfigureAwait(false);
        if (found is null || found.TmdbId <= 0 || !SameYear(ExtractYear(rawTitle, year), found.ReleaseDate)) return null;
        return await FetchDetailsAsync(found.TmdbId, isSeries, apiKey, region, cancellationToken).ConfigureAwait(false);
    }

    /// <summary>A search hit from another time is another title. Release dates may differ by a year between countries.</summary>
    private static bool SameYear(string? wanted, string? releaseDate) =>
        !int.TryParse(wanted, NumberStyles.None, CultureInfo.InvariantCulture, out var a)
        || !int.TryParse(ExtractYear(null, releaseDate), NumberStyles.None, CultureInfo.InvariantCulture, out var b)
        || Math.Abs(a - b) <= 1;

    private async Task<TitleDetailsDto?> FetchDetailsAsync(int id, bool isSeries, string apiKey, string region, CancellationToken cancellationToken)
    {
        var endpoint = isSeries ? "tv" : "movie";
        var cacheKey = $"{endpoint}:{id}:{region}";
        if (_details.TryGetValue(cacheKey, out var cached)) return cached;
        try
        {
            using var client = _httpClientFactory.CreateClient();
            client.Timeout = TimeSpan.FromSeconds(10);
            var extra = isSeries ? "credits,videos,content_ratings,external_ids" : "credits,videos,release_dates";
            var json = await client.GetStringAsync(
                $"https://api.themoviedb.org/3/{endpoint}/{id}?api_key={Uri.EscapeDataString(apiKey.Trim())}&append_to_response={extra}",
                cancellationToken).ConfigureAwait(false);
            var details = TitleDetails.FromTmdb(JObject.Parse(json), isSeries, region);
            if (_details.Count >= 2000) _details.Clear();
            _details[cacheKey] = details;
            return details;
        }
        catch (Exception ex) when (ex is HttpRequestException or Newtonsoft.Json.JsonException
            || (ex is OperationCanceledException && !cancellationToken.IsCancellationRequested))
        {
            return null;
        }
    }

    public static string? ExtractYear(string? rawTitle, string? explicitYear)
    {
        if (!string.IsNullOrWhiteSpace(explicitYear))
        {
            var m = YearRegex().Match(explicitYear);
            if (m.Success) return m.Value;
        }

        if (string.IsNullOrWhiteSpace(rawTitle)) return null;

        // Check bracketed/parenthesized years first, e.g. "(2024)" or "[2024]"
        var bracketed = BracketedYearRegex().Matches(rawTitle);
        if (bracketed.Count > 0)
        {
            return bracketed[^1].Groups[1].Value;
        }

        // Otherwise check all 4-digit years on the normalized string (skipping a sole-year title like "1917")
        var stripped = NormalizeSeparators(PrefixRegex().Replace(rawTitle.Trim(), string.Empty));
        var matches = YearRegex().Matches(stripped);
        if (matches.Count == 0) return null;
        var last = matches[^1];
        var withoutYear = (stripped[..last.Index] + stripped[(last.Index + last.Length)..]).Trim(' ', '-', '|', ':', '/');
        return string.IsNullOrWhiteSpace(withoutYear) ? null : last.Value;
    }

    public static IReadOnlyList<string> BuildSearchCandidates(string cleaned)
    {
        var list = new List<string>();
        void Add(string? s)
        {
            var trimmed = s?.Trim(' ', '-', '|', ':', '/', ',');
            if (!string.IsNullOrWhiteSpace(trimmed) && !list.Contains(trimmed, StringComparer.OrdinalIgnoreCase))
            {
                list.Add(trimmed);
            }
        }

        Add(cleaned);

        // Dual-language or pipe/slash separated titles: try each side
        if (cleaned.Contains(" | ", StringComparison.Ordinal) || cleaned.Contains(" / ", StringComparison.Ordinal))
        {
            foreach (var part in cleaned.Split([" | ", " / "], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            {
                Add(part);
            }
        }

        // Trailing dash tag like "Movie Title - Extended"
        var lastDash = cleaned.LastIndexOf(" - ", StringComparison.Ordinal);
        if (lastDash > 1)
        {
            Add(cleaned[..lastDash]);
        }

        // Colon fallback (e.g. "Category: Actual Title" or "Franchise: Subtitle")
        var colonIdx = cleaned.IndexOf(':');
        if (colonIdx > 1 && colonIdx < cleaned.Length - 2)
        {
            Add(cleaned[..colonIdx]);
            Add(cleaned[(colonIdx + 1)..]);
        }

        return list;
    }

    public static string CleanTitle(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return string.Empty;
        var s = raw.Trim();

        // Strip leading bracketed/piped/dashed prefixes like "|EN|", "[FR]", "EN - ", "4K - ", "NF | "
        s = PrefixRegex().Replace(s, string.Empty);

        // Strip bracketed tags like [MULTI-SUB], [4K], [VOSTFR], (2024), {REMUX}
        s = BracketRegex().Replace(s, " ");

        // Convert scene-style dot/underscore separators ("Dune.Part.Two.2024.1080p")
        s = NormalizeSeparators(s);

        // Strip leading prefixes again in case one was exposed after removing brackets/dots
        s = PrefixRegex().Replace(s, string.Empty);

        // Strip common IPTV/scene quality, codec, audio, and release tags
        s = QualityRegex().Replace(s, " ");

        // Strip trailing season/episode markers (e.g. "S01", "S01E02", "Season 2")
        s = SeasonRegex().Replace(s, " ");

        // Clean whitespace and stray delimiters
        s = MultiSpaceRegex().Replace(s, " ").Trim(' ', '-', '|', ':', '/', ',');

        // Strip trailing release year (e.g. "- 2024", "| 2014", or " 2024"), unless the whole title IS the year
        var withoutTrailingYear = TrailingYearRegex().Replace(s, string.Empty).Trim(' ', '-', '|', ':', '/', ',');
        if (!string.IsNullOrWhiteSpace(withoutTrailingYear))
        {
            s = withoutTrailingYear;
        }

        // Normalize spacing before colons ("Dune : Part Two" -> "Dune: Part Two")
        s = SpaceBeforeColonRegex().Replace(s, ":");
        return MultiSpaceRegex().Replace(s, " ").Trim(' ', '-', '|', ':', '/', ',');
    }

    private static string NormalizeSeparators(string input)
    {
        // Replace underscores with spaces
        var s = input.Replace('_', ' ');
        // Only turn dots into spaces when it looks like a scene filename (2+ dots and few/no spaces)
        var dotCount = s.Count(c => c == '.');
        if (dotCount >= 2 && s.Count(c => c == ' ') <= 1)
        {
            s = s.Replace('.', ' ');
        }
        return s;
    }

    [GeneratedRegex(@"^(?:\s*(?:[\|\[\(]\s*(?:[A-Z]{2,3}|4K|8K|UHD|FHD|HD|SD|NF|AMZN|DSNP|HMAX|ATVP|MULTI|VOSTFR|SUB|DUB)\s*[\|\]\)]\s*|(?:[A-Z]{2,3}|4K|8K|UHD|FHD|HD|SD|NF|AMZN|DSNP|HMAX|ATVP|MOVIE|SERIES|VOD)\s*[-|:]\s*))+", RegexOptions.IgnoreCase)]
    private static partial Regex PrefixRegex();

    [GeneratedRegex(@"[\[\(\{][^\]\)\}]*[\]\)\}]")]
    private static partial Regex BracketRegex();

    [GeneratedRegex(@"[\[\(\{]\s*((?:19|20)\d{2})\s*[\]\)\}]")]
    private static partial Regex BracketedYearRegex();

    [GeneratedRegex(@"\b(?:4K|8K|UHD|FHD|HD|SD|2160p|1080p|720p|480p|HDR10\+?|HDR|DV|HEVC|H\.?264|H\.?265|X264|X265|WEB[- ]?DL|WEBRIP|BLU[- ]?RAY|BDRIP|BRRIP|DVDRIP|HDTV|HDTS|HDCAM|REMUX|MULTI[- ]?SUB|MULTISUB|MULTI|VOSTFR|SUBBED|SUB|DUBBED|DUB|DUAL|AAC|AC3|EAC3|DTS|ATMOS|TRUEHD|CAM|TS|TC|PROPER|REPACK|UNRATED|EXTENDED|COMPLETE)\b", RegexOptions.IgnoreCase)]
    private static partial Regex QualityRegex();

    [GeneratedRegex(@"\b(?:S\d{1,2}(?:E\d{1,2})?|Season\s*\d{1,2})\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex SeasonRegex();

    [GeneratedRegex(@"\s+")]
    private static partial Regex MultiSpaceRegex();

    [GeneratedRegex(@"\s+:")]
    private static partial Regex SpaceBeforeColonRegex();

    [GeneratedRegex(@"\b(?:19|20)\d{2}\b")]
    private static partial Regex YearRegex();

    [GeneratedRegex(@"(?:\s*[-|:]\s*|\s+)(?:19|20)\d{2}\s*$")]
    private static partial Regex TrailingYearRegex();
}
