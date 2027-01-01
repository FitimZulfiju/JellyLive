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
                return JsonResponse("""{"info":{"name":"Severance","plot":"Office thriller"},"episodes":{"1":[{"id":"101","episode_num":2,"title":"Half Loop","container_extension":"mp4"},{"id":"100","episode_num":1,"title":"Good News About Hell","container_extension":"mp4","info":{"duration_secs":3725}}]}}""");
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
        Assert.Equal("01:02:05", info.Seasons[0].Episodes[0].Duration);

        var epg = await client.GetShortEpgAsync(Source, "10");
        Assert.Single(epg);
        Assert.Equal("Live Match", epg[0].Title);
    }

    [Theory]
    [InlineData("https://host:8443", "https://host:8443")]
    [InlineData("https://host:8443/", "https://host:8443")]
    [InlineData("https://host:8443\\", "https://host:8443")]
    [InlineData("  https://host:8443/\\  ", "https://host:8443")]
    public void NormalizeBaseUrl_HandlesHttpsCustomPortAndTrailingSlashes(string input, string expected)
    {
        Assert.Equal(expected, XtreamClient.NormalizeBaseUrl(input));
        var cfg = new IptvSourceConfig { Id = "p", Type = IptvSourceType.Xtream, Url = input, Username = "u", Password = "p" };
        Assert.StartsWith($"{expected}/player_api.php?", XtreamClient.BuildApiUrl(cfg, "get_live_categories"));
        Assert.Equal($"{expected}/live/u/p/12.m3u8", XtreamClient.BuildLiveStreamUrl(cfg, "12"));
    }

    [Fact]
    public async Task SyncEndpoints_SendHeadersAndHandleBomAndObjectMaps()
    {
        string? seenUa = null;
        string? seenAccept = null;
        var cfg = new IptvSourceConfig
        {
            Id = "bom",
            Type = IptvSourceType.Xtream,
            Url = "https://host:8443\\",
            Username = "alice",
            Password = "secret",
            UserAgent = "CustomAgent/1.0"
        };

        var client = new XtreamClient(new StubHttpClientFactory(req =>
        {
            seenUa = req.Headers.UserAgent.ToString();
            seenAccept = req.Headers.Accept.ToString();
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent("\uFEFF{\"0\":{\"category_id\":\"5\",\"category_name\":\"News\"}}", Encoding.UTF8, "application/json")
            };
        }));

        var cats = await client.GetCategoriesAsync(cfg, "live");
        Assert.Single(cats);
        Assert.Equal("News", cats[0].Name);
        Assert.Equal("CustomAgent/1.0", seenUa);
        Assert.Contains("application/json", seenAccept);
    }

    [Fact]
    public async Task NonJsonAndEmptyResponses_ThrowReadableRedactedErrors()
    {
        var htmlClient = new XtreamClient(new StubHttpClientFactory(_ =>
            new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent("<html><body>Blocked for alice / secret</body></html>", Encoding.UTF8, "text/html")
            }));

        var htmlEx = await Assert.ThrowsAsync<InvalidOperationException>(() => htmlClient.GetCategoriesAsync(Source, "live"));
        Assert.Contains("HTTP 200", htmlEx.Message);
        Assert.Contains("text/html", htmlEx.Message);
        Assert.Contains("get_live_categories", htmlEx.Message);
        Assert.DoesNotContain("alice", htmlEx.Message);
        Assert.DoesNotContain("secret", htmlEx.Message);

        var emptyClient = new XtreamClient(new StubHttpClientFactory(_ =>
            new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent("", Encoding.UTF8, "application/json")
            }));

        var emptyEx = await Assert.ThrowsAsync<InvalidOperationException>(() => emptyClient.GetCategoriesAsync(Source, "live"));
        Assert.Contains("empty response", emptyEx.Message, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("HTTP 200", emptyEx.Message);

        var testEmpty = await emptyClient.TestAccountAsync(Source);
        Assert.False(testEmpty.Ok);
        Assert.Contains("empty response", testEmpty.Message, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("secret", testEmpty.Message);
    }

    [Fact]
    public async Task GzipAndBrotliResponses_DecompressCleanly()
    {
        var json = """[{"category_id":"7","category_name":"Movies"}]""";
        var jsonBytes = Encoding.UTF8.GetBytes(json);

        byte[] gzBytes;
        using (var ms = new MemoryStream())
        {
            using (var gz = new GZipStream(ms, CompressionMode.Compress, leaveOpen: true))
            {
                gz.Write(jsonBytes);
            }
            gzBytes = ms.ToArray();
        }

        byte[] brBytes;
        using (var ms = new MemoryStream())
        {
            using (var br = new BrotliStream(ms, CompressionMode.Compress, leaveOpen: true))
            {
                br.Write(jsonBytes);
            }
            brBytes = ms.ToArray();
        }

        // Gzip with explicit Content-Encoding header
        var gzHeaderClient = new XtreamClient(new StubHttpClientFactory(_ =>
        {
            var content = new ByteArrayContent(gzBytes);
            content.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue("application/json");
            content.Headers.ContentEncoding.Add("gzip");
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = content };
        }));
        var gzCats = await gzHeaderClient.GetCategoriesAsync(Source, "live");
        Assert.Single(gzCats);
        Assert.Equal("Movies", gzCats[0].Name);

        // Gzip without Content-Encoding header (magic-byte fallback)
        var gzMagicClient = new XtreamClient(new StubHttpClientFactory(_ =>
        {
            var content = new ByteArrayContent(gzBytes);
            content.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue("application/json");
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = content };
        }));
        var magicCats = await gzMagicClient.GetCategoriesAsync(Source, "live");
        Assert.Single(magicCats);
        Assert.Equal("Movies", magicCats[0].Name);

        // Brotli with Content-Encoding header
        var brClient = new XtreamClient(new StubHttpClientFactory(_ =>
        {
            var content = new ByteArrayContent(brBytes);
            content.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue("application/json");
            content.Headers.ContentEncoding.Add("br");
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = content };
        }));
        var brCats = await brClient.GetCategoriesAsync(Source, "live");
        Assert.Single(brCats);
        Assert.Equal("Movies", brCats[0].Name);
    }

    [Fact]
    public async Task BinaryGarbageResponse_ReportsHexMagicInsteadOfRawGarbledText()
    {
        var garbage = new byte[] { 0xDE, 0xAD, 0xBE, 0xEF, 0x00, 0x01, 0xFF, 0xFE, 0x02, 0x03 };
        var client = new XtreamClient(new StubHttpClientFactory(_ =>
        {
            var content = new ByteArrayContent(garbage);
            content.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue("application/json");
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = content };
        }));

        var ex = await Assert.ThrowsAsync<InvalidOperationException>(() => client.GetCategoriesAsync(Source, "live"));
        Assert.Contains("binary/undecodable", ex.Message, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("DEADBEEF", ex.Message, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("get_live_categories", ex.Message);
        Assert.DoesNotContain('\uFFFD', ex.Message);
    }

    [Fact]
    public async Task SpecialCharactersInPassword_AreUrlEncodedInBothTestAndSync()
    {
        var specialSource = new IptvSourceConfig
        {
            Id = "xt2",
            Name = "Special Xtream",
            Type = IptvSourceType.Xtream,
            Url = "https://host.invalid:8443/",
            Username = "user+1",
            Password = "p@ss&w=rd/1#2"
        };
        var seen = new List<string>();
        var client = new XtreamClient(new StubHttpClientFactory(req =>
        {
            seen.Add(req.RequestUri!.OriginalString);
            if (req.RequestUri.Query.Contains("action=get_live_categories"))
            {
                return JsonResponse("""[{"category_id":"1","category_name":"News"}]""");
            }
            return JsonResponse("""{ "user_info": { "auth": 1, "status": "Active" } }""");
        }));

        Assert.True((await client.TestAccountAsync(specialSource)).Ok);
        Assert.Single(await client.GetCategoriesAsync(specialSource, "live"));
        Assert.All(seen, u =>
        {
            Assert.Contains("username=user%2B1", u);
            Assert.Contains("password=p%40ss%26w%3Drd%2F1%232", u);
        });
    }

    [Fact]
    public async Task RealTcpServer_CompressedWithoutHeader_AndBrotli_WorkOverSocketsHttpHandler()
    {
        using var listener = new System.Net.Sockets.TcpListener(System.Net.IPAddress.Loopback, 0);
        listener.Start();
        var port = ((System.Net.IPEndPoint)listener.LocalEndpoint).Port;

        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        var serverTask = Task.Run(async () =>
        {
            for (var handled = 0; handled < 3; handled++)
            {
                using var tcp = await listener.AcceptTcpClientAsync(cts.Token);
                using var stream = tcp.GetStream();
                var buf = new byte[4096];
                var read = await stream.ReadAsync(buf, cts.Token);
                var reqText = Encoding.ASCII.GetString(buf, 0, read);
                var firstLine = reqText.Split("\r\n")[0];

                byte[] body;
                string extraHeaders = string.Empty;
                if (firstLine.Contains("action=get_live_categories"))
                {
                    // Exact worst-case matching user screenshot: gzip bytes, NO Content-Encoding header
                    using var ms = new MemoryStream();
                    using (var gz = new GZipStream(ms, CompressionMode.Compress, leaveOpen: true))
                    {
                        gz.Write(Encoding.UTF8.GetBytes("""[{"category_id":"1","category_name":"Sports"}]"""));
                    }
                    body = ms.ToArray();
                }
                else if (firstLine.Contains("action=get_live_streams"))
                {
                    using var ms = new MemoryStream();
                    using (var br = new BrotliStream(ms, CompressionMode.Compress, leaveOpen: true))
                    {
                        br.Write(Encoding.UTF8.GetBytes("""[{"stream_id":10,"name":"Live One","category_id":"1"}]"""));
                    }
                    body = ms.ToArray();
                    extraHeaders = "Content-Encoding: br\r\n";
                }
                else
                {
                    body = Encoding.UTF8.GetBytes("""{ "user_info": { "auth": 1, "status": "Active" } }""");
                }

                var header = $"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\n{extraHeaders}Content-Length: {body.Length}\r\nConnection: close\r\n\r\n";
                var headerBytes = Encoding.ASCII.GetBytes(header);
                await stream.WriteAsync(headerBytes, cts.Token);
                await stream.WriteAsync(body, cts.Token);
                await stream.FlushAsync(cts.Token);
            }
        }, cts.Token);

        var realSource = new IptvSourceConfig
        {
            Id = "real1",
            Name = "Real Loopback Xtream",
            Type = IptvSourceType.Xtream,
            Url = $"http://127.0.0.1:{port}",
            Username = "alice",
            Password = "secret"
        };

        var client = new XtreamClient(new RealNoDecompressHttpClientFactory());
        var testRes = await client.TestAccountAsync(realSource, cts.Token);
        Assert.True(testRes.Ok);

        var cats = await client.GetCategoriesAsync(realSource, "live", cts.Token);
        Assert.Single(cats);
        Assert.Equal("Sports", cats[0].Name);

        var streams = await client.GetLiveStreamsAsync(realSource, null, cts.Token);
        Assert.Single(streams);
        Assert.Equal("Live One", streams[0].Name);

        await serverTask;
    }

    private sealed class RealNoDecompressHttpClientFactory : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(new SocketsHttpHandler
        {
            AutomaticDecompression = DecompressionMethods.None
        });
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
