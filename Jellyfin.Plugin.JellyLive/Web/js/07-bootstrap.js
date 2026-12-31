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

      if (boot) {
        state.bootMetaLoaded = true;
        if (boot.version) state.version = String(boot.version);
        state.enabled = boot.enabled !== false;
        state.replaceDefault = boot.replaceDefaultLiveTvView !== false;
        state.hasFallbackEpg = !!boot.hasFallbackEpg;
        state.categories = Array.isArray(boot.categories) ? boot.categories : [];
        state.byNumber = boot.byNumber || {};
        state.byName = {};
        for (const [k, v] of Object.entries(boot.byName || {})) {
          state.byName[normalizeName(k)] = v;
        }
        ensureDrawerEntry();
        ensureHomeMediaCard();
        if (!state.enabled) {
          document.documentElement.classList.remove("jellylive-active");
          if (rootEl) rootEl.hidden = true;
          if (reopenPill) reopenPill.hidden = true;
          return;
        }
        const onDedicatedRoute = /^#!?\/jellylive(?:$|[/?#])/i.test(window.location.hash || "");
        const showPluginUi = !state.classicOverride && (state.replaceDefault || state.manualOpen || onDedicatedRoute);
        if (!showPluginUi) {
          document.documentElement.classList.remove("jellylive-active");
          if (rootEl) rootEl.hidden = true;
          if (reopenPill) reopenPill.hidden = false;
        } else {
          document.documentElement.classList.add("jellylive-active");
          syncThemeFromJellyfin();
          if (rootEl) rootEl.hidden = false;
          if (reopenPill) reopenPill.hidden = true;
        }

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
      }

      const items = Array.isArray(chData?.Items) ? chData.Items : [];
      // Filter out JellyLive's own lightweight native-enablement placeholder channel
      // so it never appears as a fake "Jellyfin Live TV" source in the dropdown.
      state.jfChannels = items
        .filter((ch) => !(String(ch?.ExternalId || "") === "jellylive-native-placeholder" || (String(ch?.Name || "") === "JellyLive" && String(ch?.ChannelNumber ?? ch?.Number ?? "") === "0")))
        .map((ch) => ({
          ...ch,
          __category: resolveCategory(ch),
        }));

      // Load direct v2.0 sources (M3U / Xtream / Stalker) without breaking Jellyfin Live TV
      try {
        const srcRes = await apiJson("JellyLive/sources");
        state.sources = Array.isArray(srcRes?.sources) ? srcRes.sources.filter((s) => s.enabled ?? s.Enabled) : [];
      } catch {
        state.sources = [];
      }

      // Load server-synced per-user state (favorites, recents, UI prefs, active source) silently
      // Server state is authoritative so removals made on Android/other devices are never resurrected.
      const applyServerUserState = (uState, rerender = false) => {
        if (!uState || typeof uState !== "object") return;
        const uid = api?.getCurrentUserId?.() || "anon";
        if (Array.isArray(uState?.recents ?? uState?.Recents)) {
          const srvRecents = (uState.recents ?? uState.Recents).map(String).filter(Boolean).slice(0, 50);
          const recBySource = new Map();
          const jellyfinRecents = [];
          const unlabelled = [];
          const add = (arr, id) => { if (!arr.includes(id)) arr.push(id); };
          for (const entry of srvRecents) {
            const parts = entry.startsWith("jl|") ? entry.split("|") : [];
            const rawId = parts.length >= 3 ? parts.slice(2).join("|") : entry;
            if (parts.length >= 3 && parts[1]) {
              const srcId = resolveStorageSourceKey(parts[1]) || parts[1];
              if (!recBySource.has(srcId)) recBySource.set(srcId, []);
              add(recBySource.get(srcId), rawId);
            } else if (/^[0-9a-f]{32}$/i.test(rawId)) {
              add(jellyfinRecents, rawId);
            } else {
              // Older versions saved source channels without the source they belong to
              add(unlabelled, rawId);
            }
          }
          const jellyfinKey = `jellylive:recents:${uid}`;
          const recPrefix = `${jellyfinKey}:`;
          for (let i = localStorage.length - 1; i >= 0; i--) {
            const k = localStorage.key(i);
            if (k && k.startsWith(recPrefix)) {
              const srcId = k.slice(recPrefix.length);
              if (srcId && !recBySource.has(srcId) && !unlabelled.length) {
                localStorage.removeItem(k);
              }
            }
          }
          for (const [srcId, arr] of recBySource.entries()) {
            localStorage.setItem(`${recPrefix}${srcId}`, JSON.stringify(arr.slice(0, 25)));
          }
          if (jellyfinRecents.length) localStorage.setItem(jellyfinKey, JSON.stringify(jellyfinRecents.slice(0, 25)));
          else localStorage.removeItem(jellyfinKey);
        }
        try {
          const srvFavs = Array.isArray(uState?.favorites ?? uState?.Favorites)
            ? (uState.favorites ?? uState.Favorites).map(String)
            : null;
          if (srvFavs !== null) {
            const bySource = new Map();
            for (const entry of srvFavs) {
              if (!entry.startsWith("jl|")) continue;
              const parts = entry.split("|");
              if (parts.length >= 3 && parts[1]) {
                const srcId = resolveStorageSourceKey(parts[1]) || parts[1];
                const rawId = parts.slice(2).join("|");
                if (!bySource.has(srcId)) bySource.set(srcId, new Set());
                bySource.get(srcId).add(rawId);
              }
            }
            const prefix = `jellylive:live-favs:${uid}:`;
            const staleKeys = [];
            for (let i = 0; i < localStorage.length; i++) {
              const k = localStorage.key(i);
              if (k && k.startsWith(prefix)) staleKeys.push(k);
            }
            for (const k of staleKeys) {
              const srcId = k.slice(prefix.length);
              if (!bySource.has(srcId)) localStorage.removeItem(k);
            }
            for (const [srcId, idSet] of bySource.entries()) {
              localStorage.setItem(`${prefix}${srcId}`, JSON.stringify([...idSet]));
            }
            if (rerender && Array.isArray(state.channels) && state.channels.length) {
              for (const ch of state.channels) {
                if (ch.__sourceId) {
                  const s = bySource.get(resolveStorageSourceKey(ch.__sourceId) || ch.__sourceId);
                  ch.UserData = { ...(ch.UserData || {}), IsFavorite: Boolean(s && s.has(String(ch.Id))) };
                }
              }
            }
          }
        } catch { /* noop */ }
        const applyServerVodMap = (serverMap, prefix, cap) => {
          if (!serverMap || typeof serverMap !== "object") return;
          const keyPrefix = `jellylive:${prefix}:${uid}`;
          const existingKeys = [];
          for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k && (k === keyPrefix || k.startsWith(`${keyPrefix}:`))) existingKeys.push(k);
          }
          const keepKeys = new Set();
          for (const [bucket, srvArr] of Object.entries(serverMap)) {
            if (!Array.isArray(srvArr)) continue;
            const storageKey = bucket === "__JELLYFIN__" ? keyPrefix : `${keyPrefix}:${resolveStorageSourceKey(bucket) || bucket}`;
            keepKeys.add(storageKey);
            const cleaned = srvArr.slice(0, cap);
            if (cleaned.length) localStorage.setItem(storageKey, JSON.stringify(cleaned));
            else localStorage.removeItem(storageKey);
          }
          for (const k of existingKeys) {
            if (!keepKeys.has(k)) localStorage.removeItem(k);
          }
        };
        applyServerVodMap(uState?.vodFavorites ?? uState?.VodFavorites, "vod-favs", 200);
        applyServerVodMap(uState?.vodRecents ?? uState?.VodRecents, "vod-recents", 25);
        if (rerender) {
          renderCategories();
          renderChannels();
          renderVodToolbar();
        }
      };

      let serverActiveSourceId = null;
      try {
        const uState = await apiJson("JellyLive/user-state");
        applyServerUserState(uState, false);
        renderVodToolbar();
        state.userStateStamp = uState?.updatedAt ?? uState?.UpdatedAt ?? "";
        loadWatchedIfChanged(uState);
        let lastStatePullMs = 0;
        const refreshServerUserState = () => {
          const nowMs = Date.now();
          if (!rootEl || rootEl.hidden || nowMs - lastStatePullMs < 1500) return;
          lastStatePullMs = nowMs;
          apiJson("JellyLive/user-state", { silent: true })
            .then((fresh) => {
              const stamp = fresh?.updatedAt ?? fresh?.UpdatedAt ?? "";
              if (stamp && stamp === state.userStateStamp) return;
              state.userStateStamp = stamp;
              applyServerUserState(fresh, true);
              loadWatchedIfChanged(fresh);
              if (typeof renderVodToolbar === "function") renderVodToolbar();
            })
            .catch(() => {});
        };
        // loadData runs on every visit to Live TV, the listeners are only needed once
        if (!state.userStateSyncBound) {
          state.userStateSyncBound = true;
          document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "visible") refreshServerUserState();
          });
          window.addEventListener("focus", refreshServerUserState);
          window.setInterval(() => {
            if (document.visibilityState === "visible") refreshServerUserState();
          }, 15000);
        }
        const sp = uState?.uiPrefs ?? uState?.UiPrefs;
        if (sp && typeof sp === "object") {
          const srvTheme = sp.theme ?? sp.Theme;
          const srvEpgHours = sp.epgHours ?? sp.EpgHours;
          const srvDefaultTab = sp.defaultTab ?? sp.DefaultTab;
          const srvShowVod = sp.showVodTab ?? sp.ShowVodTab;
          const srvShowEpg = sp.showEpgTab ?? sp.ShowEpgTab;
          const srvPlayerMode = sp.playerMode ?? sp.PlayerMode;
          const srvCustomExtUrl = sp.customExternalPlayerUrl ?? sp.CustomExternalPlayerUrl;
          serverActiveSourceId = sp.activeSourceId ?? sp.ActiveSourceId ?? null;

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
          const mergedPrefs = {
            ...current,
            theme: typeof srvTheme === "string" && THEME_IDS.has(srvTheme.toLowerCase()) ? srvTheme.toLowerCase() : current.theme,
            epgHours: [6, 12, 24].includes(Number(srvEpgHours)) ? Number(srvEpgHours) : current.epgHours,
            defaultTab: typeof srvDefaultTab === "string" && srvDefaultTab ? srvDefaultTab.toLowerCase() : current.defaultTab,
            showVodTab: typeof srvShowVod === "boolean" ? srvShowVod : current.showVodTab,
            showEpgTab: typeof srvShowEpg === "boolean" ? srvShowEpg : current.showEpgTab,
            playerMode: typeof srvPlayerMode === "string" && PLAYER_MODES.has(srvPlayerMode.toLowerCase())
              ? srvPlayerMode.toLowerCase()
              : current.playerMode,
            customExternalPlayerUrl: typeof srvCustomExtUrl === "string" ? srvCustomExtUrl : current.customExternalPlayerUrl,
          };
          saveStoredUiSettings(mergedPrefs);
          applyUiSettings(mergedPrefs, { applyDefaultTab: true });
        }
      } catch {
        /* local-only fallback */
      }

      // Prune deleted sources and invalidate cached entries whose filter count changed
      const liveSourceIds = new Set(state.sources.map((s) => String(s.id ?? s.Id)));
      for (const s of state.sources) {
        const sid = String(s.id ?? s.Id);
        const fCount = Number(s.disabledCategoryCount ?? s.DisabledCategoryCount ?? 0);
        const entry = state.sourceCache.get(sid);
        if (entry && entry.disabledCount !== fCount) {
          state.sourceCache.delete(sid);
        }
      }
      for (const cachedId of [...state.sourceCache.keys()]) {
        if (!liveSourceIds.has(String(cachedId))) {
          state.sourceCache.delete(cachedId);
        }
      }

      // Pick active source: saved per-user choice if still valid, else auto-select when only 1 source exists
      const prevActiveSourceId = state.activeSourceId;
      const availableIds = [];
      if (state.jfChannels.length > 0) availableIds.push("__JELLYFIN__");
      for (const s of state.sources) availableIds.push(s.id ?? s.Id);

      const savedLocal = (() => {
        try { return localStorage.getItem(activeSourceKey()); } catch { return null; }
      })();
      const preferred = serverActiveSourceId || savedLocal;
      if (preferred && availableIds.includes(preferred)) {
        state.activeSourceId = preferred;
      } else if (availableIds.length === 1) {
        state.activeSourceId = availableIds[0];
      } else if (state.jfChannels.length > 0) {
        state.activeSourceId = "__JELLYFIN__";
      } else if (state.sources.length > 0) {
        state.activeSourceId = state.sources[0].id ?? state.sources[0].Id;
      } else {
        // All sources were removed - clear active selection & stale UI completely
        state.activeSourceId = "__JELLYFIN__";
        try { localStorage.removeItem(activeSourceKey()); } catch { /* noop */ }
      }

      const sourceChanged = prevActiveSourceId !== state.activeSourceId || availableIds.length === 0;
      if (sourceChanged) {
        await stopActiveStream();
        await stopVodStream();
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
        state.directVodAllItems = [];
        state.directSeriesAllItems = [];
        state.vodItems = [];
        state.vodTotal = 0;
        state.vodStartIndex = 0;
        const epgListEl = rootEl?.querySelector("#lf-epg-list");
        if (epgListEl) epgListEl.replaceChildren();
        renderVodToolbar();
        renderVodList();
      }
      renderSourceSelector();

      if (state.activeSourceId !== "__JELLYFIN__" && liveSourceIds.has(String(state.activeSourceId))) {
        await loadDirectSourceChannels(state.activeSourceId);
      } else {
        state.channels = state.jfChannels;
      }
      state.bootstrapped = true;
      const bootSrcMeta = state.activeSourceId !== "__JELLYFIN__"
        ? state.sources.find((s) => String(s.id ?? s.Id) === String(state.activeSourceId))
        : null;
      const bootIsCustom = String(bootSrcMeta?.type ?? bootSrcMeta?.Type ?? "").toLowerCase() === "custom";
      const bootCustomTargetTab = bootIsCustom
        ? (Boolean(bootSrcMeta?.supportsVod ?? bootSrcMeta?.SupportsVod) ? TAB_VOD : TAB_LIVE)
        : null;
      syncSourceTabVisibility();
      if (bootCustomTargetTab && state.activeTab !== bootCustomTargetTab) {
        switchTab(bootCustomTargetTab);
      }

      renderCategories();
      renderChannels();
      if (state.activeTab === TAB_EPG) void renderEpgGrid(EPG_PAGE_SIZE);
      if (state.activeTab === TAB_VOD) {
        if (availableIds.length > 0) void loadVodItems(true);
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

  function activeSourceKey() {
    const uid = getApi()?.getCurrentUserId?.() || "anon";
    return `jellylive_active_source_${uid}`;
  }

  function persistActiveSourceId(sourceId) {
    try { localStorage.setItem(activeSourceKey(), sourceId); } catch { /* noop */ }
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
    const srcMeta = isDirect ? state.sources.find((s) => String(s.id ?? s.Id) === String(state.activeSourceId)) : null;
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

  async function loadDirectSourceChannels(sourceId, seq = state.sourceSwitchSeq, signal = undefined, forceRefresh = false) {
    const cached = !forceRefresh ? state.sourceCache.get(sourceId) : null;
    if (cached && Array.isArray(cached.channels)) {
      if (seq !== state.sourceSwitchSeq) return;
      const favSet = getLiveFavSet(sourceId);
      for (const c of cached.channels) {
        c.UserData = { ...(c.UserData || {}), IsFavorite: favSet.has(String(c.Id)) };
      }
      state.channels = cached.channels;
      return;
    }

    const chEl = rootEl?.querySelector("#lf-channels");
    const catEl = rootEl?.querySelector("#lf-cats");
    if (chEl) {
      chEl.innerHTML = Array.from({ length: 10 }, () =>
        `<div class="lf-vod-card lf-vod-skel-card" style="display:flex;align-items:center;gap:0.6rem;padding:0.45rem 0.6rem;" aria-hidden="true"><div class="lf-vod-skel-poster" style="width:2.2rem;height:2.2rem;aspect-ratio:1/1;flex:0 0 auto;"></div><div style="flex:1 1 auto;min-width:0;"><div class="lf-vod-skel-line" style="margin-top:0;width:72%;"></div><div class="lf-vod-skel-line is-short" style="width:42%;"></div></div></div>`
      ).join("");
    }
    if (catEl) catEl.innerHTML = `<div style="padding:1rem;color:var(--lf-muted);">Loading categories…</div>`;
    setActivity("source-load", "Loading Live TV…", "Loading channels & categories from source…");
    try {
      const opts = signal ? { signal } : {};
      const srcMeta = state.sources.find((s) => String(s.id ?? s.Id) === String(sourceId));
      const fCount = Number(srcMeta?.disabledCategoryCount ?? srcMeta?.DisabledCategoryCount ?? 0);
      const srcType = String(srcMeta?.type ?? srcMeta?.Type ?? "").toLowerCase();
      const mapLiveChannel = (c, catMap, favSet) => {
        const catId = c.categoryId ?? c.CategoryId ?? "";
        const id = c.id ?? c.Id;
        return {
          Id: id,
          Name: c.name ?? c.Name,
          ChannelNumber: c.number ?? c.Number ?? "",
          __category: catMap.get(catId) || "Uncategorized",
          __sourceId: sourceId,
          __logoUrl: c.logoUrl ?? c.LogoUrl ?? "",
          __codec: c.codec ?? c.Codec ?? "",
          __bitrateKbps: Number(c.bitrateKbps ?? c.BitrateKbps ?? 0),
          __tags: c.tags ?? c.Tags ?? "",
          __country: c.country ?? c.Country ?? "",
          UserData: { IsFavorite: favSet.has(String(id)) },
          CurrentProgram: null,
        };
      };

      let catsRes;
      let chRes;
      if (srcType === "xtream") {
        catsRes = await apiJson(`JellyLive/sources/${encodeURIComponent(sourceId)}/live/categories`, opts);
        if (seq !== state.sourceSwitchSeq) return;
        const cats = catsRes?.categories || [];
        const firstCatId = cats.length ? (cats[0].id ?? cats[0].Id) : null;
        if (firstCatId) {
          const catMap = new Map();
          for (const c of cats) catMap.set(c.id ?? c.Id, c.name ?? c.Name);
          const favSet = getLiveFavSet(sourceId);
          const firstRes = await apiJson(
            `JellyLive/sources/${encodeURIComponent(sourceId)}/live/channels?categoryId=${encodeURIComponent(firstCatId)}`,
            opts
          );
          if (seq !== state.sourceSwitchSeq) return;
          const firstMapped = (firstRes?.channels || []).map((c) => mapLiveChannel(c, catMap, favSet));
          if (firstMapped.length) {
            state.channels = firstMapped;
            renderCategories();
            renderChannels(CHANNELS_PAGE_SIZE);
          }
          // Load full Live TV catalog in background without blocking first paint
          void apiJson(`JellyLive/sources/${encodeURIComponent(sourceId)}/live/channels`, { silent: true })
            .then((fullRes) => {
              if (seq !== state.sourceSwitchSeq || String(state.activeSourceId) !== String(sourceId)) return;
              const fullFav = getLiveFavSet(sourceId);
              const fullMapped = (fullRes?.channels || []).map((c) => mapLiveChannel(c, catMap, fullFav));
              if (!fullMapped.length) return;
              state.sourceCache.set(sourceId, { ...(state.sourceCache.get(sourceId) || {}), channels: fullMapped, disabledCount: fCount, cachedAt: Date.now() });
              state.channels = fullMapped;
              renderCategories();
              renderChannels(CHANNELS_PAGE_SIZE);
            })
            .catch(() => { /* keep first category visible */ });
          chRes = null;
        } else {
          chRes = await apiJson(`JellyLive/sources/${encodeURIComponent(sourceId)}/live/channels`, opts);
        }
      } else {
        [catsRes, chRes] = await Promise.all([
          apiJson(`JellyLive/sources/${encodeURIComponent(sourceId)}/live/categories`, opts),
          apiJson(`JellyLive/sources/${encodeURIComponent(sourceId)}/live/channels`, opts),
        ]);
      }
      if (seq !== state.sourceSwitchSeq) return;
      if (chRes !== null) {
        const catMap = new Map();
        for (const c of catsRes?.categories || []) {
          catMap.set(c.id ?? c.Id, c.name ?? c.Name);
        }
        const favSet = getLiveFavSet(sourceId);
        const mapped = (chRes?.channels || []).map((c) => mapLiveChannel(c, catMap, favSet));
        state.sourceCache.set(sourceId, { ...(state.sourceCache.get(sourceId) || {}), channels: mapped, disabledCount: fCount, cachedAt: Date.now() });
        state.channels = mapped;
      }

      // Defer VOD & Series page-1 prefetch slightly so initial Live TV load after hard refresh stays instant
      window.setTimeout(() => {
        if (seq !== state.sourceSwitchSeq || String(state.activeSourceId) !== String(sourceId)) return;
        if (!state.vodPrefetchPromises) state.vodPrefetchPromises = new Map();
        const cachedVod = state.sourceCache.get(sourceId) || {};
        const vodPfKey = `${sourceId}:vod`;
        if ((srcMeta?.supportsVod ?? srcMeta?.SupportsVod) && !(Number(cachedVod.vodTotal) > 0) && !state.directVodAllItems.length && !state.vodPrefetchPromises.has(vodPfKey)) {
          const vp = apiJson(`JellyLive/sources/${encodeURIComponent(sourceId)}/vod/items?page=1`, { silent: true })
            .then((res) => {
              if (seq !== state.sourceSwitchSeq || String(state.activeSourceId) !== String(sourceId)) return;
              const seen = new Set();
              const items = [];
              const isCustomSrc = String(srcMeta?.type ?? srcMeta?.Type ?? "").toLowerCase() === "custom";
              for (const raw of res?.items || []) {
                const vid = raw.id ?? raw.Id;
                if (vid && !seen.has(vid)) {
                  seen.add(vid);
                  items.push({
                    Id: vid,
                    Name: raw.name ?? raw.Name ?? "Untitled",
                    Type: isCustomSrc ? "Audio" : "Movie",
                    ProductionYear: raw.year ?? raw.Year ?? "",
                    CommunityRating: raw.rating ?? raw.Rating ?? null,
                    Overview: raw.plot ?? raw.Plot ?? "",
                    __sourceId: sourceId,
                    __posterUrl: raw.posterUrl ?? raw.PosterUrl ?? "",
                    __ext: raw.containerExtension ?? raw.ContainerExtension ?? "mp4",
                    __duration: raw.duration ?? raw.Duration ?? "",
                    Artists: (raw.artist ?? raw.Artist) ? [raw.artist ?? raw.Artist] : [],
                    Genres: (raw.genre ?? raw.Genre) ? [raw.genre ?? raw.Genre] : [],
                    __codec: raw.codec ?? raw.Codec ?? "",
                    __bitrateKbps: Number(raw.bitrateKbps ?? raw.BitrateKbps ?? 0),
                  });
                }
              }
              const total = Math.max(Number(res?.totalItems ?? items.length), items.length);
              if (!state.directVodAllItems.length) state.directVodAllItems = items;
              state.directVodTotal = Math.max(state.directVodTotal, total);
              const prev = state.sourceCache.get(sourceId) || {};
              state.sourceCache.set(sourceId, { ...prev, vodAllItems: state.directVodAllItems, vodTotal: state.directVodTotal });
              const lib = state.vodLibraries.find((l) => l.__directKind === "vod");
              if (lib) lib.__count = state.directVodTotal;
              if (typeof renderVodToolbar === "function") renderVodToolbar();
            })
            .catch(() => { /* silent prefetch */ })
            .finally(() => { state.vodPrefetchPromises?.delete(vodPfKey); });
          state.vodPrefetchPromises.set(vodPfKey, vp);
        }
        const seriesPfKey = `${sourceId}:series`;
        if ((srcMeta?.supportsSeries ?? srcMeta?.SupportsSeries) && !(Number(cachedVod.seriesTotal) > 0) && !state.directSeriesAllItems.length && !state.vodPrefetchPromises.has(seriesPfKey)) {
          const sp = apiJson(`JellyLive/sources/${encodeURIComponent(sourceId)}/series/items?page=1`, { silent: true })
            .then((res) => {
              if (seq !== state.sourceSwitchSeq || String(state.activeSourceId) !== String(sourceId)) return;
              const seen = new Set();
              const items = [];
              for (const raw of res?.items || []) {
                const sid = raw.id ?? raw.Id;
                if (sid && !seen.has(sid)) {
                  seen.add(sid);
                  items.push({
                    Id: sid,
                    Name: raw.name ?? raw.Name ?? "Untitled",
                    Type: "Series",
                    ProductionYear: raw.year ?? raw.Year ?? "",
                    CommunityRating: raw.rating ?? raw.Rating ?? null,
                    Overview: raw.plot ?? raw.Plot ?? "",
                    __sourceId: sourceId,
                    __posterUrl: raw.posterUrl ?? raw.PosterUrl ?? "",
                    __ext: raw.containerExtension ?? raw.ContainerExtension ?? "mp4",
                    __duration: raw.duration ?? raw.Duration ?? "",
                    Artists: (raw.artist ?? raw.Artist) ? [raw.artist ?? raw.Artist] : [],
                    Genres: (raw.genre ?? raw.Genre) ? [raw.genre ?? raw.Genre] : [],
                    __codec: raw.codec ?? raw.Codec ?? "",
                    __bitrateKbps: Number(raw.bitrateKbps ?? raw.BitrateKbps ?? 0),
                  });
                }
              }
              const total = Math.max(Number(res?.totalItems ?? items.length), items.length);
              if (!state.directSeriesAllItems.length) state.directSeriesAllItems = items;
              state.directSeriesTotal = Math.max(state.directSeriesTotal, total);
              const prev = state.sourceCache.get(sourceId) || {};
              state.sourceCache.set(sourceId, { ...prev, seriesAllItems: state.directSeriesAllItems, seriesTotal: state.directSeriesTotal });
              const lib = state.vodLibraries.find((l) => l.__directKind === "series");
              if (lib) lib.__count = state.directSeriesTotal;
              if (typeof renderVodToolbar === "function") renderVodToolbar();
            })
            .catch(() => { /* silent prefetch */ })
            .finally(() => { state.vodPrefetchPromises?.delete(seriesPfKey); });
          state.vodPrefetchPromises.set(seriesPfKey, sp);
        }
      }, 2500);
    } catch (err) {
      if (err?.name === "AbortError" || seq !== state.sourceSwitchSeq) return;
      state.channels = [];
      setPlayerStatus("Failed to load channels from this source.");
    } finally {
      if (seq === state.sourceSwitchSeq) {
        clearActivity("source-load");
      }
    }
  }

  async function refreshActiveTab() {
    if (state.activeTab === TAB_EPG) {
      await renderEpgGrid(state.epgLimit, true);
      return;
    }
    if (state.activeTab === TAB_VOD) {
      if (isDirectSourceActive()) {
        const isSeries = state.vodLibraryId === "__DIRECT_SERIES__";
        const cacheKey = isSeries ? "directSeriesAllItems" : "directVodAllItems";
        const totalKey = isSeries ? "directSeriesTotal" : "directVodTotal";
        const srcCacheKey = isSeries ? "seriesAllItems" : "vodAllItems";
        const srcTotalKey = isSeries ? "seriesTotal" : "vodTotal";
        state[cacheKey] = [];
        state[totalKey] = 0;
        const prev = state.sourceCache.get(state.activeSourceId) || {};
        const next = { ...prev };
        delete next[srcCacheKey];
        delete next[srcTotalKey];
        state.sourceCache.set(state.activeSourceId, next);
      }
      await loadVodItems(true, 60, true);
      return;
    }
    // Live TV
    if (isDirectSourceActive()) {
      const seq = ++state.sourceSwitchSeq;
      state.epgGridCacheKey = "";
      state.epgGridCachedAt = 0;
      await loadDirectSourceChannels(state.activeSourceId, seq, undefined, true);
      if (seq !== state.sourceSwitchSeq) return;
      renderCategories();
      renderChannels(CHANNELS_PAGE_SIZE);
    } else {
      state.epgGridCacheKey = "";
      state.epgGridCachedAt = 0;
      await loadData();
    }
  }

  function isCustomSourceActive() {
    if (!state.activeSourceId || state.activeSourceId === "__JELLYFIN__") return false;
    const s = state.sources.find((x) => String(x.id ?? x.Id) === String(state.activeSourceId));
    return String(s?.type ?? s?.Type ?? "").toLowerCase() === "custom";
  }

  function syncSourceTabVisibility() {
    if (!rootEl) return;
    const isCustom = isCustomSourceActive();
    const src = isCustom ? state.sources.find((x) => String(x.id ?? x.Id) === String(state.activeSourceId)) : null;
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
        const ico = (typeof AUDIO_ICO !== "undefined" && AUDIO_ICO?.music) ? AUDIO_ICO.music : ICONS.tv;
        const label = String(src?.name ?? src?.Name ?? (isMusic ? "Music" : "Radio"));
        customTab.innerHTML = `${ico}<span class="lf-tab-label"></span>`;
        const lbl = customTab.querySelector(".lf-tab-label");
        if (lbl) lbl.textContent = label;
        customTab.classList.add("active");
        if (!customTab.dataset.bound) {
          customTab.dataset.bound = "1";
          customTab.addEventListener("click", () => {
            const cur = state.sources.find((x) => String(x.id ?? x.Id) === String(state.activeSourceId));
            const target = Boolean(cur?.supportsVod ?? cur?.SupportsVod) ? TAB_VOD : TAB_LIVE;
            switchTab(target);
          });
        }
      }
    }
  }

  async function switchActiveSource(sourceId) {
    const seq = ++state.sourceSwitchSeq;
    try { state.sourceAbort?.abort(); } catch { /* noop */ }
    const abort = typeof AbortController !== "undefined" ? new AbortController() : null;
    state.sourceAbort = abort;

    setGlobalLoading(true, "Switching source…");
    syncFilterButtonVisibility();
    try {
      await stopActiveStream();
      await stopVodStream();
      if (seq !== state.sourceSwitchSeq) return;

      // Full reset of previous source state so nothing leaks or gets stuck
      state.channels = [];
      state.selectedChannelId = null;
      state.selectedVodId = null;
      state.selectedCategory = CAT_ALL;
      state.channelLimit = CHANNELS_PAGE_SIZE;
      state.epgLimit = EPG_PAGE_SIZE;
      state.epgRequestId++;
      state.epgGridRequestId++;
      state.vodReqSeq++;
      state.vodLoading = false;
      state.vodLibraries = [];
      state.vodLibraryId = null;
      state.epgGridCacheKey = "";
      state.epgGridCachedAt = 0;
      const srcCached = sourceId !== "__JELLYFIN__" ? state.sourceCache.get(sourceId) : null;
      state.directVodAllItems = Array.isArray(srcCached?.vodAllItems) ? srcCached.vodAllItems : [];
      state.directVodTotal = Number(srcCached?.vodTotal || state.directVodAllItems.length);
      state.directSeriesAllItems = Array.isArray(srcCached?.seriesAllItems) ? srcCached.seriesAllItems : [];
      state.directSeriesTotal = Number(srcCached?.seriesTotal || state.directSeriesAllItems.length);
      state.vodItems = [];
      state.vodTotal = 0;
      state.vodStartIndex = 0;
      clearActivity("vod-load");
      clearActivity("epg-grid");

      const epgListEl = rootEl?.querySelector("#lf-epg-list");
      if (epgListEl) epgListEl.replaceChildren();

      if (sourceId === "__JELLYFIN__") {
        state.channels = state.jfChannels;
      } else {
        const isCached = Boolean(state.sourceCache.get(sourceId)?.channels);
        if (isCached) setGlobalLoading(false);
        await loadDirectSourceChannels(sourceId, seq, abort?.signal);
      }
      if (seq !== state.sourceSwitchSeq) return;

      renderCategories();
      renderChannels(CHANNELS_PAGE_SIZE);
      syncSourceTabVisibility();
      const nextSrcMeta = sourceId !== "__JELLYFIN__"
        ? state.sources.find((s) => String(s.id ?? s.Id) === String(sourceId))
        : null;
      const nextIsCustom = String(nextSrcMeta?.type ?? nextSrcMeta?.Type ?? "").toLowerCase() === "custom";
      if (nextIsCustom) {
        const customTargetTab = Boolean(nextSrcMeta?.supportsVod ?? nextSrcMeta?.SupportsVod) ? TAB_VOD : TAB_LIVE;
        if (state.activeTab !== customTargetTab) {
          switchTab(customTargetTab);
        } else if (customTargetTab === TAB_VOD) {
          void loadVodItems(true);
        }
      } else {
        const shouldAutoSwitchToVod =
          state.activeTab === TAB_LIVE &&
          state.channels.length === 0 &&
          state.showVodTab &&
          Boolean(nextSrcMeta?.supportsVod ?? nextSrcMeta?.SupportsVod);
        if (shouldAutoSwitchToVod) {
          switchTab(TAB_VOD);
        } else {
          if (state.activeTab === TAB_EPG) void renderEpgGrid(EPG_PAGE_SIZE);
          if (state.activeTab === TAB_VOD) void loadVodItems(true);
        }
      }
      renderNowBar(null);
    } finally {
      if (seq === state.sourceSwitchSeq) {
        setGlobalLoading(false);
      }
    }
  }

  function isHomeRoute() {
    const hash = (window.location.hash || "").toLowerCase();
    return !hash || hash === "#" || hash === "#/" || /^#!?\/home(?:$|[/?#]|\.html)/.test(hash);
  }

  function removeHomeFallback() {
    document.getElementById("lf-home-section")?.remove();
    document.getElementById("lf-home-card")?.remove();
  }

  function ensureHomeMediaCard() {
    if (!state.bootMetaLoaded || !state.enabled || !isHomeRoute()) {
      removeHomeFallback();
      return;
    }

    const myMediaContainer = document.querySelector(
      ".section0 .itemsContainer, .verticalSection.MyMedia .itemsContainer, [data-type='userview'] .itemsContainer"
    );

    if (myMediaContainer) {
      // If Jellyfin already renders a native Live TV card in My Media, remove any injected fallback and bail out
      const hasNativeLiveTv = Boolean(
        myMediaContainer.querySelector('[data-type="livetv"], [data-collectiontype="livetv"], a[href*="#/livetv"]')
      );
      if (hasNativeLiveTv) {
        removeHomeFallback();
        return;
      }
      // Clean up the zero-library top banner if My Media appeared after initial load
      document.getElementById("lf-home-section")?.remove();
      if (myMediaContainer.querySelector("#lf-home-card")) return;
      document.getElementById("lf-home-card")?.remove();
    } else {
      // Wait for Jellyfin to finish rendering Home sections before showing a zero-library fallback
      const homeContainerCheck = document.querySelector(".homeSectionsContainer, #indexPage .padded-top-page, #indexPage");
      if (!homeContainerCheck) return;
      const hasOtherSections = Boolean(
        homeContainerCheck.querySelector(".verticalSection:not(#lf-home-section), .itemsContainer")
      );
      if (hasOtherSections) {
        removeHomeFallback();
        return;
      }
      // Still no sections at all: only show fallback if direct sources exist or Jellyfin truly has zero libraries
      const existingCard = document.getElementById("lf-home-card");
      if (existingCard && document.getElementById("lf-home-section")) return;
      if (!state.sources.length && !state.channels.length) return;
    }

    const card = document.createElement("div");
    card.id = "lf-home-card";
    card.className = "card overflowBackdropCard card-hoverable card-withuserdata lf-home-card";
    card.setAttribute("role", "button");
    card.tabIndex = 0;
    card.innerHTML = `
      <div class="cardBox cardBox-bottompadded">
        <div class="cardScalable">
          <div class="cardPadder cardPadder-overflowBackdrop lazy-hidden-children"></div>
          <a href="#/jellylive" class="cardImageContainer coveredImage cardContent itemAction lf-home-card-art" aria-label="JellyLive">
            <img src="/JellyLive/logo.png" alt="JellyLive" class="lf-home-card-logo" />
          </a>
        </div>
        <div class="cardFooter visualCardBox-cardFooter">
          <div class="cardText cardTextCentered cardText-first">
            <a href="#/jellylive" class="itemAction textActionButton">JellyLive</a>
          </div>
        </div>
      </div>
    `;
    const go = (ev) => {
      ev.preventDefault();
      window.location.hash = "#/jellylive";
    };
    card.addEventListener("click", go);
    card.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") go(ev);
    });

    if (myMediaContainer) {
      myMediaContainer.append(card);
      return;
    }

    // Fallback for fresh zero-library Jellyfin servers where no My Media section exists yet
    const homeContainer = document.querySelector(".homeSectionsContainer, #indexPage .padded-top-page, #indexPage");
    if (!homeContainer) return;
    let section = document.getElementById("lf-home-section");
    if (!section) {
      section = document.createElement("div");
      section.id = "lf-home-section";
      section.className = "verticalSection";
      section.style.padding = "1.5em 2.5%";
      section.innerHTML = `<h2 class="sectionTitle sectionTitle-cards" style="margin:0 0 0.75em 0;">JellyLive</h2><div class="itemsContainer scrollSlider" style="display:flex;gap:0.75rem;"></div>`;
      homeContainer.prepend(section);
    }
    const inner = section.querySelector(".itemsContainer");
    if (inner) {
      card.style.width = "260px";
      card.style.flex = "0 0 auto";
      inner.append(card);
    }
  }

  function ensureBootFlags() {
    if (state.bootMetaLoaded || state.bootMetaLoading) return;
    const api = getApi();
    if (!api?.getCurrentUserId?.()) return;
    state.bootMetaLoading = true;
    apiJson("JellyLive/bootstrap")
      .then((boot) => {
        if (!boot) return;
        state.bootMetaLoaded = true;
        if (boot.version) state.version = String(boot.version);
        state.enabled = boot.enabled !== false;
        state.replaceDefault = boot.replaceDefaultLiveTvView !== false;
        ensureDrawerEntry();
        ensureHomeMediaCard();
        state.lastVisKey = "";
        syncVisibility();
      })
      .catch(() => { /* ignore until next poll/navigation */ })
      .finally(() => {
        state.bootMetaLoading = false;
      });
  }

  function syncVisibility() {
    buildUi();
    const api = getApi();
    const signedIn = !!api?.getCurrentUserId?.();
    if (signedIn && !state.bootMetaLoaded) {
      ensureBootFlags();
    }
    ensureDrawerEntry();
    ensureHomeMediaCard();
    const onLiveTv = isLiveTvRoute();
    const justEntered = onLiveTv && !state.wasOnLiveTv;
    state.wasOnLiveTv = onLiveTv;

    const visKey = `${onLiveTv}|${signedIn}|${state.bootMetaLoaded}|${state.enabled}|${state.replaceDefault}|${state.classicOverride}|${state.manualOpen}`;
    if (!justEntered && state.bootstrapped && visKey === state.lastVisKey) {
      return;
    }
    state.lastVisKey = visKey;

    if (!onLiveTv || !signedIn) {
      state.manualOpen = false;
      document.documentElement.classList.remove("jellylive-active");
      if (!rootEl.hidden) {
        void stopActiveStream();
        void stopVodStream();
        closeDetailsModal();
        closeSettingsModal();
        rootEl.hidden = true;
      }
      reopenPill.hidden = true;
      return;
    }

    if (justEntered || !state.bootstrapped) {
      void loadData();
    }

    if (!state.enabled) {
      state.manualOpen = false;
      document.documentElement.classList.remove("jellylive-active");
      if (!rootEl.hidden) {
        void stopActiveStream();
        void stopVodStream();
        closeDetailsModal();
        closeSettingsModal();
        rootEl.hidden = true;
      }
      reopenPill.hidden = true;
      if (/^#!?\/jellylive(?:$|[/?#])/i.test(window.location.hash || "")) {
        window.location.hash = "#/home";
      }
      return;
    }

    const onDedicatedRoute = /^#!?\/jellylive(?:$|[/?#])/i.test(window.location.hash || "");
        const showPluginUi = !state.classicOverride && (state.replaceDefault || state.manualOpen || onDedicatedRoute);
    if (showPluginUi) {
      document.documentElement.classList.add("jellylive-active");
      syncThemeFromJellyfin();
      rootEl.hidden = false;
      reopenPill.hidden = true;
    } else {
      document.documentElement.classList.remove("jellylive-active");
      rootEl.hidden = true;
      reopenPill.hidden = false;
    }
  }

  window.addEventListener("hashchange", syncVisibility);
  window.addEventListener("popstate", syncVisibility);
  window.setInterval(syncVisibility, 1000);
  syncVisibility();
})();
