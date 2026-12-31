  /* ── VOD (IPTV Movies & Series from Jellyfin) ─────────────────────── */
  function isDirectSourceActive() {
    return Boolean(state.activeSourceId && state.activeSourceId !== "__JELLYFIN__");
  }

  function vodIncludeTypesForLibrary(lib) {
    const ct = (lib?.CollectionType || "").toLowerCase();
    switch (ct) {
      case "movies": return "Movie";
      case "tvshows": return "Series";
      case "music": return "MusicAlbum,Audio";
      case "musicvideos": return "MusicVideo";
      case "homevideos": return "Video,Photo";
      case "books": return "Book,AudioBook";
      case "photos": return "Photo,PhotoAlbum";
      case "boxsets": return "BoxSet";
      case "playlists": return "Playlist";
      default: return "Movie,Series,MusicVideo,Video,Audio,MusicAlbum,Book,AudioBook";
    }
  }

  async function loadVodLibraries() {
    const mode = (state.vodLibraryMode || "iptv_only").toLowerCase();
    const directLibs = [];
    if (isDirectSourceActive()) {
      const src = state.sources.find((s) => (s.id ?? s.Id) === state.activeSourceId);
      const cachedSrc = state.sourceCache.get(state.activeSourceId) || {};
      const vodCnt = state.directVodTotal > 0 ? state.directVodTotal : (Number(cachedSrc.vodTotal) || 0);
      const seriesCnt = state.directSeriesTotal > 0 ? state.directSeriesTotal : (Number(cachedSrc.seriesTotal) || 0);
      const isAudius = String(src?.type ?? src?.Type ?? "").toLowerCase() === "custom";
      if (src?.supportsVod ?? src?.SupportsVod) {
        directLibs.push({
          Id: "__DIRECT_VOD__",
          Name: isAudius ? "Music" : "Movies",
          CollectionType: isAudius ? "music" : "movies",
          __directKind: "vod",
          __count: vodCnt > 0 ? vodCnt : null,
        });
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
      (v.CollectionType || "").toLowerCase() !== "livetv"
    );
    if (mode === "iptv_only") {
      libs = libs.filter((v) =>
        ["movies", "tvshows"].includes((v.CollectionType || "").toLowerCase()) && /iptv|vod/i.test(v.Name || "")
      );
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
      return;
    }
    // Fetch live item counts asynchronously without blocking VOD items rendering
    libs.forEach((lib) => {
      void apiJson(
        `Users/${encodeURIComponent(userId)}/Items?ParentId=${encodeURIComponent(lib.Id)}&Recursive=true&IncludeItemTypes=${encodeURIComponent(vodIncludeTypesForLibrary(lib))}&Limit=0`,
        { silent: true }
      ).then((r) => {
        lib.__count = r?.TotalRecordCount ?? 0;
        if (state.vodLibraries.includes(lib)) renderVodToolbar();
      }).catch(() => {
        lib.__count = null;
      });
    });
  }

  function renderVodSkeletonHtml(count = 12) {
    const cards = Array.from({ length: count }, () =>
      `<div class="lf-vod-card lf-vod-skel-card" aria-hidden="true"><div class="lf-vod-skel-poster"></div><div class="lf-vod-meta"><div class="lf-vod-skel-line"></div><div class="lf-vod-skel-line is-short"></div></div></div>`
    ).join("");
    return cards;
  }

  function syncUnifiedTopbarButtons() {
    if (!rootEl) return;
    const liveFavChs = (state.channels || []).filter((c) => Boolean(c.UserData?.IsFavorite || c.IsFavorite));
    const vodFavs = getVodFavs();
    const totalFavCount = liveFavChs.length + vodFavs.length;

    const liveRecentIds = getRecents();
    const liveRecentChs = liveRecentIds
      .map((id) => (state.channels || []).find((c) => String(c.Id) === String(id)))
      .filter(Boolean);
    const vodRecents = getVodRecents();
    const totalRecentCount = liveRecentChs.length + vodRecents.length;

    const divider = rootEl.querySelector("#lf-topbar-unified-divider");
    if (divider) {
      const showDivider = totalFavCount > 0 || totalRecentCount > 0;
      divider.hidden = !showDivider;
      divider.style.display = showDivider ? "inline-block" : "none";
    }

    const favBtn = rootEl.querySelector("#lf-topbar-fav-btn");
    const favCnt = rootEl.querySelector("#lf-topbar-fav-count");
    if (favBtn) {
      const showFav = totalFavCount > 0;
      favBtn.hidden = !showFav;
      favBtn.style.display = showFav ? "inline-flex" : "none";
      const isActive = state.activeTab === TAB_VOD && state.vodLibraryId === "__VOD_FAV__";
      favBtn.classList.toggle("active", isActive);
      favBtn.setAttribute("aria-pressed", isActive ? "true" : "false");
      if (favCnt) favCnt.textContent = String(totalFavCount);
      if (!favBtn.dataset.bound) {
        favBtn.dataset.bound = "1";
        favBtn.addEventListener("click", () => {
          state.vodLibraryId = "__VOD_FAV__";
          state.selectedVodId = null;
          switchTab(TAB_VOD);
          renderVodToolbar();
          void loadVodItems(true);
        });
      }
    }

    const recBtn = rootEl.querySelector("#lf-topbar-recent-btn");
    const recCnt = rootEl.querySelector("#lf-topbar-recent-count");
    if (recBtn) {
      const showRec = totalRecentCount > 0;
      recBtn.hidden = !showRec;
      recBtn.style.display = showRec ? "inline-flex" : "none";
      const isActive = state.activeTab === TAB_VOD && state.vodLibraryId === "__VOD_RECENT__";
      recBtn.classList.toggle("active", isActive);
      recBtn.setAttribute("aria-pressed", isActive ? "true" : "false");
      if (recCnt) recCnt.textContent = String(totalRecentCount);
      if (!recBtn.dataset.bound) {
        recBtn.dataset.bound = "1";
        recBtn.addEventListener("click", () => {
          state.vodLibraryId = "__VOD_RECENT__";
          state.selectedVodId = null;
          switchTab(TAB_VOD);
          renderVodToolbar();
          void loadVodItems(true);
        });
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
      const ct = (lib.CollectionType || "").toLowerCase();
      const isShows = ct === "tvshows";
      const isMusic = ct === "music";
      btn.insertAdjacentHTML("beforeend", isMusic ? ((typeof AUDIO_ICO !== "undefined" && AUDIO_ICO?.music) || ICONS.film) : (isShows ? ICONS.series : ICONS.film));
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
    syncVodPaneTitle();
    applyVodViewMode(getVodViewMode(state.vodLibraryId), state.vodLibraryId);
    syncUnifiedTopbarButtons();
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
        ? (state.channels || []).filter((c) => Boolean(c.UserData?.IsFavorite || c.IsFavorite))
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
      const vodAll = (isFavBucket ? getVodFavs() : getVodRecents())
        .filter((i) => Boolean(String(i?.Name || i?.name || "").trim()));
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
      const curSrcMeta = state.sources.find((s) => (s.id ?? s.Id) === state.activeSourceId);
      const isCustomLib = String(curSrcMeta?.type ?? curSrcMeta?.Type ?? "").toLowerCase() === "custom";
      const label = isSeries ? "Series" : (isCustomLib ? "Music" : "Movies");
      const listEl = rootEl?.querySelector("#lf-vod-list");
      state.vodLoading = true;
      if (reset && listEl) {
        listEl.innerHTML = renderVodSkeletonHtml(12);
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
        const activeDirectSrc = state.sources.find((s) => (s.id ?? s.Id) === targetSourceId);
        const isAudiusSrc = String(activeDirectSrc?.type ?? activeDirectSrc?.Type ?? "").toLowerCase() === "custom";
        const mapItem = (it) => ({
          Id: it.id ?? it.Id,
          Name: it.name ?? it.Name ?? "Untitled",
          Type: isSeries ? "Series" : (isAudiusSrc ? "Audio" : "Movie"),
          ProductionYear: it.year ?? it.Year ?? "",
          CommunityRating: it.rating ?? it.Rating ?? null,
          Overview: it.plot ?? it.Plot ?? "",
          __sourceId: targetSourceId,
          __posterUrl: it.posterUrl ?? it.PosterUrl ?? "",
          __ext: it.containerExtension ?? it.ContainerExtension ?? "mp4",
          __duration: it.duration ?? it.Duration ?? "",
          Artists: (it.artist ?? it.Artist) ? [it.artist ?? it.Artist] : [],
          Genres: (it.genre ?? it.Genre) ? [it.genre ?? it.Genre] : [],
          __codec: it.codec ?? it.Codec ?? "",
          __bitrateKbps: Number(it.bitrateKbps ?? it.BitrateKbps ?? 0),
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
      listEl.innerHTML = renderVodSkeletonHtml(12);
    }
    setActivity("vod-load", "Loading VOD…", "Loading Movies & Series…");
    try {
      const api = getApi();
      const userId = api?.getCurrentUserId?.();
      const q = state.search.trim();
      const activeLib = state.vodLibraries.find((l) => l.Id === state.vodLibraryId);
      const params = new URLSearchParams({
        ParentId: state.vodLibraryId,
        Recursive: "true",
        IncludeItemTypes: vodIncludeTypesForLibrary(activeLib),
        SortBy: q ? "SortName" : "DateCreated,SortName",
        SortOrder: q ? "Ascending" : "Descending",
        StartIndex: String(state.vodStartIndex),
        Limit: String(pageSize),
        Fields: "Overview,ProductionYear,CommunityRating,Artists,AlbumArtist,Album,Genres,RunTimeTicks,MediaStreams",
      });
      if (q) params.set("SearchTerm", q);

      const res = await apiJson(`Users/${encodeURIComponent(userId)}/Items?${params.toString()}`);
      const items = res?.Items || [];
      for (const item of items) state.nativePlayed.delete(String(item.Id));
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

  // Plays a movie or episode of a plugin source. What the browser can't play directly is converted by the
  // server ("remux", or "hls" on iOS); when nothing works the user sees why.
  function playDirectVod({ sourceId, kind, itemId, ext, label, durationSec, onWatched, onRetry }) {
    const videoEl = rootEl?.querySelector("#lf-vod-video");
    const api = getApi();
    if (!videoEl || !api) return;
    const ctrl = clearStreamControl("vodHls");
    const abort = new AbortController();
    ctrl.abort = abort;
    const { signal } = abort;
    const itemPath = `JellyLive/stream/${encodeURIComponent(sourceId)}/${encodeURIComponent(kind)}/${encodeURIComponent(itemId)}`;
    const query = { ApiKey: api.accessToken?.() || "", ext };
    const directUrl = api.getUrl(itemPath, query);
    let mode = "direct";
    let stopMonitor = null;
    let failing = false;

    for (const key of ["lfKnownDuration", "lfUnknownDuration", "lfSeekOffset", "lfAacBaseUrl"]) delete videoEl.dataset[key];
    if (durationSec > 0) videoEl.dataset.lfKnownDuration = String(durationSec);

    const load = (url, nextMode, status) => {
      mode = nextMode;
      failing = false;
      setVodStatus(status);
      videoEl.src = url;
      stopMonitor?.();
      stopMonitor = monitorPlayback(videoEl, {
        signal,
        startMs: 30000,
        stallMs: 45000,
        onStalled: (running) => void fail(running ? "The stream stopped sending video." : "The stream sent no playable video."),
        onSoundOnly: () => setVodStatus(SOUND_ONLY_MESSAGE),
      });
      playOrAskForClick(videoEl, setVodStatus);
    };

    const fail = async (reason) => {
      if (signal.aborted || failing) return;
      failing = true;
      stopMonitor?.();
      setVodStatus(`${reason} Checking why…`);
      // Close the stream first: some providers allow a single connection and would refuse the check
      videoEl.removeAttribute("src");
      videoEl.load();
      let diag = null;
      try {
        diag = await apiJson(`${itemPath}/diagnose?ext=${encodeURIComponent(ext)}`, { silent: true, signal });
      } catch { /* the card then only shows what the browser reported */ }
      if (signal.aborted) return;
      const isOnline = (diag?.errorKind ?? diag?.ErrorKind) === "ok";
      const mime = String(diag?.contentType ?? diag?.ContentType ?? "").toLowerCase();
      const isMkvOrAvi = (diag?.detectedFormat ?? diag?.DetectedFormat) === "mkv" || mime.includes("matroska") || mime.includes("x-msvideo");
      if (isOnline && mode === "direct" && isMkvOrAvi) {
        const remuxUrl = `${directUrl}&audio=aac`;
        videoEl.dataset.lfAacBaseUrl = remuxUrl;
        videoEl.dataset.lfSeekOffset = "0";
        if (!Number(videoEl.dataset.lfKnownDuration)) videoEl.dataset.lfUnknownDuration = "1";
        load(remuxUrl, "remux", `Converting ${label}…`);
        return;
      }
      if (isOnline && mode === "remux" && videoEl.canPlayType?.("application/vnd.apple.mpegurl")) {
        delete videoEl.dataset.lfAacBaseUrl;
        load(api.getUrl(`${itemPath}/hls/live.m3u8`, query), "hls", "Converting to HLS for iOS…");
        return;
      }
      showPlayerDiagnosticCard({ Name: label }, diag, reason, "Direct VOD", { targetSel: "#lf-vod-status", onRetry });
    };

    videoEl.addEventListener("playing", () => setVodStatus(""), { signal });
    videoEl.addEventListener("error", () => {
      if (videoEl.hasAttribute("src")) void fail("The browser could not play this stream.");
    }, { signal });
    trackWatched(videoEl, signal, onWatched);
    load(directUrl, "direct", `Loading ${label}…`);
    if (!(durationSec > 0)) pollStreamDuration(sourceId, kind, itemId, videoEl, directUrl);
    const stopBtn = getStopBtn("vodHls");
    if (stopBtn) stopBtn.hidden = false;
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
    const isFavBucket = state.vodLibraryId === "__VOD_FAV__";
    const isRecentBucket = state.vodLibraryId === "__VOD_RECENT__";
    const appendGroupHeader = (iconHtml, label, count, onClearGroup) => {
      const hdr = document.createElement("div");
      hdr.className = "lf-vod-group-hdr";
      hdr.innerHTML = `<span style="flex:1;max-width:3rem;height:1px;background:var(--lf-border);"></span><span style="display:inline-flex;align-items:center;gap:0.375rem;white-space:nowrap;">${iconHtml}<span>${escHtml(label)}</span><span class="lf-pill-count">${count.toLocaleString()}</span></span><span style="flex:1;max-width:3rem;height:1px;background:var(--lf-border);"></span>`;
      if (typeof onClearGroup === "function") {
        const clrBtn = document.createElement("button");
        clrBtn.type = "button";
        clrBtn.className = "lf-btn lf-vod-group-clear-btn";
        clrBtn.innerHTML = `${ICONS.trash || ""}<span>Clear group</span>`;
        const tip = `Clear all ${label} ${isFavBucket ? "Favorites" : "Recent"}`;
        clrBtn.title = tip;
        clrBtn.setAttribute("aria-label", tip);
        clrBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          onClearGroup();
        });
        hdr.append(clrBtn);
      }
      frag.append(hdr);
    };
    const renderCards = (itemsSubset) => {
      for (const item of itemsSubset) {
        const card = document.createElement("button");
        card.type = "button";
        card.className = `lf-vod-card${item.__isLiveChannel ? " lf-vod-card-live" : ""}${state.selectedVodId === item.Id ? " active" : ""}`;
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
        } else if (api && (
          (item.AlbumPrimaryImageTag && item.AlbumId)
          || item.AlbumArtists?.[0]?.Id
          || item.ArtistItems?.[0]?.Id
        )) {
          const img = document.createElement("img");
          img.className = "lf-vod-poster";
          img.loading = "lazy";
          img.alt = "";
          const candidates = [
            item.AlbumPrimaryImageTag && item.AlbumId
              ? api.getUrl(`Items/${item.AlbumId}/Images/Primary`, { maxWidth: 260, tag: item.AlbumPrimaryImageTag })
              : "",
            item.AlbumArtists?.[0]?.Id
              ? api.getUrl(`Items/${item.AlbumArtists[0].Id}/Images/Primary`, { maxWidth: 260 })
              : "",
            item.ArtistItems?.[0]?.Id
              ? api.getUrl(`Items/${item.ArtistItems[0].Id}/Images/Primary`, { maxWidth: 260 })
              : "",
          ].filter((u, i, a) => Boolean(u) && a.indexOf(u) === i);
          let cIdx = 0;
          img.src = candidates[0];
          img.addEventListener("error", () => {
            cIdx += 1;
            if (cIdx < candidates.length) {
              img.src = candidates[cIdx];
            } else {
              const empty = document.createElement("span");
              empty.className = "lf-vod-poster-empty";
              empty.textContent = item.Name || "Audio";
              img.replaceWith(empty);
            }
          });
          card.append(img);
        } else {
          const empty = document.createElement("span");
          empty.className = "lf-vod-poster-empty";
          empty.textContent = item.Name || (item.__isLiveChannel ? "Live TV" : item.Type === "Series" ? "Series" : "VOD");
          card.append(empty);
        }

        const ratingNum = getVodRating(item);
        const hasRating = ratingNum > 0;
        let inlineRatingEl = null;
        if (hasRating) {
          const badge = document.createElement("span");
          badge.className = isGroupedBucket ? "lf-vod-rating lf-vod-rating-inline" : "lf-vod-rating";
          badge.innerHTML = `${ICONS.starFilled}<span>${ratingNum.toFixed(1)}</span>`;
          badge.setAttribute("aria-label", `Rating ${ratingNum.toFixed(1)}`);
          if (isGroupedBucket) {
            inlineRatingEl = badge;
          } else {
            card.append(badge);
          }
        }

        const meta = document.createElement("div");
        meta.className = "lf-vod-meta";
        const title = document.createElement("div");
        title.className = "lf-vod-title";
        if (inlineRatingEl) {
          title.style.cssText = "display:flex;align-items:center;gap:0.375rem;min-width:0;";
          const titleText = document.createElement("span");
          titleText.style.cssText = "overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;";
          titleText.textContent = item.Name || "Untitled";
          title.append(titleText, inlineRatingEl);
        } else {
          title.textContent = item.Name || "Untitled";
        }
        const sub = document.createElement("div");
        sub.className = "lf-vod-sub";
        const releaseText = item.__isLiveChannel ? (item.ProductionYear || "Live TV") : extractVodReleaseText(item);
        sub.textContent = releaseText;

        const actWrap = document.createElement("div");
        actWrap.className = "lf-ch-actions";

        if (item.__isLiveChannel && item.__channel) {
          const ch = item.__channel;
          const favBtn = document.createElement("button");
          favBtn.type = "button";
          const favActive = Boolean(ch.UserData?.IsFavorite || ch.IsFavorite);
          favBtn.className = `lf-fav-btn${favActive ? " is-fav" : ""}`;
          favBtn.title = favActive ? "Remove from Favorites" : "Add to Favorites";
          favBtn.setAttribute("aria-label", favBtn.title);
          favBtn.innerHTML = favActive ? ICONS.starFilled : ICONS.star;
          favBtn.addEventListener("click", (ev) => {
            ev.stopPropagation();
            const nowFav = toggleLiveFav(ch.__sourceId || state.activeSourceId, ch.Id);
            ch.IsFavorite = nowFav;
            ch.UserData = { ...(ch.UserData || {}), IsFavorite: nowFav };
            renderCategories();
            renderChannels();
            if (isFavBucket) {
              void loadVodItems(true);
            } else {
              favBtn.classList.toggle("is-fav", nowFav);
              favBtn.innerHTML = nowFav ? ICONS.starFilled : ICONS.star;
              favBtn.title = nowFav ? "Remove from Favorites" : "Add to Favorites";
              favBtn.setAttribute("aria-label", favBtn.title);
            }
            renderVodToolbar();
          });
          actWrap.append(favBtn);

          if (isRecentBucket) {
            const rmBtn = document.createElement("button");
            rmBtn.type = "button";
            rmBtn.className = "lf-rm-btn lf-rm-trash-btn";
            rmBtn.title = "Remove from Recently Watched";
            rmBtn.setAttribute("aria-label", `Remove ${item.Name || "channel"} from Recently Watched`);
            rmBtn.innerHTML = ICONS.trash || "×";
            rmBtn.addEventListener("click", (ev) => {
              ev.stopPropagation();
              removeRecent(ch.Id, null);
              void loadVodItems(true);
            });
            actWrap.append(rmBtn);
          }
        } else {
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
            if (isFavBucket) {
              void loadVodItems(true);
            } else {
              favBtn.classList.toggle("is-fav", nowFav);
              favBtn.innerHTML = nowFav ? ICONS.starFilled : ICONS.star;
              favBtn.title = nowFav ? "Remove from Favorites" : "Add to Favorites";
              favBtn.setAttribute("aria-label", favBtn.title);
            }
          });
          actWrap.append(favBtn);

          if (isRecentBucket) {
            const rmBtn = document.createElement("button");
            rmBtn.type = "button";
            rmBtn.className = "lf-rm-btn lf-rm-trash-btn";
            rmBtn.title = "Remove from Recently Watched";
            rmBtn.setAttribute("aria-label", `Remove ${item.Name || "item"} from Recently Watched`);
            rmBtn.innerHTML = ICONS.trash || "×";
            rmBtn.addEventListener("click", (ev) => {
              ev.stopPropagation();
              removeVodRecent(item.Id, card);
            });
            actWrap.append(rmBtn);
          }
        }

        addCardWatched(card, item, actWrap);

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
    const topClearBtn = rootEl?.querySelector("#lf-vod-clear-all-btn");
    const topClearLabel = rootEl?.querySelector("#lf-vod-clear-all-label");
    if (isGroupedBucket) {
      const liveItems = sortedVod.filter((i) => i.__isLiveChannel);
      const isMusicItem = (i) => !i.__isLiveChannel && ["Audio", "MusicAlbum", "AudioBook"].includes(String(i.Type || ""));
      const musicItems = sortedVod.filter(isMusicItem);
      const movieItems = sortedVod.filter((i) => !i.__isLiveChannel && i.Type !== "Series" && !isMusicItem(i));
      const seriesItems = sortedVod.filter((i) => !i.__isLiveChannel && i.Type === "Series");
      const totalAll = liveItems.length + movieItems.length + seriesItems.length + musicItems.length;
      if (topClearBtn) {
        topClearBtn.hidden = totalAll === 0;
        topClearBtn.style.display = totalAll === 0 ? "none" : "inline-flex";
        const allTip = isFavBucket
          ? `Clear all Favorites (${totalAll.toLocaleString()})`
          : `Clear all Recent (${totalAll.toLocaleString()})`;
        topClearBtn.title = allTip;
        topClearBtn.setAttribute("aria-label", allTip);
        const topSvg = topClearBtn.querySelector("svg");
        if (topSvg) topSvg.style.cssText = "width:0.8rem;height:0.8rem;display:block;flex-shrink:0;";
        if (topClearLabel) {
          topClearLabel.style.cssText = "display:inline-flex;align-items:center;line-height:1;";
          topClearLabel.textContent = `Clear all (${totalAll.toLocaleString()})`;
        }
        topClearBtn.onclick = () => {
          if (isFavBucket) {
            clearLiveFavs();
            clearVodFavs();
          } else {
            clearRecents();
            clearVodRecents();
          }
          void loadVodItems(true);
        };
      }
      if (liveItems.length) {
        appendGroupHeader(ICONS.tv || "", "Live TV", liveItems.length, () => {
          if (isFavBucket) clearLiveFavs();
          else clearRecents();
          void loadVodItems(true);
        });
        renderCards(liveItems);
      }
      if (movieItems.length) {
        appendGroupHeader(ICONS.film || "", "Movies", movieItems.length, () => {
          if (isFavBucket) clearVodFavsByKind("movie");
          else clearVodRecentsByKind("movie");
        });
        renderCards(movieItems);
      }
      if (seriesItems.length) {
        appendGroupHeader(ICONS.series || "", "Series", seriesItems.length, () => {
          if (isFavBucket) clearVodFavsByKind("series");
          else clearVodRecentsByKind("series");
        });
        renderCards(seriesItems);
      }
      if (musicItems.length) {
        appendGroupHeader(ICONS.film || "", "Music", musicItems.length, () => {
          if (isFavBucket) clearVodFavsByKind("music");
          else clearVodRecentsByKind("music");
        });
        renderCards(musicItems);
      }
    } else {
      if (topClearBtn) { topClearBtn.hidden = true; topClearBtn.style.display = "none"; }
      renderCards(sortedVod);
    }
    listEl.append(frag);
    if (isGroupedBucket) void loadNativePlayed(sortedVod);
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

