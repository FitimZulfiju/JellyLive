  // The sources of this plugin: which one is active, switching between them, and loading their channels
  function sourceById(sourceId) {
    return state.sources.find((s) => String(s.id ?? s.Id) === String(sourceId));
  }

  // A custom source holds radio stations or music instead of TV channels and films
  function isCustomSource(src) {
    return String(src?.type ?? src?.Type ?? "").toLowerCase() === "custom";
  }

  // Radio and music have a single tab
  function onlyTabOfSource(src) {
    if (!isCustomSource(src)) return null;
    return (src.supportsVod ?? src.SupportsVod) ? TAB_VOD : TAB_LIVE;
  }

  // Forget what was shown from the previous source, so nothing of it is left behind
  function resetSourceView() {
    state.channels = [];
    state.selectedChannelId = null;
    state.selectedVodId = null;
    state.selectedCategory = CAT_ALL;
    state.epgRequestId++;
    state.epgGridRequestId++;
    state.vodReqSeq++;
    state.vodLoading = false;
    state.vodLibraries = [];
    state.vodLibraryId = null;
    state.vodItems = [];
    state.vodTotal = 0;
    state.vodStartIndex = 0;
    rootEl?.querySelector("#lf-epg-list")?.replaceChildren();
  }

  function activeSourceKey() {
    const uid = currentUserId();
    return `jellylive_active_source_${uid}`;
  }

  function persistActiveSourceId(sourceId) {
    storeLocal(activeSourceKey(), sourceId);
    syncUserState("JellyLive/user-state", "PUT", {
      uiPrefs: {
        theme: state.theme,
        epgHours: state.epgHours,
        defaultTab: state.defaultTab,
        showVodTab: state.showVodTab,
        showEpgTab: state.showEpgTab,
        activeSourceId: sourceId,
        playerMode: state.playerMode || "custom",
        customExternalPlayerUrl: state.customExternalPlayerUrl || null,
      },
    });
  }

  function syncFilterButtonVisibility() {
    const btn = rootEl?.querySelector("#lf-btn-filter");
    if (!btn) return;
    const isDirect = isDirectSourceActive();
    btn.hidden = !isDirect;
    const srcMeta = isDirect ? sourceById(state.activeSourceId) : null;
    const hasFilters = Boolean(srcMeta && (Number(srcMeta.disabledCategoryCount ?? srcMeta.DisabledCategoryCount ?? 0) > 0 || Number(srcMeta.disabledItemCount ?? srcMeta.DisabledItemCount ?? 0) > 0));
    btn.classList.toggle("has-filters", hasFilters);
    const fDot = btn.querySelector(".lf-filter-dot");
    if (fDot) fDot.hidden = !hasFilters;
  }

  function renderSourceSelector() {
    const sel = rootEl?.querySelector("#lf-source-select");
    if (!sel) {
      syncFilterButtonVisibility();
      return;
    }
    if (!state.sources.length) {
      sel.hidden = true;
      syncFilterButtonVisibility();
      return;
    }
    sel.hidden = false;
    sel.replaceChildren();
    if (state.jfChannels.length > 0) {
      const jfOpt = document.createElement("option");
      jfOpt.value = "__JELLYFIN__";
      jfOpt.textContent = "Jellyfin Live TV";
      sel.append(jfOpt);
    }
    for (const s of state.sources) {
      const opt = document.createElement("option");
      opt.value = s.id ?? s.Id;
      opt.textContent = s.name ?? s.Name;
      sel.append(opt);
    }
    sel.value = state.activeSourceId;
    syncFilterButtonVisibility();
    if (!sel.dataset.bound) {
      sel.dataset.bound = "1";
      sel.addEventListener("change", () => {
        state.activeSourceId = sel.value || "__JELLYFIN__";
        persistActiveSourceId(state.activeSourceId);
        state.selectedCategory = CAT_ALL;
        state.channelLimit = CHANNELS_PAGE_SIZE;
        void switchActiveSource(state.activeSourceId);
      });
    }
  }

  function syncSourceTabVisibility() {
    if (!rootEl) return;
    const src = sourceById(state.activeSourceId);
    const isCustom = isCustomSource(src);
    const isMusic = Boolean(src?.supportsVod ?? src?.SupportsVod);

    const liveTab = rootEl.querySelector('.lf-tab[data-tab="live"]');
    const vodTab = rootEl.querySelector('.lf-tab[data-tab="vod"]');
    const customTab = rootEl.querySelector("#lf-topbar-custom-tab");

    if (liveTab) liveTab.hidden = isCustom;
    if (vodTab) vodTab.hidden = isCustom || !state.showVodTab;
    for (const epgTab of rootEl.querySelectorAll('.lf-tab[data-tab="epg"]')) {
      epgTab.hidden = isCustom || !state.showEpgTab;
    }

    if (customTab) {
      customTab.hidden = !isCustom;
      if (isCustom) {
        const ico = AUDIO_ICO.music;
        const label = String(src?.name ?? src?.Name ?? (isMusic ? "Music" : "Radio"));
        customTab.innerHTML = `${ico}<span class="lf-tab-label"></span>`;
        const lbl = customTab.querySelector(".lf-tab-label");
        if (lbl) lbl.textContent = label;
        customTab.classList.add("active");
        if (!customTab.dataset.bound) {
          customTab.dataset.bound = "1";
          customTab.addEventListener("click", () => {
            switchTab(onlyTabOfSource(sourceById(state.activeSourceId)) || TAB_LIVE);
          });
        }
      }
    }
  }

  async function switchActiveSource(sourceId) {
    const seq = ++state.sourceSwitchSeq;
    state.sourceAbort?.abort();
    const abort = new AbortController();
    state.sourceAbort = abort;

    setGlobalLoading(true, "Switching source…");
    syncFilterButtonVisibility();
    try {
      await stopActiveStream();
      await stopVodStream();
      if (seq !== state.sourceSwitchSeq) return;

      resetSourceView();
      state.channelLimit = CHANNELS_PAGE_SIZE;
      state.epgLimit = EPG_PAGE_SIZE;
      state.epgGridCacheKey = "";
      state.epgGridCachedAt = 0;
      const cached = state.sourceCache.get(sourceId);
      for (const keys of Object.values(SOURCE_TITLES)) {
        state[keys.items] = Array.isArray(cached?.[keys.cachedItems]) ? cached[keys.cachedItems] : [];
        state[keys.total] = Number(cached?.[keys.cachedTotal] || state[keys.items].length);
      }
      clearActivity("vod-load");
      clearActivity("epg-grid");

      if (sourceId === "__JELLYFIN__") {
        state.channels = state.jfChannels;
      } else {
        if (cached?.channels) setGlobalLoading(false);
        await loadDirectSourceChannels(sourceId, seq, abort.signal);
      }
      if (seq !== state.sourceSwitchSeq) return;

      renderCategories();
      renderChannels(CHANNELS_PAGE_SIZE);
      syncSourceTabVisibility();
      const src = sourceById(sourceId);
      const hasOnlyTitles = state.activeTab === TAB_LIVE && state.channels.length === 0 && state.showVodTab && Boolean(src?.supportsVod ?? src?.SupportsVod);
      const nextTab = onlyTabOfSource(src) || (hasOnlyTitles ? TAB_VOD : state.activeTab);
      if (state.activeTab !== nextTab) {
        switchTab(nextTab);
      } else {
        if (nextTab === TAB_EPG) void renderEpgGrid(EPG_PAGE_SIZE);
        if (nextTab === TAB_VOD) void loadVodItems(true);
      }
      renderNowBar(null);
    } finally {
      if (seq === state.sourceSwitchSeq) {
        setGlobalLoading(false);
      }
    }
  }
