  // Programs per channel for the EPG grid: Jellyfin's guide, the source's own guide, then the XMLTV guides from the admin settings
  async function loadEpgPrograms(channels, time, forceRefresh, isCurrent) {
    const scope = `${state.activeSourceId}|${time.totalHours}`;
    if (forceRefresh || state.epgChanCacheScope !== scope || !(state.epgChanCache instanceof Map)) {
      state.epgChanCacheScope = scope;
      state.epgChanCache = new Map();
    }
    const cache = state.epgChanCache;
    const programs = new Map();
    const missing = [];
    for (const ch of channels) {
      const hit = cache.get(ch.Id);
      if (!hit || time.now - hit.cachedAt > EPG_CACHE_MS || (hit.firstEndMs > 0 && time.now >= hit.firstEndMs)) missing.push(ch);
      else if (hit.entries.length) programs.set(ch.Id, hit.entries);
    }

    let done = channels.length - missing.length;
    const showProgress = (added) => {
      done += added;
      setActivity("epg-grid", `EPG grid ${done}/${channels.length}`, `Loading EPG grid (${done} / ${channels.length} channels)…`);
    };
    showProgress(0);
    try {
      await loadLibraryEpg(missing.filter((c) => !c.__sourceId), time, programs, isCurrent, showProgress);
      if (isCurrent()) await loadSourceEpg(missing.filter((c) => c.__sourceId), time, programs, isCurrent, showProgress);
      if (!isCurrent()) return programs;

      // Some guides only repeat the channel's name. That is no guide, so look for a real one.
      const withoutGuide = [];
      for (const ch of missing) {
        const real = filterRealEpgPrograms(ch, programs.get(ch.Id) || []);
        if (real.length) {
          programs.set(ch.Id, real);
        } else {
          programs.delete(ch.Id);
          if (ch.Name) withoutGuide.push(ch);
        }
      }
      if (state.hasFallbackEpg) await loadFallbackEpg(withoutGuide, programs, isCurrent);
      if (!isCurrent()) return programs;
      for (const ch of missing) {
        const entries = programs.get(ch.Id) || [];
        cache.set(ch.Id, { entries, cachedAt: Date.now(), firstEndMs: Date.parse(entries[0]?.EndDate || "") || 0 });
      }
    } catch {
      /* show what has been loaded so far */
    }
    if (!isCurrent()) return programs;
    state.epgGridCachedAt = Date.now();
    const nextEnds = [...programs.values()].map((list) => Date.parse(list[0]?.EndDate || "")).filter((end) => end > Date.now());
    state.epgGridFirstEndMs = nextEnds.length ? nextEnds.reduce((a, b) => Math.min(a, b)) : 0;
    clearActivity("epg-grid");
    return programs;
  }

  async function loadLibraryEpg(channels, time, programs, isCurrent, showProgress) {
    const userId = getApi()?.getCurrentUserId?.();
    const from = encodeURIComponent(new Date(time.startMs).toISOString());
    const to = encodeURIComponent(new Date(time.endMs).toISOString());
    for (let i = 0; i < channels.length; i += 80) {
      const batch = channels.slice(i, i + 80);
      const ids = batch.map((c) => c.Id).join(",");
      const data = await apiJson(
        `LiveTv/Programs?ChannelIds=${encodeURIComponent(ids)}&UserId=${encodeURIComponent(userId)}&MinEndDate=${from}&MaxStartDate=${to}&SortBy=StartDate`
      );
      if (!isCurrent()) return;
      for (const p of data?.Items || []) {
        if (programs.has(p.ChannelId)) programs.get(p.ChannelId).push(p);
        else programs.set(p.ChannelId, [p]);
      }
      showProgress(batch.length);
    }
  }

  // Some providers write the two characters "\n" where a line should break
  function withLineBreaks(text) {
    return String(text || "").replace(/(?:\\r)?\\n/g, "\n").trim();
  }

  // Guide entries of this plugin's server in the shape of Jellyfin programs
  function readGuideEntries(entries, channelId) {
    return (Array.isArray(entries) ? entries : []).map((p) => ({
      ChannelId: channelId,
      Name: p.Title ?? p.title,
      EpisodeTitle: p.EpisodeTitle ?? p.episodeTitle,
      ParentIndexNumber: p.SeasonNumber ?? p.seasonNumber,
      IndexNumber: p.EpisodeNumber ?? p.episodeNumber,
      Overview: withLineBreaks(p.Description ?? p.description ?? p.Overview ?? p.overview),
      StartDate: p.StartDate ?? p.startDate,
      EndDate: p.EndDate ?? p.endDate,
    }));
  }

  function usesSourceGuide(channel) {
    const src = sourceById(channel.__sourceId);
    return (src?.autoEpg ?? src?.AutoEpg ?? true) !== false;
  }

  // Xtream and Stalker only give the guide of one channel at a time
  async function loadSourceEpg(channels, time, programs, isCurrent, showProgress) {
    for (let i = 0; i < channels.length; i += 6) {
      const batch = channels.slice(i, i + 6);
      await Promise.all(batch.map(async (ch) => {
        if (!usesSourceGuide(ch)) return;
        const res = await apiJson(
          `JellyLive/sources/${encodeURIComponent(ch.__sourceId)}/epg/${encodeURIComponent(ch.Id)}?limit=${Math.max(12, time.totalHours * 2)}`,
          { silent: true }
        ).catch(() => null);
        const entries = readGuideEntries(res?.entries, ch.Id);
        if (entries.length) programs.set(ch.Id, entries);
      }));
      if (!isCurrent()) return;
      showProgress(batch.length);
    }
  }

  async function loadFallbackEpg(channels, programs, isCurrent) {
    for (let i = 0; i < channels.length; i += 60) {
      const batch = channels.slice(i, i + 60);
      const fb = await apiJson(`JellyLive/epg?names=${encodeURIComponent(batch.map((c) => c.Name).join("|"))}`).catch(() => null);
      if (!isCurrent()) return;
      for (const ch of batch) {
        const real = filterRealEpgPrograms(ch, readGuideEntries(fb?.programsByKey?.[ch.Name], ch.Id));
        if (real.length) programs.set(ch.Id, real);
      }
    }
  }
