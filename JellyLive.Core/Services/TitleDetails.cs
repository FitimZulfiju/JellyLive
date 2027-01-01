namespace Jellyfin.Plugin.JellyLive.Services;

public sealed record TitlePersonDto(string Name, string? Role = null, string? PhotoUrl = null);

/// <summary>Everything known about one movie or series. Fields nobody filled stay null or empty.</summary>
public sealed record TitleDetailsDto
{
    public string? Title { get; init; }
    public string? OriginalTitle { get; init; }
    public string? Tagline { get; init; }
    public string? Plot { get; init; }
    public IReadOnlyList<string> Genres { get; init; } = [];
    public string? Year { get; init; }
    public string? ReleaseDate { get; init; }
    public string? LastAirDate { get; init; }
    public string? NextAirDate { get; init; }
    public double? Rating { get; init; }
    public int? RatingVotes { get; init; }
    public string? AgeRating { get; init; }
    public int? RuntimeMinutes { get; init; }
    public IReadOnlyList<string> Countries { get; init; } = [];
    public IReadOnlyList<string> Languages { get; init; } = [];
    public IReadOnlyList<string> Directors { get; init; } = [];
    public IReadOnlyList<string> Creators { get; init; } = [];
    public IReadOnlyList<string> Writers { get; init; } = [];
    public IReadOnlyList<TitlePersonDto> Cast { get; init; } = [];
    public IReadOnlyList<string> Studios { get; init; } = [];
    public IReadOnlyList<string> Networks { get; init; } = [];
    public string? Collection { get; init; }
    public string? Status { get; init; }
    public int? SeasonCount { get; init; }
    public int? EpisodeCount { get; init; }
    public string? PosterUrl { get; init; }
    public string? BackdropUrl { get; init; }
    public string? TrailerUrl { get; init; }
    public string? TmdbId { get; init; }
    public string? ImdbId { get; init; }
    public string? Video { get; init; }
    public string? Audio { get; init; }
    public int? BitrateKbps { get; init; }
    public string? Container { get; init; }
    public string? Added { get; init; }
    public bool FromTmdb { get; init; }
}

/// <summary>Reads the details that Xtream panels, Stalker portals and TMDB send, and puts them together.</summary>
public static partial class TitleDetails
{
    private const int MaxCast = 24;

    public static TitleDetailsDto? FromXtream(JObject json, bool isSeries)
    {
        var info = json["info"] as JObject; // PHP panels send [] when it is empty
        var data = json["movie_data"] as JObject;
        if (info is null && data is null) return null;

        var release = Text(info, "releasedate", "releaseDate", "release_date");
        var seasons = isSeries ? CountEpisodes(json["episodes"]) : (Seasons: null, Episodes: null);
        return new TitleDetailsDto
        {
            Title = Text(info, "name", "title") ?? Text(data, "name"),
            OriginalTitle = Text(info, "o_name", "original_name"),
            Tagline = Text(info, "tagline"),
            Plot = Text(info, "plot", "description"),
            Genres = Names(info?["genre"] ?? info?["genres"], ',', '/', '|'),
            Year = YearOf(Text(info, "year") ?? Text(data, "year")) ?? YearOf(release),
            ReleaseDate = release,
            Rating = Rating(Text(info, "rating") ?? Text(data, "rating")),
            AgeRating = Text(info, "mpaa_rating", "age"),
            RuntimeMinutes = RuntimeMinutes(info, isSeries),
            Countries = Names(info?["country"], ',', '/', '|'),
            Directors = Names(info?["director"], ',', '|'),
            Cast = People(info?["cast"], info?["actors"]),
            Status = Text(info, "status"),
            SeasonCount = seasons.Seasons,
            EpisodeCount = seasons.Episodes,
            PosterUrl = Url(info, "movie_image", "cover_big", "cover"),
            BackdropUrl = info?["backdrop_path"] is JArray { Count: > 0 } images ? WebUrl(images[0]?.ToString()) : Url(info, "backdrop_path"),
            TrailerUrl = Trailer(Text(info, "youtube_trailer", "trailer")),
            TmdbId = DigitsOnly(Text(info, "tmdb_id", "tmdb") ?? Text(data, "tmdb_id", "tmdb")),
            ImdbId = Text(info, "imdb_id"),
            Video = DescribeVideo(info?["video"]),
            Audio = DescribeAudio(info?["audio"]),
            BitrateKbps = Number(info?["bitrate"]),
            Container = Text(data, "container_extension") ?? Text(info, "container_extension"),
            Added = UnixDate(Text(data, "added") ?? Text(info, "added"))
        };
    }

    public static TitleDetailsDto FromStalker(JToken item, bool isSeries)
    {
        var minutes = isSeries ? null : Minutes(Text(item, "time"));
        return new TitleDetailsDto
        {
            Title = Text(item, "name"),
            OriginalTitle = Text(item, "o_name"),
            Plot = Text(item, "description"),
            Genres = Names(item["genres_str"] ?? item["genre"], ',', '/', '|'),
            Year = YearOf(Text(item, "year")),
            ReleaseDate = Text(item, "year") is { Length: > 4 } full ? full : null,
            Rating = Rating(Text(item, "rating_imdb")) ?? Rating(Text(item, "rating_kinopoisk")) ?? Rating(Text(item, "rating")),
            RatingVotes = Number(item["rating_count_imdb"]) ?? Number(item["rating_count_kinopoisk"]),
            AgeRating = Text(item, "rating_mpaa", "age"),
            RuntimeMinutes = minutes,
            Countries = Names(item["country"], ',', '/', '|'),
            Directors = Names(item["director"], ',', '|'),
            Cast = People(item["actors"]),
            PosterUrl = Url(item, "screenshot_uri", "pic", "cover_big"),
            TmdbId = DigitsOnly(Text(item, "tmdb_id", "tmdb")),
            Video = Text(item, "hd") == "1" ? "HD" : null,
            Added = Text(item, "added")?.Split(' ')[0]
        };
    }

    public static TitleDetailsDto FromTmdb(JObject json, bool isSeries, string? region)
    {
        var crew = (json["credits"]?["crew"] as JArray ?? []).OfType<JObject>().ToList();
        IReadOnlyList<string> Crew(params string[] jobs) =>
            crew.Where(p => jobs.Contains(Text(p, "job"), StringComparer.OrdinalIgnoreCase))
                .Select(p => Text(p, "name")).OfType<string>().Distinct().Take(6).ToList();

        var release = Text(json, isSeries ? "first_air_date" : "release_date");
        var title = Text(json, isSeries ? "name" : "title");
        var original = Text(json, isSeries ? "original_name" : "original_title");
        var runtime = isSeries ? Number((json["episode_run_time"] as JArray)?.FirstOrDefault()) : Number(json["runtime"]);
        return new TitleDetailsDto
        {
            Title = title,
            OriginalTitle = original,
            Tagline = Text(json, "tagline"),
            Plot = Text(json, "overview"),
            Genres = Names(json["genres"]),
            Year = YearOf(release),
            ReleaseDate = release,
            LastAirDate = isSeries ? Text(json, "last_air_date") : null,
            NextAirDate = Text(json["next_episode_to_air"], "air_date"),
            Rating = Rating(Text(json, "vote_average")),
            RatingVotes = Number(json["vote_count"]),
            AgeRating = isSeries ? SeriesAgeRating(json, region) : MovieAgeRating(json, region),
            RuntimeMinutes = runtime,
            Countries = Names(json["production_countries"]) is { Count: > 0 } countries ? countries : Names(json["origin_country"]),
            Languages = (json["spoken_languages"] as JArray ?? [])
                .Select(l => Text(l, "english_name", "name")).OfType<string>().Distinct().ToList(),
            Directors = Crew("Director"),
            Creators = Names(json["created_by"]),
            Writers = Crew("Writer", "Screenplay", "Story", "Novel"),
            Cast = (json["credits"]?["cast"] as JArray ?? []).OfType<JObject>()
                .Where(p => Text(p, "name") is not null)
                .Take(MaxCast)
                .Select(p => new TitlePersonDto(Text(p, "name")!, Text(p, "character"), TmdbImage(Text(p, "profile_path"), "w185")))
                .ToList(),
            Studios = Names(json["production_companies"]),
            Networks = Names(json["networks"]),
            Collection = Text(json["belongs_to_collection"], "name"),
            Status = Text(json, "status"),
            SeasonCount = Number(json["number_of_seasons"]),
            EpisodeCount = Number(json["number_of_episodes"]),
            PosterUrl = TmdbImage(Text(json, "poster_path"), "w500"),
            BackdropUrl = TmdbImage(Text(json, "backdrop_path"), "w1280"),
            TrailerUrl = TmdbTrailer(json["videos"]?["results"] as JArray),
            TmdbId = Text(json, "id"),
            ImdbId = Text(json, "imdb_id") ?? Text(json["external_ids"], "imdb_id"),
            FromTmdb = true
        };
    }

    /// <summary>
    /// The provider knows the file and describes it in the viewers' language, so it comes first and TMDB fills the gaps.
    /// Only the title (without the provider's tags) and the cast (with roles and photos) are better at TMDB.
    /// </summary>
    public static TitleDetailsDto Merge(TitleDetailsDto? provider, TitleDetailsDto? tmdb)
    {
        if (provider is null) return tmdb ?? new TitleDetailsDto();
        if (tmdb is null) return provider;
        static IReadOnlyList<T> First<T>(IReadOnlyList<T> a, IReadOnlyList<T> b) => a.Count > 0 ? a : b;
        return provider with
        {
            Title = tmdb.Title ?? provider.Title,
            OriginalTitle = tmdb.OriginalTitle ?? provider.OriginalTitle,
            Tagline = provider.Tagline ?? tmdb.Tagline,
            Plot = provider.Plot ?? tmdb.Plot,
            Genres = First(provider.Genres, tmdb.Genres),
            Year = provider.Year ?? tmdb.Year,
            ReleaseDate = provider.ReleaseDate ?? tmdb.ReleaseDate,
            LastAirDate = tmdb.LastAirDate,
            NextAirDate = tmdb.NextAirDate,
            Rating = provider.Rating ?? tmdb.Rating,
            // Votes belong to the rating they were counted for
            RatingVotes = provider.Rating is null ? tmdb.RatingVotes : provider.RatingVotes,
            AgeRating = provider.AgeRating ?? tmdb.AgeRating,
            RuntimeMinutes = provider.RuntimeMinutes ?? tmdb.RuntimeMinutes,
            Countries = First(provider.Countries, tmdb.Countries),
            Languages = First(provider.Languages, tmdb.Languages),
            Directors = First(provider.Directors, tmdb.Directors),
            Creators = tmdb.Creators,
            Writers = First(provider.Writers, tmdb.Writers),
            Cast = First(tmdb.Cast, provider.Cast),
            Studios = tmdb.Studios,
            Networks = tmdb.Networks,
            Collection = tmdb.Collection,
            Status = tmdb.Status ?? provider.Status,
            SeasonCount = provider.SeasonCount ?? tmdb.SeasonCount,
            EpisodeCount = provider.EpisodeCount ?? tmdb.EpisodeCount,
            PosterUrl = provider.PosterUrl ?? tmdb.PosterUrl,
            BackdropUrl = provider.BackdropUrl ?? tmdb.BackdropUrl,
            TrailerUrl = provider.TrailerUrl ?? tmdb.TrailerUrl,
            TmdbId = tmdb.TmdbId ?? provider.TmdbId,
            ImdbId = provider.ImdbId ?? tmdb.ImdbId,
            FromTmdb = true
        };
    }

    /// <summary>For example "1080p · 1920×800 · H.264"; null when the panel has not probed the file.</summary>
    public static string? DescribeVideo(JToken? video)
    {
        if (video is not JObject) return null;
        var width = Number(video["width"]) ?? 0;
        var height = Number(video["height"]) ?? 0;
        var quality = (width, height) switch
        {
            (0, 0) => null,
            _ when width >= 3400 || height >= 2000 => "4K",
            _ when width >= 1800 || height >= 1000 => "1080p",
            _ when width >= 1200 || height >= 700 => "720p",
            _ => $"{height}p"
        };
        var codec = Text(video, "codec_name")?.ToLowerInvariant() switch
        {
            null => null,
            "h264" => "H.264",
            "hevc" or "h265" => "HEVC",
            "mpeg2video" => "MPEG-2",
            var other => other.ToUpperInvariant()
        };
        var hdr = Text(video, "color_transfer") switch { "smpte2084" => "HDR10", "arib-std-b67" => "HLG", _ => null };
        return Join(quality, width > 0 && height > 0 ? $"{width}×{height}" : null, codec, hdr);
    }

    /// <summary>For example "AC-3 · 5.1 · ENG".</summary>
    public static string? DescribeAudio(JToken? audio)
    {
        if (audio is not JObject) return null;
        var codec = Text(audio, "codec_name")?.ToLowerInvariant() switch
        {
            null => null,
            "ac3" => "AC-3",
            "eac3" => "E-AC-3",
            var other => other.ToUpperInvariant()
        };
        var channels = Number(audio["channels"]) switch { null => null, 1 => "Mono", 2 => "Stereo", 6 => "5.1", 8 => "7.1", var n => $"{n} channels" };
        var language = Text(audio["tags"], "language", "LANGUAGE");
        return Join(codec, channels, language is null or "und" ? null : language.ToUpperInvariant());
    }

    public static double? Rating(string? raw) =>
        double.TryParse(raw?.Replace(',', '.'), NumberStyles.Float, CultureInfo.InvariantCulture, out var value) && value is > 0 and <= 10
            ? Math.Round(value, 1)
            : null;

    private static bool IsPlaceholder(string? text) =>
        text?.Trim().ToLowerInvariant() is null or "" or "null" or "n/a" or "0" or "0000-00-00" or "none" or "false";

    /// <summary>First usable text among the given fields. Panels write "null", "N/A" or "0" for "unknown".</summary>
    public static string? Text(JToken? parent, params string[] names)
    {
        if (parent is not JObject obj) return null;
        foreach (var name in names)
        {
            if (obj[name] is not JValue { Value: not null } value) continue;
            var text = value.Type is JTokenType.Float
                ? value.Value<double>().ToString(CultureInfo.InvariantCulture)
                : HttpUtility.HtmlDecode(value.ToString()).Trim();
            if (!IsPlaceholder(text)) return text;
        }
        return null;
    }

    public static string? WebUrl(string? raw) =>
        Uri.TryCreate(raw?.Trim(), UriKind.Absolute, out var uri) && uri.Scheme is "http" or "https" ? uri.AbsoluteUri : null;

    private static string? Url(JToken? parent, params string[] names) =>
        names.Select(name => WebUrl(Text(parent, name))).FirstOrDefault(url => url is not null);

    private static string? TmdbImage(string? path, string size) => path is null ? null : $"https://image.tmdb.org/t/p/{size}{path}";

    private static string? Join(params string?[] parts)
    {
        var text = string.Join(" · ", parts.Where(p => !string.IsNullOrEmpty(p)));
        return text.Length == 0 ? null : text;
    }

    private static int? Number(JToken? token) =>
        double.TryParse((token as JValue)?.ToString(CultureInfo.InvariantCulture), NumberStyles.Float, CultureInfo.InvariantCulture, out var value)
            && value is >= 1 and < int.MaxValue ? (int)value : null;

    private static string? DigitsOnly(string? raw) => raw is not null && raw.All(char.IsAsciiDigit) ? raw : null;

    private static string? YearOf(string? raw) => raw is not null && YearRegex().Match(raw) is { Success: true } match ? match.Value : null;

    private static string? UnixDate(string? raw) =>
        long.TryParse(raw, NumberStyles.None, CultureInfo.InvariantCulture, out var seconds) && seconds is > 0 and < 253402300800
            ? DateTimeOffset.FromUnixTimeSeconds(seconds).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)
            : null;

    /// <summary>A list written as text ("Drama, Crime"), as an array of names, or as an array of objects with a name.</summary>
    private static IReadOnlyList<string> Names(JToken? token, params char[] separators)
    {
        var raw = token switch
        {
            JArray array => array.Select(x => x is JObject ? Text(x, "name") : (x as JValue)?.ToString()),
            // The whole text first: "N/A" must not become the names "N" and "A"
            JValue { Value: not null } value when HttpUtility.HtmlDecode(value.ToString()) is var text && !IsPlaceholder(text) => text.Split(separators),
            _ => []
        };
        return raw.Select(x => x?.Trim())
            .Where(x => !IsPlaceholder(x))
            .OfType<string>()
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    private static IReadOnlyList<TitlePersonDto> People(params JToken?[] lists) =>
        lists.Select(list => Names(list, ',', '|')).FirstOrDefault(names => names.Count > 0)?
            .Take(MaxCast).Select(name => new TitlePersonDto(name)).ToList() ?? [];

    private static int? RuntimeMinutes(JObject? info, bool isSeries)
    {
        if (info is null) return null;
        if (isSeries) return Minutes(Text(info, "episode_run_time"));
        return Number(info["duration_secs"]) is >= 60 and var seconds
            ? (int)Math.Round(seconds / 60.0)
            : Minutes(Text(info, "duration")) ?? Minutes(Text(info, "runtime", "episode_run_time"));
    }

    /// <summary>Minutes from "105", "105 min" or "01:45:00".</summary>
    private static int? Minutes(string? raw)
    {
        if (raw is null) return null;
        var parts = raw.Split(':');
        if (parts.Length >= 2)
        {
            if (!parts.All(p => int.TryParse(p, NumberStyles.None, CultureInfo.InvariantCulture, out _))) return null;
            var numbers = parts.Select(int.Parse).ToArray();
            var minutes = parts.Length == 2 ? numbers[0] : (numbers[0] * 60) + numbers[1];
            return minutes > 0 ? minutes : null;
        }
        return int.TryParse(LeadingNumberRegex().Match(raw).Value, NumberStyles.None, CultureInfo.InvariantCulture, out var value) && value > 0 ? value : null;
    }

    private static string? Trailer(string? raw)
    {
        if (raw is null) return null;
        var id = YoutubeIdRegex().Match(raw);
        return id.Success ? $"https://www.youtube.com/watch?v={id.Groups[1].Value}" : WebUrl(raw);
    }

    private static string? TmdbTrailer(JArray? videos) =>
        videos?.OfType<JObject>()
            .Where(v => Text(v, "site") == "YouTube" && Text(v, "type") is "Trailer" or "Teaser")
            .OrderByDescending(v => Text(v, "type") == "Trailer")
            .ThenByDescending(v => v["official"]?.Value<bool?>() == true)
            .Select(v => Trailer(Text(v, "key")))
            .FirstOrDefault(url => url is not null);

    private static string? MovieAgeRating(JObject json, string? region) =>
        ByRegion(json["release_dates"]?["results"] as JArray, region,
            country => (country["release_dates"] as JArray)?.Select(d => Text(d, "certification")).FirstOrDefault(c => c is not null));

    private static string? SeriesAgeRating(JObject json, string? region) =>
        ByRegion(json["content_ratings"]?["results"] as JArray, region, country => Text(country, "rating"));

    private static string? ByRegion(JArray? countries, string? region, Func<JObject, string?> read)
    {
        foreach (var code in new[] { region, "US", "GB" })
        {
            var country = countries?.OfType<JObject>().FirstOrDefault(c => string.Equals(Text(c, "iso_3166_1"), code?.Trim(), StringComparison.OrdinalIgnoreCase));
            if (country is not null && read(country) is { } rating) return rating;
        }
        return null;
    }

    private static (int? Seasons, int? Episodes) CountEpisodes(JToken? episodes)
    {
        var groups = episodes switch
        {
            JObject bySeason => bySeason.Properties().Select(p => p.Value as JArray).ToList(),
            JArray list when list.Any(x => x is JArray) => list.Select(x => x as JArray).ToList(),
            JArray flat => flat.GroupBy(x => Text(x, "season") ?? "1").Select(g => (JArray?)new JArray(g)).ToList(),
            _ => []
        };
        var filled = groups.Where(g => g is { Count: > 0 }).ToList();
        return filled.Count == 0 ? (null, null) : (filled.Count, filled.Sum(g => g!.Count));
    }

    [GeneratedRegex(@"\b(?:18|19|20)\d{2}\b")]
    private static partial Regex YearRegex();

    [GeneratedRegex(@"^\d{1,4}")]
    private static partial Regex LeadingNumberRegex();

    [GeneratedRegex(@"(?:^|v=|youtu\.be/|embed/|shorts/)([A-Za-z0-9_-]{11})(?=$|[?&#/])")]
    private static partial Regex YoutubeIdRegex();
}
