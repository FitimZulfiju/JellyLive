    const bindHorizontalSplitter = (stageEl, handleEl, storageKey, defaultPct = 66) => {
      const topPane = stageEl.querySelector(".lf-stage-top");
      const botPane = stageEl.querySelector(".lf-stage-bottom");
      const topBtn = handleEl.querySelector('[data-side="top"]');
      const botBtn = handleEl.querySelector('[data-side="bottom"]');
      let lastPct = defaultPct;
      let collapsedSide = null; // null | "top" | "bottom"

      const saved = parseFloat(localStorage.getItem(storageKey) || "");
      if (Number.isFinite(saved) && saved >= 20 && saved <= 85) lastPct = saved;

      const applyHSplit = (side, pct = lastPct) => {
        collapsedSide = side;
        if (side === null) lastPct = pct;

        if (side === "top") {
          stageEl.style.setProperty("--lf-stage-top", "0px");
          stageEl.style.setProperty("--lf-stage-bot", "minmax(0, 1fr)");
        } else if (side === "bottom") {
          stageEl.style.setProperty("--lf-stage-top", "minmax(0, 1fr)");
          stageEl.style.setProperty("--lf-stage-bot", "0px");
        } else {
          stageEl.style.setProperty("--lf-stage-top", `${lastPct}%`);
          stageEl.style.setProperty("--lf-stage-bot", "minmax(0, 1fr)");
        }

        topPane.classList.toggle("lf-pane-collapsed", side === "top");
        botPane.classList.toggle("lf-pane-collapsed", side === "bottom");
        topBtn.textContent = side === "top" ? "▼" : "▲";
        topBtn.classList.toggle("active", side === "top");
        botBtn.textContent = side === "bottom" ? "▲" : "▼";
        botBtn.classList.toggle("active", side === "bottom");
      };
      applyHSplit(null, lastPct);

      topBtn.addEventListener("pointerdown", (ev) => ev.stopPropagation());
      topBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        applyHSplit(collapsedSide === "top" ? null : "top");
      });
      botBtn.addEventListener("pointerdown", (ev) => ev.stopPropagation());
      botBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        applyHSplit(collapsedSide === "bottom" ? null : "bottom");
      });

      handleEl.addEventListener("dblclick", () => {
        applyHSplit(null, defaultPct);
        try { localStorage.setItem(storageKey, String(defaultPct)); } catch { /* noop */ }
      });
      handleEl.addEventListener("pointerdown", (ev) => {
        ev.preventDefault();
        handleEl.classList.add("dragging");
        handleEl.setPointerCapture(ev.pointerId);
        const onMove = (moveEv) => {
          const rect = stageEl.getBoundingClientRect();
          if (!rect.height) return;
          const pct = Math.max(20, Math.min(85, ((moveEv.clientY - rect.top) / rect.height) * 100));
          applyHSplit(null, Number(pct.toFixed(1)));
          try { localStorage.setItem(storageKey, pct.toFixed(1)); } catch { /* noop */ }
        };
        const onUp = () => {
          handleEl.classList.remove("dragging");
          handleEl.removeEventListener("pointermove", onMove);
          handleEl.removeEventListener("pointerup", onUp);
          handleEl.removeEventListener("pointercancel", onUp);
        };
        handleEl.addEventListener("pointermove", onMove);
        handleEl.addEventListener("pointerup", onUp);
        handleEl.addEventListener("pointercancel", onUp);
      });
    };

    bindHorizontalSplitter(liveStage, rootEl.querySelector("#lf-live-hsplit"), "jellylive:liveStageSplit", 66);
    bindHorizontalSplitter(vodStage, rootEl.querySelector("#lf-vod-hsplit"), "jellylive:vodStageSplit", 66);

    rootEl.querySelector("#lf-vod-more").addEventListener("click", () => void loadVodItems(false));
    rootEl.querySelector("#lf-vod-all").addEventListener("click", () => void loadAllVodItems());
      function getFullscreenElement() {
        return (
          document.fullscreenElement ||
          document.webkitFullscreenElement ||
          document.mozFullScreenElement ||
          document.msFullscreenElement ||
          null
        );
      }

      const syncFsLock = () => {
        const active = Boolean(getFullscreenElement() || document.querySelector(".lf-fake-fullscreen"));
        document.body.classList.toggle("lf-fs-lock", active);
      };
      document.addEventListener("fullscreenchange", syncFsLock);
      document.addEventListener("webkitfullscreenchange", syncFsLock);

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

