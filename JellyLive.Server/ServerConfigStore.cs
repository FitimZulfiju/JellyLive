namespace JellyLive.Server;

public sealed class ServerConfig
{
    public string DeviceId { get; set; } = "JL" + Guid.NewGuid().ToString("N")[..6].ToUpperInvariant();
    public string FriendlyName { get; set; } = "JellyLive";
    public int TunerCount { get; set; } = 4;
    public List<IptvSourceConfig> Sources { get; set; } = [];
    public List<SourceViewConfig> SourceViews { get; set; } = [];
    public string? FilterPinHash { get; set; }
}

public sealed class ServerConfigStore
{
    private readonly string _path;
    private readonly object _lock = new();
    private ServerConfig _config;

    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        WriteIndented = true,
        PropertyNameCaseInsensitive = true
    };

    public ServerConfigStore()
    {
        var dataDir = Environment.GetEnvironmentVariable("JELLYLIVE_DATA_DIR")
            ?? Path.Combine(AppContext.BaseDirectory, "data");
        Directory.CreateDirectory(dataDir);
        _path = Path.Combine(dataDir, "config.json");
        _config = Load();
    }

    public ServerConfig Current
    {
        get
        {
            lock (_lock) return _config;
        }
    }

    public void Save(Action<ServerConfig> mutate)
    {
        lock (_lock)
        {
            mutate(_config);
            var tmp = _path + ".tmp";
            File.WriteAllText(tmp, System.Text.Json.JsonSerializer.Serialize(_config, JsonOpts));
            File.Move(tmp, _path, overwrite: true);
        }
    }

    private ServerConfig Load()
    {
        try
        {
            if (File.Exists(_path))
            {
                var json = File.ReadAllText(_path);
                var parsed = System.Text.Json.JsonSerializer.Deserialize<ServerConfig>(json, JsonOpts);
                if (parsed is not null)
                {
                    parsed.Sources ??= [];
                    parsed.SourceViews ??= [];
                    return parsed;
                }
            }
        }
        catch
        {
            /* start with fresh defaults */
        }

        return new ServerConfig();
    }
}
