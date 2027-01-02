  // Loading the channels of a source
  function readSourceChannels(res, catsRes, sourceId) {
    const names = new Map((catsRes?.categories || []).map((c) => [c.id ?? c.Id, c.name ?? c.Name]));
    const favSet = getLiveFavSet(sourceId);
    return (res?.channels || []).map((c) => {
      const id = c.id ?? c.Id;
      return {
        Id: id,
        Name: c.name ?? c.Name,
        ChannelNumber: c.number ?? c.Number ?? "",
        __category: names.get(c.categoryId ?? c.CategoryId ?? "") || "Uncategorized",
        __sourceId: sourceId,
        __logoUrl: c.logoUrl ?? c.LogoUrl ?? "",
        __codec: c.codec ?? c.Codec ?? "",
        __bitrateKbps: Number(c.bitrateKbps ?? c.BitrateKbps ?? 0),
        __tags: c.tags ?? c.Tags ?? "",
        __country: c.country ?? c.Country ?? "",
        UserData: { IsFavorite: favSet.has(String(id)) },
        CurrentProgram: null,
      };
    });
  }

  async function loadDirectSourceChannels(sourceId, seq = state.sourceSwitchSeq, forceRefresh = false) {
    state.channelsError = "";
    const cached = !forceRefresh ? state.sourceCache.get(sourceId) : null;
    if (cached && Array.isArray(cached.channels)) {
      if (seq !== state.sourceSwitchSeq) return;
      const favSet = getLiveFavSet(sourceId);
      for (const c of cached.channels) {
        c.UserData = { ...(c.UserData || {}), IsFavorite: favSet.has(String(c.Id)) };
      }
      state.channels = cached.channels;
      state.channelsLoading = false;
      prefetchOtherTitles(sourceId);
      return;
    }

    state.channelsLoading = true;
    const chEl = rootEl?.querySelector("#lf-channels");
    if (chEl) chEl.innerHTML = renderChannelSkeletonHtml();
    setActivity("source-load", "Loading Live TV…", "Loading channels & categories from source…");
    const isCurrent = () => seq === state.sourceSwitchSeq && String(state.activeSourceId) === String(sourceId);
    const base = `JellyLive/sources/${encodeURIComponent(sourceId)}/live`;
    const srcMeta = sourceById(sourceId);
    const disabledCount = Number(srcMeta?.disabledCategoryCount ?? srcMeta?.DisabledCategoryCount ?? 0);
    const opts = { signal: sourceSignal() };
    const showChannels = (channels) => {
      state.sourceCache.set(sourceId, { ...(state.sourceCache.get(sourceId) || {}), channels, disabledCount, cachedAt: Date.now() });
      state.channels = channels;
    };
    try {
      if (String(srcMeta?.type ?? srcMeta?.Type ?? "").toLowerCase() === "xtream") {
        // These lists can be very long: show the first category at once and load the rest in the background
        const catsRes = await apiJson(`${base}/categories`, opts);
        if (!isCurrent()) return;
        const firstCat = catsRes?.categories?.[0];
        const firstCatId = firstCat?.id ?? firstCat?.Id;
        const loadAll = async () => {
          const res = await apiJson(`${base}/channels`, { ...opts, silent: true });
          if (isCurrent()) showChannels(readSourceChannels(res, catsRes, sourceId));
        };
        const firstRes = firstCatId
          ? await apiJson(`${base}/channels?categoryId=${encodeURIComponent(firstCatId)}`, opts).catch(() => null)
          : null;
        if (!isCurrent()) return;
        const channels = readSourceChannels(firstRes, catsRes, sourceId);
        if (channels.length) {
          state.channels = channels;
          const loadRest = () => loadAll().then(() => {
            if (!isCurrent()) return;
            renderCategories();
            renderChannels();
            if (state.activeTab === TAB_EPG) void renderEpgGrid(state.epgLimit, false, true);
          });
          // One more try; until then the first category stays
          loadRest().catch(() => window.setTimeout(() => {
            if (isCurrent()) loadRest().catch(() => { /* Refresh loads them again */ });
          }, 3000));
        } else {
          await loadAll(); // nothing in the first category doesn't mean that the source is empty
        }
      } else {
        const [catsRes, chRes] = await Promise.all([
          apiJson(`${base}/categories`, opts),
          apiJson(`${base}/channels`, opts),
        ]);
        if (!isCurrent()) return;
        showChannels(readSourceChannels(chRes, catsRes, sourceId));
      }
      prefetchOtherTitles(sourceId);
    } catch (err) {
      if (err?.name === "AbortError" || !isCurrent()) return;
      state.channels = [];
      state.channelsError = "Failed to load channels from this source.";
      setPlayerStatus(state.channelsError);
    } finally {
      if (seq === state.sourceSwitchSeq) {
        state.channelsLoading = false;
        clearActivity("source-load");
      }
    }
  }

  // Movies and Series a little later, so that Live TV is there first
  function prefetchOtherTitles(sourceId) {
    const isActive = () => String(state.activeSourceId) === String(sourceId);
    const signal = sourceSignal();
    window.setTimeout(() => {
      if (!isActive() || signal.aborted) return;
      const src = sourceById(sourceId);
      const cachedTitles = state.sourceCache.get(sourceId) || {};
      for (const [kind, isSupported] of [
        ["vod", src?.supportsVod ?? src?.SupportsVod],
        ["series", src?.supportsSeries ?? src?.SupportsSeries],
        ["audio", !isCustomSource(src) && cachedTitles.musicTotal === undefined],
      ]) {
        if (isSupported && !(Number(cachedTitles[SOURCE_TITLES[kind].cachedTotal]) > 0)) prefetchSourceTitles(sourceId, kind, isActive);
      }
    }, 2500);
  }

  async function refreshActiveTab() {
    if (state.activeTab === TAB_EPG) {
      await renderEpgGrid(state.epgLimit, true);
      return;
    }
    if (state.activeTab === TAB_VOD) {
      if (isDirectSourceActive()) {
        const keys = SOURCE_TITLES[activeTitleKind() || "vod"];
        state[keys.items] = [];
        state[keys.total] = 0;
        const cached = { ...(state.sourceCache.get(state.activeSourceId) || {}) };
        delete cached[keys.cachedItems];
        delete cached[keys.cachedTotal];
        state.sourceCache.set(state.activeSourceId, cached);
      }
      await loadVodItems(true, 60, true);
      return;
    }
    state.epgGridCacheKey = "";
    state.epgGridCachedAt = 0;
    if (!isDirectSourceActive()) {
      await loadData();
      return;
    }
    const seq = ++state.sourceSwitchSeq;
    await loadDirectSourceChannels(state.activeSourceId, seq, true);
    if (seq !== state.sourceSwitchSeq) return;
    renderCategories();
    renderChannelsFromTop();
  }
