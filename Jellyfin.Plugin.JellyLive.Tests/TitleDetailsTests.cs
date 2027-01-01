namespace Jellyfin.Plugin.JellyLive.Tests;

public sealed class TitleDetailsTests
{
    private const string TmdbMovie = """
        {"id":42,"title":"Real Title","original_title":"Titre","tagline":"A line","overview":"English plot","genres":[{"name":"Thriller"}],
         "release_date":"2021-09-15","vote_average":7.84,"vote_count":900,"runtime":155,"status":"Released","imdb_id":"tt123",
         "poster_path":"/p.jpg","backdrop_path":"/b.jpg","production_countries":[{"iso_3166_1":"FR","name":"France"}],
         "spoken_languages":[{"english_name":"French"}],"production_companies":[{"name":"Studio"}],"belongs_to_collection":{"name":"The Set"},
         "credits":{"cast":[{"name":"Ann","character":"Hero","profile_path":"/a.jpg"},{"name":"Bob","character":"","profile_path":null}],
                    "crew":[{"name":"Dee","job":"Director"},{"name":"Wim","job":"Screenplay"},{"name":"Cam","job":"Camera"}]},
         "videos":{"results":[{"site":"YouTube","type":"Teaser","key":"teaserteas1"},{"site":"YouTube","type":"Trailer","key":"trailertra1"}]},
         "release_dates":{"results":[{"iso_3166_1":"US","release_dates":[{"certification":""},{"certification":"PG-13"}]}]}}
        """;

    [Fact]
    public void XtreamMovie_ReadsAllFields_AndIgnoresPlaceholders()
    {
        var d = TitleDetails.FromXtream(JObject.Parse("""
            {"info":{"name":"EN - Real Title","o_name":"Titre","plot":"Tom &amp; Jerry","cast":"Ann, Bob ,Ann","director":"Dee","genre":"Drama / Crime",
              "releasedate":"2021-09-15","rating":"7.8","age":"","mpaa_rating":"PG","country":"France, USA","duration_secs":9300,"duration":"02:35:00",
              "youtube_trailer":"https://youtu.be/trailertra1?t=3","tmdb_id":"42","backdrop_path":["http://img.invalid/b.jpg"],"movie_image":"javascript:x",
              "video":{"codec_name":"hevc","width":3840,"height":1600,"color_transfer":"smpte2084"},
              "audio":{"codec_name":"eac3","channels":6,"tags":{"language":"eng"}},"bitrate":15000,"status":"N/A"},
             "movie_data":{"name":"x","added":"1631664000","container_extension":"mkv"}}
            """), isSeries: false)!;

        Assert.Equal("Tom & Jerry", d.Plot);
        Assert.Equal(["Ann", "Bob"], d.Cast.Select(p => p.Name));
        Assert.Equal(["Drama", "Crime"], d.Genres);
        Assert.Equal(["France", "USA"], d.Countries);
        Assert.Equal(("2021", 7.8, "PG", 155), (d.Year, d.Rating, d.AgeRating, d.RuntimeMinutes));
        Assert.Equal("https://www.youtube.com/watch?v=trailertra1", d.TrailerUrl);
        Assert.Equal("4K · 3840×1600 · HEVC · HDR10", d.Video);
        Assert.Equal("E-AC-3 · 5.1 · ENG", d.Audio);
        Assert.Equal(("42", "mkv", "2021-09-15", 15000), (d.TmdbId, d.Container, d.Added, d.BitrateKbps));
        Assert.Null(d.PosterUrl);
        Assert.Null(d.Status);
    }

    [Theory]
    [InlineData("""{"info":[],"episodes":[]}""")]
    [InlineData("""{"info":{"rating":{},"cast":[],"genre":null,"video":[],"audio":"","backdrop_path":[],"duration":"N/A","bitrate":"x"},"episodes":null}""")]
    public void UnusualAnswers_DoNotFail(string json)
    {
        var d = TitleDetails.Merge(TitleDetails.FromXtream(JObject.Parse(json), isSeries: true), null);
        Assert.Null(d.Plot);
        Assert.Empty(d.Cast);
        Assert.Null(d.EpisodeCount);
    }

    [Fact]
    public void Merge_KeepsProviderText_AndFillsGapsFromTmdb()
    {
        var provider = new TitleDetailsDto { Title = "FR - Real Title [4K]", Plot = "Texte", Video = "4K", Cast = [new("Ann")], Rating = 6.1 };
        var d = TitleDetails.Merge(provider, TitleDetails.FromTmdb(JObject.Parse(TmdbMovie), isSeries: false, "DE"));

        Assert.Equal(("Real Title", "Texte", "4K", 6.1), (d.Title, d.Plot, d.Video, d.Rating));
        Assert.Null(d.RatingVotes); // TMDB's votes do not belong to the provider's rating
        Assert.Equal(new TitlePersonDto("Ann", "Hero", "https://image.tmdb.org/t/p/w185/a.jpg"), d.Cast[0]);
        Assert.Equal(["Dee"], d.Directors);
        Assert.Equal(["Wim"], d.Writers);
        Assert.Equal(("PG-13", "The Set", "tt123"), (d.AgeRating, d.Collection, d.ImdbId));
        Assert.Equal("https://www.youtube.com/watch?v=trailertra1", d.TrailerUrl);
        Assert.True(d.FromTmdb);
    }

    [Fact]
    public async Task Tmdb_UsesTheProvidersId_ElseSearches_AndRejectsAnotherYear()
    {
        var calls = new List<string>();
        var svc = new TmdbMetadataService(
            new StubFactory(req =>
            {
                calls.Add(req.RequestUri!.AbsolutePath);
                return req.RequestUri.AbsolutePath switch
                {
                    "/3/movie/42" => Json(TmdbMovie),
                    "/3/search/movie" => Json("""{"results":[{"id":42,"title":"Real Title","overview":"x","release_date":"2021-09-15"}]}"""),
                    _ => new HttpResponseMessage(HttpStatusCode.NotFound)
                };
            }),
            () => (true, "demo-key", "US"));

        Assert.Equal("42", (await svc.GetDetailsAsync("Real Title", "vod", null, "42"))?.TmdbId);
        Assert.Equal(["/3/movie/42"], calls);
        Assert.Equal("42", (await svc.GetDetailsAsync("Real Title", "vod", "2021", "999"))?.TmdbId); // unknown id: search instead
        Assert.Null(await svc.GetDetailsAsync("Real Title", "vod", "1984", null));
        Assert.Null(await new TmdbMetadataService(new StubFactory(_ => throw new InvalidOperationException()), () => (false, "", "US")).GetDetailsAsync("Real Title", "vod", null, "42"));
    }

    [Fact]
    public async Task Stalker_FindsTheTitleByNameAndTakesTheSameId()
    {
        var client = new StalkerClient(new StubFactory(req =>
        {
            var q = req.RequestUri!.Query;
            if (q.Contains("handshake")) return Json("""{"js":{"token":"t"}}""");
            return q.Contains("get_ordered_list") && q.Contains("search=Real%20Title")
                ? Json("""{"js":{"data":[{"id":"7","name":"Real Title 2"},{"id":"8","name":"Real Title","o_name":"Titre","director":"Dee","actors":"Ann, Bob","genres_str":"Drama, Crime","year":"2021-09-15","time":"155","rating_imdb":"7.8","age":"12+","country":"France","hd":"1","added":"2022-01-02 10:00:00","screenshot_uri":"http://img.invalid/p.jpg"}]}}""")
                : Json("""{"js":{}}""");
        }));
        var source = new IptvSourceConfig { Id = "s", Type = IptvSourceType.Stalker, Url = "http://portal.invalid/portal.php", MacAddress = "00:1A:79:00:00:01" };

        var d = await client.GetTitleDetailsAsync(source, "vod", "8", "Real Title");
        Assert.NotNull(d);
        Assert.Equal(("Titre", "2021", 155, "12+", "HD", "2022-01-02"), (d!.OriginalTitle, d.Year, d.RuntimeMinutes, d.AgeRating, d.Video, d.Added));
        Assert.Equal(2, d.Cast.Count);
        Assert.Null(await client.GetTitleDetailsAsync(source, "vod", "9", "Real Title"));
    }

    private static HttpResponseMessage Json(string json) => new(HttpStatusCode.OK) { Content = new StringContent(json, Encoding.UTF8, "application/json") };

    private sealed class StubFactory(Func<HttpRequestMessage, HttpResponseMessage> answer) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(new Handler(answer));

        private sealed class Handler(Func<HttpRequestMessage, HttpResponseMessage> answer) : HttpMessageHandler
        {
            protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
            {
                var response = answer(request);
                response.RequestMessage = request;
                return Task.FromResult(response);
            }
        }
    }

    [Fact]
    public void PlaceholderLists_StayEmpty()
    {
        var details = TitleDetails.FromXtream(JObject.Parse("""{"info":{"country":"N/A","genre":"n/a","director":"null","cast":"N/A"}}"""), isSeries: false);
        Assert.NotNull(details);
        Assert.Empty(details.Countries);
        Assert.Empty(details.Genres);
        Assert.Empty(details.Directors);
        Assert.Empty(details.Cast);
    }
}
