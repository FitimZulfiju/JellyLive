namespace Jellyfin.Plugin.JellyLive.Services;

/// <summary>
/// Finds the movie or series behind a program of the guide. A guide often gives nothing but a name, so only a clear
/// match counts: showing nothing is better than showing another film.
/// </summary>
public sealed partial class TmdbMetadataService
{
    private const int MinVotes = 10;
    private const int WellKnownVotes = 100;

    // TMDB id of each program name, 0 when there is no clear match
    private readonly ConcurrentDictionary<string, int> _programs = new(StringComparer.Ordinal);

    /// <param name="year">Release year of a movie. Guides give the year of the episode for series, so it is not used there.</param>
    public async Task<TitleDetailsDto?> GetProgramDetailsAsync(
        string? name,
        bool isSeries,
        string? year,
        CancellationToken cancellationToken = default)
    {
        var (enabled, apiKey, region) = _settingsProvider();
        var title = CleanProgramName(name);
        var wanted = ComparableTitle(title);
        if (!enabled || string.IsNullOrWhiteSpace(apiKey) || wanted.Length < 2) return null;

        var movieYear = isSeries ? null : ExtractYear(null, year);
        // With an episode number it is a series for sure, so it may be less known
        var minVotes = isSeries && EpisodeAndRestRegex().IsMatch(name!) ? MinVotes : WellKnownVotes;
        var cacheKey = $"{(isSeries ? "tv" : "movie")}:{wanted}:{movieYear}:{minVotes}";
        if (!_programs.TryGetValue(cacheKey, out var id))
        {
            try
            {
                id = await FindProgramAsync(title, wanted, isSeries, movieYear, minVotes, apiKey.Trim(), cancellationToken).ConfigureAwait(false);
            }
            catch (Exception ex) when (ex is HttpRequestException or Newtonsoft.Json.JsonException
                || (ex is OperationCanceledException && !cancellationToken.IsCancellationRequested))
            {
                return null;
            }

            if (_programs.Count >= 5000) _programs.Clear();
            _programs[cacheKey] = id;
        }

        return id > 0 ? await FetchDetailsAsync(id, isSeries, apiKey, region, cancellationToken).ConfigureAwait(false) : null;
    }

    private async Task<int> FindProgramAsync(string title, string wanted, bool isSeries, string? year, int minVotes, string apiKey, CancellationToken cancellationToken)
    {
        var endpoint = isSeries ? "tv" : "movie";
        var key = Uri.EscapeDataString(apiKey);
        using var client = _httpClientFactory.CreateClient();
        client.Timeout = TimeSpan.FromSeconds(10);
        async Task<JObject> GetAsync(string path)
            => JObject.Parse(await client.GetStringAsync($"https://api.themoviedb.org/3/{path}", cancellationToken).ConfigureAwait(false));

        var search = await GetAsync($"search/{endpoint}?api_key={key}&query={Uri.EscapeDataString(title)}&include_adult=false").ConfigureAwait(false);
        var hits = (search["results"] as JArray ?? []).OfType<JObject>()
            .Where(r => year is null || IsSameYear(year, r["release_date"]?.ToString()))
            .ToList();

        var sameName = hits
            .Where(r => new[] { "title", "original_title", "name", "original_name" }.Any(f => ComparableTitle(r[f]?.ToString()) == wanted))
            .OrderByDescending(Votes)
            .ToList();
        if (sameName.Count > 0)
        {
            // Several titles of that name: take one only if it is by far the best known
            var isClear = Votes(sameName[0]) >= MinVotes
                && (sameName.Count == 1 || (Votes(sameName[0]) >= WellKnownVotes && Votes(sameName[0]) >= 10 * Votes(sameName[1])));
            return isClear ? IdOf(sameName[0]) : 0;
        }

        // The guide may use the title of another country ("Der Pate"). TMDB finds it, but answers with its own title.
        if (hits.FirstOrDefault() is not { } first || Votes(first) < minVotes) return 0;
        var full = await GetAsync($"{endpoint}/{IdOf(first)}?api_key={key}&append_to_response=translations,alternative_titles").ConfigureAwait(false);
        var otherTitles = full.SelectTokens("translations.translations[*].data.title")
            .Concat(full.SelectTokens("translations.translations[*].data.name"))
            .Concat(full.SelectTokens("alternative_titles.titles[*].title"))
            .Concat(full.SelectTokens("alternative_titles.results[*].title"));
        return otherTitles.Any(t => ComparableTitle(t.ToString()) == wanted) ? IdOf(first) : 0;
    }

    private static int Votes(JObject hit) => hit["vote_count"]?.Value<int?>() ?? 0;

    private static int IdOf(JObject hit) => hit["id"]?.Value<int?>() ?? 0;

    private static bool IsSameYear(string year, string? releaseDate)
        => ExtractYear(null, releaseDate) is not null && SameYear(year, releaseDate);

    /// <summary>"S16E13 - Series: Episode", "Series S3E25 - Episode" and "Series Ep.03" become "Series".</summary>
    private static string CleanProgramName(string? name)
    {
        var raw = (name ?? string.Empty).Trim();
        var withoutCode = LeadingEpisodeRegex().Replace(raw, string.Empty);
        if (withoutCode.Length != raw.Length && withoutCode.IndexOf(": ", StringComparison.Ordinal) is > 0 and var colon)
        {
            withoutCode = withoutCode[..colon];
        }

        withoutCode = EpisodeAndRestRegex().Replace(withoutCode, string.Empty);
        return CleanTitle(TrailingEpisodeRegex().Replace(withoutCode, string.Empty));
    }

    /// <summary>Only letters and digits, without accents, so that punctuation makes no difference.</summary>
    private static string ComparableTitle(string? title)
        => string.Concat((title ?? string.Empty).Normalize(NormalizationForm.FormD).Where(char.IsLetterOrDigit)).ToLowerInvariant();

    [GeneratedRegex(@"^S\s*\d{1,4}\s*E\s*\d{1,5}\s*[-:|]\s*", RegexOptions.IgnoreCase)]
    private static partial Regex LeadingEpisodeRegex();

    [GeneratedRegex(@"[\s\-,(|:]+S\s?\d{1,2}\s?E\s?\d{1,4}\b.*$", RegexOptions.IgnoreCase)]
    private static partial Regex EpisodeAndRestRegex();

    [GeneratedRegex(@"[\s\-,(]+(?:S\s*\d{1,4}\s*)?(?:E|Ep|Ep\.|Episode|Folge|Episodio|Épisode)\s*\d{1,5}\)?\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex TrailingEpisodeRegex();
}
