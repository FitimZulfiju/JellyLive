namespace Jellyfin.Plugin.JellyLive.Tests;

public sealed class JellyLiveControllerTests
{
    private static JellyLiveController CreateController(LiveTvOptions? liveTv = null)
    {
        var httpFactory = new StubHttpClientFactory();
        var catSvc = new M3uCategoryService(
            new FakeConfigurationManager(liveTv ?? new LiveTvOptions()),
            httpFactory,
            NullLogger<M3uCategoryService>.Instance);
        var epgSvc = new XmltvEpgService(httpFactory, NullLogger<XmltvEpgService>.Instance);
        return new JellyLiveController(catSvc, epgSvc)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
        };
    }

    [Fact]
    public void EmbeddedAssets_AreServedWithExpectedContentTypesAndNoCacheHeader()
    {
        var controller = CreateController();

        var js = Assert.IsType<FileStreamResult>(controller.GetScript());
        Assert.Equal("application/javascript; charset=utf-8", js.ContentType);
        Assert.True(js.FileStream.Length > 1000);
        Assert.Equal("no-cache, must-revalidate", controller.Response.Headers.CacheControl.ToString());
        js.FileStream.Dispose();

        controller.Response.Headers.Clear();
        var css = Assert.IsType<FileStreamResult>(controller.GetStyles());
        Assert.Equal("text/css; charset=utf-8", css.ContentType);
        Assert.True(css.FileStream.Length > 1000);
        css.FileStream.Dispose();

        controller.Response.Headers.Clear();
        var logo = Assert.IsType<FileStreamResult>(controller.GetLogo());
        Assert.Equal("image/png", logo.ContentType);
        Assert.True(logo.FileStream.Length > 100);
        logo.FileStream.Dispose();

        foreach (var name in new[] { "symbols", "symbols-more" })
        {
            controller.Response.Headers.Clear();
            var font = Assert.IsType<FileStreamResult>(controller.GetFont(name));
            Assert.Equal("font/woff2", font.ContentType);
            Assert.True(font.FileStream.Length > 10000);
            font.FileStream.Dispose();
            Assert.Contains($"fonts/{name}.woff2", Encoding.UTF8.GetString(ReadStyles(controller)), StringComparison.Ordinal);
        }

        Assert.IsType<NotFoundResult>(controller.GetFont("other"));
    }

    private static byte[] ReadStyles(JellyLiveController controller)
    {
        using var styles = Assert.IsType<FileStreamResult>(controller.GetStyles()).FileStream;
        using var copy = new MemoryStream();
        styles.CopyTo(copy);
        return copy.ToArray();
    }

    [Fact]
    public async Task ApiEndpoints_ReturnOkPayloadsWithExpectedShapes()
    {
        var controller = CreateController();

        Assert.IsType<OkObjectResult>(await controller.GetBootstrap(CancellationToken.None));
        Assert.IsType<OkObjectResult>(await controller.GetStatus(CancellationToken.None));
        Assert.IsType<OkObjectResult>(await controller.GetFallbackEpg(null, CancellationToken.None));
        Assert.IsType<OkObjectResult>(await controller.GetFallbackEpg("BBC One|HBO 2", CancellationToken.None));
        Assert.IsType<OkObjectResult>(await controller.RefreshCategories(CancellationToken.None));
        Assert.IsType<OkObjectResult>(await controller.RefreshEpg(CancellationToken.None));
    }

    private sealed class StubHttpClientFactory : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new();
    }

    private sealed class FakeConfigurationManager(LiveTvOptions liveTv) : IConfigurationManager
    {
        public BaseApplicationConfiguration CommonConfiguration => throw new NotImplementedException();
        public IApplicationPaths CommonApplicationPaths => throw new NotImplementedException();
        public event EventHandler<ConfigurationUpdateEventArgs>? NamedConfigurationUpdated { add { } remove { } }
        public event EventHandler<ConfigurationUpdateEventArgs>? NamedConfigurationUpdating { add { } remove { } }
        public event EventHandler<EventArgs>? ConfigurationUpdated { add { } remove { } }
        public object GetConfiguration(string key) => liveTv;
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
