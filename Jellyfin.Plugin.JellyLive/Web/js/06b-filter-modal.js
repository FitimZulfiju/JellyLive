    const filterModalEl = document.createElement("div");
    filterModalEl.id = "lf-filter-modal";
    filterModalEl.className = "lf-modal-backdrop";
    filterModalEl.hidden = true;
    filterModalEl.innerHTML = `
      <div class="lf-modal lf-filter-modal" role="dialog" aria-modal="true" aria-labelledby="lf-filter-heading">
        <div class="lf-settings-header">
          <div class="lf-filter-head">
            <h3 id="lf-filter-heading" class="lf-settings-title">${ICONS.filter}<span>Manage categories</span></h3>
            <span class="lf-filter-subtitle">Choose which categories and channels this source shows for you</span>
          </div>
          <button type="button" id="lf-flt-close" class="lf-btn lf-btn-icon" aria-label="Close">${ICONS.close}</button>
        </div>
        <div class="lf-filter-tabs" role="tablist">
          <button type="button" class="lf-pill active" data-flt-kind="live">${ICONS.tv}<span>Live TV</span></button>
          <button type="button" class="lf-pill" data-flt-kind="vod">${ICONS.film}<span>Movies</span></button>
          <button type="button" class="lf-pill" data-flt-kind="series">${ICONS.series}<span>Series</span></button>
        </div>
        <div class="lf-filter-body">
          <section class="lf-filter-pane">
            <div class="lf-filter-bar">
              <span id="lf-flt-cat-summary" class="lf-filter-summary">Total selected: 0 / 0</span>
              <span class="lf-filter-bar-actions">
                <button type="button" id="lf-flt-cat-all" class="lf-btn lf-btn-xs">${ICONS.check}<span>Select all</span></button>
                <button type="button" id="lf-flt-cat-none" class="lf-btn lf-btn-xs">${ICONS.close}<span>Deselect all</span></button>
              </span>
            </div>
            <div class="lf-filter-search-wrap">${ICONS.search}<input id="lf-flt-cat-search" type="search" class="lf-search lf-filter-search" placeholder="Search categories…" /></div>
            <div id="lf-flt-cat-list" class="lf-filter-list"></div>
          </section>
          <section class="lf-filter-pane">
            <div class="lf-filter-bar">
              <span id="lf-flt-item-title" class="lf-filter-summary">Select a category to filter items</span>
              <span class="lf-filter-bar-actions">
                <button type="button" id="lf-flt-item-all" class="lf-btn lf-btn-xs" disabled>${ICONS.check}<span>Select all</span></button>
                <button type="button" id="lf-flt-item-none" class="lf-btn lf-btn-xs" disabled>${ICONS.close}<span>Deselect all</span></button>
              </span>
            </div>
            <div class="lf-filter-search-wrap">${ICONS.search}<input id="lf-flt-item-search" type="search" class="lf-search lf-filter-search" placeholder="Search channels or titles…" disabled /></div>
            <div id="lf-flt-item-list" class="lf-filter-list"></div>
          </section>
        </div>
        <div class="lf-filter-footer">
          <span class="lf-filter-footer-actions">
            <button type="button" id="lf-flt-reset" class="lf-btn">${ICONS.refresh}<span>Reset all</span></button>
            <button type="button" id="lf-flt-pin-btn" class="lf-btn">${ICONS.lock}<span id="lf-flt-pin-label">Set PIN</span></button>
          </span>
          <span id="lf-flt-status" class="lf-filter-status"></span>
          <span class="lf-filter-footer-actions">
            <button type="button" id="lf-flt-cancel" class="lf-btn">${ICONS.close}<span>Close</span></button>
            <button type="button" id="lf-flt-save" class="lf-btn lf-btn-primary">${ICONS.check}<span>Save</span></button>
          </span>
        </div>
      </div>
    `;
    document.body.appendChild(filterModalEl);

    const ufState = {
      sourceId: "",
      kind: "live",
      disabledCats: new Set(),
      disabledItems: new Set(),
      catsByKind: {},
      itemsByKey: {},
      selectedCatId: "",
      selectedCatName: "",
      hasPin: false,
      unlockedPin: "",
      saving: false,
    };

    const syncPinLabel = () => {
      const lbl = filterModalEl.querySelector("#lf-flt-pin-label");
      if (lbl) lbl.textContent = ufState.hasPin ? "Change / Remove PIN" : "Set PIN";
      const pinBtn = filterModalEl.querySelector("#lf-flt-pin-btn");
      if (pinBtn) pinBtn.classList.toggle("is-locked", ufState.hasPin);
    };

    const promptPinDialog = (title, message, initialError = "") => new Promise((resolve) => {
      const wrap = document.createElement("div");
      wrap.className = "lf-modal-backdrop lf-pin-backdrop";
      wrap.innerHTML = `
        <form class="lf-modal lf-pin-modal" role="dialog" aria-modal="true">
          <div class="lf-settings-header">
            <h3 class="lf-settings-title">${ICONS.lock}<span>${title}</span></h3>
            <button type="button" class="lf-btn lf-btn-icon lf-pin-x" aria-label="Cancel">${ICONS.close}</button>
          </div>
          <div class="lf-pin-body">
            <div class="lf-filter-subtitle">${message}</div>
            <input type="password" inputmode="numeric" pattern="[0-9]*" autocomplete="off" class="lf-search lf-pin-input" placeholder="4-12 digits" />
            <div class="lf-pin-err"${initialError ? "" : " hidden"}>${initialError}</div>
          </div>
          <div class="lf-filter-footer">
            <span></span>
            <span class="lf-filter-footer-actions">
              <button type="button" class="lf-btn lf-pin-cancel">${ICONS.close}<span>Cancel</span></button>
              <button type="submit" class="lf-btn lf-btn-primary">${ICONS.check}<span>Confirm</span></button>
            </span>
          </div>
        </form>
      `;
      const input = wrap.querySelector(".lf-pin-input");
      const done = (val) => {
        wrap.remove();
        resolve(val);
      };
      wrap.addEventListener("click", (ev) => {
        if (ev.target === wrap) done(null);
      });
      wrap.querySelector(".lf-pin-x").addEventListener("click", () => done(null));
      wrap.querySelector(".lf-pin-cancel").addEventListener("click", () => done(null));
      wrap.querySelector("form").addEventListener("submit", (ev) => {
        ev.preventDefault();
        done(input.value || "");
      });
      document.body.appendChild(wrap);
      input.focus();
    });

    const closeFilterModal = () => {
      filterModalEl.hidden = true;
    };

    const catKey = (kind, id) => `${kind}:${id}`;
    const isCatDisabled = (kind, id) =>
      ufState.disabledCats.has(catKey(kind, id)) || ufState.disabledCats.has(String(id));
    const isItemDisabled = (kind, id) =>
      ufState.disabledItems.has(catKey(kind, id)) || ufState.disabledItems.has(String(id));

    const renderFilterCats = () => {
      const list = filterModalEl.querySelector("#lf-flt-cat-list");
      const summary = filterModalEl.querySelector("#lf-flt-cat-summary");
      const q = (filterModalEl.querySelector("#lf-flt-cat-search").value || "").trim().toLowerCase();
      const cats = ufState.catsByKind[ufState.kind] || [];
      const selectedTotal = cats.filter((c) => !isCatDisabled(ufState.kind, c.id)).length;
      if (summary) summary.textContent = `Total selected: ${selectedTotal.toLocaleString()} / ${cats.length.toLocaleString()}`;
      list.replaceChildren();
      if (!cats.length) {
        list.innerHTML = `<div class="lf-filter-empty">No categories available.</div>`;
        return;
      }
      const shown = q ? cats.filter((c) => String(c.name || "").toLowerCase().includes(q)) : cats;
      if (!shown.length) {
        list.innerHTML = `<div class="lf-filter-empty">No matching categories.</div>`;
        return;
      }
      const frag = document.createDocumentFragment();
      for (const c of shown) {
        const row = document.createElement("div");
        row.className = `lf-filter-row${ufState.selectedCatId === String(c.id) ? " active" : ""}`;
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.className = "lf-filter-cb";
        cb.checked = !isCatDisabled(ufState.kind, c.id);
        cb.addEventListener("change", () => {
          const k = catKey(ufState.kind, c.id);
          ufState.disabledCats.delete(String(c.id));
          if (cb.checked) ufState.disabledCats.delete(k);
          else ufState.disabledCats.add(k);
          renderFilterCats();
        });
        const label = document.createElement("button");
        label.type = "button";
        label.className = "lf-filter-row-btn";
        const name = document.createElement("span");
        name.className = "lf-filter-row-name";
        name.textContent = c.name || "Unnamed";
        const cnt = document.createElement("span");
        cnt.className = "lf-filter-row-count";
        cnt.textContent = `(${Number(c.itemCount ?? 0).toLocaleString()})`;
        label.append(name, cnt);
        label.addEventListener("click", () => {
          ufState.selectedCatId = String(c.id);
          ufState.selectedCatName = c.name || "Category";
          renderFilterCats();
          void loadFilterItems(ufState.kind, String(c.id), c.name || "Category");
        });
        row.append(cb, label);
        frag.append(row);
      }
      list.append(frag);
    };

    const renderFilterItems = () => {
      const list = filterModalEl.querySelector("#lf-flt-item-list");
      const titleEl = filterModalEl.querySelector("#lf-flt-item-title");
      const allBtn = filterModalEl.querySelector("#lf-flt-item-all");
      const noneBtn = filterModalEl.querySelector("#lf-flt-item-none");
      const searchEl = filterModalEl.querySelector("#lf-flt-item-search");
      if (!ufState.selectedCatId) {
        if (titleEl) titleEl.textContent = "Select a category to filter items";
        allBtn.disabled = true;
        noneBtn.disabled = true;
        searchEl.disabled = true;
        list.innerHTML = `<div class="lf-filter-empty">Click a category on the left to show or hide individual items.</div>`;
        return;
      }
      const cacheKey = `${ufState.kind}:${ufState.selectedCatId}`;
      const items = ufState.itemsByKey[cacheKey] || [];
      allBtn.disabled = !items.length;
      noneBtn.disabled = !items.length;
      searchEl.disabled = !items.length;
      const selectedCount = items.filter((it) => !isItemDisabled(ufState.kind, it.id)).length;
      if (titleEl) titleEl.textContent = `${ufState.selectedCatName} (${selectedCount.toLocaleString()} / ${items.length.toLocaleString()})`;
      const q = (searchEl.value || "").trim().toLowerCase();
      const shown = q ? items.filter((it) => String(it.name || "").toLowerCase().includes(q)) : items;
      list.replaceChildren();
      if (!shown.length) {
        list.innerHTML = `<div class="lf-filter-empty">${items.length ? "No matching items." : "No items in this category."}</div>`;
        return;
      }
      const frag = document.createDocumentFragment();
      for (const it of shown) {
        const row = document.createElement("label");
        row.className = "lf-filter-row";
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.className = "lf-filter-cb";
        cb.checked = !isItemDisabled(ufState.kind, it.id);
        cb.addEventListener("change", () => {
          const k = catKey(ufState.kind, it.id);
          ufState.disabledItems.delete(String(it.id));
          if (cb.checked) ufState.disabledItems.delete(k);
          else ufState.disabledItems.add(k);
          const sc = items.filter((x) => !isItemDisabled(ufState.kind, x.id)).length;
          if (titleEl) titleEl.textContent = `${ufState.selectedCatName} (${sc.toLocaleString()} / ${items.length.toLocaleString()})`;
        });
        const name = document.createElement("span");
        name.className = "lf-filter-row-name";
        name.textContent = it.name || "Untitled";
        row.append(cb, name);
        frag.append(row);
      }
      list.append(frag);
    };

    const loadFilterItems = async (kind, categoryId) => {
      const cacheKey = `${kind}:${categoryId}`;
      const list = filterModalEl.querySelector("#lf-flt-item-list");
      if (ufState.itemsByKey[cacheKey]) {
        renderFilterItems();
        return;
      }
      list.innerHTML = `<div class="lf-filter-empty">Loading items…</div>`;
      try {
        const res = await apiJson(
          `JellyLive/sources/${encodeURIComponent(ufState.sourceId)}/filter-items?kind=${encodeURIComponent(kind)}&categoryId=${encodeURIComponent(categoryId)}`
        );
        ufState.itemsByKey[cacheKey] = Array.isArray(res?.items) ? res.items : [];
      } catch {
        ufState.itemsByKey[cacheKey] = [];
      }
      if (ufState.kind === kind && ufState.selectedCatId === categoryId) {
        renderFilterItems();
      }
    };

    const loadFilterCatalog = async (kind) => {
      ufState.kind = kind;
      ufState.selectedCatId = "";
      ufState.selectedCatName = "";
      filterModalEl.querySelector("#lf-flt-cat-search").value = "";
      filterModalEl.querySelector("#lf-flt-item-search").value = "";
      for (const b of filterModalEl.querySelectorAll("[data-flt-kind]")) {
        b.classList.toggle("active", b.dataset.fltKind === kind);
      }
      renderFilterItems();
      const list = filterModalEl.querySelector("#lf-flt-cat-list");
      if (ufState.catsByKind[kind]) {
        renderFilterCats();
        return;
      }
      list.innerHTML = `<div class="lf-filter-empty">Loading categories…</div>`;
      try {
        const res = await apiJson(
          `JellyLive/sources/${encodeURIComponent(ufState.sourceId)}/filter-catalog?kind=${encodeURIComponent(kind)}`
        );
        ufState.catsByKind[kind] = Array.isArray(res?.categories) ? res.categories : [];
      } catch {
        ufState.catsByKind[kind] = [];
      }
      if (ufState.kind === kind) renderFilterCats();
    };

    const openUserFilterModal = async () => {
      if (!isDirectSourceActive()) return;
      const src = state.sources.find((s) => (s.id ?? s.Id) === state.activeSourceId);
      ufState.sourceId = state.activeSourceId;
      ufState.catsByKind = {};
      ufState.itemsByKey = {};
      ufState.disabledCats = new Set();
      ufState.disabledItems = new Set();
      ufState.hasPin = false;
      ufState.unlockedPin = "";
      const statusEl = filterModalEl.querySelector("#lf-flt-status");
      if (statusEl) statusEl.textContent = "";
      for (const b of filterModalEl.querySelectorAll("[data-flt-kind]")) {
        const k = b.dataset.fltKind;
        if (k === "vod") b.hidden = !(src?.supportsVod ?? src?.SupportsVod);
        else if (k === "series") b.hidden = !(src?.supportsSeries ?? src?.SupportsSeries);
      }
      let existing = null;
      try {
        existing = await apiJson(`JellyLive/sources/${encodeURIComponent(ufState.sourceId)}/user-filters`);
        for (const id of existing?.disabledCategoryIds || []) ufState.disabledCats.add(String(id));
        for (const id of existing?.disabledItemIds || []) ufState.disabledItems.add(String(id));
        ufState.hasPin = Boolean(existing?.hasPin);
      } catch { /* ignore */ }
      syncPinLabel();
      if (ufState.hasPin) {
        let pinErr = "";
        while (true) {
          const entered = await promptPinDialog("Filter PIN Required", "Enter your filter PIN to edit categories and channels.", pinErr);
          if (entered === null) return;
          try {
            await apiJson("JellyLive/sources/user-filters/verify-pin", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ pin: entered }),
            });
            ufState.unlockedPin = entered;
            break;
          } catch {
            pinErr = "Incorrect filter PIN. Try again.";
          }
        }
      }
      filterModalEl.hidden = false;
      const initialKind = state.activeTab === TAB_VOD
        ? (state.vodLibraryId === "__DIRECT_SERIES__" ? "series" : "vod")
        : "live";
      const safeKind = filterModalEl.querySelector(`[data-flt-kind="${initialKind}"]`)?.hidden ? "live" : initialKind;
      await loadFilterCatalog(safeKind);
    };

    filterModalEl.addEventListener("click", (ev) => {
      if (ev.target === filterModalEl) closeFilterModal();
    });
    filterModalEl.querySelector("#lf-flt-close").addEventListener("click", closeFilterModal);
    filterModalEl.querySelector("#lf-flt-cancel").addEventListener("click", closeFilterModal);
    for (const b of filterModalEl.querySelectorAll("[data-flt-kind]")) {
      b.addEventListener("click", () => void loadFilterCatalog(b.dataset.fltKind));
    }
    filterModalEl.querySelector("#lf-flt-cat-search").addEventListener("input", renderFilterCats);
    filterModalEl.querySelector("#lf-flt-item-search").addEventListener("input", renderFilterItems);
    filterModalEl.querySelector("#lf-flt-cat-all").addEventListener("click", () => {
      for (const c of ufState.catsByKind[ufState.kind] || []) {
        ufState.disabledCats.delete(catKey(ufState.kind, c.id));
        ufState.disabledCats.delete(String(c.id));
      }
      renderFilterCats();
    });
    filterModalEl.querySelector("#lf-flt-cat-none").addEventListener("click", () => {
      for (const c of ufState.catsByKind[ufState.kind] || []) {
        ufState.disabledCats.add(catKey(ufState.kind, c.id));
      }
      renderFilterCats();
    });
    filterModalEl.querySelector("#lf-flt-item-all").addEventListener("click", () => {
      const items = ufState.itemsByKey[`${ufState.kind}:${ufState.selectedCatId}`] || [];
      for (const it of items) {
        ufState.disabledItems.delete(catKey(ufState.kind, it.id));
        ufState.disabledItems.delete(String(it.id));
      }
      renderFilterItems();
    });
    filterModalEl.querySelector("#lf-flt-item-none").addEventListener("click", () => {
      const items = ufState.itemsByKey[`${ufState.kind}:${ufState.selectedCatId}`] || [];
      for (const it of items) {
        ufState.disabledItems.add(catKey(ufState.kind, it.id));
      }
      renderFilterItems();
    });
    filterModalEl.querySelector("#lf-flt-reset").addEventListener("click", () => {
      ufState.disabledCats.clear();
      ufState.disabledItems.clear();
      renderFilterCats();
      renderFilterItems();
      const statusEl = filterModalEl.querySelector("#lf-flt-status");
      if (statusEl) statusEl.textContent = "All filters cleared - click Save to apply.";
    });
    filterModalEl.querySelector("#lf-flt-pin-btn").addEventListener("click", async () => {
      const statusEl = filterModalEl.querySelector("#lf-flt-status");
      const newPin = await promptPinDialog(
        ufState.hasPin ? "Change or Remove PIN" : "Set Filter PIN",
        ufState.hasPin
          ? "Enter a new 4-12 digit PIN, or leave empty and confirm to remove the PIN."
          : "Enter a 4-12 digit PIN to lock editing of your personal filters."
      );
      if (newPin === null) return;
      const trimmed = newPin.trim();
      if (trimmed.length > 0 && !/^\d{4,12}$/.test(trimmed)) {
        if (statusEl) statusEl.textContent = "PIN must be 4-12 digits.";
        return;
      }
      try {
        const res = await apiJson("JellyLive/sources/user-filters/pin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            currentPin: ufState.unlockedPin,
            pin: trimmed,
          }),
        });
        ufState.hasPin = Boolean(res?.hasPin);
        ufState.unlockedPin = ufState.hasPin ? trimmed : "";
        syncPinLabel();
        if (statusEl) statusEl.textContent = ufState.hasPin ? "Filter PIN saved." : "Filter PIN removed.";
      } catch (err) {
        if (statusEl) statusEl.textContent = err?.message || "Failed to update PIN.";
      }
    });
    filterModalEl.querySelector("#lf-flt-save").addEventListener("click", async () => {
      if (ufState.saving) return;
      ufState.saving = true;
      const statusEl = filterModalEl.querySelector("#lf-flt-status");
      if (statusEl) statusEl.textContent = "Saving…";
      try {
        await apiJson(`JellyLive/sources/${encodeURIComponent(ufState.sourceId)}/user-filters`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            disabledCategoryIds: [...ufState.disabledCats],
            disabledItemIds: [...ufState.disabledItems],
            pin: ufState.unlockedPin || undefined,
          }),
        });
        state.sourceCache.delete(ufState.sourceId);
        state.directVodAllItems = [];
        state.directVodTotal = 0;
        state.directSeriesAllItems = [];
        state.directSeriesTotal = 0;
        state.epgGridCacheKey = "";
        state.epgGridCachedAt = 0;
        const btn = rootEl?.querySelector("#lf-btn-filter");
        if (btn) btn.classList.toggle("has-filters", ufState.disabledCats.size > 0 || ufState.disabledItems.size > 0);
        closeFilterModal();
        await refreshActiveTab();
      } catch (err) {
        if (statusEl) statusEl.textContent = err?.message || "Failed to save filters.";
      } finally {
        ufState.saving = false;
      }
    });
    window.__lfOpenUserFilterModal = openUserFilterModal;

    searchDialogEl = document.createElement("dialog");
    searchDialogEl.id = "lf-search-dialog";
    searchDialogEl.innerHTML = `
      <form method="dialog" class="lf-sd-row">
        <input id="lf-sd-input" class="lf-sd-input" type="text" inputmode="search" enterkeyhint="search" placeholder="Search channels, numbers, or shows…" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" />
        <button type="button" id="lf-sd-clear" class="lf-btn">Clear</button>
        <button type="submit" class="lf-btn lf-btn-primary">Done</button>
      </form>
    `;
    document.body.appendChild(searchDialogEl);

    reopenPill = document.createElement("button");
    reopenPill.id = "jellylive-reopen-pill";
    reopenPill.type = "button";
    reopenPill.hidden = true;
    reopenPill.textContent = "● Open JellyLive TV";
    reopenPill.addEventListener("click", () => {
      state.manualOpen = true;
      state.classicOverride = false;
      syncVisibility();
    });
    document.body.appendChild(reopenPill);

    for (const vid of [rootEl.querySelector("#lf-video"), rootEl.querySelector("#lf-vod-video")]) {
      if (!vid) continue;
      for (const evt of ["playing", "pause", "ended", "emptied"]) {
        vid.addEventListener(evt, updateLiveDot);
      }
    }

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
    const openLiveCatSheet = () => {
      const catList = rootEl.querySelector("#lf-categories");
      if (!catList) return;
      const srcBtns = [...catList.querySelectorAll("button")];
      if (!srcBtns.length) return;
      liveCatSheetEl.replaceChildren();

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
      liveCatSheetEl.append(searchInput, listWrap);
      liveCatSheetEl.hidden = false;
      syncLiveCatSheetViewport();
      rootEl.querySelector('.lf-tab[data-tab="live"]')?.classList.add("sheet-open");
    };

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

    const uid = getApi()?.getCurrentUserId?.() || "anon";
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

    createSortMenu(
      rootEl.querySelector("#lf-live-sort-btn"),
      (menu, done) => {
        const flLbl = document.createElement("div");
        flLbl.className = "lf-sort-menu-label";
        flLbl.textContent = "FILTER";
        const epgBtn = document.createElement("button");
        epgBtn.type = "button";
        epgBtn.className = `lf-sort-menu-item${state.liveEpgOnly ? " active" : ""}`;
        epgBtn.innerHTML = `<span>With EPG only</span><span class="lf-sort-check">${state.liveEpgOnly ? ICONS.check : ""}</span>`;
        epgBtn.addEventListener("click", () => {
          state.liveEpgOnly = !state.liveEpgOnly;
          try { localStorage.setItem(liveEpgOnlyKey, state.liveEpgOnly ? "1" : "0"); } catch { /* noop */ }
          renderChannels();
          done();
        });
        const liveFavBtn = document.createElement("button");
        liveFavBtn.type = "button";
        liveFavBtn.className = `lf-sort-menu-item${state.liveFavOnly ? " active" : ""}`;
        liveFavBtn.innerHTML = `<span>★ Favorites only</span><span class="lf-sort-check">${state.liveFavOnly ? ICONS.check : ""}</span>`;
        liveFavBtn.addEventListener("click", () => {
          state.liveFavOnly = !state.liveFavOnly;
          try { localStorage.setItem(liveFavOnlyKey, state.liveFavOnly ? "1" : "0"); } catch { /* noop */ }
          renderChannels();
          done();
        });
        const sLbl = document.createElement("div");
        sLbl.className = "lf-sort-menu-label";
        sLbl.textContent = "SORT";
        menu.append(flLbl, epgBtn, liveFavBtn, sLbl);

        const addItem = (label, active, onClick, badge = "") => {
          const item = document.createElement("button");
          item.type = "button";
          item.className = `lf-sort-menu-item${active ? " active" : ""}`;
          item.innerHTML = `<span>${label}</span><span class="lf-sort-check">${badge || (active ? ICONS.check : "")}</span>`;
          item.addEventListener("click", onClick);
          menu.append(item);
        };

        addItem("Default", state.liveSort === "default", () => {
          state.liveSort = "default";
          try { localStorage.setItem(liveSortKey, "default"); } catch { /* noop */ }
          renderChannels();
          done();
        });
        const nameActive = state.liveSort === "name-asc" || state.liveSort === "name-desc";
        addItem(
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
        addItem(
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
        const resetBtn = document.createElement("button");
        resetBtn.type = "button";
        resetBtn.className = "lf-sort-reset";
        resetBtn.disabled = !hasActive;
        resetBtn.textContent = "Reset filters";
        resetBtn.addEventListener("click", () => {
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
        });
        menu.append(resetBtn);
      },
      () => state.liveSort !== "default" || Boolean(state.liveEpgOnly) || Boolean(state.liveFavOnly)
    );

    createSortMenu(
      rootEl.querySelector("#lf-vod-sort-btn"),
      (menu, done) => {
        const rLbl = document.createElement("div");
        rLbl.className = "lf-sort-menu-label";
        rLbl.textContent = "MIN RATING";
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
            if (isDirectSourceActive() && (state.vodLibraryId === "__DIRECT_VOD__" || state.vodLibraryId === "__DIRECT_SERIES__")) {
              void loadVodItems(true);
            } else {
              renderVodList();
            }
            done();
          });
          rRow.append(b);
        }
        const vodFavBtn = document.createElement("button");
        vodFavBtn.type = "button";
        vodFavBtn.className = `lf-sort-menu-item${state.vodFavOnly ? " active" : ""}`;
        vodFavBtn.innerHTML = `<span>★ Favorites only</span><span class="lf-sort-check">${state.vodFavOnly ? ICONS.check : ""}</span>`;
        vodFavBtn.addEventListener("click", () => {
          state.vodFavOnly = !state.vodFavOnly;
          try { localStorage.setItem(vodFavOnlyKey, state.vodFavOnly ? "1" : "0"); } catch { /* noop */ }
          if (isDirectSourceActive() && (state.vodLibraryId === "__DIRECT_VOD__" || state.vodLibraryId === "__DIRECT_SERIES__")) {
            void loadVodItems(true);
          } else {
            renderVodList();
          }
          done();
        });
        const sLbl = document.createElement("div");
        sLbl.className = "lf-sort-menu-label";
        sLbl.textContent = "SORT";
        menu.append(rLbl, rRow, vodFavBtn, sLbl);

        const addItem = (label, active, onClick, badge = "") => {
          const item = document.createElement("button");
          item.type = "button";
          item.className = `lf-sort-menu-item${active ? " active" : ""}`;
          item.innerHTML = `<span>${label}</span><span class="lf-sort-check">${badge || (active ? ICONS.check : "")}</span>`;
          item.addEventListener("click", onClick);
          menu.append(item);
        };

        const refreshVodSort = () => {
          if (isDirectSourceActive() && (state.vodLibraryId === "__DIRECT_VOD__" || state.vodLibraryId === "__DIRECT_SERIES__")) {
            void loadVodItems(true);
          } else {
            renderVodList();
          }
        };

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
        closeVodSheet();
        closeLiveCatSheet();
        switchTab(target);
        syncMobileVodTabLabel();
        syncMobileLiveTabLabel();
      });
    }

    const searchEl = rootEl.querySelector("#lf-search");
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
        if (ev.key === "Escape") {
          if (headerInput.value) {
            headerInput.value = "";
            state.search = "";
            if (searchEl) searchEl.value = "";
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
      headerInput.addEventListener("input", () => {
        const val = headerInput.value;
        state.search = val;
        if (searchEl && searchEl.value !== val) searchEl.value = val;
        window.clearTimeout(timer);
        timer = window.setTimeout(onQuery, 180);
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

    const triggerSearchUpdate = () => {
      state.search = searchEl.value || "";
      if (searchClear) searchClear.hidden = !state.search;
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

    const wireSplitBtn = (btn, handler) => {
      btn.addEventListener("pointerdown", (ev) => ev.stopPropagation());
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        handler();
        applyLiveLayout();
      });
    };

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

    const wireLiveDrag = (handleEl, onDrag, onReset) => {
      handleEl.addEventListener("dblclick", () => {
        onReset();
        applyLiveLayout();
      });
      handleEl.addEventListener("pointerdown", (ev) => {
        ev.preventDefault();
        handleEl.classList.add("dragging");
        handleEl.setPointerCapture(ev.pointerId);
        const onMove = (moveEv) => {
          onDrag(moveEv);
          applyLiveLayout();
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

    wireLiveDrag(
      liveSplit1,
      (ev) => {
        liveLayout.catCollapsed = false;
        liveLayout.catW = Math.max(140, Math.min(380, Math.round(ev.clientX - liveMain.getBoundingClientRect().left)));
        try { localStorage.setItem("jellylive:liveCatW", String(liveLayout.catW)); } catch { /* noop */ }
      },
      () => {
        liveLayout.catCollapsed = false;
        liveLayout.catW = 230;
        try { localStorage.setItem("jellylive:liveCatW", "230"); } catch { /* noop */ }
      }
    );

    // Resizable + collapsible EPG Categories & Channels columns (auto-sized by default)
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

    const wireEpgDrag = (handleEl, onDrag, onReset) => {
      handleEl.addEventListener("dblclick", () => {
        onReset();
        applyEpgLayout();
      });
      handleEl.addEventListener("pointerdown", (ev) => {
        ev.preventDefault();
        handleEl.classList.add("dragging");
        handleEl.setPointerCapture(ev.pointerId);
        const onMove = (moveEv) => {
          onDrag(moveEv);
          applyEpgLayout();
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

    epgSplit1.querySelector('[data-side="left"]').addEventListener("pointerdown", (ev) => ev.stopPropagation());
    epgSplit1.querySelector('[data-side="left"]').addEventListener("click", (ev) => {
      ev.stopPropagation();
      epgLayout.catCollapsed = !epgLayout.catCollapsed;
      applyEpgLayout();
    });

    epgChSplitter.querySelector('[data-side="left"]').addEventListener("pointerdown", (ev) => ev.stopPropagation());
    epgChSplitter.querySelector('[data-side="left"]').addEventListener("click", (ev) => {
      ev.stopPropagation();
      epgLayout.chCollapsed = !epgLayout.chCollapsed;
      applyEpgLayout();
    });

    wireEpgDrag(
      epgSplit1,
      (ev) => {
        epgLayout.catCollapsed = false;
        epgLayout.catW = Math.max(140, Math.min(420, Math.round(ev.clientX - epgShell.getBoundingClientRect().left)));
        try { localStorage.setItem("jellylive:epgCatW", String(epgLayout.catW)); } catch { /* noop */ }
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
        try { localStorage.setItem("jellylive:epgChW", String(epgLayout.chW)); } catch { /* noop */ }
      },
      () => {
        epgLayout.chCollapsed = false;
        epgLayout.chW = null;
        try { localStorage.removeItem("jellylive:epgChW"); } catch { /* noop */ }
      }
    );

    wireLiveDrag(
      liveSplit2,
      (ev) => {
        liveLayout.chCollapsed = false;
        liveLayout.stageCollapsed = false;
        const catRight = liveCatPane.getBoundingClientRect().right + 6;
        liveLayout.chW = Math.max(220, Math.min(620, Math.round(ev.clientX - catRight)));
        try { localStorage.setItem("jellylive:liveChW", String(liveLayout.chW)); } catch { /* noop */ }
      },
      () => {
        liveLayout.chCollapsed = false;
        liveLayout.stageCollapsed = false;
        liveLayout.chW = 340;
        try { localStorage.setItem("jellylive:liveChW", "340"); } catch { /* noop */ }
      }
    );

    // Dual-button collapsible + draggable 50/50 VOD splitter (persisted in localStorage)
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

    vodLeftBtn.addEventListener("pointerdown", (ev) => ev.stopPropagation());
    vodLeftBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      applyVodSplit(vodCollapsedSide === "left" ? null : "left");
    });
    vodRightBtn.addEventListener("pointerdown", (ev) => ev.stopPropagation());
    vodRightBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      applyVodSplit(vodCollapsedSide === "right" ? null : "right");
    });

    splitter.addEventListener("dblclick", () => {
      applyVodSplit(null, 50);
      try { localStorage.setItem("jellylive:vodSplit", "50"); } catch { /* noop */ }
    });
    splitter.addEventListener("pointerdown", (ev) => {
      ev.preventDefault();
      splitter.classList.add("dragging");
      splitter.setPointerCapture(ev.pointerId);
      const onMove = (moveEv) => {
        const rect = vodMain.getBoundingClientRect();
        if (!rect.width) return;
        const pct = Math.max(22, Math.min(78, ((moveEv.clientX - rect.left) / rect.width) * 100));
        applyVodSplit(null, Number(pct.toFixed(1)));
        try { localStorage.setItem("jellylive:vodSplit", pct.toFixed(1)); } catch { /* noop */ }
      };
      const onUp = () => {
        splitter.classList.remove("dragging");
        splitter.removeEventListener("pointermove", onMove);
        splitter.removeEventListener("pointerup", onUp);
        splitter.removeEventListener("pointercancel", onUp);
      };
      splitter.addEventListener("pointermove", onMove);
      splitter.addEventListener("pointerup", onUp);
      splitter.addEventListener("pointercancel", onUp);
    });

    // Reusable horizontal splitter (Player top / Info & Guide bottom) for Live TV & VOD
