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

    /// <summary>
    /// Watched titles of plugin sources, newest first: jl|source|movie|id, jl|source|episode|series|id
    /// and jl|source|series|id once every episode is watched. Jellyfin keeps this itself for its own items.
    /// </summary>
    public List<string> Watched { get; set; } = [];

    /// <summary>Changes with the watched list, so clients know when to load it again.</summary>
    public DateTimeOffset? WatchedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public sealed partial class UserStateService
{
    private const string JellyfinBucket = "__JELLYFIN__";
    private const int MaxRecentsPerSource = 50;
    private const int MaxVodBuckets = 100;
    private const int MaxVodItemLength = 16000;
    private const int MaxWatched = 20000;
    private const int MaxWatchedIdLength = 300;

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        WriteIndented = false
    };

    private readonly Func<string> _rootDirProvider;
    private readonly Func<string, string?> _viewSourceProvider;
    private readonly ConcurrentDictionary<string, object> _locks = new(StringComparer.OrdinalIgnoreCase);
    private readonly ConcurrentDictionary<string, (int Failures, DateTimeOffset LockedUntil)> _pinFailures = new(StringComparer.OrdinalIgnoreCase);

    public UserStateService()
        : this(
            () => Path.Combine(Plugin.Instance?.DataFolderPath ?? Path.GetTempPath(), "user-state"),
            id => Plugin.Instance?.Configuration.SourceViews?
                .FirstOrDefault(v => v is not null && string.Equals(v.Id, id, StringComparison.OrdinalIgnoreCase))?.SourceId)
    {
    }

    /// <param name="rootDirProvider">Folder of the state files.</param>
    /// <param name="viewSourceProvider">Returns the base source of a view ID, or null when it is not a view.</param>
    public UserStateService(Func<string> rootDirProvider, Func<string, string?>? viewSourceProvider = null)
    {
        _rootDirProvider = rootDirProvider;
        _viewSourceProvider = viewSourceProvider ?? (_ => null);
    }

    // Clients name an item by the source they see, which is a view for some users and the base source for others.
    // Saved items always use the base source, so every client finds the same favorites and history.
    private string StoredSourceId(string sourceId) => _viewSourceProvider(sourceId) ?? sourceId;

    private string StoredItemId(string itemId)
    {
        var parts = itemId.Split('|', 3);
        if (parts.Length < 3 || !string.Equals(parts[0], "jl", StringComparison.OrdinalIgnoreCase))
        {
            return itemId;
        }

        return parts[1] == JellyfinBucket ? parts[2] : $"jl|{StoredSourceId(parts[1])}|{parts[2]}";
    }

    private Dictionary<string, List<JsonElement>>? StoredBuckets(Dictionary<string, List<JsonElement>>? buckets)
    {
        if (buckets is null) return null;
        var result = new Dictionary<string, List<JsonElement>>(StringComparer.OrdinalIgnoreCase);
        foreach (var (key, items) in buckets)
        {
            var storedKey = StoredSourceId(key);
            result[storedKey] = result.TryGetValue(storedKey, out var known)
                ? [.. known.Concat(items ?? []).DistinctBy(BucketItemId)]
                : items ?? [];
        }
        return result;
    }

    private static string BucketItemId(JsonElement item)
        => item.ValueKind == JsonValueKind.Object
            && (item.TryGetProperty("Id", out var id) || item.TryGetProperty("id", out id))
            ? id.ToString()
            : item.GetRawText();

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
                        .Select(s => StoredItemId(s.Trim()))
                        .Distinct(StringComparer.Ordinal)
                        .Take(500)
                        .ToList()
                    : existing.Favorites,
                Recents = hasRecents && incoming.Recents is not null
                    ? incoming.Recents
                        .Where(s => !string.IsNullOrWhiteSpace(s))
                        .Select(s => StoredItemId(s.Trim()))
                        .Distinct(StringComparer.Ordinal)
                        .GroupBy(SourceOfItem, StringComparer.OrdinalIgnoreCase)
                        .SelectMany(g => g.Take(MaxRecentsPerSource))
                        .ToList()
                    : existing.Recents,
                VodFavorites = incoming.VodFavorites is not null
                    ? SanitizeVodBucketMap(StoredBuckets(incoming.VodFavorites)!, 200)
                    : existing.VodFavorites,
                VodRecents = incoming.VodRecents is not null
                    ? SanitizeVodBucketMap(StoredBuckets(incoming.VodRecents)!, 25)
                    : existing.VodRecents,
                UiPrefs = incoming.UiPrefs ?? existing.UiPrefs,
                SourceFilters = incoming.SourceFilters is { Count: > 0 }
                    ? incoming.SourceFilters
                    : existing.SourceFilters ?? new(StringComparer.OrdinalIgnoreCase),
                FilterPinHash = existing.FilterPinHash,
                FilterPinSalt = existing.FilterPinSalt,
                Watched = existing.Watched,
                WatchedAt = existing.WatchedAt,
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
        foreach (var (bucketKey, items) in raw.Take(MaxVodBuckets))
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

    public bool IsFilterPinLocked(string? userId)
        => !string.IsNullOrWhiteSpace(userId)
            && _pinFailures.TryGetValue(SanitizeUserId(userId), out var entry)
            && entry.LockedUntil > DateTimeOffset.UtcNow;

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

            if (string.IsNullOrEmpty(pin) || IsFilterPinLocked(key)) return false;
            var expected = Convert.FromBase64String(state.FilterPinHash);
            var salt = Convert.FromBase64String(state.FilterPinSalt);
            var actual = HashPin(pin.Trim(), salt);
            if (System.Security.Cryptography.CryptographicOperations.FixedTimeEquals(expected, actual))
            {
                _pinFailures.TryRemove(key, out _);
                return true;
            }

            // After 5 wrong PINs each further try has to wait longer, up to 15 minutes
            var failures = (_pinFailures.TryGetValue(key, out var entry) ? entry.Failures : 0) + 1;
            var lockedUntil = failures < 5
                ? DateTimeOffset.MinValue
                : DateTimeOffset.UtcNow.AddMinutes(Math.Min(15, Math.Pow(2, Math.Min(failures - 5, 4))));
            _pinFailures[key] = (failures, lockedUntil);
            return false;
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

    // Each source keeps its own history, so a busy source doesn't push out the others.
    private static string SourceOfItem(string itemId)
    {
        var parts = itemId.Split('|', 3);
        return parts.Length == 3 && string.Equals(parts[0], "jl", StringComparison.OrdinalIgnoreCase) ? parts[1] : JellyfinBucket;
    }

    /// <param name="userId">The user.</param>
    /// <param name="itemId">The channel or title.</param>
    /// <param name="favorite">
    /// The wanted result. Without it the current state is flipped, which goes wrong when the client shows an old list.
    /// </param>
    public UserStateData ToggleFavorite(string userId, string itemId, bool? favorite = null)
    {
        if (string.IsNullOrWhiteSpace(itemId)) return GetState(userId);
        var id = StoredItemId(itemId.Trim());
        var key = SanitizeUserId(userId);
        var gate = _locks.GetOrAdd(key, _ => new object());
        lock (gate)
        {
            var state = ReadUnsafe(key);
            var wasFavorite = state.Favorites.Remove(id);
            if (favorite ?? !wasFavorite)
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
        var id = StoredItemId(itemId.Trim());
        var key = SanitizeUserId(userId);
        var gate = _locks.GetOrAdd(key, _ => new object());
        lock (gate)
        {
            var state = ReadUnsafe(key);
            state.Recents.RemoveAll(r => string.Equals(r, id, StringComparison.Ordinal));
            state.Recents.Insert(0, id);
            var source = SourceOfItem(id);
            var kept = 0;
            state.Recents.RemoveAll(r => string.Equals(SourceOfItem(r), source, StringComparison.OrdinalIgnoreCase)
                && ++kept > MaxRecentsPerSource);
            state.UpdatedAt = DateTimeOffset.UtcNow;
            WriteUnsafe(key, state);
            return state;
        }
    }

    public UserStateData RemoveRecent(string userId, string itemId)
    {
        var id = StoredItemId((itemId ?? string.Empty).Trim());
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

    /// <summary>Clears the history, or only that of one source when a source ID is given.</summary>
    public UserStateData ClearRecents(string userId, string? sourceId = null)
    {
        var key = SanitizeUserId(userId);
        var gate = _locks.GetOrAdd(key, _ => new object());
        lock (gate)
        {
            var state = ReadUnsafe(key);
            if (string.IsNullOrWhiteSpace(sourceId))
            {
                state.Recents.Clear();
            }
            else
            {
                var prefix = $"jl|{StoredSourceId(sourceId.Trim())}|";
                var isJellyfin = string.Equals(sourceId.Trim(), JellyfinBucket, StringComparison.OrdinalIgnoreCase);
                state.Recents.RemoveAll(r => r.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)
                    || (isJellyfin && !r.StartsWith("jl|", StringComparison.OrdinalIgnoreCase)));
            }
            state.UpdatedAt = DateTimeOffset.UtcNow;
            WriteUnsafe(key, state);
            return state;
        }
    }

    /// <summary>
    /// Changes the favorite or recent movies and series of one source. Clients send only what changed,
    /// so a device with an old list can't overwrite what another one has added.
    /// </summary>
    public UserStateData ChangeVodList(
        string userId, bool recents, string? bucket, JsonElement? item, IEnumerable<string>? removeIds, bool clear)
    {
        var key = SanitizeUserId(userId);
        var bucketKey = string.IsNullOrWhiteSpace(bucket) ? JellyfinBucket : StoredSourceId(bucket.Trim());
        HashSet<string> removed = new(removeIds ?? [], StringComparer.Ordinal);
        var added = item is { ValueKind: JsonValueKind.Object } candidate
            && (candidate.TryGetProperty("Id", out _) || candidate.TryGetProperty("id", out _))
            && candidate.GetRawText().Length <= MaxVodItemLength
                ? candidate
                : (JsonElement?)null;
        if (added is not null) removed.Add(BucketItemId(added.Value));

        var gate = _locks.GetOrAdd(key, _ => new object());
        lock (gate)
        {
            var state = ReadUnsafe(key);
            var lists = (recents ? state.VodRecents : state.VodFavorites) ?? new(StringComparer.OrdinalIgnoreCase);
            List<JsonElement> items = clear || !lists.Remove(bucketKey, out var known)
                ? []
                : [.. known.Where(i => !removed.Contains(BucketItemId(i)))];
            lists.Remove(bucketKey);
            if (added is not null) items.Insert(0, added.Value);

            Dictionary<string, List<JsonElement>> next = new(StringComparer.OrdinalIgnoreCase);
            if (items.Count > 0) next[bucketKey] = items;
            foreach (var (otherKey, otherItems) in lists) next[otherKey] = otherItems;
            next = SanitizeVodBucketMap(next, recents ? 25 : 200);
            if (recents) state.VodRecents = next;
            else state.VodFavorites = next;

            state.UpdatedAt = DateTimeOffset.UtcNow;
            WriteUnsafe(key, state);
            return state;
        }
    }

    /// <summary>Marks titles as watched or not watched. IDs that don't name a movie, series or episode are skipped.</summary>
    public UserStateData SetWatched(string userId, IEnumerable<string>? itemIds, bool watched)
    {
        HashSet<string> ids = new(
            (itemIds ?? []).Select(id => (id ?? string.Empty).Trim()).Where(IsWatchedId).Select(StoredItemId),
            StringComparer.Ordinal);
        var key = SanitizeUserId(userId);
        var gate = _locks.GetOrAdd(key, _ => new object());
        lock (gate)
        {
            var state = ReadUnsafe(key);
            var updated = state.Watched.Where(id => !ids.Contains(id));
            state.Watched = [.. watched ? ids.Concat(updated).Take(MaxWatched) : updated];
            state.WatchedAt = state.UpdatedAt = DateTimeOffset.UtcNow;
            WriteUnsafe(key, state);
            return state;
        }
    }

    private static bool IsWatchedId(string id)
    {
        var parts = id.Split('|');
        return id.Length <= MaxWatchedIdLength
            && parts.Length >= 4
            && parts[0] == "jl"
            && parts.All(p => p.Length > 0)
            && parts[2] is "movie" or "series" or "episode";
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
                if (state.Watched.RemoveAll(id => id.StartsWith(jlPrefix, StringComparison.OrdinalIgnoreCase)) > 0)
                {
                    state.WatchedAt = DateTimeOffset.UtcNow;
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
        // A file that can't be read right now must fail the request: treating it as empty
        // would let the next save wipe the user's favorites, history and PIN.
        var json = File.ReadAllText(path);
        try
        {
            var state = JsonSerializer.Deserialize<UserStateData>(json, JsonOptions) ?? new UserStateData();
            state.Favorites = [.. (state.Favorites ?? []).Select(StoredItemId).Distinct(StringComparer.Ordinal)];
            state.Recents = [.. (state.Recents ?? []).Select(StoredItemId).Distinct(StringComparer.Ordinal)];
            state.Watched = [.. (state.Watched ?? []).Select(StoredItemId).Distinct(StringComparer.Ordinal)];
            state.VodFavorites = StoredBuckets(state.VodFavorites);
            state.VodRecents = StoredBuckets(state.VodRecents);
            return state;
        }
        catch (JsonException)
        {
            File.Copy(path, $"{path}.damaged", overwrite: true);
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
