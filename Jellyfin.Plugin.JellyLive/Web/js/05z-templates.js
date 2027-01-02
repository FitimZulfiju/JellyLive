  /* ── HTML Template Components (pure functions, zero side effects) ── */
  function renderHeaderSearchHtml({ btnId, inputId, placeholder }) {
    return `<div class="lf-vod-header-search-wrap">
      <button type="button" id="${btnId}" class="lf-vod-header-search-btn" title="${placeholder}" aria-label="${placeholder}" aria-expanded="false">${ICONS.search}<span class="lf-sort-dot lf-search-dot" hidden></span></button>
      <input id="${inputId}" class="lf-vod-header-search" type="search" inputmode="search" enterkeyhint="search" placeholder="${placeholder}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" aria-label="${placeholder}" />
    </div>`;
  }

  function renderVSplitterHtml({ id, title, leftTitle, rightTitle, cls = "lf-splitter" }) {
    return `<div id="${id}" class="${cls}" role="separator" aria-orientation="vertical" title="${title}">
      <div class="lf-split-controls">
        <button type="button" class="lf-split-toggle" data-side="left" title="${leftTitle}">‹</button>
        ${rightTitle ? `<button type="button" class="lf-split-toggle" data-side="right" title="${rightTitle}">›</button>` : ""}
      </div>
    </div>`;
  }

  function renderHSplitterHtml({ id, title, topTitle, bottomTitle }) {
    return `<div id="${id}" class="lf-hsplitter" role="separator" aria-orientation="horizontal" title="${title}">
      <div class="lf-hsplit-controls">
        <button type="button" class="lf-hsplit-toggle" data-side="top" title="${topTitle}">▲</button>
        <button type="button" class="lf-hsplit-toggle" data-side="bottom" title="${bottomTitle}">▼</button>
      </div>
    </div>`;
  }

  function renderCloseBtnHtml(id, label = "Close", extraCls = "lf-btn-icon") {
    return `<button type="button" id="${id}" class="lf-btn ${extraCls}" aria-label="${label}" title="${label}">${ICONS.close}</button>`;
  }

  function renderShellHtml() {
    return `
      <header class="lf-topbar">
        <button type="button" id="lf-btn-home" class="lf-brand" title="Go to Jellyfin Home" aria-label="Go to Jellyfin Home">
          <img class="lf-brand-logo" src="/JellyLive/logo.png" alt="" />
          <span>JellyLive</span>
          <span class="lf-live-dot" title="Idle"></span>
        </button>
        <nav class="lf-tabs" aria-label="JellyLive sections">
          <button type="button" class="lf-tab active" data-tab="live">${ICONS.tv}<span class="lf-tab-label">Live TV</span><span class="lf-tab-caret" aria-hidden="true">▲</span></button>
          <button type="button" class="lf-tab" data-tab="vod">${ICONS.film}<span class="lf-tab-label">VOD</span><span class="lf-tab-caret" aria-hidden="true">▲</span></button>
          <button type="button" class="lf-tab" data-tab="epg">${ICONS.calendar}<span class="lf-tab-label">EPG</span></button>
          <button type="button" id="lf-topbar-custom-tab" class="lf-tab active" hidden><span class="lf-tab-label">Custom</span></button>
          <span id="lf-topbar-unified-divider" class="lf-topbar-divider" aria-hidden="true" hidden></span>
          <button type="button" id="lf-topbar-fav-btn" class="lf-btn lf-topbar-unified-btn lf-topbar-fav-btn" title="Favorites" aria-label="Favorites" hidden>${ICONS.starFilled}<span id="lf-topbar-fav-count" class="lf-btn-badge">0</span></button>
          <button type="button" id="lf-topbar-recent-btn" class="lf-btn lf-topbar-unified-btn lf-topbar-recent-btn" title="Recent" aria-label="Recent" hidden>${ICONS.clock}<span id="lf-topbar-recent-count" class="lf-btn-badge">0</span></button>
        </nav>
        <div id="lf-vod-toolbar" class="lf-vod-inline-bar" hidden></div>
        <button type="button" id="lf-vod-fold-btn" class="lf-vod-fold" title="Choose a library" aria-label="Choose a library" aria-haspopup="true" aria-expanded="false"></button>
        <div class="lf-search-wrap">
          <button type="button" id="lf-search-btn" class="lf-search-icon" title="Search" aria-label="Search">${ICONS.search}<span class="lf-sort-dot lf-search-dot" hidden></span></button>
          <input id="lf-search" class="lf-search" type="text" inputmode="search" enterkeyhint="search" tabindex="0" placeholder="Search channels, numbers, or shows… (/)" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" />
          <button type="button" id="lf-search-clear" class="lf-search-clear" title="Clear search" aria-label="Clear search" hidden>×</button>
        </div>
        <div class="lf-topbar-actions">
          <span id="lf-activity-pill" class="lf-activity-pill" hidden>${ICONS.refresh}<span class="lf-activity-text"></span></span>
          <button type="button" id="lf-btn-epg-top" class="lf-btn lf-tab lf-epg-top-btn" data-tab="epg" title="EPG" aria-label="EPG">${ICONS.calendar}<span class="lf-tab-label">EPG</span></button>
          <button type="button" id="lf-btn-classic" class="lf-btn" title="Switch to default Jellyfin view" aria-label="Switch to default Jellyfin view">${ICONS.layout}<span>Jellyfin</span></button>
          <button type="button" id="lf-btn-refresh" class="lf-btn lf-btn-icon" title="Refresh Live TV" aria-label="Refresh Live TV">${ICONS.refresh}</button>
          <button type="button" id="lf-btn-filter" class="lf-btn lf-btn-icon" title="Manage categories & channels" aria-label="Manage categories & channels" hidden style="position:relative;">${ICONS.filter}<span class="lf-sort-dot lf-filter-dot" hidden></span></button>
          <select id="lf-source-select" class="lf-source-select" aria-label="IPTV Source" hidden></select>
          <button type="button" id="lf-topbar-update-btn" class="lf-topbar-update-btn" title="New version available" aria-label="New version available" hidden>${ICONS.download}<span id="lf-topbar-update-label">Update</span></button>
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
          ${renderVSplitterHtml({ id: "lf-live-split-1", title: "Drag to resize (double-click to reset)", leftTitle: "Collapse / expand Categories", rightTitle: "Collapse / expand Channels" })}
          <section id="lf-live-ch-pane" class="lf-pane" style="border-right:0;">
            <div class="lf-pane-header lf-vod-pane-header lf-live-ch-header">
              <span class="lf-pane-title">${ICONS.tv}<span>Channels</span></span>
              ${renderHeaderSearchHtml({ btnId: "lf-live-header-search-btn", inputId: "lf-live-header-search", placeholder: "Search channels…" })}
              <span class="lf-vod-header-right" style="gap:0.375rem;">
                <div class="lf-vod-view-toggle" role="group" aria-label="Channel display mode">
                  <button type="button" class="lf-live-view-btn" data-live-view="list" title="List view" aria-label="List view" aria-pressed="true">${ICONS.viewList}</button>
                  <button type="button" class="lf-live-view-btn" data-live-view="grid" title="Logo grid" aria-label="Logo grid" aria-pressed="false">${ICONS.viewGrid}</button>
                  <button type="button" class="lf-live-view-btn" data-live-view="compact" title="Compact grid" aria-label="Compact grid" aria-pressed="false">${ICONS.viewCompact}</button>
                  <span class="lf-toggle-divider" aria-hidden="true"></span>
                  <button type="button" id="lf-live-sort-btn" class="lf-sort-menu-btn" title="Sort & filter channels" aria-label="Sort and filter channels" aria-expanded="false">${ICONS.sliders}<span class="lf-sort-dot" hidden></span></button>
                </div>
                <span id="lf-ch-count">0 ch</span>
              </span>
            </div>
            <div id="lf-channels" class="lf-scroll lf-ch-list"></div>
          </section>
          ${renderVSplitterHtml({ id: "lf-live-split-2", title: "Drag to resize (double-click to reset)", leftTitle: "Collapse / expand Channels", rightTitle: "Collapse / expand Player" })}
          <main id="lf-live-stage" class="lf-stage lf-series-mode">
            <div class="lf-stage-top">
              <div class="lf-player-box">
                <video id="lf-video" class="lf-video" playsinline webkit-playsinline></video>
                <div id="lf-player-status" class="lf-player-status">Pick a channel from the list to start watching live.</div>
              </div>
            </div>
            ${renderHSplitterHtml({ id: "lf-live-hsplit", title: "Drag to resize Player / Guide (double-click to reset)", topTitle: "Collapse / expand Player", bottomTitle: "Collapse / expand Guide" })}
            <div class="lf-stage-bottom">
              <div class="lf-controls-bar">
                <button type="button" id="lf-now-info" class="lf-now-info lf-now-button" disabled>
                  <span id="lf-now-channel" class="lf-now-channel">Select a channel</span>
                  <span class="lf-now-line">
                    <span id="lf-now-sub" class="lf-now-sub">Live TV powered by JellyLive</span>
                    <span class="lf-now-more">Details ›</span>
                  </span>
                </button>
                <div class="lf-controls-actions" style="display:flex;gap:0.375rem;flex-wrap:nowrap;align-items:center;margin-left:auto;flex:0 0 auto;">
                  <button type="button" id="lf-btn-stop" class="lf-btn lf-btn-fs-icon" title="Stop" aria-label="Stop" hidden>${ICONS.stop}</button>
                  <button type="button" id="lf-btn-guide" class="lf-btn lf-btn-fs-icon" title="Program Guide" aria-label="Program Guide" hidden>${ICONS.calendar}</button>
                  <button type="button" id="lf-btn-prev" class="lf-btn lf-btn-fs-icon" title="Previous channel" aria-label="Previous channel">${ICONS.chevUp}</button>
                  <button type="button" id="lf-btn-next" class="lf-btn lf-btn-fs-icon" title="Next channel" aria-label="Next channel">${ICONS.chevDown}</button>
                  <button type="button" id="lf-btn-fs" class="lf-btn lf-btn-primary lf-btn-fs-icon" title="Fullscreen" aria-label="Fullscreen">${ICONS.maximize}</button>
                </div>
              </div>
              <div id="lf-live-epg-card" class="lf-epg-card lf-ep-sheet-mode">
                <div class="lf-ep-sheet-head">
                  <div class="lf-epg-title">${ICONS.calendar}<span>Program Guide (Now & Next)</span></div>
                  ${renderCloseBtnHtml("lf-live-epg-close", "Close guide", "lf-btn-icon lf-ep-sheet-close")}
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
            <div class="lf-pane-header lf-vod-pane-header">
              <span class="lf-pane-title">${ICONS.list}<span>Categories</span></span>
              <span class="lf-pane-actions" style="display:inline-flex;align-items:center;gap:6px;margin-left:auto;">
                ${renderHeaderSearchHtml({ btnId: "lf-epg-header-search-btn", inputId: "lf-epg-header-search", placeholder: "Search EPG…" })}
                <span id="lf-epg-cat-count">0</span>
              </span>
            </div>
            <div id="lf-epg-categories" class="lf-scroll"></div>
          </aside>
          ${renderVSplitterHtml({ id: "lf-epg-split-1", title: "Drag to resize Categories (double-click to auto-size)", leftTitle: "Collapse / expand Categories" })}
          <div id="lf-epg-stage" class="lf-epg-stage">
            <div id="lf-epg-grid" class="lf-epg-grid-wrap"></div>
            ${renderVSplitterHtml({ id: "lf-epg-ch-splitter", cls: "lf-epg-ch-splitter", title: "Drag to resize Channels column (double-click to auto-size)", leftTitle: "Collapse / expand Channels column" })}
          </div>
        </div>
      </div>

      <div id="lf-view-vod" class="lf-view" hidden>
        <div id="lf-vod-main" class="lf-vod-main">
          <section id="lf-vod-pane" class="lf-pane" style="border-right:0;">
            <div class="lf-pane-header lf-vod-pane-header">
              <span class="lf-pane-title">${ICONS.film}<span>VOD Titles</span></span>
              ${renderHeaderSearchHtml({ btnId: "lf-vod-header-search-btn", inputId: "lf-vod-header-search", placeholder: "Search…" })}
              <div class="lf-vod-header-right">
                <div class="lf-vod-view-toggle" role="group" aria-label="VOD display mode">
                  <button type="button" class="lf-vod-view-btn" data-vod-view="list" title="List view" aria-label="List view" aria-pressed="true">${ICONS.viewList}</button>
                  <button type="button" class="lf-vod-view-btn" data-vod-view="grid" title="Poster grid" aria-label="Poster grid" aria-pressed="false">${ICONS.viewGrid}</button>
                  <button type="button" class="lf-vod-view-btn" data-vod-view="compact" title="Compact grid" aria-label="Compact grid" aria-pressed="false">${ICONS.viewCompact}</button>
                  <span class="lf-toggle-divider" aria-hidden="true"></span>
                  <button type="button" id="lf-vod-sort-btn" class="lf-sort-menu-btn" title="Sort & filter VOD titles" aria-label="Sort and filter VOD titles" aria-expanded="false">${ICONS.sliders}<span class="lf-sort-dot" hidden></span></button>
                </div>
                <button type="button" id="lf-vod-clear-all-btn" class="lf-btn" style="align-items:center;gap:0.3rem;padding:0.2rem 0.55rem;font-size:0.72rem;border-radius:999px;" hidden>${ICONS.trash}<span id="lf-vod-clear-all-label">Clear all</span></button>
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
          ${renderVSplitterHtml({ id: "lf-vod-splitter", title: "Drag to resize (double-click to reset 50/50)", leftTitle: "Collapse / expand VOD list", rightTitle: "Collapse / expand Player" })}
          <main id="lf-vod-stage" class="lf-stage lf-series-mode">
            <div class="lf-stage-top">
              <div class="lf-player-box">
                <video id="lf-vod-video" class="lf-video" playsinline webkit-playsinline></video>
                <div id="lf-vod-status" class="lf-player-status">Pick a movie or series from the list to start watching.</div>
              </div>
            </div>
            ${renderHSplitterHtml({ id: "lf-vod-hsplit", title: "Drag to resize Player / Description (double-click to reset)", topTitle: "Collapse / expand Player", bottomTitle: "Collapse / expand Description & Episodes" })}
            <div class="lf-stage-bottom">
              <div class="lf-controls-bar">
                <button type="button" id="lf-vod-now-info" class="lf-now-info lf-now-button" disabled>
                  <span id="lf-vod-now-title" class="lf-now-channel">Select a title</span>
                  <span class="lf-now-line">
                    <span id="lf-vod-now-sub" class="lf-now-sub">VOD powered by JellyLive</span>
                    <span class="lf-now-more">Details ›</span>
                  </span>
                </button>
                <div class="lf-controls-actions" style="display:flex;gap:0.375rem;flex-wrap:nowrap;align-items:center;margin-left:auto;flex:0 0 auto;">
                  <button type="button" id="lf-vod-btn-stop" class="lf-btn lf-btn-fs-icon" title="Stop" aria-label="Stop" hidden>${ICONS.stop}</button>
                  <button type="button" id="lf-ep-mobile-trigger" class="lf-btn lf-ep-mobile-trigger lf-btn-fs-icon" title="Episodes" aria-label="Episodes" hidden>${ICONS.list}<span id="lf-ep-mobile-label" hidden>Episodes</span></button>
                  <button type="button" id="lf-vod-btn-fs" class="lf-btn lf-btn-primary lf-btn-fs-icon" title="Fullscreen" aria-label="Fullscreen">${ICONS.maximize}</button>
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
  }

  function renderDetailsModalHtml() {
    return `
      <div class="lf-modal" role="dialog" aria-modal="true">
        <div id="lf-dm-hero" class="lf-modal-hero">
          ${renderCloseBtnHtml("lf-dm-close", "Close", "lf-btn-icon lf-modal-close")}
          <img id="lf-dm-poster" class="lf-modal-poster" alt="" />
          <div class="lf-modal-head">
            <div class="lf-modal-name">
              <img id="lf-dm-logo" class="lf-modal-logo" alt="" referrerpolicy="no-referrer" hidden />
              <h2 id="lf-dm-title" style="margin:0;font-size:1.25rem;line-height:1.2;"></h2>
            </div>
            <div id="lf-dm-chips" class="lf-detail-chips"></div>
          </div>
        </div>
        <div id="lf-dm-body" class="lf-modal-body"></div>
      </div>
    `;
  }

  function renderSettingsModalHtml() {
    return `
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
              <option value="custom">JellyLive OSD (Default)</option>
              <option value="native">HTML5 Browser / Jellyfin Player</option>
            </select>
            <div id="lf-set-player-hint" class="lf-settings-desc">Plays inline with Favorites, Bookmark, Quality, Playback Info, live time-shift, and double-tap seek.</div>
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
              <option value="all">All Jellyfin libraries (Movies, TV, Music, etc.)</option>
              <option value="custom">Custom library names</option>
            </select>
            <div class="lf-settings-desc">Keeps regular Jellyfin Movies/Shows separate from IPTV VOD unless you opt in.</div>
          </div>
          <div class="lf-settings-field" id="lf-set-custom-vod-wrap" hidden>
            <label class="lf-settings-label" for="lf-set-custom-vod">Custom VOD Library Names (comma-separated)</label>
            <input id="lf-set-custom-vod" class="lf-settings-input" type="text" placeholder="e.g. VOD Movies, VOD Series" autocomplete="off" />
            <div class="lf-settings-desc">Exact Jellyfin library names to include in the VOD tab (case-insensitive).</div>
          </div>
          <div class="lf-settings-field" style="display:flex;flex-direction:row;flex-wrap:nowrap;align-items:center;justify-content:space-between;gap:0.75rem;">
            <label class="lf-settings-check" style="margin:0;flex:0 0 auto;white-space:nowrap;">
              <input id="lf-set-show-epg" type="checkbox" />
              <span>Show EPG Guide Tab</span>
            </label>
            <span class="lf-settings-desc" style="margin:0;text-align:right;min-width:0;">Displays the horizontal TV Guide timeline.</span>
          </div>
          <div class="lf-settings-split">
            <div class="lf-settings-field" id="lf-set-epg-hours-wrap">
              <label class="lf-settings-label" for="lf-set-epg-hours">EPG Guide Window</label>
              <select id="lf-set-epg-hours" class="lf-settings-select">
                <option value="6">6 hours</option>
                <option value="12">12 hours</option>
                <option value="24">24 hours</option>
              </select>
            </div>
            <div class="lf-settings-vdivider" aria-hidden="true"></div>
            <div class="lf-settings-field">
              <span class="lf-settings-label">EPG Data</span>
              <button type="button" id="lf-set-refresh-epg" class="lf-btn lf-btn-full">${ICONS.refresh}<span>Refresh EPG</span></button>
              <span id="lf-set-refresh-epg-status" class="lf-settings-status">Triggers Jellyfin Guide refresh (admins) and reloads EPG listings.</span>
            </div>
          </div>
        </form>
        <div class="lf-settings-footer">
          <button type="button" id="lf-set-about-btn" class="lf-about-trigger" title="About JellyLive" aria-label="About JellyLive">
            ${ICONS.info}
            <span id="lf-set-version" class="lf-settings-version"></span>
            <span class="lf-settings-version">· About</span>
          </button>
          <span style="display:inline-flex;gap:0.5rem;">
            <button type="button" id="lf-set-cancel" class="lf-btn">${ICONS.close}<span>Cancel</span></button>
            <button type="submit" form="lf-settings-form" class="lf-btn lf-btn-primary">${ICONS.check}<span>Save</span></button>
          </span>
        </div>
      </div>
    `;
  }

  function renderAboutModalHtml() {
    const repo = "https://github.com/FitimZulfiju/JellyLive";
    return `
      <div class="lf-modal lf-about-modal" role="dialog" aria-modal="true" aria-labelledby="lf-about-heading">
        <div class="lf-settings-header">
          <h3 id="lf-about-heading" class="lf-settings-title">${ICONS.info}<span>About JellyLive</span></h3>
          ${renderCloseBtnHtml("lf-about-close", "Close")}
        </div>
        <div class="lf-about-body">
          <div class="lf-about-hero">
            <img class="lf-about-logo" src="/JellyLive/logo.png" alt="JellyLive" />
            <div>
              <div class="lf-about-name">JellyLive</div>
              <div id="lf-about-version" class="lf-about-version"></div>
            </div>
          </div>
          <p class="lf-about-desc">Fast Live TV, EPG &amp; VOD client for Jellyfin and direct IPTV sources.</p>
          <div id="lf-about-update-status" class="lf-about-update-status" hidden></div>
          <div class="lf-about-update-row" hidden>
            <button type="button" id="lf-about-download-update" class="lf-btn lf-btn-primary" hidden>${ICONS.download}<span>Update</span></button>
            <button type="button" id="lf-about-restart-jf" class="lf-btn" hidden>${ICONS.refresh}<span>Restart Jellyfin</span></button>
          </div>
          <div class="lf-about-links">
            <a class="lf-btn lf-btn-primary" href="https://jellylive.fitim.it.com" target="_blank" rel="noopener noreferrer">${ICONS.globe}<span>Website</span></a>
            <a class="lf-btn" href="${repo}" target="_blank" rel="noopener noreferrer">${ICONS.github}<span>GitHub</span></a>
            <a class="lf-btn" href="${repo}/releases" target="_blank" rel="noopener noreferrer">${ICONS.tag}<span>Releases</span></a>
            <a class="lf-btn" href="${repo}/issues" target="_blank" rel="noopener noreferrer">${ICONS.bug}<span>Report Issue</span></a>
          </div>
        </div>
        <div class="lf-settings-footer">
          <span class="lf-settings-version">Fitim Zulfiju · MIT License</span>
          <button type="button" id="lf-about-done" class="lf-btn">${ICONS.close}<span>Close</span></button>
        </div>
      </div>
    `;
  }

  function renderFilterModalHtml() {
    return `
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
          <button type="button" class="lf-pill" data-flt-kind="audio">${AUDIO_ICO.music}<span>Radio &amp; Music</span></button>
        </div>
        <div class="lf-filter-body">
          <section class="lf-filter-pane">
            <div class="lf-filter-bar">
              <span id="lf-flt-cat-summary" class="lf-filter-summary">Total selected: 0 / 0</span>
              <div class="lf-filter-search-wrap">${ICONS.search}<input id="lf-flt-cat-search" type="search" class="lf-search lf-filter-search" placeholder="Search categories…" /></div>
              <span class="lf-filter-bar-actions">
                <button type="button" id="lf-flt-cat-all" class="lf-btn lf-btn-xs" title="Select all" aria-label="Select all">${ICONS.check}<span>All</span></button>
                <button type="button" id="lf-flt-cat-none" class="lf-btn lf-btn-xs" title="Deselect all" aria-label="Deselect all">${ICONS.close}<span>None</span></button>
              </span>
            </div>
            <div id="lf-flt-cat-list" class="lf-filter-list"></div>
          </section>
          <section class="lf-filter-pane">
            <div class="lf-filter-bar">
              <span id="lf-flt-item-title" class="lf-filter-summary">Select a category to filter items</span>
              <div class="lf-filter-search-wrap">${ICONS.search}<input id="lf-flt-item-search" type="search" class="lf-search lf-filter-search" placeholder="Search channels or titles…" disabled /></div>
              <span class="lf-filter-bar-actions">
                <button type="button" id="lf-flt-item-all" class="lf-btn lf-btn-xs" title="Select all" aria-label="Select all" disabled>${ICONS.check}<span>All</span></button>
                <button type="button" id="lf-flt-item-none" class="lf-btn lf-btn-xs" title="Deselect all" aria-label="Deselect all" disabled>${ICONS.close}<span>None</span></button>
              </span>
            </div>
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
  }

  function renderSearchDialogHtml() {
    return `
      <form method="dialog" class="lf-sd-row">
        <input id="lf-sd-input" class="lf-sd-input" type="text" inputmode="search" enterkeyhint="search" placeholder="Search channels, numbers, or shows…" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" />
        <button type="button" id="lf-sd-clear" class="lf-btn">Clear</button>
        <button type="submit" class="lf-btn lf-btn-primary">Done</button>
      </form>
    `;
  }
