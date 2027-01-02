namespace Jellyfin.Plugin.JellyLive.Tests;

public sealed class MusicChannelsTests
{
    private const string Channels = """
        [{"stream_id":1,"name":"News One","category_id":"c1","num":1},
         {"stream_id":2,"name":"Radio News","category_id":"c1","num":2},
         {"stream_id":3,"name":"Station A","category_id":"c2","num":3},
         {"stream_id":4,"name":"Station B","category_id":"c2","num":4},
         {"stream_id":5,"name":"NBA: Utah Jazz","category_id":"c3","num":5}]
        """;

    private static SourceCatalogService CreateCatalog(IptvSourceConfig source)
    {
        var http = new StubHttpClientFactory(req =>
        {
            var q = req.RequestUri!.Query;
            var body = q.Contains("action=get_live_streams") ? Channels
                : q.Contains("action=get_live_categories") ? """[{"category_id":"c3","category_name":"Sports"},{"category_id":"c2","category_name":"Glazba"},{"category_id":"c1","category_name":"News"}]"""
                : "[]";
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(body, Encoding.UTF8, "application/json") };
        });
        return new SourceCatalogService(new M3uSourceClient(http), new XtreamClient(http), null, () => [source]);
    }

    private static IptvSourceConfig Source() => new()
    {
        Id = "xt", Name = "TV", Type = IptvSourceType.Xtream, Enabled = true, Url = "http://x.invalid", Username = "u", Password = "p"
    };

    private static async Task<string> IdsAsync(SourceCatalogService catalog, UserSourceFilterConfig? filter = null, string? category = null)
        => string.Join(',', (await catalog.GetMusicItemsAsync("xt", category, userFilter: filter)).Select(i => i.Id));

    [Theory]
    [InlineData("Radio Dukagjini", true)]
    [InlineData("MUZIKË", true)]
    [InlineData("Müzik TV", true)]
    [InlineData("DE | MUSIK", true)]
    [InlineData("Radiology", false)]
    [InlineData("NBA: Utah Jazz", false)]
    [InlineData("Sports", false)]
    [InlineData(null, false)]
    public void MusicIsFoundByItsName(string? name, bool isMusic) => Assert.Equal(isMusic, SourceCatalogService.IsMusicLabel(name));

    [Fact]
    public async Task ListsTheRadioAndMusicChannelsOfATvSource()
    {
        var catalog = CreateCatalog(Source());
        Assert.Equal("2,3,4", await IdsAsync(catalog));
        Assert.Equal("3,4", await IdsAsync(catalog, category: "c2"));

        var station = (await catalog.GetMusicItemsAsync("xt"))[1];
        Assert.Equal(("audio", "live", "Glazba"), (station.Kind, station.ContainerExtension, station.Genre));
        Assert.Null(station.StreamUrl); // it would contain the provider login

        // Categories in the order of the provider, also the ones that only have a radio channel in them
        Assert.Equal(["Glazba", "News"], (await catalog.GetRawCategoriesAsync("xt", "audio")).Select(c => c.Name));
    }

    [Fact]
    public async Task WhatIsHiddenInLiveTvIsHiddenHereToo()
    {
        var catalog = CreateCatalog(Source());
        Assert.Equal("2", await IdsAsync(catalog, new() { DisabledCategoryIds = ["live:c2"] }));
        Assert.Equal("2,4", await IdsAsync(catalog, new() { DisabledItemIds = ["live:3"] }));
        Assert.Equal("2", await IdsAsync(catalog, new() { DisabledCategoryIds = ["c2"] }));
    }

    [Fact]
    public async Task MusicFiltersLeaveLiveTvAlone()
    {
        var catalog = CreateCatalog(Source());
        var filter = new UserSourceFilterConfig { DisabledCategoryIds = ["audio:c1"], DisabledItemIds = ["audio:3"] };
        Assert.Equal("4", await IdsAsync(catalog, filter));
        Assert.Equal(5, (await catalog.GetLiveChannelsAsync("xt", userFilter: filter)).Count);
    }

    [Fact]
    public async Task FiltersOfTheAdminApplyToTheListAndToTheFilterWindow()
    {
        var source = Source();
        source.DisabledCategoryIds = ["live:c1"];
        source.DisabledItemIds = ["audio:4"];
        var catalog = CreateCatalog(source);
        Assert.Equal("3", await IdsAsync(catalog));
        Assert.Equal("""[{"id":"c2","name":"Glazba","kind":"audio","itemCount":1}]""", JsonSerializer.Serialize(await catalog.GetFilterCatalogAsync("xt", "audio")));
        Assert.Single(await catalog.GetFilterItemsForCategoryAsync("xt", "audio", "c2"));

        // The admin still sees everything that can be enabled again
        Assert.Equal(2, (await catalog.GetRawItemsForCategoryAsync("xt", "audio", "c2")).Count);
    }

    [Fact]
    public async Task MusicFiltersOfTheAdminDoNotBlockEpisodes()
    {
        var source = Source();
        source.DisabledItemIds = ["audio:4"];
        Assert.True(await CreateCatalog(source).IsItemAllowedForUserAsync("xt", "episode", "unknown-episode"));
    }

    [Fact]
    public async Task PagesEndWithTheLastStation()
    {
        var catalog = CreateCatalog(Source());
        var first = await catalog.GetMusicPageAsync("xt", null, 1);
        Assert.Equal((3, 3, false), (first.Items.Count, first.TotalItems, first.HasMore));
        Assert.Empty((await catalog.GetMusicPageAsync("xt", null, int.MaxValue)).Items);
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
