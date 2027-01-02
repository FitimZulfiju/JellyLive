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

  // Radio stations and music channels that a TV source has among its live channels
  function musicLibrary(count) {
    return { Id: MUSIC_LIBRARY_ID, Name: "Radio & Music", CollectionType: "music", __directKind: "audio", __count: count };
  }

  // Only the channels tell whether a source has any, so this tab can come later than the others
  function addMusicLibrary() {
    if (!(state.directMusicTotal > 0) || state.vodLibraries.some((l) => l.Id === MUSIC_LIBRARY_ID)) return;
    const at = state.vodLibraries.findIndex((l) => !l.__directKind);
    state.vodLibraries.splice(at < 0 ? state.vodLibraries.length : at, 0, musicLibrary(state.directMusicTotal));
  }

  async function countMusic(sourceId, hasOtherTitles) {
    if (state.sourceCache.get(sourceId)?.musicTotal === undefined) {
      prefetchSourceTitles(sourceId, "audio", () => sourceId === state.activeSourceId);
      if (!hasOtherTitles || state.vodLibraryId === MUSIC_LIBRARY_ID) await state.vodPrefetchPromises.get(`${sourceId}:audio`);
    }
    return sourceId === state.activeSourceId ? state.directMusicTotal || state.sourceCache.get(sourceId)?.musicTotal || 0 : 0;
  }

  async function loadVodLibraries(isOutdated) {
    const mode = (state.vodLibraryMode || "iptv_only").toLowerCase();
    const directLibs = [];
    if (isDirectSourceActive()) {
      const src = sourceById(state.activeSourceId);
      const cachedSrc = state.sourceCache.get(state.activeSourceId) || {};
      const vodCnt = state.directVodTotal > 0 ? state.directVodTotal : (Number(cachedSrc.vodTotal) || 0);
      const seriesCnt = state.directSeriesTotal > 0 ? state.directSeriesTotal : (Number(cachedSrc.seriesTotal) || 0);
      const isAudius = isCustomSource(src);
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
      const musicCount = isAudius ? 0 : await countMusic(state.activeSourceId, directLibs.length > 0);
      if (isOutdated()) return;
      if (musicCount > 0) directLibs.push(musicLibrary(musicCount));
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

    const views = await apiJson(`Users/${encodeURIComponent(userId)}/Views`, { signal: sourceSignal() });
    if (isOutdated()) return;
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
        { silent: true, signal: sourceSignal() }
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
      btn.insertAdjacentHTML("beforeend", isMusic ? AUDIO_ICO.music : (isShows ? ICONS.series : ICONS.film));
      const nameSpan = document.createElement("span");
      nameSpan.textContent = lib.Name;
      btn.append(nameSpan);
      if (showOriginChip) {
        const chip = document.createElement("span");
        chip.className = `lf-pill-origin${lib.__directKind ? " is-vod" : " is-jf"}`;
        chip.textContent = lib.__directKind ? "VOD" : "JF";
        btn.append(chip);
      }
      const countVal = lib.__directKind
        ? state[SOURCE_TITLES[lib.__directKind].total] || lib.__count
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
          syncVodQueueButtons();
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
    fitVodToolbar();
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
    const icon = titleSpan.parentElement.querySelector("svg");
    if (icon) icon.outerHTML = state.vodLibraryId === MUSIC_LIBRARY_ID ? AUDIO_ICO.music : ICONS.film;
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
