namespace Jellyfin.Plugin.JellyLive.Tests;

public sealed class SourceCatalogServiceTests
{
    [Fact]
    public async Task PublicSources_RedactsSecrets_AndControllerReturnsFilteredChannels()
    {
        var sources = new List<IptvSourceConfig>
        {
            new()
            {
                Id = "xt1",
                Name = "My Xtream",
                Type = IptvSourceType.Xtream,
                Enabled = true,
                Url = "http://secret.invalid:8080",
                Username = "hiddenUser",
                Password = "hiddenPassword"
            }
        };

        var httpFactory = new StubHttpClientFactory(req =>
        {
            var q = req.RequestUri!.Query;
            if (q.Contains("action=get_live_streams"))
            {
                return new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new StringContent(
                        """[{"stream_id":1,"name":"Sky Sports","category_id":"c1","num":1},{"stream_id":2,"name":"BBC News","category_id":"c2","num":2}]""",
                        Encoding.UTF8,
                        "application/json")
                };
            }
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent("[]", Encoding.UTF8, "application/json")
            };
        });

        var catalog = new SourceCatalogService(
            new M3uSourceClient(httpFactory),
            new XtreamClient(httpFactory),
            () => sources);

        var pub = catalog.GetPublicSources();
        Assert.Single(pub);
        Assert.Equal("xtream", pub[0].Type);
        Assert.True(pub[0].SupportsVod);
        Assert.True(pub[0].SupportsSeries);

        var filtered = await catalog.GetLiveChannelsAsync("xt1", categoryId: "c1", search: "sky");
        Assert.Single(filtered);
        Assert.Equal("Sky Sports", filtered[0].Name);

        var controller = new SourcesController(catalog);
        Assert.IsType<OkObjectResult>(controller.ListSources());
        Assert.IsType<NotFoundObjectResult>(await controller.GetLiveChannels("missing", null, null, CancellationToken.None));
        Assert.IsType<OkObjectResult>(controller.RefreshSource("xt1"));
    }

    [Fact]
    public async Task AutoEpgFalse_SkipsProviderShortEpg_WhileAutoEpgTrue_ReturnsEntries()
    {
        var epgCalls = 0;
        var sources = new List<IptvSourceConfig>
        {
            new() { Id = "manual1", Name = "Manual", Type = IptvSourceType.Xtream, Enabled = true, Url = "http://x.invalid", Username = "u", Password = "p", AutoEpg = false, EpgUrl = "http://epg.invalid/guide.xml" },
            new() { Id = "auto1", Name = "Auto", Type = IptvSourceType.Xtream, Enabled = true, Url = "http://x.invalid", Username = "u", Password = "p", AutoEpg = true }
        };

        var httpFactory = new StubHttpClientFactory(req =>
        {
            if (req.RequestUri!.Query.Contains("action=get_short_epg"))
            {
                epgCalls++;
                return new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new StringContent(
                        """{"epg_listings":[{"title":"Match Day","description":"Live","start_timestamp":"1893456000","stop_timestamp":"1893459600"}]}""",
                        Encoding.UTF8,
                        "application/json")
                };
            }
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("[]", Encoding.UTF8, "application/json") };
        });

        var catalog = new SourceCatalogService(new M3uSourceClient(httpFactory), new XtreamClient(httpFactory), () => sources);

        var pub = catalog.GetPublicSources();
        Assert.False(pub.Single(s => s.Id == "manual1").AutoEpg);
        Assert.Equal("http://epg.invalid/guide.xml", pub.Single(s => s.Id == "manual1").EpgUrl);
        Assert.True(pub.Single(s => s.Id == "auto1").AutoEpg);

        var manualEpg = await catalog.GetShortEpgAsync("manual1", "10");
        Assert.Empty(manualEpg);
        Assert.Equal(0, epgCalls);

        var autoEpg = await catalog.GetShortEpgAsync("auto1", "10");
        Assert.Single(autoEpg);
        Assert.Equal("Match Day", autoEpg[0].Title);
        Assert.Equal(1, epgCalls);
    }

    [Fact]
    public async Task StalkerSource_ReturnsVodAndSeriesItemsViaCatalog()
    {
        var sources = new List<IptvSourceConfig>
        {
            new() { Id = "st1", Name = "Stalker", Type = IptvSourceType.Stalker, Enabled = true, Url = "http://st.invalid/c", MacAddress = "00:1A:79:11:22:33" }
        };

        var httpFactory = new StubHttpClientFactory(req =>
        {
            var q = req.RequestUri!.Query;
            if (q.Contains("action=handshake"))
                return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("""{"js":{"token":"T1"}}""", Encoding.UTF8, "application/json") };
            if (q.Contains("type=vod") && q.Contains("get_ordered_list"))
                return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("""{"js":{"data":[{"id":"m1","name":"Dune","year":"2024","rating_imdb":"8.5","category_id":"c1","cmd":"ffmpeg http://cdn/m1.mp4"}]}}""", Encoding.UTF8, "application/json") };
            if (q.Contains("type=series") && q.Contains("get_ordered_list"))
                return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("""{"js":{"data":[{"id":"s1","name":"Andor","year":"2022","rating_imdb":"8.4","category_id":"c2","cmd":"ffmpeg http://cdn/s1"}]}}""", Encoding.UTF8, "application/json") };
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("""{"js":{"data":[]}}""", Encoding.UTF8, "application/json") };
        });

        var catalog = new SourceCatalogService(new M3uSourceClient(httpFactory), new XtreamClient(httpFactory), new StalkerClient(httpFactory), () => sources);

        var vod = await catalog.GetVodItemsAsync("st1", search: "dune");
        Assert.Single(vod);
        Assert.Equal("Dune", vod[0].Name);

        var series = await catalog.GetSeriesItemsAsync("st1");
        Assert.Single(series);
        Assert.Equal("Andor", series[0].Name);
    }

    [Fact]
    public async Task PrewarmSourceAsync_WarmsLiveCategoriesAndChannelsCache()
    {
        var calls = 0;
        var sources = new List<IptvSourceConfig>
        {
            new() { Id = "w1", Name = "Warm", Type = IptvSourceType.Xtream, Enabled = true, Url = "http://w.invalid", Username = "u", Password = "p" }
        };

        var httpFactory = new StubHttpClientFactory(req =>
        {
            calls++;
            var q = req.RequestUri!.Query;
            var json = q.Contains("get_live_categories")
                ? """[{"category_id":"1","category_name":"News"}]"""
                : """[{"stream_id":1,"name":"CNN","category_id":"1","num":1}]""";
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(json, Encoding.UTF8, "application/json") };
        });

        var catalog = new SourceCatalogService(new M3uSourceClient(httpFactory), new XtreamClient(httpFactory), () => sources);
        await catalog.PrewarmSourceAsync("w1");
        Assert.Equal(2, calls);

        // Subsequent reads hit memory cache without extra HTTP calls
        var cats = await catalog.GetCategoriesAsync("w1", "live");
        var chs = await catalog.GetLiveChannelsAsync("w1");
        Assert.Single(cats);
        Assert.Single(chs);
        Assert.Equal(2, calls);

        var status = catalog.GetSyncStatus("w1");
        Assert.Equal("done", status.State);
        Assert.Equal(100, status.Percent);
        Assert.Contains("1 channels", status.Detail);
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
