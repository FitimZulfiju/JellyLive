namespace Jellyfin.Plugin.JellyLive.Api;

public sealed partial class SourcesController
{
    [HttpGet("native-live-tv")]
    [Authorize(Policy = "RequiresElevation")]
    public IActionResult GetNativeLiveTvSources()
    {
        if (_configurationManager is null)
        {
            return StatusCode(503, new { error = "Configuration manager not available." });
        }

        LiveTvOptions? liveTvOptions;
        try
        {
            liveTvOptions = _configurationManager.GetConfiguration<LiveTvOptions>("livetv");
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { error = "Unable to read Jellyfin Live TV configuration: " + ex.Message });
        }

        var existingSources = Plugin.Instance?.Configuration.Sources ?? [];
        var xmltvUrls = (liveTvOptions?.ListingProviders ?? [])
            .Where(lp => string.Equals(lp.Type, "xmltv", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrWhiteSpace(lp.Path))
            .Select(lp => lp.Path!.Trim())
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();
        var defaultXmltv = xmltvUrls.FirstOrDefault() ?? string.Empty;

        var tuners = (liveTvOptions?.TunerHosts ?? [])
            .Select((t, idx) =>
            {
                var id = string.IsNullOrWhiteSpace(t.Id) ? $"idx-{idx}" : t.Id.Trim();
                var rawUrl = (t.Url ?? string.Empty).Trim();
                var isM3u = string.Equals(t.Type, "m3u", StringComparison.OrdinalIgnoreCase);
                var supported = isM3u && !string.IsNullOrWhiteSpace(rawUrl);
                var skipReason = !isM3u
                    ? $"Tuner type '{t.Type}' is not an M3U/IPTV source - keep it in native Live TV."
                    : string.IsNullOrWhiteSpace(rawUrl)
                        ? "Tuner has no URL configured."
                        : string.Empty;

                var xBase = string.Empty;
                var xUser = string.Empty;
                var isXtream = supported && TryParseXtreamGetPhp(rawUrl, out xBase, out xUser, out _);
                var alreadyImported = supported && IsNativeTunerAlreadyImported(existingSources, rawUrl, isXtream ? xBase : string.Empty, isXtream ? xUser : string.Empty);

                var name = !string.IsNullOrWhiteSpace(t.FriendlyName)
                    ? t.FriendlyName.Trim()
                    : TryGetHostLabel(rawUrl, isM3u ? "M3U Tuner" : (t.Type ?? "Tuner"));

                return new
                {
                    id,
                    name,
                    type = t.Type ?? string.Empty,
                    supported,
                    skipReason,
                    detectedKind = isXtream ? "xtream" : (isM3u ? "m3u" : "other"),
                    displayUrl = supported ? RedactUrl(rawUrl) : string.Empty,
                    epgUrl = supported && !string.IsNullOrEmpty(defaultXmltv) ? RedactUrl(defaultXmltv) : string.Empty,
                    hasEpg = supported && !string.IsNullOrEmpty(defaultXmltv),
                    alreadyImported
                };
            })
            .ToList();

        return Ok(new
        {
            tuners,
            xmltvCount = xmltvUrls.Count,
            xmltvProviders = xmltvUrls.Select(RedactUrl).ToList()
        });
    }

    [HttpPost("import-native")]
    [Authorize(Policy = "RequiresElevation")]
    public IActionResult ImportNativeLiveTvSources([FromBody] ImportNativeRequest? request)
    {
        var plugin = Plugin.Instance;
        if (plugin is null)
        {
            return StatusCode(503, new { error = "Plugin instance not initialized." });
        }

        if (_configurationManager is null)
        {
            return StatusCode(503, new { error = "Configuration manager not available." });
        }

        var selectedIds = new HashSet<string>(
            (request?.TunerIds ?? []).Where(id => !string.IsNullOrWhiteSpace(id)).Select(id => id.Trim()),
            StringComparer.OrdinalIgnoreCase);

        if (selectedIds.Count == 0)
        {
            return BadRequest(new { error = "Select at least one native Live TV tuner to import." });
        }

        LiveTvOptions? liveTvOptions;
        try
        {
            liveTvOptions = _configurationManager.GetConfiguration<LiveTvOptions>("livetv");
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { error = "Unable to read Jellyfin Live TV configuration: " + ex.Message });
        }

        var convertXtream = request?.ConvertXtream ?? true;
        var attachXmltv = request?.AttachXmltv ?? true;
        var xmltvUrl = attachXmltv
            ? (liveTvOptions?.ListingProviders ?? [])
                .FirstOrDefault(lp => string.Equals(lp.Type, "xmltv", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrWhiteSpace(lp.Path))
                ?.Path?.Trim() ?? string.Empty
            : string.Empty;

        List<IptvSourceConfig> list = [.. plugin.Configuration.Sources ?? []];
        var imported = new List<object>();
        var skipped = 0;

        var tuners = liveTvOptions?.TunerHosts ?? [];
        for (var i = 0; i < tuners.Length; i++)
        {
            var t = tuners[i];
            var tid = string.IsNullOrWhiteSpace(t.Id) ? $"idx-{i}" : t.Id.Trim();
            if (!selectedIds.Contains(tid))
            {
                continue;
            }

            var rawUrl = (t.Url ?? string.Empty).Trim();
            if (!string.Equals(t.Type, "m3u", StringComparison.OrdinalIgnoreCase) || string.IsNullOrWhiteSpace(rawUrl))
            {
                skipped++;
                continue;
            }

            var parsedXtream = TryParseXtreamGetPhp(rawUrl, out var xBase, out var xUser, out var xPass);
            if (IsNativeTunerAlreadyImported(list, rawUrl, parsedXtream ? xBase : string.Empty, parsedXtream ? xUser : string.Empty))
            {
                skipped++;
                continue;
            }

            var name = !string.IsNullOrWhiteSpace(t.FriendlyName)
                ? t.FriendlyName.Trim()
                : TryGetHostLabel(rawUrl, parsedXtream ? "Xtream Source" : "M3U Source");

            var newId = Guid.NewGuid().ToString("N")[..12];
            IptvSourceConfig src;
            if (convertXtream && parsedXtream)
            {
                src = new IptvSourceConfig
                {
                    Id = newId,
                    Name = name,
                    Type = IptvSourceType.Xtream,
                    Enabled = true,
                    Url = xBase,
                    Username = xUser,
                    Password = xPass,
                    AutoEpg = true,
                    EpgUrl = xmltvUrl,
                    CacheMinutes = 30
                };
            }
            else
            {
                src = new IptvSourceConfig
                {
                    Id = newId,
                    Name = name,
                    Type = IptvSourceType.M3u,
                    Enabled = true,
                    Url = XtreamClient.NormalizeBaseUrl(rawUrl),
                    AutoEpg = true,
                    EpgUrl = xmltvUrl,
                    CacheMinutes = 30
                };
            }

            list.Add(src);
            imported.Add(new { id = src.Id, name = src.Name, type = src.Type.ToString() });
        }

        if (imported.Count > 0)
        {
            plugin.Configuration.Sources = list;
            plugin.SaveConfiguration();
            foreach (dynamic item in imported)
            {
                string sid = item.id;
                _catalog.InvalidateSource(sid);
                _ = Task.Run(() => _catalog.PrewarmSourceAsync(sid));
            }
        }

        return Ok(new
        {
            ok = true,
            importedCount = imported.Count,
            skippedCount = skipped,
            imported,
            sources = _catalog.GetPublicSources()
        });
    }

    public sealed class ImportNativeRequest
    {
        public List<string>? TunerIds { get; set; }

        public bool ConvertXtream { get; set; } = true;

        public bool AttachXmltv { get; set; } = true;
    }

    private static bool TryParseXtreamGetPhp(string url, out string baseUrl, out string username, out string password)
    {
        baseUrl = string.Empty;
        username = string.Empty;
        password = string.Empty;

        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri))
        {
            return false;
        }

        if (!uri.AbsolutePath.EndsWith("/get.php", StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }

        var query = HttpUtility.ParseQueryString(uri.Query);
        var u = query["username"];
        var p = query["password"];
        if (string.IsNullOrWhiteSpace(u) || string.IsNullOrWhiteSpace(p))
        {
            return false;
        }

        var builder = new UriBuilder(uri.Scheme, uri.Host, uri.IsDefaultPort ? -1 : uri.Port);
        baseUrl = XtreamClient.NormalizeBaseUrl(builder.Uri.ToString());
        username = u.Trim();
        password = p;
        return true;
    }

    private static bool IsNativeTunerAlreadyImported(
        IEnumerable<IptvSourceConfig> existing,
        string rawUrl,
        string xtreamBase,
        string xtreamUser)
    {
        var normRaw = XtreamClient.NormalizeBaseUrl(rawUrl);
        foreach (var s in existing)
        {
            var normS = XtreamClient.NormalizeBaseUrl(s.Url ?? string.Empty);
            if (!string.IsNullOrEmpty(normS) && string.Equals(normS, normRaw, StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }

            if (!string.IsNullOrEmpty(xtreamBase)
                && s.Type == IptvSourceType.Xtream
                && string.Equals(normS, xtreamBase, StringComparison.OrdinalIgnoreCase)
                && string.Equals((s.Username ?? string.Empty).Trim(), xtreamUser, StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }
        }

        return false;
    }

    private static string RedactUrl(string url)
    {
        if (string.IsNullOrWhiteSpace(url))
        {
            return string.Empty;
        }

        var redacted = Regex.Replace(url, @"([?&](?:password|pass|pwd|token|api_key)=)[^&]*", "$1***", RegexOptions.IgnoreCase);
        redacted = Regex.Replace(redacted, @"(https?://)[^/@:\s]+:[^/@\s]+@", "$1***:***@", RegexOptions.IgnoreCase);
        return redacted;
    }

    private static string TryGetHostLabel(string url, string fallback)
    {
        if (Uri.TryCreate(url, UriKind.Absolute, out var uri) && !string.IsNullOrWhiteSpace(uri.Host))
        {
            return uri.Host;
        }

        return fallback;
    }
}
