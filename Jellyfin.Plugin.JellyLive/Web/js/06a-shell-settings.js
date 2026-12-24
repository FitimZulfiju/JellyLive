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
          <button type="button" class="lf-tab active" data-tab="live">${ICONS.tv}<span class="lf-tab-label">Live TV</span><span class="lf-tab-caret" aria-hidden="true">▲</span></button>
          <button type="button" class="lf-tab" data-tab="vod">${ICONS.film}<span class="lf-tab-label">VOD</span><span class="lf-tab-caret" aria-hidden="true">▲</span></button>
          <button type="button" class="lf-tab" data-tab="epg">${ICONS.calendar}<span class="lf-tab-label">EPG Guide</span></button>
        </nav>
        <div id="lf-vod-toolbar" class="lf-vod-inline-bar" hidden></div>
        <div class="lf-search-wrap">
          <button type="button" id="lf-search-btn" class="lf-search-icon" title="Search" aria-label="Search">${ICONS.search}</button>
          <input id="lf-search" class="lf-search" type="text" inputmode="search" enterkeyhint="search" tabindex="0" placeholder="Search channels, numbers, or shows… (/)" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" />
          <button type="button" id="lf-search-clear" class="lf-search-clear" title="Clear search" aria-label="Clear search" hidden>×</button>
        </div>
        <div class="lf-topbar-actions">
          <span id="lf-activity-pill" class="lf-activity-pill" hidden>${ICONS.refresh}<span class="lf-activity-text"></span></span>
          <button type="button" id="lf-btn-epg-top" class="lf-btn lf-tab lf-epg-top-btn" data-tab="epg" title="EPG Guide" aria-label="EPG Guide">${ICONS.calendar}<span class="lf-tab-label">EPG Guide</span></button>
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
            <div class="lf-pane-header lf-vod-pane-header lf-live-ch-header">
              <span class="lf-pane-title">${ICONS.tv}<span>Channels</span></span>
              <div class="lf-vod-header-search-wrap">
                <button type="button" id="lf-live-header-search-btn" class="lf-vod-header-search-btn" title="Search channels" aria-label="Search channels" aria-expanded="false">${ICONS.search}</button>
                <input id="lf-live-header-search" class="lf-vod-header-search" type="search" inputmode="search" enterkeyhint="search" placeholder="Search channels…" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" aria-label="Search channels" />
              </div>
              <span style="display:inline-flex;align-items:center;gap:0.375rem;">
                <button type="button" id="lf-clear-recents-btn" class="lf-btn lf-btn-xs" title="Clear all recently watched history" hidden><span>Clear all</span><span id="lf-clear-recents-count" class="lf-btn-badge">0</span></button>
                <div class="lf-vod-view-toggle" role="group" aria-label="Channel display mode">
                  <button type="button" class="lf-live-view-btn" data-live-view="list" title="List view" aria-label="List view" aria-pressed="true">${ICONS.viewList}</button>
                  <button type="button" class="lf-live-view-btn" data-live-view="compact" title="Compact list" aria-label="Compact list" aria-pressed="false">${ICONS.viewCompact}</button>
                  <button type="button" class="lf-live-view-btn" data-live-view="grid" title="Logo grid" aria-label="Logo grid" aria-pressed="false">${ICONS.viewGrid}</button>
                  <span class="lf-toggle-divider" aria-hidden="true"></span>
                  <button type="button" id="lf-live-sort-btn" class="lf-sort-menu-btn" title="Sort & filter channels" aria-label="Sort and filter channels" aria-expanded="false">${ICONS.sliders}<span class="lf-sort-dot" hidden></span></button>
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
            <div class="lf-pane-header lf-vod-pane-header">
              <span class="lf-pane-title">${ICONS.film}<span>VOD Titles</span></span>
              <div class="lf-vod-header-search-wrap">
                <button type="button" id="lf-vod-header-search-btn" class="lf-vod-header-search-btn" title="Search VOD titles" aria-label="Search VOD titles" aria-expanded="false">${ICONS.search}</button>
                <input id="lf-vod-header-search" class="lf-vod-header-search" type="search" inputmode="search" enterkeyhint="search" placeholder="Search…" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" aria-label="Search VOD titles" />
              </div>
              <div class="lf-vod-header-right">
                <div class="lf-vod-view-toggle" role="group" aria-label="VOD display mode">
                  <button type="button" class="lf-vod-view-btn" data-vod-view="grid" title="Poster grid" aria-label="Poster grid" aria-pressed="true">${ICONS.viewGrid}</button>
                  <button type="button" class="lf-vod-view-btn" data-vod-view="list" title="List view" aria-label="List view" aria-pressed="false">${ICONS.viewList}</button>
                  <button type="button" class="lf-vod-view-btn" data-vod-view="compact" title="Compact grid" aria-label="Compact grid" aria-pressed="false">${ICONS.viewCompact}</button>
                  <span class="lf-toggle-divider" aria-hidden="true"></span>
                  <button type="button" id="lf-vod-sort-btn" class="lf-sort-menu-btn" title="Sort & filter VOD titles" aria-label="Sort and filter VOD titles" aria-expanded="false">${ICONS.sliders}<span class="lf-sort-dot" hidden></span></button>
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

