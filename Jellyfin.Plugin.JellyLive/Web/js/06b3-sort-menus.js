  function wireSortMenus() {
    const uid = currentUserId();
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

    createSortMenu(
      rootEl.querySelector("#lf-live-sort-btn"),
      (menu, done) => {
        menu.append(makeSortLabel("FILTER"));
        makeSortItem(menu, "With EPG only", Boolean(state.liveEpgOnly), () => {
          state.liveEpgOnly = !state.liveEpgOnly;
          storeLocal(liveEpgOnlyKey, state.liveEpgOnly ? "1" : "0");
          renderChannelsFromTop(state.channelLimit);
          done();
        });
        makeSortItem(menu, "★ Favorites only", Boolean(state.liveFavOnly), () => {
          state.liveFavOnly = !state.liveFavOnly;
          storeLocal(liveFavOnlyKey, state.liveFavOnly ? "1" : "0");
          renderChannelsFromTop(state.channelLimit);
          done();
        });
        menu.append(makeSortLabel("SORT"));
        makeSortItem(menu, "Default", state.liveSort === "default", () => {
          state.liveSort = "default";
          storeLocal(liveSortKey, "default");
          renderChannelsFromTop(state.channelLimit);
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
            storeLocal(liveSortKey, next);
            renderChannelsFromTop(state.channelLimit);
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
            storeLocal(liveSortKey, next);
            renderChannelsFromTop(state.channelLimit);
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
          renderChannelsFromTop(state.channelLimit);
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
            storeLocal(vodMinRatingKey, String(val));
            refreshVodSort();
            done();
          });
          rRow.append(b);
        }
        menu.append(makeSortLabel("MIN RATING"), rRow);
        makeSortItem(menu, "★ Favorites only", Boolean(state.vodFavOnly), () => {
          state.vodFavOnly = !state.vodFavOnly;
          storeLocal(vodFavOnlyKey, state.vodFavOnly ? "1" : "0");
          refreshVodSort();
          done();
        });
        menu.append(makeSortLabel("SORT"));
        const addItem = (label, active, onClick, badge = "") => makeSortItem(menu, label, active, onClick, badge);

        addItem("Default", state.vodSort === "default", () => {
          state.vodSort = "default";
          storeLocal(vodSortKey, "default");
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
            storeLocal(vodSortKey, next);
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
            storeLocal(vodSortKey, next);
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
            storeLocal(vodSortKey, next);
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
  }

  function createSortMenu(btn, buildContent, isActiveFn) {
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
  }

  function makeSortLabel(text) {
    const el = document.createElement("div");
    el.className = "lf-sort-menu-label";
    el.textContent = text;
    return el;
  }

  function makeSortItem(menu, label, active, onClick, badge = "") {
    const item = document.createElement("button");
    item.type = "button";
    item.className = `lf-sort-menu-item${active ? " active" : ""}`;
    item.innerHTML = `<span>${escHtml(label)}</span><span class="lf-sort-check">${badge || (active ? ICONS.check : "")}</span>`;
    item.addEventListener("click", onClick);
    menu.append(item);
    return item;
  }

  function makeSortReset(disabled, onClick) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "lf-sort-reset";
    btn.disabled = disabled;
    btn.textContent = "Reset filters";
    btn.addEventListener("click", onClick);
    return btn;
  }
