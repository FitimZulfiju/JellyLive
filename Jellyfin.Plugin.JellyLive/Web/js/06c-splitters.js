  // Every splitter of the viewer: position kept in localStorage, panes can be collapsed
  function wireSplitters() {
    wireLiveSplitters();
    wireEpgSplitters();
    wireVodSplitter();
    bindHorizontalSplitter(rootEl.querySelector("#lf-live-stage"), rootEl.querySelector("#lf-live-hsplit"), "jellylive:liveStageSplit", 66);
    bindHorizontalSplitter(rootEl.querySelector("#lf-vod-stage"), rootEl.querySelector("#lf-vod-hsplit"), "jellylive:vodStageSplit", 66);
  }

  // Drag a splitter handle; a double-click puts it back
  function wireSplitterDrag(handleEl, onDrag, onReset) {
    handleEl.addEventListener("dblclick", onReset);
    handleEl.addEventListener("pointerdown", (ev) => {
      ev.preventDefault();
      handleEl.classList.add("dragging");
      handleEl.setPointerCapture(ev.pointerId);
      const onUp = () => {
        handleEl.classList.remove("dragging");
        handleEl.removeEventListener("pointermove", onDrag);
        handleEl.removeEventListener("pointerup", onUp);
        handleEl.removeEventListener("pointercancel", onUp);
      };
      handleEl.addEventListener("pointermove", onDrag);
      handleEl.addEventListener("pointerup", onUp);
      handleEl.addEventListener("pointercancel", onUp);
    });
  }

  // A small arrow on a splitter that must not start a drag
  function wireSplitterButton(btn, onClick) {
    btn.addEventListener("pointerdown", (ev) => ev.stopPropagation());
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      onClick();
    });
  }

  // Live TV: categories | channels | player
  function wireLiveSplitters() {
    const liveMain = rootEl.querySelector("#lf-live-main");
    const liveCatPane = rootEl.querySelector("#lf-live-cat-pane");
    const liveChPane = rootEl.querySelector("#lf-live-ch-pane");
    const liveStage = rootEl.querySelector("#lf-live-stage");
    const liveSplit1 = rootEl.querySelector("#lf-live-split-1");
    const liveSplit2 = rootEl.querySelector("#lf-live-split-2");

    const liveLayout = {
      catW: Math.max(140, Math.min(380, parseFloat(localStorage.getItem("jellylive:liveCatW") || "230") || 230)),
      chW: Math.max(220, Math.min(620, parseFloat(localStorage.getItem("jellylive:liveChW") || "340") || 340)),
      catCollapsed: false,
      chCollapsed: false,
      stageCollapsed: false,
    };

    const applyLiveLayout = () => {
      liveMain.style.setProperty("--lf-live-cat-w", liveLayout.catCollapsed ? "0px" : `${liveLayout.catW}px`);
      liveMain.style.setProperty(
        "--lf-live-ch-w",
        liveLayout.chCollapsed ? "0px" : liveLayout.stageCollapsed ? "minmax(0, 1fr)" : `${liveLayout.chW}px`
      );
      liveMain.style.setProperty("--lf-live-stage-w", liveLayout.stageCollapsed ? "0px" : "minmax(0, 1fr)");

      liveCatPane.classList.toggle("lf-pane-collapsed", liveLayout.catCollapsed);
      liveChPane.classList.toggle("lf-pane-collapsed", liveLayout.chCollapsed);
      liveStage.classList.toggle("lf-pane-collapsed", liveLayout.stageCollapsed);

      const s1L = liveSplit1.querySelector('[data-side="left"]');
      const s1R = liveSplit1.querySelector('[data-side="right"]');
      const s2L = liveSplit2.querySelector('[data-side="left"]');
      const s2R = liveSplit2.querySelector('[data-side="right"]');

      s1L.textContent = liveLayout.catCollapsed ? "›" : "‹";
      s1L.classList.toggle("active", liveLayout.catCollapsed);
      s1R.textContent = liveLayout.chCollapsed ? "‹" : "›";
      s1R.classList.toggle("active", liveLayout.chCollapsed);
      s2L.textContent = liveLayout.chCollapsed ? "›" : "‹";
      s2L.classList.toggle("active", liveLayout.chCollapsed);
      s2R.textContent = liveLayout.stageCollapsed ? "‹" : "›";
      s2R.classList.toggle("active", liveLayout.stageCollapsed);
    };
    applyLiveLayout();

    const wireSplitBtn = (btn, handler) => wireSplitterButton(btn, () => { handler(); applyLiveLayout(); });

    wireSplitBtn(liveSplit1.querySelector('[data-side="left"]'), () => {
      liveLayout.catCollapsed = !liveLayout.catCollapsed;
    });
    wireSplitBtn(liveSplit1.querySelector('[data-side="right"]'), () => {
      liveLayout.chCollapsed = !liveLayout.chCollapsed;
      if (liveLayout.chCollapsed) liveLayout.stageCollapsed = false;
    });
    wireSplitBtn(liveSplit2.querySelector('[data-side="left"]'), () => {
      liveLayout.chCollapsed = !liveLayout.chCollapsed;
      if (liveLayout.chCollapsed) liveLayout.stageCollapsed = false;
    });
    wireSplitBtn(liveSplit2.querySelector('[data-side="right"]'), () => {
      liveLayout.stageCollapsed = !liveLayout.stageCollapsed;
      if (liveLayout.stageCollapsed) liveLayout.chCollapsed = false;
    });

    const wireLiveDrag = (handleEl, onDrag, onReset) => wireSplitterDrag(
      handleEl,
      (ev) => { onDrag(ev); applyLiveLayout(); },
      () => { onReset(); applyLiveLayout(); }
    );

    wireLiveDrag(
      liveSplit1,
      (ev) => {
        liveLayout.catCollapsed = false;
        liveLayout.catW = Math.max(140, Math.min(380, Math.round(ev.clientX - liveMain.getBoundingClientRect().left)));
        storeLocal("jellylive:liveCatW", String(liveLayout.catW));
      },
      () => {
        liveLayout.catCollapsed = false;
        liveLayout.catW = 230;
        storeLocal("jellylive:liveCatW", "230");
      }
    );

    wireLiveDrag(
      liveSplit2,
      (ev) => {
        liveLayout.chCollapsed = false;
        liveLayout.stageCollapsed = false;
        const catRight = liveCatPane.getBoundingClientRect().right + 6;
        liveLayout.chW = Math.max(220, Math.min(620, Math.round(ev.clientX - catRight)));
        storeLocal("jellylive:liveChW", String(liveLayout.chW));
      },
      () => {
        liveLayout.chCollapsed = false;
        liveLayout.stageCollapsed = false;
        liveLayout.chW = 340;
        storeLocal("jellylive:liveChW", "340");
      }
    );
  }

  // EPG: categories | channel column, both sized automatically until moved
  function wireEpgSplitters() {
    const epgShell = rootEl.querySelector("#lf-epg-shell");
    const epgCatPane = rootEl.querySelector("#lf-epg-cat-pane");
    const epgSplit1 = rootEl.querySelector("#lf-epg-split-1");
    const epgStage = rootEl.querySelector("#lf-epg-stage");
    const epgChSplitter = rootEl.querySelector("#lf-epg-ch-splitter");

    const savedEpgCatW = parseFloat(localStorage.getItem("jellylive:epgCatW") || "");
    const savedEpgChW = parseFloat(localStorage.getItem("jellylive:epgChW") || "");
    const epgLayout = {
      catW: Number.isFinite(savedEpgCatW) ? Math.max(140, Math.min(420, savedEpgCatW)) : null,
      chW: Number.isFinite(savedEpgChW) ? Math.max(150, Math.min(440, savedEpgChW)) : null,
      catCollapsed: false,
      chCollapsed: false,
    };

    const applyEpgLayout = () => {
      if (epgLayout.catCollapsed) {
        epgShell.style.setProperty("--lf-epg-cat-w", "0px");
      } else if (epgLayout.catW !== null) {
        epgShell.style.setProperty("--lf-epg-cat-w", `${epgLayout.catW}px`);
      } else {
        epgShell.style.setProperty("--lf-epg-cat-w", "minmax(160px, max-content)");
      }
      epgCatPane.classList.toggle("lf-pane-collapsed", epgLayout.catCollapsed);

      const autoChW = parseFloat(epgStage.dataset.autoChW || "220") || 220;
      const effectiveChW = epgLayout.chCollapsed ? 0 : (epgLayout.chW !== null ? epgLayout.chW : autoChW);
      epgStage.classList.toggle("lf-epg-ch-collapsed", epgLayout.chCollapsed);
      epgStage.style.setProperty("--lf-epg-ch-w", `${effectiveChW}px`);

      const catToggle = epgSplit1.querySelector('[data-side="left"]');
      if (catToggle) {
        catToggle.textContent = epgLayout.catCollapsed ? "›" : "‹";
        catToggle.classList.toggle("active", epgLayout.catCollapsed);
      }
      const chToggle = epgChSplitter.querySelector('[data-side="left"]');
      if (chToggle) {
        chToggle.textContent = epgLayout.chCollapsed ? "›" : "‹";
        chToggle.classList.toggle("active", epgLayout.chCollapsed);
      }
    };
    applyEpgLayout();

    const wireEpgDrag = (handleEl, onDrag, onReset) => wireSplitterDrag(
      handleEl,
      (ev) => { onDrag(ev); applyEpgLayout(); },
      () => { onReset(); applyEpgLayout(); }
    );

    wireSplitterButton(epgSplit1.querySelector('[data-side="left"]'), () => {
      epgLayout.catCollapsed = !epgLayout.catCollapsed;
      applyEpgLayout();
    });

    wireSplitterButton(epgChSplitter.querySelector('[data-side="left"]'), () => {
      epgLayout.chCollapsed = !epgLayout.chCollapsed;
      applyEpgLayout();
    });

    wireEpgDrag(
      epgSplit1,
      (ev) => {
        epgLayout.catCollapsed = false;
        epgLayout.catW = Math.max(140, Math.min(420, Math.round(ev.clientX - epgShell.getBoundingClientRect().left)));
        storeLocal("jellylive:epgCatW", String(epgLayout.catW));
      },
      () => {
        epgLayout.catCollapsed = false;
        epgLayout.catW = null;
        try { localStorage.removeItem("jellylive:epgCatW"); } catch { /* noop */ }
      }
    );

    wireEpgDrag(
      epgChSplitter,
      (ev) => {
        epgLayout.chCollapsed = false;
        epgLayout.chW = Math.max(150, Math.min(440, Math.round(ev.clientX - epgStage.getBoundingClientRect().left)));
        storeLocal("jellylive:epgChW", String(epgLayout.chW));
      },
      () => {
        epgLayout.chCollapsed = false;
        epgLayout.chW = null;
        try { localStorage.removeItem("jellylive:epgChW"); } catch { /* noop */ }
      }
    );
  }

  // VOD: titles | player, 50/50 by default
  function wireVodSplitter() {
    const vodMain = rootEl.querySelector("#lf-vod-main");
    const vodPane = rootEl.querySelector("#lf-vod-pane");
    const vodStage = rootEl.querySelector("#lf-vod-stage");
    const splitter = rootEl.querySelector("#lf-vod-splitter");
    const vodLeftBtn = splitter.querySelector('[data-side="left"]');
    const vodRightBtn = splitter.querySelector('[data-side="right"]');
    let vodLastSplit = 50;
    let vodCollapsedSide = null; // null | "left" | "right"

    const savedSplit = parseFloat(localStorage.getItem("jellylive:vodSplit") || "50");
    if (Number.isFinite(savedSplit) && savedSplit >= 22 && savedSplit <= 78) {
      vodLastSplit = savedSplit;
    }

    const applyVodSplit = (collapsedSide, pct = vodLastSplit) => {
      vodCollapsedSide = collapsedSide;
      if (collapsedSide === null) vodLastSplit = pct;

      if (collapsedSide === "left") {
        vodMain.style.setProperty("--lf-vod-split", "0px");
        vodMain.style.setProperty("--lf-vod-stage", "minmax(0, 1fr)");
      } else if (collapsedSide === "right") {
        vodMain.style.setProperty("--lf-vod-split", "minmax(0, 1fr)");
        vodMain.style.setProperty("--lf-vod-stage", "0px");
      } else {
        vodMain.style.setProperty("--lf-vod-split", `${vodLastSplit}%`);
        vodMain.style.setProperty("--lf-vod-stage", "minmax(0, 1fr)");
      }

      vodPane.classList.toggle("lf-pane-collapsed", collapsedSide === "left");
      vodStage.classList.toggle("lf-pane-collapsed", collapsedSide === "right");
      vodLeftBtn.textContent = collapsedSide === "left" ? "›" : "‹";
      vodLeftBtn.classList.toggle("active", collapsedSide === "left");
      vodRightBtn.textContent = collapsedSide === "right" ? "‹" : "›";
      vodRightBtn.classList.toggle("active", collapsedSide === "right");
    };
    applyVodSplit(null, vodLastSplit);

    wireSplitterButton(vodLeftBtn, () => applyVodSplit(vodCollapsedSide === "left" ? null : "left"));
    wireSplitterButton(vodRightBtn, () => applyVodSplit(vodCollapsedSide === "right" ? null : "right"));

    wireSplitterDrag(
      splitter,
      (ev) => {
        const rect = vodMain.getBoundingClientRect();
        if (!rect.width) return;
        const pct = Math.max(22, Math.min(78, ((ev.clientX - rect.left) / rect.width) * 100));
        applyVodSplit(null, Number(pct.toFixed(1)));
        storeLocal("jellylive:vodSplit", pct.toFixed(1));
      },
      () => {
        applyVodSplit(null, 50);
        storeLocal("jellylive:vodSplit", "50");
      }
    );
  }

  // Player on top, info and guide below (Live TV and VOD)
  function bindHorizontalSplitter(stageEl, handleEl, storageKey, defaultPct = 66) {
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

    wireSplitterButton(topBtn, () => applyHSplit(collapsedSide === "top" ? null : "top"));
    wireSplitterButton(botBtn, () => applyHSplit(collapsedSide === "bottom" ? null : "bottom"));

    wireSplitterDrag(
      handleEl,
      (ev) => {
        const rect = stageEl.getBoundingClientRect();
        if (!rect.height) return;
        const pct = Math.max(20, Math.min(85, ((ev.clientY - rect.top) / rect.height) * 100));
        applyHSplit(null, Number(pct.toFixed(1)));
        storeLocal(storageKey, pct.toFixed(1));
      },
      () => {
        applyHSplit(null, defaultPct);
        storeLocal(storageKey, String(defaultPct));
      }
    );
  }
