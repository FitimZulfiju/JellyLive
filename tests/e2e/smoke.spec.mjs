import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromium } from "playwright";

const ROOT = path.resolve(import.meta.dirname, "..", "..");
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

const FIXTURES_DIR = path.join(import.meta.dirname, "fixtures");
const VENDOR_DIR = path.join(ROOT, "Jellyfin.Plugin.JellyLive", "Web", "vendor");

const CHANNELS = Array.from({ length: 180 }, (_, i) => ({
  Id: `ch-${i + 1}`,
  Name: `Test Channel ${i + 1}`,
  ChannelNumber: String(i + 1),
  Tags: [i < 90 ? "Sports" : "Cinema"],
  UserData: { IsFavorite: i === 0 },
  ImageTags: i === 175 ? { Primary: "logo" } : undefined,
  CurrentProgram: { Name: `Live Show ${i + 1}`, EpisodeTitle: i === 175 ? "Pilot" : undefined },
}));

// Symbol fonts the page has loaded
const fontRequests = [];

// Channels whose converted stream the page has closed again
const stoppedConversions = [];

// Channels whose picture the page asked the server to convert
const pictureConversions = [];

// The same video with slices no browser can decode, like the picture of some interlaced channels
function breakPicture(ts) {
  const broken = Buffer.from(ts);
  for (let i = broken.indexOf("000001", 0, "hex"); i >= 0; i = broken.indexOf("000001", i + 3, "hex")) {
    const type = broken[i + 3] & 31;
    if (type === 1 || type === 5) broken.fill(0xff, i + 4, Math.min(i + 24, (Math.floor(i / 188) + 1) * 188));
  }
  return broken;
}

// Programs the page asked TMDB about
const programSearches = [];

// What the page sends to save favorites, recents and settings
const changes = [];

// How many milliseconds an answer takes, by a part of its address; -1 makes it fail
const delays = new Map();

function startMockServer(opts = {}) {
  let savedUserState = { favorites: [], recents: [], uiPrefs: null };
  const watched = new Set();
  let watchedAt = null;
  const jfChannels = opts.zeroJfChannels ? [] : CHANNELS;
  const sources = opts.sources || [
    { id: "src-1", name: "Direct Xtream", type: "xtream", enabled: true, supportsVod: true, supportsSeries: true, supportsEpg: true, autoEpg: true, epgUrl: "" },
  ];
  return new Promise((resolve) => {
    const server = http.createServer(async (req, res) => {
      const url = new URL(req.url || "/", "http://127.0.0.1");
      const delay = [...delays].find(([part]) => req.url.includes(part))?.[1] ?? 0;
      if (delay > 0) await new Promise((done) => setTimeout(done, delay));
      if (delay < 0) {
        res.writeHead(502);
        res.end();
        return;
      }
      // Sources of the switching test: every name starts with the source
      const own = /^\/JellyLive\/sources\/(one|two)\/(live\/categories|live\/channels|vod\/items|series\/items|audio\/items)$/.exec(url.pathname);
      if (own) {
        const item = (kind) => ({ id: `${own[1]}-${kind}`, name: `${own[1]} ${kind}`, categoryId: "1" });
        const first = url.searchParams.get("categoryId") === "0"; // the first category is empty
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(
          own[2] === "live/categories" ? { categories: [{ id: "0", name: "Empty" }, { id: "1", name: "News" }] }
            : own[2] === "live/channels" ? { channels: first ? [] : [item("channel")] }
              : { items: own[2] === "audio/items" ? [] : [item(own[2].split("/")[0])], totalItems: own[2] === "audio/items" ? 0 : 1, hasMore: false }
        ));
        return;
      }
      if (url.pathname === "/JellyLive/app.js") {
        res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8" });
        res.end(APP_JS);
        return;
      }
      if (url.pathname === "/JellyLive/app.css") {
        res.writeHead(200, { "Content-Type": "text/css" });
        res.end(APP_CSS);
        return;
      }
      if (url.pathname.startsWith("/JellyLive/fonts/")) {
        fontRequests.push(url.pathname);
        res.writeHead(200, { "Content-Type": "font/woff2" });
        res.end(fs.readFileSync(path.join(ROOT, "Jellyfin.Plugin.JellyLive/Web/fonts", path.basename(url.pathname))));
        return;
      }
      if (url.pathname === "/JellyLive/logo.png") {
        res.writeHead(200, { "Content-Type": "image/png" });
        res.end(Buffer.alloc(0));
        return;
      }
      if (url.pathname === "/JellyLive/bootstrap") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
          enabled: true,
          replaceDefaultLiveTvView: true,
          defaultTab: "live",
          showVodTab: true,
          showEpgTab: true,
          categories: ["Sports", "Cinema"],
          byNumber: {},
          byName: {},
        }));
        return;
      }
      if (url.pathname === "/JellyLive/sources") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ sources }));
        return;
      }
      if (url.pathname.startsWith("/JellyLive/vendor/")) {
        res.writeHead(200, { "Content-Type": "application/javascript" });
        res.end(fs.readFileSync(path.join(VENDOR_DIR, path.basename(url.pathname))));
        return;
      }
      if (url.pathname.startsWith("/JellyLive/stream/")) {
        const itemId = url.pathname.split("/")[5];
        // Channels with Dolby sound, which Chromium can't play. The server can convert "dolby", but not "dolbyfail".
        if (itemId.startsWith("dolby")) {
          const sendVideo = (file, change = (ts) => ts) => {
            res.writeHead(200, { "Content-Type": "video/mp2t" });
            res.end(change(fs.readFileSync(path.join(FIXTURES_DIR, file))));
          };
          if (url.pathname.endsWith("/diagnose")) {
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ host: "http://provider.invalid", httpStatus: 200, errorKind: "ok", detectedFormat: "mpegts", friendlyMessage: "The channel is online." }));
          } else if (req.method === "DELETE") {
            stoppedConversions.push(itemId);
            res.writeHead(204);
            res.end();
          } else if (url.pathname.endsWith("/converted.ts")) {
            sendVideo("converted.ts", url.searchParams.has("broken") ? breakPicture : undefined);
          } else if (url.pathname.endsWith("/hls/live.m3u8")) {
            res.writeHead(itemId === "dolbyfail" ? 502 : 200, { "Content-Type": "application/vnd.apple.mpegurl" });
            const isPictureConverted = url.searchParams.get("video") === "h264";
            if (isPictureConverted) pictureConversions.push(itemId);
            const piece = itemId === "dolbypicture" && !isPictureConverted ? "converted.ts?broken" : "converted.ts";
            res.end(`#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:6\n#EXTINF:6,\n${piece}\n#EXT-X-ENDLIST\n`);
          } else if (itemId === "dolbyhls" && !url.pathname.endsWith(".ts") && url.searchParams.get("ext") !== "ts") {
            res.writeHead(200, { "Content-Type": "application/vnd.apple.mpegurl" });
            res.end("#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:6\n#EXTINF:6,\ndolbyhls/original.ts\n#EXT-X-ENDLIST\n");
          } else if (url.pathname.endsWith("/original.ts") || (itemId !== "dolbyhls" && url.searchParams.get("ext") === "ts")) {
            sendVideo("dolby.ts");
          } else {
            res.writeHead(415);
            res.end();
          }
          return;
        }
        // One station as a plain sound file, one that is gone
        if (itemId === "wave" && !/\/(hls\/live\.m3u8|icy)$/.test(url.pathname) && req.method === "GET") {
          const seconds = 20;
          const wav = Buffer.alloc(44 + 8000 * seconds, 128);
          wav.write("RIFF", 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8);
          wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24);
          wav.writeUInt32LE(8000, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write("data", 36); wav.writeUInt32LE(wav.length - 44, 40);
          res.writeHead(200, { "Content-Type": "audio/wav" });
          res.end(wav);
          return;
        }
        if (url.pathname.endsWith("/wave/icy")) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ liveInfo: "Artist - Song", stationName: "Wave Radio", genre: "Pop", bitrateKbps: 64, codec: "MP3", sampleRateHz: 44100, channels: 2 }));
          return;
        }
        if (itemId === "gone") {
          if (req.method === "DELETE") stoppedConversions.push(itemId);
          res.writeHead(req.method === "DELETE" ? 204 : 404);
          res.end();
          return;
        }
        if (url.pathname.endsWith("/diagnose")) {
          const errorKind = itemId === "silent" || itemId === "m1" ? "no_data" : "auth";
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ host: "http://provider.invalid", httpStatus: 200, errorKind, friendlyMessage: `Reason: ${errorKind}` }));
        } else if (itemId === "refused") {
          res.writeHead(403);
          res.end();
        } else if (itemId === "proxyauth") {
          res.writeHead(407);
          res.end();
        } else {
          // Accepts the request and then never sends anything
          res.writeHead(200, { "Content-Type": "video/mp4" });
          res.flushHeaders();
        }
        return;
      }
      if (url.pathname === "/JellyLive/user-state/watched") {
        const answer = () => {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ itemIds: [...watched], watchedAt }));
        };
        if (req.method !== "POST") {
          answer();
          return;
        }
        let body = "";
        req.on("data", (c) => (body += c));
        req.on("end", () => {
          const change = JSON.parse(body);
          for (const id of change.itemIds) watched[change.watched ? "add" : "delete"](id);
          watchedAt = new Date().toISOString();
          savedUserState = { ...savedUserState, watchedAt };
          answer();
        });
        return;
      }
      if (url.pathname.includes("/details/")) {
        const isSeries = url.pathname.includes("/details/series/");
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
          Title: isSeries ? "Direct Series" : "Direct Movie", // Jellyfin may answer in PascalCase
          Tagline: "One line about it", Plot: "A longer <b>description</b>.", Genres: ["Drama", "Crime"],
          ReleaseDate: "2025-03-14", AgeRating: "PG-13", RuntimeMinutes: 105, Rating: 7.9, RatingVotes: 1234,
          Directors: ["Dana Director"], Writers: ["Wim Writer"], Countries: ["France"], Studios: ["Studio One"],
          Cast: [{ Name: "Anna Actor", Role: "Hero", PhotoUrl: "/JellyLive/logo.png" }, { Name: "Bob Bit", Role: null, PhotoUrl: null }],
          SeasonCount: isSeries ? 2 : null, EpisodeCount: isSeries ? 3 : null,
          TrailerUrl: "https://www.youtube.com/watch?v=abcdefghijk", TmdbId: "42", ImdbId: "javascript:alert(1)",
          Video: "1080p · 1920×800 · H.264", Audio: "AC-3 · 5.1 · ENG", BitrateKbps: 5400, Container: "mkv", FromTmdb: true,
        }));
        return;
      }
      if (url.pathname.endsWith("/series/s1")) {
        const episode = (id, episodeNumber) => ({ id, episodeNumber, title: `Part ${episodeNumber}`, containerExtension: "mp4", overview: `What happens in part ${episodeNumber}`, airDate: "2024-05-06", video: "720p" });
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ seasons: [
          { seasonNumber: 1, name: "Season 1", episodes: [episode("e1", 1), episode("e2", 2)] },
          { seasonNumber: 2, name: "Season 2", episodes: [episode("e3", 1)] },
        ] }));
        return;
      }
      if (url.pathname.endsWith("/live/categories")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ categories: [{ id: "1", name: "News", kind: "live" }] }));
        return;
      }
      if (url.pathname.endsWith("/live/channels")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ channels: [
          { id: "d1", name: "Direct News HD", categoryId: "1", number: "1" },
          { id: "refused", name: "Refused Channel", categoryId: "1", number: "2" },
          { id: "proxyauth", name: "Proxy Channel", categoryId: "1", number: "3" },
          { id: "silent", name: "Silent Channel", categoryId: "1", number: "4" },
          { id: "dolby", name: "Dolby Channel", categoryId: "1", number: "5" },
          { id: "dolbyfail", name: "Unconverted Channel", categoryId: "1", number: "6" },
          { id: "dolbyphone", name: "Phone Channel", categoryId: "1", number: "7" },
          { id: "dolbypicture", name: "Interlaced Channel", categoryId: "1", number: "8" },
          { id: "dolbyhls", name: "Playlist Channel", categoryId: "1", number: "9" },
        ] }));
        return;
      }
      if (url.pathname.endsWith("/audio/items")) {
        const station = (Id, Name) => ({ Id, Name, Kind: "audio", CategoryId: "1", ContainerExtension: "live", Genre: "News" }); // in PascalCase, as Jellyfin answers
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ items: [station("wave", "Wave Radio"), station("gone", "Gone Radio")], totalItems: 2, page: 1, hasMore: false }));
        return;
      }
      if (url.pathname.endsWith("/epg/wave")) {
        const show = (Title, from, to) => ({ Title, StartDate: new Date(Date.now() + from).toISOString(), EndDate: new Date(Date.now() + to).toISOString() });
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ entries: [show("Breakfast Show", -60000, 3000), show("Midday Show", 3000, 3600000)] }));
        return;
      }
      if (url.pathname.endsWith("/vod/items")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ items: [{ id: "m1", name: "Direct Movie", year: "2025", rating: 8.1, containerExtension: "mp4" }] }));
        return;
      }
      if (url.pathname.endsWith("/series/items")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ items: [{ id: "s1", name: "Direct Series", year: "2024", rating: 8.4 }] }));
        return;
      }
      if (url.pathname === "/JellyLive/user-state/vod" || url.pathname === "/JellyLive/user-state/favorites/toggle") {
        let body = "";
        req.on("data", (c) => (body += c));
        req.on("end", () => {
          changes.push(JSON.parse(body));
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify(savedUserState));
        });
        return;
      }
      if (url.pathname === "/JellyLive/user-state") {
        if (req.method === "PUT") {
          let body = "";
          req.on("data", (c) => (body += c));
          req.on("end", () => {
            changes.push(JSON.parse(body || "{}"));
            try { savedUserState = { ...savedUserState, ...JSON.parse(body || "{}") }; } catch {}
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify(savedUserState));
          });
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(savedUserState));
        return;
      }
      if (url.pathname.startsWith("/JellyLive/user-state/recents")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(savedUserState));
        return;
      }
      if (url.pathname === "/JellyLive/tmdb/program") {
        programSearches.push(url.search);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ details: { Title: "Late Film", AgeRating: "PG-13", Rating: 7.9, Cast: [{ Name: "Anna Actor", Role: "Hero" }], FromTmdb: true } }));
        return;
      }
      if (url.pathname === "/Items/ch-176/Images/Primary") {
        res.writeHead(200, { "Content-Type": "image/svg+xml" });
        res.end('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="80"><rect width="200" height="80" fill="#e11"/></svg>');
        return;
      }
      if (url.pathname === "/LiveTv/Channels") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ Items: jfChannels }));
        return;
      }
      if (url.pathname === "/LiveTv/Programs") {
        res.writeHead(200, { "Content-Type": "application/json" });
        // One channel has a guide, and its program ends a few seconds after it was chosen; the next one overlaps it a little, as in many guides
        const at = (seconds) => new Date(Date.now() + seconds * 1000).toISOString();
        res.end(JSON.stringify({ Items: url.searchParams.get("ChannelIds") !== "ch-176" ? [] : [
          ...["First", "Second", "Third", "Fourth"].map((name, i) => ({ Name: `${name} Later`, StartDate: at(7200 + i * 1800), EndDate: at(9000 + i * 1800) })),
          { Name: "Late Film", IsRepeat: true, EpisodeTitle: "Part One", ParentIndexNumber: 2, IndexNumber: 5, Genres: ["Drama"], Overview: `${"A long story. ".repeat(20)}The end.`, StartDate: at(3.5), EndDate: at(7200) },
          { Name: "Evening News", EpisodeTitle: "evening news", StartDate: at(-1800), EndDate: at(4) },
        ] }));
        return;
      }
      if (url.pathname === "/Users/Me") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ Policy: { IsAdministrator: true } }));
        return;
      }
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(`<!doctype html><html><head>
        <link rel="stylesheet" href="/JellyLive/app.css" />
        <script>
          location.hash = "#/livetv";
          window.ApiClient = {
            getCurrentUserId: () => "u1",
            accessToken: () => "tok",
            getUrl: (p, q) => "/" + p + (q ? "?" + new URLSearchParams(q).toString() : ""),
          };
        </script>
      </head><body><script src="/JellyLive/app.js"></script></body></html>`);
    });
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

const server = await startMockServer();
const { port } = server.address();
const browser = await chromium.launch();

try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  page.setDefaultTimeout(10000);
  await page.goto(`http://127.0.0.1:${port}/web/`, { waitUntil: "networkidle" });
  await page.waitForSelector("#lf-channels .lf-ch-item");

  // 1. Show all expands past the first page and stays expanded after selecting a channel
  const initialCount = await page.locator("#lf-channels .lf-ch-item").count();
  assert.equal(initialCount, 60);
  await page.getByRole("button", { name: /Show all \(180\)/ }).click();
  assert.equal(await page.locator("#lf-channels .lf-ch-item").count(), 180);
  assert.equal(await page.locator("#lf-btn-guide").isVisible(), false);
  assert.equal(await page.locator("#lf-channels .lf-ch-prog").nth(175).textContent(), "Live Show 176 · Pilot");
  assert.equal(await page.locator("#lf-now-info").isEnabled(), false);
  await page.locator("#lf-channels .lf-ch-item").nth(175).click();
  assert.equal(await page.locator("#lf-channels .lf-ch-item").count(), 180);

  // The line under the player shows what is on now and next, and moves on when the program ends
  const nowFacts = page.locator("#lf-now-sub > span");
  await nowFacts.getByText("Evening News").waitFor();
  const [nowName, nowTimes, nextShow, category] = await nowFacts.allTextContents();
  assert.equal(nowName, "Evening News");
  assert.match(nowTimes, /^until \S/);
  assert.equal(await page.locator("#lf-btn-guide").isVisible(), true);
  assert.match(nextShow, /^Next .+: Late Film · Part One$/);
  assert.equal(category, "Cinema");
  await page.waitForFunction(() => document.querySelector("#lf-now-sub > span").textContent === "Late Film · Part One");

  // The info button tells more about the program that is on now
  await page.locator("#lf-now-info").click();
  const programPopup = page.locator(".lf-modal", { has: page.locator("#lf-dm-body") });
  assert.equal(await programPopup.locator("#lf-dm-title").textContent(), "Late Film");
  assert.match(await programPopup.locator("#lf-dm-chips").textContent(), /^Repeat.+ – .*Drama/);
  await page.waitForFunction(() => document.querySelector("#lf-dm-logo").naturalWidth > 0);
  assert.equal(await programPopup.locator("#lf-dm-logo").isVisible(), true);
  await programPopup.getByText("Anna Actor").waitFor();
  assert.deepEqual(programSearches, ["?title=Late%20Film&kind=series&year="]);
  assert.match(await programPopup.locator("#lf-dm-chips").textContent(), /PG-13.*7\.9/);
  const programText = await programPopup.locator("#lf-dm-body").textContent();
  const credit = await programPopup.locator(".lf-details-credit").evaluate((n) => {
    const own = n.getBoundingClientRect(), body = n.parentElement.getBoundingClientRect();
    return { width: own.width / body.width, right: body.right - own.right };
  });
  assert.ok(credit.width < 0.7 && credit.right < 40, JSON.stringify(credit)); // at the right, its line only as long as the text
  assert.match(programText, /^(1h 59m|2h 0m) leftS02E05 · Part OneA long story\..*The end\./);
  const moreText = await programPopup.locator(".lf-program-more").textContent();
  assert.match(moreText, /^Channel#176 · Test Channel 176 · CinemaNext.+First Later.+Second Later.+Third Later$/);
  await page.locator("#lf-dm-close").click();

  // 2. The Recent button counts the watched channel, lists it, and hides again once it is removed
  const recentButton = page.locator("#lf-topbar-recent-btn");
  await recentButton.click();
  assert.equal((await page.locator("#lf-topbar-recent-count").textContent())?.trim(), "1");
  await page.waitForSelector("#lf-vod-list .lf-vod-card-live");
  assert.match((await page.locator("#lf-vod-list").textContent()) || "", /Test Channel 176/);
  await page.locator("#lf-vod-list .lf-rm-btn").click();
  await recentButton.waitFor({ state: "hidden" });
  assert.equal(await page.locator("#lf-vod-list .lf-vod-card").count(), 0);
  await page.locator('.lf-tab[data-tab="live"]').click();

  // The chosen channel stays where it was when the list is drawn again, which happens once the server has saved it as recent
  await page.locator("#lf-channels .lf-ch-item").nth(175).click();
  const chosenRow = await page.locator("#lf-channels .lf-ch-item").nth(175).elementHandle();
  const chosenTop = (await chosenRow.boundingBox()).y;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.waitForFunction((row) => !row.isConnected, chosenRow);
  const redrawnTop = (await page.locator("#lf-channels .lf-ch-item").nth(175).boundingBox()).y;
  assert.ok(Math.abs(redrawnTop - chosenTop) <= 1, `the chosen channel moved from ${chosenTop} to ${redrawnTop}`);

  // A channel without a guide has no guide button
  assert.equal(await page.locator("#lf-btn-guide").isVisible(), true);
  await page.locator("#lf-channels .lf-ch-item").first().click();
  await page.locator("#lf-btn-guide").waitFor({ state: "hidden" });
  assert.equal(await page.locator("#lf-now-info").isEnabled(), false);

  // On a phone the categories open above the tab bar, with their search at the bottom
  await page.setViewportSize({ width: 390, height: 800 });
  await page.locator('.lf-tab[data-tab="live"]').click();
  await page.locator(".lf-live-cat-search").fill("spo");
  assert.match((await page.locator(".lf-live-cat-sheet-list button:visible").allTextContents()).join("|"), /^\s*Sports[^|]*$/);
  const categoryList = await page.locator(".lf-live-cat-sheet-list").boundingBox();
  const categorySearch = await page.locator(".lf-live-cat-search").boundingBox();
  assert.ok(categorySearch.y >= categoryList.y + categoryList.height, "the category search is below the list");
  await page.setViewportSize({ width: 1400, height: 900 });

  // 3. Settings modal opens and switches theme live
  await page.locator("#lf-btn-settings").click();
  await page.waitForSelector("#lf-settings-modal:not([hidden])");
  await page.locator('.lf-theme-swatch[data-theme="light"]').click();
  assert.equal(await page.locator("#jellylive-root").getAttribute("data-lf-theme"), "light");

  // The menu of the EPG button has the colors of the theme
  await page.locator("#lf-btn-epg-top").evaluate((button) => { button.click(); button.click(); });
  const epgMenu = await page.locator("#lf-epg-filter-popover").evaluate((menu) => {
    const item = menu.querySelector("button:not(.active)");
    const color = getComputedStyle(document.querySelector("#jellylive-root")).getPropertyValue("--lf-text").trim();
    item.style.transition = "none";
    const shown = getComputedStyle(item).color;
    item.style.color = color;
    return { isInside: Boolean(menu.closest("#jellylive-root")), shown, expected: getComputedStyle(item).color };
  });
  assert.equal(epgMenu.isInside, true);
  assert.equal(epgMenu.shown, epgMenu.expected, "the EPG menu has the text color of the theme");

  // The symbol font is the last choice everywhere, also in the windows next to the root
  assert.deepEqual(
    await page.evaluate(() => [...document.querySelectorAll("[data-lf-theme]")].filter((el) => !/"LF Symbols"$/.test(getComputedStyle(el).fontFamily)).map((el) => el.id)),
    []
  );
  assert.ok(await page.evaluate(async () => (await document.fonts.load('16px "LF Symbols"', "\u2ffb")).length));
  assert.deepEqual(fontRequests, ["/JellyLive/fonts/symbols-more.woff2"]);
  await page.locator('.lf-tab[data-tab="live"]').first().evaluate((tab) => tab.click());

  // Device Theme follows the device, also while the page is open
  const background = () => page.locator("#jellylive-root").evaluate((el) => el.style.getPropertyValue("--lf-bg"));
  const waitForBackground = (color) => page.waitForFunction((c) => document.querySelector("#jellylive-root").style.getPropertyValue("--lf-bg") === c, color);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.locator('.lf-theme-swatch[data-theme="device"]').click();
  assert.equal(await background(), "#101010");
  await page.emulateMedia({ colorScheme: "light" });
  await waitForBackground("#f4f5f7");

  // Auto is light from 7:00 to 18:59
  const themeAt = (hour) => page.evaluate((h) => {
    const original = Date.prototype.getHours;
    Date.prototype.getHours = () => h;
    document.querySelector('.lf-theme-swatch[data-theme="auto"]').click();
    Date.prototype.getHours = original;
    return document.querySelector("#jellylive-root").style.getPropertyValue("--lf-bg");
  }, hour);
  assert.deepEqual([await themeAt(6), await themeAt(7), await themeAt(18), await themeAt(19)], ["#101010", "#f4f5f7", "#f4f5f7", "#101010"]);
  await page.keyboard.press("Escape");

  // 4. Source selector sits inside .lf-topbar-actions before #lf-btn-settings & persists across reload
  const isBeforeSettings = await page.evaluate(() => {
    const sel = document.getElementById("lf-source-select");
    const settings = document.getElementById("lf-btn-settings");
    return Boolean(sel?.closest(".lf-topbar-actions")?.contains(settings)
      && (sel.compareDocumentPosition(settings) & Node.DOCUMENT_POSITION_FOLLOWING));
  });
  assert.equal(isBeforeSettings, true);
  await page.locator("#lf-source-select").selectOption("src-1");
  await page.waitForSelector("#lf-channels .lf-ch-item");
  assert.equal((await page.locator("#lf-channels .lf-ch-item").first().textContent())?.includes("Direct News HD"), true);

  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector("#lf-source-select");
  assert.equal(await page.locator("#lf-source-select").inputValue(), "src-1");

  // 5. Direct VOD tab shows Movies & Series pills and loads direct items
  await page.locator('.lf-tab[data-tab="vod"]').click();
  await page.waitForSelector("#lf-vod-toolbar .lf-pill");
  const toolbarText = (await page.locator("#lf-vod-toolbar").textContent()) || "";
  assert.match(toolbarText, /Movies/);
  assert.match(toolbarText, /Series/);
  await page.waitForSelector("#lf-vod-list .lf-vod-card");
  assert.match((await page.locator("#lf-vod-list").textContent()) || "", /Direct Movie/);

  // 6. Streams that can't be played always end in a report, never in an endless "Tuning…" or a black player.
  //    The pages run side by side because a silent stream is given time before it counts as failed.
  const brokenServer = await startMockServer({ zeroJfChannels: true });
  try {
    const openPage = async (initScript) => {
      const p = await browser.newPage({ viewport: { width: 1400, height: 900 } });
      if (initScript) await p.addInitScript(initScript);
      p.setDefaultTimeout(45000);
      await p.goto(`http://127.0.0.1:${brokenServer.address().port}/web/`, { waitUntil: "networkidle" });
      await p.waitForSelector("#lf-channels .lf-ch-item");
      return p;
    };
    const expectChannelReport = async (name, reason) => {
      const p = await openPage();
      await p.locator("#lf-channels .lf-ch-item", { hasText: name }).click();
      await p.waitForSelector("#lf-player-status .lf-diag-card");
      assert.match((await p.locator("#lf-player-status").textContent()) || "", reason, name);
      await p.close();
    };
    // Dolby sound is converted without asking, and the conversion ends when another channel is chosen
    const expectConverted = async (name, id, initScript) => {
      const p = await openPage(initScript);
      await p.locator("#lf-channels .lf-ch-item", { hasText: name }).click();
      await p.waitForFunction(() => {
        const v = document.querySelector("#lf-video");
        return v && v.currentTime > 1 && v.videoWidth > 0 && v.webkitAudioDecodedByteCount > 0;
      });
      assert.equal(await p.locator("#lf-player-status .lf-diag-card").count(), 0);
      assert.ok(!stoppedConversions.includes(id));
      await p.locator("#lf-channels .lf-ch-item", { hasText: "Refused Channel" }).click();
      await p.waitForSelector("#lf-player-status .lf-diag-card");
      assert.ok(stoppedConversions.includes(id));
      await p.close();
    };
    const expectMovieReport = async () => {
      const p = await openPage();
      await p.locator('.lf-tab[data-tab="vod"]').click();
      await p.locator("#lf-vod-list .lf-vod-card", { hasText: "Direct Movie" }).click();
      assert.match((await p.locator("#lf-vod-status").textContent()) || "", /Loading Direct Movie/);
      await p.waitForSelector("#lf-vod-status .lf-diag-card");
      assert.match((await p.locator("#lf-vod-status").textContent()) || "", /Provider sends no video/);
      await p.close();
    };
    await Promise.all([
      expectChannelReport("Refused Channel", /Access refused by provider/),
      expectChannelReport("Proxy Channel", /Access refused by provider/),
      expectChannelReport("Silent Channel", /Provider sends no video/),
      expectChannelReport("Unconverted Channel", /Format not supported by this browser.*Dolby Digital Plus \(E-AC-3\)/s),
      expectConverted("Dolby Channel", "dolby"),
      expectConverted("Interlaced Channel", "dolbypicture"),
      expectConverted("Playlist Channel", "dolbyhls"),
      // An iPhone has no MediaSource and plays only HLS, with its own player. Chromium can do the same.
      expectConverted("Phone Channel", "dolbyphone", () => {
        for (const k of ["MediaSource", "ManagedMediaSource", "WebKitMediaSource"]) delete window[k];
        HTMLMediaElement.prototype.canPlayType = (type) => (/mpegurl/i.test(type) ? "maybe" : "");
      }),
      expectMovieReport(),
    ]);
    // Converting a picture costs the server much time, so only the channel that needs it asks for it
    assert.deepEqual(pictureConversions, ["dolbypicture"]);
  } finally {
    brokenServer.closeAllConnections();
    brokenServer.close();
  }

  // 7. Watched: by hand, by playing to the end, per season and per series, and still there after a reload
  const movieCard = page.locator("#lf-vod-list .lf-vod-card", { hasText: "Direct Movie" });
  await movieCard.locator(".lf-watch-btn").click();
  await page.waitForSelector("#lf-vod-list .lf-vod-card.is-watched");
  await movieCard.locator(".lf-watch-btn").click();
  await page.waitForSelector("#lf-vod-list .lf-vod-card:not(.is-watched)");

  const playTo = (share) => page.evaluate((position) => {
    const video = document.querySelector("#lf-vod-video");
    video.dataset.lfKnownDuration = "3600";
    Object.defineProperty(video, "currentTime", { configurable: true, get: () => 3600 * position });
    video.dispatchEvent(new Event("timeupdate"));
    delete video.currentTime;
  }, share);
  await movieCard.click();
  // The line under the player shows the short facts. In a narrow window the last ones are left out, never cut off.
  const visibleFacts = () => page.locator("#lf-vod-now-sub").evaluate((line) => {
    const box = line.getBoundingClientRect();
    return [...line.children].map((f) => [f.textContent, f.getBoundingClientRect()])
      .filter(([, r]) => r.top < box.bottom - 1 && r.bottom <= box.bottom + 1)
      .map(([text, r]) => (r.right <= box.right + 1 ? text : `cut off: ${text}`));
  });
  assert.ok(await page.locator("#lf-vod-now-info .lf-now-more").isVisible(), "the line says that it opens the details");
  const allFacts = ["2025", "Movie", "PG-13", "1h 45m", "★ 7.9", "Drama", "Crime"];
  await page.locator("#lf-vod-now-sub", { hasText: "Crime" }).waitFor();
  assert.deepEqual(await visibleFacts(), allFacts);
  const wideWindow = page.viewportSize();
  await page.setViewportSize({ width: 320, height: 700 });
  const narrowFacts = await visibleFacts();
  assert.ok(narrowFacts.length > 1 && narrowFacts.length < allFacts.length, narrowFacts.join());
  assert.deepEqual(narrowFacts, allFacts.slice(0, narrowFacts.length));
  assert.ok(await page.locator("#lf-vod-now-info .lf-now-more").evaluate((more) => more.getBoundingClientRect().right <= more.closest(".lf-now-info").getBoundingClientRect().right + 1));
  await page.setViewportSize(wideWindow);
  // The details popup shows what the provider and TMDB know, as plain text and with safe links only
  const details = page.locator("#lf-details-modal, .lf-modal-backdrop:has(#lf-dm-body)").first();
  await page.locator("#lf-vod-now-info").click();
  await details.getByText("Dana Director").waitFor();
  for (const text of ["1h 45m", "PG-13", "7.9 (1,234)", "A longer <b>description</b>.", "Anna Actor", "Hero", "Wim Writer", "1080p · 1920×800 · H.264", "5.4 Mbit/s"]) {
    assert.ok((await details.textContent()).includes(text), `details show ${text}`);
  }
  assert.deepEqual(await details.locator(".lf-details-links a").evaluateAll((links) => links.map((a) => a.href)), [
    "https://www.youtube.com/watch?v=abcdefghijk", "https://www.themoviedb.org/movie/42",
  ]);
  await page.locator("#lf-dm-close").click();
  // In a stream that the server converts on its own (MKV) the browser can't jump, so it starts again at the new position
  const jumpedTo = await page.evaluate(() => {
    const video = document.querySelector("#lf-vod-video"), bar = document.querySelector("#lf-vod-stage .lf-vctl-seek");
    video.dataset.lfKnownDuration = "5400";
    Object.defineProperty(video, "readyState", { configurable: true, get: () => 4 });
    Object.defineProperty(video, "seekable", { configurable: true, get: () => ({ length: 1, start: () => 0, end: () => 0 }) });
    bar.value = "60";
    bar.dispatchEvent(new Event("change", { bubbles: true }));
    delete video.readyState;
    delete video.seekable;
    const address = video.src;
    delete video.dataset.lfSeekOffset;
    return address;
  });
  assert.match(jumpedTo, /audio=aac&start=3240$/);
  await playTo(0.5);
  assert.equal(await movieCard.evaluate((el) => el.classList.contains("is-watched")), false);
  await playTo(0.95);
  await page.waitForSelector("#lf-vod-list .lf-vod-card.is-watched");

  await page.locator("#lf-vod-toolbar .lf-pill", { hasText: "Series" }).click();
  const seriesCard = page.locator("#lf-vod-list .lf-vod-card", { hasText: "Direct Series" });
  await seriesCard.click();
  await page.locator(".lf-ep-item .lf-watch-btn").first().click();
  await page.locator('.lf-pill[data-season="1"] .lf-pill-count', { hasText: "1/2" }).waitFor();
  assert.equal((await seriesCard.locator(".lf-vod-watched").textContent())?.trim(), "1");
  // The season button says how the season is, and a click turns that around
  const seasonBtn = page.locator(".lf-season-watch-btn");
  const seasonState = () => seasonBtn.evaluate((el) => [el.textContent.trim(), el.classList.contains("is-watched")]);
  assert.deepEqual(await seasonState(), ["Mark season as watched", false]);
  await seasonBtn.click();
  await page.locator('.lf-pill[data-season="1"] .lf-pill-count', { hasText: "2/2" }).waitFor();
  assert.deepEqual(await seasonState(), ["Season watched", true]);
  await seasonBtn.click();
  await page.locator('.lf-pill[data-season="1"] .lf-pill-count', { hasText: /^2$/ }).waitFor();
  assert.deepEqual(await seasonState(), ["Mark season as watched", false]);
  await seasonBtn.click();
  await page.locator('.lf-pill[data-season="1"] .lf-pill-count', { hasText: "2/2" }).waitFor();
  assert.equal(await seriesCard.evaluate((el) => el.classList.contains("is-watched")), false);
  await page.locator('.lf-pill[data-season="2"]').click();
  await page.locator(".lf-ep-item .lf-watch-btn").click();
  await page.waitForSelector("#lf-vod-list .lf-vod-card.is-watched");

  await page.reload({ waitUntil: "networkidle" });
  await page.locator('.lf-tab[data-tab="vod"]').click();
  await page.locator("#lf-vod-list .lf-vod-card.is-watched", { hasText: "Direct Movie" }).waitFor();

  // While an episode plays, the popup shows that episode first and the series below it
  await page.locator("#lf-vod-toolbar .lf-pill", { hasText: "Series" }).click();
  await seriesCard.click();
  await page.locator(".lf-ep-item .lf-ep-play").first().click();
  await page.locator("#lf-vod-now-info").click();
  await details.getByText("About the series").waitFor();
  await details.getByText("Dana Director").waitFor();
  const seriesText = await details.textContent();
  for (const text of ["S01E01 · Part 1", "What happens in part 1", "720p", "2 seasons", "3 episodes"]) assert.ok(seriesText.includes(text), `details show ${text}`);
  await page.locator("#lf-dm-close").click();
  await page.locator("#lf-vod-toolbar .lf-pill", { hasText: "Movies" }).click();

  // Movies and Series each remember their own layout, also after a reload
  // With little room, one button opens a list with all libraries instead of a row with scrollbars
  const usualSize = page.viewportSize();
  const foldButton = page.locator("#lf-vod-fold-btn");
  assert.equal(await foldButton.isVisible(), false);
  const fits = () => page.locator("#lf-vod-toolbar").evaluate((bar) => bar.scrollWidth <= bar.clientWidth + 1 && bar.scrollHeight <= bar.clientHeight);
  for (let width = 1400; width > 860; width -= 60) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(await fits(), `the libraries fit at ${width}`);
  }
  await page.setViewportSize({ width: 870, height: 900 });
  await foldButton.focus();
  await page.keyboard.press("Enter");
  const libraryMenu = page.locator(".lf-vod-fold-menu");
  assert.match(await libraryMenu.locator("button:focus").textContent(), /^Movies/);
  await libraryMenu.locator("button", { hasText: "Series" }).click();
  assert.match(await foldButton.textContent(), /^Series/);
  assert.equal(await page.locator("#lf-vod-pane .lf-pane-title").textContent(), "Series");
  assert.equal(await libraryMenu.isVisible(), false);
  await foldButton.click();
  await libraryMenu.locator("button", { hasText: "Movies" }).click();
  await page.setViewportSize(usualSize);
  assert.equal(await foldButton.isVisible(), false);
  const vodTab = (name) => page.locator("#lf-vod-toolbar .lf-pill", { hasText: name });
  const layout = () => page.locator("#lf-vod-list").evaluate((el) => ["list", "grid", "compact"].find((v) => el.classList.contains(`lf-vod-${v}`)));
  assert.equal(await layout(), "grid");
  await page.locator('.lf-vod-view-btn[data-vod-view="compact"]').click();
  await vodTab("Series").click();
  assert.equal(await layout(), "grid");
  await page.locator('.lf-vod-view-btn[data-vod-view="list"]').click();
  await vodTab("Movies").click();
  assert.equal(await layout(), "compact");
  await page.reload({ waitUntil: "networkidle" });
  await page.locator('.lf-tab[data-tab="vod"]').click();
  await vodTab("Series").click();
  assert.equal(await layout(), "list");
  await vodTab("Movies").click();
  assert.equal(await layout(), "compact");

  // 8. Only changes are sent, never whole lists, which would overwrite what another device has added
  changes.length = 0;
  await movieCard.locator(".lf-fav-btn").click();
  await page.locator('.lf-tab[data-tab="live"]').click();
  await page.locator("#lf-channels .lf-ch-item .lf-fav-btn").first().click();
  await page.locator("#lf-btn-settings").click();
  await page.locator("#lf-settings-form").evaluate((form) => form.requestSubmit());
  await page.waitForTimeout(500);
  const movieChange = changes.find((c) => c.list === "favorites");
  assert.equal(movieChange?.bucket, "src-1");
  assert.equal(movieChange?.item?.Name, "Direct Movie");
  assert.equal(typeof changes.find((c) => c.itemId)?.favorite, "boolean");
  assert.ok(changes.some((c) => c.uiPrefs), "settings are saved");
  assert.equal(changes.some((c) => c.recents || c.favorites || c.vodFavorites || c.vodRecents), false);

  // The radio stations of a TV source have their own list and play in the audio player
  await page.locator('.lf-tab[data-tab="vod"]').click();
  await vodTab("Radio & Music").click();
  assert.equal(await layout(), "list");
  assert.equal((await page.locator("#lf-vod-count").textContent())?.trim(), "2 stations");
  // Quiet at the start, and one volume for all players
  const volumes = () => page.evaluate(() => ["#lf-video", "#lf-vod-video", "#lf-audio-el"].map((s) => document.querySelector(s)?.volume));
  assert.deepEqual((await volumes()).slice(0, 2), [0.1, 0.1]);
  const station = (name) => page.locator("#lf-vod-list .lf-vod-card", { hasText: name });
  await station("Wave Radio").click();
  await page.waitForFunction(() => document.querySelector("#lf-vod-status").textContent === "Playing Wave Radio" && document.querySelector("#lf-audio-el").currentTime > 0);
  await page.locator(".lf-audio-live-info", { hasText: "Artist - Song" }).waitFor();
  assert.deepEqual(await page.locator(".lf-audio-chip").allTextContents(), ["LIVE RADIO", "MP3", "64 kbps", "44.1 kHz", "Stereo", "Pop"]); // its own name isn't repeated
  assert.equal(await station("Wave Radio").locator(".lf-vod-sub").textContent(), "News · MP3 · 64 kbps · Pop"); // remembered from now on
  assert.equal(await station("Gone Radio").locator(".lf-vod-sub").textContent(), "News");
  // The guide of the station, also after a program ends
  await page.locator(".lf-audio-desc", { hasText: /^Breakfast Show · until .+ · Next .+: Midday Show$/ }).waitFor();
  await page.locator(".lf-audio-desc", { hasText: /^Midday Show · until [^·]+$/ }).waitFor();
  assert.deepEqual(await volumes(), [0.1, 0.1, 0.1]);
  await page.locator(".lf-audio-vol").evaluate((el) => { el.value = "0.5"; el.dispatchEvent(new Event("input", { bubbles: true })); });
  assert.deepEqual(await volumes(), [0.5, 0.5, 0.5]);
  await station("Gone Radio").click();
  await page.locator(".lf-audio-sub", { hasText: "Gone Radio can't be played right now." }).waitFor();
  assert.ok(stoppedConversions.includes("gone"), "the conversion of a station that fails is ended");
  assert.equal(await page.locator(".lf-audio-desc").isVisible(), false);
  await page.locator(".lf-audio-close").click();

  // 9. Zero Jellyfin channels + single direct source auto-selects it by default
  const soloServer = await startMockServer({ zeroJfChannels: true });
  const soloPort = soloServer.address().port;
  try {
    const soloPage = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await soloPage.goto(`http://127.0.0.1:${soloPort}/web/`, { waitUntil: "networkidle" });
    await soloPage.waitForSelector("#lf-channels .lf-ch-item");
    assert.equal(await soloPage.locator("#lf-source-select").inputValue(), "src-1");
    assert.match((await soloPage.locator("#lf-channels").textContent()) || "", /Direct News HD/);
    await soloPage.close();
  } finally {
    soloServer.close();
  }

  // 10. Another source shows its own lists, also when an answer is late or missing
  const xtream = (id) => ({ id, name: `Source ${id}`, type: "xtream", enabled: true, supportsVod: true, supportsSeries: true, supportsEpg: true });
  const switchServer = await startMockServer({ sources: [xtream("one"), xtream("two")] });
  try {
    const switchPage = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    switchPage.setDefaultTimeout(10000);
    await switchPage.goto(`http://127.0.0.1:${switchServer.address().port}/web/`, { waitUntil: "networkidle" });
    const choose = (id) => switchPage.locator("#lf-source-select").selectOption(id);
    const openTab = (tab) => switchPage.locator(`.lf-tab[data-tab="${tab}"]:visible`).first().click();
    const liveList = switchPage.locator("#lf-channels");
    const titleList = switchPage.locator("#lf-vod-list .lf-vod-title");

    // A search in the old source doesn't hide the channels of the new one, and an empty first category isn't an empty source
    await switchPage.locator("#lf-search").fill("Test Channel 7");
    await choose("one");
    await liveList.getByText("one channel").waitFor();
    assert.equal(await switchPage.locator("#lf-search").inputValue(), "");

    // The titles don't wait for slow channels, and the late answer for the old source changes nothing
    await openTab("vod");
    await titleList.filter({ hasText: "one vod" }).waitFor();
    delays.set("/two/live/", 2500);
    await choose("two");
    await titleList.filter({ hasText: "two vod" }).waitFor({ timeout: 2000 });
    delays.set("/one/", 600);
    await switchPage.reload({ waitUntil: "load" });
    await switchPage.locator("#lf-source-select").waitFor();
    await openTab("vod");
    await choose("one");
    await choose("two");
    await titleList.filter({ hasText: "two vod" }).waitFor();
    await switchPage.waitForTimeout(1000);
    assert.equal(await titleList.filter({ hasText: "one vod" }).count(), 0);
    delays.clear();

    // A list that fails says so and can be loaded again
    delays.set("/one/live/", -1);
    await openTab("live");
    await choose("one");
    await liveList.getByText("Failed to load channels").waitFor();
    delays.clear();
    await liveList.getByRole("button", { name: "Try again" }).click();
    await liveList.getByText("one channel").waitFor();
    await switchPage.close();
  } finally {
    delays.clear();
    switchServer.closeAllConnections();
    switchServer.close();
  }

  console.log("E2E smoke passed!");
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
}
