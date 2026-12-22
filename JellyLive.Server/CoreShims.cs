namespace Jellyfin.Plugin.JellyLive.Services;

/// <summary>
/// Minimal shim for pure string helpers reused from M3uCategoryService without pulling Jellyfin dependencies.
/// </summary>
internal static class M3uCategoryService
{
    public static string NormalizeName(string raw) =>
        string.Join(' ', raw.Trim().Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
}
