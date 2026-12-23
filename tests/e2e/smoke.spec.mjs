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

const CHANNELS = Array.from({ length: 180 }, (_, i) => ({
  Id: `ch-${i + 1}`,
  Name: `Test Channel ${i + 1}`,
  ChannelNumber: String(i + 1),
  Tags: [i < 90 ? "Sports" : "Cinema"],
  UserData: { IsFavorite: i === 0 },
  CurrentProgram: { Name: `Live Show ${i + 1}` },
}));

function startMockServer(opts = {}) {
  let savedUserState = { favorites: [], recents: [], uiPrefs: null };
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
      if (url.pathname.endsWith("/live/categories")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ categories: [{ id: "1", name: "News", kind: "live" }] }));
        return;
      }
      if (url.pathname.endsWith("/live/channels")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ channels: [{ id: "d1", name: "Direct News HD", categoryId: "1", number: "1" }] }));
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
      if (url.pathname === "/JellyLive/user-state") {
        if (req.method === "PUT") {
          let body = "";
          req.on("data", (c) => (body += c));
          req.on("end", () => {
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
  await page.goto(`http://127.0.0.1:${port}/web/`, { waitUntil: "networkidle" });
  await page.waitForSelector("#lf-channels .lf-ch-item");

  // 1. Show all expands past 150 and stays expanded after selecting a channel
  const initialCount = await page.locator("#lf-channels .lf-ch-item").count();
  assert.equal(initialCount, 150);
  await page.getByRole("button", { name: /Show all \(180\)/ }).click();
  assert.equal(await page.locator("#lf-channels .lf-ch-item").count(), 180);
  await page.locator("#lf-channels .lf-ch-item").nth(175).click();
  assert.equal(await page.locator("#lf-channels .lf-ch-item").count(), 180);

  // 2. Recently Watched shows Clear all [1] badge and selective x removal works
  await page.getByRole("button", { name: /Recently Watched/ }).click();
  await page.waitForSelector("#lf-clear-recents-btn:not([hidden])");
  assert.equal((await page.locator("#lf-clear-recents-count").textContent())?.trim(), "1");
  await page.locator(".lf-rm-btn").first().click();
  assert.equal(await page.locator("#lf-channels .lf-ch-item").count(), 0);

  // 3. Settings modal opens and switches theme live
  await page.locator("#lf-btn-settings").click();
  await page.waitForSelector("#lf-settings-modal:not([hidden])");
  await page.locator('.lf-theme-swatch[data-theme="light"]').click();
  assert.equal(await page.locator("#jellylive-root").getAttribute("data-lf-theme"), "light");
  await page.keyboard.press("Escape");

  // 4. Source selector sits inside .lf-topbar-actions immediately before #lf-btn-settings & persists across reload
  const isAdjacentBeforeSettings = await page.evaluate(() => {
    const sel = document.getElementById("lf-source-select");
    return Boolean(sel && sel.closest(".lf-topbar-actions") && sel.nextElementSibling?.id === "lf-btn-settings");
  });
  assert.equal(isAdjacentBeforeSettings, true);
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

  // 6. Zero Jellyfin channels + single direct source auto-selects it by default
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
  server.close();
}
