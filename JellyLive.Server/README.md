# JellyLive Server (Standalone + Plex/Emby HDHomeRun Proxy)

Run JellyLive's core IPTV engine (`M3U`, `Xtream Codes`, `Stalker Portal`) **outside Jellyfin** as a lightweight Docker service and installable PWA - with built-in **HDHomeRun tuner emulation** for **Plex** and **Emby**, plus a standard **M3U playlist export** for VLC, Kodi, Threadfin, and Dispatcharr.

> Shares the exact same core source files as `Jellyfin.Plugin.JellyLive` via the `JellyLive.Core` shared project (`.projitems`) — single source of truth, zero duplication, single-DLL plugin packaging untouched.

## Quick Start (Docker)

From the repository root:

```bash
docker build -f JellyLive.Server/Dockerfile -t jellylive-server .
docker run -d --name jellylive-server -p 8080:8080 -v jellylive-data:/data jellylive-server
```

Optional environment variables:

```bash
-e JELLYLIVE_ADMIN_TOKEN=your-secret-token
-e JELLYLIVE_CORS_ORIGINS=https://web.example.com,http://localhost:5173
```

## Endpoints

| Endpoint | Purpose |
| --- | --- |
| `/` | Default standalone PWA web client (swappable — consumes `/api/*` only) |
| `/health` | Docker health check |
| `/api/info` | API contract version & capabilities (for web, mobile, and TV client feature detection) |
| `/discover.json` | HDHomeRun discovery JSON (Plex / Emby) |
| `/lineup_status.json` | HDHomeRun tuner status |
| `/lineup.json` | HDHomeRun channel lineup |
| `/playlist.m3u` | Filtered standard M3U playlist export (`?sourceId=<id>` optional) |
| `/api/sources` | List configured sources (credentials redacted) |
| `/api/sources/{id}/live/channels` | List filtered Live TV channels (stream URLs redacted) |
| `/api/sources/{id}/vod/items` | List filtered VOD movies (Xtream & Stalker, stream URLs redacted) |
| `/api/sources/{id}/series/items` | List filtered Series (Xtream & Stalker, stream URLs redacted) |
| `/api/sources/{id}/series/{seriesId}` | Seasons & episodes (Xtream & Stalker, stream URLs redacted) |
| `/api/stream/{sourceId}/{kind}/{itemId}` | Same-origin HMAC-signed stream proxy (auto MKV/AVI → fMP4/AAC remux, `?audio=aac&start=0`) |
| `/api/stream/{sourceId}/{kind}/{itemId}/diagnose` | Sanitized playback diagnostics JSON (no URLs or credentials) |
| `/api/stream/{sourceId}/{kind}/{itemId}/duration` | Cached `ffmpeg` media duration in seconds for steady VOD/Series seek bars |

## Architecture: One Backend, Many Frontends

`JellyLive.Server` exposes a pure HTTP/JSON + stream contract with CORS enabled (`JELLYLIVE_CORS_ORIGINS`, defaults to `*`). Device-specific frontends (desktop web, mobile PWA, Android TV, LG webOS TV) can all run independently against the same backend URL without duplicating IPTV parsing, filtering, remuxing, or proxy logic.

## Using with Plex (Live TV & DVR)

1. Open **Plex Settings → Live TV & DVR → Set Up Plex DVR**.
2. Click **"Don't see your HDHomeRun device? Enter its network address manually"**.
3. Enter `http://<jellylive-server-ip>:8080`.
4. Add your XMLTV EPG URL when prompted, scan channels, and map them.
