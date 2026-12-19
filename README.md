<p align="center">
  <img src="assets/logo.png" alt="JellyLive Logo" width="128" height="128" />
</p>

<h1 align="center">JellyLive</h1>

**JellyLive** is a compiled C# (`.NET 10`) Jellyfin plugin that replaces Jellyfin's default Live TV screen with a fast, theme-adaptive **Live TV, VOD, and EPG Guide** interface — while staying 100% native to Jellyfin under the hood.

No extra containers, no separate login, no custom transcoder, and zero conflicts with other Jellyfin UI plugins.

## Demo

![JellyLive demo — Live TV, VOD and EPG Guide](assets/demo.gif)

Live TV channel playback, VOD movie playback and the EPG Guide.

## Highlights

- **3-Pane Live TV:** Categories (`group-title` parsed straight from Jellyfin's M3U tuners), **★ Favorites**, **◷ Recently Watched** (with per-channel `×` removal and **`Clear all [N]`** badge), fast searchable channel list (`Show more` + `Show all`, preserving expanded limits and scroll position on selection) with logos, channel numbers, live **Now Playing** progress bars, inline HLS player, **Now & Next** EPG, and `↑` / `↓` keyboard zapping.
- **Resizable 50/50 VOD Browser:** Browse your Jellyfin Movie & Series libraries (including IPTV `.strm` VOD libraries) in a responsive poster grid (`Load more` + chunked `Load all`) with a draggable splitter (`22%–78%`, double-click to reset) and instant inline playback (Movies & Series with Season tabs + auto-play next episode).
- **Configurable EPG Timeline Grid (6 / 12 / 24h):** Horizontal TV Guide with auto-sized, draggable & collapsible **Categories** and **Channels** columns, batched loading (`Show more` + `Load all`), automatic filtering of dummy placeholder blocks, per-channel fallback XMLTV EPG lookup, and honest `No EPG available` states; click any channel or show to tune immediately.
- **Built-In Themes & Theme Inheritance:** Inherits your active Jellyfin / SleekFin theme by default (`Inherit`), or switch per-user with live preview between **Midnight OLED**, **Slate Broadcast**, **Crimson Cinema**, **Nordic Frost**, and **Daylight** — including scrollbars and native controls.
- **Unified Topbar Activity Pill & 1-Click EPG Refresh:** Live progress pill in the top bar tracks ongoing **Refresh EPG** (including Jellyfin's `RefreshGuide` task for admins), **EPG Load all**, **VOD Load all**, and initial channel loading — even after closing the Settings modal.
- **Dynamic Live Counts:** Real-time counts for categories, channels, and VOD libraries that update with every keystroke.
- **100% Native Jellyfin:** Uses the signed-in user's Jellyfin `ApiClient` session (multi-user accounts, permissions, per-user Favorites) and Jellyfin's own `ffmpeg` / hardware-accelerated HLS transcoding (with clean `LiveStreams/Close` & `ActiveEncodings` teardown on channel switch or exit).
- **Non-Intrusive:** Full-viewport single top bar with **← Home**, **Classic View**, and a per-user **Settings** gear icon; never modifies Jellyfin's Admin Dashboard (`#/dashboard/livetv`) or other plugins' DOM.

## Screenshots

### Live TV — 3-Pane Split View
![JellyLive Live TV](assets/screenshots/live-tv.png)

### VOD — Resizable 50/50 Poster Grid & Inline Player
![JellyLive VOD](assets/screenshots/vod.png)

### EPG Guide — Configurable Horizontal Timeline
![JellyLive EPG Guide](assets/screenshots/epg-guide.png)

### Admin Settings — Live Diagnostics, Presets & Native Refresh Actions
![JellyLive Settings](assets/screenshots/settings.png)

## Requirements

- **Jellyfin Server** `12.4.0+` (`.NET 10`)
- **[File Transformation](https://github.com/IAmParadox27/jellyfin-plugin-file-transformation)** plugin (for automatic UI injection into Jellyfin Web)
- At least one **Live TV M3U Tuner** configured in Jellyfin (works with Dispatcharr, Threadfin, xTeVe, or any raw M3U)

## Installation

### Option 1: Universal Plugin Repo catalogue (recommended)
1. In Jellyfin, open **Dashboard → Plugins → Manage Repositories** and add:
   ```text
   https://obelous.dev/upr
   ```
2. Open **Catalog**, find **JellyLive**, click **Install**, and restart Jellyfin.
3. Hard-refresh Jellyfin Web (`Ctrl+Shift+R`) and open **Live TV**.

### Option 2: Build & Sideload Locally
```bash
dotnet build Jellyfin.Plugin.JellyLive/Jellyfin.Plugin.JellyLive.csproj -c Release
```
Copy `Jellyfin.Plugin.JellyLive/bin/Release/net10.0/Jellyfin.Plugin.JellyLive.dll` into:
```text
<jellyfin-config>/plugins/JellyLive_1.0.1.0/
```
Restart Jellyfin and hard-refresh the browser (`Ctrl+Shift+R`).

## Feedback

JellyLive is under active development and I want to hear from you:

- Found a bug? Open an issue: https://github.com/FitimZulfiju/jellyfin-plugin-jellylive/issues
- Want a feature? Open a feature request there too.
- Questions or ideas? Start a discussion: https://github.com/FitimZulfiju/jellyfin-plugin-jellylive/discussions

If you like it, starring the repo helps other people find it.

## Configuration

### Admin Settings (Server-Wide)
Open **Dashboard → Plugins → JellyLive** to configure server-wide defaults and EPG sources:

| Setting | Default | Description |
| --- | --- | --- |
| **Enable JellyLive UI** | `true` | Toggle JellyLive injection on or off (applies live without restarting Jellyfin). |
| **Open JellyLive by default on Live TV** | `true` | Opens JellyLive automatically on `#/livetv` (users can still click **Classic View** anytime). |
| **Pinned Categories** | *(empty)* | Comma-separated prefixes (e.g. `Sports, Cinema, UK/US`) to pin at the top of the category list. |
| **M3U Category Cache (minutes)** | `30` | How long parsed M3U `group-title` categories stay cached in memory. |
| **Fallback XMLTV EPG URLs** | *(empty)* | Optional `.xml` / `.xml.gz` XMLTV feeds used whenever Jellyfin's built-in guide has no real programs for a channel. Includes 1-click [EPGShare01](https://epgshare01.online/epgshare01/) country presets (`+ UK`, `+ US`, `+ DK`, `+ DE`, `+ AL`, `+ FR`, `+ ES`, `+ IT`). |
| **Fallback EPG Cache (minutes)** | `120` | How long parsed fallback XMLTV feeds stay cached in memory. |

Use the built-in action bar (**Refresh M3U Categories**, **Refresh Fallback EPG**, **Refresh Jellyfin Live TV**, **Scan Jellyfin Libraries**) to trigger live-tracked refreshes right from the admin settings page.

### Per-User UI Settings (In-App Gear Icon)
Click the **Settings** gear icon next to **Classic View** inside JellyLive to customize your own view (saved per Jellyfin user):

| Setting | Default | Description |
| --- | --- | --- |
| **Theme** | `Inherit (Jellyfin)` | Live-preview swatch picker: `Inherit (Jellyfin)`, `Midnight OLED`, `Slate Broadcast`, `Crimson Cinema`, `Nordic Frost`, or `Daylight`. |
| **Default Tab** | `Live TV` | Landing tab when opening JellyLive (`Live TV`, `VOD`, or `EPG Guide`). |
| **Show VOD Tab** | `true` | Show or hide the 50/50 split VOD browser tab. |
| **VOD Tab Libraries** | `IPTV / VOD libraries only` | Keeps native Jellyfin Movies/Shows separate from IPTV VOD by default; optionally switch to **All Movie & TV libraries** or **Custom library names**. |
| **Show EPG Guide Tab** | `true` | Show or hide the horizontal TV Guide tab. |
| **EPG Guide Window** | `12 hours` | Choose `6 hours`, `12 hours`, or `24 hours` for the EPG timeline grid. |
| **Refresh EPG** | — | Triggers Jellyfin's built-in `Refresh Guide` task (for admins), refreshes fallback XMLTV feeds, tracks progress live in the topbar pill, and reloads the EPG grid. |

## Keyboard Shortcuts (Live TV)

| Key | Action |
| --- | --- |
| `/` | Focus search bar |
| `↑` / `↓` | Zap to previous / next channel |
| `F` | Toggle player fullscreen |

## Architecture

```text
Jellyfin.Plugin.JellyLive/
├── Plugin.cs                             # BasePlugin<PluginConfiguration> + Dashboard menu registration
├── PluginServiceRegistrator.cs           # DI registration (M3U categories, XMLTV EPG, FileTransformation)
├── Api/JellyLiveController.cs              # /JellyLive/bootstrap, /epg, /status, /refresh-*, /app.js, /app.css, /logo.png
├── Configuration/
│   ├── PluginConfiguration.cs            # Plugin settings model
│   └── configPage.html                   # 2-column Jellyfin Dashboard configuration page
├── Services/
│   ├── M3uCategoryService.cs             # Reads Jellyfin LiveTvOptions M3U tuners & caches group-title map
│   ├── XmltvEpgService.cs                # Optional fallback XMLTV (.xml / .xml.gz) parser & channel matcher
│   └── FileTransformationRegistrar.cs    # Reflection hook into File Transformation for index.html injection
└── Web/
    ├── app.js                            # Self-contained Live TV, VOD, and EPG frontend
    ├── app.css                           # Scoped (.lf-*) theme-adaptive styles
    └── logo.png                          # Embedded JellyLive logo mark
```

## Testing

Run the full automated test suites locally (xUnit and Node.js also run automatically in GitHub Actions CI on every push and PR):

```bash
# C# xUnit backend tests (24 tests)
dotnet test Jellyfin.Plugin.JellyLive.Tests/Jellyfin.Plugin.JellyLive.Tests.csproj -c Release

# Node.js frontend utility, CSS invariant & metadata tests (19 tests)
node --test tests/app.test.js

# Optional Playwright Chromium E2E smoke test
node tests/e2e/smoke.spec.mjs
```

See [tests/e2e/README.md](tests/e2e/README.md) for Playwright setup.

## Contributing

Contributions, bug reports, and UI ideas are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
