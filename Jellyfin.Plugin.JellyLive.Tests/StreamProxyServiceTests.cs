namespace Jellyfin.Plugin.JellyLive.Tests;

public sealed class StreamProxyServiceTests
{
    [Fact]
    public void RewriteHlsPlaylist_RewritesRelativeAbsoluteAndUriAttributes()
    {
        const string playlist = """
            #EXTM3U
            #EXT-X-VERSION:3
            #EXT-X-KEY:METHOD=AES-128,URI="keys/enc.key"
            #EXTINF:6.0,
            seg_001.ts
            #EXTINF:6.0,
            http://cdn.invalid/live/seg_002.ts?token=abc
            #EXTINF:6.0,
            /hls/seg_003.ts
            """;

        var rewritten = StreamProxyService.RewriteHlsPlaylist(
            playlist,
            "http://origin.invalid/live/playlist.m3u8",
            url => $"/JellyLive/stream/seg/{Uri.EscapeDataString(url)}");

        Assert.Contains($"URI=\"/JellyLive/stream/seg/{Uri.EscapeDataString("http://origin.invalid/live/keys/enc.key")}\"", rewritten);
        Assert.Contains($"/JellyLive/stream/seg/{Uri.EscapeDataString("http://origin.invalid/live/seg_001.ts")}", rewritten);
        Assert.Contains($"/JellyLive/stream/seg/{Uri.EscapeDataString("http://cdn.invalid/live/seg_002.ts?token=abc")}", rewritten);
        Assert.Contains($"/JellyLive/stream/seg/{Uri.EscapeDataString("http://origin.invalid/hls/seg_003.ts")}", rewritten);
    }

    [Theory]
    [InlineData("http://tv.invalid:8080/user/pass/123", true)]
    [InlineData("http://tv.invalid/live/user/pass/123.ts", true)]
    [InlineData("http://radio.invalid/stream", false)]
    [InlineData("http://radio.invalid:8000/music/rock/high.mp3", false)]
    [InlineData("", false)]
    public void IsAccountStream_KnowsProviderAddresses(string url, bool expected) =>
        Assert.Equal(expected, StreamProxyService.IsAccountStream(url));

    [Fact]
    public async Task ProxyAsync_PassesAStationOnWhenAPlaylistWasExpected()
    {
        var context = new DefaultHttpContext();
        using var output = new MemoryStream();
        context.Response.Body = output;
        var sound = Enumerable.Range(0, 5000).Select(i => (byte)i).ToArray();

        await new StreamProxyService(new SoundHttpClientFactory(sound)).ProxyAsync(context, "http://origin.invalid/radio.m3u8");

        Assert.Equal("audio/mpeg", context.Response.ContentType);
        Assert.Equal(sound, output.ToArray());
    }

    private sealed class SoundHttpClientFactory(byte[] sound) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(new Handler(sound));

        private sealed class Handler(byte[] sound) : HttpMessageHandler
        {
            protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
            {
                var content = new ByteArrayContent(sound);
                content.Headers.ContentType = new("audio/mpeg");
                return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = content, RequestMessage = request });
            }
        }
    }

    [Fact]
    public void RegisterAndResolveToken_RoundTripsAndRejectsUnknown()
    {
        var proxy = new StreamProxyService(new StubHttpClientFactory());
        var token = proxy.RegisterSegmentToken("http://origin.invalid/live/seg_001.ts");

        Assert.True(proxy.TryResolveToken(token, out var resolved));
        Assert.Equal("http://origin.invalid/live/seg_001.ts", resolved);
        Assert.False(proxy.TryResolveToken("deadbeef", out _));
        Assert.False(proxy.TryResolveToken("", out _));
    }

    [Theory]
    [InlineData("ac3", true)]
    [InlineData("EAC3", true)]
    [InlineData("ec3", true)]
    [InlineData("ac4", true)]
    [InlineData("dts", true)]
    [InlineData("truehd", true)]
    [InlineData("lpcm", true)]
    [InlineData("wmalossless", true)]
    [InlineData("aac", false)]
    [InlineData("mp3", false)]
    [InlineData("opus", false)]
    [InlineData("flac", false)]
    [InlineData("", false)]
    public void NeedsAudioTranscode_DetectsBrowserIncompatibleCodecs(string codec, bool expected)
    {
        Assert.Equal(expected, StreamProxyService.NeedsAudioTranscode(codec));
    }

    [Theory]
    [InlineData(System.Net.HttpStatusCode.Unauthorized, "text/plain", "auth", "unknown")]
    [InlineData(System.Net.HttpStatusCode.Forbidden, "text/plain", "auth", "unknown")]
    [InlineData(System.Net.HttpStatusCode.NotFound, "text/plain", "not_found", "unknown")]
    [InlineData(System.Net.HttpStatusCode.TooManyRequests, "text/plain", "rate_limit", "unknown")]
    [InlineData(System.Net.HttpStatusCode.BadGateway, "text/plain", "server_error", "unknown")]
    [InlineData(System.Net.HttpStatusCode.ProxyAuthenticationRequired, "text/html", "auth", "unknown")]
    [InlineData((System.Net.HttpStatusCode)456, "text/plain", "auth", "unknown")]
    [InlineData((System.Net.HttpStatusCode)418, "text/plain", "refused", "unknown")]
    [InlineData(System.Net.HttpStatusCode.OK, "text/html", "html_block", "html")]
    [InlineData(System.Net.HttpStatusCode.OK, "application/vnd.apple.mpegurl", "ok", "hls")]
    [InlineData(System.Net.HttpStatusCode.OK, "video/mp2t", "ok", "mpegts")]
    public async Task DiagnoseStreamAsync_ClassifiesFailuresAndRedactsCredentials(
        System.Net.HttpStatusCode status,
        string contentType,
        string expectedKind,
        string expectedFormat)
    {
        var handler = new StubHttpHandler(_ =>
        {
            var resp = new HttpResponseMessage(status)
            {
                Content = new StringContent("stub")
            };
            resp.Content.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue(contentType);
            return resp;
        });
        var proxy = new StreamProxyService(new StubHttpClientFactory(handler));

        var result = await proxy.DiagnoseStreamAsync("http://provider.invalid/live/secretuser/secretpass/123.m3u8?token=supersecret");

        Assert.Equal("http://provider.invalid", result.Host);
        Assert.Equal((int)status, result.HttpStatus);
        Assert.Equal(expectedKind, result.ErrorKind);
        Assert.Equal(expectedFormat, result.DetectedFormat);
        Assert.DoesNotContain("secretuser", result.Host + result.FriendlyMessage);
        Assert.DoesNotContain("secretpass", result.Host + result.FriendlyMessage);
        Assert.DoesNotContain("supersecret", result.Host + result.FriendlyMessage);
    }

    [Theory]
    [InlineData("", "video/mp2t", "no_data")]
    [InlineData("<html>Subscription expired</html>", "video/mp2t", "html_block")]
    [InlineData("#EXTM3U\n#EXT-X-VERSION:3\n", "application/vnd.apple.mpegurl", "no_data")]
    public async Task DiagnoseStreamAsync_LooksAtTheContentOfASuccessfulAnswer(string body, string contentType, string expectedKind)
    {
        var handler = new StubHttpHandler(_ => Answer(System.Net.HttpStatusCode.OK, body, contentType));
        var proxy = new StreamProxyService(new StubHttpClientFactory(handler));

        var result = await proxy.DiagnoseStreamAsync("http://provider.invalid/live/1.ts");

        Assert.Equal(expectedKind, result.ErrorKind);
    }

    [Theory]
    [InlineData(407, "auth")]
    [InlineData(200, "ok")]
    public async Task DiagnoseStreamAsync_FollowsAPlaylistToItsNewestSegment(int segmentStatus, string expectedKind)
    {
        List<string> requested = [];
        var handler = new StubHttpHandler(req =>
        {
            requested.Add(req.RequestUri!.AbsolutePath);
            return req.RequestUri.AbsolutePath switch
            {
                "/live/1.m3u8" => Answer(System.Net.HttpStatusCode.OK, "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\nhd/list.m3u8\n", "application/vnd.apple.mpegurl"),
                "/live/hd/list.m3u8" => Answer(System.Net.HttpStatusCode.OK, "#EXTM3U\n#EXTINF:6,\na.ts\n#EXTINF:6,\nb.ts\n", "application/vnd.apple.mpegurl"),
                _ => Answer((System.Net.HttpStatusCode)segmentStatus, "G" + new string('x', 187) + "Gx", "video/mp2t")
            };
        });
        var proxy = new StreamProxyService(new StubHttpClientFactory(handler));

        var result = await proxy.DiagnoseStreamAsync("http://provider.invalid/live/1.m3u8");

        Assert.Equal(["/live/1.m3u8", "/live/hd/list.m3u8", "/live/hd/b.ts"], requested);
        Assert.Equal(expectedKind, result.ErrorKind);
        Assert.Equal("hls", result.DetectedFormat);
    }

    [Fact]
    public async Task ProxyAsync_NeverPasses407OrTheProvidersErrorPageToTheBrowser()
    {
        var handler = new StubHttpHandler(_ => Answer(System.Net.HttpStatusCode.ProxyAuthenticationRequired, "<script>evil()</script>", "text/html"));
        var proxy = new StreamProxyService(new StubHttpClientFactory(handler));
        var context = new DefaultHttpContext();
        using var body = new MemoryStream();
        context.Response.Body = body;
        context.Request.Method = "GET";

        await proxy.ProxyAsync(context, "http://provider.invalid/live/1.ts");

        Assert.Equal(403, context.Response.StatusCode);
        Assert.Equal("407", context.Response.Headers["X-JellyLive-Upstream-Status"]);
        Assert.Equal(0, body.Length);
    }

    private static HttpResponseMessage Answer(System.Net.HttpStatusCode status, string body, string contentType)
    {
        var response = new HttpResponseMessage(status) { Content = new StringContent(body) };
        response.Content.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue(contentType);
        return response;
    }

    [Fact]
    public async Task DiagnoseStreamAsync_HandlesNetworkErrorAndInvalidScheme()
    {
        var failing = new StubHttpHandler(_ => throw new HttpRequestException("Name or service not known"));
        var proxy = new StreamProxyService(new StubHttpClientFactory(failing));

        var net = await proxy.DiagnoseStreamAsync("http://offline.invalid/live/1.m3u8");
        Assert.False(net.Reachable);
        Assert.Equal("network", net.ErrorKind);

        var bad = await proxy.DiagnoseStreamAsync("file:///etc/passwd");
        Assert.False(bad.Reachable);
        Assert.Equal("invalid_url", bad.ErrorKind);
    }

    [Fact]
    public void ParseFfmpegDurationSeconds_ExtractsValidDuration()
    {
        var secs = StreamProxyService.ParseFfmpegDurationSeconds("  Duration: 01:35:12.50, start: 0.000000, bitrate: 2100 kb/s");
        Assert.NotNull(secs);
        Assert.Equal(5712.5, secs!.Value, 2);
        Assert.Null(StreamProxyService.ParseFfmpegDurationSeconds("Duration: N/A, bitrate: N/A"));
    }

    [Fact]
    public void HlsPictureArguments_CopiesThePictureUnlessAskedToConvertIt()
    {
        Assert.Equal(["-c:v", "copy"], StreamProxyService.HlsPictureArguments(convertPicture: false));

        var converted = StreamProxyService.HlsPictureArguments(convertPicture: true);
        Assert.Contains("libx264", converted);
        Assert.Contains(converted, a => a.StartsWith("yadif", StringComparison.Ordinal));
        Assert.DoesNotContain("copy", converted);
    }

    private sealed class StubHttpClientFactory(HttpMessageHandler? handler = null) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name)
            => handler is null ? new HttpClient() : new HttpClient(handler, disposeHandler: false);
    }

    private sealed class StubHttpHandler(Func<HttpRequestMessage, HttpResponseMessage> responder) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
            => Task.FromResult(responder(request));
    }

    [Theory]
    [InlineData("video/x-matroska", null, true)]
    [InlineData("video/x-msvideo", "0", true)]
    [InlineData("video/x-matroska", "1", false)]
    [InlineData("video/mp4", null, false)]
    public void NeedsConversion_LeavesTheFileAloneForPlayersThatCanJumpInIt(string contentType, string? original, bool expected)
    {
        Assert.Equal(expected, StreamProxyService.NeedsConversion(contentType, original));
    }
}
