# JellyLive Playwright E2E Smoke Test

Runs a headless Chromium smoke test against a mocked Jellyfin HTTP server to verify:

- **Show all** expands past 150 channels and stays expanded when selecting a channel
- **Recently Watched** shows the **`Clear all [N]`** badge and selective **`×`** removal
- **Settings modal** opens and applies live theme switching (`Daylight` / `data-lf-theme="light"`)

## Run Locally

```bash
npm install -D playwright
npx playwright install chromium
node tests/e2e/smoke.spec.mjs
```
