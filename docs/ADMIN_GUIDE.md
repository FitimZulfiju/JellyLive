<p align="center">
  <a href="../README.md">Overview</a> &nbsp;·&nbsp;
  <a href="PLUGIN.md">Jellyfin Plugin</a> &nbsp;·&nbsp;
  <a href="USER_GUIDE.md">User Guide</a> &nbsp;·&nbsp;
  <strong>Admin Guide</strong> &nbsp;·&nbsp;
  <a href="DEVELOPMENT.md">Development</a>
</p>

# JellyLive Admin Guide

Server-wide configuration, direct IPTV sources, EPG setup, per-user Views, TMDB metadata, and troubleshooting for Jellyfin administrators.

Open **Dashboard → Plugins → JellyLive** to access all three admin tabs.

> **Credential Storage:** Direct source credentials (Xtream username/password, Stalker MAC/device IDs/portal login) and the optional TMDB API key are stored in plain text inside `<jellyfin-config>/plugins/configurations/Jellyfin.Plugin.JellyLive.xml`. Only Jellyfin server admins and users with filesystem access can view them; non-admins only see redacted source names/types and same-origin proxy streams.

---

## 1. Direct IPTV Sources

Supported source types: **M3U**, **Xtream Codes**, and **Stalker Portal (MAC)**.

- **Auto-detect (Recommended):** Paste a plain M3U URL, an Xtream `get.php` / `player_api.php` URL, or a multi-line Stalker `Portal + MAC Addr` block — JellyLive detects the type, fills credentials, and suggests a source name automatically.
- **Edit & Remove:** Edit any source (the saved password is filled in but hidden; clearing the field keeps the saved one) or remove it with automatic cleanup of user references.
- **Show or Hide Passwords:** Use the eye button next to a password or the TMDB API key. Only Jellyfin admins can load saved passwords.
- **Test Connection:** Runs a live probe with safe diagnostics (no MAC, password, or token exposed).
- **Per-Source Filtering:** Click **Filter** (`85vw × 85vh` split modal) to enable/disable categories and individual Live TV, VOD, Series, and Radio & Music items. What you disable under Live TV also disappears from Radio & Music; the **Radio & Music** tab only hides things there. **Reset all** enables everything again in all tabs; press **Save Filters** afterwards.
- **Live Sync Progress:** Adding or removing a source displays sync progress with a **Stop sync** button.

### Per-User Source Views

Click **Duplicate View** on a source (or **Duplicate** on an existing view) to create lightweight profiles sharing one base sync and credentials:

- Assign specific Jellyfin users (`Select All` / `Clear`).
- Filter categories and individual channels per view.
- Enforced server-side across API routes and the stream proxy (excluded items return `404` even with a copied URL).
- **Inherit Jellyfin native Live TV access for unassigned users** *(default: **Off**)*: When **Off**, non-admins only see explicitly assigned Views once any View exists. When **On**, unassigned non-admins with **Allow Live TV access** also see base plugin sources.

> **Native Jellyfin Rules:** Jellyfin's **Library access** and **Parental Control** govern native Jellyfin Movie/TV libraries shown in the VOD tab. For direct IPTV providers (M3U / Xtream / Stalker), use **Source Views** for exact category/channel control.

### Admin Filter and Personal Filter

There are two filters. **The admin filter always wins:** users can hide more for themselves, but they can't bring back what you have hidden.

| | Admin filter | Personal filter |
| --- | --- | --- |
| **Where** | **Filter** on a source or a Source View in the plugin settings | **Filter** button in JellyLive, for direct sources |
| **Applies to** | On a source: everyone, including admins. On a view: the users assigned to it | Only the user who set it |
| **Hidden items** | Missing from the user's own filter list and blocked, even with a copied link | Missing from the lists, but a copied link still works |
| **PIN** | Not needed, only admins can change it | Optional, protects that user's filter from changes |

- To block something for good, for example for children, use the admin filter or a Source View. The personal filter is only for a tidier list, even with a PIN.
- Source Views don't limit admins. Test a view with a normal user account.

### Stalker Portal Additional Settings

Expand **Additional Portal Settings** for portals that require device emulation:

- Serial number generator & StbEmu SHA-256 device ID generator
- `device_id` / `device_id2`, `signature` / `signature2`
- Optional portal username/password
- Timezone, language, and custom User-Agent

---

## 2. EPG Setup (Automatic & Manual)

EPG works automatically by default, with manual XMLTV feeds as an optional override or supplement:

- **Xtream Codes:** Pulls short EPG directly from the provider API when **Auto EPG** is enabled.
- **M3U Playlists:** Automatically parses `#EXTM3U x-tvg-url="..."` and `url-tvg="..."` headers (including comma-separated multi-feed URLs and `.xml.gz` gzip files), caches them per URL set, and matches channels by `tvg-id` then channel name.
- **Manual EPG URL (optional):** Set a custom XMLTV URL on any source, or configure global **Fallback XMLTV EPG URLs** under **General & Native Live TV** (includes 1-click [EPGShare01](https://epgshare01.online/epgshare01/) country presets: UK, US, DK, DE, AL, FR, ES, IT).

---

## 3. General & Native Live TV Settings

| Setting | Default | Description |
| --- | --- | --- |
| **Enable JellyLive UI** | `true` | Toggle JellyLive injection live without restarting Jellyfin. |
| **Open JellyLive by default on Live TV** | `true` | Opens JellyLive automatically on `#/livetv` (users can click **Classic View** anytime). |
| **Pinned Categories** | *(empty)* | Comma-separated prefixes (e.g. `Sports, Cinema, UK/US`) pinned to the top. |
| **M3U Category Cache (minutes)** | `30` | Cache lifetime for parsed M3U `group-title` categories. |
| **Fallback XMLTV EPG URLs** | *(empty)* | Optional `.xml` / `.xml.gz` feeds used when native/provider EPG has no real programs. |
| **Fallback EPG Cache (minutes)** | `120` | Cache lifetime for parsed XMLTV feeds. |

Built-in action bar: **Refresh M3U Categories**, **Refresh Fallback EPG**, **Refresh Jellyfin Live TV**, and **Scan Jellyfin Libraries**.

---

## 4. Metadata (TMDB)

Dedicated **Metadata (TMDB)** tab for enriching direct VOD/Series titles:

- Optional TMDB v3 API key with **Test API Key** and **Detect Existing Key** (scans other installed Jellyfin plugin configs).
- With a key, the **Details** popup also shows cast photos, trailer, tagline, age rating, studio, and more. Details from the provider are kept; TMDB fills in what is missing.
- The popup about a live program (`ⓘ`) uses the key as well: when a user opens it, the server sends the name of the program to TMDB and shows picture, cast, and rating if exactly one title fits. Without a key, nothing is sent to TMDB.
- Region selector and **Clear Metadata Cache** with live entry count.
- Universal title normalizer strips prefixes, tags, scene dots/underscores, trailing years, and `S01E02` markers for multi-pass fallback matching.

---

## 5. Migrating from Native Jellyfin Live TV

1. Open **Dashboard → Plugins → JellyLive → Direct IPTV Sources** and click **Import from Native Live TV**.
2. Select your M3U tuner(s) — Xtream `get.php` URLs can convert to native Xtream sources for VOD & Series, and matching XMLTV URLs attach automatically — then click **Import Selected**.
3. Open JellyLive, switch to the imported source, and verify channels, playback, and EPG.
4. *(Optional)* Delete the old native tuner/listing provider under **Dashboard → Live TV** to avoid duplicate channels.

Keep **Enable JellyLive UI** and **Open JellyLive by default on Live TV** turned **ON**.

---

## 6. Stalker Portal Troubleshooting

Click **Test Connection** on any Stalker source to get a safe diagnostic line (`endpoint=..., status=...`, never containing MAC, password, or token):

- **HTTP `401` / `403`:** Confirm the MAC address is registered. Some portals block default User-Agents or lock onto a specific Device ID/Serial Number — configure them under **Additional Portal Settings**.
- **HTTP `404`:** Try ending the portal URL with `/c/`, `/portal.php`, or `/server/load.php`.
- **Non-JSON / HTML response:** Likely a web login page or Cloudflare/WAF block instead of a Stalker API endpoint.
- **`status=no-token`:** Portal responded but refused a session token — check MAC registration, Device ID 1/2, Serial Number, or optional portal login.
- **Timeout / network error:** Verify DNS, `http://` vs `https://`, and port connectivity from inside the Jellyfin host/container.
- **Reporting issues:** Share only the `(Diagnostic: endpoint=..., status=...)` line — never post credentials or full URLs containing them.

---

## Screenshots

### Direct IPTV Sources
![Admin Direct IPTV Sources](../assets/screenshots/settings-sources.webp)

### General & Native Live TV
![Admin General Settings](../assets/screenshots/settings.webp)
