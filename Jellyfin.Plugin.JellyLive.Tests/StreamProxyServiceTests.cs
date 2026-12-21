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

    private sealed class StubHttpClientFactory : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new();
    }
}
