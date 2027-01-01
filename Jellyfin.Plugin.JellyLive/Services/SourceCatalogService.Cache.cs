namespace Jellyfin.Plugin.JellyLive.Services;

public sealed partial class SourceCatalogService
{
    public SourceSyncStatusDto GetSyncStatus(string sourceId)
        => _syncStatus.TryGetValue(sourceId, out var status)
            ? status
            : new SourceSyncStatusDto(sourceId, "idle", "Idle", 0, string.Empty);

    public bool CancelSync(string sourceId)
    {
        if (_syncTokens.TryRemove(sourceId, out var cts))
        {
            try { cts.Cancel(); } catch { /* noop */ }
            _syncStatus[sourceId] = new SourceSyncStatusDto(sourceId, "cancelled", "Sync stopped", 0, "Cancelled by admin.");
            return true;
        }
        return false;
    }

    public async Task PrewarmSourceAsync(string sourceId, CancellationToken cancellationToken = default)
    {
        // Cancel any previous sync for this source
        if (_syncTokens.TryRemove(sourceId, out var oldCts))
        {
            try { oldCts.Cancel(); oldCts.Dispose(); } catch { /* noop */ }
        }

        using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        _syncTokens[sourceId] = cts;
        var ct = cts.Token;

        try
        {
            _syncStatus[sourceId] = new SourceSyncStatusDto(sourceId, "running", "Fetching live categories...", 20, "Preparing faster source switching for the next visit.");
            var cats = await GetCategoriesAsync(sourceId, "live", ct).ConfigureAwait(false);
            ct.ThrowIfCancellationRequested();

            _syncStatus[sourceId] = new SourceSyncStatusDto(sourceId, "running", "Fetching live channels...", 60, $"{cats.Count:N0} categories loaded.");
            var channels = await GetLiveChannelsAsync(sourceId, cancellationToken: ct).ConfigureAwait(false);
            ct.ThrowIfCancellationRequested();

            _syncStatus[sourceId] = new SourceSyncStatusDto(sourceId, "done", "Source synced", 100, $"{channels.Count:N0} channels across {cats.Count:N0} categories ready.");
        }
        catch (OperationCanceledException)
        {
            _syncStatus[sourceId] = new SourceSyncStatusDto(sourceId, "cancelled", "Sync stopped", 0, "Cancelled by admin.");
        }
        catch (Exception ex)
        {
            _syncStatus[sourceId] = new SourceSyncStatusDto(sourceId, "error", "Sync failed", 100, ex.Message);
        }
        finally
        {
            if (_syncTokens.TryGetValue(sourceId, out var current) && ReferenceEquals(current, cts))
            {
                _syncTokens.TryRemove(sourceId, out _);
            }
        }
    }

    public void InvalidateSource(string? sourceId = null)
    {
        if (string.IsNullOrWhiteSpace(sourceId))
        {
            _cache.Clear();
            _stalkerPageSizes.Clear();
            _syncStatus.Clear();
            return;
        }

        // Views share the cache of their base source
        sourceId = GetViewById(sourceId)?.SourceId ?? sourceId;
        _stalkerClient?.InvalidateSource(sourceId);
        _syncStatus.TryRemove(sourceId, out _);
        var prefix = $"{sourceId}:";
        foreach (var key in _cache.Keys.Where(k => k.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)).ToList())
        {
            _cache.TryRemove(key, out _);
        }
        foreach (var key in _stalkerPageSizes.Keys.Where(k => k.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)).ToList())
        {
            _stalkerPageSizes.TryRemove(key, out _);
        }
    }

    private async Task<M3uSourceCatalog> GetM3uCatalogCachedAsync(IptvSourceConfig source, CancellationToken cancellationToken)
    {
        return await GetCachedAsync(
            source,
            "m3u:catalog",
            () => _m3uClient.FetchCatalogAsync(source, cancellationToken)).ConfigureAwait(false);
    }

    private async Task<T> GetCachedAsync<T>(IptvSourceConfig source, string keySuffix, Func<Task<T>> loader) where T : class
    {
        var cacheKey = $"{source.Id}:{keySuffix}";
        var ttl = TimeSpan.FromMinutes(Math.Clamp(source.CacheMinutes, 1, 1440));
        if (_cache.TryGetValue(cacheKey, out var existing) && (DateTimeOffset.UtcNow - existing.CreatedAt) < ttl && existing.Value is T typed)
        {
            return typed;
        }

        var gate = _cacheLocks.GetOrAdd(cacheKey, _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync().ConfigureAwait(false);
        try
        {
            if (_cache.TryGetValue(cacheKey, out existing) && (DateTimeOffset.UtcNow - existing.CreatedAt) < ttl && existing.Value is T typedAfterWait)
            {
                return typedAfterWait;
            }

            var value = await loader().ConfigureAwait(false);
            _cache[cacheKey] = new CacheEntry<object>(DateTimeOffset.UtcNow, value);
            return value;
        }
        finally
        {
            gate.Release();
        }
    }

    private sealed record CacheEntry<T>(DateTimeOffset CreatedAt, T Value);
}
