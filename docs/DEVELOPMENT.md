<p align="center">
  <a href="../README.md">Overview</a> &nbsp;·&nbsp;
  <a href="PLUGIN.md">Jellyfin Plugin</a> &nbsp;·&nbsp;
  <a href="ANDROID.md">Android App</a> &nbsp;·&nbsp;
  <a href="USER_GUIDE.md">User Guide</a> &nbsp;·&nbsp;
  <a href="ADMIN_GUIDE.md">Admin Guide</a> &nbsp;·&nbsp;
  <strong>Development</strong>
</p>

# JellyLive Development Guide

Architecture, local build, sideloading, testing, and CI reference for contributors.

---

## Monorepo Layout

```text
JellyLive/
├── JellyLive.Core/                       # Shared pure IPTV/proxy library (.projitems, zero Jellyfin deps)
│   ├── Models/SourceModels.cs
│   └── Services/                         # M3uSourceClient, XtreamClient, StalkerClient, SourceAutoDetector,
│                                         # SourceFilterHelper, StreamProxyService, TextNormalize
├── Jellyfin.Plugin.JellyLive/            # Single-DLL Jellyfin plugin (.NET 10)
├── Jellyfin.Plugin.JellyLive.Tests/      # Plugin xUnit tests (123 tests)
├── JellyLive.Server/                     # Standalone HTTP/JSON + stream proxy + HDHomeRun backend (.NET 10)
├── JellyLive.Server.Tests/               # Server API/contract xUnit tests (5 tests)
├── clients/android/                      # Native Kotlin + Jetpack Compose + Media3 APK (dev.jellylive.app)
│   ├── app/src/main/java/dev/jellylive/app/data/
│   │   ├── local/                        # Built-in On Device mode (M3U, Xtream, Stalker, Auto-Detect, store)
│   │   └── UpdateChecker.kt              # GitHub Releases APK update checker (jellylive-android-v*.apk)
│   └── CHANGELOG.md                      # Auto-updated by release.yml when Android changes ship
├── tests/                                # Node.js unit/contract tests (26 tests) & Playwright E2E smoke
└── docs/                                 # Tabbed documentation (PLUGIN, ANDROID, USER_GUIDE, ADMIN_GUIDE, DEVELOPMENT)
```

---

## Architecture (Plugin)

No frontend bundler (Vite/Webpack/Rollup) is required. `JellyLiveController.LoadCombinedAssets()` concatenates all embedded `Web/js/*.js` and `Web/styles/*.css` files in ordinal order into lazy-cached `byte[]` buffers, serving them as single `FileStreamResult` responses at `/JellyLive/app.js` and `/JellyLive/app.css`.

```text
Jellyfin.Plugin.JellyLive/
├── GlobalUsings.cs                       # Consolidated project-wide global usings
├── Plugin.cs                             # BasePlugin<PluginConfiguration> + Dashboard menu
├── PluginServiceRegistrator.cs           # DI registration for services & FileTransformation hook
├── Api/
│   ├── JellyLiveController.cs            # /JellyLive/bootstrap, /epg, /status, /refresh-*, /app.js, /app.css, /logo.png
│   ├── SourcesController.cs              # /JellyLive/sources CRUD, edit, filters, views, sync, live/vod/series/epg
│   ├── StreamController.cs               # /JellyLive/stream/{sourceId}/{kind}/{itemId} & /seg/{token}
│   ├── TmdbController.cs                 # /JellyLive/tmdb/lookup, test-key, detect-key, cache status/clear
│   └── UserStateController.cs            # /JellyLive/user-state per-user favorites, recents & UI prefs
├── Models/
│   └── SourceModels.cs                   # Source configs, redacted DTOs, paged VOD/Series & EPG models
├── Configuration/
│   ├── PluginConfiguration.cs            # Plugin settings, direct IPTV sources & TMDB options
│   └── configPage.html                   # 3-tab Dashboard config page
├── Services/
│   ├── M3uCategoryService.cs             # Native Jellyfin M3U tuner group-title cache
│   ├── M3uSourceClient.cs                # Standalone M3U parser (incl. #EXTM3U x-tvg-url / url-tvg)
│   ├── XtreamClient.cs                   # Xtream Codes player_api.php client
│   ├── StalkerClient.cs                  # Stalker/Ministra client (probing, MAG headers, chunked VOD/Series)
│   ├── SourceAutoDetector.cs             # URL & multi-line block auto-detector
│   ├── SourceFilterHelper.cs             # Server-side category/item filter enforcement
│   ├── SourceCatalogService.cs           # Cached catalog orchestrator, sync progress & M3U/Xtream auto EPG
│   ├── StreamProxyService.cs             # Same-origin proxy with HMAC-signed HLS segment rewriting
│   ├── TmdbMetadataService.cs            # Title normalizer, multi-pass TMDB lookup & cache
│   ├── UserStateService.cs               # Atomic per-user JSON state (favorites, recents, UI prefs)
│   ├── XmltvEpgService.cs                # XMLTV (.xml / .xml.gz) parser & per-URL-set cache
│   └── FileTransformationRegistrar.cs    # Reflection hook into File Transformation for index.html injection
└── Web/
    ├── js/                               # Ordered modules concatenated into /JellyLive/app.js
    │   ├── 01-state-theme.js
    │   ├── 02-prefs-activity.js
    │   ├── 03-api-playback.js
    │   ├── 04-live-epg.js
    │   ├── 05-vod.js
    │   ├── 06a-shell-settings.js
    │   ├── 06b-filter-modal.js
    │   ├── 06c-splitters.js
    │   ├── 06d-video-controls.js
    │   └── 07-bootstrap.js
    ├── styles/                           # Ordered CSS modules concatenated into /JellyLive/app.css
    │   ├── 01-base.css
    │   ├── 02-live.css
    │   ├── 03-player-stage.css
    │   ├── 04-vod.css
    │   ├── 05-modals.css
    │   ├── 06-responsive.css
    │   └── 07-video-controls.css
    └── logo.png
```

---

## Local Build & Sideload

Requires **.NET 10 SDK** and **Node.js 22+**.

```bash
dotnet build Jellyfin.Plugin.JellyLive/Jellyfin.Plugin.JellyLive.csproj -c Release
```

Copy `Jellyfin.Plugin.JellyLive/bin/Release/net10.0/Jellyfin.Plugin.JellyLive.dll` into:

```text
<jellyfin-config>/plugins/JellyLive_dev/Jellyfin.Plugin.JellyLive.dll
```

Restart Jellyfin and hard-refresh the browser (`Ctrl+Shift+R`).

---

## Testing

All suites run locally and in GitHub Actions CI on every push and PR:

```bash
# Plugin C# xUnit backend tests (123 tests)
dotnet test Jellyfin.Plugin.JellyLive.Tests/Jellyfin.Plugin.JellyLive.Tests.csproj -c Release

# Standalone server API/contract tests (5 tests)
dotnet test JellyLive.Server.Tests/JellyLive.Server.Tests.csproj -c Release

# Node.js frontend utility, CSS invariant & metadata tests (26 tests)
node --test tests/app.test.js

# Android unit tests (7 tests)
cd clients/android && ./gradlew testDebugUnitTest --no-daemon

# Playwright Chromium E2E smoke test
node tests/e2e/smoke.spec.mjs

# JS syntax check (mirrors CI)
tmp=$(mktemp --suffix=.js) && for f in $(ls Jellyfin.Plugin.JellyLive/Web/js/*.js | LC_ALL=C sort); do cat "$f" >> "$tmp"; printf '\n' >> "$tmp"; done && node --check "$tmp" && rm -f "$tmp"
```

See [tests/e2e/README.md](../tests/e2e/README.md) for Playwright setup.

---

## Releases & CI

- `.github/workflows/ci.yml` — JS syntax check (concatenated `Web/js/*.js`), Node.js tests, Release build, and plugin xUnit tests.
- `.github/workflows/server.yml` — `JellyLive.Server` build & API/contract tests.
- `.github/workflows/android.yml` — strips CRLF / sets `+x` on `gradlew`, runs Android unit tests, builds & uploads the debug APK artifact.
- Pushing a `v*` tag (e.g. `v2.6.0.2`) runs `.github/workflows/release.yml`:
  1. Builds & packages `jellylive_<version>.zip` with MD5 checksum.
  2. Automatically detects changes under `clients/android/` or `JellyLive.Core/` since the previous `v*` tag — if changed (or `bump_android: true` on `workflow_dispatch`), auto-bumps Android `versionCode` + `versionName` and builds `jellylive-android-v<androidVersion>.apk`.
  3. Publishes both assets to the GitHub Release with split **Plugin**, **Android**, and **Server/Docs/CI** changelogs.
  4. Updates `manifest.json`, `README.md`, `docs/ANDROID.md`, and (when Android bumped) `build.gradle.kts`, `JellyfinClient.kt`, `SettingsModal.kt`, `JellyLiveApiClientTest.kt`, and `clients/android/CHANGELOG.md` via commit or PR.
- Keep `Version` / `AssemblyVersion` / `FileVersion` in `Jellyfin.Plugin.JellyLive.csproj` synchronized with `version` in `build.yaml`.
