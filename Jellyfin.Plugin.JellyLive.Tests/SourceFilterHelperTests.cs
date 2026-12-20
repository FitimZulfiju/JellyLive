namespace Jellyfin.Plugin.JellyLive.Tests;

public sealed class SourceFilterHelperTests
{
    [Fact]
    public void IsCategoryAllowed_RespectsIncludeExcludeAndExcludePriority()
    {
        Assert.True(SourceFilterHelper.IsCategoryAllowed("UK Sports", null, null));
        Assert.True(SourceFilterHelper.IsCategoryAllowed("UK Sports", "UK, US", null));
        Assert.False(SourceFilterHelper.IsCategoryAllowed("FR Cinema", "UK, US", null));
        Assert.False(SourceFilterHelper.IsCategoryAllowed("UK Adult", "UK, US", "Adult, XXX"));
        Assert.True(SourceFilterHelper.IsCategoryAllowed("DK News", "", "Adult, XXX"));
    }

    [Fact]
    public void IsChannelNameAllowed_HidesDummyAndSeparatorEntries()
    {
        Assert.True(SourceFilterHelper.IsChannelNameAllowed("Sky Sports Main", "###, ---, INFO:"));
        Assert.False(SourceFilterHelper.IsChannelNameAllowed("### SPORTS ###", "###, ---"));
        Assert.False(SourceFilterHelper.IsChannelNameAllowed("INFO: Server Status", "INFO:"));
        Assert.True(SourceFilterHelper.IsChannelNameAllowed("BBC One", ""));
    }

    [Fact]
    public async Task SourceCatalogService_AppliesCategoryAndChannelFilters()
    {
        var sources = new List<IptvSourceConfig>
        {
            new()
            {
                Id = "flt1",
                Name = "Filtered",
                Type = IptvSourceType.Xtream,
                Enabled = true,
                Url = "http://f.invalid",
                Username = "u",
                Password = "p",
                IncludeCategories = "UK, Sports",
                ExcludeCategories = "Adult",
                ExcludeChannelPatterns = "###"
            }
        };

        var httpFactory = new StubHttpClientFactory(req =>
        {
            var q = req.RequestUri!.Query;
            var json = q.Contains("get_live_categories")
                ? """[{"category_id":"1","category_name":"UK Entertainment"},{"category_id":"2","category_name":"FR News"},{"category_id":"3","category_name":"UK Adult"}]"""
                : """[{"stream_id":10,"name":"BBC One","category_id":"1","num":1},{"stream_id":11,"name":"### UK DIVIDER ###","category_id":"1","num":2},{"stream_id":12,"name":"TF1","category_id":"2","num":3},{"stream_id":13,"name":"Adult UK","category_id":"3","num":4}]""";
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(json, Encoding.UTF8, "application/json") };
        });

        var catalog = new SourceCatalogService(new M3uSourceClient(httpFactory), new XtreamClient(httpFactory), () => sources);

        var cats = await catalog.GetCategoriesAsync("flt1", "live");
        Assert.Single(cats);
        Assert.Equal("UK Entertainment", cats[0].Name);

        var channels = await catalog.GetLiveChannelsAsync("flt1");
        Assert.Single(channels);
        Assert.Equal("BBC One", channels[0].Name);
    }

    [Fact]
    public async Task SourceCatalogService_DisabledCategoryIds_HidesOnlyCheckedOutCategories_WhileRawReturnsAll()
    {
        var sources = new List<IptvSourceConfig>
        {
            new()
            {
                Id = "chk1",
                Name = "Checkboxes",
                Type = IptvSourceType.Xtream,
                Enabled = true,
                Url = "http://c.invalid",
                Username = "u",
                Password = "p",
                DisabledCategoryIds = ["live:2"]
            }
        };

        var httpFactory = new StubHttpClientFactory(req =>
        {
            var q = req.RequestUri!.Query;
            var json = q.Contains("get_live_categories")
                ? """[{"category_id":"1","category_name":"Sports"},{"category_id":"2","category_name":"Adult"},{"category_id":"3","category_name":"News"}]"""
                : """[{"stream_id":1,"name":"ESPN","category_id":"1"},{"stream_id":2,"name":"Hidden","category_id":"2"},{"stream_id":3,"name":"CNN","category_id":"3"}]""";
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(json, Encoding.UTF8, "application/json") };
        });

        var catalog = new SourceCatalogService(new M3uSourceClient(httpFactory), new XtreamClient(httpFactory), () => sources);

        var rawCats = await catalog.GetRawCategoriesAsync("chk1", "live");
        Assert.Equal(3, rawCats.Count);

        var filteredCats = await catalog.GetCategoriesAsync("chk1", "live");
        Assert.Equal(["Sports", "News"], filteredCats.Select(c => c.Name).ToArray());

        var channels = await catalog.GetLiveChannelsAsync("chk1");
        Assert.Equal(["ESPN", "CNN"], channels.Select(c => c.Name).ToArray());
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
