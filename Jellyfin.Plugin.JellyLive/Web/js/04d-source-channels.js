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
    if (chEl) {
      chEl.innerHTML = Array.from({ length: 10 }, () =>
        `<div class="lf-vod-card lf-vod-skel-card" style="display:flex;align-items:center;gap:0.6rem;padding:0.45rem 0.6rem;" aria-hidden="true"><div class="lf-vod-skel-poster" style="width:2.2rem;height:2.2rem;aspect-ratio:1/1;flex:0 0 auto;"></div><div style="flex:1 1 auto;min-width:0;"><div class="lf-vod-skel-line" style="margin-top:0;width:72%;"></div><div class="lf-vod-skel-line is-short" style="width:42%;"></div></div></div>`
      ).join("");
    }
    setActivity("source-load", "Loading Live TV…", "Loading channels & categories from source…");
    const isCurrent = () => seq === state.sourceSwitchSeq && String(state.activeSourceId) === String(sourceId);
    const base = `JellyLive/sources/${encodeURIComponent(sourceId)}/live`;
    const srcMeta = sourceById(sourceId);
    const disabledCount = Number(srcMeta?.disabledCategoryCount ?? srcMeta?.DisabledCategoryCount ?? 0);
    const showChannels = (channels) => {
      state.sourceCache.set(sourceId, { ...(state.sourceCache.get(sourceId) || {}), channels, disabledCount, cachedAt: Date.now() });
      state.channels = channels;
    };
    try {
      const opts = signal ? { signal } : {};
      if (String(srcMeta?.type ?? srcMeta?.Type ?? "").toLowerCase() === "xtream") {
        // These lists can be very long: show the first category at once and load the rest in the background
        const catsRes = await apiJson(`${base}/categories`, opts);
        if (seq !== state.sourceSwitchSeq) return;
        const firstCat = catsRes?.categories?.[0];
        const firstCatId = firstCat?.id ?? firstCat?.Id;
        const firstRes = await apiJson(firstCatId ? `${base}/channels?categoryId=${encodeURIComponent(firstCatId)}` : `${base}/channels`, opts);
        if (seq !== state.sourceSwitchSeq) return;
        const channels = readSourceChannels(firstRes, catsRes, sourceId);
        if (!firstCatId) {
          showChannels(channels);
        } else {
          if (channels.length) {
            state.channels = channels;
            renderCategories();
            renderChannels(CHANNELS_PAGE_SIZE);
          }
          void apiJson(`${base}/channels`, { silent: true })
            .then((fullRes) => {
              if (!isCurrent()) return;
              const all = readSourceChannels(fullRes, catsRes, sourceId);
              if (!all.length) return;
              showChannels(all);
              renderCategories();
              renderChannels(CHANNELS_PAGE_SIZE);
            })
            .catch(() => { /* keep first category visible */ });
        }
      } else {
        const [catsRes, chRes] = await Promise.all([
          apiJson(`${base}/categories`, opts),
          apiJson(`${base}/channels`, opts),
        ]);
        if (seq !== state.sourceSwitchSeq) return;
        showChannels(readSourceChannels(chRes, catsRes, sourceId));
      }

      // Movies and Series a little later, so that Live TV is there first
      window.setTimeout(() => {
        if (!isCurrent()) return;
        const cachedTitles = state.sourceCache.get(sourceId) || {};
        for (const [kind, isSupported] of [
          ["vod", srcMeta?.supportsVod ?? srcMeta?.SupportsVod],
          ["series", srcMeta?.supportsSeries ?? srcMeta?.SupportsSeries],
        ]) {
          if (isSupported && !(Number(cachedTitles[SOURCE_TITLES[kind].cachedTotal]) > 0)) prefetchSourceTitles(sourceId, kind, isCurrent);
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
        const keys = SOURCE_TITLES[state.vodLibraryId === "__DIRECT_SERIES__" ? "series" : "vod"];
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
    await loadDirectSourceChannels(state.activeSourceId, seq, undefined, true);
    if (seq !== state.sourceSwitchSeq) return;
    renderCategories();
    renderChannels(CHANNELS_PAGE_SIZE);
  }
