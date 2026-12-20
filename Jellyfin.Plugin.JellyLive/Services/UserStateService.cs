namespace Jellyfin.Plugin.JellyLive.Services;

public sealed record UserUiPrefsDto(
    string? Theme = null,
    int? EpgHours = null,
    string? DefaultTab = null,
    bool? ShowVodTab = null,
    bool? ShowEpgTab = null,
    string? ActiveSourceId = null);

public sealed class UserStateData
{
    public List<string> Favorites { get; set; } = [];
    public List<string> Recents { get; set; } = [];
    public UserUiPrefsDto? UiPrefs { get; set; }
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public sealed partial class UserStateService
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        WriteIndented = false
    };

    private readonly Func<string> _rootDirProvider;
    private readonly ConcurrentDictionary<string, object> _locks = new(StringComparer.OrdinalIgnoreCase);

    public UserStateService()
        : this(() => Path.Combine(Plugin.Instance?.DataFolderPath ?? Path.GetTempPath(), "user-state"))
    {
    }

    public UserStateService(Func<string> rootDirProvider)
    {
        _rootDirProvider = rootDirProvider;
    }

    public UserStateData GetState(string userId)
    {
        var key = SanitizeUserId(userId);
        var gate = _locks.GetOrAdd(key, _ => new object());
        lock (gate)
        {
            return ReadUnsafe(key);
        }
    }

    public UserStateData SaveState(string userId, UserStateData incoming)
    {
        var key = SanitizeUserId(userId);
        var gate = _locks.GetOrAdd(key, _ => new object());
        lock (gate)
        {
            var clean = new UserStateData
            {
                Favorites = (incoming.Favorites ?? [])
                    .Where(s => !string.IsNullOrWhiteSpace(s))
                    .Select(s => s.Trim())
                    .Distinct(StringComparer.Ordinal)
                    .Take(500)
                    .ToList(),
                Recents = (incoming.Recents ?? [])
                    .Where(s => !string.IsNullOrWhiteSpace(s))
                    .Select(s => s.Trim())
                    .Distinct(StringComparer.Ordinal)
                    .Take(50)
                    .ToList(),
                UiPrefs = incoming.UiPrefs,
                UpdatedAt = DateTimeOffset.UtcNow
            };
            WriteUnsafe(key, clean);
            return clean;
        }
    }

    public UserStateData ToggleFavorite(string userId, string itemId)
    {
        if (string.IsNullOrWhiteSpace(itemId)) return GetState(userId);
        var id = itemId.Trim();
        var key = SanitizeUserId(userId);
        var gate = _locks.GetOrAdd(key, _ => new object());
        lock (gate)
        {
            var state = ReadUnsafe(key);
            if (!state.Favorites.Remove(id))
            {
                state.Favorites.Insert(0, id);
                if (state.Favorites.Count > 500)
                {
                    state.Favorites.RemoveRange(500, state.Favorites.Count - 500);
                }
            }
            state.UpdatedAt = DateTimeOffset.UtcNow;
            WriteUnsafe(key, state);
            return state;
        }
    }

    public UserStateData PushRecent(string userId, string itemId)
    {
        if (string.IsNullOrWhiteSpace(itemId)) return GetState(userId);
        var id = itemId.Trim();
        var key = SanitizeUserId(userId);
        var gate = _locks.GetOrAdd(key, _ => new object());
        lock (gate)
        {
            var state = ReadUnsafe(key);
            state.Recents.RemoveAll(r => string.Equals(r, id, StringComparison.Ordinal));
            state.Recents.Insert(0, id);
            if (state.Recents.Count > 50)
            {
                state.Recents.RemoveRange(50, state.Recents.Count - 50);
            }
            state.UpdatedAt = DateTimeOffset.UtcNow;
            WriteUnsafe(key, state);
            return state;
        }
    }

    public UserStateData RemoveRecent(string userId, string itemId)
    {
        var id = (itemId ?? string.Empty).Trim();
        var key = SanitizeUserId(userId);
        var gate = _locks.GetOrAdd(key, _ => new object());
        lock (gate)
        {
            var state = ReadUnsafe(key);
            state.Recents.RemoveAll(r => string.Equals(r, id, StringComparison.Ordinal));
            state.UpdatedAt = DateTimeOffset.UtcNow;
            WriteUnsafe(key, state);
            return state;
        }
    }

    public UserStateData ClearRecents(string userId)
    {
        var key = SanitizeUserId(userId);
        var gate = _locks.GetOrAdd(key, _ => new object());
        lock (gate)
        {
            var state = ReadUnsafe(key);
            state.Recents.Clear();
            state.UpdatedAt = DateTimeOffset.UtcNow;
            WriteUnsafe(key, state);
            return state;
        }
    }

    public int RemoveActiveSourceReferences(string sourceId)
    {
        if (string.IsNullOrWhiteSpace(sourceId)) return 0;
        var dir = _rootDirProvider();
        if (!Directory.Exists(dir)) return 0;

        var updated = 0;
        foreach (var file in Directory.EnumerateFiles(dir, "*.json"))
        {
            var userKey = Path.GetFileNameWithoutExtension(file);
            var gate = _locks.GetOrAdd(userKey, _ => new object());
            lock (gate)
            {
                var state = ReadUnsafe(userKey);
                if (state.UiPrefs?.ActiveSourceId is not null
                    && string.Equals(state.UiPrefs.ActiveSourceId, sourceId, StringComparison.OrdinalIgnoreCase))
                {
                    state.UiPrefs = state.UiPrefs with { ActiveSourceId = null };
                    state.UpdatedAt = DateTimeOffset.UtcNow;
                    WriteUnsafe(userKey, state);
                    updated++;
                }
            }
        }

        return updated;
    }

    public static string SanitizeUserId(string? raw)
    {
        var s = (raw ?? string.Empty).Trim();
        var cleaned = SafeIdRegex().Replace(s, string.Empty);
        if (string.IsNullOrEmpty(cleaned) || cleaned.Length > 64)
        {
            throw new ArgumentException("Invalid user identifier.", nameof(raw));
        }

        return cleaned;
    }

    private string GetFilePath(string safeUserId)
    {
        var dir = _rootDirProvider();
        Directory.CreateDirectory(dir);
        return Path.Combine(dir, $"{safeUserId}.json");
    }

    private UserStateData ReadUnsafe(string safeUserId)
    {
        var path = GetFilePath(safeUserId);
        if (!File.Exists(path)) return new UserStateData();
        try
        {
            var json = File.ReadAllText(path);
            return JsonSerializer.Deserialize<UserStateData>(json, JsonOptions) ?? new UserStateData();
        }
        catch
        {
            return new UserStateData();
        }
    }

    private void WriteUnsafe(string safeUserId, UserStateData state)
    {
        var path = GetFilePath(safeUserId);
        var tmp = $"{path}.{Guid.NewGuid():N}.tmp";
        var json = JsonSerializer.Serialize(state, JsonOptions);
        File.WriteAllText(tmp, json);
        File.Move(tmp, path, overwrite: true);
    }

    [GeneratedRegex("[^a-zA-Z0-9_-]")]
    private static partial Regex SafeIdRegex();
}
