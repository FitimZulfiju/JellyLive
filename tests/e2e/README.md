# JellyLive Playwright E2E Smoke Test

Runs a headless Chromium smoke test against a mocked Jellyfin HTTP server to verify:

- **Show all** expands past the first page of channels and stays expanded when selecting a channel
- **Recent** in the top bar counts and lists the watched channel, and disappears once the channel is removed
- **Broken streams** (refused with 403 or 407, or sending no data) show a reason instead of staying black
- **Dolby sound**, which browsers can't play, is converted without asking, also with the player of an iPhone; the conversion ends with the channel, and if it fails the message names the format. The picture is converted only for a channel whose picture the browser can't decode
- **Watched marks** can be set by hand, by playing, per season, and per series, and are still there after a reload
- **Details popup** shows what the provider and TMDB know, for a movie and for an episode
- **Layouts** of Movies and Series are remembered separately
- **Radio & Music** lists the stations of a TV source, plays one with its song title and format, and says in the audio player when another can't be played
- **Switching sources** shows the lists of the new source, also when answers are late or fail, and clears the search
- **Favorites and recents** send only what changed, so other devices and sources keep their lists
- **Settings modal** opens and applies live theme switching (`Daylight` / `data-lf-theme="light"`)

## Run Locally

```bash
npm install -D playwright
npx playwright install chromium
node tests/e2e/smoke.spec.mjs
```
