namespace Jellyfin.Plugin.JellyLive.Tests;

public sealed class TmdbMetadataServiceTests
{
    [Theory]
    [InlineData("EN - The Last Czars [MULTI-SUB] (2019)", "The Last Czars")]
    [InlineData("BG - Arrival (2016) 4K UHD", "Arrival")]
    [InlineData("AR| Dune HD", "Dune")]
    [InlineData("EN - Dune: Part Two - 2024 [4K]", "Dune: Part Two")]
    [InlineData("EN - Batman: Assault on Arkham - 2014", "Batman: Assault on Arkham")]
    [InlineData("EN - Barbie Fairytopia: Mermaidia - 2006", "Barbie Fairytopia: Mermaidia")]
    [InlineData("|EN| Oppenheimer (2023) 1080p WEB-DL x265", "Oppenheimer")]
    [InlineData("Dune.Part.Two.2024.2160p.BluRay.REMUX.HEVC", "Dune Part Two")]
    [InlineData("FR - Dune : TroisiÃ¨me partie - 2026 [HDCAM] [VOSTFR]", "Dune: TroisiÃ¨me partie")]
    [InlineData("NF - Breaking_Bad_S01E02_1080p", "Breaking Bad")]
    [InlineData("EN - 1917 - 2019 [4K]", "1917")]
    public void CleanTitle_StripsPrefixesTagsAndQuality(string input, string expected)
    {
        Assert.Equal(expected, TmdbMetadataService.CleanTitle(input));
    }

    [Theory]
    [InlineData("EN - Dune: Part Two - 2024 [4K]", null, "2024")]
    [InlineData("Arrival (2016)", null, "2016")]
    [InlineData("Dune.Part.Two.2024.1080p", null, "2024")]
    [InlineData("Arrival", "2016-11-11", "2016")]
    [InlineData("1917", null, null)]
    public void ExtractYear_HandlesMultipleProviderFormats(string rawTitle, string? explicitYear, string? expected)
    {
        Assert.Equal(expected, TmdbMetadataService.ExtractYear(rawTitle, explicitYear));
    }

    [Fact]
    public async Task LookupAsync_FallsBackToCandidateAndPrefersResultWithOverview()
    {
        var queries = new List<string>();
        var svc = new TmdbMetadataService(
            new StubHttpClientFactory(req =>
            {
                var q = Uri.UnescapeDataString(req.RequestUri!.Query);
                queries.Add(q);
                var json = q.Contains("query=Category: Real Movie")
                    ? """{"results":[]}"""
                    : """{"results":[{"id":1,"title":"Real Movie","overview":""},{"id":2,"title":"Real Movie","overview":"Plot here","vote_average":7.9}]}""";
                return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(json, Encoding.UTF8, "application/json") };
            }),
            () => (true, "demo-key", "US"));

        var res = await svc.LookupAsync("Category: Real Movie", "movie", null);
        Assert.NotNull(res);
        Assert.Equal(2, res!.TmdbId);
        Assert.Equal("Plot here", res.Overview);
        Assert.True(queries.Count >= 2);
    }

    [Fact]
    public async Task LookupAsync_ReturnsNullWhenDisabled()
    {
        var calls = 0;
        var svc = new TmdbMetadataService(
            new StubHttpClientFactory(_ => { calls++; return new HttpResponseMessage(HttpStatusCode.OK); }),
            () => (false, "key", "US"));

        var res = await svc.LookupAsync("Arrival", "movie", "2016");
        Assert.Null(res);
        Assert.Equal(0, calls);
    }

    [Fact]
    public async Task LookupAsync_FetchesCachesAndClearsMovieAndTvMetadata()
    {
        var calls = 0;
        var svc = new TmdbMetadataService(
            new StubHttpClientFactory(req =>
            {
                calls++;
                var path = req.RequestUri!.AbsolutePath;
                var json = path.Contains("/search/tv")
                    ? """{"results":[{"id":77,"name":"Andor","overview":"Rebellion begins","poster_path":"/p.jpg","backdrop_path":"/b.jpg","first_air_date":"2022-09-21","vote_average":8.4}]}"""
                    : """{"results":[{"id":329865,"title":"Arrival","overview":"First contact","poster_path":"/a.jpg","backdrop_path":"/ab.jpg","release_date":"2016-11-11","vote_average":7.62}]}""";
                return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(json, Encoding.UTF8, "application/json") };
            }),
            () => (true, "demo-key", "US"));

        var m1 = await svc.LookupAsync("BG - Arrival (2016)", "movie", "2016");
        var m2 = await svc.LookupAsync("BG - Arrival (2016)", "movie", "2016");
        Assert.NotNull(m1);
        Assert.Equal("Arrival", m1!.Title);
        Assert.Equal(7.6, m1.Rating);
        Assert.Equal("https://image.tmdb.org/t/p/w500/a.jpg", m1.PosterUrl);
        Assert.Equal(1, calls); // Cached!
        Assert.Equal(m1.TmdbId, m2!.TmdbId);

        var tv = await svc.LookupAsync("EN - Andor [MULTI-SUB]", "series", "2022");
        Assert.NotNull(tv);
        Assert.Equal("Andor", tv!.Title);
        Assert.Equal(2, svc.CachedCount);

        svc.ClearCache();
        Assert.Equal(0, svc.CachedCount);
    }

    [Fact]
    public async Task TestApiKeyAsync_ValidatesOkAndUnauthorized()
    {
        var okSvc = new TmdbMetadataService(new StubHttpClientFactory(_ => new HttpResponseMessage(HttpStatusCode.OK)));
        var (ok, okMsg) = await okSvc.TestApiKeyAsync("valid1234567890123456");
        Assert.True(ok);
        Assert.Contains("Valid", okMsg);

        var badSvc = new TmdbMetadataService(new StubHttpClientFactory(_ => new HttpResponseMessage(HttpStatusCode.Unauthorized)));
        var (bad, badMsg) = await badSvc.TestApiKeyAsync("badkey");
        Assert.False(bad);
        Assert.Contains("401", badMsg);
    }

    [Fact]
    public void DetectExistingApiKey_FindsKeyFromOtherPluginXml()
    {
        var dir = Path.Combine(Path.GetTempPath(), $"jl-tmdb-det-{Guid.NewGuid():N}");
        Directory.CreateDirectory(dir);
        try
        {
            File.WriteAllText(Path.Combine(dir, "OtherPlugin.xml"), "<PluginConfig><TmdbApiKey>abcdef1234567890abcdef</TmdbApiKey></PluginConfig>");
            var (found, source, key) = TmdbMetadataService.DetectExistingApiKey(dir);
            Assert.True(found);
            Assert.Equal("OtherPlugin", source);
            Assert.Equal("abcdef1234567890abcdef", key);
        }
        finally
        {
            Directory.Delete(dir, recursive: true);
        }
    }

    [Theory]
    [InlineData("Space Cats", true, null, 1)] // the only one
    [InlineData("S16E13 - Space Cats: The Long Nap", true, null, 1)]
    [InlineData("Space Cats Ep.03", true, null, 1)]
    [InlineData("Space Cats S3E25 - The Long Nap Episodio 85", true, null, 1)]
    [InlineData("Gatti Spaziali S3E25 - Il lungo sonno Episodio 85", true, null, 1)] // the title of another country
    [InlineData("Gatti Spaziali", true, null, 0)] // hardly known, and the guide doesn't say that it is a series
    [InlineData("SPACE-CATS!", true, "2027", 1)] // the year of an episode says nothing about the series
    [InlineData("Space", true, null, 0)] // only similar names
    [InlineData("Home", false, null, 0)] // two well-known films
    [InlineData("Home", false, "2009", 3)]
    [InlineData("Home", false, "1950", 0)]
    [InlineData("Arrival", false, null, 5)] // the other one is hardly known
    [InlineData("Obscure", false, null, 0)] // too few votes to be sure
    [InlineData("Der Pate", false, null, 8)] // the title of another country
    [InlineData("Der Pate", false, "1972", 8)]
    [InlineData("Der Pate", false, "1999", 0)]
    [InlineData("Der Patenonkel", false, null, 0)]
    [InlineData("  ", false, null, 0)]
    public async Task GetProgramDetailsAsync_OnlyTakesClearMatches(string name, bool isSeries, string? year, int expectedId)
    {
        var calls = 0;
        var svc = new TmdbMetadataService(
            new StubHttpClientFactory(req =>
            {
                calls++;
                var path = req.RequestUri!.AbsolutePath;
                var query = Uri.UnescapeDataString(req.RequestUri.Query);
                var json = path switch
                {
                    "/3/search/tv" => """{"results":[{"id":1,"name":"Space Cats","vote_count":40,"first_air_date":"2001-01-01"}]}""",
                    "/3/search/movie" when query.Contains("query=Home") => """{"results":[{"id":2,"title":"Home","vote_count":900,"release_date":"2015-03-01"},{"id":3,"title":"Home","vote_count":800,"release_date":"2009-06-01"}]}""",
                    "/3/search/movie" when query.Contains("query=Arrival") => """{"results":[{"id":4,"title":"Arrival","vote_count":3},{"id":5,"title":"Arrival","vote_count":18000}]}""",
                    "/3/search/movie" when query.Contains("query=Obscure") => """{"results":[{"id":6,"title":"Obscure","vote_count":2}]}""",
                    "/3/search/movie" => """{"results":[{"id":8,"title":"The Godfather","vote_count":20000,"release_date":"1972-03-14"}]}""",
                    _ => """{"id":$ID,"title":"x","translations":{"translations":[{"data":{"title":"Der Pate"}},{"data":{"name":"Gatti spaziali"}}]}}""".Replace("$ID", path.Split('/')[^1]),
                };
                return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(json, Encoding.UTF8, "application/json") };
            }),
            () => (true, "demo-key", "US"));

        var first = await svc.GetProgramDetailsAsync(name, isSeries, year);
        Assert.Equal(expectedId == 0 ? null : expectedId.ToString(), first?.TmdbId);

        var callsBefore = calls;
        await svc.GetProgramDetailsAsync(name, isSeries, year);
        Assert.Equal(callsBefore, calls);
    }

    private sealed class StubHttpClientFactory(Func<HttpRequestMessage, HttpResponseMessage> responder) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(new StubHandler(responder));
    }

    private sealed class StubHandler(Func<HttpRequestMessage, HttpResponseMessage> responder) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
            => Task.FromResult(responder(request));
    }
}
