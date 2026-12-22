# JellyLive Server (Standalone + Plex/Emby HDHomeRun Proxy)

Run JellyLive's core IPTV engine (`M3U`, `Xtream Codes`, `Stalker Portal`) **outside Jellyfin** as a lightweight Docker service and installable PWA - with built-in **HDHomeRun tuner emulation** for **Plex** and **Emby**, plus a standard **M3U playlist export** for VLC, Kodi, Threadfin, and Dispatcharr.

> Uses the exact same core source files as `Jellyfin.Plugin.JellyLive` via MSBuild source links (single source of truth, zero duplication, plugin packaging untouched).

## Quick Start (Docker)

From the repository root:

```bash
docker build -f JellyLive.Server/Dockerfile -t jellylive-server .
docker run -d --name jellylive-server -p 8080:8080 -v jellylive-data:/data jellylive-server
```

Optional admin token for mutating endpoints (`POST /api/sources`, `POST /api/sources/test`, `DELETE /api/sources/{id}`):

```bash
-e JELLYLIVE_ADMIN_TOKEN=your-secret-token
```

## Endpoints

| Endpoint | Purpose |
| --- | --- |
| `/` | Standalone PWA web UI (add/test sources, browse channels, copy tuner URLs) |
| `/health` | Docker health check |
| `/discover.json` | HDHomeRun discovery JSON (Plex / Emby) |
| `/lineup_status.json` | HDHomeRun tuner status |
| `/lineup.json` | HDHomeRun channel lineup |
| `/playlist.m3u` | Filtered standard M3U playlist export (`?sourceId=<id>` optional) |
| `/api/sources` | List configured sources (credentials redacted) |
| `/api/sources/{id}/live/channels` | List filtered Live TV channels (stream URLs redacted) |
| `/api/stream/{sourceId}/{kind}/{itemId}` | Same-origin HMAC-signed stream proxy (supports `?audio=aac&start=0`) |

## Using with Plex (Live TV & DVR)

1. Open **Plex Settings → Live TV & DVR → Set Up Plex DVR**.
2. Click **"Don't see your HDHomeRun device? Enter its network address manually"**.
3. Enter `http://<jellylive-server-ip>:8080`.
4. Add your XMLTV EPG URL when prompted, scan channels, and map them.
