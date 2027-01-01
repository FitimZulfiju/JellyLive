  function syncVideoPlayerMode() {
    if (!rootEl) return;
    const isNative = state.playerMode !== "custom";
    for (const id of ["#lf-video", "#lf-vod-video"]) {
      const video = rootEl.querySelector(id);
      if (!video) continue;
      const box = video.closest(".lf-player-box");
      if (box) box.classList.toggle("lf-native-player", isNative);
      if (isNative) {
        video.setAttribute("controls", "");
        const st = box?.querySelector(".lf-vctl-settings");
        if (st) st.hidden = true;
        const info = box?.querySelector(".lf-vctl-info");
        if (info) info.hidden = true;
      } else {
        video.removeAttribute("controls");
      }
    }
  }

  function getJellyfinPlaybackManager() {
    const pm = window.playbackManager || window.Emby?.PlaybackManager || null;
    return pm && typeof pm.play === "function" ? pm : null;
  }

  async function tryPlayNativeJellyfin({ itemId, label, onStatus }) {
    if (state.playerMode !== "native" || !itemId) return false;
    const pm = getJellyfinPlaybackManager();
    if (pm) {
      try {
        await pm.play({ ids: [itemId] });
        if (typeof onStatus === "function") onStatus("");
        return true;
      } catch {
        // Fall through to Jellyfin route or native video element
      }
    }
    if (typeof window.Dashboard?.navigate === "function") {
      try {
        window.Dashboard.navigate(`details?id=${encodeURIComponent(itemId)}`);
        if (typeof onStatus === "function") onStatus("");
        return true;
      } catch {
        // Fall through to native <video controls>
      }
    }
    if (typeof onStatus === "function") {
      onStatus(`Using native browser player for ${label || "item"}…`);
    }
    return false;
  }

  async function playChannel(channel) {
    if (!channel) return;
    state.selectedChannelId = channel.Id;
    pushRecent(channel.Id);
    updateActiveChannelHighlight(channel.Id);
    renderNowBar(channel);
    void loadChannelEpg(channel);

    await stopActiveStream();
    setPlayerStatus(`Tuning ${channel.Name}…`);
    try {
      if (channel.__sourceId) {
        await playSourceChannel(channel);
        return;
      }

      if (await tryPlayNativeJellyfin({ itemId: channel.Id, label: channel.Name, onStatus: setPlayerStatus })) {
        return;
      }

      await startJellyfinHls({
        itemId: channel.Id,
        videoEl: rootEl.querySelector("#lf-video"),
        hlsKey: "hls",
        sessionKey: "activeSession",
        onStatus: setPlayerStatus,
        autoOpenLive: true,
      });
    } catch (err) {
      setPlayerStatus(`Could not start ${channel.Name}: ${err?.message || "Playback error"}`);
    }
  }
