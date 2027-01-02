<p align="center">
  <a href="../README.md">Overview</a> &nbsp;·&nbsp;
  <a href="PLUGIN.md">Jellyfin Plugin</a> &nbsp;·&nbsp;
  <a href="USER_GUIDE.md">User Guide</a> &nbsp;·&nbsp;
  <a href="ADMIN_GUIDE.md">Admin Guide</a> &nbsp;·&nbsp;
  <strong>Development</strong>
</p>

# JellyLive Development Guide

Architecture, local build, sideloading, testing, and CI reference for contributors.

---

## Repository Layout

```text
JellyLive/
├── JellyLive.Core/                       # Shared pure IPTV/proxy library (.projitems, zero Jellyfin deps)
│   ├── Models/SourceModels.cs
│   └── Services/                         # M3uSourceClient, XtreamClient, StalkerClient, SourceAutoDetector,
│                                         # SourceFilterHelper, StreamProxyService, TextNormalize, TitleDetails
├── Jellyfin.Plugin.JellyLive/            # Single-DLL Jellyfin plugin (.NET 10)
├── Jellyfin.Plugin.JellyLive.Tests/      # Plugin xUnit tests (207 tests)
├── tests/                                # Node.js unit/contract tests (34 tests) & Playwright E2E smoke
└── docs/                                 # Tabbed documentation (PLUGIN, USER_GUIDE, ADMIN_GUIDE, DEVELOPMENT)
```

---

## Architecture (Plugin)

No frontend bundler (Vite/Webpack/Rollup) is required. `JellyLiveController.LoadCombinedAssets()` concatenates all embedded `Web/js/*.js` and `Web/styles/*.css` files in ordinal order into lazy-cached `byte[]` buffers, serving them as single `FileStreamResult` responses at `/JellyLive/app.js` and `/JellyLive/app.css`.

A new file is picked up by its name alone: `-` sorts before digits, and digits before letters (`05a-…`, `05a2-…`, `05b-…`). All script files share one function scope, so a name may be used only once. Functions can be called from any file, but a top-level `const` or `let` must come before code that runs while the script loads. `StreamProxyService` and the other files in `JellyLive.Core` are listed by hand in `JellyLive.Core.projitems`.

```text
Jellyfin.Plugin.JellyLive/
├── GlobalUsings.cs                       # Consolidated project-wide global usings
├── Plugin.cs                             # BasePlugin<PluginConfiguration> + Dashboard menu
├── PluginServiceRegistrator.cs           # DI registration for services & FileTransformation hook
├── Api/
│   ├── JellyLiveController.cs            # /JellyLive/bootstrap, /epg, /status, /refresh-*, /app.js, /app.css, /logo.png
│   ├── SourcesController.cs              # /JellyLive/sources CRUD, edit, test, refresh & sync
│   ├── SourcesController.*.cs            # Same controller by theme: Catalog, Filters, NativeImport, Views
│   ├── StreamController.cs               # /JellyLive/stream/{sourceId}/{kind}/{itemId} & /seg/{token}
│   ├── TmdbController.cs                 # /JellyLive/tmdb/lookup, test-key, detect-key, cache status/clear
│   └── UserStateController.cs            # /JellyLive/user-state per-user favorites, recents, watched & UI prefs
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
│   ├── SourceAccess.cs                   # Which sources and views a Jellyfin user may use
│   ├── SourceCatalogService.cs           # Cached catalog orchestrator: categories, channels, EPG, stream addresses
│   ├── SourceCatalogService.*.cs         # Same class by theme: Access, Cache (and sync), Filters, Music, Vod
│   ├── StreamProxyService.cs             # Same-origin proxy with HMAC-signed HLS segment rewriting
│   ├── StreamProxyService.*.cs           # Same class by theme: Audio, Diagnose, Hls (conversion), Icy and Station (radio titles and format)
│   ├── TmdbMetadataService.cs            # Title normalizer, multi-pass TMDB lookup & cache
│   ├── UserStateService.cs               # Atomic per-user JSON state (favorites, recents, watched, UI prefs)
│   ├── XmltvEpgService.cs                # XMLTV (.xml / .xml.gz) parser & per-URL-set cache
│   └── FileTransformationRegistrar.cs    # Reflection hook into File Transformation for index.html injection
└── Web/
    ├── js/                               # Ordered modules concatenated into /JellyLive/app.js
    │   ├── 01*.js                       # State, themes, local storage (opens the shared function)
    │   ├── 02*.js                       # Favorites, recents, UI settings, watched, sources, user state
    │   ├── 03*.js                       # API calls, hls.js/mpegts.js, channel and source playback, guide of a channel
    │   ├── 04*.js                       # Live channel list, guide grid, guide data, channels of a source
    │   ├── 05*.js                       # Movies & series: library, loading, list, playback, details, episodes, templates
    │   ├── 06*.js                       # Shell, settings, menus, splitters, video controls, casting, audio player
    │   └── 07*.js                       # Bootstrap (closes the shared function, must stay last)
    ├── styles/                           # Ordered CSS modules concatenated into /JellyLive/app.css
    │   ├── 01*.css                      # Colors, top bar, buttons
    │   ├── 02*.css                      # Live channel list
    │   ├── 03*.css                      # Player stage, guide
    │   ├── 04*.css                      # Movies & series: tabs, search and sort, list
    │   ├── 05*.css                      # Popups: details, filters, settings, about, small screens
    │   ├── 06*.css                      # Tablet and phone layout
    │   ├── 07*.css                      # Video controls, episode sheet, volume and cast
    │   └── 08*.css                      # Audio player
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
# Plugin C# xUnit backend tests (207 tests)
dotnet test Jellyfin.Plugin.JellyLive.Tests/Jellyfin.Plugin.JellyLive.Tests.csproj -c Release

# Node.js frontend utility, CSS invariant & metadata tests (34 tests)
node --test tests/app.test.js

# Changelog format, and the script that prepares it for a release
python scripts/changelog_test.py
python scripts/changelog.py check

# Playwright Chromium E2E smoke test
node tests/e2e/smoke.spec.mjs

# JS syntax check (mirrors CI)
tmp=$(mktemp --suffix=.js) && for f in $(ls Jellyfin.Plugin.JellyLive/Web/js/*.js | LC_ALL=C sort); do cat "$f" >> "$tmp"; printf '\n' >> "$tmp"; done && node --check "$tmp" && rm -f "$tmp"
```

See [tests/e2e/README.md](../tests/e2e/README.md) for Playwright setup.

---

## Releases & CI

- `.github/workflows/ci.yml` — JS syntax check (concatenated `Web/js/*.js`), changelog check, Node.js tests, Release build, and plugin xUnit tests.
- Pushing a `v*` tag (e.g. `v2.6.0.5`) runs `.github/workflows/release.yml`:
  1. Reads the entries of the version from `CHANGELOG.md` and stops if there are none.
  2. Builds & packages `jellylive_<version>.zip` with MD5 checksum.
  3. Publishes the zip to the GitHub Release with these entries.
  4. Updates `manifest.json` on `main` (via direct push or PR) with the same entries. Jellyfin shows them in its plugin list.
- New entries go under **Unreleased** in [CHANGELOG.md](../CHANGELOG.md). Before the tag, `python scripts/changelog.py release <version>` turns them into the part of the new version. CI fails when the version in `build.yaml` has no part.
- Keep `Version` / `AssemblyVersion` / `FileVersion` in `Jellyfin.Plugin.JellyLive.csproj` synchronized with `version` in `build.yaml`.
