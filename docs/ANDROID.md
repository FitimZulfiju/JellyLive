<p align="center">
  <a href="../README.md">Overview</a> &nbsp;·&nbsp;
  <a href="PLUGIN.md">Jellyfin Plugin</a> &nbsp;·&nbsp;
  <strong>Android App</strong> &nbsp;·&nbsp;
  <a href="USER_GUIDE.md">User Guide</a> &nbsp;·&nbsp;
  <a href="ADMIN_GUIDE.md">Admin Guide</a> &nbsp;·&nbsp;
  <a href="DEVELOPMENT.md">Development</a>
</p>

# JellyLive — Android App (`v1.1`)

The **JellyLive Android App** is a native **Kotlin + Jetpack Compose + Media3 (ExoPlayer)** client (`dev.jellylive.app`) designed for phones and Android TV.

It works in **three modes** — **On Device** (built-in native Kotlin support for M3U, Xtream Codes & Stalker Portal with zero external server required), **`JellyLive.Server`** (standalone backend sharing `JellyLive.Core` with the plugin), or directly against a **Jellyfin** server.

> **Active Development:** `v1.0` is our latest Android release. We are continuing to add new features, Android TV D-pad refinements, and support for additional platforms.

## Screenshots

<table>
  <tr>
    <td align="center"><img src="../assets/android/live-tv.jpg" alt="Live TV" width="240" /><br /><sub><strong>Live TV</strong></sub></td>
    <td align="center"><img src="../assets/android/series.jpg" alt="Series" width="240" /><br /><sub><strong>Series &amp; VOD</strong></sub></td>
    <td align="center"><img src="../assets/android/episodes.jpg" alt="Episodes" width="240" /><br /><sub><strong>Episodes Sheet</strong></sub></td>
  </tr>
  <tr>
    <td align="center"><img src="../assets/android/categories.jpg" alt="Categories" width="240" /><br /><sub><strong>Categories &amp; Favorites</strong></sub></td>
    <td align="center"><img src="../assets/android/settings.jpg" alt="Settings" width="240" /><br /><sub><strong>Settings &amp; Themes</strong></sub></td>
    <td align="center"><img src="../assets/android/add-source.jpg" alt="Add Source" width="240" /><br /><sub><strong>Add Source (Auto Detect)</strong></sub></td>
  </tr>
</table>

## Features

- **Triple Backend Support (On Device + Server + Jellyfin):** Choose **On Device** (built-in M3U, Xtream Codes, Stalker Portal, Auto-Detect & short EPG — no PC/server needed), **`JellyLive.Server`** (`http://<lan-ip>:8080`), or **Jellyfin** directly from the Connect screen or Settings.
- **In-App Source Management (Add / Edit / Delete):** Manage saved sources directly inside **+ Add Source** (auto-detect on paste, edit in place, delete) and view/delete them in **Settings → Server & Sources**. Clean source switching stops playback and resets filters/search/EPG state automatically.
- **Real On-Device Stream Diagnostics:** When a stream fails, probes headers and the first bytes (`Range: bytes=0-2047`) to display `host · HTTP status · detected format` (`hls`, `mpegts`, `mp4`, `mkv`, `html`, `empty`) plus unsupported-codec detection (e.g. `video/mpeg2`).
- **Automatic Update Checker:** Silently checks GitHub Releases (`jellylive-android-v*.apk`) once on startup and adds a manual **Check for Updates** button inside **Settings → About JellyLive** with direct APK download.
- **Unified Live TV, Movies, Series & EPG Tabs:** Source switcher, category filter chips, `60`-item pagination (`Show more` / `Show all`) across Live TV, Movies, Series, and the EPG Guide.
- **Grouped Favorites & Recent:** Live TV, Movies, and Series grouped under compact centered headers inside **Favorites** and **Recent**, accessible from any tab.
- **Media3 (ExoPlayer) Player & Single-Row Controls:** Native HLS, MPEG-TS, MP4, and MKV playback with icon-only single-row controls matching the plugin:
  - **Live TV:** Stop, Guide (EPG popup), Prev, Next, Fullscreen.
  - **VOD:** Stop, Details (`VodDetailsDialog`), Episodes *(Series only)*, Fullscreen — plus a `Movie · 1966 · ★ 5.9` / `Series · 2019 · ★ 7.0` metadata subtitle under the title.
- **EPG Guide & Channel Popup:** Per-channel EPG popup with local `HH:mm – HH:mm` times and **`NOW`** badge, plus a paginated horizontal EPG grid.
- **Series & Episodes Experience:** Top horizontal Season selector chips (`icon · SEASON X · count`), clean `E01 · Title` formatting, expandable series plot and per-episode descriptions, and an auto-sizing Episodes bottom sheet.
- **Consistent Rating & Year Handling:** Normalized 1-decimal ratings (`7.0`, `7.2`, etc.) and smart year extraction/sorting (handles both ISO dates and years embedded in titles).
- **Inline Search & Dirty-State Badges:** Top toolbar search expands inline (hiding Refresh & Filter while open, collapsing on `Enter`/Search while keeping the query active), with dot badges on active Search, Filter, and Sort buttons.
- **Manage Categories with PIN Lock:** Show/hide categories and individual items per source, with optional PIN lock prompting before opening the filter screen.
- **Compact Settings & About Popup:** Theme picker (matching plugin themes, persisted synchronously on Save), Player mode selector, EPG Guide Window (`6/12/24h`), Server & Sources quick actions, a **50/50 split EPG Data & History** section (**Refresh EPG** / **Clear Recents**), and a clickable `v1.0 · About` pill opening the **About JellyLive** dialog (**Check for Updates**, GitHub, Releases, Issues, MIT license).
- **Phone + Android TV Ready:** `leanback` and `touchscreen` are optional in `AndroidManifest.xml`, so the same APK installs on both phones and Android TV devices.

## Tech Stack

- **Language & UI:** Kotlin, Jetpack Compose, Material 3
- **Media Playback:** AndroidX Media3 (ExoPlayer — HLS, MPEG-TS, MP4, MKV)
- **SDK:** `minSdk 24`, `targetSdk 35`, `compileSdk 35`, JDK 17+

## Download (Ready-to-Install APK)

Download the latest **`jellylive-android-v1.1.apk`** directly from **[GitHub Releases](https://github.com/FitimZulfiju/JellyLive/releases/latest)** — no zip extraction or build required.

- **Direct APK (`v1.1`):** https://github.com/FitimZulfiju/JellyLive/releases/latest
- Install directly on your Android phone or Android TV (enable *Install unknown apps* if prompted).

## Build & Install

### Android Studio
1. Open `clients/android/` in **Android Studio** (JDK 17+ bundled).
2. Wait for Gradle sync, then run **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
3. Output APK: `clients/android/app/build/outputs/apk/debug/app-debug.apk`.

### CLI (Windows / Linux / macOS)
```bash
cd clients/android
./gradlew assembleDebug    # or .\gradlew.bat assembleDebug on Windows
```

### Install via ADB
```bash
adb install -r app/build/outputs/apk/debug/app-debug.apk
```
- **Android TV emulator:** connect to `http://10.0.2.2:8080`
- **Physical phone on Wi-Fi:** connect to `http://<pc-lan-ip>:8080`

## Planned Next

- Enhanced **Android TV** D-pad focus polish
- Continued feature parity with the [Jellyfin Plugin](PLUGIN.md)
- Expansion to additional platforms (e.g. **LG webOS**)

## License

[MIT](../LICENSE)
