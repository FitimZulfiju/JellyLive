namespace Jellyfin.Plugin.JellyLive.Tests;

public sealed class XtreamClientTests
{
    private static readonly IptvSourceConfig Source = new()
    {
        Id = "xt1",
        Name = "Test Xtream",
        Type = IptvSourceType.Xtream,
        Url = "http://xt.invalid:8080/",
        Username = "alice",
        Password = "secret"
    };

    [Fact]
    public void BuildUrls_FormatsCorrectly()
    {
        Assert.Equal("http://xt.invalid:8080/live/alice/secret/42.m3u8", XtreamClient.BuildLiveStreamUrl(Source, "42"));
        Assert.Equal("http://xt.invalid:8080/movie/alice/secret/99.mkv", XtreamClient.BuildVodStreamUrl(Source, "99", "mkv"));
        Assert.Equal("http://xt.invalid:8080/series/alice/secret/77.mp4", XtreamClient.BuildEpisodeStreamUrl(Source, "77", "mp4"));
    }

    [Fact]
    public void DecodeMaybeBase64_DecodesEncodedAndPreservesPlainText()
    {
        var encoded = Convert.ToBase64String(Encoding.UTF8.GetBytes("Morning News"));
        Assert.Equal("Morning News", XtreamClient.DecodeMaybeBase64(encoded));
        Assert.Equal("Plain Title", XtreamClient.DecodeMaybeBase64("Plain Title"));
        Assert.Equal(string.Empty, XtreamClient.DecodeMaybeBase64(null));
    }

    [Fact]
    public async Task TestAccountAsync_ParsesActiveAccount()
    {
        var client = new XtreamClient(new StubHttpClientFactory(_ => JsonResponse("""
            { "user_info": { "auth": 1, "status": "Active", "exp_date": "1893456000", "active_cons": "1", "max_connections": "3" } }
            """)));

        var res = await client.TestAccountAsync(Source);
        Assert.True(res.Ok);
        Assert.Equal("Active", res.AccountStatus);
        Assert.Equal(1, res.ActiveConnections);
        Assert.Equal(3, res.MaxConnections);
        Assert.NotNull(res.ExpiresAt);
    }

    [Fact]
    public async Task CatalogMethods_ParseLiveVodSeriesAndShortEpg()
    {
        var client = new XtreamClient(new StubHttpClientFactory(req =>
        {
            var q = req.RequestUri!.Query;
            if (q.Contains("action=get_live_categories"))
                return JsonResponse("""[{"category_id":"1","category_name":"Sports"}]""");
            if (q.Contains("action=get_live_streams"))
                return JsonResponse("""[{"stream_id":10,"name":"ESPN HD","category_id":"1","num":101,"stream_icon":"http://img/e.png","epg_channel_id":"espn.us","tv_archive":1,"tv_archive_duration":3}]""");
            if (q.Contains("action=get_vod_streams"))
                return JsonResponse("""[{"stream_id":20,"name":"Dune","category_id":"5","container_extension":"mp4","rating":"8.2"}]""");
            if (q.Contains("action=get_series_info"))
                return JsonResponse("""{"info":{"name":"Severance","plot":"Office thriller"},"episodes":{"1":[{"id":"101","episode_num":2,"title":"Half Loop","container_extension":"mp4"},{"id":"100","episode_num":1,"title":"Good News About Hell","container_extension":"mp4"}]}}""");
            if (q.Contains("action=get_series"))
                return JsonResponse("""[{"series_id":30,"name":"Severance","category_id":"9","cover":"http://img/s.jpg"}]""");
            if (q.Contains("action=get_short_epg"))
            {
                var b64Title = Convert.ToBase64String(Encoding.UTF8.GetBytes("Live Match"));
                return JsonResponse($$"""{"epg_listings":[{"title":"{{b64Title}}","description":"","start_timestamp":"1797600000","stop_timestamp":"1797603600"}]}""");
            }
            return JsonResponse("[]");
        }));

        var cats = await client.GetCategoriesAsync(Source, "live");
        Assert.Single(cats);
        Assert.Equal("Sports", cats[0].Name);

        var channels = await client.GetLiveStreamsAsync(Source);
        Assert.Single(channels);
        Assert.True(channels[0].HasArchive);
        Assert.Equal(3, channels[0].ArchiveDays);
        Assert.Equal("http://xt.invalid:8080/live/alice/secret/10.m3u8", channels[0].StreamUrl);

        var vod = await client.GetVodStreamsAsync(Source);
        Assert.Single(vod);
        Assert.Equal("Dune", vod[0].Name);

        var series = await client.GetSeriesAsync(Source);
        Assert.Single(series);
        Assert.Equal("Severance", series[0].Name);

        var info = await client.GetSeriesInfoAsync(Source, "30");
        Assert.NotNull(info);
        Assert.Single(info!.Seasons);
        Assert.Equal(["Good News About Hell", "Half Loop"], info.Seasons[0].Episodes.Select(e => e.Title).ToArray());

        var epg = await client.GetShortEpgAsync(Source, "10");
        Assert.Single(epg);
        Assert.Equal("Live Match", epg[0].Title);
    }

    private static HttpResponseMessage JsonResponse(string json) =>
        new(HttpStatusCode.OK) { Content = new StringContent(json, Encoding.UTF8, "application/json") };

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
