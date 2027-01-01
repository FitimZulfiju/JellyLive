  // Shows or hides previous/next episode; replaced once the VOD player controls exist
  let syncVodQueueButtons = () => {};

  function controlButton({ icon = "", title, label = title, cls = "", onClick = null }) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = cls ? `lf-vctl-btn ${cls}` : "lf-vctl-btn";
    btn.title = title;
    btn.setAttribute("aria-label", label);
    btn.innerHTML = icon;
    if (onClick) {
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        onClick(ev);
      });
    }
    return btn;
  }

  function controlSpan(cls, text = "", hidden = false) {
    const el = document.createElement("span");
    el.className = cls;
    el.textContent = text;
    el.hidden = hidden;
    return el;
  }

  // The player's own control bar (player mode "JellyLive"); the same for Live TV and VOD
  function attachVideoControls(video, { isLive = false } = {}) {
    if (!video || video.dataset.lfVctlBound) return;
    const box = video.closest(".lf-player-box");
    if (!box) return;
    video.dataset.lfVctlBound = "1";
    if (state.playerMode !== "custom") {
      box.classList.add("lf-native-player");
      video.setAttribute("controls", "");
    } else {
      box.classList.remove("lf-native-player");
      video.removeAttribute("controls");
    }

    const savedVol = Number(localStorage.getItem("jellylive:volume"));
    if (Number.isFinite(savedVol) && savedVol >= 0 && savedVol <= 1) {
      video.volume = savedVol;
    }

    let idleTimer = null;
    const poke = () => {
      box.classList.add("lf-vctl-active");
      box.classList.remove("lf-vctl-idle");
      window.clearTimeout(idleTimer);
      if (!video.paused && !video.ended) {
        idleTimer = window.setTimeout(() => {
          box.classList.remove("lf-vctl-active");
          box.classList.add("lf-vctl-idle");
        }, 2500);
      }
    };

    const bar = document.createElement("div");
    bar.className = "lf-vctl";

    // Rating and end time: a row of its own on phones, inside the button row on wide screens
    const metaRow = document.createElement("div");
    metaRow.className = "lf-vctl-meta";
    metaRow.hidden = true;
    const ratingEls = [controlSpan("lf-vctl-rating", "", true), controlSpan("lf-vctl-rating", "", true)];
    const endsEls = [controlSpan("lf-vctl-ends", "", true), controlSpan("lf-vctl-ends", "", true)];
    metaRow.append(ratingEls[0], endsEls[0]);
    if (!isLive) bar.append(metaRow);

    const seekRow = document.createElement("div");
    seekRow.className = "lf-vctl-seek-row";
    const timeCurEl = controlSpan("lf-vctl-time lf-vctl-time-cur", "0:00");
    const timeRemEl = controlSpan("lf-vctl-time lf-vctl-time-rem", "-0:00");
    const seekEl = document.createElement("input");
    seekEl.type = "range";
    seekEl.className = "lf-vctl-seek";
    seekEl.min = "0";
    seekEl.max = "100";
    seekEl.step = "0.1";
    seekEl.value = isLive ? "100" : "0";
    seekEl.setAttribute("aria-label", isLive ? "Time-shift" : "Seek");
    seekRow.append(timeCurEl, seekEl, timeRemEl);
    if (isLive) seekRow.hidden = true;
    bar.append(seekRow);

    const row = document.createElement("div");
    row.className = "lf-vctl-row";

    const playQueued = (step) => {
      const q = state.vodQueue;
      const next = q ? q.index + step : -1;
      if (q?.playAt && next >= 0 && next < q.length) q.playAt(next);
      poke();
    };
    const skip = (deltaSec) => {
      seekMediaTo(video, mediaTime(video) + deltaSec);
      if (deltaSec < 0) showSeekFlash("left", "« 10s");
      else showSeekFlash("right", "10s »");
      poke();
    };

    const prevEpBtn = controlButton({ icon: ICONS.prevEp, title: "Previous episode", onClick: () => playQueued(-1) });
    const nextEpBtn = controlButton({ icon: ICONS.nextEp, title: "Next episode", onClick: () => playQueued(1) });
    prevEpBtn.hidden = true;
    nextEpBtn.hidden = true;
    if (!isLive) {
      row.append(prevEpBtn, controlButton({
        icon: `${ICONS.back10}<span style="margin-left:0.125rem;">10</span>`,
        title: "Back 10s",
        label: "Back 10 seconds",
        cls: "lf-vctl-wide lf-vctl-skip",
        onClick: () => skip(-10),
      }));
    }

    const playBtn = controlButton({
      icon: ICONS.play,
      title: "Play / Pause",
      onClick: () => {
        if (video.paused || video.ended) void video.play().catch(() => {});
        else video.pause();
        poke();
      },
    });
    const stopOverlayBtn = controlButton({
      icon: ICONS.stop,
      title: "Stop",
      onClick: () => {
        if (isLive) {
          void stopActiveStream().then(() => {
            setStatus("Playback stopped. Pick a channel from the list to watch live.");
          });
        } else {
          void stopVodStream().then(() => {
            setVodStatus("Playback stopped. Pick a movie or series to watch.");
          });
        }
      },
    });
    row.append(playBtn, stopOverlayBtn);

    if (!isLive) {
      row.append(controlButton({
        icon: `${ICONS.fwd10}<span style="margin-left:0.125rem;">10</span>`,
        title: "Forward 10s",
        label: "Forward 10 seconds",
        cls: "lf-vctl-wide lf-vctl-skip",
        onClick: () => skip(10),
      }), nextEpBtn);

      syncVodQueueButtons = () => {
        const q = state.vodQueue;
        const hasQueue = Boolean(q && q.length > 1 && typeof q.playAt === "function");
        prevEpBtn.hidden = !hasQueue;
        prevEpBtn.disabled = !hasQueue || q.index <= 0;
        nextEpBtn.hidden = !hasQueue;
        nextEpBtn.disabled = !hasQueue || q.index < 0 || q.index >= q.length - 1;
      };
      syncVodQueueButtons();
    }

    let livePillBtn = null;
    if (isLive) {
      livePillBtn = document.createElement("button");
      livePillBtn.type = "button";
      livePillBtn.className = "lf-vctl-live";
      livePillBtn.title = "Jump to live edge";
      livePillBtn.setAttribute("aria-label", "Jump to live edge");
      livePillBtn.textContent = "LIVE";
      livePillBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        try {
          if (video.seekable && video.seekable.length > 0) {
            const end = video.seekable.end(video.seekable.length - 1);
            if (Number.isFinite(end) && end > 0) {
              video.currentTime = Math.max(0, end - 0.5);
            }
          }
        } catch { /* ignore */ }
        void video.play().catch(() => {});
        poke();
      });
      row.append(livePillBtn);
    } else {
      row.append(ratingEls[1], endsEls[1]);
    }

    const spacer = document.createElement("div");
    spacer.className = "lf-vctl-spacer";
    row.append(spacer);

    const favourite = createFavouriteButton(isLive, poke);
    const volume = createVolumeControl(video, poke);
    const bookmark = createBookmarkButton(video, isLive, poke);
    row.append(favourite.el, volume.el, bookmark.el);

    if (!isLive) {
      const speeds = [1, 1.25, 1.5, 2];
      const speedBtn = controlButton({
        icon: "1×",
        title: "Playback speed",
        cls: "lf-vctl-wide lf-vctl-speed-btn",
        onClick: () => {
          const next = speeds[(speeds.indexOf(video.playbackRate) + 1) % speeds.length];
          video.playbackRate = next;
          speedBtn.textContent = `${next}×`;
          poke();
        },
      });
      row.append(speedBtn);
    }

    if (!isTvBrowser()) row.append(createCastButton(video, box, isLive, poke));
    const pipBtn = createPipButton(video);
    if (pipBtn) row.append(pipBtn);
    row.append(createPlayerSettingsButton(video, box, isLive, () => {
      favourite.sync();
      bookmark.sync();
      box.classList.add("lf-vctl-active");
      box.classList.remove("lf-vctl-idle");
    }));
    row.append(createFullscreenButton(video, box, poke));

    bar.append(row);
    box.append(bar);

    const syncPlay = () => {
      const paused = video.paused || video.ended;
      playBtn.innerHTML = paused ? ICONS.play : ICONS.pause;
      box.classList.toggle("lf-vctl-paused", paused);
      if (paused) {
        box.classList.remove("lf-vctl-idle");
        window.clearTimeout(idleTimer);
      }
      const hasMedia = Boolean(video.currentSrc || video.src);
      stopOverlayBtn.disabled = !hasMedia;
      const extStop = rootEl?.querySelector(isLive ? "#lf-btn-stop" : "#lf-vod-btn-stop");
      if (extStop && hasMedia) extStop.hidden = false;
    };

    let isDraggingSeek = false;
    const syncLiveTime = () => {
      if (!video.seekable || video.seekable.length === 0) return;
      const start = video.seekable.start(0);
      const end = video.seekable.end(video.seekable.length - 1);
      const span = end - start;
      if (!Number.isFinite(span) || span <= 2) {
        seekRow.hidden = true;
        livePillBtn.classList.remove("behind");
        livePillBtn.textContent = "LIVE";
        return;
      }
      seekRow.hidden = false;
      const behind = Math.max(0, end - video.currentTime);
      if (!isDraggingSeek) {
        const pct = ((video.currentTime - start) / span) * 100;
        seekEl.value = String(Math.max(0, Math.min(100, pct)));
        timeCurEl.textContent = formatVideoTime(Math.max(0, video.currentTime - start));
        timeRemEl.textContent = `-${formatVideoTime(behind)}`;
      }
      const isBehind = behind > 3;
      livePillBtn.classList.toggle("behind", isBehind);
      livePillBtn.textContent = isBehind ? `LIVE -${formatVideoTime(behind)}` : "LIVE";
    };

    // A file that is still being converted reports a length that keeps growing: show no end time then
    let lastSeenVodDur = 0;
    let vodDurGrowthCount = 0;
    video.addEventListener("loadstart", () => {
      lastSeenVodDur = 0;
      vodDurGrowthCount = 0;
    });
    const syncVodTime = () => {
      const isKnown = Number(video.dataset.lfKnownDuration) > 0;
      const rawDur = mediaDuration(video);
      if (!isKnown && rawDur > 0) {
        if (lastSeenVodDur > 0 && rawDur > lastSeenVodDur + 0.2 && rawDur < 600) {
          vodDurGrowthCount++;
          if (vodDurGrowthCount >= 2) video.dataset.lfUnknownDuration = "1";
        }
        lastSeenVodDur = rawDur;
      }
      const dur = video.dataset.lfUnknownDuration === "1" && !isKnown ? 0 : rawDur;
      const cur = mediaTime(video);
      const rem = Math.max(0, dur - cur);
      if (!isDraggingSeek) {
        seekEl.value = dur > 0 ? String(Math.min(100, (cur / dur) * 100)) : "0";
        timeCurEl.textContent = formatVideoTime(cur);
        timeRemEl.textContent = dur > 0 ? `-${formatVideoTime(rem)}` : "";
      }

      const item = activeMediaItem(false);
      const rating = Number(item?.CommunityRating ?? item?.__tmdb?.rating ?? item?.__tmdb?.Rating);
      const hasRating = Number.isFinite(rating) && rating > 0;
      for (const el of ratingEls) {
        el.hidden = !hasRating;
        if (hasRating) el.innerHTML = `${ICONS.starFilled}<span>${rating.toFixed(1)}</span>`;
      }
      const hasEnds = dur > 0 && rem > 0;
      const endDt = new Date(Date.now() + rem * 1000);
      for (const el of endsEls) {
        el.hidden = !hasEnds;
        if (hasEnds) el.textContent = `Ends at ${endDt.getHours()}:${String(endDt.getMinutes()).padStart(2, "0")}`;
      }
      metaRow.hidden = !(hasRating || hasEnds);
    };
    const syncTime = () => {
      favourite.sync();
      bookmark.sync();
      if (isLive) syncLiveTime();
      else syncVodTime();
    };

    seekEl.addEventListener("pointerdown", () => { isDraggingSeek = true; });
    seekEl.addEventListener("input", () => {
      isDraggingSeek = true;
      const share = Number(seekEl.value) / 100;
      if (isLive && video.seekable && video.seekable.length > 0) {
        const start = video.seekable.start(0);
        const end = video.seekable.end(video.seekable.length - 1);
        const behind = Math.max(0, end - (start + share * (end - start)));
        livePillBtn.textContent = behind > 3 ? `LIVE -${formatVideoTime(behind)}` : "LIVE";
        poke();
        return;
      }
      const dur = mediaDuration(video);
      if (dur > 0) {
        timeCurEl.textContent = formatVideoTime(share * dur);
        timeRemEl.textContent = `-${formatVideoTime(Math.max(0, dur - share * dur))}`;
      }
      poke();
    });
    seekEl.addEventListener("change", () => {
      isDraggingSeek = false;
      const share = Number(seekEl.value) / 100;
      if (isLive && video.seekable && video.seekable.length > 0) {
        const start = video.seekable.start(0);
        const end = video.seekable.end(video.seekable.length - 1);
        video.currentTime = Math.max(start, Math.min(end - 0.5, start + share * (end - start)));
        poke();
        return;
      }
      const dur = mediaDuration(video);
      if (dur > 0) seekMediaTo(video, share * dur);
      poke();
    });

    const showSeekFlash = wirePlayerGestures(video, box, isLive, poke);
    video.addEventListener("play", syncPlay);
    video.addEventListener("pause", syncPlay);
    video.addEventListener("ended", syncPlay);
    video.addEventListener("volumechange", volume.sync);
    video.addEventListener("timeupdate", syncTime);
    video.addEventListener("loadedmetadata", syncTime);

    box.addEventListener("mousemove", poke);
    box.addEventListener("pointermove", poke);
    box.addEventListener("touchstart", () => poke(), { passive: true });
    box.addEventListener("mouseenter", poke);
    box.addEventListener("mouseleave", () => {
      window.clearTimeout(idleTimer);
      box.classList.remove("lf-vctl-active");
      if (!video.paused && !video.ended) box.classList.remove("lf-vctl-idle");
    });

    syncPlay();
    volume.sync();
    syncTime();
  }
