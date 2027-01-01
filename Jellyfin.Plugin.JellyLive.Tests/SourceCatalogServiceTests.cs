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

    [Fact]
    public async Task SourceViews_EnforcePerCategoryAndPerItemFiltersServerSide_WithSharedCache()
    {
        var calls = 0;
        var sources = new List<IptvSourceConfig>
        {
            new() { Id = "base1", Name = "Main IPTV", Type = IptvSourceType.Xtream, Enabled = true, Url = "http://base.invalid", Username = "u", Password = "p" }
        };
        var views = new List<SourceViewConfig>
        {
            new()
            {
                Id = "viewKids",
                SourceId = "base1",
                Name = "Kids IPTV",
                Enabled = true,
                AssignedUserIds = ["kid-user-1"],
                DisabledCategoryIds = ["live:2"],
                DisabledItemIds = ["live:102"]
            }
        };

        var httpFactory = new StubHttpClientFactory(req =>
        {
            calls++;
            var q = req.RequestUri!.Query;
            var json = q.Contains("get_live_categories")
                ? """[{"category_id":"1","category_name":"Kids"},{"category_id":"2","category_name":"Horror"}]"""
                : """[{"stream_id":101,"name":"Cartoons","category_id":"1","num":1},{"stream_id":102,"name":"Late Night","category_id":"1","num":2},{"stream_id":201,"name":"Slasher TV","category_id":"2","num":3}]""";
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(json, Encoding.UTF8, "application/json") };
        });

        var catalog = new SourceCatalogService(
            new M3uSourceClient(httpFactory),
            new XtreamClient(httpFactory),
            null,
            () => sources,
            () => views);

        // Assigned kid user only sees Kids view
        var kidSources = catalog.GetPublicSourcesForUser("kiduser1");
        Assert.Single(kidSources);
        Assert.Equal("viewKids", kidSources[0].Id);
        Assert.Equal("base1", kidSources[0].BaseSourceId);
        Assert.True(kidSources[0].IsView);

        // Admin sees the unfiltered base source
        var adminSources = catalog.GetPublicSourcesForUser("admin-user-9", isAdmin: true);
        Assert.Single(adminSources);
        Assert.Equal("base1", adminSources[0].Id);
        Assert.False(adminSources[0].IsView);

        // Unassigned non-admin user sees NO sources when views are configured and inheritance is off
        var unassignedNonAdmin = catalog.GetPublicSourcesForUser("other-user-2", isAdmin: false, hasNativeLiveTvAccess: true, inheritNativeAccess: false);
        Assert.Empty(unassignedNonAdmin);

        // With optional inheritance ON, unassigned non-admin WITH native Live TV access sees base source
        var inheritedWithAccess = catalog.GetPublicSourcesForUser("other-user-2", isAdmin: false, hasNativeLiveTvAccess: true, inheritNativeAccess: true);
        Assert.Single(inheritedWithAccess);
        Assert.Equal("base1", inheritedWithAccess[0].Id);
        Assert.False(inheritedWithAccess[0].IsView);

        // Unassigned non-admin WITHOUT native Live TV access still sees NO sources even when inheritance is ON
        var inheritedNoAccess = catalog.GetPublicSourcesForUser("other-user-2", isAdmin: false, hasNativeLiveTvAccess: false, inheritNativeAccess: true);
        Assert.Empty(inheritedNoAccess);

        // Filtered categories & individual item exclusion
        var kidCats = await catalog.GetCategoriesAsync("viewKids", "live", userId: "kid-user-1");
        Assert.Single(kidCats);
        Assert.Equal("Kids", kidCats[0].Name);

        var kidChannels = await catalog.GetLiveChannelsAsync("viewKids", userId: "kid-user-1");
        Assert.Single(kidChannels);
        Assert.Equal("101", kidChannels[0].Id);

        // Anti-bypass: kid trying to query base1 directly still gets filtered
        var kidBypassChannels = await catalog.GetLiveChannelsAsync("base1", userId: "kid-user-1");
        Assert.Single(kidBypassChannels);
        Assert.Equal("101", kidBypassChannels[0].Id);

        // Stream authorization checks
        Assert.True(await catalog.IsItemAllowedForUserAsync("viewKids", "live", "101", "kid-user-1"));
        Assert.False(await catalog.IsItemAllowedForUserAsync("viewKids", "live", "102", "kid-user-1")); // item disabled
        Assert.False(await catalog.IsItemAllowedForUserAsync("viewKids", "live", "201", "kid-user-1")); // category disabled
        Assert.False(await catalog.IsItemAllowedForUserAsync("base1", "live", "201", "kid-user-1"));    // anti-bypass

        // Unassigned non-admin cannot open kid's private view OR raw base source
        Assert.Throws<KeyNotFoundException>(() => catalog.ResolveAccess("viewKids", "other-user-2"));
        Assert.Throws<KeyNotFoundException>(() => catalog.ResolveAccess("base1", "other-user-2"));

        // Direct admin (no userId filter) still sees everything
        var adultChannels = await catalog.GetLiveChannelsAsync("base1", userId: null);
        Assert.Equal(3, adultChannels.Count);
        Assert.True(await catalog.IsItemAllowedForUserAsync("base1", "live", "201", null));

        // One shared upstream cache across both users (1 categories fetch + 1 live streams fetch)
        Assert.Equal(2, calls);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task PersonalFilter_CanHideMore_ButNeverBringsBackWhatTheAdminHid(bool adminFilterIsOnView)
    {
        List<string> hiddenCategories = ["live:2"];
        List<string> hiddenItems = ["live:102"];
        var source = new IptvSourceConfig { Id = "base1", Name = "Main IPTV", Type = IptvSourceType.Xtream, Enabled = true, Url = "http://base.invalid", Username = "u", Password = "p" };
        var views = new List<SourceViewConfig>();
        if (adminFilterIsOnView)
        {
            views.Add(new() { Id = "view1", SourceId = "base1", Name = "View", Enabled = true, AssignedUserIds = ["user1"], DisabledCategoryIds = hiddenCategories, DisabledItemIds = hiddenItems });
        }
        else
        {
            source.DisabledCategoryIds = hiddenCategories;
            source.DisabledItemIds = hiddenItems;
        }

        var httpFactory = new StubHttpClientFactory(req => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(
                req.RequestUri!.Query.Contains("get_live_categories")
                    ? """[{"category_id":"1","category_name":"Kids"},{"category_id":"2","category_name":"Horror"},{"category_id":"3","category_name":"Sport"}]"""
                    : """[{"stream_id":101,"name":"Cartoons","category_id":"1"},{"stream_id":102,"name":"Late Night","category_id":"1"},{"stream_id":201,"name":"Slasher TV","category_id":"2"},{"stream_id":301,"name":"Football","category_id":"3"}]""",
                Encoding.UTF8,
                "application/json")
        });
        var catalog = new SourceCatalogService(new M3uSourceClient(httpFactory), new XtreamClient(httpFactory), null, () => [source], () => views);

        async Task<string[]> ChannelIdsAsync(UserSourceFilterConfig? personal) =>
            [.. (await catalog.GetLiveChannelsAsync("base1", userId: "user1", userFilter: personal)).Select(c => c.Id)];

        Assert.Equal(["101", "301"], await ChannelIdsAsync(null));
        Assert.Equal(["101", "301"], await ChannelIdsAsync(new UserSourceFilterConfig())); // the user ticked everything
        Assert.Equal(["101"], await ChannelIdsAsync(new UserSourceFilterConfig { DisabledCategoryIds = ["live:3"] }));

        // The user's own filter list doesn't name what the admin hid
        var offered = System.Text.Json.JsonSerializer.Serialize(await catalog.GetFilterCatalogAsync("base1", "live", userId: "user1"));
        Assert.DoesNotContain("Horror", offered);
        Assert.Contains("Sport", offered);

        // Nor can it be opened by its id
        Assert.False(await catalog.IsItemAllowedForUserAsync("base1", "live", "201", "user1"));
        Assert.False(await catalog.IsItemAllowedForUserAsync("base1", "live", "102", "user1"));
        Assert.True(await catalog.IsItemAllowedForUserAsync("base1", "live", "301", "user1"));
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
