    const liveSortKey = `jellylive:liveSort:${uid}`;
    const liveEpgOnlyKey = `jellylive:liveEpgOnly:${uid}`;
    const liveFavOnlyKey = `jellylive:liveFavOnly:${uid}`;
    const vodSortKey = `jellylive:vodSort:${uid}`;
    const vodMinRatingKey = `jellylive:vodMinRating:${uid}`;
    const vodFavOnlyKey = `jellylive:vodFavOnly:${uid}`;

    try {
      const s = localStorage.getItem(liveSortKey);
      if (s === "number") state.liveSort = "number-asc";
      else if (s && ["default", "name-asc", "name-desc", "number-asc", "number-desc"].includes(s)) state.liveSort = s;
      if (localStorage.getItem(liveEpgOnlyKey) === "1") state.liveEpgOnly = true;
      if (localStorage.getItem(liveFavOnlyKey) === "1") state.liveFavOnly = true;
      const vs = localStorage.getItem(vodSortKey);
      if (vs && ["default", "name-asc", "name-desc", "rating-desc", "rating-asc", "year-desc", "year-asc"].includes(vs)) state.vodSort = vs;
      const mr = Number(localStorage.getItem(vodMinRatingKey)) || 0;
      if ([0, 6, 7, 8].includes(mr)) state.vodMinRating = mr;
      if (localStorage.getItem(vodFavOnlyKey) === "1") state.vodFavOnly = true;
    } catch { /* noop */ }

    const createSortMenu = (btn, buildContent, isActiveFn) => {
      if (!btn) return null;
      const menu = document.createElement("div");
      menu.className = "lf-sort-menu";
      menu.hidden = true;
      menu.addEventListener("click", (ev) => ev.stopPropagation());
      document.body.append(menu);

      const syncDot = () => {
        const dot = btn.querySelector(".lf-sort-dot");
        const active = Boolean(isActiveFn());
        if (dot) dot.hidden = !active;
        btn.classList.toggle("has-active", active);
      };
      const closeMenu = () => {
        menu.hidden = true;
        btn.setAttribute("aria-expanded", "false");
      };
      const openMenu = () => {
        menu.replaceChildren();
        buildContent(menu, () => { syncDot(); closeMenu(); });
        const rect = btn.getBoundingClientRect();
        menu.style.top = `${Math.round(rect.bottom + 6)}px`;
        menu.style.right = `${Math.max(8, Math.round(window.innerWidth - rect.right))}px`;
        menu.hidden = false;
        btn.setAttribute("aria-expanded", "true");
      };
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        if (menu.hidden) openMenu();
        else closeMenu();
      });
      document.addEventListener("click", (ev) => {
        if (!menu.hidden && !menu.contains(ev.target) && !btn.contains(ev.target)) closeMenu();
      });
      document.addEventListener("keydown", (ev) => {
        if (ev.key === "Escape" && !menu.hidden) closeMenu();
      });
      syncDot();
      return { closeMenu, syncDot };
    };

    const makeSortLabel = (text) => {
      const el = document.createElement("div");
      el.className = "lf-sort-menu-label";
      el.textContent = text;
      return el;
    };
    const makeSortItem = (menu, label, active, onClick, badge = "") => {
      const item = document.createElement("button");
      item.type = "button";
      item.className = `lf-sort-menu-item${active ? " active" : ""}`;
      item.innerHTML = `<span>${escHtml(label)}</span><span class="lf-sort-check">${badge || (active ? ICONS.check : "")}</span>`;
      item.addEventListener("click", onClick);
      menu.append(item);
      return item;
    };
    const makeSortReset = (disabled, onClick) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "lf-sort-reset";
      btn.disabled = disabled;
      btn.textContent = "Reset filters";
      btn.addEventListener("click", onClick);
      return btn;
    };

    createSortMenu(
      rootEl.querySelector("#lf-live-sort-btn"),
      (menu, done) => {
        menu.append(makeSortLabel("FILTER"));
        makeSortItem(menu, "With EPG only", Boolean(state.liveEpgOnly), () => {
          state.liveEpgOnly = !state.liveEpgOnly;
          try { localStorage.setItem(liveEpgOnlyKey, state.liveEpgOnly ? "1" : "0"); } catch { /* noop */ }
          renderChannels();
          done();
        });
        makeSortItem(menu, "★ Favorites only", Boolean(state.liveFavOnly), () => {
          state.liveFavOnly = !state.liveFavOnly;
          try { localStorage.setItem(liveFavOnlyKey, state.liveFavOnly ? "1" : "0"); } catch { /* noop */ }
          renderChannels();
          done();
        });
        menu.append(makeSortLabel("SORT"));
        makeSortItem(menu, "Default", state.liveSort === "default", () => {
          state.liveSort = "default";
          try { localStorage.setItem(liveSortKey, "default"); } catch { /* noop */ }
          renderChannels();
          done();
        });
        const nameActive = state.liveSort === "name-asc" || state.liveSort === "name-desc";
        makeSortItem(
          menu,
          state.liveSort === "name-desc" ? "Name (Z → A)" : "Name (A → Z)",
          nameActive,
          () => {
            const next = state.liveSort === "name-asc" ? "name-desc" : "name-asc";
            state.liveSort = next;
            try { localStorage.setItem(liveSortKey, next); } catch { /* noop */ }
            renderChannels();
            done();
          },
          nameActive ? (state.liveSort === "name-desc" ? "↓" : "↑") : ""
        );
        const numActive = state.liveSort === "number" || state.liveSort === "number-asc" || state.liveSort === "number-desc";
        makeSortItem(
          menu,
          state.liveSort === "number-desc" ? "Channel # (High → Low)" : "Channel # (Low → High)",
          numActive,
          () => {
            const next = state.liveSort === "number" || state.liveSort === "number-asc" ? "number-desc" : "number-asc";
            state.liveSort = next;
            try { localStorage.setItem(liveSortKey, next); } catch { /* noop */ }
            renderChannels();
            done();
          },
          numActive ? (state.liveSort === "number-desc" ? "↓" : "↑") : ""
        );

        const hasActive = state.liveSort !== "default" || Boolean(state.liveEpgOnly) || Boolean(state.liveFavOnly);
        menu.append(makeSortReset(!hasActive, () => {
          state.liveSort = "default";
          state.liveEpgOnly = false;
          state.liveFavOnly = false;
          try {
            localStorage.removeItem(liveSortKey);
            localStorage.removeItem(liveEpgOnlyKey);
            localStorage.removeItem(liveFavOnlyKey);
          } catch { /* noop */ }
          renderChannels();
          done();
        }));
      },
      () => state.liveSort !== "default" || Boolean(state.liveEpgOnly) || Boolean(state.liveFavOnly)
    );

    createSortMenu(
      rootEl.querySelector("#lf-vod-sort-btn"),
      (menu, done) => {
        const refreshVodSort = () => {
          if (isDirectSourceActive() && (state.vodLibraryId === "__DIRECT_VOD__" || state.vodLibraryId === "__DIRECT_SERIES__")) {
            void loadVodItems(true);
          } else {
            renderVodList();
          }
        };
        const rRow = document.createElement("div");
        rRow.className = "lf-sort-rating-row";
        for (const val of [0, 6, 7, 8]) {
          const b = document.createElement("button");
          b.type = "button";
          b.className = `lf-sort-rating-pill${Number(state.vodMinRating) === val ? " active" : ""}`;
          b.textContent = val === 0 ? "All" : `${val}+`;
          b.addEventListener("click", () => {
            state.vodMinRating = val;
            try { localStorage.setItem(vodMinRatingKey, String(val)); } catch { /* noop */ }
            refreshVodSort();
            done();
          });
          rRow.append(b);
        }
        menu.append(makeSortLabel("MIN RATING"), rRow);
        makeSortItem(menu, "★ Favorites only", Boolean(state.vodFavOnly), () => {
          state.vodFavOnly = !state.vodFavOnly;
          try { localStorage.setItem(vodFavOnlyKey, state.vodFavOnly ? "1" : "0"); } catch { /* noop */ }
          refreshVodSort();
          done();
        });
        menu.append(makeSortLabel("SORT"));
        const addItem = (label, active, onClick, badge = "") => makeSortItem(menu, label, active, onClick, badge);

        addItem("Default", state.vodSort === "default", () => {
          state.vodSort = "default";
          try { localStorage.setItem(vodSortKey, "default"); } catch { /* noop */ }
          refreshVodSort();
          done();
        });
        const nameActive = state.vodSort === "name-asc" || state.vodSort === "name-desc";
        addItem(
          state.vodSort === "name-desc" ? "Name (Z → A)" : "Name (A → Z)",
          nameActive,
          () => {
            const next = state.vodSort === "name-asc" ? "name-desc" : "name-asc";
            state.vodSort = next;
            try { localStorage.setItem(vodSortKey, next); } catch { /* noop */ }
            refreshVodSort();
            done();
          },
          nameActive ? (state.vodSort === "name-desc" ? "↓" : "↑") : ""
        );
        const ratingActive = state.vodSort === "rating-desc" || state.vodSort === "rating-asc";
        addItem(
          state.vodSort === "rating-asc" ? "Rating (Low → High)" : "Rating (High → Low)",
          ratingActive,
          () => {
            const next = state.vodSort === "rating-desc" ? "rating-asc" : "rating-desc";
            state.vodSort = next;
            try { localStorage.setItem(vodSortKey, next); } catch { /* noop */ }
            refreshVodSort();
            done();
          },
          ratingActive ? (state.vodSort === "rating-asc" ? "↑" : "↓") : ""
        );
        const yearActive = state.vodSort === "year-desc" || state.vodSort === "year-asc";
        addItem(
          state.vodSort === "year-asc" ? "Year (Old → New)" : "Year (New → Old)",
          yearActive,
          () => {
            const next = state.vodSort === "year-desc" ? "year-asc" : "year-desc";
            state.vodSort = next;
            try { localStorage.setItem(vodSortKey, next); } catch { /* noop */ }
            refreshVodSort();
            done();
          },
          yearActive ? (state.vodSort === "year-asc" ? "↑" : "↓") : ""
        );

        const hasActive = state.vodSort !== "default" || Number(state.vodMinRating) > 0 || Boolean(state.vodFavOnly);
        const resetBtn = document.createElement("button");
        resetBtn.type = "button";
        resetBtn.className = "lf-sort-reset";
        resetBtn.disabled = !hasActive;
        resetBtn.textContent = "Reset filters";
        resetBtn.addEventListener("click", () => {
          state.vodSort = "default";
          state.vodMinRating = 0;
          state.vodFavOnly = false;
          try {
            localStorage.removeItem(vodSortKey);
            localStorage.removeItem(vodMinRatingKey);
            localStorage.removeItem(vodFavOnlyKey);
          } catch { /* noop */ }
          if (isDirectSourceActive() && (state.vodLibraryId === "__DIRECT_VOD__" || state.vodLibraryId === "__DIRECT_SERIES__")) {
            void loadVodItems(true);
          } else {
            renderVodList();
          }
          done();
        });
        menu.append(resetBtn);
      },
      () => state.vodSort !== "default" || Number(state.vodMinRating) > 0 || Boolean(state.vodFavOnly)
    );

    for (const btn of rootEl.querySelectorAll(".lf-tab")) {
      btn.addEventListener("click", (ev) => {
        const isMobile = window.matchMedia?.("(max-width: 860px)").matches;
        const target = btn.dataset.tab;
        if (isMobile && target === TAB_VOD && state.activeTab === TAB_VOD) {
          ev.stopPropagation();
          closeLiveCatSheet();
          if (vodSheetEl.hidden) openVodSheet();
          else closeVodSheet();
          return;
        }
        if (isMobile && target === TAB_LIVE && state.activeTab === TAB_LIVE) {
          ev.stopPropagation();
          closeVodSheet();
          if (liveCatSheetEl.hidden) openLiveCatSheet();
          else closeLiveCatSheet();
          return;
        }
        if (target === TAB_EPG && state.activeTab === TAB_EPG) {
          ev.stopPropagation();
          closeVodSheet();
          closeLiveCatSheet();
          let menu = document.getElementById("lf-epg-filter-popover");
          if (menu) {
            menu.remove();
            return;
          }
          const curEpgOnly = typeof state.epgOnlyOverride === "boolean" ? state.epgOnlyOverride : true;
          const rect = btn.getBoundingClientRect();
          menu = document.createElement("div");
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
          const dismiss = () => { menu?.remove(); document.removeEventListener("click", dismiss); };
          setTimeout(() => document.addEventListener("click", dismiss), 0);
          return;
        }
        document.getElementById("lf-epg-filter-popover")?.remove();
        closeVodSheet();
        closeLiveCatSheet();
        switchTab(target);
        syncMobileVodTabLabel();
        syncMobileLiveTabLabel();
      });
    }

    const searchEl = rootEl.querySelector("#lf-search");
    const syncEpgTabCaret = () => {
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
    };
    const origSync = window.setInterval(syncEpgTabCaret, 350);
    syncEpgTabCaret();
    const syncSearchDots = () => {
      const hasSearch = Boolean((state.search || "").trim());
      for (const dot of rootEl.querySelectorAll(".lf-search-dot")) {
        dot.hidden = !hasSearch;
      }
      for (const btn of rootEl.querySelectorAll("#lf-search-btn, #lf-live-header-search-btn, #lf-vod-header-search-btn")) {
        btn.classList.toggle("is-dirty", hasSearch);
      }
    };
    const wirePaneHeaderSearch = (headerBar, headerBtn, headerInput, onQuery) => {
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
    };
    wirePaneHeaderSearch(
      rootEl.querySelector("#lf-vod-pane .lf-vod-pane-header"),
      rootEl.querySelector("#lf-vod-header-search-btn"),
      rootEl.querySelector("#lf-vod-header-search"),
      () => { if (state.activeTab === TAB_VOD) void loadVodItems(true); }
    );
    wirePaneHeaderSearch(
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

    // Dual-button collapsible + draggable splitters for Live TV panes
