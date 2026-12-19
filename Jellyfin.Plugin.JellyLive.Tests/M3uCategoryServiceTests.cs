using System.Net;
using System.Text;
using Jellyfin.Plugin.JellyLive.Services;
using MediaBrowser.Common.Configuration;
using MediaBrowser.Model.Configuration;
using MediaBrowser.Model.LiveTv;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace Jellyfin.Plugin.JellyLive.Tests;

public sealed class M3uCategoryServiceTests
{
    [Theory]
    [InlineData("  BBC   One  HD ", "BBC One HD")]
    [InlineData("Sports\t\t1", "Sports 1")]
    [InlineData("", "")]
    [InlineData("   ", "")]
    public void NormalizeName_CollapsesWhitespace(string input, string expected)
    {
        Assert.Equal(expected, M3uCategoryService.NormalizeName(input));
    }

    [Fact]
    public async Task GetCategoriesAsync_ParsesLocalM3uFile_MapsCategoriesNumbersAndNames()
    {
        var tempFile = Path.Combine(Path.GetTempPath(), $"jellylive-test-{Guid.NewGuid():N}.m3u");
        try
        {
            await File.WriteAllTextAsync(tempFile, """
                #EXTM3U
                #EXTINF:-1 tvg-chno="1" tvg-name="BBC One" group-title="UK Entertainment",BBC One HD
                http://example.invalid/1
                #EXTINF:-1 tvg-chno="2" tvg-name="Sky Sports" group-title="Sports",Sky Sports Main
                http://example.invalid/2
                #EXTINF:-1 tvg-chno="3" tvg-name="No Group",Orphan Channel
                http://example.invalid/3
                """);

            var config = new FakeConfigurationManager(new LiveTvOptions
            {
                TunerHosts =
                [
                    new TunerHostInfo { Type = "m3u", Url = tempFile },
                    new TunerHostInfo { Type = "hdhomerun", Url = "http://ignored.invalid" }
                ]
            });

            var service = new M3uCategoryService(
                config,
                new StubHttpClientFactory(),
                NullLogger<M3uCategoryService>.Instance);

            var snap = await service.GetCategoriesAsync(forceRefresh: true);

            Assert.Equal(3, snap.ChannelCount);
            Assert.Equal(["Sports", "UK Entertainment", "Uncategorized"], snap.Categories);
            Assert.Equal("UK Entertainment", snap.ByNumber["1"]);
            Assert.Equal("Sports", snap.ByNumber["2"]);
            Assert.Equal("Uncategorized", snap.ByNumber["3"]);
            Assert.Equal("UK Entertainment", snap.ByName["BBC One"]);
            Assert.Equal("UK Entertainment", snap.ByName["BBC One HD"]);
            Assert.Equal("Sports", snap.ByName["Sky Sports Main"]);
            Assert.Equal("Uncategorized", snap.ByName["Orphan Channel"]);

            // Cached call returns same snapshot instance
            var cached = await service.GetCategoriesAsync(forceRefresh: false);
            Assert.Same(snap, cached);
        }
        finally
        {
            if (File.Exists(tempFile)) File.Delete(tempFile);
        }
    }

    [Fact]
    public async Task GetCategoriesAsync_SupportsHttpTunerAndSurvivesPartialFailure()
    {
        var m3uBody = """
            #EXTM3U
            #EXTINF:-1 tvg-chno="10" tvg-name="CNN" group-title="News",CNN HD
            http://example.invalid/10
            #EXTINF:-1 tvg-chno="10" tvg-name="Duplicate" group-title="Other",Duplicate CH
            http://example.invalid/dup
            """;

        var httpFactory = new StubHttpClientFactory(req =>
        {
            if (req.RequestUri!.Host == "bad.invalid")
            {
                return new HttpResponseMessage(HttpStatusCode.InternalServerError);
            }

            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(m3uBody, Encoding.UTF8, "text/plain")
            };
        });

        var config = new FakeConfigurationManager(new LiveTvOptions
        {
            TunerHosts =
            [
                new TunerHostInfo { Type = "m3u", Url = "http://bad.invalid/fail.m3u" },
                new TunerHostInfo { Type = "m3u", Url = "http://good.invalid/ok.m3u" }
            ]
        });

        var service = new M3uCategoryService(config, httpFactory, NullLogger<M3uCategoryService>.Instance);
        var snap = await service.GetCategoriesAsync(forceRefresh: true);

        Assert.Equal(2, snap.ChannelCount);
        Assert.Equal("News", snap.ByNumber["10"]); // first-wins on duplicate channel number
        Assert.Contains("News", snap.Categories);
        Assert.Contains("Other", snap.Categories);
    }

    [Fact]
    public async Task GetCategoriesAsync_HandlesMissingFileGracefully()
    {
        var config = new FakeConfigurationManager(new LiveTvOptions
        {
            TunerHosts = [new TunerHostInfo { Type = "m3u", Url = Path.Combine(Path.GetTempPath(), $"missing-{Guid.NewGuid():N}.m3u") }]
        });

        var service = new M3uCategoryService(
            config,
            new StubHttpClientFactory(),
            NullLogger<M3uCategoryService>.Instance);

        var snap = await service.GetCategoriesAsync(forceRefresh: true);
        Assert.Equal(0, snap.ChannelCount);
        Assert.Empty(snap.Categories);
    }

    private sealed class StubHttpClientFactory(Func<HttpRequestMessage, HttpResponseMessage>? responder = null) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) =>
            responder is null ? new HttpClient() : new HttpClient(new StubHandler(responder));
    }

    private sealed class StubHandler(Func<HttpRequestMessage, HttpResponseMessage> responder) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
            => Task.FromResult(responder(request));
    }

    private sealed class FakeConfigurationManager : IConfigurationManager
    {
        private readonly object _liveTv;

        public FakeConfigurationManager(LiveTvOptions liveTv)
        {
            _liveTv = liveTv;
        }

        public BaseApplicationConfiguration CommonConfiguration => throw new NotImplementedException();
        public IApplicationPaths CommonApplicationPaths => throw new NotImplementedException();
        public event EventHandler<ConfigurationUpdateEventArgs>? NamedConfigurationUpdated { add { } remove { } }
        public event EventHandler<ConfigurationUpdateEventArgs>? NamedConfigurationUpdating { add { } remove { } }
        public event EventHandler<EventArgs>? ConfigurationUpdated { add { } remove { } }

        public object GetConfiguration(string key) => _liveTv;
        public Type GetConfigurationType(string key) => typeof(LiveTvOptions);
        public void ReplaceConfiguration(BaseApplicationConfiguration newConfiguration) => throw new NotImplementedException();
        public void SaveConfiguration() => throw new NotImplementedException();
        public void SaveConfiguration(string key, object configuration) => throw new NotImplementedException();
        public void AddParts(IEnumerable<IConfigurationFactory> factories) => throw new NotImplementedException();
        public ConfigurationStore[] GetConfigurationStores() => [];
        public void RegisterConfiguration<T>() where T : IConfigurationFactory => throw new NotImplementedException();
        public Task UpdateConfiguration(string key, object configuration) => throw new NotImplementedException();
    }
}
