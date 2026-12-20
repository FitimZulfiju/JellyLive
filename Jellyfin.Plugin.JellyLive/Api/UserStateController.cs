namespace Jellyfin.Plugin.JellyLive.Api;

[ApiController]
[Route("JellyLive/user-state")]
[Authorize]
public sealed class UserStateController : ControllerBase
{
    private readonly UserStateService _userState;

    public UserStateController(UserStateService userState)
    {
        _userState = userState;
    }

    public sealed record ItemIdBody(string ItemId);

    [HttpGet]
    public IActionResult Get()
    {
        var userId = ResolveUserId();
        if (userId is null) return Unauthorized();
        return Ok(_userState.GetState(userId));
    }

    [HttpPut]
    public IActionResult Put([FromBody] UserStateData body)
    {
        var userId = ResolveUserId();
        if (userId is null) return Unauthorized();
        return Ok(_userState.SaveState(userId, body));
    }

    [HttpPost("favorites/toggle")]
    public IActionResult ToggleFavorite([FromBody] ItemIdBody body)
    {
        var userId = ResolveUserId();
        if (userId is null) return Unauthorized();
        return Ok(_userState.ToggleFavorite(userId, body.ItemId));
    }

    [HttpPost("recents")]
    public IActionResult PushRecent([FromBody] ItemIdBody body)
    {
        var userId = ResolveUserId();
        if (userId is null) return Unauthorized();
        return Ok(_userState.PushRecent(userId, body.ItemId));
    }

    [HttpDelete("recents/{itemId}")]
    public IActionResult RemoveRecent(string itemId)
    {
        var userId = ResolveUserId();
        if (userId is null) return Unauthorized();
        return Ok(_userState.RemoveRecent(userId, itemId));
    }

    [HttpDelete("recents")]
    public IActionResult ClearRecents()
    {
        var userId = ResolveUserId();
        if (userId is null) return Unauthorized();
        return Ok(_userState.ClearRecents(userId));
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
