namespace Jellyfin.Plugin.JellyLive.Services;

public static class SourceFilterHelper
{
    public static IReadOnlyList<string> ParseTerms(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return [];
        return raw
            .Split([',', ';', '\n', '\r'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Where(t => t.Length > 0)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    public static bool HasAnyFilter(string? includeCsv, string? excludeCsv, string? excludeNamesCsv = null)
        => !string.IsNullOrWhiteSpace(includeCsv)
            || !string.IsNullOrWhiteSpace(excludeCsv)
            || !string.IsNullOrWhiteSpace(excludeNamesCsv);

    public static bool IsCategoryAllowed(string? categoryName, string? includeCsv, string? excludeCsv)
    {
        var name = (categoryName ?? string.Empty).Trim();
        var excludes = ParseTerms(excludeCsv);
        if (excludes.Count > 0 && excludes.Any(term => name.Contains(term, StringComparison.OrdinalIgnoreCase)))
        {
            return false;
        }

        var includes = ParseTerms(includeCsv);
        if (includes.Count == 0)
        {
            return true;
        }

        return includes.Any(term => name.Contains(term, StringComparison.OrdinalIgnoreCase));
    }

    public static bool IsChannelNameAllowed(string? channelName, string? excludePatternsCsv)
    {
        var excludes = ParseTerms(excludePatternsCsv);
        if (excludes.Count == 0) return true;
        var name = (channelName ?? string.Empty).Trim();
        return !excludes.Any(term => name.Contains(term, StringComparison.OrdinalIgnoreCase));
    }
}
