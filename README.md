<p align="center">
  <img src="assets/logo.png" alt="JellyLive Logo" width="128" height="128" />
</p>

<h1 align="center">JellyLive</h1>

<p align="center">
  <a href="https://github.com/FitimZulfiju/jellyfin-plugin-jellylive/actions/workflows/ci.yml"><img src="https://github.com/FitimZulfiju/jellyfin-plugin-jellylive/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/FitimZulfiju/jellyfin-plugin-jellylive/releases/latest"><img src="https://img.shields.io/github/v/release/FitimZulfiju/jellyfin-plugin-jellylive?label=release" alt="Latest Release" /></a>
  <img src="https://img.shields.io/badge/Jellyfin-12.4.0%2B-00A4DC?logo=jellyfin&logoColor=white" alt="Jellyfin 12.4.0+" />
  <img src="https://img.shields.io/badge/.NET-10.0-512BD4?logo=dotnet&logoColor=white" alt=".NET 10.0" />
  <a href="LICENSE"><img src="https://img.shields.io/github/license/FitimZulfiju/jellyfin-plugin-jellylive" alt="License" /></a>
</p>

**JellyLive** is a compiled C# (`.NET 10`) Jellyfin plugin that replaces Jellyfin's default Live TV screen with a fast, theme-adaptive **Live TV, VOD, and EPG Guide** interface - while staying 100% native to Jellyfin under the hood.

No extra containers, no separate login, no custom transcoder, and zero conflicts with other Jellyfin UI plugins.

> **Compatibility:** JellyLive requires **Jellyfin Server `12.4.0+` (`.NET 10`)**. On anything older (Jellyfin `10.x` and `12.x` below `12.4`), the plugin catalogue will show **`Not Supported`**.

## Demo

![JellyLive demo - Live TV, VOD and EPG Guide](assets/demo.gif)

Live TV channel playback, VOD movie playback and the EPG Guide.

## Highlights

- **Direct IPTV Sources (Zero Tuner / Zero `.strm` Bloat):** Connect standalone **M3U**, **Xtream Codes**, and **Stalker Portal (MAC)** sources directly inside JellyLive alongside (or completely without) Jellyfin Live TV tuners. Includes a standalone `#/jellylive` route, a Home screen entry card on zero-library servers, per-user source switcher in the top bar (persisted per user and auto-selected when only one source exists), background cache pre-warming on save, instant per-source client cache, and race-free switching.
- **IPTVnator-Style Auto-Detect & Editable Sources:** Paste a plain M3U URL, an Xtream `get.php` / `player_api.php` link, or a multi-line Stalker `Portal + MAC Addr` block into the multi-row Auto-detect box and JellyLive detects the type, fills credentials, and suggests a default source name automatically. Added sources can be edited (leaving Password blank preserves the existing secret) and removed cleanly with automatic cleanup of user references.
- **Full Stalker Portal Support:** Probes `/c/portal.php`, `/portal.php`, `/server/load.php`, and `/stalker_portal/server/load.php`, sends MAG headers, normalizes MAC format (colons, hyphens, dots, casing), auto-refreshes expired tokens on `401`/`403`, and exposes collapsible **Additional Portal Settings** (`sn` generator, StbEmu SHA-256 device ID generator, `device_id`/`device_id2`, `signature`/`signature2`, optional portal login, timezone, language, and custom User-Agent).
- **Same-Origin Stream Proxy & `mpegts.js` Fallback:** Streams direct Live TV, Movies, and Series episodes through an authenticated same-origin proxy with HMAC-signed HLS segment tokens (no extra HLS/proxy ports required) and automatic `mpegts.js` fallback for `.ts` live streams.
- **Chunked VOD/Series & Per-Source History/Favorites:** Direct VOD loads the first chunk immediately with real `totalItems` and silently fetches remaining pages in the background. Includes per-source **★ Favorites**, **◷ Recent** (with per-item `×` delete and active-only badge counts matching Live TV), and server-synced per-user state.
- **3-Pane Live TV:** Categories (`group-title` parsed straight from Jellyfin's M3U tuners or direct sources), **★ Favorites**, **◷ Recently Watched** (scoped per source with exact matching counts, per-channel `×` removal, and **`Clear all [N]`** badge), fast searchable channel list (`Show more` + `Show all`, preserving expanded limits and scroll position on selection) with logos, channel numbers, live **Now Playing** progress bars, inline player, **Now & Next** EPG, and `↑` / `↓` keyboard zapping.
- **Resizable 50/50 VOD Browser:** Browse your Jellyfin Movie & Series libraries (including IPTV `.strm` VOD libraries) in a responsive poster grid (`Load more` + chunked `Load all`) with a draggable splitter (`22%–78%`, double-click to reset) and instant inline playback (Movies & Series with Season tabs + auto-play next episode).
- **Configurable EPG Timeline Grid (6 / 12 / 24h):** Horizontal TV Guide with auto-sized, draggable & collapsible **Categories** and **Channels** columns, batched loading (`Show more` + `Load all`), automatic filtering of dummy placeholder blocks, per-channel fallback XMLTV EPG lookup, and honest `No EPG available` states; click any channel or show to tune immediately.
- **Built-In Themes & Theme Inheritance:** Inherits your active Jellyfin / SleekFin theme by default (`Inherit`), or switch per-user with live preview between **Midnight OLED**, **Slate Broadcast**, **Crimson Cinema**, **Nordic Frost**, and **Daylight** - including scrollbars and native controls.
- **Per-Source Category Filtering & Sync Progress:** Blue-highlighted **`Filter`** button opens a large popup (`80vw × 80vh`) with **Live TV / VOD / Series** tabs, search, and bulk Enable/Disable/Invert controls. Adding or removing a source shows a live sync progress modal with **Stop sync**.
- **Optional TMDB Metadata Enrichment:** Dedicated **Metadata (TMDB)** admin tab with **Test API Key**, **Detect Existing Key** (scans other installed Jellyfin plugin configs), region selector, and cache status/clear. Includes a universal title normalizer (handles prefixes, tags, scene dots, underscores, trailing `- 2024` years, `S01E02`) and multi-pass fallback matching for VOD Details.
- **Custom Hover-Reveal Player Controls:** Replaces native `<video controls>` so controls never vanish when the player is resized small. Includes Play/Pause, **Stop** (direct IPTV and native Jellyfin), VOD **`-10s`/`+10s`**, **`Prev`/`Next Episode`** (auto-shown for Series), speed toggle (`1×–2×`), Mute/Volume, PiP, **multi-device Cast picker** (Jellyfin remote sessions + browser Cast/AirPlay fallback), and Fullscreen.
- **Instant In-Memory Switching & Manual Refresh:** Returning to **Live TV**, **VOD**, or **EPG** (5-minute grid cache) reads from memory with zero reload; a context-aware top-bar **Refresh** button reloads the active tab on demand, and **Show more** / **Load all** preserve scroll position across all three tabs.
- **Unified Global Activity Pill & 1-Click EPG Refresh:** Automatic global in-flight indicator tracks ongoing requests across **Live TV**, **VOD**, **EPG**, **Refresh EPG** (including Jellyfin's `RefreshGuide` task for admins), **EPG Load all**, and **VOD Load all** - even after closing the Settings modal.
- **Dynamic Live Counts:** Real-time counts for categories, channels, and VOD libraries that update with every keystroke.
- **100% Native Jellyfin:** Uses the signed-in user's Jellyfin `ApiClient` session (multi-user accounts, permissions, per-user Favorites) and Jellyfin's own `ffmpeg` / hardware-accelerated HLS transcoding (with clean `LiveStreams/Close` & `ActiveEncodings` teardown on channel switch or exit).
- **Non-Intrusive:** Full-viewport single top bar with **← Home**, **Classic View**, and a per-user **Settings** gear icon; never modifies Jellyfin's Admin Dashboard (`#/dashboard/livetv`) or other plugins' DOM.

## Screenshots

### Live TV - 3-Pane Split View
![JellyLive Live TV](assets/screenshots/live-tv.png)

### VOD - Movies (50/50 Poster Grid & Inline Player)
![JellyLive VOD Movies](assets/screenshots/vod.png)

### VOD - Series (Seasons & Episode Playback)
![JellyLive VOD Series](assets/screenshots/series.png)

### EPG Guide - Configurable Horizontal Timeline
![JellyLive EPG Guide](assets/screenshots/epg-guide.png)

### In-App Settings - Themes, EPG Window & History
![JellyLive In-App Settings](assets/screenshots/user-settings.png)

### Admin Settings - Direct IPTV Sources (Auto-Detect, M3U / Xtream / Stalker)
![JellyLive Direct IPTV Sources](assets/screenshots/settings-sources.png)

### Admin Settings - General & Native Live TV
![JellyLive General Settings](assets/screenshots/settings.png)

## Requirements

- **Jellyfin Server** `12.4.0+` (`.NET 10`)
- **[File Transformation](https://github.com/IAmParadox27/jellyfin-plugin-file-transformation)** plugin (for automatic UI injection into Jellyfin Web)
- Either a **Direct IPTV Source** (M3U, Xtream Codes, or Stalker Portal MAC added in JellyLive settings) **or** a **Live TV M3U Tuner** configured in Jellyfin (optional - both work side by side)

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
<jellyfin-config>/plugins/JellyLive_2.0.0.0/
```
Restart Jellyfin and hard-refresh the browser (`Ctrl+Shift+R`).

## Feedback

JellyLive is under active development and I want to hear from you:

- Found a bug? Open an issue: https://github.com/FitimZulfiju/jellyfin-plugin-jellylive/issues
- Want a feature? Open a feature request there too.
- Questions or ideas? Start a discussion: https://github.com/FitimZulfiju/jellyfin-plugin-jellylive/discussions

If you like it, starring the repo helps other people find it.

## Configuration

### Admin Settings (Server-Wide, Tabbed UI)
Open **Dashboard → Plugins → JellyLive** to manage three dedicated tabs (with the plugin version badge displayed in the header):

> **Credential Storage:** Direct source credentials (Xtream username/password, Stalker MAC/device IDs/portal login) and the optional TMDB API key are stored in plain text inside Jellyfin's standard plugin config XML (`<jellyfin-config>/plugins/configurations/Jellyfin.Plugin.JellyLive.xml`). Only Jellyfin server administrators and users with filesystem access to the config directory can view them; non-admin users only see redacted source names/types and same-origin proxy streams.

1. **Direct IPTV Sources** *(default tab, with live count badge)*:
   - Add, **Test Connection**, **Edit**, **Filter** (`85vw x 85vh` split popup with draggable divider for both categories and individual Live TV / VOD / Series channels/titles), **Duplicate View**, and **Remove** M3U, Xtream Codes, and Stalker Portal (MAC) sources with live sync progress modal.
   - **Per-User Source Views:** Lightweight profiles referencing a base source (one shared sync, shared credentials, shared Favorites/Recently Watched keyed by base source). Click **Duplicate View** on a source (or **Duplicate** on an existing view to copy its filters), assign Jellyfin users (`Select All` / `Clear`), and filter categories and individual channels per user. Filtering is enforced server-side across API endpoints and the stream proxy (excluded channels/items return `404` even with a copied URL).
   - **Inherit Jellyfin native Live TV access for unassigned users** *(default: **Off**)*: When **Off** (strictest, best for kids profiles), non-admins see *only* Views explicitly assigned to them once any View exists. When **On**, unassigned non-admins with Jellyfin's **Allow Live TV access** permission also see base plugin sources (assigned users still see *only* their assigned Views).
   - **How native Jellyfin rules interact:** Jellyfin's **Library access** and **Parental Control** (max rating / blocked tags) automatically govern native Jellyfin Movie/TV libraries shown in the VOD tab. Because direct IPTV providers (M3U / Xtream / Stalker) do not supply Jellyfin parental ratings or tags, use **Source Views** for exact per-category and per-channel filtering on IPTV sources.
   - Default **`Auto-detect (Recommended)`** mode provides a multi-row paste box with live examples and fills URL, type, credentials, MAC address, and default name automatically.
   - Per-source **EPG Mode**: **Automatic (Provider + Fallback XMLTV)** or **Manual XMLTV EPG Only** with an optional custom XMLTV URL.
   - Collapsible **Additional Portal Settings** for Stalker portals (serial number generator, StbEmu SHA-256 device ID generator, `device_id`/`device_id2`, `signature`/`signature2`, optional login, timezone, language, custom User-Agent).
   - Configured sources are listed newest-first underneath the form.
2. **General & Native Live TV**:
   - Live status strip showing the M3U index and fallback XMLTV EPG totals.
3. **Metadata (TMDB)**:
   - Optional TMDB v3 API key configuration with **Test API Key**, **Detect Existing Key**, region selector, and **Clear Metadata Cache** with live entry count.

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
| **VOD Tab Libraries** | `IPTV / VOD libraries only` | Keeps native Jellyfin Movies/Shows separate from IPTV VOD by default; optionally switch to **All Movie & TV libraries** or **Custom library names** (works alongside direct plugin IPTV sources too). |
| **Show EPG Guide Tab** | `true` | Show or hide the horizontal TV Guide tab. |
| **EPG Guide Window** | `12 hours` | Choose `6 hours`, `12 hours`, or `24 hours` for the EPG timeline grid. |
| **Refresh EPG** | - | Triggers Jellyfin's built-in `Refresh Guide` task (for admins), refreshes fallback XMLTV feeds, tracks progress live in the topbar pill, and reloads the EPG grid. |
| **Version** | *(live)* | Displayed in the bottom-left footer of the user Settings modal for easy bug reporting without admin access. |

## Migrating from native Jellyfin Live TV

JellyLive can import existing native Jellyfin Live TV M3U tuners directly into the plugin's own **Direct IPTV Sources** - no native Live TV tuner required once migrated:

1. **Import first:** Open **Dashboard → Plugins → JellyLive → Direct IPTV Sources** and click **Import from Native Live TV**. Select your M3U tuner(s) (Xtream `get.php` URLs can be auto-converted to native Xtream sources for VOD & Series, and matching XMLTV EPG URLs are attached automatically) and click **Import Selected**.
2. **Verify playback & EPG:** Open JellyLive, switch to the newly imported source in the dropdown, and confirm channels, Live TV playback, and EPG listings work as expected.
3. **Delete the native tuner (optional):** Once verified, open **Dashboard → Live TV** and delete the old native tuner/listing provider so JellyLive handles everything directly without duplicate channel lists.

Keep both **Enable JellyLive UI** and **Open JellyLive by default on Live TV** turned **ON** in that setup so the JellyLive entry point stays active and opens straight into your plugin sources.

## Stalker Portal Troubleshooting

Stalker/Ministra portals vary widely between providers. Click **Test Connection** in **Dashboard → Plugins → JellyLive → Direct IPTV Sources** to get a plain-language diagnosis with a safe diagnostic line (endpoint + status, **no MAC, password, or token**):

- **HTTP `401` / `403` (rejected request):** Verify the MAC address is registered with your provider. Some portals also block default User-Agents or lock onto a specific Device ID/Serial Number - try setting those under **Additional Portal Settings**.
- **HTTP `404` (endpoint not found):** Try changing the portal URL to end in `/c/`, `/portal.php`, or `/server/load.php`.
- **Non-JSON / HTML response:** The URL likely returned a web page, login screen, or Cloudflare/WAF block instead of a Stalker API response. Double-check the URL path and whether the portal is reachable from your Jellyfin server.
- **Handshake returned no token (`status=no-token`):** The portal responded but refused to issue a session token. Check your MAC registration, or fill in **Device ID 1/2**, **Serial Number**, or optional portal **Username/Password**.
- **Timeout / network error:** Verify DNS, `http://` vs `https://`, and port connectivity from inside the Jellyfin server container/host.
- **Opening an issue:** Share only the `(Diagnostic: endpoint=..., status=...)` line from the Test Connection result or Jellyfin server log - never post your MAC address, password, or full URL with credentials.

## Keyboard Shortcuts (Live TV)

| Key | Action |
| --- | --- |
| `/` | Focus search bar |
| `↑` / `↓` | Zap to previous / next channel |
| `F` | Toggle player fullscreen |

## Architecture

```text
Jellyfin.Plugin.JellyLive/
├── GlobalUsings.cs                       # Consolidated project-wide global using directives
├── Plugin.cs                             # BasePlugin<PluginConfiguration> + Dashboard menu registration
├── PluginServiceRegistrator.cs           # DI registration (sources, proxy, user state, TMDB, EPG, FileTransformation)
├── Api/
│   ├── JellyLiveController.cs            # /JellyLive/bootstrap, /epg, /status, /refresh-*, /app.js, /app.css, /logo.png
│   ├── SourcesController.cs              # /JellyLive/sources CRUD, edit, filters, sync status/stop, live/vod/series/epg
│   ├── StreamController.cs               # /JellyLive/stream/{sourceId}/{kind}/{itemId} & /seg/{token}
│   ├── TmdbController.cs                 # /JellyLive/tmdb/lookup, test-key, detect-key, cache clear/status
│   └── UserStateController.cs            # /JellyLive/user-state per-user favorites, recents & UI prefs
├── Models/
│   └── SourceModels.cs                   # Source configs, redacted public DTOs, paged VOD/Series & EPG models
├── Configuration/
│   ├── PluginConfiguration.cs            # Plugin settings, direct IPTV sources list & TMDB metadata options
│   └── configPage.html                   # 3-tab Dashboard config page (Direct Sources / Native Live TV / Metadata (TMDB))
├── Services/
│   ├── M3uCategoryService.cs             # Reads Jellyfin LiveTvOptions M3U tuners & caches group-title map
│   ├── M3uSourceClient.cs                # Standalone M3U URL/file parser & 404 Xtream hint
│   ├── XtreamClient.cs                   # Xtream Codes player_api.php client (Live/VOD/Series/EPG)
│   ├── StalkerClient.cs                  # Stalker/Ministra client (probing, MAG headers, chunked VOD/Series)
│   ├── SourceAutoDetector.cs             # URL & multi-line block detector (M3U, Xtream, Stalker)
│   ├── SourceFilterHelper.cs             # Per-source category filtering (include/exclude/disabled IDs)
│   ├── SourceCatalogService.cs           # Cached catalog orchestrator, sync progress & background pre-warmer
│   ├── StreamProxyService.cs             # Same-origin proxy with HMAC-signed HLS segment rewriting
│   ├── TmdbMetadataService.cs            # Universal title normalizer, multi-pass TMDB lookup, key detection & cache
│   ├── UserStateService.cs               # Per-user atomic JSON persistence & delete cleanup
│   ├── XmltvEpgService.cs                # Optional fallback XMLTV (.xml / .xml.gz) parser & channel matcher
│   └── FileTransformationRegistrar.cs    # Reflection hook into File Transformation for index.html injection
└── Web/
    ├── app.js                            # Self-contained Live TV, VOD/Series, EPG & hover player controls frontend
    ├── app.css                           # Scoped (.lf-*) theme-adaptive styles
    └── logo.png                          # Embedded JellyLive logo mark
```

## Testing

Run the full automated test suites locally (xUnit and Node.js also run automatically in GitHub Actions CI on every push and PR):

```bash
# C# xUnit backend tests (86 tests)
dotnet test Jellyfin.Plugin.JellyLive.Tests/Jellyfin.Plugin.JellyLive.Tests.csproj -c Release

# Node.js frontend utility, CSS invariant & metadata tests (23 tests)
node --test tests/app.test.js

# Optional Playwright Chromium E2E smoke test
node tests/e2e/smoke.spec.mjs
```

See [tests/e2e/README.md](tests/e2e/README.md) for Playwright setup.

## Contributing

Contributions, bug reports, and UI ideas are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
