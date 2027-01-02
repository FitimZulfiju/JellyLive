  // Where the titles of a source are kept while it is active, and in the cache that survives switching sources
  const SOURCE_TITLES = {
    vod: { items: "directVodAllItems", total: "directVodTotal", cachedItems: "vodAllItems", cachedTotal: "vodTotal" },
    series: { items: "directSeriesAllItems", total: "directSeriesTotal", cachedItems: "seriesAllItems", cachedTotal: "seriesTotal" },
    audio: { items: "directMusicAllItems", total: "directMusicTotal", cachedItems: "musicAllItems", cachedTotal: "musicTotal" },
  };
  const MUSIC_LIBRARY_ID = "__DIRECT_MUSIC__";

  // "vod", "series" or "audio" for the Movies, Series and Radio & Music tabs of a source, otherwise empty
  function activeTitleKind() {
    if (!isDirectSourceActive()) return "";
    return { __DIRECT_VOD__: "vod", __DIRECT_SERIES__: "series", [MUSIC_LIBRARY_ID]: "audio" }[state.vodLibraryId] || "";
  }

  function clearSourceTitles() {
    for (const keys of Object.values(SOURCE_TITLES)) {
      state[keys.items] = [];
      state[keys.total] = 0;
    }
  }

  function titleKindLabel(sourceId, kind) {
    if (kind === "audio") return "Radio & Music";
    return kind === "series" ? "Series" : isCustomSource(sourceById(sourceId)) ? "Music" : "Movies";
  }

  // A radio station or music channel: plays like a live channel, but in the audio player
  function isStation(item) {
    return item?.Type === "Audio" && item.__ext === "live";
  }

  function toStation(channel) {
    return {
      Id: channel.Id,
      Name: channel.Name,
      Type: "Audio",
      ProductionYear: channel.__category || "Radio",
      __sourceId: channel.__sourceId,
      __posterUrl: channel.__logoUrl || "",
      __ext: "live",
      __codec: channel.__codec,
      __bitrateKbps: channel.__bitrateKbps,
      __tags: channel.__tags,
      __country: channel.__country,
    };
  }

  function sourceTitlesUrl(sourceId, kind, page) {
    return `JellyLive/sources/${encodeURIComponent(sourceId)}/${kind}/items?page=${page}`;
  }

  // The titles of a server answer in the shape of Jellyfin items, without the ones already in "seen"
  function readSourceTitles(res, sourceId, kind, seen = new Set()) {
    const type = kind === "series" ? "Series" : kind === "audio" || isCustomSource(sourceById(sourceId)) ? "Audio" : "Movie";
    const items = [];
    for (const raw of res?.items || []) {
      const id = raw.id ?? raw.Id;
      if (!id || seen.has(id)) continue;
      seen.add(id);
      items.push({
        Id: id,
        Name: raw.name ?? raw.Name ?? "Untitled",
        Type: type,
        // The line under the name: a station has no year, but a category
        ProductionYear: (kind === "audio" ? raw.genre ?? raw.Genre : raw.year ?? raw.Year) ?? "",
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
    return items;
  }

  function cacheSourceTitles(sourceId, kind) {
    const keys = SOURCE_TITLES[kind];
    state.sourceCache.set(sourceId, {
      ...(state.sourceCache.get(sourceId) || {}),
      [keys.cachedItems]: state[keys.items],
      [keys.cachedTotal]: state[keys.total],
    });
    const lib = state.vodLibraries.find((l) => l.__directKind === kind);
    if (lib) lib.__count = state[keys.total];
  }

  // Loads the first page of Movies or Series in the background, so the tab and its count are ready at once
  function prefetchSourceTitles(sourceId, kind, isCurrent) {
    const keys = SOURCE_TITLES[kind];
    state.vodPrefetchPromises ||= new Map();
    const key = `${sourceId}:${kind}`;
    if (state[keys.items].length || state.vodPrefetchPromises.has(key)) return;
    const promise = apiJson(sourceTitlesUrl(sourceId, kind, 1), { silent: true, signal: sourceSignal() })
      .then((res) => {
        if (!isCurrent()) return;
        const items = readSourceTitles(res, sourceId, kind);
        if (!state[keys.items].length) state[keys.items] = items;
        state[keys.total] = Math.max(state[keys.total], Number(res?.totalItems ?? 0), state[keys.items].length);
        cacheSourceTitles(sourceId, kind);
        if (kind === "audio") addMusicLibrary();
        renderVodToolbar();
      })
      .catch(() => { /* silent prefetch */ })
      .finally(() => state.vodPrefetchPromises.delete(key));
    state.vodPrefetchPromises.set(key, promise);
  }

  // A new list (reset) takes the place of one that is still loading; "Show more" waits for it
  async function loadVodItems(reset = false, pageSize = 60, forceRefresh = false) {
    if (state.vodLoading && !reset) return;
    const seq = ++state.vodReqSeq;
    const sourceId = state.activeSourceId;
    const isOutdated = () => seq !== state.vodReqSeq || sourceId !== state.activeSourceId;
    if (isUnifiedBucket()) {
      state.vodLoading = false;
      clearActivity("vod-load");
      showUnifiedBucket();
      return;
    }
    state.vodLoading = true;
    const listEl = rootEl?.querySelector("#lf-vod-list");
    if (reset && listEl) listEl.innerHTML = renderVodSkeletonHtml(12);
    try {
      await loadVodLibraries(isOutdated);
      if (isOutdated()) return;
      if (!state.vodLibraryId) {
        if (listEl) listEl.innerHTML = `<div style="color:var(--lf-muted);padding:0.75rem;">This source has no movies, series, or radio stations.</div>`;
        renderVodToolbar();
        return;
      }
      const kind = activeTitleKind();
      if (kind) await loadSourceTitles(kind, reset, pageSize, forceRefresh, isOutdated);
      else await loadLibraryTitles(reset, pageSize, isOutdated);
    } catch {
      if (isOutdated()) return;
      if (reset) {
        state.vodItems = [];
        state.vodTotal = 0;
      }
      renderVodList();
      if (!state.vodItems.length) showVodError();
    } finally {
      if (seq === state.vodReqSeq) {
        state.vodLoading = false;
        clearActivity("vod-load");
      }
    }
  }

  function showVodError() {
    const listEl = rootEl?.querySelector("#lf-vod-list");
    if (!listEl) return;
    listEl.innerHTML = `<div style="color:var(--lf-muted);padding:0.75rem;">This list could not be loaded.</div>`;
    const retryBtn = document.createElement("button");
    retryBtn.type = "button";
    retryBtn.className = "lf-btn";
    retryBtn.textContent = "Try again";
    retryBtn.addEventListener("click", () => void loadVodItems(true, 60, true));
    listEl.append(retryBtn);
  }

  // Favorites and Recent: channels and titles together, all from this device
  function showUnifiedBucket() {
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
  }

  // Search, rating, and favorites filters work on the titles loaded so far
  function showSourceTitles(kind, reset, pageSize, totalOverride) {
    const q = state.search.trim().toLowerCase();
    const minR = kind === "audio" ? 0 : Number(state.vodMinRating) || 0; // stations have no rating
    let filtered = state[SOURCE_TITLES[kind].items];
    if (q) filtered = filtered.filter((i) => (i.Name || "").toLowerCase().includes(q));
    if (minR > 0) filtered = filtered.filter((i) => getVodRating(i) >= minR);
    if (state.vodFavOnly) filtered = filtered.filter((i) => isVodFav(i.Id));
    filtered = sortVodItems(filtered, state.vodSort);
    state.vodTotal = (q || minR > 0 || state.vodFavOnly) ? filtered.length : totalOverride;
    const cap = reset ? Math.max(pageSize, state.vodItems.length) : state.vodItems.length + pageSize;
    state.vodItems = filtered.slice(0, cap);
    state.vodStartIndex = state.vodItems.length;
    renderVodToolbar();
    renderVodList();
  }

  async function loadSourceTitles(kind, reset, pageSize, forceRefresh, isOutdated) {
    const keys = SOURCE_TITLES[kind];
    const sourceId = state.activeSourceId;
    const label = titleKindLabel(sourceId, kind);
    setActivity("vod-load", `Loading ${label}…`, `Loading ${label} from source…`);
    if (!forceRefresh && !state[keys.items].length) {
      await state.vodPrefetchPromises?.get(`${sourceId}:${kind}`);
      if (isOutdated()) return;
    }

    if (forceRefresh || !state[keys.items].length) {
      const res = await apiJson(sourceTitlesUrl(sourceId, kind, 1), { signal: sourceSignal() });
      if (isOutdated()) return;
      state[keys.items] = readSourceTitles(res, sourceId, kind);
      state[keys.total] = res?.totalItems ?? state[keys.items].length;
      cacheSourceTitles(sourceId, kind);
      showSourceTitles(kind, reset, pageSize, state[keys.total]);
      // The other tabs next, so their counts are there as well
      for (const otherKind of Object.keys(SOURCE_TITLES)) {
        if (otherKind !== kind && state.vodLibraries.some((l) => l.__directKind === otherKind) && !(state[SOURCE_TITLES[otherKind].total] > 0)) {
          prefetchSourceTitles(sourceId, otherKind, () => sourceId === state.activeSourceId);
        }
      }
      return;
    }

    if (!reset && !state.search.trim() && state[keys.items].length < (state[keys.total] || 0)) {
      const isComplete = await loadMoreSourceTitles(sourceId, kind, state.vodItems.length + pageSize, isOutdated);
      if (!isComplete) return;
    }
    showSourceTitles(kind, reset, pageSize, state[keys.total] || state[keys.items].length);
  }

  // Returns false when the user has moved on to something else in the meantime
  async function loadMoreSourceTitles(sourceId, kind, targetCount, isOutdated) {
    const keys = SOURCE_TITLES[kind];
    const seen = new Set(state[keys.items].map((i) => i.Id));
    let page = Math.max(2, Math.ceil(state[keys.items].length / 60) + 1);
    for (let tries = 0; tries < 20; tries++, page++) {
      const loaded = state[keys.items].length;
      if (loaded >= targetCount || loaded >= (state[keys.total] || Infinity)) break;
      const res = await apiJson(sourceTitlesUrl(sourceId, kind, page), { silent: true, signal: sourceSignal() });
      if (isOutdated()) return false;
      const added = readSourceTitles(res, sourceId, kind, seen);
      if (added.length) {
        state[keys.items] = [...state[keys.items], ...added];
        if (typeof res?.totalItems === "number") {
          state[keys.total] = Math.max(res.totalItems, state[keys.items].length);
        }
        cacheSourceTitles(sourceId, kind);
      }
      if (!res?.hasMore || !(res?.items?.length)) break;
    }
    return true;
  }

  // Movies, series, and other titles of a Jellyfin library
  async function loadLibraryTitles(reset, pageSize, isOutdated) {
    if (reset) {
      state.vodStartIndex = 0;
      state.vodItems = [];
    }
    setActivity("vod-load", "Loading VOD…", "Loading Movies & Series…");
    const userId = getApi()?.getCurrentUserId?.();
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

    const res = await apiJson(`Users/${encodeURIComponent(userId)}/Items?${params.toString()}`, { signal: sourceSignal() });
    if (isOutdated()) return;
    const items = res?.Items || [];
    for (const item of items) state.nativePlayed.delete(String(item.Id));
    state.vodTotal = res?.TotalRecordCount ?? items.length;
    state.vodItems = reset ? items : [...state.vodItems, ...items];
    state.vodStartIndex = state.vodItems.length;
    renderVodToolbar();
    renderVodList();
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
