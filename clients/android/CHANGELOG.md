# JellyLive Android — Changelog

All notable releases of the **JellyLive Android App** (`dev.jellylive.app`).

## v1.2 (2026-12-25)

- fix(ios): remux MPEG-TS Live TV & MKV VOD to HLS + improve update checker (v2.6.0.4) (e4277ea)

## v1.1 (2026-12-25)

- feat(android): v1.0 — On Device mode, Edit/Delete sources, diagnostics, update checker & media controls (3c5db91)

## v1.0 (2026-12-25)

- Added built-in **On Device** mode (`ServerMode.LOCAL`): native Kotlin M3U, Xtream Codes, Stalker Portal, Auto-Detect, and short EPG clients — works completely standalone with no external server required.
- Kept **JellyLive.Server** and **Jellyfin Server** modes alongside **On Device**; removed hardcoded `192.168.1.4` URL prefills in `ConnectScreen`.
- Added `FlowRow` wrapping for the 3 server mode chips on narrow phone screens.
- Added **Saved Sources** list with **Edit** and **Delete** directly inside **+ Add Source**.
- Added real **on-device stream diagnostics** (`Range: bytes=0-2047`, HTTP status, format sniffing for `hls`/`mpegts`/`mp4`/`mkv`/`html`/`empty`, and unsupported codec detection).
- Added **in-app GitHub Release update checker** (`UpdateChecker.kt`): automatic check on startup + manual **Check for Updates** button in **Settings → About JellyLive**.
- Added Spotify-style **MediaSession / Media Notification** controls (Play / Pause / Prev / Next / Stop in notification shade, lock screen, and top island).
- Polished **logo status ring + status dot** (pulsing red Live TV, pulsing green VOD) and matching **solid borders** around channel logos and VOD posters.
- Fixed `NetworkOnMainThreadException` on Stalker `create_link`, added `get_profile`, `Referer`, `Accept: */*`, `&mac=`, `auto http://...` fallback, 15s link cache, `CachedEpisodeCmd` series episodes, and per-source ExoPlayer headers.
- Fixed `OutOfMemoryError` on large Xtream catalogs (`remember`ed live queue + `android:largeHeap="true"`).
- Fixed clean source switching (stops player, resets filters/search/EPG/series state) and synchronous persistence (`commit()`) for theme and server mode.
- Initial native Kotlin + Jetpack Compose + Media3 (ExoPlayer) client for phones and Android TV.
