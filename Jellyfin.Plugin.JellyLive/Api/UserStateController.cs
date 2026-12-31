namespace Jellyfin.Plugin.JellyLive.Api;

[ApiController]
[Route("JellyLive/user-state")]
[Authorize]
public sealed class UserStateController : ControllerBase
{
    private readonly UserStateService _userState;
    private readonly SourceCatalogService? _catalog;
    private readonly IUserManager? _userManager;

    [ActivatorUtilitiesConstructor]
    public UserStateController(UserStateService userState, SourceCatalogService catalog, IUserManager userManager)
    {
        _userState = userState;
        _catalog = catalog;
        _userManager = userManager;
    }

    public UserStateController(UserStateService userState, SourceCatalogService? catalog = null)
    {
        _userState = userState;
        _catalog = catalog;
    }

    public sealed record ItemIdBody(string ItemId, bool? Favorite = null);

    public sealed record VodChangeBody(string? List, string? Bucket, JsonElement? Item = null, List<string>? RemoveIds = null, bool Clear = false);

    public sealed record WatchedBody(List<string>? ItemIds, bool Watched);

    [HttpGet]
    public IActionResult Get()
    {
        var userId = ResolveUserId();
        if (userId is null) return Unauthorized();
        return Ok(ForClient(_userState.GetState(userId)));
    }

    [HttpPut]
    public IActionResult Put([FromBody] JsonElement rawBody)
    {
        var userId = ResolveUserId();
        if (userId is null) return Unauthorized();
        bool hasFavorites = false;
        bool hasRecents = false;
        if (rawBody.ValueKind == JsonValueKind.Object)
        {
            foreach (var prop in rawBody.EnumerateObject())
            {
                if (string.Equals(prop.Name, "favorites", StringComparison.OrdinalIgnoreCase)) hasFavorites = true;
                else if (string.Equals(prop.Name, "recents", StringComparison.OrdinalIgnoreCase)) hasRecents = true;
            }
        }
        var body = JsonSerializer.Deserialize<UserStateData>(rawBody.GetRawText(), new JsonSerializerOptions
        {
            PropertyNameCaseInsensitive = true
        }) ?? new UserStateData();

        // Filters are only changed through the user-filters endpoint, which asks for the PIN
        body.SourceFilters = [];
        return Ok(ForClient(_userState.SaveState(userId, body, hasFavorites, hasRecents)));
    }

    [HttpPost("favorites/toggle")]
    public IActionResult ToggleFavorite([FromBody] ItemIdBody body)
    {
        var userId = ResolveUserId();
        if (userId is null) return Unauthorized();
        return Ok(ForClient(_userState.ToggleFavorite(userId, body.ItemId, body.Favorite)));
    }

    [HttpPost("recents")]
    public IActionResult PushRecent([FromBody] ItemIdBody body)
    {
        var userId = ResolveUserId();
        if (userId is null) return Unauthorized();
        return Ok(ForClient(_userState.PushRecent(userId, body.ItemId)));
    }

    [HttpDelete("recents/{itemId}")]
    public IActionResult RemoveRecent(string itemId)
    {
        var userId = ResolveUserId();
        if (userId is null) return Unauthorized();
        return Ok(ForClient(_userState.RemoveRecent(userId, itemId)));
    }

    [HttpDelete("recents")]
    public IActionResult ClearRecents([FromQuery] string? sourceId = null)
    {
        var userId = ResolveUserId();
        if (userId is null) return Unauthorized();
        return Ok(ForClient(_userState.ClearRecents(userId, sourceId)));
    }

    /// <summary>Adds, removes or clears favorite or recent movies and series of one source.</summary>
    [HttpPost("vod")]
    public IActionResult ChangeVodList([FromBody] VodChangeBody body)
    {
        var userId = ResolveUserId();
        if (userId is null) return Unauthorized();
        if (body.List is not ("favorites" or "recents")) return BadRequest(new { error = "List must be favorites or recents." });
        return Ok(ForClient(_userState.ChangeVodList(userId, body.List == "recents", body.Bucket, body.Item, body.RemoveIds, body.Clear)));
    }

    /// <summary>
    /// Watched movies, series and episodes. They are not part of the user state itself, which clients load
    /// every few seconds, but its WatchedAt tells them when this list has changed.
    /// </summary>
    [HttpGet("watched")]
    public IActionResult GetWatched()
    {
        var userId = ResolveUserId();
        return userId is null ? Unauthorized() : Ok(WatchedForClient(_userState.GetState(userId)));
    }

    [HttpPost("watched")]
    public IActionResult SetWatched([FromBody] WatchedBody body)
    {
        var userId = ResolveUserId();
        return userId is null ? Unauthorized() : Ok(WatchedForClient(_userState.SetWatched(userId, body.ItemIds, body.Watched)));
    }

    private object WatchedForClient(UserStateData state)
        => new { ItemIds = ClientItemIds(state.Watched, ClientSourceIds()), state.WatchedAt };

    /// <summary>Returns the IDs under which this user sees a base source.</summary>
    private Func<string, IEnumerable<string>> ClientSourceIds()
    {
        var views = _catalog?.GetAssignedViewIds(SourceAccess.RestrictedUserId(User, _userManager, _catalog));
        return sourceId => views is not null && views.Contains(sourceId) ? views[sourceId] : [sourceId];
    }

    private static List<string> ClientItemIds(IEnumerable<string> ids, Func<string, IEnumerable<string>> clientSourceIds) =>
    [
        .. ids.SelectMany(id =>
        {
            var parts = id.Split('|', 3);
            return parts.Length == 3 && parts[0] == "jl"
                ? clientSourceIds(parts[1]).Select(sourceId => $"jl|{sourceId}|{parts[2]}")
                : [id];
        })
    ];

    /// <summary>
    /// The saved state with the source IDs this user sees, and without the PIN hash, which must never leave the server.
    /// </summary>
    private object ForClient(UserStateData state)
    {
        var clientSourceIds = ClientSourceIds();

        Dictionary<string, List<JsonElement>>? ClientBuckets(Dictionary<string, List<JsonElement>>? buckets)
            => buckets?
                .SelectMany(b => clientSourceIds(b.Key).Select(sourceId => (sourceId, b.Value)))
                .ToDictionary(b => b.sourceId, b => b.Value);

        return new
        {
            Favorites = ClientItemIds(state.Favorites, clientSourceIds),
            Recents = ClientItemIds(state.Recents, clientSourceIds),
            VodFavorites = ClientBuckets(state.VodFavorites),
            VodRecents = ClientBuckets(state.VodRecents),
            state.UiPrefs,
            state.SourceFilters,
            state.WatchedAt,
            state.UpdatedAt
        };
    }

    private string? ResolveUserId()
    {
        var raw = User?.FindFirstValue("Jellyfin-UserId")
            ?? User?.FindFirstValue(ClaimTypes.NameIdentifier)
            ?? User?.Identity?.Name;
        if (string.IsNullOrWhiteSpace(raw)) return null;
        try
        {
            return UserStateService.SanitizeUserId(raw);
        }
        catch
        {
            return null;
        }
    }
}
