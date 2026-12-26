# JellyLive Server (Standalone + Multi-User Auth + Plex/Emby HDHomeRun Proxy)

Run JellyLive's core IPTV engine (`M3U`, `Xtream Codes`, `Stalker Portal`) **outside Jellyfin** as a lightweight Docker service with **SQLite-backed multi-user authentication & RBAC**, synced per-user state, built-in **HDHomeRun tuner emulation** for **Plex** and **Emby**, and standard **M3U playlist export** for VLC, Kodi, Threadfin, and Dispatcharr.

> Shares the exact same core source files as `Jellyfin.Plugin.JellyLive` via the `JellyLive.Core` shared project (`.projitems`) — single source of truth, zero duplication, single-DLL plugin packaging untouched.

## Quick Start (Docker Compose)

```bash
cd JellyLive.Server
cp .env.example .env
# edit .env and set JELLYLIVE_ADMIN_USER + JELLYLIVE_ADMIN_PASSWORD
docker compose up -d --build
```

Or build directly from the repository root:

```bash
docker build -f JellyLive.Server/Dockerfile -t jellylive-server .
docker run -d --name jellylive-server -p 8080:8080 -v jellylive-data:/data \
  -e JELLYLIVE_ADMIN_USER=admin \
  -e JELLYLIVE_ADMIN_PASSWORD=your-strong-password \
  jellylive-server
```

## Environment Variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `JELLYLIVE_DATA_DIR` | `/data` | Directory holding `config.json` (sources) and `jellylive.db` (SQLite users/sessions/RBAC/state) |
| `JELLYLIVE_PORT` | `8080` | Host port used by `docker-compose.yml` |
| `JELLYLIVE_CORS_ORIGINS` | `*` | Comma-separated allowed CORS origins |
| `JELLYLIVE_ADMIN_USER` | *(empty)* | Optional first-boot admin username (only used when no users exist in SQLite) |
| `JELLYLIVE_ADMIN_PASSWORD` | *(empty)* | Optional first-boot admin password (min 8 chars recommended) |
| `JELLYLIVE_ADMIN_TOKEN` | *(empty)* | Optional static admin API token for scripts/automation |

## Roles & Storage

- **Storage:** SQLite (`jellylive.db` in WAL mode) for users, PBKDF2-SHA256 password hashes, SHA-256-hashed revocable session tokens, per-user source access/filters, and synced favorites/recents/UI preferences. `config.json` stores IPTV sources and server settings.
- **Roles:**
  - `admin` — Full control (users, sources, filters, PIN, per-user assignments, streaming).
  - `manager` — Manage source filters & view/stream all enabled sources (cannot manage users or delete sources).
  - `viewer` — View/stream assigned sources (or all enabled sources if no explicit restriction rows exist).
  - `kid` — Same scoped access as `viewer`, strictly read-only.
- **Auth tokens:** Send via `Authorization: Bearer <token>`, `X-JellyLive-Token: <token>`, or `?token=<token>` (for video players).
- **First-run behavior:** If neither `JELLYLIVE_ADMIN_TOKEN` nor any SQLite user exists yet, call `POST /api/auth/setup` once to create the initial `admin`. As soon as the first user exists, authentication is enforced automatically on protected endpoints.

## Key Endpoints

| Endpoint | Auth | Purpose |
| --- | --- | --- |
| `/health` | Public | Docker health check |
| `/api/info` | Public | API contract version & capabilities (`auth`, `multiUser`, `roles`) |
| `/api/auth/status` | Public | Check whether server is initialized and auth is required |
| `/api/auth/setup` | One-time | Create the first `admin` user (returns `409` once initialized) |
| `/api/auth/login` | Public | Sign in and receive a 30-day session token |
| `/api/auth/logout` | User | Revoke the current session token |
| `/api/auth/me` | User | Current user profile, role, and assigned source access |
| `/api/auth/password` | User | Change own password |
| `/api/users` | Admin | List / create users (`GET` / `POST`) |
| `/api/users/{id}` | Admin | Update role, active flag, reset password (`PUT`) / delete (`DELETE`) |
| `/api/users/{id}/sources` | Admin | Get / replace assigned sources and per-user category/item filters |
| `/api/user/state` | User | Get / save synced favorites, recents, and UI preferences |
| `/api/sources` | User | List allowed sources (credentials redacted) |
| `/api/sources/{id}/live/channels` | User | List filtered Live TV channels |
| `/api/sources/{id}/vod/items` | User | List filtered VOD movies |
| `/api/sources/{id}/series/items` | User | List filtered Series |
| `/api/stream/{sourceId}/{kind}/{itemId}` | User | Same-origin stream proxy (auto remux & `?audio=aac`) |
| `/discover.json`, `/lineup.json`, `/playlist.m3u` | Public | HDHomeRun emulation (Plex/Emby) & M3U export |
