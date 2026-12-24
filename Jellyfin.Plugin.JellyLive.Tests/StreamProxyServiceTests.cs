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
            """;

        var rewritten = StreamProxyService.RewriteHlsPlaylist(
            playlist,
            "http://origin.invalid/live/playlist.m3u8",
            url => $"/JellyLive/stream/seg/{Uri.EscapeDataString(url)}");

        Assert.Contains($"URI=\"/JellyLive/stream/seg/{Uri.EscapeDataString("http://origin.invalid/live/keys/enc.key")}\"", rewritten);
        Assert.Contains($"/JellyLive/stream/seg/{Uri.EscapeDataString("http://origin.invalid/live/seg_001.ts")}", rewritten);
        Assert.Contains($"/JellyLive/stream/seg/{Uri.EscapeDataString("http://cdn.invalid/live/seg_002.ts?token=abc")}", rewritten);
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
}
