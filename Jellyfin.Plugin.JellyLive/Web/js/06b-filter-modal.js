    const filterModalEl = document.createElement("div");
    filterModalEl.id = "lf-filter-modal";
    filterModalEl.className = "lf-modal-backdrop";
    filterModalEl.hidden = true;
    filterModalEl.innerHTML = renderFilterModalHtml();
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
      addRevealButton(input, "PIN");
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
      syncThemeFromJellyfin(state.theme);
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
      } catch {
        // Opening with empty filters would erase the saved ones on Save
        clearActivity("filter-load", "Filters could not be loaded", "err", 4000, "Your saved filters could not be loaded. Try again.");
        return;
      }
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
          } catch (err) {
            pinErr = String(err?.message || "").includes("429")
              ? "Too many wrong PINs. Try again in a few minutes."
              : "Incorrect filter PIN. Try again.";
          }
        }
      }
      filterModalEl.hidden = false;
      syncThemeFromJellyfin(state.theme);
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
        const srcMeta = state.sources.find((s) => String(s.id ?? s.Id) === String(ufState.sourceId));
        if (srcMeta) {
          srcMeta.disabledCategoryCount = ufState.disabledCats.size;
          srcMeta.DisabledCategoryCount = ufState.disabledCats.size;
          srcMeta.disabledItemCount = ufState.disabledItems.size;
          srcMeta.DisabledItemCount = ufState.disabledItems.size;
        }
        const btn = rootEl?.querySelector("#lf-btn-filter");
        const hasFilters = ufState.disabledCats.size > 0 || ufState.disabledItems.size > 0;
        if (btn) {
          btn.classList.toggle("has-filters", hasFilters);
          const fDot = btn.querySelector(".lf-filter-dot");
          if (fDot) fDot.hidden = !hasFilters;
        }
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
    searchDialogEl.innerHTML = renderSearchDialogHtml();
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

