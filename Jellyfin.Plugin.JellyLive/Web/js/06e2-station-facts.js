  /* ── What is known about radio stations: details from the last time they played, and the program that is on ── */
  const STATION_FACTS_KEY = "jellylive:station-facts";
  const MAX_STATION_FACTS = 500;
  // The song isn't one of them: it is over by the next time
  const STATION_FACTS = ["codec", "bitrateKbps", "sampleRateHz", "channelCount", "genre", "stationName"];

  const stationFacts = (() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STATION_FACTS_KEY) || "[]");
      return new Map(saved.filter(([key, facts]) => typeof key === "string" && facts && typeof facts === "object"));
    } catch {
      return new Map();
    }
  })();

  function stationKey(item) {
    return `${item.__sourceId}:${item.Id}`;
  }

  // The details of a playing station; what it hasn't sent yet comes from the last time
  function withStationFacts(track) {
    const facts = { ...stationFacts.get(stationKey(track.raw)) };
    for (const name of STATION_FACTS) facts[name] = track[name] || facts[name] || "";
    return facts;
  }

  function rememberStationFacts(track) {
    const key = stationKey(track.raw);
    const facts = Object.fromEntries(Object.entries(withStationFacts(track)).filter(([, value]) => value));
    if (!Object.keys(facts).length || JSON.stringify(facts) === JSON.stringify(stationFacts.get(key))) return;
    stationFacts.delete(key); // to the end, the oldest ones go first
    stationFacts.set(key, facts);
    for (const oldest of [...stationFacts.keys()].slice(0, -MAX_STATION_FACTS)) stationFacts.delete(oldest);
    storeLocal(STATION_FACTS_KEY, JSON.stringify([...stationFacts]));
    for (const card of rootEl?.querySelectorAll("#lf-vod-list [data-station]") || []) {
      if (card.dataset.station === key) card.querySelector(".lf-vod-sub").textContent = stationLine(track.raw);
    }
  }

  // The line under the name in the list: category, then what is known about the sound
  function stationLine(item) {
    const facts = stationFacts.get(stationKey(item)) || {};
    const category = String(item.ProductionYear || "");
    const genre = facts.genre || item.__tags || "";
    const bitrate = item.__bitrateKbps || facts.bitrateKbps;
    return [
      category,
      formatCodecLabel(item.__codec) || facts.codec,
      bitrate > 0 && `${bitrate} kbps`,
      genre.toLowerCase() !== category.toLowerCase() && genre,
    ].filter(Boolean).join(" · ");
  }

  let guideTrack = null;
  let guideTimer = 0;

  // Shows what is on now and next, again whenever a program ends, and asks for a new guide after the last one.
  // Without a track it stops.
  function followStationGuide(track) {
    if (track && track === guideTrack) return;
    guideTrack = track;
    window.clearTimeout(guideTimer);
    if (!track || isCustomSource(sourceById(track.raw.__sourceId))) return;
    const load = async () => {
      const guide = await loadChannelGuide(track.raw).catch(() => []);
      let hadPrograms = false;
      const show = () => {
        if (guideTrack !== track) return;
        const nowMs = Date.now();
        const { texts, changesAt } = liveFacts(track.raw, guide, nowMs);
        const line = texts.join(" · ");
        if (line !== (track.guide || "")) {
          track.guide = line;
          syncAudioUi();
        }
        if (changesAt) {
          hadPrograms = true;
          guideTimer = window.setTimeout(show, Math.min(changesAt - nowMs + 500, 3600000));
        } else if (hadPrograms) void load();
      };
      show();
    };
    void load();
  }
