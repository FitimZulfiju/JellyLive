namespace Jellyfin.Plugin.JellyLive.Services;

// TV sources have no music of their own, but often radio stations and music channels among the live ones
public sealed partial class SourceCatalogService
{
    private const int MusicPageSize = 60;

    private static readonly Regex MusicLabel = new(
        @"\b(?:radio|m[uúü][sz]i[kc][aë]?|musique|muzyka|glazba|fm|podcast|audio|lofi|chillout|jazz|classical|concert|hits)\b",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

    // Utah Jazz is a basketball team
    private static readonly Regex NotMusicLabel = new(@"\b(?:nba|utah)\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

    /// <summary>Whether a channel or category is radio or music by its name. The ChannelGrid apps use the same words.</summary>
    public static bool IsMusicLabel(string? text)
        => !string.IsNullOrWhiteSpace(text) && MusicLabel.IsMatch(text) && !NotMusicLabel.IsMatch(text);

    /// <summary>
    /// The radio and music channels of a TV source. What is hidden in Live TV is hidden here too, so that the list is
    /// no way around the filters; "audio:" filters hide something only here.
    /// </summary>
    public async Task<IReadOnlyList<SourceVodItemDto>> GetMusicItemsAsync(
        string sourceId,
        string? categoryId = null,
        string? search = null,
        CancellationToken cancellationToken = default,
        string? userId = null,
        UserSourceFilterConfig? userFilter = null)
    {
        var (source, view) = ResolveAccess(sourceId, userId);
        if (source.Type == IptvSourceType.Custom) return [];

        var channels = await GetLiveChannelsAsync(sourceId, null, null, cancellationToken, userId, userFilter).ConfigureAwait(false);
        var categories = await GetRawCategoriesAsync(source.Id, "live", cancellationToken).ConfigureAwait(false);
        var hidden = new[] { source.DisabledCategoryIds, view?.DisabledCategoryIds, userFilter?.DisabledCategoryIds }
            .SelectMany(ids => ids ?? [])
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        var items = ToMusicItems(channels, categories)
            .Where(i => !hidden.Contains($"audio:{i.CategoryId}") && !IsItemExplicitlyDisabled(source, view, "audio", i.Id, userFilter))
            .ToList();
        return FilterVodItems(items, categoryId, search);
    }

    public async Task<SourceVodPageDto> GetMusicPageAsync(
        string sourceId,
        string? categoryId,
        int page,
        CancellationToken cancellationToken = default,
        string? userId = null,
        UserSourceFilterConfig? userFilter = null)
    {
        var items = await GetMusicItemsAsync(sourceId, categoryId, null, cancellationToken, userId, userFilter).ConfigureAwait(false);
        var safePage = Math.Max(1, page);
        var start = (safePage - 1L) * MusicPageSize;
        var shown = start >= items.Count ? [] : items.Skip((int)start).Take(MusicPageSize).ToList();
        return new SourceVodPageDto(shown, items.Count, safePage, MusicPageSize, start + shown.Count < items.Count);
    }

    /// <summary>The categories with radio or music in them, in the order of the source.</summary>
    private static List<SourceCategoryDto> ToMusicCategories(IEnumerable<SourceVodItemDto> items, IReadOnlyList<SourceCategoryDto> liveCategories)
    {
        var used = items.Select(i => i.CategoryId).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        var listed = liveCategories.Where(c => used.Contains(c.Id, StringComparer.OrdinalIgnoreCase)).DistinctBy(c => c.Id, StringComparer.OrdinalIgnoreCase).ToList();
        // Categories that channels belong to, but that the provider does not list
        var unlisted = used.Except(listed.Select(c => c.Id), StringComparer.OrdinalIgnoreCase)
            .Where(id => !string.IsNullOrWhiteSpace(id))
            .Select(id => new SourceCategoryDto(id, $"Category {id}", "audio"));
        return [.. listed.Select(c => c with { Kind = "audio" }), .. unlisted];
    }

    private static IEnumerable<SourceVodItemDto> ToMusicItems(IEnumerable<SourceChannelDto> channels, IReadOnlyList<SourceCategoryDto> categories)
    {
        var names = categories.DistinctBy(c => c.Id, StringComparer.OrdinalIgnoreCase).ToDictionary(c => c.Id, c => c.Name, StringComparer.OrdinalIgnoreCase);
        var musicCategories = names.Where(c => IsMusicLabel(c.Value)).Select(c => c.Key).ToHashSet(StringComparer.OrdinalIgnoreCase);
        return channels
            .Where(c => musicCategories.Contains(c.CategoryId) || IsMusicLabel(c.Name))
            .Select(c => new SourceVodItemDto(
                c.SourceId, c.Id, c.Name, "audio", c.CategoryId, c.LogoUrl,
                BackdropUrl: null, Plot: null, Year: null, Rating: null,
                ContainerExtension: "live", StreamUrl: null,
                Genre: names.GetValueOrDefault(c.CategoryId), Codec: c.Codec, BitrateKbps: c.BitrateKbps));
    }

    private async Task<IReadOnlyList<SourceChannelDto>> GetRawLiveChannelsAsync(IptvSourceConfig source, CancellationToken cancellationToken)
    {
        if (source.Type == IptvSourceType.M3u)
            return (await GetM3uCatalogCachedAsync(source, cancellationToken).ConfigureAwait(false)).Channels;
        if (source.Type == IptvSourceType.Xtream)
            return await GetCachedAsync(source, "live:all", () => _xtreamClient.GetLiveStreamsAsync(source, null, cancellationToken)).ConfigureAwait(false);
        if (source.Type == IptvSourceType.Stalker && _stalkerClient is not null)
            return await GetCachedAsync(source, "live:all", () => _stalkerClient.GetLiveChannelsAsync(source, cancellationToken)).ConfigureAwait(false);
        if (IsRadioSource(source))
            return (await GetCachedAsync(source, "radio:catalog", () => _radioClient.GetCatalogAsync(source, cancellationToken: cancellationToken)).ConfigureAwait(false)).Channels;
        return [];
    }

    private async Task<List<SourceVodItemDto>> GetRawMusicItemsAsync(IptvSourceConfig source, CancellationToken cancellationToken)
    {
        if (source.Type == IptvSourceType.Custom) return [];
        var channels = await GetRawLiveChannelsAsync(source, cancellationToken).ConfigureAwait(false);
        return [.. ToMusicItems(channels, await GetRawCategoriesAsync(source.Id, "live", cancellationToken).ConfigureAwait(false))];
    }
}
