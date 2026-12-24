  function buildUi() {
    if (rootEl) return;
    rootEl = document.createElement("div");
    rootEl.id = "jellylive-root";
    rootEl.hidden = true;
    rootEl.innerHTML = renderShellHtml();
    document.body.appendChild(rootEl);

    detailsModalEl = document.createElement("div");
    detailsModalEl.className = "lf-modal-backdrop";
    detailsModalEl.hidden = true;
    detailsModalEl.innerHTML = renderDetailsModalHtml();
    detailsModalEl.addEventListener("click", (ev) => {
      if (ev.target === detailsModalEl) closeDetailsModal();
    });
    detailsModalEl.querySelector("#lf-dm-close").addEventListener("click", closeDetailsModal);
    document.body.appendChild(detailsModalEl);

    settingsModalEl = document.createElement("div");
    settingsModalEl.id = "lf-settings-modal";
    settingsModalEl.className = "lf-modal-backdrop";
    settingsModalEl.hidden = true;
    settingsModalEl.innerHTML = renderSettingsModalHtml();
    settingsModalEl.addEventListener("click", (ev) => {
      if (ev.target === settingsModalEl) closeSettingsModal();
    });
    settingsModalEl.querySelector("#lf-set-close").addEventListener("click", closeSettingsModal);
    settingsModalEl.querySelector("#lf-set-cancel").addEventListener("click", closeSettingsModal);
    settingsModalEl.querySelector("#lf-set-show-vod").addEventListener("change", syncSettingsModalControls);
    settingsModalEl.querySelector("#lf-set-show-epg").addEventListener("change", syncSettingsModalControls);
    settingsModalEl.querySelector("#lf-set-vod-mode").addEventListener("change", syncSettingsModalControls);
    settingsModalEl.querySelector("#lf-set-refresh-epg").addEventListener("click", () => void refreshEpgNow());
    settingsModalEl.querySelector("#lf-set-clear-recents").addEventListener("click", () => clearRecents());
    rootEl.querySelector("#lf-clear-recents-btn").addEventListener("click", () => clearRecents());
    for (const btn of settingsModalEl.querySelectorAll(".lf-theme-swatch")) {
      btn.addEventListener("click", () => selectSettingsThemeSwatch(btn.dataset.theme));
    }
    settingsModalEl.querySelector("#lf-set-player-mode").addEventListener("change", (ev) => {
      const nextMode = normalizePlayerMode(ev.target.value);
      const nextTpl = settingsModalEl.querySelector("#lf-set-external-url")?.value || state.customExternalPlayerUrl || "";
      state.playerMode = nextMode;
      state.customExternalPlayerUrl = nextTpl;
      syncVideoPlayerMode();
      syncSettingsModalControls();
      const current = loadStoredUiSettings({
        defaultTab: state.defaultTab || TAB_LIVE,
        showVodTab: state.showVodTab !== false,
        vodLibraryMode: state.vodLibraryMode || "iptv_only",
        customVodLibraries: state.customVodLibraries || "",
        showEpgTab: state.showEpgTab !== false,
        epgHours: state.epgHours || 12,
        theme: state.theme || "inherit",
        playerMode: nextMode,
        customExternalPlayerUrl: nextTpl,
      });
      const updated = { ...current, playerMode: nextMode, customExternalPlayerUrl: nextTpl };
      saveStoredUiSettings(updated);
      syncUserState("JellyLive/user-state", "PUT", {
        recents: getRecents(),
        uiPrefs: {
          theme: updated.theme,
          epgHours: updated.epgHours,
          defaultTab: updated.defaultTab,
          showVodTab: updated.showVodTab,
          showEpgTab: updated.showEpgTab,
          activeSourceId: state.activeSourceId || null,
          playerMode: nextMode,
          customExternalPlayerUrl: nextTpl || null,
        },
      });
    });
    settingsModalEl.querySelector("#lf-settings-form").addEventListener("submit", (ev) => {
      ev.preventDefault();
      const prefs = {
        defaultTab: settingsModalEl.querySelector("#lf-set-default-tab").value || TAB_LIVE,
        showVodTab: settingsModalEl.querySelector("#lf-set-show-vod").checked,
        vodLibraryMode: settingsModalEl.querySelector("#lf-set-vod-mode").value || "iptv_only",
        customVodLibraries: settingsModalEl.querySelector("#lf-set-custom-vod").value || "",
        showEpgTab: settingsModalEl.querySelector("#lf-set-show-epg").checked,
        epgHours: Number(settingsModalEl.querySelector("#lf-set-epg-hours").value) || 12,
        theme: settingsModalEl.dataset.selectedTheme || state.theme || "inherit",
        playerMode: normalizePlayerMode(settingsModalEl.querySelector("#lf-set-player-mode").value),
        customExternalPlayerUrl: (settingsModalEl.querySelector("#lf-set-external-url")?.value || "").trim(),
      };
      saveStoredUiSettings(prefs);
      applyUiSettings(prefs, { applyDefaultTab: false });
      syncUserState("JellyLive/user-state", "PUT", {
        recents: getRecents(),
        uiPrefs: {
          theme: prefs.theme,
          epgHours: prefs.epgHours,
          defaultTab: prefs.defaultTab,
          showVodTab: prefs.showVodTab,
          showEpgTab: prefs.showEpgTab,
          activeSourceId: state.activeSourceId || null,
          playerMode: prefs.playerMode,
          customExternalPlayerUrl: prefs.customExternalPlayerUrl || null,
        },
      });
      closeSettingsModal();
    });
    document.body.appendChild(settingsModalEl);

