  // Cast menu: other Jellyfin devices, or the browser's own Chromecast / AirPlay
  function isTvBrowser() {
    return Boolean(
      window.App?.layoutManager?.tv ||
      document.documentElement?.classList?.contains("layout-tv") ||
      document.body?.classList?.contains("layout-tv") ||
      /Android TV|SmartTV|Tizen|WebOS|BRAVIA|AFT|Xbox|PlayStation|CrKey|Roku|GoogleTV|AppleTV/i.test(navigator.userAgent || "")
    );
  }

  function createCastButton(video, box, isLive, onUse) {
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

    const castBtn = controlButton({ icon: ICONS.cast, title: "Cast to device" });
    castBtn.addEventListener("click", async (ev) => {
      ev.stopPropagation();
      onUse();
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
    return castBtn;
  
  }
