  /* ── EPG Timeline Grid ────────────────────────────────────────────── */
  const EPG_PAGE_SIZE = 60;
  const EPG_CACHE_MS = 15 * 60 * 1000;

  async function renderEpgGrid(limit = state.epgLimit, forceRefresh = false, preserveScroll = false) {
    const gridWrap = rootEl?.querySelector("#lf-epg-grid");
    if (!gridWrap) return;
    wireEpgSearch();

    const effectiveLimit = Number.isFinite(limit) && limit > 0 ? limit : EPG_PAGE_SIZE;
    state.epgLimit = limit === Infinity ? Infinity : effectiveLimit;

    const epgQ = String(state.epgSearch || "").trim().toLowerCase();
    const baseChannels = filteredChannels();
    const allChannels = epgQ
      ? baseChannels.filter((ch) =>
          String(ch.Name || "").toLowerCase().includes(epgQ) ||
          String(ch.__group || ch.ChannelType || "").toLowerCase().includes(epgQ)
        )
      : baseChannels;
    const channels = state.epgLimit === Infinity ? allChannels : allChannels.slice(0, state.epgLimit);
    if (!channels.length) {
      state.epgGridRequestId++; // a guide that is still loading must not appear afterwards
      const text = baseChannels.length ? "No channels match this filter." : emptyChannelsText();
      gridWrap.innerHTML = `<div style="padding:1.5rem;color:var(--lf-muted);">${escHtml(text)}</div>`;
      return;
    }

    const time = epgTimeline();
    const cacheKey = `${state.activeSourceId}|${state.selectedCategory}|${state.search.trim()}|${epgQ}|${time.totalHours}|${state.epgLimit}|${channels.length}|${state.epgOnlyOverride}`;
    const hasExpiredProgram = state.epgGridFirstEndMs > 0 && Date.now() >= state.epgGridFirstEndMs;
    const isDrawn = Boolean(gridWrap.querySelector(".lf-epg-timeline-header"));
    if (!forceRefresh && !hasExpiredProgram && isDrawn && state.epgGridCacheKey === cacheKey && Date.now() - state.epgGridCachedAt < EPG_CACHE_MS) {
      return;
    }
    const reqId = ++state.epgGridRequestId;
    const prevScrollTop = preserveScroll ? gridWrap.scrollTop : 0;
    const prevScrollLeft = preserveScroll ? gridWrap.scrollLeft : 0;
    if (!preserveScroll || !isDrawn) {
      gridWrap.innerHTML = `<div style="padding:1.5rem;color:var(--lf-muted);">Loading ${time.totalHours}h TV Guide for ${channels.length} of ${allChannels.length} channels…</div>`;
    }

    const programs = await loadEpgPrograms(channels, time, forceRefresh, () => reqId === state.epgGridRequestId);
    if (reqId !== state.epgGridRequestId) return;
    state.epgGridCacheKey = cacheKey;

    gridWrap.replaceChildren();
    fitEpgChannelColumn(channels);
    const programsOf = (ch) => programs.get(ch.Id)
      || (ch.CurrentProgram && !isDummyEpgProgram(ch, ch.CurrentProgram) ? [ch.CurrentProgram] : []);
    const epgOnly = typeof state.epgOnlyOverride === "boolean" ? state.epgOnlyOverride : true;
    const shown = epgOnly ? channels.filter((ch) => programsOf(ch).length > 0) : channels;
    const hasMore = allChannels.length > channels.length;
    if (hasMore) autoLoadEpgCategory(channels.length, allChannels.length);
    if (!shown.length) {
      gridWrap.append(createEpgEmptyMessage(channels.length, allChannels.length));
      return;
    }

    let title = `channels (${channels.length}${hasMore ? `/${allChannels.length}` : ""})`;
    if (epgOnly) title = `epg (${shown.length}/${channels.length})`;
    const frag = document.createDocumentFragment();
    for (const ch of shown) {
      frag.append(createEpgRow(ch, programsOf(ch), time));
    }
    if (hasMore) frag.append(createEpgMoreButtons(channels.length, allChannels.length));
    gridWrap.append(createEpgHeader(`${title} · ${time.totalHours}h`, time), frag);
    if (preserveScroll) {
      gridWrap.scrollTop = prevScrollTop;
      gridWrap.scrollLeft = prevScrollLeft;
    }
  }

  // The time shown in the grid, starting with the current half or full hour
  function epgTimeline() {
    const totalHours = [6, 12, 24].includes(Number(state.epgHours)) ? Number(state.epgHours) : 12;
    const slotMs = (totalHours >= 24 ? 60 : 30) * 60000;
    const slotPx = totalHours === 6 ? 200 : totalHours === 12 ? 150 : 140;
    const now = Date.now();
    const startMs = Math.floor(now / slotMs) * slotMs;
    const totalSlots = (totalHours * 3600000) / slotMs;
    return {
      now,
      startMs,
      endMs: startMs + totalHours * 3600000,
      totalHours,
      totalSlots,
      slotMs,
      slotPx,
      totalPx: totalSlots * slotPx,
      toPx: (ms) => ((ms - startMs) / slotMs) * slotPx,
    };
  }

  function jumpToChannelFromEpg(targetCh) {
    state.selectedChannelId = targetCh.Id;
    switchTab(TAB_LIVE);
    const list = filteredChannels();
    const idx = list.findIndex((item) => String(item.Id) === String(targetCh.Id));
    if (idx >= 0 && state.channelLimit !== Infinity && idx >= state.channelLimit) {
      state.channelLimit = Math.ceil((idx + 1) / CHANNELS_PAGE_SIZE) * CHANNELS_PAGE_SIZE;
    }
    renderChannels(state.channelLimit);
    void playChannel(targetCh);
    requestAnimationFrame(() => {
      const listEl = rootEl?.querySelector("#lf-channels");
      if (!listEl) return;
      const rowEl = [...listEl.querySelectorAll("[data-channel-id]")].find(
        (el) => String(el.dataset.channelId) === String(targetCh.Id)
      );
      if (!rowEl) return;
      const top = Math.max(0, rowEl.getBoundingClientRect().top - listEl.getBoundingClientRect().top + listEl.scrollTop);
      listEl.scrollTo({ top, behavior: "smooth" });
    });
  }

  function epgChannelLabel(ch) {
    const number = ch.ChannelNumber || ch.Number;
    return `${number ? `${number} · ` : ""}${ch.Name || ""}`;
  }

  // As wide as the longest channel name needs, unless the user has moved the splitter
  function fitEpgChannelColumn(channels) {
    const epgStage = rootEl?.querySelector("#lf-epg-stage");
    if (!epgStage || localStorage.getItem("jellylive:epgChW")) return;
    const maxLen = channels.reduce((m, ch) => Math.max(m, epgChannelLabel(ch).length), 14);
    const autoW = Math.max(190, Math.min(360, Math.round(maxLen * 7.6 + 76)));
    epgStage.dataset.autoChW = String(autoW);
    if (!epgStage.classList.contains("lf-epg-ch-collapsed")) {
      epgStage.style.setProperty("--lf-epg-ch-w", `${autoW}px`);
    }
  }

  // In a chosen category the remaining channels are loaded by themselves, one batch after the other
  function autoLoadEpgCategory(loaded, total) {
    const key = `${state.activeSourceId}|${state.selectedCategory}|${state.search.trim()}`;
    if (state.epgCatAutoKey === key) return;
    state.epgCatAutoKey = key;
    if (!state.selectedCategory || state.selectedCategory === CAT_ALL) return;
    const runId = (state.epgAutoRunId || 0) + 1;
    state.epgAutoRunId = runId;
    state.epgAutoLoading = true;
    setTimeout(async () => {
      const isWanted = () => state.epgAutoRunId === runId && `${state.activeSourceId}|${state.selectedCategory}|${state.search.trim()}` === key;
      await loadEpgBatches(loaded, total, isWanted);
      if (state.epgAutoRunId === runId) {
        state.epgAutoLoading = false;
      }
    }, 150);
  }

  async function loadEpgBatches(loaded, total, isWanted) {
    for (let count = loaded; state.epgAutoLoading && count < total && state.activeTab === TAB_EPG && isWanted();) {
      count = Math.min(total, count + EPG_PAGE_SIZE);
      await renderEpgGrid(count, false, true);
      await new Promise((r) => setTimeout(r, 150));
    }
  }

  function createEpgEmptyMessage(loaded, total) {
    const box = document.createElement("div");
    box.style.cssText = "padding:1.5rem;color:var(--lf-muted);";
    box.textContent = total > loaded && state.epgAutoLoading
      ? `No channels with EPG in first ${loaded} · auto-checking next batch (${loaded}/${total})… `
      : "No channels with EPG found in this batch. ";
    const addButton = (text, colors, onClick) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = text;
      btn.style.cssText = `margin-left:8px;padding:3px 10px;border-radius:6px;cursor:pointer;${colors}`;
      btn.addEventListener("click", onClick);
      box.append(btn);
    };
    addButton("show all", "border:1px solid var(--lf-border);background:transparent;color:inherit;", () => {
      state.epgOnlyOverride = false;
      void renderEpgGrid(state.epgLimit, false, false);
    });
    if (total > loaded) {
      addButton(
        `check more (${total - loaded} remaining)`,
        "border:1px solid var(--lf-accent);background:var(--lf-accent-soft);color:var(--lf-accent);",
        () => void renderEpgGrid(loaded + EPG_PAGE_SIZE, false, false)
      );
    }
    return box;
  }

  function createEpgMoreButtons(loaded, total) {
    const wrap = document.createElement("div");
    wrap.style.cssText = "position:sticky;left:0;display:flex;justify-content:center;gap:0.5rem;flex-wrap:wrap;padding:0.875rem 0.75rem;width:min(100%,56.25rem);";
    const moreBtn = document.createElement("button");
    moreBtn.type = "button";
    moreBtn.className = "lf-btn lf-btn-primary";
    moreBtn.textContent = `Show more (${total - loaded} remaining)`;
    const allBtn = document.createElement("button");
    allBtn.type = "button";
    allBtn.className = "lf-btn";
    allBtn.textContent = state.epgAutoLoading ? `Stop (${loaded}/${total})` : `Load all (60/batch)`;
    moreBtn.addEventListener("click", () => {
      moreBtn.disabled = true;
      allBtn.disabled = true;
      moreBtn.textContent = "Loading more…";
      void renderEpgGrid(loaded + EPG_PAGE_SIZE, false, true);
    });
    allBtn.addEventListener("click", async () => {
      if (state.epgAutoLoading) {
        state.epgAutoLoading = false;
        allBtn.textContent = "Stopping…";
        return;
      }
      state.epgAutoLoading = true;
      const { activeSourceId, selectedCategory } = state;
      await loadEpgBatches(loaded, total, () => state.activeSourceId === activeSourceId && state.selectedCategory === selectedCategory);
      state.epgAutoLoading = false;
    });
    wrap.append(moreBtn, allBtn);
    return wrap;
  }

  function createEpgHeader(title, time) {
    const header = document.createElement("div");
    header.className = "lf-epg-timeline-header";
    header.style.width = `calc(var(--lf-epg-ch-w, 220px) + ${time.totalPx}px)`;
    const corner = document.createElement("div");
    corner.className = "lf-epg-corner";
    corner.textContent = title;
    header.append(corner);
    for (let i = 0; i < time.totalSlots; i++) {
      const slot = document.createElement("div");
      slot.className = "lf-epg-slot-head";
      // The first one is lower, to leave room for the badge with the current minute
      slot.style.cssText = i === 0 ? "padding-top:14px;padding-bottom:2px;line-height:1;" : "display:flex;align-items:center;";
      slot.style.width = `${time.slotPx}px`;
      slot.textContent = formatTime(new Date(time.startMs + i * time.slotMs).toISOString());
      header.append(slot);
    }

    const nowPx = time.toPx(time.now);
    const nowBadge = document.createElement("div");
    nowBadge.className = "lf-epg-now-dot";
    nowBadge.title = `Now: ${formatTime(new Date(time.now).toISOString())}`;
    nowBadge.textContent = `:${String(new Date(time.now).getMinutes()).padStart(2, "0")}`;
    nowBadge.style.cssText = "position:absolute;top:1px;padding:1px 5px;border-radius:999px;background:#ef4444;color:#ffffff;font-size:10px;font-weight:400;line-height:1.2;font-variant-numeric:tabular-nums;box-shadow:0 1px 3px rgba(0,0,0,0.35);pointer-events:none;z-index:5;";
    nowBadge.style.left = `calc(var(--lf-epg-ch-w, 220px) + ${nowPx}px)`;
    if (nowPx % time.slotPx > time.slotPx - 40) nowBadge.style.transform = "translateX(-100%)";
    header.append(nowBadge);
    return header;
  }

  function createEpgRow(ch, programs, time) {
    const row = document.createElement("div");
    row.className = "lf-epg-ch-row";
    row.style.width = `calc(var(--lf-epg-ch-w, 220px) + ${time.totalPx}px)`;
    const track = document.createElement("div");
    track.className = "lf-epg-track";
    track.style.width = `${time.totalPx}px`;
    if (programs.length) {
      track.append(...createEpgBlocks(programs, time));
    } else {
      const block = createEpgBlock(0, Math.max(220, time.slotPx * 2));
      block.style.opacity = "0.55";
      block.style.background = "transparent";
      block.innerHTML = `<div class="lf-epg-block-title">No EPG available</div><div class="lf-epg-block-time">Click to watch live</div>`;
      track.append(block);
    }
    track.addEventListener("click", (ev) => {
      if (ev.target.closest(".lf-epg-block")) jumpToChannelFromEpg(ch);
    });
    row.append(createEpgChannelCell(ch), track);
    return row;
  }

  function createEpgChannelCell(ch) {
    const cell = document.createElement("div");
    cell.className = "lf-epg-ch-cell";
    cell.title = `Watch ${ch.Name}`;
    const api = getApi();
    if (ch.__logoUrl || (ch.ImageTags?.Primary && api)) {
      const img = document.createElement("img");
      img.className = "lf-ch-logo";
      img.loading = "lazy";
      if (ch.__logoUrl) {
        img.decoding = "async";
        img.referrerPolicy = "no-referrer";
        img.alt = "";
        img.src = ch.__logoUrl;
        img.addEventListener("error", () => img.remove(), { once: true });
      } else {
        img.src = api.getUrl(`Items/${ch.Id}/Images/Primary`, { maxHeight: 48, tag: ch.ImageTags.Primary });
      }
      cell.append(img);
    }
    const name = document.createElement("div");
    name.className = "lf-ch-name";
    name.textContent = epgChannelLabel(ch);
    cell.append(name);
    cell.addEventListener("click", () => jumpToChannelFromEpg(ch));
    return cell;
  }

  function createEpgBlock(leftPx, widthPx) {
    const block = document.createElement("div");
    block.className = "lf-epg-block";
    block.style.cssText = "top:0;bottom:0;margin:0;padding:2px 6px;border:0;border-radius:0;";
    block.style.left = `${leftPx}px`;
    block.style.width = `${widthPx}px`;
    return block;
  }

  function createEpgBlocks(programs, time) {
    const cleaned = withoutOverlaps(programs, time);
    const blocks = [];
    cleaned.forEach(({ p, rawS, rawE, pStart, pEnd }, idx) => {
      const leftPx = time.toPx(pStart);
      const maxRightPx = idx + 1 < cleaned.length ? time.toPx(cleaned[idx + 1].pStart) : time.totalPx;
      const widthPx = Math.min(time.toPx(pEnd), maxRightPx) - leftPx;
      if (widthPx < 8) return;
      const block = createEpgBlock(leftPx, widthPx);
      block.style.overflow = "hidden";
      block.style.borderRight = "1px solid rgba(148, 163, 184, 0.25)";
      if (rawS <= time.now && rawE >= time.now) block.classList.add("now");
      else block.style.background = "transparent";
      const times = `${formatTime(p.StartDate)} – ${formatTime(p.EndDate)}`;
      block.title = `${programLabel(p) || "Live"} (${times})`;
      const addLine = (cls, text) => {
        const line = document.createElement("div");
        line.className = cls;
        line.textContent = text;
        block.append(line);
      };
      if (widthPx >= 44) addLine("lf-epg-block-title", programLabel(p) || "Live");
      if (widthPx >= 76) addLine("lf-epg-block-time", times);
      blocks.push(block);
    });
    return blocks;
  }

  // The programs inside the shown time, in order, without repeated or overlapping ones
  function withoutOverlaps(programs, time) {
    const sorted = programs
      .map((p) => {
        const rawS = Date.parse(p.StartDate || "");
        const rawE = Date.parse(p.EndDate || "");
        return { p, rawS, rawE, pStart: Math.max(time.startMs, rawS), pEnd: Math.min(time.endMs, rawE) };
      })
      .filter((x) => Number.isFinite(x.pStart) && Number.isFinite(x.pEnd) && x.pEnd > x.pStart)
      .sort((a, b) => a.pStart - b.pStart || b.pEnd - a.pEnd);
    const titleOf = (x) => String(x.p.Name || "Live").trim().toLowerCase();
    const cleaned = [];
    const seen = new Set();
    for (const item of sorted) {
      const signature = `${titleOf(item)}|${Math.round(item.rawS / 60000)}|${Math.round(item.rawE / 60000)}`;
      if (seen.has(signature)) continue;
      seen.add(signature);
      const prev = cleaned[cleaned.length - 1];
      if (prev && item.pStart < prev.pEnd) {
        if (titleOf(item) === titleOf(prev)) {
          prev.pEnd = Math.max(prev.pEnd, item.pEnd);
          continue;
        }
        // The later program is usually right, so shorten the earlier one if enough of it is left
        if (item.pStart - prev.pStart < 60000) continue;
        prev.pEnd = item.pStart;
      }
      cleaned.push(item);
    }
    return cleaned;
  }

  function wireEpgSearch() {
    const epgHeader = rootEl?.querySelector("#lf-epg-cat-pane .lf-pane-header");
    const epgSearchBtn = rootEl?.querySelector("#lf-epg-header-search-btn");
    const epgSearchEl = rootEl?.querySelector("#lf-epg-header-search");
    if (epgSearchBtn && epgSearchEl && epgHeader && !epgSearchEl.dataset.bound) {
      epgSearchEl.dataset.bound = "1";
      let epgTimer = null;
      const syncDot = () => {
        const dirty = Boolean(String(state.epgSearch || "").trim());
        epgSearchBtn.classList.toggle("is-dirty", dirty);
        const dot = epgSearchBtn.querySelector(".lf-search-dot");
        if (dot) dot.hidden = !dirty;
      };
      const setOpen = (open) => {
        epgHeader.classList.toggle("search-open", open);
        epgSearchBtn.setAttribute("aria-expanded", open ? "true" : "false");
        if (open) setTimeout(() => epgSearchEl.focus(), 0);
      };
      epgSearchBtn.addEventListener("click", () => {
        const open = epgHeader.classList.contains("search-open");
        if (open) {
          if (epgSearchEl.value) {
            epgSearchEl.value = "";
            state.epgSearch = "";
            syncDot();
            void renderEpgGrid(state.epgLimit, false, false);
          } else {
            setOpen(false);
          }
        } else {
          setOpen(true);
        }
      });
      epgSearchEl.addEventListener("input", () => {
        state.epgSearch = epgSearchEl.value || "";
        syncDot();
        clearTimeout(epgTimer);
        epgTimer = setTimeout(() => { void renderEpgGrid(state.epgLimit, false, false); }, 180);
      });
      epgSearchEl.addEventListener("search", () => {
        state.epgSearch = epgSearchEl.value || "";
        syncDot();
        void renderEpgGrid(state.epgLimit, false, false);
        if (!state.epgSearch && window.matchMedia?.("(max-width: 860px)").matches) {
          epgSearchEl.blur();
          setOpen(false);
        }
      });
      epgSearchEl.addEventListener("keydown", (ev) => {
        if (ev.key === "Escape") {
          epgSearchEl.value = "";
          state.epgSearch = "";
          syncDot();
          setOpen(false);
          void renderEpgGrid(state.epgLimit, false, false);
        }
      });
      document.addEventListener("click", (ev) => {
        if (
          epgHeader.classList.contains("search-open") &&
          !epgSearchEl.value.trim() &&
          !epgHeader.querySelector(".lf-vod-header-search-wrap")?.contains(ev.target)
        ) {
          setOpen(false);
        }
      });
    }
    if (epgSearchEl && epgSearchEl.value !== (state.epgSearch || "")) {
      epgSearchEl.value = state.epgSearch || "";
    }
  }
