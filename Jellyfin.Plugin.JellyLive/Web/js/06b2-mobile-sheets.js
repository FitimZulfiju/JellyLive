  // Phone layout: the pop-up lists that open from the Live TV and VOD tabs
  function buildMobileSheets() {
    const vodSheetEl = document.createElement("div");
    vodSheetEl.id = "lf-vod-mobile-sheet";
    vodSheetEl.className = "lf-vod-sheet";
    vodSheetEl.hidden = true;
    rootEl.append(vodSheetEl);

    const liveCatSheetEl = document.createElement("div");
    liveCatSheetEl.id = "lf-live-mobile-sheet";
    liveCatSheetEl.className = "lf-vod-sheet lf-live-cat-sheet";
    liveCatSheetEl.hidden = true;
    rootEl.append(liveCatSheetEl);

    const syncLiveCatSheetViewport = () => {
      if (liveCatSheetEl.hidden) return;
      const vv = window.visualViewport;
      if (!vv) return;
      const kbOffset = Math.max(0, window.innerHeight - (vv.height + vv.offsetTop));
      if (kbOffset > 60) {
        liveCatSheetEl.style.bottom = `${Math.round(kbOffset + 8)}px`;
        liveCatSheetEl.style.maxHeight = `${Math.max(160, Math.round(vv.height - 24))}px`;
      } else {
        liveCatSheetEl.style.bottom = "";
        liveCatSheetEl.style.maxHeight = "";
      }
    };
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", syncLiveCatSheetViewport);
      window.visualViewport.addEventListener("scroll", syncLiveCatSheetViewport);
    }

    const closeLiveCatSheet = () => {
      liveCatSheetEl.hidden = true;
      liveCatSheetEl.style.bottom = "";
      liveCatSheetEl.style.maxHeight = "";
      rootEl.querySelector('.lf-tab[data-tab="live"]')?.classList.remove("sheet-open");
    };
    const syncMobileEpgTabLabel = () => {
      const epgTabLabel = rootEl.querySelector('.lf-tab[data-tab="epg"] .lf-tab-label');
      if (!epgTabLabel) return;
      const isMobile = window.matchMedia?.("(max-width: 860px)").matches;
      epgTabLabel.textContent = isMobile ? "EPG" : "EPG Guide";
    };
    const syncMobileLiveTabLabel = () => {
      const liveTabLabel = rootEl.querySelector('.lf-tab[data-tab="live"] .lf-tab-label');
      if (!liveTabLabel) return;
      const isMobile = window.matchMedia?.("(max-width: 860px)").matches;
      if (!isMobile) {
        liveTabLabel.textContent = "Live TV";
        return;
      }
      const activeCat = rootEl.querySelector("#lf-categories button.active");
      const rawName = activeCat?.querySelector(".lf-cat-label")?.textContent?.trim()
        || activeCat?.querySelector("span:not(.lf-cat-count)")?.textContent?.trim()
        || "";
      const label = !rawName || /^all channels$/i.test(rawName)
        ? "Live TV"
        : rawName.length > 14
          ? `${rawName.slice(0, 13)}…`
          : rawName;
      liveTabLabel.textContent = label;
    };
    const openCatSheetFor = (listSelector = "#lf-categories", anchor = null) => {
      const catList = rootEl.querySelector(listSelector);
      if (!catList) return;
      const srcBtns = [...catList.querySelectorAll("button")];
      if (!srcBtns.length) return;
      liveCatSheetEl.replaceChildren();
      liveCatSheetEl.dataset.anchorSelector = listSelector;

      const searchInput = document.createElement("input");
      searchInput.type = "search";
      searchInput.className = "lf-live-cat-search";
      searchInput.placeholder = "Filter categories…";
      searchInput.autocomplete = "off";
      searchInput.autocapitalize = "off";
      searchInput.spellcheck = false;
      searchInput.setAttribute("aria-label", "Filter categories");
      searchInput.addEventListener("click", (ev) => ev.stopPropagation());

      const listWrap = document.createElement("div");
      listWrap.className = "lf-live-cat-sheet-list";

      const emptyEl = document.createElement("div");
      emptyEl.className = "lf-live-cat-empty";
      emptyEl.textContent = "No matching categories";
      emptyEl.hidden = true;

      const clones = [];
      for (const orig of srcBtns) {
        const clone = document.createElement("button");
        clone.type = "button";
        clone.className = orig.className;
        clone.innerHTML = orig.innerHTML;
        clone.addEventListener("click", (ev) => {
          ev.stopPropagation();
          closeLiveCatSheet();
          orig.click();
          window.setTimeout(syncMobileLiveTabLabel, 0);
        });
        clones.push(clone);
        listWrap.append(clone);
      }

      searchInput.addEventListener("input", () => {
        const q = searchInput.value.trim().toLowerCase();
        let shown = 0;
        for (const c of clones) {
          const match = !q || (c.textContent || "").toLowerCase().includes(q);
          c.hidden = !match;
          if (match) shown++;
        }
        emptyEl.hidden = shown > 0;
      });

      listWrap.append(emptyEl);
      // The search is at the bottom, next to the thumb and right above the keyboard
      liveCatSheetEl.append(listWrap, searchInput);
      liveCatSheetEl.hidden = false;
      syncLiveCatSheetViewport();
      if (listSelector === "#lf-categories") {
        rootEl.querySelector('.lf-tab[data-tab="live"]')?.classList.add("sheet-open");
      }
      if (anchor) {
        setTimeout(() => searchInput.focus(), 0);
      }
    };
    const openLiveCatSheet = () => openCatSheetFor("#lf-categories", null);
    rootEl.addEventListener("lf:open-cat-sheet", (ev) => {
      const sel = ev?.detail?.listSelector || "#lf-categories";
      if (!liveCatSheetEl.hidden && liveCatSheetEl.dataset.anchorSelector === sel) {
        closeLiveCatSheet();
        return;
      }
      openCatSheetFor(sel, ev?.detail?.anchor || null);
    });

    const closeVodSheet = () => {
      vodSheetEl.hidden = true;
      rootEl.querySelector('.lf-tab[data-tab="vod"]')?.classList.remove("sheet-open");
    };
    const syncMobileVodTabLabel = () => {
      const vodTabLabel = rootEl.querySelector('.lf-tab[data-tab="vod"] .lf-tab-label');
      if (!vodTabLabel) return;
      const isMobile = window.matchMedia?.("(max-width: 860px)").matches;
      if (!isMobile) {
        vodTabLabel.textContent = "VOD";
        return;
      }
      const activePill = rootEl.querySelector("#lf-vod-toolbar .lf-pill.active");
      const nameText = activePill?.querySelector("span:not(.lf-pill-count)")?.textContent?.trim() || "";
      const countText = activePill?.querySelector(".lf-pill-count")?.textContent?.trim() || "";
      const label = !nameText
        ? "VOD"
        : /^vod$/i.test(nameText)
          ? "VOD"
          : `VOD · ${nameText}`;
      vodTabLabel.replaceChildren(document.createTextNode(label));
      if (countText) {
        const cnt = document.createElement("span");
        cnt.className = "lf-pill-count";
        cnt.style.marginLeft = "5px";
        cnt.textContent = countText;
        vodTabLabel.append(cnt);
      }
    };
    const openVodSheet = () => {
      const toolbar = rootEl.querySelector("#lf-vod-toolbar");
      if (!toolbar) return;
      const srcBtns = [...toolbar.querySelectorAll("button.lf-pill")];
      if (!srcBtns.length) return;
      vodSheetEl.replaceChildren();
      for (const orig of srcBtns) {
        const clone = document.createElement("button");
        clone.type = "button";
        clone.className = orig.className;
        clone.innerHTML = orig.innerHTML;
        clone.addEventListener("click", (ev) => {
          ev.stopPropagation();
          closeVodSheet();
          orig.click();
          window.setTimeout(syncMobileVodTabLabel, 0);
        });
        vodSheetEl.append(clone);
      }
      vodSheetEl.hidden = false;
      rootEl.querySelector('.lf-tab[data-tab="vod"]')?.classList.add("sheet-open");
    };
    document.addEventListener("click", (ev) => {
      const vodTabBtn = rootEl.querySelector('.lf-tab[data-tab="vod"]');
      if (!vodSheetEl.hidden && !vodSheetEl.contains(ev.target) && !(vodTabBtn && vodTabBtn.contains(ev.target))) {
        closeVodSheet();
      }
      const liveTabBtn = rootEl.querySelector('.lf-tab[data-tab="live"]');
      if (!liveCatSheetEl.hidden && !liveCatSheetEl.contains(ev.target) && !(liveTabBtn && liveTabBtn.contains(ev.target))) {
        closeLiveCatSheet();
      }
    });
    let lastResizeWidth = window.innerWidth;
    window.addEventListener("resize", () => {
      const nextWidth = window.innerWidth;
      if (nextWidth !== lastResizeWidth) {
        lastResizeWidth = nextWidth;
        closeVodSheet();
        closeLiveCatSheet();
      }
      syncMobileVodTabLabel();
      syncMobileLiveTabLabel();
      syncMobileEpgTabLabel();
    });
    syncMobileEpgTabLabel();
    const liveCatsEl = rootEl.querySelector("#lf-categories");
    if (liveCatsEl && typeof MutationObserver !== "undefined") {
      new MutationObserver(syncMobileLiveTabLabel).observe(liveCatsEl, { childList: true, subtree: true, attributes: true });
    }
    // Keep mobile VOD tab label synced whenever toolbar re-renders
    const toolbarEl = rootEl.querySelector("#lf-vod-toolbar");
    if (toolbarEl && typeof MutationObserver !== "undefined") {
      new MutationObserver(syncMobileVodTabLabel).observe(toolbarEl, { childList: true, subtree: true, attributes: true });
    }

    return {
      closeAll: () => { closeVodSheet(); closeLiveCatSheet(); },
      toggleVod: () => {
        closeLiveCatSheet();
        if (vodSheetEl.hidden) openVodSheet();
        else closeVodSheet();
      },
      toggleLive: () => {
        closeVodSheet();
        if (liveCatSheetEl.hidden) openLiveCatSheet();
        else closeLiveCatSheet();
      },
      syncTabLabels: () => { syncMobileVodTabLabel(); syncMobileLiveTabLabel(); },
    };
  }

  function wireViewModeButtons() {
    for (const btn of rootEl.querySelectorAll(".lf-vod-view-btn")) {
      btn.addEventListener("click", () => {
        setVodViewMode(btn.dataset.vodView);
      });
    }
    applyVodViewMode(getVodViewMode());

    for (const btn of rootEl.querySelectorAll(".lf-live-view-btn")) {
      btn.addEventListener("click", () => {
        setLiveViewMode(btn.dataset.liveView);
      });
    }
    applyLiveViewMode(getLiveViewMode());
  }
