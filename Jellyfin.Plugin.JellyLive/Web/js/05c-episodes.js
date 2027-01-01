  // The list of seasons and episodes. It opens as a sheet over the page, from the "Episodes" button under the player.
  function closeEpisodeSheet() {
    rootEl.querySelector("#lf-vod-details-card")?.classList.remove("lf-ep-sheet-open");
    const backdrop = rootEl.querySelector("#lf-ep-sheet-backdrop");
    if (backdrop) backdrop.hidden = true;
  }

  function openEpisodeSheet() {
    const card = rootEl.querySelector("#lf-vod-details-card");
    if (!card?.classList.contains("lf-ep-sheet-mode")) return;
    rootEl.querySelector("#lf-ep-mobile-trigger")?.classList.remove("lf-needs-attention");
    card.classList.add("lf-ep-sheet-open");
    const backdrop = rootEl.querySelector("#lf-ep-sheet-backdrop");
    if (backdrop) backdrop.hidden = false;
    requestAnimationFrame(() => {
      refreshEpisodeArrows();
      requestAnimationFrame(refreshEpisodeArrows);
    });
    setTimeout(refreshEpisodeArrows, 150);
  }

  function resetEpisodeSheet(isSeries) {
    const card = rootEl.querySelector("#lf-vod-details-card");
    const trigger = rootEl.querySelector("#lf-ep-mobile-trigger");
    if (!card.dataset.lfSheetBound) {
      card.dataset.lfSheetBound = "1";
      trigger?.addEventListener("click", (ev) => { ev.stopPropagation(); openEpisodeSheet(); });
      rootEl.querySelector("#lf-ep-sheet-close")?.addEventListener("click", (ev) => { ev.stopPropagation(); closeEpisodeSheet(); });
      rootEl.querySelector("#lf-ep-sheet-backdrop")?.addEventListener("click", closeEpisodeSheet);
      document.addEventListener("keydown", (ev) => {
        if (ev.key === "Escape" && card.classList.contains("lf-ep-sheet-open")) closeEpisodeSheet();
      });
    }
    card.classList.toggle("lf-ep-sheet-mode", isSeries);
    rootEl.querySelector("#lf-vod-stage")?.classList.add("lf-series-mode");
    closeEpisodeSheet();
    if (trigger) {
      trigger.hidden = !isSeries;
      trigger.classList.toggle("lf-needs-attention", isSeries);
    }
    setEpisodeTriggerLabel("Episodes");
  }

  function setEpisodeTriggerLabel(text) {
    const label = rootEl.querySelector("#lf-ep-mobile-label");
    if (label) label.textContent = text;
  }

  // The arrow after a description is only there when the description is cut off
  function refreshEpisodeArrows() {
    for (const row of rootEl.querySelectorAll("#lf-vod-details-card .lf-ep-desc-row")) {
      const desc = row.querySelector(".lf-ep-desc");
      const arrow = row.querySelector(".lf-ep-desc-toggle");
      if (!desc || !arrow) continue;
      arrow.hidden = !desc.classList.contains("is-expanded") && !(desc.clientHeight > 0 && desc.scrollHeight > desc.clientHeight + 1);
    }
  }

  function episodeCode(season, episode) {
    return `S${String(season).padStart(2, "0")}E${String(episode).padStart(2, "0")}`;
  }

  // An empty list below the description, with a row for the seasons above it
  function createEpisodeList() {
    const seasonBar = document.createElement("div");
    seasonBar.style.cssText = "display:flex;flex-wrap:wrap;gap:5px;margin-bottom:6px;";
    const list = document.createElement("div");
    list.className = "lf-ep-list";
    const showMessage = (text) => {
      list.innerHTML = `<div style="color:var(--lf-muted);font-size:0.82rem;">${escHtml(text)}</div>`;
    };
    showMessage("Loading episodes…");
    rootEl.querySelector("#lf-vod-details-body").append(seasonBar, list);
    return { seasonBar, list, showMessage };
  }

  // A button per season, and the episodes of the chosen one. "describe" says what a row shows, "playEpisode" starts it.
  function showSeasons({ seasonBar, list, seasons, marks, describe, playEpisode }) {
    const showSeason = (season) => {
      marks.showSeason(season.id);
      for (const btn of seasonBar.querySelectorAll(".lf-pill")) {
        btn.classList.toggle("active", btn.dataset.season === season.id);
      }
      const play = (idx) => {
        const ep = season.episodes[idx];
        if (!ep) return;
        rows.forEach((row, i) => row.classList.toggle("active", i === idx));
        state.vodQueue = { length: rows.length, index: idx, playAt: play };
        syncVodQueueButtons();
        playEpisode(season, ep, () => play(idx));
      };
      const rows = season.episodes.map((ep, idx) => {
        const row = createEpisodeRow({ ...describe(ep), onPlay: () => play(idx) });
        marks.addEpisode(row, ep);
        return row;
      });
      list.replaceChildren(...rows);
      marks.sync();
      state.vodQueue = { length: rows.length, index: -1, playAt: play };
      syncVodQueueButtons();
    };
    for (const season of seasons) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "lf-pill";
      btn.dataset.season = season.id;
      btn.innerHTML = `${ICONS.series || ""}<span>${escHtml(season.label)}</span><span class="lf-pill-count">${season.episodes.length.toLocaleString()}</span>`;
      btn.addEventListener("click", () => showSeason(season));
      seasonBar.append(btn);
    }
    showSeason(marks.firstSeason);
  }

  function createEpisodeRow({ number, title, overview, onPlay }) {
    const row = document.createElement("div");
    row.className = "lf-ep-item";
    row.style.cursor = "default";
    // Providers often repeat the series and the code in front of the title
    const rawTitle = String(title || "Episode").trim();
    const parts = rawTitle.split(/S\d{1,2}E\d{1,3}\s*[-–:|]\s*/i);
    const cleanTitle = (parts.length >= 2 && parts[parts.length - 1].trim()) || rawTitle;
    const descHtml = overview ? `<div class="lf-ep-desc-row" style="display:flex;align-items:flex-end;gap:0.125rem;"><div class="lf-ep-desc" style="flex:1;min-width:0;">${escHtml(overview)}</div></div>` : "";
    row.innerHTML = `<span style="text-align:left;flex:1;min-width:0;"><strong>E${String(number).padStart(2, "0")}</strong> · ${escHtml(cleanTitle)}${descHtml}</span><span class="lf-ep-sep" style="width:1px;align-self:stretch;margin:0 0.625rem;background:var(--lf-border);flex:none;"></span><span class="lf-ep-play" title="Play episode" aria-label="Play episode" style="width:2.125rem;height:2.125rem;border-radius:999px;display:inline-flex;align-items:center;justify-content:center;background:var(--lf-accent-soft);border:1px solid var(--lf-accent-border);color:var(--lf-accent);flex:none;">${ICONS.play}</span>`;
    const desc = row.querySelector(".lf-ep-desc");
    if (desc) {
      const arrow = document.createElement("button");
      arrow.type = "button";
      arrow.className = "lf-ep-desc-toggle";
      arrow.textContent = "▾";
      arrow.title = "Show more";
      arrow.hidden = true;
      arrow.style.cssText = "display:inline-flex;align-items:center;border:0;background:transparent;color:var(--lf-muted);font-size:0.9rem;line-height:1;padding:0 2px;flex:none;cursor:pointer;";
      const toggleDesc = (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const isExpanded = desc.classList.toggle("is-expanded");
        arrow.textContent = isExpanded ? "▴" : "▾";
        arrow.title = isExpanded ? "Show less" : "Show more";
      };
      desc.addEventListener("click", toggleDesc);
      arrow.addEventListener("click", toggleDesc);
      desc.after(arrow);
      requestAnimationFrame(() => {
        arrow.hidden = desc.scrollHeight <= desc.clientHeight + 1;
      });
    }
    const playBtn = row.querySelector(".lf-ep-play");
    playBtn.setAttribute("role", "button");
    playBtn.tabIndex = 0;
    playBtn.style.cursor = "pointer";
    playBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      onPlay();
    });
    return row;
  }

  // Episodes of a series from a source of this plugin
  async function showSourceEpisodes(item) {
    showDetailsCard("Episodes", true);
    setVodStatus(`Loading ${item.Name} episodes…`);
    const { seasonBar, list, showMessage } = createEpisodeList();
    try {
      const info = await apiJson(
        `JellyLive/sources/${encodeURIComponent(item.__sourceId)}/series/${encodeURIComponent(item.Id)}`
      );
      if (state.selectedVodId !== item.Id) return;
      const rawSeasons = info?.seasons || info?.Seasons || [];
      list.replaceChildren();
      if (!rawSeasons.length) {
        setVodStatus("No episodes available for this series.");
        showMessage("No episodes available.");
        return;
      }
      const seasons = rawSeasons.map((season) => {
        const number = season.seasonNumber ?? season.SeasonNumber;
        return {
          id: String(number),
          number: number ?? 1,
          label: String(season.name ?? season.Name ?? `Season ${number}`).toUpperCase(),
          episodes: season.episodes ?? season.Episodes ?? [],
        };
      });
      const allKeys = directEpisodeKeys(item, rawSeasons);
      const keyOf = (ep) => watchedKey(item.__sourceId, "episode", item.Id, ep.id ?? ep.Id);
      const marks = createSeriesMarks({
        item,
        seasonBar,
        seasons,
        isWatched: (ep) => state.watched.has(keyOf(ep)),
        setWatched: (episodes, watched) => saveDirectEpisodesWatched(item, allKeys, episodes.map(keyOf), watched),
      });
      // New episodes may have arrived since the series was finished
      void saveDirectEpisodesWatched(item, allKeys, [], true);

      showSeasons({
        seasonBar,
        list,
        seasons,
        marks,
        describe: (ep) => ({
          number: ep.episodeNumber ?? ep.EpisodeNumber ?? 0,
          title: ep.title ?? ep.Title,
          overview: ep.overview ?? ep.Overview,
        }),
        playEpisode: (season, ep, replay) => void playSourceEpisode(item, season.number, ep, () => marks.markWatched(ep), replay),
      });
      setVodStatus("");
      openEpisodeSheet();
      refreshEpisodeArrows();
    } catch {
      setVodStatus("Could not load episodes for this series.");
    }
  }

  async function playSourceEpisode(item, seasonNumber, ep, onWatched, onRetry) {
    const code = episodeCode(seasonNumber, ep.episodeNumber ?? ep.EpisodeNumber ?? 0);
    const title = ep.title ?? ep.Title ?? "Episode";
    const overview = ep.overview ?? ep.Overview ?? "";
    const durationSec = parseDurationSeconds(ep.duration ?? ep.Duration);
    showBarFacts(item, `${code} · ${title}`);
    setEpisodeTriggerLabel(`Episodes · ${code}`);
    closeEpisodeSheet();
    await stopVodStream();

    const detailsBody = rootEl.querySelector("#lf-vod-details-body");
    const ovBlock = detailsBody.querySelector(".lf-vod-ov-block");
    if (ovBlock) ovBlock.textContent = overview || item.Overview || "";
    else if (overview) detailsBody.prepend(createOverview(overview));

    rootEl.querySelector("#lf-vod-now-info").onclick = () => void openDetailsModal(item, {
      code,
      title,
      details: {
        plot: overview,
        releaseDate: ep.airDate ?? ep.AirDate,
        rating: ep.rating ?? ep.Rating,
        runtimeMinutes: Math.round(durationSec / 60) || null,
        video: ep.video ?? ep.Video,
        audio: ep.audio ?? ep.Audio,
      },
    });
    playDirectVod({
      sourceId: item.__sourceId,
      kind: "episode",
      itemId: ep.id ?? ep.Id,
      ext: ep.containerExtension ?? ep.ContainerExtension ?? "mp4",
      label: `${item.Name} ${code}`,
      durationSec: durationSec || parseDurationSeconds(item.Duration ?? item.__duration ?? item.__time),
      onWatched,
      onRetry,
    });
  }

  // Episodes of a series from a Jellyfin library
  async function showLibraryEpisodes(item) {
    showDetailsCard("Episodes", true);
    setVodStatus(`Loading ${item.Name} episodes…`);
    const { seasonBar, list, showMessage } = createEpisodeList();
    try {
      const userId = getApi()?.getCurrentUserId?.();
      const res = await apiJson(`Shows/${encodeURIComponent(item.Id)}/Episodes?UserId=${encodeURIComponent(userId)}&Limit=200`);
      if (state.selectedVodId !== item.Id) return;
      const eps = res?.Items || [];
      list.replaceChildren();
      if (!eps.length) {
        setVodStatus("No episodes available for this series yet.");
        showMessage("No episodes available yet.");
        return;
      }

      const seasonOf = (ep) => ep.ParentIndexNumber ?? 1;
      const seasons = [...new Set(eps.map(seasonOf))].sort((a, b) => a - b).map((number) => ({
        id: String(number),
        label: `SEASON ${number}`,
        episodes: eps.filter((ep) => seasonOf(ep) === number),
      }));
      const isEpWatched = (ep) => Boolean(nativeUserData(ep)?.Played);
      const marks = createSeriesMarks({
        item,
        seasonBar,
        seasons,
        isWatched: isEpWatched,
        setWatched: async (episodes, watched) => {
          try {
            for (const ep of episodes) {
              if (isEpWatched(ep) !== watched) await saveNativePlayed(ep.Id, watched);
            }
          } catch {
            reportWatchedError();
          }
          state.nativePlayed.set(String(item.Id), { Played: eps.every(isEpWatched) });
          refreshWatchedMarks();
        },
        applyAll: (watched) => {
          for (const ep of eps) state.nativePlayed.set(String(ep.Id), { Played: watched });
        },
      });

      showSeasons({
        seasonBar,
        list,
        seasons,
        marks,
        describe: (ep) => ({ number: ep.IndexNumber ?? 0, title: ep.Name, overview: ep.Overview ?? ep.overview }),
        playEpisode: (season, ep) => void playLibraryEpisode(item, ep, () => marks.markWatched(ep)),
      });
      setVodStatus("");
      openEpisodeSheet();
      refreshEpisodeArrows();
    } catch {
      setVodStatus("Failed to load episodes.");
      showMessage("Failed to load episodes.");
    }
  }

  async function playLibraryEpisode(item, ep, onWatched) {
    const code = episodeCode(ep.ParentIndexNumber ?? 1, ep.IndexNumber ?? 0);
    const title = ep.Name || "Episode";
    showBarFacts(item, `${code} · ${title}`);
    setEpisodeTriggerLabel(`Episodes · ${code}`);
    rootEl.querySelector("#lf-vod-now-info").onclick = () => void openDetailsModal(item, { code, title, details: { plot: ep.Overview }, nativeId: ep.Id });
    closeEpisodeSheet();
    await stopVodStream();
    await playLibraryVideo(ep.Id, `${item.Name} ${code}`, onWatched);
  }
