  // Puts a show/hide button behind a password or PIN field
  function addRevealButton(input, what) {
    const wrap = document.createElement("div");
    wrap.className = "lf-secret";
    input.before(wrap);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "lf-btn lf-btn-icon lf-secret-btn";
    const sync = () => {
      const isHidden = input.type === "password";
      btn.innerHTML = isHidden ? ICONS.eye : ICONS.eyeOff;
      btn.title = `${isHidden ? "Show" : "Hide"} ${what}`;
      btn.setAttribute("aria-label", btn.title);
    };
    btn.addEventListener("click", () => {
      input.type = input.type === "password" ? "text" : "password";
      sync();
      input.focus();
    });
    sync();
    wrap.append(input, btn);
  }

  // ---- Watched movies and episodes ----
  // Titles of plugin sources are stored per user by the plugin; Jellyfin's own titles use Jellyfin's played state.
  const WATCHED_SHARE = 0.9;

  function watchedKey(sourceId, kind, ...ids) {
    return [resolveStorageSourceKey(sourceId), kind, ...ids].join("|");
  }

  function setWatchedKeys(keys) {
    state.watched = new Set(keys);
    state.watchedEpisodeCounts = new Map();
    for (const key of state.watched) {
      const [source, kind, seriesId] = key.split("|");
      if (kind !== "episode") continue;
      const seriesKey = `${source}|series|${seriesId}`;
      state.watchedEpisodeCounts.set(seriesKey, (state.watchedEpisodeCounts.get(seriesKey) || 0) + 1);
    }
  }

  function applyServerWatched(res) {
    state.watchedAt = res?.watchedAt ?? res?.WatchedAt ?? null;
    setWatchedKeys((res?.itemIds ?? res?.ItemIds ?? []).map((id) => {
      const [, source, ...rest] = String(id).split("|");
      return [resolveStorageSourceKey(source), ...rest].join("|");
    }));
    refreshWatchedMarks();
  }

  async function loadWatched() {
    try {
      applyServerWatched(await apiJson("JellyLive/user-state/watched", { silent: true }));
    } catch { /* tried again when the state is loaded the next time */ }
  }

  function loadWatchedIfChanged(userState) {
    const stamp = userState?.watchedAt ?? userState?.WatchedAt ?? null;
    const userId = getApi()?.getCurrentUserId?.() || "";
    if (state.watchedUserId !== userId) {
      // Someone else signed in: nothing of the previous user may remain
      state.watchedUserId = userId;
      state.watchedAt = null;
      state.nativePlayed.clear();
      setWatchedKeys([]);
    }
    if (stamp !== state.watchedAt) void loadWatched();
  }

  function reportWatchedError() {
    clearActivity("watched", "Could not save watched", "error", 4000);
  }

  async function saveWatched(add, remove = []) {
    const before = state.watched;
    const next = new Set(before);
    for (const key of remove) next.delete(key);
    for (const key of add) next.add(key);
    setWatchedKeys(next);
    refreshWatchedMarks();
    const send = async (keys, watched) => {
      // Long-running series are sent in parts
      for (let i = 0; i < keys.length; i += 500) {
        const res = await apiJson("JellyLive/user-state/watched", {
          method: "POST",
          silent: true,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ itemIds: keys.slice(i, i + 500).map((key) => `jl|${key}`), watched }),
        });
        state.watchedAt = res?.watchedAt ?? res?.WatchedAt ?? state.watchedAt;
      }
    };
    try {
      await send(remove, false);
      await send(add, true);
    } catch {
      setWatchedKeys(before);
      refreshWatchedMarks();
      reportWatchedError();
      void loadWatched();
    }
  }

  async function saveNativePlayed(itemId, played) {
    const userId = getApi()?.getCurrentUserId?.() || "";
    const res = await apiJson(`UserPlayedItems/${encodeURIComponent(itemId)}?userId=${encodeURIComponent(userId)}`, {
      method: played ? "POST" : "DELETE",
      silent: true,
    });
    state.nativePlayed.set(String(itemId), { Played: played, UnplayedItemCount: played ? 0 : res?.UnplayedItemCount });
  }

  function nativeUserData(item) {
    return state.nativePlayed.get(String(item.Id)) ?? item.UserData ?? null;
  }

  function canBeWatched(item) {
    return Boolean(item) && !item.__isLiveChannel && ["Movie", "Series", "Video", "Episode"].includes(String(item.Type || "Movie"));
  }

  // { watched, count }: count is the number of watched episodes of a series that isn't finished, if known
  function getWatchedState(item) {
    if (!item.__sourceId) {
      return { watched: Boolean(nativeUserData(item)?.Played), count: 0 };
    }
    const kind = item.Type === "Series" ? "series" : "movie";
    const key = watchedKey(item.__sourceId, kind, item.Id);
    const watched = state.watched.has(key);
    return { watched, count: watched || kind === "movie" ? 0 : state.watchedEpisodeCounts.get(key) || 0 };
  }

  function directEpisodeKeys(item, seasons) {
    return seasons.flatMap((s) => s.episodes ?? s.Episodes ?? [])
      .map((ep) => watchedKey(item.__sourceId, "episode", item.Id, ep.id ?? ep.Id));
  }

  // A series counts as watched while all its episodes are; a new episode opens it again
  async function saveDirectEpisodesWatched(item, allKeys, keys, watched) {
    const seriesKey = watchedKey(item.__sourceId, "series", item.Id);
    const changed = new Set(keys);
    const allWatched = allKeys.length > 0 && allKeys.every((key) => (changed.has(key) ? watched : state.watched.has(key)));
    const add = watched ? [...keys] : [];
    const remove = watched ? [] : [...keys];
    if (allWatched) add.push(seriesKey);
    else if (state.watched.has(seriesKey)) remove.push(seriesKey);
    if (add.length || remove.length) await saveWatched(add, remove);
  }

  async function setItemWatched(item, watched) {
    if (!item.__sourceId) {
      try {
        await saveNativePlayed(item.Id, watched);
        // Jellyfin marks every episode of the series along with it
        if (state.openSeries?.item.Id === item.Id) state.openSeries.applyAll(watched);
      } catch {
        reportWatchedError();
      }
      refreshWatchedMarks();
      return;
    }
    if (item.Type !== "Series") {
      const key = watchedKey(item.__sourceId, "movie", item.Id);
      await (watched ? saveWatched([key]) : saveWatched([], [key]));
      return;
    }
    const seriesKey = watchedKey(item.__sourceId, "series", item.Id);
    if (!watched) {
      const prefix = watchedKey(item.__sourceId, "episode", item.Id, "");
      await saveWatched([], [...state.watched].filter((key) => key === seriesKey || key.startsWith(prefix)));
      return;
    }
    try {
      const info = await apiJson(`JellyLive/sources/${encodeURIComponent(item.__sourceId)}/series/${encodeURIComponent(item.Id)}`);
      await saveWatched([...directEpisodeKeys(item, info?.seasons ?? info?.Seasons ?? []), seriesKey]);
    } catch {
      reportWatchedError();
    }
  }

  function syncWatchButton(btn, watched, what = "") {
    btn.classList.toggle("is-watched", watched);
    btn.setAttribute("aria-pressed", watched ? "true" : "false");
    btn.title = `Mark ${what}as ${watched ? "not watched" : "watched"}`;
    btn.setAttribute("aria-label", btn.title);
  }

  function createWatchButton(onToggle) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "lf-watch-btn";
    btn.innerHTML = ICONS.check;
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      btn.disabled = true;
      Promise.resolve(onToggle(!btn.classList.contains("is-watched"))).finally(() => { btn.disabled = false; });
    });
    return btn;
  }

  // Adds the button and the badge on the poster, and keeps both up to date
  function addCardWatched(card, item, actionsEl) {
    if (!canBeWatched(item)) return;
    const btn = createWatchButton((watched) => setItemWatched(item, watched));
    const badge = document.createElement("span");
    badge.className = "lf-vod-watched";
    actionsEl.prepend(btn);
    card.append(badge);
    card.__lfSyncWatched = () => {
      const { watched, count } = getWatchedState(item);
      card.classList.toggle("is-watched", watched);
      syncWatchButton(btn, watched);
      badge.hidden = !watched && !count;
      badge.innerHTML = watched ? ICONS.check : `${ICONS.check}<span>${count}</span>`;
      badge.title = watched ? "Watched" : `${count} episode${count === 1 ? "" : "s"} watched`;
    };
    card.__lfSyncWatched();
  }

  function refreshWatchedMarks() {
    for (const card of rootEl?.querySelectorAll("#lf-vod-list .lf-vod-card") || []) card.__lfSyncWatched?.();
    state.openSeries?.sync();
  }

  // Favorites and Recent only keep a copy of Jellyfin's titles, so ask Jellyfin what was played
  async function loadNativePlayed(items) {
    const ids = items.filter((item) => !item.__sourceId && canBeWatched(item) && !nativeUserData(item)).map((item) => String(item.Id));
    if (!ids.length) return;
    try {
      const userId = getApi()?.getCurrentUserId?.() || "";
      const res = await apiJson(`Users/${encodeURIComponent(userId)}/Items?Ids=${ids.map(encodeURIComponent).join(",")}`, { silent: true });
      for (const item of res?.Items || []) {
        if (item.UserData) state.nativePlayed.set(String(item.Id), item.UserData);
      }
      refreshWatchedMarks();
    } catch { /* the marks are missing then, nothing else */ }
  }

  // Watched marks in an open series: a button per episode, "3/10" per season and one button for the whole season.
  // seasons: [{ id, episodes }], isWatched(ep), setWatched(episodes, watched)
  function createSeriesMarks({ item, seasonBar, seasons, isWatched, setWatched, applyAll }) {
    const rows = [];
    let activeId = seasons[0]?.id;
    const seasonBtn = document.createElement("button");
    seasonBtn.type = "button";
    seasonBtn.className = "lf-pill lf-season-watch-btn";
    seasonBtn.addEventListener("click", () => {
      const episodes = seasons.find((s) => s.id === activeId)?.episodes || [];
      seasonBtn.disabled = true;
      Promise.resolve(setWatched(episodes, !episodes.every(isWatched))).finally(() => { seasonBtn.disabled = false; });
    });
    const sync = () => {
      for (const { row, btn, ep } of rows) {
        const watched = isWatched(ep);
        row.classList.toggle("is-watched", watched);
        syncWatchButton(btn, watched, "episode ");
      }
      for (const season of seasons) {
        const total = season.episodes.length;
        const done = season.episodes.filter(isWatched).length;
        const countEl = seasonBar.querySelector(`.lf-pill[data-season="${CSS.escape(season.id)}"] .lf-pill-count`);
        if (countEl) countEl.textContent = done ? `${done}/${total}` : total.toLocaleString();
        if (season.id === activeId) {
          // The label says how the season is, not what a click does: green "Season watched" once it is finished
          const isDone = total > 0 && done === total;
          seasonBtn.innerHTML = `${ICONS.check}<span>${isDone ? "Season watched" : "Mark season as watched"}</span>`;
          seasonBtn.title = isDone ? "Mark the whole season as not watched" : "Mark the whole season as watched";
          seasonBtn.classList.toggle("is-watched", isDone);
          seasonBtn.setAttribute("aria-pressed", isDone ? "true" : "false");
        }
      }
    };
    state.openSeries = { item, sync, applyAll };
    return {
      sync,
      showSeason(id) {
        activeId = id;
        rows.length = 0;
        if (!seasonBtn.isConnected) seasonBar.append(seasonBtn);
      },
      addEpisode(row, ep) {
        const btn = createWatchButton((watched) => setWatched([ep], watched));
        row.querySelector(".lf-ep-sep").before(btn);
        rows.push({ row, btn, ep });
      },
      markWatched(ep) {
        if (!isWatched(ep)) void setWatched([ep], true);
      },
      // Continue where the user is: the first season with something left to watch
      firstSeason: seasons.find((s) => s.episodes.length && !s.episodes.every(isWatched)) ?? seasons[0],
    };
  }

  // Calls onWatched once nearly all of the title has played
  function trackWatched(videoEl, signal, onWatched) {
    let done = false;
    let playedSec = 0;
    let lastTime = videoEl.currentTime;
    let rawDuration = 0;
    let rawSince = 0;
    const check = (ended) => {
      if (done) return;
      const offset = Number(videoEl.dataset.lfSeekOffset) || 0;
      // A converted stream gets longer while it loads, so its duration only counts once it has settled
      const isSettled = rawDuration > 0 && playedSec - rawSince >= 10 && videoEl.dataset.lfUnknownDuration !== "1";
      const duration = Math.max(Number(videoEl.dataset.lfKnownDuration) || 0, isSettled ? offset + rawDuration : 0);
      const isWatched = duration >= 60
        ? offset + videoEl.currentTime >= duration * WATCHED_SHARE
        : ended && playedSec >= 900;
      if (!isWatched) return;
      done = true;
      onWatched();
    };
    videoEl.addEventListener("timeupdate", () => {
      const step = videoEl.currentTime - lastTime;
      if (step > 0 && step < 3) playedSec += step;
      lastTime = videoEl.currentTime;
      const raw = Number.isFinite(videoEl.duration) ? videoEl.duration : 0;
      if (raw !== rawDuration) {
        rawDuration = raw;
        rawSince = playedSec;
      }
      check(false);
    }, { signal });
    videoEl.addEventListener("ended", () => check(true), { signal });
  }
