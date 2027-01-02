  function parseDurationSeconds(raw) {
    if (raw == null || raw === "") return 0;
    const s = String(raw).trim();
    if (!s) return 0;
    if (s.includes(":")) {
      const parts = s.split(":").map((p) => Number(p));
      if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
      if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
      if (parts.length === 2) return parts[0] * 60 + parts[1];
      return 0;
    }
    const n = Number(s);
    if (!Number.isFinite(n) || n <= 0) return 0;
    // Stalker/Xtream "time" values are typically minutes (e.g. "95" or "42")
    return n < 600 ? Math.round(n * 60) : Math.round(n);
  }

  function pollStreamDuration(sourceId, kind, itemId, videoEl, expectedSrc) {
    if (!sourceId || !itemId || Number(videoEl.dataset.lfKnownDuration) > 0) return;
    const delays = [1200, 3000, 6000];
    delays.forEach((ms) => {
      window.setTimeout(() => {
        if (videoEl.src !== expectedSrc && !videoEl.src.startsWith(expectedSrc)) return;
        if (Number(videoEl.dataset.lfKnownDuration) > 0) return;
        void apiJson(
          `JellyLive/stream/${encodeURIComponent(sourceId)}/${encodeURIComponent(kind)}/${encodeURIComponent(itemId)}/duration`,
          { silent: true }
        ).then((res) => {
          const d = Number(res?.duration ?? res?.Duration);
          if (Number.isFinite(d) && d > 0 && (videoEl.src === expectedSrc || videoEl.src.startsWith(expectedSrc))) {
            videoEl.dataset.lfKnownDuration = String(d);
            delete videoEl.dataset.lfUnknownDuration;
          }
        }).catch(() => {});
      }, ms);
    });
  }

  function setVodStatus(text) {
    const el = rootEl?.querySelector("#lf-vod-status");
    if (!el) return;
    el.classList.remove("is-diag");
    if (!text) {
      el.hidden = true;
      el.replaceChildren();
      return;
    }
    el.hidden = false;
    el.textContent = text;
  }

  // Plays a movie or episode of a plugin source. What the browser can't play directly is converted by the
  // server ("remux", or "hls" on iOS); when nothing works the user sees why.
  function playDirectVod({ sourceId, kind, itemId, ext, label, durationSec, onWatched, onRetry }) {
    const videoEl = rootEl?.querySelector("#lf-vod-video");
    const api = getApi();
    if (!videoEl || !api) return;
    const ctrl = clearStreamControl("vodHls");
    const abort = new AbortController();
    ctrl.abort = abort;
    const { signal } = abort;
    const itemPath = `JellyLive/stream/${encodeURIComponent(sourceId)}/${encodeURIComponent(kind)}/${encodeURIComponent(itemId)}`;
    const query = { ApiKey: api.accessToken?.() || "", ext };
    const directUrl = api.getUrl(itemPath, query);
    let mode = "direct";
    let stopMonitor = null;
    let failing = false;

    for (const key of ["lfKnownDuration", "lfUnknownDuration", "lfSeekOffset", "lfAacBaseUrl"]) delete videoEl.dataset[key];
    videoEl.dataset.lfConvertUrl = `${directUrl}&audio=aac`;
    if (durationSec > 0) videoEl.dataset.lfKnownDuration = String(durationSec);

    const load = (url, nextMode, status) => {
      mode = nextMode;
      failing = false;
      setVodStatus(status);
      videoEl.src = url;
      stopMonitor?.();
      stopMonitor = monitorPlayback(videoEl, {
        signal,
        startMs: 30000,
        stallMs: 45000,
        onStalled: (running) => void fail(running ? "The stream stopped sending video." : "The stream sent no playable video."),
        onSoundOnly: () => setVodStatus(SOUND_ONLY_MESSAGE),
      });
      playOrAskForClick(videoEl, setVodStatus);
    };

    const fail = async (reason) => {
      if (signal.aborted || failing) return;
      failing = true;
      if (mode === "direct" && videoEl.dataset.lfAacBaseUrl) mode = "remux"; // after a jump
      const hasPlayed = videoEl.currentTime > 1;
      stopMonitor?.();
      setVodStatus(`${reason} Checking why…`);
      // Close the stream first: some providers allow a single connection and would refuse the check
      videoEl.removeAttribute("src");
      videoEl.load();
      let diag = null;
      try {
        diag = await apiJson(`${itemPath}/diagnose?ext=${encodeURIComponent(ext)}`, { silent: true, signal });
      } catch { /* the card then only shows what the browser reported */ }
      if (signal.aborted) return;
      const isOnline = (diag?.errorKind ?? diag?.ErrorKind) === "ok";
      const mime = String(diag?.contentType ?? diag?.ContentType ?? "").toLowerCase();
      const isMkvOrAvi = (diag?.detectedFormat ?? diag?.DetectedFormat) === "mkv" || mime.includes("matroska") || mime.includes("x-msvideo");
      // The provider answers, so the browser can't play the file or its sound. A file that was already playing only lost its connection.
      if (isOnline && mode === "direct" && (isMkvOrAvi || !hasPlayed)) {
        const remuxUrl = videoEl.dataset.lfConvertUrl;
        videoEl.dataset.lfAacBaseUrl = remuxUrl;
        videoEl.dataset.lfSeekOffset = "0";
        if (!Number(videoEl.dataset.lfKnownDuration)) videoEl.dataset.lfUnknownDuration = "1";
        load(remuxUrl, "remux", `Converting ${label}…`);
        return;
      }
      if (isOnline && mode === "remux" && videoEl.canPlayType?.("application/vnd.apple.mpegurl")) {
        const startAt = Number(videoEl.dataset.lfSeekOffset) || 0;
        const hlsUrl = api.getUrl(`${itemPath}/hls/live.m3u8`, query);
        videoEl.dataset.lfAacBaseUrl = hlsUrl;
        load(startAt > 0 ? `${hlsUrl}&start=${startAt}` : hlsUrl, "hls", "Converting to HLS for iOS…");
        return;
      }
      showPlayerDiagnosticCard({ Name: label }, diag, reason, "Direct VOD", { targetSel: "#lf-vod-status", onRetry });
    };

    videoEl.addEventListener("playing", () => setVodStatus(""), { signal });
    videoEl.addEventListener("error", () => {
      if (videoEl.hasAttribute("src")) void fail("The browser could not play this stream.");
    }, { signal });
    trackWatched(videoEl, signal, onWatched);
    load(directUrl, "direct", `Loading ${label}…`);
    if (!(durationSec > 0)) pollStreamDuration(sourceId, kind, itemId, videoEl, directUrl);
    const stopBtn = getStopBtn("vodHls");
    if (stopBtn) stopBtn.hidden = false;
  }
