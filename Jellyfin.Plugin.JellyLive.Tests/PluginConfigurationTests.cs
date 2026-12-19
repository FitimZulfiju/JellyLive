namespace Jellyfin.Plugin.JellyLive.Tests;

public sealed class PluginConfigurationTests
{
    [Fact]
    public void Defaults_AreExpected()
    {
        var cfg = new PluginConfiguration();

        Assert.True(cfg.Enabled);
        Assert.True(cfg.ReplaceDefaultLiveTvView);
        Assert.Equal("live", cfg.DefaultTab);
        Assert.True(cfg.ShowVodTab);
        Assert.Equal("iptv_only", cfg.VodLibraryMode);
        Assert.Equal(string.Empty, cfg.CustomVodLibraries);
        Assert.True(cfg.ShowEpgTab);
        Assert.Equal(30, cfg.CategoryCacheMinutes);
        Assert.Equal(string.Empty, cfg.PinnedCategories);
        Assert.Equal(string.Empty, cfg.FallbackXmltvUrls);
        Assert.Equal(120, cfg.EpgCacheMinutes);
    }
}
