  // Answers of a provider that won't change by trying again
  const REFUSED_CODES = new Set([401, 403, 409, 429, 451, 456, 460, 461]);

  function sourceStreamPath(channel) {
    return `JellyLive/stream/${encodeURIComponent(channel.__sourceId)}/live/${encodeURIComponent(channel.Id)}`;
  }

  function toStationTrack(station) {
    const api = getApi();
    return { ...station, __audioUrl: api.getUrl(sourceStreamPath(station), { ApiKey: api.accessToken?.() || "" }) };
  }

  async function playRadio(channel) {
    const isCustom = isCustomSource(sourceById(channel.__sourceId));
    const toTrack = (c) => toStationTrack(toStation(c));
    // Previous and next stay with the stations of a TV source
    const queue = (state.channels || []).filter((c) => c.__sourceId === channel.__sourceId && (isCustom || isAudioChannel(c))).map(toTrack);
    const station = queue.find((c) => String(c.Id) === String(channel.Id)) || toTrack(channel);
    await openAudioPlayer({
      item: station,
      queue: queue.length ? queue : [station],
      containerEl: rootEl.querySelector("#lf-live-stage .lf-player-box") || rootEl.querySelector("#lf-live-stage"),
      isLive: true,
      onStatus: setPlayerStatus,
    });
  }

  // Plays a live channel of a source. What the browser can't play goes to the next way: hls.js, then mpegts.js, then converted
  // by the server (sound only, and the picture as well if needed), then a card that says why. iPhones use their own player.
  async function playSourceChannel(channel) {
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
    const streamPath = sourceStreamPath(channel);
    const streamUrl = api.getUrl(streamPath, { ApiKey: token });
    if (isCustomSource(sourceById(channel.__sourceId)) || isAudioChannel(channel)) {
      await playRadio(channel);
      return;
    }
    const tsUrl = api.getUrl(streamPath, { ApiKey: token, ext: "ts" });
    const onDirectPlaying = () => {
      if (isStale()) return;
      started = true;
      setPlayerStatus("");
    };
    videoEl.addEventListener("playing", onDirectPlaying, { signal: abort.signal });

    const destroyDirectHls = () => {
      if (state.hls) {
        try { state.hls.destroy(); } catch {}
        state.hls = null;
      }
    };
    let mpegtsRetries = 0;
    let mpegtsReconnectTimer = null;
    const clearMpegtsTimer = () => {
      if (mpegtsReconnectTimer) {
        window.clearTimeout(mpegtsReconnectTimer);
        mpegtsReconnectTimer = null;
      }
    };
    const destroyMpegts = () => {
      if (!state.mpegts) return;
      try {
        state.mpegts.pause?.();
        state.mpegts.unload?.();
        state.mpegts.detachMediaElement?.();
        state.mpegts.destroy?.();
      } catch { /* noop */ }
      state.mpegts = null;
    };
    let stopMonitor = null;
    let started = false;
    // Reports a stream that never starts or freezes; every new attempt restarts the watch
    const watchStream = (onStalled, startMs = 15000) => {
      stopMonitor?.();
      stopMonitor = monitorPlayback(videoEl, {
        signal: abort.signal,
        startMs,
        stallMs: 25000,
        onStalled,
        onSoundOnly: () => setPlayerStatus(SOUND_ONLY_MESSAGE),
      });
    };
    const stallText = (running) => (running ? "The stream stopped sending video." : "The stream sent no playable video.");
    // ffmpeg on the server holds a connection to the provider until it is told to stop
    let isConverting = false;
    const stopConversion = async () => {
      if (!isConverting) return;
      isConverting = false;
      try {
        await apiJson(`${streamPath}/hls`, { method: "DELETE", silent: true });
      } catch { /* the server ends unused conversions by itself */ }
    };
    abort.signal.addEventListener("abort", () => void stopConversion(), { once: true });
    const diagnoseAndShow = async (fallbackMsg, ext = "", formatText = "") => {
      if (isStale()) return;
      // Close the stream first: some providers allow a single connection and would refuse the check
      stopMonitor?.();
      clearMpegtsTimer();
      destroyDirectHls();
      destroyMpegts();
      videoEl.removeAttribute("src");
      videoEl.load();
      const playerLabel = ext === "ts" ? "mpegts.js" : (state.playerMode === "custom" ? "JellyLive OSD (hls.js)" : "HTML5 (hls.js)");
      setPlayerStatus(`${fallbackMsg} Checking why…`);
      await stopConversion();
      try {
        const q = ext ? `?ext=${encodeURIComponent(ext)}` : "";
        const d = await apiJson(`${streamPath}/diagnose${q}`, { silent: true, signal: abort.signal });
        if (isStale()) return;
        showPlayerDiagnosticCard(channel, d, fallbackMsg, playerLabel, { formatText });
        return;
      } catch { /* fall back to card with client details */ }
      if (!isStale()) showPlayerDiagnosticCard(channel, null, fallbackMsg, playerLabel, { formatText });
    };

    const hlsRemuxUrl = api.getUrl(`${streamPath}/hls/live.m3u8`, { ApiKey: token });
    const tryNativeVideoFallback = (reason, ext = "", useRemux = false) => {
      if (videoEl.canPlayType("application/vnd.apple.mpegurl")) {
        destroyDirectHls();
        if (useRemux) isConverting = true;
        // The converted stream needs time to produce its first pieces
        watchStream((running) => onNativeError(null, stallText(running)), useRemux ? 30000 : 15000);
        const nativeUrl = useRemux ? hlsRemuxUrl : (ext === "ts" ? tsUrl : streamUrl);
        let failed = false;
        const onNativeError = (_ev, stalledText = "") => {
          if (isStale() || failed) return;
          failed = true;
          if (!useRemux) {
            setPlayerStatus(`Converting ${channel.Name} to HLS for iOS…`);
            tryNativeVideoFallback(reason, ext, true);
            return;
          }
          const code = videoEl.error?.code || 0;
          const msg = stalledText || videoEl.error?.message || reason || `Native playback error (code ${code || "unknown"}).`;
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
                onNativeError(null, `Playback blocked (${err?.message || err?.name || "error"}).`);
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
    const channelKey = `${channel.__sourceId}|${channel.Id}`;
    const isPictureBroken = () => videoEl.error?.code === MediaError.MEDIA_ERR_DECODE;
    // Most browsers can't play Dolby sound, and some can't decode the picture of an interlaced channel. The server first
    // converts only the sound and copies the picture. If the browser can't decode that, it converts the picture as well.
    const playConverted = async (reason, { formatText = "", convertPicture = PICTURE_CONVERTED.has(channelKey), attempt = 0 } = {}) => {
      stopMonitor?.();
      clearMpegtsTimer();
      destroyMpegts();
      destroyDirectHls();
      setPlayerStatus(convertPicture ? `Converting ${channel.Name}…` : `Converting the sound of ${channel.Name}…`);
      const Ctor = await ensureHlsJs();
      if (isStale()) return;
      if (!Ctor?.isSupported()) {
        tryNativeVideoFallback(formatText || reason, "ts", true);
        return;
      }
      const hls = new Ctor({ manifestLoadingTimeOut: 30000, manifestLoadingMaxRetry: 0, backBufferLength: 20 });
      state.hls = hls;
      isConverting = true;
      const events = new AbortController();
      let hasPlayed = false;
      let startedAt = 0;
      const onFailed = (detail, isPicture = false) => {
        if (isStale() || state.hls !== hls) return;
        events.abort();
        stopMonitor?.();
        destroyDirectHls();
        const isStable = startedAt > 0 && Date.now() - startedAt > 30000;
        // A single bad moment in a channel that plays well is no reason to convert its picture
        if (isPicture && !convertPicture && !isStable) {
          PICTURE_CONVERTED.add(channelKey);
          void playConverted(reason, { formatText, convertPicture: true });
          return;
        }
        const tries = isStable ? 0 : attempt;
        if (hasPlayed && tries < 5) {
          setPlayerStatus(`Reconnecting ${channel.Name}… (${tries + 1}/5)`);
          window.setTimeout(() => {
            if (!isStale()) void playConverted(reason, { formatText, convertPicture, attempt: tries + 1 });
          }, 600 * (tries + 1));
          return;
        }
        void diagnoseAndShow(`${reason} Converting failed (${detail}).`, "ts", formatText && `${formatText} The server couldn't convert it either.`);
      };
      videoEl.addEventListener("playing", () => {
        hasPlayed = true;
        startedAt ||= Date.now();
      }, { signal: events.signal });
      // hls.js tries for several seconds to go on after a picture the browser can't decode
      videoEl.addEventListener("error", () => {
        if (isPictureBroken()) onFailed(videoEl.error.message || "picture can't be decoded", true);
      }, { signal: events.signal });
      abort.signal.addEventListener("abort", () => events.abort(), { once: true });
      hls.on(Ctor.Events.MANIFEST_PARSED, () => {
        if (!isStale()) playOrAskForClick(videoEl, setPlayerStatus);
      });
      hls.on(Ctor.Events.ERROR, (_, data) => {
        if (!data?.fatal) return;
        onFailed(data.response?.code ? `HTTP ${data.response.code}` : data.details || "HLS error", data.type === Ctor.ErrorTypes.MEDIA_ERROR);
      });
      watchStream((running) => onFailed(stallText(running), !running), 30000);
      hls.loadSource(convertPicture ? `${hlsRemuxUrl}&video=h264` : hlsRemuxUrl);
      hls.attachMedia(videoEl);
    };
    const playWithMpegts = async (hlsReason = "") => {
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
      destroyMpegts();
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
      let isFinished = false;
      const scheduleMpegtsReconnect = (reasonText) => {
        window.clearTimeout(stableTimer);
        // The library can report the same end twice, as an error and as a completed download
        if (isFinished || isStale() || state.mpegts !== player) return;
        isFinished = true;
        // Once it has played, paused means the user paused it. Before that it only means it never started.
        if (started && videoEl.paused) return;
        const maxRetries = started ? 5 : 1;
        if (mpegtsRetries < maxRetries) {
          mpegtsRetries++;
          const delayMs = 600 * mpegtsRetries;
          setPlayerStatus(`Reconnecting ${channel.Name}… (${mpegtsRetries}/${maxRetries})`);
          clearMpegtsTimer();
          mpegtsReconnectTimer = window.setTimeout(() => {
            if (!isStale()) void playWithMpegts(hlsReason);
          }, delayMs);
          return;
        }
        void diagnoseAndShow(reasonText, "ts");
      };
      let hasMedia = false;
      player.on(mpegts.Events.MEDIA_INFO, () => { hasMedia = true; });
      player.on(mpegts.Events.LOADING_COMPLETE, () => {
        if (isStale()) return;
        scheduleMpegtsReconnect("Stream ended unexpectedly by the provider.");
      });
      player.on(mpegts.Events.ERROR, (errType, errDetail, info) => {
        if (isStale()) return;
        window.clearTimeout(stableTimer);
        const code = Number(info?.code || 0);
        const isHardBlock = REFUSED_CODES.has(code) || code === 404;
        const detail = `Stream failed (MPEG-TS ${errDetail || errType || "error"}).`;
        if (isHardBlock) {
          void diagnoseAndShow(detail, "ts");
          return;
        }
        // A format the browser can't decode stays that way, so let the server convert it instead of trying again
        const format = unsupportedFormat(info?.msg);
        const isBroken = isPictureBroken() && (!started || mpegtsRetries > 0);
        if (format || isBroken || (!started && errType === mpegts.ErrorTypes.MEDIA_ERROR)) {
          if (isBroken || (format && !format.isSound)) PICTURE_CONVERTED.add(channelKey);
          void playConverted(detail, { formatText: format?.text });
          return;
        }
        scheduleMpegtsReconnect(detail);
      });
      abort.signal.addEventListener("abort", () => {
        window.clearTimeout(stableTimer);
        clearMpegtsTimer();
      }, { once: true });
      watchStream((running) => {
        if (running) scheduleMpegtsReconnect(stallText(true));
        else if (hasMedia) void playConverted(stallText(false));
        else void diagnoseAndShow(stallText(false), "ts");
      });
      playOrAskForClick(videoEl, setPlayerStatus);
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
        if (!isStale()) playOrAskForClick(videoEl, setPlayerStatus);
      });
      let networkRetries = 0;
      let mediaRetries = 0;
      let triedFallback = false;
      const tryMpegts = (reason) => {
        triedFallback = true;
        setPlayerStatus(`Retrying ${channel.Name} via MPEG-TS…`);
        void playWithMpegts(reason);
      };
      hls.on(HlsCtor.Events.ERROR, (_, data) => {
        if (isStale() || !data?.fatal) return;
        const httpCode = data?.response?.code || 0;
        const hlsDetail = httpCode ? `HTTP ${httpCode}` : (data.details || "HLS error");
        const noRetry = REFUSED_CODES.has(httpCode) || httpCode === 404 || httpCode === 415 || httpCode >= 500;
        const isManifest = isHlsManifestError(HlsCtor, data);
        if (data.type === HlsCtor.ErrorTypes.NETWORK_ERROR && !noRetry && networkRetries < (isManifest ? 1 : 3)) {
          networkRetries++;
          window.setTimeout(() => {
            if (isStale() || state.hls !== hls) return;
            if (isManifest) hls.loadSource(streamUrl);
            else hls.startLoad();
          }, 500 * networkRetries);
          return;
        }
        const isUnknownFormat = [
          HlsCtor.ErrorDetails.MANIFEST_INCOMPATIBLE_CODECS_ERROR,
          HlsCtor.ErrorDetails.BUFFER_INCOMPATIBLE_CODECS_ERROR,
          HlsCtor.ErrorDetails.BUFFER_ADD_CODEC_ERROR,
        ].includes(data.details);
        if (data.type === HlsCtor.ErrorTypes.MEDIA_ERROR && !isUnknownFormat && mediaRetries < 2) {
          mediaRetries++;
          hls.recoverMediaError();
          return;
        }
        // The stream arrives, but the browser can't decode it. mpegts.js would fail the same way.
        if (data.type === HlsCtor.ErrorTypes.MEDIA_ERROR && !triedFallback) {
          triedFallback = true;
          if (isPictureBroken()) PICTURE_CONVERTED.add(channelKey);
          void playConverted(`Stream failed (${hlsDetail}).`);
          return;
        }
        const isHardBlock = REFUSED_CODES.has(httpCode) || httpCode === 511;
        if (!triedFallback && !isHardBlock) {
          tryMpegts(hlsDetail);
        } else {
          void diagnoseAndShow(`Stream failed (${hlsDetail}).`);
        }
      });
      const onDirectResume = () => {
        if (isStale() || state.hls !== hls) return;
        try {
          if (Number.isFinite(hls.liveSyncPosition) && hls.liveSyncPosition - videoEl.currentTime > 20) {
            videoEl.currentTime = hls.liveSyncPosition;
          }
          hls.startLoad();
        } catch { /* noop */ }
      };
      videoEl.addEventListener("play", onDirectResume, { signal: abort.signal });
      watchStream((running) => {
        if (triedFallback) void diagnoseAndShow(stallText(running));
        else tryMpegts(running ? "video stopped" : "no video received");
      });
      hls.loadSource(streamUrl);
      hls.attachMedia(videoEl);
    } else if (videoEl.canPlayType("application/vnd.apple.mpegurl")) {
      // iOS Safari / WKWebView: go straight to native HLS instead of loading mpegts.js first
      tryNativeVideoFallback("Browser does not support native HLS playback for this stream.");
    } else {
      await playWithMpegts("");
    }
  }
