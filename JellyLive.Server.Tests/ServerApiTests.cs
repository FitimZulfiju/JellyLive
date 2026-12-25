using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace JellyLive.Server.Tests;

public sealed class ServerApiTests : IClassFixture<WebApplicationFactory<Program>>
{
    private readonly HttpClient _client;

    public ServerApiTests(WebApplicationFactory<Program> factory)
    {
        var tmpDir = Path.Combine(Path.GetTempPath(), $"jellylive-srv-tests-{Guid.NewGuid():N}");
        Directory.CreateDirectory(tmpDir);
        Environment.SetEnvironmentVariable("JELLYLIVE_DATA_DIR", tmpDir);
        _client = factory.CreateClient();
    }

    [Fact]
    public async Task Health_ReturnsHealthy()
    {
        var resp = await _client.GetAsync("/health");
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);

        using var doc = JsonDocument.Parse(await resp.Content.ReadAsStringAsync());
        Assert.Equal("healthy", doc.RootElement.GetProperty("status").GetString());
        Assert.Equal("JellyLive.Server", doc.RootElement.GetProperty("service").GetString());
    }

    [Fact]
    public async Task ApiInfo_ReturnsCapabilitiesAndCorsHeaders()
    {
        using var req = new HttpRequestMessage(HttpMethod.Get, "/api/info");
        req.Headers.Add("Origin", "http://localhost:5173");

        var resp = await _client.SendAsync(req);
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        Assert.True(resp.Headers.TryGetValues("Access-Control-Allow-Origin", out var origins));
        Assert.Contains("*", origins);

        using var doc = JsonDocument.Parse(await resp.Content.ReadAsStringAsync());
        Assert.Equal("1.0", doc.RootElement.GetProperty("apiVersion").GetString());
        var caps = doc.RootElement.GetProperty("capabilities");
        Assert.True(caps.GetProperty("live").GetBoolean());
        Assert.True(caps.GetProperty("vod").GetBoolean());
        Assert.True(caps.GetProperty("series").GetBoolean());
        Assert.True(caps.GetProperty("stalkerSeries").GetBoolean());
        Assert.True(caps.GetProperty("diagnostics").GetBoolean());
        Assert.True(caps.GetProperty("duration").GetBoolean());
    }

    [Fact]
    public async Task Detect_IdentifiesM3uXtreamAndStalker()
    {
        var m3uResp = await _client.PostAsJsonAsync("/api/sources/detect", new { raw = "https://example.com/list.m3u" });
        Assert.Equal(HttpStatusCode.OK, m3uResp.StatusCode);
        using (var doc = JsonDocument.Parse(await m3uResp.Content.ReadAsStringAsync()))
        {
            Assert.Equal("M3u", doc.RootElement.GetProperty("typeName").GetString());
        }

        var stalkerResp = await _client.PostAsJsonAsync("/api/sources/detect", new
        {
            raw = "Portal: http://portal.example:8080/c/\nMAC: 00:1A:79:11:22:33"
        });
        Assert.Equal(HttpStatusCode.OK, stalkerResp.StatusCode);
        using (var doc = JsonDocument.Parse(await stalkerResp.Content.ReadAsStringAsync()))
        {
            Assert.Equal("Stalker", doc.RootElement.GetProperty("typeName").GetString());
            Assert.Equal("00:1A:79:11:22:33", doc.RootElement.GetProperty("macAddress").GetString());
        }
    }

    [Fact]
    public async Task MissingSource_DurationReturnsNullAndDiagnoseReturnsNotFound()
    {
        var durResp = await _client.GetAsync("/api/stream/nonexistent/vod/1/duration");
        Assert.Equal(HttpStatusCode.OK, durResp.StatusCode);
        using var doc = JsonDocument.Parse(await durResp.Content.ReadAsStringAsync());
        Assert.Equal(JsonValueKind.Null, doc.RootElement.GetProperty("duration").ValueKind);

        var diagResp = await _client.GetAsync("/api/stream/nonexistent/live/1/diagnose");
        Assert.Equal(HttpStatusCode.NotFound, diagResp.StatusCode);
    }

    [Fact]
    public async Task Sources_ListsEmptyWithoutCrash()
    {
        var resp = await _client.GetAsync("/api/sources");
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        using var doc = JsonDocument.Parse(await resp.Content.ReadAsStringAsync());
        Assert.Equal(JsonValueKind.Array, doc.RootElement.GetProperty("sources").ValueKind);
    }
}
