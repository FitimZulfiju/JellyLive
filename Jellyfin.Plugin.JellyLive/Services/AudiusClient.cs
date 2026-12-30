using System.Collections.Concurrent;
using System.Text.Json;
using Jellyfin.Plugin.JellyLive.Models;

namespace Jellyfin.Plugin.JellyLive.Services;

public sealed record AudiusCatalogResult(
    IReadOnlyList<SourceCategoryDto> Categories,
    IReadOnlyList<SourceVodItemDto> Tracks);

public sealed class AudiusClient
{
    public const string DefaultBaseUrl = "https://api.audius.co";
    private const string AppName = "JellyLive";
    private readonly HttpClient _http;
    private readonly ConcurrentDictionary<string, string> _streamUrls = new(StringComparer.OrdinalIgnoreCase);

    public AudiusClient() : this(CreateDefaultHttpClient())
    {
    }

    public AudiusClient(HttpClient http)
    {
        _http = http;
    }

    private static HttpClient CreateDefaultHttpClient()
    {
        var client = new HttpClient { Timeout = TimeSpan.FromSeconds(20) };
        client.DefaultRequestHeaders.TryAddWithoutValidation("User-Agent", "JellyLive/2.7");
        client.DefaultRequestHeaders.TryAddWithoutValidation("Accept", "application/json");
        return client;
    }

    public static bool IsAudiusUrl(string? raw)
        => !string.IsNullOrWhiteSpace(raw) && raw.Contains("audius.co", StringComparison.OrdinalIgnoreCase);

    public static string NormalizeBaseUrl(string? raw) => DefaultBaseUrl;

    public async Task<SourceTestResultDto> TestAsync(IptvSourceConfig source, CancellationToken cancellationToken = default)
    {
        var baseUrl = NormalizeBaseUrl(source.Url);
        try
        {
            using var resp = await _http
                .GetAsync($"{baseUrl}/v1/tracks/trending?app_name={AppName}&limit=5", cancellationToken)
                .ConfigureAwait(false);
            if (!resp.IsSuccessStatusCode)
            {
                return new SourceTestResultDto(false, $"Audius returned HTTP {(int)resp.StatusCode}.");
            }

            var json = await resp.Content.ReadAsStringAsync(cancellationToken).ConfigureAwait(false);
            using var doc = JsonDocument.Parse(json);
            var count = doc.RootElement.TryGetProperty("data", out var data) && data.ValueKind == JsonValueKind.Array
                ? data.GetArrayLength()
                : 0;
            return count > 0
                ? new SourceTestResultDto(true, "Connected to Audius Music (trending ready).")
                : new SourceTestResultDto(false, "Connected to Audius, but no tracks were returned.");
        }
        catch (Exception ex)
        {
            return new SourceTestResultDto(false, $"Audius failed: {ex.Message}");
        }
    }

    public async Task<AudiusCatalogResult> GetCatalogAsync(
        IptvSourceConfig source,
        int limit = 100,
        CancellationToken cancellationToken = default)
    {
        var baseUrl = NormalizeBaseUrl(source.Url);
        var clamped = Math.Clamp(limit, 1, 100);
        using var resp = await _http
            .GetAsync($"{baseUrl}/v1/tracks/trending?app_name={AppName}&limit={clamped}", cancellationToken)
            .ConfigureAwait(false);
        resp.EnsureSuccessStatusCode();

        var json = await resp.Content.ReadAsStringAsync(cancellationToken).ConfigureAwait(false);
        using var doc = JsonDocument.Parse(json);
        if (!doc.RootElement.TryGetProperty("data", out var data) || data.ValueKind != JsonValueKind.Array)
        {
            return new AudiusCatalogResult([], []);
        }

        var catMap = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        var tracks = new List<SourceVodItemDto>(data.GetArrayLength());

        foreach (var o in data.EnumerateArray())
        {
            if (o.TryGetProperty("is_streamable", out var streamable) && streamable.ValueKind == JsonValueKind.False)
            {
                continue;
            }

            var id = GetStr(o, "id");
            var title = GetStr(o, "title");
            if (string.IsNullOrWhiteSpace(id) || string.IsNullOrWhiteSpace(title)) continue;

            var artist = o.TryGetProperty("user", out var u) && u.ValueKind == JsonValueKind.Object ? GetStr(u, "name") : string.Empty;
            var genre = GetStr(o, "genre");
            if (string.IsNullOrWhiteSpace(genre)) genre = "Music";
            var catId = $"genre:{genre}";
            catMap.TryAdd(catId, genre);

            var durSec = o.TryGetProperty("duration", out var d) && d.ValueKind == JsonValueKind.Number ? d.GetInt32() : 0;
            var dur = durSec > 0 ? $"{durSec / 60}:{durSec % 60:D2}" : null;

            string? cover = null;
            if (o.TryGetProperty("artwork", out var art) && art.ValueKind == JsonValueKind.Object)
            {
                var c480 = GetStr(art, "480x480");
                var c150 = GetStr(art, "150x150");
                var c1000 = GetStr(art, "1000x1000");
                cover = !string.IsNullOrWhiteSpace(c480) && !string.Equals(c480, "null", StringComparison.OrdinalIgnoreCase)
                    ? c480
                    : (!string.IsNullOrWhiteSpace(c150) && !string.Equals(c150, "null", StringComparison.OrdinalIgnoreCase)
                        ? c150
                        : (!string.IsNullOrWhiteSpace(c1000) && !string.Equals(c1000, "null", StringComparison.OrdinalIgnoreCase) ? c1000 : null));
            }

            var streamUrl = o.TryGetProperty("stream", out var st) && st.ValueKind == JsonValueKind.Object
                ? GetStr(st, "url")
                : string.Empty;
            if (string.IsNullOrWhiteSpace(streamUrl))
            {
                streamUrl = $"{baseUrl}/v1/tracks/{Uri.EscapeDataString(id)}/stream?app_name={AppName}";
            }
            _streamUrls[id] = streamUrl;

            var plot = string.IsNullOrWhiteSpace(artist) ? genre : $"{artist} · {genre}";
            tracks.Add(new SourceVodItemDto(
                SourceId: source.Id,
                Id: id,
                Name: title,
                Kind: "vod",
                CategoryId: catId,
                PosterUrl: cover,
                BackdropUrl: cover,
                Plot: plot,
                Year: null,
                Rating: null,
                ContainerExtension: "mp3",
                StreamUrl: streamUrl,
                Duration: dur,
                Artist: string.IsNullOrWhiteSpace(artist) ? null : artist,
                Genre: genre,
                Codec: "MP3"));
        }

        var categories = catMap
            .OrderBy(kv => kv.Value, StringComparer.OrdinalIgnoreCase)
            .Select(kv => new SourceCategoryDto(kv.Key, kv.Value, "vod"))
            .ToList();

        return new AudiusCatalogResult(categories, tracks);
    }

    public string ResolveStreamUrl(IptvSourceConfig source, string trackId)
    {
        if (!string.IsNullOrWhiteSpace(trackId) && _streamUrls.TryGetValue(trackId, out var cached) && !string.IsNullOrWhiteSpace(cached))
        {
            return cached;
        }

        return $"{NormalizeBaseUrl(source.Url)}/v1/tracks/{Uri.EscapeDataString(trackId)}/stream?app_name={AppName}";
    }

    private static string GetStr(JsonElement obj, string prop)
        => obj.TryGetProperty(prop, out var el) && el.ValueKind == JsonValueKind.String
            ? (el.GetString()?.Trim() ?? string.Empty)
            : string.Empty;
}
