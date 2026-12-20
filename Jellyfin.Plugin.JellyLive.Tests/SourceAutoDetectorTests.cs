namespace Jellyfin.Plugin.JellyLive.Tests;

public sealed class SourceAutoDetectorTests
{
    [Theory]
    [InlineData("http://provider.invalid:8080/get.php?username=alice&password=pw123&type=m3u_plus&output=ts", "http://provider.invalid:8080", "alice", "pw123")]
    [InlineData("https://provider.invalid/player_api.php?username=bob&password=secret", "https://provider.invalid", "bob", "secret")]
    [InlineData("http://provider.invalid:80/xmltv.php?username=carol&password=pass", "http://provider.invalid", "carol", "pass")]
    public void Detect_ConvertsXtreamUrlsToXtreamType(string input, string expectedUrl, string expectedUser, string expectedPass)
    {
        var det = SourceAutoDetector.Detect(input);
        Assert.Equal(IptvSourceType.Xtream, det.Type);
        Assert.Equal(expectedUrl, det.NormalizedUrl);
        Assert.Equal(expectedUser, det.Username);
        Assert.Equal(expectedPass, det.Password);
    }

    [Theory]
    [InlineData("http://portal.invalid/c")]
    [InlineData("http://portal.invalid/c/")]
    [InlineData("http://portal.invalid/portal.php")]
    [InlineData("http://portal.invalid/server/load.php")]
    public void Detect_RecognizesStalkerPortals(string input)
    {
        var det = SourceAutoDetector.Detect(input);
        Assert.Equal(IptvSourceType.Stalker, det.Type);
    }

    [Fact]
    public void Detect_ParsesMultiLineStalkerAndXtreamBlocks()
    {
        var stalkerBlock = "Portal : http://portal.invalid:80/c/\nMAC Addr: 00-1a-79-00-c9-b9";
        var s = SourceAutoDetector.Detect(stalkerBlock);
        Assert.Equal(IptvSourceType.Stalker, s.Type);
        Assert.Equal("http://portal.invalid:80/c/", s.NormalizedUrl);
        Assert.Equal("00:1A:79:00:C9:B9", s.MacAddress);

        var xtreamBlock = "Server: http://xt.invalid:8080\nUsername: alice\nPassword: secret";
        var x = SourceAutoDetector.Detect(xtreamBlock);
        Assert.Equal(IptvSourceType.Xtream, x.Type);
        Assert.Equal("http://xt.invalid:8080", x.NormalizedUrl);
        Assert.Equal("alice", x.Username);
        Assert.Equal("secret", x.Password);
    }

    [Theory]
    [InlineData("https://example.invalid/playlist.m3u")]
    [InlineData("https://example.invalid/list.m3u8?token=abc")]
    [InlineData("/data/playlist.m3u")]
    public void Detect_LeavesPlainM3uAsM3u(string input)
    {
        var det = SourceAutoDetector.Detect(input);
        Assert.Equal(IptvSourceType.M3u, det.Type);
    }

    [Fact]
    public async Task M3uTestAsync_ReturnsHelpfulXtreamHintOn404ForGetPhpUrl()
    {
        var client = new M3uSourceClient(new StubHttpClientFactory(_ => new HttpResponseMessage(HttpStatusCode.NotFound)));
        var res = await client.TestAsync(new IptvSourceConfig
        {
            Id = "m1",
            Name = "Raw",
            Type = IptvSourceType.M3u,
            Url = "http://provider.invalid:80/get.php?username=alice&password=pw&type=m3u_plus&output=ts"
        });

        Assert.False(res.Ok);
        Assert.Contains("Xtream Codes", res.Message);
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
