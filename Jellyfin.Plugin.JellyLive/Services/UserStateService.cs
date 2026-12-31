namespace Jellyfin.Plugin.JellyLive.Services;

public sealed record UserUiPrefsDto(
    string? Theme = null,
    int? EpgHours = null,
    string? DefaultTab = null,
    bool? ShowVodTab = null,
    bool? ShowEpgTab = null,
    string? ActiveSourceId = null,
    string? PlayerMode = null,
    string? CustomExternalPlayerUrl = null);

public sealed class UserSourceFilterConfig
{
    public List<string> DisabledCategoryIds { get; set; } = [];
    public List<string> DisabledItemIds { get; set; } = [];
}

public sealed class UserStateData
{
    public List<string> Favorites { get; set; } = [];
    public List<string> Recents { get; set; } = [];
    public Dictionary<string, List<JsonElement>>? VodFavorites { get; set; }
    public Dictionary<string, List<JsonElement>>? VodRecents { get; set; }
    public UserUiPrefsDto? UiPrefs { get; set; }
    public Dictionary<string, UserSourceFilterConfig> SourceFilters { get; set; } = new(StringComparer.OrdinalIgnoreCase);
    public string? FilterPinHash { get; set; }
    public string? FilterPinSalt { get; set; }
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

    public UserStateData SaveState(string userId, UserStateData incoming, bool hasFavorites = true, bool hasRecents = true)
    {
        var key = SanitizeUserId(userId);
        var gate = _locks.GetOrAdd(key, _ => new object());
        lock (gate)
        {
            var existing = ReadUnsafe(key);
            var clean = new UserStateData
            {
                Favorites = hasFavorites && incoming.Favorites is not null
                    ? incoming.Favorites
                        .Where(s => !string.IsNullOrWhiteSpace(s))
                        .Select(s => s.Trim())
                        .Distinct(StringComparer.Ordinal)
                        .Take(500)
                        .ToList()
                    : existing.Favorites,
                Recents = hasRecents && incoming.Recents is not null
                    ? incoming.Recents
                        .Where(s => !string.IsNullOrWhiteSpace(s))
                        .Select(s => s.Trim())
                        .Distinct(StringComparer.Ordinal)
                        .Take(50)
                        .ToList()
                    : existing.Recents,
                VodFavorites = incoming.VodFavorites is not null
                    ? SanitizeVodBucketMap(incoming.VodFavorites, 200)
                    : existing.VodFavorites,
                VodRecents = incoming.VodRecents is not null
                    ? SanitizeVodBucketMap(incoming.VodRecents, 25)
                    : existing.VodRecents,
                UiPrefs = incoming.UiPrefs ?? existing.UiPrefs,
                SourceFilters = incoming.SourceFilters is { Count: > 0 }
                    ? incoming.SourceFilters
                    : existing.SourceFilters ?? new(StringComparer.OrdinalIgnoreCase),
                FilterPinHash = existing.FilterPinHash,
                FilterPinSalt = existing.FilterPinSalt,
                UpdatedAt = DateTimeOffset.UtcNow
            };
            WriteUnsafe(key, clean);
            return clean;
        }
    }

    private static Dictionary<string, List<JsonElement>> SanitizeVodBucketMap(
        Dictionary<string, List<JsonElement>> raw,
        int maxPerBucket)
    {
        var result = new Dictionary<string, List<JsonElement>>(StringComparer.OrdinalIgnoreCase);
        foreach (var (bucketKey, items) in raw.Take(20))
        {
            if (string.IsNullOrWhiteSpace(bucketKey)) continue;
            result[bucketKey.Trim()] = (items ?? []).Take(maxPerBucket).ToList();
        }
        return result;
    }

    public bool HasFilterPin(string? userId)
    {
        if (string.IsNullOrWhiteSpace(userId)) return false;
        var key = SanitizeUserId(userId);
        var gate = _locks.GetOrAdd(key, _ => new object());
        lock (gate)
        {
            var state = ReadUnsafe(key);
            return !string.IsNullOrEmpty(state.FilterPinHash) && !string.IsNullOrEmpty(state.FilterPinSalt);
        }
    }

    public bool VerifyFilterPin(string? userId, string? pin)
    {
        if (string.IsNullOrWhiteSpace(userId)) return false;
        var key = SanitizeUserId(userId);
        var gate = _locks.GetOrAdd(key, _ => new object());
        lock (gate)
        {
            var state = ReadUnsafe(key);
            if (string.IsNullOrEmpty(state.FilterPinHash) || string.IsNullOrEmpty(state.FilterPinSalt))
            {
                return true;
            }

            if (string.IsNullOrEmpty(pin)) return false;
            var expected = Convert.FromBase64String(state.FilterPinHash);
            var salt = Convert.FromBase64String(state.FilterPinSalt);
            var actual = HashPin(pin.Trim(), salt);
            return System.Security.Cryptography.CryptographicOperations.FixedTimeEquals(expected, actual);
        }
    }

    public void SetFilterPin(string userId, string? newPin)
    {
        var key = SanitizeUserId(userId);
        var gate = _locks.GetOrAdd(key, _ => new object());
        lock (gate)
        {
            var state = ReadUnsafe(key);
            var trimmed = (newPin ?? string.Empty).Trim();
            if (string.IsNullOrEmpty(trimmed))
            {
                state.FilterPinHash = null;
                state.FilterPinSalt = null;
            }
            else
            {
                var salt = System.Security.Cryptography.RandomNumberGenerator.GetBytes(16);
                state.FilterPinSalt = Convert.ToBase64String(salt);
                state.FilterPinHash = Convert.ToBase64String(HashPin(trimmed, salt));
            }

            state.UpdatedAt = DateTimeOffset.UtcNow;
            WriteUnsafe(key, state);
        }
    }

    private static byte[] HashPin(string pin, byte[] salt)
    {
        return System.Security.Cryptography.Rfc2898DeriveBytes.Pbkdf2(
            pin,
            salt,
            100_000,
            System.Security.Cryptography.HashAlgorithmName.SHA256,
            32);
    }

    public UserSourceFilterConfig GetSourceFilter(string? userId, string? sourceId)
    {
        if (string.IsNullOrWhiteSpace(userId) || string.IsNullOrWhiteSpace(sourceId))
        {
            return new UserSourceFilterConfig();
        }

        var key = SanitizeUserId(userId);
        var gate = _locks.GetOrAdd(key, _ => new object());
        lock (gate)
        {
            var state = ReadUnsafe(key);
            if (state.SourceFilters is not null
                && state.SourceFilters.TryGetValue(sourceId.Trim(), out var filter)
                && filter is not null)
            {
                return new UserSourceFilterConfig
                {
                    DisabledCategoryIds = [.. filter.DisabledCategoryIds],
                    DisabledItemIds = [.. filter.DisabledItemIds]
                };
            }

            return new UserSourceFilterConfig();
        }
    }

    public UserSourceFilterConfig SaveSourceFilter(string userId, string sourceId, UserSourceFilterConfig incoming)
    {
        if (string.IsNullOrWhiteSpace(sourceId))
        {
            throw new ArgumentException("Source identifier is required.", nameof(sourceId));
        }

        var sid = sourceId.Trim();
        var key = SanitizeUserId(userId);
        var gate = _locks.GetOrAdd(key, _ => new object());
        lock (gate)
        {
            var state = ReadUnsafe(key);
            state.SourceFilters ??= new(StringComparer.OrdinalIgnoreCase);
            var clean = new UserSourceFilterConfig
            {
                DisabledCategoryIds = (incoming.DisabledCategoryIds ?? [])
                    .Where(s => !string.IsNullOrWhiteSpace(s))
                    .Select(s => s.Trim())
                    .Distinct(StringComparer.OrdinalIgnoreCase)
                    .Take(5000)
                    .ToList(),
                DisabledItemIds = (incoming.DisabledItemIds ?? [])
                    .Where(s => !string.IsNullOrWhiteSpace(s))
                    .Select(s => s.Trim())
                    .Distinct(StringComparer.OrdinalIgnoreCase)
                    .Take(10000)
                    .ToList()
            };

            if (clean.DisabledCategoryIds.Count == 0 && clean.DisabledItemIds.Count == 0)
            {
                state.SourceFilters.Remove(sid);
            }
            else
            {
                state.SourceFilters[sid] = clean;
            }

            state.UpdatedAt = DateTimeOffset.UtcNow;
            WriteUnsafe(key, state);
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
                var dirty = false;
                if (state.UiPrefs?.ActiveSourceId is not null
                    && string.Equals(state.UiPrefs.ActiveSourceId, sourceId, StringComparison.OrdinalIgnoreCase))
                {
                    state.UiPrefs = state.UiPrefs with { ActiveSourceId = null };
                    dirty = true;
                }
                if (state.SourceFilters is not null && state.SourceFilters.Remove(sourceId.Trim()))
                {
                    dirty = true;
                }
                var trimmedId = sourceId.Trim();
                var jlPrefix = $"jl|{trimmedId}|";
                if (state.Favorites is not null && state.Favorites.RemoveAll(id => id.StartsWith(jlPrefix, StringComparison.OrdinalIgnoreCase)) > 0)
                {
                    dirty = true;
                }
                if (state.Recents is not null && state.Recents.RemoveAll(id => id.StartsWith(jlPrefix, StringComparison.OrdinalIgnoreCase)) > 0)
                {
                    dirty = true;
                }
                if (state.VodFavorites is not null)
                {
                    var favKeys = state.VodFavorites.Keys.Where(k => string.Equals(k, trimmedId, StringComparison.OrdinalIgnoreCase)).ToList();
                    foreach (var k in favKeys) { state.VodFavorites.Remove(k); dirty = true; }
                }
                if (state.VodRecents is not null)
                {
                    var recKeys = state.VodRecents.Keys.Where(k => string.Equals(k, trimmedId, StringComparison.OrdinalIgnoreCase)).ToList();
                    foreach (var k in recKeys) { state.VodRecents.Remove(k); dirty = true; }
                }
                if (dirty)
                {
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
