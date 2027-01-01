  function wireTabs(sheets) {
    for (const btn of rootEl.querySelectorAll(".lf-tab")) {
      btn.addEventListener("click", (ev) => {
        const isMobile = window.matchMedia?.("(max-width: 860px)").matches;
        const target = btn.dataset.tab;
        if (isMobile && target === TAB_VOD && state.activeTab === TAB_VOD) {
          ev.stopPropagation();
          sheets.toggleVod();
          return;
        }
        if (isMobile && target === TAB_LIVE && state.activeTab === TAB_LIVE) {
          ev.stopPropagation();
          sheets.toggleLive();
          return;
        }
        if (target === TAB_EPG && state.activeTab === TAB_EPG) {
          ev.stopPropagation();
          sheets.closeAll();
          const menu = document.getElementById("lf-epg-filter-popover");
          if (menu) {
            menu.remove();
            return;
          }
          openEpgFilterPopover(btn, isMobile);
          return;
        }
        document.getElementById("lf-epg-filter-popover")?.remove();
        sheets.closeAll();
        switchTab(target);
        sheets.syncTabLabels();
      });
    }

    window.setInterval(syncEpgTabCaret, 350);
    syncEpgTabCaret();
  }

  function openEpgFilterPopover(btn, isMobile) {
    const curEpgOnly = typeof state.epgOnlyOverride === "boolean" ? state.epgOnlyOverride : true;
    const rect = btn.getBoundingClientRect();
    const menu = document.createElement("div");
    menu.id = "lf-epg-filter-popover";
    menu.style.cssText = `position:fixed;z-index:20500;min-width:130px;padding:4px;border-radius:10px;background:var(--lf-surface,#1e293b);border:1px solid var(--lf-border,rgba(148,163,184,0.25));box-shadow:0 8px 24px rgba(0,0,0,0.4);display:flex;flex-direction:column;gap:2px;left:${Math.max(8, Math.min(window.innerWidth - 146, rect.left))}px;${isMobile ? `bottom:${Math.max(8, window.innerHeight - rect.top + 6)}px` : `top:${rect.bottom + 6}px`};`;
    const makeOpt = (label, val) => {
      const o = document.createElement("button");
      o.type = "button";
      o.textContent = label;
      const active = curEpgOnly === val;
      o.style.cssText = `text-align:left;padding:8px 10px;border:0;border-radius:7px;cursor:pointer;font-size:0.82rem;font-weight:${active ? "700" : "500"};background:${active ? "var(--lf-accent-soft,rgba(56,189,248,0.18))" : "transparent"};color:${active ? "var(--lf-accent,#38bdf8)" : "var(--lf-text,#e2e8f0)"};`;
      o.addEventListener("click", (e2) => {
        e2.stopPropagation();
        menu.remove();
        state.epgOnlyOverride = val;
        void renderEpgGrid(state.epgLimit, false, false);
      });
      return o;
    };
    menu.append(makeOpt("epg only", true), makeOpt("all", false));
    document.body.append(menu);
    const dismiss = () => { menu.remove(); document.removeEventListener("click", dismiss); };
    setTimeout(() => document.addEventListener("click", dismiss), 0);
  }

  function syncEpgTabCaret() {
    const isOpen = state.activeTab === TAB_EPG && Boolean(document.getElementById("lf-epg-filter-popover"));
    const isMob = window.matchMedia("(max-width: 900px)").matches;
    for (const b of rootEl.querySelectorAll(`[data-tab="${TAB_EPG}"]`)) {
      let caret = b.querySelector(".lf-tab-caret");
      if (!caret) {
        caret = document.createElement("span");
        caret.className = "lf-tab-caret";
        caret.setAttribute("aria-hidden", "true");
        b.append(caret);
      }
      caret.textContent = isMob ? (isOpen ? "▼" : "▲") : (isOpen ? "▲" : "▼");
    }
  }

  function wireSearch() {
    const searchEl = rootEl.querySelector("#lf-search");
    wirePaneHeaderSearch(
      searchEl,
      rootEl.querySelector("#lf-vod-pane .lf-vod-pane-header"),
      rootEl.querySelector("#lf-vod-header-search-btn"),
      rootEl.querySelector("#lf-vod-header-search"),
      () => { if (state.activeTab === TAB_VOD) void loadVodItems(true); }
    );
    wirePaneHeaderSearch(
      searchEl,
      rootEl.querySelector("#lf-live-ch-pane .lf-live-ch-header"),
      rootEl.querySelector("#lf-live-header-search-btn"),
      rootEl.querySelector("#lf-live-header-search"),
      () => {
        if (state.activeTab === TAB_LIVE) {
          state.channelLimit = CHANNELS_PAGE_SIZE;
          renderCategories();
          renderChannels(CHANNELS_PAGE_SIZE);
        }
      }
    );
    const searchBtn = rootEl.querySelector("#lf-search-btn");
    const searchClear = rootEl.querySelector("#lf-search-clear");
    let liveSearchTimer = null;
    syncSearchDots();

    const triggerSearchUpdate = () => {
      state.search = searchEl.value || "";
      if (searchClear) searchClear.hidden = !state.search;
      syncSearchDots();
      if (state.activeTab === TAB_LIVE) {
        window.clearTimeout(liveSearchTimer);
        liveSearchTimer = window.setTimeout(() => {
          state.channelLimit = CHANNELS_PAGE_SIZE;
          renderCategories();
          renderChannels(CHANNELS_PAGE_SIZE);
        }, 120);
      } else if (state.activeTab === TAB_EPG) {
        window.clearTimeout(liveSearchTimer);
        liveSearchTimer = window.setTimeout(() => {
          state.epgLimit = EPG_PAGE_SIZE;
          renderCategories();
          void renderEpgGrid(EPG_PAGE_SIZE);
        }, 150);
      } else if (state.activeTab === TAB_VOD) {
        window.clearTimeout(state.vodSearchTimer);
        state.vodSearchTimer = window.setTimeout(() => void loadVodItems(true), 250);
      }
    };

    const sdInput = searchDialogEl.querySelector("#lf-sd-input");
    const sdClear = searchDialogEl.querySelector("#lf-sd-clear");

    const openMobileSearchDialog = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (!searchDialogEl || typeof searchDialogEl.showModal !== "function") {
        searchEl.focus();
        return;
      }
      if (!searchDialogEl.open) {
        sdInput.value = searchEl.value || "";
        sdInput.placeholder = searchEl.placeholder;
        searchDialogEl.showModal();
      }
      sdInput.focus();
      try {
        const len = sdInput.value.length;
        sdInput.setSelectionRange(len, len);
      } catch { /* noop */ }
    };

    sdInput.addEventListener("input", () => {
      searchEl.value = sdInput.value;
      triggerSearchUpdate();
    });
    sdClear.addEventListener("click", () => {
      sdInput.value = "";
      searchEl.value = "";
      triggerSearchUpdate();
      sdInput.focus();
    });
    searchDialogEl.addEventListener("click", (ev) => {
      if (ev.target === searchDialogEl) searchDialogEl.close();
    });

    const isMobileViewport = () => window.matchMedia("(max-width: 860px)").matches;

    const forceSearchFocus = (ev) => {
      if (isMobileViewport()) {
        openMobileSearchDialog(ev);
        return;
      }
      ev.stopPropagation();
      searchEl.readOnly = false;
      searchEl.disabled = false;
      searchEl.focus();
      try {
        const len = searchEl.value.length;
        searchEl.setSelectionRange(len, len);
      } catch { /* noop */ }
    };

    searchBtn?.addEventListener("click", forceSearchFocus);
    searchEl.addEventListener("click", forceSearchFocus);
    searchEl.addEventListener("input", triggerSearchUpdate);
    searchEl.addEventListener("search", triggerSearchUpdate);
    searchEl.addEventListener("change", triggerSearchUpdate);
    searchClear?.addEventListener("click", (ev) => {
      ev.stopPropagation();
      searchEl.value = "";
      triggerSearchUpdate();
      searchEl.focus();
    });
  }

  function syncSearchDots() {
    const hasSearch = Boolean((state.search || "").trim());
    for (const dot of rootEl.querySelectorAll(".lf-search-dot")) {
      dot.hidden = !hasSearch;
    }
    for (const btn of rootEl.querySelectorAll("#lf-search-btn, #lf-live-header-search-btn, #lf-vod-header-search-btn")) {
      btn.classList.toggle("is-dirty", hasSearch);
    }
  }

  // The small search field in the header of the Live TV and VOD lists; follows the main one
  function wirePaneHeaderSearch(searchEl, headerBar, headerBtn, headerInput, onQuery) {
    if (!headerBar || !headerInput) return;
    let timer = null;
    const setOpen = (open) => {
      headerBar.classList.toggle("search-open", open);
      if (headerBtn) headerBtn.setAttribute("aria-expanded", open ? "true" : "false");
      if (open) {
        window.setTimeout(() => headerInput.focus(), 0);
      }
    };
    headerBtn?.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const isOpen = headerBar.classList.contains("search-open");
      if (isOpen && !headerInput.value.trim()) setOpen(false);
      else setOpen(true);
    });
    headerInput.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        window.clearTimeout(timer);
        const val = headerInput.value;
        state.search = val;
        if (searchEl && searchEl.value !== val) searchEl.value = val;
        const sc = rootEl.querySelector("#lf-search-clear");
        if (sc) sc.hidden = !val;
        syncSearchDots();
        onQuery();
        headerInput.blur();
        setOpen(false);
        return;
      }
      if (ev.key === "Escape") {
        if (headerInput.value) {
          headerInput.value = "";
          state.search = "";
          if (searchEl) searchEl.value = "";
          const sc = rootEl.querySelector("#lf-search-clear");
          if (sc) sc.hidden = true;
          syncSearchDots();
          onQuery();
        }
        setOpen(false);
      }
    });
    document.addEventListener("click", (ev) => {
      if (
        headerBar.classList.contains("search-open") &&
        !headerInput.value.trim() &&
        !headerBar.querySelector(".lf-vod-header-search-wrap")?.contains(ev.target)
      ) {
        setOpen(false);
      }
    });
    const applyHeaderSearchVal = () => {
      const val = headerInput.value;
      state.search = val;
      if (searchEl && searchEl.value !== val) searchEl.value = val;
      const sc = rootEl.querySelector("#lf-search-clear");
      if (sc) sc.hidden = !val;
      syncSearchDots();
      window.clearTimeout(timer);
      timer = window.setTimeout(onQuery, 180);
    };
    headerInput.addEventListener("input", applyHeaderSearchVal);
    headerInput.addEventListener("search", () => {
      applyHeaderSearchVal();
      if (!headerInput.value && window.matchMedia?.("(max-width: 860px)").matches) {
        headerInput.blur();
        setOpen(false);
      }
    });
    if (searchEl) {
      searchEl.addEventListener("input", () => {
        if (headerInput.value !== searchEl.value) {
          headerInput.value = searchEl.value;
          if (searchEl.value.trim()) setOpen(true);
        }
      });
    }
  }
