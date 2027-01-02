  // The single buttons of the player's control bar
  function createFavouriteButton(isLive, onUse) {
    const favPlayerBtn = controlButton({ title: "Add to favorites", cls: "lf-vctl-fav" });
    const syncFavPlayerBtn = () => {
      const item = activeMediaItem(isLive);
      if (!item) {
        favPlayerBtn.disabled = true;
        favPlayerBtn.classList.remove("active");
        favPlayerBtn.innerHTML = ICONS.heart;
        return;
      }
      favPlayerBtn.disabled = false;
      const active = isLive
        ? getLiveFavSet(state.activeSourceId).has(String(item.Id))
        : isVodFav(item.Id);
      favPlayerBtn.classList.toggle("active", active);
      favPlayerBtn.title = active ? "Remove from favorites" : "Add to favorites";
      favPlayerBtn.setAttribute("aria-label", active ? "Remove from favorites" : "Add to favorites");
      favPlayerBtn.innerHTML = active ? ICONS.heartFilled : ICONS.heart;
    };
    favPlayerBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const item = activeMediaItem(isLive);
      if (!item) return;
      const added = isLive
        ? toggleLiveFav(state.activeSourceId, item.Id)
        : toggleVodFav(item);
      syncFavPlayerBtn();
      if (isLive) {
        try { renderCategories(); renderChannels(); } catch { /* noop */ }
      }
      showToast(
        added ? `Added "${item.Name}" to favorites.` : `Removed "${item.Name}" from favorites.`,
        "info"
      );
      onUse();
    });
    return { el: favPlayerBtn, sync: syncFavPlayerBtn };
  }

  // Every start of the page is quiet. A change then counts for Live TV, VOD, and radio until the page is closed.
  const START_VOLUME = 0.1;
  let playersVolume = START_VOLUME;

  function setPlayersVolume(volume) {
    if (volume === playersVolume) return;
    playersVolume = volume;
    for (const el of [rootEl?.querySelector("#lf-video"), rootEl?.querySelector("#lf-vod-video"), audioState.el]) {
      if (el) el.volume = volume;
    }
  }

  function createVolumeControl(video, onUse) {
    const volWrap = document.createElement("div");
    volWrap.className = "lf-vctl-vol-wrap";

    const muteBtn = controlButton({ icon: ICONS.volOn, title: "Volume / Mute" });

    const volPop = document.createElement("div");
    volPop.className = "lf-vctl-vol-pop";
    const volPct = document.createElement("span");
    volPct.className = "lf-vctl-vol-pct";
    volPct.textContent = `${Math.round((video.muted ? 0 : video.volume) * 100)}%`;

    const volEl = document.createElement("input");
    volEl.type = "range";
    volEl.className = "lf-vctl-vol";
    volEl.min = "0";
    volEl.max = "1";
    volEl.step = "0.05";
    volEl.value = String(video.muted ? 0 : video.volume);
    volEl.setAttribute("aria-label", "Volume");
    volEl.setAttribute("orient", "vertical");

    volPop.append(volPct, volEl);
    volWrap.append(muteBtn, volPop);

    const syncVol = () => {
      const muted = video.muted || video.volume === 0;
      const val = muted ? 0 : video.volume;
      muteBtn.innerHTML = muted ? ICONS.volOff : ICONS.volOn;
      volEl.value = String(val);
      volPct.textContent = `${Math.round(val * 100)}%`;
    };

    const closeVolPop = () => volWrap.classList.remove("open");
    muteBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const isCoarse = window.matchMedia?.("(pointer: coarse)").matches;
      if (isCoarse && !volWrap.classList.contains("open")) {
        volWrap.classList.add("open");
        onUse();
        return;
      }
      video.muted = !video.muted;
      if (!video.muted && video.volume === 0) video.volume = START_VOLUME;
      syncVol();
      onUse();
    });
    volPop.addEventListener("click", (ev) => ev.stopPropagation());
    document.addEventListener("click", (ev) => {
      if (!volWrap.contains(ev.target)) closeVolPop();
    });
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") closeVolPop();
    });
    volEl.addEventListener("input", () => {
      const v = Number(volEl.value);
      video.volume = v;
      video.muted = v === 0;
      syncVol();
      onUse();
    });

    return { el: volWrap, sync: syncVol };
  }

  function createBookmarkButton(video, isLive, onUse) {
    const bookmarkBtn = controlButton({ icon: ICONS.bookmark, title: "Bookmark current time", cls: "lf-vctl-bookmark" });
    const syncBookmarkBtn = () => {
      const item = activeMediaItem(isLive);
      if (!item) {
        bookmarkBtn.disabled = true;
        bookmarkBtn.classList.remove("active");
        bookmarkBtn.innerHTML = ICONS.bookmark;
        return;
      }
      bookmarkBtn.disabled = false;
      const saved = readBookmarks()[String(item.Id)];
      const hasBm = Boolean(saved && Number.isFinite(saved.time));
      bookmarkBtn.classList.toggle("active", hasBm);
      bookmarkBtn.title = hasBm
        ? `Bookmarked at ${formatVideoTime(saved.time)} (click to update)`
        : "Bookmark current time";
      bookmarkBtn.innerHTML = hasBm ? ICONS.bookmarkFilled : ICONS.bookmark;
    };
    bookmarkBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const item = activeMediaItem(isLive);
      if (!item) return;
      const curSec = mediaTime(video);
      saveBookmark(item.Id, curSec);
      syncBookmarkBtn();
      showToast(`Bookmarked "${item.Name}" at ${formatVideoTime(curSec)}.`, "info");
      onUse();
    });
    return { el: bookmarkBtn, sync: syncBookmarkBtn };
  }

  function createPipButton(video) {
    const supportsStdPip = Boolean(document.pictureInPictureEnabled && typeof video.requestPictureInPicture === "function");
    const supportsWebkitPip = Boolean(
      typeof video.webkitSupportsPresentationMode === "function" &&
      video.webkitSupportsPresentationMode("picture-in-picture") &&
      typeof video.webkitSetPresentationMode === "function"
    );
    if (!supportsStdPip && !supportsWebkitPip) return null;

    const pipBtn = controlButton({ icon: ICONS.pip, title: "Picture in Picture" });
    const syncPipBtn = () => {
      const active =
        document.pictureInPictureElement === video ||
        video.webkitPresentationMode === "picture-in-picture";
      pipBtn.classList.toggle("active", active);
      pipBtn.title = active ? "Exit Picture in Picture" : "Picture in Picture";
      pipBtn.setAttribute("aria-label", active ? "Exit Picture in Picture" : "Picture in Picture");
    };
    pipBtn.addEventListener("click", async (ev) => {
      ev.stopPropagation();
      try {
        if (supportsStdPip) {
          if (document.pictureInPictureElement === video) {
            await document.exitPictureInPicture();
          } else {
            if (video.readyState < 1) {
              showToast("Start playing a stream first to use Picture in Picture.", "info");
              return;
            }
            await video.requestPictureInPicture();
          }
        } else if (supportsWebkitPip) {
          const nextMode = video.webkitPresentationMode === "picture-in-picture" ? "inline" : "picture-in-picture";
          video.webkitSetPresentationMode(nextMode);
        }
      } catch (err) {
        const msg = err && err.message ? err.message : "Picture in Picture isn't available in this browser.";
        showToast(`Picture in Picture failed: ${msg}`, "error");
      }
      syncPipBtn();
    });
    video.addEventListener("enterpictureinpicture", syncPipBtn);
    video.addEventListener("leavepictureinpicture", syncPipBtn);
    video.addEventListener("webkitpresentationmodechanged", syncPipBtn);
    return pipBtn;
  }

  function createFullscreenButton(video, box, onUse) {
    const fsBtn = controlButton({ title: "Fullscreen" });
    const syncFsBtn = () => {
      const inFs = getFullscreenElement() === box || getFullscreenElement() === video || box.classList.contains("lf-fake-fullscreen");
      fsBtn.title = inFs ? "Exit Fullscreen" : "Fullscreen";
      fsBtn.setAttribute("aria-label", inFs ? "Exit Fullscreen" : "Fullscreen");
      fsBtn.innerHTML = inFs ? ICONS.minimize : ICONS.maximize;
    };
    syncFsBtn();
    fsBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      fsBtn.blur();
      toggleFullscreen(video);
      syncFsBtn();
    });
    document.addEventListener("fullscreenchange", () => {
      if (!getFullscreenElement() && !document.querySelector(".lf-fake-fullscreen")) {
        document.body.classList.remove("lf-fs-lock");
      } else {
        onUse();
      }
      syncFsBtn();
    });
    document.addEventListener("webkitfullscreenchange", syncFsBtn);
    return fsBtn;
  }

  // Tap shows the controls; a double tap skips 10 s at the sides and toggles fullscreen in the middle
  function wirePlayerGestures(video, box, isLive, onUse) {
    video.addEventListener("click", () => {
      onUse();
    });
    const seekFlashEl = document.createElement("div");
    seekFlashEl.className = "lf-vctl-seek-flash";
    seekFlashEl.hidden = true;
    box.append(seekFlashEl);
    let seekFlashTimer = null;
    const showSeekFlash = (side, text) => {
      seekFlashEl.dataset.side = side;
      seekFlashEl.textContent = text;
      seekFlashEl.hidden = false;
      window.clearTimeout(seekFlashTimer);
      seekFlashTimer = window.setTimeout(() => { seekFlashEl.hidden = true; }, 650);
    };

    const seekRelative = (deltaSec) => {
      if (isLive) {
        if (!video.seekable || video.seekable.length === 0) return false;
        const start = video.seekable.start(0);
        const end = video.seekable.end(video.seekable.length - 1);
        if (!Number.isFinite(end - start) || end - start <= 2) return false;
        video.currentTime = Math.max(start, Math.min(end - 0.5, video.currentTime + deltaSec));
        return true;
      }
      seekMediaTo(video, mediaTime(video) + deltaSec);
      return true;
    };

    const handleZoneDoubleTap = (clientX) => {
      const rect = video.getBoundingClientRect();
      if (!rect.width) {
        toggleFullscreen(video);
        return;
      }
      const rel = (clientX - rect.left) / rect.width;
      if (rel < 0.35) {
        if (seekRelative(-10)) {
          showSeekFlash("left", "« 10s");
          onUse();
        }
      } else if (rel > 0.65) {
        if (seekRelative(10)) {
          showSeekFlash("right", "10s »");
          onUse();
        }
      } else {
        toggleFullscreen(video);
      }
    };

    let lastTapTime = 0;
    let lastTapZone = "";
    video.addEventListener("touchend", (ev) => {
      if (!ev.changedTouches || ev.changedTouches.length !== 1) return;
      const touch = ev.changedTouches[0];
      const rect = video.getBoundingClientRect();
      const rel = rect.width ? (touch.clientX - rect.left) / rect.width : 0.5;
      const zone = rel < 0.35 ? "left" : (rel > 0.65 ? "right" : "center");
      const now = Date.now();
      if (now - lastTapTime < 320 && zone === lastTapZone) {
        lastTapTime = 0;
        lastTapZone = "";
        if (ev.cancelable) ev.preventDefault();
        handleZoneDoubleTap(touch.clientX);
      } else {
        lastTapTime = now;
        lastTapZone = zone;
      }
    }, { passive: false });

    video.addEventListener("dblclick", (ev) => {
      handleZoneDoubleTap(ev.clientX);
    });

    return showSeekFlash;
  }

  function activeMediaItem(isLive) {
    if (isLive) {
      return state.channels?.find((c) => String(c.Id) === String(state.selectedChannelId)) || null;
    }
    return state.vodItems?.find((v) => String(v.Id) === String(state.selectedVodId)) || null;
  }

  function bookmarksKey() {
    return `jellylive:bookmarks:${currentUserId()}`;
  }

  function readBookmarks() {
    try {
      const parsed = JSON.parse(localStorage.getItem(bookmarksKey()) || "{}");
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveBookmark(itemId, sec) {
    const all = readBookmarks();
    all[String(itemId)] = { time: Math.max(0, Math.floor(sec)), savedAt: Date.now() };
    storeLocal(bookmarksKey(), JSON.stringify(all));
  }

  // Length, position and seeking also work for a file the server converts from a given second on
  function mediaDuration(video) {
    const known = Number(video.dataset.lfKnownDuration);
    if (Number.isFinite(known) && known > 0) return known;
    if (isWithoutIndex(video)) return 0; // only what has arrived so far
    return Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
  }

  // The browser can't jump in a stream without an index: one that the server converts, which it does on its own with
  // MKV and AVI, or a file from a provider that can't send a part of it. Before the start nothing is known.
  function isWithoutIndex(video) {
    const ranges = video.seekable;
    return video.readyState >= 1 && (!ranges?.length || ranges.end(ranges.length - 1) <= 0);
  }

  function mediaTime(video) {
    const offset = Number(video.dataset.lfSeekOffset) || 0;
    const cur = Number.isFinite(video.currentTime) ? video.currentTime : 0;
    return offset + cur;
  }

  function seekMediaTo(video, targetSec) {
    const dur = mediaDuration(video);
    const clamped = Math.max(0, dur > 0 ? Math.min(dur, targetSec) : targetSec);
    if (isWithoutIndex(video) && video.dataset.lfConvertUrl) video.dataset.lfAacBaseUrl ||= video.dataset.lfConvertUrl;
    const aacBase = video.dataset.lfAacBaseUrl;
    if (aacBase) { // starts again at the new position
      const startAt = Math.floor(clamped);
      video.dataset.lfSeekOffset = String(startAt);
      video.src = startAt > 0 ? `${aacBase}&start=${startAt}` : aacBase;
      void video.play().catch(() => {});
    } else {
      video.currentTime = clamped;
    }
  }
