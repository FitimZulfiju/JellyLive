  // Favorites, recents, and settings of the signed-in user, shared between devices. The server's copy wins, so what was
  // removed on another device doesn't come back.
  function applyServerUserState(uState, rerender = false) {
    if (!uState || typeof uState !== "object") return;
    const uid = currentUserId();
    applyServerRecents(uState.recents ?? uState.Recents, uid);
    try {
      applyServerLiveFavs(uState.favorites ?? uState.Favorites, uid, rerender);
    } catch { /* noop */ }
    applyServerVodMap(uState.vodFavorites ?? uState.VodFavorites, `jellylive:vod-favs:${uid}`, 200);
    applyServerVodMap(uState.vodRecents ?? uState.VodRecents, `jellylive:vod-recents:${uid}`, 25);
    if (rerender) {
      renderCategories();
      renderChannels();
      renderVodToolbar();
    }
  }

  function storedKeysWithPrefix(prefix) {
    return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter((k) => k?.startsWith(prefix));
  }

  // "jl|source|id" belongs to a source of this plugin
  function splitSyncId(entry) {
    const parts = entry.startsWith("jl|") ? entry.split("|") : [];
    if (parts.length < 3) return { sourceId: "", id: entry };
    return { sourceId: parts[1] && (resolveStorageSourceKey(parts[1]) || parts[1]), id: parts.slice(2).join("|") };
  }

  function applyServerRecents(list, uid) {
    if (!Array.isArray(list)) return;
    const recBySource = new Map();
    const jellyfinRecents = new Set();
    let hasUnlabelled = false;
    for (const entry of list.map(String).filter(Boolean).slice(0, 50)) {
      const { sourceId, id } = splitSyncId(entry);
      if (sourceId) {
        if (!recBySource.has(sourceId)) recBySource.set(sourceId, new Set());
        recBySource.get(sourceId).add(id);
      } else if (/^[0-9a-f]{32}$/i.test(id)) {
        jellyfinRecents.add(id);
      } else {
        // Older versions saved source channels without the source they belong to
        hasUnlabelled = true;
      }
    }
    const jellyfinKey = `jellylive:recents:${uid}`;
    const prefix = `${jellyfinKey}:`;
    for (const key of storedKeysWithPrefix(prefix)) {
      const sourceId = key.slice(prefix.length);
      if (sourceId && !recBySource.has(sourceId) && !hasUnlabelled) localStorage.removeItem(key);
    }
    for (const [sourceId, ids] of recBySource) {
      localStorage.setItem(`${prefix}${sourceId}`, JSON.stringify([...ids].slice(0, 25)));
    }
    if (jellyfinRecents.size) localStorage.setItem(jellyfinKey, JSON.stringify([...jellyfinRecents].slice(0, 25)));
    else localStorage.removeItem(jellyfinKey);
  }

  function applyServerLiveFavs(list, uid, rerender) {
    if (!Array.isArray(list)) return;
    const bySource = new Map();
    for (const entry of list.map(String)) {
      const { sourceId, id } = splitSyncId(entry);
      if (!sourceId) continue;
      if (!bySource.has(sourceId)) bySource.set(sourceId, new Set());
      bySource.get(sourceId).add(id);
    }
    const prefix = `jellylive:live-favs:${uid}:`;
    for (const key of storedKeysWithPrefix(prefix)) {
      if (!bySource.has(key.slice(prefix.length))) localStorage.removeItem(key);
    }
    for (const [sourceId, ids] of bySource) {
      localStorage.setItem(`${prefix}${sourceId}`, JSON.stringify([...ids]));
    }
    if (!rerender) return;
    for (const ch of state.channels || []) {
      if (!ch.__sourceId) continue;
      const ids = bySource.get(resolveStorageSourceKey(ch.__sourceId) || ch.__sourceId);
      ch.UserData = { ...(ch.UserData || {}), IsFavorite: Boolean(ids?.has(String(ch.Id))) };
    }
  }

  function applyServerVodMap(serverMap, keyPrefix, cap) {
    if (!serverMap || typeof serverMap !== "object") return;
    const keepKeys = new Set();
    for (const [bucket, entries] of Object.entries(serverMap)) {
      if (!Array.isArray(entries)) continue;
      const storageKey = bucket === "__JELLYFIN__" ? keyPrefix : `${keyPrefix}:${resolveStorageSourceKey(bucket) || bucket}`;
      keepKeys.add(storageKey);
      if (entries.length) localStorage.setItem(storageKey, JSON.stringify(entries.slice(0, cap)));
      else localStorage.removeItem(storageKey);
    }
    for (const key of storedKeysWithPrefix(keyPrefix)) {
      if (!keepKeys.has(key) && (key === keyPrefix || key.startsWith(`${keyPrefix}:`))) localStorage.removeItem(key);
    }
  }

  let lastStatePullMs = 0;

  function refreshServerUserState() {
    const nowMs = Date.now();
    if (document.visibilityState !== "visible" || !rootEl || rootEl.hidden || nowMs - lastStatePullMs < 1500) return;
    lastStatePullMs = nowMs;
    apiJson("JellyLive/user-state", { silent: true })
      .then((fresh) => {
        const stamp = fresh?.updatedAt ?? fresh?.UpdatedAt ?? "";
        if (stamp && stamp === state.userStateStamp) return;
        state.userStateStamp = stamp;
        applyServerUserState(fresh, true);
        loadWatchedIfChanged(fresh);
        renderVodToolbar();
      })
      .catch(() => {});
  }

  // Changes made on another device arrive when the page is looked at again, and every 15 seconds
  function bindUserStateSync() {
    if (state.userStateSyncBound) return;
    state.userStateSyncBound = true;
    document.addEventListener("visibilitychange", refreshServerUserState);
    window.addEventListener("focus", refreshServerUserState);
    window.setInterval(refreshServerUserState, 15000);
  }

  // Loads what the server knows about the user. Returns the source that was chosen last, if there is one.
  async function loadServerUserState() {
    try {
      const uState = await apiJson("JellyLive/user-state");
      applyServerUserState(uState);
      renderVodToolbar();
      state.userStateStamp = uState?.updatedAt ?? uState?.UpdatedAt ?? "";
      loadWatchedIfChanged(uState);
      bindUserStateSync();
      const prefs = uState?.uiPrefs ?? uState?.UiPrefs;
      if (!prefs || typeof prefs !== "object") return null;
      applyServerUiPrefs(prefs);
      return prefs.activeSourceId ?? prefs.ActiveSourceId ?? null;
    } catch {
      return null; // only what is saved on this device
    }
  }

  function applyServerUiPrefs(prefs) {
    const theme = prefs.theme ?? prefs.Theme;
    const epgHours = Number(prefs.epgHours ?? prefs.EpgHours);
    const defaultTab = prefs.defaultTab ?? prefs.DefaultTab;
    const showVod = prefs.showVodTab ?? prefs.ShowVodTab;
    const showEpg = prefs.showEpgTab ?? prefs.ShowEpgTab;
    const playerMode = prefs.playerMode ?? prefs.PlayerMode;
    const externalUrl = prefs.customExternalPlayerUrl ?? prefs.CustomExternalPlayerUrl;
    const current = loadStoredUiSettings({
      defaultTab: state.defaultTab || TAB_LIVE,
      showVodTab: state.showVodTab !== false,
      vodLibraryMode: state.vodLibraryMode || "iptv_only",
      customVodLibraries: state.customVodLibraries || "",
      showEpgTab: state.showEpgTab !== false,
      epgHours: state.epgHours || 12,
      theme: state.theme || "inherit",
      playerMode: state.playerMode || "custom",
      customExternalPlayerUrl: state.customExternalPlayerUrl || "",
    });
    const merged = {
      ...current,
      theme: typeof theme === "string" && THEME_IDS.has(theme.toLowerCase()) ? theme.toLowerCase() : current.theme,
      epgHours: [6, 12, 24].includes(epgHours) ? epgHours : current.epgHours,
      defaultTab: typeof defaultTab === "string" && defaultTab ? defaultTab.toLowerCase() : current.defaultTab,
      showVodTab: typeof showVod === "boolean" ? showVod : current.showVodTab,
      showEpgTab: typeof showEpg === "boolean" ? showEpg : current.showEpgTab,
      playerMode: typeof playerMode === "string" && PLAYER_MODES.has(playerMode.toLowerCase()) ? playerMode.toLowerCase() : current.playerMode,
      customExternalPlayerUrl: typeof externalUrl === "string" ? externalUrl : current.customExternalPlayerUrl,
    };
    saveStoredUiSettings(merged);
    applyUiSettings(merged, { applyDefaultTab: true });
  }
