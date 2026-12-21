namespace Jellyfin.Plugin.JellyLive.Tests;

public sealed class StalkerClientTests
{
    private static readonly IptvSourceConfig Source = new()
    {
        Id = "st1",
        Name = "Test Stalker",
        Type = IptvSourceType.Stalker,
        Url = "http://stalker.invalid/c",
        MacAddress = "00:1A:79:AA:BB:CC"
    };

    [Fact]
    public void NormalizePortalUrl_AppendsPortalPhpWhenMissing()
    {
        Assert.Equal("http://stalker.invalid/c/portal.php", StalkerClient.NormalizePortalUrl("http://stalker.invalid/c/"));
        Assert.Equal("http://stalker.invalid/portal.php", StalkerClient.NormalizePortalUrl("http://stalker.invalid/portal.php"));
        Assert.Equal("http://stalker.invalid/server/load.php", StalkerClient.NormalizePortalUrl("http://stalker.invalid/server/load.php"));
    }

    [Fact]
    public void CleanStalkerStreamUrl_StripsFfmpegAndAutoPrefixes()
    {
        Assert.Equal("http://cdn.invalid/live/1.m3u8", StalkerClient.CleanStalkerStreamUrl("ffmpeg http://cdn.invalid/live/1.m3u8"));
        Assert.Equal("https://cdn.invalid/live/2.ts", StalkerClient.CleanStalkerStreamUrl("auto https://cdn.invalid/live/2.ts"));
        Assert.Equal("rtsp://cdn.invalid/live/3", StalkerClient.CleanStalkerStreamUrl("ffrt rtsp://cdn.invalid/live/3"));
        Assert.Null(StalkerClient.CleanStalkerStreamUrl("   "));
    }

    [Fact]
    public void NormalizeMac_And_BuildEndpointCandidates_HandleAllPortalLayouts()
    {
        Assert.Equal("00:1A:79:AA:BB:CC", StalkerClient.NormalizeMac(" 00-1a-79-aa-bb-cc "));
        Assert.Equal("00:1A:79:AA:BB:CC", StalkerClient.NormalizeMac("00.1a.79.aa.bb.cc"));
        var cands = StalkerClient.BuildEndpointCandidates("http://stalker.invalid/c/");
        Assert.Equal(4, cands.Count);
        Assert.Contains("http://stalker.invalid/c/portal.php", cands);
        Assert.Contains("http://stalker.invalid/server/load.php", cands);
        Assert.Contains("http://stalker.invalid/stalker_portal/server/load.php", cands);
    }

    [Fact]
    public async Task GetToken_FallsBackToServerLoadPhpAndSendsMagHeaders()
    {
        string? seenXua = null;
        string? seenReferer = null;
        var client = new StalkerClient(new StubHttpClientFactory(req =>
        {
            var url = req.RequestUri!.ToString();
            if (url.Contains("/c/portal.php") || url.Contains("invalid/portal.php"))
            {
                return new HttpResponseMessage(HttpStatusCode.NotFound);
            }
            if (url.Contains("/server/load.php") && url.Contains("action=handshake"))
            {
                seenXua = req.Headers.TryGetValues("X-User-Agent", out var x) ? string.Join(";", x) : null;
                seenReferer = req.Headers.TryGetValues("Referer", out var r) ? string.Join(";", r) : null;
                return JsonResponse("""{ "js": { "token": "FALLBACK_TOK" } }""");
            }
            if (url.Contains("/server/load.php") && url.Contains("action=get_profile"))
            {
                return JsonResponse("""{ "js": { "status": "Active" } }""");
            }
            return new HttpResponseMessage(HttpStatusCode.NotFound);
        }));

        var res = await client.TestAccountAsync(Source);
        Assert.True(res.Ok);
        Assert.Equal("Model: MAG250; Link: WiFi", seenXua);
        Assert.Equal("http://stalker.invalid/c/", seenReferer);
    }

    [Fact]
    public async Task AdvancedStalkerOptions_AreSentInHeadersCookiesAndProfileQuery()
    {
        var advanced = new IptvSourceConfig
        {
            Id = "st-adv",
            Name = "Adv Stalker",
            Type = IptvSourceType.Stalker,
            Url = "http://stalker.invalid/portal.php",
            MacAddress = "00:1a:79:11:22:33",
            SerialNumber = "SN12345",
            DeviceId = "DEV1",
            DeviceId2 = "DEV2",
            Signature = "SIG999",
            Signature2 = "SIG222",
            UserAgent = "CustomMAG/9.0",
            Timezone = "Europe/London",
            Language = "fr"
        };

        string? profileUrl = null;
        string? seenCookie = null;
        string? seenUa = null;
        var client = new StalkerClient(new StubHttpClientFactory(req =>
        {
            var url = req.RequestUri!.ToString();
            if (url.Contains("action=handshake"))
                return JsonResponse("""{ "js": { "token": "ADV_TOK" } }""");
            if (url.Contains("action=get_profile"))
            {
                profileUrl = url;
                seenCookie = req.Headers.TryGetValues("Cookie", out var c) ? string.Join("; ", c) : null;
                seenUa = req.Headers.TryGetValues("User-Agent", out var u) ? string.Join(" ", u) : null;
                return JsonResponse("""{ "js": { "status": "Active" } }""");
            }
            return JsonResponse("""{ "js": {} }""");
        }));

        var res = await client.TestAccountAsync(advanced);
        Assert.True(res.Ok);
        Assert.NotNull(profileUrl);
        Assert.Contains("sn=SN12345", profileUrl);
        Assert.Contains("device_id=DEV1", profileUrl);
        Assert.Contains("device_id2=DEV2", profileUrl);
        Assert.Contains("signature=SIG999", profileUrl);
        Assert.Contains("signature2=SIG222", profileUrl);
        Assert.Contains("stb_lang=fr", seenCookie);
        Assert.Contains("timezone=Europe%2FLondon", seenCookie);
        Assert.Contains("sn=SN12345", seenCookie);
        Assert.Equal("CustomMAG/9.0", seenUa);
    }

    [Fact]
    public async Task TestAccountAsync_PerformsHandshakeAndProfileWithMacCookieAndBearerToken()
    {
        var seen = new List<(string Url, string? Cookie, string? Auth)>();
        var client = new StalkerClient(new StubHttpClientFactory(req =>
        {
            var url = req.RequestUri!.ToString();
            var cookie = req.Headers.TryGetValues("Cookie", out var c) ? string.Join(";", c) : null;
            var auth = req.Headers.Authorization?.ToString();
            seen.Add((url, cookie, auth));

            if (url.Contains("action=handshake"))
            {
                return JsonResponse("""{ "js": { "token": "TOK123" } }""");
            }

            if (url.Contains("action=get_profile"))
            {
                return JsonResponse("""{ "js": { "status": "Active", "expire_billing_date": "2030-01-01" } }""");
            }

            return JsonResponse("""{ "js": {} }""");
        }));

        var res = await client.TestAccountAsync(Source);
        Assert.True(res.Ok);
        Assert.Equal("Active", res.AccountStatus);
        Assert.Equal(2, seen.Count);
        Assert.Contains("mac=00%3A1A%3A79%3AAA%3ABB%3ACC", seen[0].Cookie);
        Assert.Null(seen[0].Auth);
        Assert.Equal("Bearer TOK123", seen[1].Auth);
    }

    [Fact]
    public async Task GetCategoriesAndChannelsAndCreateLink_WorkEndToEnd()
    {
        var client = new StalkerClient(new StubHttpClientFactory(req =>
        {
            var url = req.RequestUri!.ToString();
            if (url.Contains("action=handshake"))
                return JsonResponse("""{ "js": { "token": "TOK999" } }""");
            if (url.Contains("action=get_genres"))
                return JsonResponse("""{ "js": [ { "id": "*", "title": "All" }, { "id": "10", "title": "Sports" } ] }""");
            if (url.Contains("action=get_all_channels"))
                return JsonResponse("""
                    { "js": { "data": [ { "id": "55", "name": "Sport HD", "tv_genre_id": "10", "number": "1", "cmd": "ffrt http://local/ch/55", "enable_tv_archive": 1, "tv_archive_duration": 3 } ] } }
                    """);
            if (url.Contains("action=create_link"))
                return JsonResponse("""{ "js": { "cmd": "ffmpeg http://edge.invalid/live/55.m3u8" } }""");

            return JsonResponse("""{ "js": {} }""");
        }));

        var cats = await client.GetCategoriesAsync(Source, "live");
        Assert.Single(cats);
        Assert.Equal("Sports", cats[0].Name);

        var channels = await client.GetLiveChannelsAsync(Source);
        Assert.Single(channels);
        Assert.Equal("Sport HD", channels[0].Name);
        Assert.True(channels[0].HasArchive);
        Assert.Equal(3, channels[0].ArchiveDays);

        var link = await client.CreateLinkAsync(Source, "live", channels[0].StreamUrl!);
        Assert.Equal("http://edge.invalid/live/55.m3u8", link);
    }

    [Fact]
    public async Task GetVodItemsAsync_ParsesMoviesAndSeriesMetadata()
    {
        var client = new StalkerClient(new StubHttpClientFactory(req =>
        {
            var url = req.RequestUri!.ToString();
            if (url.Contains("action=handshake"))
                return JsonResponse("""{ "js": { "token": "TOK_VOD" } }""");
            if (url.Contains("type=vod") && url.Contains("get_ordered_list"))
                return JsonResponse("""{ "js": { "data": [ { "id": "v1", "name": "Heat", "category_id": "2", "year": "1995", "rating_imdb": "8.3", "description": "Heist", "screenshot_uri": "http://img/heat.jpg", "cmd": "ffmpeg http://edge/v1.mp4" } ] } }""");
            if (url.Contains("type=series") && url.Contains("get_ordered_list"))
                return JsonResponse("""{ "js": { "data": [ { "id": "s1", "name": "Dark", "category_id": "5", "year": "2017", "rating": "8.7", "cmd": "ffmpeg http://edge/s1" } ] } }""");
            return JsonResponse("""{ "js": { "data": [] } }""");
        }));

        var vod = await client.GetVodItemsAsync(Source, "vod");
        Assert.Single(vod);
        Assert.Equal("Heat", vod[0].Name);
        Assert.Equal("1995", vod[0].Year);
        Assert.Equal(8.3, vod[0].Rating);
        Assert.Equal("http://img/heat.jpg", vod[0].PosterUrl);

        var series = await client.GetVodItemsAsync(Source, "series");
        Assert.Single(series);
        Assert.Equal("Dark", series[0].Name);
        Assert.Equal(8.7, series[0].Rating);
    }

    [Fact]
    public async Task GetVodItemsAsync_FetchesMultiplePagesWhenTotalItemsExceedsPageSize()
    {
        var client = new StalkerClient(new StubHttpClientFactory(req =>
        {
            var url = req.RequestUri!.ToString();
            if (url.Contains("action=handshake"))
                return JsonResponse("""{ "js": { "token": "TOK_PG" } }""");
            if (url.Contains("p=1"))
                return JsonResponse("""{ "js": { "total_items": 3, "max_page_items": 2, "data": [ { "id": "m1", "name": "Movie 1" }, { "id": "m2", "name": "Movie 2" } ] } }""");
            if (url.Contains("p=2"))
                return JsonResponse("""{ "js": { "total_items": 3, "max_page_items": 2, "data": [ { "id": "m3", "name": "Movie 3" } ] } }""");
            return JsonResponse("""{ "js": { "data": [] } }""");
        }));

        var vod = await client.GetVodItemsAsync(Source, "vod", maxPages: 5);
        Assert.Equal(3, vod.Count);
        Assert.Equal(["Movie 1", "Movie 2", "Movie 3"], vod.Select(v => v.Name).ToArray());

        var p1 = await client.GetVodPageAsync(Source, "vod", page: 1);
        Assert.Equal(2, p1.Items.Count);
        Assert.Equal(3, p1.TotalItems);
        Assert.True(p1.HasMore);

        var p2 = await client.GetVodPageAsync(Source, "vod", page: 2);
        Assert.Single(p2.Items);
        Assert.False(p2.HasMore);
    }

    [Fact]
    public void SafeEndpointAndDescribeError_GivePlainGuidanceWithoutLeakingSecrets()
    {
        var safe = StalkerClient.SafeEndpoint("http://portal.example:80/c/portal.php?mac=00:1A:79:AA:BB:CC&token=SECRET");
        Assert.Equal("http://portal.example/c/portal.php", safe);
        Assert.DoesNotContain("SECRET", safe);
        Assert.DoesNotContain("00:1A:79", safe);

        var err403 = StalkerClient.DescribeStalkerError(new HttpRequestException("HTTP 403", null, HttpStatusCode.Forbidden), safe);
        Assert.Contains("HTTP 403", err403);
        Assert.Contains("MAC address", err403);
        Assert.Contains($"endpoint={safe}", err403);

        var err404 = StalkerClient.DescribeStalkerError(new HttpRequestException("HTTP 404", null, HttpStatusCode.NotFound), safe);
        Assert.Contains("HTTP 404", err404);
        Assert.Contains("/portal.php", err404);

        var errHtml = StalkerClient.DescribeStalkerError(new InvalidOperationException("Non-JSON handshake response"), safe);
        Assert.Contains("non-JSON", errHtml, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("status=non-json", errHtml);
    }

    [Fact]
    public void ParseStalkerJson_HandlesBomEmptyAndRejectsHtml()
    {
        var bom = StalkerClient.ParseStalkerJson("\uFEFF{\"js\":{\"token\":\"abc\"}}", 200, "http://portal.example/c/portal.php");
        Assert.Equal("abc", bom["js"]?["token"]?.ToString());

        var empty = StalkerClient.ParseStalkerJson("   ", 200, "http://portal.example/c/portal.php");
        Assert.Empty(empty.Properties());

        var ex = Assert.Throws<InvalidOperationException>(() =>
            StalkerClient.ParseStalkerJson("<html>Blocked</html>", 200, "http://portal.example/c/portal.php"));
        Assert.Contains("Non-JSON", ex.Message);
        Assert.Contains("HTTP 200", ex.Message);

        Assert.Equal("http://portal.example/c/portal.php", StalkerClient.NormalizePortalUrl("http://portal.example/c\\"));
    }

    private static HttpResponseMessage JsonResponse(string json) =>
        new(HttpStatusCode.OK)
        {
            Content = new StringContent(json, Encoding.UTF8, "application/json")
        };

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
