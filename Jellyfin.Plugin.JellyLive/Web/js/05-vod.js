  /* ── VOD (IPTV Movies & Series from Jellyfin) ─────────────────────── */
  function isDirectSourceActive() {
    return Boolean(state.activeSourceId && state.activeSourceId !== "__JELLYFIN__");
  }

  async function loadVodLibraries() {
    const mode = (state.vodLibraryMode || "iptv_only").toLowerCase();
    const directLibs = [];
    if (isDirectSourceActive()) {
      const src = state.sources.find((s) => (s.id ?? s.Id) === state.activeSourceId);
      const cachedSrc = state.sourceCache.get(state.activeSourceId) || {};
      const vodCnt = state.directVodTotal > 0 ? state.directVodTotal : (Number(cachedSrc.vodTotal) || 0);
      const seriesCnt = state.directSeriesTotal > 0 ? state.directSeriesTotal : (Number(cachedSrc.seriesTotal) || 0);
      if (src?.supportsVod ?? src?.SupportsVod) {
        directLibs.push({ Id: "__DIRECT_VOD__", Name: "Movies", CollectionType: "movies", __directKind: "vod", __count: vodCnt > 0 ? vodCnt : null });
      }
      if (src?.supportsSeries ?? src?.SupportsSeries) {
        directLibs.push({ Id: "__DIRECT_SERIES__", Name: "Series", CollectionType: "tvshows", __directKind: "series", __count: seriesCnt > 0 ? seriesCnt : null });
      }
      if (mode === "iptv_only") {
        state.vodLibraries = directLibs;
        if (!directLibs.some((l) => l.Id === state.vodLibraryId)) {
          state.vodLibraryId = directLibs.length ? directLibs[0].Id : null;
        }
        renderVodToolbar();
        return;
      }
    }
    if (state.vodLibraries.length && !isDirectSourceActive()) return;
    const api = getApi();
    const userId = api?.getCurrentUserId?.();
    if (!api || !userId) {
      if (directLibs.length) {
        state.vodLibraries = directLibs;
        if (!directLibs.some((l) => l.Id === state.vodLibraryId)) {
          state.vodLibraryId = directLibs[0].Id;
        }
        renderVodToolbar();
      }
      return;
    }

    const views = await apiJson(`Users/${encodeURIComponent(userId)}/Views`);
    let libs = (views?.Items || []).filter((v) =>
      ["movies", "tvshows"].includes((v.CollectionType || "").toLowerCase())
    );
    if (mode === "iptv_only") {
      libs = libs.filter((v) => /iptv|vod/i.test(v.Name || ""));
    } else if (mode === "custom") {
      const allowed = new Set(
        (state.customVodLibraries || "")
          .split(",")
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean)
      );
      libs = allowed.size ? libs.filter((v) => allowed.has((v.Name || "").trim().toLowerCase())) : [];
    }
    // Prioritize IPTV / VOD libraries first
    libs.sort((a, b) => {
      const aIptv = /iptv|vod/i.test(a.Name || "") ? 0 : 1;
      const bIptv = /iptv|vod/i.test(b.Name || "") ? 0 : 1;
      return aIptv - bIptv || (a.Name || "").localeCompare(b.Name || "");
    });
    // Fetch live item count for each VOD library so every pill shows its count
    await Promise.all(
      libs.map(async (lib) => {
        try {
          const r = await apiJson(
            `Users/${encodeURIComponent(userId)}/Items?ParentId=${encodeURIComponent(lib.Id)}&Recursive=true&IncludeItemTypes=Movie,Series&Limit=0`
          );
          lib.__count = r?.TotalRecordCount ?? 0;
        } catch {
          lib.__count = null;
        }
      })
    );
    const combined = directLibs.length ? [...directLibs, ...libs] : libs;
    state.vodLibraries = combined;
    if (!combined.some((l) => l.Id === state.vodLibraryId)) {
      state.vodLibraryId = combined.length ? combined[0].Id : null;
    }
    renderVodToolbar();
    if (!combined.length) {
      const grid = rootEl?.querySelector("#lf-vod-grid");
      if (grid) {
        grid.innerHTML = `<div class="lf-empty">No matching VOD libraries found. Configure <strong>VOD Tab Libraries</strong> in Dashboard → Plugins → JellyLive (or include all Jellyfin libraries).</div>`;
      }
    }
  }

  function renderVodToolbar() {
    const bar = rootEl?.querySelector("#lf-vod-toolbar");
    if (!bar) return;
    bar.replaceChildren();
    const hasDirectLibs = state.vodLibraries.some((l) => Boolean(l.__directKind));
    const hasNativeLibs = state.vodLibraries.some((l) => !l.__directKind);
    const showOriginChip = hasDirectLibs && hasNativeLibs;
    for (const lib of state.vodLibraries) {
      const isActive = state.vodLibraryId === lib.Id;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `lf-pill${isActive ? " active" : ""}`;
      const isShows = (lib.CollectionType || "").toLowerCase() === "tvshows";
      btn.insertAdjacentHTML("beforeend", isShows ? ICONS.series : ICONS.film);
      const nameSpan = document.createElement("span");
      nameSpan.textContent = lib.Name;
      btn.append(nameSpan);
      if (showOriginChip) {
        const chip = document.createElement("span");
        chip.className = `lf-pill-origin${lib.__directKind ? " is-vod" : " is-jf"}`;
        chip.textContent = lib.__directKind ? "VOD" : "JF";
        btn.append(chip);
      }
      const countVal = lib.__directKind === "vod"
        ? (state.directVodTotal > 0 ? state.directVodTotal : lib.__count)
        : lib.__directKind === "series"
          ? (state.directSeriesTotal > 0 ? state.directSeriesTotal : lib.__count)
          : (typeof lib.__count === "number" ? lib.__count : (isActive ? state.vodTotal : null));
      if (typeof countVal === "number" && countVal > 0) {
        const cnt = document.createElement("span");
        cnt.className = "lf-pill-count";
        cnt.textContent = countVal.toLocaleString();
        btn.append(cnt);
      }
      btn.addEventListener("click", () => {
        const changed = state.vodLibraryId !== lib.Id;
        state.vodLibraryId = lib.Id;
        state.selectedVodId = null;
        rootEl?.querySelector("#lf-vod-stage")?.classList.add("lf-series-mode");
        if (changed) {
          state.vodQueue = { length: 0, index: -1, playAt: null };
          if (typeof window.__lfSyncVodQueue === "function") window.__lfSyncVodQueue();
          const dc = rootEl?.querySelector("#lf-vod-details-card");
          if (dc) {
            dc.classList.remove("lf-ep-sheet-open");
            dc.hidden = true;
          }
          const eb = rootEl?.querySelector("#lf-ep-sheet-backdrop");
          if (eb) eb.hidden = true;
          const et = rootEl?.querySelector("#lf-ep-mobile-trigger");
          if (et) {
            et.hidden = true;
            et.classList.remove("lf-needs-attention");
          }
          void stopVodStream();
        }
        const scroller = rootEl?.querySelector("#lf-view-vod .lf-scroll");
        if (scroller) scroller.scrollTop = 0;
        renderVodToolbar();
        void loadVodItems(true);
      });
      bar.append(btn);
    }
    const liveFavChs = (state.channels || []).filter((c) => Boolean(c.IsFavorite));
    const vodFavs = getVodFavs();
    const totalFavCount = liveFavChs.length + vodFavs.length;
    if (totalFavCount > 0 || state.vodLibraryId === "__VOD_FAV__") {
      const fActive = state.vodLibraryId === "__VOD_FAV__";
      const fBtn = document.createElement("button");
      fBtn.type = "button";
      fBtn.className = `lf-pill${fActive ? " active" : ""}`;
      fBtn.insertAdjacentHTML("beforeend", svgIcon('<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>'));
      const fName = document.createElement("span");
      fName.textContent = "Favorites";
      fBtn.append(fName);
      if (totalFavCount > 0) {
        const fCnt = document.createElement("span");
        fCnt.className = "lf-pill-count";
        fCnt.textContent = String(totalFavCount);
        fBtn.append(fCnt);
      }
      fBtn.addEventListener("click", () => {
        state.vodLibraryId = "__VOD_FAV__";
        state.selectedVodId = null;
        renderVodToolbar();
        void loadVodItems(true);
      });
      bar.append(fBtn);
    }
    const liveRecentIds = getRecents();
    const liveRecentChs = liveRecentIds
      .map((id) => (state.channels || []).find((c) => String(c.Id) === String(id)))
      .filter(Boolean);
    const vodRecents = getVodRecents();
    const totalRecentCount = liveRecentChs.length + vodRecents.length;
    if (totalRecentCount > 0 || state.vodLibraryId === "__VOD_RECENT__") {
      const rActive = state.vodLibraryId === "__VOD_RECENT__";
      const rBtn = document.createElement("button");
      rBtn.type = "button";
      rBtn.className = `lf-pill${rActive ? " active" : ""}`;
      rBtn.insertAdjacentHTML("beforeend", svgIcon('<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>'));
      const rName = document.createElement("span");
      rName.textContent = "Recent";
      rBtn.append(rName);
      if (totalRecentCount > 0) {
        const rCnt = document.createElement("span");
        rCnt.className = "lf-pill-count";
        rCnt.textContent = String(totalRecentCount);
        rBtn.append(rCnt);
      }
      rBtn.addEventListener("click", () => {
        state.vodLibraryId = "__VOD_RECENT__";
        state.selectedVodId = null;
        renderVodToolbar();
        void loadVodItems(true);
      });
      bar.append(rBtn);
      if (rActive && vodRecents.length > 0) {
        const cBtn = document.createElement("button");
        cBtn.type = "button";
        cBtn.className = "lf-pill lf-pill-icon";
        cBtn.title = "Clear History";
        cBtn.setAttribute("aria-label", "Clear History");
        cBtn.innerHTML = svgIcon('<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>');
        cBtn.addEventListener("click", () => clearVodRecents());
        bar.append(cBtn);
      }
    }
    syncVodPaneTitle();
  }

  function syncVodPaneTitle() {
    const titleSpan = rootEl?.querySelector("#lf-vod-pane .lf-pane-title span");
    if (!titleSpan) return;
    let label = "VOD";
    if (state.vodLibraryId === "__VOD_FAV__") label = "Favorites";
    else if (state.vodLibraryId === "__VOD_RECENT__") label = "Recent";
    else if (state.vodLibraryId === "__DIRECT_VOD__") label = "Movies";
    else if (state.vodLibraryId === "__DIRECT_SERIES__") label = "Series";
    else {
      const lib = state.vodLibraries.find((l) => l.Id === state.vodLibraryId);
      if (lib?.Name) label = lib.Name;
    }
    titleSpan.textContent = label;
    const hdrSearch = rootEl?.querySelector("#lf-vod-header-search");
    const hdrSearchBtn = rootEl?.querySelector("#lf-vod-header-search-btn");
    const ph = `Search ${label}…`;
    if (hdrSearch) {
      hdrSearch.placeholder = ph;
      hdrSearch.setAttribute("aria-label", ph);
    }
    if (hdrSearchBtn) {
      hdrSearchBtn.title = ph;
      hdrSearchBtn.setAttribute("aria-label", ph);
    }
  }

  async function loadVodItems(reset = false, pageSize = 60, forceRefresh = false) {
    if (state.vodLoading) return;
    if (state.vodLibraryId === "__VOD_RECENT__" || state.vodLibraryId === "__VOD_FAV__") {
      const q = state.search.trim().toLowerCase();
      const isFavBucket = state.vodLibraryId === "__VOD_FAV__";
      const liveMatches = isFavBucket
        ? (state.channels || []).filter((c) => Boolean(c.IsFavorite))
        : getRecents()
          .map((id) => (state.channels || []).find((c) => String(c.Id) === String(id)))
          .filter(Boolean);
      const liveMapped = liveMatches.map((ch) => ({
        Id: ch.Id,
        Name: ch.Name || "Channel",
        Type: "LiveChannel",
        ProductionYear: ch.__categoryName || ch.CategoryName || "Live TV",
        __isLiveChannel: true,
        __channel: ch,
        __posterUrl: ch.__logoUrl || ch.LogoUrl || "",
      }));
      const vodAll = isFavBucket ? getVodFavs() : getVodRecents();
      const all = [...liveMapped, ...vodAll];
      const filtered = q ? all.filter((i) => (i.Name || "").toLowerCase().includes(q)) : all;
      state.vodItems = filtered;
      state.vodTotal = filtered.length;
      state.vodStartIndex = filtered.length;
      renderVodToolbar();
      renderVodList();
      return;
    }
    await loadVodLibraries();
    if (!state.vodLibraryId) {
      const listEl = rootEl?.querySelector("#lf-vod-list");
      if (listEl) listEl.innerHTML = `<div style="color:var(--lf-muted);padding:0.75rem;">No Movie or Series libraries available for this source.</div>`;
      return;
    }

    if (isDirectSourceActive() && (state.vodLibraryId === "__DIRECT_VOD__" || state.vodLibraryId === "__DIRECT_SERIES__")) {
      const vodSeq = ++state.vodReqSeq;
      const isSeries = state.vodLibraryId === "__DIRECT_SERIES__";
      const label = isSeries ? "Series" : "Movies";
      const listEl = rootEl?.querySelector("#lf-vod-list");
      state.vodLoading = true;
      if (reset && listEl) {
        listEl.innerHTML = `<div style="padding:1.5rem;color:var(--lf-muted);">Loading ${label}…</div>`;
      }
      setActivity("vod-load", `Loading ${label}…`, `Loading ${label} from source…`);
      try {
        const q = state.search.trim().toLowerCase();
        const cacheKey = isSeries ? "directSeriesAllItems" : "directVodAllItems";
        const totalKey = isSeries ? "directSeriesTotal" : "directVodTotal";
        const srcCacheKey = isSeries ? "seriesAllItems" : "vodAllItems";
        const srcTotalKey = isSeries ? "seriesTotal" : "vodTotal";
        const targetSourceId = state.activeSourceId;
        const persistSourceVodCache = () => {
          const prev = state.sourceCache.get(targetSourceId) || {};
          state.sourceCache.set(targetSourceId, {
            ...prev,
            [srcCacheKey]: state[cacheKey],
            [srcTotalKey]: state[totalKey],
          });
        };
        const baseEndpoint = isSeries
          ? `JellyLive/sources/${encodeURIComponent(targetSourceId)}/series/items`
          : `JellyLive/sources/${encodeURIComponent(targetSourceId)}/vod/items`;
        const mapItem = (it) => ({
          Id: it.id ?? it.Id,
          Name: it.name ?? it.Name ?? "Untitled",
          Type: isSeries ? "Series" : "Movie",
          ProductionYear: it.year ?? it.Year ?? "",
          CommunityRating: it.rating ?? it.Rating ?? null,
          Overview: it.plot ?? it.Plot ?? "",
          __sourceId: targetSourceId,
          __posterUrl: it.posterUrl ?? it.PosterUrl ?? "",
          __ext: it.containerExtension ?? it.ContainerExtension ?? "mp4",
          __duration: it.duration ?? it.Duration ?? "",
        });

        const applyFilterAndRender = (totalOverride) => {
          const all = state[cacheKey];
          let filtered = q ? all.filter((i) => (i.Name || "").toLowerCase().includes(q)) : all;
          const minR = Number(state.vodMinRating) || 0;
          if (minR > 0) {
            filtered = filtered.filter((i) => getVodRating(i) >= minR);
          }
          if (state.vodFavOnly) {
            filtered = filtered.filter((i) => isVodFav(i.Id));
          }
          filtered = sortVodItems(filtered, state.vodSort);
          state.vodTotal = (q || minR > 0 || state.vodFavOnly) ? filtered.length : (totalOverride ?? filtered.length);
          const cap = reset ? Math.max(pageSize, state.vodItems.length) : state.vodItems.length + pageSize;
          state.vodItems = filtered.slice(0, Math.max(pageSize, cap));
          state.vodStartIndex = state.vodItems.length;
          renderVodToolbar();
          renderVodList();
        };

        if (forceRefresh || !state[cacheKey].length) {
          const prefetchKey = `${targetSourceId}:${isSeries ? "series" : "vod"}`;
          const inflight = !forceRefresh ? state.vodPrefetchPromises?.get(prefetchKey) : null;
          if (inflight) {
            await inflight;
            if (vodSeq !== state.vodReqSeq || targetSourceId !== state.activeSourceId) return;
          }
        }

        if (forceRefresh || !state[cacheKey].length) {
          const firstRes = await apiJson(`${baseEndpoint}?page=1`);
          if (vodSeq !== state.vodReqSeq || targetSourceId !== state.activeSourceId) return;
          const seen = new Set();
          const firstItems = [];
          for (const raw of firstRes?.items || []) {
            const m = mapItem(raw);
            if (m.Id && !seen.has(m.Id)) { seen.add(m.Id); firstItems.push(m); }
          }
          state[cacheKey] = firstItems;
          const totalItems = firstRes?.totalItems ?? firstItems.length;
          state[totalKey] = totalItems;
          const activeLib = state.vodLibraries.find((l) => l.Id === state.vodLibraryId);
          if (activeLib) activeLib.__count = totalItems;
          persistSourceVodCache();
          applyFilterAndRender(totalItems);
          state.vodLoading = false;
          clearActivity("vod-load");

          // Quietly prefetch page 1 of the sibling VOD tab (Movies <-> Series) so its count is ready immediately
          const siblingLib = state.vodLibraries.find((l) => l.__directKind && l.__directKind !== (isSeries ? "series" : "vod"));
          if (siblingLib) {
            const sibIsSeries = siblingLib.__directKind === "series";
            const sibCacheKey = sibIsSeries ? "directSeriesAllItems" : "directVodAllItems";
            const sibTotalKey = sibIsSeries ? "directSeriesTotal" : "directVodTotal";
            const sibSrcCacheKey = sibIsSeries ? "seriesAllItems" : "vodAllItems";
            const sibSrcTotalKey = sibIsSeries ? "seriesTotal" : "vodTotal";
            const sibPrefetchKey = `${targetSourceId}:${sibIsSeries ? "series" : "vod"}`;
            if (!state[sibCacheKey].length && !(state[sibTotalKey] > 0) && !state.vodPrefetchPromises?.has(sibPrefetchKey)) {
              const sibEndpoint = sibIsSeries
                ? `JellyLive/sources/${encodeURIComponent(targetSourceId)}/series/items?page=1`
                : `JellyLive/sources/${encodeURIComponent(targetSourceId)}/vod/items?page=1`;
              if (!state.vodPrefetchPromises) state.vodPrefetchPromises = new Map();
              const sibPromise = apiJson(sibEndpoint, { silent: true }).then((sibRes) => {
                if (targetSourceId !== state.activeSourceId) return;
                const sibSeen = new Set();
                const sibItems = [];
                for (const raw of sibRes?.items || []) {
                  const m = {
                    Id: raw.id ?? raw.Id,
                    Name: raw.name ?? raw.Name ?? "Untitled",
                    Type: sibIsSeries ? "Series" : "Movie",
                    ProductionYear: raw.year ?? raw.Year ?? "",
                    CommunityRating: raw.rating ?? raw.Rating ?? null,
                    Overview: raw.plot ?? raw.Plot ?? "",
                    __sourceId: targetSourceId,
                    __posterUrl: raw.posterUrl ?? raw.PosterUrl ?? "",
                    __ext: raw.containerExtension ?? raw.ContainerExtension ?? "mp4",
                    __duration: raw.duration ?? raw.Duration ?? "",
                  };
                  if (m.Id && !sibSeen.has(m.Id)) { sibSeen.add(m.Id); sibItems.push(m); }
                }
                const sibTotal = sibRes?.totalItems ?? sibItems.length;
                if (!state[sibCacheKey].length) state[sibCacheKey] = sibItems;
                state[sibTotalKey] = Math.max(sibTotal, state[sibCacheKey].length);
                siblingLib.__count = state[sibTotalKey];
                const prev = state.sourceCache.get(targetSourceId) || {};
                state.sourceCache.set(targetSourceId, {
                  ...prev,
                  [sibSrcCacheKey]: state[sibCacheKey],
                  [sibSrcTotalKey]: state[sibTotalKey],
                });
                renderVodToolbar();
              }).catch(() => { /* silent prefetch */ }).finally(() => {
                state.vodPrefetchPromises?.delete(sibPrefetchKey);
              });
              state.vodPrefetchPromises.set(sibPrefetchKey, sibPromise);
            }
          }
          return;
        }

        if (!reset && !q && state[cacheKey].length < (state[totalKey] || 0)) {
          const seen = new Set(state[cacheKey].map((i) => i.Id));
          const targetCount = state.vodItems.length + pageSize;
          let nextPg = Math.max(2, Math.ceil(state[cacheKey].length / 60) + 1);
          let safety = 0;
          while (state[cacheKey].length < targetCount && state[cacheKey].length < (state[totalKey] || Infinity) && safety < 20) {
            if (vodSeq !== state.vodReqSeq || targetSourceId !== state.activeSourceId) return;
            safety++;
            const nextRes = await apiJson(`${baseEndpoint}?page=${nextPg}`, { silent: true });
            if (vodSeq !== state.vodReqSeq || targetSourceId !== state.activeSourceId) return;
            const added = [];
            for (const raw of nextRes?.items || []) {
              const m = mapItem(raw);
              if (m.Id && !seen.has(m.Id)) { seen.add(m.Id); added.push(m); }
            }
            if (added.length) {
              state[cacheKey] = [...state[cacheKey], ...added];
              if (typeof nextRes?.totalItems === "number") {
                state[totalKey] = Math.max(nextRes.totalItems, state[cacheKey].length);
                const curLib = state.vodLibraries.find((l) => l.__directKind === (isSeries ? "series" : "vod"));
                if (curLib) curLib.__count = state[totalKey];
              }
              persistSourceVodCache();
            }
            if (!nextRes?.hasMore || !(nextRes?.items?.length)) break;
            nextPg++;
          }
        }

        applyFilterAndRender(state[totalKey] || state[cacheKey].length);
      } catch {
        if (vodSeq !== state.vodReqSeq) return;
        state.vodItems = [];
        state.vodTotal = 0;
        renderVodList();
      } finally {
        if (vodSeq === state.vodReqSeq) {
          state.vodLoading = false;
          clearActivity("vod-load");
        }
      }
      return;
    }

    if (reset) {
      state.vodStartIndex = 0;
      state.vodItems = [];
    }

    const listEl = rootEl?.querySelector("#lf-vod-list");
    state.vodLoading = true;
    if (reset && listEl) {
      listEl.innerHTML = `<div style="padding:1.5rem;color:var(--lf-muted);">Loading VOD titles…</div>`;
    }
    setActivity("vod-load", "Loading VOD…", "Loading Movies & Series…");
    try {
      const api = getApi();
      const userId = api?.getCurrentUserId?.();
      const q = state.search.trim();
      const params = new URLSearchParams({
        ParentId: state.vodLibraryId,
        Recursive: "true",
        IncludeItemTypes: "Movie,Series",
        SortBy: q ? "SortName" : "DateCreated,SortName",
        SortOrder: q ? "Ascending" : "Descending",
        StartIndex: String(state.vodStartIndex),
        Limit: String(pageSize),
        Fields: "Overview,ProductionYear,CommunityRating",
      });
      if (q) params.set("SearchTerm", q);

      const res = await apiJson(`Users/${encodeURIComponent(userId)}/Items?${params.toString()}`);
      const items = res?.Items || [];
      state.vodTotal = res?.TotalRecordCount ?? items.length;
      state.vodItems = reset ? items : [...state.vodItems, ...items];
      state.vodStartIndex = state.vodItems.length;
      renderVodToolbar();
      renderVodList();
    } finally {
      state.vodLoading = false;
      clearActivity("vod-load");
    }
  }

  async function loadAllVodItems() {
    if (state.vodLoading) return;
    const moreBtn = rootEl?.querySelector("#lf-vod-more");
    const allBtn = rootEl?.querySelector("#lf-vod-all");
    const targetLibId = state.vodLibraryId;
    const targetSearch = state.search.trim();
    if (moreBtn) moreBtn.disabled = true;
    if (allBtn) allBtn.disabled = true;
    let completed = false;

    try {
      while (
        state.vodItems.length < state.vodTotal &&
        state.vodLibraryId === targetLibId &&
        state.search.trim() === targetSearch
      ) {
        const label = `VOD ${state.vodItems.length}/${state.vodTotal}`;
        setActivity("vod-load-all", label, `Loading VOD titles (${state.vodItems.length} / ${state.vodTotal})…`);
        if (allBtn) {
          allBtn.textContent = `Loading (${state.vodItems.length} / ${state.vodTotal})…`;
        }
        const before = state.vodItems.length;
        await loadVodItems(false, 200);
        if (state.vodItems.length <= before) break;
      }
      completed = state.vodItems.length >= state.vodTotal;
    } finally {
      if (moreBtn) moreBtn.disabled = false;
      if (allBtn) allBtn.disabled = false;
      renderVodList();
      clearActivity("vod-load-all", completed ? `VOD loaded (${state.vodItems.length})` : "", "ok", 3000);
    }
  }

  function parseDurationSeconds(raw) {
    if (raw == null || raw === "") return 0;
    const s = String(raw).trim();
    if (!s) return 0;
    if (s.includes(":")) {
      const parts = s.split(":").map((p) => Number(p));
      if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
      if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
      if (parts.length === 2) return parts[0] * 60 + parts[1];
      return 0;
    }
    const n = Number(s);
    if (!Number.isFinite(n) || n <= 0) return 0;
    // Stalker/Xtream "time" values are typically minutes (e.g. "95" or "42")
    return n < 600 ? Math.round(n * 60) : Math.round(n);
  }

  function pollStreamDuration(sourceId, kind, itemId, videoEl, expectedSrc) {
    if (!sourceId || !itemId || Number(videoEl.dataset.lfKnownDuration) > 0) return;
    const delays = [1200, 3000, 6000];
    delays.forEach((ms) => {
      window.setTimeout(() => {
        if (videoEl.src !== expectedSrc && !videoEl.src.startsWith(expectedSrc)) return;
        if (Number(videoEl.dataset.lfKnownDuration) > 0) return;
        void apiJson(
          `JellyLive/stream/${encodeURIComponent(sourceId)}/${encodeURIComponent(kind)}/${encodeURIComponent(itemId)}/duration`,
          { silent: true }
        ).then((res) => {
          const d = Number(res?.duration ?? res?.Duration);
          if (Number.isFinite(d) && d > 0 && (videoEl.src === expectedSrc || videoEl.src.startsWith(expectedSrc))) {
            videoEl.dataset.lfKnownDuration = String(d);
            delete videoEl.dataset.lfUnknownDuration;
          }
        }).catch(() => {});
      }, ms);
    });
  }

  function setVodStatus(text) {
    const el = rootEl?.querySelector("#lf-vod-status");
    if (!el) return;
    el.classList.remove("is-diag");
    if (!text) {
      el.hidden = true;
      el.replaceChildren();
      return;
    }
    el.hidden = false;
    el.textContent = text;
  }

  async function diagnoseVodError(sourceId, kind, itemId, ext, label, videoEl, expectedSrc, onRetry) {
    if (!sourceId || !itemId || videoEl.src !== expectedSrc) return;
    const fallbackMsg = "The browser could not play this stream.";
    setVodStatus(`${fallbackMsg} Checking why…`);
    try {
      const q = ext ? `?ext=${encodeURIComponent(ext)}` : "";
      const d = await apiJson(
        `JellyLive/stream/${encodeURIComponent(sourceId)}/${encodeURIComponent(kind)}/${encodeURIComponent(itemId)}/diagnose${q}`,
        { silent: true }
      );
      if (videoEl.src !== expectedSrc) return;
      const diagKind = d?.errorKind ?? d?.ErrorKind ?? "";
      const diagMime = String(d?.contentType ?? d?.ContentType ?? "").toLowerCase();
      const diagFmt = String(d?.detectedFormat ?? d?.DetectedFormat ?? "").toLowerCase();
      const isAlreadyRemuxed = expectedSrc.includes("audio=aac");
      const isAlreadyHlsRemux = expectedSrc.includes("/hls/live.m3u8");
      if (!isAlreadyRemuxed && !isAlreadyHlsRemux && diagKind === "ok" && (diagFmt === "mkv" || diagMime.includes("matroska") || diagMime.includes("x-msvideo"))) {
        const sep = expectedSrc.includes("?") ? "&" : "?";
        const remuxUrl = `${expectedSrc}${sep}audio=aac`;
        videoEl.dataset.lfAacBaseUrl = remuxUrl;
        videoEl.dataset.lfSeekOffset = "0";
        if (!Number(videoEl.dataset.lfKnownDuration)) videoEl.dataset.lfUnknownDuration = "1";
        videoEl.src = remuxUrl;
        videoEl.addEventListener("error", () => {
          void diagnoseVodError(sourceId, kind, itemId, ext, label, videoEl, remuxUrl, onRetry);
        }, { once: true });
        videoEl.play().catch(() => {});
        setVodStatus("");
        setActivity("audio-fix", "Remuxing MKV → MP4", "Browser cannot play MKV directly — remuxing to MP4/AAC.");
        window.setTimeout(() => clearActivity("audio-fix", "Remuxing MKV → MP4", "ok", 2500), 1500);
        return;
      }
      if (isAlreadyRemuxed && !isAlreadyHlsRemux && diagKind === "ok" && videoEl.canPlayType?.("application/vnd.apple.mpegurl")) {
        const api = getApi();
        const token = api?.accessToken?.() || "";
        const hlsUrl = api.getUrl(
          `JellyLive/stream/${encodeURIComponent(sourceId)}/${encodeURIComponent(kind)}/${encodeURIComponent(itemId)}/hls/live.m3u8`,
          ext ? { ApiKey: token, ext } : { ApiKey: token }
        );
        videoEl.src = hlsUrl;
        videoEl.load();
        videoEl.addEventListener("error", () => {
          void diagnoseVodError(sourceId, kind, itemId, ext, label, videoEl, hlsUrl, onRetry);
        }, { once: true });
        videoEl.play().catch(() => {});
        setVodStatus("Converting to HLS for iOS…");
        videoEl.addEventListener("playing", () => setVodStatus(""), { once: true });
        return;
      }
      showPlayerDiagnosticCard({ Name: label }, d, fallbackMsg, "Direct VOD", {
        targetSel: "#lf-vod-status",
        onRetry,
      });
      return;
    } catch { /* fall back to card with generic details */ }
    if (videoEl.src === expectedSrc) {
      showPlayerDiagnosticCard({ Name: label }, null, fallbackMsg, "Direct VOD", {
        targetSel: "#lf-vod-status",
        onRetry,
      });
    }
  }

  function updateActiveVodHighlight(vodId) {
    const listEl = rootEl?.querySelector("#lf-vod-list");
    if (!listEl) return;
    for (const card of listEl.querySelectorAll(".lf-vod-card")) {
      card.classList.toggle("active", card.dataset.vodId === vodId);
    }
  }

  function extractVodReleaseText(item) {
    const explicit = item?.ProductionYear ? String(item.ProductionYear).trim() : "";
    if (explicit) {
      const em = explicit.match(/((?:19|20)\d{2})/);
      return em ? em[1] : explicit;
    }
    const raw = item?.Name ? String(item.Name).trim() : "";
    if (!raw) return "";
    const bracketed = [...raw.matchAll(/[\(\[]\s*((?:19|20)\d{2})\s*[\)\]]/g)];
    if (bracketed.length) return bracketed[bracketed.length - 1][1];
    const matches = [...raw.matchAll(/\b((?:19|20)\d{2})\b/g)];
    if (!matches.length) return "";
    const last = matches[matches.length - 1];
    const without = (raw.slice(0, last.index) + raw.slice(last.index + last[0].length)).replace(/[\s\-|:_/,]+/g, "");
    return without ? last[1] : "";
  }

  function getVodRating(item) {
    const raw = item?.CommunityRating ?? item?.__tmdb?.rating ?? item?.__tmdb?.Rating;
    if (raw == null || raw === "") return 0;
    const n = Number(String(raw).trim().replace(",", "."));
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  function getVodYear(item) {
    const candidates = [
      item?.ProductionYear,
      item?.__tmdb?.year,
      item?.__tmdb?.Year,
      item?.__tmdb?.releaseDate,
      item?.__tmdb?.ReleaseDate,
    ];
    for (const c of candidates) {
      if (c == null || c === "") continue;
      const n = Number(c);
      if (Number.isFinite(n) && n >= 1900 && n <= 2100) return Math.floor(n);
      const m = String(c).match(/((?:19|20)\d{2})/);
      if (m) return Number(m[1]);
    }
    const text = extractVodReleaseText(item);
    const m = text ? [...text.matchAll(/\b((?:19|20)\d{2})\b/g)].pop() : null;
    if (m) return Number(m[1]);
    const rawName = String(item?.Name || "");
    const nm = [...rawName.matchAll(/\b((?:19|20)\d{2})\b/g)].pop();
    return nm ? Number(nm[1]) : 0;
  }

  function sortVodItems(items, sortMode) {
    if (!sortMode || sortMode === "default") return items;
    const cmpName = (a, b) => String(a.Name || "").localeCompare(String(b.Name || ""), undefined, { sensitivity: "base" });
    if (sortMode === "name-asc") return [...items].sort(cmpName);
    if (sortMode === "name-desc") return [...items].sort((a, b) => cmpName(b, a));
    if (sortMode === "rating-desc" || sortMode === "rating-asc") {
      const desc = sortMode === "rating-desc";
      return [...items].sort((a, b) => {
        const ra = getVodRating(a);
        const rb = getVodRating(b);
        if (ra > 0 && rb > 0) return ra !== rb ? (desc ? rb - ra : ra - rb) : cmpName(a, b);
        if (ra > 0) return -1;
        if (rb > 0) return 1;
        return cmpName(a, b);
      });
    }
    if (sortMode === "year-desc" || sortMode === "year-asc") {
      const desc = sortMode === "year-desc";
      return [...items].sort((a, b) => {
        const ya = getVodYear(a);
        const yb = getVodYear(b);
        if (ya > 0 && yb > 0) return ya !== yb ? (desc ? yb - ya : ya - yb) : cmpName(a, b);
        if (ya > 0) return -1;
        if (yb > 0) return 1;
        return cmpName(a, b);
      });
    }
    return items;
  }

  function renderVodList() {
    const listEl = rootEl?.querySelector("#lf-vod-list");
    const countEl = rootEl?.querySelector("#lf-vod-count");
    const moreBtn = rootEl?.querySelector("#lf-vod-more");
    const allBtn = rootEl?.querySelector("#lf-vod-all");
    if (!listEl) return;
    if (countEl) {
      const n = Number(state.vodTotal || 0);
      countEl.textContent = `${n.toLocaleString()} title${n === 1 ? "" : "s"}`;
    }
    const vodScroller = listEl.closest(".lf-scroll");
    const prevVodScrollTop = vodScroller ? vodScroller.scrollTop : 0;
    listEl.replaceChildren();

    if (!state.vodItems.length) {
      listEl.innerHTML = `<div style="padding:1.25rem 0.625rem;color:var(--lf-muted);font-size:0.84rem;">No VOD titles found.</div>`;
      if (moreBtn) moreBtn.hidden = true;
      if (allBtn) allBtn.hidden = true;
      return;
    }

    const api = getApi();
    const frag = document.createDocumentFragment();
    let sortedVod = state.vodItems;
    const minR = Number(state.vodMinRating) || 0;
    if (minR > 0 && state.vodLibraryId !== "__VOD_RECENT__") {
      sortedVod = sortedVod.filter((item) => getVodRating(item) >= minR);
    }
    if (state.vodFavOnly && state.vodLibraryId !== "__VOD_RECENT__" && state.vodLibraryId !== "__VOD_FAV__") {
      sortedVod = sortedVod.filter((item) => isVodFav(item.Id));
    }
    if (state.vodLibraryId !== "__VOD_RECENT__") {
      sortedVod = sortVodItems(sortedVod, state.vodSort);
    }
    if (!sortedVod.length) {
      listEl.innerHTML = `<div style="padding:1.25rem 0.625rem;color:var(--lf-muted);font-size:0.84rem;">No VOD titles match this filter.</div>`;
      if (moreBtn) moreBtn.hidden = true;
      if (allBtn) allBtn.hidden = true;
      return;
    }
    const isGroupedBucket = state.vodLibraryId === "__VOD_RECENT__" || state.vodLibraryId === "__VOD_FAV__";
    const appendGroupHeader = (iconHtml, label, count) => {
      const hdr = document.createElement("div");
      hdr.className = "lf-vod-group-hdr";
      hdr.style.cssText = "grid-column:1 / -1;display:flex;align-items:center;justify-content:center;gap:8px;padding:3px 4px;margin-top:0;font-size:0.72rem;font-weight:700;letter-spacing:0.06em;color:var(--lf-accent);text-transform:uppercase;";
      hdr.innerHTML = `<span style="width:48px;height:1px;background:var(--lf-border);"></span><span style="display:inline-flex;align-items:center;gap:6px;white-space:nowrap;">${iconHtml}<span>${label}</span><span class="lf-pill-count">${count.toLocaleString()}</span></span><span style="width:48px;height:1px;background:var(--lf-border);"></span>`;
      frag.append(hdr);
    };
    const renderCards = (itemsSubset) => {
      for (const item of itemsSubset) {
        const card = document.createElement("button");
        card.type = "button";
        card.className = `lf-vod-card${state.selectedVodId === item.Id ? " active" : ""}`;
        card.dataset.vodId = item.Id;

        if (item.__posterUrl) {
          const img = document.createElement("img");
          img.className = "lf-vod-poster";
          img.loading = "lazy";
          img.alt = "";
          img.src = item.__posterUrl;
          card.append(img);
        } else if (item.ImageTags?.Primary && api) {
          const img = document.createElement("img");
          img.className = "lf-vod-poster";
          img.loading = "lazy";
          img.alt = "";
          img.src = api.getUrl(`Items/${item.Id}/Images/Primary`, { maxWidth: 260, tag: item.ImageTags.Primary });
          card.append(img);
        } else {
          const empty = document.createElement("span");
          empty.className = "lf-vod-poster-empty";
          empty.textContent = item.Name || (item.__isLiveChannel ? "Live TV" : item.Type === "Series" ? "Series" : "VOD");
          card.append(empty);
        }

        const ratingNum = getVodRating(item);
        const hasRating = ratingNum > 0;
        if (hasRating) {
          const badge = document.createElement("span");
          badge.className = "lf-vod-rating";
          badge.innerHTML = `${ICONS.starFilled}<span>${ratingNum.toFixed(1)}</span>`;
          badge.setAttribute("aria-label", `Rating ${ratingNum.toFixed(1)}`);
          card.append(badge);
        }

        const meta = document.createElement("div");
        meta.className = "lf-vod-meta";
        const title = document.createElement("div");
        title.className = "lf-vod-title";
        title.textContent = item.Name || "Untitled";
        const sub = document.createElement("div");
        sub.className = "lf-vod-sub";
        const releaseText = item.__isLiveChannel ? (item.ProductionYear || "Live TV") : extractVodReleaseText(item);
        sub.textContent = releaseText;

        const actWrap = document.createElement("div");
        actWrap.className = "lf-ch-actions";

        if (!item.__isLiveChannel) {
          const favBtn = document.createElement("button");
          favBtn.type = "button";
          const favActive = isVodFav(item.Id);
          favBtn.className = `lf-fav-btn${favActive ? " is-fav" : ""}`;
          favBtn.title = favActive ? "Remove from Favorites" : "Add to Favorites";
          favBtn.setAttribute("aria-label", favBtn.title);
          favBtn.innerHTML = favActive ? ICONS.starFilled : ICONS.star;
          favBtn.addEventListener("click", (ev) => {
            ev.stopPropagation();
            const nowFav = toggleVodFav(item);
            favBtn.classList.toggle("is-fav", nowFav);
            favBtn.innerHTML = nowFav ? ICONS.starFilled : ICONS.star;
            favBtn.title = nowFav ? "Remove from Favorites" : "Add to Favorites";
            favBtn.setAttribute("aria-label", favBtn.title);
          });
          actWrap.append(favBtn);

          if (state.vodLibraryId === "__VOD_RECENT__") {
            const rmBtn = document.createElement("button");
            rmBtn.type = "button";
            rmBtn.className = "lf-rm-btn";
            rmBtn.title = "Remove from Recently Watched";
            rmBtn.setAttribute("aria-label", `Remove ${item.Name || "item"} from Recently Watched`);
            rmBtn.textContent = "×";
            rmBtn.addEventListener("click", (ev) => {
              ev.stopPropagation();
              removeVodRecent(item.Id, card);
            });
            actWrap.append(rmBtn);
          }
        }

        const footer = document.createElement("div");
        footer.className = "lf-vod-footer";
        footer.append(sub, actWrap);
        meta.append(title, footer);
        card.append(meta);
        card.addEventListener("click", () => {
          if (item.__isLiveChannel && item.__channel) {
            switchTab(TAB_LIVE);
            void playChannel(item.__channel);
          } else {
            void selectVodItem(item);
          }
        });
        frag.append(card);
      }
    };
    if (isGroupedBucket) {
      const liveItems = sortedVod.filter((i) => i.__isLiveChannel);
      const movieItems = sortedVod.filter((i) => !i.__isLiveChannel && i.Type !== "Series");
      const seriesItems = sortedVod.filter((i) => !i.__isLiveChannel && i.Type === "Series");
      if (liveItems.length) { appendGroupHeader(ICONS.tv || "", "Live TV", liveItems.length); renderCards(liveItems); }
      if (movieItems.length) { appendGroupHeader(ICONS.film || "", "Movies", movieItems.length); renderCards(movieItems); }
      if (seriesItems.length) { appendGroupHeader(ICONS.series || "", "Series", seriesItems.length); renderCards(seriesItems); }
    } else {
      renderCards(sortedVod);
    }
    listEl.append(frag);
    if (vodScroller && prevVodScrollTop > 0) vodScroller.scrollTop = prevVodScrollTop;

    const isLocalBucket = state.vodLibraryId === "__VOD_RECENT__" || state.vodLibraryId === "__VOD_FAV__";
    const hasMore = !isLocalBucket && state.vodItems.length < state.vodTotal;
    if (moreBtn) {
      moreBtn.hidden = !hasMore;
      const remaining = Math.max(0, state.vodTotal - state.vodItems.length);
      moreBtn.textContent = `Show more (${remaining.toLocaleString()} remaining)`;
    }
    if (allBtn) {
      allBtn.hidden = !hasMore;
      if (!allBtn.disabled) {
        allBtn.textContent = `Show all (${state.vodTotal.toLocaleString()})`;
      }
    }
  }

  function closeDetailsModal() {
    if (detailsModalEl) detailsModalEl.hidden = true;
  }

  async function openDetailsModal(item) {
    if (!detailsModalEl || !item) return;
    detailsModalEl.hidden = false;
    const heroEl = detailsModalEl.querySelector("#lf-dm-hero");
    const bodyEl = detailsModalEl.querySelector("#lf-dm-body");
    heroEl.style.backgroundImage = "";
    bodyEl.innerHTML = `<div style="color:var(--lf-muted);">Loading details…</div>`;

    try {
      const api = getApi();
      const userId = api?.getCurrentUserId?.();
      const full = await apiJson(`Users/${encodeURIComponent(userId)}/Items/${encodeURIComponent(item.Id)}`);
      const posterUrl = full.ImageTags?.Primary
        ? api.getUrl(`Items/${full.Id}/Images/Primary`, { maxWidth: 300, tag: full.ImageTags.Primary })
        : "";
      const backdropTag = full.BackdropImageTags?.[0];
      if (backdropTag) {
        const bgUrl = api.getUrl(`Items/${full.Id}/Images/Backdrop/0`, { maxWidth: 1000, tag: backdropTag });
        heroEl.style.backgroundImage = `url("${bgUrl}")`;
      }

      const runtimeMin = full.RunTimeTicks ? Math.round(full.RunTimeTicks / 600000000) : 0;
      const chips = [];
      if (full.ProductionYear) chips.push(String(full.ProductionYear));
      if (full.OfficialRating) chips.push(full.OfficialRating);
      if (runtimeMin > 0) chips.push(`${runtimeMin} min`);
      if (full.CommunityRating) chips.push({ icon: ICONS.starFilled, text: Number(full.CommunityRating).toFixed(1) });
      if (full.CriticRating) chips.push(`🍅 ${full.CriticRating}%`);
      for (const g of (full.Genres || []).slice(0, 5)) chips.push(g);

      heroEl.querySelector("#lf-dm-poster").src = posterUrl;
      heroEl.querySelector("#lf-dm-poster").hidden = !posterUrl;
      heroEl.querySelector("#lf-dm-title").textContent = full.Name || item.Name || "Details";
      const chipWrap = heroEl.querySelector("#lf-dm-chips");
      chipWrap.replaceChildren();
      for (const c of chips) {
        const sp = document.createElement("span");
        sp.className = "lf-detail-chip";
        if (c && typeof c === "object" && c.icon) {
          sp.insertAdjacentHTML("beforeend", c.icon);
          const lbl = document.createElement("span");
          lbl.textContent = c.text;
          sp.append(lbl);
        } else {
          sp.textContent = c;
        }
        chipWrap.append(sp);
      }

      bodyEl.replaceChildren();
      if (full.Taglines?.[0]) {
        const tl = document.createElement("div");
        tl.style.fontStyle = "italic";
        tl.style.color = "var(--lf-accent)";
        tl.textContent = full.Taglines[0];
        bodyEl.append(tl);
      }

      const ov = document.createElement("div");
      ov.textContent = full.Overview || "No synopsis available.";
      bodyEl.append(ov);

      const people = (full.People || []).filter((p) => p.Name).slice(0, 14);
      if (people.length) {
        const castLabel = document.createElement("div");
        castLabel.className = "lf-epg-title";
        castLabel.textContent = "Cast & Crew";
        const castGrid = document.createElement("div");
        castGrid.className = "lf-cast-grid";
        for (const p of people) {
          const chip = document.createElement("span");
          chip.className = "lf-cast-chip";
          chip.textContent = p.Role ? `${p.Name} (${p.Role})` : `${p.Name}${p.Type === "Director" ? " · Director" : ""}`;
          castGrid.append(chip);
        }
        bodyEl.append(castLabel, castGrid);
      }

      const studios = (full.Studios || []).map((s) => s.Name).filter(Boolean);
      if (studios.length) {
        const stEl = document.createElement("div");
        stEl.style.color = "var(--lf-muted)";
        stEl.style.fontSize = "0.78rem";
        stEl.textContent = `Studio: ${studios.join(", ")}`;
        bodyEl.append(stEl);
      }
    } catch (err) {
      bodyEl.textContent = `Could not load details: ${err?.message || "error"}`;
    }
  }

  function openDirectDetailsModal(item, tmdb) {
    if (!detailsModalEl || !item) return;
    detailsModalEl.hidden = false;
    const heroEl = detailsModalEl.querySelector("#lf-dm-hero");
    const bodyEl = detailsModalEl.querySelector("#lf-dm-body");
    const posterEl = heroEl.querySelector("#lf-dm-poster");
    const titleEl = heroEl.querySelector("#lf-dm-title");
    const chipWrap = heroEl.querySelector("#lf-dm-chips");

    const backdrop = tmdb?.backdropUrl ?? tmdb?.BackdropUrl ?? "";
    const poster = tmdb?.posterUrl ?? tmdb?.PosterUrl ?? item.__posterUrl ?? "";
    const release = tmdb?.releaseDate ?? tmdb?.ReleaseDate ?? item.ProductionYear ?? "";
    const rating = tmdb?.rating ?? tmdb?.Rating ?? item.CommunityRating ?? null;
    const overview = tmdb?.overview ?? tmdb?.Overview ?? item.Overview ?? "";
    const displayTitle = tmdb?.title ?? tmdb?.Title ?? item.Name ?? "Details";

    heroEl.style.backgroundImage = backdrop ? `url("${backdrop}")` : "";
    posterEl.src = poster || "";
    posterEl.hidden = !poster;
    titleEl.textContent = displayTitle;

    chipWrap.replaceChildren();
    const chips = [];
    if (release) chips.push(String(release));
    chips.push(item.Type === "Series" ? "Series" : "Movie");
    if (rating) chips.push({ icon: ICONS.starFilled, text: Number(rating).toFixed(1) });
    if (tmdb) chips.push("TMDB");
    for (const c of chips) {
      const sp = document.createElement("span");
      sp.className = "lf-detail-chip";
      if (c && typeof c === "object" && c.icon) {
        sp.insertAdjacentHTML("beforeend", c.icon);
        const lbl = document.createElement("span");
        lbl.textContent = c.text;
        sp.append(lbl);
      } else {
        sp.textContent = c;
      }
      chipWrap.append(sp);
    }

    bodyEl.replaceChildren();
    const ov = document.createElement("div");
    ov.style.cssText = "line-height:1.55;font-size:0.9rem;color:var(--lf-text);";
    if (overview) {
      ov.textContent = overview;
      bodyEl.append(ov);
    } else if (!tmdb && item.__sourceId) {
      ov.style.color = "var(--lf-muted)";
      ov.textContent = "Loading metadata from TMDB...";
      bodyEl.append(ov);
      void apiJson(
        `JellyLive/tmdb/lookup?title=${encodeURIComponent(item.Name || "")}&kind=${item.Type === "Series" ? "series" : "movie"}&year=${encodeURIComponent(item.ProductionYear || "")}`,
        { silent: true }
      ).then((res) => {
        if (detailsModalEl.hidden) return;
        if (res?.found && res.metadata) {
          item.__tmdb = res.metadata;
          openDirectDetailsModal(item, res.metadata);
        } else {
          ov.textContent = "No overview found on TMDB for this title.";
        }
      }).catch(() => {
        if (!detailsModalEl.hidden) ov.textContent = "Could not fetch TMDB metadata.";
      });
    } else {
      ov.textContent = "No overview available for this title.";
      bodyEl.append(ov);
    }
  }

  async function selectVodItem(item) {
    if (!item) return;
    state.vodQueue = { length: 0, index: -1, playAt: null };
    if (typeof window.__lfSyncVodQueue === "function") window.__lfSyncVodQueue();
    state.selectedVodId = item.Id;
    pushVodRecent(item);
    updateActiveVodHighlight(item.Id);
    await stopActiveStream();
    await stopVodStream();

    const titleEl = rootEl.querySelector("#lf-vod-now-title");
    const subEl = rootEl.querySelector("#lf-vod-now-sub");
    const detailsCard = rootEl.querySelector("#lf-vod-details-card");
    const detailsTitle = rootEl.querySelector("#lf-vod-details-title");
    const detailsBody = rootEl.querySelector("#lf-vod-details-body");
    const epTrigger = rootEl.querySelector("#lf-ep-mobile-trigger");
    const epTriggerLabel = rootEl.querySelector("#lf-ep-mobile-label");
    const epCloseBtn = rootEl.querySelector("#lf-ep-sheet-close");
    const epBackdrop = rootEl.querySelector("#lf-ep-sheet-backdrop");
    const closeEpSheet = () => {
      detailsCard?.classList.remove("lf-ep-sheet-open");
      if (epBackdrop) epBackdrop.hidden = true;
    };
    const openEpSheet = () => {
      if (!detailsCard?.classList.contains("lf-ep-sheet-mode")) return;
      epTrigger?.classList.remove("lf-needs-attention");
      detailsCard.classList.add("lf-ep-sheet-open");
      if (epBackdrop) epBackdrop.hidden = false;
    };
    if (detailsCard && !detailsCard.dataset.lfSheetBound) {
      detailsCard.dataset.lfSheetBound = "1";
      epTrigger?.addEventListener("click", (ev) => { ev.stopPropagation(); openEpSheet(); });
      epCloseBtn?.addEventListener("click", (ev) => { ev.stopPropagation(); closeEpSheet(); });
      epBackdrop?.addEventListener("click", () => closeEpSheet());
      document.addEventListener("keydown", (ev) => {
        if (ev.key === "Escape" && detailsCard.classList.contains("lf-ep-sheet-open")) closeEpSheet();
      });
    }
    const isSeriesItem = item.Type === "Series";
    detailsCard.classList.toggle("lf-ep-sheet-mode", isSeriesItem);
    rootEl?.querySelector("#lf-vod-stage")?.classList.add("lf-series-mode");
    closeEpSheet();
    if (epTrigger) {
      epTrigger.hidden = !isSeriesItem;
      epTrigger.classList.toggle("lf-needs-attention", isSeriesItem);
    }
    if (epTriggerLabel) epTriggerLabel.textContent = "Episodes";
    const openJfBtn = rootEl.querySelector("#lf-vod-btn-jf");

    titleEl.textContent = `${item.Name}${item.ProductionYear ? ` (${item.ProductionYear})` : ""}`;
    subEl.textContent = [
      item.Type === "Series" ? "Series" : "Movie",
      item.CommunityRating ? `★ ${Number(item.CommunityRating).toFixed(1)}` : "",
    ].filter(Boolean).join(" · ");

    openJfBtn.onclick = () => void openDetailsModal(item);
    openJfBtn.hidden = false;

    detailsBody.replaceChildren();
    if (item.Overview) {
      const ov = document.createElement("div");
      ov.className = "lf-vod-ov-block";
      ov.style.color = "var(--lf-muted)";
      ov.style.fontSize = "0.82rem";
      ov.style.lineHeight = "1.45";
      ov.textContent = item.Overview;
      detailsBody.append(ov);
    }

    const videoEl = rootEl.querySelector("#lf-vod-video");
    if (item.__sourceId) {
      openJfBtn.hidden = false;
      openJfBtn.onclick = () => openDirectDetailsModal(item, item.__tmdb || null);
      // Optional silent TMDB enrichment (no-op if disabled in Admin Settings)
      void apiJson(
        `JellyLive/tmdb/lookup?title=${encodeURIComponent(item.Name || "")}&kind=${item.Type === "Series" ? "series" : "movie"}&year=${encodeURIComponent(item.ProductionYear || "")}`,
        { silent: true }
      ).then((res) => {
        if (!res?.found || !res.metadata || state.selectedVodId !== item.Id) return;
        const m = res.metadata;
        item.__tmdb = m;
        const rating = m.rating ?? m.Rating;
        const overview = m.overview ?? m.Overview;
        const release = m.releaseDate ?? m.ReleaseDate;
        const poster = m.posterUrl ?? m.PosterUrl;
        const yearTxt = release ? String(release).slice(0, 4) : (item.ProductionYear || "");
        if (poster && !item.__posterUrl) {
          item.__posterUrl = poster;
          const cardImg = rootEl.querySelector(`.lf-vod-card[data-vod-id="${CSS.escape(String(item.Id))}"] .lf-vod-poster-empty`);
          if (cardImg) {
            const img = document.createElement("img");
            img.className = "lf-vod-poster";
            img.alt = "";
            img.src = poster;
            cardImg.replaceWith(img);
          }
        }
        if (yearTxt || rating) {
          subEl.textContent = [
            item.Type === "Series" ? "Series" : "Movie",
            yearTxt,
            rating ? `★ ${Number(rating).toFixed(1)}` : "",
          ].filter(Boolean).join(" · ");
        }
        const tmdbRatingNum = Number(rating);
        if (Number.isFinite(tmdbRatingNum) && tmdbRatingNum > 0) {
          const cardEl = rootEl.querySelector(`.lf-vod-card[data-vod-id="${CSS.escape(String(item.Id))}"]`);
          if (cardEl && !cardEl.querySelector(".lf-vod-rating")) {
            const badge = document.createElement("span");
            badge.className = "lf-vod-rating";
            badge.innerHTML = `${ICONS.starFilled}<span>${tmdbRatingNum.toFixed(1)}</span>`;
            badge.setAttribute("aria-label", `Rating ${tmdbRatingNum.toFixed(1)}`);
            cardEl.append(badge);
          }
        }
        if (overview && !item.Overview) {
          const ov = document.createElement("div");
          ov.style.color = "var(--lf-muted)";
          ov.style.fontSize = "0.82rem";
          ov.style.lineHeight = "1.45";
          ov.textContent = overview;
          detailsBody.prepend(ov);
          detailsCard.hidden = false;
        }
      }).catch(() => {});
      const api = getApi();
      const token = api?.accessToken?.() || "";
      if (item.Type === "Movie") {
        detailsTitle.textContent = "Overview";
        detailsCard.hidden = !item.Overview;
        setVodStatus(`Loading ${item.Name}…`);
        const url = api.getUrl(
          `JellyLive/stream/${encodeURIComponent(item.__sourceId)}/vod/${encodeURIComponent(item.Id)}`,
          { ApiKey: token, ext: item.__ext || "mp4" }
        );
        const clearAacMeta = () => {
          delete videoEl.dataset.lfKnownDuration;
          delete videoEl.dataset.lfUnknownDuration;
          delete videoEl.dataset.lfSeekOffset;
          delete videoEl.dataset.lfAacBaseUrl;
        };
        clearAacMeta();
        const movieDurSec = item.RunTimeTicks > 0
          ? Math.round(item.RunTimeTicks / 10000000)
          : parseDurationSeconds(item.Duration ?? item.__duration ?? item.__time);
        if (movieDurSec > 0) videoEl.dataset.lfKnownDuration = String(movieDurSec);
        videoEl.src = url;
        if (!(movieDurSec > 0)) pollStreamDuration(item.__sourceId, "vod", item.Id, videoEl, url);
        videoEl.addEventListener("error", () => {
          void diagnoseVodError(item.__sourceId, "vod", item.Id, item.__ext || "mp4", item.Name, videoEl, url, () => void selectVodItem(item));
        }, { once: true });
        videoEl.play().catch(() => {});
        const vodStopBtn = rootEl?.querySelector("#lf-vod-btn-stop");
        if (vodStopBtn) vodStopBtn.hidden = false;
        setVodStatus("");
        return;
      }

      detailsTitle.textContent = "Episodes";
      detailsCard.hidden = false;
      setVodStatus(`Loading ${item.Name} episodes…`);
      const seasonBar = document.createElement("div");
      seasonBar.style.display = "flex";
      seasonBar.style.flexWrap = "wrap";
      seasonBar.style.gap = "5px";
      seasonBar.style.marginBottom = "6px";
      const epWrap = document.createElement("div");
      epWrap.className = "lf-ep-list";
      epWrap.innerHTML = `<div style="color:var(--lf-muted);font-size:0.82rem;">Loading episodes…</div>`;
      detailsBody.append(seasonBar, epWrap);

      try {
        const info = await apiJson(
          `JellyLive/sources/${encodeURIComponent(item.__sourceId)}/series/${encodeURIComponent(item.Id)}`
        );
        const seasons = info?.seasons || info?.Seasons || [];
        epWrap.replaceChildren();
        if (!seasons.length) {
          setVodStatus("No episodes available for this series.");
          epWrap.innerHTML = `<div style="color:var(--lf-muted);font-size:0.82rem;">No episodes available.</div>`;
          return;
        }
        const renderDirectSeason = (season) => {
          for (const sb of seasonBar.querySelectorAll(".lf-pill")) {
            sb.classList.toggle("active", sb.dataset.season === String(season.seasonNumber ?? season.SeasonNumber));
          }
          epWrap.replaceChildren();
          const eps = season.episodes || season.Episodes || [];
          const directBtns = [];
          const playDirectAt = async (idx) => {
            const ep = eps[idx];
            const btn = directBtns[idx];
            if (!ep || !btn) return;
            for (const b of epWrap.querySelectorAll(".lf-ep-item")) b.classList.remove("active");
            btn.classList.add("active");
            const sNum = season.seasonNumber ?? season.SeasonNumber ?? 1;
            const eNum = ep.episodeNumber ?? ep.EpisodeNumber ?? 0;
            const code = `S${String(sNum).padStart(2, "0")}E${String(eNum).padStart(2, "0")}`;
            subEl.textContent = `${code} · ${ep.title ?? ep.Title ?? "Episode"}`;
            if (epTriggerLabel) epTriggerLabel.textContent = `Episodes · ${code}`;
            closeEpSheet();
            state.vodQueue = { length: eps.length, index: idx, playAt: (i) => void playDirectAt(i) };
            if (typeof window.__lfSyncVodQueue === "function") window.__lfSyncVodQueue();
            await stopVodStream();
            const epUrl = api.getUrl(
              `JellyLive/stream/${encodeURIComponent(item.__sourceId)}/episode/${encodeURIComponent(ep.id ?? ep.Id)}`,
              { ApiKey: token, ext: ep.containerExtension ?? ep.ContainerExtension ?? "mp4" }
            );
            const epOverview = ep.overview ?? ep.Overview ?? "";
            const epTitle = ep.title ?? ep.Title ?? "Episode";
            const ovBlock = detailsBody.querySelector(".lf-vod-ov-block");
            if (ovBlock) {
              ovBlock.textContent = epOverview || item.Overview || "";
            } else if (epOverview) {
              const newOv = document.createElement("div");
              newOv.className = "lf-vod-ov-block";
              newOv.style.color = "var(--lf-muted)";
              newOv.style.fontSize = "0.82rem";
              newOv.style.lineHeight = "1.45";
              newOv.textContent = epOverview;
              detailsBody.prepend(newOv);
            }
            if (openJfBtn) {
              openJfBtn.hidden = false;
              openJfBtn.onclick = () => openDirectDetailsModal({
                ...item,
                Name: `${item.Name} · ${code} · ${epTitle}`,
                Overview: epOverview || item.Overview || "",
              }, epOverview ? { ...(item.__tmdb || {}), title: `${item.Name} · ${code} · ${epTitle}`, overview: epOverview } : (item.__tmdb || null));
            }
            delete videoEl.dataset.lfKnownDuration;
            delete videoEl.dataset.lfUnknownDuration;
            delete videoEl.dataset.lfSeekOffset;
            delete videoEl.dataset.lfAacBaseUrl;
            const epDurSec = parseDurationSeconds(ep.duration ?? ep.Duration)
              || parseDurationSeconds(item.Duration ?? item.__duration ?? item.__time);
            if (epDurSec > 0) videoEl.dataset.lfKnownDuration = String(epDurSec);
            const epExt = ep.containerExtension ?? ep.ContainerExtension ?? "mp4";
            videoEl.src = epUrl;
            if (!(epDurSec > 0)) pollStreamDuration(item.__sourceId, "episode", ep.id ?? ep.Id, videoEl, epUrl);
            videoEl.addEventListener("error", () => {
              void diagnoseVodError(item.__sourceId, "episode", ep.id ?? ep.Id, epExt, `${item.Name} ${code}`, videoEl, epUrl, () => void playDirectAt(idx));
            }, { once: true });
            videoEl.play().catch(() => {});
            const vodStopBtn = rootEl?.querySelector("#lf-vod-btn-stop");
            if (vodStopBtn) vodStopBtn.hidden = false;
            setVodStatus("");
          };
          eps.forEach((ep, idx) => {
            const btn = document.createElement("div");
            btn.setAttribute("role", "button");
            btn.tabIndex = 0;
            btn.className = "lf-ep-item";
            const sNum = season.seasonNumber ?? season.SeasonNumber ?? 1;
            const eNum = ep.episodeNumber ?? ep.EpisodeNumber ?? 0;
            const code = `E${String(eNum).padStart(2, "0")}`;
            const rawEpTitle = String(ep.title ?? ep.Title ?? "Episode").trim();
            const splitEp = rawEpTitle.split(/S\d{1,2}E\d{1,3}\s*[-–:|]\s*/i);
            const cleanEpTitle = splitEp.length >= 2 && splitEp[splitEp.length - 1].trim() ? splitEp[splitEp.length - 1].trim() : rawEpTitle;
            const epDesc = ep.overview ?? ep.Overview ?? "";
            const safeDesc = epDesc ? `<div class="lf-ep-desc">${epDesc.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</div>` : "";
            btn.innerHTML = `<span style="text-align:left;flex:1;min-width:0;"><strong>${code}</strong> · ${cleanEpTitle}${safeDesc}</span><span class="lf-ep-play" style="color:var(--lf-accent);font-size:0.78rem;flex:none;">${ICONS.play}<span>Play</span></span>`;
            const descEl = btn.querySelector(".lf-ep-desc");
            if (descEl) {
              const toggleDesc = (ev) => {
                ev.preventDefault();
                ev.stopPropagation();
                descEl.classList.toggle("is-expanded");
              };
              descEl.addEventListener("click", toggleDesc);
            }
            btn.addEventListener("click", (ev) => {
              if (ev.target.closest?.(".lf-ep-desc")) return;
              void playDirectAt(idx);
            });
            directBtns.push(btn);
            epWrap.append(btn);
          });
          state.vodQueue = { length: eps.length, index: -1, playAt: (i) => void playDirectAt(i) };
          if (typeof window.__lfSyncVodQueue === "function") window.__lfSyncVodQueue();
        };
        seasons.forEach((season, idx) => {
          const sb = document.createElement("button");
          sb.type = "button";
          sb.className = `lf-pill${idx === 0 ? " active" : ""}`;
          sb.dataset.season = String(season.seasonNumber ?? season.SeasonNumber);
          const sName = String(season.name ?? season.Name ?? `Season ${season.seasonNumber ?? season.SeasonNumber}`).toUpperCase();
          const sCnt = (season.episodes || season.Episodes || []).length;
          sb.innerHTML = `${ICONS.series || ""}<span>${sName}</span><span class="lf-pill-count">${sCnt.toLocaleString()}</span>`;
          sb.addEventListener("click", () => renderDirectSeason(season));
          seasonBar.append(sb);
        });
        renderDirectSeason(seasons[0]);
        setVodStatus("");
      } catch {
        setVodStatus("Could not load episodes for this series.");
      }
      return;
    }

    if (item.Type === "Movie") {
      detailsTitle.textContent = "Overview";
      detailsCard.hidden = !item.Overview;
      setVodStatus(`Loading ${item.Name}…`);
      try {
        if (await tryPlayNativeJellyfin({ itemId: item.Id, label: item.Name, onStatus: setVodStatus })) {
          return;
        }
        await startJellyfinHls({
          itemId: item.Id,
          videoEl,
          hlsKey: "vodHls",
          sessionKey: "vodSession",
          onStatus: setVodStatus,
          autoOpenLive: false,
        });
      } catch (err) {
        setVodStatus(`Playback error: ${err?.message || "failed"}`);
      }
      return;
    }

    // Series: load episodes, group by season, and auto-play first/next episode just like Movies
    detailsTitle.textContent = "Episodes";
    detailsCard.hidden = false;
    setVodStatus(`Loading ${item.Name} episodes…`);
    const seasonBar = document.createElement("div");
    seasonBar.style.display = "flex";
    seasonBar.style.flexWrap = "wrap";
    seasonBar.style.gap = "5px";
    seasonBar.style.marginBottom = "6px";
    const epWrap = document.createElement("div");
    epWrap.className = "lf-ep-list";
    epWrap.innerHTML = `<div style="color:var(--lf-muted);font-size:0.82rem;">Loading episodes…</div>`;
    detailsBody.append(seasonBar, epWrap);

    try {
      const api = getApi();
      const userId = api?.getCurrentUserId?.();
      const res = await apiJson(`Shows/${encodeURIComponent(item.Id)}/Episodes?UserId=${encodeURIComponent(userId)}&Limit=200`);
      const eps = res?.Items || [];
      epWrap.replaceChildren();
      if (!eps.length) {
        setVodStatus("No episodes available for this series yet.");
        epWrap.innerHTML = `<div style="color:var(--lf-muted);font-size:0.82rem;">No episodes available yet.</div>`;
        return;
      }

      const playEpisode = async (ep, btnEl) => {
        for (const b of epWrap.querySelectorAll(".lf-ep-item")) b.classList.remove("active");
        if (btnEl) btnEl.classList.add("active");
        const code = `S${String(ep.ParentIndexNumber ?? 1).padStart(2, "0")}E${String(ep.IndexNumber ?? 0).padStart(2, "0")}`;
        subEl.textContent = `${code} · ${ep.Name || "Episode"}`;
        if (epTriggerLabel) epTriggerLabel.textContent = `Episodes · ${code}`;
        closeEpSheet();
        await stopVodStream();
        setVodStatus(`Loading ${item.Name} ${code}…`);
        try {
          if (await tryPlayNativeJellyfin({ itemId: ep.Id, label: `${item.Name} ${code}`, onStatus: setVodStatus })) {
            return;
          }
          await startJellyfinHls({
            itemId: ep.Id,
            videoEl,
            hlsKey: "vodHls",
            sessionKey: "vodSession",
            onStatus: setVodStatus,
            autoOpenLive: false,
          });
        } catch (err) {
          setVodStatus(`Playback error: ${err?.message || "failed"}`);
        }
      };

      const seasons = [...new Set(eps.map((e) => e.ParentIndexNumber ?? 1))].sort((a, b) => a - b);
      let activeSeason = seasons[0];

      const renderSeasonEpisodes = (seasonNum) => {
        activeSeason = seasonNum;
        for (const sb of seasonBar.querySelectorAll(".lf-pill")) {
          sb.classList.toggle("active", Number(sb.dataset.season) === seasonNum);
        }
        epWrap.replaceChildren();
        const seasonEps = eps.filter((e) => (e.ParentIndexNumber ?? 1) === seasonNum);
        const buttons = [];
        const playSeasonAt = (idx) => {
          const entry = buttons[idx];
          if (!entry) return;
          state.vodQueue = { length: buttons.length, index: idx, playAt: playSeasonAt };
          if (typeof window.__lfSyncVodQueue === "function") window.__lfSyncVodQueue();
          void playEpisode(entry.ep, entry.btn);
        };
        seasonEps.forEach((ep, idx) => {
          const btn = document.createElement("div");
          btn.setAttribute("role", "button");
          btn.tabIndex = 0;
          btn.className = "lf-ep-item";
          const eNum = ep.IndexNumber ?? 0;
          const code = `E${String(eNum).padStart(2, "0")}`;
          const rawEpTitle = String(ep.Name || "Episode").trim();
          const splitEp = rawEpTitle.split(/S\d{1,2}E\d{1,3}\s*[-–:|]\s*/i);
          const cleanEpTitle = splitEp.length >= 2 && splitEp[splitEp.length - 1].trim() ? splitEp[splitEp.length - 1].trim() : rawEpTitle;
          const epDesc = ep.Overview ?? ep.overview ?? "";
          const safeDesc = epDesc ? `<div class="lf-ep-desc">${String(epDesc).replace(/</g, "&lt;").replace(/>/g, "&gt;")}</div>` : "";
          btn.innerHTML = `<span style="text-align:left;flex:1;min-width:0;"><strong>${code}</strong> · ${cleanEpTitle}${safeDesc}</span><span class="lf-ep-play" style="color:var(--lf-accent);font-size:0.78rem;flex:none;">${ICONS.play}<span>Play</span></span>`;
          const descEl = btn.querySelector(".lf-ep-desc");
          if (descEl) {
            const toggleDesc = (ev) => {
              ev.preventDefault();
              ev.stopPropagation();
              descEl.classList.toggle("is-expanded");
            };
            descEl.addEventListener("click", toggleDesc);
          }
          btn.addEventListener("click", (ev) => {
            if (ev.target.closest?.(".lf-ep-desc")) return;
            playSeasonAt(idx);
          });
          epWrap.append(btn);
          buttons.push({ ep, btn });
        });
        state.vodQueue = { length: buttons.length, index: -1, playAt: playSeasonAt };
        if (typeof window.__lfSyncVodQueue === "function") window.__lfSyncVodQueue();
        return buttons;
      };

      if (seasons.length > 0) {
        for (const sNum of seasons) {
          const sb = document.createElement("button");
          sb.type = "button";
          sb.className = "lf-pill";
          sb.dataset.season = String(sNum);
          const sCnt = eps.filter((e) => (e.ParentIndexNumber ?? 1) === sNum).length;
          sb.innerHTML = `${ICONS.series || ""}<span>SEASON ${sNum}</span><span class="lf-pill-count">${sCnt.toLocaleString()}</span>`;
          sb.addEventListener("click", () => renderSeasonEpisodes(sNum));
          seasonBar.append(sb);
        }
      }

      const initialButtons = renderSeasonEpisodes(activeSeason);
      if (initialButtons.length > 0) {
        // Auto-start first unwatched episode (or S01E01) immediately
        const firstUnwatched = initialButtons.find((x) => !x.ep.UserData?.Played) || initialButtons[0];
        void playEpisode(firstUnwatched.ep, firstUnwatched.btn);
      }
    } catch {
      setVodStatus("Failed to load episodes.");
      epWrap.innerHTML = `<div style="color:var(--lf-muted);font-size:0.82rem;">Failed to load episodes.</div>`;
    }
  }

  function switchTab(tab) {
    state.activeTab = tab;
    for (const btn of rootEl.querySelectorAll(".lf-tab")) {
      btn.classList.toggle("active", btn.dataset.tab === tab);
    }
    rootEl.querySelector("#lf-view-live").hidden = tab !== TAB_LIVE;
    rootEl.querySelector("#lf-view-epg").hidden = tab !== TAB_EPG;
    rootEl.querySelector("#lf-view-vod").hidden = tab !== TAB_VOD;
    rootEl.querySelector("#lf-vod-toolbar").hidden = tab !== TAB_VOD;

    const searchInput = rootEl.querySelector("#lf-search");
    if (searchInput) {
      searchInput.placeholder =
        tab === TAB_VOD ? "Search VOD movies & series… (/)" : "Search channels, numbers, or shows… (/)";
    }

    const refreshBtn = rootEl.querySelector("#lf-btn-refresh");
    if (refreshBtn) {
      const label = tab === TAB_VOD ? "Refresh VOD" : tab === TAB_EPG ? "Refresh EPG" : "Refresh Live TV";
      refreshBtn.title = label;
      refreshBtn.setAttribute("aria-label", label);
    }

    if (tab !== TAB_LIVE) {
      void stopActiveStream();
    }
    if (tab !== TAB_VOD) {
      void stopVodStream();
    }
    if (tab === TAB_EPG) {
      void renderEpgGrid(state.epgLimit, false);
    } else if (tab === TAB_VOD && state.vodItems.length === 0) {
      void loadVodItems(true);
    }
  }

  function zap(delta) {
    const list = filteredChannels();
    if (!list.length) return;
    const idx = list.findIndex((c) => c.Id === state.selectedChannelId);
    const nextIdx = idx < 0 ? 0 : (idx + delta + list.length) % list.length;
    void playChannel(list[nextIdx]);
  }

