  function channelMatchesQuery(ch, q) {
    if (!q) return true;
    return (
      (ch.Name || "").toLowerCase().includes(q) ||
      String(ch.ChannelNumber || ch.Number || "").toLowerCase().includes(q) ||
      (ch.CurrentProgram?.Name || "").toLowerCase().includes(q) ||
      (ch.__category || "").toLowerCase().includes(q)
    );
  }

  function filteredChannels() {
    const q = state.search.trim().toLowerCase();
    const recents = state.selectedCategory === CAT_RECENT ? getRecents() : null;

    let list = state.channels.filter((ch) => {
      if (state.selectedCategory === CAT_FAV && !ch.UserData?.IsFavorite) return false;
      if (state.selectedCategory === CAT_RECENT && !recents.includes(ch.Id)) return false;
      if (
        state.selectedCategory !== CAT_ALL &&
        state.selectedCategory !== CAT_FAV &&
        state.selectedCategory !== CAT_RECENT &&
        ch.__category !== state.selectedCategory
      ) {
        return false;
      }
      if (state.liveEpgOnly && !ch.CurrentProgram?.Name) return false;
      if (state.liveFavOnly && !ch.UserData?.IsFavorite) return false;
      return channelMatchesQuery(ch, q);
    });

    if (recents) {
      const order = new Map(recents.map((id, i) => [id, i]));
      list = list.sort((a, b) => (order.get(a.Id) ?? 999) - (order.get(b.Id) ?? 999));
    } else if (state.liveSort === "name-asc") {
      list = [...list].sort((a, b) => String(a.Name || "").localeCompare(String(b.Name || ""), undefined, { sensitivity: "base" }));
    } else if (state.liveSort === "name-desc") {
      list = [...list].sort((a, b) => String(b.Name || "").localeCompare(String(a.Name || ""), undefined, { sensitivity: "base" }));
    } else if (state.liveSort === "number" || state.liveSort === "number-asc" || state.liveSort === "number-desc") {
      const desc = state.liveSort === "number-desc";
      const parseNum = (ch) => {
        const raw = ch.ChannelNumber ?? ch.Number;
        if (raw === null || raw === undefined || raw === "") return NaN;
        const n = Number(raw);
        if (Number.isFinite(n) && n > 0) return n;
        const m = String(raw).match(/\d+(?:\.\d+)?/);
        return m ? Number(m[0]) : NaN;
      };
      list = [...list].sort((a, b) => {
        const na = parseNum(a);
        const nb = parseNum(b);
        const aOk = Number.isFinite(na) && na > 0;
        const bOk = Number.isFinite(nb) && nb > 0;
        if (aOk && bOk) {
          if (na !== nb) return desc ? nb - na : na - nb;
          return String(a.Name || "").localeCompare(String(b.Name || ""), undefined, { sensitivity: "base" });
        }
        if (aOk) return -1;
        if (bOk) return 1;
        return String(a.Name || "").localeCompare(String(b.Name || ""), undefined, { sensitivity: "base" });
      });
    }
    return list;
  }

  function renderCategorySidebar(containerId) {
    const wrap = rootEl?.querySelector(containerId);
    if (!wrap) return;
    wrap.replaceChildren();

    const q = state.search.trim().toLowerCase();
    const matching = q ? state.channels.filter((ch) => channelMatchesQuery(ch, q)) : state.channels;
    const recentIds = new Set(getRecents());

    const counts = new Map();
    let favCount = 0;
    let recentCount = 0;
    for (const ch of matching) {
      counts.set(ch.__category, (counts.get(ch.__category) || 0) + 1);
      if (ch.UserData?.IsFavorite) favCount++;
      if (recentIds.has(ch.Id)) recentCount++;
    }

    const entries = [
      { id: CAT_ALL, label: "All Channels", count: matching.length },
      { id: CAT_FAV, label: "Favorites", icon: ICONS.starFilled, count: favCount },
      { id: CAT_RECENT, label: "Recently Watched", icon: ICONS.clock, count: recentCount },
    ];

    const seen = new Set();
    for (const cat of state.categories) {
      if (counts.has(cat)) {
        entries.push({ id: cat, label: cat, count: counts.get(cat) });
        seen.add(cat);
      }
    }
    for (const [cat, cnt] of [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      if (!seen.has(cat)) entries.push({ id: cat, label: cat, count: cnt });
    }

    const countEl = rootEl?.querySelector(
      containerId === "#lf-epg-categories" ? "#lf-epg-cat-count" : "#lf-cat-count"
    );
    if (countEl) countEl.textContent = counts.size.toLocaleString();

    for (const entry of entries) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `lf-cat-item${state.selectedCategory === entry.id ? " active" : ""}`;
      btn.innerHTML = `<span class="lf-cat-name"></span><span class="lf-cat-count"></span>`;
      const nameEl = btn.querySelector(".lf-cat-name");
      if (entry.icon) {
        nameEl.insertAdjacentHTML("beforeend", entry.icon);
        const lbl = document.createElement("span");
        lbl.textContent = entry.label;
        nameEl.append(lbl);
      } else {
        nameEl.textContent = entry.label;
      }
      btn.querySelector(".lf-cat-count").textContent = Number(entry.count || 0).toLocaleString();
      btn.addEventListener("click", () => {
        state.selectedCategory = entry.id;
        state.channelLimit = CHANNELS_PAGE_SIZE;
        state.epgLimit = EPG_PAGE_SIZE;
        renderCategories();
        renderChannels(CHANNELS_PAGE_SIZE);
        if (state.activeTab === TAB_EPG) void renderEpgGrid(EPG_PAGE_SIZE);
      });
      wrap.append(btn);
    }

    // Mobile category dropdown (replaces horizontal scrolling chips on <= 860px)
    const pane = wrap.closest(".lf-cats-pane");
    if (pane) {
      let sel = pane.querySelector(".lf-cat-mobile-select");
      if (!sel) {
        sel = document.createElement("select");
        sel.className = "lf-cat-mobile-select";
        sel.setAttribute("aria-label", "Select category");
        sel.addEventListener("change", () => {
          state.selectedCategory = sel.value;
          state.channelLimit = CHANNELS_PAGE_SIZE;
          state.epgLimit = EPG_PAGE_SIZE;
          renderCategories();
          renderChannels(CHANNELS_PAGE_SIZE);
          if (state.activeTab === TAB_EPG) void renderEpgGrid(EPG_PAGE_SIZE);
        });
        pane.append(sel);
      }
      sel.replaceChildren();
      for (const entry of entries) {
        const opt = document.createElement("option");
        opt.value = entry.id;
        opt.textContent = `${entry.label} (${entry.count})`;
        opt.selected = state.selectedCategory === entry.id;
        sel.append(opt);
      }
    }
  }

  function renderCategories() {
    renderCategorySidebar("#lf-categories");
    renderCategorySidebar("#lf-epg-categories");
  }

  const CHANNELS_PAGE_SIZE = 60;

  function updateActiveChannelHighlight(channelId) {
    const wrap = rootEl?.querySelector("#lf-channels");
    if (!wrap) return;
    for (const row of wrap.querySelectorAll(".lf-ch-item")) {
      row.classList.toggle("active", row.dataset.channelId === channelId);
    }
  }

  function renderChannels(limit = state.channelLimit) {
    const wrap = rootEl?.querySelector("#lf-channels");
    const countLabel = rootEl?.querySelector("#lf-ch-count");
    if (!wrap) return;

    const effectiveLimit = Number.isFinite(limit) && limit > 0 ? limit : CHANNELS_PAGE_SIZE;
    state.channelLimit = limit === Infinity ? Infinity : effectiveLimit;

    const list = filteredChannels();
    if (countLabel) countLabel.textContent = `${list.length.toLocaleString()} ch`;
    syncRecentsClearUi();
    wrap.replaceChildren();

    if (!list.length) {
      const empty = document.createElement("div");
      empty.style.padding = "1.5rem 0.75rem";
      empty.style.color = "var(--lf-muted)";
      empty.style.fontSize = "0.85rem";
      empty.textContent = "No channels match this filter.";
      wrap.append(empty);
      return;
    }

    const prevScrollTop = wrap.scrollTop;
    const api = getApi();
    const frag = document.createDocumentFragment();
    const visible = state.channelLimit === Infinity ? list : list.slice(0, state.channelLimit);
    for (const ch of visible) {
      const row = document.createElement("div");
      row.className = `lf-ch-item${state.selectedChannelId === ch.Id ? " active" : ""}`;
      row.dataset.channelId = ch.Id;
      row.setAttribute("role", "button");
      row.tabIndex = 0;

      const numEl = document.createElement("span");
      numEl.className = "lf-ch-num";
      numEl.textContent = ch.ChannelNumber || ch.Number || "-";

      let logoEl;
      if (ch.__logoUrl) {
        logoEl = document.createElement("img");
        logoEl.className = "lf-ch-logo";
        logoEl.loading = "lazy";
        logoEl.decoding = "async";
        logoEl.referrerPolicy = "no-referrer";
        logoEl.alt = "";
        logoEl.src = ch.__logoUrl;
        logoEl.addEventListener("error", () => {
          const fb = document.createElement("span");
          fb.className = "lf-ch-logo-fallback";
          fb.textContent = (ch.Name || "TV").slice(0, 3).toUpperCase();
          logoEl.replaceWith(fb);
        }, { once: true });
      } else if (ch.ImageTags?.Primary && api) {
        logoEl = document.createElement("img");
        logoEl.className = "lf-ch-logo";
        logoEl.loading = "lazy";
        logoEl.alt = "";
        logoEl.src = api.getUrl(`Items/${ch.Id}/Images/Primary`, { maxHeight: 56, tag: ch.ImageTags.Primary });
      } else {
        logoEl = document.createElement("span");
        logoEl.className = "lf-ch-logo-fallback";
        logoEl.textContent = (ch.Name || "TV").slice(0, 3).toUpperCase();
      }

      const meta = document.createElement("div");
      meta.className = "lf-ch-meta";
      const nameEl = document.createElement("div");
      nameEl.className = "lf-ch-name";
      nameEl.textContent = ch.Name || "Channel";

      const progEl = document.createElement("div");
      progEl.className = "lf-ch-prog";
      progEl.textContent = ch.CurrentProgram?.Name || ch.__category || "Live";

      meta.append(nameEl, progEl);

      const pct = programProgress(ch.CurrentProgram);
      if (pct > 0) {
        const track = document.createElement("div");
        track.className = "lf-progress-track";
        const bar = document.createElement("div");
        bar.className = "lf-progress-bar";
        bar.style.width = `${pct}%`;
        track.append(bar);
        meta.append(track);
      }

      const favBtn = document.createElement("button");
      favBtn.type = "button";
      const isFav = !!ch.UserData?.IsFavorite;
      favBtn.className = `lf-fav-btn${isFav ? " is-fav" : ""}`;
      favBtn.title = isFav ? "Remove favorite" : "Add to favorites";
      favBtn.innerHTML = isFav ? ICONS.starFilled : ICONS.star;
      favBtn.addEventListener("click", async (ev) => {
        ev.stopPropagation();
        if (ch.__sourceId) {
          const nextFav = toggleLiveFav(ch.__sourceId, ch.Id);
          ch.UserData = { ...(ch.UserData || {}), IsFavorite: nextFav };
          renderCategories();
          renderChannels();
          return;
        }
        const userId = api?.getCurrentUserId?.();
        if (!api || !userId) return;
        const nextFav = !ch.UserData?.IsFavorite;
        ch.UserData = { ...(ch.UserData || {}), IsFavorite: nextFav };
        renderCategories();
        renderChannels();
        try {
          await apiJson(`Users/${encodeURIComponent(userId)}/FavoriteItems/${encodeURIComponent(ch.Id)}`, {
            method: nextFav ? "POST" : "DELETE",
          });
        } catch {
          ch.UserData.IsFavorite = !nextFav;
          renderCategories();
          renderChannels();
        }
      });

      if (state.selectedCategory === CAT_RECENT) {
        const actions = document.createElement("span");
        actions.className = "lf-ch-actions";
        const rmBtn = document.createElement("button");
        rmBtn.type = "button";
        rmBtn.className = "lf-rm-btn";
        rmBtn.title = "Remove from recently watched";
        rmBtn.setAttribute("aria-label", `Remove ${ch.Name || "channel"} from recently watched`);
        rmBtn.textContent = "×";
        rmBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          removeRecent(ch.Id, row);
        });
        actions.append(favBtn, rmBtn);
        const lead = document.createElement("div");
        lead.className = "lf-ch-lead";
        lead.append(numEl, logoEl);
        row.append(lead, meta, actions);
      } else {
        const lead = document.createElement("div");
        lead.className = "lf-ch-lead";
        lead.append(numEl, logoEl);
        row.append(lead, meta, favBtn);
      }
      row.addEventListener("click", () => void playChannel(ch));
      row.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          void playChannel(ch);
        }
      });
      frag.append(row);
    }
    if (list.length > visible.length) {
      const moreWrap = document.createElement("div");
      moreWrap.style.cssText = "grid-column:1 / -1;display:flex;justify-content:center;gap:0.5rem;flex-wrap:wrap;padding:0.75rem 0;";
      const moreBtn = document.createElement("button");
      moreBtn.type = "button";
      moreBtn.className = "lf-btn lf-btn-primary";
      moreBtn.textContent = `Show more (${list.length - visible.length} remaining)`;
      moreBtn.addEventListener("click", () => renderChannels(visible.length + CHANNELS_PAGE_SIZE));
      const allBtn = document.createElement("button");
      allBtn.type = "button";
      allBtn.className = "lf-btn";
      allBtn.textContent = `Show all (${list.length})`;
      allBtn.addEventListener("click", () => renderChannels(Infinity));
      moreWrap.append(moreBtn, allBtn);
      frag.append(moreWrap);
    }
    wrap.append(frag);
    if (prevScrollTop > 0) wrap.scrollTop = prevScrollTop;
  }

  function renderNowBar(channel) {
    const chEl = rootEl?.querySelector("#lf-now-channel");
    const subEl = rootEl?.querySelector("#lf-now-sub");
    if (!chEl || !subEl) return;
    if (!channel) {
      chEl.textContent = "Select a channel to start watching";
      subEl.textContent = "Use ↑ / ↓ to zap channels, or / to search.";
      return;
    }
    chEl.textContent = `${channel.ChannelNumber || channel.Number ? `#${channel.ChannelNumber || channel.Number} · ` : ""}${channel.Name}`;
    subEl.textContent = `${channel.__category}${channel.CurrentProgram?.Name ? ` · ${channel.CurrentProgram.Name}` : ""}`;
  }

  /* ── EPG Timeline Grid ────────────────────────────────────────────── */
  const EPG_PAGE_SIZE = 60;

  async function renderEpgGrid(limit = state.epgLimit, forceRefresh = false, preserveScroll = false) {
    const gridWrap = rootEl?.querySelector("#lf-epg-grid");
    if (!gridWrap) return;

    const effectiveLimit = Number.isFinite(limit) && limit > 0 ? limit : EPG_PAGE_SIZE;
    state.epgLimit = limit === Infinity ? Infinity : effectiveLimit;

    const allChannels = filteredChannels();
    const channels = state.epgLimit === Infinity ? allChannels : allChannels.slice(0, state.epgLimit);
    if (!channels.length) {
      gridWrap.innerHTML = `<div style="padding:1.5rem;color:var(--lf-muted);">No channels match this filter.</div>`;
      return;
    }

    const totalHours = [6, 12, 24].includes(Number(state.epgHours)) ? Number(state.epgHours) : 12;
    const epgCacheKey = `${state.activeSourceId}|${state.selectedCategory}|${state.search.trim()}|${totalHours}|${state.epgLimit}|${channels.length}`;
    if (
      !forceRefresh &&
      state.epgGridCacheKey === epgCacheKey &&
      Date.now() - state.epgGridCachedAt < 5 * 60 * 1000 &&
      gridWrap.querySelector(".lf-epg-timeline-header")
    ) {
      return;
    }
    const reqId = ++state.epgGridRequestId;
    const prevScrollTop = preserveScroll ? gridWrap.scrollTop : 0;
    const prevScrollLeft = preserveScroll ? gridWrap.scrollLeft : 0;
    const slotMinutes = totalHours >= 24 ? 60 : 30;
    const slotWidthPx = totalHours === 6 ? 200 : totalHours === 12 ? 150 : 140;
    const totalSlots = (totalHours * 60) / slotMinutes;
    const now = Date.now();
    const startMs = Math.floor(now / (slotMinutes * 60000)) * (slotMinutes * 60000);
    const endMs = startMs + totalHours * 3600000;
    const totalWidthPx = totalSlots * slotWidthPx;

    if (!preserveScroll || !gridWrap.querySelector(".lf-epg-timeline-header")) {
      gridWrap.innerHTML = `<div style="padding:1.5rem;color:var(--lf-muted);">Loading ${totalHours}h TV Guide for ${channels.length} of ${allChannels.length} channels…</div>`;
    }

    let programsByChannel = new Map();
    setActivity("epg-grid", `EPG grid 0/${channels.length}`, `Loading EPG grid (${channels.length} channels)…`);
    try {
      const api = getApi();
      const userId = api?.getCurrentUserId?.();
      const minEndIso = new Date(startMs).toISOString();
      const maxStartIso = new Date(endMs).toISOString();
      const nativeChannels = channels.filter((c) => !c.__sourceId);
      const directChannels = channels.filter((c) => Boolean(c.__sourceId));

      const chunkSize = 80;
      for (let i = 0; i < nativeChannels.length; i += chunkSize) {
        const batch = nativeChannels.slice(i, i + chunkSize);
        const ids = batch.map((c) => c.Id).join(",");
        const data = await apiJson(
          `LiveTv/Programs?ChannelIds=${encodeURIComponent(ids)}&UserId=${encodeURIComponent(userId)}&MinEndDate=${encodeURIComponent(minEndIso)}&MaxStartDate=${encodeURIComponent(maxStartIso)}&SortBy=StartDate`
        );
        if (reqId !== state.epgGridRequestId) return;
        for (const p of data?.Items || []) {
          const list = programsByChannel.get(p.ChannelId) || [];
          list.push(p);
          programsByChannel.set(p.ChannelId, list);
        }
        const done = Math.min(i + batch.length, nativeChannels.length);
        setActivity("epg-grid", `EPG grid ${done}/${channels.length}`, `Loading EPG grid (${done} / ${channels.length} channels)...`);
      }

      // Fetch provider short EPG for direct IPTV sources (Xtream/Stalker with AutoEpg enabled)
      if (directChannels.length > 0) {
        const directTarget = directChannels.slice(0, 60);
        const dBatch = 6;
        for (let i = 0; i < directTarget.length; i += dBatch) {
          const slice = directTarget.slice(i, i + dBatch);
          await Promise.all(slice.map(async (ch) => {
            const srcMeta = state.sources.find((s) => (s.id ?? s.Id) === ch.__sourceId);
            if ((srcMeta?.autoEpg ?? srcMeta?.AutoEpg ?? true) === false) return;
            const res = await apiJson(
              `JellyLive/sources/${encodeURIComponent(ch.__sourceId)}/epg/${encodeURIComponent(ch.Id)}?limit=12`,
              { silent: true }
            ).catch(() => null);
            if (reqId !== state.epgGridRequestId) return;
            const entries = (res?.entries || []).map((p) => ({
              ChannelId: ch.Id,
              Name: p.Title ?? p.title,
              Overview: p.Description ?? p.description,
              StartDate: p.StartDate ?? p.startDate,
              EndDate: p.EndDate ?? p.endDate,
            }));
            if (entries.length) {
              programsByChannel.set(ch.Id, entries);
            }
          }));
          if (reqId !== state.epgGridRequestId) return;
          const done = nativeChannels.length + Math.min(i + slice.length, directTarget.length);
          setActivity("epg-grid", `EPG grid ${done}/${channels.length}`, `Loading EPG grid (${done} / ${channels.length} channels)...`);
        }
      }
      // Strip dummy channel-name placeholder blocks so we never fake EPG data
      // and so per-channel fallback XMLTV EPG can fill channels missing real EPG.
      const missingFallbackChannels = [];
      for (const ch of channels) {
        const real = filterRealEpgPrograms(ch, programsByChannel.get(ch.Id) || []);
        if (real.length) {
          programsByChannel.set(ch.Id, real);
        } else {
          programsByChannel.delete(ch.Id);
          if (ch.Name) missingFallbackChannels.push(ch);
        }
      }
      if (missingFallbackChannels.length > 0 && state.hasFallbackEpg) {
        const fbChunkSize = 60;
        for (let i = 0; i < missingFallbackChannels.length; i += fbChunkSize) {
          const batch = missingFallbackChannels.slice(i, i + fbChunkSize);
          const namesParam = batch.map((c) => c.Name).filter(Boolean).join("|");
          if (!namesParam) continue;
          const fb = await apiJson(`JellyLive/epg?names=${encodeURIComponent(namesParam)}`).catch(() => null);
          if (reqId !== state.epgGridRequestId) return;
          const byKey = fb?.programsByKey || {};
          for (const ch of batch) {
            const list = byKey[ch.Name];
            if (Array.isArray(list) && list.length) {
              const realFb = filterRealEpgPrograms(
                ch,
                list.map((p) => ({
                  ChannelId: ch.Id,
                  Name: p.Title ?? p.title,
                  Overview: p.Overview ?? p.overview,
                  StartDate: p.StartDate ?? p.startDate,
                  EndDate: p.EndDate ?? p.endDate,
                }))
              );
              if (realFb.length) {
                programsByChannel.set(ch.Id, realFb);
              }
            }
          }
        }
      }
    } catch {
      if (reqId !== state.epgGridRequestId) return;
    } finally {
      if (reqId === state.epgGridRequestId) {
        state.epgGridCacheKey = epgCacheKey;
        state.epgGridCachedAt = Date.now();
        clearActivity("epg-grid");
      }
    }

    gridWrap.replaceChildren();

    // Auto-size EPG channel column to fit visible channel names unless user manually dragged a width
    const epgStage = rootEl?.querySelector("#lf-epg-stage");
    if (epgStage && !localStorage.getItem("jellylive:epgChW")) {
      const maxLen = channels.reduce((m, ch) => {
        const label = `${ch.ChannelNumber || ch.Number ? `${ch.ChannelNumber || ch.Number} · ` : ""}${ch.Name || ""}`;
        return Math.max(m, label.length);
      }, 14);
      const autoW = Math.max(190, Math.min(360, Math.round(maxLen * 7.6 + 76)));
      epgStage.dataset.autoChW = String(autoW);
      if (!epgStage.classList.contains("lf-epg-ch-collapsed")) {
        epgStage.style.setProperty("--lf-epg-ch-w", `${autoW}px`);
      }
    }

    const header = document.createElement("div");
    header.className = "lf-epg-timeline-header";
    header.style.width = `calc(var(--lf-epg-ch-w, 220px) + ${totalWidthPx}px)`;
    const corner = document.createElement("div");
    corner.className = "lf-epg-corner";
    corner.textContent = allChannels.length > channels.length
      ? `channels (${channels.length}/${allChannels.length}) · ${totalHours}h`
      : `channels (${channels.length}) · ${totalHours}h`;
    header.append(corner);

    for (let i = 0; i < totalSlots; i++) {
      const slot = document.createElement("div");
      slot.className = "lf-epg-slot-head";
      slot.style.width = `${slotWidthPx}px`;
      slot.textContent = formatTime(new Date(startMs + i * slotMinutes * 60000).toISOString());
      header.append(slot);
    }
    if (now >= startMs && now <= endMs) {
      const nowOffsetPx = ((now - startMs) / (slotMinutes * 60000)) * slotWidthPx;
      const nowDot = document.createElement("div");
      nowDot.className = "lf-epg-now-dot";
      nowDot.title = `Now: ${formatTime(new Date(now).toISOString())}`;
      nowDot.style.position = "absolute";
      nowDot.style.top = "2px";
      nowDot.style.left = `calc(var(--lf-epg-ch-w, 220px) + ${Math.max(0, nowOffsetPx - 3)}px)`;
      nowDot.style.width = "7px";
      nowDot.style.height = "7px";
      nowDot.style.borderRadius = "999px";
      nowDot.style.background = "#ef4444";
      nowDot.style.pointerEvents = "none";
      nowDot.style.zIndex = "5";
      header.append(nowDot);
    }
    gridWrap.append(header);

    const api = getApi();
    const frag = document.createDocumentFragment();
    for (const ch of channels) {
      const row = document.createElement("div");
      row.className = "lf-epg-ch-row";
      row.style.width = `calc(var(--lf-epg-ch-w, 220px) + ${totalWidthPx}px)`;

      const chCell = document.createElement("div");
      chCell.className = "lf-epg-ch-cell";
      chCell.title = `Watch ${ch.Name}`;
      if (ch.__logoUrl) {
        const img = document.createElement("img");
        img.className = "lf-ch-logo";
        img.loading = "lazy";
        img.decoding = "async";
        img.referrerPolicy = "no-referrer";
        img.alt = "";
        img.src = ch.__logoUrl;
        img.addEventListener("error", () => img.remove(), { once: true });
        chCell.append(img);
      } else if (ch.ImageTags?.Primary && api) {
        const img = document.createElement("img");
        img.className = "lf-ch-logo";
        img.loading = "lazy";
        img.src = api.getUrl(`Items/${ch.Id}/Images/Primary`, { maxHeight: 48, tag: ch.ImageTags.Primary });
        chCell.append(img);
      }
      const chName = document.createElement("div");
      chName.className = "lf-ch-name";
      chName.textContent = `${ch.ChannelNumber || ch.Number ? `${ch.ChannelNumber || ch.Number} · ` : ""}${ch.Name}`;
      chCell.append(chName);
      chCell.addEventListener("click", () => {
        switchTab(TAB_LIVE);
        void playChannel(ch);
        requestAnimationFrame(() => {
          const rowEl = [...document.querySelectorAll("[data-channel-id]")].find((el) => el.dataset.channelId === ch.Id);
          rowEl?.scrollIntoView({ block: "start", behavior: "smooth" });
        });
      });

      const track = document.createElement("div");
      track.className = "lf-epg-track";
      track.style.width = `${totalWidthPx}px`;

      const realCurrent = ch.CurrentProgram && !isDummyEpgProgram(ch, ch.CurrentProgram) ? [ch.CurrentProgram] : [];
      const progs = programsByChannel.get(ch.Id) || realCurrent;
      if (!progs.length) {
        const block = document.createElement("div");
        block.className = "lf-epg-block";
        block.style.left = "0";
        block.style.top = "0";
        block.style.bottom = "0";
        block.style.margin = "0";
        block.style.padding = "2px 6px";
        block.style.width = `${Math.max(220, slotWidthPx * 2)}px`;
        block.style.opacity = "0.55";
        block.style.border = "0";
        block.style.borderRadius = "0";
        block.style.background = "transparent";
        block.innerHTML = `<div class="lf-epg-block-title">No EPG available</div><div class="lf-epg-block-time">Click to watch live</div>`;
        block.addEventListener("click", () => {
          switchTab(TAB_LIVE);
          void playChannel(ch);
          requestAnimationFrame(() => {
            const rowEl = [...document.querySelectorAll("[data-channel-id]")].find((el) => el.dataset.channelId === ch.Id);
            rowEl?.scrollIntoView({ block: "start", behavior: "smooth" });
          });
        });
        track.append(block);
      } else {
        const cleaned = [];
        const sortedProgs = [...progs]
          .map((p) => {
            const rawS = Date.parse(p.StartDate || "");
            const rawE = Date.parse(p.EndDate || "");
            const pStart = Math.max(startMs, rawS);
            const pEnd = Math.min(endMs, rawE);
            return { p, rawS, rawE, pStart, pEnd };
          })
          .filter((x) => Number.isFinite(x.pStart) && Number.isFinite(x.pEnd) && x.pEnd > x.pStart)
          .sort((a, b) => a.pStart - b.pStart || b.pEnd - a.pEnd);

        const seenSig = new Set();
        for (const item of sortedProgs) {
          const titleKey = String(item.p.Name || "Live").trim().toLowerCase();
          const sig = `${titleKey}|${Math.round(item.rawS / 60000)}|${Math.round(item.rawE / 60000)}`;
          if (seenSig.has(sig)) continue;
          seenSig.add(sig);

          const prev = cleaned[cleaned.length - 1];
          if (prev) {
            if (item.pEnd <= prev.pEnd + 60000 && titleKey === String(prev.p.Name || "Live").trim().toLowerCase()) {
              continue;
            }
            if (item.pStart < prev.pEnd) {
              // Prefer the later/newer program boundary by trimming the earlier one if it's still visible
              if (item.pStart - prev.pStart >= 60000) {
                prev.pEnd = item.pStart;
              } else {
                continue;
              }
            }
          }
          cleaned.push({ ...item });
        }

        for (let idx = 0; idx < cleaned.length; idx++) {
          const { p, rawS, rawE, pStart, pEnd } = cleaned[idx];
          const next = cleaned[idx + 1];
          const leftPx = ((pStart - startMs) / (slotMinutes * 60000)) * slotWidthPx;
          const maxRightPx = next
            ? ((next.pStart - startMs) / (slotMinutes * 60000)) * slotWidthPx
            : totalWidthPx;
          const naturalWidthPx = ((pEnd - pStart) / (slotMinutes * 60000)) * slotWidthPx;
          const widthPx = Math.min(naturalWidthPx, maxRightPx - leftPx);
          if (widthPx < 8) continue;
          const isNow = rawS <= now && rawE >= now;

          const block = document.createElement("div");
          block.className = `lf-epg-block${isNow ? " now" : ""}`;
          block.style.left = `${leftPx}px`;
          block.style.top = "0";
          block.style.bottom = "0";
          block.style.margin = "0";
          block.style.padding = "2px 6px";
          block.style.width = `${widthPx}px`;
          block.style.overflow = "hidden";
          block.style.border = "0";
          block.style.borderRight = "1px solid rgba(148, 163, 184, 0.25)";
          block.style.borderRadius = "0";
          if (!isNow) block.style.background = "transparent";
          block.title = `${p.Name || "Live"} (${formatTime(p.StartDate)} – ${formatTime(p.EndDate)})`;

          if (widthPx >= 44) {
            const t = document.createElement("div");
            t.className = "lf-epg-block-title";
            t.textContent = p.Name || "Live";
            block.append(t);
          }
          if (widthPx >= 76) {
            const tm = document.createElement("div");
            tm.className = "lf-epg-block-time";
            tm.textContent = `${formatTime(p.StartDate)} – ${formatTime(p.EndDate)}`;
            block.append(tm);
          }
          block.addEventListener("click", () => {
            switchTab(TAB_LIVE);
            void playChannel(ch);
            requestAnimationFrame(() => {
              const rowEl = [...document.querySelectorAll("[data-channel-id]")].find((el) => el.dataset.channelId === ch.Id);
              rowEl?.scrollIntoView({ block: "start", behavior: "smooth" });
            });
          });
          track.append(block);
        }
      }

      row.append(chCell, track);
      frag.append(row);
    }
    if (allChannels.length > channels.length) {
      const moreWrap = document.createElement("div");
      moreWrap.style.cssText = "position:sticky;left:0;display:flex;justify-content:center;gap:0.5rem;flex-wrap:wrap;padding:0.875rem 0.75rem;width:min(100%,56.25rem);";
      const moreBtn = document.createElement("button");
      moreBtn.type = "button";
      moreBtn.className = "lf-btn lf-btn-primary";
      moreBtn.textContent = `Show more (${allChannels.length - channels.length} remaining)`;
      moreBtn.addEventListener("click", () => {
        moreBtn.disabled = true;
        allBtn.disabled = true;
        moreBtn.textContent = "Loading more…";
        void renderEpgGrid(channels.length + EPG_PAGE_SIZE, false, true);
      });
      const allBtn = document.createElement("button");
      allBtn.type = "button";
      allBtn.className = "lf-btn";
      allBtn.textContent = `Show all (${allChannels.length.toLocaleString()})`;
      allBtn.addEventListener("click", () => {
        moreBtn.disabled = true;
        allBtn.disabled = true;
        allBtn.textContent = `Showing all (${allChannels.length.toLocaleString()})…`;
        void renderEpgGrid(Infinity, false, true);
      });
      moreWrap.append(moreBtn, allBtn);
      frag.append(moreWrap);
    }
    gridWrap.append(frag);
    if (preserveScroll) {
      gridWrap.scrollTop = prevScrollTop;
      gridWrap.scrollLeft = prevScrollLeft;
    }
  }

