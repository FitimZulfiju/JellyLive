namespace Jellyfin.Plugin.JellyLive.Api;

[ApiController]
[Route("JellyLive/stream")]
public sealed class StreamController : ControllerBase
{
    private readonly SourceCatalogService _catalog;
    private readonly StreamProxyService _proxy;

    public StreamController(SourceCatalogService catalog, StreamProxyService proxy)
    {
        _catalog = catalog;
        _proxy = proxy;
    }

    [HttpGet("{sourceId}/{kind}/{itemId}/probe")]
    [Authorize]
    public async Task<IActionResult> ProbeAudio(
        string sourceId,
        string kind,
        string itemId,
        [FromQuery] string? ext,
        CancellationToken cancellationToken)
    {
        var targetUrl = await ResolveTargetUrlAsync(sourceId, kind, itemId, ext, cancellationToken).ConfigureAwait(false);
        if (string.IsNullOrWhiteSpace(targetUrl))
        {
            return NotFound();
        }

        var (codec, duration, needsTranscode, ffmpegAvailable) = await _proxy.ProbeAudioCodecAsync(targetUrl, cancellationToken).ConfigureAwait(false);
        return Ok(new { codec, duration, needsTranscode, ffmpegAvailable });
    }

    [HttpGet("{sourceId}/{kind}/{itemId}/diagnose")]
    [Authorize]
    public async Task<IActionResult> Diagnose(
        string sourceId,
        string kind,
        string itemId,
        [FromQuery] string? ext,
        CancellationToken cancellationToken)
    {
        var targetUrl = await ResolveTargetUrlAsync(sourceId, kind, itemId, ext, cancellationToken).ConfigureAwait(false);
        if (string.IsNullOrWhiteSpace(targetUrl))
        {
            return NotFound(new
            {
                reachable = false,
                errorKind = "not_found",
                friendlyMessage = "This channel could not be resolved or is disabled by your category filter."
            });
        }

        var result = await _proxy.DiagnoseStreamAsync(targetUrl, cancellationToken).ConfigureAwait(false);
        return Ok(result);
    }

    [HttpGet("{sourceId}/{kind}/{itemId}")]
    [HttpHead("{sourceId}/{kind}/{itemId}")]
    [Authorize]
    public async Task ProxyItem(
        string sourceId,
        string kind,
        string itemId,
        [FromQuery] string? ext,
        [FromQuery] string? audio,
        [FromQuery] double? start,
        CancellationToken cancellationToken)
    {
        var targetUrl = await ResolveTargetUrlAsync(sourceId, kind, itemId, ext, cancellationToken).ConfigureAwait(false);
        if (string.IsNullOrWhiteSpace(targetUrl))
        {
            Response.StatusCode = 404;
            return;
        }

        var normKind = kind.Trim().ToLowerInvariant();
        if (string.Equals(audio, "aac", StringComparison.OrdinalIgnoreCase)
            && normKind is "vod" or "movie" or "series" or "episode"
            && !HttpMethods.IsHead(HttpContext.Request.Method))
        {
            await _proxy.ProxyAudioTranscodeAsync(HttpContext, targetUrl, start ?? 0, cancellationToken).ConfigureAwait(false);
            return;
        }

        await _proxy.ProxyAsync(HttpContext, targetUrl, cancellationToken).ConfigureAwait(false);
    }

    private string? CurrentUserId()
        => User?.FindFirst("Jellyfin-UserId")?.Value
            ?? User?.FindFirst(ClaimTypes.NameIdentifier)?.Value;

    private async Task<string?> ResolveTargetUrlAsync(
        string sourceId,
        string kind,
        string itemId,
        string? ext,
        CancellationToken cancellationToken)
    {
        var userId = CurrentUserId();
        IptvSourceConfig source;
        try
        {
            (source, _) = _catalog.ResolveAccess(sourceId, userId);
        }
        catch (KeyNotFoundException)
        {
            return null;
        }

        // Server-side enforcement: block direct URL playback of excluded categories or items
        if (!await _catalog.IsItemAllowedForUserAsync(sourceId, kind, itemId, userId, cancellationToken).ConfigureAwait(false))
        {
            return null;
        }

        string? targetUrl = null;
        var normKind = kind.Trim().ToLowerInvariant();

        if (normKind == "live")
        {
            if (source.Type == IptvSourceType.Xtream)
            {
                var safeExt = string.IsNullOrWhiteSpace(ext) ? "m3u8" : ext.Trim().TrimStart('.');
                targetUrl = XtreamClient.BuildLiveStreamUrl(source, itemId, safeExt);
            }
            else if (source.Type == IptvSourceType.M3u)
            {
                var channels = await _catalog.GetLiveChannelsAsync(sourceId, cancellationToken: cancellationToken, userId: userId).ConfigureAwait(false);
                targetUrl = channels.FirstOrDefault(c => string.Equals(c.Id, itemId, StringComparison.OrdinalIgnoreCase))?.StreamUrl;
            }
            else if (source.Type == IptvSourceType.Stalker)
            {
                var channels = await _catalog.GetLiveChannelsAsync(sourceId, cancellationToken: cancellationToken, userId: userId).ConfigureAwait(false);
                var cmd = channels.FirstOrDefault(c => string.Equals(c.Id, itemId, StringComparison.OrdinalIgnoreCase))?.StreamUrl;
                if (!string.IsNullOrWhiteSpace(cmd))
                {
                    targetUrl = await _catalog.ResolveStalkerStreamAsync(source.Id, "live", cmd, cancellationToken).ConfigureAwait(false);
                }
            }
        }
        else if (normKind is "vod" or "movie" && source.Type == IptvSourceType.Xtream)
        {
            var safeExt = string.IsNullOrWhiteSpace(ext) ? "mp4" : ext.Trim().TrimStart('.');
            targetUrl = XtreamClient.BuildVodStreamUrl(source, itemId, safeExt);
        }
        else if (normKind is "vod" or "movie" && source.Type == IptvSourceType.Stalker)
        {
            var items = await _catalog.GetVodItemsAsync(sourceId, cancellationToken: cancellationToken, userId: userId).ConfigureAwait(false);
            var cmd = items.FirstOrDefault(i => string.Equals(i.Id, itemId, StringComparison.OrdinalIgnoreCase))?.StreamUrl;
            if (!string.IsNullOrWhiteSpace(cmd))
            {
                targetUrl = await _catalog.ResolveStalkerStreamAsync(source.Id, "vod", cmd, cancellationToken).ConfigureAwait(false);
            }
        }
        else if (normKind is "series" or "episode" && source.Type == IptvSourceType.Xtream)
        {
            var safeExt = string.IsNullOrWhiteSpace(ext) ? "mp4" : ext.Trim().TrimStart('.');
            targetUrl = XtreamClient.BuildEpisodeStreamUrl(source, itemId, safeExt);
        }

        return targetUrl;
    }

    [HttpGet("seg/{token}")]
    [HttpHead("seg/{token}")]
    [AllowAnonymous]
    public async Task ProxySegment(string token, CancellationToken cancellationToken)
    {
        if (!_proxy.TryResolveToken(token, out var url))
        {
            Response.StatusCode = 404;
            return;
        }

        await _proxy.ProxyAsync(HttpContext, url, cancellationToken).ConfigureAwait(false);
    }
}
