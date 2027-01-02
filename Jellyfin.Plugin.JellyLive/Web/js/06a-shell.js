  // Builds the whole viewer once; every step below only wires its own part of the page
  function buildUi() {
    if (rootEl) return;
    rootEl = document.createElement("div");
    rootEl.id = "jellylive-root";
    rootEl.hidden = true;
    rootEl.innerHTML = renderShellHtml();
    document.body.appendChild(rootEl);

    buildDetailsModal();
    buildSettingsModal();
    buildFilterModal();
    buildSearchDialog();
    buildReopenPill();
    wireLiveDot();

    const sheets = buildMobileSheets();
    wireViewModeButtons();
    wireSortMenus();
    wireVodFold();
    wireTabs(sheets);
    wireSearch();
    wireSplitters();
    wirePlayerButtons();
    attachVideoControls(rootEl.querySelector("#lf-video"), { isLive: true });
    attachVideoControls(rootEl.querySelector("#lf-vod-video"), { isLive: false });
    syncVideoPlayerMode();

    wireTopbarButtons();
    wireKeyboardShortcuts();
    window.addEventListener("beforeunload", () => {
      void stopActiveStream();
      void stopVodStream();
    });
  }

  function buildDetailsModal() {
    detailsModalEl = document.createElement("div");
    detailsModalEl.className = "lf-modal-backdrop";
    detailsModalEl.hidden = true;
    detailsModalEl.innerHTML = renderDetailsModalHtml();
    detailsModalEl.addEventListener("click", (ev) => {
      if (ev.target === detailsModalEl) closeDetailsModal();
    });
    detailsModalEl.querySelector("#lf-dm-close").addEventListener("click", closeDetailsModal);
    document.body.appendChild(detailsModalEl);
  }

  function buildSearchDialog() {
    searchDialogEl = document.createElement("dialog");
    searchDialogEl.id = "lf-search-dialog";
    searchDialogEl.innerHTML = renderSearchDialogHtml();
    document.body.appendChild(searchDialogEl);
  }

  function buildReopenPill() {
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
  }

  function wireLiveDot() {
    for (const vid of [rootEl.querySelector("#lf-video"), rootEl.querySelector("#lf-vod-video")]) {
      if (!vid) continue;
      for (const evt of ["playing", "pause", "ended", "emptied"]) {
        vid.addEventListener(evt, updateLiveDot);
      }
    }
  }

  function wireTopbarButtons() {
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
      void openUserFilterModal();
    });

    rootEl.querySelector("#lf-btn-settings").addEventListener("click", () => {
      openSettingsModal();
    });
  }

  function wireKeyboardShortcuts() {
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
  }
