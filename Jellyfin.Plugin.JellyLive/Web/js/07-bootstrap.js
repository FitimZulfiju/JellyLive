  const DEDICATED_ROUTE = /^#!?\/jellylive(?:$|[/?#])/i;

  function applyBootFlags(boot) {
    state.bootMetaLoaded = true;
    if (boot.version) state.version = String(boot.version);
    state.enabled = boot.enabled !== false;
    state.replaceDefault = boot.replaceDefaultLiveTvView !== false;
    ensureDrawerEntry();
    ensureHomeMediaCard();
  }

  function ensureBootFlags() {
    if (state.bootMetaLoaded || state.bootMetaLoading) return;
    const api = getApi();
    if (!api?.getCurrentUserId?.()) return;
    state.bootMetaLoading = true;
    apiJson("JellyLive/bootstrap")
      .then((boot) => {
        if (!boot) return;
        applyBootFlags(boot);
        state.lastVisKey = "";
        syncVisibility();
      })
      .catch(() => { /* ignore until next poll/navigation */ })
      .finally(() => {
        state.bootMetaLoading = false;
      });
  }

  // On the Live TV page: this viewer, or Jellyfin's own page with a button that opens the viewer
  function showViewerOrPill() {
    const isViewerShown = !state.classicOverride
      && (state.replaceDefault || state.manualOpen || DEDICATED_ROUTE.test(window.location.hash || ""));
    document.documentElement.classList.toggle("jellylive-active", isViewerShown);
    if (isViewerShown) syncThemeFromJellyfin();
    rootEl.hidden = !isViewerShown;
    reopenPill.hidden = isViewerShown;
  }

  function leaveViewer() {
    state.manualOpen = false;
    document.documentElement.classList.remove("jellylive-active");
    if (!rootEl.hidden) {
      void stopActiveStream();
      void stopVodStream();
      closeDetailsModal();
      closeSettingsModal();
      rootEl.hidden = true;
    }
    reopenPill.hidden = true;
  }

  function syncVisibility() {
    buildUi();
    followDayAndDevice();
    const api = getApi();
    const signedIn = !!api?.getCurrentUserId?.();
    if (signedIn && !state.bootMetaLoaded) {
      ensureBootFlags();
    }
    ensureDrawerEntry();
    ensureHomeMediaCard();
    const onLiveTv = isLiveTvRoute();
    const justEntered = onLiveTv && !state.wasOnLiveTv;
    state.wasOnLiveTv = onLiveTv;

    const visKey = `${onLiveTv}|${signedIn}|${state.bootMetaLoaded}|${state.enabled}|${state.replaceDefault}|${state.classicOverride}|${state.manualOpen}`;
    if (!justEntered && state.bootstrapped && visKey === state.lastVisKey) {
      return;
    }
    state.lastVisKey = visKey;

    if (!onLiveTv || !signedIn) {
      leaveViewer();
      return;
    }
    if (justEntered || !state.bootstrapped) {
      void loadData();
    }
    if (!state.enabled) {
      leaveViewer();
      if (DEDICATED_ROUTE.test(window.location.hash || "")) {
        window.location.hash = "#/home";
      }
      return;
    }
    showViewerOrPill();
  }

  window.addEventListener("hashchange", syncVisibility);
  window.addEventListener("popstate", syncVisibility);
  window.setInterval(syncVisibility, 1000);
  syncVisibility();
})();
