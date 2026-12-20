namespace Jellyfin.Plugin.JellyLive.Tests;

public sealed class M3uSourceClientTests
{
    [Fact]
    public void Parse_ExtractsCategoriesLogosNumbersAndStableIds()
    {
        const string m3u = """
            #EXTM3U
            #EXTINF:-1 tvg-id="bbc1.uk" tvg-chno="1" tvg-logo="http://img/bbc.png" group-title="UK",BBC One HD
            http://stream.invalid/1.m3u8
            #EXTINF:-1 tvg-chno="2",Orphan Channel
            http://stream.invalid/2.ts
            """;

        var first = M3uSourceClient.Parse("src1", m3u);
        var second = M3uSourceClient.Parse("src1", m3u);

        Assert.Equal(2, first.Categories.Count);
        Assert.Equal(["UK", "Uncategorized"], first.Categories.Select(c => c.Name).ToArray());
        Assert.Equal(2, first.Channels.Count);
        Assert.Equal("bbc1.uk", first.Channels[0].TvgId);
        Assert.Equal("1", first.Channels[0].Number);
        Assert.Equal("http://img/bbc.png", first.Channels[0].LogoUrl);
        Assert.Equal("http://stream.invalid/1.m3u8", first.Channels[0].StreamUrl);
        Assert.Equal(first.Channels[0].Id, second.Channels[0].Id);
        Assert.Equal("Uncategorized", first.Categories.First(c => c.Id == first.Channels[1].CategoryId).Name);
    }

    [Fact]
    public async Task TestAsync_LoadsLocalTempFileAndReportsCount()
    {
        var tempFile = Path.Combine(Path.GetTempPath(), $"jl-m3u-{Guid.NewGuid():N}.m3u");
        try
        {
            await File.WriteAllTextAsync(tempFile, "#EXTM3U\n#EXTINF:-1 group-title=\"News\",CNN\nhttp://s/1\n");
            var client = new M3uSourceClient(new StubHttpClientFactory());
            var result = await client.TestAsync(new IptvSourceConfig { Id = "s1", Type = IptvSourceType.M3u, Url = tempFile });
            Assert.True(result.Ok);
            Assert.Equal(1, result.ChannelCount);
        }
        finally
        {
            if (File.Exists(tempFile)) File.Delete(tempFile);
        }
    }

    private sealed class StubHttpClientFactory : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new();
    }
}
