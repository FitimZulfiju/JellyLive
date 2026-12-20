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

    [HttpGet("{sourceId}/{kind}/{itemId}")]
    [HttpHead("{sourceId}/{kind}/{itemId}")]
    [Authorize]
    public async Task ProxyItem(
        string sourceId,
        string kind,
        string itemId,
        [FromQuery] string? ext,
        CancellationToken cancellationToken)
    {
        var source = _catalog.GetSourceById(sourceId);
        if (source is null)
        {
            Response.StatusCode = 404;
            return;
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
                var channels = await _catalog.GetLiveChannelsAsync(sourceId, cancellationToken: cancellationToken).ConfigureAwait(false);
                targetUrl = channels.FirstOrDefault(c => string.Equals(c.Id, itemId, StringComparison.OrdinalIgnoreCase))?.StreamUrl;
            }
            else if (source.Type == IptvSourceType.Stalker)
            {
                var channels = await _catalog.GetLiveChannelsAsync(sourceId, cancellationToken: cancellationToken).ConfigureAwait(false);
                var cmd = channels.FirstOrDefault(c => string.Equals(c.Id, itemId, StringComparison.OrdinalIgnoreCase))?.StreamUrl;
                if (!string.IsNullOrWhiteSpace(cmd))
                {
                    targetUrl = await _catalog.ResolveStalkerStreamAsync(sourceId, "live", cmd, cancellationToken).ConfigureAwait(false);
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
            var items = await _catalog.GetVodItemsAsync(sourceId, cancellationToken: cancellationToken).ConfigureAwait(false);
            var cmd = items.FirstOrDefault(i => string.Equals(i.Id, itemId, StringComparison.OrdinalIgnoreCase))?.StreamUrl;
            if (!string.IsNullOrWhiteSpace(cmd))
            {
                targetUrl = await _catalog.ResolveStalkerStreamAsync(sourceId, "vod", cmd, cancellationToken).ConfigureAwait(false);
            }
        }
        else if (normKind is "series" or "episode" && source.Type == IptvSourceType.Xtream)
        {
            var safeExt = string.IsNullOrWhiteSpace(ext) ? "mp4" : ext.Trim().TrimStart('.');
            targetUrl = XtreamClient.BuildEpisodeStreamUrl(source, itemId, safeExt);
        }

        if (string.IsNullOrWhiteSpace(targetUrl))
        {
            Response.StatusCode = 404;
            return;
        }

        await _proxy.ProxyAsync(HttpContext, targetUrl, cancellationToken).ConfigureAwait(false);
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
