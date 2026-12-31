  function recentsKey() {
    const api = getApi();
    const uid = api?.getCurrentUserId?.() || "anon";
    const key = resolveStorageSourceKey(state.activeSourceId);
    const src = key ? `:${key}` : "";
    return `jellylive:recents:${uid}${src}`;
  }

  function vodRecentsKey() {
    const api = getApi();
    const uid = api?.getCurrentUserId?.() || "anon";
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
    try { localStorage.setItem(vodRecentsKey(), JSON.stringify(next)); } catch { /* noop */ }
    syncVodUserState();
  }

  function clearVodRecents() {
    try { localStorage.removeItem(vodRecentsKey()); } catch { /* noop */ }
    if (state.vodLibraryId === "__VOD_RECENT__") {
      void loadVodItems(true);
    }
    renderVodToolbar();
    syncVodUserState();
  }

  function clearVodRecentsByKind(kind) {
    const isMusic = (t) => ["Audio", "MusicAlbum", "AudioBook"].includes(String(t || ""));
    const next = getVodRecents().filter((r) => {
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
    syncVodUserState();
  }

  function clearVodFavs() {
    try { localStorage.removeItem(vodFavsKey()); } catch { /* noop */ }
    if (state.vodLibraryId === "__VOD_FAV__") {
      void loadVodItems(true);
    }
    renderVodToolbar();
    syncVodUserState();
  }

  function clearVodFavsByKind(kind) {
    const isMusic = (t) => ["Audio", "MusicAlbum", "AudioBook"].includes(String(t || ""));
    const next = getVodFavs().filter((f) => {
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
    syncVodUserState();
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
      syncUserState("JellyLive/user-state/favorites/toggle", "POST", { itemId: syncId });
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
    syncVodUserState();
  }

  function vodBucketKeyForSource(sourceId = state.activeSourceId) {
    return resolveStorageSourceKey(sourceId) || "__JELLYFIN__";
  }

  function readVodMap(prefix) {
    const uid = getApi()?.getCurrentUserId?.() || "anon";
    const fullPrefix = `jellylive:${prefix}:${uid}`;
    const map = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || (k !== fullPrefix && !k.startsWith(`${fullPrefix}:`))) continue;
        const bucket = k === fullPrefix ? "__JELLYFIN__" : k.slice(fullPrefix.length + 1);
        const raw = localStorage.getItem(k);
        const arr = raw ? JSON.parse(raw) : [];
        if (Array.isArray(arr) && arr.length) map[bucket] = arr;
      }
    } catch { /* noop */ }
    return map;
  }

  function mergeVodArrays(serverArr, localArr, cap) {
    const seen = new Set();
    const out = [];
    for (const entry of [...(Array.isArray(serverArr) ? serverArr : []), ...(Array.isArray(localArr) ? localArr : [])]) {
      const id = entry?.Id ?? entry?.id;
      if (!id) continue;
      const key = String(id);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(entry);
      if (out.length >= cap) break;
    }
    return out;
  }

  function syncVodUserState() {
    const favMap = readVodMap("vod-favs");
    const recMap = readVodMap("vod-recents");
    syncUserState("JellyLive/user-state", "PUT", {
      vodFavorites: favMap,
      vodRecents: recMap,
    });
  }

  function vodFavsKey() {
    const api = getApi();
    const uid = api?.getCurrentUserId?.() || "anon";
    const key = resolveStorageSourceKey(state.activeSourceId);
    const src = key ? `:${key}` : "";
    return `jellylive:vod-favs:${uid}${src}`;
  }

  function isUnifiedBucket(libId = state.vodLibraryId) {
    return libId === "__VOD_FAV__" || libId === "__VOD_RECENT__";
  }

  function vodViewModeKey(libId = state.vodLibraryId) {
    const api = getApi();
    const uid = api?.getCurrentUserId?.() || "anon";
    return isUnifiedBucket(libId)
      ? `jellylive:vod-unified-view:${uid}`
      : `jellylive:vod-view:${uid}`;
  }

  function getVodViewMode(libId = state.vodLibraryId) {
    const fallback = isUnifiedBucket(libId) ? "list" : "grid";
    try {
      const val = localStorage.getItem(vodViewModeKey(libId));
      return val === "list" || val === "grid" || val === "compact" ? val : fallback;
    } catch {
      return fallback;
    }
  }

  function applyVodViewMode(mode, libId = state.vodLibraryId) {
    const fallback = isUnifiedBucket(libId) ? "list" : "grid";
    const resolved = mode === "list" || mode === "grid" || mode === "compact" ? mode : fallback;
    const listEl = rootEl?.querySelector("#lf-vod-list");
    if (listEl) {
      listEl.classList.remove("lf-vod-grid", "lf-vod-list", "lf-vod-compact");
      listEl.classList.add(`lf-vod-${resolved}`);
    }
    if (rootEl) {
      for (const btn of rootEl.querySelectorAll(".lf-vod-view-btn")) {
        const active = btn.dataset.vodView === resolved;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", active ? "true" : "false");
      }
    }
  }

  function setVodViewMode(mode, libId = state.vodLibraryId) {
    const fallback = isUnifiedBucket(libId) ? "list" : "grid";
    const resolved = mode === "list" || mode === "grid" || mode === "compact" ? mode : fallback;
    try {
      localStorage.setItem(vodViewModeKey(libId), resolved);
    } catch { /* noop */ }
    applyVodViewMode(resolved, libId);
  }

  function liveViewModeKey() {
    const api = getApi();
    const uid = api?.getCurrentUserId?.() || "anon";
    return `jellylive:live-view:${uid}`;
  }

  function getLiveViewMode() {
    try {
      const val = localStorage.getItem(liveViewModeKey());
      return val === "compact" || val === "grid" ? val : "list";
    } catch {
      return "list";
    }
  }

  function applyLiveViewMode(mode) {
    const resolved = mode === "compact" || mode === "grid" ? mode : "list";
    const wrap = rootEl?.querySelector("#lf-channels");
    if (wrap) {
      wrap.classList.remove("lf-ch-list", "lf-ch-compact", "lf-ch-grid");
      wrap.classList.add(`lf-ch-${resolved}`);
    }
    if (rootEl) {
      for (const btn of rootEl.querySelectorAll(".lf-live-view-btn")) {
        const active = btn.dataset.liveView === resolved;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", active ? "true" : "false");
      }
    }
  }

  function setLiveViewMode(mode) {
    const resolved = mode === "compact" || mode === "grid" ? mode : "list";
    try {
      localStorage.setItem(liveViewModeKey(), resolved);
    } catch { /* noop */ }
    applyLiveViewMode(resolved);
  }

  function resolveStorageSourceKey(sourceId) {
    const id = sourceId || state.activeSourceId;
    if (!id || id === "__JELLYFIN__") return "";
    const match = state.sources.find((s) => String(s.id ?? s.Id) === String(id));
    return String(match?.baseSourceId ?? match?.BaseSourceId ?? id);
  }

  function liveFavsKey(sourceId) {
    const api = getApi();
    const uid = api?.getCurrentUserId?.() || "anon";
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
    try {
      localStorage.setItem(liveFavsKey(sourceId), JSON.stringify([...set]));
    } catch { /* noop */ }
    const syncId = key && key !== "jellyfin" ? `jl|${key}|${id}` : id;
    syncUserState("JellyLive/user-state/favorites/toggle", "POST", { itemId: syncId });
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
    try { localStorage.setItem(vodFavsKey(), JSON.stringify(favs.slice(0, 200))); } catch { /* noop */ }
    if (state.vodLibraryId === "__VOD_FAV__") {
      state.vodItems = favs;
      state.vodTotal = favs.length;
      renderVodList();
    }
    renderVodToolbar();
    syncVodUserState();
    return added;
  }

  function uiSettingsKey() {
    const api = getApi();
    const uid = api?.getCurrentUserId?.() || "anon";
    return `jellylive:ui-settings:${uid}`;
  }

  const PLAYER_MODES = new Set(["native", "custom"]);
  function normalizePlayerMode(val) {
    const s = String(val || "custom").toLowerCase();
    return PLAYER_MODES.has(s) ? s : "custom";
  }

  function loadStoredUiSettings(fallback) {
    try {
      const raw = localStorage.getItem(uiSettingsKey());
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return fallback;
      const parsedHours = Number(parsed.epgHours);
      const validEpgHours = [6, 12, 24].includes(parsedHours) ? parsedHours : (fallback.epgHours || 12);
      const parsedTheme = String(parsed.theme || fallback.theme || "inherit").toLowerCase();
      const rawPlayer = String(parsed.playerMode || fallback.playerMode || "custom").toLowerCase();
      const parsedPlayer = rawPlayer === "native" ? "native" : "custom";
      return {
        defaultTab: String(parsed.defaultTab || fallback.defaultTab || TAB_LIVE).toLowerCase(),
        showVodTab: typeof parsed.showVodTab === "boolean" ? parsed.showVodTab : fallback.showVodTab,
        vodLibraryMode: String(parsed.vodLibraryMode || fallback.vodLibraryMode || "iptv_only").toLowerCase(),
        customVodLibraries: typeof parsed.customVodLibraries === "string" ? parsed.customVodLibraries : fallback.customVodLibraries,
        showEpgTab: typeof parsed.showEpgTab === "boolean" ? parsed.showEpgTab : fallback.showEpgTab,
        epgHours: validEpgHours,
        theme: THEME_IDS.has(parsedTheme) ? parsedTheme : "inherit",
        playerMode: parsedPlayer,
        customExternalPlayerUrl: typeof parsed.customExternalPlayerUrl === "string"
          ? parsed.customExternalPlayerUrl
          : (typeof fallback.customExternalPlayerUrl === "string" ? fallback.customExternalPlayerUrl : ""),
      };
    } catch {
      return fallback;
    }
  }

  function saveStoredUiSettings(prefs) {
    try {
      localStorage.setItem(uiSettingsKey(), JSON.stringify(prefs));
    } catch {
      /* ignore */
    }
  }

  function applyUiSettings(prefs, { applyDefaultTab = false } = {}) {
    state.defaultTab = (prefs.defaultTab || TAB_LIVE).toLowerCase();
    state.showVodTab = prefs.showVodTab !== false;
    state.showEpgTab = prefs.showEpgTab !== false;
    const nextEpgHours = [6, 12, 24].includes(Number(prefs.epgHours)) ? Number(prefs.epgHours) : 12;
    const epgHoursChanged = nextEpgHours !== state.epgHours;
    state.epgHours = nextEpgHours;
    const nextTheme = String(prefs.theme || "inherit").toLowerCase();
    state.theme = THEME_IDS.has(nextTheme) ? nextTheme : "inherit";
    state.playerMode = normalizePlayerMode(prefs.playerMode);
    if (typeof prefs.customExternalPlayerUrl === "string") {
      state.customExternalPlayerUrl = prefs.customExternalPlayerUrl;
    }
    syncVideoPlayerMode();
    syncThemeFromJellyfin(state.theme);

    const nextVodMode = (prefs.vodLibraryMode || "iptv_only").toLowerCase();
    const nextCustomVod = prefs.customVodLibraries || "";
    const vodSettingsChanged =
      nextVodMode !== state.vodLibraryMode || nextCustomVod !== state.customVodLibraries;
    if (vodSettingsChanged) {
      state.vodLibraryMode = nextVodMode;
      state.customVodLibraries = nextCustomVod;
      state.vodLibraries = [];
      state.vodLibraryId = null;
      state.vodItems = [];
      state.vodTotal = 0;
      state.vodStartIndex = 0;
      state.selectedVodId = null;
      const vodGrid = rootEl?.querySelector("#lf-vod-grid");
      if (vodGrid) vodGrid.innerHTML = "";
    }

    const vodTabBtn = rootEl?.querySelector('.lf-tab[data-tab="vod"]');
    if (vodTabBtn) vodTabBtn.hidden = !state.showVodTab;
    for (const epgTabBtn of rootEl?.querySelectorAll('.lf-tab[data-tab="epg"]') || []) {
      epgTabBtn.hidden = !state.showEpgTab;
    }
    if (typeof syncSourceTabVisibility === "function") syncSourceTabVisibility();

    const activeAllowed =
      state.activeTab === TAB_LIVE ||
      (state.activeTab === TAB_VOD && state.showVodTab) ||
      (state.activeTab === TAB_EPG && state.showEpgTab);

    let targetTab = state.activeTab;
    if (applyDefaultTab || !activeAllowed) {
      targetTab = TAB_LIVE;
      if (state.defaultTab === TAB_VOD && state.showVodTab) targetTab = TAB_VOD;
      else if (state.defaultTab === TAB_EPG && state.showEpgTab) targetTab = TAB_EPG;
    }

    if (targetTab !== state.activeTab) {
      switchTab(targetTab);
    } else if (targetTab === TAB_VOD && vodSettingsChanged) {
      void loadVodItems(true);
    } else if (targetTab === TAB_EPG && epgHoursChanged) {
      void renderEpgGrid();
    }
  }

  function syncSettingsModalControls() {
    if (!settingsModalEl) return;
    const showVod = settingsModalEl.querySelector("#lf-set-show-vod").checked;
    const showEpg = settingsModalEl.querySelector("#lf-set-show-epg").checked;
    const mode = settingsModalEl.querySelector("#lf-set-vod-mode").value || "iptv_only";
    settingsModalEl.querySelector("#lf-set-vod-mode-wrap").hidden = !showVod;
    settingsModalEl.querySelector("#lf-set-custom-vod-wrap").hidden = !(showVod && mode === "custom");

    const defSel = settingsModalEl.querySelector("#lf-set-default-tab");
    const vodOpt = defSel.querySelector('option[value="vod"]');
    const epgOpt = defSel.querySelector('option[value="epg"]');
    if (vodOpt) vodOpt.disabled = !showVod;
    if (epgOpt) epgOpt.disabled = !showEpg;
    if ((defSel.value === TAB_VOD && !showVod) || (defSel.value === TAB_EPG && !showEpg)) {
      defSel.value = TAB_LIVE;
    }

    const modeSelect = settingsModalEl.querySelector("#lf-set-player-mode");
    const hintEl = settingsModalEl.querySelector("#lf-set-player-hint");
    if (modeSelect && hintEl) {
      const m = normalizePlayerMode(modeSelect.value);
      hintEl.textContent = m === "custom"
        ? "Plays inline with Favorites, Bookmark, Quality, Playback Info, live time-shift, and double-tap seek."
        : "Uses Jellyfin's player for Jellyfin items, or browser native controls for direct IPTV sources.";
    }
  }

  const EPG_REFRESH_DEFAULT_HINT = "Triggers Jellyfin Guide refresh (admins) and reloads EPG listings.";

  function renderActivityPill() {
    const pill = rootEl?.querySelector("#lf-activity-pill");
    if (!pill) return;
    const textEl = pill.querySelector(".lf-activity-text");
    const active = Array.from(state.activities.values());
    if (active.length > 0) {
      const primary = active[0];
      const suffix = active.length > 1 ? ` (+${active.length - 1})` : "";
      pill.hidden = false;
      pill.className = "lf-activity-pill running";
      if (textEl) textEl.textContent = `${primary.text}${suffix}`;
      pill.title = active.map((a) => a.detail || a.text).join(" · ");
      let stopBtn = pill.querySelector(".lf-activity-stop");
      if (state.activities.has("epg-grid")) {
        if (!stopBtn) {
          stopBtn = document.createElement("button");
          stopBtn.type = "button";
          stopBtn.className = "lf-activity-stop";
          stopBtn.textContent = "Stop";
          stopBtn.style.cssText = "margin-left:6px;padding:1px 6px;border-radius:4px;border:1px solid #ef4444;background:rgba(239,68,68,0.18);color:#ef4444;font-size:0.68rem;font-weight:700;cursor:pointer;line-height:1.3;";
          stopBtn.addEventListener("click", (ev) => {
            ev.stopPropagation();
            state.epgAutoLoading = false;
            state.epgGridRequestId++;
            clearActivity("epg-grid");
          });
          pill.append(stopBtn);
        }
      } else {
        stopBtn?.remove();
      }
      return;
    }
    pill.querySelector(".lf-activity-stop")?.remove();
    if (state.activityFlash.text) {
      pill.hidden = false;
      pill.className = `lf-activity-pill${state.activityFlash.tone ? ` ${state.activityFlash.tone}` : ""}`;
      if (textEl) textEl.textContent = state.activityFlash.text;
      pill.title = state.activityFlash.detail || state.activityFlash.text;
      return;
    }
    pill.hidden = true;
    pill.className = "lf-activity-pill";
    if (textEl) textEl.textContent = "";
    pill.title = "";
  }

  function setActivity(id, text, detail = text) {
    if (state.activityFlash.timer) {
      window.clearTimeout(state.activityFlash.timer);
      state.activityFlash.timer = null;
    }
    state.activityFlash.text = "";
    state.activityFlash.detail = "";
    state.activityFlash.tone = "";
    state.activities.set(id, { text, detail });
    renderActivityPill();
  }

  function clearActivity(id, doneText = "", tone = "ok", autoHideMs = 4000, doneDetail = doneText) {
    state.activities.delete(id);
    if (state.activityFlash.timer) {
      window.clearTimeout(state.activityFlash.timer);
      state.activityFlash.timer = null;
    }
    if (state.activities.size === 0 && doneText) {
      state.activityFlash.text = doneText;
      state.activityFlash.detail = doneDetail || doneText;
      state.activityFlash.tone = tone;
      if (autoHideMs > 0) {
        state.activityFlash.timer = window.setTimeout(() => {
          state.activityFlash.text = "";
          state.activityFlash.detail = "";
          state.activityFlash.tone = "";
          state.activityFlash.timer = null;
          renderActivityPill();
        }, autoHideMs);
      }
    }
    renderActivityPill();
  }

  function renderEpgRefreshUi() {
    const r = state.epgRefresh;
    const btn = settingsModalEl?.querySelector("#lf-set-refresh-epg");
    const statusEl = settingsModalEl?.querySelector("#lf-set-refresh-epg-status");
    if (btn) btn.disabled = Boolean(r.running);
    if (statusEl) {
      statusEl.className = r.tone ? `lf-settings-status ${r.tone}` : "lf-settings-status";
      statusEl.textContent = r.statusText || EPG_REFRESH_DEFAULT_HINT;
    }
  }

  function setEpgRefreshState({ running, pillText, statusText, tone = "", autoHideMs = 0 }) {
    const r = state.epgRefresh;
    if (typeof running === "boolean") r.running = running;
    if (statusText !== undefined) r.statusText = statusText;
    r.tone = tone;
    renderEpgRefreshUi();
    if (r.running) {
      setActivity("epg-refresh", pillText || "EPG…", statusText || pillText || "Refreshing EPG…");
    } else {
      clearActivity("epg-refresh", pillText || "", tone, autoHideMs, statusText || pillText || "");
    }
  }

  function selectSettingsThemeSwatch(themeId) {
    if (!settingsModalEl) return;
    const activeId = THEME_IDS.has(themeId) ? themeId : "inherit";
    settingsModalEl.dataset.selectedTheme = activeId;
    for (const btn of settingsModalEl.querySelectorAll(".lf-theme-swatch")) {
      const isSelected = btn.dataset.theme === activeId;
      btn.classList.toggle("active", isSelected);
      btn.setAttribute("aria-pressed", isSelected ? "true" : "false");
    }
    syncThemeFromJellyfin(activeId);
  }

  function openSettingsModal() {
    if (!settingsModalEl) return;
    const verEl = settingsModalEl.querySelector("#lf-set-version");
    if (verEl) verEl.textContent = state.version ? `JellyLive v${state.version}` : "";
    syncThemeFromJellyfin(state.theme);
    selectSettingsThemeSwatch(state.theme || "inherit");
    settingsModalEl.querySelector("#lf-set-default-tab").value = state.defaultTab || TAB_LIVE;
    settingsModalEl.querySelector("#lf-set-show-vod").checked = state.showVodTab !== false;
    settingsModalEl.querySelector("#lf-set-vod-mode").value = state.vodLibraryMode || "iptv_only";
    settingsModalEl.querySelector("#lf-set-custom-vod").value = state.customVodLibraries || "";
    settingsModalEl.querySelector("#lf-set-show-epg").checked = state.showEpgTab !== false;
    settingsModalEl.querySelector("#lf-set-epg-hours").value = String(state.epgHours || 12);
    settingsModalEl.querySelector("#lf-set-player-mode").value = normalizePlayerMode(state.playerMode);
    if (!state.epgRefresh.running && !state.activityFlash.text) {
      state.epgRefresh.statusText = "";
      state.epgRefresh.tone = "";
    }
    renderEpgRefreshUi();
    syncSettingsModalControls();
    settingsModalEl.hidden = false;
  }

  function closeSettingsModal() {
    if (settingsModalEl) {
      settingsModalEl.hidden = true;
      // Revert any unsaved live theme preview back to the saved theme
      syncThemeFromJellyfin(state.theme);
    }
  }

  async function pollGuideTaskUntilDone(taskId) {
    // Poll until RefreshGuide finishes (up to 15 minutes safety ceiling)
    const deadline = Date.now() + 900000;
    let consecutiveErrors = 0;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 2000));
      try {
        const cur = await apiJson(`ScheduledTasks/${encodeURIComponent(taskId)}`);
        consecutiveErrors = 0;
        if (!cur || cur.State !== "Running") {
          return true;
        }
        const pct = Number.isFinite(cur.CurrentProgressPercentage)
          ? Math.round(cur.CurrentProgressPercentage)
          : null;
        setEpgRefreshState({
          running: true,
          pillText: pct !== null ? `EPG ${pct}%` : "EPG…",
          statusText: pct !== null ? `Refreshing Jellyfin guide (${pct}%)…` : "Refreshing Jellyfin guide…",
        });
      } catch {
        consecutiveErrors += 1;
        if (consecutiveErrors >= 5) return false;
      }
    }
    return false;
  }

  async function reloadVisibleEpgViews() {
    try {
      const res = await apiJson("JellyLive/refresh-epg", { method: "POST" });
      if (res && typeof res.programCount === "number") {
        state.hasFallbackEpg = res.programCount > 0;
      }
    } catch {
      /* ignore */
    }
    const reloadTasks = [];
    if (state.activeTab === TAB_EPG) {
      reloadTasks.push(renderEpgGrid(state.epgLimit, true));
    }
    if (state.selectedChannelId) {
      const ch = state.channels.find((c) => c.Id === state.selectedChannelId);
      if (ch) reloadTasks.push(loadChannelEpg(ch));
    }
    if (reloadTasks.length) {
      await Promise.allSettled(reloadTasks);
    }
  }

  async function watchRunningGuideTaskIfAny() {
    if (state.epgRefresh.running) return;
    try {
      const me = await apiJson("Users/Me");
      if (!me?.Policy?.IsAdministrator) return;
      const tasks = await apiJson("ScheduledTasks");
      const guideTask = Array.isArray(tasks)
        ? tasks.find((t) => t?.Key === "RefreshGuide" || normalizeName(t?.Name) === "refresh guide")
        : null;
      if (!guideTask?.Id || guideTask.State !== "Running") return;

      const pct = Number.isFinite(guideTask.CurrentProgressPercentage)
        ? Math.round(guideTask.CurrentProgressPercentage)
        : null;
      setEpgRefreshState({
        running: true,
        pillText: pct !== null ? `EPG ${pct}%` : "EPG…",
        statusText: pct !== null ? `Refreshing Jellyfin guide (${pct}%)…` : "Refreshing Jellyfin guide…",
      });
      const finished = await pollGuideTaskUntilDone(guideTask.Id);
      setEpgRefreshState({
        running: true,
        pillText: "EPG reload…",
        statusText: "Reloading EPG listings…",
      });
      await reloadVisibleEpgViews();
      setEpgRefreshState({
        running: false,
        pillText: finished ? "EPG updated" : "EPG running",
        statusText: finished
          ? "Jellyfin guide and EPG listings updated."
          : "Jellyfin guide refresh is still running on the server - listings refreshed.",
        tone: "ok",
        autoHideMs: 4500,
      });
    } catch {
      /* ignore */
    }
  }

  async function refreshEpgNow() {
    if (state.epgRefresh.running) return;

    setEpgRefreshState({
      running: true,
      pillText: "EPG…",
      statusText: "Starting EPG refresh…",
      tone: "",
    });
    let triggeredGuideTask = false;
    let guideFinished = false;

    try {
      // 1. If current user is an admin, trigger Jellyfin's built-in Refresh Guide scheduled task
      let isAdmin = false;
      try {
        const me = await apiJson("Users/Me");
        isAdmin = Boolean(me?.Policy?.IsAdministrator);
      } catch {
        isAdmin = false;
      }

      if (isAdmin) {
        try {
          const tasks = await apiJson("ScheduledTasks");
          const guideTask = Array.isArray(tasks)
            ? tasks.find((t) => t?.Key === "RefreshGuide" || normalizeName(t?.Name) === "refresh guide")
            : null;
          if (guideTask?.Id) {
            if (guideTask.State !== "Running") {
              await apiJson(`ScheduledTasks/Running/${encodeURIComponent(guideTask.Id)}`, { method: "POST" });
            }
            triggeredGuideTask = true;
            setEpgRefreshState({
              running: true,
              pillText: "EPG 0%",
              statusText: "Refreshing Jellyfin guide…",
            });
            guideFinished = await pollGuideTaskUntilDone(guideTask.Id);
          }
        } catch {
          // Non-fatal: continue with fallback XMLTV refresh and UI reload
        }
      }

      // 2. Refresh JellyLive fallback XMLTV cache & reload currently visible EPG views
      setEpgRefreshState({
        running: true,
        pillText: "EPG reload…",
        statusText: "Reloading EPG listings…",
      });
      await reloadVisibleEpgViews();

      if (triggeredGuideTask && !guideFinished) {
        setEpgRefreshState({
          running: false,
          pillText: "EPG running",
          statusText: "Jellyfin guide refresh is still running on the server - listings refreshed.",
          tone: "ok",
          autoHideMs: 6000,
        });
      } else if (triggeredGuideTask) {
        setEpgRefreshState({
          running: false,
          pillText: "EPG updated",
          statusText: "Jellyfin guide and EPG listings updated.",
          tone: "ok",
          autoHideMs: 4500,
        });
      } else {
        setEpgRefreshState({
          running: false,
          pillText: "EPG updated",
          statusText: "EPG listings reloaded.",
          tone: "ok",
          autoHideMs: 4500,
        });
      }
    } catch (err) {
      setEpgRefreshState({
        running: false,
        pillText: "EPG failed",
        statusText: `EPG refresh failed: ${err?.message || "unknown error"}`,
        tone: "err",
        autoHideMs: 6000,
      });
    }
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

  function getVisibleRecents() {
    if (!Array.isArray(state.channels) || state.channels.length === 0) return [];
    const available = new Set(state.channels.map((ch) => String(ch.Id)));
    return getRecents().filter((id) => available.has(String(id)));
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

  function pushRecent(channelId) {
    const list = [channelId, ...getRecents().filter((id) => id !== channelId)].slice(0, 25);
    try {
      localStorage.setItem(recentsKey(), JSON.stringify(list));
    } catch {
      /* ignore */
    }
    const raw = String(channelId);
    const syncId = state.activeSourceId && state.activeSourceId !== "jellyfin" && !raw.startsWith("jl|")
      ? `jl|${state.activeSourceId}|${raw}`
      : raw;
    syncUserState("JellyLive/user-state/recents", "POST", { itemId: syncId });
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
    const raw = String(channelId);
    const syncId = state.activeSourceId && state.activeSourceId !== "jellyfin" && !raw.startsWith("jl|")
      ? `jl|${state.activeSourceId}|${raw}`
      : raw;
    syncUserState(`JellyLive/user-state/recents/${encodeURIComponent(syncId)}`, "DELETE");
    if (typeof syncUnifiedTopbarButtons === "function") syncUnifiedTopbarButtons();
  }

  function clearRecents() {
    try {
      localStorage.removeItem(recentsKey());
    } catch {
      /* ignore */
    }
    syncUserState("JellyLive/user-state/recents", "DELETE");
    if (typeof syncUnifiedTopbarButtons === "function") syncUnifiedTopbarButtons();
    clearActivity("clear-recents", "History cleared", "ok", 2800, "Recently watched history cleared.");
  }

