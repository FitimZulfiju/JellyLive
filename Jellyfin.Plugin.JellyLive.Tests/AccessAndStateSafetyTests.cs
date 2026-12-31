namespace Jellyfin.Plugin.JellyLive.Tests;

public sealed class AccessAndStateSafetyTests : IDisposable
{
    private readonly string _tempDir = Path.Combine(Path.GetTempPath(), $"jellylive-safe-{Guid.NewGuid():N}");

    public void Dispose()
    {
        if (Directory.Exists(_tempDir)) Directory.Delete(_tempDir, recursive: true);
    }

    private static ClaimsPrincipal Principal(string userId, bool admin = false)
        => new(new ClaimsIdentity(
            [new Claim("Jellyfin-UserId", userId), new Claim(ClaimTypes.Role, admin ? "Administrator" : "User")],
            "test"));

    private static SourceCatalogService CreateCatalog(List<SourceViewConfig> views, Action? onCall = null)
    {
        var http = new StubFactory(req =>
        {
            onCall?.Invoke();
            var q = req.RequestUri!.Query;
            var json = q.Contains("get_series_categories") ? """[{"category_id":"1","category_name":"Kids"},{"category_id":"2","category_name":"Horror"}]"""
                : q.Contains("get_series_info") ? (q.Contains("series_id=20")
                    ? """{"info":{"name":"Scary"},"episodes":{"1":[{"id":"901","episode_num":1,"title":"Boo","container_extension":"mkv"}]}}"""
                    : """{"info":{"name":"Fun"},"episodes":{"1":[{"id":"801","episode_num":1,"title":"Hi","container_extension":"mkv"}]}}""")
                : q.Contains("get_series") ? """[{"series_id":10,"name":"Fun","category_id":"1"},{"series_id":20,"name":"Scary","category_id":"2"}]"""
                : "[]";
            return Json(json);
        });
        var sources = new List<IptvSourceConfig>
        {
            new() { Id = "base1", Name = "One", Type = IptvSourceType.Xtream, Enabled = true, Url = "http://base.invalid", Username = "u", Password = "secret-pass" },
            new() { Id = "base2", Name = "Two", Type = IptvSourceType.Xtream, Enabled = true, Url = "http://two.invalid", Username = "u", Password = "p" }
        };
        return new SourceCatalogService(new M3uSourceClient(http), new XtreamClient(http), null, () => sources, () => views);
    }

    private static SourceViewConfig KidsView() => new()
    {
        Id = "viewKids", SourceId = "base1", Name = "Kids", Enabled = true,
        AssignedUserIds = ["kid-1"], DisabledCategoryIds = ["series:2"]
    };

    [Fact]
    public void Admin_CanOpenEverythingTheListShows()
    {
        var catalog = CreateCatalog([KidsView()]);
        var restricted = SourceAccess.RestrictedUserId(Principal("admin-1", admin: true), null, catalog);

        Assert.Null(restricted);
        foreach (var source in catalog.GetPublicSourcesForUser("admin-1", isAdmin: true))
        {
            Assert.Equal(source.Id, catalog.ResolveAccess(source.Id, restricted).BaseSource.Id);
        }
    }

    [Fact]
    public void NormalUser_CannotOpenSourcesOutsideTheirList()
    {
        var unassigned = new SourceViewConfig { Id = "viewDraft", SourceId = "base2", Name = "Draft", Enabled = true };
        var catalog = CreateCatalog([KidsView(), unassigned]);

        Assert.Equal("kid-1", SourceAccess.RestrictedUserId(Principal("kid-1"), null, catalog));
        Assert.Equal("viewKids", catalog.ResolveAccess("base1", "kid-1").View?.Id);
        Assert.Throws<KeyNotFoundException>(() => catalog.ResolveAccess("base2", "kid-1"));
        Assert.Throws<KeyNotFoundException>(() => catalog.ResolveAccess("viewDraft", "kid-1"));
        Assert.Throws<KeyNotFoundException>(() => catalog.ResolveAccess("base2", "stranger"));
    }

    [Fact]
    public void UserWithoutId_IsRestrictedInsteadOfTreatedAsAdmin()
    {
        var catalog = CreateCatalog([KidsView()]);
        var restricted = SourceAccess.RestrictedUserId(new ClaimsPrincipal(new ClaimsIdentity("test")), null, catalog);

        Assert.NotNull(restricted);
        Assert.Throws<KeyNotFoundException>(() => catalog.ResolveAccess("base1", restricted));
    }

    [Fact]
    public async Task EpisodesOfHiddenSeries_AreBlocked_AndAllowedSeriesStillPlay()
    {
        var catalog = CreateCatalog([KidsView()]);

        // An administrator opens the hidden series, so its episodes are known to the server
        Assert.NotNull(await catalog.GetSeriesInfoAsync("base1", "20"));
        Assert.NotNull(await catalog.GetSeriesInfoAsync("viewKids", "10", userId: "kid-1"));
        Assert.Null(await catalog.GetSeriesInfoAsync("viewKids", "20", userId: "kid-1"));

        Assert.True(await catalog.IsItemAllowedForUserAsync("viewKids", "episode", "801", "kid-1"));
        Assert.False(await catalog.IsItemAllowedForUserAsync("viewKids", "episode", "901", "kid-1"));
        Assert.False(await catalog.IsItemAllowedForUserAsync("viewKids", "episode", "12345", "kid-1"));
        Assert.True(await catalog.IsItemAllowedForUserAsync("base1", "episode", "12345"));
    }

    [Fact]
    public async Task SeriesInfo_DoesNotRevealTheProviderLogin()
    {
        var controller = new SourcesController(CreateCatalog([]))
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = Principal("kid-1") } }
        };

        var result = Assert.IsType<OkObjectResult>(await controller.GetSeriesInfo("base1", "10", CancellationToken.None));
        var json = JsonSerializer.Serialize(result.Value);
        Assert.Contains("801", json);
        Assert.DoesNotContain("secret-pass", json);
    }

    [Fact]
    public async Task ProviderFailure_IsReportedAsBadGateway()
    {
        var http = new StubFactory(_ => new HttpResponseMessage(HttpStatusCode.ServiceUnavailable));
        var sources = new List<IptvSourceConfig> { new() { Id = "m", Name = "M", Type = IptvSourceType.M3u, Enabled = true, Url = "http://down.invalid/list.m3u" } };
        var controller = new SourcesController(new SourceCatalogService(new M3uSourceClient(http), new XtreamClient(http), () => sources))
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = Principal("u") } }
        };

        var result = Assert.IsType<ObjectResult>(await controller.GetLiveChannels("m", null, null, CancellationToken.None));
        Assert.Equal(502, result.StatusCode);
    }

    [Fact]
    public void FilterPin_LocksAfterRepeatedMistakes()
    {
        var svc = new UserStateService(() => _tempDir);
        svc.SetFilterPin("kid", "1234");

        for (var i = 0; i < 5; i++)
        {
            Assert.False(svc.IsFilterPinLocked("kid"));
            Assert.False(svc.VerifyFilterPin("kid", "0000"));
        }

        Assert.True(svc.IsFilterPinLocked("kid"));
        Assert.False(svc.VerifyFilterPin("kid", "1234"));
        Assert.False(svc.IsFilterPinLocked("other"));
    }

    [Fact]
    public void UserStateEndpoint_HidesPinAndIgnoresFilterChanges()
    {
        var svc = new UserStateService(() => _tempDir);
        svc.SetFilterPin("kid", "1234");
        svc.SaveSourceFilter("kid", "s1", new UserSourceFilterConfig { DisabledCategoryIds = ["live:2"] });
        var controller = new UserStateController(svc)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = Principal("kid") } }
        };

        var json = JsonSerializer.Serialize(Assert.IsType<OkObjectResult>(controller.Get()).Value);
        Assert.DoesNotContain("Pin", json, StringComparison.OrdinalIgnoreCase);

        using var body = JsonDocument.Parse("""{"sourceFilters":{"s1":{"DisabledCategoryIds":[],"DisabledItemIds":[]}},"filterPinHash":"","uiPrefs":{"theme":"oled"}}""");
        Assert.IsType<OkObjectResult>(controller.Put(body.RootElement.Clone()));
        Assert.Equal(["live:2"], svc.GetSourceFilter("kid", "s1").DisabledCategoryIds);
        Assert.True(svc.HasFilterPin("kid"));
        Assert.Equal("oled", svc.GetState("kid").UiPrefs?.Theme);
    }

    [Fact]
    public void ClearRecents_CanBeLimitedToOneSource()
    {
        var svc = new UserStateService(() => _tempDir);
        foreach (var id in new[] { "jl|a|1", "jl|b|2", "native-item" }) svc.PushRecent("u", id);

        Assert.Equal(["native-item", "jl|b|2"], svc.ClearRecents("u", "a").Recents);
        Assert.Equal(["jl|b|2"], svc.ClearRecents("u", "__JELLYFIN__").Recents);
        Assert.Empty(svc.ClearRecents("u").Recents);
    }

    [Fact]
    public void Changes_FromADeviceWithAnOldList_KeepWhatOthersAdded()
    {
        var views = new List<SourceViewConfig> { KidsView() };
        var svc = new UserStateService(() => _tempDir, id => views.FirstOrDefault(v => v.Id == id)?.SourceId);
        static JsonElement Title(string id) => JsonSerializer.SerializeToElement(new { Id = id, Name = id });
        List<string?> Titles(Dictionary<string, List<JsonElement>>? lists, string bucket)
            => [.. (lists?.GetValueOrDefault(bucket) ?? []).Select(i => i.GetProperty("Id").GetString())];

        // Both devices star the same channel: the second one must not remove it again
        svc.ToggleFavorite("u", "jl|a|1", true);
        Assert.Equal(["jl|a|1"], svc.ToggleFavorite("u", "jl|a|1", true).Favorites);
        Assert.Empty(svc.ToggleFavorite("u", "jl|a|1", false).Favorites);

        svc.ChangeVodList("u", false, "a", Title("m1"), null, false);
        svc.ChangeVodList("u", false, "a", Title("m2"), null, false);
        svc.ChangeVodList("u", false, "viewKids", Title("k1"), null, false);
        svc.ChangeVodList("u", true, "a", Title("m1"), null, false);
        Assert.Equal(["m2", "m1"], Titles(svc.GetState("u").VodFavorites, "a"));
        Assert.Equal(["k1"], Titles(svc.GetState("u").VodFavorites, "base1"));

        svc.ChangeVodList("u", false, "a", null, ["m2"], false);
        Assert.Equal(["m1"], Titles(svc.GetState("u").VodFavorites, "a"));
        svc.ChangeVodList("u", false, "a", null, null, true);
        Assert.Empty(Titles(svc.GetState("u").VodFavorites, "a"));
        Assert.Equal(["k1"], Titles(svc.GetState("u").VodFavorites, "base1"));
        Assert.Equal(["m1"], Titles(svc.GetState("u").VodRecents, "a"));

        for (var i = 0; i < 70; i++) svc.PushRecent("u", $"jl|a|{i}");
        svc.PushRecent("u", "jl|b|1");
        for (var i = 70; i < 130; i++) svc.PushRecent("u", $"jl|a|{i}");
        Assert.Equal(51, svc.GetState("u").Recents.Count);
        Assert.Contains("jl|b|1", svc.GetState("u").Recents);
    }

    [Fact]
    public void FavoritesAndHistory_MatchForViewAndBaseSourceIds()
    {
        var views = new List<SourceViewConfig> { KidsView() };
        Directory.CreateDirectory(_tempDir);
        File.WriteAllText(Path.Combine(_tempDir, "kid-1.json"), """{"favorites":["jl|viewKids|7"],"recents":["jl|base1|3","jl|viewKids|3","jl|__JELLYFIN__|n1"]}""");
        var svc = new UserStateService(() => _tempDir, id => views.FirstOrDefault(v => v.Id == id)?.SourceId);
        var controller = new UserStateController(svc, CreateCatalog(views))
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = Principal("kid-1") } }
        };
        JsonElement Read() => JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(controller.Get()).Value);

        Assert.Equal("""["jl|viewKids|7"]""", Read().GetProperty("Favorites").GetRawText());
        Assert.Equal("""["jl|viewKids|3","n1"]""", Read().GetProperty("Recents").GetRawText());

        // Removing it by the other name works too
        controller.ToggleFavorite(new UserStateController.ItemIdBody("jl|base1|7"));
        Assert.Empty(svc.GetState("kid-1").Favorites);

        using var body = JsonDocument.Parse("""{"vodFavorites":{"viewKids":[{"Id":"1"}],"base1":[{"Id":"1"},{"Id":"2"}]}}""");
        controller.Put(body.RootElement.Clone());
        Assert.Equal(2, svc.GetState("kid-1").VodFavorites!["base1"].Count);
        Assert.Equal(2, Read().GetProperty("VodFavorites").GetProperty("viewKids").GetArrayLength());
    }

    [Fact]
    public void Watched_IsKeptPerUser_AndSurvivesOtherChanges()
    {
        var svc = new UserStateService(() => _tempDir);
        svc.SetWatched("kid-1", ["jl|base1|movie|5", "jl|base1|episode|10|801", "nonsense", "jl|base1|live|7"], true);
        svc.SetWatched("dad-1", ["jl|base1|movie|6"], true);

        // The Android app saves the whole state it knows, which has no watched list
        svc.SaveState("kid-1", new UserStateData { Favorites = ["jl|base1|1"] });
        svc.SetWatched("kid-1", ["jl|base1|movie|5"], false);

        Assert.Equal(["jl|base1|episode|10|801"], svc.GetState("kid-1").Watched);
        Assert.Equal(["jl|base1|movie|6"], svc.GetState("dad-1").Watched);
        Assert.NotNull(svc.GetState("kid-1").WatchedAt);
    }

    [Fact]
    public void Watched_MatchesForViewAndBaseSource_AndGoesWithTheSource()
    {
        var views = new List<SourceViewConfig> { KidsView() };
        var svc = new UserStateService(() => _tempDir, id => views.FirstOrDefault(v => v.Id == id)?.SourceId);
        var controller = new UserStateController(svc, CreateCatalog(views))
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = Principal("kid-1") } }
        };

        var answer = Assert.IsType<OkObjectResult>(controller.SetWatched(new(["jl|viewKids|movie|5"], true)));

        Assert.Contains("jl|viewKids|movie|5", JsonSerializer.Serialize(answer.Value));
        Assert.Equal(["jl|base1|movie|5"], svc.GetState("kid-1").Watched);

        svc.RemoveActiveSourceReferences("base1");
        Assert.Empty(svc.GetState("kid-1").Watched);
    }

    [Fact]
    public void DamagedStateFile_IsKeptAsACopy()
    {
        var svc = new UserStateService(() => _tempDir);
        Directory.CreateDirectory(_tempDir);
        var file = Path.Combine(_tempDir, "u.json");
        File.WriteAllText(file, "{ broken");

        svc.ToggleFavorite("u", "x");

        Assert.Equal("{ broken", File.ReadAllText(file + ".damaged"));
        Assert.Equal(["x"], svc.GetState("u").Favorites);
    }

    [Fact]
    public async Task Guide_ReadsEveryChannelName_AndDoesNotRememberFailures()
    {
        var now = DateTimeOffset.UtcNow;
        var xml = "<tv><channel id=\"c1\"><display-name>First</display-name><display-name>Second</display-name><display-name>Third</display-name></channel>"
            + $"<programme start=\"{now:yyyyMMddHHmmss} +0000\" stop=\"{now.AddHours(1):yyyyMMddHHmmss} +0000\" channel=\"c1\"><title>Show</title></programme></tv>";
        var online = true;
        var service = new XmltvEpgService(
            new StubFactory(_ => online
                ? new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(xml, Encoding.UTF8, "application/xml") }
                : new HttpResponseMessage(HttpStatusCode.BadGateway)),
            NullLogger<XmltvEpgService>.Instance);
        string[] urls = ["http://guide.invalid/a.xml"];

        using (var cancelled = new CancellationTokenSource())
        {
            cancelled.Cancel();
            await Assert.ThrowsAnyAsync<OperationCanceledException>(() => service.GetEpgFromUrlsAsync(urls, cancellationToken: cancelled.Token));
        }

        var loaded = await service.GetEpgFromUrlsAsync(urls);
        Assert.All(["first", "second", "third"], name => Assert.True(loaded.ByNormalizedName.ContainsKey(name), name));

        // The feed goes down: the guide stays, and it is asked again soon
        online = false;
        var kept = await service.GetEpgFromUrlsAsync(urls, forceRefresh: true);
        Assert.Equal(1, kept.ProgramCount);
        Assert.NotNull(kept.RetryAt);
        Assert.True(kept.RetryAt < now.AddMinutes(5));
    }

    [Theory]
    [InlineData("My TV: http://tv.invalid:8080 user: bob pass: pw1", "http://tv.invalid:8080", "bob", "pw1")]
    [InlineData("Link http://tv.invalid/get.php?username=bob&password=pw1&type=m3u_plus.", "http://tv.invalid", "bob", "pw1")]
    public void AutoDetect_ReadsLoginFromOneLineOfText(string text, string url, string user, string pass)
    {
        var result = SourceAutoDetector.Detect(text);
        Assert.Equal(IptvSourceType.Xtream, result.Type);
        Assert.Equal((url, user, pass), (result.NormalizedUrl, result.Username, result.Password));
    }

    private static HttpResponseMessage Json(string json)
        => new(HttpStatusCode.OK) { Content = new StringContent(json, Encoding.UTF8, "application/json") };

    private sealed class StubFactory(Func<HttpRequestMessage, HttpResponseMessage> responder) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(new StubHandler(responder));
    }

    private sealed class StubHandler(Func<HttpRequestMessage, HttpResponseMessage> responder) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            cancellationToken.ThrowIfCancellationRequested();
            return Task.FromResult(responder(request));
        }
    }
}
