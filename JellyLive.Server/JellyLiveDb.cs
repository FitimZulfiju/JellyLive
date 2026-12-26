using Microsoft.Data.Sqlite;

namespace JellyLive.Server;

public static class UserRoles
{
    public const string Admin = "admin";
    public const string Manager = "manager";
    public const string Viewer = "viewer";
    public const string Kid = "kid";

    public static readonly string[] All = [Admin, Manager, Viewer, Kid];

    public static bool IsValid(string? role) =>
        !string.IsNullOrWhiteSpace(role) && All.Contains(role.Trim().ToLowerInvariant());

    public static string Normalize(string? role)
    {
        var r = (role ?? Viewer).Trim().ToLowerInvariant();
        return All.Contains(r) ? r : Viewer;
    }

    public static bool CanManageSources(string role) => role is Admin;
    public static bool CanManageFilters(string role) => role is Admin or Manager;
    public static bool CanManageUsers(string role) => role is Admin;
}

public sealed record RoleRecord(
    string Name,
    string DisplayName,
    string Description,
    bool CanManageUsers,
    bool CanManageSources,
    bool CanManageFilters,
    bool IsSystem);

public sealed record UserRecord(
    string Id,
    string Username,
    string Role,
    bool IsActive,
    string CreatedAt,
    string UpdatedAt);

public sealed record AuthPrincipal(
    string UserId,
    string Username,
    string Role,
    bool IsEnvToken = false);

public sealed record UserSourceAccessDto(
    string SourceId,
    List<string> DisabledCategoryIds,
    List<string> DisabledItemIds);

public sealed record UserStateDto(
    List<string> Favorites,
    List<string> Recents,
    Dictionary<string, JsonElement> UiPrefs);

public sealed record SessionCreatedDto(
    string Token,
    string ExpiresAt,
    UserRecord User);

/// <summary>
/// Lightweight SQLite-backed store for multi-user auth, RBAC, sessions, per-user source access,
/// and synced user state (favorites, recents, UI preferences).
/// Uses WAL mode for concurrent reads and keeps SQL provider-agnostic for easy future migration.
/// </summary>
public sealed class JellyLiveDb
{
    private readonly string _connectionString;
    private readonly object _writeLock = new();
    private const int Pbkdf2Iterations = 100_000;
    private const int SessionDays = 30;

    public JellyLiveDb()
    {
        var dataDir = Environment.GetEnvironmentVariable("JELLYLIVE_DATA_DIR")
            ?? Path.Combine(AppContext.BaseDirectory, "data");
        Directory.CreateDirectory(dataDir);
        var dbPath = Path.Combine(dataDir, "jellylive.db");
        _connectionString = new SqliteConnectionStringBuilder
        {
            DataSource = dbPath,
            Mode = SqliteOpenMode.ReadWriteCreate,
            Cache = SqliteCacheMode.Shared
        }.ToString();

        Initialize();
    }

    public string DbPath => new SqliteConnectionStringBuilder(_connectionString).DataSource;

    private SqliteConnection OpenConnection()
    {
        var conn = new SqliteConnection(_connectionString);
        conn.Open();
        using var pragma = conn.CreateCommand();
        pragma.CommandText = "PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;";
        pragma.ExecuteNonQuery();
        return conn;
    }

    private void Initialize()
    {
        lock (_writeLock)
        {
            using var conn = OpenConnection();
            using var cmd = conn.CreateCommand();
            cmd.CommandText = """
                PRAGMA journal_mode = WAL;

                CREATE TABLE IF NOT EXISTS roles (
                    name TEXT PRIMARY KEY,
                    display_name TEXT NOT NULL,
                    description TEXT NOT NULL,
                    can_manage_users INTEGER NOT NULL DEFAULT 0,
                    can_manage_sources INTEGER NOT NULL DEFAULT 0,
                    can_manage_filters INTEGER NOT NULL DEFAULT 0,
                    is_system INTEGER NOT NULL DEFAULT 1
                );

                CREATE TABLE IF NOT EXISTS users (
                    id TEXT PRIMARY KEY,
                    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
                    password_hash TEXT NOT NULL,
                    role TEXT NOT NULL,
                    is_active INTEGER NOT NULL DEFAULT 1,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    FOREIGN KEY (role) REFERENCES roles(name)
                );

                CREATE TABLE IF NOT EXISTS sessions (
                    token_hash TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    device_name TEXT,
                    created_at TEXT NOT NULL,
                    expires_at TEXT NOT NULL,
                    last_seen_at TEXT NOT NULL,
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
                );

                CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

                CREATE TABLE IF NOT EXISTS user_source_access (
                    user_id TEXT NOT NULL,
                    source_id TEXT NOT NULL,
                    disabled_category_ids_json TEXT NOT NULL DEFAULT '[]',
                    disabled_item_ids_json TEXT NOT NULL DEFAULT '[]',
                    PRIMARY KEY (user_id, source_id),
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS user_state (
                    user_id TEXT PRIMARY KEY,
                    favorites_json TEXT NOT NULL DEFAULT '[]',
                    recents_json TEXT NOT NULL DEFAULT '[]',
                    ui_prefs_json TEXT NOT NULL DEFAULT '{}',
                    updated_at TEXT NOT NULL,
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
                );
                """;
            cmd.ExecuteNonQuery();

            SeedDefaultRoles(conn);
        }
    }

    private static void SeedDefaultRoles(SqliteConnection conn)
    {
        var defaults = new[]
        {
            new RoleRecord(UserRoles.Admin, "Admin", "Full control over users, sources, filters, and streaming.", true, true, true, true),
            new RoleRecord(UserRoles.Manager, "Manager", "Manage source filters and view/stream all enabled sources.", false, false, true, true),
            new RoleRecord(UserRoles.Viewer, "Viewer", "View and stream assigned sources (read-only).", false, false, false, true),
            new RoleRecord(UserRoles.Kid, "Kid", "Restricted read-only access to assigned sources and filters.", false, false, false, true),
        };

        foreach (var r in defaults)
        {
            using var ins = conn.CreateCommand();
            ins.CommandText = """
                INSERT OR IGNORE INTO roles (name, display_name, description, can_manage_users, can_manage_sources, can_manage_filters, is_system)
                VALUES ($name, $display, $desc, $mu, $ms, $mf, $sys);
                """;
            ins.Parameters.AddWithValue("$name", r.Name);
            ins.Parameters.AddWithValue("$display", r.DisplayName);
            ins.Parameters.AddWithValue("$desc", r.Description);
            ins.Parameters.AddWithValue("$mu", r.CanManageUsers ? 1 : 0);
            ins.Parameters.AddWithValue("$ms", r.CanManageSources ? 1 : 0);
            ins.Parameters.AddWithValue("$mf", r.CanManageFilters ? 1 : 0);
            ins.Parameters.AddWithValue("$sys", r.IsSystem ? 1 : 0);
            ins.ExecuteNonQuery();
        }
    }

    public List<RoleRecord> ListRoles()
    {
        using var conn = OpenConnection();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = """
            SELECT name, display_name, description, can_manage_users, can_manage_sources, can_manage_filters, is_system
            FROM roles
            ORDER BY can_manage_users DESC, can_manage_sources DESC, can_manage_filters DESC, name ASC;
            """;
        using var reader = cmd.ExecuteReader();
        var list = new List<RoleRecord>();
        while (reader.Read())
        {
            list.Add(new RoleRecord(
                reader.GetString(0),
                reader.GetString(1),
                reader.GetString(2),
                reader.GetInt32(3) == 1,
                reader.GetInt32(4) == 1,
                reader.GetInt32(5) == 1,
                reader.GetInt32(6) == 1));
        }
        return list;
    }

    public bool HasAnyUsers()
    {
        using var conn = OpenConnection();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = "SELECT EXISTS(SELECT 1 FROM users LIMIT 1);";
        return Convert.ToInt64(cmd.ExecuteScalar(), CultureInfo.InvariantCulture) == 1;
    }

    public int CountUsers()
    {
        using var conn = OpenConnection();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = "SELECT COUNT(*) FROM users;";
        return Convert.ToInt32(cmd.ExecuteScalar(), CultureInfo.InvariantCulture);
    }

    public UserRecord CreateUser(string username, string password, string role)
    {
        var cleanUser = username.Trim();
        var normRole = UserRoles.Normalize(role);
        var now = DateTimeOffset.UtcNow.ToString("O");
        var id = Guid.NewGuid().ToString("N")[..16];
        var hash = HashPassword(password);

        lock (_writeLock)
        {
            using var conn = OpenConnection();
            using var cmd = conn.CreateCommand();
            cmd.CommandText = """
                INSERT INTO users (id, username, password_hash, role, is_active, created_at, updated_at)
                VALUES ($id, $username, $hash, $role, 1, $now, $now);
                """;
            cmd.Parameters.AddWithValue("$id", id);
            cmd.Parameters.AddWithValue("$username", cleanUser);
            cmd.Parameters.AddWithValue("$hash", hash);
            cmd.Parameters.AddWithValue("$role", normRole);
            cmd.Parameters.AddWithValue("$now", now);
            cmd.ExecuteNonQuery();
        }

        return new UserRecord(id, cleanUser, normRole, true, now, now);
    }

    public void EnsureSeedAdminFromEnv()
    {
        var envUser = Environment.GetEnvironmentVariable("JELLYLIVE_ADMIN_USER");
        var envPass = Environment.GetEnvironmentVariable("JELLYLIVE_ADMIN_PASSWORD");
        if (string.IsNullOrWhiteSpace(envUser) || string.IsNullOrWhiteSpace(envPass)) return;
        if (HasAnyUsers()) return;

        CreateUser(envUser, envPass, UserRoles.Admin);
    }

    public List<UserRecord> ListUsers()
    {
        using var conn = OpenConnection();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = "SELECT id, username, role, is_active, created_at, updated_at FROM users ORDER BY created_at ASC;";
        using var reader = cmd.ExecuteReader();
        var list = new List<UserRecord>();
        while (reader.Read())
        {
            list.Add(ReadUser(reader));
        }
        return list;
    }

    public UserRecord? GetUserById(string userId)
    {
        using var conn = OpenConnection();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = "SELECT id, username, role, is_active, created_at, updated_at FROM users WHERE id = $id;";
        cmd.Parameters.AddWithValue("$id", userId);
        using var reader = cmd.ExecuteReader();
        return reader.Read() ? ReadUser(reader) : null;
    }

    public UserRecord? VerifyCredentials(string username, string password)
    {
        if (string.IsNullOrWhiteSpace(username) || string.IsNullOrEmpty(password)) return null;
        using var conn = OpenConnection();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = """
            SELECT id, username, password_hash, role, is_active, created_at, updated_at
            FROM users
            WHERE username = $username;
            """;
        cmd.Parameters.AddWithValue("$username", username.Trim());
        using var reader = cmd.ExecuteReader();
        if (!reader.Read()) return null;

        var isActive = reader.GetInt32(4) == 1;
        var storedHash = reader.GetString(2);
        if (!isActive || !VerifyPassword(password, storedHash)) return null;

        return new UserRecord(
            reader.GetString(0),
            reader.GetString(1),
            reader.GetString(3),
            isActive,
            reader.GetString(5),
            reader.GetString(6));
    }

    public bool UpdateUser(string userId, string? role, bool? isActive, string? newPassword)
    {
        var existing = GetUserById(userId);
        if (existing is null) return false;

        var nextRole = role is not null ? UserRoles.Normalize(role) : existing.Role;
        var nextActive = isActive ?? existing.IsActive;
        var now = DateTimeOffset.UtcNow.ToString("O");

        if (existing.Role == UserRoles.Admin && existing.IsActive && (nextRole != UserRoles.Admin || !nextActive))
        {
            if (CountActiveAdmins() <= 1)
                throw new InvalidOperationException("Cannot demote or disable the last active admin.");
        }

        lock (_writeLock)
        {
            using var conn = OpenConnection();
            using var cmd = conn.CreateCommand();
            if (!string.IsNullOrEmpty(newPassword))
            {
                cmd.CommandText = """
                    UPDATE users SET role = $role, is_active = $active, password_hash = $hash, updated_at = $now
                    WHERE id = $id;
                    """;
                cmd.Parameters.AddWithValue("$hash", HashPassword(newPassword));
            }
            else
            {
                cmd.CommandText = """
                    UPDATE users SET role = $role, is_active = $active, updated_at = $now
                    WHERE id = $id;
                    """;
            }
            cmd.Parameters.AddWithValue("$role", nextRole);
            cmd.Parameters.AddWithValue("$active", nextActive ? 1 : 0);
            cmd.Parameters.AddWithValue("$now", now);
            cmd.Parameters.AddWithValue("$id", userId);
            cmd.ExecuteNonQuery();

            if (!nextActive || !string.IsNullOrEmpty(newPassword))
            {
                using var revoke = conn.CreateCommand();
                revoke.CommandText = "DELETE FROM sessions WHERE user_id = $id;";
                revoke.Parameters.AddWithValue("$id", userId);
                revoke.ExecuteNonQuery();
            }
        }
        return true;
    }

    public bool ChangePassword(string userId, string currentPassword, string newPassword)
    {
        string? storedHash;
        using (var conn = OpenConnection())
        using (var cmd = conn.CreateCommand())
        {
            cmd.CommandText = "SELECT password_hash FROM users WHERE id = $id AND is_active = 1;";
            cmd.Parameters.AddWithValue("$id", userId);
            storedHash = cmd.ExecuteScalar() as string;
        }
        if (storedHash is null || !VerifyPassword(currentPassword, storedHash)) return false;

        lock (_writeLock)
        {
            using var conn = OpenConnection();
            using var cmd = conn.CreateCommand();
            cmd.CommandText = "UPDATE users SET password_hash = $hash, updated_at = $now WHERE id = $id;";
            cmd.Parameters.AddWithValue("$hash", HashPassword(newPassword));
            cmd.Parameters.AddWithValue("$now", DateTimeOffset.UtcNow.ToString("O"));
            cmd.Parameters.AddWithValue("$id", userId);
            cmd.ExecuteNonQuery();
        }
        return true;
    }

    public bool DeleteUser(string userId)
    {
        var existing = GetUserById(userId);
        if (existing is null) return false;
        if (existing.Role == UserRoles.Admin && existing.IsActive && CountActiveAdmins() <= 1)
            throw new InvalidOperationException("Cannot delete the last active admin.");

        lock (_writeLock)
        {
            using var conn = OpenConnection();
            using var cmd = conn.CreateCommand();
            cmd.CommandText = "DELETE FROM users WHERE id = $id;";
            cmd.Parameters.AddWithValue("$id", userId);
            return cmd.ExecuteNonQuery() > 0;
        }
    }

    public int CountActiveAdmins()
    {
        using var conn = OpenConnection();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = "SELECT COUNT(*) FROM users WHERE role = $role AND is_active = 1;";
        cmd.Parameters.AddWithValue("$role", UserRoles.Admin);
        return Convert.ToInt32(cmd.ExecuteScalar(), CultureInfo.InvariantCulture);
    }

    public SessionCreatedDto CreateSession(UserRecord user, string? deviceName = null)
    {
        var rawToken = Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant();
        var tokenHash = HashToken(rawToken);
        var now = DateTimeOffset.UtcNow;
        var expires = now.AddDays(SessionDays);

        lock (_writeLock)
        {
            using var conn = OpenConnection();
            using var cmd = conn.CreateCommand();
            cmd.CommandText = """
                INSERT INTO sessions (token_hash, user_id, device_name, created_at, expires_at, last_seen_at)
                VALUES ($hash, $uid, $device, $now, $exp, $now);
                """;
            cmd.Parameters.AddWithValue("$hash", tokenHash);
            cmd.Parameters.AddWithValue("$uid", user.Id);
            cmd.Parameters.AddWithValue("$device", (object?)deviceName?.Trim() ?? DBNull.Value);
            cmd.Parameters.AddWithValue("$now", now.ToString("O"));
            cmd.Parameters.AddWithValue("$exp", expires.ToString("O"));
            cmd.ExecuteNonQuery();
        }

        return new SessionCreatedDto(rawToken, expires.ToString("O"), user);
    }

    public AuthPrincipal? ResolveSession(string rawToken)
    {
        if (string.IsNullOrWhiteSpace(rawToken)) return null;
        var tokenHash = HashToken(rawToken);

        using var conn = OpenConnection();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = """
            SELECT u.id, u.username, u.role, u.is_active, s.expires_at
            FROM sessions s
            INNER JOIN users u ON u.id = s.user_id
            WHERE s.token_hash = $hash;
            """;
        cmd.Parameters.AddWithValue("$hash", tokenHash);
        using var reader = cmd.ExecuteReader();
        if (!reader.Read()) return null;

        var isActive = reader.GetInt32(3) == 1;
        var expStr = reader.GetString(4);
        if (!isActive || !DateTimeOffset.TryParse(expStr, out var expiresAt) || expiresAt <= DateTimeOffset.UtcNow)
        {
            reader.Close();
            RevokeSession(rawToken);
            return null;
        }

        return new AuthPrincipal(reader.GetString(0), reader.GetString(1), reader.GetString(2));
    }

    public void RevokeSession(string rawToken)
    {
        if (string.IsNullOrWhiteSpace(rawToken)) return;
        var tokenHash = HashToken(rawToken);
        lock (_writeLock)
        {
            using var conn = OpenConnection();
            using var cmd = conn.CreateCommand();
            cmd.CommandText = "DELETE FROM sessions WHERE token_hash = $hash;";
            cmd.Parameters.AddWithValue("$hash", tokenHash);
            cmd.ExecuteNonQuery();
        }
    }

    public List<UserSourceAccessDto> GetUserSourceAccess(string userId)
    {
        using var conn = OpenConnection();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = """
            SELECT source_id, disabled_category_ids_json, disabled_item_ids_json
            FROM user_source_access
            WHERE user_id = $uid
            ORDER BY source_id ASC;
            """;
        cmd.Parameters.AddWithValue("$uid", userId);
        using var reader = cmd.ExecuteReader();
        var list = new List<UserSourceAccessDto>();
        while (reader.Read())
        {
            var disCats = DeserializeList(reader.GetString(1));
            var disItems = DeserializeList(reader.GetString(2));
            list.Add(new UserSourceAccessDto(reader.GetString(0), disCats, disItems));
        }
        return list;
    }

    public void SetUserSourceAccess(string userId, List<UserSourceAccessDto> items)
    {
        lock (_writeLock)
        {
            using var conn = OpenConnection();
            using var tx = conn.BeginTransaction();
            using (var del = conn.CreateCommand())
            {
                del.Transaction = tx;
                del.CommandText = "DELETE FROM user_source_access WHERE user_id = $uid;";
                del.Parameters.AddWithValue("$uid", userId);
                del.ExecuteNonQuery();
            }

            foreach (var item in items.Where(i => !string.IsNullOrWhiteSpace(i.SourceId)))
            {
                using var ins = conn.CreateCommand();
                ins.Transaction = tx;
                ins.CommandText = """
                    INSERT INTO user_source_access (user_id, source_id, disabled_category_ids_json, disabled_item_ids_json)
                    VALUES ($uid, $sid, $cats, $items);
                    """;
                ins.Parameters.AddWithValue("$uid", userId);
                ins.Parameters.AddWithValue("$sid", item.SourceId.Trim());
                ins.Parameters.AddWithValue("$cats", JsonSerializer.Serialize(item.DisabledCategoryIds ?? []));
                ins.Parameters.AddWithValue("$items", JsonSerializer.Serialize(item.DisabledItemIds ?? []));
                ins.ExecuteNonQuery();
            }

            tx.Commit();
        }
    }

    public void DeleteSourceAccessBySourceId(string sourceId)
    {
        lock (_writeLock)
        {
            using var conn = OpenConnection();
            using var cmd = conn.CreateCommand();
            cmd.CommandText = "DELETE FROM user_source_access WHERE source_id = $sid;";
            cmd.Parameters.AddWithValue("$sid", sourceId);
            cmd.ExecuteNonQuery();
        }
    }

    public UserStateDto GetUserState(string userId)
    {
        using var conn = OpenConnection();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = "SELECT favorites_json, recents_json, ui_prefs_json FROM user_state WHERE user_id = $uid;";
        cmd.Parameters.AddWithValue("$uid", userId);
        using var reader = cmd.ExecuteReader();
        if (!reader.Read())
            return new UserStateDto([], [], new Dictionary<string, JsonElement>());

        var favs = DeserializeList(reader.GetString(0));
        var recents = DeserializeList(reader.GetString(1));
        var prefs = DeserializeDict(reader.GetString(2));
        return new UserStateDto(favs, recents, prefs);
    }

    public void SaveUserState(string userId, UserStateDto state)
    {
        var now = DateTimeOffset.UtcNow.ToString("O");
        lock (_writeLock)
        {
            using var conn = OpenConnection();
            using var cmd = conn.CreateCommand();
            cmd.CommandText = """
                INSERT INTO user_state (user_id, favorites_json, recents_json, ui_prefs_json, updated_at)
                VALUES ($uid, $favs, $recents, $prefs, $now)
                ON CONFLICT(user_id) DO UPDATE SET
                    favorites_json = excluded.favorites_json,
                    recents_json = excluded.recents_json,
                    ui_prefs_json = excluded.ui_prefs_json,
                    updated_at = excluded.updated_at;
                """;
            cmd.Parameters.AddWithValue("$uid", userId);
            cmd.Parameters.AddWithValue("$favs", JsonSerializer.Serialize(state.Favorites ?? []));
            cmd.Parameters.AddWithValue("$recents", JsonSerializer.Serialize((state.Recents ?? []).Take(50).ToList()));
            cmd.Parameters.AddWithValue("$prefs", JsonSerializer.Serialize(state.UiPrefs ?? new Dictionary<string, JsonElement>()));
            cmd.Parameters.AddWithValue("$now", now);
            cmd.ExecuteNonQuery();
        }
    }

    private static UserRecord ReadUser(SqliteDataReader r) => new(
        r.GetString(0),
        r.GetString(1),
        r.GetString(2),
        r.GetInt32(3) == 1,
        r.GetString(4),
        r.GetString(5));

    private static List<string> DeserializeList(string json)
    {
        try { return JsonSerializer.Deserialize<List<string>>(json) ?? []; }
        catch { return []; }
    }

    private static Dictionary<string, JsonElement> DeserializeDict(string json)
    {
        try { return JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(json) ?? new Dictionary<string, JsonElement>(); }
        catch { return new Dictionary<string, JsonElement>(); }
    }

    private static string HashToken(string rawToken) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(rawToken)));

    internal static string HashPassword(string password)
    {
        var salt = RandomNumberGenerator.GetBytes(16);
        var hash = Rfc2898DeriveBytes.Pbkdf2(password, salt, Pbkdf2Iterations, HashAlgorithmName.SHA256, 32);
        return $"pbkdf2${Pbkdf2Iterations}${Convert.ToBase64String(salt)}${Convert.ToBase64String(hash)}";
    }

    internal static bool VerifyPassword(string password, string stored)
    {
        var parts = stored.Split('$');
        if (parts.Length != 4 || parts[0] != "pbkdf2") return false;
        if (!int.TryParse(parts[1], NumberStyles.Integer, CultureInfo.InvariantCulture, out var iter)) return false;
        try
        {
            var salt = Convert.FromBase64String(parts[2]);
            var expected = Convert.FromBase64String(parts[3]);
            var actual = Rfc2898DeriveBytes.Pbkdf2(password, salt, iter, HashAlgorithmName.SHA256, expected.Length);
            return CryptographicOperations.FixedTimeEquals(expected, actual);
        }
        catch
        {
            return false;
        }
    }
}
