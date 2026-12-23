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

**JellyLive** is a compiled C# (`.NET 10`) Jellyfin plugin that replaces Jellyfin's default Live TV screen with a fast, theme-adaptive **Live TV, VOD, and EPG Guide** interface — while staying 100% native to Jellyfin under the hood.

No extra containers, no separate login, no custom transcoder, and zero conflicts with other Jellyfin UI plugins.

> **Compatibility:** Requires **Jellyfin Server `12.4.0+` (`.NET 10`)**. Older versions show `Not Supported` in the plugin catalogue.

## Demo

![JellyLive demo - Live TV, VOD and EPG Guide](assets/demo.gif)

## Highlights

- **Direct IPTV Sources:** Standalone **M3U**, **Xtream Codes**, and **Stalker Portal (MAC)** sources with auto-detect, editing, per-user **Source Views**, and server-enforced category/channel filtering — no native tuner or `.strm` bloat required.
- **Multiple Player Modes:** Switch per user between **HTML5 Browser / Jellyfin Player** *(default)*, **JellyLive OSD (Jellyfin-style)**, and external players (**VLC**, **mpv**, **IINA**, **`.m3u` / Copy URL**, **Custom URL Template**).
- **Jellyfin-Style OSD Controls:** Favorites (heart), Bookmark timestamp, Quality selector, live Playback Info overlay, live time-shifting & clickable `LIVE` pill, elapsed/remaining & `Ends at`, Rating chip, theme-synced accent, YouTube-style double-tap seek, and mobile vertical volume slider.
- **Full-Height Players & Drawers:** Live TV (`Guide`), Movies (`Details`), and Series (`Episodes`) give maximum space to video with slide-over drawers on desktop and bottom sheets on mobile.
- **Automatic & Optional Manual EPG:** Pulls Xtream short EPG and `#EXTM3U x-tvg-url` / `url-tvg` XMLTV feeds automatically (gzip or plain XML), plus optional manual/fallback XMLTV URLs and a 6/12/24h horizontal timeline grid.
- **Same-Origin Stream Proxy & TMDB:** Authenticated proxy with HMAC-signed HLS tokens, `mpegts.js` fallback for `.ts` live streams, and optional TMDB metadata enrichment.
- **Themes & Synced Per-User State:** `Inherit (Jellyfin)` plus 5 built-in themes, with Favorites, Recents, theme, player mode, and UI preferences synced per user.

## Documentation

- **[User Guide](docs/USER_GUIDE.md)** — Player selector, OSD controls, mobile gestures/layout, themes, per-user settings, keyboard shortcuts, and screenshots.
- **[Admin Guide](docs/ADMIN_GUIDE.md)** — Direct IPTV sources, Source Views, automatic & manual EPG, TMDB metadata, native Live TV migration, troubleshooting, and admin screenshots.
- **[Development Guide](docs/DEVELOPMENT.md)** — Modular `Web/js/` + `Web/styles/` architecture, local build & sideload, CI, and test suites (`113` .NET + `25` Node + E2E smoke).

## Requirements

- **Jellyfin Server** `12.4.0+` (`.NET 10`)
- **[File Transformation](https://github.com/IAmParadox27/jellyfin-plugin-file-transformation)** plugin
- Either a **Direct IPTV Source** (M3U / Xtream / Stalker) **or** a native Jellyfin Live TV M3U tuner

## Quick Install

1. In Jellyfin, open **Dashboard → Plugins → Manage Repositories** and add:
   ```text
   https://obelous.dev/upr
   ```
2. Open **Catalog**, install **JellyLive**, and restart Jellyfin.
3. Hard-refresh Jellyfin Web (`Ctrl+Shift+R`) and open **Live TV**.

For manual builds & sideloading, see the [Development Guide](docs/DEVELOPMENT.md#local-build--sideload).

## Feedback & Contributing

- Bugs & feature requests: https://github.com/FitimZulfiju/jellyfin-plugin-jellylive/issues
- Discussions: https://github.com/FitimZulfiju/jellyfin-plugin-jellylive/discussions
- Contributing guidelines: [CONTRIBUTING.md](CONTRIBUTING.md)

## License

[MIT](LICENSE)
