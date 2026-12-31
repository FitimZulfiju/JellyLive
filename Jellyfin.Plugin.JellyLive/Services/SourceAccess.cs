namespace Jellyfin.Plugin.JellyLive.Services;

/// <summary>
/// Works out which user the source and view restrictions apply to, so listing sources
/// and opening them always follow the same rules.
/// </summary>
public static class SourceAccess
{
    private const string UnknownUser = "unknown";

    public static string? CurrentUserId(ClaimsPrincipal? user)
        => user?.FindFirst("Jellyfin-UserId")?.Value
            ?? user?.FindFirst(ClaimTypes.NameIdentifier)?.Value;

    public static bool IsAdmin(ClaimsPrincipal? user)
        => user?.IsInRole("Administrator") == true
            || string.Equals(user?.FindFirst("Jellyfin-Role")?.Value, "Administrator", StringComparison.OrdinalIgnoreCase);

    public static bool HasNativeLiveTvAccess(IUserManager? userManager, string? userId)
    {
        if (userManager is null || string.IsNullOrWhiteSpace(userId) || !Guid.TryParse(userId, out var guid))
        {
            return false;
        }

        try
        {
            var user = userManager.GetUserById(guid);
            return user is not null && user.Permissions.Any(p =>
                p.Kind == Jellyfin.Database.Implementations.Enums.PermissionKind.EnableLiveTvAccess
                && p.Value);
        }
        catch
        {
            return false;
        }
    }

    /// <summary>
    /// Returns the user whose views must be enforced, or null when the caller may use every base source
    /// (administrators, and users without a view when native Live TV access is inherited).
    /// </summary>
    public static string? RestrictedUserId(ClaimsPrincipal? user, IUserManager? userManager, SourceCatalogService catalog)
    {
        if (IsAdmin(user))
        {
            return null;
        }

        var userId = CurrentUserId(user);
        if (string.IsNullOrWhiteSpace(userId))
        {
            return UnknownUser;
        }

        var inherit = Plugin.Instance?.Configuration.InheritNativeLiveTvAccessForUnassignedUsers ?? false;
        return inherit && !catalog.HasAssignedView(userId) && HasNativeLiveTvAccess(userManager, userId)
            ? null
            : userId;
    }
}
