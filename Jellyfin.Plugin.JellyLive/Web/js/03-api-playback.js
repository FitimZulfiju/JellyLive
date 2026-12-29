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
    await teardownSession("hls", "activeSession", rootEl?.querySelector("#lf-video"));
  }

  async function stopVodStream() {
    const vodVideo = rootEl?.querySelector("#lf-vod-video");
    if (vodVideo) {
      delete vodVideo.dataset.lfKnownDuration;
      delete vodVideo.dataset.lfUnknownDuration;
      delete vodVideo.dataset.lfSeekOffset;
      delete vodVideo.dataset.lfAacBaseUrl;
    }
    await teardownSession("vodHls", "vodSession", vodVideo);
  }

  async function startJellyfinHls({ itemId, videoEl, hlsKey, sessionKey, onStatus, autoOpenLive }) {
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
        signal: abort.signal,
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

    if (isStale()) return;

    const source = playbackInfo?.MediaSources?.[0];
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
        onStatus("");
        videoEl.play().catch(() => {});
      });
      hls.on(HlsCtor.Events.ERROR, (_ev, data) => {
        if (isStale() || !data?.fatal) return;
        const httpCode = data?.response?.code || 0;
        const hardFail = httpCode === 403 || httpCode === 404 || httpCode >= 500;
        if (data.type === HlsCtor.ErrorTypes.NETWORK_ERROR && !hardFail && networkRetries < 4) {
          networkRetries++;
          window.setTimeout(() => {
            if (!isStale()) hls.startLoad();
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

    const errorKind = diag?.errorKind ?? diag?.ErrorKind ?? "unknown-playback-error";
    const host = diag?.host ?? diag?.Host ?? "unknown";
    const status = diag?.httpStatus ?? diag?.HttpStatus ?? null;
    const format = diag?.detectedFormat ?? diag?.DetectedFormat ?? "unknown";
    const mime = diag?.contentType ?? diag?.ContentType ?? "unknown";
    const friendly = diag?.friendlyMessage ?? diag?.FriendlyMessage ?? fallbackMsg;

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
      timeout: "Stream timed out",
      network: "Could not reach stream server",
      invalid_url: "Invalid stream address",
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

  function syncVideoPlayerMode() {
    if (!rootEl) return;
    const isNative = state.playerMode !== "custom";
    for (const id of ["#lf-video", "#lf-vod-video"]) {
      const video = rootEl.querySelector(id);
      if (!video) continue;
      const box = video.closest(".lf-player-box");
      if (box) box.classList.toggle("lf-native-player", isNative);
      if (isNative) {
        video.setAttribute("controls", "");
        const st = box?.querySelector(".lf-vctl-settings");
        if (st) st.hidden = true;
        const info = box?.querySelector(".lf-vctl-info");
        if (info) info.hidden = true;
      } else {
        video.removeAttribute("controls");
      }
    }
  }

  function getJellyfinPlaybackManager() {
    const pm = window.playbackManager || window.Emby?.PlaybackManager || null;
    return pm && typeof pm.play === "function" ? pm : null;
  }

  async function tryPlayNativeJellyfin({ itemId, label, onStatus }) {
    if (state.playerMode !== "native" || !itemId) return false;
    const pm = getJellyfinPlaybackManager();
    if (pm) {
      try {
        await pm.play({ ids: [itemId] });
        if (typeof onStatus === "function") onStatus("");
        return true;
      } catch {
        // Fall through to Jellyfin route or native video element
      }
    }
    if (typeof window.Dashboard?.navigate === "function") {
      try {
        window.Dashboard.navigate(`details?id=${encodeURIComponent(itemId)}`);
        if (typeof onStatus === "function") onStatus("");
        return true;
      } catch {
        // Fall through to native <video controls>
      }
    }
    if (typeof onStatus === "function") {
      onStatus(`Using native browser player for ${label || "item"}…`);
    }
    return false;
  }

  async function playChannel(channel) {
    if (!channel) return;
    state.selectedChannelId = channel.Id;
    pushRecent(channel.Id);
    updateActiveChannelHighlight(channel.Id);
    renderNowBar(channel);
    void loadChannelEpg(channel);

    await stopActiveStream();
    setPlayerStatus(`Tuning ${channel.Name}…`);
    try {
      if (channel.__sourceId) {
        const api = getApi();
        const videoEl = rootEl.querySelector("#lf-video");
        const ctrl = clearStreamControl("hls");
        const seq = ctrl.seq;
        const abort = new AbortController();
        ctrl.abort = abort;
        const isStale = () => state.streamCtrl.hls?.seq !== seq || abort.signal.aborted;
        const stopBtn = getStopBtn("hls");
        if (stopBtn) stopBtn.hidden = false;

        const token = api?.accessToken?.() || "";
        const streamUrl = api.getUrl(
          `JellyLive/stream/${encodeURIComponent(channel.__sourceId)}/live/${encodeURIComponent(channel.Id)}`,
          { ApiKey: token }
        );
        const tsUrl = api.getUrl(
          `JellyLive/stream/${encodeURIComponent(channel.__sourceId)}/live/${encodeURIComponent(channel.Id)}`,
          { ApiKey: token, ext: "ts" }
        );
        const onDirectPlaying = () => {
          if (!isStale()) setPlayerStatus("");
        };
        videoEl.addEventListener("playing", onDirectPlaying, { signal: abort.signal });

        const destroyDirectHls = () => {
          if (state.hls) {
            try { state.hls.destroy(); } catch {}
            state.hls = null;
          }
        };
        const diagnoseAndShow = async (fallbackMsg, ext = "") => {
          if (isStale()) return;
          const playerLabel = ext === "ts" ? "mpegts.js" : (state.playerMode === "custom" ? "JellyLive OSD (hls.js)" : "HTML5 (hls.js)");
          setPlayerStatus(`${fallbackMsg} Checking why…`);
          try {
            const q = ext ? `?ext=${encodeURIComponent(ext)}` : "";
            const d = await apiJson(
              `JellyLive/stream/${encodeURIComponent(channel.__sourceId)}/live/${encodeURIComponent(channel.Id)}/diagnose${q}`,
              { silent: true, signal: abort.signal }
            );
            if (isStale()) return;
            showPlayerDiagnosticCard(channel, d, fallbackMsg, playerLabel);
            return;
          } catch { /* fall back to card with client details */ }
          if (!isStale()) showPlayerDiagnosticCard(channel, null, fallbackMsg, playerLabel);
        };

        const hlsRemuxUrl = api.getUrl(
          `JellyLive/stream/${encodeURIComponent(channel.__sourceId)}/live/${encodeURIComponent(channel.Id)}/hls/live.m3u8`,
          { ApiKey: token }
        );
        const tryNativeVideoFallback = (reason, ext = "", useRemux = false) => {
          if (videoEl.canPlayType("application/vnd.apple.mpegurl")) {
            destroyDirectHls();
            const nativeUrl = useRemux ? hlsRemuxUrl : (ext === "ts" ? tsUrl : streamUrl);
            const onNativeError = () => {
              if (isStale()) return;
              if (!useRemux) {
                setPlayerStatus(`Converting ${channel.Name} to HLS for iOS…`);
                tryNativeVideoFallback(reason, ext, true);
                return;
              }
              const code = videoEl.error?.code || 0;
              const msg = videoEl.error?.message || reason || `Native playback error (code ${code || "unknown"}).`;
              void diagnoseAndShow(msg, ext);
            };
            const onNativeReady = () => {
              if (isStale()) return;
              const p = videoEl.play();
              if (p && typeof p.catch === "function") {
                p.catch((err) => {
                  if (isStale()) return;
                  if (err?.name === "NotAllowedError") {
                    setPlayerStatus("Tap Play to start playback.");
                  } else if (err?.name !== "AbortError") {
                    if (!useRemux) {
                      setPlayerStatus(`Converting ${channel.Name} to HLS for iOS…`);
                      tryNativeVideoFallback(`Playback blocked (${err?.message || err?.name || "error"}).`, ext, true);
                      return;
                    }
                    void diagnoseAndShow(`Playback blocked (${err?.message || err?.name || "error"}).`, ext);
                  }
                });
              }
            };
            videoEl.addEventListener("error", onNativeError, { once: true, signal: abort.signal });
            videoEl.addEventListener("loadedmetadata", onNativeReady, { once: true, signal: abort.signal });
            videoEl.src = nativeUrl;
            videoEl.load();
            onNativeReady();
            return true;
          }
          void diagnoseAndShow(reason, ext);
          return false;
        };
        let mpegtsRetries = 0;
        let mpegtsReconnectTimer = null;
        const clearMpegtsTimer = () => {
          if (mpegtsReconnectTimer) {
            window.clearTimeout(mpegtsReconnectTimer);
            mpegtsReconnectTimer = null;
          }
        };
        const playWithMpegts = async (hlsReason = "", isReconnect = false) => {
          if (isStale()) return;
          clearMpegtsTimer();
          // Destroy HLS first so max-1 providers never see 2 concurrent connections
          // and audio cannot keep playing behind an error overlay.
          destroyDirectHls();
          const mpegts = await ensureMpegtsJs();
          if (isStale()) return;
          if (!mpegts) {
            const msg = hlsReason
              ? `Stream failed (${hlsReason}); bundled MPEG-TS library could not load (/JellyLive/vendor/mpegts.min.js).`
              : "Bundled playback libraries failed to load (/JellyLive/vendor/). Try refreshing the page.";
            tryNativeVideoFallback(msg);
            return;
          }
          if (!mpegts.isSupported?.()) {
            const msg = hlsReason
              ? `Stream failed (${hlsReason}) and browser MSE is unavailable for MPEG-TS fallback.`
              : "Browser does not support MPEG-TS/MSE playback.";
            tryNativeVideoFallback(msg);
            return;
          }
          if (state.mpegts) {
            try {
              state.mpegts.pause?.();
              state.mpegts.unload?.();
              state.mpegts.detachMediaElement?.();
              state.mpegts.destroy?.();
            } catch {}
            state.mpegts = null;
          }
          const player = mpegts.createPlayer(
            { type: "mpegts", isLive: true, url: tsUrl },
            {
              enableWorker: false,
              enableStashBuffer: true,
              stashInitialSize: 128 * 1024,
              lazyLoad: false,
              autoCleanupSourceBuffer: true,
              autoCleanupMaxBackwardDuration: 30,
              autoCleanupMinBackwardDuration: 15,
              fixAudioTimestampGap: true,
            }
          );
          state.mpegts = player;
          player.attachMediaElement(videoEl);
          player.load();
          let stableTimer = window.setTimeout(() => {
            if (!isStale() && !videoEl.paused && !videoEl.ended) mpegtsRetries = 0;
          }, 20000);
          const scheduleMpegtsReconnect = (reasonText) => {
            window.clearTimeout(stableTimer);
            if (isStale() || videoEl.paused) return;
            if (mpegtsRetries < 5) {
              mpegtsRetries++;
              const delayMs = 600 * mpegtsRetries;
              setPlayerStatus(`Reconnecting ${channel.Name}… (${mpegtsRetries}/5)`);
              mpegtsReconnectTimer = window.setTimeout(() => {
                if (!isStale() && !videoEl.paused) void playWithMpegts(hlsReason, true);
              }, delayMs);
              return;
            }
            void diagnoseAndShow(reasonText, "ts");
          };
          player.on(mpegts.Events.LOADING_COMPLETE, () => {
            if (isStale()) return;
            scheduleMpegtsReconnect("Stream ended unexpectedly by the provider.");
          });
          player.on(mpegts.Events.ERROR, (errType, errDetail, info) => {
            if (isStale()) return;
            window.clearTimeout(stableTimer);
            const code = Number(info?.code || 0);
            const isHardBlock = code === 401 || code === 403 || code === 404 || code === 409 || code === 429 || code === 451 || code === 456 || code === 460 || code === 461;
            const detail = `Stream failed (MPEG-TS ${errDetail || errType || "error"}).`;
            if (isHardBlock) {
              void diagnoseAndShow(detail, "ts");
              return;
            }
            scheduleMpegtsReconnect(detail);
          });
          abort.signal.addEventListener("abort", () => {
            window.clearTimeout(stableTimer);
            clearMpegtsTimer();
          }, { once: true });
          videoEl.play().catch(() => {});
          if (!isReconnect) setPlayerStatus("");
        };
        const HlsCtor = await ensureHlsJs();
        if (isStale()) return;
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
            manifestLoadingMaxRetry: 1,
            levelLoadingTimeOut: 12000,
            levelLoadingMaxRetry: 1,
            fragLoadingTimeOut: 15000,
            fragLoadingMaxRetry: 4,
            fragLoadingRetryDelay: 1000,
          });
          state.hls = hls;
          hls.on(HlsCtor.Events.MANIFEST_PARSED, () => {
            if (isStale()) return;
            setPlayerStatus("");
            videoEl.play().catch(() => {});
          });
          let networkRetries = 0;
          let mediaRetries = 0;
          let triedFallback = false;
          hls.on(HlsCtor.Events.ERROR, (_, data) => {
            if (isStale() || !data?.fatal) return;
            const httpCode = data?.response?.code || 0;
            const hlsDetail = httpCode ? `HTTP ${httpCode}` : (data.details || "HLS error");
            const noRetry = httpCode === 401 || httpCode === 403 || httpCode === 404 || httpCode === 409 || httpCode === 415 || httpCode === 429 || httpCode === 451 || httpCode === 456 || httpCode === 460 || httpCode === 461 || httpCode >= 500;
            if (data.type === HlsCtor.ErrorTypes.NETWORK_ERROR && !noRetry && networkRetries < 3) {
              networkRetries++;
              window.setTimeout(() => {
                if (!isStale()) hls.startLoad();
              }, 500 * networkRetries);
              return;
            }
            if (data.type === HlsCtor.ErrorTypes.MEDIA_ERROR && mediaRetries < 2) {
              mediaRetries++;
              hls.recoverMediaError();
              return;
            }
            const isHardBlock = httpCode === 401 || httpCode === 403 || httpCode === 409 || httpCode === 429 || httpCode === 451 || httpCode === 456 || httpCode === 460 || httpCode === 461 || httpCode === 511;
            if (!triedFallback && !isHardBlock) {
              triedFallback = true;
              setPlayerStatus(`Retrying ${channel.Name} via MPEG-TS…`);
              void playWithMpegts(hlsDetail);
            } else {
              void diagnoseAndShow(`Stream failed (${hlsDetail}).`);
            }
          });
          const onDirectResume = () => {
            if (isStale()) return;
            try {
              if (Number.isFinite(hls.liveSyncPosition) && hls.liveSyncPosition - videoEl.currentTime > 20) {
                videoEl.currentTime = hls.liveSyncPosition;
              }
              hls.startLoad();
            } catch { /* noop */ }
          };
          videoEl.addEventListener("play", onDirectResume, { signal: abort.signal });
          hls.loadSource(streamUrl);
          hls.attachMedia(videoEl);
        } else if (videoEl.canPlayType("application/vnd.apple.mpegurl")) {
          // iOS Safari / WKWebView: go straight to native HLS instead of loading mpegts.js first
          tryNativeVideoFallback("Browser does not support native HLS playback for this stream.");
        } else {
          await playWithMpegts("");
        }
        return;
      }

      if (await tryPlayNativeJellyfin({ itemId: channel.Id, label: channel.Name, onStatus: setPlayerStatus })) {
        return;
      }

      await startJellyfinHls({
        itemId: channel.Id,
        videoEl: rootEl.querySelector("#lf-video"),
        hlsKey: "hls",
        sessionKey: "activeSession",
        onStatus: setPlayerStatus,
        autoOpenLive: true,
      });
    } catch (err) {
      setPlayerStatus(`Could not start ${channel.Name}: ${err?.message || "Playback error"}`);
    }
  }

  async function loadChannelEpg(channel) {
    const reqId = ++state.epgRequestId;
    const listEl = rootEl?.querySelector("#lf-epg-list");
    if (!listEl) return;
    listEl.innerHTML = `<div class="lf-epg-row"><span class="lf-epg-time">Loading…</span><span>Fetching guide…</span></div>`;

    try {
      const api = getApi();
      const userId = api?.getCurrentUserId?.();
      let items = [];
      if (channel.__sourceId) {
        const srcMeta = state.sources.find((s) => (s.id ?? s.Id) === channel.__sourceId);
        const allowAuto = (srcMeta?.autoEpg ?? srcMeta?.AutoEpg ?? true) !== false;
        if (allowAuto) {
          const srcEpg = await apiJson(
            `JellyLive/sources/${encodeURIComponent(channel.__sourceId)}/epg/${encodeURIComponent(channel.Id)}?limit=12`
          ).catch(() => null);
          if (reqId !== state.epgRequestId) return;
          items = filterRealEpgPrograms(
            channel,
            (srcEpg?.entries || []).map((p) => ({
              Name: p.Title ?? p.title,
              Overview: p.Description ?? p.description,
              StartDate: p.StartDate ?? p.startDate,
              EndDate: p.EndDate ?? p.endDate,
            }))
          );
        }
      } else {
        const nowMs = Date.now();
        const winHours = Math.max(1, Math.min(48, Number(state.epgHours) || 6));
        const nowIso = new Date(nowMs).toISOString();
        const maxStartIso = new Date(nowMs + winHours * 3600000).toISOString();
        const limit = Math.max(12, Math.min(48, winHours * 2));
        const data = await apiJson(
          `LiveTv/Programs?ChannelIds=${encodeURIComponent(channel.Id)}&UserId=${encodeURIComponent(userId)}&MinEndDate=${encodeURIComponent(nowIso)}&MaxStartDate=${encodeURIComponent(maxStartIso)}&Limit=${limit}&SortBy=StartDate`
        );
        if (reqId !== state.epgRequestId) return;
        items = filterRealEpgPrograms(channel, data?.Items || []);
      }
      if (!items.length && state.hasFallbackEpg && channel.Name) {
        const nowMs = Date.now();
        const winHours = Math.max(1, Math.min(48, Number(state.epgHours) || 6));
        const maxMs = nowMs + winHours * 3600000;
        const fb = await apiJson(`JellyLive/epg?names=${encodeURIComponent(channel.Name)}`).catch(() => null);
        const fbList = fb?.programsByKey?.[channel.Name] || [];
        items = filterRealEpgPrograms(
          channel,
          fbList
            .map((p) => ({
              Name: p.Title ?? p.title,
              Overview: p.Overview ?? p.overview,
              StartDate: p.StartDate ?? p.startDate,
              EndDate: p.EndDate ?? p.endDate,
            }))
            .filter((p) => {
              const s = Date.parse(p.StartDate || "");
              return !Number.isFinite(s) || s <= maxMs;
            })
        );
      }
      const nowMsFilter = Date.now();
      const seenEpg = new Set();
      items = items
        .filter((p) => {
          const e = Date.parse(p.EndDate || "");
          return !Number.isFinite(e) || e > nowMsFilter;
        })
        .sort((a, b) => (Date.parse(a.StartDate || "") || 0) - (Date.parse(b.StartDate || "") || 0))
        .filter((p) => {
          const sig = `${String(p.Name || "").trim().toLowerCase()}|${Math.round((Date.parse(p.StartDate || "") || 0) / 60000)}|${Math.round((Date.parse(p.EndDate || "") || 0) / 60000)}`;
          if (seenEpg.has(sig)) return false;
          seenEpg.add(sig);
          return true;
        });
      if (!items.length) {
        listEl.innerHTML = `<div class="lf-epg-row"><span class="lf-epg-time">EPG</span><span>No upcoming program guide available for this channel.</span></div>`;
        return;
      }
      listEl.replaceChildren();
      items.forEach((p) => {
        const sMs = Date.parse(p.StartDate || "");
        const eMs = Date.parse(p.EndDate || "");
        const isNow = Number.isFinite(sMs) && Number.isFinite(eMs) && nowMsFilter >= sMs && nowMsFilter <= eMs;
        const row = document.createElement("div");
        row.className = `lf-epg-row${isNow ? " now" : ""}`;
        const time = document.createElement("div");
        time.className = "lf-epg-time";
        time.textContent = `${formatTime(p.StartDate)} – ${formatTime(p.EndDate)}`;
        const info = document.createElement("div");
        if (isNow) {
          const badge = document.createElement("span");
          badge.textContent = "NOW";
          badge.style.display = "inline-block";
          badge.style.marginRight = "6px";
          badge.style.padding = "1px 5px";
          badge.style.borderRadius = "4px";
          badge.style.fontSize = "0.65rem";
          badge.style.fontWeight = "700";
          badge.style.background = "var(--lf-accent)";
          badge.style.color = "#fff";
          badge.style.verticalAlign = "middle";
          info.append(badge);
        }
        const title = document.createElement("strong");
        title.textContent = p.Name || "Live Broadcast";
        info.append(title);
        if (p.Overview) {
          const ov = document.createElement("div");
          ov.style.color = "var(--lf-muted)";
          ov.style.fontSize = "0.75rem";
          ov.style.marginTop = "2px";
          ov.textContent = p.Overview.slice(0, 160);
          info.append(ov);
        }
        row.append(time, info);
        listEl.append(row);
      });
    } catch {
      if (reqId === state.epgRequestId) {
        listEl.innerHTML = `<div class="lf-epg-row"><span class="lf-epg-time">EPG</span><span>Guide unavailable.</span></div>`;
      }
    }
  }

