# JellyLive Playwright E2E Smoke Test

Runs a headless Chromium smoke test against a mocked Jellyfin HTTP server to verify:

- **Show all** expands past the first page of channels and stays expanded when selecting a channel
- **Recent** in the top bar counts and lists the watched channel, and disappears once the channel is removed
- **Broken streams** (refused with 403 or 407, or sending no data) show a reason instead of staying black
- **Watched marks** can be set by hand, by playing, per season, and per series, and are still there after a reload
- **Favorites and recents** send only what changed, so other devices and sources keep their lists
- **Settings modal** opens and applies live theme switching (`Daylight` / `data-lf-theme="light"`)

## Run Locally

```bash
npm install -D playwright
npx playwright install chromium
node tests/e2e/smoke.spec.mjs
```
