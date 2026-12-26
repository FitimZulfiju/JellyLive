using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace JellyLive.Server.Tests;

[CollectionDefinition("EnvVar", DisableParallelization = true)]
public sealed class EnvVarCollection { }

[Collection("EnvVar")]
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

[Collection("EnvVar")]
public sealed class ServerAuthTests
{
    [Fact]
    public async Task MultiUser_AuthRbacAndSyncedState_WorkEndToEnd()
    {
        var tmpDir = Path.Combine(Path.GetTempPath(), $"jellylive-auth-tests-{Guid.NewGuid():N}");
        Directory.CreateDirectory(tmpDir);
        var prevDir = Environment.GetEnvironmentVariable("JELLYLIVE_DATA_DIR");
        var prevToken = Environment.GetEnvironmentVariable("JELLYLIVE_ADMIN_TOKEN");
        Environment.SetEnvironmentVariable("JELLYLIVE_DATA_DIR", tmpDir);
        Environment.SetEnvironmentVariable("JELLYLIVE_ADMIN_TOKEN", null);

        try
        {
            await using var factory = new WebApplicationFactory<Program>();
            using var client = factory.CreateClient();

            // 1. Fresh server reports uninitialized
            var status0 = await client.GetFromJsonAsync<JsonElement>("/api/auth/status");
            Assert.False(status0.GetProperty("initialized").GetBoolean());
            Assert.True(status0.GetProperty("allowBootstrap").GetBoolean());

            // 2. First-run setup creates admin
            var setupResp = await client.PostAsJsonAsync("/api/auth/setup", new
            {
                username = "admin",
                password = "strongpassword123",
                deviceName = "test-suite"
            });
            Assert.Equal(HttpStatusCode.OK, setupResp.StatusCode);
            var setupJson = await setupResp.Content.ReadFromJsonAsync<JsonElement>();
            var adminToken = setupJson.GetProperty("token").GetString()!;
            Assert.Equal("admin", setupJson.GetProperty("user").GetProperty("role").GetString());

            // 3. Second setup attempt is rejected with 409
            var setup2 = await client.PostAsJsonAsync("/api/auth/setup", new
            {
                username = "hacker",
                password = "strongpassword123"
            });
            Assert.Equal(HttpStatusCode.Conflict, setup2.StatusCode);

            // 4. Unauthenticated access is now blocked
            var unauth = await client.GetAsync("/api/sources");
            Assert.Equal(HttpStatusCode.Unauthorized, unauth.StatusCode);

            // 5. Admin creates a viewer user
            using var createUserReq = new HttpRequestMessage(HttpMethod.Post, "/api/users")
            {
                Content = JsonContent.Create(new { username = "alice", password = "viewerpassword123", role = "viewer" })
            };
            createUserReq.Headers.Add("Authorization", $"Bearer {adminToken}");
            var createUserResp = await client.SendAsync(createUserReq);
            Assert.Equal(HttpStatusCode.OK, createUserResp.StatusCode);
            var aliceId = (await createUserResp.Content.ReadFromJsonAsync<JsonElement>())
                .GetProperty("user").GetProperty("id").GetString()!;

            // 5b. Seeded roles are returned from SQLite
            using var rolesReq = new HttpRequestMessage(HttpMethod.Get, "/api/roles");
            rolesReq.Headers.Add("Authorization", $"Bearer {adminToken}");
            var rolesJson = await (await client.SendAsync(rolesReq)).Content.ReadFromJsonAsync<JsonElement>();
            Assert.Equal(4, rolesJson.GetProperty("roles").GetArrayLength());

            // 6. Viewer logs in and cannot access /api/users (403)
            var loginResp = await client.PostAsJsonAsync("/api/auth/login", new
            {
                username = "alice",
                password = "viewerpassword123"
            });
            Assert.Equal(HttpStatusCode.OK, loginResp.StatusCode);
            var viewerToken = (await loginResp.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("token").GetString()!;

            using var forbiddenReq = new HttpRequestMessage(HttpMethod.Get, "/api/users");
            forbiddenReq.Headers.Add("Authorization", $"Bearer {viewerToken}");
            var forbiddenResp = await client.SendAsync(forbiddenReq);
            Assert.Equal(HttpStatusCode.Forbidden, forbiddenResp.StatusCode);

            // 6b. Admin changes alice's role from viewer -> manager
            using var promoteReq = new HttpRequestMessage(HttpMethod.Put, $"/api/users/{aliceId}")
            {
                Content = JsonContent.Create(new { role = "manager" })
            };
            promoteReq.Headers.Add("Authorization", $"Bearer {adminToken}");
            var promoteResp = await client.SendAsync(promoteReq);
            Assert.Equal(HttpStatusCode.OK, promoteResp.StatusCode);
            Assert.Equal("manager", (await promoteResp.Content.ReadFromJsonAsync<JsonElement>())
                .GetProperty("user").GetProperty("role").GetString());

            // 6c. User changes their own password and can log in with the new one
            using var changePwReq = new HttpRequestMessage(HttpMethod.Put, "/api/auth/password")
            {
                Content = JsonContent.Create(new
                {
                    currentPassword = "viewerpassword123",
                    newPassword = "newpassword456"
                })
            };
            changePwReq.Headers.Add("Authorization", $"Bearer {viewerToken}");
            Assert.Equal(HttpStatusCode.OK, (await client.SendAsync(changePwReq)).StatusCode);

            var oldLogin = await client.PostAsJsonAsync("/api/auth/login", new
            {
                username = "alice",
                password = "viewerpassword123"
            });
            Assert.Equal(HttpStatusCode.Unauthorized, oldLogin.StatusCode);

            var newLogin = await client.PostAsJsonAsync("/api/auth/login", new
            {
                username = "alice",
                password = "newpassword456"
            });
            Assert.Equal(HttpStatusCode.OK, newLogin.StatusCode);
            var aliceNewToken = (await newLogin.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("token").GetString()!;

            // 6d. Admin resets alice's password and revokes her old sessions
            using var resetPwReq = new HttpRequestMessage(HttpMethod.Put, $"/api/users/{aliceId}")
            {
                Content = JsonContent.Create(new { password = "adminresetpassword789" })
            };
            resetPwReq.Headers.Add("Authorization", $"Bearer {adminToken}");
            Assert.Equal(HttpStatusCode.OK, (await client.SendAsync(resetPwReq)).StatusCode);

            using var revokedReq = new HttpRequestMessage(HttpMethod.Get, "/api/auth/me");
            revokedReq.Headers.Add("Authorization", $"Bearer {aliceNewToken}");
            Assert.Equal(HttpStatusCode.Unauthorized, (await client.SendAsync(revokedReq)).StatusCode);

            var resetLogin = await client.PostAsJsonAsync("/api/auth/login", new
            {
                username = "alice",
                password = "adminresetpassword789"
            });
            Assert.Equal(HttpStatusCode.OK, resetLogin.StatusCode);
            viewerToken = (await resetLogin.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("token").GetString()!;

            // 7. Viewer can save and read synced user state
            using var putStateReq = new HttpRequestMessage(HttpMethod.Put, "/api/user/state")
            {
                Content = JsonContent.Create(new
                {
                    favorites = new[] { "ch-1", "ch-2" },
                    recents = new[] { "ch-1" },
                    uiPrefs = new Dictionary<string, object> { ["theme"] = "dark" }
                })
            };
            putStateReq.Headers.Add("Authorization", $"Bearer {viewerToken}");
            Assert.Equal(HttpStatusCode.OK, (await client.SendAsync(putStateReq)).StatusCode);

            using var getStateReq = new HttpRequestMessage(HttpMethod.Get, "/api/user/state");
            getStateReq.Headers.Add("Authorization", $"Bearer {viewerToken}");
            var stateJson = await (await client.SendAsync(getStateReq)).Content.ReadFromJsonAsync<JsonElement>();
            Assert.Equal(2, stateJson.GetProperty("favorites").GetArrayLength());
            Assert.Equal("dark", stateJson.GetProperty("uiPrefs").GetProperty("theme").GetString());
        }
        finally
        {
            Environment.SetEnvironmentVariable("JELLYLIVE_DATA_DIR", prevDir);
            Environment.SetEnvironmentVariable("JELLYLIVE_ADMIN_TOKEN", prevToken);
            try { Directory.Delete(tmpDir, true); } catch { }
        }
    }
}
