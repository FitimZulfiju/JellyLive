  // The details popup for the program that is on now
  function programNumber(p) {
    const season = Number(p.ParentIndexNumber) || 0;
    const episode = Number(p.IndexNumber) || 0;
    if (season > 0 && episode > 0) return episodeCode(season, episode);
    return episode > 0 ? `Episode ${episode}` : "";
  }

  function channelLogoUrl(channel) {
    if (channel.__logoUrl) return channel.__logoUrl;
    const tag = channel.ImageTags?.Primary;
    return tag ? getApi().getUrl(`Items/${channel.Id}/Images/Primary`, { maxHeight: 120, tag }) : "";
  }

  // What the guide says about this broadcast. "New" only with a date, because many guides never mark repeats.
  function programBadge(p) {
    const age = Date.now() - Date.parse(p.PremiereDate || "");
    if (p.IsLive) return "Live";
    if (p.IsPremiere) return "Premiere";
    if (p.IsRepeat) return "Repeat";
    return p.IsSeries && age >= -864e5 && age < 7 * 864e5 ? "New" : "";
  }

  function programMinutes(p) {
    return Math.round((Date.parse(p.EndDate || "") - Date.parse(p.StartDate || "")) / 60000);
  }

  // Whether to look for a movie or a series. Guides that say nothing about it leave only the length.
  function programKind(p) {
    if (p.IsSports || p.IsNews) return "";
    if (p.IsMovie) return "movie";
    if (p.IsSeries || programNumber(p) || programEpisodeTitle(p) || /\bS\d{1,3}\s?E\d{1,4}\b/i.test(p.Name || "")) return "series";
    return programMinutes(p) >= 70 ? "movie" : "series";
  }

  let programTicker = 0;

  function openProgramModal(channel, program, upcoming) {
    if (!detailsModalEl) return;
    const request = ++detailsRequest; // a title that is still loading must not replace this
    detailsModalEl.hidden = false;
    detailsModalEl.querySelector("#lf-dm-body").scrollTop = 0;
    renderProgram(channel, program, upcoming, {});

    clearInterval(programTicker);
    programTicker = setInterval(() => {
      if (request === detailsRequest) updateProgramProgress(program);
      else clearInterval(programTicker);
    }, 10000);

    const kind = programKind(program);
    if (!kind || !program.Name) return;
    apiJson(
      `JellyLive/tmdb/program?title=${encodeURIComponent(program.Name)}&kind=${kind}&year=${encodeURIComponent(program.ProductionYear || "")}`,
      { silent: true },
    ).then((res) => {
      const found = res?.details ?? res?.Details;
      if (found && request === detailsRequest) renderProgram(channel, program, upcoming, mergeDetails(found), kind);
    }).catch(() => { /* the popup keeps what the guide says */ });
  }

  function updateProgramProgress(program) {
    const wrap = detailsModalEl.querySelector(".lf-program-progress");
    if (!wrap) return;
    const minutesLeft = Math.ceil((Date.parse(program.EndDate || "") - Date.now()) / 60000);
    wrap.querySelector(".lf-progress-bar").style.width = `${programProgress(program)}%`;
    wrap.lastElementChild.textContent = minutesLeft > 0 ? `${formatRuntime(minutesLeft)} left` : "Ended";
  }

  // tmdb: what TMDB knows about the movie or series, as far as there is a clear match
  function renderProgram(channel, program, upcoming, tmdb, kind = "") {
    const minutes = programMinutes(program);
    const posterTag = program.ImageTags?.Primary;
    const rating = Number(program.CommunityRating) || Number(tmdb.rating) || 0;
    drawDetailsHead(program.Name || channel.Name, {
      posterUrl: posterTag ? getApi().getUrl(`Items/${program.Id}/Images/Primary`, { maxWidth: 300, tag: posterTag }) : tmdb.posterUrl,
      backdropUrl: tmdb.backdropUrl,
      logoUrl: channelLogoUrl(channel),
    }, [
      { text: programBadge(program), isBadge: true },
      { text: `${formatTime(program.StartDate)} – ${formatTime(program.EndDate)}` },
      { text: minutes > 0 ? formatRuntime(minutes) : "" },
      { text: String(program.ProductionYear || tmdb.year || "") },
      { text: program.OfficialRating || tmdb.ageRating || "" },
      { text: rating > 0 ? rating.toFixed(1) : "", icon: ICONS.starFilled },
      ...(program.Genres?.length ? program.Genres : tmdb.genres || []).slice(0, 6).map((text) => ({ text })),
    ].filter((c) => c.text), true);

    const bodyEl = detailsModalEl.querySelector("#lf-dm-body");
    const progress = detailsElement("div", "lf-program-progress");
    const track = detailsElement("div", "lf-progress-track");
    track.append(detailsElement("div", "lf-progress-bar"));
    progress.append(track, detailsElement("span"));
    bodyEl.replaceChildren(progress);
    updateProgramProgress(program);

    const episode = [programNumber(program), programEpisodeTitle(program)].filter(Boolean).join(" · ");
    if (episode) bodyEl.append(detailsElement("div", "lf-details-heading", episode));
    const plot = program.Overview || tmdb.plot;
    bodyEl.append(detailsElement("div", plot ? "lf-details-plot" : "lf-details-note", plot || "The guide has no description for this program."));
    addDetailLinks(bodyEl, tmdb, kind === "series");
    addDetailCast(bodyEl, (tmdb.cast || []).slice(0, 6)); // more would push what follows out of sight on a phone

    const more = detailsElement("div", "lf-program-more");
    const number = channel.ChannelNumber || channel.Number;
    const category = channel.__category === "Uncategorized" ? "" : channel.__category;
    addDetailFacts(more, [
      ["Channel", [number ? `#${number}` : "", channel.Name, category].filter(Boolean).join(" · ")],
      ["First aired", program.IsMovie ? "" : formatDetailDate(program.PremiereDate)],
      ["Next", upcoming.map((p) => `${formatTime(p.start)} · ${p.name}`)],
    ].filter(([, value]) => value.length));
    bodyEl.append(more);
    if (tmdb.fromTmdb) bodyEl.append(detailsElement("div", "lf-details-note lf-details-credit", "Some details and images come from TMDB."));
  }
