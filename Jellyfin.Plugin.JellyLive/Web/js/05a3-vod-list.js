  // The loaded titles after the filters and the order chosen in the sort menu
  function visibleVodItems() {
    const isRecentBucket = state.vodLibraryId === "__VOD_RECENT__";
    if (isRecentBucket) return state.vodItems;
    const minR = activeTitleKind() === "audio" ? 0 : Number(state.vodMinRating) || 0;
    let items = state.vodItems;
    if (minR > 0) items = items.filter((item) => getVodRating(item) >= minR);
    if (state.vodFavOnly && state.vodLibraryId !== "__VOD_FAV__") items = items.filter((item) => isVodFav(item.Id));
    return sortVodItems(items, state.vodSort);
  }

  function renderVodList() {
    const listEl = rootEl?.querySelector("#lf-vod-list");
    const countEl = rootEl?.querySelector("#lf-vod-count");
    const moreBtn = rootEl?.querySelector("#lf-vod-more");
    const allBtn = rootEl?.querySelector("#lf-vod-all");
    if (!listEl) return;
    if (countEl) {
      const n = Number(state.vodTotal || 0);
      countEl.textContent = `${n.toLocaleString()} ${activeTitleKind() === "audio" ? "station" : "title"}${n === 1 ? "" : "s"}`;
    }
    const vodScroller = listEl.closest(".lf-scroll");
    const prevVodScrollTop = vodScroller ? vodScroller.scrollTop : 0;
    listEl.replaceChildren();

    const items = visibleVodItems();
    if (!items.length) {
      const noun = activeTitleKind() === "audio" ? "stations" : "VOD titles";
      const reason = state.vodItems.length ? `No ${noun} match this filter.` : `No ${noun} found.`;
      listEl.innerHTML = `<div style="padding:1.25rem 0.625rem;color:var(--lf-muted);font-size:0.84rem;">${reason}</div>`;
      if (moreBtn) moreBtn.hidden = true;
      if (allBtn) allBtn.hidden = true;
      return;
    }

    const isBucket = isUnifiedBucket();
    const topClearBtn = rootEl?.querySelector("#lf-vod-clear-all-btn");
    const frag = document.createDocumentFragment();
    if (isBucket) {
      for (const group of bucketGroups(items)) {
        frag.append(createGroupHeader(group), ...group.items.map(createVodCard));
      }
      if (topClearBtn) syncClearAllButton(topClearBtn, items.length);
    } else {
      if (topClearBtn) { topClearBtn.hidden = true; topClearBtn.style.display = "none"; }
      frag.append(...items.map(createVodCard));
    }
    listEl.append(frag);
    if (isBucket) void loadNativePlayed(items);
    if (vodScroller && prevVodScrollTop > 0) vodScroller.scrollTop = prevVodScrollTop;

    const hasMore = !isBucket && state.vodItems.length < state.vodTotal;
    if (moreBtn) {
      moreBtn.hidden = !hasMore;
      const remaining = Math.max(0, state.vodTotal - state.vodItems.length);
      moreBtn.textContent = `Show more (${remaining.toLocaleString()} remaining)`;
    }
    if (allBtn) {
      allBtn.hidden = !hasMore;
      if (!allBtn.disabled) {
        allBtn.textContent = `Show all (${state.vodTotal.toLocaleString()})`;
      }
    }
  }

  // Favorites and Recent are shown in groups, each with its own clear button
  function bucketGroups(items) {
    const isFavBucket = state.vodLibraryId === "__VOD_FAV__";
    const kindOf = (i) => {
      if (i.__isLiveChannel) return "live";
      if (i.Type === "Series") return "series";
      return ["Audio", "MusicAlbum", "AudioBook"].includes(String(i.Type || "")) ? "music" : "movie";
    };
    return [
      { kind: "live", label: "Live TV", icon: ICONS.tv },
      { kind: "movie", label: "Movies", icon: ICONS.film },
      { kind: "series", label: "Series", icon: ICONS.series },
      { kind: "music", label: items.some(isStation) ? "Radio & Music" : "Music", icon: AUDIO_ICO.music },
    ].map((group) => ({
      ...group,
      items: items.filter((i) => kindOf(i) === group.kind),
      clear: () => {
        if (group.kind !== "live") {
          if (isFavBucket) clearVodFavsByKind(group.kind);
          else clearVodRecentsByKind(group.kind);
          return;
        }
        if (isFavBucket) clearLiveFavs();
        else clearRecents();
        void loadVodItems(true);
      },
    })).filter((group) => group.items.length);
  }

  function createGroupHeader({ icon, label, items, clear }) {
    const hdr = document.createElement("div");
    hdr.className = "lf-vod-group-hdr";
    hdr.innerHTML = `<span style="flex:1;max-width:3rem;height:1px;background:var(--lf-border);"></span><span style="display:inline-flex;align-items:center;gap:0.375rem;white-space:nowrap;">${icon || ""}<span>${escHtml(label)}</span><span class="lf-pill-count">${items.length.toLocaleString()}</span></span><span style="flex:1;max-width:3rem;height:1px;background:var(--lf-border);"></span>`;
    const clrBtn = document.createElement("button");
    clrBtn.type = "button";
    clrBtn.className = "lf-btn lf-vod-group-clear-btn";
    clrBtn.innerHTML = `${ICONS.trash || ""}<span>Clear group</span>`;
    const tip = `Clear all ${label} ${state.vodLibraryId === "__VOD_FAV__" ? "Favorites" : "Recent"}`;
    clrBtn.title = tip;
    clrBtn.setAttribute("aria-label", tip);
    clrBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      clear();
    });
    hdr.append(clrBtn);
    return hdr;
  }

  function syncClearAllButton(btn, total) {
    const isFavBucket = state.vodLibraryId === "__VOD_FAV__";
    const label = rootEl?.querySelector("#lf-vod-clear-all-label");
    btn.hidden = total === 0;
    btn.style.display = total === 0 ? "none" : "inline-flex";
    const allTip = `Clear all ${isFavBucket ? "Favorites" : "Recent"} (${total.toLocaleString()})`;
    btn.title = allTip;
    btn.setAttribute("aria-label", allTip);
    const topSvg = btn.querySelector("svg");
    if (topSvg) topSvg.style.cssText = "width:0.8rem;height:0.8rem;display:block;flex-shrink:0;";
    if (label) {
      label.style.cssText = "display:inline-flex;align-items:center;line-height:1;";
      label.textContent = `Clear all (${total.toLocaleString()})`;
    }
    btn.onclick = () => {
      if (isFavBucket) {
        clearLiveFavs();
        clearVodFavs();
      } else {
        clearRecents();
        clearVodRecents();
      }
      void loadVodItems(true);
    };
  }

  function createVodCard(item) {
    const isBucket = isUnifiedBucket();
    const card = document.createElement("button");
    card.type = "button";
    card.className = `lf-vod-card${item.__isLiveChannel || isStation(item) ? " lf-vod-card-live" : ""}${state.selectedVodId === item.Id ? " active" : ""}`;
    card.dataset.vodId = item.Id;
    if (isStation(item)) card.dataset.station = stationKey(item);
    card.append(createVodPoster(item));

    const title = document.createElement("div");
    title.className = "lf-vod-title";
    title.textContent = item.Name || "Untitled";
    const ratingNum = getVodRating(item);
    if (ratingNum > 0) {
      const badge = document.createElement("span");
      badge.className = isBucket ? "lf-vod-rating lf-vod-rating-inline" : "lf-vod-rating";
      badge.innerHTML = `${ICONS.starFilled}<span>${ratingNum.toFixed(1)}</span>`;
      badge.setAttribute("aria-label", `Rating ${ratingNum.toFixed(1)}`);
      if (isBucket) {
        title.style.cssText = "display:flex;align-items:center;gap:0.375rem;min-width:0;";
        const titleText = document.createElement("span");
        titleText.style.cssText = "overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;";
        titleText.textContent = item.Name || "Untitled";
        title.replaceChildren(titleText, badge);
      } else {
        card.append(badge);
      }
    }

    const sub = document.createElement("div");
    sub.className = "lf-vod-sub";
    if (isStation(item)) sub.textContent = stationLine(item);
    else sub.textContent = item.__isLiveChannel ? (item.ProductionYear || "Live TV") : extractVodReleaseText(item);

    const actWrap = document.createElement("div");
    actWrap.className = "lf-ch-actions";
    actWrap.append(createCardFavButton(item));
    if (state.vodLibraryId === "__VOD_RECENT__") actWrap.append(createCardRemoveButton(item, card));
    addCardWatched(card, item, actWrap);

    const footer = document.createElement("div");
    footer.className = "lf-vod-footer";
    footer.append(sub, actWrap);
    const meta = document.createElement("div");
    meta.className = "lf-vod-meta";
    meta.append(title, footer);
    card.append(meta);
    card.addEventListener("click", () => {
      if (item.__isLiveChannel) {
        switchTab(TAB_LIVE);
        void playChannel(item.__channel);
      } else {
        void selectVodItem(item);
      }
    });
    return card;
  }

  function createVodPoster(item) {
    const createEmpty = (text) => {
      const empty = document.createElement("span");
      empty.className = "lf-vod-poster-empty";
      empty.textContent = text;
      return empty;
    };
    const img = document.createElement("img");
    img.className = "lf-vod-poster";
    img.loading = "lazy";
    img.alt = "";
    if (item.__posterUrl) {
      img.src = item.__posterUrl;
      if (isStation(item)) img.addEventListener("error", () => img.replaceWith(createEmpty(item.Name)), { once: true });
      return img;
    }
    const api = getApi();
    const imageUrl = (id, tag) => api.getUrl(`Items/${id}/Images/Primary`, tag ? { maxWidth: 260, tag } : { maxWidth: 260 });
    if (item.ImageTags?.Primary && api) {
      img.src = imageUrl(item.Id, item.ImageTags.Primary);
      return img;
    }
    // Music without a cover of its own: the album, then the artist
    const candidates = !api ? [] : [
      item.AlbumPrimaryImageTag && item.AlbumId ? imageUrl(item.AlbumId, item.AlbumPrimaryImageTag) : "",
      item.AlbumArtists?.[0]?.Id ? imageUrl(item.AlbumArtists[0].Id) : "",
      item.ArtistItems?.[0]?.Id ? imageUrl(item.ArtistItems[0].Id) : "",
    ].filter((u, i, a) => Boolean(u) && a.indexOf(u) === i);
    if (!candidates.length) {
      return createEmpty(item.Name || (item.__isLiveChannel ? "Live TV" : item.Type === "Series" ? "Series" : "VOD"));
    }
    img.src = candidates.shift();
    img.addEventListener("error", () => {
      if (candidates.length) img.src = candidates.shift();
      else img.replaceWith(createEmpty(item.Name || "Audio"));
    });
    return img;
  }

  function createCardFavButton(item) {
    const ch = item.__channel;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "lf-fav-btn";
    const show = (isFav) => {
      btn.classList.toggle("is-fav", isFav);
      btn.innerHTML = isFav ? ICONS.starFilled : ICONS.star;
      btn.title = isFav ? "Remove from Favorites" : "Add to Favorites";
      btn.setAttribute("aria-label", btn.title);
    };
    show(ch ? Boolean(ch.UserData?.IsFavorite || ch.IsFavorite) : isVodFav(item.Id));
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const nowFav = ch ? toggleLiveFav(ch.__sourceId || state.activeSourceId, ch.Id) : toggleVodFav(item);
      if (ch) {
        ch.IsFavorite = nowFav;
        ch.UserData = { ...(ch.UserData || {}), IsFavorite: nowFav };
        renderCategories();
        renderChannels();
      }
      show(nowFav);
      if (state.vodLibraryId === "__VOD_FAV__") void loadVodItems(true);
      if (ch) renderVodToolbar();
    });
    return btn;
  }

  function createCardRemoveButton(item, card) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "lf-rm-btn lf-rm-trash-btn";
    btn.title = "Remove from Recently Watched";
    btn.setAttribute("aria-label", `Remove ${item.Name || (item.__channel ? "channel" : "item")} from Recently Watched`);
    btn.innerHTML = ICONS.trash || "×";
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (item.__channel) {
        removeRecent(item.__channel.Id);
        void loadVodItems(true);
      } else {
        removeVodRecent(item.Id, card);
      }
    });
    return btn;
  }

  function updateActiveVodHighlight(vodId) {
    const listEl = rootEl?.querySelector("#lf-vod-list");
    if (!listEl) return;
    for (const card of listEl.querySelectorAll(".lf-vod-card")) {
      card.classList.toggle("active", card.dataset.vodId === vodId);
    }
  }
