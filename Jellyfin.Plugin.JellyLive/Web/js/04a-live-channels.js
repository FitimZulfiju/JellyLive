  function channelMatchesQuery(ch, q) {
    if (!q) return true;
    return (
      (ch.Name || "").toLowerCase().includes(q) ||
      String(ch.ChannelNumber || ch.Number || "").toLowerCase().includes(q) ||
      programLabel(ch.CurrentProgram).toLowerCase().includes(q) ||
      (ch.__category || "").toLowerCase().includes(q)
    );
  }

  function filteredChannels() {
    const q = state.search.trim().toLowerCase();

    let list = state.channels.filter((ch) => {
      if (state.selectedCategory !== CAT_ALL && ch.__category !== state.selectedCategory) {
        return false;
      }
      // What is on now is only known for Jellyfin's own channels
      if (state.liveEpgOnly && !ch.__sourceId && !ch.CurrentProgram?.Name) return false;
      if (state.liveFavOnly && !ch.UserData?.IsFavorite) return false;
      return channelMatchesQuery(ch, q);
    });

    if (state.liveSort === "name-asc") {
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
    syncUnifiedTopbarButtons();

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
        renderChannelsFromTop();
        if (state.activeTab === TAB_EPG) void renderEpgGrid(EPG_PAGE_SIZE);
      });
      wrap.append(btn);
    }

    // Mobile category dropdown (replaces horizontal scrolling chips on <= 860px)
    const pane = wrap.closest(".lf-cats-pane");
    if (pane) {
      if (pane.id === "lf-epg-cat-pane") {
        let trigger = pane.querySelector(".lf-cat-mobile-trigger");
        if (!trigger) {
          trigger = document.createElement("button");
          trigger.type = "button";
          trigger.className = "lf-cat-mobile-select lf-cat-mobile-trigger";
          trigger.setAttribute("aria-label", "Select category");
          trigger.setAttribute("aria-haspopup", "listbox");
          trigger.addEventListener("click", (ev) => {
            ev.stopPropagation();
            rootEl?.dispatchEvent(new CustomEvent("lf:open-cat-sheet", {
              detail: { listSelector: "#lf-epg-categories", anchor: trigger },
            }));
          });
          pane.append(trigger);
        }
        const activeEntry = entries.find((entry) => entry.id === state.selectedCategory) || entries[0];
        trigger.replaceChildren();
        const labelSpan = document.createElement("span");
        labelSpan.className = "lf-cat-mobile-trigger-label";
        labelSpan.textContent = activeEntry ? `${activeEntry.label} (${activeEntry.count})` : "All Channels";
        const caret = document.createElement("span");
        caret.className = "lf-cat-mobile-trigger-caret";
        caret.setAttribute("aria-hidden", "true");
        caret.textContent = "▾";
        trigger.append(labelSpan, caret);
      } else {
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
            renderChannelsFromTop();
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

  // For another category, search, order or source. Every other redraw keeps the list where the user left it.
  function renderChannelsFromTop(limit = CHANNELS_PAGE_SIZE) {
    renderChannels(limit);
    const wrap = rootEl?.querySelector("#lf-channels");
    if (wrap) wrap.scrollTop = 0;
  }

  // Remembers the first visible channel and returns a function that puts it back in the same place
  function holdChannelPosition(wrap) {
    const scrollTop = wrap.scrollTop;
    if (scrollTop <= 0) return () => {};
    const listTop = wrap.getBoundingClientRect().top;
    const firstVisible = [...wrap.querySelectorAll(".lf-ch-item")].find((row) => row.getBoundingClientRect().bottom > listTop);
    const channelId = firstVisible?.dataset.channelId;
    const rowTop = firstVisible?.getBoundingClientRect().top;
    return () => {
      wrap.scrollTop = scrollTop;
      const row = [...wrap.querySelectorAll(".lf-ch-item")].find((el) => el.dataset.channelId === channelId);
      if (row) wrap.scrollTop += row.getBoundingClientRect().top - rowTop;
    };
  }

  function renderChannelSkeletonHtml() {
    return Array.from({ length: 10 }, () =>
      `<div class="lf-vod-card lf-vod-skel-card" style="display:flex;align-items:center;gap:0.6rem;padding:0.45rem 0.6rem;" aria-hidden="true"><div class="lf-vod-skel-poster" style="width:2.2rem;height:2.2rem;aspect-ratio:1/1;flex:0 0 auto;"></div><div style="flex:1 1 auto;min-width:0;"><div class="lf-vod-skel-line" style="margin-top:0;width:72%;"></div><div class="lf-vod-skel-line is-short" style="width:42%;"></div></div></div>`
    ).join("");
  }

  function emptyChannelsText() {
    if (state.channels.length) return "No channels match this filter.";
    if (state.channelsLoading) return "Loading channels…";
    return state.channelsError || "No channels found.";
  }

  function renderChannels(limit = state.channelLimit) {
    const wrap = rootEl?.querySelector("#lf-channels");
    const countLabel = rootEl?.querySelector("#lf-ch-count");
    if (!wrap) return;

    const effectiveLimit = Number.isFinite(limit) && limit > 0 ? limit : CHANNELS_PAGE_SIZE;
    state.channelLimit = limit === Infinity ? Infinity : effectiveLimit;

    const list = filteredChannels();
    if (countLabel) countLabel.textContent = `${list.length.toLocaleString()} ch`;
    const restorePosition = holdChannelPosition(wrap);
    wrap.replaceChildren();

    if (!state.channels.length && state.channelsLoading) {
      wrap.innerHTML = renderChannelSkeletonHtml();
      return;
    }
    if (!list.length) {
      const empty = document.createElement("div");
      empty.style.padding = "1.5rem 0.75rem";
      empty.style.color = "var(--lf-muted)";
      empty.style.fontSize = "0.85rem";
      empty.textContent = emptyChannelsText();
      wrap.append(empty);
      if (state.channelsError && !state.channels.length) {
        const retryBtn = document.createElement("button");
        retryBtn.type = "button";
        retryBtn.className = "lf-btn";
        retryBtn.textContent = "Try again";
        retryBtn.addEventListener("click", () => void refreshActiveTab());
        wrap.append(retryBtn);
      }
      return;
    }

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
      progEl.textContent = programLabel(ch.CurrentProgram) || ch.__category || "Live";
      progEl.title = progEl.textContent;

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

      const lead = document.createElement("div");
      lead.className = "lf-ch-lead";
      lead.append(numEl, logoEl);
      row.append(lead, meta, favBtn);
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
    restorePosition();
  }

  // What is on now and next, as far as the guide knows. The category comes last, so it is the first to go when space is short.
  function liveFacts(channel, guide, nowMs) {
    const shows = filterRealEpgPrograms(channel, guide)
      .map((p) => ({ program: p, name: programLabel(p), start: Date.parse(p.StartDate || ""), end: Date.parse(p.EndDate || "") }))
      .filter((p) => p.end > p.start)
      .sort((a, b) => a.start - b.start);
    const now = shows.find((p) => p.start <= nowMs && nowMs < p.end);
    const upcoming = shows.filter((p) => p.start > nowMs).slice(0, 3);
    const next = upcoming[0];
    return {
      texts: [
        now?.name, now && `until ${formatTime(now.end)}`,
        next && `Next ${formatTime(next.start)}: ${next.name}`, channel.__category,
      ].filter(Boolean),
      changesAt: now?.end ?? next?.start,
      now,
      upcoming,
    };
  }

  // Without a guide the button would only open an empty list
  function showGuideButton(hasGuide) {
    const btn = rootEl?.querySelector("#lf-btn-guide");
    if (btn) btn.hidden = !hasGuide;
  }

  function showProgramDetails(channel, now, upcoming) {
    const btn = rootEl?.querySelector("#lf-now-info");
    if (!btn) return;
    btn.disabled = !now;
    btn.title = now ? "About this program" : "";
    btn.onclick = now ? () => openProgramModal(channel, now.program, upcoming) : null;
  }

  let nowBarTimer = 0;

  function renderNowBar(channel, guide = [channel?.CurrentProgram]) {
    clearTimeout(nowBarTimer);
    const chEl = rootEl?.querySelector("#lf-now-channel");
    const subEl = rootEl?.querySelector("#lf-now-sub");
    if (!chEl || !subEl) return;
    if (!channel) {
      showGuideButton(false);
      showProgramDetails(null);
      chEl.textContent = "Select a channel to start watching";
      subEl.title = "";
      subEl.textContent = "Use ↑ / ↓ to zap channels, or / to search.";
      return;
    }
    chEl.textContent = `${channel.ChannelNumber || channel.Number ? `#${channel.ChannelNumber || channel.Number} · ` : ""}${channel.Name}`;
    const nowMs = Date.now();
    const { texts, changesAt, now, upcoming } = liveFacts(channel, guide, nowMs);
    showProgramDetails(channel, now, upcoming);
    drawBarFacts(subEl, texts);
    if (changesAt) nowBarTimer = setTimeout(() => renderNowBar(channel, guide), Math.min(changesAt - nowMs + 500, 3600000));
  }
