namespace Jellyfin.Plugin.JellyLive.Tests;

public sealed class UserStateServiceTests : IDisposable
{
    private readonly string _tempDir = Path.Combine(Path.GetTempPath(), $"jellylive-us-{Guid.NewGuid():N}");

    [Fact]
    public void ToggleFavorite_And_Recents_PersistAndClear()
    {
        var svc = new UserStateService(() => _tempDir);

        var s1 = svc.ToggleFavorite("user-1", "ch-10");
        Assert.Equal(["ch-10"], s1.Favorites);

        var s2 = svc.ToggleFavorite("user-1", "ch-10");
        Assert.Empty(s2.Favorites);

        svc.PushRecent("user-1", "ch-1");
        svc.PushRecent("user-1", "ch-2");
        svc.PushRecent("user-1", "ch-1");
        var loaded = svc.GetState("user-1");
        Assert.Equal(["ch-1", "ch-2"], loaded.Recents);

        var afterRemove = svc.RemoveRecent("user-1", "ch-2");
        Assert.Equal(["ch-1"], afterRemove.Recents);

        var cleared = svc.ClearRecents("user-1");
        Assert.Empty(cleared.Recents);
    }

    [Fact]
    public void SaveState_PersistsUiPrefsAndDeduplicates()
    {
        var svc = new UserStateService(() => _tempDir);
        svc.SaveState("user-2", new UserStateData
        {
            Favorites = ["a", "a", "b"],
            Recents = ["x", "x"],
            UiPrefs = new UserUiPrefsDto(Theme: "oled", EpgHours: 24, DefaultTab: "epg", PlayerMode: "custom-url", CustomExternalPlayerUrl: "potplayer://{url}")
        });

        var loaded = svc.GetState("user-2");
        Assert.Equal(["a", "b"], loaded.Favorites);
        Assert.Equal(["x"], loaded.Recents);
        Assert.Equal("oled", loaded.UiPrefs?.Theme);
        Assert.Equal(24, loaded.UiPrefs?.EpgHours);
        Assert.Equal("custom-url", loaded.UiPrefs?.PlayerMode);
        Assert.Equal("potplayer://{url}", loaded.UiPrefs?.CustomExternalPlayerUrl);
    }

    [Fact]
    public void RemoveActiveSourceReferences_ClearsOnlyMatchingUsers()
    {
        var svc = new UserStateService(() => _tempDir);
        svc.SaveState("u1", new UserStateData { UiPrefs = new UserUiPrefsDto(Theme: "slate", ActiveSourceId: "src-del") });
        svc.SaveState("u2", new UserStateData { UiPrefs = new UserUiPrefsDto(Theme: "oled", ActiveSourceId: "src-keep") });

        var count = svc.RemoveActiveSourceReferences("src-del");
        Assert.Equal(1, count);
        Assert.Null(svc.GetState("u1").UiPrefs?.ActiveSourceId);
        Assert.Equal("slate", svc.GetState("u1").UiPrefs?.Theme);
        Assert.Equal("src-keep", svc.GetState("u2").UiPrefs?.ActiveSourceId);
    }

    [Fact]
    public void SanitizeUserId_RejectsTraversalAndEmpty()
    {
        Assert.Equal("abc_123-def", UserStateService.SanitizeUserId("../abc_123-def"));
        Assert.Throws<ArgumentException>(() => UserStateService.SanitizeUserId("../../../"));
        Assert.Throws<ArgumentException>(() => UserStateService.SanitizeUserId("   "));
    }

    public void Dispose()
    {
        try
        {
            if (Directory.Exists(_tempDir))
            {
                Directory.Delete(_tempDir, recursive: true);
            }
        }
        catch
        {
            // ignore temp cleanup errors
        }
    }
}
