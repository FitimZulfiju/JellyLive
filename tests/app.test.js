import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = path.resolve(import.meta.dirname, "..");
const JS_DIR = path.join(ROOT, "Jellyfin.Plugin.JellyLive", "Web", "js");
const APP_JS = fs.readdirSync(JS_DIR)
  .filter((f) => f.endsWith(".js"))
  .sort()
  .map((f) => fs.readFileSync(path.join(JS_DIR, f), "utf8"))
  .join("\n");
const STYLES_DIR = path.join(ROOT, "Jellyfin.Plugin.JellyLive", "Web", "styles");
const APP_CSS = fs.readdirSync(STYLES_DIR)
  .filter((f) => f.endsWith(".css"))
  .sort()
  .map((f) => fs.readFileSync(path.join(STYLES_DIR, f), "utf8"))
  .join("\n");
const CONFIG_HTML = fs.readFileSync(path.join(ROOT, "Jellyfin.Plugin.JellyLive", "Configuration", "configPage.html"), "utf8");
const CSPROJ = fs.readFileSync(path.join(ROOT, "Jellyfin.Plugin.JellyLive", "Jellyfin.Plugin.JellyLive.csproj"), "utf8");
const BUILD_YAML = fs.readFileSync(path.join(ROOT, "build.yaml"), "utf8");
const MANIFEST_JSON = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));

function extractFunction(source, fnName) {
  const start = source.indexOf(`function ${fnName}(`);
  assert.ok(start >= 0, `Could not find function ${fnName}`);
  let depth = 0;
  let started = false;
  for (let i = start; i < source.length; i++) {
    const ch = source[i];
    if (ch === "{") {
      depth++;
      started = true;
    } else if (ch === "}") {
      depth--;
      if (started && depth === 0) {
        return source.slice(start, i + 1);
      }
    }
  }
  throw new Error(`Unclosed function body for ${fnName}`);
}

function loadEpgHelpers() {
  const code = [
    extractFunction(APP_JS, "normalizeName"),
    extractFunction(APP_JS, "stripChannelPrefix"),
    extractFunction(APP_JS, "programEpisodeTitle"),
    extractFunction(APP_JS, "programLabel"),
    extractFunction(APP_JS, "withLineBreaks"),
    extractFunction(APP_JS, "isDummyEpgProgram"),
    extractFunction(APP_JS, "filterRealEpgPrograms"),
    "({ normalizeName, stripChannelPrefix, isDummyEpgProgram, filterRealEpgPrograms, programLabel, withLineBreaks })",
  ].join("\n\n");
  return vm.runInNewContext(code);
}

function loadThemes() {
  const match = APP_JS.match(/const THEMES = (\[[\s\S]*?\n  \]);/);
  assert.ok(match, "Could not find THEMES array in app.js");
  return vm.runInNewContext(`(${match[1]})`);
}

describe("EPG dummy placeholder filtering", () => {
  const { normalizeName, stripChannelPrefix, isDummyEpgProgram, filterRealEpgPrograms, programLabel, withLineBreaks } = loadEpgHelpers();

  it("normalizes whitespace and casing", () => {
    assert.equal(normalizeName("  MNE:   PINK   M "), "mne: pink m");
    assert.equal(normalizeName(""), "");
    assert.equal(normalizeName(null), "");
  });

  it("strips region prefixes", () => {
    assert.equal(stripChannelPrefix("MNE: PINK M"), "pink m");
    assert.equal(stripChannelPrefix("SRB: TVCG 1"), "tvcg 1");
    assert.equal(stripChannelPrefix("UK | BBC One"), "bbc one");
    assert.equal(stripChannelPrefix("[HD] Sky News"), "sky news");
  });

  it("rejects fake channel-name and stub placeholder titles", () => {
    const ch = { Name: "MNE: PINK M" };
    assert.equal(isDummyEpgProgram(ch, null), true);
    assert.equal(isDummyEpgProgram(ch, { Name: "" }), true);
    assert.equal(isDummyEpgProgram(ch, { Name: "MNE: PINK M" }), true);
    assert.equal(isDummyEpgProgram(ch, { Name: "PINK M", Overview: "" }), true);
    assert.equal(isDummyEpgProgram(ch, { Name: "No Title" }), true);
    assert.equal(isDummyEpgProgram(ch, { Name: "No EPG" }), true);
    assert.equal(isDummyEpgProgram(ch, { Name: "Live Broadcast" }), true);
    assert.equal(isDummyEpgProgram(ch, { Name: "Unknown" }), true);
  });

  it("shows the episode title next to the program, but not twice", () => {
    assert.equal(programLabel({ Name: "Space Cats", EpisodeTitle: "The Long Nap" }), "Space Cats · The Long Nap");
    assert.equal(programLabel({ Name: "Space Cats", EpisodeTitle: " space cats " }), "Space Cats");
    assert.equal(programLabel({ Name: "Space Cats: The Long Nap", EpisodeTitle: "The Long Nap" }), "Space Cats: The Long Nap");
    assert.equal(programLabel({ Name: "Space Cats" }), "Space Cats");
    assert.equal(programLabel(null), "");
  });

  it("turns written \\n into real line breaks", () => {
    assert.equal(withLineBreaks("One.\\n\\nTwo.\\r\\nThree.\\n"), "One.\n\nTwo.\nThree.");
    assert.equal(withLineBreaks("One.\nTwo."), "One.\nTwo.");
    assert.equal(withLineBreaks(null), "");
  });

  it("keeps the guide of a channel that is named after its series", () => {
    assert.equal(isDummyEpgProgram({ Name: "Space Cats" }, { Name: "Space Cats", EpisodeTitle: "The Long Nap" }), false);
    assert.equal(isDummyEpgProgram({ Name: "Space Cats" }, { Name: "Space Cats", EpisodeTitle: "Space Cats" }), true);
  });

  it("keeps real shows even if overview is short or title matches channel with real description", () => {
    const ch = { Name: "DK: DISNEY JUNIOR" };
    assert.equal(
      isDummyEpgProgram(ch, { Name: "Bluey - El pulpo", Overview: "" }),
      false
    );
    assert.equal(
      isDummyEpgProgram(ch, { Name: "DK: DISNEY JUNIOR", Overview: "Special morning cartoon marathon" }),
      false
    );
  });

  it("filters mixed program arrays cleanly", () => {
    const ch = { Name: "CRO: HBO 2" };
    const filtered = filterRealEpgPrograms(ch, [
      { Name: "CRO: HBO 2" },
      { Name: "No Title" },
      { Name: "Dune: Part Two", Overview: "Sci-fi feature film" },
    ]);
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0].Name, "Dune: Part Two");
  });
});

describe("Theme definitions & CSS invariants", () => {
  const themes = loadThemes();

  it("defines 8 unique themes with inherit first", () => {
    assert.equal(themes.length, 8);
    assert.equal(themes[0].id, "inherit");
    const ids = new Set(themes.map((t) => t.id));
    assert.equal(ids.size, themes.length);
  });

  it("provides all required palette tokens for every built-in preset", () => {
    const required = ["bg", "surface", "surface2", "surfaceHover", "stageBg", "border", "text", "muted", "accent", "swatchBg", "swatchAccent"];
    for (const theme of themes.slice(1)) {
      for (const key of required) {
        assert.ok(typeof theme[key] === "string" && theme[key].length > 0, `Theme ${theme.id} missing ${key}`);
      }
    }
  });

  it("keeps key CSS fixes intact", () => {
    assert.match(APP_CSS, /\.lf-tab\[hidden\]\s*\{[^}]*display:\s*none\s*!important/i);
    assert.match(APP_CSS, /\.lf-activity-pill\b/);
    assert.match(APP_CSS, /\.lf-btn-badge\b/);
    assert.match(APP_CSS, /grid-template-columns:\s*2\.5rem minmax\(0, 1fr\) auto;/);
    assert.match(APP_CSS, /\.lf-ch-lead\s*\{/);
    assert.match(APP_CSS, /::-webkit-scrollbar-track/);
    assert.doesNotMatch(APP_CSS, /rgba\(15,\s*23,\s*42,\s*0\.45\)/);
  });
});

describe("Frontend feature & state invariants", () => {
  it("preserves list limits and avoids scroll resets on selection", () => {
    assert.match(APP_JS, /channelLimit:\s*60/);
    assert.match(APP_JS, /epgLimit:\s*60/);
    assert.match(APP_JS, /function updateActiveChannelHighlight\(/);
    assert.match(APP_JS, /function updateActiveVodHighlight\(/);
  });

  it("includes selective and clear-all recently watched controls with badge", () => {
    assert.match(APP_JS, /function getVodRecents\(/);
    assert.match(APP_JS, /function pushVodRecent\(/);
    assert.match(APP_JS, /function removeVodRecent\(/);
    assert.match(APP_JS, /function clearVodRecents\(/);
    assert.match(APP_JS, /function getVodFavs\(/);
    assert.match(APP_JS, /function toggleVodFav\(/);
    assert.match(APP_JS, /__VOD_RECENT__/);
    assert.match(APP_JS, /__VOD_FAV__/);
    assert.match(APP_JS, /function removeRecent\(/);
    assert.match(APP_JS, /function clearRecents\(/);
    assert.match(APP_JS, /lf-topbar-fav-btn/);
    assert.match(APP_JS, /lf-topbar-recent-btn/);
    assert.match(APP_JS, /lf-vod-clear-all-btn/);
    assert.match(APP_JS, /lf-vod-group-clear-btn/);
    assert.match(APP_JS, /lf-rm-trash-btn/);
    assert.match(APP_JS, /Show all \(/);
  });

  it("includes settings modal, theme picker, EPG refresh, and activity pill", () => {
    assert.match(APP_JS, /settingsModalEl\.id = "lf-settings-modal"/);
    assert.match(APP_JS, /id="lf-set-refresh-epg"/);
    assert.match(APP_JS, /id="lf-activity-pill"/);
    assert.match(APP_JS, /watchRunningGuideTaskIfAny/);
    assert.match(APP_JS, /lf-epg-ch-splitter/);
  });

  it("keeps admin configPage free of duplicate viewer-only UI prefs", () => {
    assert.doesNotMatch(CONFIG_HTML, /id="lf-default-tab"/);
    assert.doesNotMatch(CONFIG_HTML, /id="lf-show-vod"/);
    assert.doesNotMatch(CONFIG_HTML, /id="lf-show-epg"/);
  });
});

describe("Core utility unit tests (parseRgb, programProgress, resolveCategory, isLiveTvRoute, uiSettings)", () => {
  function loadUtils(windowMock = { location: { hash: "", pathname: "" } }, storage = new Map()) {
    const mockLocalStorage = {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
    };
    const code = [
      `const TAB_LIVE = "live";`,
      `const state = { byNumber: { "7": "Sports" }, byName: { "bbc one": "News" } };`,
      `const THEME_IDS = new Set(["inherit", "oled", "slate", "crimson", "nord", "light", "auto", "device"]);`,
      `const uiSettingsKey = () => "jellylive:ui-settings:test";`,
      extractFunction(APP_JS, "normalizeName"),
      extractFunction(APP_JS, "parseRgb"),
      extractFunction(APP_JS, "programProgress"),
      extractFunction(APP_JS, "resolveCategory"),
      extractFunction(APP_JS, "isLiveTvRoute"),
      extractFunction(APP_JS, "loadStoredUiSettings"),
      "({ parseRgb, programProgress, resolveCategory, isLiveTvRoute, loadStoredUiSettings })",
    ].join("\n\n");
    return vm.runInNewContext(code, { window: windowMock, localStorage: mockLocalStorage, Date, Number, String, JSON });
  }

  it("parseRgb parses rgb, rgba, and rejects invalid input", () => {
    const { parseRgb } = loadUtils();
    assert.deepEqual({ ...parseRgb("rgb(16, 32, 64)") }, { r: 16, g: 32, b: 64, a: 1 });
    assert.deepEqual({ ...parseRgb("rgba(255, 0, 128, 0.5)") }, { r: 255, g: 0, b: 128, a: 0.5 });
    assert.equal(parseRgb("transparent"), null);
    assert.equal(parseRgb(""), null);
  });

  it("programProgress clamps between 0 and 100 and handles bad dates", () => {
    const { programProgress } = loadUtils();
    const now = Date.now();
    assert.equal(programProgress(null), 0);
    assert.equal(programProgress({ StartDate: new Date(now - 60000).toISOString(), EndDate: new Date(now - 60000).toISOString() }), 0);
    assert.equal(programProgress({ StartDate: new Date(now + 60000).toISOString(), EndDate: new Date(now + 120000).toISOString() }), 0);
    assert.equal(programProgress({ StartDate: new Date(now - 120000).toISOString(), EndDate: new Date(now - 60000).toISOString() }), 100);
    const mid = programProgress({ StartDate: new Date(now - 30000).toISOString(), EndDate: new Date(now + 30000).toISOString() });
    assert.ok(mid >= 45 && mid <= 55, `Expected ~50%, got ${mid}`);
  });

  it("resolveCategory prefers number, then name, then tag, then Uncategorized", () => {
    const { resolveCategory } = loadUtils();
    assert.equal(resolveCategory({ ChannelNumber: "7", Name: "BBC One", Tags: ["Movies"] }), "Sports");
    assert.equal(resolveCategory({ ChannelNumber: "99", Name: "  BBC  One ", Tags: ["Movies"] }), "News");
    assert.equal(resolveCategory({ ChannelNumber: "99", Name: "Mystery", Tags: ["Kids"] }), "Kids");
    assert.equal(resolveCategory({ Name: "Orphan" }), "Uncategorized");
  });

  it("isLiveTvRoute matches viewer Live TV routes and never hijacks Dashboard", () => {
    assert.equal(loadUtils({ location: { hash: "#/livetv", pathname: "/web/" } }).isLiveTvRoute(), true);
    assert.equal(loadUtils({ location: { hash: "#!/livetv?tab=guide", pathname: "/web/" } }).isLiveTvRoute(), true);
    assert.equal(loadUtils({ location: { hash: "#/livetv.html", pathname: "/web/" } }).isLiveTvRoute(), true);
    assert.equal(loadUtils({ location: { hash: "#/dashboard/livetv", pathname: "/web/" } }).isLiveTvRoute(), false);
    assert.equal(loadUtils({ location: { hash: "#/home", pathname: "/web/" } }).isLiveTvRoute(), false);
    assert.equal(loadUtils({ location: { hash: "#/dashboard/plugins", pathname: "/web/" } }).isLiveTvRoute(), false);
  });

  it("loadStoredUiSettings falls back cleanly on corrupt JSON, bad epgHours, and unknown theme", () => {
    const fallback = { defaultTab: "live", showVodTab: true, vodLibraryMode: "iptv_only", customVodLibraries: "", showEpgTab: true, epgHours: 12, theme: "inherit" };

    const corrupt = new Map([["jellylive:ui-settings:test", "{broken-json"]]);
    assert.deepEqual(loadUtils(undefined, corrupt).loadStoredUiSettings(fallback), fallback);

    const weird = new Map([["jellylive:ui-settings:test", JSON.stringify({ epgHours: 99, theme: "neon-disco", showVodTab: false })]]);
    const loaded = loadUtils(undefined, weird).loadStoredUiSettings(fallback);
    assert.equal(loaded.epgHours, 12);
    assert.equal(loaded.theme, "inherit");
    assert.equal(loaded.showVodTab, false);
  });
});

describe("Release metadata consistency & secret hygiene", () => {
  it("keeps version synchronized across csproj and build.yaml, and manifest.json valid", () => {
    const csprojVer = CSPROJ.match(/<Version>([^<]+)<\/Version>/)?.[1];
    const asmVer = CSPROJ.match(/<AssemblyVersion>([^<]+)<\/AssemblyVersion>/)?.[1];
    const fileVer = CSPROJ.match(/<FileVersion>([^<]+)<\/FileVersion>/)?.[1];
    const yamlVer = BUILD_YAML.match(/^version:\s*"([^"]+)"/m)?.[1];
    const yamlGuid = BUILD_YAML.match(/^guid:\s*"([^"]+)"/m)?.[1];

    assert.ok(csprojVer, "Missing <Version> in csproj");
    assert.equal(asmVer, csprojVer);
    assert.equal(fileVer, csprojVer);
    assert.equal(yamlVer, csprojVer);
    assert.equal(MANIFEST_JSON[0].guid, yamlGuid);
    assert.ok(Array.isArray(MANIFEST_JSON[0].versions) && MANIFEST_JSON[0].versions.length > 0);
  });

  it("contains no private homelab hostnames or IPs in tracked web/config files", () => {
    const combined = `${APP_JS}\n${APP_CSS}\n${CONFIG_HTML}`;
    assert.doesNotMatch(combined, /minipc|192\.168\.|dispatcharr:9191/i);
  });
});

describe("v2.0 Direct IPTV, VOD/Series, MPEG-TS & Editable Sources invariants", () => {
  it("supports editable sources and Auto/Manual EPG mode in admin configPage", () => {
    assert.match(CONFIG_HTML, /id="JlSrcId"/);
    assert.match(CONFIG_HTML, /value="auto" selected/);
    assert.match(CONFIG_HTML, /function detectSourceUrl\(/);
    assert.match(CONFIG_HTML, /function suggestSourceName\(/);
    assert.match(CONFIG_HTML, /function applyAutoDetectIfActive\(/);
    assert.match(CONFIG_HTML, /id="JlSrcMac"/);
    assert.match(CONFIG_HTML, /id="JlSrcSn"/);
    assert.match(CONFIG_HTML, /id="JlSrcDevId"/);
    assert.match(CONFIG_HTML, /id="JlSrcDevId2"/);
    assert.match(CONFIG_HTML, /id="JlSrcSig"/);
    assert.match(CONFIG_HTML, /id="JlSrcSig2"/);
    assert.match(CONFIG_HTML, /id="JlSrcGenDevIds"/);
    assert.match(CONFIG_HTML, /id="JlSrcGenSnBtn"/);
    assert.match(CONFIG_HTML, /id="JlSrcStUser"/);
    assert.match(CONFIG_HTML, /id="JlSrcStPass"/);
    assert.match(CONFIG_HTML, /id="JlSrcTz"/);
    assert.match(CONFIG_HTML, /id="JlSrcLang"/);
    assert.match(CONFIG_HTML, /id="JlSrcUa"/);
    assert.match(CONFIG_HTML, /id="JlSrcAutoEpg"/);
    assert.match(CONFIG_HTML, /id="JlSrcEpgUrl"/);
    assert.match(CONFIG_HTML, /id="JlCatModal"/);
    assert.match(CONFIG_HTML, /id="JlCatSelectAll"/);
    assert.match(CONFIG_HTML, /id="JlCatDeselectAll"/);
    assert.match(CONFIG_HTML, /id="JlCatInvert"/);
    assert.match(CONFIG_HTML, /category-filters/);
    assert.match(CONFIG_HTML, /id="JlSyncModal"/);
    assert.match(CONFIG_HTML, /sync-status/);
    assert.match(CONFIG_HTML, /stop-sync/);
    assert.match(CONFIG_HTML, /id="JellyLiveEnableTmdb"/);
    assert.match(CONFIG_HTML, /id="JellyLiveTmdbClearCache"/);
    assert.match(CONFIG_HTML, /id="JlSrcCancelBtn"/);
    assert.match(CONFIG_HTML, /\/config"\)\)/);
    assert.match(CONFIG_HTML, /Save Changes/);
  });

  it("wires mpegts.js fallback, direct VOD/Series browser, and EPG auto/manual merge in app.js", () => {
    assert.match(APP_JS, /async function ensureMpegtsJs\(\)/);
    assert.match(APP_JS, /__DIRECT_VOD__/);
    assert.match(APP_JS, /__DIRECT_SERIES__/);
    assert.match(APP_JS, /function usesSourceGuide\(/);
    assert.match(APP_JS, /JellyLive\/user-state/);
  });

  it("shows unified loading indicators across Live TV, VOD, and EPG tabs", () => {
    assert.match(APP_JS, /function beginGlobalRequest\(\)/);
    assert.match(APP_JS, /function endGlobalRequest\(\)/);
    assert.match(APP_JS, /setActivity\("net"/);
    assert.match(APP_JS, /setActivity\("epg-grid"/);
    assert.match(APP_JS, /setActivity\("vod-load"/);
    assert.match(APP_JS, /setActivity\("source-load"/);
    assert.match(APP_JS, /\/channels\?categoryId=/);
    assert.match(APP_JS, /renderVodSkeletonHtml/);
    assert.match(APP_CSS, /\.lf-vod-skel-card/);
    assert.match(APP_JS, /renderChannelSkeletonHtml/);
  });

  it("places source selector directly before settings button and persists selection per user", () => {
    const actionsIdx = APP_JS.indexOf('<div class="lf-topbar-actions">');
    const selectIdx = APP_JS.indexOf('id="lf-source-select"');
    const settingsIdx = APP_JS.indexOf('id="lf-btn-settings"');
    assert.ok(actionsIdx > 0 && selectIdx > actionsIdx && settingsIdx > selectIdx, "source selector must sit inside .lf-topbar-actions right before #lf-btn-settings");
    assert.match(APP_JS, /function activeSourceKey\(\)/);
    assert.match(APP_JS, /function persistActiveSourceId\(/);
    assert.match(APP_JS, /sourceSwitchSeq/);
    assert.match(APP_JS, /vodReqSeq/);
    assert.match(APP_JS, /sourceCache/);
    assert.match(APP_JS, /sourceCache\.delete/);
    assert.match(APP_JS, /function chooseActiveSource\(/);
    assert.match(APP_JS, /AbortController/);
  });

  it("defaults playerMode to custom (JellyLive OSD) and keeps native player toggle", () => {
    assert.match(APP_JS, /playerMode:\s*"custom"/);
    assert.match(APP_JS, /id="lf-set-player-mode"/);
    assert.match(APP_JS, /<option value="custom">JellyLive OSD \(Default\)<\/option>/);
    assert.match(APP_JS, /<option value="native">HTML5 Browser \/ Jellyfin Player<\/option>/);
    assert.doesNotMatch(APP_JS, /<option value="vlc">/);
    assert.doesNotMatch(APP_JS, /<option value="mpv">/);
    assert.doesNotMatch(APP_JS, /<option value="iina">/);
    assert.doesNotMatch(APP_JS, /<option value="m3u">/);
    assert.doesNotMatch(APP_JS, /<option value="custom-url">/);
    assert.doesNotMatch(APP_JS, /id="lf-set-external-url"/);
    assert.match(APP_JS, /id="lf-set-player-hint"/);
    assert.match(APP_JS, /function getJellyfinPlaybackManager\(\)/);
    assert.match(APP_JS, /async function tryPlayNativeJellyfin\(/);
    assert.match(APP_JS, /function syncVideoPlayerMode\(\)/);
    assert.match(APP_CSS, /\.lf-player-box\.lf-native-player \.lf-vctl/);
    assert.match(APP_JS, /playerMode:\s*prefs\.playerMode/);
    assert.match(APP_JS, /prefs\.playerMode \?\? prefs\.PlayerMode/);
  });

  it("includes Issue #20 player controls: favorites, bookmark, quality, playback info, and live time-shift", () => {
    assert.match(APP_JS, /lf-vctl-fav/);
    assert.match(APP_JS, /lf-vctl-bookmark/);
    assert.match(APP_JS, /jellylive:bookmarks:/);
    assert.match(APP_JS, /syncQualityMenu/);
    assert.match(APP_JS, /renderPlaybackInfo/);
    assert.match(APP_JS, /lf-vctl-info/);
    assert.match(APP_JS, /LIVE -\$\{formatVideoTime/);
    assert.match(APP_CSS, /\.lf-vctl-live\.behind/);
    assert.match(APP_CSS, /\.lf-vctl-info/);
  });

  it("includes Live TV and VOD sort controls persisted per user", () => {
    assert.match(APP_JS, /id="lf-live-sort-btn"/);
    assert.match(APP_JS, /id="lf-vod-sort-btn"/);
    assert.match(APP_JS, /jellylive:liveSort:/);
    assert.match(APP_JS, /jellylive:vodSort:/);
    assert.match(APP_JS, /rating-desc/);
    assert.match(APP_JS, /year-desc/);
    assert.match(APP_CSS, /\.lf-sort-menu/);
    assert.match(APP_CSS, /\.lf-toggle-divider/);
  });
});

describe("Custom sources (Radio / Music) & audio player invariants", () => {
  it("hides Radio Browser and Audius from Type dropdown and auto-detects both as type 3", () => {
    assert.doesNotMatch(CONFIG_HTML, /<option[^>]*value="3"[^>]*>/);
    assert.doesNotMatch(CONFIG_HTML, /<option[^>]*value="6"[^>]*>/);
    assert.doesNotMatch(CONFIG_HTML, /Radio Browser<\/option>/);
    assert.doesNotMatch(CONFIG_HTML, /Audius Music<\/option>/);
    assert.match(CONFIG_HTML, /radio-browser\\\.info/);
    assert.match(CONFIG_HTML, /audius\\\.co/);
    assert.match(CONFIG_HTML, /page\.dataset\.autoType/);
    assert.match(CONFIG_HTML, /CUSTOM SOURCE/);
    assert.doesNotMatch(CONFIG_HTML, /type:\s*"6"/);
  });

  it("uses dedicated topbar tab for custom sources and hides Live TV, VOD, and EPG tabs", () => {
    assert.match(APP_JS, /id="lf-topbar-custom-tab"/);
    assert.match(APP_JS, /function isCustomSource\(/);
    assert.match(APP_JS, /function syncSourceTabVisibility\(\)/);
    assert.match(APP_JS, /liveTab\.hidden = isCustom/);
    assert.match(APP_JS, /vodTab\.hidden = isCustom \|\| !state\.showVodTab/);
    assert.match(APP_JS, /epgTab\.hidden = isCustom \|\| !state\.showEpgTab/);
    assert.match(APP_JS, /isCustomSource\(sourceById\(sourceId\)\) \? "Audio" : "Movie"/);
  });

  it("keeps audio player OSD deduplicated, borderless, and container-responsive", () => {
    assert.match(APP_CSS, /#lf-vod-stage\.lf-is-audio \.lf-player-box > :not\(\.lf-audio-stage\)/);
    assert.match(APP_CSS, /\.lf-stage-bottom \.lf-controls-bar/);
    assert.match(APP_CSS, /container-name:\s*lf-audio/);
    assert.match(APP_CSS, /@container lf-audio/);
    assert.match(APP_CSS, /container-type:\s*normal/);
    assert.match(APP_CSS, /\.lf-audio-stage:not\(\.is-fullscreen\)/);
    assert.match(APP_CSS, /background:\s*transparent !important/);
    assert.match(APP_JS, /function ensureTrackMeta\(/);
    assert.match(APP_JS, /function pollIcyMeta\(/);
    assert.match(APP_CSS, /\.lf-audio-live-info/);
  });

  it("lists and plays the radio and music channels of a TV source, one connection at a time", () => {
    assert.match(APP_JS, /Name: "Radio & Music", CollectionType: "music", __directKind: "audio"/);
    assert.match(APP_JS, /data-flt-kind="audio"/);
    for (const id of ["JlCatReset", "JlCatSave"]) assert.match(CONFIG_HTML, new RegExp(`querySelector\\("#${id}"\\)`));
    assert.match(APP_JS, /\["ts", "file", "hls", "converted"\]/);
    assert.match(APP_JS, /async function tryStation\(track, ways, retries\) \{\s*endStation\(\);/);
    assert.match(APP_CSS, /\.lf-audio-seek-wrap\[hidden\]/);
    assert.match(APP_JS, /function addTrackInfo\(track, info\)/);
    assert.match(APP_JS, /function readId3Title\(bytes\)/);
  });

  it("remembers the sound details of a station that was played, but never the song", () => {
    const stored = {};
    const names = ["stationKey", "withStationFacts", "rememberStationFacts", "stationLine", "formatCodecLabel"];
    const station = vm.runInNewContext(`
      const STATION_FACTS_KEY = "facts", MAX_STATION_FACTS = 2, rootEl = null, stationFacts = new Map();
      ${APP_JS.match(/const STATION_FACTS = \[.*\];/)[0]}
      const storeLocal = (key, value) => { stored[key] = value; };
      ${names.map((name) => extractFunction(APP_JS, name)).join("\n")}
      ({ rememberStationFacts, stationLine, withStationFacts })`, { stored });
    const raw = (Id, more) => ({ Id, __sourceId: "s", ProductionYear: "Radio 2000", ...more });
    assert.equal(station.stationLine(raw("1")), "Radio 2000");
    station.rememberStationFacts({ raw: raw("1"), liveInfo: "Artist - Song", codec: "MP3", bitrateKbps: 128, genre: "Pop" });
    assert.equal(station.stationLine(raw("1")), "Radio 2000 · MP3 · 128 kbps · Pop");
    assert.doesNotMatch(stored.facts, /Artist/);
    // New details win, missing ones stay
    station.rememberStationFacts({ raw: raw("1"), bitrateKbps: 192 });
    assert.equal(station.stationLine(raw("1")), "Radio 2000 · MP3 · 192 kbps · Pop");
    // What the source itself tells needs no play; a genre that is the category isn't repeated
    assert.equal(station.stationLine(raw("9", { __codec: "aac", __bitrateKbps: 64, __tags: "radio 2000" })), "Radio 2000 · AAC · 64 kbps");
    for (const id of ["2", "3"]) station.rememberStationFacts({ raw: raw(id), codec: "AAC" });
    assert.equal(station.stationLine(raw("1")), "Radio 2000", "the oldest one is forgotten");
  });
});
