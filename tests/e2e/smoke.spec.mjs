import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromium } from "playwright";

const ROOT = path.resolve(import.meta.dirname, "..", "..");
const APP_JS = fs.readFileSync(path.join(ROOT, "Jellyfin.Plugin.JellyLive", "Web", "app.js"), "utf8");
const APP_CSS = fs.readFileSync(path.join(ROOT, "Jellyfin.Plugin.JellyLive", "Web", "app.css"), "utf8");

const CHANNELS = Array.from({ length: 180 }, (_, i) => ({
  Id: `ch-${i + 1}`,
  Name: `Test Channel ${i + 1}`,
  ChannelNumber: String(i + 1),
  Tags: [i < 90 ? "Sports" : "Cinema"],
  UserData: { IsFavorite: i === 0 },
  CurrentProgram: { Name: `Live Show ${i + 1}` },
}));

function startMockServer() {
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
      if (url.pathname === "/LiveTv/Channels") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ Items: CHANNELS }));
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
  console.log("E2E smoke passed!");
} finally {
  await browser.close();
  server.close();
}
