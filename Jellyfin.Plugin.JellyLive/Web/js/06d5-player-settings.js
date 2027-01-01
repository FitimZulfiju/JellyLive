  function activeHls(isLive) {
    return isLive ? state.hls : state.vodHls;
  }

  // Player settings panel: picture size, speed, quality and playback info
  function createPlayerSettingsButton(video, box, isLive, onOpen) {
    const aspectModes = [
      { key: "fit", label: "Fit", cls: "lf-aspect-fit", fit: "contain" },
      { key: "fill", label: "Fill (crop)", cls: "lf-aspect-fill", fit: "cover" },
      { key: "stretch", label: "Stretch", cls: "lf-aspect-stretch", fit: "fill" },
    ];
    const speedModes = [0.5, 0.75, 1, 1.25, 1.5, 2];
    let aspectIdx = 0;

    const settingsBtn = controlButton({ icon: ICONS.sliders, title: "Player settings" });
    settingsBtn.setAttribute("aria-expanded", "false");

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

    const syncQualityMenu = () => {
      qualList.replaceChildren();
      const hls = activeHls(isLive);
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

    const infoToggleBtn = createPlaybackInfoButton(video, box, isLive, () => aspectModes[aspectIdx]?.label || "Fit", () => closeSettings());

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
        onOpen();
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

    return settingsBtn;
  }

  // Overlay with technical details of what is playing, updated every second
  function createPlaybackInfoButton(video, box, isLive, aspectLabel, onShow) {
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
      const hls = activeHls(isLive);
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
      const item = activeMediaItem(isLive);
      const bm = item ? readBookmarks()[String(item.Id)] : null;
      const rows = [
        ["Mode", mode],
        ["Resolution", res],
        ["Bitrate", bitrate],
        ["Buffer", buffered],
        ["Speed", `${Number(video.playbackRate || 1)}×`],
        ["Aspect", aspectLabel()],
        isLive ? ["Behind Live", liveDelay] : ["Time", `${formatVideoTime(mediaTime(video))} / ${formatVideoTime(mediaDuration(video))}`],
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
        onShow();
      }
    });
    infoClose.addEventListener("click", (ev) => {
      ev.stopPropagation();
      infoOverlay.hidden = true;
      infoToggleBtn.classList.remove("active");
      stopInfoTimer();
    });

    return infoToggleBtn;
  }
