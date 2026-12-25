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

    const comparePluginVersions = (a, b) => {
      const pa = String(a || "").trim().replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
      const pb = String(b || "").trim().replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
      const len = Math.max(pa.length, pb.length);
      for (let i = 0; i < len; i++) {
        const va = pa[i] || 0;
        const vb = pb[i] || 0;
        if (va !== vb) return va > vb ? 1 : -1;
      }
      return 0;
    };

    const setUpdateBadge = (latestTag) => {
      const settingsBtn = rootEl?.querySelector("#lf-btn-settings");
      if (settingsBtn) settingsBtn.classList.toggle("lf-has-update", Boolean(latestTag));
      const topUpdateBtn = rootEl?.querySelector("#lf-topbar-update-btn");
      const topUpdateLbl = rootEl?.querySelector("#lf-topbar-update-label");
      if (topUpdateBtn) {
        topUpdateBtn.hidden = !latestTag;
        if (latestTag) {
          topUpdateBtn.title = `Update available: ${latestTag} — click to view`;
          if (topUpdateLbl) topUpdateLbl.textContent = `New ${latestTag}`;
        }
      }
      const aboutBtn = settingsModalEl.querySelector("#lf-set-about-btn");
      if (aboutBtn) {
        let badge = aboutBtn.querySelector(".lf-about-update-pill");
        if (latestTag) {
          if (!badge) {
            badge = document.createElement("span");
            badge.className = "lf-about-update-pill";
            aboutBtn.appendChild(badge);
          }
          badge.textContent = `New ${latestTag}`;
        } else if (badge) {
          badge.remove();
        }
      }
    };

    const isCurrentUserAdmin = async () => {
      try {
        const me = await apiJson("Users/Me");
        return Boolean(me?.Policy?.IsAdministrator);
      } catch {
        return false;
      }
    };

    let pendingUpdateInfo = null;
    const installPluginUpdate = async () => {
      const info = pendingUpdateInfo;
      if (!info) return;
      const dlBtn = aboutModalEl.querySelector("#lf-about-download-update");
      const statusEl = aboutModalEl.querySelector("#lf-about-update-status");
      if (dlBtn) {
        dlBtn.disabled = true;
        const lbl = dlBtn.querySelector("span");
        if (lbl) lbl.textContent = `Installing v${info.version}…`;
      }
      if (statusEl) {
        statusEl.textContent = `Installing v${info.version} from Jellyfin Catalog…`;
        statusEl.dataset.state = "checking";
        statusEl.hidden = false;
      }
      try {
        const pkgName = encodeURIComponent(info.name || "JellyLive");
        const ver = encodeURIComponent(info.version);
        await apiJson(`Packages/Installed/${pkgName}?assemblyGuid=${info.guid}&version=${ver}`, {
          method: "POST",
        });
        pendingUpdateInfo = null;
        setUpdateBadge("");
        if (dlBtn) dlBtn.hidden = true;
        const restartBtn = aboutModalEl.querySelector("#lf-about-restart-jf");
        if (restartBtn) {
          restartBtn.disabled = false;
          restartBtn.hidden = false;
        }
        const updateRow = aboutModalEl.querySelector(".lf-about-update-row");
        if (updateRow) updateRow.hidden = false;
        if (statusEl) {
          statusEl.textContent = `Installed v${info.version} — Jellyfin restart required to apply.`;
          statusEl.dataset.state = "ok";
          statusEl.hidden = false;
        }
      } catch (err) {
        if (dlBtn) {
          dlBtn.disabled = false;
          const lbl = dlBtn.querySelector("span");
          if (lbl) lbl.textContent = `Update to v${info.version}`;
        }
        if (statusEl) {
          statusEl.textContent = `Update failed (${err?.message || "check Dashboard → Plugins"}).`;
          statusEl.dataset.state = "error";
          statusEl.hidden = false;
        }
      }
    };

    const runPluginUpdateCheck = async (showStatus = false) => {
      const updateRow = aboutModalEl.querySelector(".lf-about-update-row");
      const dlBtn = aboutModalEl.querySelector("#lf-about-download-update");
      const statusEl = aboutModalEl.querySelector("#lf-about-update-status");
      const admin = await isCurrentUserAdmin();
      if (!admin) {
        pendingUpdateInfo = null;
        setUpdateBadge("");
        if (updateRow) updateRow.hidden = true;
        if (dlBtn) dlBtn.hidden = true;
        if (statusEl) statusEl.hidden = true;
        return;
      }
      if (showStatus && statusEl) {
        statusEl.textContent = "Checking catalog for updates…";
        statusEl.dataset.state = "checking";
        statusEl.hidden = false;
      }
      try {
        const JELLYLIVE_GUID = "7f4c9a2e-3b18-4d6f-9e52-8a1c6d4b2f90";
        const MANIFEST_FALLBACK_URL = "https://raw.githubusercontent.com/FitimZulfiju/JellyLive/main/manifest.json";
        const normGuid = (g) => String(g || "").toLowerCase().replace(/-/g, "");
        const findJellyLivePkg = (list) => Array.isArray(list)
          ? list.find((p) => normGuid(p?.guid ?? p?.Guid) === normGuid(JELLYLIVE_GUID))
            || list.find((p) => String(p?.name ?? p?.Name ?? "").trim().toLowerCase() === "jellylive")
          : null;
        let fromCatalog = true;
        let pkg = null;
        try {
          const packages = await apiJson("Packages");
          pkg = findJellyLivePkg(packages);
        } catch {
          pkg = null;
        }
        if (!pkg) {
          fromCatalog = false;
          try {
            const res = await fetch(MANIFEST_FALLBACK_URL, { cache: "no-store" });
            if (res.ok) {
              pkg = findJellyLivePkg(await res.json());
            }
          } catch {
            pkg = null;
          }
        }
        const versions = Array.isArray(pkg?.versions ?? pkg?.Versions) ? (pkg.versions ?? pkg.Versions) : [];
        let latestVer = "";
        for (const v of versions) {
          const ver = String(v?.version ?? v?.Version ?? "").trim();
          if (ver && (!latestVer || comparePluginVersions(ver, latestVer) > 0)) {
            latestVer = ver;
          }
        }
        const currentVer = String(state.version || "").trim().replace(/^v/i, "");
        const isNewer = Boolean(latestVer && currentVer && comparePluginVersions(latestVer, currentVer) > 0);
        if (isNewer) {
          const label = `v${latestVer}`;
          pendingUpdateInfo = fromCatalog
            ? { name: String(pkg?.name ?? pkg?.Name ?? "JellyLive"), guid: JELLYLIVE_GUID, version: latestVer }
            : null;
          setUpdateBadge(label);
          if (dlBtn) {
            dlBtn.disabled = false;
            const dlLbl = dlBtn.querySelector("span");
            if (dlLbl) dlLbl.textContent = `Update to ${label}`;
            dlBtn.hidden = !fromCatalog;
          }
          if (updateRow) updateRow.hidden = false;
          if (statusEl) {
            statusEl.textContent = fromCatalog
              ? `Update available in Catalog: ${label} (installed: v${currentVer})`
              : `Update available on GitHub: ${label} (installed: v${currentVer}) — run Update Plugins in Dashboard to install.`;
            statusEl.dataset.state = "update";
            statusEl.hidden = false;
          }
        } else {
          pendingUpdateInfo = null;
          setUpdateBadge("");
          if (dlBtn) dlBtn.hidden = true;
          if (updateRow) updateRow.hidden = true;
          if (showStatus && statusEl) {
            if (!latestVer) {
              statusEl.textContent = "Not found in Jellyfin plugin catalog yet.";
              statusEl.dataset.state = "not_found";
            } else {
              statusEl.textContent = currentVer
                ? `You're up to date (v${currentVer}).`
                : `Latest available: v${latestVer}`;
              statusEl.dataset.state = "ok";
            }
            statusEl.hidden = false;
          }
        }
      } catch {
        pendingUpdateInfo = null;
        if (dlBtn) dlBtn.hidden = true;
        if (updateRow) updateRow.hidden = true;
        if (showStatus && statusEl) {
          statusEl.textContent = "Could not check Jellyfin plugin catalog.";
          statusEl.dataset.state = "error";
          statusEl.hidden = false;
        }
      }
    };

    const restartJellyfinServer = async () => {
      const restartBtn = aboutModalEl.querySelector("#lf-about-restart-jf");
      const statusEl = aboutModalEl.querySelector("#lf-about-update-status");
      if (restartBtn) {
        restartBtn.disabled = true;
        const lbl = restartBtn.querySelector("span");
        if (lbl) lbl.textContent = "Restarting…";
      }
      if (statusEl) {
        statusEl.textContent = "Restarting Jellyfin… waiting for server to come back.";
        statusEl.dataset.state = "checking";
        statusEl.hidden = false;
      }
      try {
        await apiJson("System/Restart", { method: "POST" });
      } catch {
        // Server often closes the connection immediately while restarting
      }
      let waited = 0;
      const poll = async () => {
        waited += 2;
        if (waited > 90) {
          if (statusEl) {
            statusEl.textContent = "Jellyfin is taking longer than expected — refresh the page manually.";
            statusEl.dataset.state = "not_found";
          }
          return;
        }
        try {
          const resp = await fetch("/System/Info/Public", { cache: "no-store" });
          if (resp.ok && waited >= 4) {
            window.location.reload();
            return;
          }
        } catch { /* still restarting */ }
        window.setTimeout(() => { void poll(); }, 2000);
      };
      window.setTimeout(() => { void poll(); }, 2500);
    };

    aboutModalEl.querySelector("#lf-about-download-update")?.addEventListener("click", () => {
      void installPluginUpdate();
    });

    aboutModalEl.querySelector("#lf-about-restart-jf")?.addEventListener("click", () => {
      void restartJellyfinServer();
    });

    const openAboutModal = () => {
      const vEl = aboutModalEl.querySelector("#lf-about-version");
      if (vEl) vEl.textContent = state.version ? `v${state.version}` : "Jellyfin Plugin";
      syncThemeFromJellyfin(settingsModalEl.dataset.selectedTheme || state.theme);
      aboutModalEl.hidden = false;
      void runPluginUpdateCheck(true);
    };

    rootEl?.querySelector("#lf-topbar-update-btn")?.addEventListener("click", openAboutModal);

    settingsModalEl.querySelector("#lf-set-about-btn")?.addEventListener("click", openAboutModal);

    // Silent background check shortly after viewer loads
    window.setTimeout(() => { void runPluginUpdateCheck(false); }, 3500);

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

