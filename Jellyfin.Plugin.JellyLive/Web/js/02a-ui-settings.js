  // Movies, Series, and every other tab remember their own layout
  function vodViewModeKey(libId = state.vodLibraryId) {
    const uid = currentUserId();
    return `jellylive:vod-view:${uid}:${libId}`;
  }

  // Stations have small logos instead of posters
  function defaultVodViewMode(libId) {
    return isUnifiedBucket(libId) || libId === MUSIC_LIBRARY_ID ? "list" : "grid";
  }

  function getVodViewMode(libId = state.vodLibraryId) {
    const fallback = defaultVodViewMode(libId);
    try {
      const val = localStorage.getItem(vodViewModeKey(libId));
      return val === "list" || val === "grid" || val === "compact" ? val : fallback;
    } catch {
      return fallback;
    }
  }

  function applyVodViewMode(mode, libId = state.vodLibraryId) {
    const fallback = defaultVodViewMode(libId);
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
    storeLocal(vodViewModeKey(libId), resolved);
    applyVodViewMode(resolved, libId);
  }

  function liveViewModeKey() {
    const uid = currentUserId();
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
    storeLocal(liveViewModeKey(), resolved);
    applyLiveViewMode(resolved);
  }

  function uiSettingsKey() {
    const uid = currentUserId();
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
    storeLocal(uiSettingsKey(), JSON.stringify(prefs));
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
    syncSourceTabVisibility();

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
