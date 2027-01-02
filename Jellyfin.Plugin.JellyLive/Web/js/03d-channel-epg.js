  // The guide below the player, and "now / next" in the line under it
  async function loadChannelEpg(channel) {
    const reqId = ++state.epgRequestId;
    const listEl = rootEl?.querySelector("#lf-epg-list");
    if (!listEl) return;
    const showMessage = (label, text) => {
      listEl.innerHTML = `<div class="lf-epg-row"><span class="lf-epg-time">${label}</span><span>${text}</span></div>`;
    };
    showMessage("Loading…", "Fetching guide…");

    try {
      const items = await loadChannelGuide(channel);
      if (reqId !== state.epgRequestId) return;
      const nowMs = Date.now();
      showGuideButton(items.length > 0);
      if (!items.length) {
        showMessage("EPG", "No upcoming program guide available for this channel.");
        return;
      }
      if (state.selectedChannelId === channel.Id) renderNowBar(channel, items);
      listEl.replaceChildren(...items.map((p) => createGuideRow(p, nowMs)));
    } catch {
      if (reqId === state.epgRequestId) {
        showGuideButton(false);
        showMessage("EPG", "Guide unavailable.");
      }
    }
  }

  function channelGuideHours() {
    return Math.max(1, Math.min(48, Number(state.epgHours) || 6));
  }

  // What is on now and later, from the guide of the source or, if it has none, from the extra guides
  async function loadChannelGuide(channel) {
    let items = await fetchChannelGuide(channel);
    if (!items.length && state.hasFallbackEpg && channel.Name) {
      const fb = await apiJson(`JellyLive/epg?names=${encodeURIComponent(channel.Name)}`).catch(() => null);
      const maxStartMs = Date.now() + channelGuideHours() * 3600000;
      items = filterRealEpgPrograms(channel, readGuideEntries(fb?.programsByKey?.[channel.Name], channel.Id))
        .filter((p) => !(Date.parse(p.StartDate || "") > maxStartMs));
    }
    return upcomingPrograms(items, Date.now());
  }

  async function fetchChannelGuide(channel) {
    if (channel.__sourceId) {
      if (!usesSourceGuide(channel)) return [];
      const res = await apiJson(
        `JellyLive/sources/${encodeURIComponent(channel.__sourceId)}/epg/${encodeURIComponent(channel.Id)}?limit=12`
      ).catch(() => null);
      return filterRealEpgPrograms(channel, readGuideEntries(res?.entries, channel.Id));
    }
    const userId = getApi()?.getCurrentUserId?.();
    const nowMs = Date.now();
    const hours = channelGuideHours();
    const from = encodeURIComponent(new Date(nowMs).toISOString());
    const to = encodeURIComponent(new Date(nowMs + hours * 3600000).toISOString());
    const limit = Math.max(12, Math.min(48, hours * 2));
    const data = await apiJson(
      `LiveTv/Programs?ChannelIds=${encodeURIComponent(channel.Id)}&UserId=${encodeURIComponent(userId)}&MinEndDate=${from}&MaxStartDate=${to}&Limit=${limit}&SortBy=StartDate&Fields=Overview,Genres`
    );
    return filterRealEpgPrograms(channel, data?.Items || []);
  }

  // The title of the episode, unless the guide only repeats the name of the program
  function programEpisodeTitle(p) {
    const title = String(p?.EpisodeTitle || "").trim();
    return title && !String(p.Name || "").trim().toLowerCase().endsWith(title.toLowerCase()) ? title : "";
  }

  function programLabel(p) {
    return [p?.Name, programEpisodeTitle(p)].filter(Boolean).join(" · ");
  }

  // In order, without programs that are over and without repeated ones (some guides list the same program twice, a little shifted)
  function upcomingPrograms(items, nowMs) {
    const kept = [];
    return items
      .map((p) => ({ p, title: String(p.Name || "").trim().toLowerCase(), start: Date.parse(p.StartDate || "") || 0, end: Date.parse(p.EndDate || "") || 0 }))
      .filter((x) => !x.end || x.end > nowMs)
      .sort((a, b) => a.start - b.start)
      .filter((x) => {
        const isRepeated = kept.some((k) => k.title === x.title && (
          (Math.round(k.start / 60000) === Math.round(x.start / 60000) && Math.round(k.end / 60000) === Math.round(x.end / 60000)) ||
          (x.title && k.start > 0 && x.start > 0 && x.end > x.start && x.start < k.end && x.end > k.start)
        ));
        if (!isRepeated) kept.push(x);
        return !isRepeated;
      })
      .map((x) => x.p);
  }

  function createGuideRow(p, nowMs) {
    const isNow = nowMs >= Date.parse(p.StartDate || "") && nowMs <= Date.parse(p.EndDate || "");
    const row = document.createElement("div");
    row.className = `lf-epg-row${isNow ? " now" : ""}`;
    const time = document.createElement("div");
    time.className = "lf-epg-time";
    time.textContent = `${formatTime(p.StartDate)} – ${formatTime(p.EndDate)}`;
    const info = document.createElement("div");
    if (isNow) {
      const badge = document.createElement("span");
      badge.textContent = "NOW";
      badge.style.cssText = "display:inline-block;margin-right:6px;padding:1px 5px;border-radius:4px;font-size:0.65rem;font-weight:700;background:var(--lf-accent);color:#fff;vertical-align:middle;";
      info.append(badge);
    }
    const title = document.createElement("strong");
    title.textContent = programLabel(p) || "Live Broadcast";
    info.append(title);
    if (p.Overview) {
      const ov = document.createElement("div");
      ov.style.cssText = "color:var(--lf-muted);font-size:0.75rem;margin-top:2px;";
      ov.textContent = p.Overview.length > 160 ? `${p.Overview.slice(0, 160).trimEnd()}…` : p.Overview;
      info.append(ov);
    }
    row.append(time, info);
    return row;
  }
