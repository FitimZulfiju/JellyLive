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
    const typeLabel = item.Type === "Series" ? "Series" : (item.Type || "Movie");
    chips.push(typeLabel);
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
    state.openSeries = null;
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
    const refreshEpDescArrows = () => {
      for (const row of detailsCard?.querySelectorAll(".lf-ep-desc-row") || []) {
        const descEl = row.querySelector(".lf-ep-desc");
        const arrowEl = row.querySelector(".lf-ep-desc-toggle");
        if (!descEl || !arrowEl) continue;
        if (descEl.classList.contains("is-expanded")) {
          arrowEl.hidden = false;
        } else {
          arrowEl.hidden = !(descEl.clientHeight > 0 && descEl.scrollHeight > descEl.clientHeight + 1);
        }
      }
    };
    const openEpSheet = () => {
      if (!detailsCard?.classList.contains("lf-ep-sheet-mode")) return;
      epTrigger?.classList.remove("lf-needs-attention");
      detailsCard.classList.add("lf-ep-sheet-open");
      if (epBackdrop) epBackdrop.hidden = false;
      requestAnimationFrame(() => {
        refreshEpDescArrows();
        requestAnimationFrame(refreshEpDescArrows);
      });
      setTimeout(refreshEpDescArrows, 150);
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
      const directSrc = (state.sources || []).find((s) => (s.id ?? s.Id) === item.__sourceId);
      const directSrcType = String(directSrc?.type ?? directSrc?.Type ?? "").toLowerCase();
      if (directSrcType === "custom" || String(item.__ext || "").toLowerCase() === "mp3") {
        const api = getApi();
        const token = api?.accessToken?.() || "";
        detailsCard.hidden = true;
        const stageWrap = rootEl?.querySelector("#lf-vod-stage .lf-player-box") || rootEl?.querySelector("#lf-vod-stage");
        const toAudioTrack = (it) => ({
          ...it,
          Type: "Audio",
          __audioUrl: api
            ? api.getUrl(`JellyLive/stream/${encodeURIComponent(it.__sourceId)}/vod/${encodeURIComponent(it.Id)}`, { ApiKey: token, ext: it.__ext || "mp3" })
            : "",
        });
        const audioQueue = (state.vodItems || [])
          .filter((it) => it.__sourceId === item.__sourceId)
          .map(toAudioTrack);
        const curAudio = audioQueue.find((it) => String(it.Id) === String(item.Id)) || toAudioTrack(item);
        await stopVodStream();
        await openAudioPlayer({
          item: curAudio,
          queue: audioQueue.length ? audioQueue : [curAudio],
          containerEl: stageWrap,
          isLive: false,
          onStatus: setVodStatus,
        });
        return;
      }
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
        playDirectVod({
          sourceId: item.__sourceId,
          kind: "vod",
          itemId: item.Id,
          ext: item.__ext || "mp4",
          label: item.Name,
          durationSec: item.RunTimeTicks > 0
            ? Math.round(item.RunTimeTicks / 10000000)
            : parseDurationSeconds(item.Duration ?? item.__duration ?? item.__time),
          onWatched: () => {
            if (!getWatchedState(item).watched) void setItemWatched(item, true);
          },
          onRetry: () => void selectVodItem(item),
        });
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
        const allKeys = directEpisodeKeys(item, seasons);
        const keyOf = (ep) => watchedKey(item.__sourceId, "episode", item.Id, ep.id ?? ep.Id);
        const seasonId = (season) => String(season.seasonNumber ?? season.SeasonNumber);
        const marks = createSeriesMarks({
          item,
          seasonBar,
          seasons: seasons.map((season) => ({ id: seasonId(season), season, episodes: season.episodes ?? season.Episodes ?? [] })),
          isWatched: (ep) => state.watched.has(keyOf(ep)),
          setWatched: (episodes, watched) => saveDirectEpisodesWatched(item, allKeys, episodes.map(keyOf), watched),
        });
        // New episodes may have arrived since the series was finished
        void saveDirectEpisodesWatched(item, allKeys, [], true);
        const renderDirectSeason = (season) => {
          marks.showSeason(seasonId(season));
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
            playDirectVod({
              sourceId: item.__sourceId,
              kind: "episode",
              itemId: ep.id ?? ep.Id,
              ext: ep.containerExtension ?? ep.ContainerExtension ?? "mp4",
              label: `${item.Name} ${code}`,
              durationSec: parseDurationSeconds(ep.duration ?? ep.Duration)
                || parseDurationSeconds(item.Duration ?? item.__duration ?? item.__time),
              onWatched: () => marks.markWatched(ep),
              onRetry: () => void playDirectAt(idx),
            });
          };
          eps.forEach((ep, idx) => {
            const btn = document.createElement("div");
            btn.className = "lf-ep-item";
            btn.style.cursor = "default";
            const sNum = season.seasonNumber ?? season.SeasonNumber ?? 1;
            const eNum = ep.episodeNumber ?? ep.EpisodeNumber ?? 0;
            const code = `E${String(eNum).padStart(2, "0")}`;
            const rawEpTitle = String(ep.title ?? ep.Title ?? "Episode").trim();
            const splitEp = rawEpTitle.split(/S\d{1,2}E\d{1,3}\s*[-–:|]\s*/i);
            const cleanEpTitle = splitEp.length >= 2 && splitEp[splitEp.length - 1].trim() ? splitEp[splitEp.length - 1].trim() : rawEpTitle;
            const epDesc = ep.overview ?? ep.Overview ?? "";
            const safeDesc = epDesc ? `<div class="lf-ep-desc-row" style="display:flex;align-items:flex-end;gap:0.125rem;"><div class="lf-ep-desc" style="flex:1;min-width:0;">${escHtml(epDesc)}</div></div>` : "";
            btn.innerHTML = `<span style="text-align:left;flex:1;min-width:0;"><strong>${code}</strong> · ${escHtml(cleanEpTitle)}${safeDesc}</span><span class="lf-ep-sep" style="width:1px;align-self:stretch;margin:0 0.625rem;background:var(--lf-border);flex:none;"></span><span class="lf-ep-play" title="Play episode" aria-label="Play episode" style="width:2.125rem;height:2.125rem;border-radius:999px;display:inline-flex;align-items:center;justify-content:center;background:var(--lf-accent-soft);border:1px solid var(--lf-accent-border);color:var(--lf-accent);flex:none;">${ICONS.play}</span>`;
            const descEl = btn.querySelector(".lf-ep-desc");
            if (descEl) {
              const toggleArrow = document.createElement("button");
              toggleArrow.type = "button";
              toggleArrow.className = "lf-ep-desc-toggle";
              toggleArrow.textContent = "▾";
              toggleArrow.title = "Show more";
              toggleArrow.hidden = true;
              toggleArrow.style.cssText = "display:inline-flex;align-items:center;border:0;background:transparent;color:var(--lf-muted);font-size:0.9rem;line-height:1;padding:0 2px;flex:none;cursor:pointer;";
              const toggleDesc = (ev) => {
                ev.preventDefault();
                ev.stopPropagation();
                const exp = descEl.classList.toggle("is-expanded");
                toggleArrow.textContent = exp ? "▴" : "▾";
                toggleArrow.title = exp ? "Show less" : "Show more";
              };
              descEl.addEventListener("click", toggleDesc);
              toggleArrow.addEventListener("click", toggleDesc);
              descEl.insertAdjacentElement("afterend", toggleArrow);
              requestAnimationFrame(() => {
                toggleArrow.hidden = descEl.scrollHeight <= descEl.clientHeight + 1;
              });
            }
            const playBtn = btn.querySelector(".lf-ep-play");
            if (playBtn) {
              playBtn.setAttribute("role", "button");
              playBtn.tabIndex = 0;
              playBtn.style.cursor = "pointer";
              playBtn.addEventListener("click", (ev) => {
                ev.stopPropagation();
                void playDirectAt(idx);
              });
            }
            directBtns.push(btn);
            epWrap.append(btn);
            marks.addEpisode(btn, ep);
          });
          marks.sync();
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
          sb.innerHTML = `${ICONS.series || ""}<span>${escHtml(sName)}</span><span class="lf-pill-count">${sCnt.toLocaleString()}</span>`;
          sb.addEventListener("click", () => renderDirectSeason(season));
          seasonBar.append(sb);
        });
        renderDirectSeason(marks.firstSeason.season);
        setVodStatus("");
        openEpSheet();
        refreshEpDescArrows();
      } catch {
        setVodStatus("Could not load episodes for this series.");
      }
      return;
    }

    if (isAudioItem(item)) {
      detailsTitle.textContent = String(item.Type || "").toLowerCase() === "musicalbum" ? "Tracks" : "Now Playing";
      detailsCard.hidden = true;
      const stageWrap = rootEl?.querySelector("#lf-vod-stage .lf-player-box") || rootEl?.querySelector("#lf-vod-stage");
      const audioQueue = (state.vodItems || []).filter((it) => isAudioItem(it) && String(it.Type || "").toLowerCase() !== "musicalbum");
      await stopVodStream();
      await openAudioPlayer({
        item,
        queue: audioQueue.length ? audioQueue : [item],
        containerEl: stageWrap,
        isLive: false,
        onStatus: setVodStatus,
      });
      return;
    }

    if (item.Type !== "Series") {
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
          onWatched: () => {
            if (!getWatchedState(item).watched) void setItemWatched(item, true);
          },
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

      const seasons = [...new Set(eps.map((e) => e.ParentIndexNumber ?? 1))].sort((a, b) => a - b);
      const isEpWatched = (ep) => Boolean(nativeUserData(ep)?.Played);
      const marks = createSeriesMarks({
        item,
        seasonBar,
        seasons: seasons.map((number) => ({
          id: String(number),
          number,
          episodes: eps.filter((e) => (e.ParentIndexNumber ?? 1) === number),
        })),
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
            onWatched: () => marks.markWatched(ep),
          });
        } catch (err) {
          setVodStatus(`Playback error: ${err?.message || "failed"}`);
        }
      };

      let activeSeason = marks.firstSeason.number;

      const renderSeasonEpisodes = (seasonNum) => {
        activeSeason = seasonNum;
        marks.showSeason(String(seasonNum));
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
          btn.className = "lf-ep-item";
          btn.style.cursor = "default";
          const eNum = ep.IndexNumber ?? 0;
          const code = `E${String(eNum).padStart(2, "0")}`;
          const rawEpTitle = String(ep.Name || "Episode").trim();
          const splitEp = rawEpTitle.split(/S\d{1,2}E\d{1,3}\s*[-–:|]\s*/i);
          const cleanEpTitle = splitEp.length >= 2 && splitEp[splitEp.length - 1].trim() ? splitEp[splitEp.length - 1].trim() : rawEpTitle;
          const epDesc = ep.Overview ?? ep.overview ?? "";
          const safeDesc = epDesc ? `<div class="lf-ep-desc-row" style="display:flex;align-items:flex-end;gap:0.125rem;"><div class="lf-ep-desc" style="flex:1;min-width:0;">${escHtml(epDesc)}</div></div>` : "";
          btn.innerHTML = `<span style="text-align:left;flex:1;min-width:0;"><strong>${code}</strong> · ${escHtml(cleanEpTitle)}${safeDesc}</span><span class="lf-ep-sep" style="width:1px;align-self:stretch;margin:0 0.625rem;background:var(--lf-border);flex:none;"></span><span class="lf-ep-play" title="Play episode" aria-label="Play episode" style="width:2.125rem;height:2.125rem;border-radius:999px;display:inline-flex;align-items:center;justify-content:center;background:var(--lf-accent-soft);border:1px solid var(--lf-accent-border);color:var(--lf-accent);flex:none;">${ICONS.play}</span>`;
          const descEl = btn.querySelector(".lf-ep-desc");
          if (descEl) {
            const toggleArrow = document.createElement("button");
            toggleArrow.type = "button";
            toggleArrow.className = "lf-ep-desc-toggle";
            toggleArrow.textContent = "▾";
            toggleArrow.title = "Show more";
            toggleArrow.hidden = true;
            toggleArrow.style.cssText = "display:inline-flex;align-items:center;border:0;background:transparent;color:var(--lf-muted);font-size:0.9rem;line-height:1;padding:0 2px;flex:none;cursor:pointer;";
            const toggleDesc = (ev) => {
              ev.preventDefault();
              ev.stopPropagation();
              const exp = descEl.classList.toggle("is-expanded");
              toggleArrow.textContent = exp ? "▴" : "▾";
              toggleArrow.title = exp ? "Show less" : "Show more";
            };
            descEl.addEventListener("click", toggleDesc);
            toggleArrow.addEventListener("click", toggleDesc);
            descEl.insertAdjacentElement("afterend", toggleArrow);
            requestAnimationFrame(() => {
              toggleArrow.hidden = descEl.scrollHeight <= descEl.clientHeight + 1;
            });
          }
          const playBtn = btn.querySelector(".lf-ep-play");
          if (playBtn) {
            playBtn.setAttribute("role", "button");
            playBtn.tabIndex = 0;
            playBtn.style.cursor = "pointer";
            playBtn.addEventListener("click", (ev) => {
              ev.stopPropagation();
              playSeasonAt(idx);
            });
          }
          epWrap.append(btn);
          marks.addEpisode(btn, ep);
          buttons.push({ ep, btn });
        });
        marks.sync();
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
        setVodStatus("");
        openEpSheet();
        refreshEpDescArrows();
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

