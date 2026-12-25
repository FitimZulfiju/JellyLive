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

      const bar = document.createElement("div");
      bar.className = "lf-vctl";

      const metaRow = document.createElement("div");
      metaRow.className = "lf-vctl-meta";
      metaRow.hidden = true;
      const metaRatingEl = document.createElement("span");
      metaRatingEl.className = "lf-vctl-rating";
      metaRatingEl.hidden = true;
      const metaEndsEl = document.createElement("span");
      metaEndsEl.className = "lf-vctl-ends";
      metaEndsEl.hidden = true;
      metaRow.append(metaRatingEl, metaEndsEl);
      if (!isLive) bar.append(metaRow);

      const seekRow = document.createElement("div");
      seekRow.className = "lf-vctl-seek-row";
      let seekEl = null;
      let timeCurEl = null;
      let timeRemEl = null;
      let ratingEl = null;
      let endsAtEl = null;
      let livePillBtn = null;

      timeCurEl = document.createElement("span");
      timeCurEl.className = "lf-vctl-time lf-vctl-time-cur";
      timeCurEl.textContent = "0:00";

      seekEl = document.createElement("input");
      seekEl.type = "range";
      seekEl.className = "lf-vctl-seek";
      seekEl.min = "0";
      seekEl.max = "100";
      seekEl.step = "0.1";
      seekEl.value = isLive ? "100" : "0";
      seekEl.setAttribute("aria-label", isLive ? "Time-shift" : "Seek");

      timeRemEl = document.createElement("span");
      timeRemEl.className = "lf-vctl-time lf-vctl-time-rem";
      timeRemEl.textContent = "-0:00";

      seekRow.append(timeCurEl, seekEl, timeRemEl);
      if (isLive) seekRow.hidden = true;
      bar.append(seekRow);

      const row = document.createElement("div");
      row.className = "lf-vctl-row";

      let prevEpBtn = null;
      let nextEpBtn = null;
      if (!isLive) {
        prevEpBtn = document.createElement("button");
        prevEpBtn.type = "button";
        prevEpBtn.className = "lf-vctl-btn";
        prevEpBtn.title = "Previous episode";
        prevEpBtn.setAttribute("aria-label", "Previous episode");
        prevEpBtn.innerHTML = ICONS.prevEp;
        prevEpBtn.hidden = true;
        prevEpBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          const q = state.vodQueue;
          if (q?.playAt && q.index > 0) q.playAt(q.index - 1);
          poke();
        });
        row.append(prevEpBtn);

        const backBtn = document.createElement("button");
        backBtn.type = "button";
        backBtn.className = "lf-vctl-btn lf-vctl-wide lf-vctl-skip";
        backBtn.title = "Back 10s";
        backBtn.setAttribute("aria-label", "Back 10 seconds");
        backBtn.innerHTML = `${ICONS.back10}<span style="margin-left:0.125rem;">10</span>`;
        backBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          seekToTime(getEffectiveTime() - 10);
          showSeekFlash("left", "« 10s");
          poke();
        });
        row.append(backBtn);
      }

      const playBtn = document.createElement("button");
      playBtn.type = "button";
      playBtn.className = "lf-vctl-btn";
      playBtn.title = "Play / Pause";
      playBtn.setAttribute("aria-label", "Play / Pause");
      playBtn.innerHTML = ICONS.play;
      row.append(playBtn);

      const stopOverlayBtn = document.createElement("button");
      stopOverlayBtn.type = "button";
      stopOverlayBtn.className = "lf-vctl-btn";
      stopOverlayBtn.title = "Stop";
      stopOverlayBtn.setAttribute("aria-label", "Stop");
      stopOverlayBtn.innerHTML = ICONS.stop;
      stopOverlayBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        if (isLive) {
          void stopActiveStream().then(() => {
            setStatus("Playback stopped. Pick a channel from the list to watch live.");
          });
        } else {
          void stopVodStream().then(() => {
            setVodStatus("Playback stopped. Pick a movie or series to watch.");
          });
        }
      });
      row.append(stopOverlayBtn);

      if (!isLive) {
        const fwdBtn = document.createElement("button");
        fwdBtn.type = "button";
        fwdBtn.className = "lf-vctl-btn lf-vctl-wide lf-vctl-skip";
        fwdBtn.title = "Forward 10s";
        fwdBtn.setAttribute("aria-label", "Forward 10 seconds");
        fwdBtn.innerHTML = `${ICONS.fwd10}<span style="margin-left:0.125rem;">10</span>`;
        fwdBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          seekToTime(getEffectiveTime() + 10);
          showSeekFlash("right", "10s »");
          poke();
        });
        row.append(fwdBtn);

        nextEpBtn = document.createElement("button");
        nextEpBtn.type = "button";
        nextEpBtn.className = "lf-vctl-btn";
        nextEpBtn.title = "Next episode";
        nextEpBtn.setAttribute("aria-label", "Next episode");
        nextEpBtn.innerHTML = ICONS.nextEp;
        nextEpBtn.hidden = true;
        nextEpBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          const q = state.vodQueue;
          if (q?.playAt && q.index < q.length - 1) q.playAt(q.index + 1);
          poke();
        });
        row.append(nextEpBtn);

        window.__lfSyncVodQueue = () => {
          const q = state.vodQueue;
          const hasQueue = Boolean(q && q.length > 1 && typeof q.playAt === "function");
          if (prevEpBtn) {
            prevEpBtn.hidden = !hasQueue;
            prevEpBtn.disabled = !hasQueue || q.index <= 0;
          }
          if (nextEpBtn) {
            nextEpBtn.hidden = !hasQueue;
            nextEpBtn.disabled = !hasQueue || q.index < 0 || q.index >= q.length - 1;
          }
        };
        window.__lfSyncVodQueue();
      }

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
        ratingEl = document.createElement("span");
        ratingEl.className = "lf-vctl-rating";
        ratingEl.hidden = true;
        endsAtEl = document.createElement("span");
        endsAtEl.className = "lf-vctl-ends";
        endsAtEl.hidden = true;
        row.append(ratingEl, endsAtEl);
      }

      const spacer = document.createElement("div");
      spacer.className = "lf-vctl-spacer";
      row.append(spacer);

      const getActiveMediaItem = () => {
        if (isLive) {
          return state.channels?.find((c) => String(c.Id) === String(state.selectedChannelId)) || null;
        }
        return state.vodItems?.find((v) => String(v.Id) === String(state.selectedVodId)) || null;
      };
      const bookmarksKey = () => `jellylive:bookmarks:${getApi()?.getCurrentUserId?.() || "anon"}`;
      const readBookmarks = () => {
        try {
          const parsed = JSON.parse(localStorage.getItem(bookmarksKey()) || "{}");
          return parsed && typeof parsed === "object" ? parsed : {};
        } catch {
          return {};
        }
      };
      const saveBookmark = (itemId, sec) => {
        const all = readBookmarks();
        all[String(itemId)] = { time: Math.max(0, Math.floor(sec)), savedAt: Date.now() };
        try { localStorage.setItem(bookmarksKey(), JSON.stringify(all)); } catch { /* noop */ }
      };

      const favPlayerBtn = document.createElement("button");
      favPlayerBtn.type = "button";
      favPlayerBtn.className = "lf-vctl-btn lf-vctl-fav";
      favPlayerBtn.title = "Add to favorites";
      favPlayerBtn.setAttribute("aria-label", "Add to favorites");
      const syncFavPlayerBtn = () => {
        const item = getActiveMediaItem();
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
        const item = getActiveMediaItem();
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
        poke();
      });
      row.append(favPlayerBtn);

      const volWrap = document.createElement("div");
      volWrap.className = "lf-vctl-vol-wrap";

      const muteBtn = document.createElement("button");
      muteBtn.type = "button";
      muteBtn.className = "lf-vctl-btn";
      muteBtn.title = "Volume / Mute";
      muteBtn.setAttribute("aria-label", "Volume / Mute");
      muteBtn.innerHTML = ICONS.volOn;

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
      row.append(volWrap);

      const bookmarkBtn = document.createElement("button");
      bookmarkBtn.type = "button";
      bookmarkBtn.className = "lf-vctl-btn lf-vctl-bookmark";
      bookmarkBtn.title = "Bookmark current time";
      bookmarkBtn.setAttribute("aria-label", "Bookmark current time");
      bookmarkBtn.innerHTML = ICONS.bookmark;
      const syncBookmarkBtn = () => {
        const item = getActiveMediaItem();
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
        const item = getActiveMediaItem();
        if (!item) return;
        const curSec = getEffectiveTime();
        saveBookmark(item.Id, curSec);
        syncBookmarkBtn();
        showToast(`Bookmarked "${item.Name}" at ${formatVideoTime(curSec)}.`, "info");
        poke();
      });
      row.append(bookmarkBtn);

      if (!isLive) {
        const speeds = [1, 1.25, 1.5, 2];
        const speedBtn = document.createElement("button");
        speedBtn.type = "button";
        speedBtn.className = "lf-vctl-btn lf-vctl-wide lf-vctl-speed-btn";
        speedBtn.title = "Playback speed";
        speedBtn.setAttribute("aria-label", "Playback speed");
        speedBtn.textContent = "1×";
        speedBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          const curIdx = speeds.indexOf(video.playbackRate);
          const next = speeds[(curIdx + 1) % speeds.length];
          video.playbackRate = next;
          speedBtn.textContent = `${next}×`;
          poke();
        });
        row.append(speedBtn);
      }

      const isTvDevice = Boolean(
        window.App?.layoutManager?.tv ||
        document.documentElement?.classList?.contains("layout-tv") ||
        document.body?.classList?.contains("layout-tv") ||
        /Android TV|SmartTV|Tizen|WebOS|BRAVIA|AFT|Xbox|PlayStation|CrKey|Roku|GoogleTV|AppleTV/i.test(navigator.userAgent || "")
      );
      if (!isTvDevice) {
        const castMenu = document.createElement("div");
        castMenu.className = "lf-cast-menu";
        castMenu.hidden = true;
        box.append(castMenu);

        const closeCastMenu = () => { castMenu.hidden = true; };
        const showCastHint = (msg, detail = "") => {
          setActivity("cast-hint", msg, detail || msg);
          window.setTimeout(() => clearActivity("cast-hint", msg, "", 2500, detail || msg), 2400);
        };

        const runBrowserCast = () => {
          closeCastMenu();
          if (!video.currentSrc && !video.src) {
            showCastHint("Play first to cast", "Start a channel or title before casting.");
            return;
          }
          if (video.remote && typeof video.remote.prompt === "function") {
            video.remote.prompt().catch((err) => {
              const name = err?.name || "";
              if (name === "AbortError") return;
              if (name === "NotFoundError") {
                showCastHint("No Cast devices", "No Chromecast or remote playback devices found on this network.");
              } else if (name === "NotSupportedError") {
                showCastHint("Cast unsupported", "This stream (MSE/blob) can't cast directly - use your browser menu -> Cast tab.");
              } else if (name === "InvalidStateError") {
                showCastHint("Cast unavailable", "Stream isn't ready to cast yet.");
              } else {
                showCastHint("Cast failed", err?.message || "Use your browser menu -> Cast tab.");
              }
            });
          } else if (typeof video.webkitShowPlaybackTargetPicker === "function") {
            try {
              video.webkitShowPlaybackTargetPicker();
            } catch (err) {
              showCastHint("Cast failed", err?.message || "AirPlay picker unavailable.");
            }
          } else {
            showCastHint("Cast unavailable", "Browser does not support native casting.");
          }
        };

        const castBtn = document.createElement("button");
        castBtn.type = "button";
        castBtn.className = "lf-vctl-btn";
        castBtn.title = "Cast to device";
        castBtn.setAttribute("aria-label", "Cast to device");
        castBtn.innerHTML = ICONS.cast;
        castBtn.addEventListener("click", async (ev) => {
          ev.stopPropagation();
          poke();
          if (!castMenu.hidden) {
            closeCastMenu();
            return;
          }
          castMenu.innerHTML = `<div class="lf-cast-menu-title">Cast to device</div><div class="lf-cast-menu-empty">Searching devices…</div>`;
          castMenu.hidden = false;

          let sessions = [];
          try {
            const api = getApi();
            const userId = api?.getCurrentUserId?.();
            const myDevId = api?.deviceId?.() || api?._deviceId || "";
            const url = userId ? `Sessions?ControllableByUserId=${encodeURIComponent(userId)}` : "Sessions";
            const res = await apiJson(url, { silent: true });
            sessions = (Array.isArray(res) ? res : []).filter((s) =>
              s && s.Id && s.SupportsRemoteControl !== false && (!myDevId || s.DeviceId !== myDevId)
            );
          } catch {
            sessions = [];
          }

          castMenu.replaceChildren();
          const titleEl = document.createElement("div");
          titleEl.className = "lf-cast-menu-title";
          titleEl.textContent = "Cast to device";
          castMenu.append(titleEl);

          if (!sessions.length) {
            const empty = document.createElement("div");
            empty.className = "lf-cast-menu-empty";
            empty.textContent = "No other Jellyfin devices online.";
            castMenu.append(empty);
          } else {
            for (const s of sessions) {
              const btn = document.createElement("button");
              btn.type = "button";
              btn.className = "lf-cast-menu-item";
              const devName = s.DeviceName || s.Client || "Device";
              const subText = [s.Client, s.UserName].filter(Boolean).join(" · ") || "Jellyfin client";
              const devEl = document.createElement("span");
              devEl.textContent = devName;
              const subEl2 = document.createElement("span");
              subEl2.className = "lf-cast-menu-sub";
              subEl2.textContent = subText;
              btn.append(devEl, subEl2);
              btn.addEventListener("click", async (cev) => {
                cev.stopPropagation();
                closeCastMenu();
                const currentId = isLive ? state.selectedChannelId : state.selectedVodId;
                if (!currentId) {
                  showCastHint("Play first to cast", "Start a channel or title before casting.");
                  return;
                }
                if (isDirectSourceActive()) {
                  showCastHint("Direct IPTV stream", `Direct IPTV streams can't be pushed via Jellyfin remote sessions to ${devName}. Use Browser Cast.`);
                  return;
                }
                try {
                  await apiJson(
                    `Sessions/${encodeURIComponent(s.Id)}/Playing?PlayCommand=PlayNow&ItemIds=${encodeURIComponent(currentId)}`,
                    { method: "POST", silent: true }
                  );
                  showCastHint(`Casting to ${devName}`, `Sent playback command to ${devName}.`);
                } catch (err) {
                  showCastHint("Cast failed", err?.message || `Could not cast to ${devName}.`);
                }
              });
              castMenu.append(btn);
            }
          }

          if (
            (video.remote && typeof video.remote.prompt === "function") ||
            typeof video.webkitShowPlaybackTargetPicker === "function"
          ) {
            const sep = document.createElement("div");
            sep.className = "lf-cast-menu-sep";
            castMenu.append(sep);
            const nativeBtn = document.createElement("button");
            nativeBtn.type = "button";
            nativeBtn.className = "lf-cast-menu-item";
            nativeBtn.innerHTML = `<span>Browser Cast / AirPlay…</span><span class="lf-cast-menu-sub">Chromecast &amp; local devices</span>`;
            nativeBtn.addEventListener("click", (nev) => {
              nev.stopPropagation();
              runBrowserCast();
            });
            castMenu.append(nativeBtn);
          }
        });
        document.addEventListener("click", (ev) => {
          if (!castMenu.hidden && !castMenu.contains(ev.target) && ev.target !== castBtn && !castBtn.contains(ev.target)) {
            closeCastMenu();
          }
        });
        document.addEventListener("keydown", (ev) => {
          if (ev.key === "Escape" && !castMenu.hidden) closeCastMenu();
        });
        row.append(castBtn);
      }

      const supportsStdPip = Boolean(document.pictureInPictureEnabled && typeof video.requestPictureInPicture === "function");
      const supportsWebkitPip = Boolean(
        typeof video.webkitSupportsPresentationMode === "function" &&
        video.webkitSupportsPresentationMode("picture-in-picture") &&
        typeof video.webkitSetPresentationMode === "function"
      );
      if (supportsStdPip || supportsWebkitPip) {
        const pipBtn = document.createElement("button");
        pipBtn.type = "button";
        pipBtn.className = "lf-vctl-btn";
        pipBtn.title = "Picture in Picture";
        pipBtn.setAttribute("aria-label", "Picture in Picture");
        pipBtn.innerHTML = ICONS.pip;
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
        row.append(pipBtn);
      }

      const aspectModes = [
        { key: "fit", label: "Fit", cls: "lf-aspect-fit", fit: "contain" },
        { key: "fill", label: "Fill (crop)", cls: "lf-aspect-fill", fit: "cover" },
        { key: "stretch", label: "Stretch", cls: "lf-aspect-stretch", fit: "fill" },
      ];
      const speedModes = [0.5, 0.75, 1, 1.25, 1.5, 2];
      let aspectIdx = 0;

      const settingsBtn = document.createElement("button");
      settingsBtn.type = "button";
      settingsBtn.className = "lf-vctl-btn";
      settingsBtn.title = "Player settings";
      settingsBtn.setAttribute("aria-label", "Player settings");
      settingsBtn.setAttribute("aria-expanded", "false");
      settingsBtn.innerHTML = ICONS.sliders;

      const settingsPanel = document.createElement("div");
      settingsPanel.className = "lf-vctl-settings";
      settingsPanel.hidden = true;
      settingsPanel.setAttribute("role", "dialog");
      settingsPanel.setAttribute("aria-label", "Player settings");
      settingsPanel.addEventListener("click", (ev) => ev.stopPropagation());

      const stHead = document.createElement("div");
      stHead.className = "lf-vctl-st-head";
      const stTitle = document.createElement("span");
      stTitle.textContent = "Settings";
      const stClose = document.createElement("button");
      stClose.type = "button";
      stClose.className = "lf-vctl-st-close";
      stClose.title = "Close settings";
      stClose.setAttribute("aria-label", "Close settings");
      stClose.innerHTML = ICONS.close;
      stHead.append(stTitle, stClose);

      const imgLabel = document.createElement("div");
      imgLabel.className = "lf-vctl-st-label";
      imgLabel.innerHTML = '<span class="lf-vctl-st-dot"></span>IMAGE';

      const imgList = document.createElement("div");
      imgList.className = "lf-vctl-st-list";
      const imgBtns = aspectModes.map((mode, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "lf-vctl-st-item";
        const lbl = document.createElement("span");
        lbl.textContent = mode.label;
        const chk = document.createElement("span");
        chk.className = "lf-vctl-st-check";
        chk.innerHTML = ICONS.check;
        btn.append(lbl, chk);
        btn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          aspectIdx = idx;
          applyAspect();
        });
        imgList.append(btn);
        return btn;
      });

      const applyAspect = () => {
        const mode = aspectModes[aspectIdx];
        aspectModes.forEach((m) => video.classList.remove(m.cls));
        video.classList.add(mode.cls);
        video.style.setProperty("object-fit", mode.fit, "important");
        imgBtns.forEach((btn, idx) => {
          const active = idx === aspectIdx;
          btn.classList.toggle("active", active);
          btn.setAttribute("aria-checked", active ? "true" : "false");
        });
      };

      const spdLabel = document.createElement("div");
      spdLabel.className = "lf-vctl-st-label";
      spdLabel.innerHTML = '<span class="lf-vctl-st-dot"></span>PLAYBACK SPEED';

      const spdRow = document.createElement("div");
      spdRow.className = "lf-vctl-st-speeds";
      const spdBtns = speedModes.map((rate) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "lf-vctl-st-speed";
        btn.textContent = `${rate}×`;
        btn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          video.playbackRate = rate;
          syncSpeed();
        });
        spdRow.append(btn);
        return { rate, btn };
      });

      const syncSpeed = () => {
        const cur = Number(video.playbackRate) || 1;
        spdBtns.forEach(({ rate, btn }) => {
          btn.classList.toggle("active", Math.abs(cur - rate) < 0.01);
        });
      };

      const qualLabel = document.createElement("div");
      qualLabel.className = "lf-vctl-st-label";
      qualLabel.innerHTML = '<span class="lf-vctl-st-dot"></span>QUALITY';

      const qualList = document.createElement("div");
      qualList.className = "lf-vctl-st-list";

      const getActiveHls = () => (isLive ? state.hls : state.vodHls);
      const syncQualityMenu = () => {
        qualList.replaceChildren();
        const hls = getActiveHls();
        const levels = Array.isArray(hls?.levels) ? hls.levels : [];
        if (!hls || levels.length === 0) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "lf-vctl-st-item active";
          btn.disabled = true;
          btn.innerHTML = `<span>Auto (Direct)</span><span class="lf-vctl-st-check">${ICONS.check}</span>`;
          qualList.append(btn);
          return;
        }
        const curLevel = Number(hls.currentLevel);
        const makeQualBtn = (label, levelIdx) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "lf-vctl-st-item";
          const isActive = levelIdx === -1 ? (curLevel < 0 || hls.autoLevelEnabled) : (!hls.autoLevelEnabled && curLevel === levelIdx);
          btn.classList.toggle("active", isActive);
          btn.setAttribute("aria-checked", isActive ? "true" : "false");
          btn.innerHTML = `<span>${label}</span><span class="lf-vctl-st-check">${ICONS.check}</span>`;
          btn.addEventListener("click", (ev) => {
            ev.stopPropagation();
            hls.currentLevel = levelIdx;
            syncQualityMenu();
          });
          return btn;
        };
        qualList.append(makeQualBtn("Auto", -1));
        levels.forEach((lvl, idx) => {
          const h = lvl?.height ? `${lvl.height}p` : `Level ${idx + 1}`;
          const br = lvl?.bitrate ? ` (${Math.round(lvl.bitrate / 1000)} kbps)` : "";
          qualList.append(makeQualBtn(`${h}${br}`, idx));
        });
      };

      const infoOverlay = document.createElement("div");
      infoOverlay.className = "lf-vctl-info";
      infoOverlay.hidden = true;
      infoOverlay.addEventListener("click", (ev) => ev.stopPropagation());
      const infoClose = document.createElement("button");
      infoClose.type = "button";
      infoClose.className = "lf-vctl-st-close lf-vctl-info-close";
      infoClose.title = "Close playback info";
      infoClose.setAttribute("aria-label", "Close playback info");
      infoClose.innerHTML = ICONS.close;
      const infoBody = document.createElement("div");
      infoBody.className = "lf-vctl-info-body";
      infoOverlay.append(infoClose, infoBody);
      box.append(infoOverlay);

      let infoTimer = null;
      const renderPlaybackInfo = () => {
        const hls = getActiveHls();
        const mode = hls ? "HLS" : (isLive && state.mpegts ? "MPEG-TS" : "Direct");
        const res = video.videoWidth && video.videoHeight ? `${video.videoWidth}×${video.videoHeight}` : "—";
        const buffered = video.buffered && video.buffered.length > 0
          ? Math.max(0, video.buffered.end(video.buffered.length - 1) - video.currentTime).toFixed(1) + "s"
          : "0.0s";
        let liveDelay = "—";
        if (isLive && video.seekable && video.seekable.length > 0) {
          const end = video.seekable.end(video.seekable.length - 1);
          liveDelay = `${Math.max(0, end - video.currentTime).toFixed(1)}s`;
        }
        const lvl = hls?.levels?.[hls.currentLevel];
        const bitrate = lvl?.bitrate ? `${Math.round(lvl.bitrate / 1000)} kbps` : "—";
        const item = getActiveMediaItem();
        const bm = item ? readBookmarks()[String(item.Id)] : null;
        const rows = [
          ["Mode", mode],
          ["Resolution", res],
          ["Bitrate", bitrate],
          ["Buffer", buffered],
          ["Speed", `${Number(video.playbackRate || 1)}×`],
          ["Aspect", aspectModes[aspectIdx]?.label || "Fit"],
          isLive ? ["Behind Live", liveDelay] : ["Time", `${formatVideoTime(getEffectiveTime())} / ${formatVideoTime(getEffectiveDuration())}`],
          ["Bookmark", bm ? formatVideoTime(bm.time) : "—"],
        ];
        infoBody.innerHTML = rows.map(([k, v]) => `<div class="lf-vctl-info-row"><span>${k}</span><strong>${v}</strong></div>`).join("");
      };

      const infoToggleBtn = document.createElement("button");
      infoToggleBtn.type = "button";
      infoToggleBtn.className = "lf-vctl-st-item";
      infoToggleBtn.innerHTML = `<span>Playback Info</span><span class="lf-vctl-st-check">${ICONS.info}</span>`;
      const stopInfoTimer = () => {
        if (infoTimer) { window.clearInterval(infoTimer); infoTimer = null; }
      };
      infoToggleBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const show = infoOverlay.hidden;
        infoOverlay.hidden = !show;
        infoToggleBtn.classList.toggle("active", show);
        stopInfoTimer();
        if (show) {
          renderPlaybackInfo();
          infoTimer = window.setInterval(renderPlaybackInfo, 1000);
          closeSettings();
        }
      });
      infoClose.addEventListener("click", (ev) => {
        ev.stopPropagation();
        infoOverlay.hidden = true;
        infoToggleBtn.classList.remove("active");
        stopInfoTimer();
      });

      video.addEventListener("ratechange", syncSpeed);
      applyAspect();
      syncSpeed();

      if (isLive) {
        spdLabel.hidden = true;
        spdRow.hidden = true;
      }
      settingsPanel.append(stHead, imgLabel, imgList, spdLabel, spdRow, qualLabel, qualList, infoToggleBtn);
      box.append(settingsPanel);

      const closeSettings = () => {
        if (settingsPanel.hidden) return;
        settingsPanel.hidden = true;
        settingsBtn.setAttribute("aria-expanded", "false");
      };
      const toggleSettings = (ev) => {
        ev.stopPropagation();
        const open = settingsPanel.hidden;
        settingsPanel.hidden = !open;
        settingsBtn.setAttribute("aria-expanded", open ? "true" : "false");
        if (open) {
          syncSpeed();
          syncQualityMenu();
          syncFavPlayerBtn();
          syncBookmarkBtn();
          box.classList.add("lf-vctl-active");
          box.classList.remove("lf-vctl-idle");
        }
      };

      settingsBtn.addEventListener("click", toggleSettings);
      stClose.addEventListener("click", (ev) => {
        ev.stopPropagation();
        closeSettings();
      });
      document.addEventListener("click", (ev) => {
        if (!settingsPanel.hidden && !settingsPanel.contains(ev.target) && ev.target !== settingsBtn && !settingsBtn.contains(ev.target)) {
          closeSettings();
        }
      });
      document.addEventListener("keydown", (ev) => {
        if (ev.key === "Escape" && !settingsPanel.hidden) closeSettings();
      });

      row.append(settingsBtn);

      const fsBtn = document.createElement("button");
      fsBtn.type = "button";
      fsBtn.className = "lf-vctl-btn";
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
          poke();
        }
        syncFsBtn();
      });
      document.addEventListener("webkitfullscreenchange", syncFsBtn);
      row.append(fsBtn);

      bar.append(row);
      box.append(bar);

      let idleTimer = null;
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
      const syncVol = () => {
        const muted = video.muted || video.volume === 0;
        const val = muted ? 0 : video.volume;
        muteBtn.innerHTML = muted ? ICONS.volOff : ICONS.volOn;
        volEl.value = String(val);
        volPct.textContent = `${Math.round(val * 100)}%`;
      };
      const getEffectiveDuration = () => {
        const known = Number(video.dataset.lfKnownDuration);
        if (Number.isFinite(known) && known > 0) return known;
        return Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
      };
      const getEffectiveTime = () => {
        const offset = Number(video.dataset.lfSeekOffset) || 0;
        const cur = Number.isFinite(video.currentTime) ? video.currentTime : 0;
        return offset + cur;
      };
      const seekToTime = (targetSec) => {
        const dur = getEffectiveDuration();
        const clamped = Math.max(0, dur > 0 ? Math.min(dur, targetSec) : targetSec);
        const aacBase = video.dataset.lfAacBaseUrl;
        if (aacBase) {
          const startAt = Math.floor(clamped);
          video.dataset.lfSeekOffset = String(startAt);
          video.src = startAt > 0 ? `${aacBase}&start=${startAt}` : aacBase;
          void video.play().catch(() => {});
        } else {
          video.currentTime = clamped;
        }
      };

      let isDraggingSeek = false;
      let lastSeenVodDur = 0;
      let vodDurGrowthCount = 0;
      video.addEventListener("loadstart", () => {
        lastSeenVodDur = 0;
        vodDurGrowthCount = 0;
      });
      const syncTime = () => {
        syncFavPlayerBtn();
        syncBookmarkBtn();
        if (isLive) {
          if (video.seekable && video.seekable.length > 0 && seekEl) {
            const start = video.seekable.start(0);
            const end = video.seekable.end(video.seekable.length - 1);
            const span = end - start;
            if (Number.isFinite(span) && span > 2) {
              seekRow.hidden = false;
              const behind = Math.max(0, end - video.currentTime);
              if (!isDraggingSeek) {
                const pct = ((video.currentTime - start) / span) * 100;
                seekEl.value = String(Math.max(0, Math.min(100, pct)));
                if (timeCurEl) timeCurEl.textContent = formatVideoTime(Math.max(0, video.currentTime - start));
                if (timeRemEl) timeRemEl.textContent = `-${formatVideoTime(behind)}`;
              }
              if (livePillBtn) {
                const isBehind = behind > 3;
                livePillBtn.classList.toggle("behind", isBehind);
                livePillBtn.textContent = isBehind ? `LIVE -${formatVideoTime(behind)}` : "LIVE";
              }
            } else {
              seekRow.hidden = true;
              if (livePillBtn) {
                livePillBtn.classList.remove("behind");
                livePillBtn.textContent = "LIVE";
              }
            }
          }
          return;
        }
        if (!seekEl) return;
        const rawDur = getEffectiveDuration();
        if (!(Number(video.dataset.lfKnownDuration) > 0) && rawDur > 0) {
          if (lastSeenVodDur > 0 && rawDur > lastSeenVodDur + 0.2 && rawDur < 600) {
            vodDurGrowthCount++;
            if (vodDurGrowthCount >= 2) video.dataset.lfUnknownDuration = "1";
          }
          lastSeenVodDur = rawDur;
        }
        const unknownDur = video.dataset.lfUnknownDuration === "1" && !(Number(video.dataset.lfKnownDuration) > 0);
        const dur = unknownDur ? 0 : rawDur;
        const cur = getEffectiveTime();
        const rem = Math.max(0, dur - cur);
        if (!isDraggingSeek) {
          seekEl.value = dur > 0 ? String(Math.min(100, (cur / dur) * 100)) : "0";
          if (timeCurEl) timeCurEl.textContent = formatVideoTime(cur);
          if (timeRemEl) timeRemEl.textContent = dur > 0 ? `-${formatVideoTime(rem)}` : "";
        }
        let hasRating = false;
        let hasEnds = false;
        if (ratingEl) {
          const item = getActiveMediaItem();
          const rawRating = Number(item?.CommunityRating ?? item?.__tmdb?.rating ?? item?.__tmdb?.Rating);
          if (Number.isFinite(rawRating) && rawRating > 0) {
            hasRating = true;
            const html = `${ICONS.starFilled}<span>${rawRating.toFixed(1)}</span>`;
            ratingEl.hidden = false;
            ratingEl.innerHTML = html;
            metaRatingEl.hidden = false;
            metaRatingEl.innerHTML = html;
          } else {
            ratingEl.hidden = true;
            metaRatingEl.hidden = true;
          }
        }
        if (endsAtEl) {
          if (dur > 0 && rem > 0) {
            hasEnds = true;
            const endDt = new Date(Date.now() + rem * 1000);
            const txt = `Ends at ${endDt.getHours()}:${String(endDt.getMinutes()).padStart(2, "0")}`;
            endsAtEl.hidden = false;
            endsAtEl.textContent = txt;
            metaEndsEl.hidden = false;
            metaEndsEl.textContent = txt;
          } else {
            endsAtEl.hidden = true;
            metaEndsEl.hidden = true;
          }
        }
        metaRow.hidden = !(hasRating || hasEnds);
      };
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

      playBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        if (video.paused || video.ended) void video.play().catch(() => {});
        else video.pause();
        poke();
      });
      const closeVolPop = () => volWrap.classList.remove("open");
      muteBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const isCoarse = window.matchMedia?.("(pointer: coarse)").matches;
        if (isCoarse && !volWrap.classList.contains("open")) {
          volWrap.classList.add("open");
          poke();
          return;
        }
        video.muted = !video.muted;
        if (!video.muted && video.volume === 0) video.volume = 0.7;
        syncVol();
        poke();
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
        try { localStorage.setItem("jellylive:volume", String(v)); } catch { /* noop */ }
        syncVol();
        poke();
      });
      if (seekEl) {
        seekEl.addEventListener("pointerdown", () => { isDraggingSeek = true; });
        seekEl.addEventListener("input", () => {
          isDraggingSeek = true;
          if (isLive && video.seekable && video.seekable.length > 0 && livePillBtn) {
            const start = video.seekable.start(0);
            const end = video.seekable.end(video.seekable.length - 1);
            const preview = start + (Number(seekEl.value) / 100) * (end - start);
            const behind = Math.max(0, end - preview);
            livePillBtn.textContent = behind > 3 ? `LIVE -${formatVideoTime(behind)}` : "LIVE";
            poke();
            return;
          }
          const dur = getEffectiveDuration();
          if (dur > 0) {
            const preview = (Number(seekEl.value) / 100) * dur;
            if (timeCurEl) timeCurEl.textContent = formatVideoTime(preview);
            if (timeRemEl) timeRemEl.textContent = `-${formatVideoTime(Math.max(0, dur - preview))}`;
          }
          poke();
        });
        seekEl.addEventListener("change", () => {
          isDraggingSeek = false;
          if (isLive && video.seekable && video.seekable.length > 0) {
            const start = video.seekable.start(0);
            const end = video.seekable.end(video.seekable.length - 1);
            const target = start + (Number(seekEl.value) / 100) * (end - start);
            video.currentTime = Math.max(start, Math.min(end - 0.5, target));
            poke();
            return;
          }
          const dur = getEffectiveDuration();
          if (dur > 0) {
            seekToTime((Number(seekEl.value) / 100) * dur);
          }
          poke();
        });
      }

      video.addEventListener("click", () => {
        poke();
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
        seekToTime(getEffectiveTime() + deltaSec);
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
            poke();
          }
        } else if (rel > 0.65) {
          if (seekRelative(10)) {
            showSeekFlash("right", "10s »");
            poke();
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
      video.addEventListener("play", syncPlay);
      video.addEventListener("pause", syncPlay);
      video.addEventListener("ended", syncPlay);
      video.addEventListener("volumechange", syncVol);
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
      syncVol();
      syncTime();
    }

    attachVideoControls(rootEl.querySelector("#lf-video"), { isLive: true });
    attachVideoControls(rootEl.querySelector("#lf-vod-video"), { isLive: false });
    syncVideoPlayerMode();
    rootEl.querySelector("#lf-btn-home").addEventListener("click", () => {
      void stopActiveStream();
      void stopVodStream();
      window.location.hash = "#/home";
    });
    rootEl.querySelector("#lf-btn-classic").addEventListener("click", () => {
      state.classicOverride = true;
      state.manualOpen = false;
      void stopActiveStream();
      void stopVodStream();
      closeSettingsModal();
      if (/^#!?\/jellylive(?:$|[/?#])/i.test(window.location.hash || "")) {
        window.location.hash = "#/livetv";
      }
      syncVisibility();
    });
    rootEl.querySelector("#lf-btn-refresh").addEventListener("click", () => {
      void refreshActiveTab();
    });
    rootEl.querySelector("#lf-btn-filter").addEventListener("click", () => {
      if (typeof window.__lfOpenUserFilterModal === "function") void window.__lfOpenUserFilterModal();
    });

    rootEl.querySelector("#lf-btn-settings").addEventListener("click", () => {
      openSettingsModal();
    });

    window.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") {
      const fake = document.querySelector(".lf-fake-fullscreen");
      if (fake) {
        fake.classList.remove("lf-fake-fullscreen");
        document.body.classList.remove("lf-fs-lock");
        return;
      }
    }
      if (!rootEl || rootEl.hidden) return;
      if (ev.key === "Escape" && settingsModalEl && !settingsModalEl.hidden) {
        closeSettingsModal();
        return;
      }
      if (ev.key === "Escape" && detailsModalEl && !detailsModalEl.hidden) {
        closeDetailsModal();
        return;
      }
      const tag = (document.activeElement?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (ev.key === " " || ev.code === "Space") {
        if (tag === "button" || tag === "a") return;
        const activeVideo = rootEl.querySelector(state.activeTab === TAB_LIVE ? "#lf-video" : "#lf-vod-video");
        if (activeVideo && (activeVideo.currentSrc || activeVideo.src)) {
          ev.preventDefault();
          if (activeVideo.paused || activeVideo.ended) void activeVideo.play().catch(() => {});
          else activeVideo.pause();
          const box = activeVideo.closest(".lf-player-box");
          if (box) {
            box.classList.add("lf-vctl-active");
            box.classList.remove("lf-vctl-idle");
          }
        }
        return;
      }
      if (ev.key === "/") {
        ev.preventDefault();
        rootEl.querySelector("#lf-search")?.focus();
      } else if (state.activeTab === TAB_LIVE && ev.key === "ArrowUp") {
        ev.preventDefault();
        zap(-1);
      } else if (state.activeTab === TAB_LIVE && ev.key === "ArrowDown") {
        ev.preventDefault();
        zap(1);
      } else if (ev.key.toLowerCase() === "f") {
        const fsBtnEl = rootEl.querySelector(state.activeTab === TAB_LIVE ? "#lf-btn-fs" : "#lf-vod-btn-fs");
        fsBtnEl?.click();
      }
    });

    window.addEventListener("beforeunload", () => {
      void stopActiveStream();
      void stopVodStream();
    });
  }

