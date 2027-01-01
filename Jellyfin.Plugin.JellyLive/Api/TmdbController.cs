namespace Jellyfin.Plugin.JellyLive.Api;

[ApiController]
[Route("JellyLive/tmdb")]
public sealed class TmdbController : ControllerBase
{
    private readonly TmdbMetadataService _tmdb;

    public TmdbController(TmdbMetadataService tmdb)
    {
        _tmdb = tmdb;
    }

    [HttpGet("status")]
    [Authorize]
    public IActionResult GetStatus()
    {
        var cfg = Plugin.Instance?.Configuration;
        return Ok(new
        {
            enabled = cfg?.EnableTmdbMetadata ?? false,
            hasKey = !string.IsNullOrWhiteSpace(cfg?.TmdbApiKey),
            region = string.IsNullOrWhiteSpace(cfg?.TmdbRegion) ? "US" : cfg!.TmdbRegion,
            cachedEntries = _tmdb.CachedCount
        });
    }

    [HttpGet("lookup")]
    [Authorize]
    public async Task<IActionResult> Lookup(
        [FromQuery] string title,
        [FromQuery] string kind = "movie",
        [FromQuery] string? year = null,
        CancellationToken cancellationToken = default)
    {
        var result = await _tmdb.LookupAsync(title, kind, year, cancellationToken).ConfigureAwait(false);
        return result is null ? Ok(new { found = false }) : Ok(new { found = true, metadata = result });
    }

    /// <summary>The movie or series behind a program of the guide, or null when there is no clear match.</summary>
    [HttpGet("program")]
    [Authorize]
    public async Task<IActionResult> Program(
        [FromQuery] string title,
        [FromQuery] string kind = "movie",
        [FromQuery] string? year = null,
        CancellationToken cancellationToken = default)
        => Ok(new { details = await _tmdb.GetProgramDetailsAsync(title, kind == "series", year, cancellationToken).ConfigureAwait(false) });

    [HttpPost("clear-cache")]
    [Authorize(Policy = "RequiresElevation")]
    public IActionResult ClearCache()
    {
        _tmdb.ClearCache();
        return Ok(new { ok = true, cachedEntries = 0 });
    }

    public sealed record TestKeyBody(string ApiKey);

    [HttpPost("test-key")]
    [Authorize(Policy = "RequiresElevation")]
    public async Task<IActionResult> TestKey([FromBody] TestKeyBody body, CancellationToken cancellationToken)
    {
        var (ok, message) = await _tmdb.TestApiKeyAsync(body.ApiKey, cancellationToken).ConfigureAwait(false);
        return Ok(new { ok, message });
    }

    [HttpGet("detect-key")]
    [Authorize(Policy = "RequiresElevation")]
    public IActionResult DetectKey()
    {
        var cfgDir = Plugin.Instance?.DataFolderPath is { Length: > 0 } dataDir
            ? Path.GetDirectoryName(dataDir)
            : null;
        var (found, source, apiKey) = TmdbMetadataService.DetectExistingApiKey(cfgDir);
        return found
            ? Ok(new { found = true, source, apiKey })
            : Ok(new { found = false });
    }
}
