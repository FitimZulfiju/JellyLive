namespace Jellyfin.Plugin.JellyLive.Tests;

public sealed class IndexHtmlTransformerTests
{
    private const string SampleHtml = "<!doctype html><html><head></head><body><div id=\"app\"></div></body></html>";

    [Fact]
    public void Transform_InjectsCssAndJsIntoHtmlOnce()
    {
        var first = IndexHtmlTransformer.Transform(SampleHtml);
        Assert.Contains("<!-- JellyLive-UI -->", first);
        Assert.Contains("/JellyLive/app.css?v=", first);
        Assert.Contains("/JellyLive/app.js?v=", first);
        Assert.True(first.IndexOf("<!-- JellyLive-UI -->", StringComparison.Ordinal) < first.IndexOf("</body>", StringComparison.Ordinal));

        var second = IndexHtmlTransformer.Transform(first);
        Assert.Equal(first, second);
    }

    [Fact]
    public void Transform_AcceptsJObjectAndPocoPayloads()
    {
        var fromLower = IndexHtmlTransformer.Transform(new JObject { ["contents"] = SampleHtml });
        Assert.Contains("<!-- JellyLive-UI -->", fromLower);

        var fromUpper = IndexHtmlTransformer.Transform(new JObject { ["Contents"] = SampleHtml });
        Assert.Contains("<!-- JellyLive-UI -->", fromUpper);

        var fromPoco = IndexHtmlTransformer.Transform(new { Contents = SampleHtml });
        Assert.Contains("<!-- JellyLive-UI -->", fromPoco);
    }

    [Fact]
    public void Transform_RefusesToInjectIntoNonHtmlChunks()
    {
        const string jsChunk = "self.webpackChunk = '</body>'; console.log('not html');";
        Assert.Equal(jsChunk, IndexHtmlTransformer.Transform(jsChunk));
        Assert.Equal(string.Empty, IndexHtmlTransformer.Transform(string.Empty));
    }
}
