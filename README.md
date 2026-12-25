<p align="center">
  <img src="assets/logo.png" alt="JellyLive Logo" width="128" height="128" />
</p>

<h1 align="center">JellyLive</h1>

<p align="center">
  <strong>Overview</strong> &nbsp;·&nbsp;
  <a href="docs/PLUGIN.md">Jellyfin Plugin</a> &nbsp;·&nbsp;
  <a href="docs/ANDROID.md">Android App</a> &nbsp;·&nbsp;
  <a href="docs/USER_GUIDE.md">User Guide</a> &nbsp;·&nbsp;
  <a href="docs/ADMIN_GUIDE.md">Admin Guide</a> &nbsp;·&nbsp;
  <a href="docs/DEVELOPMENT.md">Development</a>
</p>

<p align="center">
  <a href="https://github.com/FitimZulfiju/JellyLive/actions/workflows/ci.yml"><img src="https://github.com/FitimZulfiju/JellyLive/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/FitimZulfiju/JellyLive/releases/latest"><img src="https://img.shields.io/github/v/release/FitimZulfiju/JellyLive?label=plugin" alt="Latest Release" /></a>
  <a href="https://github.com/FitimZulfiju/JellyLive/releases/latest"><img src="https://img.shields.io/badge/Android-v1.1-3DDC84?logo=android&logoColor=white" alt="Android v1.1" /></a>
  <img src="https://img.shields.io/badge/Jellyfin-12.4.0%2B-00A4DC?logo=jellyfin&logoColor=white" alt="Jellyfin 12.4.0+" />
  <img src="https://img.shields.io/badge/.NET-10.0-512BD4?logo=dotnet&logoColor=white" alt=".NET 10.0" />
  <a href="LICENSE"><img src="https://img.shields.io/github/license/FitimZulfiju/JellyLive" alt="License" /></a>
</p>

**JellyLive** is a fast, modern **Live TV, EPG Guide, and VOD (Movies & Series)** suite supporting **M3U**, **Xtream Codes**, and **Stalker Portal (MAC)** sources — available both as a native **Jellyfin Plugin** and as a standalone **Android App**.

> **Active Development:** We are continuously shipping new features, UI polish, and performance improvements across both projects — and expanding support to additional platforms over time (including **Android TV** polish, **LG webOS**, and more).

## Demo

![JellyLive demo - Live TV, VOD and EPG Guide](assets/demo.gif)

### Android App Preview

<table>
  <tr>
    <td align="center"><img src="assets/android/live-tv.jpg" alt="JellyLive Android Live TV" width="220" /><br /><sub><strong>Live TV</strong></sub></td>
    <td align="center"><img src="assets/android/series.jpg" alt="JellyLive Android Series" width="220" /><br /><sub><strong>Series &amp; VOD</strong></sub></td>
    <td align="center"><img src="assets/android/settings.jpg" alt="JellyLive Android Settings" width="220" /><br /><sub><strong>Settings &amp; Themes</strong></sub></td>
  </tr>
</table>

<p align="center"><a href="docs/ANDROID.md#screenshots">View all Android screenshots →</a></p>

## Projects in This Repository

| Project | Description | Status | Docs |
| --- | --- | --- | --- |
| **[Jellyfin Plugin](docs/PLUGIN.md)** | Single-DLL `.NET 10` plugin that replaces Jellyfin's default Live TV screen with a fast, theme-adaptive Live TV, EPG & VOD experience. | Active (`v2.6.0.3`) | [docs/PLUGIN.md](docs/PLUGIN.md) |
| **[Android App](docs/ANDROID.md)** | Native Kotlin + Jetpack Compose + Media3 (ExoPlayer) client for phones & Android TV. Works standalone (**On Device**) or connects to **JellyLive.Server** / **Jellyfin**. | Active (`v1.0`) | [docs/ANDROID.md](docs/ANDROID.md) |
| **`JellyLive.Server`** | Standalone `.NET 10` HTTP/JSON API + stream proxy + HDHomeRun backend shared by native clients. | Active | [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) |
| **`JellyLive.Core`** | Shared pure IPTV/proxy source library (zero Jellyfin dependencies). | Active | [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) |

## Shared Highlights

- **Direct IPTV Sources:** **M3U**, **Xtream Codes**, and **Stalker Portal (MAC)** with auto-detect, editing, per-user category/channel filtering, and optional PIN lock.
- **Unified Live TV, EPG & VOD Experience:** Grouped **Favorites** & **Recent** across Live TV, Movies & Series; consistent `60`-item pagination (`Show more` / `Show all`); clean `E01 · Title` episodes with top Season selector chips and expandable descriptions.
- **Clean Inline Controls:** Single-row icon-only player controls, inline expanding search (collapses on `Enter` while keeping the filter active), and dirty-state dot indicators on active Search, Filter, and Sort controls.
- **Themes & Synced Preferences:** `Inherit (Jellyfin)` plus built-in themes, EPG Guide window selection (`6/12/24h`), **Refresh EPG** & **Clear Recents**, and an **About** popup with version & repository links.

## Quick Start

### Jellyfin Plugin
1. In Jellyfin (`12.4.0+`, `.NET 10`), install the **[File Transformation](https://github.com/IAmParadox27/jellyfin-plugin-file-transformation)** plugin.
2. Add the plugin repository `https://obelous.dev/upr` under **Dashboard → Plugins → Manage Repositories**.
3. Install **JellyLive** from **Catalog**, restart Jellyfin, and hard-refresh (`Ctrl+Shift+R`).

See the full **[Jellyfin Plugin Documentation](docs/PLUGIN.md)**.

### Android App (`v1.1`)
1. Download the ready-to-install APK from **[GitHub Releases](https://github.com/FitimZulfiju/JellyLive/releases/latest)** (`jellylive-android-v1.1.apk`), or build from `clients/android/` (JDK 17+ and Android SDK `compileSdk 35`).
2. Choose **On Device** to add M3U, Xtream Codes, or Stalker sources directly on your phone/TV — or connect to **JellyLive.Server** (`http://<lan-ip>:8080`) or your **Jellyfin** server.
3. The app checks GitHub Releases automatically for new Android APK versions (also available manually under **Settings → About JellyLive → Check for Updates**).

See the full **[Android App Documentation](docs/ANDROID.md)**.

## Roadmap

We are actively building out new features and bringing JellyLive to more screens:

- Continued feature parity and polish across **Jellyfin Plugin** and **Android App**
- **Android TV** D-pad focus polish and living-room navigation refinements
- Expanded **platform support** (including **LG webOS** and additional client targets)

## Feedback & Contributing

- Bugs & feature requests: https://github.com/FitimZulfiju/JellyLive/issues
- Discussions: https://github.com/FitimZulfiju/JellyLive/discussions
- Contributing guidelines: [CONTRIBUTING.md](CONTRIBUTING.md)

## License

[MIT](LICENSE)
