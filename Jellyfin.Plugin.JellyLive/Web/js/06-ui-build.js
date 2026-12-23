  function buildUi() {
    if (rootEl) return;
    rootEl = document.createElement("div");
    rootEl.id = "jellylive-root";
    rootEl.hidden = true;
    rootEl.innerHTML = `
      <header class="lf-topbar">
        <button type="button" id="lf-btn-home" class="lf-btn">${ICONS.home}<span>Home</span></button>
        <div class="lf-brand">
          <img class="lf-brand-logo" src="/JellyLive/logo.png" alt="" />
          <span>JellyLive</span>
          <span class="lf-live-dot" title="Idle"></span>
        </div>
        <nav class="lf-tabs" aria-label="JellyLive sections">
          <button type="button" class="lf-tab active" data-tab="live">${ICONS.tv}<span>Live TV</span></button>
          <button type="button" class="lf-tab" data-tab="vod">${ICONS.film}<span>VOD</span></button>
          <button type="button" class="lf-tab" data-tab="epg">${ICONS.calendar}<span>EPG Guide</span></button>
        </nav>
        <div class="lf-search-wrap">
          <button type="button" id="lf-search-btn" class="lf-search-icon" title="Search" aria-label="Search">${ICONS.search}</button>
          <input id="lf-search" class="lf-search" type="text" inputmode="search" enterkeyhint="search" tabindex="0" placeholder="Search channels, numbers, or shows… (/)" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" />
          <button type="button" id="lf-search-clear" class="lf-search-clear" title="Clear search" aria-label="Clear search" hidden>×</button>
        </div>
        <div id="lf-vod-toolbar" class="lf-vod-inline-bar" hidden></div>
        <div class="lf-topbar-actions">
          <span id="lf-activity-pill" class="lf-activity-pill" hidden>${ICONS.refresh}<span class="lf-activity-text"></span></span>
          <button type="button" id="lf-btn-classic" class="lf-btn">${ICONS.layout}<span>Classic View</span></button>
          <button type="button" id="lf-btn-refresh" class="lf-btn lf-btn-icon" title="Refresh Live TV" aria-label="Refresh Live TV">${ICONS.refresh}</button>
          <button type="button" id="lf-btn-filter" class="lf-btn lf-btn-icon" title="Manage categories & channels" aria-label="Manage categories & channels" hidden>${ICONS.filter}</button>
          <select id="lf-source-select" class="lf-source-select" aria-label="IPTV Source" hidden></select>
          <button type="button" id="lf-btn-settings" class="lf-btn lf-btn-icon" title="Settings" aria-label="Settings">${ICONS.settings}</button>
        </div>
      </header>

      <div id="lf-global-loader" class="lf-global-loader" hidden>
        <div class="lf-loader-ring"></div>
        <div id="lf-loader-text" class="lf-loader-text">Loading JellyLive…</div>
      </div>

      <div id="lf-view-live" class="lf-view">
        <div id="lf-live-main" class="lf-main">
          <aside id="lf-live-cat-pane" class="lf-pane lf-cats-pane" style="border-right:0;">
            <div class="lf-pane-header"><span class="lf-pane-title">${ICONS.list}<span>Categories</span></span><span id="lf-cat-count">0</span></div>
            <div id="lf-categories" class="lf-scroll"></div>
          </aside>
          <div id="lf-live-split-1" class="lf-splitter" role="separator" aria-orientation="vertical" title="Drag to resize (double-click to reset)">
            <div class="lf-split-controls">
              <button type="button" class="lf-split-toggle" data-side="left" title="Collapse / expand Categories">‹</button>
              <button type="button" class="lf-split-toggle" data-side="right" title="Collapse / expand Channels">›</button>
            </div>
          </div>
          <section id="lf-live-ch-pane" class="lf-pane" style="border-right:0;">
            <div class="lf-pane-header">
              <span class="lf-pane-title">${ICONS.tv}<span>Channels</span></span>
              <span style="display:inline-flex;align-items:center;gap:0.375rem;">
                <button type="button" id="lf-clear-recents-btn" class="lf-btn lf-btn-xs" title="Clear all recently watched history" hidden><span>Clear all</span><span id="lf-clear-recents-count" class="lf-btn-badge">0</span></button>
                <div class="lf-vod-view-toggle" role="group" aria-label="Channel display mode">
                  <button type="button" class="lf-live-view-btn" data-live-view="list" title="List view" aria-label="List view" aria-pressed="true">${ICONS.viewList}</button>
                  <button type="button" class="lf-live-view-btn" data-live-view="compact" title="Compact list" aria-label="Compact list" aria-pressed="false">${ICONS.viewCompact}</button>
                  <button type="button" class="lf-live-view-btn" data-live-view="grid" title="Logo grid" aria-label="Logo grid" aria-pressed="false">${ICONS.viewGrid}</button>
                </div>
                <span id="lf-ch-count">0 ch</span>
              </span>
            </div>
            <div id="lf-channels" class="lf-scroll lf-ch-list"></div>
          </section>
          <div id="lf-live-split-2" class="lf-splitter" role="separator" aria-orientation="vertical" title="Drag to resize (double-click to reset)">
            <div class="lf-split-controls">
              <button type="button" class="lf-split-toggle" data-side="left" title="Collapse / expand Channels">‹</button>
              <button type="button" class="lf-split-toggle" data-side="right" title="Collapse / expand Player">›</button>
            </div>
          </div>
          <main id="lf-live-stage" class="lf-stage lf-series-mode">
            <div class="lf-stage-top">
              <div class="lf-player-box">
                <video id="lf-video" class="lf-video" playsinline></video>
                <div id="lf-player-status" class="lf-player-status">Pick a channel from the list to start watching live.</div>
              </div>
            </div>
            <div id="lf-live-hsplit" class="lf-hsplitter" role="separator" aria-orientation="horizontal" title="Drag to resize Player / Guide (double-click to reset)">
              <div class="lf-hsplit-controls">
                <button type="button" class="lf-hsplit-toggle" data-side="top" title="Collapse / expand Player">▲</button>
                <button type="button" class="lf-hsplit-toggle" data-side="bottom" title="Collapse / expand Guide">▼</button>
              </div>
            </div>
            <div class="lf-stage-bottom">
              <div class="lf-controls-bar">
                <div class="lf-now-info">
                  <div id="lf-now-channel" class="lf-now-channel">Select a channel</div>
                  <div id="lf-now-sub" class="lf-now-sub">Live TV powered by JellyLive</div>
                </div>
                <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
                  <button type="button" id="lf-btn-stop" class="lf-btn" hidden>${ICONS.stop}<span>Stop</span></button>
                  <button type="button" id="lf-btn-guide" class="lf-btn">${ICONS.calendar}<span>Guide</span></button>
                  <button type="button" id="lf-btn-prev" class="lf-btn">${ICONS.chevUp}<span>Prev</span></button>
                  <button type="button" id="lf-btn-next" class="lf-btn">${ICONS.chevDown}<span>Next</span></button>
                  <button type="button" id="lf-btn-fs" class="lf-btn lf-btn-primary">${ICONS.maximize}<span>Fullscreen</span></button>
                </div>
              </div>
              <div id="lf-live-epg-card" class="lf-epg-card lf-ep-sheet-mode">
                <div class="lf-ep-sheet-head">
                  <div class="lf-epg-title">${ICONS.calendar}<span>Program Guide (Now & Next)</span></div>
                  <button type="button" id="lf-live-epg-close" class="lf-btn lf-btn-icon lf-ep-sheet-close" aria-label="Close guide" title="Close">${ICONS.close}</button>
                </div>
                <div id="lf-epg-list"></div>
              </div>
              <div id="lf-live-epg-backdrop" class="lf-ep-sheet-backdrop" hidden></div>
            </div>
          </main>
        </div>
      </div>

      <div id="lf-view-epg" class="lf-view" hidden>
        <div id="lf-epg-shell" class="lf-epg-grid-shell">
          <aside id="lf-epg-cat-pane" class="lf-pane lf-cats-pane" style="border-right:0;">
            <div class="lf-pane-header"><span class="lf-pane-title">${ICONS.list}<span>Categories</span></span><span id="lf-epg-cat-count">0</span></div>
            <div id="lf-epg-categories" class="lf-scroll"></div>
          </aside>
          <div id="lf-epg-split-1" class="lf-splitter" role="separator" aria-orientation="vertical" title="Drag to resize Categories (double-click to auto-size)">
            <div class="lf-split-controls">
              <button type="button" class="lf-split-toggle" data-side="left" title="Collapse / expand Categories">‹</button>
            </div>
          </div>
          <div id="lf-epg-stage" class="lf-epg-stage">
            <div id="lf-epg-grid" class="lf-epg-grid-wrap"></div>
            <div id="lf-epg-ch-splitter" class="lf-epg-ch-splitter" role="separator" aria-orientation="vertical" title="Drag to resize Channels column (double-click to auto-size)">
              <div class="lf-split-controls">
                <button type="button" class="lf-split-toggle" data-side="left" title="Collapse / expand Channels column">‹</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div id="lf-view-vod" class="lf-view" hidden>
        <div id="lf-vod-main" class="lf-vod-main">
          <section id="lf-vod-pane" class="lf-pane" style="border-right:0;">
            <div class="lf-pane-header">
              <span class="lf-pane-title">${ICONS.film}<span>VOD Titles</span></span>
              <div class="lf-vod-header-right">
                <div class="lf-vod-view-toggle" role="group" aria-label="VOD display mode">
                  <button type="button" class="lf-vod-view-btn" data-vod-view="grid" title="Poster grid" aria-label="Poster grid" aria-pressed="true">${ICONS.viewGrid}</button>
                  <button type="button" class="lf-vod-view-btn" data-vod-view="list" title="List view" aria-label="List view" aria-pressed="false">${ICONS.viewList}</button>
                  <button type="button" class="lf-vod-view-btn" data-vod-view="compact" title="Compact grid" aria-label="Compact grid" aria-pressed="false">${ICONS.viewCompact}</button>
                </div>
                <span id="lf-vod-count">0 titles</span>
              </div>
            </div>
            <div class="lf-scroll">
              <div id="lf-vod-list" class="lf-vod-grid"></div>
              <div style="display:flex;justify-content:center;gap:0.5rem;flex-wrap:wrap;padding:0.75rem 0;">
                <button type="button" id="lf-vod-more" class="lf-btn lf-btn-primary" hidden>${ICONS.plus}<span>Load more</span></button>
                <button type="button" id="lf-vod-all" class="lf-btn" hidden>Load all</button>
              </div>
            </div>
          </section>
          <div id="lf-vod-splitter" class="lf-splitter" role="separator" aria-orientation="vertical" title="Drag to resize (double-click to reset 50/50)">
            <div class="lf-split-controls">
              <button type="button" class="lf-split-toggle" data-side="left" title="Collapse / expand VOD list">‹</button>
              <button type="button" class="lf-split-toggle" data-side="right" title="Collapse / expand Player">›</button>
            </div>
          </div>
          <main id="lf-vod-stage" class="lf-stage lf-series-mode">
            <div class="lf-stage-top">
              <div class="lf-player-box">
                <video id="lf-vod-video" class="lf-video" playsinline></video>
                <div id="lf-vod-status" class="lf-player-status">Pick a movie or series from the list to start watching.</div>
              </div>
            </div>
            <div id="lf-vod-hsplit" class="lf-hsplitter" role="separator" aria-orientation="horizontal" title="Drag to resize Player / Description (double-click to reset)">
              <div class="lf-hsplit-controls">
                <button type="button" class="lf-hsplit-toggle" data-side="top" title="Collapse / expand Player">▲</button>
                <button type="button" class="lf-hsplit-toggle" data-side="bottom" title="Collapse / expand Description & Episodes">▼</button>
              </div>
            </div>
            <div class="lf-stage-bottom">
              <div class="lf-controls-bar">
                <div class="lf-now-info">
                  <div id="lf-vod-now-title" class="lf-now-channel">Select a title</div>
                  <div id="lf-vod-now-sub" class="lf-now-sub">VOD powered by JellyLive</div>
                </div>
                <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
                  <button type="button" id="lf-vod-btn-stop" class="lf-btn" hidden>${ICONS.stop}<span>Stop</span></button>
                  <button type="button" id="lf-vod-btn-jf" class="lf-btn" hidden>${ICONS.info}<span>Details</span></button>
                  <button type="button" id="lf-ep-mobile-trigger" class="lf-btn lf-ep-mobile-trigger" hidden>${ICONS.list}<span id="lf-ep-mobile-label">Episodes</span></button>
                  <button type="button" id="lf-vod-btn-fs" class="lf-btn lf-btn-primary">${ICONS.maximize}<span>Fullscreen</span></button>
                </div>
              </div>
              <div id="lf-vod-details-card" class="lf-epg-card" hidden>
                <div class="lf-ep-sheet-head">
                  <div id="lf-vod-details-title" class="lf-epg-title">Overview</div>
                  <button type="button" id="lf-ep-sheet-close" class="lf-btn lf-ep-sheet-close" aria-label="Close episodes">${ICONS.close}</button>
                </div>
                <div id="lf-vod-details-body"></div>
              </div>
              <div id="lf-ep-sheet-backdrop" class="lf-ep-sheet-backdrop" hidden></div>
            </div>
          </main>
        </div>
      </div>
    `;
    document.body.appendChild(rootEl);

    detailsModalEl = document.createElement("div");
    detailsModalEl.className = "lf-modal-backdrop";
    detailsModalEl.hidden = true;
    detailsModalEl.innerHTML = `
      <div class="lf-modal" role="dialog" aria-modal="true">
        <div id="lf-dm-hero" class="lf-modal-hero">
          <button type="button" id="lf-dm-close" class="lf-btn lf-btn-icon lf-modal-close" aria-label="Close" title="Close">${ICONS.close}</button>
          <img id="lf-dm-poster" class="lf-modal-poster" alt="" />
          <div>
            <h2 id="lf-dm-title" style="margin:0;font-size:1.25rem;line-height:1.2;"></h2>
            <div id="lf-dm-chips" class="lf-detail-chips"></div>
          </div>
        </div>
        <div id="lf-dm-body" class="lf-modal-body"></div>
      </div>
    `;
    detailsModalEl.addEventListener("click", (ev) => {
      if (ev.target === detailsModalEl) closeDetailsModal();
    });
    detailsModalEl.querySelector("#lf-dm-close").addEventListener("click", closeDetailsModal);
    document.body.appendChild(detailsModalEl);

    settingsModalEl = document.createElement("div");
    settingsModalEl.id = "lf-settings-modal";
    settingsModalEl.className = "lf-modal-backdrop";
    settingsModalEl.hidden = true;
    settingsModalEl.innerHTML = `
      <div class="lf-modal lf-settings-modal" role="dialog" aria-modal="true" aria-labelledby="lf-settings-heading">
        <div class="lf-settings-header">
          <h3 id="lf-settings-heading" class="lf-settings-title">${ICONS.settings}<span>JellyLive Settings</span></h3>
          <button type="button" id="lf-set-close" class="lf-btn" aria-label="Close">${ICONS.close}</button>
        </div>
        <form id="lf-settings-form" class="lf-settings-form">
          <div class="lf-settings-field">
            <span class="lf-settings-label">Theme</span>
            <div id="lf-set-theme-grid" class="lf-theme-grid">
              ${THEMES.map(
                (t) => `<button type="button" class="lf-theme-swatch" data-theme="${t.id}" aria-pressed="false">
                  <span class="lf-theme-dots">
                    <span class="lf-theme-dot" style="background:${t.swatchBg};"></span>
                    <span class="lf-theme-dot" style="background:${t.swatchAccent};"></span>
                  </span>
                  <span>${t.label}</span>
                </button>`
              ).join("")}
            </div>
          </div>
          <div class="lf-settings-field">
            <label class="lf-settings-label" for="lf-set-player-mode">Player</label>
            <select id="lf-set-player-mode" class="lf-settings-select">
              <option value="native">HTML5 Browser / Jellyfin Player (Default)</option>
              <option value="custom">JellyLive OSD (Jellyfin-style)</option>
              <option value="vlc">External: VLC (vlc://)</option>
              <option value="mpv">External: mpv (mpv://)</option>
              <option value="iina">External: IINA (iina://)</option>
              <option value="m3u">External: Download .m3u / Copy URL</option>
              <option value="custom-url">External: Custom URL Template</option>
            </select>
            <div id="lf-set-player-hint" class="lf-settings-desc">Uses Jellyfin's player for Jellyfin items, or browser native controls for direct IPTV sources.</div>
          </div>
          <div class="lf-settings-field" id="lf-set-external-url-wrap" hidden>
            <label class="lf-settings-label" for="lf-set-external-url">Custom External Player URL Template</label>
            <input id="lf-set-external-url" class="lf-settings-input" type="text" placeholder="e.g. vlc://{url} or iina://weblink?url={encoded_url}" autocomplete="off" />
            <div class="lf-settings-desc">Browsers cannot launch local .exe paths directly. Use <code>{url}</code> or <code>{encoded_url}</code> with a registered URL scheme (e.g. <code>potplayer://{url}</code>).</div>
          </div>
          <div class="lf-settings-field">
            <label class="lf-settings-label" for="lf-set-default-tab">Default Tab</label>
            <select id="lf-set-default-tab" class="lf-settings-select">
              <option value="live">Live TV</option>
              <option value="vod">VOD</option>
              <option value="epg">EPG Guide</option>
            </select>
          </div>
          <div class="lf-settings-field">
            <label class="lf-settings-check">
              <input id="lf-set-show-vod" type="checkbox" />
              <span>Show VOD Tab</span>
            </label>
            <div class="lf-settings-desc">Displays your chosen Jellyfin Movie &amp; Series libraries in JellyLive's 50/50 split browser.</div>
          </div>
          <div class="lf-settings-field" id="lf-set-vod-mode-wrap">
            <label class="lf-settings-label" for="lf-set-vod-mode">VOD Tab Libraries</label>
            <select id="lf-set-vod-mode" class="lf-settings-select">
              <option value="iptv_only">IPTV / VOD libraries only (Recommended)</option>
              <option value="all">All Jellyfin Movie &amp; TV libraries</option>
              <option value="custom">Custom library names</option>
            </select>
            <div class="lf-settings-desc">Keeps regular Jellyfin Movies/Shows separate from IPTV VOD unless you opt in.</div>
          </div>
          <div class="lf-settings-field" id="lf-set-custom-vod-wrap" hidden>
            <label class="lf-settings-label" for="lf-set-custom-vod">Custom VOD Library Names (comma-separated)</label>
            <input id="lf-set-custom-vod" class="lf-settings-input" type="text" placeholder="e.g. VOD Movies, VOD Series" autocomplete="off" />
            <div class="lf-settings-desc">Exact Jellyfin library names to include in the VOD tab (case-insensitive).</div>
          </div>
          <div class="lf-settings-field">
            <label class="lf-settings-check">
              <input id="lf-set-show-epg" type="checkbox" />
              <span>Show EPG Guide Tab</span>
            </label>
            <div class="lf-settings-desc">Displays the horizontal TV Guide timeline.</div>
          </div>
          <div class="lf-settings-field" id="lf-set-epg-hours-wrap">
            <label class="lf-settings-label" for="lf-set-epg-hours">EPG Guide Window</label>
            <select id="lf-set-epg-hours" class="lf-settings-select">
              <option value="6">6 hours</option>
              <option value="12">12 hours</option>
              <option value="24">24 hours</option>
            </select>
          </div>
          <div class="lf-settings-field">
            <span class="lf-settings-label">EPG Data</span>
            <div class="lf-settings-action-row">
              <button type="button" id="lf-set-refresh-epg" class="lf-btn">${ICONS.refresh}<span>Refresh EPG</span></button>
              <span id="lf-set-refresh-epg-status" class="lf-settings-status">Triggers Jellyfin Guide refresh (admins) and reloads EPG listings.</span>
            </div>
          </div>
          <div class="lf-settings-field">
            <span class="lf-settings-label">History</span>
            <div class="lf-settings-action-row">
              <button type="button" id="lf-set-clear-recents" class="lf-btn">Clear Recently Watched</button>
              <span id="lf-set-clear-recents-status" class="lf-settings-status">Removes your saved recently watched channels.</span>
            </div>
          </div>
          <div class="lf-settings-footer">
            <span id="lf-set-version" class="lf-settings-version"></span>
            <span style="display:inline-flex;gap:0.5rem;">
              <button type="button" id="lf-set-cancel" class="lf-btn">${ICONS.close}<span>Cancel</span></button>
              <button type="submit" class="lf-btn lf-btn-primary">${ICONS.check}<span>Save</span></button>
            </span>
          </div>
        </form>
      </div>
    `;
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

    const closeVodSheet = () => { vodSheetEl.hidden = true; };
    const syncMobileVodTabLabel = () => {
      const vodTabLabel = rootEl.querySelector('.lf-tab[data-tab="vod"] span');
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
    };
    document.addEventListener("click", (ev) => {
      const vodTabBtn = rootEl.querySelector('.lf-tab[data-tab="vod"]');
      if (!vodSheetEl.hidden && !vodSheetEl.contains(ev.target) && !(vodTabBtn && vodTabBtn.contains(ev.target))) {
        closeVodSheet();
      }
    });
    window.addEventListener("resize", () => {
      closeVodSheet();
      syncMobileVodTabLabel();
    });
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

    for (const btn of rootEl.querySelectorAll(".lf-tab")) {
      btn.addEventListener("click", (ev) => {
        const isMobile = window.matchMedia?.("(max-width: 860px)").matches;
        const target = btn.dataset.tab;
        if (isMobile && target === TAB_VOD && state.activeTab === TAB_VOD) {
          ev.stopPropagation();
          if (vodSheetEl.hidden) openVodSheet();
          else closeVodSheet();
          return;
        }
        closeVodSheet();
        switchTab(target);
        syncMobileVodTabLabel();
      });
    }

    const searchEl = rootEl.querySelector("#lf-search");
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
    const bindHorizontalSplitter = (stageEl, handleEl, storageKey, defaultPct = 66) => {
      const topPane = stageEl.querySelector(".lf-stage-top");
      const botPane = stageEl.querySelector(".lf-stage-bottom");
      const topBtn = handleEl.querySelector('[data-side="top"]');
      const botBtn = handleEl.querySelector('[data-side="bottom"]');
      let lastPct = defaultPct;
      let collapsedSide = null; // null | "top" | "bottom"

      const saved = parseFloat(localStorage.getItem(storageKey) || "");
      if (Number.isFinite(saved) && saved >= 20 && saved <= 85) lastPct = saved;

      const applyHSplit = (side, pct = lastPct) => {
        collapsedSide = side;
        if (side === null) lastPct = pct;

        if (side === "top") {
          stageEl.style.setProperty("--lf-stage-top", "0px");
          stageEl.style.setProperty("--lf-stage-bot", "minmax(0, 1fr)");
        } else if (side === "bottom") {
          stageEl.style.setProperty("--lf-stage-top", "minmax(0, 1fr)");
          stageEl.style.setProperty("--lf-stage-bot", "0px");
        } else {
          stageEl.style.setProperty("--lf-stage-top", `${lastPct}%`);
          stageEl.style.setProperty("--lf-stage-bot", "minmax(0, 1fr)");
        }

        topPane.classList.toggle("lf-pane-collapsed", side === "top");
        botPane.classList.toggle("lf-pane-collapsed", side === "bottom");
        topBtn.textContent = side === "top" ? "▼" : "▲";
        topBtn.classList.toggle("active", side === "top");
        botBtn.textContent = side === "bottom" ? "▲" : "▼";
        botBtn.classList.toggle("active", side === "bottom");
      };
      applyHSplit(null, lastPct);

      topBtn.addEventListener("pointerdown", (ev) => ev.stopPropagation());
      topBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        applyHSplit(collapsedSide === "top" ? null : "top");
      });
      botBtn.addEventListener("pointerdown", (ev) => ev.stopPropagation());
      botBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        applyHSplit(collapsedSide === "bottom" ? null : "bottom");
      });

      handleEl.addEventListener("dblclick", () => {
        applyHSplit(null, defaultPct);
        try { localStorage.setItem(storageKey, String(defaultPct)); } catch { /* noop */ }
      });
      handleEl.addEventListener("pointerdown", (ev) => {
        ev.preventDefault();
        handleEl.classList.add("dragging");
        handleEl.setPointerCapture(ev.pointerId);
        const onMove = (moveEv) => {
          const rect = stageEl.getBoundingClientRect();
          if (!rect.height) return;
          const pct = Math.max(20, Math.min(85, ((moveEv.clientY - rect.top) / rect.height) * 100));
          applyHSplit(null, Number(pct.toFixed(1)));
          try { localStorage.setItem(storageKey, pct.toFixed(1)); } catch { /* noop */ }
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

    bindHorizontalSplitter(liveStage, rootEl.querySelector("#lf-live-hsplit"), "jellylive:liveStageSplit", 66);
    bindHorizontalSplitter(vodStage, rootEl.querySelector("#lf-vod-hsplit"), "jellylive:vodStageSplit", 66);

    rootEl.querySelector("#lf-vod-more").addEventListener("click", () => void loadVodItems(false));
    rootEl.querySelector("#lf-vod-all").addEventListener("click", () => void loadAllVodItems());
      function getFullscreenElement() {
        return (
          document.fullscreenElement ||
          document.webkitFullscreenElement ||
          document.mozFullScreenElement ||
          document.msFullscreenElement ||
          null
        );
      }

      function toggleFullscreen(video) {
        const box = video.closest(".lf-player-box") || video.parentElement;
        if (box && box.classList.contains("lf-fake-fullscreen")) {
          box.classList.remove("lf-fake-fullscreen");
          document.body.classList.remove("lf-fs-lock");
          try { screen.orientation?.unlock?.(); } catch {}
          return;
        }
        if (getFullscreenElement()) {
          const exit = document.exitFullscreen || document.webkitExitFullscreen || document.mozCancelFullScreen || document.msExitFullscreen;
          if (exit) {
            const p = exit.call(document);
            if (p && p.catch) p.catch(() => {});
          }
          document.body.classList.remove("lf-fs-lock");
          try { screen.orientation?.unlock?.(); } catch {}
          return;
        }
        const enterFake = () => {
          if (box) {
            box.classList.add("lf-fake-fullscreen");
            document.body.classList.add("lf-fs-lock");
          }
        };
        const tryEl = (el) => {
          const req = el.requestFullscreen || el.webkitRequestFullscreen || el.mozRequestFullScreen || el.msRequestFullscreen;
          if (!req) return Promise.reject(new Error("no fullscreen"));
          try {
            let r;
            try {
              r = req.call(el, { navigationUI: "hide" });
            } catch {
              r = req.call(el);
            }
            return r && r.catch ? r.catch(() => Promise.reject(new Error("rejected"))) : Promise.resolve();
          } catch (e) {
            return Promise.reject(e);
          }
        };
        const attempt = (box ? tryEl(box) : Promise.reject(new Error("no box")))
          .then(() => {
            try {
              const p = screen.orientation?.lock?.("landscape");
              if (p && p.catch) p.catch(() => {});
            } catch {}
          })
          .catch(() => {
            enterFake();
          });
        void attempt;
      }

  rootEl.querySelector("#lf-vod-btn-stop").addEventListener("click", () => {
      void stopVodStream().then(() => {
        setVodStatus("Playback stopped. Pick a movie or series to watch.");
      });
    });
  rootEl.querySelector("#lf-vod-btn-fs").addEventListener("click", () => {
      const video = rootEl.querySelector("#lf-vod-video");
      if (!video) return;
          toggleFullscreen(video);
    });
    rootEl.querySelector("#lf-btn-stop").addEventListener("click", () => {
      void stopActiveStream().then(() => {
        setStatus("Playback stopped. Pick a channel from the list to watch live.");
      });
    });
    rootEl.querySelector("#lf-btn-prev").addEventListener("click", () => zap(-1));
    rootEl.querySelector("#lf-btn-next").addEventListener("click", () => zap(1));
    const liveEpgCard = rootEl.querySelector("#lf-live-epg-card");
    const liveEpgBackdrop = rootEl.querySelector("#lf-live-epg-backdrop");
    const closeLiveEpg = () => {
      liveEpgCard?.classList.remove("lf-ep-sheet-open");
      if (liveEpgBackdrop) liveEpgBackdrop.hidden = true;
    };
    const openLiveEpg = () => {
      liveEpgCard?.classList.add("lf-ep-sheet-open");
      if (liveEpgBackdrop) liveEpgBackdrop.hidden = false;
    };
    rootEl.querySelector("#lf-btn-guide")?.addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (liveEpgCard?.classList.contains("lf-ep-sheet-open")) closeLiveEpg();
      else openLiveEpg();
    });
    rootEl.querySelector("#lf-live-epg-close")?.addEventListener("click", (ev) => {
      ev.stopPropagation();
      closeLiveEpg();
    });
    liveEpgBackdrop?.addEventListener("click", () => closeLiveEpg());
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && liveEpgCard?.classList.contains("lf-ep-sheet-open")) closeLiveEpg();
    });
    rootEl.querySelector("#lf-btn-fs").addEventListener("click", () => {
      const video = rootEl.querySelector("#lf-video");
      if (!video) return;
      toggleFullscreen(video);
    });

    function formatVideoTime(sec) {
      if (!Number.isFinite(sec) || sec < 0) return "0:00";
      const s = Math.floor(sec);
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      const r = s % 60;
      const pad = (n) => String(n).padStart(2, "0");
      return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${m}:${pad(r)}`;
    }

    function showToast(msg, tone = "info") {
      if (!msg) return;
      const key = `toast-${tone}`;
      setActivity(key, msg, msg);
      window.setTimeout(() => clearActivity(key, msg, tone === "error" ? "" : "ok", 2200, msg), 2200);
    }

    function attachVideoControls(video, { isLive = false } = {}) {
      if (!video || video.dataset.lfVctlBound) return;
      const box = video.closest(".lf-player-box");
      if (!box) return;
      video.dataset.lfVctlBound = "1";
      if (state.playerMode !== "custom") {
        box.classList.add("lf-native-player");
        video.setAttribute("controls", "");
      } else {
        box.classList.remove("lf-native-player");
        video.removeAttribute("controls");
      }

      const savedVol = Number(localStorage.getItem("jellylive:volume"));
      if (Number.isFinite(savedVol) && savedVol >= 0 && savedVol <= 1) {
        video.volume = savedVol;
      }

      const bar = document.createElement("div");
      bar.className = "lf-vctl";

      const metaRow = document.createElement("div");
      metaRow.className = "lf-vctl-meta";
      metaRow.hidden = true;
      const metaRatingEl = document.createElement("span");
      metaRatingEl.className = "lf-vctl-rating";
      metaRatingEl.hidden = true;
      const metaEndsEl = document.createElement("span");
      metaEndsEl.className = "lf-vctl-ends";
      metaEndsEl.hidden = true;
      metaRow.append(metaRatingEl, metaEndsEl);
      if (!isLive) bar.append(metaRow);

      const seekRow = document.createElement("div");
      seekRow.className = "lf-vctl-seek-row";
      let seekEl = null;
      let timeCurEl = null;
      let timeRemEl = null;
      let ratingEl = null;
      let endsAtEl = null;
      let livePillBtn = null;

      timeCurEl = document.createElement("span");
      timeCurEl.className = "lf-vctl-time lf-vctl-time-cur";
      timeCurEl.textContent = "0:00";

      seekEl = document.createElement("input");
      seekEl.type = "range";
      seekEl.className = "lf-vctl-seek";
      seekEl.min = "0";
      seekEl.max = "100";
      seekEl.step = "0.1";
      seekEl.value = isLive ? "100" : "0";
      seekEl.setAttribute("aria-label", isLive ? "Time-shift" : "Seek");

      timeRemEl = document.createElement("span");
      timeRemEl.className = "lf-vctl-time lf-vctl-time-rem";
      timeRemEl.textContent = "-0:00";

      seekRow.append(timeCurEl, seekEl, timeRemEl);
      if (isLive) seekRow.hidden = true;
      bar.append(seekRow);

      const row = document.createElement("div");
      row.className = "lf-vctl-row";

      let prevEpBtn = null;
      let nextEpBtn = null;
      if (!isLive) {
        prevEpBtn = document.createElement("button");
        prevEpBtn.type = "button";
        prevEpBtn.className = "lf-vctl-btn";
        prevEpBtn.title = "Previous episode";
        prevEpBtn.setAttribute("aria-label", "Previous episode");
        prevEpBtn.innerHTML = ICONS.prevEp;
        prevEpBtn.hidden = true;
        prevEpBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          const q = state.vodQueue;
          if (q?.playAt && q.index > 0) q.playAt(q.index - 1);
          poke();
        });
        row.append(prevEpBtn);

        const backBtn = document.createElement("button");
        backBtn.type = "button";
        backBtn.className = "lf-vctl-btn lf-vctl-wide lf-vctl-skip";
        backBtn.title = "Back 10s";
        backBtn.setAttribute("aria-label", "Back 10 seconds");
        backBtn.innerHTML = `${ICONS.back10}<span style="margin-left:0.125rem;">10</span>`;
        backBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          seekToTime(getEffectiveTime() - 10);
          showSeekFlash("left", "« 10s");
          poke();
        });
        row.append(backBtn);
      }

      const playBtn = document.createElement("button");
      playBtn.type = "button";
      playBtn.className = "lf-vctl-btn";
      playBtn.title = "Play / Pause";
      playBtn.setAttribute("aria-label", "Play / Pause");
      playBtn.innerHTML = ICONS.play;
      row.append(playBtn);

      const stopOverlayBtn = document.createElement("button");
      stopOverlayBtn.type = "button";
      stopOverlayBtn.className = "lf-vctl-btn";
      stopOverlayBtn.title = "Stop";
      stopOverlayBtn.setAttribute("aria-label", "Stop");
      stopOverlayBtn.innerHTML = ICONS.stop;
      stopOverlayBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        if (isLive) {
          void stopActiveStream().then(() => {
            setStatus("Playback stopped. Pick a channel from the list to watch live.");
          });
        } else {
          void stopVodStream().then(() => {
            setVodStatus("Playback stopped. Pick a movie or series to watch.");
          });
        }
      });
      row.append(stopOverlayBtn);

      if (!isLive) {
        const fwdBtn = document.createElement("button");
        fwdBtn.type = "button";
        fwdBtn.className = "lf-vctl-btn lf-vctl-wide lf-vctl-skip";
        fwdBtn.title = "Forward 10s";
        fwdBtn.setAttribute("aria-label", "Forward 10 seconds");
        fwdBtn.innerHTML = `${ICONS.fwd10}<span style="margin-left:0.125rem;">10</span>`;
        fwdBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          seekToTime(getEffectiveTime() + 10);
          showSeekFlash("right", "10s »");
          poke();
        });
        row.append(fwdBtn);

        nextEpBtn = document.createElement("button");
        nextEpBtn.type = "button";
        nextEpBtn.className = "lf-vctl-btn";
        nextEpBtn.title = "Next episode";
        nextEpBtn.setAttribute("aria-label", "Next episode");
        nextEpBtn.innerHTML = ICONS.nextEp;
        nextEpBtn.hidden = true;
        nextEpBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          const q = state.vodQueue;
          if (q?.playAt && q.index < q.length - 1) q.playAt(q.index + 1);
          poke();
        });
        row.append(nextEpBtn);

        window.__lfSyncVodQueue = () => {
          const q = state.vodQueue;
          const hasQueue = Boolean(q && q.length > 1 && typeof q.playAt === "function");
          if (prevEpBtn) {
            prevEpBtn.hidden = !hasQueue;
            prevEpBtn.disabled = !hasQueue || q.index <= 0;
          }
          if (nextEpBtn) {
            nextEpBtn.hidden = !hasQueue;
            nextEpBtn.disabled = !hasQueue || q.index < 0 || q.index >= q.length - 1;
          }
        };
        window.__lfSyncVodQueue();
      }

      if (isLive) {
        livePillBtn = document.createElement("button");
        livePillBtn.type = "button";
        livePillBtn.className = "lf-vctl-live";
        livePillBtn.title = "Jump to live edge";
        livePillBtn.setAttribute("aria-label", "Jump to live edge");
        livePillBtn.textContent = "LIVE";
        livePillBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          try {
            if (video.seekable && video.seekable.length > 0) {
              const end = video.seekable.end(video.seekable.length - 1);
              if (Number.isFinite(end) && end > 0) {
                video.currentTime = Math.max(0, end - 0.5);
              }
            }
          } catch { /* ignore */ }
          void video.play().catch(() => {});
          poke();
        });
        row.append(livePillBtn);
      } else {
        ratingEl = document.createElement("span");
        ratingEl.className = "lf-vctl-rating";
        ratingEl.hidden = true;
        endsAtEl = document.createElement("span");
        endsAtEl.className = "lf-vctl-ends";
        endsAtEl.hidden = true;
        row.append(ratingEl, endsAtEl);
      }

      const spacer = document.createElement("div");
      spacer.className = "lf-vctl-spacer";
      row.append(spacer);

      const getActiveMediaItem = () => {
        if (isLive) {
          return state.channels?.find((c) => String(c.Id) === String(state.selectedChannelId)) || null;
        }
        return state.vodItems?.find((v) => String(v.Id) === String(state.selectedVodId)) || null;
      };
      const bookmarksKey = () => `jellylive:bookmarks:${getApi()?.getCurrentUserId?.() || "anon"}`;
      const readBookmarks = () => {
        try {
          const parsed = JSON.parse(localStorage.getItem(bookmarksKey()) || "{}");
          return parsed && typeof parsed === "object" ? parsed : {};
        } catch {
          return {};
        }
      };
      const saveBookmark = (itemId, sec) => {
        const all = readBookmarks();
        all[String(itemId)] = { time: Math.max(0, Math.floor(sec)), savedAt: Date.now() };
        try { localStorage.setItem(bookmarksKey(), JSON.stringify(all)); } catch { /* noop */ }
      };

      const favPlayerBtn = document.createElement("button");
      favPlayerBtn.type = "button";
      favPlayerBtn.className = "lf-vctl-btn lf-vctl-fav";
      favPlayerBtn.title = "Add to favorites";
      favPlayerBtn.setAttribute("aria-label", "Add to favorites");
      const syncFavPlayerBtn = () => {
        const item = getActiveMediaItem();
        if (!item) {
          favPlayerBtn.disabled = true;
          favPlayerBtn.classList.remove("active");
          favPlayerBtn.innerHTML = ICONS.heart;
          return;
        }
        favPlayerBtn.disabled = false;
        const active = isLive
          ? getLiveFavSet(state.activeSourceId).has(String(item.Id))
          : isVodFav(item.Id);
        favPlayerBtn.classList.toggle("active", active);
        favPlayerBtn.title = active ? "Remove from favorites" : "Add to favorites";
        favPlayerBtn.setAttribute("aria-label", active ? "Remove from favorites" : "Add to favorites");
        favPlayerBtn.innerHTML = active ? ICONS.heartFilled : ICONS.heart;
      };
      favPlayerBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const item = getActiveMediaItem();
        if (!item) return;
        const added = isLive
          ? toggleLiveFav(state.activeSourceId, item.Id)
          : toggleVodFav(item);
        syncFavPlayerBtn();
        if (isLive) {
          try { renderCategories(); renderChannels(); } catch { /* noop */ }
        }
        showToast(
          added ? `Added "${item.Name}" to favorites.` : `Removed "${item.Name}" from favorites.`,
          "info"
        );
        poke();
      });
      row.append(favPlayerBtn);

      const volWrap = document.createElement("div");
      volWrap.className = "lf-vctl-vol-wrap";

      const muteBtn = document.createElement("button");
      muteBtn.type = "button";
      muteBtn.className = "lf-vctl-btn";
      muteBtn.title = "Volume / Mute";
      muteBtn.setAttribute("aria-label", "Volume / Mute");
      muteBtn.innerHTML = ICONS.volOn;

      const volPop = document.createElement("div");
      volPop.className = "lf-vctl-vol-pop";
      const volPct = document.createElement("span");
      volPct.className = "lf-vctl-vol-pct";
      volPct.textContent = `${Math.round((video.muted ? 0 : video.volume) * 100)}%`;

      const volEl = document.createElement("input");
      volEl.type = "range";
      volEl.className = "lf-vctl-vol";
      volEl.min = "0";
      volEl.max = "1";
      volEl.step = "0.05";
      volEl.value = String(video.muted ? 0 : video.volume);
      volEl.setAttribute("aria-label", "Volume");
      volEl.setAttribute("orient", "vertical");

      volPop.append(volPct, volEl);
      volWrap.append(muteBtn, volPop);
      row.append(volWrap);

      const bookmarkBtn = document.createElement("button");
      bookmarkBtn.type = "button";
      bookmarkBtn.className = "lf-vctl-btn lf-vctl-bookmark";
      bookmarkBtn.title = "Bookmark current time";
      bookmarkBtn.setAttribute("aria-label", "Bookmark current time");
      bookmarkBtn.innerHTML = ICONS.bookmark;
      const syncBookmarkBtn = () => {
        const item = getActiveMediaItem();
        if (!item) {
          bookmarkBtn.disabled = true;
          bookmarkBtn.classList.remove("active");
          bookmarkBtn.innerHTML = ICONS.bookmark;
          return;
        }
        bookmarkBtn.disabled = false;
        const saved = readBookmarks()[String(item.Id)];
        const hasBm = Boolean(saved && Number.isFinite(saved.time));
        bookmarkBtn.classList.toggle("active", hasBm);
        bookmarkBtn.title = hasBm
          ? `Bookmarked at ${formatVideoTime(saved.time)} (click to update)`
          : "Bookmark current time";
        bookmarkBtn.innerHTML = hasBm ? ICONS.bookmarkFilled : ICONS.bookmark;
      };
      bookmarkBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const item = getActiveMediaItem();
        if (!item) return;
        const curSec = getEffectiveTime();
        saveBookmark(item.Id, curSec);
        syncBookmarkBtn();
        showToast(`Bookmarked "${item.Name}" at ${formatVideoTime(curSec)}.`, "info");
        poke();
      });
      row.append(bookmarkBtn);

      if (!isLive) {
        const speeds = [1, 1.25, 1.5, 2];
        const speedBtn = document.createElement("button");
        speedBtn.type = "button";
        speedBtn.className = "lf-vctl-btn lf-vctl-wide lf-vctl-speed-btn";
        speedBtn.title = "Playback speed";
        speedBtn.setAttribute("aria-label", "Playback speed");
        speedBtn.textContent = "1×";
        speedBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          const curIdx = speeds.indexOf(video.playbackRate);
          const next = speeds[(curIdx + 1) % speeds.length];
          video.playbackRate = next;
          speedBtn.textContent = `${next}×`;
          poke();
        });
        row.append(speedBtn);
      }

      const isTvDevice = Boolean(
        window.App?.layoutManager?.tv ||
        document.documentElement?.classList?.contains("layout-tv") ||
        document.body?.classList?.contains("layout-tv") ||
        /Android TV|SmartTV|Tizen|WebOS|BRAVIA|AFT|Xbox|PlayStation|CrKey|Roku|GoogleTV|AppleTV/i.test(navigator.userAgent || "")
      );
      if (!isTvDevice) {
        const castMenu = document.createElement("div");
        castMenu.className = "lf-cast-menu";
        castMenu.hidden = true;
        box.append(castMenu);

        const closeCastMenu = () => { castMenu.hidden = true; };
        const showCastHint = (msg, detail = "") => {
          setActivity("cast-hint", msg, detail || msg);
          window.setTimeout(() => clearActivity("cast-hint", msg, "", 2500, detail || msg), 2400);
        };

        const runBrowserCast = () => {
          closeCastMenu();
          if (!video.currentSrc && !video.src) {
            showCastHint("Play first to cast", "Start a channel or title before casting.");
            return;
          }
          if (video.remote && typeof video.remote.prompt === "function") {
            video.remote.prompt().catch((err) => {
              const name = err?.name || "";
              if (name === "AbortError") return;
              if (name === "NotFoundError") {
                showCastHint("No Cast devices", "No Chromecast or remote playback devices found on this network.");
              } else if (name === "NotSupportedError") {
                showCastHint("Cast unsupported", "This stream (MSE/blob) can't cast directly - use your browser menu -> Cast tab.");
              } else if (name === "InvalidStateError") {
                showCastHint("Cast unavailable", "Stream isn't ready to cast yet.");
              } else {
                showCastHint("Cast failed", err?.message || "Use your browser menu -> Cast tab.");
              }
            });
          } else if (typeof video.webkitShowPlaybackTargetPicker === "function") {
            try {
              video.webkitShowPlaybackTargetPicker();
            } catch (err) {
              showCastHint("Cast failed", err?.message || "AirPlay picker unavailable.");
            }
          } else {
            showCastHint("Cast unavailable", "Browser does not support native casting.");
          }
        };

        const castBtn = document.createElement("button");
        castBtn.type = "button";
        castBtn.className = "lf-vctl-btn";
        castBtn.title = "Cast to device";
        castBtn.setAttribute("aria-label", "Cast to device");
        castBtn.innerHTML = ICONS.cast;
        castBtn.addEventListener("click", async (ev) => {
          ev.stopPropagation();
          poke();
          if (!castMenu.hidden) {
            closeCastMenu();
            return;
          }
          castMenu.innerHTML = `<div class="lf-cast-menu-title">Cast to device</div><div class="lf-cast-menu-empty">Searching devices…</div>`;
          castMenu.hidden = false;

          let sessions = [];
          try {
            const api = getApi();
            const userId = api?.getCurrentUserId?.();
            const myDevId = api?.deviceId?.() || api?._deviceId || "";
            const url = userId ? `Sessions?ControllableByUserId=${encodeURIComponent(userId)}` : "Sessions";
            const res = await apiJson(url, { silent: true });
            sessions = (Array.isArray(res) ? res : []).filter((s) =>
              s && s.Id && s.SupportsRemoteControl !== false && (!myDevId || s.DeviceId !== myDevId)
            );
          } catch {
            sessions = [];
          }

          castMenu.replaceChildren();
          const titleEl = document.createElement("div");
          titleEl.className = "lf-cast-menu-title";
          titleEl.textContent = "Cast to device";
          castMenu.append(titleEl);

          if (!sessions.length) {
            const empty = document.createElement("div");
            empty.className = "lf-cast-menu-empty";
            empty.textContent = "No other Jellyfin devices online.";
            castMenu.append(empty);
          } else {
            for (const s of sessions) {
              const btn = document.createElement("button");
              btn.type = "button";
              btn.className = "lf-cast-menu-item";
              const devName = s.DeviceName || s.Client || "Device";
              const subText = [s.Client, s.UserName].filter(Boolean).join(" · ") || "Jellyfin client";
              const devEl = document.createElement("span");
              devEl.textContent = devName;
              const subEl2 = document.createElement("span");
              subEl2.className = "lf-cast-menu-sub";
              subEl2.textContent = subText;
              btn.append(devEl, subEl2);
              btn.addEventListener("click", async (cev) => {
                cev.stopPropagation();
                closeCastMenu();
                const currentId = isLive ? state.selectedChannelId : state.selectedVodId;
                if (!currentId) {
                  showCastHint("Play first to cast", "Start a channel or title before casting.");
                  return;
                }
                if (isDirectSourceActive()) {
                  showCastHint("Direct IPTV stream", `Direct IPTV streams can't be pushed via Jellyfin remote sessions to ${devName}. Use Browser Cast.`);
                  return;
                }
                try {
                  await apiJson(
                    `Sessions/${encodeURIComponent(s.Id)}/Playing?PlayCommand=PlayNow&ItemIds=${encodeURIComponent(currentId)}`,
                    { method: "POST", silent: true }
                  );
                  showCastHint(`Casting to ${devName}`, `Sent playback command to ${devName}.`);
                } catch (err) {
                  showCastHint("Cast failed", err?.message || `Could not cast to ${devName}.`);
                }
              });
              castMenu.append(btn);
            }
          }

          if (
            (video.remote && typeof video.remote.prompt === "function") ||
            typeof video.webkitShowPlaybackTargetPicker === "function"
          ) {
            const sep = document.createElement("div");
            sep.className = "lf-cast-menu-sep";
            castMenu.append(sep);
            const nativeBtn = document.createElement("button");
            nativeBtn.type = "button";
            nativeBtn.className = "lf-cast-menu-item";
            nativeBtn.innerHTML = `<span>Browser Cast / AirPlay…</span><span class="lf-cast-menu-sub">Chromecast &amp; local devices</span>`;
            nativeBtn.addEventListener("click", (nev) => {
              nev.stopPropagation();
              runBrowserCast();
            });
            castMenu.append(nativeBtn);
          }
        });
        document.addEventListener("click", (ev) => {
          if (!castMenu.hidden && !castMenu.contains(ev.target) && ev.target !== castBtn && !castBtn.contains(ev.target)) {
            closeCastMenu();
          }
        });
        document.addEventListener("keydown", (ev) => {
          if (ev.key === "Escape" && !castMenu.hidden) closeCastMenu();
        });
        row.append(castBtn);
      }

      const supportsStdPip = Boolean(document.pictureInPictureEnabled && typeof video.requestPictureInPicture === "function");
      const supportsWebkitPip = Boolean(
        typeof video.webkitSupportsPresentationMode === "function" &&
        video.webkitSupportsPresentationMode("picture-in-picture") &&
        typeof video.webkitSetPresentationMode === "function"
      );
      if (supportsStdPip || supportsWebkitPip) {
        const pipBtn = document.createElement("button");
        pipBtn.type = "button";
        pipBtn.className = "lf-vctl-btn";
        pipBtn.title = "Picture in Picture";
        pipBtn.setAttribute("aria-label", "Picture in Picture");
        pipBtn.innerHTML = ICONS.pip;
        const syncPipBtn = () => {
          const active =
            document.pictureInPictureElement === video ||
            video.webkitPresentationMode === "picture-in-picture";
          pipBtn.classList.toggle("active", active);
          pipBtn.title = active ? "Exit Picture in Picture" : "Picture in Picture";
          pipBtn.setAttribute("aria-label", active ? "Exit Picture in Picture" : "Picture in Picture");
        };
        pipBtn.addEventListener("click", async (ev) => {
          ev.stopPropagation();
          try {
            if (supportsStdPip) {
              if (document.pictureInPictureElement === video) {
                await document.exitPictureInPicture();
              } else {
                if (video.readyState < 1) {
                  showToast("Start playing a stream first to use Picture in Picture.", "info");
                  return;
                }
                await video.requestPictureInPicture();
              }
            } else if (supportsWebkitPip) {
              const nextMode = video.webkitPresentationMode === "picture-in-picture" ? "inline" : "picture-in-picture";
              video.webkitSetPresentationMode(nextMode);
            }
          } catch (err) {
            const msg = err && err.message ? err.message : "Picture in Picture isn't available in this browser.";
            showToast(`Picture in Picture failed: ${msg}`, "error");
          }
          syncPipBtn();
        });
        video.addEventListener("enterpictureinpicture", syncPipBtn);
        video.addEventListener("leavepictureinpicture", syncPipBtn);
        video.addEventListener("webkitpresentationmodechanged", syncPipBtn);
        row.append(pipBtn);
      }

      const aspectModes = [
        { key: "fit", label: "Fit", cls: "lf-aspect-fit", fit: "contain" },
        { key: "fill", label: "Fill (crop)", cls: "lf-aspect-fill", fit: "cover" },
        { key: "stretch", label: "Stretch", cls: "lf-aspect-stretch", fit: "fill" },
      ];
      const speedModes = [0.5, 0.75, 1, 1.25, 1.5, 2];
      let aspectIdx = 0;

      const settingsBtn = document.createElement("button");
      settingsBtn.type = "button";
      settingsBtn.className = "lf-vctl-btn";
      settingsBtn.title = "Player settings";
      settingsBtn.setAttribute("aria-label", "Player settings");
      settingsBtn.setAttribute("aria-expanded", "false");
      settingsBtn.innerHTML = ICONS.sliders;

      const settingsPanel = document.createElement("div");
      settingsPanel.className = "lf-vctl-settings";
      settingsPanel.hidden = true;
      settingsPanel.setAttribute("role", "dialog");
      settingsPanel.setAttribute("aria-label", "Player settings");
      settingsPanel.addEventListener("click", (ev) => ev.stopPropagation());

      const stHead = document.createElement("div");
      stHead.className = "lf-vctl-st-head";
      const stTitle = document.createElement("span");
      stTitle.textContent = "Settings";
      const stClose = document.createElement("button");
      stClose.type = "button";
      stClose.className = "lf-vctl-st-close";
      stClose.title = "Close settings";
      stClose.setAttribute("aria-label", "Close settings");
      stClose.innerHTML = ICONS.close;
      stHead.append(stTitle, stClose);

      const imgLabel = document.createElement("div");
      imgLabel.className = "lf-vctl-st-label";
      imgLabel.innerHTML = '<span class="lf-vctl-st-dot"></span>IMAGE';

      const imgList = document.createElement("div");
      imgList.className = "lf-vctl-st-list";
      const imgBtns = aspectModes.map((mode, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "lf-vctl-st-item";
        const lbl = document.createElement("span");
        lbl.textContent = mode.label;
        const chk = document.createElement("span");
        chk.className = "lf-vctl-st-check";
        chk.innerHTML = ICONS.check;
        btn.append(lbl, chk);
        btn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          aspectIdx = idx;
          applyAspect();
        });
        imgList.append(btn);
        return btn;
      });

      const applyAspect = () => {
        const mode = aspectModes[aspectIdx];
        aspectModes.forEach((m) => video.classList.remove(m.cls));
        video.classList.add(mode.cls);
        video.style.setProperty("object-fit", mode.fit, "important");
        imgBtns.forEach((btn, idx) => {
          const active = idx === aspectIdx;
          btn.classList.toggle("active", active);
          btn.setAttribute("aria-checked", active ? "true" : "false");
        });
      };

      const spdLabel = document.createElement("div");
      spdLabel.className = "lf-vctl-st-label";
      spdLabel.innerHTML = '<span class="lf-vctl-st-dot"></span>PLAYBACK SPEED';

      const spdRow = document.createElement("div");
      spdRow.className = "lf-vctl-st-speeds";
      const spdBtns = speedModes.map((rate) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "lf-vctl-st-speed";
        btn.textContent = `${rate}×`;
        btn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          video.playbackRate = rate;
          syncSpeed();
        });
        spdRow.append(btn);
        return { rate, btn };
      });

      const syncSpeed = () => {
        const cur = Number(video.playbackRate) || 1;
        spdBtns.forEach(({ rate, btn }) => {
          btn.classList.toggle("active", Math.abs(cur - rate) < 0.01);
        });
      };

      const qualLabel = document.createElement("div");
      qualLabel.className = "lf-vctl-st-label";
      qualLabel.innerHTML = '<span class="lf-vctl-st-dot"></span>QUALITY';

      const qualList = document.createElement("div");
      qualList.className = "lf-vctl-st-list";

      const getActiveHls = () => (isLive ? state.hls : state.vodHls);
      const syncQualityMenu = () => {
        qualList.replaceChildren();
        const hls = getActiveHls();
        const levels = Array.isArray(hls?.levels) ? hls.levels : [];
        if (!hls || levels.length === 0) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "lf-vctl-st-item active";
          btn.disabled = true;
          btn.innerHTML = `<span>Auto (Direct)</span><span class="lf-vctl-st-check">${ICONS.check}</span>`;
          qualList.append(btn);
          return;
        }
        const curLevel = Number(hls.currentLevel);
        const makeQualBtn = (label, levelIdx) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "lf-vctl-st-item";
          const isActive = levelIdx === -1 ? (curLevel < 0 || hls.autoLevelEnabled) : (!hls.autoLevelEnabled && curLevel === levelIdx);
          btn.classList.toggle("active", isActive);
          btn.setAttribute("aria-checked", isActive ? "true" : "false");
          btn.innerHTML = `<span>${label}</span><span class="lf-vctl-st-check">${ICONS.check}</span>`;
          btn.addEventListener("click", (ev) => {
            ev.stopPropagation();
            hls.currentLevel = levelIdx;
            syncQualityMenu();
          });
          return btn;
        };
        qualList.append(makeQualBtn("Auto", -1));
        levels.forEach((lvl, idx) => {
          const h = lvl?.height ? `${lvl.height}p` : `Level ${idx + 1}`;
          const br = lvl?.bitrate ? ` (${Math.round(lvl.bitrate / 1000)} kbps)` : "";
          qualList.append(makeQualBtn(`${h}${br}`, idx));
        });
      };

      const infoOverlay = document.createElement("div");
      infoOverlay.className = "lf-vctl-info";
      infoOverlay.hidden = true;
      infoOverlay.addEventListener("click", (ev) => ev.stopPropagation());
      const infoClose = document.createElement("button");
      infoClose.type = "button";
      infoClose.className = "lf-vctl-st-close lf-vctl-info-close";
      infoClose.title = "Close playback info";
      infoClose.setAttribute("aria-label", "Close playback info");
      infoClose.innerHTML = ICONS.close;
      const infoBody = document.createElement("div");
      infoBody.className = "lf-vctl-info-body";
      infoOverlay.append(infoClose, infoBody);
      box.append(infoOverlay);

      let infoTimer = null;
      const renderPlaybackInfo = () => {
        const hls = getActiveHls();
        const mode = hls ? "HLS" : (isLive && state.mpegts ? "MPEG-TS" : "Direct");
        const res = video.videoWidth && video.videoHeight ? `${video.videoWidth}×${video.videoHeight}` : "—";
        const buffered = video.buffered && video.buffered.length > 0
          ? Math.max(0, video.buffered.end(video.buffered.length - 1) - video.currentTime).toFixed(1) + "s"
          : "0.0s";
        let liveDelay = "—";
        if (isLive && video.seekable && video.seekable.length > 0) {
          const end = video.seekable.end(video.seekable.length - 1);
          liveDelay = `${Math.max(0, end - video.currentTime).toFixed(1)}s`;
        }
        const lvl = hls?.levels?.[hls.currentLevel];
        const bitrate = lvl?.bitrate ? `${Math.round(lvl.bitrate / 1000)} kbps` : "—";
        const item = getActiveMediaItem();
        const bm = item ? readBookmarks()[String(item.Id)] : null;
        const rows = [
          ["Mode", mode],
          ["Resolution", res],
          ["Bitrate", bitrate],
          ["Buffer", buffered],
          ["Speed", `${Number(video.playbackRate || 1)}×`],
          ["Aspect", aspectModes[aspectIdx]?.label || "Fit"],
          isLive ? ["Behind Live", liveDelay] : ["Time", `${formatVideoTime(getEffectiveTime())} / ${formatVideoTime(getEffectiveDuration())}`],
          ["Bookmark", bm ? formatVideoTime(bm.time) : "—"],
        ];
        infoBody.innerHTML = rows.map(([k, v]) => `<div class="lf-vctl-info-row"><span>${k}</span><strong>${v}</strong></div>`).join("");
      };

      const infoToggleBtn = document.createElement("button");
      infoToggleBtn.type = "button";
      infoToggleBtn.className = "lf-vctl-st-item";
      infoToggleBtn.innerHTML = `<span>Playback Info</span><span class="lf-vctl-st-check">${ICONS.info}</span>`;
      const stopInfoTimer = () => {
        if (infoTimer) { window.clearInterval(infoTimer); infoTimer = null; }
      };
      infoToggleBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const show = infoOverlay.hidden;
        infoOverlay.hidden = !show;
        infoToggleBtn.classList.toggle("active", show);
        stopInfoTimer();
        if (show) {
          renderPlaybackInfo();
          infoTimer = window.setInterval(renderPlaybackInfo, 1000);
          closeSettings();
        }
      });
      infoClose.addEventListener("click", (ev) => {
        ev.stopPropagation();
        infoOverlay.hidden = true;
        infoToggleBtn.classList.remove("active");
        stopInfoTimer();
      });

      video.addEventListener("ratechange", syncSpeed);
      applyAspect();
      syncSpeed();

      settingsPanel.append(stHead, imgLabel, imgList, spdLabel, spdRow, qualLabel, qualList, infoToggleBtn);
      box.append(settingsPanel);

      const closeSettings = () => {
        if (settingsPanel.hidden) return;
        settingsPanel.hidden = true;
        settingsBtn.setAttribute("aria-expanded", "false");
      };
      const toggleSettings = (ev) => {
        ev.stopPropagation();
        const open = settingsPanel.hidden;
        settingsPanel.hidden = !open;
        settingsBtn.setAttribute("aria-expanded", open ? "true" : "false");
        if (open) {
          syncSpeed();
          syncQualityMenu();
          syncFavPlayerBtn();
          syncBookmarkBtn();
          box.classList.add("lf-vctl-active");
          box.classList.remove("lf-vctl-idle");
        }
      };

      settingsBtn.addEventListener("click", toggleSettings);
      stClose.addEventListener("click", (ev) => {
        ev.stopPropagation();
        closeSettings();
      });
      document.addEventListener("click", (ev) => {
        if (!settingsPanel.hidden && !settingsPanel.contains(ev.target) && ev.target !== settingsBtn && !settingsBtn.contains(ev.target)) {
          closeSettings();
        }
      });
      document.addEventListener("keydown", (ev) => {
        if (ev.key === "Escape" && !settingsPanel.hidden) closeSettings();
      });

      row.append(settingsBtn);

      const fsBtn = document.createElement("button");
      fsBtn.type = "button";
      fsBtn.className = "lf-vctl-btn";
      const syncFsBtn = () => {
        const inFs = getFullscreenElement() === box || getFullscreenElement() === video || box.classList.contains("lf-fake-fullscreen");
        fsBtn.title = inFs ? "Exit Fullscreen" : "Fullscreen";
        fsBtn.setAttribute("aria-label", inFs ? "Exit Fullscreen" : "Fullscreen");
        fsBtn.innerHTML = inFs ? ICONS.minimize : ICONS.maximize;
      };
      syncFsBtn();
      fsBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        toggleFullscreen(video);
        syncFsBtn();
      });
      document.addEventListener("fullscreenchange", () => {
        if (!getFullscreenElement() && !document.querySelector(".lf-fake-fullscreen")) {
          document.body.classList.remove("lf-fs-lock");
        }
        syncFsBtn();
      });
      document.addEventListener("webkitfullscreenchange", syncFsBtn);
      row.append(fsBtn);

      bar.append(row);
      box.append(bar);

      let idleTimer = null;
      const syncPlay = () => {
        const paused = video.paused || video.ended;
        playBtn.innerHTML = paused ? ICONS.play : ICONS.pause;
        box.classList.toggle("lf-vctl-paused", paused);
        if (paused) {
          box.classList.remove("lf-vctl-idle");
          window.clearTimeout(idleTimer);
        }
        const hasMedia = Boolean(video.currentSrc || video.src);
        stopOverlayBtn.disabled = !hasMedia;
        const extStop = rootEl?.querySelector(isLive ? "#lf-btn-stop" : "#lf-vod-btn-stop");
        if (extStop && hasMedia) extStop.hidden = false;
      };
      const syncVol = () => {
        const muted = video.muted || video.volume === 0;
        const val = muted ? 0 : video.volume;
        muteBtn.innerHTML = muted ? ICONS.volOff : ICONS.volOn;
        volEl.value = String(val);
        volPct.textContent = `${Math.round(val * 100)}%`;
      };
      const getEffectiveDuration = () => {
        const known = Number(video.dataset.lfKnownDuration);
        if (Number.isFinite(known) && known > 0) return known;
        return Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
      };
      const getEffectiveTime = () => {
        const offset = Number(video.dataset.lfSeekOffset) || 0;
        const cur = Number.isFinite(video.currentTime) ? video.currentTime : 0;
        return offset + cur;
      };
      const seekToTime = (targetSec) => {
        const dur = getEffectiveDuration();
        const clamped = Math.max(0, dur > 0 ? Math.min(dur, targetSec) : targetSec);
        const aacBase = video.dataset.lfAacBaseUrl;
        if (aacBase) {
          const startAt = Math.floor(clamped);
          video.dataset.lfSeekOffset = String(startAt);
          video.src = startAt > 0 ? `${aacBase}&start=${startAt}` : aacBase;
          void video.play().catch(() => {});
        } else {
          video.currentTime = clamped;
        }
      };

      let isDraggingSeek = false;
      const syncTime = () => {
        syncFavPlayerBtn();
        syncBookmarkBtn();
        if (isLive) {
          if (video.seekable && video.seekable.length > 0 && seekEl) {
            const start = video.seekable.start(0);
            const end = video.seekable.end(video.seekable.length - 1);
            const span = end - start;
            if (Number.isFinite(span) && span > 2) {
              seekRow.hidden = false;
              const behind = Math.max(0, end - video.currentTime);
              if (!isDraggingSeek) {
                const pct = ((video.currentTime - start) / span) * 100;
                seekEl.value = String(Math.max(0, Math.min(100, pct)));
                if (timeCurEl) timeCurEl.textContent = formatVideoTime(Math.max(0, video.currentTime - start));
                if (timeRemEl) timeRemEl.textContent = `-${formatVideoTime(behind)}`;
              }
              if (livePillBtn) {
                const isBehind = behind > 3;
                livePillBtn.classList.toggle("behind", isBehind);
                livePillBtn.textContent = isBehind ? `LIVE -${formatVideoTime(behind)}` : "LIVE";
              }
            } else {
              seekRow.hidden = true;
              if (livePillBtn) {
                livePillBtn.classList.remove("behind");
                livePillBtn.textContent = "LIVE";
              }
            }
          }
          return;
        }
        if (!seekEl) return;
        const dur = getEffectiveDuration();
        const cur = getEffectiveTime();
        const rem = Math.max(0, dur - cur);
        if (!isDraggingSeek) {
          seekEl.value = dur > 0 ? String(Math.min(100, (cur / dur) * 100)) : "0";
          if (timeCurEl) timeCurEl.textContent = formatVideoTime(cur);
          if (timeRemEl) timeRemEl.textContent = dur > 0 ? `-${formatVideoTime(rem)}` : "-0:00";
        }
        let hasRating = false;
        let hasEnds = false;
        if (ratingEl) {
          const item = getActiveMediaItem();
          const rawRating = Number(item?.CommunityRating ?? item?.__tmdb?.rating ?? item?.__tmdb?.Rating);
          if (Number.isFinite(rawRating) && rawRating > 0) {
            hasRating = true;
            const html = `${ICONS.starFilled}<span>${rawRating.toFixed(1)}</span>`;
            ratingEl.hidden = false;
            ratingEl.innerHTML = html;
            metaRatingEl.hidden = false;
            metaRatingEl.innerHTML = html;
          } else {
            ratingEl.hidden = true;
            metaRatingEl.hidden = true;
          }
        }
        if (endsAtEl) {
          if (dur > 0 && rem > 0) {
            hasEnds = true;
            const endDt = new Date(Date.now() + rem * 1000);
            const txt = `Ends at ${endDt.getHours()}:${String(endDt.getMinutes()).padStart(2, "0")}`;
            endsAtEl.hidden = false;
            endsAtEl.textContent = txt;
            metaEndsEl.hidden = false;
            metaEndsEl.textContent = txt;
          } else {
            endsAtEl.hidden = true;
            metaEndsEl.hidden = true;
          }
        }
        metaRow.hidden = !(hasRating || hasEnds);
      };
      const poke = () => {
        box.classList.add("lf-vctl-active");
        box.classList.remove("lf-vctl-idle");
        window.clearTimeout(idleTimer);
        if (!video.paused && !video.ended) {
          idleTimer = window.setTimeout(() => {
            box.classList.remove("lf-vctl-active");
            box.classList.add("lf-vctl-idle");
          }, 2500);
        }
      };

      playBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        if (video.paused || video.ended) void video.play().catch(() => {});
        else video.pause();
        poke();
      });
      const closeVolPop = () => volWrap.classList.remove("open");
      muteBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const isCoarse = window.matchMedia?.("(pointer: coarse)").matches;
        if (isCoarse && !volWrap.classList.contains("open")) {
          volWrap.classList.add("open");
          poke();
          return;
        }
        video.muted = !video.muted;
        if (!video.muted && video.volume === 0) video.volume = 0.7;
        syncVol();
        poke();
      });
      volPop.addEventListener("click", (ev) => ev.stopPropagation());
      document.addEventListener("click", (ev) => {
        if (!volWrap.contains(ev.target)) closeVolPop();
      });
      document.addEventListener("keydown", (ev) => {
        if (ev.key === "Escape") closeVolPop();
      });
      volEl.addEventListener("input", () => {
        const v = Number(volEl.value);
        video.volume = v;
        video.muted = v === 0;
        try { localStorage.setItem("jellylive:volume", String(v)); } catch { /* noop */ }
        syncVol();
        poke();
      });
      if (seekEl) {
        seekEl.addEventListener("pointerdown", () => { isDraggingSeek = true; });
        seekEl.addEventListener("input", () => {
          isDraggingSeek = true;
          if (isLive && video.seekable && video.seekable.length > 0 && livePillBtn) {
            const start = video.seekable.start(0);
            const end = video.seekable.end(video.seekable.length - 1);
            const preview = start + (Number(seekEl.value) / 100) * (end - start);
            const behind = Math.max(0, end - preview);
            livePillBtn.textContent = behind > 3 ? `LIVE -${formatVideoTime(behind)}` : "LIVE";
            poke();
            return;
          }
          const dur = getEffectiveDuration();
          if (dur > 0) {
            const preview = (Number(seekEl.value) / 100) * dur;
            if (timeCurEl) timeCurEl.textContent = formatVideoTime(preview);
            if (timeRemEl) timeRemEl.textContent = `-${formatVideoTime(Math.max(0, dur - preview))}`;
          }
          poke();
        });
        seekEl.addEventListener("change", () => {
          isDraggingSeek = false;
          if (isLive && video.seekable && video.seekable.length > 0) {
            const start = video.seekable.start(0);
            const end = video.seekable.end(video.seekable.length - 1);
            const target = start + (Number(seekEl.value) / 100) * (end - start);
            video.currentTime = Math.max(start, Math.min(end - 0.5, target));
            poke();
            return;
          }
          const dur = getEffectiveDuration();
          if (dur > 0) {
            seekToTime((Number(seekEl.value) / 100) * dur);
          }
          poke();
        });
      }

      video.addEventListener("click", () => {
        const isCoarse = window.matchMedia?.("(pointer: coarse)").matches;
        if (isCoarse && !video.paused && !video.ended && !box.classList.contains("lf-vctl-active")) {
          // On touch screens, first tap reveals controls instead of pausing unexpectedly
          poke();
          return;
        }
        if (video.paused || video.ended) void video.play().catch(() => {});
        else video.pause();
        poke();
      });
      const seekFlashEl = document.createElement("div");
      seekFlashEl.className = "lf-vctl-seek-flash";
      seekFlashEl.hidden = true;
      box.append(seekFlashEl);
      let seekFlashTimer = null;
      const showSeekFlash = (side, text) => {
        seekFlashEl.dataset.side = side;
        seekFlashEl.textContent = text;
        seekFlashEl.hidden = false;
        window.clearTimeout(seekFlashTimer);
        seekFlashTimer = window.setTimeout(() => { seekFlashEl.hidden = true; }, 650);
      };

      const seekRelative = (deltaSec) => {
        if (isLive) {
          if (!video.seekable || video.seekable.length === 0) return false;
          const start = video.seekable.start(0);
          const end = video.seekable.end(video.seekable.length - 1);
          if (!Number.isFinite(end - start) || end - start <= 2) return false;
          video.currentTime = Math.max(start, Math.min(end - 0.5, video.currentTime + deltaSec));
          return true;
        }
        seekToTime(getEffectiveTime() + deltaSec);
        return true;
      };

      const handleZoneDoubleTap = (clientX) => {
        const rect = video.getBoundingClientRect();
        if (!rect.width) {
          toggleFullscreen(video);
          return;
        }
        const rel = (clientX - rect.left) / rect.width;
        if (rel < 0.35) {
          if (seekRelative(-10)) {
            showSeekFlash("left", "« 10s");
            poke();
          }
        } else if (rel > 0.65) {
          if (seekRelative(10)) {
            showSeekFlash("right", "10s »");
            poke();
          }
        } else {
          toggleFullscreen(video);
        }
      };

      let lastTapTime = 0;
      let lastTapZone = "";
      video.addEventListener("touchend", (ev) => {
        if (!ev.changedTouches || ev.changedTouches.length !== 1) return;
        const touch = ev.changedTouches[0];
        const rect = video.getBoundingClientRect();
        const rel = rect.width ? (touch.clientX - rect.left) / rect.width : 0.5;
        const zone = rel < 0.35 ? "left" : (rel > 0.65 ? "right" : "center");
        const now = Date.now();
        if (now - lastTapTime < 320 && zone === lastTapZone) {
          lastTapTime = 0;
          lastTapZone = "";
          if (ev.cancelable) ev.preventDefault();
          handleZoneDoubleTap(touch.clientX);
        } else {
          lastTapTime = now;
          lastTapZone = zone;
        }
      }, { passive: false });

      video.addEventListener("dblclick", (ev) => {
        handleZoneDoubleTap(ev.clientX);
      });
      video.addEventListener("play", syncPlay);
      video.addEventListener("pause", syncPlay);
      video.addEventListener("ended", syncPlay);
      video.addEventListener("volumechange", syncVol);
      video.addEventListener("timeupdate", syncTime);
      video.addEventListener("loadedmetadata", syncTime);

      box.addEventListener("mousemove", poke);
      box.addEventListener("mouseenter", poke);
      box.addEventListener("mouseleave", () => {
        window.clearTimeout(idleTimer);
        box.classList.remove("lf-vctl-active");
        if (!video.paused && !video.ended) box.classList.remove("lf-vctl-idle");
      });

      syncPlay();
      syncVol();
      syncTime();
    }

    attachVideoControls(rootEl.querySelector("#lf-video"), { isLive: true });
    attachVideoControls(rootEl.querySelector("#lf-vod-video"), { isLive: false });
    syncVideoPlayerMode();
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
      if (typeof window.__lfOpenUserFilterModal === "function") void window.__lfOpenUserFilterModal();
    });

    rootEl.querySelector("#lf-btn-settings").addEventListener("click", () => {
      openSettingsModal();
    });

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
      if (tag === "input" || tag === "textarea") return;
      if (ev.key === "/") {
        ev.preventDefault();
        rootEl.querySelector("#lf-search")?.focus();
      } else if (state.activeTab === TAB_LIVE && ev.key === "ArrowUp") {
        ev.preventDefault();
        zap(-1);
      } else if (state.activeTab === TAB_LIVE && ev.key === "ArrowDown") {
        ev.preventDefault();
        zap(1);
      } else if (state.activeTab === TAB_LIVE && ev.key.toLowerCase() === "f") {
        rootEl.querySelector("#lf-btn-fs")?.click();
      }
    });

    window.addEventListener("beforeunload", () => {
      void stopActiveStream();
      void stopVodStream();
    });
  }

