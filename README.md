<p align="center">
  <img src="assets/logo.png" alt="JellyLive Logo" width="128" height="128" />
</p>

<h1 align="center">JellyLive</h1>

<p align="center">
  <strong>Overview</strong> &nbsp;·&nbsp;
  <a href="https://jellylive.fitim.it.com">Website</a> &nbsp;·&nbsp;
  <a href="docs/PLUGIN.md">Plugin Docs</a> &nbsp;·&nbsp;
  <a href="docs/USER_GUIDE.md">User Guide</a> &nbsp;·&nbsp;
  <a href="docs/ADMIN_GUIDE.md">Admin Guide</a> &nbsp;·&nbsp;
  <a href="docs/DEVELOPMENT.md">Development</a> &nbsp;·&nbsp;
  <a href="CHANGELOG.md">Changelog</a>
</p>

<p align="center">
  <a href="https://github.com/FitimZulfiju/JellyLive/actions/workflows/ci.yml"><img src="https://github.com/FitimZulfiju/JellyLive/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/FitimZulfiju/JellyLive/releases/latest"><img src="https://img.shields.io/github/v/release/FitimZulfiju/JellyLive?label=plugin" alt="Latest Release" /></a>
  <img src="https://img.shields.io/badge/Jellyfin-12.4.0%2B-00A4DC?logo=jellyfin&logoColor=white" alt="Jellyfin 12.4.0+" />
  <img src="https://img.shields.io/badge/.NET-10.0-512BD4?logo=dotnet&logoColor=white" alt=".NET 10.0" />
  <a href="LICENSE"><img src="https://img.shields.io/github/license/FitimZulfiju/JellyLive" alt="License" /></a>
</p>

**JellyLive** is a fast, modern **Jellyfin plugin** that replaces the default Live TV view with a sleek **Live TV, EPG Guide, and VOD (Movies & Series)** experience supporting **M3U**, **Xtream Codes**, and **Stalker Portal (MAC)** sources.

> **Note:** The standalone server, web PWA, and Android client have been split out into their own dedicated project (**ChannelGrid**). This repository focuses exclusively on the **Jellyfin Plugin**.

## Demo

![JellyLive demo - Live TV, EPG Guide, Movies and Radio](assets/demo.webp)

The channels, movies, and stations in all pictures are made up. More pictures are on the [website](https://jellylive.fitim.it.com).

## Highlights

- **Direct IPTV Sources:** **M3U**, **Xtream Codes**, and **Stalker Portal (MAC)** with auto-detect, editing, per-user category/channel filtering, and optional PIN lock.
- **Native Jellyfin Integration:** Single-DLL `.NET 10` plugin injected cleanly via **File Transformation** — automatically enables Jellyfin's native **Live TV** view when direct sources exist and no native tuner is configured (with zero Jellyfin core modifications or heavy guide imports).
- **Live TV, EPG & VOD:** Persistent top-bar **Favorites** & **Recent** buttons opening one unified grouped screen (with individual, per-group, and clear-all delete controls), consistent **List | Grid | Compact** layouts across Live TV & VOD, `60`-item pagination (`Show more` / `Show all`), clean `E01 · Title` episodes with top Season selector chips, and iOS/Safari HLS remux fallback.
- **Radio & Music:** The radio stations and music channels of a provider get their own list next to Movies and Series, with favorites, recents, and a filter, and play in the audio player with song title, genre, format, and bitrate, as far as the station sends them, and the current and next program if the provider has a guide. The list shows the sound details of stations you have already played.
- **Program Info:** What is on now and next, with episode title, season and episode number, time left, and the full description, as far as the guide has them, plus picture and cast from TMDB when a key is set and the match is clear.
- **Watched Marks:** Movies and episodes are marked as watched per user, automatically near the end or by hand, also for a whole season or series.
- **Title Details:** Plot, cast, crew, rating, trailer, and video and audio quality of movies and series in one popup, from the provider and, with an optional key, from TMDB.
- **Clear Playback Errors:** When a stream can't be played, JellyLive says why (provider refused it, not found, no data, unsupported format) instead of staying black.
- **Themes & Synced Preferences:** `Inherit (Jellyfin)` plus built-in themes, including two that switch between light and dark by time of day or device setting, all-library support in **All** / **Custom** VOD modes (Movies, Series, Music, etc.), EPG window selection (`6/12/24h`) alongside **Refresh EPG**, and an **About** modal with live update checking.

## How sources work - please read

Jellyfin itself combines all Live TV tuners / M3U playlists you add in Jellyfin into **one combined Live TV source**. JellyLive can only show that combined source as Jellyfin gives it - it cannot separate it back into your individual playlists.

If you want sources kept separate in JellyLive, add them **in JellyLive itself** (M3U / Xtream / Stalker in plugin settings). Each plugin source stays separate, with its own channels, categories and guide.

You can also import your native Jellyfin sources into JellyLive, then remove them from Jellyfin Live TV if you want everything managed in one place.

### EPG display note (`epg only` by default)

By default, the **EPG** tab now displays **only channels that have EPG guide data** (previously, all channels were loaded — including ones without any guide data).

If you don't see all of your channels in the EPG tab, click/tap the **EPG** tab filter menu and switch from **`epg only`** to **`all`**.

### Other helpful notes

- **Two filters:** The admin decides what a source or view offers. Users can hide more for themselves, but can't bring back what the admin has hidden. See [Admin Filter and Personal Filter](docs/ADMIN_GUIDE.md#admin-filter-and-personal-filter).
- **PIN lock:** After several wrong PINs in a row, the filter PIN is locked for a few minutes.
- **Source Views:** Users with an assigned view only reach what that view shows, also for guides, episodes, and copied stream links.
- **Favorites & Recent are per user and per source:** The last 50 watched items are kept for each source. Switching sources shows only that source's favorites and recently watched history — items aren't lost if the list looks empty on another source.
- **Switching sources clears the search and the filters** of the sort menu (*With EPG only*, *Favorites only*, rating), so that they don't hide the lists of the new source. The sort order stays.
- **Mobile search:** On mobile/phone, the redundant top-bar search icon is hidden — use the **search button in the list header** right above the channels/VOD list.
- **Mobile VOD counts:** On mobile/phone, the count badge is hidden on the bottom **VOD** button to keep the bar clean — open the **VOD** menu or check the list header pill to see full counts.
- **After updating:** Hard-refresh (`Ctrl+Shift+R`, or clear mobile browser cache once) so the updated Web UI CSS/JS loads immediately.

## Web player vs. native players - please read

JellyLive is a **web player**: it runs inside Jellyfin's web page, and your **browser** decodes the picture and sound. Native players such as VLC, Kodi, or TiviMate bring their own decoders and can play almost everything. A browser only plays the formats it supports, and that differs between Chrome, Firefox, Safari, and devices.

So a channel can work in another player and still be a problem in a browser. Typical cases are **Dolby sound (AC-3, E-AC-3)**, **HEVC (H.265)**, and **interlaced HD channels**.

JellyLive works around most of this: for live channels from its own sources, your server converts the sound, and if needed the picture, automatically. Keep in mind:

- These channels take a few seconds longer to start.
- Converting the picture needs a lot of processor time, so a small server may not keep up.
- For movies and episodes, only the sound is converted. If the browser can't show the picture, try another browser or a native player.

If a stream doesn't play, JellyLive shows the reason. Please include that message when you report a problem. See [When a Stream Doesn't Play](docs/USER_GUIDE.md#when-a-stream-doesnt-play).

## Quick Start

1. In Jellyfin (`12.4.0+`, `.NET 10`), install the **[File Transformation](https://github.com/IAmParadox27/jellyfin-plugin-file-transformation)** plugin.
2. Add the plugin repository `https://obelous.dev/upr` under **Dashboard → Plugins → Manage Repositories** (or `https://raw.githubusercontent.com/FitimZulfiju/JellyLive/main/manifest.json`).
3. Install **JellyLive** from **Catalog**, restart Jellyfin, and hard-refresh (`Ctrl+Shift+R`).

See **[docs/PLUGIN.md](docs/PLUGIN.md)** for full details.

## Repository Structure

| Path | Description |
| --- | --- |
| `Jellyfin.Plugin.JellyLive/` | Single-DLL `.NET 10` Jellyfin plugin + embedded Web UI. |
| `JellyLive.Core/` | Shared pure IPTV/proxy source library (zero Jellyfin dependencies). |
| `Jellyfin.Plugin.JellyLive.Tests/` | .NET xUnit tests for the plugin. |
| `tests/` | JS unit & contract tests (`node --test tests/app.test.js`). |
| `docs/` | Plugin, user, admin, and development guides. |

## Feedback & Contributing

- Bugs & feature requests: https://github.com/FitimZulfiju/JellyLive/issues
- Discussions: https://github.com/FitimZulfiju/JellyLive/discussions
- Contributing guidelines: [CONTRIBUTING.md](CONTRIBUTING.md)

## License

[MIT](LICENSE)
