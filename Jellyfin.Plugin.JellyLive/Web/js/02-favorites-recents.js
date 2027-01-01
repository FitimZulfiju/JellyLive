  function recentsKey() {
    const uid = currentUserId();
    const key = resolveStorageSourceKey(state.activeSourceId);
    const src = key ? `:${key}` : "";
    return `jellylive:recents:${uid}${src}`;
  }

  function vodRecentsKey() {
    const uid = currentUserId();
    const key = resolveStorageSourceKey(state.activeSourceId);
    const src = key ? `:${key}` : "";
    return `jellylive:vod-recents:${uid}${src}`;
  }

  function getVodRecents() {
    try {
      const raw = localStorage.getItem(vodRecentsKey());
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  function pushVodRecent(item) {
    if (!item?.Id) return;
    const entry = {
      Id: item.Id,
      Name: item.Name || "Untitled",
      Type: item.Type || "Movie",
      ProductionYear: item.ProductionYear || "",
      CommunityRating: item.CommunityRating ?? null,
      Overview: item.Overview || "",
      ImageTags: item.ImageTags || null,
      __sourceId: item.__sourceId || null,
      __posterUrl: item.__posterUrl || "",
      __ext: item.__ext || "mp4",
    };
    const next = [entry, ...getVodRecents().filter((r) => String(r.Id) !== String(entry.Id))].slice(0, 25);
    storeLocal(vodRecentsKey(), JSON.stringify(next));
    syncVodChange("recents", { item: entry });
    syncUnifiedTopbarButtons();
  }

  function clearVodRecents() {
    try { localStorage.removeItem(vodRecentsKey()); } catch { /* noop */ }
    if (state.vodLibraryId === "__VOD_RECENT__") {
      void loadVodItems(true);
    }
    renderVodToolbar();
    syncVodChange("recents", { clear: true });
  }

  function clearVodRecentsByKind(kind) {
    const isMusic = (t) => ["Audio", "MusicAlbum", "AudioBook"].includes(String(t || ""));
    const before = getVodRecents();
    const next = before.filter((r) => {
      if (kind === "series") return r.Type !== "Series";
      if (kind === "music") return !isMusic(r.Type);
      return r.Type === "Series" || isMusic(r.Type);
    });
    try {
      if (next.length) localStorage.setItem(vodRecentsKey(), JSON.stringify(next));
      else localStorage.removeItem(vodRecentsKey());
    } catch { /* noop */ }
    if (state.vodLibraryId === "__VOD_RECENT__") {
      void loadVodItems(true);
    }
    renderVodToolbar();
    syncVodChange("recents", { removeIds: removedIds(before, next) });
  }

  function clearVodFavs() {
    try { localStorage.removeItem(vodFavsKey()); } catch { /* noop */ }
    if (state.vodLibraryId === "__VOD_FAV__") {
      void loadVodItems(true);
    }
    renderVodToolbar();
    syncVodChange("favorites", { clear: true });
  }

  function clearVodFavsByKind(kind) {
    const isMusic = (t) => ["Audio", "MusicAlbum", "AudioBook"].includes(String(t || ""));
    const before = getVodFavs();
    const next = before.filter((f) => {
      if (kind === "series") return f.Type !== "Series";
      if (kind === "music") return !isMusic(f.Type);
      return f.Type === "Series" || isMusic(f.Type);
    });
    try {
      if (next.length) localStorage.setItem(vodFavsKey(), JSON.stringify(next));
      else localStorage.removeItem(vodFavsKey());
    } catch { /* noop */ }
    if (state.vodLibraryId === "__VOD_FAV__") {
      void loadVodItems(true);
    }
    renderVodToolbar();
    syncVodChange("favorites", { removeIds: removedIds(before, next) });
  }

  function clearLiveFavs() {
    const key = resolveStorageSourceKey(state.activeSourceId) || state.activeSourceId;
    const prevSet = getLiveFavSet(state.activeSourceId);
    try { localStorage.removeItem(liveFavsKey(state.activeSourceId)); } catch { /* noop */ }
    for (const ch of state.channels || []) {
      if (ch.UserData?.IsFavorite || ch.IsFavorite) {
        ch.IsFavorite = false;
        ch.UserData = { ...(ch.UserData || {}), IsFavorite: false };
      }
    }
    for (const id of prevSet) {
      const syncId = key && key !== "jellyfin" ? `jl|${key}|${id}` : String(id);
      syncUserState("JellyLive/user-state/favorites/toggle", "POST", { itemId: syncId, favorite: false });
    }
    renderCategories();
    renderChannels();
    if (state.vodLibraryId === "__VOD_FAV__") {
      void loadVodItems(true);
    }
    renderVodToolbar();
  }

  function removeVodRecent(itemId, cardEl) {
    const next = getVodRecents().filter((r) => String(r.Id) !== String(itemId));
    try {
      if (next.length) localStorage.setItem(vodRecentsKey(), JSON.stringify(next));
      else localStorage.removeItem(vodRecentsKey());
    } catch { /* noop */ }
    if (state.vodLibraryId === "__VOD_RECENT__") {
      void loadVodItems(true);
    } else {
      state.vodItems = state.vodItems.filter((i) => String(i.Id) !== String(itemId));
      state.vodTotal = state.vodItems.length;
      if (cardEl && next.length > 0) cardEl.remove();
      else renderVodList();
    }
    renderVodToolbar();
    syncVodChange("recents", { removeIds: [String(itemId)] });
  }

  function vodBucketKeyForSource(sourceId = state.activeSourceId) {
    return resolveStorageSourceKey(sourceId) || "__JELLYFIN__";
  }

  function removedIds(before, after) {
    const kept = new Set(after.map((entry) => String(entry.Id)));
    return before.map((entry) => String(entry.Id)).filter((id) => !kept.has(id));
  }

  // Sends only the change: the list on this device may be older than the one on the server
  function syncVodChange(list, change) {
    syncUserState("JellyLive/user-state/vod", "POST", { list, bucket: vodBucketKeyForSource(), ...change });
  }

  function vodFavsKey() {
    const uid = currentUserId();
    const key = resolveStorageSourceKey(state.activeSourceId);
    const src = key ? `:${key}` : "";
    return `jellylive:vod-favs:${uid}${src}`;
  }

  function isUnifiedBucket(libId = state.vodLibraryId) {
    return libId === "__VOD_FAV__" || libId === "__VOD_RECENT__";
  }

  function resolveStorageSourceKey(sourceId) {
    const id = sourceId || state.activeSourceId;
    if (!id || id === "__JELLYFIN__") return "";
    const match = sourceById(id);
    return String(match?.baseSourceId ?? match?.BaseSourceId ?? id);
  }

  function liveFavsKey(sourceId) {
    const uid = currentUserId();
    const key = resolveStorageSourceKey(sourceId) || sourceId || state.activeSourceId;
    return `jellylive:live-favs:${uid}:${key}`;
  }

  function getLiveFavSet(sourceId) {
    try {
      const raw = localStorage.getItem(liveFavsKey(sourceId));
      const arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr.map(String) : []);
    } catch {
      return new Set();
    }
  }

  function toggleLiveFav(sourceId, channelId) {
    const key = resolveStorageSourceKey(sourceId) || sourceId || state.activeSourceId;
    const set = getLiveFavSet(sourceId);
    const id = String(channelId);
    const added = !set.has(id);
    if (added) set.add(id);
    else set.delete(id);
    storeLocal(liveFavsKey(sourceId), JSON.stringify([...set]));
    const syncId = key && key !== "jellyfin" ? `jl|${key}|${id}` : id;
    syncUserState("JellyLive/user-state/favorites/toggle", "POST", { itemId: syncId, favorite: added });
    return added;
  }

  function getVodFavs() {
    try {
      const raw = localStorage.getItem(vodFavsKey());
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  function isVodFav(itemId) {
    return getVodFavs().some((f) => String(f.Id) === String(itemId));
  }

  function toggleVodFav(item) {
    if (!item?.Id) return false;
    const favs = getVodFavs();
    const idx = favs.findIndex((f) => String(f.Id) === String(item.Id));
    let added;
    if (idx >= 0) {
      favs.splice(idx, 1);
      added = false;
    } else {
      favs.unshift({
        Id: item.Id,
        Name: item.Name || "Untitled",
        Type: item.Type || "Movie",
        ProductionYear: item.ProductionYear || "",
        CommunityRating: item.CommunityRating ?? null,
        Overview: item.Overview || "",
        ImageTags: item.ImageTags || null,
        __sourceId: item.__sourceId || null,
        __posterUrl: item.__posterUrl || "",
        __ext: item.__ext || "mp4",
      });
      added = true;
    }
    storeLocal(vodFavsKey(), JSON.stringify(favs.slice(0, 200)));
    if (state.vodLibraryId === "__VOD_FAV__") {
      state.vodItems = favs;
      state.vodTotal = favs.length;
      renderVodList();
    }
    renderVodToolbar();
    syncVodChange("favorites", added ? { item: favs[0] } : { removeIds: [String(item.Id)] });
    return added;
  }

  function getRecents() {
    try {
      const raw = localStorage.getItem(recentsKey());
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  function syncUserState(path, method = "POST", body = null) {
    const api = getApi();
    if (!api?.getCurrentUserId?.()) return;
    const opts = { method };
    if (body !== null) {
      opts.headers = { "Content-Type": "application/json" };
      opts.body = JSON.stringify(body);
    }
    opts.silent = true;
    apiJson(path, opts).catch(() => {});
  }

  function recentSyncId(channelId) {
    const raw = String(channelId);
    const key = resolveStorageSourceKey(state.activeSourceId);
    return !key || raw.startsWith("jl|") ? raw : `jl|${key}|${raw}`;
  }

  function pushRecent(channelId) {
    const list = [channelId, ...getRecents().filter((id) => id !== channelId)].slice(0, 25);
    storeLocal(recentsKey(), JSON.stringify(list));
    syncUserState("JellyLive/user-state/recents", "POST", { itemId: recentSyncId(channelId) });
    syncUnifiedTopbarButtons();
  }

  function removeRecent(channelId) {
    const list = getRecents().filter((id) => id !== channelId);
    try {
      if (list.length) {
        localStorage.setItem(recentsKey(), JSON.stringify(list));
      } else {
        localStorage.removeItem(recentsKey());
      }
    } catch {
      /* ignore */
    }
    syncUserState(`JellyLive/user-state/recents/${encodeURIComponent(recentSyncId(channelId))}`, "DELETE");
    syncUnifiedTopbarButtons();
  }

  function clearRecents() {
    try {
      localStorage.removeItem(recentsKey());
    } catch {
      /* ignore */
    }
    // Only the history of the active source is cleared, the same as on this device
    const sourceId = resolveStorageSourceKey(state.activeSourceId) || "__JELLYFIN__";
    syncUserState(`JellyLive/user-state/recents?sourceId=${encodeURIComponent(sourceId)}`, "DELETE");
    syncUnifiedTopbarButtons();
    clearActivity("clear-recents", "History cleared", "ok", 2800, "Recently watched history cleared.");
  }
