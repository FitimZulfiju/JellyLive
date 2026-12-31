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
        const activeSrc = (state.sources || []).find((s) => (s.id ?? s.Id) === channel.__sourceId);
        const srcType = String(activeSrc?.type ?? activeSrc?.Type ?? "").toLowerCase();
        if (srcType === "custom" || (typeof isAudioChannel === "function" && isAudioChannel(channel))) {
          const liveStageBox = rootEl?.querySelector("#lf-live-stage .lf-player-box") || rootEl?.querySelector("#lf-live-stage");
          if (liveStageBox && typeof openAudioPlayer === "function") {
            const radioQueue = (state.channels || []).filter((c) => c.__sourceId === channel.__sourceId).map((c) => ({
              ...c,
              __audioUrl: api.getUrl(
                `JellyLive/stream/${encodeURIComponent(c.__sourceId)}/live/${encodeURIComponent(c.Id)}`,
                { ApiKey: token }
              ),
              __categoryName: c.__categoryName || c.CategoryName || "Radio",
            }));
            const currentRadio = radioQueue.find((c) => String(c.Id) === String(channel.Id)) || {
              ...channel,
              __audioUrl: streamUrl,
              __categoryName: channel.__categoryName || channel.CategoryName || "Radio",
            };
            await openAudioPlayer({
              item: currentRadio,
              queue: radioQueue.length ? radioQueue : [currentRadio],
              containerEl: liveStageBox,
              isLive: true,
              onStatus: setPlayerStatus,
            });
            return;
          }
        }
        const tsUrl = api.getUrl(
          `JellyLive/stream/${encodeURIComponent(channel.__sourceId)}/live/${encodeURIComponent(channel.Id)}`,
          { ApiKey: token, ext: "ts" }
        );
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
        const diagnoseAndShow = async (fallbackMsg, ext = "") => {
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
            // A picture or sound format the browser can't decode stays that way, so don't try again
            if (isHardBlock || (!started && errType === mpegts.ErrorTypes.MEDIA_ERROR)) {
              void diagnoseAndShow(detail, "ts");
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
            const noRetry = httpCode === 401 || httpCode === 403 || httpCode === 404 || httpCode === 409 || httpCode === 415 || httpCode === 429 || httpCode === 451 || httpCode === 456 || httpCode === 460 || httpCode === 461 || httpCode >= 500;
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
            if (data.type === HlsCtor.ErrorTypes.MEDIA_ERROR && mediaRetries < 2) {
              mediaRetries++;
              hls.recoverMediaError();
              return;
            }
            const isHardBlock = httpCode === 401 || httpCode === 403 || httpCode === 409 || httpCode === 429 || httpCode === 451 || httpCode === 456 || httpCode === 460 || httpCode === 461 || httpCode === 511;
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
            if (running || triedFallback) void diagnoseAndShow(stallText(running));
            else tryMpegts("no video received");
          });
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
          const title = String(p.Name || "").trim().toLowerCase();
          const sMs = Date.parse(p.StartDate || "") || 0;
          const eMs = Date.parse(p.EndDate || "") || 0;
          const sig = `${title}|${Math.round(sMs / 60000)}|${Math.round(eMs / 60000)}`;
          if (seenEpg.has(sig)) return false;
          if (title && sMs > 0 && eMs > sMs) {
            for (const prev of seenEpg) {
              if (typeof prev === "object" && prev.title === title && sMs < prev.eMs && eMs > prev.sMs) {
                return false;
              }
            }
            seenEpg.add({ title, sMs, eMs });
          }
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

