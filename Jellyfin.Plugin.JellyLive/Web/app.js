(() => {
  if (window.__jellyliveLoaded) return;
  window.__jellyliveLoaded = true;

  const CAT_ALL = "__ALL__";
  const CAT_FAV = "__FAV__";
  const CAT_RECENT = "__RECENT__";
  const TAB_LIVE = "live";
  const TAB_EPG = "epg";
  const TAB_VOD = "vod";

  const THEMES = [
    {
      id: "inherit",
      label: "Inherit (Jellyfin)",
      swatchBg: "linear-gradient(135deg, #1b1f27 50%, #374151 50%)",
      swatchAccent: "#00a4dc",
    },
    {
      id: "oled",
      label: "Midnight OLED",
      bg: "#050507",
      surface: "#0c0d11",
      surface2: "#14161c",
      surfaceHover: "#1c202a",
      stageBg: "#020203",
      border: "rgba(255, 255, 255, 0.11)",
      text: "#f8fafc",
      muted: "#94a3b8",
      accent: "#00c2ff",
      swatchBg: "#050507",
      swatchAccent: "#00c2ff",
    },
    {
      id: "slate",
      label: "Slate Broadcast",
      bg: "#0f172a",
      surface: "#162033",
      surface2: "#1e293b",
      surfaceHover: "#283548",
      stageBg: "#0b1120",
      border: "rgba(148, 163, 184, 0.18)",
      text: "#f1f5f9",
      muted: "#94a3b8",
      accent: "#38bdf8",
      swatchBg: "#0f172a",
      swatchAccent: "#38bdf8",
    },
    {
      id: "crimson",
      label: "Crimson Cinema",
      bg: "#120e10",
      surface: "#1c1518",
      surface2: "#261d21",
      surfaceHover: "#33262b",
      stageBg: "#0a0708",
      border: "rgba(255, 235, 238, 0.13)",
      text: "#faf5f5",
      muted: "#b8a3a7",
      accent: "#e50914",
      swatchBg: "#120e10",
      swatchAccent: "#e50914",
    },
    {
      id: "nord",
      label: "Nordic Frost",
      bg: "#1c222d",
      surface: "#242b38",
      surface2: "#2e3748",
      surfaceHover: "#394457",
      stageBg: "#161b24",
      border: "rgba(216, 222, 233, 0.14)",
      text: "#eceff4",
      muted: "#a5b1c2",
      accent: "#88c0d0",
      swatchBg: "#1c222d",
      swatchAccent: "#88c0d0",
    },
    {
      id: "light",
      label: "Daylight",
      bg: "#f4f5f7",
      surface: "#ffffff",
      surface2: "#e9ecf1",
      surfaceHover: "#dde2ea",
      stageBg: "#eceff4",
      border: "rgba(15, 23, 42, 0.14)",
      text: "#0f172a",
      muted: "#475569",
      accent: "#2563eb",
      swatchBg: "#f4f5f7",
      swatchAccent: "#2563eb",
    },
  ];
  const THEME_IDS = new Set(THEMES.map((t) => t.id));

  const svgIcon = (paths, cls = "lf-ico") =>
    `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

  const ICONS = {
    home: svgIcon('<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/>'),
    tv: svgIcon('<rect x="2" y="7" width="20" height="15" rx="2"/><polyline points="17 2 12 7 7 2"/>'),
    film: svgIcon('<rect x="2" y="2" width="20" height="20" rx="2.18"/><line x1="7" y1="2" x2="7" y2="22"/><line x1="17" y1="2" x2="17" y2="22"/><line x1="2" y1="12" x2="22" y2="12"/><line x1="2" y1="7" x2="7" y2="7"/><line x1="2" y1="17" x2="7" y2="17"/><line x1="17" y1="17" x2="22" y2="17"/><line x1="17" y1="7" x2="22" y2="7"/>'),
    series: svgIcon('<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>'),
    calendar: svgIcon('<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>'),
    search: svgIcon('<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>'),
    layout: svgIcon('<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>'),
    list: svgIcon('<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>'),
    chevUp: svgIcon('<polyline points="18 15 12 9 6 15"/>'),
    chevDown: svgIcon('<polyline points="6 9 12 15 18 9"/>'),
    maximize: svgIcon('<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>'),
    minimize: svgIcon('<polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/>'),
    play: svgIcon('<polygon points="6 4 20 12 6 20 6 4"/>'),
    pause: svgIcon('<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>'),
    volOn: svgIcon('<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>'),
    volOff: svgIcon('<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>'),
    pip: svgIcon('<rect x="2" y="4" width="20" height="16" rx="2"/><rect x="12" y="11" width="7" height="6" rx="1"/>'),
    cast: svgIcon('<path d="M2 16.1A5 5 0 0 1 5.9 20M2 12.05A9 9 0 0 1 9.95 20M2 8V6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6"/><line x1="2" y1="20" x2="2.01" y2="20"/>'),
    prevEp: svgIcon('<polygon points="19 20 9 12 19 4 19 20"/><line x1="5" y1="19" x2="5" y2="5"/>'),
    nextEp: svgIcon('<polygon points="5 4 15 12 5 20 5 4"/><line x1="19" y1="5" x2="19" y2="19"/>'),
    back10: svgIcon('<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>'),
    fwd10: svgIcon('<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>'),
    close: svgIcon('<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>'),
    check: svgIcon('<polyline points="20 6 9 17 4 12"/>'),
    info: svgIcon('<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>'),
    plus: svgIcon('<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>'),
    stop: svgIcon('<rect x="6" y="6" width="12" height="12" rx="1.5"/>'),
    refresh: svgIcon('<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>'),
    sliders: svgIcon('<line x1="21" y1="4" x2="14" y2="4"/><line x1="10" y1="4" x2="3" y2="4"/><line x1="21" y1="12" x2="12" y2="12"/><line x1="8" y1="12" x2="3" y2="12"/><line x1="21" y1="20" x2="16" y2="20"/><line x1="12" y1="20" x2="3" y2="20"/><line x1="14" y1="2" x2="14" y2="6"/><line x1="8" y1="10" x2="8" y2="14"/><line x1="16" y1="18" x2="16" y2="22"/>'),
    settings: svgIcon('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'),
    viewGrid: svgIcon('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>'),
    viewList: svgIcon('<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>'),
    viewCompact: svgIcon('<rect x="2" y="2" width="5" height="5" rx="0.8"/><rect x="9.5" y="2" width="5" height="5" rx="0.8"/><rect x="17" y="2" width="5" height="5" rx="0.8"/><rect x="2" y="9.5" width="5" height="5" rx="0.8"/><rect x="9.5" y="9.5" width="5" height="5" rx="0.8"/><rect x="17" y="9.5" width="5" height="5" rx="0.8"/><rect x="2" y="17" width="5" height="5" rx="0.8"/><rect x="9.5" y="17" width="5" height="5" rx="0.8"/><rect x="17" y="17" width="5" height="5" rx="0.8"/>'),
    star: svgIcon('<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>'),
    starFilled: svgIcon('<polygon fill="currentColor" points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>'),
    heart: svgIcon('<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>'),
    heartFilled: svgIcon('<path fill="currentColor" d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>'),
    bookmark: svgIcon('<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>'),
    bookmarkFilled: svgIcon('<path fill="currentColor" d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>'),
    clock: svgIcon('<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>'),
    filter: svgIcon('<polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/>'),
    lock: svgIcon('<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>'),
  };

  const state = {
    bootstrapped: false,
    wasOnLiveTv: false,
    lastVisKey: "",
    enabled: true,
    replaceDefault: true,
    defaultTab: TAB_LIVE,
    showVodTab: true,
    vodLibraryMode: "iptv_only",
    customVodLibraries: "",
    showEpgTab: true,
    epgHours: 12,
    theme: "inherit",
    playerMode: "native",
    customExternalPlayerUrl: "",
    hasFallbackEpg: false,
    classicOverride: false,
    manualOpen: false,
    bootMetaLoaded: false,
    bootMetaLoading: false,
    version: "",
    loading: false,
    activeTab: TAB_LIVE,
    categories: [],
    byNumber: {},
    byName: {},
    channels: [],
    selectedCategory: CAT_ALL,
    search: "",
    selectedChannelId: null,
    channelLimit: 150,
    epgLimit: 100,
    sources: [],
    activeSourceId: "__JELLYFIN__",
    jfChannels: [],
    directVodKind: "vod",
    directVodAllItems: [],
    directVodTotal: 0,
    directSeriesAllItems: [],
    directSeriesTotal: 0,
    directVodCategories: [],
    directSeriesCategories: [],
    directVodCategoryId: "",
    sourceSwitchSeq: 0,
    sourceAbort: null,
    vodReqSeq: 0,
    vodQueue: { length: 0, index: -1, playAt: null },
    sourceCache: new Map(),
    epgGridCacheKey: "",
    epgGridCachedAt: 0,
    hls: null,
    mpegts: null,
    vodMpegts: null,
    activeSession: null,
    epgRequestId: 0,
    epgGridRequestId: 0,
    activities: new Map(),
    inflightCount: 0,
    inflightTimer: null,
    activityFlash: {
      text: "",
      detail: "",
      tone: "",
      timer: null,
    },
    epgRefresh: {
      running: false,
      statusText: "",
      tone: "",
    },
    vodLibraries: [],
    vodLibraryId: null,
    vodItems: [],
    vodTotal: 0,
    vodStartIndex: 0,
    vodLoading: false,
    vodSearchTimer: null,
    selectedVodId: null,
    vodHls: null,
    vodSession: null,
    streamCtrl: {},
  };

  let rootEl = null;
  let reopenPill = null;
  let detailsModalEl = null;
  let settingsModalEl = null;
  let searchDialogEl = null;
  let hlsScriptPromise = null;

  function normalizeName(raw) {
    return String(raw || "").trim().replace(/\s+/g, " ").toLowerCase();
  }

  function stripChannelPrefix(raw) {
    return normalizeName(raw).replace(/^(?:\|[^|]+\||\[[^\]]+\]|[a-z]{2,4}\s*[:|-])\s*/i, "").trim();
  }

  function isDummyEpgProgram(channel, prog) {
    if (!prog) return true;
    const pName = normalizeName(prog.Name || prog.Title || "");
    if (!pName) return true;
    if (/^(no\s+(epg|info|information|data|program|title)|live\s+broadcast|unknown)$/i.test(pName)) {
      return true;
    }
    const chName = normalizeName(channel?.Name || "");
    const pStripped = stripChannelPrefix(pName);
    const chStripped = stripChannelPrefix(chName);
    const nameMatchesChannel = (chName && pName === chName) || (chStripped && pStripped === chStripped);
    if (!nameMatchesChannel) return false;
    const ov = normalizeName(prog.Overview || "");
    return !ov || ov === chName || ov === pName || /no\s+(epg|info|information|description)/i.test(ov);
  }

  function filterRealEpgPrograms(channel, list) {
    if (!Array.isArray(list) || !list.length) return [];
    return list.filter((p) => !isDummyEpgProgram(channel, p));
  }

  function isLiveTvRoute() {
    const hash = (window.location.hash || "").toLowerCase();
    const path = (window.location.pathname || "").toLowerCase();
    // Never hijack Jellyfin Admin Dashboard routes (#/dashboard/livetv, #/dashboard/...)
    if (hash.includes("/dashboard") || path.includes("/dashboard")) return false;
    // Match viewer Live TV screen AND dedicated zero-tuner #/jellylive route
    return (
      /^#!?\/(?:livetv|jellylive)(?:$|[/?#]|\.html)/.test(hash) ||
      /\/(?:livetv|jellylive)(?:$|[/?#])/.test(path)
    );
  }

  function removeDrawerEntry() {
    document.getElementById("lf-drawer-link")?.remove();
  }

  function ensureDrawerEntry() {
    if (!state.bootMetaLoaded || !state.enabled) {
      removeDrawerEntry();
      return;
    }
    if (document.getElementById("lf-drawer-link")) return;
    const container = document.querySelector(".mainDrawer-scrollContainer");
    if (!container) return;
    const link = document.createElement("a");
    link.id = "lf-drawer-link";
    link.href = "#/jellylive";
    link.className = "navMenuOption lnkMediaFolder emby-button";
    link.setAttribute("is", "emby-linkbutton");
    link.innerHTML = `<span class="navMenuOptionIcon material-icons live_tv" aria-hidden="true"></span><span class="navMenuOptionText">JellyLive</span>`;
    link.addEventListener("click", (ev) => {
      ev.preventDefault();
      window.location.hash = "#/jellylive";
    });
    const header = container.querySelector(".sidebarHeader");
    if (header && header.parentElement === container) {
      header.insertAdjacentElement("afterend", link);
    } else {
      container.prepend(link);
    }
  }

  function getApi() {
    return window.ApiClient || null;
  }

  function parseRgb(colorStr) {
    const m = String(colorStr || "").match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([0-9.]+))?\s*\)/i);
    if (!m) return null;
    const a = m[4] === undefined ? 1 : parseFloat(m[4]);
    return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a };
  }

  function syncThemeFromJellyfin(overrideThemeId) {
    if (!rootEl) return;
    const bodyStyle = window.getComputedStyle(document.body);
    const rootStyle = window.getComputedStyle(document.documentElement);
    const themeId = THEME_IDS.has(overrideThemeId)
      ? overrideThemeId
      : THEME_IDS.has(state.theme)
        ? state.theme
        : "inherit";
    const targets = [rootEl, detailsModalEl, settingsModalEl, searchDialogEl, reopenPill].filter(Boolean);

    if (themeId !== "inherit") {
      const preset = THEMES.find((t) => t.id === themeId);
      if (preset) {
        for (const el of targets) {
          el.dataset.lfTheme = preset.id;
          el.style.colorScheme = preset.id === "light" ? "light" : "dark";
          el.style.setProperty("--lf-bg", preset.bg);
          el.style.setProperty("--lf-surface", preset.surface);
          el.style.setProperty("--lf-surface-2", preset.surface2);
          el.style.setProperty("--lf-surface-hover", preset.surfaceHover);
          el.style.setProperty("--lf-stage-bg", preset.stageBg);
          el.style.setProperty("--lf-border", preset.border);
          el.style.setProperty("--lf-text", preset.text);
          el.style.setProperty("--lf-muted", preset.muted);
          el.style.setProperty("--lf-accent", preset.accent);
          el.style.setProperty("--lf-accent-soft", `color-mix(in srgb, ${preset.accent} 20%, transparent)`);
          el.style.setProperty("--lf-accent-border", `color-mix(in srgb, ${preset.accent} 55%, transparent)`);
          el.style.setProperty("--lf-font", bodyStyle.fontFamily || "inherit");
        }
        return;
      }
    }

    // 1. Background color from Jellyfin's backgroundContainer or body
    let bgColor = "";
    for (const sel of [".backgroundContainer:not(.withBackdrop)", "body", "html"]) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const c = window.getComputedStyle(el).backgroundColor;
      const rgb = parseRgb(c);
      if (rgb && rgb.a > 0.2) {
        bgColor = `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
        break;
      }
    }
    if (!bgColor) bgColor = "#101010";

    const bgRgb = parseRgb(bgColor) || { r: 16, g: 16, b: 16 };
    const luminance = (0.2126 * bgRgb.r + 0.7152 * bgRgb.g + 0.0722 * bgRgb.b) / 255;
    const isLight = luminance > 0.55;

    // 2. Text color & font family from Jellyfin body
    const textRgb = parseRgb(bodyStyle.color);
    const textColor = textRgb && textRgb.a > 0.2
      ? `rgb(${textRgb.r}, ${textRgb.g}, ${textRgb.b})`
      : isLight ? "#0f172a" : "#f1f5f9";

    // 3. Accent color from SleekFin / Jellyfin CSS vars or active controls
    let accent =
      rootStyle.getPropertyValue("--sleekfin-accent").trim() ||
      rootStyle.getPropertyValue("--accent").trim() ||
      rootStyle.getPropertyValue("--jf-palette-primary-main").trim() ||
      rootStyle.getPropertyValue("--theme-primary-color").trim();

    if (!accent) {
      const probe = document.querySelector(".button-submit, .emby-tab-button-active, .navMenuOption-selected");
      if (probe) {
        const ps = window.getComputedStyle(probe);
        const bgP = parseRgb(ps.backgroundColor);
        const fgP = parseRgb(ps.color);
        if (bgP && bgP.a > 0.4 && !(bgP.r === bgP.g && bgP.g === bgP.b)) {
          accent = `rgb(${bgP.r}, ${bgP.g}, ${bgP.b})`;
        } else if (fgP && fgP.a > 0.4 && !(fgP.r === fgP.g && fgP.g === fgP.b)) {
          accent = `rgb(${fgP.r}, ${fgP.g}, ${fgP.b})`;
        }
      }
    }
    if (!accent) accent = "#00a4dc";

    // 4. Apply tokens to root so JellyLive + details/settings modals + reopen pill stay 100% consistent
    for (const el of targets) {
      el.dataset.lfTheme = "inherit";
      el.style.colorScheme = isLight ? "light" : "dark";
      el.style.setProperty("--lf-bg", bgColor);
      el.style.setProperty("--lf-text", textColor);
      el.style.setProperty("--lf-border", `color-mix(in srgb, ${textColor} 14%, transparent)`);
      el.style.setProperty("--lf-muted", `color-mix(in srgb, ${textColor} 62%, transparent)`);
      el.style.setProperty("--lf-accent", accent);
      el.style.setProperty("--lf-accent-soft", `color-mix(in srgb, ${accent} 20%, transparent)`);
      el.style.setProperty("--lf-accent-border", `color-mix(in srgb, ${accent} 55%, transparent)`);
      el.style.setProperty("--lf-font", bodyStyle.fontFamily || "inherit");
      el.style.setProperty(
        "--lf-surface",
        isLight
          ? `color-mix(in srgb, ${bgColor} 94%, #000 6%)`
          : `color-mix(in srgb, ${bgColor} 90%, #fff 10%)`
      );
      el.style.setProperty(
        "--lf-surface-2",
        isLight
          ? `color-mix(in srgb, ${bgColor} 88%, #000 12%)`
          : `color-mix(in srgb, ${bgColor} 84%, #fff 16%)`
      );
      el.style.setProperty(
        "--lf-surface-hover",
        isLight
          ? `color-mix(in srgb, ${bgColor} 82%, #000 18%)`
          : `color-mix(in srgb, ${bgColor} 78%, #fff 22%)`
      );
      el.style.setProperty(
        "--lf-stage-bg",
        isLight
          ? `color-mix(in srgb, ${bgColor} 96%, #000 4%)`
          : `color-mix(in srgb, ${bgColor} 92%, #000 8%)`
      );
    }
  }

  function recentsKey() {
    const api = getApi();
    const uid = api?.getCurrentUserId?.() || "anon";
    const key = resolveStorageSourceKey(state.activeSourceId);
    const src = key ? `:${key}` : "";
    return `jellylive:recents:${uid}${src}`;
  }

  function vodRecentsKey() {
    const api = getApi();
    const uid = api?.getCurrentUserId?.() || "anon";
    const key = resolveStorageSourceKey(state.activeSourceId);
    const src = key ? `:${key}` : "";
    return `jellylive:vod-recents:${uid}${src}`;
  }

  function getVodRecents() {
    try {
      const raw = localStorage.getItem(vodRecentsKey());
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  function pushVodRecent(item) {
    if (!item?.Id) return;
    const entry = {
      Id: item.Id,
      Name: item.Name || "Untitled",
      Type: item.Type || "Movie",
      ProductionYear: item.ProductionYear || "",
      CommunityRating: item.CommunityRating ?? null,
      Overview: item.Overview || "",
      ImageTags: item.ImageTags || null,
      __sourceId: item.__sourceId || null,
      __posterUrl: item.__posterUrl || "",
      __ext: item.__ext || "mp4",
    };
    const next = [entry, ...getVodRecents().filter((r) => String(r.Id) !== String(entry.Id))].slice(0, 25);
    try { localStorage.setItem(vodRecentsKey(), JSON.stringify(next)); } catch { /* noop */ }
  }

  function clearVodRecents() {
    try { localStorage.removeItem(vodRecentsKey()); } catch { /* noop */ }
    if (state.vodLibraryId === "__VOD_RECENT__") {
      state.vodItems = [];
      state.vodTotal = 0;
      renderVodList();
    }
    renderVodToolbar();
  }

  function removeVodRecent(itemId, cardEl) {
    const next = getVodRecents().filter((r) => String(r.Id) !== String(itemId));
    try {
      if (next.length) localStorage.setItem(vodRecentsKey(), JSON.stringify(next));
      else localStorage.removeItem(vodRecentsKey());
    } catch { /* noop */ }
    state.vodItems = state.vodItems.filter((i) => String(i.Id) !== String(itemId));
    state.vodTotal = next.length;
    if (cardEl && next.length > 0) {
      cardEl.remove();
      const countEl = rootEl?.querySelector("#lf-vod-count");
      if (countEl) {
        const n = Number(state.vodTotal || 0);
        countEl.textContent = `${n.toLocaleString()} title${n === 1 ? "" : "s"}`;
      }
    } else {
      renderVodList();
    }
    renderVodToolbar();
  }

  function vodFavsKey() {
    const api = getApi();
    const uid = api?.getCurrentUserId?.() || "anon";
    const key = resolveStorageSourceKey(state.activeSourceId);
    const src = key ? `:${key}` : "";
    return `jellylive:vod-favs:${uid}${src}`;
  }

  function vodViewModeKey() {
    const api = getApi();
    const uid = api?.getCurrentUserId?.() || "anon";
    return `jellylive:vod-view:${uid}`;
  }

  function getVodViewMode() {
    try {
      const val = localStorage.getItem(vodViewModeKey());
      return val === "list" || val === "compact" ? val : "grid";
    } catch {
      return "grid";
    }
  }

  function applyVodViewMode(mode) {
    const resolved = mode === "list" || mode === "compact" ? mode : "grid";
    const listEl = rootEl?.querySelector("#lf-vod-list");
    if (listEl) {
      listEl.classList.remove("lf-vod-grid", "lf-vod-list", "lf-vod-compact");
      listEl.classList.add(`lf-vod-${resolved}`);
    }
    if (rootEl) {
      for (const btn of rootEl.querySelectorAll(".lf-vod-view-btn")) {
        const active = btn.dataset.vodView === resolved;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", active ? "true" : "false");
      }
    }
  }

  function setVodViewMode(mode) {
    const resolved = mode === "list" || mode === "compact" ? mode : "grid";
    try {
      localStorage.setItem(vodViewModeKey(), resolved);
    } catch { /* noop */ }
    applyVodViewMode(resolved);
  }

  function liveViewModeKey() {
    const api = getApi();
    const uid = api?.getCurrentUserId?.() || "anon";
    return `jellylive:live-view:${uid}`;
  }

  function getLiveViewMode() {
    try {
      const val = localStorage.getItem(liveViewModeKey());
      return val === "compact" || val === "grid" ? val : "list";
    } catch {
      return "list";
    }
  }

  function applyLiveViewMode(mode) {
    const resolved = mode === "compact" || mode === "grid" ? mode : "list";
    const wrap = rootEl?.querySelector("#lf-channels");
    if (wrap) {
      wrap.classList.remove("lf-ch-list", "lf-ch-compact", "lf-ch-grid");
      wrap.classList.add(`lf-ch-${resolved}`);
    }
    if (rootEl) {
      for (const btn of rootEl.querySelectorAll(".lf-live-view-btn")) {
        const active = btn.dataset.liveView === resolved;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", active ? "true" : "false");
      }
    }
  }

  function setLiveViewMode(mode) {
    const resolved = mode === "compact" || mode === "grid" ? mode : "list";
    try {
      localStorage.setItem(liveViewModeKey(), resolved);
    } catch { /* noop */ }
    applyLiveViewMode(resolved);
  }

  function resolveStorageSourceKey(sourceId) {
    const id = sourceId || state.activeSourceId;
    if (!id || id === "__JELLYFIN__") return "";
    const match = state.sources.find((s) => String(s.id ?? s.Id) === String(id));
    return String(match?.baseSourceId ?? match?.BaseSourceId ?? id);
  }

  function liveFavsKey(sourceId) {
    const api = getApi();
    const uid = api?.getCurrentUserId?.() || "anon";
    const key = resolveStorageSourceKey(sourceId) || sourceId || state.activeSourceId;
    return `jellylive:live-favs:${uid}:${key}`;
  }

  function getLiveFavSet(sourceId) {
    try {
      const raw = localStorage.getItem(liveFavsKey(sourceId));
      const arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr.map(String) : []);
    } catch {
      return new Set();
    }
  }

  function toggleLiveFav(sourceId, channelId) {
    const set = getLiveFavSet(sourceId);
    const id = String(channelId);
    const added = !set.has(id);
    if (added) set.add(id);
    else set.delete(id);
    try {
      localStorage.setItem(liveFavsKey(sourceId), JSON.stringify([...set]));
    } catch { /* noop */ }
    return added;
  }

  function getVodFavs() {
    try {
      const raw = localStorage.getItem(vodFavsKey());
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  function isVodFav(itemId) {
    return getVodFavs().some((f) => String(f.Id) === String(itemId));
  }

  function toggleVodFav(item) {
    if (!item?.Id) return false;
    const favs = getVodFavs();
    const idx = favs.findIndex((f) => String(f.Id) === String(item.Id));
    let added;
    if (idx >= 0) {
      favs.splice(idx, 1);
      added = false;
    } else {
      favs.unshift({
        Id: item.Id,
        Name: item.Name || "Untitled",
        Type: item.Type || "Movie",
        ProductionYear: item.ProductionYear || "",
        CommunityRating: item.CommunityRating ?? null,
        Overview: item.Overview || "",
        ImageTags: item.ImageTags || null,
        __sourceId: item.__sourceId || null,
        __posterUrl: item.__posterUrl || "",
        __ext: item.__ext || "mp4",
      });
      added = true;
    }
    try { localStorage.setItem(vodFavsKey(), JSON.stringify(favs.slice(0, 200))); } catch { /* noop */ }
    if (state.vodLibraryId === "__VOD_FAV__") {
      state.vodItems = favs;
      state.vodTotal = favs.length;
      renderVodList();
    }
    renderVodToolbar();
    return added;
  }

  function uiSettingsKey() {
    const api = getApi();
    const uid = api?.getCurrentUserId?.() || "anon";
    return `jellylive:ui-settings:${uid}`;
  }

  const PLAYER_MODES = new Set(["native", "custom", "vlc", "mpv", "iina", "m3u", "custom-url"]);
  function normalizePlayerMode(val) {
    const s = String(val || "native").toLowerCase();
    return PLAYER_MODES.has(s) ? s : "native";
  }

  function isExternalPlayerMode(mode = state.playerMode) {
    return mode === "vlc" || mode === "mpv" || mode === "iina" || mode === "m3u" || mode === "custom-url";
  }

  function launchExternalPlayer(mode, url, title = "Stream") {
    if (!url) return false;
    if (mode === "custom-url") {
      const tpl = String(state.customExternalPlayerUrl || "").trim();
      if (!tpl) {
        try { showToast("Set a Custom URL template in Settings first (e.g. vlc://{url}).", "info"); } catch { /* noop */ }
        return false;
      }
      const target = tpl
        .replace(/\{encoded_url\}/gi, encodeURIComponent(url))
        .replace(/\{url\}/gi, url);
      try { window.location.href = target; } catch { /* noop */ }
      try { showToast(`Opening "${title}" in external player…`, "info"); } catch { /* noop */ }
      return true;
    }
    if (mode === "vlc") {
      try { window.location.href = `vlc://${url}`; } catch { /* noop */ }
      try { showToast(`Opening "${title}" in VLC…`, "info"); } catch { /* noop */ }
      return true;
    }
    if (mode === "mpv") {
      try { window.location.href = `mpv://${url}`; } catch { /* noop */ }
      try { showToast(`Opening "${title}" in mpv…`, "info"); } catch { /* noop */ }
      return true;
    }
    if (mode === "iina") {
      try { window.location.href = `iina://weblink?url=${encodeURIComponent(url)}`; } catch { /* noop */ }
      try { showToast(`Opening "${title}" in IINA…`, "info"); } catch { /* noop */ }
      return true;
    }
    if (mode === "m3u") {
      const m3uText = `#EXTM3U\n#EXTINF:-1,${String(title).replace(/[\r\n]+/g, " ")}\n${url}\n`;
      try {
        const blob = new Blob([m3uText], { type: "audio/x-mpegurl" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `${String(title).replace(/[^a-z0-9_-]+/gi, "_").slice(0, 48) || "stream"}.m3u`;
        document.body.append(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      } catch { /* noop */ }
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(url).catch(() => {});
      }
      try { showToast(`Saved .m3u & copied URL for "${title}".`, "info"); } catch { /* noop */ }
      return true;
    }
    return false;
  }

  function loadStoredUiSettings(fallback) {
    try {
      const raw = localStorage.getItem(uiSettingsKey());
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return fallback;
      const parsedHours = Number(parsed.epgHours);
      const validEpgHours = [6, 12, 24].includes(parsedHours) ? parsedHours : (fallback.epgHours || 12);
      const parsedTheme = String(parsed.theme || fallback.theme || "inherit").toLowerCase();
      const rawPlayer = String(parsed.playerMode || fallback.playerMode || "native").toLowerCase();
      const parsedPlayer = ["native", "custom", "vlc", "mpv", "iina", "m3u", "custom-url"].includes(rawPlayer) ? rawPlayer : "native";
      return {
        defaultTab: String(parsed.defaultTab || fallback.defaultTab || TAB_LIVE).toLowerCase(),
        showVodTab: typeof parsed.showVodTab === "boolean" ? parsed.showVodTab : fallback.showVodTab,
        vodLibraryMode: String(parsed.vodLibraryMode || fallback.vodLibraryMode || "iptv_only").toLowerCase(),
        customVodLibraries: typeof parsed.customVodLibraries === "string" ? parsed.customVodLibraries : fallback.customVodLibraries,
        showEpgTab: typeof parsed.showEpgTab === "boolean" ? parsed.showEpgTab : fallback.showEpgTab,
        epgHours: validEpgHours,
        theme: THEME_IDS.has(parsedTheme) ? parsedTheme : "inherit",
        playerMode: parsedPlayer,
        customExternalPlayerUrl: typeof parsed.customExternalPlayerUrl === "string"
          ? parsed.customExternalPlayerUrl
          : (typeof fallback.customExternalPlayerUrl === "string" ? fallback.customExternalPlayerUrl : ""),
      };
    } catch {
      return fallback;
    }
  }

  function saveStoredUiSettings(prefs) {
    try {
      localStorage.setItem(uiSettingsKey(), JSON.stringify(prefs));
    } catch {
      /* ignore */
    }
  }

  function applyUiSettings(prefs, { applyDefaultTab = false } = {}) {
    state.defaultTab = (prefs.defaultTab || TAB_LIVE).toLowerCase();
    state.showVodTab = prefs.showVodTab !== false;
    state.showEpgTab = prefs.showEpgTab !== false;
    const nextEpgHours = [6, 12, 24].includes(Number(prefs.epgHours)) ? Number(prefs.epgHours) : 12;
    const epgHoursChanged = nextEpgHours !== state.epgHours;
    state.epgHours = nextEpgHours;
    const nextTheme = String(prefs.theme || "inherit").toLowerCase();
    state.theme = THEME_IDS.has(nextTheme) ? nextTheme : "inherit";
    state.playerMode = normalizePlayerMode(prefs.playerMode);
    if (typeof prefs.customExternalPlayerUrl === "string") {
      state.customExternalPlayerUrl = prefs.customExternalPlayerUrl;
    }
    syncVideoPlayerMode();
    syncThemeFromJellyfin(state.theme);

    const nextVodMode = (prefs.vodLibraryMode || "iptv_only").toLowerCase();
    const nextCustomVod = prefs.customVodLibraries || "";
    const vodSettingsChanged =
      nextVodMode !== state.vodLibraryMode || nextCustomVod !== state.customVodLibraries;
    if (vodSettingsChanged) {
      state.vodLibraryMode = nextVodMode;
      state.customVodLibraries = nextCustomVod;
      state.vodLibraries = [];
      state.vodLibraryId = null;
      state.vodItems = [];
      state.vodTotal = 0;
      state.vodStartIndex = 0;
      state.selectedVodId = null;
      const vodGrid = rootEl?.querySelector("#lf-vod-grid");
      if (vodGrid) vodGrid.innerHTML = "";
    }

    const vodTabBtn = rootEl?.querySelector('.lf-tab[data-tab="vod"]');
    const epgTabBtn = rootEl?.querySelector('.lf-tab[data-tab="epg"]');
    if (vodTabBtn) vodTabBtn.hidden = !state.showVodTab;
    if (epgTabBtn) epgTabBtn.hidden = !state.showEpgTab;

    const activeAllowed =
      state.activeTab === TAB_LIVE ||
      (state.activeTab === TAB_VOD && state.showVodTab) ||
      (state.activeTab === TAB_EPG && state.showEpgTab);

    let targetTab = state.activeTab;
    if (applyDefaultTab || !activeAllowed) {
      targetTab = TAB_LIVE;
      if (state.defaultTab === TAB_VOD && state.showVodTab) targetTab = TAB_VOD;
      else if (state.defaultTab === TAB_EPG && state.showEpgTab) targetTab = TAB_EPG;
    }

    if (targetTab !== state.activeTab) {
      switchTab(targetTab);
    } else if (targetTab === TAB_VOD && vodSettingsChanged) {
      void loadVodItems(true);
    } else if (targetTab === TAB_EPG && epgHoursChanged) {
      void renderEpgGrid();
    }
  }

  function syncSettingsModalControls() {
    if (!settingsModalEl) return;
    const showVod = settingsModalEl.querySelector("#lf-set-show-vod").checked;
    const showEpg = settingsModalEl.querySelector("#lf-set-show-epg").checked;
    const mode = settingsModalEl.querySelector("#lf-set-vod-mode").value || "iptv_only";
    settingsModalEl.querySelector("#lf-set-vod-mode-wrap").hidden = !showVod;
    settingsModalEl.querySelector("#lf-set-custom-vod-wrap").hidden = !(showVod && mode === "custom");
    settingsModalEl.querySelector("#lf-set-epg-hours-wrap").hidden = !showEpg;

    const defSel = settingsModalEl.querySelector("#lf-set-default-tab");
    const vodOpt = defSel.querySelector('option[value="vod"]');
    const epgOpt = defSel.querySelector('option[value="epg"]');
    if (vodOpt) vodOpt.disabled = !showVod;
    if (epgOpt) epgOpt.disabled = !showEpg;
    if ((defSel.value === TAB_VOD && !showVod) || (defSel.value === TAB_EPG && !showEpg)) {
      defSel.value = TAB_LIVE;
    }

    const modeSelect = settingsModalEl.querySelector("#lf-set-player-mode");
    const extWrap = settingsModalEl.querySelector("#lf-set-external-url-wrap");
    const hintEl = settingsModalEl.querySelector("#lf-set-player-hint");
    if (modeSelect && extWrap) {
      const m = normalizePlayerMode(modeSelect.value);
      extWrap.hidden = m !== "custom-url";
      if (hintEl) {
        if (m === "native") {
          hintEl.textContent = "Uses Jellyfin's player for Jellyfin items, or browser native controls for direct IPTV sources.";
        } else if (m === "custom") {
          hintEl.textContent = "Plays inline with Favorites, Bookmark, Quality, Playback Info, live time-shift, and double-tap seek.";
        } else if (m === "m3u") {
          hintEl.textContent = "Best desktop fallback: downloads a .m3u playlist (opens in VLC, mpv, PotPlayer, Kodi) and copies the stream URL.";
        } else {
          hintEl.textContent = "Mobile: vlc:// and iina:// open natively if installed. Desktop: requires a registered OS URL protocol handler — if nothing opens, use Download .m3u / Copy URL.";
        }
      }
    }
  }

  const EPG_REFRESH_DEFAULT_HINT = "Triggers Jellyfin Guide refresh (admins) and reloads EPG listings.";

  function renderActivityPill() {
    const pill = rootEl?.querySelector("#lf-activity-pill");
    if (!pill) return;
    const textEl = pill.querySelector(".lf-activity-text");
    const active = Array.from(state.activities.values());
    if (active.length > 0) {
      const primary = active[0];
      const suffix = active.length > 1 ? ` (+${active.length - 1})` : "";
      pill.hidden = false;
      pill.className = "lf-activity-pill running";
      if (textEl) textEl.textContent = `${primary.text}${suffix}`;
      pill.title = active.map((a) => a.detail || a.text).join(" · ");
      return;
    }
    if (state.activityFlash.text) {
      pill.hidden = false;
      pill.className = `lf-activity-pill${state.activityFlash.tone ? ` ${state.activityFlash.tone}` : ""}`;
      if (textEl) textEl.textContent = state.activityFlash.text;
      pill.title = state.activityFlash.detail || state.activityFlash.text;
      return;
    }
    pill.hidden = true;
    pill.className = "lf-activity-pill";
    if (textEl) textEl.textContent = "";
    pill.title = "";
  }

  function setActivity(id, text, detail = text) {
    if (state.activityFlash.timer) {
      window.clearTimeout(state.activityFlash.timer);
      state.activityFlash.timer = null;
    }
    state.activityFlash.text = "";
    state.activityFlash.detail = "";
    state.activityFlash.tone = "";
    state.activities.set(id, { text, detail });
    renderActivityPill();
  }

  function clearActivity(id, doneText = "", tone = "ok", autoHideMs = 4000, doneDetail = doneText) {
    state.activities.delete(id);
    if (state.activityFlash.timer) {
      window.clearTimeout(state.activityFlash.timer);
      state.activityFlash.timer = null;
    }
    if (state.activities.size === 0 && doneText) {
      state.activityFlash.text = doneText;
      state.activityFlash.detail = doneDetail || doneText;
      state.activityFlash.tone = tone;
      if (autoHideMs > 0) {
        state.activityFlash.timer = window.setTimeout(() => {
          state.activityFlash.text = "";
          state.activityFlash.detail = "";
          state.activityFlash.tone = "";
          state.activityFlash.timer = null;
          renderActivityPill();
        }, autoHideMs);
      }
    }
    renderActivityPill();
  }

  function renderEpgRefreshUi() {
    const r = state.epgRefresh;
    const btn = settingsModalEl?.querySelector("#lf-set-refresh-epg");
    const statusEl = settingsModalEl?.querySelector("#lf-set-refresh-epg-status");
    if (btn) btn.disabled = Boolean(r.running);
    if (statusEl) {
      statusEl.className = r.tone ? `lf-settings-status ${r.tone}` : "lf-settings-status";
      statusEl.textContent = r.statusText || EPG_REFRESH_DEFAULT_HINT;
    }
  }

  function setEpgRefreshState({ running, pillText, statusText, tone = "", autoHideMs = 0 }) {
    const r = state.epgRefresh;
    if (typeof running === "boolean") r.running = running;
    if (statusText !== undefined) r.statusText = statusText;
    r.tone = tone;
    renderEpgRefreshUi();
    if (r.running) {
      setActivity("epg-refresh", pillText || "EPG…", statusText || pillText || "Refreshing EPG…");
    } else {
      clearActivity("epg-refresh", pillText || "", tone, autoHideMs, statusText || pillText || "");
    }
  }

  function selectSettingsThemeSwatch(themeId) {
    if (!settingsModalEl) return;
    const activeId = THEME_IDS.has(themeId) ? themeId : "inherit";
    settingsModalEl.dataset.selectedTheme = activeId;
    for (const btn of settingsModalEl.querySelectorAll(".lf-theme-swatch")) {
      const isSelected = btn.dataset.theme === activeId;
      btn.classList.toggle("active", isSelected);
      btn.setAttribute("aria-pressed", isSelected ? "true" : "false");
    }
    syncThemeFromJellyfin(activeId);
  }

  function openSettingsModal() {
    if (!settingsModalEl) return;
    const verEl = settingsModalEl.querySelector("#lf-set-version");
    if (verEl) verEl.textContent = state.version ? `JellyLive v${state.version}` : "";
    syncThemeFromJellyfin(state.theme);
    selectSettingsThemeSwatch(state.theme || "inherit");
    settingsModalEl.querySelector("#lf-set-default-tab").value = state.defaultTab || TAB_LIVE;
    settingsModalEl.querySelector("#lf-set-show-vod").checked = state.showVodTab !== false;
    settingsModalEl.querySelector("#lf-set-vod-mode").value = state.vodLibraryMode || "iptv_only";
    settingsModalEl.querySelector("#lf-set-custom-vod").value = state.customVodLibraries || "";
    settingsModalEl.querySelector("#lf-set-show-epg").checked = state.showEpgTab !== false;
    settingsModalEl.querySelector("#lf-set-epg-hours").value = String(state.epgHours || 12);
    settingsModalEl.querySelector("#lf-set-player-mode").value = normalizePlayerMode(state.playerMode);
    const extUrlInput = settingsModalEl.querySelector("#lf-set-external-url");
    if (extUrlInput) extUrlInput.value = state.customExternalPlayerUrl || "";
    if (!state.epgRefresh.running && !state.activityFlash.text) {
      state.epgRefresh.statusText = "";
      state.epgRefresh.tone = "";
    }
    renderEpgRefreshUi();
    syncRecentsClearUi();
    syncSettingsModalControls();
    settingsModalEl.hidden = false;
  }

  function closeSettingsModal() {
    if (settingsModalEl) {
      settingsModalEl.hidden = true;
      // Revert any unsaved live theme preview back to the saved theme
      syncThemeFromJellyfin(state.theme);
    }
  }

  async function pollGuideTaskUntilDone(taskId) {
    // Poll until RefreshGuide finishes (up to 15 minutes safety ceiling)
    const deadline = Date.now() + 900000;
    let consecutiveErrors = 0;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 2000));
      try {
        const cur = await apiJson(`ScheduledTasks/${encodeURIComponent(taskId)}`);
        consecutiveErrors = 0;
        if (!cur || cur.State !== "Running") {
          return true;
        }
        const pct = Number.isFinite(cur.CurrentProgressPercentage)
          ? Math.round(cur.CurrentProgressPercentage)
          : null;
        setEpgRefreshState({
          running: true,
          pillText: pct !== null ? `EPG ${pct}%` : "EPG…",
          statusText: pct !== null ? `Refreshing Jellyfin guide (${pct}%)…` : "Refreshing Jellyfin guide…",
        });
      } catch {
        consecutiveErrors += 1;
        if (consecutiveErrors >= 5) return false;
      }
    }
    return false;
  }

  async function reloadVisibleEpgViews() {
    try {
      const res = await apiJson("JellyLive/refresh-epg", { method: "POST" });
      if (res && typeof res.programCount === "number") {
        state.hasFallbackEpg = res.programCount > 0;
      }
    } catch {
      /* ignore */
    }
    const reloadTasks = [];
    if (state.activeTab === TAB_EPG) {
      reloadTasks.push(renderEpgGrid(state.epgLimit, true));
    }
    if (state.selectedChannelId) {
      const ch = state.channels.find((c) => c.Id === state.selectedChannelId);
      if (ch) reloadTasks.push(loadChannelEpg(ch));
    }
    if (reloadTasks.length) {
      await Promise.allSettled(reloadTasks);
    }
  }

  async function watchRunningGuideTaskIfAny() {
    if (state.epgRefresh.running) return;
    try {
      const me = await apiJson("Users/Me");
      if (!me?.Policy?.IsAdministrator) return;
      const tasks = await apiJson("ScheduledTasks");
      const guideTask = Array.isArray(tasks)
        ? tasks.find((t) => t?.Key === "RefreshGuide" || normalizeName(t?.Name) === "refresh guide")
        : null;
      if (!guideTask?.Id || guideTask.State !== "Running") return;

      const pct = Number.isFinite(guideTask.CurrentProgressPercentage)
        ? Math.round(guideTask.CurrentProgressPercentage)
        : null;
      setEpgRefreshState({
        running: true,
        pillText: pct !== null ? `EPG ${pct}%` : "EPG…",
        statusText: pct !== null ? `Refreshing Jellyfin guide (${pct}%)…` : "Refreshing Jellyfin guide…",
      });
      const finished = await pollGuideTaskUntilDone(guideTask.Id);
      setEpgRefreshState({
        running: true,
        pillText: "EPG reload…",
        statusText: "Reloading EPG listings…",
      });
      await reloadVisibleEpgViews();
      setEpgRefreshState({
        running: false,
        pillText: finished ? "EPG updated" : "EPG running",
        statusText: finished
          ? "Jellyfin guide and EPG listings updated."
          : "Jellyfin guide refresh is still running on the server - listings refreshed.",
        tone: "ok",
        autoHideMs: 4500,
      });
    } catch {
      /* ignore */
    }
  }

  async function refreshEpgNow() {
    if (state.epgRefresh.running) return;

    setEpgRefreshState({
      running: true,
      pillText: "EPG…",
      statusText: "Starting EPG refresh…",
      tone: "",
    });
    let triggeredGuideTask = false;
    let guideFinished = false;

    try {
      // 1. If current user is an admin, trigger Jellyfin's built-in Refresh Guide scheduled task
      let isAdmin = false;
      try {
        const me = await apiJson("Users/Me");
        isAdmin = Boolean(me?.Policy?.IsAdministrator);
      } catch {
        isAdmin = false;
      }

      if (isAdmin) {
        try {
          const tasks = await apiJson("ScheduledTasks");
          const guideTask = Array.isArray(tasks)
            ? tasks.find((t) => t?.Key === "RefreshGuide" || normalizeName(t?.Name) === "refresh guide")
            : null;
          if (guideTask?.Id) {
            if (guideTask.State !== "Running") {
              await apiJson(`ScheduledTasks/Running/${encodeURIComponent(guideTask.Id)}`, { method: "POST" });
            }
            triggeredGuideTask = true;
            setEpgRefreshState({
              running: true,
              pillText: "EPG 0%",
              statusText: "Refreshing Jellyfin guide…",
            });
            guideFinished = await pollGuideTaskUntilDone(guideTask.Id);
          }
        } catch {
          // Non-fatal: continue with fallback XMLTV refresh and UI reload
        }
      }

      // 2. Refresh JellyLive fallback XMLTV cache & reload currently visible EPG views
      setEpgRefreshState({
        running: true,
        pillText: "EPG reload…",
        statusText: "Reloading EPG listings…",
      });
      await reloadVisibleEpgViews();

      if (triggeredGuideTask && !guideFinished) {
        setEpgRefreshState({
          running: false,
          pillText: "EPG running",
          statusText: "Jellyfin guide refresh is still running on the server - listings refreshed.",
          tone: "ok",
          autoHideMs: 6000,
        });
      } else if (triggeredGuideTask) {
        setEpgRefreshState({
          running: false,
          pillText: "EPG updated",
          statusText: "Jellyfin guide and EPG listings updated.",
          tone: "ok",
          autoHideMs: 4500,
        });
      } else {
        setEpgRefreshState({
          running: false,
          pillText: "EPG updated",
          statusText: "EPG listings reloaded.",
          tone: "ok",
          autoHideMs: 4500,
        });
      }
    } catch (err) {
      setEpgRefreshState({
        running: false,
        pillText: "EPG failed",
        statusText: `EPG refresh failed: ${err?.message || "unknown error"}`,
        tone: "err",
        autoHideMs: 6000,
      });
    }
  }

  function getRecents() {
    try {
      const raw = localStorage.getItem(recentsKey());
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  function getVisibleRecents() {
    if (!Array.isArray(state.channels) || state.channels.length === 0) return [];
    const available = new Set(state.channels.map((ch) => String(ch.Id)));
    return getRecents().filter((id) => available.has(String(id)));
  }

  function syncUserState(path, method = "POST", body = null) {
    const api = getApi();
    if (!api?.getCurrentUserId?.()) return;
    const opts = { method };
    if (body !== null) {
      opts.headers = { "Content-Type": "application/json" };
      opts.body = JSON.stringify(body);
    }
    opts.silent = true;
    apiJson(path, opts).catch(() => {});
  }

  function pushRecent(channelId) {
    const list = [channelId, ...getRecents().filter((id) => id !== channelId)].slice(0, 25);
    try {
      localStorage.setItem(recentsKey(), JSON.stringify(list));
    } catch {
      /* ignore */
    }
    syncUserState("JellyLive/user-state/recents", "POST", { itemId: String(channelId) });
  }

  function syncRecentsClearUi(justCleared = false) {
    const count = getVisibleRecents().length;
    const modalBtn = settingsModalEl?.querySelector("#lf-set-clear-recents");
    const modalStatus = settingsModalEl?.querySelector("#lf-set-clear-recents-status");
    if (modalBtn) {
      modalBtn.disabled = count === 0;
      modalBtn.textContent = count > 0 ? `Clear Recently Watched (${count})` : "Clear Recently Watched";
    }
    if (modalStatus) {
      if (justCleared) {
        modalStatus.className = "lf-settings-status ok";
        modalStatus.textContent = "Recently watched history cleared.";
      } else {
        modalStatus.className = "lf-settings-status";
        modalStatus.textContent = count > 0
          ? `${count} channel(s) stored in your local history.`
          : "Your recently watched history is empty.";
      }
    }
    const hdrBtn = rootEl?.querySelector("#lf-clear-recents-btn");
    const hdrBadge = rootEl?.querySelector("#lf-clear-recents-count");
    const countLabel = rootEl?.querySelector("#lf-ch-count");
    const showClearAll = state.selectedCategory === CAT_RECENT && count > 0;
    if (hdrBtn) hdrBtn.hidden = !showClearAll;
    if (hdrBadge) hdrBadge.textContent = String(count);
    if (countLabel) countLabel.hidden = showClearAll;
  }

  function removeRecent(channelId, rowEl) {
    const list = getRecents().filter((id) => id !== channelId);
    try {
      if (list.length) {
        localStorage.setItem(recentsKey(), JSON.stringify(list));
      } else {
        localStorage.removeItem(recentsKey());
      }
    } catch {
      /* ignore */
    }
    syncUserState(`JellyLive/user-state/recents/${encodeURIComponent(channelId)}`, "DELETE");
    if (rowEl && list.length > 0) {
      rowEl.remove();
      const countLabel = rootEl?.querySelector("#lf-ch-count");
      if (countLabel) {
        const remaining = rootEl?.querySelectorAll("#lf-channels .lf-ch-item").length ?? list.length;
        countLabel.textContent = `${remaining.toLocaleString()} ch`;
      }
    } else if (state.selectedCategory === CAT_RECENT) {
      renderChannels(CHANNELS_PAGE_SIZE);
    }
    renderCategories();
    if (state.activeTab === TAB_EPG && state.selectedCategory === CAT_RECENT) {
      void renderEpgGrid(EPG_PAGE_SIZE);
    }
    syncRecentsClearUi(list.length === 0);
  }

  function clearRecents() {
    try {
      localStorage.removeItem(recentsKey());
    } catch {
      /* ignore */
    }
    syncUserState("JellyLive/user-state/recents", "DELETE");
    renderCategories();
    if (state.selectedCategory === CAT_RECENT) {
      renderChannels(CHANNELS_PAGE_SIZE);
      if (state.activeTab === TAB_EPG) void renderEpgGrid(EPG_PAGE_SIZE);
    }
    syncRecentsClearUi(true);
    clearActivity("clear-recents", "History cleared", "ok", 2800, "Recently watched history cleared.");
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
        s.src = "https://cdn.jsdelivr.net/npm/mpegts.js@1.7.3/dist/mpegts.min.js";
        s.onload = () => resolve(window.mpegts || null);
        s.onerror = () => resolve(null);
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
        s.src = "https://cdn.jsdelivr.net/npm/hls.js@1.5.18/dist/hls.min.js";
        s.onload = () => resolve(window.Hls || null);
        s.onerror = () => resolve(null);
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
        backBufferLength: 30,
        manifestLoadingTimeOut: 12000,
        manifestLoadingMaxRetry: 1,
        levelLoadingTimeOut: 12000,
        levelLoadingMaxRetry: 1,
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
        if (data.type === HlsCtor.ErrorTypes.NETWORK_ERROR && !hardFail && networkRetries < 2) {
          networkRetries++;
          hls.startLoad();
        } else if (data.type === HlsCtor.ErrorTypes.MEDIA_ERROR && mediaRetries < 2) {
          mediaRetries++;
          hls.recoverMediaError();
        } else {
          const detail = httpCode ? `HTTP ${httpCode}` : (data.details || "stream unavailable");
          void teardownSession(hlsKey, sessionKey, videoEl).then(() => {
            onStatus(`Stream failed (${detail}). Pick another title or click to retry.`);
          });
        }
      });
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
    if (!text) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    el.textContent = text;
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
        const token = api?.accessToken?.() || "";
        const streamUrl = api.getUrl(
          `JellyLive/stream/${encodeURIComponent(channel.__sourceId)}/live/${encodeURIComponent(channel.Id)}`,
          { ApiKey: token }
        );
        if (isExternalPlayerMode()) {
          const absUrl = new URL(streamUrl, window.location.href).href;
          launchExternalPlayer(state.playerMode, absUrl, channel.Name);
        }
        const tsUrl = api.getUrl(
          `JellyLive/stream/${encodeURIComponent(channel.__sourceId)}/live/${encodeURIComponent(channel.Id)}`,
          { ApiKey: token, ext: "ts" }
        );
        const playWithMpegts = async () => {
          const mpegts = await ensureMpegtsJs();
          if (!mpegts?.isSupported?.()) {
            setPlayerStatus(`Stream failed (HLS & MPEG-TS unavailable). Pick another channel.`);
            return;
          }
          if (state.hls) { try { state.hls.destroy(); } catch {} state.hls = null; }
          const player = mpegts.createPlayer({ type: "mpegts", isLive: true, url: tsUrl });
          state.mpegts = player;
          player.attachMediaElement(videoEl);
          player.load();
          player.on(mpegts.Events.ERROR, () => {
            setPlayerStatus(`Stream failed (MPEG-TS error). Pick another channel or retry.`);
          });
          videoEl.play().catch(() => {});
          setPlayerStatus("");
        };
        const HlsCtor = await ensureHlsJs();
        if (HlsCtor && HlsCtor.isSupported()) {
          const hls = new HlsCtor({ enableWorker: true, lowLatencyMode: true });
          state.hls = hls;
          hls.on(HlsCtor.Events.MANIFEST_PARSED, () => {
            setPlayerStatus("");
            videoEl.play().catch(() => {});
          });
          let triedFallback = false;
          hls.on(HlsCtor.Events.ERROR, (_, data) => {
            if (data?.fatal) {
              if (!triedFallback) {
                triedFallback = true;
                setPlayerStatus(`Retrying ${channel.Name} via MPEG-TS…`);
                void playWithMpegts();
              } else {
                setPlayerStatus(`Stream failed (${data.details || "unavailable"}). Pick another channel or retry.`);
              }
            }
          });
          hls.loadSource(streamUrl);
          hls.attachMedia(videoEl);
        } else {
          await playWithMpegts();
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
        const nowIso = new Date().toISOString();
        const data = await apiJson(
          `LiveTv/Programs?ChannelIds=${encodeURIComponent(channel.Id)}&UserId=${encodeURIComponent(userId)}&MinEndDate=${encodeURIComponent(nowIso)}&Limit=6&SortBy=StartDate`
        );
        if (reqId !== state.epgRequestId) return;
        items = filterRealEpgPrograms(channel, data?.Items || []);
      }
      if (!items.length && state.hasFallbackEpg && channel.Name) {
        const fb = await apiJson(`JellyLive/epg?names=${encodeURIComponent(channel.Name)}`).catch(() => null);
        const fbList = fb?.programsByKey?.[channel.Name] || [];
        items = filterRealEpgPrograms(
          channel,
          fbList.map((p) => ({
            Name: p.Title ?? p.title,
            Overview: p.Overview ?? p.overview,
            StartDate: p.StartDate ?? p.startDate,
            EndDate: p.EndDate ?? p.endDate,
          }))
        );
      }
      if (!items.length) {
        listEl.innerHTML = `<div class="lf-epg-row"><span class="lf-epg-time">EPG</span><span>No upcoming program guide available for this channel.</span></div>`;
        return;
      }
      listEl.replaceChildren();
      items.forEach((p, idx) => {
        const row = document.createElement("div");
        row.className = `lf-epg-row${idx === 0 ? " now" : ""}`;
        const time = document.createElement("div");
        time.className = "lf-epg-time";
        time.textContent = `${formatTime(p.StartDate)} – ${formatTime(p.EndDate)}`;
        const info = document.createElement("div");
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

  function channelMatchesQuery(ch, q) {
    if (!q) return true;
    return (
      (ch.Name || "").toLowerCase().includes(q) ||
      String(ch.ChannelNumber || ch.Number || "").toLowerCase().includes(q) ||
      (ch.CurrentProgram?.Name || "").toLowerCase().includes(q) ||
      (ch.__category || "").toLowerCase().includes(q)
    );
  }

  function filteredChannels() {
    const q = state.search.trim().toLowerCase();
    const recents = state.selectedCategory === CAT_RECENT ? getRecents() : null;

    let list = state.channels.filter((ch) => {
      if (state.selectedCategory === CAT_FAV && !ch.UserData?.IsFavorite) return false;
      if (state.selectedCategory === CAT_RECENT && !recents.includes(ch.Id)) return false;
      if (
        state.selectedCategory !== CAT_ALL &&
        state.selectedCategory !== CAT_FAV &&
        state.selectedCategory !== CAT_RECENT &&
        ch.__category !== state.selectedCategory
      ) {
        return false;
      }
      return channelMatchesQuery(ch, q);
    });

    if (recents) {
      const order = new Map(recents.map((id, i) => [id, i]));
      list = list.sort((a, b) => (order.get(a.Id) ?? 999) - (order.get(b.Id) ?? 999));
    }
    return list;
  }

  function renderCategorySidebar(containerId) {
    const wrap = rootEl?.querySelector(containerId);
    if (!wrap) return;
    wrap.replaceChildren();

    const q = state.search.trim().toLowerCase();
    const matching = q ? state.channels.filter((ch) => channelMatchesQuery(ch, q)) : state.channels;
    const recentIds = new Set(getRecents());

    const counts = new Map();
    let favCount = 0;
    let recentCount = 0;
    for (const ch of matching) {
      counts.set(ch.__category, (counts.get(ch.__category) || 0) + 1);
      if (ch.UserData?.IsFavorite) favCount++;
      if (recentIds.has(ch.Id)) recentCount++;
    }

    const entries = [
      { id: CAT_ALL, label: "All Channels", count: matching.length },
      { id: CAT_FAV, label: "Favorites", icon: ICONS.starFilled, count: favCount },
      { id: CAT_RECENT, label: "Recently Watched", icon: ICONS.clock, count: recentCount },
    ];

    const seen = new Set();
    for (const cat of state.categories) {
      if (counts.has(cat)) {
        entries.push({ id: cat, label: cat, count: counts.get(cat) });
        seen.add(cat);
      }
    }
    for (const [cat, cnt] of [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      if (!seen.has(cat)) entries.push({ id: cat, label: cat, count: cnt });
    }

    const countEl = rootEl?.querySelector(
      containerId === "#lf-epg-categories" ? "#lf-epg-cat-count" : "#lf-cat-count"
    );
    if (countEl) countEl.textContent = counts.size.toLocaleString();

    for (const entry of entries) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `lf-cat-item${state.selectedCategory === entry.id ? " active" : ""}`;
      btn.innerHTML = `<span class="lf-cat-name"></span><span class="lf-cat-count"></span>`;
      const nameEl = btn.querySelector(".lf-cat-name");
      if (entry.icon) {
        nameEl.insertAdjacentHTML("beforeend", entry.icon);
        const lbl = document.createElement("span");
        lbl.textContent = entry.label;
        nameEl.append(lbl);
      } else {
        nameEl.textContent = entry.label;
      }
      btn.querySelector(".lf-cat-count").textContent = Number(entry.count || 0).toLocaleString();
      btn.addEventListener("click", () => {
        state.selectedCategory = entry.id;
        state.channelLimit = CHANNELS_PAGE_SIZE;
        state.epgLimit = EPG_PAGE_SIZE;
        renderCategories();
        renderChannels(CHANNELS_PAGE_SIZE);
        if (state.activeTab === TAB_EPG) void renderEpgGrid(EPG_PAGE_SIZE);
      });
      wrap.append(btn);
    }

    // Mobile category dropdown (replaces horizontal scrolling chips on <= 860px)
    const pane = wrap.closest(".lf-cats-pane");
    if (pane) {
      let sel = pane.querySelector(".lf-cat-mobile-select");
      if (!sel) {
        sel = document.createElement("select");
        sel.className = "lf-cat-mobile-select";
        sel.setAttribute("aria-label", "Select category");
        sel.addEventListener("change", () => {
          state.selectedCategory = sel.value;
          state.channelLimit = CHANNELS_PAGE_SIZE;
          state.epgLimit = EPG_PAGE_SIZE;
          renderCategories();
          renderChannels(CHANNELS_PAGE_SIZE);
          if (state.activeTab === TAB_EPG) void renderEpgGrid(EPG_PAGE_SIZE);
        });
        pane.append(sel);
      }
      sel.replaceChildren();
      for (const entry of entries) {
        const opt = document.createElement("option");
        opt.value = entry.id;
        opt.textContent = `${entry.label} (${entry.count})`;
        opt.selected = state.selectedCategory === entry.id;
        sel.append(opt);
      }
    }
  }

  function renderCategories() {
    renderCategorySidebar("#lf-categories");
    renderCategorySidebar("#lf-epg-categories");
  }

  const CHANNELS_PAGE_SIZE = 150;

  function updateActiveChannelHighlight(channelId) {
    const wrap = rootEl?.querySelector("#lf-channels");
    if (!wrap) return;
    for (const row of wrap.querySelectorAll(".lf-ch-item")) {
      row.classList.toggle("active", row.dataset.channelId === channelId);
    }
  }

  function renderChannels(limit = state.channelLimit) {
    const wrap = rootEl?.querySelector("#lf-channels");
    const countLabel = rootEl?.querySelector("#lf-ch-count");
    if (!wrap) return;

    const effectiveLimit = Number.isFinite(limit) && limit > 0 ? limit : CHANNELS_PAGE_SIZE;
    state.channelLimit = limit === Infinity ? Infinity : effectiveLimit;

    const list = filteredChannels();
    if (countLabel) countLabel.textContent = `${list.length.toLocaleString()} ch`;
    syncRecentsClearUi();
    wrap.replaceChildren();

    if (!list.length) {
      const empty = document.createElement("div");
      empty.style.padding = "1.5rem 0.75rem";
      empty.style.color = "var(--lf-muted)";
      empty.style.fontSize = "0.85rem";
      empty.textContent = "No channels match this filter.";
      wrap.append(empty);
      return;
    }

    const prevScrollTop = wrap.scrollTop;
    const api = getApi();
    const frag = document.createDocumentFragment();
    const visible = state.channelLimit === Infinity ? list : list.slice(0, state.channelLimit);
    for (const ch of visible) {
      const row = document.createElement("div");
      row.className = `lf-ch-item${state.selectedChannelId === ch.Id ? " active" : ""}`;
      row.dataset.channelId = ch.Id;
      row.setAttribute("role", "button");
      row.tabIndex = 0;

      const numEl = document.createElement("span");
      numEl.className = "lf-ch-num";
      numEl.textContent = ch.ChannelNumber || ch.Number || "-";

      let logoEl;
      if (ch.__logoUrl) {
        logoEl = document.createElement("img");
        logoEl.className = "lf-ch-logo";
        logoEl.loading = "lazy";
        logoEl.decoding = "async";
        logoEl.referrerPolicy = "no-referrer";
        logoEl.alt = "";
        logoEl.src = ch.__logoUrl;
        logoEl.addEventListener("error", () => {
          const fb = document.createElement("span");
          fb.className = "lf-ch-logo-fallback";
          fb.textContent = (ch.Name || "TV").slice(0, 3).toUpperCase();
          logoEl.replaceWith(fb);
        }, { once: true });
      } else if (ch.ImageTags?.Primary && api) {
        logoEl = document.createElement("img");
        logoEl.className = "lf-ch-logo";
        logoEl.loading = "lazy";
        logoEl.alt = "";
        logoEl.src = api.getUrl(`Items/${ch.Id}/Images/Primary`, { maxHeight: 56, tag: ch.ImageTags.Primary });
      } else {
        logoEl = document.createElement("span");
        logoEl.className = "lf-ch-logo-fallback";
        logoEl.textContent = (ch.Name || "TV").slice(0, 3).toUpperCase();
      }

      const meta = document.createElement("div");
      meta.className = "lf-ch-meta";
      const nameEl = document.createElement("div");
      nameEl.className = "lf-ch-name";
      nameEl.textContent = ch.Name || "Channel";

      const progEl = document.createElement("div");
      progEl.className = "lf-ch-prog";
      progEl.textContent = ch.CurrentProgram?.Name || ch.__category || "Live";

      meta.append(nameEl, progEl);

      const pct = programProgress(ch.CurrentProgram);
      if (pct > 0) {
        const track = document.createElement("div");
        track.className = "lf-progress-track";
        const bar = document.createElement("div");
        bar.className = "lf-progress-bar";
        bar.style.width = `${pct}%`;
        track.append(bar);
        meta.append(track);
      }

      const favBtn = document.createElement("button");
      favBtn.type = "button";
      const isFav = !!ch.UserData?.IsFavorite;
      favBtn.className = `lf-fav-btn${isFav ? " is-fav" : ""}`;
      favBtn.title = isFav ? "Remove favorite" : "Add to favorites";
      favBtn.innerHTML = isFav ? ICONS.starFilled : ICONS.star;
      favBtn.addEventListener("click", async (ev) => {
        ev.stopPropagation();
        if (ch.__sourceId) {
          const nextFav = toggleLiveFav(ch.__sourceId, ch.Id);
          ch.UserData = { ...(ch.UserData || {}), IsFavorite: nextFav };
          renderCategories();
          renderChannels();
          return;
        }
        const userId = api?.getCurrentUserId?.();
        if (!api || !userId) return;
        const nextFav = !ch.UserData?.IsFavorite;
        ch.UserData = { ...(ch.UserData || {}), IsFavorite: nextFav };
        renderCategories();
        renderChannels();
        try {
          await apiJson(`Users/${encodeURIComponent(userId)}/FavoriteItems/${encodeURIComponent(ch.Id)}`, {
            method: nextFav ? "POST" : "DELETE",
          });
        } catch {
          ch.UserData.IsFavorite = !nextFav;
          renderCategories();
          renderChannels();
        }
      });

      if (state.selectedCategory === CAT_RECENT) {
        const actions = document.createElement("span");
        actions.className = "lf-ch-actions";
        const rmBtn = document.createElement("button");
        rmBtn.type = "button";
        rmBtn.className = "lf-rm-btn";
        rmBtn.title = "Remove from recently watched";
        rmBtn.setAttribute("aria-label", `Remove ${ch.Name || "channel"} from recently watched`);
        rmBtn.textContent = "×";
        rmBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          removeRecent(ch.Id, row);
        });
        actions.append(favBtn, rmBtn);
        const lead = document.createElement("div");
        lead.className = "lf-ch-lead";
        lead.append(numEl, logoEl);
        row.append(lead, meta, actions);
      } else {
        const lead = document.createElement("div");
        lead.className = "lf-ch-lead";
        lead.append(numEl, logoEl);
        row.append(lead, meta, favBtn);
      }
      row.addEventListener("click", () => void playChannel(ch));
      row.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          void playChannel(ch);
        }
      });
      frag.append(row);
    }
    if (list.length > visible.length) {
      const moreWrap = document.createElement("div");
      moreWrap.style.cssText = "grid-column:1 / -1;display:flex;justify-content:center;gap:0.5rem;flex-wrap:wrap;padding:0.75rem 0;";
      const moreBtn = document.createElement("button");
      moreBtn.type = "button";
      moreBtn.className = "lf-btn lf-btn-primary";
      moreBtn.textContent = `Show more (${list.length - visible.length} remaining)`;
      moreBtn.addEventListener("click", () => renderChannels(visible.length + 200));
      const allBtn = document.createElement("button");
      allBtn.type = "button";
      allBtn.className = "lf-btn";
      allBtn.textContent = `Show all (${list.length})`;
      allBtn.addEventListener("click", () => renderChannels(Infinity));
      moreWrap.append(moreBtn, allBtn);
      frag.append(moreWrap);
    }
    wrap.append(frag);
    if (prevScrollTop > 0) wrap.scrollTop = prevScrollTop;
  }

  function renderNowBar(channel) {
    const chEl = rootEl?.querySelector("#lf-now-channel");
    const subEl = rootEl?.querySelector("#lf-now-sub");
    if (!chEl || !subEl) return;
    if (!channel) {
      chEl.textContent = "Select a channel to start watching";
      subEl.textContent = "Use ↑ / ↓ to zap channels, or / to search.";
      return;
    }
    chEl.textContent = `${channel.ChannelNumber || channel.Number ? `#${channel.ChannelNumber || channel.Number} · ` : ""}${channel.Name}`;
    subEl.textContent = `${channel.__category}${channel.CurrentProgram?.Name ? ` · ${channel.CurrentProgram.Name}` : ""}`;
  }

  /* ── EPG Timeline Grid ────────────────────────────────────────────── */
  const EPG_PAGE_SIZE = 100;

  async function renderEpgGrid(limit = state.epgLimit, forceRefresh = false, preserveScroll = false) {
    const gridWrap = rootEl?.querySelector("#lf-epg-grid");
    if (!gridWrap) return;

    const effectiveLimit = Number.isFinite(limit) && limit > 0 ? limit : EPG_PAGE_SIZE;
    state.epgLimit = limit === Infinity ? Infinity : effectiveLimit;

    const allChannels = filteredChannels();
    const channels = state.epgLimit === Infinity ? allChannels : allChannels.slice(0, state.epgLimit);
    if (!channels.length) {
      gridWrap.innerHTML = `<div style="padding:1.5rem;color:var(--lf-muted);">No channels match this filter.</div>`;
      return;
    }

    const totalHours = [6, 12, 24].includes(Number(state.epgHours)) ? Number(state.epgHours) : 12;
    const epgCacheKey = `${state.activeSourceId}|${state.selectedCategory}|${state.search.trim()}|${totalHours}|${state.epgLimit}|${channels.length}`;
    if (
      !forceRefresh &&
      state.epgGridCacheKey === epgCacheKey &&
      Date.now() - state.epgGridCachedAt < 5 * 60 * 1000 &&
      gridWrap.querySelector(".lf-epg-timeline-header")
    ) {
      return;
    }
    const reqId = ++state.epgGridRequestId;
    const prevScrollTop = preserveScroll ? gridWrap.scrollTop : 0;
    const prevScrollLeft = preserveScroll ? gridWrap.scrollLeft : 0;
    const slotMinutes = totalHours >= 24 ? 60 : 30;
    const slotWidthPx = totalHours === 6 ? 200 : totalHours === 12 ? 150 : 140;
    const totalSlots = (totalHours * 60) / slotMinutes;
    const now = Date.now();
    const startMs = Math.floor(now / (slotMinutes * 60000)) * (slotMinutes * 60000);
    const endMs = startMs + totalHours * 3600000;
    const totalWidthPx = totalSlots * slotWidthPx;

    if (!preserveScroll || !gridWrap.querySelector(".lf-epg-timeline-header")) {
      gridWrap.innerHTML = `<div style="padding:1.5rem;color:var(--lf-muted);">Loading ${totalHours}h TV Guide for ${channels.length} of ${allChannels.length} channels…</div>`;
    }

    let programsByChannel = new Map();
    setActivity("epg-grid", `EPG grid 0/${channels.length}`, `Loading EPG grid (${channels.length} channels)…`);
    try {
      const api = getApi();
      const userId = api?.getCurrentUserId?.();
      const minEndIso = new Date(startMs).toISOString();
      const maxStartIso = new Date(endMs).toISOString();
      const nativeChannels = channels.filter((c) => !c.__sourceId);
      const directChannels = channels.filter((c) => Boolean(c.__sourceId));

      const chunkSize = 80;
      for (let i = 0; i < nativeChannels.length; i += chunkSize) {
        const batch = nativeChannels.slice(i, i + chunkSize);
        const ids = batch.map((c) => c.Id).join(",");
        const data = await apiJson(
          `LiveTv/Programs?ChannelIds=${encodeURIComponent(ids)}&UserId=${encodeURIComponent(userId)}&MinEndDate=${encodeURIComponent(minEndIso)}&MaxStartDate=${encodeURIComponent(maxStartIso)}&SortBy=StartDate`
        );
        if (reqId !== state.epgGridRequestId) return;
        for (const p of data?.Items || []) {
          const list = programsByChannel.get(p.ChannelId) || [];
          list.push(p);
          programsByChannel.set(p.ChannelId, list);
        }
        const done = Math.min(i + batch.length, nativeChannels.length);
        setActivity("epg-grid", `EPG grid ${done}/${channels.length}`, `Loading EPG grid (${done} / ${channels.length} channels)...`);
      }

      // Fetch provider short EPG for direct IPTV sources (Xtream/Stalker with AutoEpg enabled)
      if (directChannels.length > 0) {
        const directTarget = directChannels.slice(0, 60);
        const dBatch = 6;
        for (let i = 0; i < directTarget.length; i += dBatch) {
          const slice = directTarget.slice(i, i + dBatch);
          await Promise.all(slice.map(async (ch) => {
            const srcMeta = state.sources.find((s) => (s.id ?? s.Id) === ch.__sourceId);
            if ((srcMeta?.autoEpg ?? srcMeta?.AutoEpg ?? true) === false) return;
            const res = await apiJson(
              `JellyLive/sources/${encodeURIComponent(ch.__sourceId)}/epg/${encodeURIComponent(ch.Id)}?limit=12`,
              { silent: true }
            ).catch(() => null);
            if (reqId !== state.epgGridRequestId) return;
            const entries = (res?.entries || []).map((p) => ({
              ChannelId: ch.Id,
              Name: p.Title ?? p.title,
              Overview: p.Description ?? p.description,
              StartDate: p.StartDate ?? p.startDate,
              EndDate: p.EndDate ?? p.endDate,
            }));
            if (entries.length) {
              programsByChannel.set(ch.Id, entries);
            }
          }));
          if (reqId !== state.epgGridRequestId) return;
          const done = nativeChannels.length + Math.min(i + slice.length, directTarget.length);
          setActivity("epg-grid", `EPG grid ${done}/${channels.length}`, `Loading EPG grid (${done} / ${channels.length} channels)...`);
        }
      }
      // Strip dummy channel-name placeholder blocks so we never fake EPG data
      // and so per-channel fallback XMLTV EPG can fill channels missing real EPG.
      const missingFallbackChannels = [];
      for (const ch of channels) {
        const real = filterRealEpgPrograms(ch, programsByChannel.get(ch.Id) || []);
        if (real.length) {
          programsByChannel.set(ch.Id, real);
        } else {
          programsByChannel.delete(ch.Id);
          if (ch.Name) missingFallbackChannels.push(ch);
        }
      }
      if (missingFallbackChannels.length > 0 && state.hasFallbackEpg) {
        const fbChunkSize = 60;
        for (let i = 0; i < missingFallbackChannels.length; i += fbChunkSize) {
          const batch = missingFallbackChannels.slice(i, i + fbChunkSize);
          const namesParam = batch.map((c) => c.Name).filter(Boolean).join("|");
          if (!namesParam) continue;
          const fb = await apiJson(`JellyLive/epg?names=${encodeURIComponent(namesParam)}`).catch(() => null);
          if (reqId !== state.epgGridRequestId) return;
          const byKey = fb?.programsByKey || {};
          for (const ch of batch) {
            const list = byKey[ch.Name];
            if (Array.isArray(list) && list.length) {
              const realFb = filterRealEpgPrograms(
                ch,
                list.map((p) => ({
                  ChannelId: ch.Id,
                  Name: p.Title ?? p.title,
                  Overview: p.Overview ?? p.overview,
                  StartDate: p.StartDate ?? p.startDate,
                  EndDate: p.EndDate ?? p.endDate,
                }))
              );
              if (realFb.length) {
                programsByChannel.set(ch.Id, realFb);
              }
            }
          }
        }
      }
    } catch {
      if (reqId !== state.epgGridRequestId) return;
    } finally {
      if (reqId === state.epgGridRequestId) {
        state.epgGridCacheKey = epgCacheKey;
        state.epgGridCachedAt = Date.now();
        clearActivity("epg-grid");
      }
    }

    gridWrap.replaceChildren();

    // Auto-size EPG channel column to fit visible channel names unless user manually dragged a width
    const epgStage = rootEl?.querySelector("#lf-epg-stage");
    if (epgStage && !localStorage.getItem("jellylive:epgChW")) {
      const maxLen = channels.reduce((m, ch) => {
        const label = `${ch.ChannelNumber || ch.Number ? `${ch.ChannelNumber || ch.Number} · ` : ""}${ch.Name || ""}`;
        return Math.max(m, label.length);
      }, 14);
      const autoW = Math.max(190, Math.min(360, Math.round(maxLen * 7.6 + 76)));
      epgStage.dataset.autoChW = String(autoW);
      if (!epgStage.classList.contains("lf-epg-ch-collapsed")) {
        epgStage.style.setProperty("--lf-epg-ch-w", `${autoW}px`);
      }
    }

    const header = document.createElement("div");
    header.className = "lf-epg-timeline-header";
    header.style.width = `calc(var(--lf-epg-ch-w, 220px) + ${totalWidthPx}px)`;
    const corner = document.createElement("div");
    corner.className = "lf-epg-corner";
    corner.textContent = allChannels.length > channels.length
      ? `Channels (${channels.length}/${allChannels.length}) · ${totalHours}h`
      : `Channels (${channels.length}) · ${totalHours}h`;
    header.append(corner);

    for (let i = 0; i < totalSlots; i++) {
      const slot = document.createElement("div");
      slot.className = "lf-epg-slot-head";
      slot.style.width = `${slotWidthPx}px`;
      slot.textContent = formatTime(new Date(startMs + i * slotMinutes * 60000).toISOString());
      header.append(slot);
    }
    gridWrap.append(header);

    const api = getApi();
    const frag = document.createDocumentFragment();
    for (const ch of channels) {
      const row = document.createElement("div");
      row.className = "lf-epg-ch-row";
      row.style.width = `calc(var(--lf-epg-ch-w, 220px) + ${totalWidthPx}px)`;

      const chCell = document.createElement("div");
      chCell.className = "lf-epg-ch-cell";
      chCell.title = `Watch ${ch.Name}`;
      if (ch.__logoUrl) {
        const img = document.createElement("img");
        img.className = "lf-ch-logo";
        img.loading = "lazy";
        img.decoding = "async";
        img.referrerPolicy = "no-referrer";
        img.alt = "";
        img.src = ch.__logoUrl;
        img.addEventListener("error", () => img.remove(), { once: true });
        chCell.append(img);
      } else if (ch.ImageTags?.Primary && api) {
        const img = document.createElement("img");
        img.className = "lf-ch-logo";
        img.loading = "lazy";
        img.src = api.getUrl(`Items/${ch.Id}/Images/Primary`, { maxHeight: 48, tag: ch.ImageTags.Primary });
        chCell.append(img);
      }
      const chName = document.createElement("div");
      chName.className = "lf-ch-name";
      chName.textContent = `${ch.ChannelNumber || ch.Number ? `${ch.ChannelNumber || ch.Number} · ` : ""}${ch.Name}`;
      chCell.append(chName);
      chCell.addEventListener("click", () => {
        switchTab(TAB_LIVE);
        void playChannel(ch);
      });

      const track = document.createElement("div");
      track.className = "lf-epg-track";
      track.style.width = `${totalWidthPx}px`;

      const realCurrent = ch.CurrentProgram && !isDummyEpgProgram(ch, ch.CurrentProgram) ? [ch.CurrentProgram] : [];
      const progs = programsByChannel.get(ch.Id) || realCurrent;
      if (!progs.length) {
        const block = document.createElement("div");
        block.className = "lf-epg-block";
        block.style.left = "4px";
        block.style.width = `${Math.max(220, slotWidthPx * 2 - 8)}px`;
        block.style.opacity = "0.55";
        block.innerHTML = `<div class="lf-epg-block-title">No EPG available</div><div class="lf-epg-block-time">Click to watch live</div>`;
        block.addEventListener("click", () => {
          switchTab(TAB_LIVE);
          void playChannel(ch);
        });
        track.append(block);
      } else {
        for (const p of progs) {
          const pStart = Math.max(startMs, Date.parse(p.StartDate || ""));
          const pEnd = Math.min(endMs, Date.parse(p.EndDate || ""));
          if (!Number.isFinite(pStart) || !Number.isFinite(pEnd) || pEnd <= pStart) continue;
          const leftPx = ((pStart - startMs) / (slotMinutes * 60000)) * slotWidthPx;
          const widthPx = Math.max(60, ((pEnd - pStart) / (slotMinutes * 60000)) * slotWidthPx - 4);
          const isNow = Date.parse(p.StartDate) <= now && Date.parse(p.EndDate) >= now;

          const block = document.createElement("div");
          block.className = `lf-epg-block${isNow ? " now" : ""}`;
          block.style.left = `${leftPx + 2}px`;
          block.style.width = `${widthPx}px`;
          block.title = `${p.Name || "Live"} (${formatTime(p.StartDate)} – ${formatTime(p.EndDate)})`;

          const t = document.createElement("div");
          t.className = "lf-epg-block-title";
          t.textContent = p.Name || "Live";
          const tm = document.createElement("div");
          tm.className = "lf-epg-block-time";
          tm.textContent = `${formatTime(p.StartDate)} – ${formatTime(p.EndDate)}`;
          block.append(t, tm);
          block.addEventListener("click", () => {
            switchTab(TAB_LIVE);
            void playChannel(ch);
          });
          track.append(block);
        }
      }

      row.append(chCell, track);
      frag.append(row);
    }
    if (allChannels.length > channels.length) {
      const moreWrap = document.createElement("div");
      moreWrap.style.cssText = "position:sticky;left:0;display:flex;justify-content:center;gap:0.5rem;flex-wrap:wrap;padding:0.875rem 0.75rem;width:min(100%,56.25rem);";
      const moreBtn = document.createElement("button");
      moreBtn.type = "button";
      moreBtn.className = "lf-btn lf-btn-primary";
      moreBtn.textContent = `Show more (${allChannels.length - channels.length} remaining)`;
      moreBtn.addEventListener("click", () => {
        moreBtn.disabled = true;
        allBtn.disabled = true;
        moreBtn.textContent = "Loading more…";
        void renderEpgGrid(channels.length + 100, false, true);
      });
      const allBtn = document.createElement("button");
      allBtn.type = "button";
      allBtn.className = "lf-btn";
      allBtn.textContent = `Load all (${allChannels.length})`;
      allBtn.addEventListener("click", () => {
        moreBtn.disabled = true;
        allBtn.disabled = true;
        allBtn.textContent = `Loading all (${allChannels.length})…`;
        void renderEpgGrid(Infinity, false, true);
      });
      moreWrap.append(moreBtn, allBtn);
      frag.append(moreWrap);
    }
    gridWrap.append(frag);
    if (preserveScroll) {
      gridWrap.scrollTop = prevScrollTop;
      gridWrap.scrollLeft = prevScrollLeft;
    }
  }

  /* ── VOD (IPTV Movies & Series from Jellyfin) ─────────────────────── */
  function isDirectSourceActive() {
    return Boolean(state.activeSourceId && state.activeSourceId !== "__JELLYFIN__");
  }

  async function loadVodLibraries() {
    const mode = (state.vodLibraryMode || "iptv_only").toLowerCase();
    const directLibs = [];
    if (isDirectSourceActive()) {
      const src = state.sources.find((s) => (s.id ?? s.Id) === state.activeSourceId);
      if (src?.supportsVod ?? src?.SupportsVod) {
        directLibs.push({ Id: "__DIRECT_VOD__", Name: "Movies", CollectionType: "movies", __directKind: "vod" });
      }
      if (src?.supportsSeries ?? src?.SupportsSeries) {
        directLibs.push({ Id: "__DIRECT_SERIES__", Name: "Series", CollectionType: "tvshows", __directKind: "series" });
      }
      if (mode === "iptv_only") {
        state.vodLibraries = directLibs;
        if (!directLibs.some((l) => l.Id === state.vodLibraryId)) {
          state.vodLibraryId = directLibs.length ? directLibs[0].Id : null;
        }
        renderVodToolbar();
        return;
      }
    }
    if (state.vodLibraries.length && !isDirectSourceActive()) return;
    const api = getApi();
    const userId = api?.getCurrentUserId?.();
    if (!api || !userId) {
      if (directLibs.length) {
        state.vodLibraries = directLibs;
        if (!directLibs.some((l) => l.Id === state.vodLibraryId)) {
          state.vodLibraryId = directLibs[0].Id;
        }
        renderVodToolbar();
      }
      return;
    }

    const views = await apiJson(`Users/${encodeURIComponent(userId)}/Views`);
    let libs = (views?.Items || []).filter((v) =>
      ["movies", "tvshows"].includes((v.CollectionType || "").toLowerCase())
    );
    if (mode === "iptv_only") {
      libs = libs.filter((v) => /iptv|vod/i.test(v.Name || ""));
    } else if (mode === "custom") {
      const allowed = new Set(
        (state.customVodLibraries || "")
          .split(",")
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean)
      );
      libs = allowed.size ? libs.filter((v) => allowed.has((v.Name || "").trim().toLowerCase())) : [];
    }
    // Prioritize IPTV / VOD libraries first
    libs.sort((a, b) => {
      const aIptv = /iptv|vod/i.test(a.Name || "") ? 0 : 1;
      const bIptv = /iptv|vod/i.test(b.Name || "") ? 0 : 1;
      return aIptv - bIptv || (a.Name || "").localeCompare(b.Name || "");
    });
    // Fetch live item count for each VOD library so every pill shows its count
    await Promise.all(
      libs.map(async (lib) => {
        try {
          const r = await apiJson(
            `Users/${encodeURIComponent(userId)}/Items?ParentId=${encodeURIComponent(lib.Id)}&Recursive=true&IncludeItemTypes=Movie,Series&Limit=0`
          );
          lib.__count = r?.TotalRecordCount ?? 0;
        } catch {
          lib.__count = null;
        }
      })
    );
    const combined = directLibs.length ? [...directLibs, ...libs] : libs;
    state.vodLibraries = combined;
    if (!combined.some((l) => l.Id === state.vodLibraryId)) {
      state.vodLibraryId = combined.length ? combined[0].Id : null;
    }
    renderVodToolbar();
    if (!combined.length) {
      const grid = rootEl?.querySelector("#lf-vod-grid");
      if (grid) {
        grid.innerHTML = `<div class="lf-empty">No matching VOD libraries found. Configure <strong>VOD Tab Libraries</strong> in Dashboard → Plugins → JellyLive (or include all Jellyfin libraries).</div>`;
      }
    }
  }

  function renderVodToolbar() {
    const bar = rootEl?.querySelector("#lf-vod-toolbar");
    if (!bar) return;
    bar.replaceChildren();
    const hasDirectLibs = state.vodLibraries.some((l) => Boolean(l.__directKind));
    const hasNativeLibs = state.vodLibraries.some((l) => !l.__directKind);
    const showOriginChip = hasDirectLibs && hasNativeLibs;
    for (const lib of state.vodLibraries) {
      const isActive = state.vodLibraryId === lib.Id;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `lf-pill${isActive ? " active" : ""}`;
      const isShows = (lib.CollectionType || "").toLowerCase() === "tvshows";
      btn.insertAdjacentHTML("beforeend", isShows ? ICONS.series : ICONS.film);
      const nameSpan = document.createElement("span");
      nameSpan.textContent = lib.Name;
      btn.append(nameSpan);
      if (showOriginChip) {
        const chip = document.createElement("span");
        chip.className = `lf-pill-origin${lib.__directKind ? " is-vod" : " is-jf"}`;
        chip.textContent = lib.__directKind ? "VOD" : "JF";
        btn.append(chip);
      }
      const countVal = isActive ? state.vodTotal : lib.__count;
      if (typeof countVal === "number") {
        const cnt = document.createElement("span");
        cnt.className = "lf-pill-count";
        cnt.textContent = countVal.toLocaleString();
        btn.append(cnt);
      }
      btn.addEventListener("click", () => {
        const changed = state.vodLibraryId !== lib.Id;
        state.vodLibraryId = lib.Id;
        state.selectedVodId = null;
        if (changed) {
          state.vodQueue = { length: 0, index: -1, playAt: null };
          if (typeof window.__lfSyncVodQueue === "function") window.__lfSyncVodQueue();
          void stopVodStream();
        }
        const scroller = rootEl?.querySelector("#lf-view-vod .lf-scroll");
        if (scroller) scroller.scrollTop = 0;
        renderVodToolbar();
        void loadVodItems(true);
      });
      bar.append(btn);
    }
    const vodFavs = getVodFavs();
    if (vodFavs.length > 0 || state.vodLibraryId === "__VOD_FAV__") {
      const fActive = state.vodLibraryId === "__VOD_FAV__";
      const fBtn = document.createElement("button");
      fBtn.type = "button";
      fBtn.className = `lf-pill${fActive ? " active" : ""}`;
      fBtn.insertAdjacentHTML("beforeend", svgIcon('<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>'));
      const fName = document.createElement("span");
      fName.textContent = "Favorites";
      fBtn.append(fName);
      if (fActive) {
        const fCnt = document.createElement("span");
        fCnt.className = "lf-pill-count";
        fCnt.textContent = String(vodFavs.length);
        fBtn.append(fCnt);
      }
      fBtn.addEventListener("click", () => {
        state.vodLibraryId = "__VOD_FAV__";
        state.selectedVodId = null;
        renderVodToolbar();
        void loadVodItems(true);
      });
      bar.append(fBtn);
    }
    const vodRecents = getVodRecents();
    if (vodRecents.length > 0 || state.vodLibraryId === "__VOD_RECENT__") {
      const rActive = state.vodLibraryId === "__VOD_RECENT__";
      const rBtn = document.createElement("button");
      rBtn.type = "button";
      rBtn.className = `lf-pill${rActive ? " active" : ""}`;
      rBtn.insertAdjacentHTML("beforeend", svgIcon('<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>'));
      const rName = document.createElement("span");
      rName.textContent = "Recent";
      rBtn.append(rName);
      if (rActive) {
        const rCnt = document.createElement("span");
        rCnt.className = "lf-pill-count";
        rCnt.textContent = String(vodRecents.length);
        rBtn.append(rCnt);
      }
      rBtn.addEventListener("click", () => {
        state.vodLibraryId = "__VOD_RECENT__";
        state.selectedVodId = null;
        renderVodToolbar();
        void loadVodItems(true);
      });
      bar.append(rBtn);
      if (rActive && vodRecents.length > 0) {
        const cBtn = document.createElement("button");
        cBtn.type = "button";
        cBtn.className = "lf-pill";
        cBtn.textContent = "Clear History";
        cBtn.addEventListener("click", () => clearVodRecents());
        bar.append(cBtn);
      }
    }
  }

  async function loadVodItems(reset = false, pageSize = 60, forceRefresh = false) {
    if (state.vodLoading) return;
    if (state.vodLibraryId === "__VOD_RECENT__" || state.vodLibraryId === "__VOD_FAV__") {
      const q = state.search.trim().toLowerCase();
      const all = state.vodLibraryId === "__VOD_FAV__" ? getVodFavs() : getVodRecents();
      const filtered = q ? all.filter((i) => (i.Name || "").toLowerCase().includes(q)) : all;
      state.vodItems = filtered;
      state.vodTotal = filtered.length;
      state.vodStartIndex = filtered.length;
      renderVodToolbar();
      renderVodList();
      return;
    }
    await loadVodLibraries();
    if (!state.vodLibraryId) {
      const listEl = rootEl?.querySelector("#lf-vod-list");
      if (listEl) listEl.innerHTML = `<div style="color:var(--lf-muted);padding:0.75rem;">No Movie or Series libraries available for this source.</div>`;
      return;
    }

    if (isDirectSourceActive() && (state.vodLibraryId === "__DIRECT_VOD__" || state.vodLibraryId === "__DIRECT_SERIES__")) {
      const vodSeq = ++state.vodReqSeq;
      const isSeries = state.vodLibraryId === "__DIRECT_SERIES__";
      const label = isSeries ? "Series" : "Movies";
      const listEl = rootEl?.querySelector("#lf-vod-list");
      state.vodLoading = true;
      if (reset && listEl) {
        listEl.innerHTML = `<div style="padding:1.5rem;color:var(--lf-muted);">Loading ${label}…</div>`;
      }
      setActivity("vod-load", `Loading ${label}…`, `Loading ${label} from source…`);
      try {
        const q = state.search.trim().toLowerCase();
        const cacheKey = isSeries ? "directSeriesAllItems" : "directVodAllItems";
        const totalKey = isSeries ? "directSeriesTotal" : "directVodTotal";
        const srcCacheKey = isSeries ? "seriesAllItems" : "vodAllItems";
        const srcTotalKey = isSeries ? "seriesTotal" : "vodTotal";
        const targetSourceId = state.activeSourceId;
        const persistSourceVodCache = () => {
          const prev = state.sourceCache.get(targetSourceId) || {};
          state.sourceCache.set(targetSourceId, {
            ...prev,
            [srcCacheKey]: state[cacheKey],
            [srcTotalKey]: state[totalKey],
          });
        };
        const baseEndpoint = isSeries
          ? `JellyLive/sources/${encodeURIComponent(targetSourceId)}/series/items`
          : `JellyLive/sources/${encodeURIComponent(targetSourceId)}/vod/items`;
        const mapItem = (it) => ({
          Id: it.id ?? it.Id,
          Name: it.name ?? it.Name ?? "Untitled",
          Type: isSeries ? "Series" : "Movie",
          ProductionYear: it.year ?? it.Year ?? "",
          CommunityRating: it.rating ?? it.Rating ?? null,
          Overview: it.plot ?? it.Plot ?? "",
          __sourceId: targetSourceId,
          __posterUrl: it.posterUrl ?? it.PosterUrl ?? "",
          __ext: it.containerExtension ?? it.ContainerExtension ?? "mp4",
        });

        const applyFilterAndRender = (totalOverride) => {
          const all = state[cacheKey];
          const filtered = q ? all.filter((i) => (i.Name || "").toLowerCase().includes(q)) : all;
          state.vodTotal = q ? filtered.length : (totalOverride ?? filtered.length);
          const cap = reset ? Math.max(pageSize, state.vodItems.length) : state.vodItems.length + pageSize;
          state.vodItems = filtered.slice(0, Math.max(pageSize, cap));
          state.vodStartIndex = state.vodItems.length;
          renderVodToolbar();
          renderVodList();
        };

        if (forceRefresh || !state[cacheKey].length) {
          const firstRes = await apiJson(`${baseEndpoint}?page=1`);
          if (vodSeq !== state.vodReqSeq || targetSourceId !== state.activeSourceId) return;
          const seen = new Set();
          const firstItems = [];
          for (const raw of firstRes?.items || []) {
            const m = mapItem(raw);
            if (m.Id && !seen.has(m.Id)) { seen.add(m.Id); firstItems.push(m); }
          }
          state[cacheKey] = firstItems;
          const totalItems = firstRes?.totalItems ?? firstItems.length;
          state[totalKey] = totalItems;
          persistSourceVodCache();
          applyFilterAndRender(totalItems);
          state.vodLoading = false;
          clearActivity("vod-load");

          // Quietly load remaining chunks in the background (like IPTVnator)
          if (firstRes?.hasMore && !q) {
            void (async () => {
              let pg = 2;
              const maxBgPages = 40;
              while (pg <= maxBgPages) {
                if (vodSeq !== state.vodReqSeq || targetSourceId !== state.activeSourceId) return;
                let nextRes;
                try {
                  nextRes = await apiJson(`${baseEndpoint}?page=${pg}`, { silent: true });
                } catch {
                  return;
                }
                if (vodSeq !== state.vodReqSeq || targetSourceId !== state.activeSourceId) return;
                if (state.vodLibraryId === "__VOD_RECENT__" || state.vodLibraryId === "__VOD_FAV__") return;
                const added = [];
                for (const raw of nextRes?.items || []) {
                  const m = mapItem(raw);
                  if (m.Id && !seen.has(m.Id)) { seen.add(m.Id); added.push(m); }
                }
                if (!added.length) break;
                state[cacheKey] = [...state[cacheKey], ...added];
                const newTotal = nextRes?.totalItems ?? totalItems;
                state[totalKey] = Math.max(newTotal, state[cacheKey].length);
                state.vodTotal = state[totalKey];
                persistSourceVodCache();
                renderVodToolbar();
                renderVodList();
                if (!nextRes?.hasMore) break;
                pg++;
              }
            })();
          }
          return;
        }

        applyFilterAndRender(state[totalKey] || state[cacheKey].length);
      } catch {
        if (vodSeq !== state.vodReqSeq) return;
        state.vodItems = [];
        state.vodTotal = 0;
        renderVodList();
      } finally {
        if (vodSeq === state.vodReqSeq) {
          state.vodLoading = false;
          clearActivity("vod-load");
        }
      }
      return;
    }

    if (reset) {
      state.vodStartIndex = 0;
      state.vodItems = [];
    }

    const listEl = rootEl?.querySelector("#lf-vod-list");
    state.vodLoading = true;
    if (reset && listEl) {
      listEl.innerHTML = `<div style="padding:1.5rem;color:var(--lf-muted);">Loading VOD titles…</div>`;
    }
    setActivity("vod-load", "Loading VOD…", "Loading Movies & Series…");
    try {
      const api = getApi();
      const userId = api?.getCurrentUserId?.();
      const q = state.search.trim();
      const params = new URLSearchParams({
        ParentId: state.vodLibraryId,
        Recursive: "true",
        IncludeItemTypes: "Movie,Series",
        SortBy: q ? "SortName" : "DateCreated,SortName",
        SortOrder: q ? "Ascending" : "Descending",
        StartIndex: String(state.vodStartIndex),
        Limit: String(pageSize),
        Fields: "Overview,ProductionYear,CommunityRating",
      });
      if (q) params.set("SearchTerm", q);

      const res = await apiJson(`Users/${encodeURIComponent(userId)}/Items?${params.toString()}`);
      const items = res?.Items || [];
      state.vodTotal = res?.TotalRecordCount ?? items.length;
      state.vodItems = reset ? items : [...state.vodItems, ...items];
      state.vodStartIndex = state.vodItems.length;
      renderVodToolbar();
      renderVodList();
    } finally {
      state.vodLoading = false;
      clearActivity("vod-load");
    }
  }

  async function loadAllVodItems() {
    if (state.vodLoading) return;
    const moreBtn = rootEl?.querySelector("#lf-vod-more");
    const allBtn = rootEl?.querySelector("#lf-vod-all");
    const targetLibId = state.vodLibraryId;
    const targetSearch = state.search.trim();
    if (moreBtn) moreBtn.disabled = true;
    if (allBtn) allBtn.disabled = true;
    let completed = false;

    try {
      while (
        state.vodItems.length < state.vodTotal &&
        state.vodLibraryId === targetLibId &&
        state.search.trim() === targetSearch
      ) {
        const label = `VOD ${state.vodItems.length}/${state.vodTotal}`;
        setActivity("vod-load-all", label, `Loading VOD titles (${state.vodItems.length} / ${state.vodTotal})…`);
        if (allBtn) {
          allBtn.textContent = `Loading (${state.vodItems.length} / ${state.vodTotal})…`;
        }
        const before = state.vodItems.length;
        await loadVodItems(false, 200);
        if (state.vodItems.length <= before) break;
      }
      completed = state.vodItems.length >= state.vodTotal;
    } finally {
      if (moreBtn) moreBtn.disabled = false;
      if (allBtn) allBtn.disabled = false;
      renderVodList();
      clearActivity("vod-load-all", completed ? `VOD loaded (${state.vodItems.length})` : "", "ok", 3000);
    }
  }

  function setVodStatus(text) {
    const el = rootEl?.querySelector("#lf-vod-status");
    if (!el) return;
    if (!text) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    el.textContent = text;
  }

  function updateActiveVodHighlight(vodId) {
    const listEl = rootEl?.querySelector("#lf-vod-list");
    if (!listEl) return;
    for (const card of listEl.querySelectorAll(".lf-vod-card")) {
      card.classList.toggle("active", card.dataset.vodId === vodId);
    }
  }

  function extractVodReleaseText(item) {
    const explicit = item?.ProductionYear ? String(item.ProductionYear).trim() : "";
    if (explicit) return explicit;
    const raw = item?.Name ? String(item.Name).trim() : "";
    if (!raw) return "";
    const bracketed = [...raw.matchAll(/[\(\[]\s*((?:19|20)\d{2})\s*[\)\]]/g)];
    if (bracketed.length) return bracketed[bracketed.length - 1][1];
    const matches = [...raw.matchAll(/\b((?:19|20)\d{2})\b/g)];
    if (!matches.length) return "";
    const last = matches[matches.length - 1];
    const without = (raw.slice(0, last.index) + raw.slice(last.index + last[0].length)).replace(/[\s\-|:_/,]+/g, "");
    return without ? last[1] : "";
  }

  function renderVodList() {
    const listEl = rootEl?.querySelector("#lf-vod-list");
    const countEl = rootEl?.querySelector("#lf-vod-count");
    const moreBtn = rootEl?.querySelector("#lf-vod-more");
    const allBtn = rootEl?.querySelector("#lf-vod-all");
    if (!listEl) return;
    if (countEl) {
      const n = Number(state.vodTotal || 0);
      countEl.textContent = `${n.toLocaleString()} title${n === 1 ? "" : "s"}`;
    }
    const vodScroller = listEl.closest(".lf-scroll");
    const prevVodScrollTop = vodScroller ? vodScroller.scrollTop : 0;
    listEl.replaceChildren();

    if (!state.vodItems.length) {
      listEl.innerHTML = `<div style="padding:1.25rem 0.625rem;color:var(--lf-muted);font-size:0.84rem;">No VOD titles found.</div>`;
      if (moreBtn) moreBtn.hidden = true;
      if (allBtn) allBtn.hidden = true;
      return;
    }

    const api = getApi();
    const frag = document.createDocumentFragment();
    for (const item of state.vodItems) {
      const card = document.createElement("button");
      card.type = "button";
      card.className = `lf-vod-card${state.selectedVodId === item.Id ? " active" : ""}`;
      card.dataset.vodId = item.Id;

      if (item.__posterUrl) {
        const img = document.createElement("img");
        img.className = "lf-vod-poster";
        img.loading = "lazy";
        img.alt = "";
        img.src = item.__posterUrl;
        card.append(img);
      } else if (item.ImageTags?.Primary && api) {
        const img = document.createElement("img");
        img.className = "lf-vod-poster";
        img.loading = "lazy";
        img.alt = "";
        img.src = api.getUrl(`Items/${item.Id}/Images/Primary`, { maxWidth: 260, tag: item.ImageTags.Primary });
        card.append(img);
      } else {
        const empty = document.createElement("span");
        empty.className = "lf-vod-poster-empty";
        empty.textContent = item.Name || (item.Type === "Series" ? "Series" : "VOD");
        card.append(empty);
      }

      const ratingNum = Number(item.CommunityRating);
      const hasRating = Number.isFinite(ratingNum) && ratingNum > 0;
      if (hasRating) {
        const badge = document.createElement("span");
        badge.className = "lf-vod-rating";
        badge.innerHTML = `${ICONS.starFilled}<span>${ratingNum.toFixed(1)}</span>`;
        badge.setAttribute("aria-label", `Rating ${ratingNum.toFixed(1)}`);
        card.append(badge);
      }

      const meta = document.createElement("div");
      meta.className = "lf-vod-meta";
      const title = document.createElement("div");
      title.className = "lf-vod-title";
      title.textContent = item.Name || "Untitled";
      const sub = document.createElement("div");
      sub.className = "lf-vod-sub";
      const releaseText = extractVodReleaseText(item);
      sub.textContent = releaseText;

      const actWrap = document.createElement("div");
      actWrap.className = "lf-ch-actions";

      const favBtn = document.createElement("button");
      favBtn.type = "button";
      const favActive = isVodFav(item.Id);
      favBtn.className = `lf-fav-btn${favActive ? " is-fav" : ""}`;
      favBtn.title = favActive ? "Remove from Favorites" : "Add to Favorites";
      favBtn.setAttribute("aria-label", favBtn.title);
      favBtn.innerHTML = favActive ? ICONS.starFilled : ICONS.star;
      favBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const nowFav = toggleVodFav(item);
        favBtn.classList.toggle("is-fav", nowFav);
        favBtn.innerHTML = nowFav ? ICONS.starFilled : ICONS.star;
        favBtn.title = nowFav ? "Remove from Favorites" : "Add to Favorites";
        favBtn.setAttribute("aria-label", favBtn.title);
      });
      actWrap.append(favBtn);

      if (state.vodLibraryId === "__VOD_RECENT__") {
        const rmBtn = document.createElement("button");
        rmBtn.type = "button";
        rmBtn.className = "lf-rm-btn";
        rmBtn.title = "Remove from Recently Watched";
        rmBtn.setAttribute("aria-label", `Remove ${item.Name || "item"} from Recently Watched`);
        rmBtn.textContent = "×";
        rmBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          removeVodRecent(item.Id, card);
        });
        actWrap.append(rmBtn);
      }

      const footer = document.createElement("div");
      footer.className = "lf-vod-footer";
      footer.append(sub, actWrap);
      meta.append(title, footer);
      card.append(meta);
      card.addEventListener("click", () => void selectVodItem(item));
      frag.append(card);
    }
    listEl.append(frag);
    if (vodScroller && prevVodScrollTop > 0) vodScroller.scrollTop = prevVodScrollTop;

    const isLocalBucket = state.vodLibraryId === "__VOD_RECENT__" || state.vodLibraryId === "__VOD_FAV__";
    const hasMore = !isLocalBucket && state.vodItems.length < state.vodTotal;
    if (moreBtn) {
      moreBtn.hidden = !hasMore;
      moreBtn.textContent = `Load more (${state.vodItems.length} / ${state.vodTotal})`;
    }
    if (allBtn) {
      allBtn.hidden = !hasMore;
      if (!allBtn.disabled) {
        allBtn.textContent = `Load all (${state.vodTotal})`;
      }
    }
  }

  function closeDetailsModal() {
    if (detailsModalEl) detailsModalEl.hidden = true;
  }

  async function openDetailsModal(item) {
    if (!detailsModalEl || !item) return;
    detailsModalEl.hidden = false;
    const heroEl = detailsModalEl.querySelector("#lf-dm-hero");
    const bodyEl = detailsModalEl.querySelector("#lf-dm-body");
    heroEl.style.backgroundImage = "";
    bodyEl.innerHTML = `<div style="color:var(--lf-muted);">Loading details…</div>`;

    try {
      const api = getApi();
      const userId = api?.getCurrentUserId?.();
      const full = await apiJson(`Users/${encodeURIComponent(userId)}/Items/${encodeURIComponent(item.Id)}`);
      const posterUrl = full.ImageTags?.Primary
        ? api.getUrl(`Items/${full.Id}/Images/Primary`, { maxWidth: 300, tag: full.ImageTags.Primary })
        : "";
      const backdropTag = full.BackdropImageTags?.[0];
      if (backdropTag) {
        const bgUrl = api.getUrl(`Items/${full.Id}/Images/Backdrop/0`, { maxWidth: 1000, tag: backdropTag });
        heroEl.style.backgroundImage = `url("${bgUrl}")`;
      }

      const runtimeMin = full.RunTimeTicks ? Math.round(full.RunTimeTicks / 600000000) : 0;
      const chips = [];
      if (full.ProductionYear) chips.push(String(full.ProductionYear));
      if (full.OfficialRating) chips.push(full.OfficialRating);
      if (runtimeMin > 0) chips.push(`${runtimeMin} min`);
      if (full.CommunityRating) chips.push({ icon: ICONS.starFilled, text: Number(full.CommunityRating).toFixed(1) });
      if (full.CriticRating) chips.push(`🍅 ${full.CriticRating}%`);
      for (const g of (full.Genres || []).slice(0, 5)) chips.push(g);

      heroEl.querySelector("#lf-dm-poster").src = posterUrl;
      heroEl.querySelector("#lf-dm-poster").hidden = !posterUrl;
      heroEl.querySelector("#lf-dm-title").textContent = full.Name || item.Name || "Details";
      const chipWrap = heroEl.querySelector("#lf-dm-chips");
      chipWrap.replaceChildren();
      for (const c of chips) {
        const sp = document.createElement("span");
        sp.className = "lf-detail-chip";
        if (c && typeof c === "object" && c.icon) {
          sp.insertAdjacentHTML("beforeend", c.icon);
          const lbl = document.createElement("span");
          lbl.textContent = c.text;
          sp.append(lbl);
        } else {
          sp.textContent = c;
        }
        chipWrap.append(sp);
      }

      bodyEl.replaceChildren();
      if (full.Taglines?.[0]) {
        const tl = document.createElement("div");
        tl.style.fontStyle = "italic";
        tl.style.color = "var(--lf-accent)";
        tl.textContent = full.Taglines[0];
        bodyEl.append(tl);
      }

      const ov = document.createElement("div");
      ov.textContent = full.Overview || "No synopsis available.";
      bodyEl.append(ov);

      const people = (full.People || []).filter((p) => p.Name).slice(0, 14);
      if (people.length) {
        const castLabel = document.createElement("div");
        castLabel.className = "lf-epg-title";
        castLabel.textContent = "Cast & Crew";
        const castGrid = document.createElement("div");
        castGrid.className = "lf-cast-grid";
        for (const p of people) {
          const chip = document.createElement("span");
          chip.className = "lf-cast-chip";
          chip.textContent = p.Role ? `${p.Name} (${p.Role})` : `${p.Name}${p.Type === "Director" ? " · Director" : ""}`;
          castGrid.append(chip);
        }
        bodyEl.append(castLabel, castGrid);
      }

      const studios = (full.Studios || []).map((s) => s.Name).filter(Boolean);
      if (studios.length) {
        const stEl = document.createElement("div");
        stEl.style.color = "var(--lf-muted)";
        stEl.style.fontSize = "0.78rem";
        stEl.textContent = `Studio: ${studios.join(", ")}`;
        bodyEl.append(stEl);
      }
    } catch (err) {
      bodyEl.textContent = `Could not load details: ${err?.message || "error"}`;
    }
  }

  function openDirectDetailsModal(item, tmdb) {
    if (!detailsModalEl || !item) return;
    detailsModalEl.hidden = false;
    const heroEl = detailsModalEl.querySelector("#lf-dm-hero");
    const bodyEl = detailsModalEl.querySelector("#lf-dm-body");
    const posterEl = heroEl.querySelector("#lf-dm-poster");
    const titleEl = heroEl.querySelector("#lf-dm-title");
    const chipWrap = heroEl.querySelector("#lf-dm-chips");

    const backdrop = tmdb?.backdropUrl ?? tmdb?.BackdropUrl ?? "";
    const poster = tmdb?.posterUrl ?? tmdb?.PosterUrl ?? item.__posterUrl ?? "";
    const release = tmdb?.releaseDate ?? tmdb?.ReleaseDate ?? item.ProductionYear ?? "";
    const rating = tmdb?.rating ?? tmdb?.Rating ?? item.CommunityRating ?? null;
    const overview = tmdb?.overview ?? tmdb?.Overview ?? item.Overview ?? "";
    const displayTitle = tmdb?.title ?? tmdb?.Title ?? item.Name ?? "Details";

    heroEl.style.backgroundImage = backdrop ? `url("${backdrop}")` : "";
    posterEl.src = poster || "";
    posterEl.hidden = !poster;
    titleEl.textContent = displayTitle;

    chipWrap.replaceChildren();
    const chips = [];
    if (release) chips.push(String(release));
    chips.push(item.Type === "Series" ? "Series" : "Movie");
    if (rating) chips.push({ icon: ICONS.starFilled, text: Number(rating).toFixed(1) });
    if (tmdb) chips.push("TMDB");
    for (const c of chips) {
      const sp = document.createElement("span");
      sp.className = "lf-detail-chip";
      if (c && typeof c === "object" && c.icon) {
        sp.insertAdjacentHTML("beforeend", c.icon);
        const lbl = document.createElement("span");
        lbl.textContent = c.text;
        sp.append(lbl);
      } else {
        sp.textContent = c;
      }
      chipWrap.append(sp);
    }

    bodyEl.replaceChildren();
    const ov = document.createElement("div");
    ov.style.cssText = "line-height:1.55;font-size:0.9rem;color:var(--lf-text);";
    if (overview) {
      ov.textContent = overview;
      bodyEl.append(ov);
    } else if (!tmdb && item.__sourceId) {
      ov.style.color = "var(--lf-muted)";
      ov.textContent = "Loading metadata from TMDB...";
      bodyEl.append(ov);
      void apiJson(
        `JellyLive/tmdb/lookup?title=${encodeURIComponent(item.Name || "")}&kind=${item.Type === "Series" ? "series" : "movie"}&year=${encodeURIComponent(item.ProductionYear || "")}`,
        { silent: true }
      ).then((res) => {
        if (detailsModalEl.hidden) return;
        if (res?.found && res.metadata) {
          item.__tmdb = res.metadata;
          openDirectDetailsModal(item, res.metadata);
        } else {
          ov.textContent = "No overview found on TMDB for this title.";
        }
      }).catch(() => {
        if (!detailsModalEl.hidden) ov.textContent = "Could not fetch TMDB metadata.";
      });
    } else {
      ov.textContent = "No overview available for this title.";
      bodyEl.append(ov);
    }
  }

  async function selectVodItem(item) {
    if (!item) return;
    state.vodQueue = { length: 0, index: -1, playAt: null };
    if (typeof window.__lfSyncVodQueue === "function") window.__lfSyncVodQueue();
    state.selectedVodId = item.Id;
    pushVodRecent(item);
    updateActiveVodHighlight(item.Id);
    await stopActiveStream();
    await stopVodStream();

    const titleEl = rootEl.querySelector("#lf-vod-now-title");
    const subEl = rootEl.querySelector("#lf-vod-now-sub");
    const detailsCard = rootEl.querySelector("#lf-vod-details-card");
    const detailsTitle = rootEl.querySelector("#lf-vod-details-title");
    const detailsBody = rootEl.querySelector("#lf-vod-details-body");
    const epTrigger = rootEl.querySelector("#lf-ep-mobile-trigger");
    const epTriggerLabel = rootEl.querySelector("#lf-ep-mobile-label");
    const epCloseBtn = rootEl.querySelector("#lf-ep-sheet-close");
    const epBackdrop = rootEl.querySelector("#lf-ep-sheet-backdrop");
    const closeEpSheet = () => {
      detailsCard?.classList.remove("lf-ep-sheet-open");
      if (epBackdrop) epBackdrop.hidden = true;
    };
    const openEpSheet = () => {
      if (!detailsCard?.classList.contains("lf-ep-sheet-mode")) return;
      detailsCard.classList.add("lf-ep-sheet-open");
      if (epBackdrop) epBackdrop.hidden = false;
    };
    if (detailsCard && !detailsCard.dataset.lfSheetBound) {
      detailsCard.dataset.lfSheetBound = "1";
      epTrigger?.addEventListener("click", (ev) => { ev.stopPropagation(); openEpSheet(); });
      epCloseBtn?.addEventListener("click", (ev) => { ev.stopPropagation(); closeEpSheet(); });
      epBackdrop?.addEventListener("click", () => closeEpSheet());
      document.addEventListener("keydown", (ev) => {
        if (ev.key === "Escape" && detailsCard.classList.contains("lf-ep-sheet-open")) closeEpSheet();
      });
    }
    const isSeriesItem = item.Type === "Series";
    detailsCard.classList.toggle("lf-ep-sheet-mode", isSeriesItem);
    closeEpSheet();
    if (epTrigger) epTrigger.hidden = !isSeriesItem;
    if (epTriggerLabel) epTriggerLabel.textContent = "Episodes";
    const openJfBtn = rootEl.querySelector("#lf-vod-btn-jf");

    titleEl.textContent = `${item.Name}${item.ProductionYear ? ` (${item.ProductionYear})` : ""}`;
    subEl.textContent = [
      item.Type === "Series" ? "Series" : "Movie",
      item.CommunityRating ? `★ ${Number(item.CommunityRating).toFixed(1)}` : "",
    ].filter(Boolean).join(" · ");

    openJfBtn.onclick = () => void openDetailsModal(item);
    openJfBtn.hidden = false;

    detailsBody.replaceChildren();
    if (item.Overview) {
      const ov = document.createElement("div");
      ov.style.color = "var(--lf-muted)";
      ov.style.fontSize = "0.82rem";
      ov.style.lineHeight = "1.45";
      ov.textContent = item.Overview;
      detailsBody.append(ov);
    }

    const videoEl = rootEl.querySelector("#lf-vod-video");
    if (item.__sourceId) {
      openJfBtn.hidden = false;
      openJfBtn.onclick = () => openDirectDetailsModal(item, item.__tmdb || null);
      // Optional silent TMDB enrichment (no-op if disabled in Admin Settings)
      void apiJson(
        `JellyLive/tmdb/lookup?title=${encodeURIComponent(item.Name || "")}&kind=${item.Type === "Series" ? "series" : "movie"}&year=${encodeURIComponent(item.ProductionYear || "")}`,
        { silent: true }
      ).then((res) => {
        if (!res?.found || !res.metadata || state.selectedVodId !== item.Id) return;
        const m = res.metadata;
        item.__tmdb = m;
        const rating = m.rating ?? m.Rating;
        const overview = m.overview ?? m.Overview;
        const release = m.releaseDate ?? m.ReleaseDate;
        const poster = m.posterUrl ?? m.PosterUrl;
        const yearTxt = release ? String(release).slice(0, 4) : (item.ProductionYear || "");
        if (poster && !item.__posterUrl) {
          item.__posterUrl = poster;
          const cardImg = rootEl.querySelector(`.lf-vod-card[data-vod-id="${CSS.escape(String(item.Id))}"] .lf-vod-poster-empty`);
          if (cardImg) {
            const img = document.createElement("img");
            img.className = "lf-vod-poster";
            img.alt = "";
            img.src = poster;
            cardImg.replaceWith(img);
          }
        }
        if (yearTxt || rating) {
          subEl.textContent = [
            item.Type === "Series" ? "Series" : "Movie",
            yearTxt,
            rating ? `★ ${Number(rating).toFixed(1)}` : "",
          ].filter(Boolean).join(" · ");
        }
        const tmdbRatingNum = Number(rating);
        if (Number.isFinite(tmdbRatingNum) && tmdbRatingNum > 0) {
          const cardEl = rootEl.querySelector(`.lf-vod-card[data-vod-id="${CSS.escape(String(item.Id))}"]`);
          if (cardEl && !cardEl.querySelector(".lf-vod-rating")) {
            const badge = document.createElement("span");
            badge.className = "lf-vod-rating";
            badge.innerHTML = `${ICONS.starFilled}<span>${tmdbRatingNum.toFixed(1)}</span>`;
            badge.setAttribute("aria-label", `Rating ${tmdbRatingNum.toFixed(1)}`);
            cardEl.append(badge);
          }
        }
        if (overview && !item.Overview) {
          const ov = document.createElement("div");
          ov.style.color = "var(--lf-muted)";
          ov.style.fontSize = "0.82rem";
          ov.style.lineHeight = "1.45";
          ov.textContent = overview;
          detailsBody.prepend(ov);
          detailsCard.hidden = false;
        }
      }).catch(() => {});
      const api = getApi();
      const token = api?.accessToken?.() || "";
      if (item.Type === "Movie") {
        detailsTitle.textContent = "Overview";
        detailsCard.hidden = !item.Overview;
        setVodStatus(`Loading ${item.Name}…`);
        const url = api.getUrl(
          `JellyLive/stream/${encodeURIComponent(item.__sourceId)}/vod/${encodeURIComponent(item.Id)}`,
          { ApiKey: token, ext: item.__ext || "mp4" }
        );
        if (isExternalPlayerMode()) {
          const absUrl = new URL(url, window.location.href).href;
          launchExternalPlayer(state.playerMode, absUrl, item.Name);
        }
        const clearAacMeta = () => {
          delete videoEl.dataset.lfKnownDuration;
          delete videoEl.dataset.lfSeekOffset;
          delete videoEl.dataset.lfAacBaseUrl;
        };
        clearAacMeta();
        videoEl.src = url;
        videoEl.play().catch(() => {});
        const vodStopBtn = rootEl?.querySelector("#lf-vod-btn-stop");
        if (vodStopBtn) vodStopBtn.hidden = false;
        setVodStatus("");
        void apiJson(
          `JellyLive/stream/${encodeURIComponent(item.__sourceId)}/vod/${encodeURIComponent(item.Id)}/probe?ext=${encodeURIComponent(item.__ext || "mp4")}`,
          { silent: true }
        ).then((probe) => {
          if (!probe?.needsTranscode || !probe?.ffmpegAvailable || videoEl.src !== url) return;
          const codecLabel = String(probe.codec || "audio").toUpperCase();
          const aacBase = api.getUrl(
            `JellyLive/stream/${encodeURIComponent(item.__sourceId)}/vod/${encodeURIComponent(item.Id)}`,
            { ApiKey: token, ext: item.__ext || "mp4", audio: "aac" }
          );
          const resumeAt = Number.isFinite(videoEl.currentTime) && videoEl.currentTime > 1 ? Math.floor(videoEl.currentTime) : 0;
          const knownDur = Number(probe.duration) > 0 ? Number(probe.duration) : (Number.isFinite(videoEl.duration) && videoEl.duration > 0 ? videoEl.duration : 0);
          if (knownDur > 0) videoEl.dataset.lfKnownDuration = String(knownDur);
          videoEl.dataset.lfSeekOffset = String(resumeAt);
          videoEl.dataset.lfAacBaseUrl = aacBase;
          videoEl.src = resumeAt > 0 ? `${aacBase}&start=${resumeAt}` : aacBase;
          videoEl.play().catch(() => {});
          setActivity("audio-fix", `Audio → AAC (${codecLabel})`, `Detected ${codecLabel} audio - switched to browser-compatible AAC.`);
          window.setTimeout(() => clearActivity("audio-fix", `Audio → AAC (${codecLabel})`, "ok", 2500), 1500);
        }).catch(() => {});
        return;
      }

      detailsTitle.textContent = "Episodes";
      detailsCard.hidden = false;
      setVodStatus(`Loading ${item.Name} episodes…`);
      const seasonBar = document.createElement("div");
      seasonBar.style.display = "flex";
      seasonBar.style.flexWrap = "wrap";
      seasonBar.style.gap = "5px";
      seasonBar.style.marginBottom = "6px";
      const epWrap = document.createElement("div");
      epWrap.className = "lf-ep-list";
      epWrap.innerHTML = `<div style="color:var(--lf-muted);font-size:0.82rem;">Loading episodes…</div>`;
      detailsBody.append(seasonBar, epWrap);

      try {
        const info = await apiJson(
          `JellyLive/sources/${encodeURIComponent(item.__sourceId)}/series/${encodeURIComponent(item.Id)}`
        );
        const seasons = info?.seasons || info?.Seasons || [];
        epWrap.replaceChildren();
        if (!seasons.length) {
          setVodStatus("No episodes available for this series.");
          epWrap.innerHTML = `<div style="color:var(--lf-muted);font-size:0.82rem;">No episodes available.</div>`;
          return;
        }
        const renderDirectSeason = (season) => {
          for (const sb of seasonBar.querySelectorAll(".lf-pill")) {
            sb.classList.toggle("active", sb.dataset.season === String(season.seasonNumber ?? season.SeasonNumber));
          }
          epWrap.replaceChildren();
          const eps = season.episodes || season.Episodes || [];
          const directBtns = [];
          const playDirectAt = async (idx) => {
            const ep = eps[idx];
            const btn = directBtns[idx];
            if (!ep || !btn) return;
            for (const b of epWrap.querySelectorAll(".lf-ep-item")) b.classList.remove("active");
            btn.classList.add("active");
            const sNum = season.seasonNumber ?? season.SeasonNumber ?? 1;
            const eNum = ep.episodeNumber ?? ep.EpisodeNumber ?? 0;
            const code = `S${String(sNum).padStart(2, "0")}E${String(eNum).padStart(2, "0")}`;
            subEl.textContent = `${code} · ${ep.title ?? ep.Title ?? "Episode"}`;
            if (epTriggerLabel) epTriggerLabel.textContent = `Episodes · ${code}`;
            closeEpSheet();
            state.vodQueue = { length: eps.length, index: idx, playAt: (i) => void playDirectAt(i) };
            if (typeof window.__lfSyncVodQueue === "function") window.__lfSyncVodQueue();
            await stopVodStream();
            const epUrl = api.getUrl(
              `JellyLive/stream/${encodeURIComponent(item.__sourceId)}/episode/${encodeURIComponent(ep.id ?? ep.Id)}`,
              { ApiKey: token, ext: ep.containerExtension ?? ep.ContainerExtension ?? "mp4" }
            );
            if (isExternalPlayerMode()) {
              const absUrl = new URL(epUrl, window.location.href).href;
              launchExternalPlayer(state.playerMode, absUrl, `${item.Name} ${code}`);
            }
            delete videoEl.dataset.lfKnownDuration;
            delete videoEl.dataset.lfSeekOffset;
            delete videoEl.dataset.lfAacBaseUrl;
            videoEl.src = epUrl;
            videoEl.play().catch(() => {});
            const vodStopBtn = rootEl?.querySelector("#lf-vod-btn-stop");
            if (vodStopBtn) vodStopBtn.hidden = false;
            setVodStatus("");
            const epExt = ep.containerExtension ?? ep.ContainerExtension ?? "mp4";
            void apiJson(
              `JellyLive/stream/${encodeURIComponent(item.__sourceId)}/episode/${encodeURIComponent(ep.id ?? ep.Id)}/probe?ext=${encodeURIComponent(epExt)}`,
              { silent: true }
            ).then((probe) => {
              if (!probe?.needsTranscode || !probe?.ffmpegAvailable || videoEl.src !== epUrl) return;
              const codecLabel = String(probe.codec || "audio").toUpperCase();
              const aacBase = api.getUrl(
                `JellyLive/stream/${encodeURIComponent(item.__sourceId)}/episode/${encodeURIComponent(ep.id ?? ep.Id)}`,
                { ApiKey: token, ext: epExt, audio: "aac" }
              );
              const resumeAt = Number.isFinite(videoEl.currentTime) && videoEl.currentTime > 1 ? Math.floor(videoEl.currentTime) : 0;
              const knownDur = Number(probe.duration) > 0 ? Number(probe.duration) : (Number.isFinite(videoEl.duration) && videoEl.duration > 0 ? videoEl.duration : 0);
              if (knownDur > 0) videoEl.dataset.lfKnownDuration = String(knownDur);
              videoEl.dataset.lfSeekOffset = String(resumeAt);
              videoEl.dataset.lfAacBaseUrl = aacBase;
              videoEl.src = resumeAt > 0 ? `${aacBase}&start=${resumeAt}` : aacBase;
              videoEl.play().catch(() => {});
              setActivity("audio-fix", `Audio → AAC (${codecLabel})`, `Detected ${codecLabel} audio - switched to browser-compatible AAC.`);
              window.setTimeout(() => clearActivity("audio-fix", `Audio → AAC (${codecLabel})`, "ok", 2500), 1500);
            }).catch(() => {});
          };
          eps.forEach((ep, idx) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "lf-ep-item";
            const sNum = season.seasonNumber ?? season.SeasonNumber ?? 1;
            const eNum = ep.episodeNumber ?? ep.EpisodeNumber ?? 0;
            const code = `S${String(sNum).padStart(2, "0")}E${String(eNum).padStart(2, "0")}`;
            btn.innerHTML = `<span><strong>${code}</strong> · ${ep.title ?? ep.Title ?? "Episode"}</span><span class="lf-ep-play" style="color:var(--lf-accent);font-size:0.78rem;">${ICONS.play}<span>Play</span></span>`;
            btn.addEventListener("click", () => void playDirectAt(idx));
            directBtns.push(btn);
            epWrap.append(btn);
          });
          state.vodQueue = { length: eps.length, index: -1, playAt: (i) => void playDirectAt(i) };
          if (typeof window.__lfSyncVodQueue === "function") window.__lfSyncVodQueue();
        };
        seasons.forEach((season, idx) => {
          const sb = document.createElement("button");
          sb.type = "button";
          sb.className = `lf-pill${idx === 0 ? " active" : ""}`;
          sb.dataset.season = String(season.seasonNumber ?? season.SeasonNumber);
          sb.textContent = season.name ?? season.Name ?? `Season ${season.seasonNumber ?? season.SeasonNumber}`;
          sb.addEventListener("click", () => renderDirectSeason(season));
          seasonBar.append(sb);
        });
        renderDirectSeason(seasons[0]);
        setVodStatus("");
      } catch {
        setVodStatus("Could not load episodes for this series.");
      }
      return;
    }

    if (item.Type === "Movie") {
      detailsTitle.textContent = "Overview";
      detailsCard.hidden = !item.Overview;
      setVodStatus(`Loading ${item.Name}…`);
      try {
        if (await tryPlayNativeJellyfin({ itemId: item.Id, label: item.Name, onStatus: setVodStatus })) {
          return;
        }
        await startJellyfinHls({
          itemId: item.Id,
          videoEl,
          hlsKey: "vodHls",
          sessionKey: "vodSession",
          onStatus: setVodStatus,
          autoOpenLive: false,
        });
      } catch (err) {
        setVodStatus(`Playback error: ${err?.message || "failed"}`);
      }
      return;
    }

    // Series: load episodes, group by season, and auto-play first/next episode just like Movies
    detailsTitle.textContent = "Episodes";
    detailsCard.hidden = false;
    setVodStatus(`Loading ${item.Name} episodes…`);
    const seasonBar = document.createElement("div");
    seasonBar.style.display = "flex";
    seasonBar.style.flexWrap = "wrap";
    seasonBar.style.gap = "5px";
    seasonBar.style.marginBottom = "6px";
    const epWrap = document.createElement("div");
    epWrap.className = "lf-ep-list";
    epWrap.innerHTML = `<div style="color:var(--lf-muted);font-size:0.82rem;">Loading episodes…</div>`;
    detailsBody.append(seasonBar, epWrap);

    try {
      const api = getApi();
      const userId = api?.getCurrentUserId?.();
      const res = await apiJson(`Shows/${encodeURIComponent(item.Id)}/Episodes?UserId=${encodeURIComponent(userId)}&Limit=200`);
      const eps = res?.Items || [];
      epWrap.replaceChildren();
      if (!eps.length) {
        setVodStatus("No episodes available for this series yet.");
        epWrap.innerHTML = `<div style="color:var(--lf-muted);font-size:0.82rem;">No episodes available yet.</div>`;
        return;
      }

      const playEpisode = async (ep, btnEl) => {
        for (const b of epWrap.querySelectorAll(".lf-ep-item")) b.classList.remove("active");
        if (btnEl) btnEl.classList.add("active");
        const code = `S${String(ep.ParentIndexNumber ?? 1).padStart(2, "0")}E${String(ep.IndexNumber ?? 0).padStart(2, "0")}`;
        subEl.textContent = `${code} · ${ep.Name || "Episode"}`;
        if (epTriggerLabel) epTriggerLabel.textContent = `Episodes · ${code}`;
        closeEpSheet();
        await stopVodStream();
        setVodStatus(`Loading ${item.Name} ${code}…`);
        try {
          if (await tryPlayNativeJellyfin({ itemId: ep.Id, label: `${item.Name} ${code}`, onStatus: setVodStatus })) {
            return;
          }
          await startJellyfinHls({
            itemId: ep.Id,
            videoEl,
            hlsKey: "vodHls",
            sessionKey: "vodSession",
            onStatus: setVodStatus,
            autoOpenLive: false,
          });
        } catch (err) {
          setVodStatus(`Playback error: ${err?.message || "failed"}`);
        }
      };

      const seasons = [...new Set(eps.map((e) => e.ParentIndexNumber ?? 1))].sort((a, b) => a - b);
      let activeSeason = seasons[0];

      const renderSeasonEpisodes = (seasonNum) => {
        activeSeason = seasonNum;
        for (const sb of seasonBar.querySelectorAll(".lf-pill")) {
          sb.classList.toggle("active", Number(sb.dataset.season) === seasonNum);
        }
        epWrap.replaceChildren();
        const seasonEps = eps.filter((e) => (e.ParentIndexNumber ?? 1) === seasonNum);
        const buttons = [];
        const playSeasonAt = (idx) => {
          const entry = buttons[idx];
          if (!entry) return;
          state.vodQueue = { length: buttons.length, index: idx, playAt: playSeasonAt };
          if (typeof window.__lfSyncVodQueue === "function") window.__lfSyncVodQueue();
          void playEpisode(entry.ep, entry.btn);
        };
        seasonEps.forEach((ep, idx) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "lf-ep-item";
          const code = `S${String(ep.ParentIndexNumber ?? 1).padStart(2, "0")}E${String(ep.IndexNumber ?? 0).padStart(2, "0")}`;
          btn.innerHTML = `<span><strong>${code}</strong> · ${ep.Name || "Episode"}</span><span class="lf-ep-play" style="color:var(--lf-accent);font-size:0.78rem;">${ICONS.play}<span>Play</span></span>`;
          btn.addEventListener("click", () => playSeasonAt(idx));
          epWrap.append(btn);
          buttons.push({ ep, btn });
        });
        state.vodQueue = { length: buttons.length, index: -1, playAt: playSeasonAt };
        if (typeof window.__lfSyncVodQueue === "function") window.__lfSyncVodQueue();
        return buttons;
      };

      if (seasons.length > 1) {
        for (const sNum of seasons) {
          const sb = document.createElement("button");
          sb.type = "button";
          sb.className = "lf-pill";
          sb.dataset.season = String(sNum);
          sb.textContent = `Season ${sNum}`;
          sb.addEventListener("click", () => renderSeasonEpisodes(sNum));
          seasonBar.append(sb);
        }
      }

      const initialButtons = renderSeasonEpisodes(activeSeason);
      if (initialButtons.length > 0) {
        // Auto-start first unwatched episode (or S01E01) immediately
        const firstUnwatched = initialButtons.find((x) => !x.ep.UserData?.Played) || initialButtons[0];
        void playEpisode(firstUnwatched.ep, firstUnwatched.btn);
      }
    } catch {
      setVodStatus("Failed to load episodes.");
      epWrap.innerHTML = `<div style="color:var(--lf-muted);font-size:0.82rem;">Failed to load episodes.</div>`;
    }
  }

  function switchTab(tab) {
    state.activeTab = tab;
    for (const btn of rootEl.querySelectorAll(".lf-tab")) {
      btn.classList.toggle("active", btn.dataset.tab === tab);
    }
    rootEl.querySelector("#lf-view-live").hidden = tab !== TAB_LIVE;
    rootEl.querySelector("#lf-view-epg").hidden = tab !== TAB_EPG;
    rootEl.querySelector("#lf-view-vod").hidden = tab !== TAB_VOD;
    rootEl.querySelector("#lf-vod-toolbar").hidden = tab !== TAB_VOD;

    const searchInput = rootEl.querySelector("#lf-search");
    if (searchInput) {
      searchInput.placeholder =
        tab === TAB_VOD ? "Search VOD movies & series… (/)" : "Search channels, numbers, or shows… (/)";
    }

    const refreshBtn = rootEl.querySelector("#lf-btn-refresh");
    if (refreshBtn) {
      const label = tab === TAB_VOD ? "Refresh VOD" : tab === TAB_EPG ? "Refresh EPG" : "Refresh Live TV";
      refreshBtn.title = label;
      refreshBtn.setAttribute("aria-label", label);
    }

    if (tab !== TAB_LIVE) {
      void stopActiveStream();
    }
    if (tab !== TAB_VOD) {
      void stopVodStream();
    }
    if (tab === TAB_EPG) {
      void renderEpgGrid(state.epgLimit, false);
    } else if (tab === TAB_VOD && state.vodItems.length === 0) {
      void loadVodItems(true);
    }
  }

  function zap(delta) {
    const list = filteredChannels();
    if (!list.length) return;
    const idx = list.findIndex((c) => c.Id === state.selectedChannelId);
    const nextIdx = idx < 0 ? 0 : (idx + delta + list.length) % list.length;
    void playChannel(list[nextIdx]);
  }

  function buildUi() {
    if (rootEl) return;
    rootEl = document.createElement("div");
    rootEl.id = "jellylive-root";
    rootEl.hidden = true;
    rootEl.innerHTML = `
      <header class="lf-topbar">
        <button type="button" id="lf-btn-home" class="lf-btn">${ICONS.home}<span>Home</span></button>
        <div class="lf-brand">
          <img class="lf-brand-logo" src="/JellyLive/logo.png" alt="" />
          <span>JellyLive</span>
          <span class="lf-live-dot" title="Idle"></span>
        </div>
        <nav class="lf-tabs" aria-label="JellyLive sections">
          <button type="button" class="lf-tab active" data-tab="live">${ICONS.tv}<span>Live TV</span></button>
          <button type="button" class="lf-tab" data-tab="vod">${ICONS.film}<span>VOD</span></button>
          <button type="button" class="lf-tab" data-tab="epg">${ICONS.calendar}<span>EPG Guide</span></button>
        </nav>
        <div class="lf-search-wrap">
          <button type="button" id="lf-search-btn" class="lf-search-icon" title="Search" aria-label="Search">${ICONS.search}</button>
          <input id="lf-search" class="lf-search" type="text" inputmode="search" enterkeyhint="search" tabindex="0" placeholder="Search channels, numbers, or shows… (/)" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" />
          <button type="button" id="lf-search-clear" class="lf-search-clear" title="Clear search" aria-label="Clear search" hidden>×</button>
        </div>
        <div id="lf-vod-toolbar" class="lf-vod-inline-bar" hidden></div>
        <div class="lf-topbar-actions">
          <span id="lf-activity-pill" class="lf-activity-pill" hidden>${ICONS.refresh}<span class="lf-activity-text"></span></span>
          <button type="button" id="lf-btn-classic" class="lf-btn">${ICONS.layout}<span>Classic View</span></button>
          <button type="button" id="lf-btn-refresh" class="lf-btn lf-btn-icon" title="Refresh Live TV" aria-label="Refresh Live TV">${ICONS.refresh}</button>
          <button type="button" id="lf-btn-filter" class="lf-btn lf-btn-icon" title="Manage categories & channels" aria-label="Manage categories & channels" hidden>${ICONS.filter}</button>
          <select id="lf-source-select" class="lf-source-select" aria-label="IPTV Source" hidden></select>
          <button type="button" id="lf-btn-settings" class="lf-btn lf-btn-icon" title="Settings" aria-label="Settings">${ICONS.settings}</button>
        </div>
      </header>

      <div id="lf-global-loader" class="lf-global-loader" hidden>
        <div class="lf-loader-ring"></div>
        <div id="lf-loader-text" class="lf-loader-text">Loading JellyLive…</div>
      </div>

      <div id="lf-view-live" class="lf-view">
        <div id="lf-live-main" class="lf-main">
          <aside id="lf-live-cat-pane" class="lf-pane lf-cats-pane" style="border-right:0;">
            <div class="lf-pane-header"><span class="lf-pane-title">${ICONS.list}<span>Categories</span></span><span id="lf-cat-count">0</span></div>
            <div id="lf-categories" class="lf-scroll"></div>
          </aside>
          <div id="lf-live-split-1" class="lf-splitter" role="separator" aria-orientation="vertical" title="Drag to resize (double-click to reset)">
            <div class="lf-split-controls">
              <button type="button" class="lf-split-toggle" data-side="left" title="Collapse / expand Categories">‹</button>
              <button type="button" class="lf-split-toggle" data-side="right" title="Collapse / expand Channels">›</button>
            </div>
          </div>
          <section id="lf-live-ch-pane" class="lf-pane" style="border-right:0;">
            <div class="lf-pane-header">
              <span class="lf-pane-title">${ICONS.tv}<span>Channels</span></span>
              <span style="display:inline-flex;align-items:center;gap:0.375rem;">
                <button type="button" id="lf-clear-recents-btn" class="lf-btn lf-btn-xs" title="Clear all recently watched history" hidden><span>Clear all</span><span id="lf-clear-recents-count" class="lf-btn-badge">0</span></button>
                <div class="lf-vod-view-toggle" role="group" aria-label="Channel display mode">
                  <button type="button" class="lf-live-view-btn" data-live-view="list" title="List view" aria-label="List view" aria-pressed="true">${ICONS.viewList}</button>
                  <button type="button" class="lf-live-view-btn" data-live-view="compact" title="Compact list" aria-label="Compact list" aria-pressed="false">${ICONS.viewCompact}</button>
                  <button type="button" class="lf-live-view-btn" data-live-view="grid" title="Logo grid" aria-label="Logo grid" aria-pressed="false">${ICONS.viewGrid}</button>
                </div>
                <span id="lf-ch-count">0 ch</span>
              </span>
            </div>
            <div id="lf-channels" class="lf-scroll lf-ch-list"></div>
          </section>
          <div id="lf-live-split-2" class="lf-splitter" role="separator" aria-orientation="vertical" title="Drag to resize (double-click to reset)">
            <div class="lf-split-controls">
              <button type="button" class="lf-split-toggle" data-side="left" title="Collapse / expand Channels">‹</button>
              <button type="button" class="lf-split-toggle" data-side="right" title="Collapse / expand Player">›</button>
            </div>
          </div>
          <main id="lf-live-stage" class="lf-stage">
            <div class="lf-stage-top">
              <div class="lf-player-box">
                <video id="lf-video" class="lf-video" playsinline></video>
                <div id="lf-player-status" class="lf-player-status">Pick a channel from the list to start watching live.</div>
              </div>
            </div>
            <div id="lf-live-hsplit" class="lf-hsplitter" role="separator" aria-orientation="horizontal" title="Drag to resize Player / Guide (double-click to reset)">
              <div class="lf-hsplit-controls">
                <button type="button" class="lf-hsplit-toggle" data-side="top" title="Collapse / expand Player">▲</button>
                <button type="button" class="lf-hsplit-toggle" data-side="bottom" title="Collapse / expand Guide">▼</button>
              </div>
            </div>
            <div class="lf-stage-bottom">
              <div class="lf-controls-bar">
                <div class="lf-now-info">
                  <div id="lf-now-channel" class="lf-now-channel">Select a channel</div>
                  <div id="lf-now-sub" class="lf-now-sub">Live TV powered by JellyLive</div>
                </div>
                <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
                  <button type="button" id="lf-btn-stop" class="lf-btn" hidden>${ICONS.stop}<span>Stop</span></button>
                  <button type="button" id="lf-btn-prev" class="lf-btn">${ICONS.chevUp}<span>Prev</span></button>
                  <button type="button" id="lf-btn-next" class="lf-btn">${ICONS.chevDown}<span>Next</span></button>
                  <button type="button" id="lf-btn-fs" class="lf-btn lf-btn-primary">${ICONS.maximize}<span>Fullscreen</span></button>
                </div>
              </div>
              <div class="lf-epg-card">
                <div class="lf-epg-title">${ICONS.calendar}<span>Program Guide (Now & Next)</span></div>
                <div id="lf-epg-list"></div>
              </div>
            </div>
          </main>
        </div>
      </div>

      <div id="lf-view-epg" class="lf-view" hidden>
        <div id="lf-epg-shell" class="lf-epg-grid-shell">
          <aside id="lf-epg-cat-pane" class="lf-pane lf-cats-pane" style="border-right:0;">
            <div class="lf-pane-header"><span class="lf-pane-title">${ICONS.list}<span>Categories</span></span><span id="lf-epg-cat-count">0</span></div>
            <div id="lf-epg-categories" class="lf-scroll"></div>
          </aside>
          <div id="lf-epg-split-1" class="lf-splitter" role="separator" aria-orientation="vertical" title="Drag to resize Categories (double-click to auto-size)">
            <div class="lf-split-controls">
              <button type="button" class="lf-split-toggle" data-side="left" title="Collapse / expand Categories">‹</button>
            </div>
          </div>
          <div id="lf-epg-stage" class="lf-epg-stage">
            <div id="lf-epg-grid" class="lf-epg-grid-wrap"></div>
            <div id="lf-epg-ch-splitter" class="lf-epg-ch-splitter" role="separator" aria-orientation="vertical" title="Drag to resize Channels column (double-click to auto-size)">
              <div class="lf-split-controls">
                <button type="button" class="lf-split-toggle" data-side="left" title="Collapse / expand Channels column">‹</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div id="lf-view-vod" class="lf-view" hidden>
        <div id="lf-vod-main" class="lf-vod-main">
          <section id="lf-vod-pane" class="lf-pane" style="border-right:0;">
            <div class="lf-pane-header">
              <span class="lf-pane-title">${ICONS.film}<span>VOD Titles</span></span>
              <div class="lf-vod-header-right">
                <div class="lf-vod-view-toggle" role="group" aria-label="VOD display mode">
                  <button type="button" class="lf-vod-view-btn" data-vod-view="grid" title="Poster grid" aria-label="Poster grid" aria-pressed="true">${ICONS.viewGrid}</button>
                  <button type="button" class="lf-vod-view-btn" data-vod-view="list" title="List view" aria-label="List view" aria-pressed="false">${ICONS.viewList}</button>
                  <button type="button" class="lf-vod-view-btn" data-vod-view="compact" title="Compact grid" aria-label="Compact grid" aria-pressed="false">${ICONS.viewCompact}</button>
                </div>
                <span id="lf-vod-count">0 titles</span>
              </div>
            </div>
            <div class="lf-scroll">
              <div id="lf-vod-list" class="lf-vod-grid"></div>
              <div style="display:flex;justify-content:center;gap:0.5rem;flex-wrap:wrap;padding:0.75rem 0;">
                <button type="button" id="lf-vod-more" class="lf-btn lf-btn-primary" hidden>${ICONS.plus}<span>Load more</span></button>
                <button type="button" id="lf-vod-all" class="lf-btn" hidden>Load all</button>
              </div>
            </div>
          </section>
          <div id="lf-vod-splitter" class="lf-splitter" role="separator" aria-orientation="vertical" title="Drag to resize (double-click to reset 50/50)">
            <div class="lf-split-controls">
              <button type="button" class="lf-split-toggle" data-side="left" title="Collapse / expand VOD list">‹</button>
              <button type="button" class="lf-split-toggle" data-side="right" title="Collapse / expand Player">›</button>
            </div>
          </div>
          <main id="lf-vod-stage" class="lf-stage">
            <div class="lf-stage-top">
              <div class="lf-player-box">
                <video id="lf-vod-video" class="lf-video" playsinline></video>
                <div id="lf-vod-status" class="lf-player-status">Pick a movie or series from the list to start watching.</div>
              </div>
            </div>
            <div id="lf-vod-hsplit" class="lf-hsplitter" role="separator" aria-orientation="horizontal" title="Drag to resize Player / Description (double-click to reset)">
              <div class="lf-hsplit-controls">
                <button type="button" class="lf-hsplit-toggle" data-side="top" title="Collapse / expand Player">▲</button>
                <button type="button" class="lf-hsplit-toggle" data-side="bottom" title="Collapse / expand Description & Episodes">▼</button>
              </div>
            </div>
            <div class="lf-stage-bottom">
              <div class="lf-controls-bar">
                <div class="lf-now-info">
                  <div id="lf-vod-now-title" class="lf-now-channel">Select a title</div>
                  <div id="lf-vod-now-sub" class="lf-now-sub">VOD powered by JellyLive</div>
                </div>
                <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
                  <button type="button" id="lf-vod-btn-stop" class="lf-btn" hidden>${ICONS.stop}<span>Stop</span></button>
                  <button type="button" id="lf-vod-btn-jf" class="lf-btn" hidden>${ICONS.info}<span>Details</span></button>
                  <button type="button" id="lf-ep-mobile-trigger" class="lf-btn lf-ep-mobile-trigger" hidden>${ICONS.list}<span id="lf-ep-mobile-label">Episodes</span></button>
                  <button type="button" id="lf-vod-btn-fs" class="lf-btn lf-btn-primary">${ICONS.maximize}<span>Fullscreen</span></button>
                </div>
              </div>
              <div id="lf-vod-details-card" class="lf-epg-card" hidden>
                <div class="lf-ep-sheet-head">
                  <div id="lf-vod-details-title" class="lf-epg-title">Overview</div>
                  <button type="button" id="lf-ep-sheet-close" class="lf-btn lf-ep-sheet-close" aria-label="Close episodes">${ICONS.close}</button>
                </div>
                <div id="lf-vod-details-body"></div>
              </div>
              <div id="lf-ep-sheet-backdrop" class="lf-ep-sheet-backdrop" hidden></div>
            </div>
          </main>
        </div>
      </div>
    `;
    document.body.appendChild(rootEl);

    detailsModalEl = document.createElement("div");
    detailsModalEl.className = "lf-modal-backdrop";
    detailsModalEl.hidden = true;
    detailsModalEl.innerHTML = `
      <div class="lf-modal" role="dialog" aria-modal="true">
        <div id="lf-dm-hero" class="lf-modal-hero">
          <button type="button" id="lf-dm-close" class="lf-btn lf-modal-close">${ICONS.close}<span>Close</span></button>
          <img id="lf-dm-poster" class="lf-modal-poster" alt="" />
          <div>
            <h2 id="lf-dm-title" style="margin:0;font-size:1.25rem;line-height:1.2;"></h2>
            <div id="lf-dm-chips" class="lf-detail-chips"></div>
          </div>
        </div>
        <div id="lf-dm-body" class="lf-modal-body"></div>
      </div>
    `;
    detailsModalEl.addEventListener("click", (ev) => {
      if (ev.target === detailsModalEl) closeDetailsModal();
    });
    detailsModalEl.querySelector("#lf-dm-close").addEventListener("click", closeDetailsModal);
    document.body.appendChild(detailsModalEl);

    settingsModalEl = document.createElement("div");
    settingsModalEl.id = "lf-settings-modal";
    settingsModalEl.className = "lf-modal-backdrop";
    settingsModalEl.hidden = true;
    settingsModalEl.innerHTML = `
      <div class="lf-modal lf-settings-modal" role="dialog" aria-modal="true" aria-labelledby="lf-settings-heading">
        <div class="lf-settings-header">
          <h3 id="lf-settings-heading" class="lf-settings-title">${ICONS.settings}<span>JellyLive Settings</span></h3>
          <button type="button" id="lf-set-close" class="lf-btn" aria-label="Close">${ICONS.close}</button>
        </div>
        <form id="lf-settings-form" class="lf-settings-form">
          <div class="lf-settings-field">
            <span class="lf-settings-label">Theme</span>
            <div id="lf-set-theme-grid" class="lf-theme-grid">
              ${THEMES.map(
                (t) => `<button type="button" class="lf-theme-swatch" data-theme="${t.id}" aria-pressed="false">
                  <span class="lf-theme-dots">
                    <span class="lf-theme-dot" style="background:${t.swatchBg};"></span>
                    <span class="lf-theme-dot" style="background:${t.swatchAccent};"></span>
                  </span>
                  <span>${t.label}</span>
                </button>`
              ).join("")}
            </div>
          </div>
          <div class="lf-settings-field">
            <label class="lf-settings-label" for="lf-set-player-mode">Player</label>
            <select id="lf-set-player-mode" class="lf-settings-select">
              <option value="native">HTML5 Browser / Jellyfin Player (Default)</option>
              <option value="custom">JellyLive OSD (Jellyfin-style)</option>
              <option value="vlc">External: VLC (vlc://)</option>
              <option value="mpv">External: mpv (mpv://)</option>
              <option value="iina">External: IINA (iina://)</option>
              <option value="m3u">External: Download .m3u / Copy URL</option>
              <option value="custom-url">External: Custom URL Template</option>
            </select>
            <div id="lf-set-player-hint" class="lf-settings-desc">Uses Jellyfin's player for Jellyfin items, or browser native controls for direct IPTV sources.</div>
          </div>
          <div class="lf-settings-field" id="lf-set-external-url-wrap" hidden>
            <label class="lf-settings-label" for="lf-set-external-url">Custom External Player URL Template</label>
            <input id="lf-set-external-url" class="lf-settings-input" type="text" placeholder="e.g. vlc://{url} or iina://weblink?url={encoded_url}" autocomplete="off" />
            <div class="lf-settings-desc">Browsers cannot launch local .exe paths directly. Use <code>{url}</code> or <code>{encoded_url}</code> with a registered URL scheme (e.g. <code>potplayer://{url}</code>).</div>
          </div>
          <div class="lf-settings-field">
            <label class="lf-settings-label" for="lf-set-default-tab">Default Tab</label>
            <select id="lf-set-default-tab" class="lf-settings-select">
              <option value="live">Live TV</option>
              <option value="vod">VOD</option>
              <option value="epg">EPG Guide</option>
            </select>
          </div>
          <div class="lf-settings-field">
            <label class="lf-settings-check">
              <input id="lf-set-show-vod" type="checkbox" />
              <span>Show VOD Tab</span>
            </label>
            <div class="lf-settings-desc">Displays your chosen Jellyfin Movie &amp; Series libraries in JellyLive's 50/50 split browser.</div>
          </div>
          <div class="lf-settings-field" id="lf-set-vod-mode-wrap">
            <label class="lf-settings-label" for="lf-set-vod-mode">VOD Tab Libraries</label>
            <select id="lf-set-vod-mode" class="lf-settings-select">
              <option value="iptv_only">IPTV / VOD libraries only (Recommended)</option>
              <option value="all">All Jellyfin Movie &amp; TV libraries</option>
              <option value="custom">Custom library names</option>
            </select>
            <div class="lf-settings-desc">Keeps regular Jellyfin Movies/Shows separate from IPTV VOD unless you opt in.</div>
          </div>
          <div class="lf-settings-field" id="lf-set-custom-vod-wrap" hidden>
            <label class="lf-settings-label" for="lf-set-custom-vod">Custom VOD Library Names (comma-separated)</label>
            <input id="lf-set-custom-vod" class="lf-settings-input" type="text" placeholder="e.g. VOD Movies, VOD Series" autocomplete="off" />
            <div class="lf-settings-desc">Exact Jellyfin library names to include in the VOD tab (case-insensitive).</div>
          </div>
          <div class="lf-settings-field">
            <label class="lf-settings-check">
              <input id="lf-set-show-epg" type="checkbox" />
              <span>Show EPG Guide Tab</span>
            </label>
            <div class="lf-settings-desc">Displays the horizontal TV Guide timeline.</div>
          </div>
          <div class="lf-settings-field" id="lf-set-epg-hours-wrap">
            <label class="lf-settings-label" for="lf-set-epg-hours">EPG Guide Window</label>
            <select id="lf-set-epg-hours" class="lf-settings-select">
              <option value="6">6 hours</option>
              <option value="12">12 hours</option>
              <option value="24">24 hours</option>
            </select>
          </div>
          <div class="lf-settings-field">
            <span class="lf-settings-label">EPG Data</span>
            <div class="lf-settings-action-row">
              <button type="button" id="lf-set-refresh-epg" class="lf-btn">${ICONS.refresh}<span>Refresh EPG</span></button>
              <span id="lf-set-refresh-epg-status" class="lf-settings-status">Triggers Jellyfin Guide refresh (admins) and reloads EPG listings.</span>
            </div>
          </div>
          <div class="lf-settings-field">
            <span class="lf-settings-label">History</span>
            <div class="lf-settings-action-row">
              <button type="button" id="lf-set-clear-recents" class="lf-btn">Clear Recently Watched</button>
              <span id="lf-set-clear-recents-status" class="lf-settings-status">Removes your saved recently watched channels.</span>
            </div>
          </div>
          <div class="lf-settings-footer">
            <span id="lf-set-version" class="lf-settings-version"></span>
            <span style="display:inline-flex;gap:0.5rem;">
              <button type="button" id="lf-set-cancel" class="lf-btn">${ICONS.close}<span>Cancel</span></button>
              <button type="submit" class="lf-btn lf-btn-primary">${ICONS.check}<span>Save</span></button>
            </span>
          </div>
        </form>
      </div>
    `;
    settingsModalEl.addEventListener("click", (ev) => {
      if (ev.target === settingsModalEl) closeSettingsModal();
    });
    settingsModalEl.querySelector("#lf-set-close").addEventListener("click", closeSettingsModal);
    settingsModalEl.querySelector("#lf-set-cancel").addEventListener("click", closeSettingsModal);
    settingsModalEl.querySelector("#lf-set-show-vod").addEventListener("change", syncSettingsModalControls);
    settingsModalEl.querySelector("#lf-set-show-epg").addEventListener("change", syncSettingsModalControls);
    settingsModalEl.querySelector("#lf-set-vod-mode").addEventListener("change", syncSettingsModalControls);
    settingsModalEl.querySelector("#lf-set-refresh-epg").addEventListener("click", () => void refreshEpgNow());
    settingsModalEl.querySelector("#lf-set-clear-recents").addEventListener("click", () => clearRecents());
    rootEl.querySelector("#lf-clear-recents-btn").addEventListener("click", () => clearRecents());
    for (const btn of settingsModalEl.querySelectorAll(".lf-theme-swatch")) {
      btn.addEventListener("click", () => selectSettingsThemeSwatch(btn.dataset.theme));
    }
    settingsModalEl.querySelector("#lf-set-player-mode").addEventListener("change", (ev) => {
      const nextMode = normalizePlayerMode(ev.target.value);
      const nextTpl = settingsModalEl.querySelector("#lf-set-external-url")?.value || state.customExternalPlayerUrl || "";
      state.playerMode = nextMode;
      state.customExternalPlayerUrl = nextTpl;
      syncVideoPlayerMode();
      syncSettingsModalControls();
      const current = loadStoredUiSettings({
        defaultTab: state.defaultTab || TAB_LIVE,
        showVodTab: state.showVodTab !== false,
        vodLibraryMode: state.vodLibraryMode || "iptv_only",
        customVodLibraries: state.customVodLibraries || "",
        showEpgTab: state.showEpgTab !== false,
        epgHours: state.epgHours || 12,
        theme: state.theme || "inherit",
        playerMode: nextMode,
        customExternalPlayerUrl: nextTpl,
      });
      const updated = { ...current, playerMode: nextMode, customExternalPlayerUrl: nextTpl };
      saveStoredUiSettings(updated);
      syncUserState("JellyLive/user-state", "PUT", {
        recents: getRecents(),
        uiPrefs: {
          theme: updated.theme,
          epgHours: updated.epgHours,
          defaultTab: updated.defaultTab,
          showVodTab: updated.showVodTab,
          showEpgTab: updated.showEpgTab,
          activeSourceId: state.activeSourceId || null,
          playerMode: nextMode,
          customExternalPlayerUrl: nextTpl || null,
        },
      });
    });
    settingsModalEl.querySelector("#lf-settings-form").addEventListener("submit", (ev) => {
      ev.preventDefault();
      const prefs = {
        defaultTab: settingsModalEl.querySelector("#lf-set-default-tab").value || TAB_LIVE,
        showVodTab: settingsModalEl.querySelector("#lf-set-show-vod").checked,
        vodLibraryMode: settingsModalEl.querySelector("#lf-set-vod-mode").value || "iptv_only",
        customVodLibraries: settingsModalEl.querySelector("#lf-set-custom-vod").value || "",
        showEpgTab: settingsModalEl.querySelector("#lf-set-show-epg").checked,
        epgHours: Number(settingsModalEl.querySelector("#lf-set-epg-hours").value) || 12,
        theme: settingsModalEl.dataset.selectedTheme || state.theme || "inherit",
        playerMode: normalizePlayerMode(settingsModalEl.querySelector("#lf-set-player-mode").value),
        customExternalPlayerUrl: (settingsModalEl.querySelector("#lf-set-external-url")?.value || "").trim(),
      };
      saveStoredUiSettings(prefs);
      applyUiSettings(prefs, { applyDefaultTab: false });
      syncUserState("JellyLive/user-state", "PUT", {
        recents: getRecents(),
        uiPrefs: {
          theme: prefs.theme,
          epgHours: prefs.epgHours,
          defaultTab: prefs.defaultTab,
          showVodTab: prefs.showVodTab,
          showEpgTab: prefs.showEpgTab,
          activeSourceId: state.activeSourceId || null,
          playerMode: prefs.playerMode,
          customExternalPlayerUrl: prefs.customExternalPlayerUrl || null,
        },
      });
      closeSettingsModal();
    });
    document.body.appendChild(settingsModalEl);

    const filterModalEl = document.createElement("div");
    filterModalEl.id = "lf-filter-modal";
    filterModalEl.className = "lf-modal-backdrop";
    filterModalEl.hidden = true;
    filterModalEl.innerHTML = `
      <div class="lf-modal lf-filter-modal" role="dialog" aria-modal="true" aria-labelledby="lf-filter-heading">
        <div class="lf-settings-header">
          <div class="lf-filter-head">
            <h3 id="lf-filter-heading" class="lf-settings-title">${ICONS.filter}<span>Manage categories</span></h3>
            <span class="lf-filter-subtitle">Choose which categories and channels this source shows for you</span>
          </div>
          <button type="button" id="lf-flt-close" class="lf-btn lf-btn-icon" aria-label="Close">${ICONS.close}</button>
        </div>
        <div class="lf-filter-tabs" role="tablist">
          <button type="button" class="lf-pill active" data-flt-kind="live">${ICONS.tv}<span>Live TV</span></button>
          <button type="button" class="lf-pill" data-flt-kind="vod">${ICONS.film}<span>Movies</span></button>
          <button type="button" class="lf-pill" data-flt-kind="series">${ICONS.series}<span>Series</span></button>
        </div>
        <div class="lf-filter-body">
          <section class="lf-filter-pane">
            <div class="lf-filter-bar">
              <span id="lf-flt-cat-summary" class="lf-filter-summary">Total selected: 0 / 0</span>
              <span class="lf-filter-bar-actions">
                <button type="button" id="lf-flt-cat-all" class="lf-btn lf-btn-xs">${ICONS.check}<span>Select all</span></button>
                <button type="button" id="lf-flt-cat-none" class="lf-btn lf-btn-xs">${ICONS.close}<span>Deselect all</span></button>
              </span>
            </div>
            <div class="lf-filter-search-wrap">${ICONS.search}<input id="lf-flt-cat-search" type="search" class="lf-search lf-filter-search" placeholder="Search categories…" /></div>
            <div id="lf-flt-cat-list" class="lf-filter-list"></div>
          </section>
          <section class="lf-filter-pane">
            <div class="lf-filter-bar">
              <span id="lf-flt-item-title" class="lf-filter-summary">Select a category to filter items</span>
              <span class="lf-filter-bar-actions">
                <button type="button" id="lf-flt-item-all" class="lf-btn lf-btn-xs" disabled>${ICONS.check}<span>Select all</span></button>
                <button type="button" id="lf-flt-item-none" class="lf-btn lf-btn-xs" disabled>${ICONS.close}<span>Deselect all</span></button>
              </span>
            </div>
            <div class="lf-filter-search-wrap">${ICONS.search}<input id="lf-flt-item-search" type="search" class="lf-search lf-filter-search" placeholder="Search channels or titles…" disabled /></div>
            <div id="lf-flt-item-list" class="lf-filter-list"></div>
          </section>
        </div>
        <div class="lf-filter-footer">
          <span class="lf-filter-footer-actions">
            <button type="button" id="lf-flt-reset" class="lf-btn">${ICONS.refresh}<span>Reset all</span></button>
            <button type="button" id="lf-flt-pin-btn" class="lf-btn">${ICONS.lock}<span id="lf-flt-pin-label">Set PIN</span></button>
          </span>
          <span id="lf-flt-status" class="lf-filter-status"></span>
          <span class="lf-filter-footer-actions">
            <button type="button" id="lf-flt-cancel" class="lf-btn">${ICONS.close}<span>Close</span></button>
            <button type="button" id="lf-flt-save" class="lf-btn lf-btn-primary">${ICONS.check}<span>Save</span></button>
          </span>
        </div>
      </div>
    `;
    document.body.appendChild(filterModalEl);

    const ufState = {
      sourceId: "",
      kind: "live",
      disabledCats: new Set(),
      disabledItems: new Set(),
      catsByKind: {},
      itemsByKey: {},
      selectedCatId: "",
      selectedCatName: "",
      hasPin: false,
      unlockedPin: "",
      saving: false,
    };

    const syncPinLabel = () => {
      const lbl = filterModalEl.querySelector("#lf-flt-pin-label");
      if (lbl) lbl.textContent = ufState.hasPin ? "Change / Remove PIN" : "Set PIN";
      const pinBtn = filterModalEl.querySelector("#lf-flt-pin-btn");
      if (pinBtn) pinBtn.classList.toggle("is-locked", ufState.hasPin);
    };

    const promptPinDialog = (title, message, initialError = "") => new Promise((resolve) => {
      const wrap = document.createElement("div");
      wrap.className = "lf-modal-backdrop lf-pin-backdrop";
      wrap.innerHTML = `
        <form class="lf-modal lf-pin-modal" role="dialog" aria-modal="true">
          <div class="lf-settings-header">
            <h3 class="lf-settings-title">${ICONS.lock}<span>${title}</span></h3>
            <button type="button" class="lf-btn lf-btn-icon lf-pin-x" aria-label="Cancel">${ICONS.close}</button>
          </div>
          <div class="lf-pin-body">
            <div class="lf-filter-subtitle">${message}</div>
            <input type="password" inputmode="numeric" pattern="[0-9]*" autocomplete="off" class="lf-search lf-pin-input" placeholder="4-12 digits" />
            <div class="lf-pin-err"${initialError ? "" : " hidden"}>${initialError}</div>
          </div>
          <div class="lf-filter-footer">
            <span></span>
            <span class="lf-filter-footer-actions">
              <button type="button" class="lf-btn lf-pin-cancel">${ICONS.close}<span>Cancel</span></button>
              <button type="submit" class="lf-btn lf-btn-primary">${ICONS.check}<span>Confirm</span></button>
            </span>
          </div>
        </form>
      `;
      const input = wrap.querySelector(".lf-pin-input");
      const done = (val) => {
        wrap.remove();
        resolve(val);
      };
      wrap.addEventListener("click", (ev) => {
        if (ev.target === wrap) done(null);
      });
      wrap.querySelector(".lf-pin-x").addEventListener("click", () => done(null));
      wrap.querySelector(".lf-pin-cancel").addEventListener("click", () => done(null));
      wrap.querySelector("form").addEventListener("submit", (ev) => {
        ev.preventDefault();
        done(input.value || "");
      });
      document.body.appendChild(wrap);
      input.focus();
    });

    const closeFilterModal = () => {
      filterModalEl.hidden = true;
    };

    const catKey = (kind, id) => `${kind}:${id}`;
    const isCatDisabled = (kind, id) =>
      ufState.disabledCats.has(catKey(kind, id)) || ufState.disabledCats.has(String(id));
    const isItemDisabled = (kind, id) =>
      ufState.disabledItems.has(catKey(kind, id)) || ufState.disabledItems.has(String(id));

    const renderFilterCats = () => {
      const list = filterModalEl.querySelector("#lf-flt-cat-list");
      const summary = filterModalEl.querySelector("#lf-flt-cat-summary");
      const q = (filterModalEl.querySelector("#lf-flt-cat-search").value || "").trim().toLowerCase();
      const cats = ufState.catsByKind[ufState.kind] || [];
      const selectedTotal = cats.filter((c) => !isCatDisabled(ufState.kind, c.id)).length;
      if (summary) summary.textContent = `Total selected: ${selectedTotal.toLocaleString()} / ${cats.length.toLocaleString()}`;
      list.replaceChildren();
      if (!cats.length) {
        list.innerHTML = `<div class="lf-filter-empty">No categories available.</div>`;
        return;
      }
      const shown = q ? cats.filter((c) => String(c.name || "").toLowerCase().includes(q)) : cats;
      if (!shown.length) {
        list.innerHTML = `<div class="lf-filter-empty">No matching categories.</div>`;
        return;
      }
      const frag = document.createDocumentFragment();
      for (const c of shown) {
        const row = document.createElement("div");
        row.className = `lf-filter-row${ufState.selectedCatId === String(c.id) ? " active" : ""}`;
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.className = "lf-filter-cb";
        cb.checked = !isCatDisabled(ufState.kind, c.id);
        cb.addEventListener("change", () => {
          const k = catKey(ufState.kind, c.id);
          ufState.disabledCats.delete(String(c.id));
          if (cb.checked) ufState.disabledCats.delete(k);
          else ufState.disabledCats.add(k);
          renderFilterCats();
        });
        const label = document.createElement("button");
        label.type = "button";
        label.className = "lf-filter-row-btn";
        const name = document.createElement("span");
        name.className = "lf-filter-row-name";
        name.textContent = c.name || "Unnamed";
        const cnt = document.createElement("span");
        cnt.className = "lf-filter-row-count";
        cnt.textContent = `(${Number(c.itemCount ?? 0).toLocaleString()})`;
        label.append(name, cnt);
        label.addEventListener("click", () => {
          ufState.selectedCatId = String(c.id);
          ufState.selectedCatName = c.name || "Category";
          renderFilterCats();
          void loadFilterItems(ufState.kind, String(c.id), c.name || "Category");
        });
        row.append(cb, label);
        frag.append(row);
      }
      list.append(frag);
    };

    const renderFilterItems = () => {
      const list = filterModalEl.querySelector("#lf-flt-item-list");
      const titleEl = filterModalEl.querySelector("#lf-flt-item-title");
      const allBtn = filterModalEl.querySelector("#lf-flt-item-all");
      const noneBtn = filterModalEl.querySelector("#lf-flt-item-none");
      const searchEl = filterModalEl.querySelector("#lf-flt-item-search");
      if (!ufState.selectedCatId) {
        if (titleEl) titleEl.textContent = "Select a category to filter items";
        allBtn.disabled = true;
        noneBtn.disabled = true;
        searchEl.disabled = true;
        list.innerHTML = `<div class="lf-filter-empty">Click a category on the left to show or hide individual items.</div>`;
        return;
      }
      const cacheKey = `${ufState.kind}:${ufState.selectedCatId}`;
      const items = ufState.itemsByKey[cacheKey] || [];
      allBtn.disabled = !items.length;
      noneBtn.disabled = !items.length;
      searchEl.disabled = !items.length;
      const selectedCount = items.filter((it) => !isItemDisabled(ufState.kind, it.id)).length;
      if (titleEl) titleEl.textContent = `${ufState.selectedCatName} (${selectedCount.toLocaleString()} / ${items.length.toLocaleString()})`;
      const q = (searchEl.value || "").trim().toLowerCase();
      const shown = q ? items.filter((it) => String(it.name || "").toLowerCase().includes(q)) : items;
      list.replaceChildren();
      if (!shown.length) {
        list.innerHTML = `<div class="lf-filter-empty">${items.length ? "No matching items." : "No items in this category."}</div>`;
        return;
      }
      const frag = document.createDocumentFragment();
      for (const it of shown) {
        const row = document.createElement("label");
        row.className = "lf-filter-row";
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.className = "lf-filter-cb";
        cb.checked = !isItemDisabled(ufState.kind, it.id);
        cb.addEventListener("change", () => {
          const k = catKey(ufState.kind, it.id);
          ufState.disabledItems.delete(String(it.id));
          if (cb.checked) ufState.disabledItems.delete(k);
          else ufState.disabledItems.add(k);
          const sc = items.filter((x) => !isItemDisabled(ufState.kind, x.id)).length;
          if (titleEl) titleEl.textContent = `${ufState.selectedCatName} (${sc.toLocaleString()} / ${items.length.toLocaleString()})`;
        });
        const name = document.createElement("span");
        name.className = "lf-filter-row-name";
        name.textContent = it.name || "Untitled";
        row.append(cb, name);
        frag.append(row);
      }
      list.append(frag);
    };

    const loadFilterItems = async (kind, categoryId) => {
      const cacheKey = `${kind}:${categoryId}`;
      const list = filterModalEl.querySelector("#lf-flt-item-list");
      if (ufState.itemsByKey[cacheKey]) {
        renderFilterItems();
        return;
      }
      list.innerHTML = `<div class="lf-filter-empty">Loading items…</div>`;
      try {
        const res = await apiJson(
          `JellyLive/sources/${encodeURIComponent(ufState.sourceId)}/filter-items?kind=${encodeURIComponent(kind)}&categoryId=${encodeURIComponent(categoryId)}`
        );
        ufState.itemsByKey[cacheKey] = Array.isArray(res?.items) ? res.items : [];
      } catch {
        ufState.itemsByKey[cacheKey] = [];
      }
      if (ufState.kind === kind && ufState.selectedCatId === categoryId) {
        renderFilterItems();
      }
    };

    const loadFilterCatalog = async (kind) => {
      ufState.kind = kind;
      ufState.selectedCatId = "";
      ufState.selectedCatName = "";
      filterModalEl.querySelector("#lf-flt-cat-search").value = "";
      filterModalEl.querySelector("#lf-flt-item-search").value = "";
      for (const b of filterModalEl.querySelectorAll("[data-flt-kind]")) {
        b.classList.toggle("active", b.dataset.fltKind === kind);
      }
      renderFilterItems();
      const list = filterModalEl.querySelector("#lf-flt-cat-list");
      if (ufState.catsByKind[kind]) {
        renderFilterCats();
        return;
      }
      list.innerHTML = `<div class="lf-filter-empty">Loading categories…</div>`;
      try {
        const res = await apiJson(
          `JellyLive/sources/${encodeURIComponent(ufState.sourceId)}/filter-catalog?kind=${encodeURIComponent(kind)}`
        );
        ufState.catsByKind[kind] = Array.isArray(res?.categories) ? res.categories : [];
      } catch {
        ufState.catsByKind[kind] = [];
      }
      if (ufState.kind === kind) renderFilterCats();
    };

    const openUserFilterModal = async () => {
      if (!isDirectSourceActive()) return;
      const src = state.sources.find((s) => (s.id ?? s.Id) === state.activeSourceId);
      ufState.sourceId = state.activeSourceId;
      ufState.catsByKind = {};
      ufState.itemsByKey = {};
      ufState.disabledCats = new Set();
      ufState.disabledItems = new Set();
      ufState.hasPin = false;
      ufState.unlockedPin = "";
      const statusEl = filterModalEl.querySelector("#lf-flt-status");
      if (statusEl) statusEl.textContent = "";
      for (const b of filterModalEl.querySelectorAll("[data-flt-kind]")) {
        const k = b.dataset.fltKind;
        if (k === "vod") b.hidden = !(src?.supportsVod ?? src?.SupportsVod);
        else if (k === "series") b.hidden = !(src?.supportsSeries ?? src?.SupportsSeries);
      }
      let existing = null;
      try {
        existing = await apiJson(`JellyLive/sources/${encodeURIComponent(ufState.sourceId)}/user-filters`);
        for (const id of existing?.disabledCategoryIds || []) ufState.disabledCats.add(String(id));
        for (const id of existing?.disabledItemIds || []) ufState.disabledItems.add(String(id));
        ufState.hasPin = Boolean(existing?.hasPin);
      } catch { /* ignore */ }
      syncPinLabel();
      if (ufState.hasPin) {
        let pinErr = "";
        while (true) {
          const entered = await promptPinDialog("Filter PIN Required", "Enter your filter PIN to edit categories and channels.", pinErr);
          if (entered === null) return;
          try {
            await apiJson("JellyLive/sources/user-filters/verify-pin", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ pin: entered }),
            });
            ufState.unlockedPin = entered;
            break;
          } catch {
            pinErr = "Incorrect filter PIN. Try again.";
          }
        }
      }
      filterModalEl.hidden = false;
      const initialKind = state.activeTab === TAB_VOD
        ? (state.vodLibraryId === "__DIRECT_SERIES__" ? "series" : "vod")
        : "live";
      const safeKind = filterModalEl.querySelector(`[data-flt-kind="${initialKind}"]`)?.hidden ? "live" : initialKind;
      await loadFilterCatalog(safeKind);
    };

    filterModalEl.addEventListener("click", (ev) => {
      if (ev.target === filterModalEl) closeFilterModal();
    });
    filterModalEl.querySelector("#lf-flt-close").addEventListener("click", closeFilterModal);
    filterModalEl.querySelector("#lf-flt-cancel").addEventListener("click", closeFilterModal);
    for (const b of filterModalEl.querySelectorAll("[data-flt-kind]")) {
      b.addEventListener("click", () => void loadFilterCatalog(b.dataset.fltKind));
    }
    filterModalEl.querySelector("#lf-flt-cat-search").addEventListener("input", renderFilterCats);
    filterModalEl.querySelector("#lf-flt-item-search").addEventListener("input", renderFilterItems);
    filterModalEl.querySelector("#lf-flt-cat-all").addEventListener("click", () => {
      for (const c of ufState.catsByKind[ufState.kind] || []) {
        ufState.disabledCats.delete(catKey(ufState.kind, c.id));
        ufState.disabledCats.delete(String(c.id));
      }
      renderFilterCats();
    });
    filterModalEl.querySelector("#lf-flt-cat-none").addEventListener("click", () => {
      for (const c of ufState.catsByKind[ufState.kind] || []) {
        ufState.disabledCats.add(catKey(ufState.kind, c.id));
      }
      renderFilterCats();
    });
    filterModalEl.querySelector("#lf-flt-item-all").addEventListener("click", () => {
      const items = ufState.itemsByKey[`${ufState.kind}:${ufState.selectedCatId}`] || [];
      for (const it of items) {
        ufState.disabledItems.delete(catKey(ufState.kind, it.id));
        ufState.disabledItems.delete(String(it.id));
      }
      renderFilterItems();
    });
    filterModalEl.querySelector("#lf-flt-item-none").addEventListener("click", () => {
      const items = ufState.itemsByKey[`${ufState.kind}:${ufState.selectedCatId}`] || [];
      for (const it of items) {
        ufState.disabledItems.add(catKey(ufState.kind, it.id));
      }
      renderFilterItems();
    });
    filterModalEl.querySelector("#lf-flt-reset").addEventListener("click", () => {
      ufState.disabledCats.clear();
      ufState.disabledItems.clear();
      renderFilterCats();
      renderFilterItems();
      const statusEl = filterModalEl.querySelector("#lf-flt-status");
      if (statusEl) statusEl.textContent = "All filters cleared - click Save to apply.";
    });
    filterModalEl.querySelector("#lf-flt-pin-btn").addEventListener("click", async () => {
      const statusEl = filterModalEl.querySelector("#lf-flt-status");
      const newPin = await promptPinDialog(
        ufState.hasPin ? "Change or Remove PIN" : "Set Filter PIN",
        ufState.hasPin
          ? "Enter a new 4-12 digit PIN, or leave empty and confirm to remove the PIN."
          : "Enter a 4-12 digit PIN to lock editing of your personal filters."
      );
      if (newPin === null) return;
      const trimmed = newPin.trim();
      if (trimmed.length > 0 && !/^\d{4,12}$/.test(trimmed)) {
        if (statusEl) statusEl.textContent = "PIN must be 4-12 digits.";
        return;
      }
      try {
        const res = await apiJson("JellyLive/sources/user-filters/pin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            currentPin: ufState.unlockedPin,
            pin: trimmed,
          }),
        });
        ufState.hasPin = Boolean(res?.hasPin);
        ufState.unlockedPin = ufState.hasPin ? trimmed : "";
        syncPinLabel();
        if (statusEl) statusEl.textContent = ufState.hasPin ? "Filter PIN saved." : "Filter PIN removed.";
      } catch (err) {
        if (statusEl) statusEl.textContent = err?.message || "Failed to update PIN.";
      }
    });
    filterModalEl.querySelector("#lf-flt-save").addEventListener("click", async () => {
      if (ufState.saving) return;
      ufState.saving = true;
      const statusEl = filterModalEl.querySelector("#lf-flt-status");
      if (statusEl) statusEl.textContent = "Saving…";
      try {
        await apiJson(`JellyLive/sources/${encodeURIComponent(ufState.sourceId)}/user-filters`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            disabledCategoryIds: [...ufState.disabledCats],
            disabledItemIds: [...ufState.disabledItems],
            pin: ufState.unlockedPin || undefined,
          }),
        });
        state.sourceCache.delete(ufState.sourceId);
        state.directVodAllItems = [];
        state.directVodTotal = 0;
        state.directSeriesAllItems = [];
        state.directSeriesTotal = 0;
        state.epgGridCacheKey = "";
        state.epgGridCachedAt = 0;
        const btn = rootEl?.querySelector("#lf-btn-filter");
        if (btn) btn.classList.toggle("has-filters", ufState.disabledCats.size > 0 || ufState.disabledItems.size > 0);
        closeFilterModal();
        await refreshActiveTab();
      } catch (err) {
        if (statusEl) statusEl.textContent = err?.message || "Failed to save filters.";
      } finally {
        ufState.saving = false;
      }
    });
    window.__lfOpenUserFilterModal = openUserFilterModal;

    searchDialogEl = document.createElement("dialog");
    searchDialogEl.id = "lf-search-dialog";
    searchDialogEl.innerHTML = `
      <form method="dialog" class="lf-sd-row">
        <input id="lf-sd-input" class="lf-sd-input" type="text" inputmode="search" enterkeyhint="search" placeholder="Search channels, numbers, or shows…" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" />
        <button type="button" id="lf-sd-clear" class="lf-btn">Clear</button>
        <button type="submit" class="lf-btn lf-btn-primary">Done</button>
      </form>
    `;
    document.body.appendChild(searchDialogEl);

    reopenPill = document.createElement("button");
    reopenPill.id = "jellylive-reopen-pill";
    reopenPill.type = "button";
    reopenPill.hidden = true;
    reopenPill.textContent = "● Open JellyLive TV";
    reopenPill.addEventListener("click", () => {
      state.manualOpen = true;
      state.classicOverride = false;
      syncVisibility();
    });
    document.body.appendChild(reopenPill);

    for (const vid of [rootEl.querySelector("#lf-video"), rootEl.querySelector("#lf-vod-video")]) {
      if (!vid) continue;
      for (const evt of ["playing", "pause", "ended", "emptied"]) {
        vid.addEventListener(evt, updateLiveDot);
      }
    }

    const vodSheetEl = document.createElement("div");
    vodSheetEl.id = "lf-vod-mobile-sheet";
    vodSheetEl.className = "lf-vod-sheet";
    vodSheetEl.hidden = true;
    rootEl.append(vodSheetEl);

    const closeVodSheet = () => { vodSheetEl.hidden = true; };
    const syncMobileVodTabLabel = () => {
      const vodTabLabel = rootEl.querySelector('.lf-tab[data-tab="vod"] span');
      if (!vodTabLabel) return;
      const isMobile = window.matchMedia?.("(max-width: 860px)").matches;
      if (!isMobile) {
        vodTabLabel.textContent = "VOD";
        return;
      }
      const activePill = rootEl.querySelector("#lf-vod-toolbar .lf-pill.active");
      const nameText = activePill?.querySelector("span:not(.lf-pill-count)")?.textContent?.trim() || "";
      const countText = activePill?.querySelector(".lf-pill-count")?.textContent?.trim() || "";
      const label = !nameText
        ? "VOD"
        : /^vod$/i.test(nameText)
          ? "VOD"
          : `VOD · ${nameText}`;
      vodTabLabel.replaceChildren(document.createTextNode(label));
      if (countText) {
        const cnt = document.createElement("span");
        cnt.className = "lf-pill-count";
        cnt.style.marginLeft = "5px";
        cnt.textContent = countText;
        vodTabLabel.append(cnt);
      }
    };
    const openVodSheet = () => {
      const toolbar = rootEl.querySelector("#lf-vod-toolbar");
      if (!toolbar) return;
      const srcBtns = [...toolbar.querySelectorAll("button.lf-pill")];
      if (!srcBtns.length) return;
      vodSheetEl.replaceChildren();
      for (const orig of srcBtns) {
        const clone = document.createElement("button");
        clone.type = "button";
        clone.className = orig.className;
        clone.innerHTML = orig.innerHTML;
        clone.addEventListener("click", (ev) => {
          ev.stopPropagation();
          closeVodSheet();
          orig.click();
          window.setTimeout(syncMobileVodTabLabel, 0);
        });
        vodSheetEl.append(clone);
      }
      vodSheetEl.hidden = false;
    };
    document.addEventListener("click", (ev) => {
      const vodTabBtn = rootEl.querySelector('.lf-tab[data-tab="vod"]');
      if (!vodSheetEl.hidden && !vodSheetEl.contains(ev.target) && !(vodTabBtn && vodTabBtn.contains(ev.target))) {
        closeVodSheet();
      }
    });
    window.addEventListener("resize", () => {
      closeVodSheet();
      syncMobileVodTabLabel();
    });
    // Keep mobile VOD tab label synced whenever toolbar re-renders
    const toolbarEl = rootEl.querySelector("#lf-vod-toolbar");
    if (toolbarEl && typeof MutationObserver !== "undefined") {
      new MutationObserver(syncMobileVodTabLabel).observe(toolbarEl, { childList: true, subtree: true, attributes: true });
    }

    for (const btn of rootEl.querySelectorAll(".lf-vod-view-btn")) {
      btn.addEventListener("click", () => {
        setVodViewMode(btn.dataset.vodView);
      });
    }
    applyVodViewMode(getVodViewMode());

    for (const btn of rootEl.querySelectorAll(".lf-live-view-btn")) {
      btn.addEventListener("click", () => {
        setLiveViewMode(btn.dataset.liveView);
      });
    }
    applyLiveViewMode(getLiveViewMode());

    for (const btn of rootEl.querySelectorAll(".lf-tab")) {
      btn.addEventListener("click", (ev) => {
        const isMobile = window.matchMedia?.("(max-width: 860px)").matches;
        const target = btn.dataset.tab;
        if (isMobile && target === TAB_VOD && state.activeTab === TAB_VOD) {
          ev.stopPropagation();
          if (vodSheetEl.hidden) openVodSheet();
          else closeVodSheet();
          return;
        }
        closeVodSheet();
        switchTab(target);
        syncMobileVodTabLabel();
      });
    }

    const searchEl = rootEl.querySelector("#lf-search");
    const searchBtn = rootEl.querySelector("#lf-search-btn");
    const searchClear = rootEl.querySelector("#lf-search-clear");
    let liveSearchTimer = null;

    const triggerSearchUpdate = () => {
      state.search = searchEl.value || "";
      if (searchClear) searchClear.hidden = !state.search;
      if (state.activeTab === TAB_LIVE) {
        window.clearTimeout(liveSearchTimer);
        liveSearchTimer = window.setTimeout(() => {
          state.channelLimit = CHANNELS_PAGE_SIZE;
          renderCategories();
          renderChannels(CHANNELS_PAGE_SIZE);
        }, 120);
      } else if (state.activeTab === TAB_EPG) {
        window.clearTimeout(liveSearchTimer);
        liveSearchTimer = window.setTimeout(() => {
          state.epgLimit = EPG_PAGE_SIZE;
          renderCategories();
          void renderEpgGrid(EPG_PAGE_SIZE);
        }, 150);
      } else if (state.activeTab === TAB_VOD) {
        window.clearTimeout(state.vodSearchTimer);
        state.vodSearchTimer = window.setTimeout(() => void loadVodItems(true), 250);
      }
    };

    const sdInput = searchDialogEl.querySelector("#lf-sd-input");
    const sdClear = searchDialogEl.querySelector("#lf-sd-clear");

    const openMobileSearchDialog = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (!searchDialogEl || typeof searchDialogEl.showModal !== "function") {
        searchEl.focus();
        return;
      }
      if (!searchDialogEl.open) {
        sdInput.value = searchEl.value || "";
        sdInput.placeholder = searchEl.placeholder;
        searchDialogEl.showModal();
      }
      sdInput.focus();
      try {
        const len = sdInput.value.length;
        sdInput.setSelectionRange(len, len);
      } catch { /* noop */ }
    };

    sdInput.addEventListener("input", () => {
      searchEl.value = sdInput.value;
      triggerSearchUpdate();
    });
    sdClear.addEventListener("click", () => {
      sdInput.value = "";
      searchEl.value = "";
      triggerSearchUpdate();
      sdInput.focus();
    });
    searchDialogEl.addEventListener("click", (ev) => {
      if (ev.target === searchDialogEl) searchDialogEl.close();
    });

    const isMobileViewport = () => window.matchMedia("(max-width: 860px)").matches;

    const forceSearchFocus = (ev) => {
      if (isMobileViewport()) {
        openMobileSearchDialog(ev);
        return;
      }
      ev.stopPropagation();
      searchEl.readOnly = false;
      searchEl.disabled = false;
      searchEl.focus();
      try {
        const len = searchEl.value.length;
        searchEl.setSelectionRange(len, len);
      } catch { /* noop */ }
    };

    searchBtn?.addEventListener("click", forceSearchFocus);
    searchEl.addEventListener("click", forceSearchFocus);
    searchEl.addEventListener("input", triggerSearchUpdate);
    searchEl.addEventListener("search", triggerSearchUpdate);
    searchEl.addEventListener("change", triggerSearchUpdate);
    searchClear?.addEventListener("click", (ev) => {
      ev.stopPropagation();
      searchEl.value = "";
      triggerSearchUpdate();
      searchEl.focus();
    });

    // Dual-button collapsible + draggable splitters for Live TV panes
    const liveMain = rootEl.querySelector("#lf-live-main");
    const liveCatPane = rootEl.querySelector("#lf-live-cat-pane");
    const liveChPane = rootEl.querySelector("#lf-live-ch-pane");
    const liveStage = rootEl.querySelector("#lf-live-stage");
    const liveSplit1 = rootEl.querySelector("#lf-live-split-1");
    const liveSplit2 = rootEl.querySelector("#lf-live-split-2");

    const liveLayout = {
      catW: Math.max(140, Math.min(380, parseFloat(localStorage.getItem("jellylive:liveCatW") || "230") || 230)),
      chW: Math.max(220, Math.min(620, parseFloat(localStorage.getItem("jellylive:liveChW") || "340") || 340)),
      catCollapsed: false,
      chCollapsed: false,
      stageCollapsed: false,
    };

    const applyLiveLayout = () => {
      liveMain.style.setProperty("--lf-live-cat-w", liveLayout.catCollapsed ? "0px" : `${liveLayout.catW}px`);
      liveMain.style.setProperty(
        "--lf-live-ch-w",
        liveLayout.chCollapsed ? "0px" : liveLayout.stageCollapsed ? "minmax(0, 1fr)" : `${liveLayout.chW}px`
      );
      liveMain.style.setProperty("--lf-live-stage-w", liveLayout.stageCollapsed ? "0px" : "minmax(0, 1fr)");

      liveCatPane.classList.toggle("lf-pane-collapsed", liveLayout.catCollapsed);
      liveChPane.classList.toggle("lf-pane-collapsed", liveLayout.chCollapsed);
      liveStage.classList.toggle("lf-pane-collapsed", liveLayout.stageCollapsed);

      const s1L = liveSplit1.querySelector('[data-side="left"]');
      const s1R = liveSplit1.querySelector('[data-side="right"]');
      const s2L = liveSplit2.querySelector('[data-side="left"]');
      const s2R = liveSplit2.querySelector('[data-side="right"]');

      s1L.textContent = liveLayout.catCollapsed ? "›" : "‹";
      s1L.classList.toggle("active", liveLayout.catCollapsed);
      s1R.textContent = liveLayout.chCollapsed ? "‹" : "›";
      s1R.classList.toggle("active", liveLayout.chCollapsed);
      s2L.textContent = liveLayout.chCollapsed ? "›" : "‹";
      s2L.classList.toggle("active", liveLayout.chCollapsed);
      s2R.textContent = liveLayout.stageCollapsed ? "‹" : "›";
      s2R.classList.toggle("active", liveLayout.stageCollapsed);
    };
    applyLiveLayout();

    const wireSplitBtn = (btn, handler) => {
      btn.addEventListener("pointerdown", (ev) => ev.stopPropagation());
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        handler();
        applyLiveLayout();
      });
    };

    wireSplitBtn(liveSplit1.querySelector('[data-side="left"]'), () => {
      liveLayout.catCollapsed = !liveLayout.catCollapsed;
    });
    wireSplitBtn(liveSplit1.querySelector('[data-side="right"]'), () => {
      liveLayout.chCollapsed = !liveLayout.chCollapsed;
      if (liveLayout.chCollapsed) liveLayout.stageCollapsed = false;
    });
    wireSplitBtn(liveSplit2.querySelector('[data-side="left"]'), () => {
      liveLayout.chCollapsed = !liveLayout.chCollapsed;
      if (liveLayout.chCollapsed) liveLayout.stageCollapsed = false;
    });
    wireSplitBtn(liveSplit2.querySelector('[data-side="right"]'), () => {
      liveLayout.stageCollapsed = !liveLayout.stageCollapsed;
      if (liveLayout.stageCollapsed) liveLayout.chCollapsed = false;
    });

    const wireLiveDrag = (handleEl, onDrag, onReset) => {
      handleEl.addEventListener("dblclick", () => {
        onReset();
        applyLiveLayout();
      });
      handleEl.addEventListener("pointerdown", (ev) => {
        ev.preventDefault();
        handleEl.classList.add("dragging");
        handleEl.setPointerCapture(ev.pointerId);
        const onMove = (moveEv) => {
          onDrag(moveEv);
          applyLiveLayout();
        };
        const onUp = () => {
          handleEl.classList.remove("dragging");
          handleEl.removeEventListener("pointermove", onMove);
          handleEl.removeEventListener("pointerup", onUp);
          handleEl.removeEventListener("pointercancel", onUp);
        };
        handleEl.addEventListener("pointermove", onMove);
        handleEl.addEventListener("pointerup", onUp);
        handleEl.addEventListener("pointercancel", onUp);
      });
    };

    wireLiveDrag(
      liveSplit1,
      (ev) => {
        liveLayout.catCollapsed = false;
        liveLayout.catW = Math.max(140, Math.min(380, Math.round(ev.clientX - liveMain.getBoundingClientRect().left)));
        try { localStorage.setItem("jellylive:liveCatW", String(liveLayout.catW)); } catch { /* noop */ }
      },
      () => {
        liveLayout.catCollapsed = false;
        liveLayout.catW = 230;
        try { localStorage.setItem("jellylive:liveCatW", "230"); } catch { /* noop */ }
      }
    );

    // Resizable + collapsible EPG Categories & Channels columns (auto-sized by default)
    const epgShell = rootEl.querySelector("#lf-epg-shell");
    const epgCatPane = rootEl.querySelector("#lf-epg-cat-pane");
    const epgSplit1 = rootEl.querySelector("#lf-epg-split-1");
    const epgStage = rootEl.querySelector("#lf-epg-stage");
    const epgChSplitter = rootEl.querySelector("#lf-epg-ch-splitter");

    const savedEpgCatW = parseFloat(localStorage.getItem("jellylive:epgCatW") || "");
    const savedEpgChW = parseFloat(localStorage.getItem("jellylive:epgChW") || "");
    const epgLayout = {
      catW: Number.isFinite(savedEpgCatW) ? Math.max(140, Math.min(420, savedEpgCatW)) : null,
      chW: Number.isFinite(savedEpgChW) ? Math.max(150, Math.min(440, savedEpgChW)) : null,
      catCollapsed: false,
      chCollapsed: false,
    };

    const applyEpgLayout = () => {
      if (epgLayout.catCollapsed) {
        epgShell.style.setProperty("--lf-epg-cat-w", "0px");
      } else if (epgLayout.catW !== null) {
        epgShell.style.setProperty("--lf-epg-cat-w", `${epgLayout.catW}px`);
      } else {
        epgShell.style.setProperty("--lf-epg-cat-w", "minmax(160px, max-content)");
      }
      epgCatPane.classList.toggle("lf-pane-collapsed", epgLayout.catCollapsed);

      const autoChW = parseFloat(epgStage.dataset.autoChW || "220") || 220;
      const effectiveChW = epgLayout.chCollapsed ? 0 : (epgLayout.chW !== null ? epgLayout.chW : autoChW);
      epgStage.classList.toggle("lf-epg-ch-collapsed", epgLayout.chCollapsed);
      epgStage.style.setProperty("--lf-epg-ch-w", `${effectiveChW}px`);

      const catToggle = epgSplit1.querySelector('[data-side="left"]');
      if (catToggle) {
        catToggle.textContent = epgLayout.catCollapsed ? "›" : "‹";
        catToggle.classList.toggle("active", epgLayout.catCollapsed);
      }
      const chToggle = epgChSplitter.querySelector('[data-side="left"]');
      if (chToggle) {
        chToggle.textContent = epgLayout.chCollapsed ? "›" : "‹";
        chToggle.classList.toggle("active", epgLayout.chCollapsed);
      }
    };
    applyEpgLayout();

    const wireEpgDrag = (handleEl, onDrag, onReset) => {
      handleEl.addEventListener("dblclick", () => {
        onReset();
        applyEpgLayout();
      });
      handleEl.addEventListener("pointerdown", (ev) => {
        ev.preventDefault();
        handleEl.classList.add("dragging");
        handleEl.setPointerCapture(ev.pointerId);
        const onMove = (moveEv) => {
          onDrag(moveEv);
          applyEpgLayout();
        };
        const onUp = () => {
          handleEl.classList.remove("dragging");
          handleEl.removeEventListener("pointermove", onMove);
          handleEl.removeEventListener("pointerup", onUp);
          handleEl.removeEventListener("pointercancel", onUp);
        };
        handleEl.addEventListener("pointermove", onMove);
        handleEl.addEventListener("pointerup", onUp);
        handleEl.addEventListener("pointercancel", onUp);
      });
    };

    epgSplit1.querySelector('[data-side="left"]').addEventListener("pointerdown", (ev) => ev.stopPropagation());
    epgSplit1.querySelector('[data-side="left"]').addEventListener("click", (ev) => {
      ev.stopPropagation();
      epgLayout.catCollapsed = !epgLayout.catCollapsed;
      applyEpgLayout();
    });

    epgChSplitter.querySelector('[data-side="left"]').addEventListener("pointerdown", (ev) => ev.stopPropagation());
    epgChSplitter.querySelector('[data-side="left"]').addEventListener("click", (ev) => {
      ev.stopPropagation();
      epgLayout.chCollapsed = !epgLayout.chCollapsed;
      applyEpgLayout();
    });

    wireEpgDrag(
      epgSplit1,
      (ev) => {
        epgLayout.catCollapsed = false;
        epgLayout.catW = Math.max(140, Math.min(420, Math.round(ev.clientX - epgShell.getBoundingClientRect().left)));
        try { localStorage.setItem("jellylive:epgCatW", String(epgLayout.catW)); } catch { /* noop */ }
      },
      () => {
        epgLayout.catCollapsed = false;
        epgLayout.catW = null;
        try { localStorage.removeItem("jellylive:epgCatW"); } catch { /* noop */ }
      }
    );

    wireEpgDrag(
      epgChSplitter,
      (ev) => {
        epgLayout.chCollapsed = false;
        epgLayout.chW = Math.max(150, Math.min(440, Math.round(ev.clientX - epgStage.getBoundingClientRect().left)));
        try { localStorage.setItem("jellylive:epgChW", String(epgLayout.chW)); } catch { /* noop */ }
      },
      () => {
        epgLayout.chCollapsed = false;
        epgLayout.chW = null;
        try { localStorage.removeItem("jellylive:epgChW"); } catch { /* noop */ }
      }
    );

    wireLiveDrag(
      liveSplit2,
      (ev) => {
        liveLayout.chCollapsed = false;
        liveLayout.stageCollapsed = false;
        const catRight = liveCatPane.getBoundingClientRect().right + 6;
        liveLayout.chW = Math.max(220, Math.min(620, Math.round(ev.clientX - catRight)));
        try { localStorage.setItem("jellylive:liveChW", String(liveLayout.chW)); } catch { /* noop */ }
      },
      () => {
        liveLayout.chCollapsed = false;
        liveLayout.stageCollapsed = false;
        liveLayout.chW = 340;
        try { localStorage.setItem("jellylive:liveChW", "340"); } catch { /* noop */ }
      }
    );

    // Dual-button collapsible + draggable 50/50 VOD splitter (persisted in localStorage)
    const vodMain = rootEl.querySelector("#lf-vod-main");
    const vodPane = rootEl.querySelector("#lf-vod-pane");
    const vodStage = rootEl.querySelector("#lf-vod-stage");
    const splitter = rootEl.querySelector("#lf-vod-splitter");
    const vodLeftBtn = splitter.querySelector('[data-side="left"]');
    const vodRightBtn = splitter.querySelector('[data-side="right"]');
    let vodLastSplit = 50;
    let vodCollapsedSide = null; // null | "left" | "right"

    const savedSplit = parseFloat(localStorage.getItem("jellylive:vodSplit") || "50");
    if (Number.isFinite(savedSplit) && savedSplit >= 22 && savedSplit <= 78) {
      vodLastSplit = savedSplit;
    }

    const applyVodSplit = (collapsedSide, pct = vodLastSplit) => {
      vodCollapsedSide = collapsedSide;
      if (collapsedSide === null) vodLastSplit = pct;

      if (collapsedSide === "left") {
        vodMain.style.setProperty("--lf-vod-split", "0px");
        vodMain.style.setProperty("--lf-vod-stage", "minmax(0, 1fr)");
      } else if (collapsedSide === "right") {
        vodMain.style.setProperty("--lf-vod-split", "minmax(0, 1fr)");
        vodMain.style.setProperty("--lf-vod-stage", "0px");
      } else {
        vodMain.style.setProperty("--lf-vod-split", `${vodLastSplit}%`);
        vodMain.style.setProperty("--lf-vod-stage", "minmax(0, 1fr)");
      }

      vodPane.classList.toggle("lf-pane-collapsed", collapsedSide === "left");
      vodStage.classList.toggle("lf-pane-collapsed", collapsedSide === "right");
      vodLeftBtn.textContent = collapsedSide === "left" ? "›" : "‹";
      vodLeftBtn.classList.toggle("active", collapsedSide === "left");
      vodRightBtn.textContent = collapsedSide === "right" ? "‹" : "›";
      vodRightBtn.classList.toggle("active", collapsedSide === "right");
    };
    applyVodSplit(null, vodLastSplit);

    vodLeftBtn.addEventListener("pointerdown", (ev) => ev.stopPropagation());
    vodLeftBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      applyVodSplit(vodCollapsedSide === "left" ? null : "left");
    });
    vodRightBtn.addEventListener("pointerdown", (ev) => ev.stopPropagation());
    vodRightBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      applyVodSplit(vodCollapsedSide === "right" ? null : "right");
    });

    splitter.addEventListener("dblclick", () => {
      applyVodSplit(null, 50);
      try { localStorage.setItem("jellylive:vodSplit", "50"); } catch { /* noop */ }
    });
    splitter.addEventListener("pointerdown", (ev) => {
      ev.preventDefault();
      splitter.classList.add("dragging");
      splitter.setPointerCapture(ev.pointerId);
      const onMove = (moveEv) => {
        const rect = vodMain.getBoundingClientRect();
        if (!rect.width) return;
        const pct = Math.max(22, Math.min(78, ((moveEv.clientX - rect.left) / rect.width) * 100));
        applyVodSplit(null, Number(pct.toFixed(1)));
        try { localStorage.setItem("jellylive:vodSplit", pct.toFixed(1)); } catch { /* noop */ }
      };
      const onUp = () => {
        splitter.classList.remove("dragging");
        splitter.removeEventListener("pointermove", onMove);
        splitter.removeEventListener("pointerup", onUp);
        splitter.removeEventListener("pointercancel", onUp);
      };
      splitter.addEventListener("pointermove", onMove);
      splitter.addEventListener("pointerup", onUp);
      splitter.addEventListener("pointercancel", onUp);
    });

    // Reusable horizontal splitter (Player top / Info & Guide bottom) for Live TV & VOD
    const bindHorizontalSplitter = (stageEl, handleEl, storageKey, defaultPct = 66) => {
      const topPane = stageEl.querySelector(".lf-stage-top");
      const botPane = stageEl.querySelector(".lf-stage-bottom");
      const topBtn = handleEl.querySelector('[data-side="top"]');
      const botBtn = handleEl.querySelector('[data-side="bottom"]');
      let lastPct = defaultPct;
      let collapsedSide = null; // null | "top" | "bottom"

      const saved = parseFloat(localStorage.getItem(storageKey) || "");
      if (Number.isFinite(saved) && saved >= 20 && saved <= 85) lastPct = saved;

      const applyHSplit = (side, pct = lastPct) => {
        collapsedSide = side;
        if (side === null) lastPct = pct;

        if (side === "top") {
          stageEl.style.setProperty("--lf-stage-top", "0px");
          stageEl.style.setProperty("--lf-stage-bot", "minmax(0, 1fr)");
        } else if (side === "bottom") {
          stageEl.style.setProperty("--lf-stage-top", "minmax(0, 1fr)");
          stageEl.style.setProperty("--lf-stage-bot", "0px");
        } else {
          stageEl.style.setProperty("--lf-stage-top", `${lastPct}%`);
          stageEl.style.setProperty("--lf-stage-bot", "minmax(0, 1fr)");
        }

        topPane.classList.toggle("lf-pane-collapsed", side === "top");
        botPane.classList.toggle("lf-pane-collapsed", side === "bottom");
        topBtn.textContent = side === "top" ? "▼" : "▲";
        topBtn.classList.toggle("active", side === "top");
        botBtn.textContent = side === "bottom" ? "▲" : "▼";
        botBtn.classList.toggle("active", side === "bottom");
      };
      applyHSplit(null, lastPct);

      topBtn.addEventListener("pointerdown", (ev) => ev.stopPropagation());
      topBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        applyHSplit(collapsedSide === "top" ? null : "top");
      });
      botBtn.addEventListener("pointerdown", (ev) => ev.stopPropagation());
      botBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        applyHSplit(collapsedSide === "bottom" ? null : "bottom");
      });

      handleEl.addEventListener("dblclick", () => {
        applyHSplit(null, defaultPct);
        try { localStorage.setItem(storageKey, String(defaultPct)); } catch { /* noop */ }
      });
      handleEl.addEventListener("pointerdown", (ev) => {
        ev.preventDefault();
        handleEl.classList.add("dragging");
        handleEl.setPointerCapture(ev.pointerId);
        const onMove = (moveEv) => {
          const rect = stageEl.getBoundingClientRect();
          if (!rect.height) return;
          const pct = Math.max(20, Math.min(85, ((moveEv.clientY - rect.top) / rect.height) * 100));
          applyHSplit(null, Number(pct.toFixed(1)));
          try { localStorage.setItem(storageKey, pct.toFixed(1)); } catch { /* noop */ }
        };
        const onUp = () => {
          handleEl.classList.remove("dragging");
          handleEl.removeEventListener("pointermove", onMove);
          handleEl.removeEventListener("pointerup", onUp);
          handleEl.removeEventListener("pointercancel", onUp);
        };
        handleEl.addEventListener("pointermove", onMove);
        handleEl.addEventListener("pointerup", onUp);
        handleEl.addEventListener("pointercancel", onUp);
      });
    };

    bindHorizontalSplitter(liveStage, rootEl.querySelector("#lf-live-hsplit"), "jellylive:liveStageSplit", 66);
    bindHorizontalSplitter(vodStage, rootEl.querySelector("#lf-vod-hsplit"), "jellylive:vodStageSplit", 66);

    rootEl.querySelector("#lf-vod-more").addEventListener("click", () => void loadVodItems(false));
    rootEl.querySelector("#lf-vod-all").addEventListener("click", () => void loadAllVodItems());
      function getFullscreenElement() {
        return (
          document.fullscreenElement ||
          document.webkitFullscreenElement ||
          document.mozFullScreenElement ||
          document.msFullscreenElement ||
          null
        );
      }

      function toggleFullscreen(video) {
        const box = video.closest(".lf-player-box") || video.parentElement;
        if (box && box.classList.contains("lf-fake-fullscreen")) {
          box.classList.remove("lf-fake-fullscreen");
          document.body.classList.remove("lf-fs-lock");
          try { screen.orientation?.unlock?.(); } catch {}
          return;
        }
        if (getFullscreenElement()) {
          const exit = document.exitFullscreen || document.webkitExitFullscreen || document.mozCancelFullScreen || document.msExitFullscreen;
          if (exit) {
            const p = exit.call(document);
            if (p && p.catch) p.catch(() => {});
          }
          document.body.classList.remove("lf-fs-lock");
          try { screen.orientation?.unlock?.(); } catch {}
          return;
        }
        const enterFake = () => {
          if (box) {
            box.classList.add("lf-fake-fullscreen");
            document.body.classList.add("lf-fs-lock");
          }
        };
        const tryEl = (el) => {
          const req = el.requestFullscreen || el.webkitRequestFullscreen || el.mozRequestFullScreen || el.msRequestFullscreen;
          if (!req) return Promise.reject(new Error("no fullscreen"));
          try {
            let r;
            try {
              r = req.call(el, { navigationUI: "hide" });
            } catch {
              r = req.call(el);
            }
            return r && r.catch ? r.catch(() => Promise.reject(new Error("rejected"))) : Promise.resolve();
          } catch (e) {
            return Promise.reject(e);
          }
        };
        const attempt = (box ? tryEl(box) : Promise.reject(new Error("no box")))
          .then(() => {
            try {
              const p = screen.orientation?.lock?.("landscape");
              if (p && p.catch) p.catch(() => {});
            } catch {}
          })
          .catch(() => {
            enterFake();
          });
        void attempt;
      }

  rootEl.querySelector("#lf-vod-btn-stop").addEventListener("click", () => {
      void stopVodStream().then(() => {
        setVodStatus("Playback stopped. Pick a movie or series to watch.");
      });
    });
  rootEl.querySelector("#lf-vod-btn-fs").addEventListener("click", () => {
      const video = rootEl.querySelector("#lf-vod-video");
      if (!video) return;
          toggleFullscreen(video);
    });
    rootEl.querySelector("#lf-btn-stop").addEventListener("click", () => {
      void stopActiveStream().then(() => {
        setStatus("Playback stopped. Pick a channel from the list to watch live.");
      });
    });
    rootEl.querySelector("#lf-btn-prev").addEventListener("click", () => zap(-1));
    rootEl.querySelector("#lf-btn-next").addEventListener("click", () => zap(1));
    rootEl.querySelector("#lf-btn-fs").addEventListener("click", () => {
      const video = rootEl.querySelector("#lf-video");
      if (!video) return;
      toggleFullscreen(video);
    });

    function formatVideoTime(sec) {
      if (!Number.isFinite(sec) || sec < 0) return "0:00";
      const s = Math.floor(sec);
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      const r = s % 60;
      const pad = (n) => String(n).padStart(2, "0");
      return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${m}:${pad(r)}`;
    }

    function showToast(msg, tone = "info") {
      if (!msg) return;
      const key = `toast-${tone}`;
      setActivity(key, msg, msg);
      window.setTimeout(() => clearActivity(key, msg, tone === "error" ? "" : "ok", 2200, msg), 2200);
    }

    function attachVideoControls(video, { isLive = false } = {}) {
      if (!video || video.dataset.lfVctlBound) return;
      const box = video.closest(".lf-player-box");
      if (!box) return;
      video.dataset.lfVctlBound = "1";
      if (state.playerMode !== "custom") {
        box.classList.add("lf-native-player");
        video.setAttribute("controls", "");
      } else {
        box.classList.remove("lf-native-player");
        video.removeAttribute("controls");
      }

      const savedVol = Number(localStorage.getItem("jellylive:volume"));
      if (Number.isFinite(savedVol) && savedVol >= 0 && savedVol <= 1) {
        video.volume = savedVol;
      }

      const bar = document.createElement("div");
      bar.className = "lf-vctl";

      const metaRow = document.createElement("div");
      metaRow.className = "lf-vctl-meta";
      metaRow.hidden = true;
      const metaRatingEl = document.createElement("span");
      metaRatingEl.className = "lf-vctl-rating";
      metaRatingEl.hidden = true;
      const metaEndsEl = document.createElement("span");
      metaEndsEl.className = "lf-vctl-ends";
      metaEndsEl.hidden = true;
      metaRow.append(metaRatingEl, metaEndsEl);
      if (!isLive) bar.append(metaRow);

      const seekRow = document.createElement("div");
      seekRow.className = "lf-vctl-seek-row";
      let seekEl = null;
      let timeCurEl = null;
      let timeRemEl = null;
      let ratingEl = null;
      let endsAtEl = null;
      let livePillBtn = null;

      timeCurEl = document.createElement("span");
      timeCurEl.className = "lf-vctl-time lf-vctl-time-cur";
      timeCurEl.textContent = "0:00";

      seekEl = document.createElement("input");
      seekEl.type = "range";
      seekEl.className = "lf-vctl-seek";
      seekEl.min = "0";
      seekEl.max = "100";
      seekEl.step = "0.1";
      seekEl.value = isLive ? "100" : "0";
      seekEl.setAttribute("aria-label", isLive ? "Time-shift" : "Seek");

      timeRemEl = document.createElement("span");
      timeRemEl.className = "lf-vctl-time lf-vctl-time-rem";
      timeRemEl.textContent = "-0:00";

      seekRow.append(timeCurEl, seekEl, timeRemEl);
      if (isLive) seekRow.hidden = true;
      bar.append(seekRow);

      const row = document.createElement("div");
      row.className = "lf-vctl-row";

      let prevEpBtn = null;
      let nextEpBtn = null;
      if (!isLive) {
        prevEpBtn = document.createElement("button");
        prevEpBtn.type = "button";
        prevEpBtn.className = "lf-vctl-btn";
        prevEpBtn.title = "Previous episode";
        prevEpBtn.setAttribute("aria-label", "Previous episode");
        prevEpBtn.innerHTML = ICONS.prevEp;
        prevEpBtn.hidden = true;
        prevEpBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          const q = state.vodQueue;
          if (q?.playAt && q.index > 0) q.playAt(q.index - 1);
          poke();
        });
        row.append(prevEpBtn);

        const backBtn = document.createElement("button");
        backBtn.type = "button";
        backBtn.className = "lf-vctl-btn lf-vctl-wide lf-vctl-skip";
        backBtn.title = "Back 10s";
        backBtn.setAttribute("aria-label", "Back 10 seconds");
        backBtn.innerHTML = `${ICONS.back10}<span style="margin-left:0.125rem;">10</span>`;
        backBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          seekToTime(getEffectiveTime() - 10);
          showSeekFlash("left", "« 10s");
          poke();
        });
        row.append(backBtn);
      }

      const playBtn = document.createElement("button");
      playBtn.type = "button";
      playBtn.className = "lf-vctl-btn";
      playBtn.title = "Play / Pause";
      playBtn.setAttribute("aria-label", "Play / Pause");
      playBtn.innerHTML = ICONS.play;
      row.append(playBtn);

      const stopOverlayBtn = document.createElement("button");
      stopOverlayBtn.type = "button";
      stopOverlayBtn.className = "lf-vctl-btn";
      stopOverlayBtn.title = "Stop";
      stopOverlayBtn.setAttribute("aria-label", "Stop");
      stopOverlayBtn.innerHTML = ICONS.stop;
      stopOverlayBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        if (isLive) {
          void stopActiveStream().then(() => {
            setStatus("Playback stopped. Pick a channel from the list to watch live.");
          });
        } else {
          void stopVodStream().then(() => {
            setVodStatus("Playback stopped. Pick a movie or series to watch.");
          });
        }
      });
      row.append(stopOverlayBtn);

      if (!isLive) {
        const fwdBtn = document.createElement("button");
        fwdBtn.type = "button";
        fwdBtn.className = "lf-vctl-btn lf-vctl-wide lf-vctl-skip";
        fwdBtn.title = "Forward 10s";
        fwdBtn.setAttribute("aria-label", "Forward 10 seconds");
        fwdBtn.innerHTML = `${ICONS.fwd10}<span style="margin-left:0.125rem;">10</span>`;
        fwdBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          seekToTime(getEffectiveTime() + 10);
          showSeekFlash("right", "10s »");
          poke();
        });
        row.append(fwdBtn);

        nextEpBtn = document.createElement("button");
        nextEpBtn.type = "button";
        nextEpBtn.className = "lf-vctl-btn";
        nextEpBtn.title = "Next episode";
        nextEpBtn.setAttribute("aria-label", "Next episode");
        nextEpBtn.innerHTML = ICONS.nextEp;
        nextEpBtn.hidden = true;
        nextEpBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          const q = state.vodQueue;
          if (q?.playAt && q.index < q.length - 1) q.playAt(q.index + 1);
          poke();
        });
        row.append(nextEpBtn);

        window.__lfSyncVodQueue = () => {
          const q = state.vodQueue;
          const hasQueue = Boolean(q && q.length > 1 && typeof q.playAt === "function");
          if (prevEpBtn) {
            prevEpBtn.hidden = !hasQueue;
            prevEpBtn.disabled = !hasQueue || q.index <= 0;
          }
          if (nextEpBtn) {
            nextEpBtn.hidden = !hasQueue;
            nextEpBtn.disabled = !hasQueue || q.index < 0 || q.index >= q.length - 1;
          }
        };
        window.__lfSyncVodQueue();
      }

      if (isLive) {
        livePillBtn = document.createElement("button");
        livePillBtn.type = "button";
        livePillBtn.className = "lf-vctl-live";
        livePillBtn.title = "Jump to live edge";
        livePillBtn.setAttribute("aria-label", "Jump to live edge");
        livePillBtn.textContent = "LIVE";
        livePillBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          try {
            if (video.seekable && video.seekable.length > 0) {
              const end = video.seekable.end(video.seekable.length - 1);
              if (Number.isFinite(end) && end > 0) {
                video.currentTime = Math.max(0, end - 0.5);
              }
            }
          } catch { /* ignore */ }
          void video.play().catch(() => {});
          poke();
        });
        row.append(livePillBtn);
      } else {
        ratingEl = document.createElement("span");
        ratingEl.className = "lf-vctl-rating";
        ratingEl.hidden = true;
        endsAtEl = document.createElement("span");
        endsAtEl.className = "lf-vctl-ends";
        endsAtEl.hidden = true;
        row.append(ratingEl, endsAtEl);
      }

      const spacer = document.createElement("div");
      spacer.className = "lf-vctl-spacer";
      row.append(spacer);

      const getActiveMediaItem = () => {
        if (isLive) {
          return state.channels?.find((c) => String(c.Id) === String(state.selectedChannelId)) || null;
        }
        return state.vodItems?.find((v) => String(v.Id) === String(state.selectedVodId)) || null;
      };
      const bookmarksKey = () => `jellylive:bookmarks:${getApi()?.getCurrentUserId?.() || "anon"}`;
      const readBookmarks = () => {
        try {
          const parsed = JSON.parse(localStorage.getItem(bookmarksKey()) || "{}");
          return parsed && typeof parsed === "object" ? parsed : {};
        } catch {
          return {};
        }
      };
      const saveBookmark = (itemId, sec) => {
        const all = readBookmarks();
        all[String(itemId)] = { time: Math.max(0, Math.floor(sec)), savedAt: Date.now() };
        try { localStorage.setItem(bookmarksKey(), JSON.stringify(all)); } catch { /* noop */ }
      };

      const favPlayerBtn = document.createElement("button");
      favPlayerBtn.type = "button";
      favPlayerBtn.className = "lf-vctl-btn lf-vctl-fav";
      favPlayerBtn.title = "Add to favorites";
      favPlayerBtn.setAttribute("aria-label", "Add to favorites");
      const syncFavPlayerBtn = () => {
        const item = getActiveMediaItem();
        if (!item) {
          favPlayerBtn.disabled = true;
          favPlayerBtn.classList.remove("active");
          favPlayerBtn.innerHTML = ICONS.heart;
          return;
        }
        favPlayerBtn.disabled = false;
        const active = isLive
          ? getLiveFavSet(state.activeSourceId).has(String(item.Id))
          : isVodFav(item.Id);
        favPlayerBtn.classList.toggle("active", active);
        favPlayerBtn.title = active ? "Remove from favorites" : "Add to favorites";
        favPlayerBtn.setAttribute("aria-label", active ? "Remove from favorites" : "Add to favorites");
        favPlayerBtn.innerHTML = active ? ICONS.heartFilled : ICONS.heart;
      };
      favPlayerBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const item = getActiveMediaItem();
        if (!item) return;
        const added = isLive
          ? toggleLiveFav(state.activeSourceId, item.Id)
          : toggleVodFav(item);
        syncFavPlayerBtn();
        if (isLive) {
          try { renderCategories(); renderChannels(); } catch { /* noop */ }
        }
        showToast(
          added ? `Added "${item.Name}" to favorites.` : `Removed "${item.Name}" from favorites.`,
          "info"
        );
        poke();
      });
      row.append(favPlayerBtn);

      const volWrap = document.createElement("div");
      volWrap.className = "lf-vctl-vol-wrap";

      const muteBtn = document.createElement("button");
      muteBtn.type = "button";
      muteBtn.className = "lf-vctl-btn";
      muteBtn.title = "Volume / Mute";
      muteBtn.setAttribute("aria-label", "Volume / Mute");
      muteBtn.innerHTML = ICONS.volOn;

      const volPop = document.createElement("div");
      volPop.className = "lf-vctl-vol-pop";
      const volPct = document.createElement("span");
      volPct.className = "lf-vctl-vol-pct";
      volPct.textContent = `${Math.round((video.muted ? 0 : video.volume) * 100)}%`;

      const volEl = document.createElement("input");
      volEl.type = "range";
      volEl.className = "lf-vctl-vol";
      volEl.min = "0";
      volEl.max = "1";
      volEl.step = "0.05";
      volEl.value = String(video.muted ? 0 : video.volume);
      volEl.setAttribute("aria-label", "Volume");
      volEl.setAttribute("orient", "vertical");

      volPop.append(volPct, volEl);
      volWrap.append(muteBtn, volPop);
      row.append(volWrap);

      const bookmarkBtn = document.createElement("button");
      bookmarkBtn.type = "button";
      bookmarkBtn.className = "lf-vctl-btn lf-vctl-bookmark";
      bookmarkBtn.title = "Bookmark current time";
      bookmarkBtn.setAttribute("aria-label", "Bookmark current time");
      bookmarkBtn.innerHTML = ICONS.bookmark;
      const syncBookmarkBtn = () => {
        const item = getActiveMediaItem();
        if (!item) {
          bookmarkBtn.disabled = true;
          bookmarkBtn.classList.remove("active");
          bookmarkBtn.innerHTML = ICONS.bookmark;
          return;
        }
        bookmarkBtn.disabled = false;
        const saved = readBookmarks()[String(item.Id)];
        const hasBm = Boolean(saved && Number.isFinite(saved.time));
        bookmarkBtn.classList.toggle("active", hasBm);
        bookmarkBtn.title = hasBm
          ? `Bookmarked at ${formatVideoTime(saved.time)} (click to update)`
          : "Bookmark current time";
        bookmarkBtn.innerHTML = hasBm ? ICONS.bookmarkFilled : ICONS.bookmark;
      };
      bookmarkBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const item = getActiveMediaItem();
        if (!item) return;
        const curSec = getEffectiveTime();
        saveBookmark(item.Id, curSec);
        syncBookmarkBtn();
        showToast(`Bookmarked "${item.Name}" at ${formatVideoTime(curSec)}.`, "info");
        poke();
      });
      row.append(bookmarkBtn);

      if (!isLive) {
        const speeds = [1, 1.25, 1.5, 2];
        const speedBtn = document.createElement("button");
        speedBtn.type = "button";
        speedBtn.className = "lf-vctl-btn lf-vctl-wide lf-vctl-speed-btn";
        speedBtn.title = "Playback speed";
        speedBtn.setAttribute("aria-label", "Playback speed");
        speedBtn.textContent = "1×";
        speedBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          const curIdx = speeds.indexOf(video.playbackRate);
          const next = speeds[(curIdx + 1) % speeds.length];
          video.playbackRate = next;
          speedBtn.textContent = `${next}×`;
          poke();
        });
        row.append(speedBtn);
      }

      const isTvDevice = Boolean(
        window.App?.layoutManager?.tv ||
        document.documentElement?.classList?.contains("layout-tv") ||
        document.body?.classList?.contains("layout-tv") ||
        /Android TV|SmartTV|Tizen|WebOS|BRAVIA|AFT|Xbox|PlayStation|CrKey|Roku|GoogleTV|AppleTV/i.test(navigator.userAgent || "")
      );
      if (!isTvDevice) {
        const castMenu = document.createElement("div");
        castMenu.className = "lf-cast-menu";
        castMenu.hidden = true;
        box.append(castMenu);

        const closeCastMenu = () => { castMenu.hidden = true; };
        const showCastHint = (msg, detail = "") => {
          setActivity("cast-hint", msg, detail || msg);
          window.setTimeout(() => clearActivity("cast-hint", msg, "", 2500, detail || msg), 2400);
        };

        const runBrowserCast = () => {
          closeCastMenu();
          if (!video.currentSrc && !video.src) {
            showCastHint("Play first to cast", "Start a channel or title before casting.");
            return;
          }
          if (video.remote && typeof video.remote.prompt === "function") {
            video.remote.prompt().catch((err) => {
              const name = err?.name || "";
              if (name === "AbortError") return;
              if (name === "NotFoundError") {
                showCastHint("No Cast devices", "No Chromecast or remote playback devices found on this network.");
              } else if (name === "NotSupportedError") {
                showCastHint("Cast unsupported", "This stream (MSE/blob) can't cast directly - use your browser menu -> Cast tab.");
              } else if (name === "InvalidStateError") {
                showCastHint("Cast unavailable", "Stream isn't ready to cast yet.");
              } else {
                showCastHint("Cast failed", err?.message || "Use your browser menu -> Cast tab.");
              }
            });
          } else if (typeof video.webkitShowPlaybackTargetPicker === "function") {
            try {
              video.webkitShowPlaybackTargetPicker();
            } catch (err) {
              showCastHint("Cast failed", err?.message || "AirPlay picker unavailable.");
            }
          } else {
            showCastHint("Cast unavailable", "Browser does not support native casting.");
          }
        };

        const castBtn = document.createElement("button");
        castBtn.type = "button";
        castBtn.className = "lf-vctl-btn";
        castBtn.title = "Cast to device";
        castBtn.setAttribute("aria-label", "Cast to device");
        castBtn.innerHTML = ICONS.cast;
        castBtn.addEventListener("click", async (ev) => {
          ev.stopPropagation();
          poke();
          if (!castMenu.hidden) {
            closeCastMenu();
            return;
          }
          castMenu.innerHTML = `<div class="lf-cast-menu-title">Cast to device</div><div class="lf-cast-menu-empty">Searching devices…</div>`;
          castMenu.hidden = false;

          let sessions = [];
          try {
            const api = getApi();
            const userId = api?.getCurrentUserId?.();
            const myDevId = api?.deviceId?.() || api?._deviceId || "";
            const url = userId ? `Sessions?ControllableByUserId=${encodeURIComponent(userId)}` : "Sessions";
            const res = await apiJson(url, { silent: true });
            sessions = (Array.isArray(res) ? res : []).filter((s) =>
              s && s.Id && s.SupportsRemoteControl !== false && (!myDevId || s.DeviceId !== myDevId)
            );
          } catch {
            sessions = [];
          }

          castMenu.replaceChildren();
          const titleEl = document.createElement("div");
          titleEl.className = "lf-cast-menu-title";
          titleEl.textContent = "Cast to device";
          castMenu.append(titleEl);

          if (!sessions.length) {
            const empty = document.createElement("div");
            empty.className = "lf-cast-menu-empty";
            empty.textContent = "No other Jellyfin devices online.";
            castMenu.append(empty);
          } else {
            for (const s of sessions) {
              const btn = document.createElement("button");
              btn.type = "button";
              btn.className = "lf-cast-menu-item";
              const devName = s.DeviceName || s.Client || "Device";
              const subText = [s.Client, s.UserName].filter(Boolean).join(" · ") || "Jellyfin client";
              const devEl = document.createElement("span");
              devEl.textContent = devName;
              const subEl2 = document.createElement("span");
              subEl2.className = "lf-cast-menu-sub";
              subEl2.textContent = subText;
              btn.append(devEl, subEl2);
              btn.addEventListener("click", async (cev) => {
                cev.stopPropagation();
                closeCastMenu();
                const currentId = isLive ? state.selectedChannelId : state.selectedVodId;
                if (!currentId) {
                  showCastHint("Play first to cast", "Start a channel or title before casting.");
                  return;
                }
                if (isDirectSourceActive()) {
                  showCastHint("Direct IPTV stream", `Direct IPTV streams can't be pushed via Jellyfin remote sessions to ${devName}. Use Browser Cast.`);
                  return;
                }
                try {
                  await apiJson(
                    `Sessions/${encodeURIComponent(s.Id)}/Playing?PlayCommand=PlayNow&ItemIds=${encodeURIComponent(currentId)}`,
                    { method: "POST", silent: true }
                  );
                  showCastHint(`Casting to ${devName}`, `Sent playback command to ${devName}.`);
                } catch (err) {
                  showCastHint("Cast failed", err?.message || `Could not cast to ${devName}.`);
                }
              });
              castMenu.append(btn);
            }
          }

          if (
            (video.remote && typeof video.remote.prompt === "function") ||
            typeof video.webkitShowPlaybackTargetPicker === "function"
          ) {
            const sep = document.createElement("div");
            sep.className = "lf-cast-menu-sep";
            castMenu.append(sep);
            const nativeBtn = document.createElement("button");
            nativeBtn.type = "button";
            nativeBtn.className = "lf-cast-menu-item";
            nativeBtn.innerHTML = `<span>Browser Cast / AirPlay…</span><span class="lf-cast-menu-sub">Chromecast &amp; local devices</span>`;
            nativeBtn.addEventListener("click", (nev) => {
              nev.stopPropagation();
              runBrowserCast();
            });
            castMenu.append(nativeBtn);
          }
        });
        document.addEventListener("click", (ev) => {
          if (!castMenu.hidden && !castMenu.contains(ev.target) && ev.target !== castBtn && !castBtn.contains(ev.target)) {
            closeCastMenu();
          }
        });
        document.addEventListener("keydown", (ev) => {
          if (ev.key === "Escape" && !castMenu.hidden) closeCastMenu();
        });
        row.append(castBtn);
      }

      const supportsStdPip = Boolean(document.pictureInPictureEnabled && typeof video.requestPictureInPicture === "function");
      const supportsWebkitPip = Boolean(
        typeof video.webkitSupportsPresentationMode === "function" &&
        video.webkitSupportsPresentationMode("picture-in-picture") &&
        typeof video.webkitSetPresentationMode === "function"
      );
      if (supportsStdPip || supportsWebkitPip) {
        const pipBtn = document.createElement("button");
        pipBtn.type = "button";
        pipBtn.className = "lf-vctl-btn";
        pipBtn.title = "Picture in Picture";
        pipBtn.setAttribute("aria-label", "Picture in Picture");
        pipBtn.innerHTML = ICONS.pip;
        const syncPipBtn = () => {
          const active =
            document.pictureInPictureElement === video ||
            video.webkitPresentationMode === "picture-in-picture";
          pipBtn.classList.toggle("active", active);
          pipBtn.title = active ? "Exit Picture in Picture" : "Picture in Picture";
          pipBtn.setAttribute("aria-label", active ? "Exit Picture in Picture" : "Picture in Picture");
        };
        pipBtn.addEventListener("click", async (ev) => {
          ev.stopPropagation();
          try {
            if (supportsStdPip) {
              if (document.pictureInPictureElement === video) {
                await document.exitPictureInPicture();
              } else {
                if (video.readyState < 1) {
                  showToast("Start playing a stream first to use Picture in Picture.", "info");
                  return;
                }
                await video.requestPictureInPicture();
              }
            } else if (supportsWebkitPip) {
              const nextMode = video.webkitPresentationMode === "picture-in-picture" ? "inline" : "picture-in-picture";
              video.webkitSetPresentationMode(nextMode);
            }
          } catch (err) {
            const msg = err && err.message ? err.message : "Picture in Picture isn't available in this browser.";
            showToast(`Picture in Picture failed: ${msg}`, "error");
          }
          syncPipBtn();
        });
        video.addEventListener("enterpictureinpicture", syncPipBtn);
        video.addEventListener("leavepictureinpicture", syncPipBtn);
        video.addEventListener("webkitpresentationmodechanged", syncPipBtn);
        row.append(pipBtn);
      }

      const aspectModes = [
        { key: "fit", label: "Fit", cls: "lf-aspect-fit", fit: "contain" },
        { key: "fill", label: "Fill (crop)", cls: "lf-aspect-fill", fit: "cover" },
        { key: "stretch", label: "Stretch", cls: "lf-aspect-stretch", fit: "fill" },
      ];
      const speedModes = [0.5, 0.75, 1, 1.25, 1.5, 2];
      let aspectIdx = 0;

      const settingsBtn = document.createElement("button");
      settingsBtn.type = "button";
      settingsBtn.className = "lf-vctl-btn";
      settingsBtn.title = "Player settings";
      settingsBtn.setAttribute("aria-label", "Player settings");
      settingsBtn.setAttribute("aria-expanded", "false");
      settingsBtn.innerHTML = ICONS.sliders;

      const settingsPanel = document.createElement("div");
      settingsPanel.className = "lf-vctl-settings";
      settingsPanel.hidden = true;
      settingsPanel.setAttribute("role", "dialog");
      settingsPanel.setAttribute("aria-label", "Player settings");
      settingsPanel.addEventListener("click", (ev) => ev.stopPropagation());

      const stHead = document.createElement("div");
      stHead.className = "lf-vctl-st-head";
      const stTitle = document.createElement("span");
      stTitle.textContent = "Settings";
      const stClose = document.createElement("button");
      stClose.type = "button";
      stClose.className = "lf-vctl-st-close";
      stClose.title = "Close settings";
      stClose.setAttribute("aria-label", "Close settings");
      stClose.innerHTML = ICONS.close;
      stHead.append(stTitle, stClose);

      const imgLabel = document.createElement("div");
      imgLabel.className = "lf-vctl-st-label";
      imgLabel.innerHTML = '<span class="lf-vctl-st-dot"></span>IMAGE';

      const imgList = document.createElement("div");
      imgList.className = "lf-vctl-st-list";
      const imgBtns = aspectModes.map((mode, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "lf-vctl-st-item";
        const lbl = document.createElement("span");
        lbl.textContent = mode.label;
        const chk = document.createElement("span");
        chk.className = "lf-vctl-st-check";
        chk.innerHTML = ICONS.check;
        btn.append(lbl, chk);
        btn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          aspectIdx = idx;
          applyAspect();
        });
        imgList.append(btn);
        return btn;
      });

      const applyAspect = () => {
        const mode = aspectModes[aspectIdx];
        aspectModes.forEach((m) => video.classList.remove(m.cls));
        video.classList.add(mode.cls);
        video.style.setProperty("object-fit", mode.fit, "important");
        imgBtns.forEach((btn, idx) => {
          const active = idx === aspectIdx;
          btn.classList.toggle("active", active);
          btn.setAttribute("aria-checked", active ? "true" : "false");
        });
      };

      const spdLabel = document.createElement("div");
      spdLabel.className = "lf-vctl-st-label";
      spdLabel.innerHTML = '<span class="lf-vctl-st-dot"></span>PLAYBACK SPEED';

      const spdRow = document.createElement("div");
      spdRow.className = "lf-vctl-st-speeds";
      const spdBtns = speedModes.map((rate) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "lf-vctl-st-speed";
        btn.textContent = `${rate}×`;
        btn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          video.playbackRate = rate;
          syncSpeed();
        });
        spdRow.append(btn);
        return { rate, btn };
      });

      const syncSpeed = () => {
        const cur = Number(video.playbackRate) || 1;
        spdBtns.forEach(({ rate, btn }) => {
          btn.classList.toggle("active", Math.abs(cur - rate) < 0.01);
        });
      };

      const qualLabel = document.createElement("div");
      qualLabel.className = "lf-vctl-st-label";
      qualLabel.innerHTML = '<span class="lf-vctl-st-dot"></span>QUALITY';

      const qualList = document.createElement("div");
      qualList.className = "lf-vctl-st-list";

      const getActiveHls = () => (isLive ? state.hls : state.vodHls);
      const syncQualityMenu = () => {
        qualList.replaceChildren();
        const hls = getActiveHls();
        const levels = Array.isArray(hls?.levels) ? hls.levels : [];
        if (!hls || levels.length === 0) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "lf-vctl-st-item active";
          btn.disabled = true;
          btn.innerHTML = `<span>Auto (Direct)</span><span class="lf-vctl-st-check">${ICONS.check}</span>`;
          qualList.append(btn);
          return;
        }
        const curLevel = Number(hls.currentLevel);
        const makeQualBtn = (label, levelIdx) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "lf-vctl-st-item";
          const isActive = levelIdx === -1 ? (curLevel < 0 || hls.autoLevelEnabled) : (!hls.autoLevelEnabled && curLevel === levelIdx);
          btn.classList.toggle("active", isActive);
          btn.setAttribute("aria-checked", isActive ? "true" : "false");
          btn.innerHTML = `<span>${label}</span><span class="lf-vctl-st-check">${ICONS.check}</span>`;
          btn.addEventListener("click", (ev) => {
            ev.stopPropagation();
            hls.currentLevel = levelIdx;
            syncQualityMenu();
          });
          return btn;
        };
        qualList.append(makeQualBtn("Auto", -1));
        levels.forEach((lvl, idx) => {
          const h = lvl?.height ? `${lvl.height}p` : `Level ${idx + 1}`;
          const br = lvl?.bitrate ? ` (${Math.round(lvl.bitrate / 1000)} kbps)` : "";
          qualList.append(makeQualBtn(`${h}${br}`, idx));
        });
      };

      const infoOverlay = document.createElement("div");
      infoOverlay.className = "lf-vctl-info";
      infoOverlay.hidden = true;
      infoOverlay.addEventListener("click", (ev) => ev.stopPropagation());
      const infoClose = document.createElement("button");
      infoClose.type = "button";
      infoClose.className = "lf-vctl-st-close lf-vctl-info-close";
      infoClose.title = "Close playback info";
      infoClose.setAttribute("aria-label", "Close playback info");
      infoClose.innerHTML = ICONS.close;
      const infoBody = document.createElement("div");
      infoBody.className = "lf-vctl-info-body";
      infoOverlay.append(infoClose, infoBody);
      box.append(infoOverlay);

      let infoTimer = null;
      const renderPlaybackInfo = () => {
        const hls = getActiveHls();
        const mode = hls ? "HLS" : (isLive && state.mpegts ? "MPEG-TS" : "Direct");
        const res = video.videoWidth && video.videoHeight ? `${video.videoWidth}×${video.videoHeight}` : "—";
        const buffered = video.buffered && video.buffered.length > 0
          ? Math.max(0, video.buffered.end(video.buffered.length - 1) - video.currentTime).toFixed(1) + "s"
          : "0.0s";
        let liveDelay = "—";
        if (isLive && video.seekable && video.seekable.length > 0) {
          const end = video.seekable.end(video.seekable.length - 1);
          liveDelay = `${Math.max(0, end - video.currentTime).toFixed(1)}s`;
        }
        const lvl = hls?.levels?.[hls.currentLevel];
        const bitrate = lvl?.bitrate ? `${Math.round(lvl.bitrate / 1000)} kbps` : "—";
        const item = getActiveMediaItem();
        const bm = item ? readBookmarks()[String(item.Id)] : null;
        const rows = [
          ["Mode", mode],
          ["Resolution", res],
          ["Bitrate", bitrate],
          ["Buffer", buffered],
          ["Speed", `${Number(video.playbackRate || 1)}×`],
          ["Aspect", aspectModes[aspectIdx]?.label || "Fit"],
          isLive ? ["Behind Live", liveDelay] : ["Time", `${formatVideoTime(getEffectiveTime())} / ${formatVideoTime(getEffectiveDuration())}`],
          ["Bookmark", bm ? formatVideoTime(bm.time) : "—"],
        ];
        infoBody.innerHTML = rows.map(([k, v]) => `<div class="lf-vctl-info-row"><span>${k}</span><strong>${v}</strong></div>`).join("");
      };

      const infoToggleBtn = document.createElement("button");
      infoToggleBtn.type = "button";
      infoToggleBtn.className = "lf-vctl-st-item";
      infoToggleBtn.innerHTML = `<span>Playback Info</span><span class="lf-vctl-st-check">${ICONS.info}</span>`;
      const stopInfoTimer = () => {
        if (infoTimer) { window.clearInterval(infoTimer); infoTimer = null; }
      };
      infoToggleBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const show = infoOverlay.hidden;
        infoOverlay.hidden = !show;
        infoToggleBtn.classList.toggle("active", show);
        stopInfoTimer();
        if (show) {
          renderPlaybackInfo();
          infoTimer = window.setInterval(renderPlaybackInfo, 1000);
          closeSettings();
        }
      });
      infoClose.addEventListener("click", (ev) => {
        ev.stopPropagation();
        infoOverlay.hidden = true;
        infoToggleBtn.classList.remove("active");
        stopInfoTimer();
      });

      video.addEventListener("ratechange", syncSpeed);
      applyAspect();
      syncSpeed();

      settingsPanel.append(stHead, imgLabel, imgList, spdLabel, spdRow, qualLabel, qualList, infoToggleBtn);
      box.append(settingsPanel);

      const closeSettings = () => {
        if (settingsPanel.hidden) return;
        settingsPanel.hidden = true;
        settingsBtn.setAttribute("aria-expanded", "false");
      };
      const toggleSettings = (ev) => {
        ev.stopPropagation();
        const open = settingsPanel.hidden;
        settingsPanel.hidden = !open;
        settingsBtn.setAttribute("aria-expanded", open ? "true" : "false");
        if (open) {
          syncSpeed();
          syncQualityMenu();
          syncFavPlayerBtn();
          syncBookmarkBtn();
          box.classList.add("lf-vctl-active");
          box.classList.remove("lf-vctl-idle");
        }
      };

      settingsBtn.addEventListener("click", toggleSettings);
      stClose.addEventListener("click", (ev) => {
        ev.stopPropagation();
        closeSettings();
      });
      document.addEventListener("click", (ev) => {
        if (!settingsPanel.hidden && !settingsPanel.contains(ev.target) && ev.target !== settingsBtn && !settingsBtn.contains(ev.target)) {
          closeSettings();
        }
      });
      document.addEventListener("keydown", (ev) => {
        if (ev.key === "Escape" && !settingsPanel.hidden) closeSettings();
      });

      row.append(settingsBtn);

      const fsBtn = document.createElement("button");
      fsBtn.type = "button";
      fsBtn.className = "lf-vctl-btn";
      const syncFsBtn = () => {
        const inFs = getFullscreenElement() === box || getFullscreenElement() === video || box.classList.contains("lf-fake-fullscreen");
        fsBtn.title = inFs ? "Exit Fullscreen" : "Fullscreen";
        fsBtn.setAttribute("aria-label", inFs ? "Exit Fullscreen" : "Fullscreen");
        fsBtn.innerHTML = inFs ? ICONS.minimize : ICONS.maximize;
      };
      syncFsBtn();
      fsBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        toggleFullscreen(video);
        syncFsBtn();
      });
      document.addEventListener("fullscreenchange", () => {
        if (!getFullscreenElement() && !document.querySelector(".lf-fake-fullscreen")) {
          document.body.classList.remove("lf-fs-lock");
        }
        syncFsBtn();
      });
      document.addEventListener("webkitfullscreenchange", syncFsBtn);
      row.append(fsBtn);

      bar.append(row);
      box.append(bar);

      let idleTimer = null;
      const syncPlay = () => {
        const paused = video.paused || video.ended;
        playBtn.innerHTML = paused ? ICONS.play : ICONS.pause;
        box.classList.toggle("lf-vctl-paused", paused);
        if (paused) {
          box.classList.remove("lf-vctl-idle");
          window.clearTimeout(idleTimer);
        }
        const hasMedia = Boolean(video.currentSrc || video.src);
        stopOverlayBtn.disabled = !hasMedia;
        const extStop = rootEl?.querySelector(isLive ? "#lf-btn-stop" : "#lf-vod-btn-stop");
        if (extStop && hasMedia) extStop.hidden = false;
      };
      const syncVol = () => {
        const muted = video.muted || video.volume === 0;
        const val = muted ? 0 : video.volume;
        muteBtn.innerHTML = muted ? ICONS.volOff : ICONS.volOn;
        volEl.value = String(val);
        volPct.textContent = `${Math.round(val * 100)}%`;
      };
      const getEffectiveDuration = () => {
        const known = Number(video.dataset.lfKnownDuration);
        if (Number.isFinite(known) && known > 0) return known;
        return Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
      };
      const getEffectiveTime = () => {
        const offset = Number(video.dataset.lfSeekOffset) || 0;
        const cur = Number.isFinite(video.currentTime) ? video.currentTime : 0;
        return offset + cur;
      };
      const seekToTime = (targetSec) => {
        const dur = getEffectiveDuration();
        const clamped = Math.max(0, dur > 0 ? Math.min(dur, targetSec) : targetSec);
        const aacBase = video.dataset.lfAacBaseUrl;
        if (aacBase) {
          const startAt = Math.floor(clamped);
          video.dataset.lfSeekOffset = String(startAt);
          video.src = startAt > 0 ? `${aacBase}&start=${startAt}` : aacBase;
          void video.play().catch(() => {});
        } else {
          video.currentTime = clamped;
        }
      };

      let isDraggingSeek = false;
      const syncTime = () => {
        syncFavPlayerBtn();
        syncBookmarkBtn();
        if (isLive) {
          if (video.seekable && video.seekable.length > 0 && seekEl) {
            const start = video.seekable.start(0);
            const end = video.seekable.end(video.seekable.length - 1);
            const span = end - start;
            if (Number.isFinite(span) && span > 2) {
              seekRow.hidden = false;
              const behind = Math.max(0, end - video.currentTime);
              if (!isDraggingSeek) {
                const pct = ((video.currentTime - start) / span) * 100;
                seekEl.value = String(Math.max(0, Math.min(100, pct)));
                if (timeCurEl) timeCurEl.textContent = formatVideoTime(Math.max(0, video.currentTime - start));
                if (timeRemEl) timeRemEl.textContent = `-${formatVideoTime(behind)}`;
              }
              if (livePillBtn) {
                const isBehind = behind > 3;
                livePillBtn.classList.toggle("behind", isBehind);
                livePillBtn.textContent = isBehind ? `LIVE -${formatVideoTime(behind)}` : "LIVE";
              }
            } else {
              seekRow.hidden = true;
              if (livePillBtn) {
                livePillBtn.classList.remove("behind");
                livePillBtn.textContent = "LIVE";
              }
            }
          }
          return;
        }
        if (!seekEl) return;
        const dur = getEffectiveDuration();
        const cur = getEffectiveTime();
        const rem = Math.max(0, dur - cur);
        if (!isDraggingSeek) {
          seekEl.value = dur > 0 ? String(Math.min(100, (cur / dur) * 100)) : "0";
          if (timeCurEl) timeCurEl.textContent = formatVideoTime(cur);
          if (timeRemEl) timeRemEl.textContent = dur > 0 ? `-${formatVideoTime(rem)}` : "-0:00";
        }
        let hasRating = false;
        let hasEnds = false;
        if (ratingEl) {
          const item = getActiveMediaItem();
          const rawRating = Number(item?.CommunityRating ?? item?.__tmdb?.rating ?? item?.__tmdb?.Rating);
          if (Number.isFinite(rawRating) && rawRating > 0) {
            hasRating = true;
            const html = `${ICONS.starFilled}<span>${rawRating.toFixed(1)}</span>`;
            ratingEl.hidden = false;
            ratingEl.innerHTML = html;
            metaRatingEl.hidden = false;
            metaRatingEl.innerHTML = html;
          } else {
            ratingEl.hidden = true;
            metaRatingEl.hidden = true;
          }
        }
        if (endsAtEl) {
          if (dur > 0 && rem > 0) {
            hasEnds = true;
            const endDt = new Date(Date.now() + rem * 1000);
            const txt = `Ends at ${endDt.getHours()}:${String(endDt.getMinutes()).padStart(2, "0")}`;
            endsAtEl.hidden = false;
            endsAtEl.textContent = txt;
            metaEndsEl.hidden = false;
            metaEndsEl.textContent = txt;
          } else {
            endsAtEl.hidden = true;
            metaEndsEl.hidden = true;
          }
        }
        metaRow.hidden = !(hasRating || hasEnds);
      };
      const poke = () => {
        box.classList.add("lf-vctl-active");
        box.classList.remove("lf-vctl-idle");
        window.clearTimeout(idleTimer);
        if (!video.paused && !video.ended) {
          idleTimer = window.setTimeout(() => {
            box.classList.remove("lf-vctl-active");
            box.classList.add("lf-vctl-idle");
          }, 2500);
        }
      };

      playBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        if (video.paused || video.ended) void video.play().catch(() => {});
        else video.pause();
        poke();
      });
      const closeVolPop = () => volWrap.classList.remove("open");
      muteBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const isCoarse = window.matchMedia?.("(pointer: coarse)").matches;
        if (isCoarse && !volWrap.classList.contains("open")) {
          volWrap.classList.add("open");
          poke();
          return;
        }
        video.muted = !video.muted;
        if (!video.muted && video.volume === 0) video.volume = 0.7;
        syncVol();
        poke();
      });
      volPop.addEventListener("click", (ev) => ev.stopPropagation());
      document.addEventListener("click", (ev) => {
        if (!volWrap.contains(ev.target)) closeVolPop();
      });
      document.addEventListener("keydown", (ev) => {
        if (ev.key === "Escape") closeVolPop();
      });
      volEl.addEventListener("input", () => {
        const v = Number(volEl.value);
        video.volume = v;
        video.muted = v === 0;
        try { localStorage.setItem("jellylive:volume", String(v)); } catch { /* noop */ }
        syncVol();
        poke();
      });
      if (seekEl) {
        seekEl.addEventListener("pointerdown", () => { isDraggingSeek = true; });
        seekEl.addEventListener("input", () => {
          isDraggingSeek = true;
          if (isLive && video.seekable && video.seekable.length > 0 && livePillBtn) {
            const start = video.seekable.start(0);
            const end = video.seekable.end(video.seekable.length - 1);
            const preview = start + (Number(seekEl.value) / 100) * (end - start);
            const behind = Math.max(0, end - preview);
            livePillBtn.textContent = behind > 3 ? `LIVE -${formatVideoTime(behind)}` : "LIVE";
            poke();
            return;
          }
          const dur = getEffectiveDuration();
          if (dur > 0) {
            const preview = (Number(seekEl.value) / 100) * dur;
            if (timeCurEl) timeCurEl.textContent = formatVideoTime(preview);
            if (timeRemEl) timeRemEl.textContent = `-${formatVideoTime(Math.max(0, dur - preview))}`;
          }
          poke();
        });
        seekEl.addEventListener("change", () => {
          isDraggingSeek = false;
          if (isLive && video.seekable && video.seekable.length > 0) {
            const start = video.seekable.start(0);
            const end = video.seekable.end(video.seekable.length - 1);
            const target = start + (Number(seekEl.value) / 100) * (end - start);
            video.currentTime = Math.max(start, Math.min(end - 0.5, target));
            poke();
            return;
          }
          const dur = getEffectiveDuration();
          if (dur > 0) {
            seekToTime((Number(seekEl.value) / 100) * dur);
          }
          poke();
        });
      }

      video.addEventListener("click", () => {
        const isCoarse = window.matchMedia?.("(pointer: coarse)").matches;
        if (isCoarse && !video.paused && !video.ended && !box.classList.contains("lf-vctl-active")) {
          // On touch screens, first tap reveals controls instead of pausing unexpectedly
          poke();
          return;
        }
        if (video.paused || video.ended) void video.play().catch(() => {});
        else video.pause();
        poke();
      });
      const seekFlashEl = document.createElement("div");
      seekFlashEl.className = "lf-vctl-seek-flash";
      seekFlashEl.hidden = true;
      box.append(seekFlashEl);
      let seekFlashTimer = null;
      const showSeekFlash = (side, text) => {
        seekFlashEl.dataset.side = side;
        seekFlashEl.textContent = text;
        seekFlashEl.hidden = false;
        window.clearTimeout(seekFlashTimer);
        seekFlashTimer = window.setTimeout(() => { seekFlashEl.hidden = true; }, 650);
      };

      const seekRelative = (deltaSec) => {
        if (isLive) {
          if (!video.seekable || video.seekable.length === 0) return false;
          const start = video.seekable.start(0);
          const end = video.seekable.end(video.seekable.length - 1);
          if (!Number.isFinite(end - start) || end - start <= 2) return false;
          video.currentTime = Math.max(start, Math.min(end - 0.5, video.currentTime + deltaSec));
          return true;
        }
        seekToTime(getEffectiveTime() + deltaSec);
        return true;
      };

      const handleZoneDoubleTap = (clientX) => {
        const rect = video.getBoundingClientRect();
        if (!rect.width) {
          toggleFullscreen(video);
          return;
        }
        const rel = (clientX - rect.left) / rect.width;
        if (rel < 0.35) {
          if (seekRelative(-10)) {
            showSeekFlash("left", "« 10s");
            poke();
          }
        } else if (rel > 0.65) {
          if (seekRelative(10)) {
            showSeekFlash("right", "10s »");
            poke();
          }
        } else {
          toggleFullscreen(video);
        }
      };

      let lastTapTime = 0;
      let lastTapZone = "";
      video.addEventListener("touchend", (ev) => {
        if (!ev.changedTouches || ev.changedTouches.length !== 1) return;
        const touch = ev.changedTouches[0];
        const rect = video.getBoundingClientRect();
        const rel = rect.width ? (touch.clientX - rect.left) / rect.width : 0.5;
        const zone = rel < 0.35 ? "left" : (rel > 0.65 ? "right" : "center");
        const now = Date.now();
        if (now - lastTapTime < 320 && zone === lastTapZone) {
          lastTapTime = 0;
          lastTapZone = "";
          if (ev.cancelable) ev.preventDefault();
          handleZoneDoubleTap(touch.clientX);
        } else {
          lastTapTime = now;
          lastTapZone = zone;
        }
      }, { passive: false });

      video.addEventListener("dblclick", (ev) => {
        handleZoneDoubleTap(ev.clientX);
      });
      video.addEventListener("play", syncPlay);
      video.addEventListener("pause", syncPlay);
      video.addEventListener("ended", syncPlay);
      video.addEventListener("volumechange", syncVol);
      video.addEventListener("timeupdate", syncTime);
      video.addEventListener("loadedmetadata", syncTime);

      box.addEventListener("mousemove", poke);
      box.addEventListener("mouseenter", poke);
      box.addEventListener("mouseleave", () => {
        window.clearTimeout(idleTimer);
        box.classList.remove("lf-vctl-active");
        if (!video.paused && !video.ended) box.classList.remove("lf-vctl-idle");
      });

      syncPlay();
      syncVol();
      syncTime();
    }

    attachVideoControls(rootEl.querySelector("#lf-video"), { isLive: true });
    attachVideoControls(rootEl.querySelector("#lf-vod-video"), { isLive: false });
    syncVideoPlayerMode();
    rootEl.querySelector("#lf-btn-home").addEventListener("click", () => {
      void stopActiveStream();
      void stopVodStream();
      window.location.hash = "#/home";
    });
    rootEl.querySelector("#lf-btn-classic").addEventListener("click", () => {
      state.classicOverride = true;
      state.manualOpen = false;
      void stopActiveStream();
      void stopVodStream();
      closeSettingsModal();
      if (/^#!?\/jellylive(?:$|[/?#])/i.test(window.location.hash || "")) {
        window.location.hash = "#/livetv";
      }
      syncVisibility();
    });
    rootEl.querySelector("#lf-btn-refresh").addEventListener("click", () => {
      void refreshActiveTab();
    });
    rootEl.querySelector("#lf-btn-filter").addEventListener("click", () => {
      if (typeof window.__lfOpenUserFilterModal === "function") void window.__lfOpenUserFilterModal();
    });

    rootEl.querySelector("#lf-btn-settings").addEventListener("click", () => {
      openSettingsModal();
    });

    window.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") {
      const fake = document.querySelector(".lf-fake-fullscreen");
      if (fake) {
        fake.classList.remove("lf-fake-fullscreen");
        document.body.classList.remove("lf-fs-lock");
        return;
      }
    }
      if (!rootEl || rootEl.hidden) return;
      if (ev.key === "Escape" && settingsModalEl && !settingsModalEl.hidden) {
        closeSettingsModal();
        return;
      }
      if (ev.key === "Escape" && detailsModalEl && !detailsModalEl.hidden) {
        closeDetailsModal();
        return;
      }
      const tag = (document.activeElement?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea") return;
      if (ev.key === "/") {
        ev.preventDefault();
        rootEl.querySelector("#lf-search")?.focus();
      } else if (state.activeTab === TAB_LIVE && ev.key === "ArrowUp") {
        ev.preventDefault();
        zap(-1);
      } else if (state.activeTab === TAB_LIVE && ev.key === "ArrowDown") {
        ev.preventDefault();
        zap(1);
      } else if (state.activeTab === TAB_LIVE && ev.key.toLowerCase() === "f") {
        rootEl.querySelector("#lf-btn-fs")?.click();
      }
    });

    window.addEventListener("beforeunload", () => {
      void stopActiveStream();
      void stopVodStream();
    });
  }

  function setGlobalLoading(show, text) {
    const el = rootEl?.querySelector("#lf-global-loader");
    if (!el) return;
    if (text) {
      const label = el.querySelector("#lf-loader-text");
      if (label) label.textContent = text;
    }
    el.hidden = !show;
  }

  async function loadData() {
    if (state.loading) return;
    const api = getApi();
    const userId = api?.getCurrentUserId?.();
    if (!api || !userId) return;

    state.loading = true;
    setActivity("bootstrap", "Loading channels…", "Loading Live TV channels & categories…");
    if (!state.bootstrapped) {
      setGlobalLoading(true, "Loading Live TV channels & categories…");
    }
    try {
      const [boot, chData] = await Promise.all([
        apiJson("JellyLive/bootstrap").catch(() => null),
        apiJson(
          `LiveTv/Channels?UserId=${encodeURIComponent(userId)}&AddCurrentProgram=true&EnableImages=true&EnableUserData=true&Fields=ChannelInfo,Tags&SortBy=SortName`
        ).catch(() => ({ Items: [] })),
      ]);

      if (boot) {
        state.bootMetaLoaded = true;
        if (boot.version) state.version = String(boot.version);
        state.enabled = boot.enabled !== false;
        state.replaceDefault = boot.replaceDefaultLiveTvView !== false;
        state.hasFallbackEpg = !!boot.hasFallbackEpg;
        state.categories = Array.isArray(boot.categories) ? boot.categories : [];
        state.byNumber = boot.byNumber || {};
        state.byName = {};
        for (const [k, v] of Object.entries(boot.byName || {})) {
          state.byName[normalizeName(k)] = v;
        }
        ensureDrawerEntry();
        ensureHomeMediaCard();
        if (!state.enabled) {
          document.documentElement.classList.remove("jellylive-active");
          if (rootEl) rootEl.hidden = true;
          if (reopenPill) reopenPill.hidden = true;
          return;
        }
        const onDedicatedRoute = /^#!?\/jellylive(?:$|[/?#])/i.test(window.location.hash || "");
        const showPluginUi = !state.classicOverride && (state.replaceDefault || state.manualOpen || onDedicatedRoute);
        if (!showPluginUi) {
          document.documentElement.classList.remove("jellylive-active");
          if (rootEl) rootEl.hidden = true;
          if (reopenPill) reopenPill.hidden = false;
        } else {
          document.documentElement.classList.add("jellylive-active");
          syncThemeFromJellyfin();
          if (rootEl) rootEl.hidden = false;
          if (reopenPill) reopenPill.hidden = true;
        }

        const uiPrefs = loadStoredUiSettings({
          defaultTab: (boot.defaultTab || TAB_LIVE).toLowerCase(),
          showVodTab: boot.showVodTab !== false,
          vodLibraryMode: (boot.vodLibraryMode || "iptv_only").toLowerCase(),
          customVodLibraries: boot.customVodLibraries || "",
          showEpgTab: boot.showEpgTab !== false,
          epgHours: 12,
          playerMode: "native",
        });
        applyUiSettings(uiPrefs, { applyDefaultTab: true });
      }

      const items = Array.isArray(chData?.Items) ? chData.Items : [];
      state.jfChannels = items.map((ch) => ({
        ...ch,
        __category: resolveCategory(ch),
      }));

      // Load server-synced per-user state (favorites, recents, UI prefs, active source) silently
      let serverActiveSourceId = null;
      try {
        const uState = await apiJson("JellyLive/user-state");
        if (Array.isArray(uState?.recents) && uState.recents.length) {
          const merged = [...new Set([...uState.recents, ...getRecents()])].slice(0, 50);
          localStorage.setItem(recentsKey(), JSON.stringify(merged));
        }
        const sp = uState?.uiPrefs ?? uState?.UiPrefs;
        if (sp && typeof sp === "object") {
          const srvTheme = sp.theme ?? sp.Theme;
          const srvEpgHours = sp.epgHours ?? sp.EpgHours;
          const srvDefaultTab = sp.defaultTab ?? sp.DefaultTab;
          const srvShowVod = sp.showVodTab ?? sp.ShowVodTab;
          const srvShowEpg = sp.showEpgTab ?? sp.ShowEpgTab;
          const srvPlayerMode = sp.playerMode ?? sp.PlayerMode;
          const srvCustomExtUrl = sp.customExternalPlayerUrl ?? sp.CustomExternalPlayerUrl;
          serverActiveSourceId = sp.activeSourceId ?? sp.ActiveSourceId ?? null;

          const current = loadStoredUiSettings({
            defaultTab: state.defaultTab || TAB_LIVE,
            showVodTab: state.showVodTab !== false,
            vodLibraryMode: state.vodLibraryMode || "iptv_only",
            customVodLibraries: state.customVodLibraries || "",
            showEpgTab: state.showEpgTab !== false,
            epgHours: state.epgHours || 12,
            theme: state.theme || "inherit",
            playerMode: state.playerMode || "native",
            customExternalPlayerUrl: state.customExternalPlayerUrl || "",
          });
          const mergedPrefs = {
            ...current,
            theme: typeof srvTheme === "string" && THEME_IDS.has(srvTheme.toLowerCase()) ? srvTheme.toLowerCase() : current.theme,
            epgHours: [6, 12, 24].includes(Number(srvEpgHours)) ? Number(srvEpgHours) : current.epgHours,
            defaultTab: typeof srvDefaultTab === "string" && srvDefaultTab ? srvDefaultTab.toLowerCase() : current.defaultTab,
            showVodTab: typeof srvShowVod === "boolean" ? srvShowVod : current.showVodTab,
            showEpgTab: typeof srvShowEpg === "boolean" ? srvShowEpg : current.showEpgTab,
            playerMode: typeof srvPlayerMode === "string" && PLAYER_MODES.has(srvPlayerMode.toLowerCase())
              ? srvPlayerMode.toLowerCase()
              : current.playerMode,
            customExternalPlayerUrl: typeof srvCustomExtUrl === "string" ? srvCustomExtUrl : current.customExternalPlayerUrl,
          };
          saveStoredUiSettings(mergedPrefs);
          applyUiSettings(mergedPrefs, { applyDefaultTab: true });
        }
      } catch {
        /* local-only fallback */
      }

      // Load direct v2.0 sources (M3U / Xtream / Stalker) without breaking Jellyfin Live TV
      try {
        const srcRes = await apiJson("JellyLive/sources");
        state.sources = Array.isArray(srcRes?.sources) ? srcRes.sources.filter((s) => s.enabled ?? s.Enabled) : [];
      } catch {
        state.sources = [];
      }

      // Prune deleted sources and invalidate cached entries whose filter count changed
      const liveSourceIds = new Set(state.sources.map((s) => String(s.id ?? s.Id)));
      for (const s of state.sources) {
        const sid = String(s.id ?? s.Id);
        const fCount = Number(s.disabledCategoryCount ?? s.DisabledCategoryCount ?? 0);
        const entry = state.sourceCache.get(sid);
        if (entry && entry.disabledCount !== fCount) {
          state.sourceCache.delete(sid);
        }
      }
      for (const cachedId of [...state.sourceCache.keys()]) {
        if (!liveSourceIds.has(String(cachedId))) {
          state.sourceCache.delete(cachedId);
        }
      }

      // Pick active source: saved per-user choice if still valid, else auto-select when only 1 source exists
      const prevActiveSourceId = state.activeSourceId;
      const availableIds = [];
      if (state.jfChannels.length > 0) availableIds.push("__JELLYFIN__");
      for (const s of state.sources) availableIds.push(s.id ?? s.Id);

      const savedLocal = (() => {
        try { return localStorage.getItem(activeSourceKey()); } catch { return null; }
      })();
      const preferred = serverActiveSourceId || savedLocal;
      if (preferred && availableIds.includes(preferred)) {
        state.activeSourceId = preferred;
      } else if (availableIds.length === 1) {
        state.activeSourceId = availableIds[0];
      } else if (state.jfChannels.length > 0) {
        state.activeSourceId = "__JELLYFIN__";
      } else if (state.sources.length > 0) {
        state.activeSourceId = state.sources[0].id ?? state.sources[0].Id;
      } else {
        // All sources were removed - clear active selection & stale UI completely
        state.activeSourceId = "__JELLYFIN__";
        try { localStorage.removeItem(activeSourceKey()); } catch { /* noop */ }
      }

      const sourceChanged = prevActiveSourceId !== state.activeSourceId || availableIds.length === 0;
      if (sourceChanged) {
        await stopActiveStream();
        await stopVodStream();
        state.channels = [];
        state.selectedChannelId = null;
        state.selectedVodId = null;
        state.selectedCategory = CAT_ALL;
        state.epgRequestId++;
        state.epgGridRequestId++;
        state.vodReqSeq++;
        state.vodLoading = false;
        state.vodLibraries = [];
        state.vodLibraryId = null;
        state.directVodAllItems = [];
        state.directSeriesAllItems = [];
        state.vodItems = [];
        state.vodTotal = 0;
        state.vodStartIndex = 0;
        const epgListEl = rootEl?.querySelector("#lf-epg-list");
        if (epgListEl) epgListEl.replaceChildren();
        renderVodToolbar();
        renderVodList();
      }
      renderSourceSelector();

      if (state.activeSourceId !== "__JELLYFIN__" && liveSourceIds.has(String(state.activeSourceId))) {
        await loadDirectSourceChannels(state.activeSourceId);
      } else {
        state.channels = state.jfChannels;
      }
      state.bootstrapped = true;

      renderCategories();
      renderChannels();
      if (state.activeTab === TAB_EPG) void renderEpgGrid(EPG_PAGE_SIZE);
      if (state.activeTab === TAB_VOD) {
        if (availableIds.length > 0) void loadVodItems(true);
        else { renderVodToolbar(); renderVodList(); }
      }
      if (!state.selectedChannelId) renderNowBar(null);
      if (state.channels.length === 0 && state.sources.length === 0) {
        setPlayerStatus("No sources configured yet. Add an M3U, Xtream, or Stalker source in Dashboard -> Plugins -> JellyLive, or configure a Jellyfin Live TV tuner.");
      }
      void watchRunningGuideTaskIfAny();
    } finally {
      state.loading = false;
      clearActivity("bootstrap");
      setGlobalLoading(false);
    }
  }

  function activeSourceKey() {
    const uid = getApi()?.getCurrentUserId?.() || "anon";
    return `jellylive_active_source_${uid}`;
  }

  function persistActiveSourceId(sourceId) {
    try { localStorage.setItem(activeSourceKey(), sourceId); } catch { /* noop */ }
    syncUserState("JellyLive/user-state", "PUT", {
      recents: getRecents(),
      uiPrefs: {
        theme: state.theme,
        epgHours: state.epgHours,
        defaultTab: state.defaultTab,
        showVodTab: state.showVodTab,
        showEpgTab: state.showEpgTab,
        activeSourceId: sourceId,
        playerMode: state.playerMode || "native",
        customExternalPlayerUrl: state.customExternalPlayerUrl || null,
      },
    });
  }

  function syncFilterButtonVisibility() {
    const btn = rootEl?.querySelector("#lf-btn-filter");
    if (!btn) return;
    btn.hidden = !isDirectSourceActive();
  }

  function renderSourceSelector() {
    const sel = rootEl?.querySelector("#lf-source-select");
    if (!sel) {
      syncFilterButtonVisibility();
      return;
    }
    if (!state.sources.length) {
      sel.hidden = true;
      syncFilterButtonVisibility();
      return;
    }
    sel.hidden = false;
    sel.replaceChildren();
    if (state.jfChannels.length > 0) {
      const jfOpt = document.createElement("option");
      jfOpt.value = "__JELLYFIN__";
      jfOpt.textContent = "Jellyfin Live TV";
      sel.append(jfOpt);
    }
    for (const s of state.sources) {
      const opt = document.createElement("option");
      opt.value = s.id ?? s.Id;
      opt.textContent = s.name ?? s.Name;
      sel.append(opt);
    }
    sel.value = state.activeSourceId;
    syncFilterButtonVisibility();
    if (!sel.dataset.bound) {
      sel.dataset.bound = "1";
      sel.addEventListener("change", () => {
        state.activeSourceId = sel.value || "__JELLYFIN__";
        persistActiveSourceId(state.activeSourceId);
        state.selectedCategory = CAT_ALL;
        state.channelLimit = CHANNELS_PAGE_SIZE;
        void switchActiveSource(state.activeSourceId);
      });
    }
  }

  async function loadDirectSourceChannels(sourceId, seq = state.sourceSwitchSeq, signal = undefined, forceRefresh = false) {
    const cached = !forceRefresh ? state.sourceCache.get(sourceId) : null;
    if (cached && Array.isArray(cached.channels)) {
      if (seq !== state.sourceSwitchSeq) return;
      const favSet = getLiveFavSet(sourceId);
      for (const c of cached.channels) {
        c.UserData = { ...(c.UserData || {}), IsFavorite: favSet.has(String(c.Id)) };
      }
      state.channels = cached.channels;
      return;
    }

    const chEl = rootEl?.querySelector("#lf-channels");
    const catEl = rootEl?.querySelector("#lf-cats");
    if (chEl) chEl.innerHTML = `<div style="padding:1.5rem;color:var(--lf-muted);">Loading Live TV channels…</div>`;
    if (catEl) catEl.innerHTML = `<div style="padding:1rem;color:var(--lf-muted);">Loading categories…</div>`;
    setActivity("source-load", "Loading Live TV…", "Loading channels & categories from source…");
    try {
      const opts = signal ? { signal } : {};
      const [catsRes, chRes] = await Promise.all([
        apiJson(`JellyLive/sources/${encodeURIComponent(sourceId)}/live/categories`, opts),
        apiJson(`JellyLive/sources/${encodeURIComponent(sourceId)}/live/channels`, opts),
      ]);
      if (seq !== state.sourceSwitchSeq) return;
      const catMap = new Map();
      for (const c of catsRes?.categories || []) {
        catMap.set(c.id ?? c.Id, c.name ?? c.Name);
      }
      const favSet = getLiveFavSet(sourceId);
      const mapped = (chRes?.channels || []).map((c) => {
        const catId = c.categoryId ?? c.CategoryId ?? "";
        const id = c.id ?? c.Id;
        return {
          Id: id,
          Name: c.name ?? c.Name,
          ChannelNumber: c.number ?? c.Number ?? "",
          __category: catMap.get(catId) || "Uncategorized",
          __sourceId: sourceId,
          __logoUrl: c.logoUrl ?? c.LogoUrl ?? "",
          UserData: { IsFavorite: favSet.has(String(id)) },
          CurrentProgram: null,
        };
      });
      const srcMeta = state.sources.find((s) => String(s.id ?? s.Id) === String(sourceId));
      const fCount = Number(srcMeta?.disabledCategoryCount ?? srcMeta?.DisabledCategoryCount ?? 0);
      state.sourceCache.set(sourceId, { ...(state.sourceCache.get(sourceId) || {}), channels: mapped, disabledCount: fCount, cachedAt: Date.now() });
      state.channels = mapped;
    } catch (err) {
      if (err?.name === "AbortError" || seq !== state.sourceSwitchSeq) return;
      state.channels = [];
      setPlayerStatus("Failed to load channels from this source.");
    } finally {
      if (seq === state.sourceSwitchSeq) {
        clearActivity("source-load");
      }
    }
  }

  async function refreshActiveTab() {
    if (state.activeTab === TAB_EPG) {
      await renderEpgGrid(state.epgLimit, true);
      return;
    }
    if (state.activeTab === TAB_VOD) {
      if (isDirectSourceActive()) {
        const isSeries = state.vodLibraryId === "__DIRECT_SERIES__";
        const cacheKey = isSeries ? "directSeriesAllItems" : "directVodAllItems";
        const totalKey = isSeries ? "directSeriesTotal" : "directVodTotal";
        const srcCacheKey = isSeries ? "seriesAllItems" : "vodAllItems";
        const srcTotalKey = isSeries ? "seriesTotal" : "vodTotal";
        state[cacheKey] = [];
        state[totalKey] = 0;
        const prev = state.sourceCache.get(state.activeSourceId) || {};
        const next = { ...prev };
        delete next[srcCacheKey];
        delete next[srcTotalKey];
        state.sourceCache.set(state.activeSourceId, next);
      }
      await loadVodItems(true, 60, true);
      return;
    }
    // Live TV
    if (isDirectSourceActive()) {
      const seq = ++state.sourceSwitchSeq;
      state.epgGridCacheKey = "";
      state.epgGridCachedAt = 0;
      await loadDirectSourceChannels(state.activeSourceId, seq, undefined, true);
      if (seq !== state.sourceSwitchSeq) return;
      renderCategories();
      renderChannels(CHANNELS_PAGE_SIZE);
    } else {
      state.epgGridCacheKey = "";
      state.epgGridCachedAt = 0;
      await loadData();
    }
  }

  async function switchActiveSource(sourceId) {
    const seq = ++state.sourceSwitchSeq;
    try { state.sourceAbort?.abort(); } catch { /* noop */ }
    const abort = typeof AbortController !== "undefined" ? new AbortController() : null;
    state.sourceAbort = abort;

    setGlobalLoading(true, "Switching source…");
    syncFilterButtonVisibility();
    try {
      await stopActiveStream();
      await stopVodStream();
      if (seq !== state.sourceSwitchSeq) return;

      // Full reset of previous source state so nothing leaks or gets stuck
      state.channels = [];
      state.selectedChannelId = null;
      state.selectedVodId = null;
      state.selectedCategory = CAT_ALL;
      state.channelLimit = CHANNELS_PAGE_SIZE;
      state.epgLimit = EPG_PAGE_SIZE;
      state.epgRequestId++;
      state.epgGridRequestId++;
      state.vodReqSeq++;
      state.vodLoading = false;
      state.vodLibraries = [];
      state.vodLibraryId = null;
      state.epgGridCacheKey = "";
      state.epgGridCachedAt = 0;
      const srcCached = sourceId !== "__JELLYFIN__" ? state.sourceCache.get(sourceId) : null;
      state.directVodAllItems = Array.isArray(srcCached?.vodAllItems) ? srcCached.vodAllItems : [];
      state.directVodTotal = Number(srcCached?.vodTotal || state.directVodAllItems.length);
      state.directSeriesAllItems = Array.isArray(srcCached?.seriesAllItems) ? srcCached.seriesAllItems : [];
      state.directSeriesTotal = Number(srcCached?.seriesTotal || state.directSeriesAllItems.length);
      state.vodItems = [];
      state.vodTotal = 0;
      state.vodStartIndex = 0;
      clearActivity("vod-load");
      clearActivity("epg-grid");

      const epgListEl = rootEl?.querySelector("#lf-epg-list");
      if (epgListEl) epgListEl.replaceChildren();

      if (sourceId === "__JELLYFIN__") {
        state.channels = state.jfChannels;
      } else {
        const isCached = Boolean(state.sourceCache.get(sourceId)?.channels);
        if (isCached) setGlobalLoading(false);
        await loadDirectSourceChannels(sourceId, seq, abort?.signal);
      }
      if (seq !== state.sourceSwitchSeq) return;

      renderCategories();
      renderChannels(CHANNELS_PAGE_SIZE);
      if (state.activeTab === TAB_EPG) void renderEpgGrid(EPG_PAGE_SIZE);
      if (state.activeTab === TAB_VOD) void loadVodItems(true);
      renderNowBar(null);
    } finally {
      if (seq === state.sourceSwitchSeq) {
        setGlobalLoading(false);
      }
    }
  }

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

  function ensureBootFlags() {
    if (state.bootMetaLoaded || state.bootMetaLoading) return;
    const api = getApi();
    if (!api?.getCurrentUserId?.()) return;
    state.bootMetaLoading = true;
    apiJson("JellyLive/bootstrap")
      .then((boot) => {
        if (!boot) return;
        state.bootMetaLoaded = true;
        if (boot.version) state.version = String(boot.version);
        state.enabled = boot.enabled !== false;
        state.replaceDefault = boot.replaceDefaultLiveTvView !== false;
        ensureDrawerEntry();
        ensureHomeMediaCard();
        state.lastVisKey = "";
        syncVisibility();
      })
      .catch(() => { /* ignore until next poll/navigation */ })
      .finally(() => {
        state.bootMetaLoading = false;
      });
  }

  function syncVisibility() {
    buildUi();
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
      return;
    }

    if (justEntered || !state.bootstrapped) {
      void loadData();
    }

    if (!state.enabled) {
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
      if (/^#!?\/jellylive(?:$|[/?#])/i.test(window.location.hash || "")) {
        window.location.hash = "#/home";
      }
      return;
    }

    const onDedicatedRoute = /^#!?\/jellylive(?:$|[/?#])/i.test(window.location.hash || "");
        const showPluginUi = !state.classicOverride && (state.replaceDefault || state.manualOpen || onDedicatedRoute);
    if (showPluginUi) {
      document.documentElement.classList.add("jellylive-active");
      syncThemeFromJellyfin();
      rootEl.hidden = false;
      reopenPill.hidden = true;
    } else {
      document.documentElement.classList.remove("jellylive-active");
      rootEl.hidden = true;
      reopenPill.hidden = false;
    }
  }

  window.addEventListener("hashchange", syncVisibility);
  window.addEventListener("popstate", syncVisibility);
  window.setInterval(syncVisibility, 1000);
  syncVisibility();
})();
