# JellyLive User Guide

Everything viewers need to watch **Live TV**, **Movies**, **Series**, and the **EPG Guide** inside JellyLive.

---

## Navigation & Layout

JellyLive replaces Jellyfin's default Live TV screen with a full-viewport workspace and a single top bar containing **← Home**, tab buttons (**Live TV**, **VOD**, **EPG Guide**), search, source selector, **Refresh**, **Filter**, **Classic View**, and the **Settings** gear icon.

All three playback tabs give maximum height to the video player with a uniform `0.25rem` gap underneath and slide-over drawers instead of permanently taking up space below the video:

| Tab | Toolbar Buttons | Drawer / Modal |
| --- | --- | --- |
| **Live TV** | `Stop` *(playing)* · `Guide` · `Prev` · `Next` · `Fullscreen` | **Guide** — upcoming programs (right drawer on desktop, bottom sheet on mobile) |
| **Movies** | `Stop` *(playing)* · `Details` · `Fullscreen` | **Details** — poster, rating, year, genres, cast & Overview |
| **Series** | `Stop` *(playing)* · `Details` · `Episodes · SxxExx` · `Fullscreen` | **Episodes** — Seasons + episode picker (right drawer on desktop, bottom sheet on mobile; auto-closes on selection) |

> **Tip:** Switching between **Movies** and **Series** automatically stops playback, clears the episode queue, hides `Stop`, and closes any stale Overview/drawer state.

---

## Player Selector

Open **Settings (gear icon) → Player** to pick how streams play. Your choice is saved per Jellyfin user and synced across devices.

| Option | Best For | Behavior |
| --- | --- | --- |
| **HTML5 Browser / Jellyfin Player** *(default)* | Mobile native fullscreen & Jellyfin items | Hands Jellyfin-backed items to Jellyfin's native client player (ExoPlayer on Android/TV, AVPlayer on iOS, mpv on Desktop, OSD in web). Direct IPTV sources fall back to browser `<video controls>`. |
| **JellyLive OSD (Jellyfin-style)** | Consistent experience across Live TV & VOD | Inline player bar styled like Jellyfin Web's OSD with Favorites, Bookmark, Quality, Playback Info, live time-shifting, and double-tap seek. |
| **External: VLC (`vlc://`)** | Mobile / registered desktop | Launches the stream URL via `vlc://` (keeps native `<video controls>` as inline fallback). |
| **External: mpv (`mpv://`)** | Registered desktop / mobile | Launches via `mpv://`. |
| **External: IINA (`iina://`)** | macOS with IINA | Launches via `iina://weblink?url=...`. |
| **External: Download `.m3u` / Copy URL** | Desktop zero-setup (recommended) | Downloads a single-item `.m3u` playlist (opens in VLC, mpv, PotPlayer, Kodi, etc.) and copies the stream URL to your clipboard. |
| **External: Custom URL Template** | Power users | Any URL scheme using `{url}` or `{encoded_url}` (e.g. `potplayer://{url}`). |

> **Why browsers can't run `vlc.exe` directly:** Web security blocks launching local executable paths from a browser page. On Windows desktop, VLC does not register `vlc://` by default — use **Download `.m3u` / Copy URL** for instant playback.

---

## JellyLive OSD Controls

When **JellyLive OSD (Jellyfin-style)** is selected:

- **Top seek row:** Elapsed time left · theme-accent seek bar center · remaining time (`-HH:MM:SS`) right.
- **Live TV time-shifting:** Seek bar appears whenever the stream buffer has `> 2s` seekable history. The **`LIVE`** pill turns amber (`LIVE -MM:SS`) when behind the live edge — click it to jump straight back to live.
- **VOD info:** Shows **Rating (`★`)** and **`Ends at HH:MM`** inline on desktop (and in a compact row above the seek bar on mobile).
- **Favorites (♥):** Add or remove the currently playing channel, movie, or series directly from the player bar.
- **Bookmark:** Saves your current timestamp per user (`jellylive:bookmarks:<userId>`), highlighted when saved.
- **Volume:** Horizontal inline slider on desktop (`> 768px`); vertical popup slider with live percentage readout above the speaker icon on mobile (`<= 768px`).
- **Player Settings gear menu:**
  - **Image / Aspect Ratio:** Fit, Fill (crop), Stretch (enforced inline even in mobile fullscreen).
  - **Playback Speed:** `0.5×`, `0.75×`, `1×`, `1.25×`, `1.5×`, `2×`.
  - **Quality:** Switch between HLS variants (`Auto` + heights/bitrates), or `Auto (Direct)` for single-stream playback.
  - **Playback Info:** Live-refreshing overlay showing Mode (`HLS`/`MPEG-TS`/`Direct`), Resolution, Bitrate, Buffer, Speed, Aspect, Behind Live / Time, and Bookmark.
- **Double-tap / double-click seek (everywhere):**
  - **Left 35%:** `-10s` (shows `« 10s` flash pill)
  - **Right 35%:** `+10s` (shows `10s »` flash pill)
  - **Center 30%:** Toggle fullscreen
  - Clicking the `-10s` / `+10s` buttons on desktop triggers the same flash pill.
- **Mobile toolbar (`<= 640px`):** Automatically hides redundant `-10s`, `+10s`, and `1×` row buttons and switches `Stop`, `Details`, and `Guide` to icon-only so every control fits without clipping.

---

## Per-User Settings

Click the **Settings** gear icon inside JellyLive (saved per Jellyfin user and synced server-side via `JellyLive/user-state`):

| Setting | Default | Description |
| --- | --- | --- |
| **Theme** | `Inherit (Jellyfin)` | Live-preview swatch picker: `Inherit (Jellyfin)`, `Midnight OLED`, `Slate Broadcast`, `Crimson Cinema`, `Nordic Frost`, or `Daylight`. |
| **Player** | `HTML5 Browser / Jellyfin Player` | Selects playback mode (see above). Saves immediately on change. |
| **Default Tab** | `Live TV` | Landing tab when opening JellyLive (`Live TV`, `VOD`, or `EPG Guide`). |
| **Show VOD Tab** | `true` | Show or hide the VOD browser tab. |
| **VOD Tab Libraries** | `IPTV / VOD libraries only` | Keeps native Jellyfin Movies/Shows separate unless you choose **All** or **Custom library names**. |
| **Show EPG Guide Tab** | `true` | Show or hide the horizontal TV Guide tab. |
| **EPG Guide Window** | `12 hours` | Choose `6`, `12`, or `24` hours for the timeline grid. |
| **Refresh EPG** | — | Triggers Jellyfin's `Refresh Guide` task (admins), refreshes XMLTV feeds, and reloads EPG views. |
| **Clear Recently Watched** | — | Clears saved recently watched channels. |

---

## Keyboard Shortcuts (Live TV)

| Key | Action |
| --- | --- |
| `/` | Focus search bar |
| `↑` / `↓` | Zap to previous / next channel |
| `F` | Toggle player fullscreen |
| `Esc` | Close open drawer, modal, volume popup, or player settings |

---

## Screenshots

| Live TV | VOD Movies |
| --- | --- |
| ![Live TV](../assets/screenshots/live-tv.png) | ![VOD Movies](../assets/screenshots/vod.png) |

| VOD Series | EPG Guide |
| --- | --- |
| ![VOD Series](../assets/screenshots/series.png) | ![EPG Guide](../assets/screenshots/epg-guide.png) |

### In-App Settings
![In-App Settings](../assets/screenshots/user-settings.png)
