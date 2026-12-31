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

const VENDOR_DIR = path.join(ROOT, "Jellyfin.Plugin.JellyLive", "Web", "vendor");

const CHANNELS = Array.from({ length: 180 }, (_, i) => ({
  Id: `ch-${i + 1}`,
  Name: `Test Channel ${i + 1}`,
  ChannelNumber: String(i + 1),
  Tags: [i < 90 ? "Sports" : "Cinema"],
  UserData: { IsFavorite: i === 0 },
  CurrentProgram: { Name: `Live Show ${i + 1}` },
}));

// What the page sends to save favorites, recents and settings
const changes = [];

function startMockServer(opts = {}) {
  let savedUserState = { favorites: [], recents: [], uiPrefs: null };
  const watched = new Set();
  let watchedAt = null;
  const jfChannels = opts.zeroJfChannels ? [] : CHANNELS;
  const sources = opts.sources || [
    { id: "src-1", name: "Direct Xtream", type: "xtream", enabled: true, supportsVod: true, supportsSeries: true, supportsEpg: true, autoEpg: true, epgUrl: "" },
  ];
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url || "/", "http://127.0.0.1");
      if (url.pathname === "/JellyLive/app.js") {
        res.writeHead(200, { "Content-Type": "application/javascript" });
        res.end(APP_JS);
        return;
      }
      if (url.pathname === "/JellyLive/app.css") {
        res.writeHead(200, { "Content-Type": "text/css" });
        res.end(APP_CSS);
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
      if (url.pathname.endsWith("/series/s1")) {
        const episode = (id, episodeNumber) => ({ id, episodeNumber, title: `Part ${episodeNumber}`, containerExtension: "mp4" });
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
        ] }));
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
      if (url.pathname === "/LiveTv/Channels") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ Items: jfChannels }));
        return;
      }
      if (url.pathname === "/LiveTv/Programs") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ Items: [] }));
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
  await page.locator("#lf-channels .lf-ch-item").nth(175).click();
  assert.equal(await page.locator("#lf-channels .lf-ch-item").count(), 180);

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

  // 3. Settings modal opens and switches theme live
  await page.locator("#lf-btn-settings").click();
  await page.waitForSelector("#lf-settings-modal:not([hidden])");
  await page.locator('.lf-theme-swatch[data-theme="light"]').click();
  assert.equal(await page.locator("#jellylive-root").getAttribute("data-lf-theme"), "light");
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
    const openPage = async () => {
      const p = await browser.newPage({ viewport: { width: 1400, height: 900 } });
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
      expectMovieReport(),
    ]);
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
  await page.locator(".lf-season-watch-btn").click();
  await page.locator('.lf-pill[data-season="1"] .lf-pill-count', { hasText: "2/2" }).waitFor();
  assert.equal(await seriesCard.evaluate((el) => el.classList.contains("is-watched")), false);
  await page.locator('.lf-pill[data-season="2"]').click();
  await page.locator(".lf-ep-item .lf-watch-btn").click();
  await page.waitForSelector("#lf-vod-list .lf-vod-card.is-watched");

  await page.reload({ waitUntil: "networkidle" });
  await page.locator('.lf-tab[data-tab="vod"]').click();
  await page.locator("#lf-vod-list .lf-vod-card.is-watched", { hasText: "Direct Movie" }).waitFor();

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

  console.log("E2E smoke passed!");
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
}
