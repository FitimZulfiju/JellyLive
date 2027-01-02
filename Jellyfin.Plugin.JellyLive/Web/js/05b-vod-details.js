  async function selectVodItem(item) {
    if (!item) return;
    state.vodQueue = { length: 0, index: -1, playAt: null };
    syncVodQueueButtons();
    state.selectedVodId = item.Id;
    state.openSeries = null;
    pushVodRecent(item);
    updateActiveVodHighlight(item.Id);
    await stopActiveStream();
    await stopVodStream();

    const isSeriesItem = item.Type === "Series";
    resetEpisodeSheet(isSeriesItem);
    rootEl.querySelector("#lf-vod-now-title").textContent = item.Name;
    showBarFacts(item);
    const infoBtn = rootEl.querySelector("#lf-vod-now-info");
    infoBtn.onclick = () => void openDetailsModal(item);
    infoBtn.disabled = false;

    const detailsBody = rootEl.querySelector("#lf-vod-details-body");
    detailsBody.replaceChildren();
    if (item.Overview) detailsBody.append(createOverview(item.Overview));

    if (item.__sourceId) {
      if (isCustomSource(sourceById(item.__sourceId)) || isStation(item) || String(item.__ext || "").toLowerCase() === "mp3") {
        await playSourceMusic(item);
        return;
      }
      void addTmdbMetadata(item);
      if (item.Type === "Movie") {
        showDetailsCard("Overview", Boolean(item.Overview));
        playDirectVod({
          sourceId: item.__sourceId,
          kind: "vod",
          itemId: item.Id,
          ext: item.__ext || "mp4",
          label: item.Name,
          durationSec: item.RunTimeTicks > 0
            ? Math.round(item.RunTimeTicks / 10000000)
            : parseDurationSeconds(item.Duration ?? item.__duration ?? item.__time),
          onWatched: () => markTitleWatched(item),
          onRetry: () => void selectVodItem(item),
        });
        return;
      }
      await showSourceEpisodes(item);
      return;
    }

    if (isAudioItem(item)) {
      const isTrack = (it) => String(it.Type || "").toLowerCase() !== "musicalbum";
      showDetailsCard(isTrack(item) ? "Now Playing" : "Tracks", false);
      await playMusic(item, (state.vodItems || []).filter((it) => isAudioItem(it) && isTrack(it)));
      return;
    }
    if (isSeriesItem) {
      await showLibraryEpisodes(item);
      return;
    }
    showDetailsCard("Overview", Boolean(item.Overview));
    await playLibraryVideo(item.Id, item.Name, () => markTitleWatched(item));
  }

  function showDetailsCard(title, isVisible) {
    rootEl.querySelector("#lf-vod-details-title").textContent = title;
    rootEl.querySelector("#lf-vod-details-card").hidden = !isVisible;
  }

  function createOverview(text) {
    const ov = document.createElement("div");
    ov.className = "lf-vod-ov-block";
    ov.style.cssText = "color:var(--lf-muted);font-size:0.82rem;line-height:1.45;";
    ov.textContent = text;
    return ov;
  }

  function markTitleWatched(item) {
    if (!getWatchedState(item).watched) void setItemWatched(item, true);
  }

  // A movie or episode of a Jellyfin library
  async function playLibraryVideo(itemId, label, onWatched) {
    setVodStatus(`Loading ${label}…`);
    try {
      if (await tryPlayNativeJellyfin({ itemId, label, onStatus: setVodStatus })) {
        return;
      }
      await startJellyfinHls({
        itemId,
        videoEl: rootEl.querySelector("#lf-vod-video"),
        hlsKey: "vodHls",
        sessionKey: "vodSession",
        onStatus: setVodStatus,
        autoOpenLive: false,
        onWatched,
      });
    } catch (err) {
      setVodStatus(`Playback error: ${err?.message || "failed"}`);
    }
  }

  async function playMusic(item, queue, isLive = false) {
    await stopVodStream();
    await openAudioPlayer({
      item,
      queue: queue.length ? queue : [item],
      containerEl: rootEl.querySelector("#lf-vod-stage .lf-player-box") || rootEl.querySelector("#lf-vod-stage"),
      isLive,
      onStatus: setVodStatus,
    });
  }

  async function playSourceMusic(item) {
    const api = getApi();
    rootEl.querySelector("#lf-vod-details-card").hidden = true;
    const isLive = isStation(item);
    const toAudioTrack = (it) => isLive ? toStationTrack(it) : ({
      ...it,
      Type: "Audio",
      __audioUrl: api
        ? api.getUrl(`JellyLive/stream/${encodeURIComponent(it.__sourceId)}/vod/${encodeURIComponent(it.Id)}`, { ApiKey: api.accessToken?.() || "", ext: it.__ext || "mp3" })
        : "",
    });
    const queue = (state.vodItems || []).filter((it) => it.__sourceId === item.__sourceId && isStation(it) === isLive).map(toAudioTrack);
    await playMusic(queue.find((it) => String(it.Id) === String(item.Id)) || toAudioTrack(item), queue, isLive);
  }

  // Poster, rating, and description from TMDB for what the source left out; does nothing when TMDB is off in the admin settings
  async function addTmdbMetadata(item) {
    const res = await apiJson(
      `JellyLive/tmdb/lookup?title=${encodeURIComponent(item.Name || "")}&kind=${item.Type === "Series" ? "series" : "movie"}&year=${encodeURIComponent(item.ProductionYear || "")}`,
      { silent: true }
    ).catch(() => null);
    if (!res?.found || !res.metadata || state.selectedVodId !== item.Id) return;
    const m = res.metadata;
    item.__tmdb = m;
    const card = rootEl.querySelector(`.lf-vod-card[data-vod-id="${CSS.escape(String(item.Id))}"]`);
    const poster = m.posterUrl ?? m.PosterUrl;
    if (poster && !item.__posterUrl) {
      item.__posterUrl = poster;
      const img = document.createElement("img");
      img.className = "lf-vod-poster";
      img.alt = "";
      img.src = poster;
      card?.querySelector(".lf-vod-poster-empty")?.replaceWith(img);
    }
    const rating = Number(m.rating ?? m.Rating);
    if (rating > 0 && card && !card.querySelector(".lf-vod-rating")) {
      const badge = document.createElement("span");
      badge.className = "lf-vod-rating";
      badge.innerHTML = `${ICONS.starFilled}<span>${rating.toFixed(1)}</span>`;
      badge.setAttribute("aria-label", `Rating ${rating.toFixed(1)}`);
      card.append(badge);
    }
    const overview = m.overview ?? m.Overview;
    if (overview && !item.Overview) {
      const ov = createOverview(overview);
      ov.className = "";
      rootEl.querySelector("#lf-vod-details-body").prepend(ov);
      rootEl.querySelector("#lf-vod-details-card").hidden = false;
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
    fitVodToolbar();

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
    } else if (tab === TAB_VOD && state.vodItems.length === 0 && !state.vodLoading) {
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
