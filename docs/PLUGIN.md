<p align="center">
  <a href="../README.md">Overview</a> &nbsp;·&nbsp;
  <strong>Jellyfin Plugin</strong> &nbsp;·&nbsp;
  <a href="USER_GUIDE.md">User Guide</a> &nbsp;·&nbsp;
  <a href="ADMIN_GUIDE.md">Admin Guide</a> &nbsp;·&nbsp;
  <a href="DEVELOPMENT.md">Development</a>
</p>

# JellyLive — Jellyfin Plugin

**JellyLive** is a compiled single-DLL C# (`.NET 10`) Jellyfin plugin that replaces Jellyfin's default Live TV screen with a fast, theme-adaptive **Live TV, VOD, and EPG Guide** interface — while staying 100% native to Jellyfin under the hood.

No extra containers, no separate login, no custom transcoder, and zero conflicts with other Jellyfin UI plugins.

> **Compatibility:** Requires **Jellyfin Server `12.4.0+` (`.NET 10`)** and the **[File Transformation](https://github.com/IAmParadox27/jellyfin-plugin-file-transformation)** plugin.

> **Note:** Standalone server, web PWA, and Android client development has moved to the separate **ChannelGrid** project. This repository contains only the **Jellyfin Plugin**.

## Key Features

- **Direct IPTV Sources:** Standalone **M3U**, **Xtream Codes**, and **Stalker Portal (MAC)** sources with auto-detect, editing, per-user **Source Views**, and server-enforced category/channel filtering with optional PIN protection — no native tuner or `.strm` bloat required.
- **Fast Loading & Caching:** Per-key request coalescing prevents duplicate catalog downloads, Stalker multi-page aggregation runs in parallel, and VOD/Series page-1 prefetch is deferred briefly after startup so initial Live TV loads stay instant.
- **Source Switching:** The old lists go at once, requests of the source that is left are ended, late answers are ignored, and a list that could not be loaded has a **Try again** button.
- **Unified Favorites & Recent:** Accessible from persistent top-bar **Favorites** (`★`) and **Recent** (`◷`) buttons next to `EPG`, displaying one grouped screen across Live TV, Movies, and Series (list view by default) with individual, **Clear group**, and top-bar **Clear all** controls — all synced via `/JellyLive/user-state`.
- **Radio & Music:** Radio stations and music channels of a provider, found among its live channels by name and category, as a list of their own (`/JellyLive/sources/{sourceId}/audio/items`). The audio player tries MPEG-TS, a plain file, HLS, and a conversion on the server one after the other, never two connections at once. Song title, station name, genre, format, and bitrate are read from the running stream (`/JellyLive/stream/{sourceId}/live/{itemId}/icy`). The browser keeps the sound details of the last 500 stations for the list, and the player shows the station's guide (`/JellyLive/sources/{sourceId}/epg/{channelId}`).
- **Watched Marks:** Per-user watched state for movies, episodes, seasons, and series, set at 90% or by hand and synced via `/JellyLive/user-state/watched`. Items from the Jellyfin library use Jellyfin's own watched mark.
- **Program Info:** Episode titles in the channel list and the guides, and a popup about the current program, from Jellyfin's guide or XMLTV (`sub-title`, `episode-num`, `desc`), with picture, cast, and rating from TMDB when the match is clear (`/JellyLive/tmdb/program`).
- **Title Details:** One popup for movies, series, and episodes with everything the provider, TMDB (optional key), or the Jellyfin library knows, via `/JellyLive/sources/{sourceId}/details/{vod|series}/{itemId}`.
- **Formats Browsers Can't Play:** The player tries one way after another without asking: hls.js, mpegts.js, then a conversion on the server. Live channels with AC-3 or E-AC-3 sound switch to an HLS stream whose sound the server converts to AAC with Jellyfin's ffmpeg; the picture is copied. If the browser can't decode the picture either (interlaced H.264 without key frames, HEVC), the player asks for `?video=h264` and the server converts it to progressive H.264 with at most 1080 lines, which needs much more processor time. The conversion ends when the channel is left (`DELETE /JellyLive/stream/{sourceId}/live/{itemId}/hls`) or after 5 minutes without a viewer.
- **Playback Error Reports:** Streams that are refused, missing, silent, or unsupported are checked on the server and shown with a reason and **Retry**.
- **Automatic Native Live TV View:** Registers a lightweight placeholder channel via `ILiveTvService` only when enabled direct sources exist and no native tuner is configured (auto-triggering `RefreshGuide` on add/update/delete), keeping Jellyfin's native **Live TV** visible everywhere with JellyLive's own drawer/home entries as backup only.
- **Player Modes & Controls:** Switch per user between **JellyLive OSD (Jellyfin-style)** *(default)* and **HTML5 Browser / Jellyfin Player**. Single-row icon-only control bars for both Live TV (**Stop**, **Guide**, **Prev**, **Next**, **Fullscreen**) and VOD (**Stop**, **Episodes**, **Fullscreen**).
- **Rich Series & Episodes UI:** Top horizontal Season selector chips (`icon · SEASON X · count`), clean `E01 · Title` episode formatting, per-episode expandable descriptions (desktop & mobile — tapping the description expands without starting playback), and an auto-sizing mobile Episodes bottom sheet.
- **Search, Filter & Dirty-State Indicators:** Inline expanding pane-header search (pressing `Enter` runs the search and collapses back to the icon button while keeping the query active), plus dot badges and accent highlights on active Search, Filter, and Sort buttons (desktop & mobile).
- **Automatic & Optional Manual EPG:** Pulls Xtream short EPG and `#EXTM3U x-tvg-url` / `url-tvg` XMLTV feeds automatically (gzip or plain XML), plus optional manual/fallback XMLTV URLs and a 6/12/24h horizontal timeline grid.
- **Same-Origin Stream Proxy & TMDB:** Authenticated proxy with HMAC-signed HLS tokens, `mpegts.js` fallback for `.ts` live streams, and optional TMDB metadata enrichment.
- **Themes, Settings & About:** `Inherit (Jellyfin)` plus 7 built-in themes (two of them switch between light and dark on their own), synced per-user Favorites/Recents/preferences, a **50/50 split EPG Guide Window & EPG Data (Refresh EPG)** row, clickable `JellyLive` logo (returns to Jellyfin Home), **Jellyfin** view switcher button, and a clickable footer version pill opening the **About JellyLive** popup (version, GitHub, Releases, Issues, MIT license).

## Installation

1. In Jellyfin, open **Dashboard → Plugins → Manage Repositories** and add:
   ```text
   https://obelous.dev/upr
   ```
2. Open **Catalog**, install **JellyLive**, and restart Jellyfin.
3. Hard-refresh Jellyfin Web (`Ctrl+Shift+R`) and open **Live TV**.

## Further Reading

- **[User Guide](USER_GUIDE.md)** — Player selector, OSD controls, mobile gestures/layout, themes, per-user settings, and keyboard shortcuts.
- **[Admin Guide](ADMIN_GUIDE.md)** — Direct IPTV sources, Source Views, automatic & manual EPG, TMDB metadata, migration, and troubleshooting.
- **[Development Guide](DEVELOPMENT.md)** — Modular `Web/js/` + `Web/styles/` architecture, local build & sideload, CI, and tests (`181` .NET tests + Node + E2E smoke).

## License

[MIT](../LICENSE)
