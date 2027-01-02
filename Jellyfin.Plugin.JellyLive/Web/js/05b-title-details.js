  // Details popup for movies, series and episodes, for direct sources and for Jellyfin's own titles.
  // Both are turned into the same set of fields, so the popup is drawn in one place.
  const detailsCache = new Map();
  let detailsRequest = 0;

  function closeDetailsModal() {
    detailsRequest++;
    if (detailsModalEl) detailsModalEl.hidden = true;
  }

  const hasDetail = (value) => (Array.isArray(value) ? value.length > 0 : value !== null && value !== undefined && value !== "" && value !== 0);

  // Later sources win, but only where they have something to say
  function mergeDetails(...sources) {
    const merged = {};
    for (const source of sources) {
      for (const [key, value] of Object.entries(source || {})) {
        const name = key[0].toLowerCase() + key.slice(1); // Jellyfin may send PascalCase
        if (hasDetail(value) || !(name in merged)) merged[name] = value;
      }
    }
    return merged;
  }

  function detailsFromListItem(item) {
    const seconds = parseDurationSeconds(item.__duration) || (item.RunTimeTicks > 0 ? item.RunTimeTicks / 1e7 : 0);
    return {
      title: item.Name || "Details",
      plot: item.Overview || "",
      genres: item.Genres || [],
      year: String(item.ProductionYear || "").match(/\b(?:18|19|20)\d{2}\b/)?.[0] || "",
      rating: Number(item.CommunityRating) || null,
      runtimeMinutes: item.Type === "Series" ? null : Math.round(seconds / 60) || null,
      posterUrl: item.__posterUrl || "",
    };
  }

  function detailsFromJellyfin(full) {
    const api = getApi();
    const isSeries = full.Type === "Series";
    const image = (id, type, tag, maxWidth) => (tag ? api.getUrl(`Items/${id}/Images/${type}`, { maxWidth, tag }) : "");
    const people = (full.People || []).filter((p) => p.Name);
    const crew = (type) => people.filter((p) => p.Type === type).map((p) => p.Name);
    const media = full.MediaSources?.[0];
    const streams = (type) => (media?.MediaStreams || full.MediaStreams || []).filter((s) => s.Type === type);
    const names = (type) => [...new Set(streams(type).map((s) => s.DisplayTitle || s.Language).filter(Boolean))].join(", ");
    return {
      title: full.Name,
      originalTitle: full.OriginalTitle,
      tagline: full.Taglines?.[0],
      plot: full.Overview,
      genres: full.Genres || [],
      year: full.ProductionYear ? String(full.ProductionYear) : "",
      releaseDate: full.PremiereDate,
      lastAirDate: isSeries ? full.EndDate : "",
      rating: full.CommunityRating,
      criticRating: full.CriticRating,
      ageRating: full.OfficialRating,
      runtimeMinutes: full.RunTimeTicks ? Math.round(full.RunTimeTicks / 6e8) : null,
      countries: full.ProductionLocations || [],
      directors: crew("Director"),
      creators: crew("Creator"),
      writers: crew("Writer"),
      cast: people.filter((p) => p.Type === "Actor" || p.Type === "GuestStar").slice(0, 24)
        .map((p) => ({ name: p.Name, role: p.Role, photoUrl: p.Id ? image(p.Id, "Primary", p.PrimaryImageTag, 185) : "" })),
      studios: (full.Studios || []).map((s) => s.Name).filter(Boolean),
      status: full.Status,
      seasonCount: isSeries ? full.ChildCount : null,
      episodeCount: isSeries ? full.RecursiveItemCount : null,
      posterUrl: image(full.Id, "Primary", full.ImageTags?.Primary, 300),
      backdropUrl: image(full.Id, "Backdrop/0", full.BackdropImageTags?.[0], 1000),
      trailerUrl: full.RemoteTrailers?.[0]?.Url,
      tmdbId: full.ProviderIds?.Tmdb,
      imdbId: full.ProviderIds?.Imdb,
      video: names("Video"),
      audio: names("Audio"),
      subtitles: names("Subtitle"),
      bitrateKbps: media?.Bitrate ? Math.round(media.Bitrate / 1000) : null,
      container: media?.Container,
      sizeBytes: media?.Size,
      added: full.DateCreated,
      tags: full.Tags || [],
    };
  }

  function loadJellyfinDetails(id) {
    const userId = getApi()?.getCurrentUserId?.() || "";
    return apiJson(`Users/${encodeURIComponent(userId)}/Items/${encodeURIComponent(id)}`, { silent: true }).then(detailsFromJellyfin);
  }

  function loadTitleDetails(item) {
    const key = `${item.__sourceId || ""}|${item.Type}|${item.Id}`;
    if (!detailsCache.has(key)) {
      if (detailsCache.size >= 200) detailsCache.clear();
      const kind = item.Type === "Series" ? "series" : "vod";
      const request = item.__sourceId
        ? apiJson(
          `JellyLive/sources/${encodeURIComponent(item.__sourceId)}/details/${kind}/${encodeURIComponent(item.Id)}?title=${encodeURIComponent(item.Name || "")}&year=${encodeURIComponent(item.ProductionYear || "")}`,
          { silent: true },
        )
        : loadJellyfinDetails(item.Id);
      detailsCache.set(key, request);
      request.catch(() => detailsCache.delete(key));
    }
    return detailsCache.get(key);
  }

  // episode: { code, title, details, nativeId } when an episode of the series is playing
  async function openDetailsModal(item, episode = null) {
    if (!detailsModalEl || !item) return;
    const request = ++detailsRequest;
    detailsModalEl.hidden = false;
    detailsModalEl.querySelector("#lf-dm-body").scrollTop = 0;
    const base = detailsFromListItem(item);
    renderDetails(item, base, episode, "Loading more details…");
    try {
      const [details, own] = await Promise.all([
        loadTitleDetails(item),
        episode?.nativeId ? loadJellyfinDetails(episode.nativeId).catch(() => null) : null,
      ]);
      if (request !== detailsRequest) return;
      renderDetails(item, mergeDetails(base, details), episode && { ...episode, details: mergeDetails(episode.details, own) }, "");
    } catch {
      if (request === detailsRequest) renderDetails(item, base, episode, "More details could not be loaded.");
    }
  }

  function formatDetailDate(raw) {
    const m = String(raw || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return String(raw || "");
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
  }

  const formatRuntime = (minutes) => (minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes} min`);

  function detailFacts(d, isSeries) {
    const list = (values) => (values || []).join(", ");
    const size = d.sizeBytes > 0 ? `${(d.sizeBytes / 1024 ** 3).toFixed(1)} GB` : "";
    return [
      ["Original title", d.originalTitle && d.originalTitle !== d.title ? d.originalTitle : ""],
      [(d.directors || []).length > 1 ? "Directors" : "Director", list(d.directors)],
      ["Created by", list(d.creators)],
      ["Written by", list(d.writers)],
      [isSeries ? "First aired" : "Released", formatDetailDate(d.releaseDate)],
      ["Last aired", formatDetailDate(d.lastAirDate)],
      ["Next episode", formatDetailDate(d.nextAirDate)],
      ["Status", d.status],
      [(d.countries || []).length > 1 ? "Countries" : "Country", list(d.countries)],
      [(d.languages || []).length > 1 ? "Languages" : "Language", list(d.languages)],
      ["Network", list(d.networks)],
      ["Studio", list(d.studios)],
      ["Collection", d.collection],
      ["Tags", list(d.tags)],
      ["Video", d.video],
      ["Audio", d.audio],
      ["Subtitles", d.subtitles],
      ["Bitrate", d.bitrateKbps > 0 ? `${(d.bitrateKbps / 1000).toFixed(1)} Mbit/s` : ""],
      ["File", [d.container ? String(d.container).toUpperCase() : "", size].filter(Boolean).join(" · ")],
      ["Added", formatDetailDate(d.added)],
    ].filter(([, value]) => value);
  }

  // The short facts about a title, the most useful ones first
  function titleChips(item, d) {
    const isSeries = item.Type === "Series";
    const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
    return [
      { text: String(d.year || "") || String(d.releaseDate || "").match(/^\d{4}/)?.[0] },
      { text: isSeries ? "Series" : (item.Type || "Movie"), isType: true },
      { text: String(d.ageRating || "") },
      { text: d.runtimeMinutes > 0 ? formatRuntime(d.runtimeMinutes) : "", isPerEpisode: isSeries },
      { text: d.rating > 0 ? Number(d.rating).toFixed(1) : "", votes: d.ratingVotes, icon: ICONS.starFilled },
      { text: d.criticRating > 0 ? `🍅 ${d.criticRating}%` : "" },
      { text: d.seasonCount > 0 ? plural(d.seasonCount, "season") : "", isCount: true },
      { text: d.episodeCount > 0 ? plural(d.episodeCount, "episode") : "", isCount: true },
      ...(d.genres || []).slice(0, 6).map((text) => ({ text })),
    ].filter((c) => c.text);
  }

  // The line below the title under the player. It keeps its height: facts that don't fit are left out from the end.
  let barFactsRequest = 0;

  function drawBarFacts(subEl, texts) {
    subEl.classList.add("lf-now-facts");
    subEl.title = texts.join(" · ");
    subEl.replaceChildren(...texts.map((text) => {
      const fact = document.createElement("span");
      fact.textContent = text;
      return fact;
    }));
  }

  function showBarFacts(item, episodeText = "") {
    const subEl = rootEl?.querySelector("#lf-vod-now-sub");
    if (!subEl) return;
    const request = ++barFactsRequest;
    const draw = (d) => {
      const chips = titleChips(item, d).filter((c) => !episodeText || (!c.isType && !c.isCount));
      drawBarFacts(subEl, [episodeText, ...chips.map((c) => (c.icon ? `★ ${c.text}` : c.text))].filter(Boolean));
    };
    const base = detailsFromListItem(item);
    draw(base);
    if (isStation(item) && item.ProductionYear) drawBarFacts(subEl, [item.ProductionYear]);
    const source = sourceById(item.__sourceId);
    const isMusic = isCustomSource(source) || isStation(item) || String(item.__ext || "").toLowerCase() === "mp3";
    if (isMusic) return;
    loadTitleDetails(item).then((details) => {
      if (request === barFactsRequest) draw(mergeDetails(base, details));
    }).catch(() => { /* the line keeps what the list knows */ });
  }

  function detailsElement(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  // The upper part of the popup: picture, title and short facts
  function drawDetailsHead(title, d, chips, isLive = false) {
    const heroEl = detailsModalEl.querySelector("#lf-dm-hero");
    heroEl.classList.toggle("lf-live-hero", isLive);
    const posterEl = heroEl.querySelector("#lf-dm-poster");
    const backdrop = d.backdropUrl ? new URL(d.backdropUrl, location.href).href.replace(/["\\]/g, encodeURIComponent) : "";
    heroEl.style.backgroundImage = backdrop ? `url("${backdrop}")` : "";
    const showPoster = (visible) => {
      posterEl.hidden = !visible;
      heroEl.classList.toggle("lf-no-poster", !visible);
    };
    posterEl.onerror = () => showPoster(false);
    if (d.posterUrl && posterEl.getAttribute("src") !== d.posterUrl) posterEl.src = d.posterUrl;
    showPoster(Boolean(d.posterUrl));
    heroEl.querySelector("#lf-dm-title").textContent = title;
    const logoEl = heroEl.querySelector("#lf-dm-logo");
    logoEl.onerror = () => { logoEl.hidden = true; };
    logoEl.hidden = !d.logoUrl;
    if (d.logoUrl) logoEl.src = d.logoUrl;
    else logoEl.removeAttribute("src");

    const chipWrap = heroEl.querySelector("#lf-dm-chips");
    chipWrap.replaceChildren(...chips.map((c) => {
      const votes = c.votes > 0 ? ` (${Number(c.votes).toLocaleString()})` : "";
      const node = detailsElement("span", `lf-detail-chip${c.isBadge ? " lf-detail-badge" : ""}`);
      node.innerHTML = c.icon || "";
      node.append(detailsElement("span", "", `${c.text}${votes}${c.isPerEpisode ? " per episode" : ""}`));
      return node;
    }));
  }

  function addDetailFacts(bodyEl, facts) {
    if (!facts.length) return;
    const wrap = detailsElement("dl", "lf-facts");
    for (const [label, value] of facts) {
      const row = detailsElement("div", "lf-fact");
      const valueEl = detailsElement("dd", "", Array.isArray(value) ? "" : String(value));
      if (Array.isArray(value)) valueEl.append(...value.map((line) => detailsElement("div", "", line)));
      row.append(detailsElement("dt", "", label), valueEl);
      wrap.append(row);
    }
    bodyEl.append(wrap);
  }

  function addDetailLinks(bodyEl, d, isSeries) {
    const webUrl = (url) => (/^https?:\/\//i.test(url || "") ? url : "");
    const links = [
      ["Trailer", webUrl(d.trailerUrl), ICONS.play],
      ["TMDB", /^\d+$/.test(d.tmdbId || "") ? `https://www.themoviedb.org/${isSeries ? "tv" : "movie"}/${d.tmdbId}` : "", ""],
      ["IMDb", /^tt\d+$/.test(d.imdbId || "") ? `https://www.imdb.com/title/${d.imdbId}/` : "", ""],
    ].filter(([, url]) => url);
    if (links.length) {
      const wrap = detailsElement("div", "lf-details-links");
      for (const [label, url, icon] of links) {
        const link = detailsElement("a", "lf-pill");
        link.href = url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.innerHTML = icon;
        link.append(detailsElement("span", "", label));
        wrap.append(link);
      }
      bodyEl.append(wrap);
    }
  }

  function addDetailCast(bodyEl, people) {
    const cast = (people || []).map((p) => ({ name: p.name ?? p.Name, role: p.role ?? p.Role, photo: p.photoUrl ?? p.PhotoUrl })).filter((p) => p.name);
    if (cast.length) {
      const withPhotos = cast.some((p) => p.photo);
      const grid = detailsElement("div", withPhotos ? "lf-people" : "lf-cast-grid");
      for (const p of cast) {
        if (!withPhotos) {
          grid.append(detailsElement("span", "lf-cast-chip", p.role ? `${p.name} (${p.role})` : p.name));
          continue;
        }
        const card = detailsElement("div", "lf-person");
        const face = detailsElement("div", "lf-person-photo", p.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase());
        if (p.photo) {
          const img = detailsElement("img");
          img.alt = "";
          img.loading = "lazy";
          img.onerror = () => img.remove(); // the initials stay
          img.src = p.photo;
          face.append(img);
        }
        card.append(face, detailsElement("div", "lf-person-name", p.name));
        if (p.role) card.append(detailsElement("div", "lf-person-role", p.role));
        grid.append(card);
      }
      bodyEl.append(detailsElement("div", "lf-details-heading", "Cast"), grid);
    }
  }

  function renderDetails(item, d, episode, note) {
    const isSeries = item.Type === "Series";
    const bodyEl = detailsModalEl.querySelector("#lf-dm-body");
    const el = detailsElement;
    const addFacts = (facts) => addDetailFacts(bodyEl, facts);
    drawDetailsHead(d.title || item.Name || "Details", d, titleChips(item, d));
    bodyEl.replaceChildren();

    if (episode) {
      const own = episode.details || {};
      bodyEl.append(el("div", "lf-details-heading", `${episode.code} · ${episode.title}`));
      if (own.plot) bodyEl.append(el("div", "lf-details-plot", own.plot));
      addFacts([
        ["Aired", formatDetailDate(own.releaseDate)],
        ["Rating", own.rating > 0 ? `★ ${Number(own.rating).toFixed(1)}` : ""],
        ["Length", own.runtimeMinutes > 0 ? formatRuntime(own.runtimeMinutes) : ""],
        ["Video", own.video],
        ["Audio", own.audio],
        ["Subtitles", own.subtitles],
      ].filter(([, value]) => value));
      bodyEl.append(el("div", "lf-details-heading", "About the series"));
    }

    if (d.tagline) bodyEl.append(el("div", "lf-details-tagline", d.tagline));
    addDetailLinks(bodyEl, d, isSeries);
    if (d.plot || !note) bodyEl.append(el("div", d.plot ? "lf-details-plot" : "lf-details-note", d.plot || "No description available."));
    addFacts(detailFacts(d, isSeries));

    addDetailCast(bodyEl, d.cast);
    if (note) bodyEl.append(el("div", "lf-details-note", note));
    if (d.fromTmdb) bodyEl.append(el("div", "lf-details-note lf-details-credit", "Some details and images come from TMDB."));
  }
