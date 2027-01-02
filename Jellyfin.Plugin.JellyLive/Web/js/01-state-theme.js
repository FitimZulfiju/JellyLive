(() => {
  if (window.__jellyliveLoaded) return;
  window.__jellyliveLoaded = true;

  const CAT_ALL = "__ALL__";
  const TAB_LIVE = "live";
  const TAB_EPG = "epg";
  const TAB_VOD = "vod";

  const THEMES = [
    {
      id: "inherit",
      label: "Inherit (Jellyfin)",
      swatchBg: "linear-gradient(135deg, #1b1f27 50%, #374151 50%) border-box",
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
    // These two switch between the dark colors below and Daylight on their own
    {
      id: "auto",
      label: "Auto (Day/Night)",
      isLightNow: () => new Date().getHours() >= 7 && new Date().getHours() < 19,
      bg: "#101010",
      surface: "#1b1c1e",
      surface2: "#282a2e",
      surfaceHover: "#35383d",
      stageBg: "#0a0a0b",
      border: "rgba(241, 245, 249, 0.14)",
      text: "#f1f5f9",
      muted: "rgba(241, 245, 249, 0.62)",
      accent: "#00a4dc",
      swatchBg: "linear-gradient(135deg, #f4f5f7 50%, #101010 50%) border-box",
      swatchAccent: "linear-gradient(135deg, #2563eb 50%, #00a4dc 50%) border-box",
    },
    {
      id: "device",
      label: "Device Theme",
      isLightNow: () => window.matchMedia("(prefers-color-scheme: light)").matches,
      bg: "#101010",
      surface: "#1b1c1e",
      surface2: "#282a2e",
      surfaceHover: "#35383d",
      stageBg: "#0a0a0b",
      border: "rgba(241, 245, 249, 0.14)",
      text: "#f1f5f9",
      muted: "rgba(241, 245, 249, 0.62)",
      accent: "#00a4dc",
      swatchBg: "linear-gradient(135deg, #f4f5f7 50%, #101010 50%) border-box",
      swatchAccent: "#00a4dc",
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
    eye: svgIcon('<path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/>'),
    eyeOff: svgIcon('<path d="M17.9 17.9A11 11 0 0 1 12 19C5 19 1 12 1 12a20 20 0 0 1 5.1-5.9M9.9 5.1A10 10 0 0 1 12 5c7 0 11 7 11 7a20 20 0 0 1-2.2 3.2M14.1 14.1a3 3 0 1 1-4.2-4.2"/><line x1="1" y1="1" x2="23" y2="23"/>'),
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
    trash: svgIcon('<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>'),
    lock: svgIcon('<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>'),
    globe: svgIcon('<circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 0 20 15.3 15.3 0 0 1 0-20z"/>'),
    github: svgIcon('<path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 0 0-.94-2.61c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0 0 20 4.77 5.07 5.07 0 0 0 19.91 1S18.73.65 16 2.48a13.38 13.38 0 0 0-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 0 0 5 4.77a5.44 5.44 0 0 0-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 0 0 9 18.13V22"/>'),
    tag: svgIcon('<path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/>'),
    bug: svgIcon('<rect x="8" y="6" width="8" height="14" rx="4"/><path d="M19 7l-3 2"/><path d="M5 7l3 2"/><path d="M19 19l-3-2"/><path d="M5 19l3-2"/><path d="M20 13h-4"/><path d="M4 13h4"/><path d="M10 4l1 2"/><path d="M14 4l-1 2"/>'),
    download: svgIcon('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>'),
  };

  const state = {
    watched: new Set(),
    watchedEpisodeCounts: new Map(),
    watchedAt: null,
    watchedUserId: "",
    nativePlayed: new Map(),
    openSeries: null,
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
    playerMode: "custom",
    customExternalPlayerUrl: "",
    hasFallbackEpg: false,
    liveSort: "default",
    liveEpgOnly: false,
    vodSort: "default",
    vodMinRating: 0,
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
    channelLimit: 60,
    epgLimit: 60,
    sources: [],
    activeSourceId: "__JELLYFIN__",
    jfChannels: [],
    directVodKind: "vod",
    directVodAllItems: [],
    directVodTotal: 0,
    directSeriesAllItems: [],
    directSeriesTotal: 0,
    directMusicAllItems: [],
    directMusicTotal: 0,
    directVodCategories: [],
    directSeriesCategories: [],
    directVodCategoryId: "",
    sourceSwitchSeq: 0,
    sourceAbort: null,
    channelsLoading: false,
    channelsError: "",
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
    // A channel named after the series it shows all day
    if (programEpisodeTitle(prog)) return false;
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
    const container = document.querySelector(".mainDrawer-scrollContainer");
    if (!container) return;
    // Backup only: if Jellyfin already renders a native Live TV link in the drawer, hide ours.
    const hasNativeLiveTvLink = Boolean(
      container.querySelector('a[href*="#/livetv"]:not(#lf-drawer-link), [data-type="livetv"]:not(#lf-drawer-link), [data-collectiontype="livetv"]:not(#lf-drawer-link)')
    );
    if (hasNativeLiveTvLink) {
      removeDrawerEntry();
      return;
    }
    if (document.getElementById("lf-drawer-link")) return;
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

  function currentUserId() {
    return getApi()?.getCurrentUserId?.() || "anon";
  }

  // Saving is a convenience: a full or blocked storage must not break anything
  function storeLocal(key, value) {
    try { localStorage.setItem(key, value); } catch { /* noop */ }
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

  function currentPalette(themeId) {
    const theme = THEMES.find((t) => t.id === themeId);
    return theme?.isLightNow?.() ? THEMES.find((t) => t.id === "light") : theme;
  }

  // Switches an open page when the day ends or the device changes between light and dark
  function followDayAndDevice() {
    if (!rootEl || rootEl.hidden) return;
    const themeId = rootEl.dataset.lfTheme;
    if (!THEMES.find((t) => t.id === themeId)?.isLightNow) return;
    const isLight = currentPalette(themeId).id === "light";
    if (isLight !== (rootEl.style.colorScheme === "light")) syncThemeFromJellyfin(themeId);
  }

  function syncThemeFromJellyfin(overrideThemeId) {
    if (!rootEl) return;
    const bodyStyle = window.getComputedStyle(document.body);
    const rootStyle = window.getComputedStyle(document.documentElement);
    // The symbol font comes last: it only draws what the page's own font lacks
    const fontFamily = `${bodyStyle.fontFamily || "sans-serif"}, "LF Symbols"`;
    const themeId = THEME_IDS.has(overrideThemeId)
      ? overrideThemeId
      : THEME_IDS.has(state.theme)
        ? state.theme
        : "inherit";
    const targets = [
      rootEl,
      detailsModalEl,
      settingsModalEl,
      searchDialogEl,
      reopenPill,
      document.getElementById("lf-about-modal"),
      document.getElementById("lf-filter-modal"),
      ...document.querySelectorAll(".lf-pin-backdrop"),
    ].filter(Boolean);

    if (themeId !== "inherit") {
      const preset = currentPalette(themeId);
      if (preset) {
        for (const el of targets) {
          el.dataset.lfTheme = themeId;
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
          el.style.setProperty("--lf-font", fontFamily);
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
      el.style.setProperty("--lf-font", fontFamily);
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
