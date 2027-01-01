  // The buttons under both players, fullscreen, and small helpers the player controls share
  function wirePlayerButtons() {
    rootEl.querySelector("#lf-vod-more").addEventListener("click", () => void loadVodItems(false));
    rootEl.querySelector("#lf-vod-all").addEventListener("click", () => void loadAllVodItems());

    const syncFsLock = () => {
      const active = Boolean(getFullscreenElement() || document.querySelector(".lf-fake-fullscreen"));
      document.body.classList.toggle("lf-fs-lock", active);
    };
    document.addEventListener("fullscreenchange", syncFsLock);
    document.addEventListener("webkitfullscreenchange", syncFsLock);

    rootEl.querySelector("#lf-vod-btn-stop").addEventListener("click", () => {
      void stopVodStream().then(() => {
        setVodStatus("Playback stopped. Pick a movie or series to watch.");
      });
    });
    rootEl.querySelector("#lf-vod-btn-fs").addEventListener("click", () => {
      const video = rootEl.querySelector("#lf-vod-video");
      if (!video) return;
      toggleFullscreen(video);
    });
    rootEl.querySelector("#lf-btn-stop").addEventListener("click", () => {
      void stopActiveStream().then(() => {
        setStatus("Playback stopped. Pick a channel from the list to watch live.");
      });
    });
    rootEl.querySelector("#lf-btn-prev").addEventListener("click", () => zap(-1));
    rootEl.querySelector("#lf-btn-next").addEventListener("click", () => zap(1));
    const liveEpgCard = rootEl.querySelector("#lf-live-epg-card");
    const liveEpgBackdrop = rootEl.querySelector("#lf-live-epg-backdrop");
    const closeLiveEpg = () => {
      liveEpgCard?.classList.remove("lf-ep-sheet-open");
      if (liveEpgBackdrop) liveEpgBackdrop.hidden = true;
    };
    const openLiveEpg = () => {
      liveEpgCard?.classList.add("lf-ep-sheet-open");
      if (liveEpgBackdrop) liveEpgBackdrop.hidden = false;
    };
    rootEl.querySelector("#lf-btn-guide")?.addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (liveEpgCard?.classList.contains("lf-ep-sheet-open")) closeLiveEpg();
      else openLiveEpg();
    });
    rootEl.querySelector("#lf-live-epg-close")?.addEventListener("click", (ev) => {
      ev.stopPropagation();
      closeLiveEpg();
    });
    liveEpgBackdrop?.addEventListener("click", () => closeLiveEpg());
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && liveEpgCard?.classList.contains("lf-ep-sheet-open")) closeLiveEpg();
    });
    rootEl.querySelector("#lf-btn-fs").addEventListener("click", () => {
      const video = rootEl.querySelector("#lf-video");
      if (!video) return;
      toggleFullscreen(video);
    });
  }

  function getFullscreenElement() {
    return (
      document.fullscreenElement ||
      document.webkitFullscreenElement ||
      document.mozFullScreenElement ||
      document.msFullscreenElement ||
      null
    );
  }

  function toggleFullscreen(video) {
    const box = video.closest(".lf-player-box") || video.parentElement;
    if (box && box.classList.contains("lf-fake-fullscreen")) {
      box.classList.remove("lf-fake-fullscreen");
      document.body.classList.remove("lf-fs-lock");
      try { screen.orientation?.unlock?.(); } catch {}
      return;
    }
    if (getFullscreenElement()) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen || document.mozCancelFullScreen || document.msExitFullscreen;
      if (exit) {
        const p = exit.call(document);
        if (p && p.catch) p.catch(() => {});
      }
      document.body.classList.remove("lf-fs-lock");
      try { screen.orientation?.unlock?.(); } catch {}
      return;
    }
    const enterFake = () => {
      if (box) {
        box.classList.add("lf-fake-fullscreen");
        document.body.classList.add("lf-fs-lock");
      }
    };
    const tryEl = (el) => {
      const req = el.requestFullscreen || el.webkitRequestFullscreen || el.mozRequestFullScreen || el.msRequestFullscreen;
      if (!req) return Promise.reject(new Error("no fullscreen"));
      try {
        let r;
        try {
          r = req.call(el, { navigationUI: "hide" });
        } catch {
          r = req.call(el);
        }
        return r && r.catch ? r.catch(() => Promise.reject(new Error("rejected"))) : Promise.resolve();
      } catch (e) {
        return Promise.reject(e);
      }
    };
    const attempt = (box ? tryEl(box) : Promise.reject(new Error("no box")))
      .then(() => {
        try {
          const p = screen.orientation?.lock?.("landscape");
          if (p && p.catch) p.catch(() => {});
        } catch {}
      })
      .catch(() => {
        enterFake();
      });
    void attempt;
  }

  function formatVideoTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return "0:00";
    const s = Math.floor(sec);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${m}:${pad(r)}`;
  }

  function showToast(msg, tone = "info") {
    if (!msg) return;
    const key = `toast-${tone}`;
    setActivity(key, msg, msg);
    window.setTimeout(() => clearActivity(key, msg, tone === "error" ? "" : "ok", 2200, msg), 2200);
  }
