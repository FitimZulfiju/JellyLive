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
    const aboutModalEl = document.createElement("div");
    aboutModalEl.id = "lf-about-modal";
    aboutModalEl.className = "lf-modal-backdrop lf-pin-backdrop";
    aboutModalEl.hidden = true;
    aboutModalEl.innerHTML = renderAboutModalHtml();
    const closeAboutModal = () => { aboutModalEl.hidden = true; };
    aboutModalEl.addEventListener("click", (ev) => {
      if (ev.target === aboutModalEl) closeAboutModal();
    });
    aboutModalEl.querySelector("#lf-about-close").addEventListener("click", closeAboutModal);
    aboutModalEl.querySelector("#lf-about-done").addEventListener("click", closeAboutModal);
    document.body.appendChild(aboutModalEl);

    settingsModalEl.querySelector("#lf-set-about-btn")?.addEventListener("click", () => {
      const vEl = aboutModalEl.querySelector("#lf-about-version");
      if (vEl) vEl.textContent = state.version ? `v${state.version}` : "Jellyfin Plugin";
      syncThemeFromJellyfin(settingsModalEl.dataset.selectedTheme || state.theme);
      aboutModalEl.hidden = false;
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
      state.playerMode = nextMode;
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
      });
      const updated = { ...current, playerMode: nextMode };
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
        },
      });
      closeSettingsModal();
    });
    document.body.appendChild(settingsModalEl);

