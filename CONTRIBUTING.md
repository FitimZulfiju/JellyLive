# Contributing to JellyLive

Thanks for helping improve **JellyLive**!

## Development Setup

### Prerequisites
- [.NET 10 SDK](https://dotnet.microsoft.com/download) (or newer)
- Node.js 22+ (for JS syntax check and Node tests)
- A local or test Jellyfin `12.4.0+` server with the **File Transformation** plugin installed

### Building & Testing Locally
```bash
# JS syntax check (concatenated Web/js/*.js)
tmp=$(mktemp --suffix=.js) && for f in $(ls Jellyfin.Plugin.JellyLive/Web/js/*.js | LC_ALL=C sort); do cat "$f" >> "$tmp"; printf '\n' >> "$tmp"; done && node --check "$tmp" && rm -f "$tmp"

node --test tests/app.test.js
node tests/e2e/smoke.spec.mjs
dotnet test Jellyfin.Plugin.JellyLive.Tests/Jellyfin.Plugin.JellyLive.Tests.csproj -c Release
dotnet build Jellyfin.Plugin.JellyLive/Jellyfin.Plugin.JellyLive.csproj -c Release
python scripts/changelog.py check
```

The compiled plugin is output to:
```text
Jellyfin.Plugin.JellyLive/bin/Release/net10.0/Jellyfin.Plugin.JellyLive.dll
```

### Testing Against Jellyfin
1. Copy `Jellyfin.Plugin.JellyLive.dll` into `<jellyfin-config>/plugins/JellyLive_<version>/`.
2. Restart Jellyfin and hard-refresh Jellyfin Web (`Ctrl+Shift+R`).
3. Verify both:
   - Viewer Live TV (`#/livetv`): JellyLive opens cleanly, theme matches, and streams tear down on exit.
   - Admin Live TV (`#/dashboard/livetv`): Stock Jellyfin admin screen remains untouched.

## Design Guidelines
- **Stay 100% native to Jellyfin:** Do not introduce external server dependencies, extra containers, or custom auth layers.
- **Zero plugin conflicts:** Prefix all CSS classes with `.lf-` and IDs with `#jellylive-` / `#lf-`. Avoid mutating Jellyfin's or third-party theme plugins' DOM outside `#jellylive-root`.
- **Clean stream teardown:** Any playback path must release `ActiveEncodings` and `LiveStreamId` on switch, close, or unload.

## Changelog
Every new feature, change, or fix that users notice gets one line in [CHANGELOG.md](CHANGELOG.md) under **Unreleased**, in the same pull request. Put it under **Added**, **Changed**, **Fixed**, or **Security**, and write one plain sentence about what is different for the user, without file or function names.

## Releasing (Maintainers)
1. Bump `<Version>`, `<AssemblyVersion>`, and `<FileVersion>` in `Jellyfin.Plugin.JellyLive/Jellyfin.Plugin.JellyLive.csproj` (and `version` in `build.yaml`).
2. Run `python scripts/changelog.py release X.Y.Z.W`. It gives everything under **Unreleased** this version and today's date.
3. Commit to `main` and push a tag `vX.Y.Z.W` (e.g. `git tag -a v2.6.0.2 -m "JellyLive v2.6.0.2" && git push origin v2.6.0.2`).
4. The `Release Plugin` workflow builds `jellylive_<ver>.zip`, publishes it to the GitHub Release, and updates `manifest.json` (via commit or PR). Both get the text of the version from `CHANGELOG.md`; without one, the workflow stops before it builds anything.
