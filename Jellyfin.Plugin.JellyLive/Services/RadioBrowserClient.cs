using System.Collections.Concurrent;
using System.Text.Json;
using Jellyfin.Plugin.JellyLive.Models;

namespace Jellyfin.Plugin.JellyLive.Services;

public sealed record RadioCatalogResult(
    IReadOnlyList<SourceCategoryDto> Categories,
    IReadOnlyList<SourceChannelDto> Channels);

public sealed class RadioBrowserClient
{
    public const string DefaultBaseUrl = "https://de1.api.radio-browser.info";
    private const string UserAgent = "JellyLive/2.7";
    private readonly HttpClient _http;
    private readonly ConcurrentDictionary<string, string> _resolvedUrls = new(StringComparer.OrdinalIgnoreCase);

    public RadioBrowserClient() : this(CreateDefaultHttpClient())
    {
    }

    public RadioBrowserClient(HttpClient http)
    {
        _http = http;
    }

    private static HttpClient CreateDefaultHttpClient()
    {
        var client = new HttpClient { Timeout = TimeSpan.FromSeconds(20) };
        client.DefaultRequestHeaders.TryAddWithoutValidation("User-Agent", UserAgent);
        client.DefaultRequestHeaders.TryAddWithoutValidation("Accept", "application/json");
        return client;
    }

    public static bool IsRadioBrowserUrl(string? raw)
        => !string.IsNullOrWhiteSpace(raw) && raw.Contains("radio-browser.info", StringComparison.OrdinalIgnoreCase);

    public static string NormalizeBaseUrl(string? raw)
    {
        var trimmed = raw?.Trim() ?? string.Empty;
        if (string.IsNullOrWhiteSpace(trimmed)) return DefaultBaseUrl;
        if (!Uri.TryCreate(trimmed, UriKind.Absolute, out var uri)) return DefaultBaseUrl;
        if (!uri.Host.Contains("radio-browser.info", StringComparison.OrdinalIgnoreCase)) return DefaultBaseUrl;
        var host = string.Equals(uri.Host, "api.radio-browser.info", StringComparison.OrdinalIgnoreCase)
            ? "de1.api.radio-browser.info"
            : uri.Host;
        return $"{uri.Scheme.ToLowerInvariant()}://{host}";
    }

    public async Task<SourceTestResultDto> TestAsync(IptvSourceConfig source, CancellationToken cancellationToken = default)
    {
        var baseUrl = NormalizeBaseUrl(source.Url);
        try
        {
            using var resp = await _http.GetAsync($"{baseUrl}/json/stats", cancellationToken).ConfigureAwait(false);
            if (!resp.IsSuccessStatusCode)
            {
                return new SourceTestResultDto(false, $"Radio Browser returned HTTP {(int)resp.StatusCode}.");
            }

            var json = await resp.Content.ReadAsStringAsync(cancellationToken).ConfigureAwait(false);
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            var stations = root.TryGetProperty("stations", out var st) ? st.GetInt32() : 0;
            var countries = root.TryGetProperty("countries", out var co) ? co.GetInt32() : 0;
            var tags = root.TryGetProperty("tags", out var tg) ? tg.GetInt32() : 0;
            return new SourceTestResultDto(
                true,
                $"Connected to Radio Browser ({stations:N0} stations, {countries:N0} countries, {tags:N0} genres).",
                ChannelCount: stations);
        }
        catch (Exception ex)
        {
            return new SourceTestResultDto(false, $"Radio Browser failed: {ex.Message}");
        }
    }

    public async Task<RadioCatalogResult> GetCatalogAsync(
        IptvSourceConfig source,
        int limit = 1500,
        CancellationToken cancellationToken = default)
    {
        var baseUrl = NormalizeBaseUrl(source.Url);
        var clamped = Math.Clamp(limit, 1, 2000);
        using var resp = await _http
            .GetAsync($"{baseUrl}/json/stations/search?hidebroken=true&order=votes&reverse=true&limit={clamped}", cancellationToken)
            .ConfigureAwait(false);
        resp.EnsureSuccessStatusCode();

        var json = await resp.Content.ReadAsStringAsync(cancellationToken).ConfigureAwait(false);
        using var doc = JsonDocument.Parse(json);
        if (doc.RootElement.ValueKind != JsonValueKind.Array)
        {
            return new RadioCatalogResult([], []);
        }

        var catMap = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        var channels = new List<SourceChannelDto>(doc.RootElement.GetArrayLength());
        var num = 1;

        foreach (var o in doc.RootElement.EnumerateArray())
        {
            var uuid = GetStr(o, "stationuuid");
            var name = GetStr(o, "name");
            var streamUrl = GetStr(o, "url_resolved");
            if (string.IsNullOrWhiteSpace(streamUrl)) streamUrl = GetStr(o, "url");
            if (string.IsNullOrWhiteSpace(uuid) || string.IsNullOrWhiteSpace(name) || string.IsNullOrWhiteSpace(streamUrl))
            {
                continue;
            }

            var code = GetStr(o, "countrycode").ToUpperInvariant();
            var country = GetStr(o, "country");
            if (string.IsNullOrWhiteSpace(country)) country = string.IsNullOrWhiteSpace(code) ? "World" : code;
            var catId = string.IsNullOrWhiteSpace(code) ? "world" : $"country:{code}";
            catMap.TryAdd(catId, country);

            var favicon = GetStr(o, "favicon");
            if (string.Equals(favicon, "null", StringComparison.OrdinalIgnoreCase)) favicon = string.Empty;

            var rawTags = GetStr(o, "tags")
                .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                .Take(3)
                .ToArray();
            var tags = rawTags.Length > 0 ? string.Join(", ", rawTags) : null;
            var codec = GetStr(o, "codec").ToUpperInvariant();
            var bitrate = o.TryGetProperty("bitrate", out var br) && br.ValueKind == JsonValueKind.Number ? br.GetInt32() : 0;

            _resolvedUrls[uuid] = streamUrl;
            channels.Add(new SourceChannelDto(
                SourceId: source.Id,
                Id: uuid,
                Name: name,
                CategoryId: catId,
                Number: (num++).ToString(),
                LogoUrl: string.IsNullOrWhiteSpace(favicon) ? null : favicon,
                TvgId: null,
                HasArchive: false,
                ArchiveDays: 0,
                StreamUrl: streamUrl,
                Codec: string.IsNullOrWhiteSpace(codec) ? null : codec,
                BitrateKbps: bitrate > 0 ? bitrate : null,
                Tags: tags,
                Country: country));
        }

        var categories = catMap
            .OrderBy(kv => kv.Value, StringComparer.OrdinalIgnoreCase)
            .Select(kv => new SourceCategoryDto(kv.Key, kv.Value, "live"))
            .ToList();

        return new RadioCatalogResult(categories, channels);
    }

    public async Task<string?> ResolveStreamUrlAsync(IptvSourceConfig source, string stationUuid, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(stationUuid)) return null;
        if (_resolvedUrls.TryGetValue(stationUuid, out var cached) && !string.IsNullOrWhiteSpace(cached))
        {
            return cached;
        }

        var baseUrl = NormalizeBaseUrl(source.Url);
        try
        {
            using var resp = await _http.GetAsync($"{baseUrl}/json/stations/byuuid/{Uri.EscapeDataString(stationUuid)}", cancellationToken).ConfigureAwait(false);
            if (!resp.IsSuccessStatusCode) return null;
            var json = await resp.Content.ReadAsStringAsync(cancellationToken).ConfigureAwait(false);
            using var doc = JsonDocument.Parse(json);
            if (doc.RootElement.ValueKind != JsonValueKind.Array || doc.RootElement.GetArrayLength() == 0) return null;
            var first = doc.RootElement[0];
            var url = GetStr(first, "url_resolved");
            if (string.IsNullOrWhiteSpace(url)) url = GetStr(first, "url");
            if (!string.IsNullOrWhiteSpace(url)) _resolvedUrls[stationUuid] = url;
            return string.IsNullOrWhiteSpace(url) ? null : url;
        }
        catch
        {
            return null;
        }
    }

    private static string GetStr(JsonElement obj, string prop)
        => obj.TryGetProperty(prop, out var el) && el.ValueKind == JsonValueKind.String
            ? (el.GetString()?.Trim() ?? string.Empty)
            : string.Empty;
}
