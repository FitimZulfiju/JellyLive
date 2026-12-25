namespace Jellyfin.Plugin.JellyLive.Services;

/// <summary>
/// Pure whitespace normalization helper shared between Jellyfin.Plugin.JellyLive and JellyLive.Server.
/// </summary>
public static class TextNormalize
{
    public static string NormalizeName(string raw) =>
        string.Join(' ', raw.Trim().Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
}
