using System.Net;
using System.Text;
using Jellyfin.Plugin.JellyLive.Models;
using Jellyfin.Plugin.JellyLive.Services;

namespace Jellyfin.Plugin.JellyLive.Tests;

public sealed class CustomSourcesTests
{
    private sealed class StubHttpMessageHandler(Func<HttpRequestMessage, HttpResponseMessage> handler) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
            => Task.FromResult(handler(request));
    }

    private sealed class StubFactory(Func<HttpRequestMessage, HttpResponseMessage> handler) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(new StubHttpMessageHandler(handler));
    }

    [Fact]
    public void IptvSourceType_ContainsOnlyExpectedValues()
    {
        var names = Enum.GetNames<IptvSourceType>();
        Assert.Equal(["M3u", "Xtream", "Stalker", "Custom"], names);
        Assert.Equal(0, (int)IptvSourceType.M3u);
        Assert.Equal(1, (int)IptvSourceType.Xtream);
        Assert.Equal(2, (int)IptvSourceType.Stalker);
        Assert.Equal(3, (int)IptvSourceType.Custom);
    }

    [Fact]
    public void UrlHelpers_ClassifyRadioAndAudiusOnlyForCustomType()
    {
        var radio = new IptvSourceConfig { Type = IptvSourceType.Custom, Url = "https://de1.api.radio-browser.info" };
        var audius = new IptvSourceConfig { Type = IptvSourceType.Custom, Url = "https://api.audius.co" };
        var m3uAudius = new IptvSourceConfig { Type = IptvSourceType.M3u, Url = "https://api.audius.co" };
        var unknownCustom = new IptvSourceConfig { Type = IptvSourceType.Custom, Url = "https://example.invalid" };

        Assert.True(SourceCatalogService.IsRadioBrowserUrl(radio.Url));
        Assert.True(SourceCatalogService.IsRadioSource(radio));
        Assert.False(SourceCatalogService.IsAudiusSource(radio));

        Assert.True(SourceCatalogService.IsAudiusUrl(audius.Url));
        Assert.True(SourceCatalogService.IsAudiusSource(audius));
        Assert.False(SourceCatalogService.IsRadioSource(audius));

        Assert.False(SourceCatalogService.IsAudiusSource(m3uAudius));
        Assert.False(SourceCatalogService.IsRadioSource(unknownCustom));
        Assert.False(SourceCatalogService.IsAudiusSource(unknownCustom));
    }

    [Fact]
    public async Task AudiusClient_ParsesTrendingTracks_SkipsNonStreamable_AndCachesStreamUrl()
    {
        var payload = """
        {
          "data": [
            {
              "id": "trk1",
              "title": "Midnight Drive",
              "genre": "Electronic",
              "duration": 215,
              "is_streamable": true,
              "user": { "name": "SynthWave" },
              "artwork": { "480x480": "https://img.invalid/480.jpg", "150x150": "https://img.invalid/150.jpg" },
              "stream": { "url": "https://cdn.invalid/signed-trk1" }
            },
            {
              "id": "trk2",
              "title": "Blocked Track",
              "genre": "Hip-Hop",
              "duration": 180,
              "is_streamable": false
            }
          ]
        }
        """;

        var client = new AudiusClient(new HttpClient(new StubHttpMessageHandler(_ =>
            new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(payload, Encoding.UTF8, "application/json")
            })));
        var src = new IptvSourceConfig { Id = "aud1", Name = "Music", Type = IptvSourceType.Custom, Url = "https://api.audius.co" };

        var test = await client.TestAsync(src);
        Assert.True(test.Ok);

        var catalog = await client.GetCatalogAsync(src);
        Assert.Single(catalog.Categories);
        Assert.Equal("Electronic", catalog.Categories[0].Name);
        Assert.Single(catalog.Tracks);
        Assert.Equal("trk1", catalog.Tracks[0].Id);
        Assert.Equal("3:35", catalog.Tracks[0].Duration);
        Assert.Equal("SynthWave", catalog.Tracks[0].Artist);
        Assert.Equal("Electronic", catalog.Tracks[0].Genre);
        Assert.Equal("MP3", catalog.Tracks[0].Codec);
        Assert.Equal("https://img.invalid/480.jpg", catalog.Tracks[0].PosterUrl);
        Assert.Equal("https://cdn.invalid/signed-trk1", client.ResolveStreamUrl(src, "trk1"));
        Assert.Contains("/v1/tracks/uncached/stream?app_name=JellyLive", client.ResolveStreamUrl(src, "uncached"));
    }

    [Fact]
    public async Task RadioBrowserClient_ParsesStations_AndResolvesStreamUrl()
    {
        var payload = """
        [
          {
            "stationuuid": "st-1",
            "name": "BBC Radio 1",
            "url_resolved": "https://stream.invalid/radio1.mp3",
            "country": "United Kingdom",
            "favicon": "https://img.invalid/radio1.png",
            "tags": "pop, dance, uk, extra",
            "codec": "mp3",
            "bitrate": 128
          }
        ]
        """;

        var client = new RadioBrowserClient(new HttpClient(new StubHttpMessageHandler(req =>
        {
            var body = req.RequestUri!.AbsolutePath.EndsWith("/stats", StringComparison.OrdinalIgnoreCase)
                ? """{"stations":42000,"countries":210,"tags":3000}"""
                : payload;
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(body, Encoding.UTF8, "application/json")
            };
        })));
        var src = new IptvSourceConfig { Id = "rad1", Name = "Radio", Type = IptvSourceType.Custom, Url = "https://de1.api.radio-browser.info" };

        var test = await client.TestAsync(src);
        Assert.True(test.Ok);

        var catalog = await client.GetCatalogAsync(src);
        Assert.Single(catalog.Categories);
        Assert.Equal("United Kingdom", catalog.Categories[0].Name);
        Assert.Single(catalog.Channels);
        Assert.Equal("st-1", catalog.Channels[0].Id);
        Assert.Equal("MP3", catalog.Channels[0].Codec);
        Assert.Equal(128, catalog.Channels[0].BitrateKbps);
        Assert.Equal("pop, dance, uk", catalog.Channels[0].Tags);
        Assert.Equal("United Kingdom", catalog.Channels[0].Country);
        Assert.Equal("https://stream.invalid/radio1.mp3", await client.ResolveStreamUrlAsync(src, "st-1"));
    }

    [Fact]
    public async Task SourceCatalogService_MapsAndRoutesCustomSourcesCorrectly()
    {
        var radioPayload = """[{"stationuuid":"r1","name":"Jazz FM","url_resolved":"https://stream.invalid/jazz.mp3","country":"France"}]""";
        var audiusPayload = """{"data":[{"id":"a1","title":"Solaris","genre":"Ambient","duration":125,"is_streamable":true,"stream":{"url":"https://cdn.invalid/solaris.mp3"}}]}""";

        var radioClient = new RadioBrowserClient(new HttpClient(new StubHttpMessageHandler(_ =>
            new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(radioPayload, Encoding.UTF8, "application/json") })));
        var audiusClient = new AudiusClient(new HttpClient(new StubHttpMessageHandler(_ =>
            new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(audiusPayload, Encoding.UTF8, "application/json") })));

        var sources = new List<IptvSourceConfig>
        {
            new() { Id = "rad1", Name = "Radio", Type = IptvSourceType.Custom, Enabled = true, Url = "https://de1.api.radio-browser.info" },
            new() { Id = "aud1", Name = "Music", Type = IptvSourceType.Custom, Enabled = true, Url = "https://api.audius.co" }
        };

        var httpFactory = new StubFactory(_ => new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("[]") });
        var catalog = new SourceCatalogService(
            new M3uSourceClient(httpFactory),
            new XtreamClient(httpFactory),
            null,
            () => sources,
            () => [],
            null,
            radioClient,
            audiusClient);

        var pub = catalog.GetPublicSources();
        Assert.Equal(2, pub.Count);

        var pubRadio = pub.Single(p => p.Id == "rad1");
        Assert.Equal("custom", pubRadio.Type);
        Assert.False(pubRadio.SupportsVod);
        Assert.False(pubRadio.SupportsSeries);

        var pubAudius = pub.Single(p => p.Id == "aud1");
        Assert.Equal("custom", pubAudius.Type);
        Assert.True(pubAudius.SupportsVod);
        Assert.False(pubAudius.SupportsSeries);

        Assert.Empty(await catalog.GetLiveChannelsAsync("aud1"));
        Assert.Single(await catalog.GetVodItemsAsync("aud1"));
        Assert.Empty(await catalog.GetRawCategoriesAsync("aud1", "live"));
        Assert.Single(await catalog.GetRawCategoriesAsync("aud1", "vod"));

        Assert.Single(await catalog.GetLiveChannelsAsync("rad1"));
        Assert.Empty(await catalog.GetVodItemsAsync("rad1"));
        Assert.Single(await catalog.GetRawCategoriesAsync("rad1", "live"));
        Assert.Empty(await catalog.GetRawCategoriesAsync("rad1", "vod"));

        Assert.Equal("https://stream.invalid/jazz.mp3", await catalog.ResolveRadioStreamAsync("rad1", "r1"));
        Assert.Null(await catalog.ResolveRadioStreamAsync("aud1", "r1"));
        Assert.Equal("https://cdn.invalid/solaris.mp3", catalog.ResolveAudiusStream("aud1", "a1"));
        Assert.Null(catalog.ResolveAudiusStream("rad1", "a1"));

        var unknownTest = await catalog.TestSourceAsync(new IptvSourceConfig { Type = IptvSourceType.Custom, Url = "https://example.invalid" });
        Assert.False(unknownTest.Ok);
    }

    [Fact]
    public async Task FetchIcyMetadataAsync_ParsesHeadersAndStreamTitle()
    {
        const int metaInt = 16;
        var audioBytes = new byte[metaInt];
        var metaPayload = Encoding.UTF8.GetBytes("StreamTitle='Daft Punk - One More Time';");
        var blocks = (int)Math.Ceiling(metaPayload.Length / 16.0);
        var body = new byte[metaInt + 1 + (blocks * 16)];
        Buffer.BlockCopy(audioBytes, 0, body, 0, metaInt);
        body[metaInt] = (byte)blocks;
        Buffer.BlockCopy(metaPayload, 0, body, metaInt + 1, metaPayload.Length);

        var proxy = new StreamProxyService(new StubFactory(_ =>
        {
            var resp = new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new ByteArrayContent(body)
            };
            resp.Content.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue("audio/mpeg");
            resp.Headers.TryAddWithoutValidation("icy-name", "Club Radio");
            resp.Headers.TryAddWithoutValidation("icy-genre", "Electronic");
            resp.Headers.TryAddWithoutValidation("icy-br", "192");
            resp.Headers.TryAddWithoutValidation("icy-metaint", metaInt.ToString());
            return resp;
        }));

        var icy = await proxy.FetchIcyMetadataAsync("https://stream.invalid/live.mp3");
        Assert.Equal("Daft Punk - One More Time", icy.LiveInfo);
        Assert.Equal("Club Radio", icy.StationName);
        Assert.Equal("Electronic", icy.Genre);
        Assert.Equal(192, icy.BitrateKbps);
        Assert.Equal("MP3", icy.Codec);
    }
}
