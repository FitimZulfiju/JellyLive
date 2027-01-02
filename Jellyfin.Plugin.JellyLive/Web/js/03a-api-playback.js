  function escHtml(text) {
    return String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  }

  function formatTime(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }

  function programProgress(prog) {
    if (!prog?.StartDate || !prog?.EndDate) return 0;
    const start = Date.parse(prog.StartDate);
    const end = Date.parse(prog.EndDate);
    const now = Date.now();
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
    return Math.max(0, Math.min(100, Math.round(((now - start) / (end - start)) * 100)));
  }

  function resolveCategory(ch) {
    const num = String(ch.ChannelNumber || ch.Number || "").trim();
    if (num && state.byNumber[num]) return state.byNumber[num];
    const norm = normalizeName(ch.Name);
    if (norm && state.byName[norm]) return state.byName[norm];
    if (Array.isArray(ch.Tags) && ch.Tags.length > 0) return ch.Tags[0];
    return "Uncategorized";
  }

  function beginGlobalRequest() {
    state.inflightCount = (state.inflightCount || 0) + 1;
    if (state.inflightTimer) return;
    state.inflightTimer = window.setTimeout(() => {
      state.inflightTimer = null;
      if (state.inflightCount > 0) {
        const label = state.inflightCount > 1 ? `Loading (${state.inflightCount})…` : "Loading…";
        setActivity("net", label, `${state.inflightCount} request(s) in progress…`);
      }
    }, 120);
  }

  function endGlobalRequest() {
    state.inflightCount = Math.max(0, (state.inflightCount || 0) - 1);
    if (state.inflightCount > 0) {
      if (state.activities.has("net")) {
        const label = state.inflightCount > 1 ? `Loading (${state.inflightCount})…` : "Loading…";
        setActivity("net", label, `${state.inflightCount} request(s) in progress…`);
      }
      return;
    }
    if (state.inflightTimer) {
      window.clearTimeout(state.inflightTimer);
      state.inflightTimer = null;
    }
    if (state.activities.has("net")) {
      clearActivity("net");
    }
  }

  async function apiJson(path, opts = {}) {
    const api = getApi();
    if (!api) throw new Error("Jellyfin ApiClient not ready");
    const { silent, ...fetchOpts } = opts;
    const url = api.getUrl(path);
    const token = api.accessToken?.() || "";
    const headers = {
      ...(fetchOpts.headers || {}),
      Authorization: `MediaBrowser Token="${token}"`,
    };
    if (!silent) beginGlobalRequest();
    try {
      const res = await fetch(url, { ...fetchOpts, headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (res.status === 204) return null;
      return res.json();
    } finally {
      if (!silent) endGlobalRequest();
    }
  }

  let mpegtsScriptPromise = null;
  async function ensureMpegtsJs() {
    if (window.mpegts) return window.mpegts;
    if (!mpegtsScriptPromise) {
      mpegtsScriptPromise = new Promise((resolve) => {
        const s = document.createElement("script");
        const api = getApi();
        s.src = api?.getUrl ? api.getUrl("JellyLive/vendor/mpegts.min.js") : "/JellyLive/vendor/mpegts.min.js";
        s.onload = () => {
          if (window.mpegts) resolve(window.mpegts);
          else { mpegtsScriptPromise = null; resolve(null); }
        };
        s.onerror = () => {
          mpegtsScriptPromise = null;
          resolve(null);
        };
        document.head.appendChild(s);
      });
    }
    return mpegtsScriptPromise;
  }

  async function ensureHlsJs() {
    if (window.Hls) return window.Hls;
    if (!hlsScriptPromise) {
      hlsScriptPromise = new Promise((resolve) => {
        const s = document.createElement("script");
        const api = getApi();
        s.src = api?.getUrl ? api.getUrl("JellyLive/vendor/hls.min.js") : "/JellyLive/vendor/hls.min.js";
        s.onload = () => {
          if (window.Hls) resolve(window.Hls);
          else { hlsScriptPromise = null; resolve(null); }
        };
        s.onerror = () => {
          hlsScriptPromise = null;
          resolve(null);
        };
        document.head.appendChild(s);
      });
    }
    return hlsScriptPromise;
  }

  function updateLiveDot() {
    const dot = rootEl?.querySelector(".lf-live-dot");
    if (!dot) return;
    const liveVid = rootEl?.querySelector("#lf-video");
    const vodVid = rootEl?.querySelector("#lf-vod-video");
    const livePlaying = !!(liveVid && !liveVid.paused && !liveVid.ended && liveVid.readyState >= 2);
    const vodPlaying = !!(vodVid && !vodVid.paused && !vodVid.ended && vodVid.readyState >= 2);
    dot.classList.toggle("is-live", livePlaying);
    dot.classList.toggle("is-vod", !livePlaying && vodPlaying);
    dot.title = livePlaying
      ? `Live: ${state.selectedChannel?.Name || "Playing"}`
      : vodPlaying
        ? `VOD: ${state.selectedVodItem?.Name || "Playing"}`
        : "Idle";
  }

  function getStopBtn(hlsKey) {
    return rootEl?.querySelector(hlsKey === "vodHls" ? "#lf-vod-btn-stop" : "#lf-btn-stop");
  }

  function clearStreamControl(hlsKey) {
    const prev = state.streamCtrl[hlsKey];
    if (prev) {
      if (prev.timer) window.clearTimeout(prev.timer);
      try { prev.abort?.abort(); } catch { /* noop */ }
      prev.aborted = true;
    }
    const nextSeq = (prev?.seq || 0) + 1;
    state.streamCtrl[hlsKey] = { seq: nextSeq, abort: null, timer: null, aborted: false };
    const stopBtn = getStopBtn(hlsKey);
    if (stopBtn) stopBtn.hidden = true;
    return state.streamCtrl[hlsKey];
  }

  async function teardownSession(hlsKey, sessionKey, videoEl) {
    clearStreamControl(hlsKey);
    const mtKey = hlsKey === "vodHls" ? "vodMpegts" : "mpegts";
    if (state[mtKey]) {
      try {
        state[mtKey].pause?.();
        state[mtKey].unload?.();
        state[mtKey].detachMediaElement?.();
        state[mtKey].destroy?.();
      } catch { /* noop */ }
      state[mtKey] = null;
    }
    if (state[hlsKey]) {
      try { state[hlsKey].destroy(); } catch { /* noop */ }
      state[hlsKey] = null;
    }
    if (videoEl) {
      try {
        videoEl.pause();
        videoEl.removeAttribute("src");
        videoEl.load();
      } catch { /* noop */ }
    }
    const sess = state[sessionKey];
    state[sessionKey] = null;
    updateLiveDot();
    if (!sess) return;
    try {
      if (sess.playSessionId) {
        await apiJson(
          `Videos/ActiveEncodings?deviceId=${encodeURIComponent(sess.deviceId)}&playSessionId=${encodeURIComponent(sess.playSessionId)}`,
          { method: "DELETE" }
        );
      }
      if (sess.liveStreamId) {
        await apiJson(`LiveStreams/Close?liveStreamId=${encodeURIComponent(sess.liveStreamId)}`, {
          method: "POST",
        });
      }
    } catch {
      /* best-effort cleanup */
    }
  }

  async function stopActiveStream() {
    stopAudioPlayer();
    await teardownSession("hls", "activeSession", rootEl?.querySelector("#lf-video"));
  }

  async function stopVodStream() {
    stopAudioPlayer();
    const vodVideo = rootEl?.querySelector("#lf-vod-video");
    if (vodVideo) {
      delete vodVideo.dataset.lfKnownDuration;
      delete vodVideo.dataset.lfUnknownDuration;
      delete vodVideo.dataset.lfSeekOffset;
      delete vodVideo.dataset.lfAacBaseUrl;
      delete vodVideo.dataset.lfConvertUrl;
    }
    await teardownSession("vodHls", "vodSession", vodVideo);
  }

  // Watches a player so a stream that never starts, or stops moving, is reported instead of leaving a
  // black picture. Returns a function that ends the watch; it also ends with the signal.
  function monitorPlayback(videoEl, { signal, startMs, stallMs, onStalled, onSoundOnly }) {
    let lastTime = videoEl.currentTime;
    let lastTick = Date.now();
    let idleSince = lastTick;
    let started = false;
    let movingTicks = 0;
    const timer = window.setInterval(() => {
      const now = Date.now();
      const hasData = videoEl.readyState >= 2;
      const moved = hasData && videoEl.currentTime !== lastTime;
      // Paused by the user, waiting for a click to start, or the browser was asleep: not a stalled stream
      if (moved || videoEl.ended || (videoEl.paused && hasData) || now - lastTick > 10000) idleSince = now;
      lastTime = videoEl.currentTime;
      lastTick = now;
      if (moved && !videoEl.paused) {
        started = true;
        movingTicks++;
        if (movingTicks === 4 && !videoEl.videoWidth && typeof onSoundOnly === "function") onSoundOnly();
      }
      if (now - idleSince >= (started ? stallMs : startMs)) {
        stop();
        onStalled(started);
      }
    }, 1000);
    const stop = () => window.clearInterval(timer);
    signal.addEventListener("abort", stop, { once: true });
    return stop;
  }

  function playOrAskForClick(videoEl, onStatus) {
    videoEl.play()?.catch?.((err) => {
      if (err?.name === "NotAllowedError") onStatus("Press Play to start playback.");
    });
  }

  // Channels whose picture this browser couldn't decode: the server converts it from the start the next time
  const PICTURE_CONVERTED = new Set();
  const SOUND_ONLY_MESSAGE = "Playing sound only: there is no picture, or this browser can't show its video format (for example HEVC).";

  async function startJellyfinHls({ itemId, videoEl, hlsKey, sessionKey, onStatus, autoOpenLive, onWatched }) {
    const api = getApi();
    const userId = api?.getCurrentUserId?.();
    const deviceId = api?.deviceId?.() || `jellylive-${Date.now()}`;
    if (!api || !userId) {
      onStatus("Sign in to Jellyfin to watch.");
      return;
    }

    const ctrl = clearStreamControl(hlsKey);
    const seq = ctrl.seq;
    const abort = new AbortController();
    ctrl.abort = abort;
    const isStale = () => state.streamCtrl[hlsKey]?.seq !== seq || abort.signal.aborted;

    const stopBtn = getStopBtn(hlsKey);
    if (stopBtn) stopBtn.hidden = false;

    const clearWatchdog = () => {
      if (ctrl.timer) {
        window.clearTimeout(ctrl.timer);
        ctrl.timer = null;
      }
    };

    // 18-second startup watchdog so dead/hung streams never spin forever
    ctrl.timer = window.setTimeout(() => {
      if (isStale()) return;
      void teardownSession(hlsKey, sessionKey, videoEl).then(() => {
        onStatus("Stream timed out (channel offline or unavailable). Pick another title or try again.");
      });
    }, 18000);

    const onMediaReady = () => {
      clearWatchdog();
      if (!isStale()) onStatus("");
    };
    videoEl.addEventListener("playing", onMediaReady, { once: true });
    videoEl.addEventListener("loadeddata", onMediaReady, { once: true });

    let playbackInfo;
    try {
      playbackInfo = await apiJson(`Items/${itemId}/PlaybackInfo?UserId=${encodeURIComponent(userId)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          UserId: userId,
          AutoOpenLiveStream: !!autoOpenLive,
          DeviceProfile: {
            Name: "JellyLive Web",
            MaxStreamingBitrate: 30000000,
            TranscodingProfiles: [
              {
                Container: "ts",
                Type: "Video",
                VideoCodec: "h264",
                AudioCodec: "aac",
                Protocol: "hls",
                Context: "Streaming",
                MaxAudioChannels: "2",
                MinSegments: 1,
                BreakOnNonKeyFrames: true,
              },
            ],
            DirectPlayProfiles: [],
          },
        }),
      });
    } catch (err) {
      clearWatchdog();
      if (isStale() || err?.name === "AbortError") return;
      if (stopBtn) stopBtn.hidden = true;
      onStatus(`Could not start stream (${err?.message || "request failed"}).`);
      return;
    }

    const source = playbackInfo?.MediaSources?.[0];
    if (isStale()) {
      // Another title was picked while Jellyfin was opening this one: close it so it does not keep running
      if (source?.LiveStreamId) {
        apiJson(`LiveStreams/Close?liveStreamId=${encodeURIComponent(source.LiveStreamId)}`, { method: "POST", silent: true }).catch(() => {});
      }
      return;
    }

    if (!source) {
      clearWatchdog();
      if (stopBtn) stopBtn.hidden = true;
      onStatus("No playable stream returned by Jellyfin.");
      return;
    }

    const playSessionId = playbackInfo.PlaySessionId || "";
    state[sessionKey] = {
      liveStreamId: source.LiveStreamId || null,
      playSessionId,
      deviceId,
    };

    const token = api.accessToken?.() || "";
    const streamUrl = source.TranscodingUrl
      ? api.getUrl(source.TranscodingUrl.replace(/^\//, ""))
      : api.getUrl(
          `Videos/${itemId}/master.m3u8?MediaSourceId=${encodeURIComponent(source.Id)}&PlaySessionId=${encodeURIComponent(playSessionId)}&DeviceId=${encodeURIComponent(deviceId)}&VideoCodec=h264&AudioCodec=aac&MaxAudioChannels=2&TranscodingMaxAudioChannels=2&SegmentContainer=ts&BreakOnNonKeyFrames=true&api_key=${encodeURIComponent(token)}`
        );

    const HlsCtor = await ensureHlsJs();
    if (isStale()) return;
    if (onWatched) trackWatched(videoEl, abort.signal, onWatched);

    if (HlsCtor && HlsCtor.isSupported()) {
      const hls = new HlsCtor({
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 20,
        maxBufferLength: 30,
        maxMaxBufferLength: 60,
        liveSyncDurationCount: 3,
        liveMaxLatencyDurationCount: 10,
        startFragPrefetch: true,
        manifestLoadingTimeOut: 12000,
        manifestLoadingMaxRetry: 3,
        levelLoadingTimeOut: 12000,
        levelLoadingMaxRetry: 3,
        fragLoadingTimeOut: 15000,
        fragLoadingMaxRetry: 4,
        fragLoadingRetryDelay: 1000,
      });
      state[hlsKey] = hls;
      let networkRetries = 0;
      let mediaRetries = 0;

      hls.on(HlsCtor.Events.MANIFEST_PARSED, () => {
        if (isStale()) return;
        // The status stays until the first picture arrives (onMediaReady)
        playOrAskForClick(videoEl, onStatus);
      });
      hls.on(HlsCtor.Events.ERROR, (_ev, data) => {
        if (isStale() || !data?.fatal) return;
        const httpCode = data?.response?.code || 0;
        const hardFail = httpCode === 403 || httpCode === 404 || httpCode >= 500;
        if (data.type === HlsCtor.ErrorTypes.NETWORK_ERROR && !hardFail && networkRetries < 4) {
          networkRetries++;
          window.setTimeout(() => {
            if (isStale()) return;
            if (isHlsManifestError(HlsCtor, data)) hls.loadSource(streamUrl);
            else hls.startLoad();
          }, 500 * networkRetries);
        } else if (data.type === HlsCtor.ErrorTypes.MEDIA_ERROR && mediaRetries < 3) {
          mediaRetries++;
          hls.recoverMediaError();
        } else {
          const detail = httpCode ? `HTTP ${httpCode}` : (data.details || "stream unavailable");
          void teardownSession(hlsKey, sessionKey, videoEl).then(() => {
            onStatus(`Stream failed (${detail}). Pick another title or click to retry.`);
          });
        }
      });
      // Resume live edge cleanly after pause if the browser fell past evicted segments
      const onLiveResume = () => {
        if (isStale() || !autoOpenLive) return;
        try {
          if (Number.isFinite(hls.liveSyncPosition) && hls.liveSyncPosition - videoEl.currentTime > 20) {
            videoEl.currentTime = hls.liveSyncPosition;
          }
          hls.startLoad();
        } catch { /* noop */ }
      };
      videoEl.addEventListener("play", onLiveResume, { signal: abort.signal });
      hls.loadSource(streamUrl);
      hls.attachMedia(videoEl);
    } else if (videoEl.canPlayType("application/vnd.apple.mpegurl")) {
      videoEl.src = streamUrl;
      videoEl.addEventListener("loadedmetadata", () => {
        if (isStale()) return;
        onStatus("");
        videoEl.play().catch(() => {});
      }, { once: true });
    } else {
      clearWatchdog();
      if (stopBtn) stopBtn.hidden = true;
      onStatus("Browser does not support HLS playback.");
    }
  }

  // startLoad() doesn't load a playlist again that never arrived, only loadSource() does
  const FORMAT_NAMES = [
    [/ec-3/i, "Dolby Digital Plus (E-AC-3)"], [/ac-3/i, "Dolby Digital (AC-3)"], [/^dts/i, "DTS"],
    [/^(hvc|hev)1/i, "HEVC (H.265)"], [/^av01/i, "AV1"],
  ];

  // The browser names the format it refused, for example: The type provided ('audio/mp4;codecs=ec-3') is unsupported.
  function unsupportedFormat(message) {
    const m = /(audio|video)\/[\w-]+;\s*codecs="?([^"')\s]+)/i.exec(message || "");
    if (!m) return null;
    const isSound = m[1].toLowerCase() === "audio";
    const name = FORMAT_NAMES.find(([re]) => re.test(m[2]))?.[1] || m[2];
    return { isSound, text: `The ${isSound ? "sound" : "picture"} of this channel is ${name}. This browser can't play that format.` };
  }

  function isHlsManifestError(HlsCtor, data) {
    return data?.details === HlsCtor.ErrorDetails.MANIFEST_LOAD_ERROR
      || data?.details === HlsCtor.ErrorDetails.MANIFEST_LOAD_TIMEOUT
      || data?.details === HlsCtor.ErrorDetails.MANIFEST_PARSING_ERROR;
  }

  function setPlayerStatus(text) {
    const el = rootEl?.querySelector("#lf-player-status");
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

  function showPlayerDiagnosticCard(channel, diag, fallbackMsg, playerLabel = "Direct", opts = {}) {
    const el = rootEl?.querySelector(opts.targetSel || "#lf-player-status");
    if (!el) return;
    el.classList.add("is-diag");
    el.hidden = false;

    const serverKind = diag?.errorKind ?? diag?.ErrorKind ?? "unknown-playback-error";
    // The server only knows that the channel is online. The browser knows which format it refused.
    const isFormat = !!opts.formatText && (!diag || serverKind === "ok");
    const errorKind = isFormat ? "unsupported_format" : serverKind;
    const host = diag?.host ?? diag?.Host ?? "unknown";
    const status = diag?.httpStatus ?? diag?.HttpStatus ?? null;
    const format = diag?.detectedFormat ?? diag?.DetectedFormat ?? "unknown";
    const mime = diag?.contentType ?? diag?.ContentType ?? "unknown";
    const friendly = isFormat ? opts.formatText : diag?.friendlyMessage ?? diag?.FriendlyMessage ?? fallbackMsg;

    const rows = [
      ["Diagnostic code", String(errorKind)],
      ["Player", String(playerLabel)],
      ["Host", String(host)],
      ["HTTP status", status ? String(status) : "n/a"],
      ["Format", String(format)],
      ["MIME type", mime ? String(mime) : "unknown"],
      ["Error details", String(fallbackMsg || "unknown")],
    ];
    const copyText = JSON.stringify({
      schemaVersion: 1,
      app: "JellyLive",
      appVersion: state.version || "unknown",
      channel: channel?.Name || "Unknown",
      code: String(errorKind),
      player: String(playerLabel),
      host: String(host),
      httpStatus: status ? Number(status) : null,
      format: String(format),
      mimeType: mime ? String(mime) : "unknown",
      errorDetails: String(fallbackMsg || "unknown"),
      userAgent: navigator.userAgent || "",
    }, null, 2);

    const headlines = {
      auth: "Access refused by provider",
      not_found: "Channel is offline",
      rate_limit: "Too many active connections",
      server_error: "Provider server error",
      html_block: "Provider blocked this request",
      refused: "Provider rejected this stream",
      no_data: "Provider sends no video",
      timeout: "Stream timed out",
      network: "Could not reach stream server",
      invalid_url: "Invalid stream address",
      unsupported_format: "Format not supported by this browser",
    };
    const headline = headlines[errorKind] || "Unable to play this channel";

    const card = document.createElement("div");
    card.className = "lf-diag-card";

    const badge = document.createElement("div");
    badge.className = "lf-diag-badge";
    badge.textContent = "⚠ The player reported a playback error";

    const title = document.createElement("h3");
    title.className = "lf-diag-title";
    title.textContent = headline;

    const msg = document.createElement("div");
    msg.className = "lf-diag-msg";
    msg.textContent = friendly;

    const fmt = document.createElement("div");
    fmt.className = "lf-diag-fmt";
    fmt.textContent = [format !== "unknown" ? format : "", status ? `HTTP ${status}` : "", host !== "unknown" ? host : ""].filter(Boolean).join(" · ");

    const actions = document.createElement("div");
    actions.className = "lf-diag-actions";
    const retryBtn = document.createElement("button");
    retryBtn.type = "button";
    retryBtn.className = "lf-diag-retry";
    retryBtn.innerHTML = `${ICONS.refresh}<div><div class="lf-diag-retry-title">Retry</div><div class="lf-diag-retry-sub">Try tuning this channel again</div></div>`;
    retryBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (typeof opts.onRetry === "function") opts.onRetry();
      else void playChannel(channel);
    });
    actions.append(retryBtn);

    const metaRow = document.createElement("div");
    metaRow.className = "lf-diag-meta-row";
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "lf-diag-link-btn";
    copyBtn.innerHTML = `${svgIcon('<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>')}<span>Copy diagnostics</span>`;
    const copiedEl = document.createElement("span");
    copiedEl.className = "lf-diag-copied";
    copiedEl.hidden = true;
    copiedEl.textContent = "Diagnostics copied";
    copyBtn.addEventListener("click", async (ev) => {
      ev.stopPropagation();
      try {
        await navigator.clipboard.writeText(copyText);
        copiedEl.hidden = false;
        window.setTimeout(() => { copiedEl.hidden = true; }, 2200);
      } catch { /* noop */ }
    });

    const sep = document.createElement("span");
    sep.className = "lf-diag-sep";
    sep.setAttribute("aria-hidden", "true");

    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "lf-diag-link-btn";
    toggleBtn.setAttribute("aria-expanded", "false");
    toggleBtn.innerHTML = `<span class="lf-diag-chev">›</span><span>Technical details</span>`;

    const grid = document.createElement("div");
    grid.className = "lf-diag-grid";
    grid.hidden = true;
    for (const [k, v] of rows) {
      const kEl = document.createElement("div");
      kEl.className = "lf-diag-k";
      kEl.textContent = k;
      const vEl = document.createElement("div");
      vEl.className = "lf-diag-v";
      vEl.textContent = v;
      grid.append(kEl, vEl);
    }
    toggleBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      grid.hidden = !grid.hidden;
      toggleBtn.setAttribute("aria-expanded", grid.hidden ? "false" : "true");
    });

    metaRow.append(copyBtn, copiedEl, sep, toggleBtn);
    card.append(badge, title, msg);
    if (fmt.textContent) card.append(fmt);
    card.append(actions, metaRow, grid);
    el.replaceChildren(card);
  }
