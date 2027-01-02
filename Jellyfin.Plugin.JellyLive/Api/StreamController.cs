namespace Jellyfin.Plugin.JellyLive.Api;

[ApiController]
[Route("JellyLive/stream")]
public sealed class StreamController : ControllerBase
{
    private readonly SourceCatalogService _catalog;
    private readonly StreamProxyService _proxy;
    private readonly IUserManager _userManager;

    public StreamController(SourceCatalogService catalog, StreamProxyService proxy, IUserManager userManager)
    {
        _catalog = catalog;
        _proxy = proxy;
        _userManager = userManager;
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
        string? targetUrl;
        string? userAgent;
        try
        {
            (targetUrl, userAgent, _) = await ResolveTargetAsync(sourceId, kind, itemId, ext, cancellationToken).ConfigureAwait(false);
        }
        catch
        {
            return Ok(new { codec = (string?)null, duration = (double?)null, needsTranscode = false, ffmpegAvailable = false });
        }
        if (string.IsNullOrWhiteSpace(targetUrl))
        {
            return NotFound();
        }

        var (codec, duration, needsTranscode, ffmpegAvailable) = await _proxy.ProbeAudioCodecAsync(targetUrl, cancellationToken, userAgent).ConfigureAwait(false);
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
        string? targetUrl;
        string? userAgent;
        IReadOnlyDictionary<string, string>? extraHeaders;
        try
        {
            (targetUrl, userAgent, extraHeaders) = await ResolveTargetAsync(sourceId, kind, itemId, ext, cancellationToken).ConfigureAwait(false);
        }
        catch (HttpRequestException ex)
        {
            var code = ex.StatusCode.HasValue ? (int?)ex.StatusCode.Value : null;
            var (errorKind, msg) = (code is { } known ? StreamProxyService.ExplainHttpError(known) : null)
                ?? ("network", "The provider could not be reached while resolving this channel.");
            return Ok(new
            {
                host = "(portal)",
                reachable = true,
                httpStatus = code,
                contentType = string.Empty,
                detectedFormat = "unknown",
                errorKind,
                friendlyMessage = msg
            });
        }
        if (string.IsNullOrWhiteSpace(targetUrl))
        {
            return NotFound(new
            {
                reachable = false,
                errorKind = "not_found",
                friendlyMessage = "This channel could not be resolved or is disabled by your category filter."
            });
        }

        var result = await _proxy.DiagnoseStreamAsync(targetUrl, cancellationToken, userAgent, extraHeaders).ConfigureAwait(false);
        return Ok(result);
    }

    [HttpGet("{sourceId}/{kind}/{itemId}/icy")]
    [Authorize]
    public async Task<IActionResult> GetIcyMetadata(
        string sourceId,
        string kind,
        string itemId,
        [FromQuery] string? ext,
        CancellationToken cancellationToken)
    {
        if (await GetAllowedSourceAsync(sourceId, kind, itemId, cancellationToken).ConfigureAwait(false) is not { } source)
        {
            return NotFound();
        }

        // The stream that is playing knows it all. Only stations outside a provider account may be asked separately.
        var icy = GetStationKey(sourceId, kind, itemId) is { } key ? _proxy.GetPlayingStationInfo(key) : null;
        if (icy is null && source.Type is IptvSourceType.M3u or IptvSourceType.Custom)
        {
            try
            {
                var (targetUrl, userAgent, _) = await ResolveTargetAsync(sourceId, kind, itemId, ext, cancellationToken).ConfigureAwait(false);
                if (!string.IsNullOrWhiteSpace(targetUrl)) icy = await _proxy.FetchIcyMetadataAsync(targetUrl, cancellationToken, userAgent).ConfigureAwait(false);
            }
            catch (Exception) when (!cancellationToken.IsCancellationRequested)
            {
                // Nothing is known then
            }
        }
        icy ??= StreamProxyService.IcyMetadataResult.None;
        return Ok(new
        {
            liveInfo = icy.LiveInfo,
            stationName = icy.StationName,
            genre = icy.Genre,
            bitrateKbps = icy.BitrateKbps,
            codec = icy.Codec,
            streamUrl = icy.StreamUrl,
            sampleRateHz = icy.SampleRateHz,
            channels = icy.Channels
        });
    }

    [HttpGet("{sourceId}/{kind}/{itemId}/duration")]
    [Authorize]
    public IActionResult GetStreamDuration(string sourceId, string kind, string itemId)
    {
        var normKind = kind.Trim().ToLowerInvariant();
        var duration = _proxy.GetCachedStreamDuration($"{sourceId}|{normKind}|{itemId}");
        return Ok(new { duration });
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
        string? targetUrl;
        string? userAgent;
        IReadOnlyDictionary<string, string>? extraHeaders;
        try
        {
            (targetUrl, userAgent, extraHeaders) = await ResolveTargetAsync(sourceId, kind, itemId, ext, cancellationToken).ConfigureAwait(false);
        }
        catch (HttpRequestException ex)
        {
            Response.StatusCode = ResolveErrorStatus(ex);
            return;
        }
        if (string.IsNullOrWhiteSpace(targetUrl))
        {
            Response.StatusCode = 404;
            return;
        }

        var normKind = kind.Trim().ToLowerInvariant();
        var durKey = $"{sourceId}|{normKind}|{itemId}";
        if (string.Equals(audio, "aac", StringComparison.OrdinalIgnoreCase)
            && normKind is "vod" or "movie" or "series" or "episode"
            && !HttpMethods.IsHead(HttpContext.Request.Method))
        {
            await _proxy.ProxyAudioTranscodeAsync(HttpContext, targetUrl, start ?? 0, cancellationToken, userAgent, durKey).ConfigureAwait(false);
            return;
        }

        await _proxy.ProxyAsync(HttpContext, targetUrl, cancellationToken, userAgent, extraHeaders, durKey, GetStationKey(sourceId, kind, itemId)).ConfigureAwait(false);
    }

    private string? GetStationKey(string sourceId, string kind, string itemId) =>
        string.Equals(kind.Trim(), "live", StringComparison.OrdinalIgnoreCase) ? HlsSessionKey(sourceId, kind, itemId, null) : null;

    private static int ResolveErrorStatus(HttpRequestException ex)
        => ex.StatusCode is { } status ? StreamProxyService.ClientStatusCode((int)status) : StatusCodes.Status502BadGateway;

    private string? CurrentUserId() => SourceAccess.CurrentUserId(User);

    /// <summary>The source, if the caller may use it and this item; otherwise null.</summary>
    private async Task<IptvSourceConfig?> GetAllowedSourceAsync(string sourceId, string kind, string itemId, CancellationToken cancellationToken)
    {
        var userId = SourceAccess.RestrictedUserId(User, _userManager, _catalog);
        IptvSourceConfig source;
        try
        {
            (source, _) = _catalog.ResolveAccess(sourceId, userId);
        }
        catch (KeyNotFoundException)
        {
            return null;
        }

        // Server-side enforcement: block direct URL playback of excluded categories or items.
        // What plays under "series" is always an episode, so it is checked as one.
        var normKind = kind.Trim().ToLowerInvariant();
        var accessKind = normKind == "series" ? "episode" : normKind;
        return await _catalog.IsItemAllowedForUserAsync(sourceId, accessKind, itemId, userId, cancellationToken).ConfigureAwait(false) ? source : null;
    }

    private async Task<(string? TargetUrl, string? UserAgent, IReadOnlyDictionary<string, string>? ExtraHeaders)> ResolveTargetAsync(
        string sourceId,
        string kind,
        string itemId,
        string? ext,
        CancellationToken cancellationToken)
    {
        if (await GetAllowedSourceAsync(sourceId, kind, itemId, cancellationToken).ConfigureAwait(false) is not { } source)
        {
            return (null, null, null);
        }

        var userId = SourceAccess.RestrictedUserId(User, _userManager, _catalog);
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
                    targetUrl = await _catalog.ResolveStalkerStreamAsync(source.Id, "live", cmd, cancellationToken, itemId).ConfigureAwait(false);
                }
            }
            else if (source.Type == IptvSourceType.Custom && SourceCatalogService.IsRadioSource(source))
            {
                targetUrl = await _catalog.ResolveRadioStreamAsync(source.Id, itemId, cancellationToken).ConfigureAwait(false);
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
        else if (normKind is "vod" or "movie" && source.Type == IptvSourceType.Custom && SourceCatalogService.IsAudiusSource(source))
        {
            targetUrl = _catalog.ResolveAudiusStream(source.Id, itemId);
        }
        else if (normKind is "series" or "episode" && source.Type == IptvSourceType.Xtream)
        {
            var safeExt = string.IsNullOrWhiteSpace(ext) ? "mp4" : ext.Trim().TrimStart('.');
            targetUrl = XtreamClient.BuildEpisodeStreamUrl(source, itemId, safeExt);
        }
        else if (normKind is "series" or "episode" && source.Type == IptvSourceType.Stalker)
        {
            targetUrl = await _catalog.ResolveStalkerEpisodeAsync(source.Id, itemId, cancellationToken).ConfigureAwait(false);
        }

        // Stalker portal API calls (handshake/create_link) use the MAG/STB User-Agent and Cookie,
        // while the resolved media stream URL (/play/live.php -> edge server) expects a plain player UA
        // (e.g. VLC/3.0.20) with no portal Cookie/X-User-Agent headers — matching IPTVnator/VLC.
        var effectiveUa = source.Type == IptvSourceType.Stalker
            ? null
            : source.UserAgent;
        return (targetUrl, effectiveUa, null);
    }

    [HttpGet("{sourceId}/{kind}/{itemId}/hls/live.m3u8")]
    [Authorize]
    public async Task<IActionResult> ProxyHlsRemux(
        string sourceId,
        string kind,
        string itemId,
        [FromQuery] string? ext,
        [FromQuery] string? video,
        [FromQuery] double? start,
        CancellationToken cancellationToken)
    {
        // "video=h264" also converts the picture, for a browser that can't decode the original
        var convertPicture = string.Equals(video, "h264", StringComparison.OrdinalIgnoreCase);
        var startSeconds = start is > 0 and < 86400 ? (int)start.Value : 0;
        // The player reads this playlist every few seconds. Only the first time needs a stream address from the provider.
        var sessionKey = HlsSessionKey(sourceId, kind, itemId, ext);
        string? targetUrl = null;
        string? userAgent = null;
        if (_proxy.IsHlsRemuxRunning(sessionKey, convertPicture, startSeconds))
        {
            if (await GetAllowedSourceAsync(sourceId, kind, itemId, cancellationToken).ConfigureAwait(false) is null)
            {
                return NotFound();
            }
        }
        else
        {
            try
            {
                (targetUrl, userAgent, _) = await ResolveTargetAsync(sourceId, kind, itemId, ext, cancellationToken).ConfigureAwait(false);
            }
            catch (HttpRequestException ex)
            {
                return StatusCode(ResolveErrorStatus(ex));
            }
            if (string.IsNullOrWhiteSpace(targetUrl))
            {
                return NotFound();
            }
        }

        var basePath = $"{Request.PathBase}/JellyLive/stream/hls-seg";
        var (playlist, error) = await _proxy.GetOrStartHlsRemuxPlaylistAsync(
            sessionKey, targetUrl, userAgent, basePath, cancellationToken, convertPicture, GetStationKey(sourceId, kind, itemId), startSeconds).ConfigureAwait(false);
        if (string.IsNullOrEmpty(playlist))
        {
            return StatusCode(StatusCodes.Status502BadGateway, new { error = error ?? "Failed to start HLS remux." });
        }

        Response.Headers.CacheControl = "no-store, no-cache, must-revalidate";
        return Content(playlist, "application/vnd.apple.mpegurl", Encoding.UTF8);
    }

    /// <summary>Ends the caller's own conversion of this item.</summary>
    [HttpDelete("{sourceId}/{kind}/{itemId}/hls")]
    [Authorize]
    public IActionResult StopHlsRemux(string sourceId, string kind, string itemId, [FromQuery] string? ext)
    {
        _proxy.StopHlsRemux(HlsSessionKey(sourceId, kind, itemId, ext));
        return NoContent();
    }

    private string HlsSessionKey(string sourceId, string kind, string itemId, string? ext) =>
        $"{CurrentUserId() ?? "anon"}|{sourceId}|{kind.Trim().ToLowerInvariant()}|{itemId}|{ext ?? ""}";

    [HttpGet("hls-seg/{token}/{fileName}")]
    [HttpHead("hls-seg/{token}/{fileName}")]
    [AllowAnonymous]
    public async Task ProxyHlsRemuxSegment(string token, string fileName, CancellationToken cancellationToken)
    {
        if (!_proxy.TryGetHlsSegmentPath(token, fileName, out var fullPath, out var contentType))
        {
            Response.StatusCode = 404;
            return;
        }

        Response.ContentType = contentType;
        Response.Headers.CacheControl = "no-store, no-cache";
        if (HttpMethods.IsHead(Request.Method))
        {
            Response.ContentLength = new FileInfo(fullPath).Length;
            return;
        }
        await Response.SendFileAsync(fullPath, cancellationToken).ConfigureAwait(false);
    }

    [HttpGet("seg/{token}")]
    [HttpHead("seg/{token}")]
    [AllowAnonymous]
    public async Task ProxySegment(string token, CancellationToken cancellationToken)
    {
        if (!_proxy.TryResolveToken(token, out var url, out var userAgent, out var extraHeaders))
        {
            Response.StatusCode = 404;
            return;
        }

        await _proxy.ProxyAsync(
            HttpContext, url, cancellationToken, userAgent, extraHeaders, stationKey: _proxy.StationKeyOfToken(token), isStationPiece: true).ConfigureAwait(false);
    }
}
