  /* ── Internal Audio / Music / Radio Player (matches Android AudioPlayerStage + AudioVisualizer) ── */
  const VIZ_STYLES = [
    { id: "waves", label: "Aurora Waves" },
    { id: "bars", label: "Equalizer Bars" },
    { id: "rings", label: "Pulse Rings" },
    { id: "particles", label: "Floating Particles" },
    { id: "none", label: "None" },
  ];

  const audioState = {
    el: null,
    overlay: null,
    canvas: null,
    rafId: 0,
    phase: 0.18,
    lastTs: 0,
    vizStyle: (() => {
      try {
        const s = localStorage.getItem("jellylive:audio-viz-style");
        return VIZ_STYLES.some((v) => v.id === s) ? s : "waves";
      } catch {
        return "waves";
      }
    })(),
    isFullscreen: false,
    queue: [],
    index: 0,
    isLive: false,
    shuffle: false,
    repeat: "off", // "off" | "all" | "one"
    onStatus: null,
    icyTimer: 0,
    icySeq: 0,
    station: null, // how the current station is played, see playStation
    stationWays: new Map(), // the way that worked last, per station and per source
    lastConverted: "",
    stationEndedAt: 0,
    stationEnding: null,
    isStationDropped: false,
  };

  const AUDIO_ICO = {
    music: svgIcon('<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>'),
    play: svgIcon('<polygon fill="currentColor" points="6 4 20 12 6 20 6 4"/>'),
    pause: svgIcon('<rect fill="currentColor" x="6" y="4" width="4" height="16"/><rect fill="currentColor" x="14" y="4" width="4" height="16"/>'),
    prev: svgIcon('<polygon fill="currentColor" points="19 20 9 12 19 4 19 20"/><line x1="5" y1="19" x2="5" y2="5"/>'),
    next: svgIcon('<polygon fill="currentColor" points="5 4 15 12 5 20 5 4"/><line x1="19" y1="5" x2="19" y2="19"/>'),
    shuffle: svgIcon('<polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/>'),
    repeat: svgIcon('<polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>'),
    repeatOne: svgIcon('<polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/><text x="12" y="14.5" text-anchor="middle" font-size="7" font-weight="700" fill="currentColor" stroke="none">1</text>'),
    vol: svgIcon('<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>'),
    mute: svgIcon('<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>'),
    viz: svgIcon('<path d="M3 12h2l2-7 4 14 3-9 2 4h5"/>'),
    expand: svgIcon('<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>'),
    shrink: svgIcon('<polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/>'),
    heart: svgIcon('<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>'),
    heartFilled: svgIcon('<path fill="currentColor" d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>'),
    close: svgIcon('<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>'),
  };

  function isAudioItem(item) {
    if (!item) return false;
    const t = String(item.Type || item.type || "").toLowerCase();
    return t === "audio" || t === "audiobook" || t === "musicalbum";
  }

  function isAudioChannel(ch) {
    if (!ch) return false;
    if (String(ch.ChannelType || "").toLowerCase() === "radio") return true;
    const cat = String(ch.__category || "").toLowerCase();
    const name = String(ch.Name || "").toLowerCase();
    return /\bradio\b/.test(cat) || /\bradio\b/.test(name);
  }

  function formatAudioTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return "0:00";
    const s = Math.floor(sec);
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${String(r).padStart(2, "0")}`;
  }

  function getAccentRgb() {
    try {
      const raw = getComputedStyle(rootEl || document.documentElement).getPropertyValue("--lf-accent").trim() || "#00a4dc";
      if (raw.startsWith("#") && raw.length === 7) {
        return [parseInt(raw.slice(1, 3), 16), parseInt(raw.slice(3, 5), 16), parseInt(raw.slice(5, 7), 16)];
      }
      const m = raw.match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
      if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
    } catch { /* noop */ }
    return [0, 164, 220];
  }

  function drawAudioVisualizer(ts) {
    const ov = audioState.overlay;
    const canvas = audioState.canvas;
    if (!ov || ov.hidden || !canvas || audioState.vizStyle === "none") {
      if (canvas) {
        const ctx0 = canvas.getContext("2d");
        ctx0?.clearRect(0, 0, canvas.width, canvas.height);
      }
      audioState.rafId = 0;
      return;
    }

    const playing = Boolean(audioState.el && !audioState.el.paused);
    if (!audioState.lastTs) audioState.lastTs = ts;
    const dt = Math.min(0.1, (ts - audioState.lastTs) / 1000);
    audioState.lastTs = ts;
    if (playing) audioState.phase = (audioState.phase + dt / 6.0) % 1.0;

    const w = ov.clientWidth || 1;
    const h = ov.clientHeight || 1;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);

    const [r, g, b] = getAccentRgb();
    const twoPi = Math.PI * 2;
    const p = audioState.phase;

    if (audioState.vizStyle === "bars") {
      const barCount = 24;
      const gap = w * 0.012;
      const barW = Math.max(2, (w - gap * (barCount + 1)) / barCount);
      for (let i = 0; i < barCount; i++) {
        const seed = i * 0.73;
        const v = Math.max(0.12, Math.min(1, 0.45 + 0.35 * Math.sin(p * twoPi * 2 + seed) + 0.2 * Math.cos(p * twoPi * 3 + seed * 1.9)));
        const barH = h * (playing ? 0.14 + 0.56 * v : 0.16 + 0.14 * v);
        const x = gap + i * (barW + gap);
        ctx.fillStyle = `rgba(${r},${g},${b},${playing ? 0.16 + 0.12 * v : 0.1})`;
        ctx.beginPath();
        ctx.roundRect(x, h - barH, barW, barH, barW / 2);
        ctx.fill();
      }
    } else if (audioState.vizStyle === "waves") {
      for (let layer = 0; layer < 3; layer++) {
        const baseY = h * (0.58 + layer * 0.12);
        const amp = h * (0.14 - layer * 0.025) * (playing ? 1 : 0.45);
        const freq = 1.6 + layer * 0.55;
        const offset = p * twoPi * (layer + 1) + layer * 1.7;
        ctx.fillStyle = `rgba(${r},${g},${b},${0.09 + layer * 0.045})`;
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let s = 0; s <= 40; s++) {
          const t = s / 40;
          ctx.lineTo(w * t, baseY + Math.sin(t * twoPi * freq + offset) * amp);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fill();
      }
    } else if (audioState.vizStyle === "rings") {
      const cx = w * 0.5;
      const cy = h * 0.5;
      const maxR = Math.hypot(w, h) * 0.48;
      for (let i = 0; i < 4; i++) {
        const t = (p + i * 0.25) % 1;
        const rad = Math.max(12, t * maxR);
        ctx.strokeStyle = `rgba(${r},${g},${b},${(1 - t) * (playing ? 0.28 : 0.12)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, twoPi);
        ctx.stroke();
      }
    } else if (audioState.vizStyle === "particles") {
      for (let i = 0; i < 20; i++) {
        const sx = ((i * 73) % 100) / 100;
        const sy = ((i * 41) % 100) / 100;
        const x = w * sx + Math.sin(p * twoPi + i) * 14;
        const y = h * ((sy - p * 0.35 + 1) % 1);
        const rad = 2 + (i % 4) * 1.4;
        ctx.fillStyle = `rgba(${r},${g},${b},${playing ? 0.24 : 0.12})`;
        ctx.beginPath();
        ctx.arc(x, y, rad, 0, twoPi);
        ctx.fill();
      }
    }

    audioState.rafId = playing ? requestAnimationFrame(drawAudioVisualizer) : 0;
  }

  function kickAudioViz() {
    if (audioState.rafId) cancelAnimationFrame(audioState.rafId);
    audioState.lastTs = 0;
    audioState.rafId = requestAnimationFrame(drawAudioVisualizer);
  }

  function ensureAudioElement() {
    if (audioState.el) return audioState.el;
    const el = document.createElement("audio");
    el.id = "lf-audio-el";
    el.preload = "auto";
    el.volume = playersVolume;
    el.style.display = "none";
    document.body.append(el);

    el.addEventListener("play", () => { syncAudioUi(); kickAudioViz(); });
    el.addEventListener("pause", () => { syncAudioUi(); kickAudioViz(); });
    el.addEventListener("timeupdate", () => {
      const ov = audioState.overlay;
      if (!ov || audioState.isLive) return;
      const seek = ov.querySelector(".lf-audio-seek");
      const curEl = ov.querySelector(".lf-audio-cur");
      const durEl = ov.querySelector(".lf-audio-dur");
      if (seek && Number.isFinite(el.duration) && el.duration > 0) {
        seek.value = String((el.currentTime / el.duration) * 100);
      }
      if (curEl) curEl.textContent = formatAudioTime(el.currentTime);
      if (durEl && Number.isFinite(el.duration) && el.duration > 0) {
        durEl.textContent = formatAudioTime(el.duration);
      }
    });
    el.addEventListener("ended", () => {
      if (audioState.isLive) return;
      if (audioState.repeat === "one") {
        el.currentTime = 0;
        void el.play().catch(() => {});
        return;
      }
      if (audioState.shuffle && audioState.queue.length > 1) {
        let nextIdx = audioState.index;
        while (nextIdx === audioState.index) nextIdx = Math.floor(Math.random() * audioState.queue.length);
        playAudioAtIndex(nextIdx);
        return;
      }
      if (audioState.index + 1 < audioState.queue.length) playAudioAtIndex(audioState.index + 1);
      else if (audioState.repeat === "all" && audioState.queue.length > 0) playAudioAtIndex(0);
    });
    el.addEventListener("error", () => {
      if (audioState.station || !el.getAttribute("src")) return; // playStation has its own
      if (typeof audioState.onStatus === "function") audioState.onStatus("Audio playback failed.");
    });

    audioState.el = el;
    return el;
  }

  function buildAudioOverlay(containerEl) {
    let ov = containerEl.querySelector(".lf-audio-stage");
    if (!ov) {
      ov = document.createElement("div");
      ov.className = "lf-audio-stage";
      ov.hidden = true;
      ov.innerHTML = `
        <canvas class="lf-audio-viz-canvas"></canvas>
        <div class="lf-audio-inner">
          <div class="lf-audio-topbar">
            <span class="lf-audio-topbar-left">${AUDIO_ICO.music}<span class="lf-audio-mode-lbl">Audio Player</span></span>
            <div class="lf-audio-topbar-actions">
              <button type="button" class="lf-audio-btn is-ghost lf-audio-viz-btn" title="Visualizer style" aria-label="Visualizer style">${AUDIO_ICO.viz}</button>
              <button type="button" class="lf-audio-btn is-ghost lf-audio-fs-btn" title="Fullscreen" aria-label="Fullscreen">${AUDIO_ICO.expand}</button>
              <button type="button" class="lf-audio-btn is-ghost lf-audio-close" title="Close audio player" aria-label="Close audio player">${AUDIO_ICO.close}</button>
              <div class="lf-audio-viz-menu" hidden>${VIZ_STYLES.map((s) => `<button type="button" class="lf-audio-viz-opt" data-viz="${s.id}">${s.label}</button>`).join("")}</div>
            </div>
          </div>
          <div class="lf-audio-hero">
            <div class="lf-audio-art-wrap">
              <img class="lf-audio-art" alt="" hidden />
              <div class="lf-audio-art-fallback">${AUDIO_ICO.music}</div>
            </div>
            <div class="lf-audio-meta">
              <div class="lf-audio-title-row">
                <div class="lf-audio-title"></div>
                <button type="button" class="lf-audio-btn is-ghost lf-audio-fav" title="Favorite" aria-label="Favorite">${AUDIO_ICO.heart}</button>
              </div>
              <div class="lf-audio-sub"></div>
              <div class="lf-audio-live-info" hidden></div>
              <div class="lf-audio-desc" hidden></div>
              <div class="lf-audio-chips"></div>
            </div>
          </div>
          <div class="lf-audio-bottom">
            <div class="lf-audio-seek-wrap">
              <input type="range" class="lf-audio-seek" min="0" max="100" step="0.1" value="0" aria-label="Seek" />
              <div class="lf-audio-times"><span class="lf-audio-cur">0:00</span><span class="lf-audio-dur">0:00</span></div>
            </div>
            <div class="lf-audio-controls-row">
              <div class="lf-audio-controls">
                <button type="button" class="lf-audio-btn is-ghost lf-audio-shuffle" title="Shuffle" aria-label="Shuffle">${AUDIO_ICO.shuffle}</button>
                <button type="button" class="lf-audio-btn lf-audio-prev" title="Previous" aria-label="Previous">${AUDIO_ICO.prev}</button>
                <button type="button" class="lf-audio-btn is-primary lf-audio-toggle" title="Play / Pause" aria-label="Play or Pause">${AUDIO_ICO.play}</button>
                <button type="button" class="lf-audio-btn lf-audio-next" title="Next" aria-label="Next">${AUDIO_ICO.next}</button>
                <button type="button" class="lf-audio-btn is-ghost lf-audio-repeat" title="Repeat" aria-label="Repeat">${AUDIO_ICO.repeat}</button>
              </div>
              <div class="lf-audio-vol-row">
                <button type="button" class="lf-audio-btn is-ghost lf-audio-mute" title="Mute / Unmute" aria-label="Mute or Unmute">${AUDIO_ICO.vol}</button>
                <input type="range" class="lf-audio-vol" min="0" max="1" step="0.02" value="1" aria-label="Volume" />
              </div>
            </div>
          </div>
        </div>
      `;
      containerEl.append(ov);

      const artImgEl = ov.querySelector(".lf-audio-art");
      const artFbEl = ov.querySelector(".lf-audio-art-fallback");
      artImgEl.addEventListener("error", () => {
        const urls = artImgEl.__lfArtUrls || [];
        const nextIdx = (artImgEl.__lfArtIdx || 0) + 1;
        if (nextIdx < urls.length) {
          artImgEl.__lfArtIdx = nextIdx;
          artImgEl.src = urls[nextIdx];
        } else {
          artImgEl.hidden = true;
          artFbEl.hidden = false;
        }
      });

      const vizMenu = ov.querySelector(".lf-audio-viz-menu");
      ov.querySelector(".lf-audio-viz-btn").addEventListener("click", (ev) => {
        ev.stopPropagation();
        vizMenu.hidden = !vizMenu.hidden;
      });
      for (const opt of vizMenu.querySelectorAll(".lf-audio-viz-opt")) {
        opt.addEventListener("click", () => {
          audioState.vizStyle = opt.dataset.viz || "waves";
          storeLocal("jellylive:audio-viz-style", audioState.vizStyle);
          vizMenu.hidden = true;
          syncAudioUi();
          kickAudioViz();
        });
      }
      ov.addEventListener("click", () => { vizMenu.hidden = true; });
      ov.querySelector(".lf-audio-fs-btn").addEventListener("click", () => {
        audioState.isFullscreen = !audioState.isFullscreen;
        ov.classList.toggle("is-fullscreen", audioState.isFullscreen);
        syncAudioUi();
        kickAudioViz();
      });
      ov.querySelector(".lf-audio-close").addEventListener("click", () => stopAudioPlayer());
      ov.querySelector(".lf-audio-fav").addEventListener("click", () => {
        const track = audioState.queue[audioState.index];
        if (!track?.raw) return;
        toggleVodFav(track.raw);
        syncAudioUi();
      });
      ov.querySelector(".lf-audio-toggle").addEventListener("click", () => {
        const el = ensureAudioElement();
        if (el.paused) void el.play().catch(() => {});
        else el.pause();
      });
      ov.querySelector(".lf-audio-prev").addEventListener("click", () => {
        if (audioState.queue.length <= 1) return;
        const prev = audioState.shuffle
          ? Math.floor(Math.random() * audioState.queue.length)
          : (audioState.index - 1 + audioState.queue.length) % audioState.queue.length;
        playAudioAtIndex(prev);
      });
      ov.querySelector(".lf-audio-next").addEventListener("click", () => {
        if (audioState.queue.length <= 1) return;
        const next = audioState.shuffle
          ? Math.floor(Math.random() * audioState.queue.length)
          : (audioState.index + 1) % audioState.queue.length;
        playAudioAtIndex(next);
      });
      ov.querySelector(".lf-audio-shuffle").addEventListener("click", () => {
        if (audioState.isLive) return;
        audioState.shuffle = !audioState.shuffle;
        syncAudioUi();
      });
      ov.querySelector(".lf-audio-repeat").addEventListener("click", () => {
        if (audioState.isLive) return;
        audioState.repeat = audioState.repeat === "off" ? "all" : audioState.repeat === "all" ? "one" : "off";
        syncAudioUi();
      });
      ov.querySelector(".lf-audio-seek").addEventListener("input", (ev) => {
        const el = ensureAudioElement();
        if (!audioState.isLive && Number.isFinite(el.duration) && el.duration > 0) {
          el.currentTime = (Number(ev.target.value) / 100) * el.duration;
        }
      });
      ov.querySelector(".lf-audio-mute").addEventListener("click", () => {
        const el = ensureAudioElement();
        el.muted = !el.muted;
        if (!el.muted && el.volume === 0) setPlayersVolume(START_VOLUME);
        syncAudioUi();
      });
      ov.querySelector(".lf-audio-vol").addEventListener("input", (ev) => {
        const el = ensureAudioElement();
        setPlayersVolume(Number(ev.target.value));
        if (el.volume > 0 && el.muted) el.muted = false;
        syncAudioUi();
      });
    }
    audioState.overlay = ov;
    audioState.canvas = ov.querySelector(".lf-audio-viz-canvas");
    return ov;
  }

  function syncAudioUi() {
    const ov = audioState.overlay;
    const el = audioState.el;
    if (!ov || !el) return;
    const track = audioState.queue[audioState.index];
    if (track) {
      ov.querySelector(".lf-audio-title").textContent = track.title || "Untitled";
      ov.querySelector(".lf-audio-sub").textContent = track.note || track.subtitle || (audioState.isLive ? "Live Radio" : "Audio");
      const liveInfoEl = ov.querySelector(".lf-audio-live-info");
      if (liveInfoEl) {
        liveInfoEl.textContent = track.liveInfo || "";
        liveInfoEl.hidden = !track.liveInfo;
      }
      const descEl = ov.querySelector(".lf-audio-desc");
      if (descEl) {
        const text = track.guide || track.description;
        const showDesc = Boolean(text) && text !== track.subtitle;
        descEl.textContent = showDesc ? text : "";
        descEl.hidden = !showDesc;
      }
      ov.querySelector(".lf-audio-mode-lbl").textContent = audioState.isLive ? "Live Radio" : "Audio Player";
      const artImg = ov.querySelector(".lf-audio-art");
      const artFb = ov.querySelector(".lf-audio-art-fallback");
      const artUrls = Array.isArray(track.artUrls) && track.artUrls.length
        ? track.artUrls
        : (track.artUrl ? [track.artUrl] : []);
      if (artUrls.length) {
        artImg.__lfArtUrls = artUrls;
        artImg.__lfArtIdx = 0;
        artImg.src = artUrls[0];
        artImg.classList.toggle("is-logo", Boolean(audioState.isLive));
        artImg.hidden = false;
        artFb.hidden = true;
      } else {
        artImg.__lfArtUrls = [];
        artImg.__lfArtIdx = 0;
        artImg.removeAttribute("src");
        artImg.hidden = true;
        artFb.hidden = false;
      }
      const favBtn = ov.querySelector(".lf-audio-fav");
      const favOn = Boolean(track.id && isVodFav(track.id));
      favBtn.classList.toggle("is-fav", favOn);
      favBtn.innerHTML = favOn ? AUDIO_ICO.heartFilled : AUDIO_ICO.heart;

      const chipsWrap = ov.querySelector(".lf-audio-chips");
      chipsWrap.replaceChildren();
      const chips = [];
      const facts = audioState.isLive ? withStationFacts(track) : track;
      if (audioState.isLive) chips.push({ text: "LIVE RADIO", live: true });
      if (facts.codec) chips.push({ text: facts.codec });
      if (facts.bitrateKbps > 0) chips.push({ text: `${facts.bitrateKbps} kbps` });
      if (facts.sampleRateHz > 0) {
        const khz = facts.sampleRateHz % 1000 === 0
          ? `${facts.sampleRateHz / 1000} kHz`
          : `${(facts.sampleRateHz / 1000).toFixed(1)} kHz`;
        chips.push({ text: khz });
      }
      if (facts.channelCount > 0) {
        const ch = facts.channelCount === 1 ? "Mono"
          : facts.channelCount === 2 ? "Stereo"
            : facts.channelCount === 6 ? "5.1"
              : `${facts.channelCount}ch`;
        chips.push({ text: ch });
      }
      if (facts.genre) chips.push({ text: facts.genre });
      if (!audioState.isLive && track.album) chips.push({ text: track.album });
      if (track.year) chips.push({ text: String(track.year) });
      if (facts.stationName) chips.push({ text: facts.stationName });
      for (const c of chips) {
        const span = document.createElement("span");
        span.className = `lf-audio-chip${c.live ? " is-live" : ""}`;
        span.textContent = c.text;
        chipsWrap.append(span);
      }
    }

    for (const opt of ov.querySelectorAll(".lf-audio-viz-opt")) {
      opt.classList.toggle("active", opt.dataset.viz === audioState.vizStyle);
    }
    ov.querySelector(".lf-audio-viz-btn").classList.toggle("active", audioState.vizStyle !== "none");
    ov.querySelector(".lf-audio-fs-btn").innerHTML = audioState.isFullscreen ? AUDIO_ICO.shrink : AUDIO_ICO.expand;
    ov.querySelector(".lf-audio-seek-wrap").hidden = audioState.isLive;
    ov.querySelector(".lf-audio-toggle").innerHTML = el.paused ? AUDIO_ICO.play : AUDIO_ICO.pause;

    const shuffleBtn = ov.querySelector(".lf-audio-shuffle");
    shuffleBtn.disabled = audioState.isLive || audioState.queue.length <= 1;
    shuffleBtn.classList.toggle("active", !audioState.isLive && audioState.shuffle);

    const repeatBtn = ov.querySelector(".lf-audio-repeat");
    repeatBtn.disabled = audioState.isLive;
    repeatBtn.classList.toggle("active", !audioState.isLive && audioState.repeat !== "off");
    repeatBtn.innerHTML = audioState.repeat === "one" ? AUDIO_ICO.repeatOne : AUDIO_ICO.repeat;

    const hasQueue = audioState.queue.length > 1;
    ov.querySelector(".lf-audio-prev").disabled = !hasQueue;
    ov.querySelector(".lf-audio-next").disabled = !hasQueue;

    ov.querySelector(".lf-audio-mute").innerHTML = el.muted || el.volume === 0 ? AUDIO_ICO.mute : AUDIO_ICO.vol;
    ov.querySelector(".lf-audio-vol").value = String(el.muted ? 0 : el.volume);
  }

  function ensureTrackMeta(idx) {
    const track = audioState.queue[idx];
    if (!track || audioState.isLive || !track.id) return;
    if (track.codec && track.bitrateKbps > 0 && track.sampleRateHz > 0) return;
    if (track.__metaFetched) return;
    track.__metaFetched = true;
    const api = getApi();
    const userId = api?.getCurrentUserId?.();
    if (!api || !userId || !audioState.toTrackFn) return;
    apiJson(`Users/${encodeURIComponent(userId)}/Items/${encodeURIComponent(track.id)}`, { silent: true })
      .then((full) => {
        if (!full) return;
        const enriched = audioState.toTrackFn(full);
        const curIdx = audioState.queue.findIndex((t) => String(t.id) === String(full.Id));
        if (curIdx >= 0) {
          audioState.queue[curIdx] = {
            ...audioState.queue[curIdx],
            ...enriched,
            url: audioState.queue[curIdx].url,
            __metaFetched: true,
          };
          if (curIdx === audioState.index) syncAudioUi();
        }
      })
      .catch(() => {});
  }

  // Providers send radio as a plain file, as HLS, or as MPEG-TS, and some in a format that browsers can't play.
  // The ways are tried one after the other, never two at once: many accounts allow a single connection.
  // MPEG-TS comes first because its player turns down anything else at once.
  const STATION_START_MS = 12000;
  const STATION_RETRIES = 5;
  // Some browsers receive a live MP3 without ever starting it
  const STATION_UNKNOWN_MS = 5000;
  // The provider needs a moment to see that the last connection is gone
  const STATION_PAUSE_MS = 600;
  // The server needs longer to let go of a station that it turned down halfway
  const STATION_DROP_MS = 2000;

  function endStation() {
    const s = audioState.station;
    if (!s) return;
    audioState.station = null;
    audioState.stationEndedAt = Date.now();
    window.clearTimeout(s.timer);
    s.events.abort();
    try { s.hls?.destroy(); } catch { /* noop */ }
    try { s.mpegts?.destroy(); } catch { /* noop */ }
    if (s.isConverting) audioState.stationEnding = apiJson(`${sourceStreamPath(s.track.raw)}/hls`, { method: "DELETE", silent: true }).catch(() => { /* ends by itself */ });
    audioState.el.removeAttribute("src");
    audioState.el.load();
  }

  function playStation(track) {
    const sourceId = track.raw.__sourceId;
    const ways = isCustomSource(sourceById(sourceId)) ? ["file", "hls"] : ["ts", "file", "hls", "converted"];
    const known = audioState.stationWays.get(`${sourceId}:${track.id}`) ?? audioState.stationWays.get(sourceId);
    void tryStation(track, ways.includes(known) ? [known, ...ways.filter((w) => w !== known)] : ways, 0);
  }

  // Converting is work for the server: one odd station doesn't send the others of the source that way, two do
  function rememberStationWay(track, way) {
    const sourceId = track.raw.__sourceId;
    const key = `${sourceId}:${track.id}`;
    const last = audioState.lastConverted;
    audioState.stationWays.set(key, way);
    if (way !== "converted" || (last !== key && last.startsWith(`${sourceId}:`))) audioState.stationWays.set(sourceId, way);
    audioState.lastConverted = way === "converted" ? key : "";
  }

  async function tryStation(track, ways, retries) {
    endStation();
    const el = ensureAudioElement();
    const way = ways[0];
    const s = { track, events: new AbortController(), timer: 0, hls: null, mpegts: null, isConverting: false };
    audioState.station = s;
    const { signal } = s.events;
    // The player covers the status line, so it shows everything but "Playing" itself
    const say = (text, note = text) => {
      audioState.onStatus?.(text);
      track.note = note;
      syncAudioUi();
    };
    let startedAt = 0;
    const fail = () => {
      if (audioState.station !== s) return;
      // A station that was playing only lost its connection
      if (startedAt) {
        const tries = Date.now() - startedAt > 30000 ? 0 : retries;
        if (tries < STATION_RETRIES) {
          window.clearTimeout(s.timer);
          say(`Reconnecting ${track.title}… (${tries + 1}/${STATION_RETRIES})`);
          s.timer = window.setTimeout(() => void tryStation(track, ways, tries + 1), 800 * (tries + 1));
          return;
        }
      } else if (ways.length > 1) {
        void tryStation(track, ways.slice(1), 0);
        return;
      }
      endStation();
      say(`${track.title} can't be played right now.`);
    };
    const learn = (info) => {
      if (audioState.station === s) learnTrackInfo(track, info);
    };
    const play = () => el.play()?.catch?.((err) => {
      if (audioState.station !== s || err?.name !== "NotAllowedError") return;
      window.clearTimeout(s.timer);
      say("Press Play to start playback.");
    });
    if (audioState.stationEnding || Date.now() - audioState.stationEndedAt < STATION_PAUSE_MS) {
      await Promise.race([audioState.stationEnding, new Promise((resolve) => window.setTimeout(resolve, 3000))]);
      audioState.stationEnding = null;
      const isDropped = audioState.isStationDropped;
      audioState.isStationDropped = false;
      await new Promise((resolve) => window.setTimeout(resolve, isDropped ? STATION_DROP_MS : STATION_PAUSE_MS));
      if (audioState.station !== s) return;
    }
    el.addEventListener("error", fail, { signal });
    el.addEventListener("ended", fail, { signal });
    el.addEventListener("playing", () => {
      window.clearTimeout(s.timer);
      if (!startedAt) pollIcyMeta(audioState.index);
      followStationGuide(track);
      startedAt ||= Date.now();
      rememberStationWay(track, way);
      say(`Playing ${track.title}`, "");
    }, { signal });
    s.timer = window.setTimeout(fail, way === "converted" ? 30000 : STATION_START_MS);

    const withQuery = (url, query) => `${url}${url.includes("?") ? "&" : "?"}${query}`;
    const tsUrl = isCustomSource(sourceById(track.raw.__sourceId)) ? track.url : withQuery(track.url, "ext=ts");
    if (way === "file") {
      el.addEventListener("progress", () => {
        if (el.readyState > 0) return;
        window.clearTimeout(s.timer);
        s.timer = window.setTimeout(() => { if (!el.readyState) fail(); }, STATION_UNKNOWN_MS);
      }, { signal, once: true });
      el.src = tsUrl;
      play();
      return;
    }
    if (way === "ts") {
      const mpegts = await ensureMpegtsJs();
      if (audioState.station !== s) return;
      if (!mpegts?.isSupported?.()) return fail();
      s.mpegts = mpegts.createPlayer({ type: "mpegts", isLive: true, url: tsUrl }, { enableWorker: false, lazyLoad: false, autoCleanupSourceBuffer: true });
      s.mpegts.on(mpegts.Events.ERROR, fail);
      s.mpegts.on(mpegts.Events.LOADING_COMPLETE, fail);
      s.mpegts.attachMediaElement(el);
      s.mpegts.load();
      play();
      return;
    }
    const api = getApi();
    s.isConverting = way === "converted";
    const hlsUrl = s.isConverting ? api.getUrl(`${sourceStreamPath(track.raw)}/hls/live.m3u8`, { ApiKey: api.accessToken?.() || "" }) : track.url;
    const Ctor = await ensureHlsJs();
    if (audioState.station !== s) return;
    // A provider without playlists sends the station itself, which hls.js would read until its time is up
    const turnDownStream = (xhr, url) => {
      if (url !== hlsUrl) return;
      xhr.addEventListener("readystatechange", () => {
        if (xhr.readyState !== 2) return;
        if (xhr.status !== 415 && !/^(audio|video)\/(?!.*mpegurl)/i.test(xhr.getResponseHeader("Content-Type") || "")) return;
        audioState.isStationDropped = true;
        fail();
      });
    };
    if (!Ctor?.isSupported()) {
      if (!el.canPlayType("application/vnd.apple.mpegurl")) return fail();
      el.src = hlsUrl;
      play();
      return;
    }
    s.hls = new Ctor({ manifestLoadingTimeOut: s.isConverting ? 30000 : 8000, manifestLoadingMaxRetry: 0, backBufferLength: 20, xhrSetup: turnDownStream });
    s.hls.on(Ctor.Events.MANIFEST_PARSED, play);
    s.hls.on(Ctor.Events.ERROR, (_, data) => { if (data?.fatal) fail(); });
    // Song titles of a playlist station come with the pieces of sound, long before these are heard
    let titles = [];
    s.hls.on(Ctor.Events.FRAG_PARSING_METADATA, (_, data) => {
      for (const sample of data?.samples || []) {
        const liveInfo = readId3Title(sample.data);
        if (liveInfo) titles.push({ liveInfo, from: sample.pts });
      }
    });
    el.addEventListener("timeupdate", () => {
      const current = titles.findLastIndex((title) => title.from <= el.currentTime + 0.5);
      if (current < 0) return;
      learn(titles[current]);
      titles = titles.slice(current + 1);
    }, { signal });
    s.hls.loadSource(hlsUrl);
    s.hls.attachMedia(el);
  }

  function playAudioAtIndex(idx) {
    if (!audioState.queue.length) return;
    endStation();
    audioState.index = Math.max(0, Math.min(idx, audioState.queue.length - 1));
    const track = audioState.queue[audioState.index];
    const el = ensureAudioElement();
    const isSourceStation = audioState.isLive && Boolean(track.raw?.__sourceId);
    if (isSourceStation) {
      track.note = "Loading…";
      playStation(track);
    } else {
      el.src = track.url;
      el.load();
      void el.play().catch(() => {});
    }
    if (audioState.overlay) {
      audioState.overlay.hidden = false;
      const stage = audioState.overlay.closest("#lf-vod-stage, #lf-live-stage");
      if (stage) stage.classList.add("lf-is-audio");
    }
    if (track.id && audioState.overlay?.closest("#lf-vod-stage")) {
      state.selectedVodId = track.id;
      const listEl = rootEl?.querySelector("#lf-vod-list");
      if (listEl) {
        for (const card of listEl.querySelectorAll(".lf-vod-card")) {
          const isMatch = String(card.dataset.vodId) === String(track.id);
          card.classList.toggle("active", isMatch);
          if (isMatch) card.scrollIntoView({ block: "nearest", behavior: "smooth" });
        }
      }
    }
    syncAudioUi();
    kickAudioViz();
    ensureTrackMeta(audioState.index);
    // A station is asked once it plays: the server reads the answer from the running stream
    clearIcyPolling();
    followStationGuide(null);
    if (typeof audioState.onStatus === "function") audioState.onStatus(`${isSourceStation ? "Loading" : "Playing"} ${track.title || "Audio"}${isSourceStation ? "…" : ""}`);
  }

  function clearIcyPolling() {
    audioState.icySeq++;
    if (audioState.icyTimer) {
      window.clearInterval(audioState.icyTimer);
      audioState.icyTimer = 0;
    }
  }

  function formatCodecLabel(codec) {
    const m = String(codec || "").trim().toLowerCase();
    if (!m || m === "strm" || m === "unknown") return "";
    if (m === "mp4a.40.34" || m === "mp4a.69" || m === "mp4a.6b" || m.includes("mp3") || m.includes("mpeg")) return "MP3";
    if (m.includes("flac")) return "FLAC";
    if (m.includes("aac") || m.includes("mp4a")) return "AAC";
    if (m.includes("opus")) return "OPUS";
    if (m.includes("vorbis") || m === "ogg") return "OGG";
    if (m === "ac3" || m === "ac-3") return "AC-3";
    if (m.includes("eac3") || m === "ec-3") return "E-AC-3";
    if (m.includes("pcm") || m.includes("wav")) return "PCM";
    return m.toUpperCase();
  }

  // "Artist - Title" from an ID3 tag, or an empty text
  function readId3Title(bytes) {
    if (!bytes || bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) return "";
    const number = (at, bits) => (bytes[at] << (3 * bits)) | (bytes[at + 1] << (2 * bits)) | (bytes[at + 2] << bits) | bytes[at + 3];
    const end = Math.min(bytes.length, 10 + number(6, 7));
    const found = {};
    for (let at = 10; at + 11 <= end && bytes[at];) {
      const name = String.fromCharCode(...bytes.subarray(at, at + 4));
      const length = number(at + 4, bytes[3] === 4 ? 7 : 8);
      if (length <= 0) break;
      if (name === "TIT2" || name === "TPE1") {
        const encoding = ["iso-8859-1", "utf-16", "utf-16be", "utf-8"][bytes[at + 10]] || "utf-8";
        found[name] = new TextDecoder(encoding).decode(bytes.subarray(at + 11, at + 10 + length)).replace(/\0/g, "").trim();
      }
      at += 10 + length;
    }
    return [found.TPE1, found.TIT2].filter(Boolean).join(" - ");
  }

  // What is new about a station; true when something changed. Only the song changes while it plays.
  function addTrackInfo(track, info) {
    const before = JSON.stringify([track.liveInfo, track.stationName, track.genre, track.bitrateKbps, track.codec, track.sampleRateHz, track.channelCount]);
    if (info.liveInfo) track.liveInfo = info.liveInfo;
    // The name says nothing new when it is the one that the source uses
    if (info.stationName && info.stationName.toLowerCase() !== String(track.title).toLowerCase()) track.stationName ||= info.stationName;
    track.genre ||= info.genre || "";
    track.bitrateKbps ||= Number(info.bitrateKbps) || 0;
    track.codec ||= formatCodecLabel(info.codec);
    track.sampleRateHz ||= Number(info.sampleRateHz) || 0;
    track.channelCount ||= Number(info.channels) || 0;
    return before !== JSON.stringify([track.liveInfo, track.stationName, track.genre, track.bitrateKbps, track.codec, track.sampleRateHz, track.channelCount]);
  }

  function learnTrackInfo(track, info) {
    if (!addTrackInfo(track, info)) return;
    rememberStationFacts(track);
    syncAudioUi();
  }

  function pollIcyMeta(idx) {
    clearIcyPolling();
    const track = audioState.queue[idx];
    const srcId = track?.raw?.__sourceId;
    if (!audioState.isLive || !track?.id || !srcId) return;
    const seq = audioState.icySeq;
    const fetchOnce = async () => {
      if (seq !== audioState.icySeq || audioState.index !== idx) return;
      try {
        const res = await apiJson(`JellyLive/stream/${encodeURIComponent(srcId)}/live/${encodeURIComponent(track.id)}/icy`, { silent: true });
        if (!res || seq !== audioState.icySeq || audioState.index !== idx) return;
        learnTrackInfo(track, res);
      } catch { /* non-fatal */ }
    };
    void fetchOnce();
    audioState.icyTimer = window.setInterval(() => { void fetchOnce(); }, 15000);
  }

  function stopAudioPlayer() {
    clearIcyPolling();
    followStationGuide(null);
    endStation();
    if (audioState.rafId) {
      cancelAnimationFrame(audioState.rafId);
      audioState.rafId = 0;
    }
    if (audioState.el) {
      audioState.el.pause();
      audioState.el.removeAttribute("src");
      audioState.el.load();
    }
    if (audioState.overlay) {
      const stage = audioState.overlay.closest("#lf-vod-stage, #lf-live-stage");
      if (stage) stage.classList.remove("lf-is-audio");
      audioState.isFullscreen = false;
      audioState.overlay.classList.remove("is-fullscreen");
      audioState.overlay.hidden = true;
    }
    audioState.queue = [];
    audioState.index = 0;
  }

  async function openAudioPlayer({ item, queue, containerEl, isLive = false, onStatus }) {
    if (!containerEl || !item) return;
    audioState.onStatus = onStatus || null;
    audioState.isLive = Boolean(isLive);

    const api = getApi();
    const userId = api?.getCurrentUserId?.();
    const tok = api?.accessToken?.() || "";
    const base = typeof api?.serverAddress === "function" ? api.serverAddress() : window.location.origin;

    const toTrack = (raw) => {
      const id = raw.Id || raw.id;
      const url = raw.__audioUrl
        || `${base}/Audio/${encodeURIComponent(id)}/stream?static=true${tok ? `&api_key=${encodeURIComponent(tok)}` : ""}`;
      const artUrls = [
        raw.__posterUrl || "",
        raw.__logoUrl || "",
        raw.ImageTags?.Primary && api ? api.getUrl(`Items/${id}/Images/Primary`, { maxWidth: 480, tag: raw.ImageTags.Primary }) : "",
        raw.AlbumPrimaryImageTag && raw.AlbumId && api ? api.getUrl(`Items/${raw.AlbumId}/Images/Primary`, { maxWidth: 480, tag: raw.AlbumPrimaryImageTag }) : "",
        raw.AlbumArtists?.[0]?.Id && api ? api.getUrl(`Items/${raw.AlbumArtists[0].Id}/Images/Primary`, { maxWidth: 480 }) : "",
        raw.ArtistItems?.[0]?.Id && api ? api.getUrl(`Items/${raw.ArtistItems[0].Id}/Images/Primary`, { maxWidth: 480 }) : "",
        raw.ParentBackdropItemId && api ? api.getUrl(`Items/${raw.ParentBackdropItemId}/Images/Backdrop/0`, { maxWidth: 480 }) : "",
      ].filter((u, i, a) => Boolean(u) && a.indexOf(u) === i);
      const artUrl = artUrls[0] || "";
      const durSec = raw.RunTimeTicks > 0 ? Math.round(raw.RunTimeTicks / 10000000) : 0;
      const artistText = (Array.isArray(raw.Artists) && raw.Artists.filter(Boolean).join(", "))
        || raw.AlbumArtist
        || (Array.isArray(raw.ArtistItems) && raw.ArtistItems.map((a) => a?.Name).filter(Boolean).join(", "))
        || "";
      const streams = Array.isArray(raw.MediaStreams) ? raw.MediaStreams : [];
      const aStream = streams.find((s) => String(s?.Type || "").toLowerCase() === "audio") || null;
      const bitrateBps = Number(aStream?.BitRate || raw.Bitrate || 0);
      const bitrateKbps = Number(raw.__bitrateKbps || 0) || (bitrateBps > 0 ? Math.round(bitrateBps / 1000) : 0);
      const subtitle = artistText || raw.__country || raw.Album || raw.Overview || (isStation(raw) ? raw.ProductionYear : "") || "";
      const genreText = (Array.isArray(raw.Genres) && raw.Genres.length ? raw.Genres[0] : "") || raw.__tags || "";
      return {
        id,
        raw,
        title: raw.Name || raw.name || "Untitled",
        subtitle,
        liveInfo: "",
        description: raw.Overview || "",
        album: raw.Album || "",
        year: isStation(raw) ? "" : raw.ProductionYear || "",
        // The category of a TV source is already the line under the name
        genre: isStation(raw) && genreText === subtitle ? "" : genreText,
        codec: formatCodecLabel(aStream?.Codec || raw.Container || raw.__codec || ""),
        bitrateKbps,
        sampleRateHz: Number(aStream?.SampleRate || 0),
        channelCount: Number(aStream?.Channels || 0),
        stationName: isLive ? (raw.__country || "") : "",
        durationText: durSec > 0 ? formatAudioTime(durSec) : "",
        type: isLive ? "Radio" : (raw.Type || "Audio"),
        artUrl,
        artUrls,
        url,
      };
    };

    let trackItems = Array.isArray(queue) && queue.length ? queue : [item];
    if (String(item.Type || "").toLowerCase() === "musicalbum" && api && userId) {
      if (typeof onStatus === "function") onStatus(`Loading ${item.Name} tracks…`);
      const res = await apiJson(
        `Users/${encodeURIComponent(userId)}/Items?ParentId=${encodeURIComponent(item.Id)}&IncludeItemTypes=Audio&SortBy=ParentIndexNumber,IndexNumber,SortName&Fields=RunTimeTicks,ProductionYear,Artists,AlbumArtist,Album,Genres,MediaStreams`
      );
      const tracks = Array.isArray(res?.Items) ? res.Items : [];
      if (!tracks.length) {
        if (typeof onStatus === "function") onStatus("No audio tracks found in this album.");
        return;
      }
      trackItems = tracks;
    }

    audioState.toTrackFn = toTrack;
    audioState.queue = trackItems.map(toTrack);
    const startIdx = Math.max(0, trackItems.findIndex((t) => String(t.Id) === String(item.Id)));
    buildAudioOverlay(containerEl);
    playAudioAtIndex(startIdx);
  }
