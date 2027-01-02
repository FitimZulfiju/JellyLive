  function setGlobalLoading(show, text) {
    const el = rootEl?.querySelector("#lf-global-loader");
    if (!el) return;
    if (text) {
      const label = el.querySelector("#lf-loader-text");
      if (label) label.textContent = text;
    }
    el.hidden = !show;
  }

  async function loadData() {
    if (state.loading) return;
    const api = getApi();
    const userId = api?.getCurrentUserId?.();
    if (!api || !userId) return;

    state.loading = true;
    const seq = state.sourceSwitchSeq; // the user may choose another source while this is loading
    setActivity("bootstrap", "Loading channels…", "Loading Live TV channels & categories…");
    if (!state.bootstrapped) {
      setGlobalLoading(true, "Loading Live TV channels & categories…");
    }
    try {
      const [boot, chData] = await Promise.all([
        apiJson("JellyLive/bootstrap").catch(() => null),
        apiJson(
          `LiveTv/Channels?UserId=${encodeURIComponent(userId)}&AddCurrentProgram=true&EnableImages=true&EnableUserData=true&Fields=ChannelInfo,Tags&SortBy=SortName`
        ).catch(() => ({ Items: [] })),
      ]);
      if (boot && !applyBootstrap(boot)) return;
      state.jfChannels = readJellyfinChannels(chData?.Items);

      // Sources of this plugin (M3U, Xtream, Stalker) are shown next to Jellyfin's own Live TV
      try {
        const srcRes = await apiJson("JellyLive/sources");
        state.sources = Array.isArray(srcRes?.sources) ? srcRes.sources.filter((s) => s.enabled ?? s.Enabled) : [];
      } catch {
        state.sources = [];
      }
      const savedSourceId = await loadServerUserState();
      dropOutdatedSourceCache();
      const availableIds = [
        ...(state.jfChannels.length > 0 ? ["__JELLYFIN__"] : []),
        ...state.sources.map((s) => s.id ?? s.Id),
      ];
      state.bootstrapped = true;
      if (seq !== state.sourceSwitchSeq && availableIds.includes(state.activeSourceId)) {
        // switchActiveSource() already shows the source that was chosen in the meantime
        renderSourceSelector();
        if (!isDirectSourceActive()) {
          state.channels = state.jfChannels;
          renderCategories();
          renderChannels();
        }
        return;
      }
      chooseActiveSource(savedSourceId, availableIds);
      renderSourceSelector();

      const loadSeq = state.sourceSwitchSeq;
      if (sourceById(state.activeSourceId)) {
        await loadDirectSourceChannels(state.activeSourceId);
      } else {
        state.channels = state.jfChannels;
      }
      if (loadSeq !== state.sourceSwitchSeq) return;
      syncSourceTabVisibility();
      const onlyTab = onlyTabOfSource(sourceById(state.activeSourceId));
      if (onlyTab && state.activeTab !== onlyTab) {
        switchTab(onlyTab);
      }

      renderCategories();
      renderChannels();
      if (state.activeTab === TAB_EPG) void renderEpgGrid(EPG_PAGE_SIZE);
      if (state.activeTab === TAB_VOD) {
        if (availableIds.length > 0) {
          if (!state.vodLoading) void loadVodItems(true);
        }
        else { renderVodToolbar(); renderVodList(); }
      }
      if (!state.selectedChannelId) renderNowBar(null);
      if (state.channels.length === 0 && state.sources.length === 0) {
        setPlayerStatus("No sources configured yet. Add an M3U, Xtream, or Stalker source in Dashboard -> Plugins -> JellyLive, or configure a Jellyfin Live TV tuner.");
      }
      void watchRunningGuideTaskIfAny();
    } finally {
      state.loading = false;
      clearActivity("bootstrap");
      setGlobalLoading(false);
    }
  }

  // Returns false when the viewer is switched off in the admin settings
  function applyBootstrap(boot) {
    applyBootFlags(boot);
    state.hasFallbackEpg = !!boot.hasFallbackEpg;
    state.categories = Array.isArray(boot.categories) ? boot.categories : [];
    state.byNumber = boot.byNumber || {};
    state.byName = {};
    for (const [k, v] of Object.entries(boot.byName || {})) {
      state.byName[normalizeName(k)] = v;
    }
    if (!state.enabled) {
      document.documentElement.classList.remove("jellylive-active");
      rootEl.hidden = true;
      reopenPill.hidden = true;
      return false;
    }
    showViewerOrPill();

    const uiPrefs = loadStoredUiSettings({
      defaultTab: (boot.defaultTab || TAB_LIVE).toLowerCase(),
      showVodTab: boot.showVodTab !== false,
      vodLibraryMode: (boot.vodLibraryMode || "iptv_only").toLowerCase(),
      customVodLibraries: boot.customVodLibraries || "",
      showEpgTab: boot.showEpgTab !== false,
      epgHours: 12,
      playerMode: "custom",
    });
    applyUiSettings(uiPrefs, { applyDefaultTab: true });
    return true;
  }

  // Without the placeholder channel this plugin adds so that Jellyfin shows its Live TV section
  function readJellyfinChannels(items) {
    return (Array.isArray(items) ? items : [])
      .filter((ch) => !(String(ch?.ExternalId || "") === "jellylive-native-placeholder" || (String(ch?.Name || "") === "JellyLive" && String(ch?.ChannelNumber ?? ch?.Number ?? "") === "0")))
      .map((ch) => ({
        ...ch,
        __category: resolveCategory(ch),
      }));
  }

  // Forget cached channels of sources that were deleted or whose filters have changed
  function dropOutdatedSourceCache() {
    for (const [id, entry] of [...state.sourceCache]) {
      const src = sourceById(id);
      if (!src || entry.disabledCount !== Number(src.disabledCategoryCount ?? src.DisabledCategoryCount ?? 0)) {
        state.sourceCache.delete(id);
      }
    }
  }

  // The source the user chose last if it still exists, otherwise Jellyfin's Live TV or the first source
  function chooseActiveSource(savedId, availableIds) {
    const prevId = state.activeSourceId;
    let localId = null;
    try { localId = localStorage.getItem(activeSourceKey()); } catch { /* noop */ }
    const preferred = savedId || localId;
    state.activeSourceId = preferred && availableIds.includes(preferred) ? preferred : availableIds[0] ?? "__JELLYFIN__";
    if (!availableIds.length) {
      try { localStorage.removeItem(activeSourceKey()); } catch { /* noop */ }
    }

    if (prevId === state.activeSourceId && availableIds.length > 0) return;
    void stopActiveStream();
    void stopVodStream();
    resetSourceView();
    clearSourceTitles();
    renderVodToolbar();
    renderVodList();
  }
