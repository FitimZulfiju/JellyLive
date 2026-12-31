<p align="center">
  <a href="../README.md">Overview</a> &nbsp;·&nbsp;
  <a href="PLUGIN.md">Jellyfin Plugin</a> &nbsp;·&nbsp;
  <strong>User Guide</strong> &nbsp;·&nbsp;
  <a href="ADMIN_GUIDE.md">Admin Guide</a> &nbsp;·&nbsp;
  <a href="DEVELOPMENT.md">Development</a>
</p>

# JellyLive User Guide

Everything viewers need to watch **Live TV**, **Movies**, **Series**, and the **EPG Guide** inside the **JellyLive** Jellyfin plugin.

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
| **JellyLive OSD (Jellyfin-style)** *(default)* | Consistent experience across Live TV & VOD | Inline player bar styled like Jellyfin Web's OSD with Favorites, Bookmark, Quality, Playback Info, live time-shifting, and double-tap seek. |
| **HTML5 Browser / Jellyfin Player** | Native Jellyfin items & minimal browser controls | Hands Jellyfin-backed items to Jellyfin's native client player when available (otherwise opens the item's details page). Direct IPTV sources play inline via `<video controls>`. |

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
  - **Playback Speed** *(VOD only)*: `0.5×`, `0.75×`, `1×`, `1.25×`, `1.5×`, `2×`. Hidden on Live TV.
  - **Quality:** Switch between HLS variants (`Auto` + heights/bitrates), or `Auto (Direct)` for single-stream playback.
  - **Playback Info:** Live-refreshing overlay showing Mode (`HLS`/`MPEG-TS`/`Direct`), Resolution, Bitrate, Buffer, Speed, Aspect, Behind Live / Time, and Bookmark.
- **Double-tap / double-click seek (everywhere):**
  - **Left 35%:** `-10s` (shows `« 10s` flash pill)
  - **Right 35%:** `+10s` (shows `10s »` flash pill)
  - **Center 30%:** Toggle fullscreen
  - Clicking the `-10s` / `+10s` buttons on desktop triggers the same flash pill.
- **Mobile toolbar (`<= 640px`):** Automatically hides redundant `-10s`, `+10s`, and `1×` row buttons and switches `Stop`, `Details`, and `Guide` to icon-only so every control fits without clipping.

---

## Watched Movies & Series

- A movie or episode is marked as watched once you have played 90% of it.
- Use the **✓** button on a movie, series, or episode to mark it yourself. Click it again to remove the mark.
- **Season watched** in the episode list marks the whole season. The **✓** on a series marks all of its episodes.
- A series card shows how many episodes you have watched.
- Marks are saved per Jellyfin user and are the same on all your devices. For items from your Jellyfin library, Jellyfin's own watched mark is used.

## When a Stream Doesn't Play

JellyLive checks the stream and shows the reason with a **Retry** button:

| Message is about | What to try |
| --- | --- |
| Access refused | All allowed connections may be in use, or the subscription has expired. Close other players and retry. |
| Not found | The provider no longer offers this item. Refresh the source. |
| No data | The provider answers but sends no picture or sound. Try again later or use another channel. |
| Unsupported format | The browser can't decode this stream. Try another browser. |

---

## Per-User Settings

Click the **Settings** gear icon inside JellyLive (saved per Jellyfin user and synced server-side via `JellyLive/user-state`):

| Setting | Default | Description |
| --- | --- | --- |
| **Theme** | `Inherit (Jellyfin)` | Live-preview swatch picker: `Inherit (Jellyfin)`, `Midnight OLED`, `Slate Broadcast`, `Crimson Cinema`, `Nordic Frost`, or `Daylight`. |
| **Player** | `JellyLive OSD (Jellyfin-style)` | Selects playback mode (see above). Saves immediately on change. |
| **Default Tab** | `Live TV` | Landing tab when opening JellyLive (`Live TV`, `VOD`, or `EPG`). |
| **Show VOD Tab** | `true` | Show or hide the VOD browser tab. |
| **VOD Tab Libraries** | `IPTV / VOD libraries only` | Keeps native Jellyfin libraries separate unless you choose **All Jellyfin libraries (Movies, TV, Music, etc.)** or **Custom library names**. |
| **Show EPG Guide Tab** | `true` | Show or hide the horizontal TV Guide tab (label & description share one row, decoupled from the EPG settings row below). |
| **EPG Guide Window / EPG Data** | `12 hours` | Split 50/50 row: timeline window (`6`, `12`, or `24` hours) and **Refresh EPG** (reloads EPG listings). |
| **About** | — | Clickable footer version pill (`vX.Y.Z · About`) opening the **About JellyLive** popup with GitHub, Releases, Issues & MIT license links. |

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
