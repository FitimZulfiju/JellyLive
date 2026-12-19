using System.IO.Compression;
using System.Net;
using System.Text;
using Jellyfin.Plugin.JellyLive.Services;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace Jellyfin.Plugin.JellyLive.Tests;

public sealed class XmltvEpgServiceTests
{
    [Theory]
    [InlineData("UK: BBC One FHD HEVC", "bbc one")]
    [InlineData("US| ESPN HD 60FPS", "espn")]
    [InlineData("SRB: PINK M VIP", "pink m")]
    [InlineData("CRO: HBO 2 UHD 4K", "hbo 2")]
    [InlineData("  Sky   Sports   Main   RAW   H265  ", "sky sports main")]
    [InlineData("Discovery Channel SD Backup", "discovery channel")]
    [InlineData("Simple Name", "simple name")]
    [InlineData("", "")]
    public void NormalizeChannelKey_StripsPrefixesAndQualitySuffixes(string input, string expected)
    {
        Assert.Equal(expected, XmltvEpgService.NormalizeChannelKey(input));
    }

    [Fact]
    public async Task GetEpgAsync_ReturnsEmptySnapshotWhenNoFallbackUrlsConfigured()
    {
        var service = new XmltvEpgService(new StubHttpClientFactory(_ => new HttpResponseMessage(HttpStatusCode.OK)), NullLogger<XmltvEpgService>.Instance);
        var snap = await service.GetEpgAsync(forceRefresh: true);

        Assert.Equal(0, snap.FeedCount);
        Assert.Equal(0, snap.MatchedChannelCount);
        Assert.Equal(0, snap.ProgramCount);
        Assert.Empty(snap.ByNormalizedName);
    }

    [Fact]
    public async Task ParseFeedAsync_ParsesPlainXmlAndGzipXml_FiltersWindowAndSorts()
    {
        var now = DateTimeOffset.UtcNow;
        var inWindowStart = now.AddMinutes(-15).ToString("yyyyMMddHHmmss +0000");
        var inWindowEnd = now.AddMinutes(45).ToString("yyyyMMddHHmmss +0000");
        var laterStart = now.AddMinutes(45).ToString("yyyyMMddHHmmss +0000");
        var laterEnd = now.AddMinutes(105).ToString("yyyyMMddHHmmss +0000");
        var oldStart = now.AddHours(-10).ToString("yyyyMMddHHmmss +0000");
        var oldEnd = now.AddHours(-8).ToString("yyyyMMddHHmmss +0000");

        var xml = $"""
            <?xml version="1.0" encoding="utf-8"?>
            <tv>
              <channel id="ch1.uk">
                <display-name>UK: BBC One HD</display-name>
              </channel>
              <programme start="{laterStart}" stop="{laterEnd}" channel="ch1.uk">
                <title>Later Show</title>
                <desc>Second show</desc>
              </programme>
              <programme start="{inWindowStart}" stop="{inWindowEnd}" channel="ch1.uk">
                <title>Now Show</title>
                <desc>Currently airing</desc>
              </programme>
              <programme start="{oldStart}" stop="{oldEnd}" channel="ch1.uk">
                <title>Expired Show</title>
              </programme>
              <programme start="{inWindowStart}" stop="{inWindowEnd}" channel="ch1.uk">
                <title>   </title>
              </programme>
              <programme start="not-a-date" stop="{inWindowEnd}" channel="ch1.uk">
                <title>Bad Date Show</title>
              </programme>
            </tv>
            """;

        using var gzBuffer = new MemoryStream();
        await using (var gz = new GZipStream(gzBuffer, CompressionMode.Compress, leaveOpen: true))
        {
            await gz.WriteAsync(Encoding.UTF8.GetBytes(xml));
        }

        var gzBytes = gzBuffer.ToArray();
        var handler = new StubHttpClientFactory(req =>
        {
            if (req.RequestUri!.AbsolutePath.EndsWith(".gz", StringComparison.OrdinalIgnoreCase))
            {
                return new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new ByteArrayContent(gzBytes)
                };
            }

            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(xml, Encoding.UTF8, "application/xml")
            };
        });

        // Invoke private ParseFeedAsync via reflection so we don't mutate Plugin.Instance globally
        var service = new XmltvEpgService(handler, NullLogger<XmltvEpgService>.Instance);
        var method = typeof(XmltvEpgService).GetMethod(
            "ParseFeedAsync",
            System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic);
        Assert.NotNull(method);

        foreach (var testUrl in new[] { "http://example.invalid/epg.xml", "http://example.invalid/epg.xml.gz" })
        {
            var byName = new Dictionary<string, List<EpgProgramDto>>(StringComparer.OrdinalIgnoreCase);
            var count = await (Task<int>)method.Invoke(
                service,
                [testUrl, now.AddHours(-2), now.AddHours(12), byName, CancellationToken.None])!;

            Assert.Equal(2, count);
            Assert.True(byName.ContainsKey("bbc one"));
            var list = byName["bbc one"];
            list.Sort((a, b) => a.StartDate.CompareTo(b.StartDate));
            Assert.Equal(["Now Show", "Later Show"], list.Select(p => p.Title).ToArray());
            Assert.Equal("Currently airing", list[0].Overview);
        }
    }

    [Fact]
    public async Task ParseFeedAsync_CapsAt24ProgramsPerChannelKey()
    {
        var now = DateTimeOffset.UtcNow;
        var sb = new StringBuilder();
        sb.Append("""<?xml version="1.0" encoding="utf-8"?><tv><channel id="cap"><display-name>Cap TV</display-name></channel>""");
        for (var i = 0; i < 30; i++)
        {
            var s = now.AddMinutes(i * 10).ToString("yyyyMMddHHmmss +0000");
            var e = now.AddMinutes((i + 1) * 10).ToString("yyyyMMddHHmmss +0000");
            sb.Append($"""<programme start="{s}" stop="{e}" channel="cap"><title>Show {i}</title></programme>""");
        }
        sb.Append("</tv>");

        var xml = sb.ToString();
        var service = new XmltvEpgService(
            new StubHttpClientFactory(_ => new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(xml, Encoding.UTF8, "application/xml")
            }),
            NullLogger<XmltvEpgService>.Instance);

        var method = typeof(XmltvEpgService).GetMethod(
            "ParseFeedAsync",
            System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic);
        Assert.NotNull(method);

        var byName = new Dictionary<string, List<EpgProgramDto>>(StringComparer.OrdinalIgnoreCase);
        await (Task<int>)method.Invoke(
            service,
            ["http://example.invalid/cap.xml", now.AddHours(-2), now.AddHours(12), byName, CancellationToken.None])!;

        Assert.Equal(24, byName["cap tv"].Count);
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
