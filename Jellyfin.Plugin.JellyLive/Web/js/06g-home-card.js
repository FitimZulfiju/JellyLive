  function isHomeRoute() {
    const hash = (window.location.hash || "").toLowerCase();
    return !hash || hash === "#" || hash === "#/" || /^#!?\/home(?:$|[/?#]|\.html)/.test(hash);
  }

  function removeHomeFallback() {
    document.getElementById("lf-home-section")?.remove();
    document.getElementById("lf-home-card")?.remove();
  }

  function ensureHomeMediaCard() {
    if (!state.bootMetaLoaded || !state.enabled || !isHomeRoute()) {
      removeHomeFallback();
      return;
    }

    const myMediaContainer = document.querySelector(
      ".section0 .itemsContainer, .verticalSection.MyMedia .itemsContainer, [data-type='userview'] .itemsContainer"
    );

    if (myMediaContainer) {
      // If Jellyfin already renders a native Live TV card in My Media, remove any injected fallback and bail out
      const hasNativeLiveTv = Boolean(
        myMediaContainer.querySelector('[data-type="livetv"], [data-collectiontype="livetv"], a[href*="#/livetv"]')
      );
      if (hasNativeLiveTv) {
        removeHomeFallback();
        return;
      }
      // Clean up the zero-library top banner if My Media appeared after initial load
      document.getElementById("lf-home-section")?.remove();
      if (myMediaContainer.querySelector("#lf-home-card")) return;
      document.getElementById("lf-home-card")?.remove();
    } else {
      // Wait for Jellyfin to finish rendering Home sections before showing a zero-library fallback
      const homeContainerCheck = document.querySelector(".homeSectionsContainer, #indexPage .padded-top-page, #indexPage");
      if (!homeContainerCheck) return;
      const hasOtherSections = Boolean(
        homeContainerCheck.querySelector(".verticalSection:not(#lf-home-section), .itemsContainer")
      );
      if (hasOtherSections) {
        removeHomeFallback();
        return;
      }
      // Still no sections at all: only show fallback if direct sources exist or Jellyfin truly has zero libraries
      const existingCard = document.getElementById("lf-home-card");
      if (existingCard && document.getElementById("lf-home-section")) return;
      if (!state.sources.length && !state.channels.length) return;
    }

    const card = document.createElement("div");
    card.id = "lf-home-card";
    card.className = "card overflowBackdropCard card-hoverable card-withuserdata lf-home-card";
    card.setAttribute("role", "button");
    card.tabIndex = 0;
    card.innerHTML = `
      <div class="cardBox cardBox-bottompadded">
        <div class="cardScalable">
          <div class="cardPadder cardPadder-overflowBackdrop lazy-hidden-children"></div>
          <a href="#/jellylive" class="cardImageContainer coveredImage cardContent itemAction lf-home-card-art" aria-label="JellyLive">
            <img src="/JellyLive/logo.png" alt="JellyLive" class="lf-home-card-logo" />
          </a>
        </div>
        <div class="cardFooter visualCardBox-cardFooter">
          <div class="cardText cardTextCentered cardText-first">
            <a href="#/jellylive" class="itemAction textActionButton">JellyLive</a>
          </div>
        </div>
      </div>
    `;
    const go = (ev) => {
      ev.preventDefault();
      window.location.hash = "#/jellylive";
    };
    card.addEventListener("click", go);
    card.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") go(ev);
    });

    if (myMediaContainer) {
      myMediaContainer.append(card);
      return;
    }

    // Fallback for fresh zero-library Jellyfin servers where no My Media section exists yet
    const homeContainer = document.querySelector(".homeSectionsContainer, #indexPage .padded-top-page, #indexPage");
    if (!homeContainer) return;
    let section = document.getElementById("lf-home-section");
    if (!section) {
      section = document.createElement("div");
      section.id = "lf-home-section";
      section.className = "verticalSection";
      section.style.padding = "1.5em 2.5%";
      section.innerHTML = `<h2 class="sectionTitle sectionTitle-cards" style="margin:0 0 0.75em 0;">JellyLive</h2><div class="itemsContainer scrollSlider" style="display:flex;gap:0.75rem;"></div>`;
      homeContainer.prepend(section);
    }
    const inner = section.querySelector(".itemsContainer");
    if (inner) {
      card.style.width = "260px";
      card.style.flex = "0 0 auto";
      inner.append(card);
    }
  }
