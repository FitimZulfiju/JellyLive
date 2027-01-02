# Changelog

What is new in JellyLive, newest version first. The text of each version also appears on its GitHub release and in Jellyfin's plugin list.

## Unreleased

## v2.12.1.1 (2027-01-02)

### Fixed

- The libraries at the top of the VOD tab no longer show scrollbars or cut-off names when there is little room, as on a TV: first the numbers are hidden, then one button opens a list with all libraries.

## v2.12.1.0 (2027-01-02)

### Changed

- In the details of programs, movies, and series, the line about TMDB is at the right, below a short line.
- The details of a live program show channel logo, title, and facts in one row, and use a second row only when the space is too small.
- The whole line under the live player opens the details of the program, so the button for it is gone.

### Fixed

- Jumping back and forth in movies and episodes works again, also in MKV and AVI files and with the player of an iPhone.
- The menu of the EPG button has the colors of the chosen theme.
- Symbols in the names of channels, categories, and titles are no longer shown as a box on TVs whose font lacks them.
- The details of a live program are also found on TMDB when its title contains the episode, like "Series S3E25 - Episode".

## v2.12.0.1 (2027-01-02)

### Added

- **Website** button in the About window. It opens the new JellyLive website with pictures, install steps, and answers to common questions.

## v2.12.0.0 (2027-01-02)

### Added

- Radio & Music of TV sources: the radio stations and music channels of a provider have their own list next to Movies and Series, with favorites, recents, and a filter, and play in the audio player.
- Station info: the audio player shows song, station name, genre, format, bitrate, and sample rate also for radio stations of TV sources, as far as the station sends them.
- The audio player shows the current and the next program if the provider has a guide for the station.
- The list shows format, bitrate, and genre of stations you have already played.
- **Reset all** in the filter popup of the admin page.
- **Try again** button when a list could not be loaded.

### Changed

- The volume starts at 10 % each time JellyLive is opened.
- Station info is read from the stream that is playing, so a station needs only one connection to the provider.
- Switching to another source clears the search and the filters of the sort menu, so they don't hide the new lists. The sort order stays.

### Fixed

- After switching the source, lists no longer stay empty or keep the channels, movies, and series of the old source until something is played.
- Movies and series no longer wait for a slow channel list.
- **With EPG only** no longer hides all channels of sources added in JellyLive.

## v2.11.0.0 (2027-01-01)

### Added

- Episode titles in the channel list, under the player, and in the guides ([#48](https://github.com/FitimZulfiju/JellyLive/issues/48)).
- Info button for the program that is on now: channel logo, episode, time left, full description, and the next three programs, plus picture, cast, and rating from TMDB if a key is set and the match is clear.
- Two themes that switch between light and dark on their own, by time of day or by the setting of the device.

### Fixed

- The Live TV list no longer jumps to the top after a channel is chosen.
- Descriptions of programs from the Jellyfin guide are shown.
- Channels named after their series keep their guide.
- Line breaks in descriptions are kept.
- Radio titles with an apostrophe are shown in full.

## v2.10.0.0 (2027-01-01)

### Added

- Channels with Dolby sound (AC-3, E-AC-3) or a picture the browser can't decode are converted by the server on their own.
- Details popup for movies, series, and episodes with plot, cast, trailer, rating, and quality, filled in from TMDB if a key is set.
- Title facts and the current and next program under the player.

### Changed

- Movies, Series, Favorites, and Recent each keep their own layout. Movies and Series start with posters.
- The **Guide** button only shows when a channel has a guide.
- The category search on phones is at the bottom.

### Fixed

- The message for channels the browser can't play names the real reason.
- The watched button of a season showed the opposite.
- Watched marks are easier to see.

## v2.9.0.0 (2026-12-31)

### Added

- Watched marks for movies, episodes, seasons, and series, at 90 % or by hand, per user.
- Show/hide button on password, PIN, and TMDB key fields.
- A clear reason with **Retry** when something can't be played.

### Changed

- Updated packages, hls.js, and mpegts.js.

### Fixed

- Endless "Tuning" and black screens.
- Playback no longer freezes after some minutes.
- Guide and categories no longer stay empty after a failed download.
- A login pasted as one line of text is detected again.
- Favorites and recents are no longer overwritten by another device or by saving settings.

### Security

- One set of access rules for listing and opening sources, streams, guides, and episodes, so users only reach what is shared with them.
- Provider logins no longer appear in series details.
- Filter PIN data stays on the server, and the PIN locks after repeated wrong tries.
- Provider web pages are never shown as pages of your Jellyfin site.

## v2.8.0.2 (2026-12-31)

### Added

- Search in the guide and a searchable category list on phones.

### Changed

- Clearing a search also closes it, and the filter popup is tidier.

### Fixed

- Saving one part of the favorites, recents, or settings of a user no longer drops the others.
- Programs no longer show twice in the guide.

## v2.8.0.1 (2026-12-30)

### Changed

- Tidier top and bottom bars on phones.
- Favorites and recents from other devices arrive every 15 seconds while JellyLive is open.

## v2.8.0.0 (2026-12-30)

### Added

- Radio Browser and Audius as sources, with auto-detect and their own tab.
- Audio player with visualizer, cover, and colors of the theme.
- Live info of radio stations: song, station name, genre, bitrate, and codec.

### Changed

- Live TV and VOD load step by step, with the first category right away.

## v2.7.0.0 (2026-12-30)

### Added

- Jellyfin's Live TV entry appears on its own, without a native tuner.
- One screen for Favorites and Recent, with remove, **Clear group**, and **Clear all**.
- All types of Jellyfin libraries in VOD, not only movies and series.
- List, Grid, and Compact layouts in Live TV, VOD, Favorites, and Recent.

### Changed

- Source cards of the admin page fit on phones.
- Favorites and recents are loaded again when you return to the browser tab.

### Fixed

- Going from the guide to Live TV scrolls to the right channel.
- Deleting a source also deletes its favorites and recents.

## v2.6.0.11 (2026-12-29)

### Fixed

- Favorites and recents on the server win over old ones in the browser, and are loaded again when you return to the browser tab.

## v2.6.0.10 (2026-12-29)

### Changed

- The plugin list keeps the five newest versions.

## v2.6.0.9 (2026-12-29)

### Added

- The episodes of a series open on their own, on desktop and phone.
- Arrow to expand long episode descriptions.

### Changed

- Round **Play** button for episodes.

## v2.6.0.8 (2026-12-29)

### Changed

- Large script files split by topic. Nothing changes for users.

## v2.6.0.7 (2026-12-29)

### Added

- **Stop** button while guide data is loading.

### Changed

- The guide shows only channels with guide data by default, has no limit of 240 channels anymore, and keeps loading in steps of 60.

## v2.6.0.6 (2026-12-28)

### Added

- Favorites of Live TV are kept in sync between devices.

### Changed

- Clearer guide with lines between channels, a header that stays visible, and a dot for the current time.

## v2.6.0.5 (2026-12-26)

### Changed

- This repository now holds only the Jellyfin plugin. The standalone server and the Android app moved to their own project.

## v2.6.0.4 (2026-12-26)

### Changed

- The update check also finds new versions when the plugin is missing from Jellyfin's catalog.

### Fixed

- Live TV and VOD play on iPhone and iPad, also MPEG-TS channels and MKV files ([#29](https://github.com/FitimZulfiju/JellyLive/issues/29)).

## v2.6.0.3 (2026-12-25)

### Added

- Space for play and pause, F for fullscreen, and a click to show the controls.
- Live TV reconnects up to five times when a stream stops.
- Check for updates, install, and restart Jellyfin from the **About** popup, for administrators.

### Changed

- Simpler rows in the episode list.

### Fixed

- Player controls show and hide correctly in fullscreen with **Fit**.

## v2.6.0.2 (2026-12-25)

### Changed

- Screenshots of the Android app and the same navigation on all documentation pages.

## v2.6.0.1 (2026-12-25)

### Changed

- The repository is now called JellyLive. Existing installations keep working.

## v2.6.0.0 (2026-12-25)

### Added

- Favorites and Recent in groups for Live TV, Movies, and Series.
- Search in the header, and dots that show when search, filter, or sort is active.
- Buttons for the seasons, and descriptions of episodes that can be expanded.

### Changed

- Player controls in one row with icons only.
- Lists of Stalker portals load faster.
- New look of the About, Filter, and PIN popups.

## v2.5.2.0 (2026-12-24)

### Added

- Seasons and episodes of Stalker portals.
- MKV and AVI files are converted by the server so that the browser can play them.

### Fixed

- Movies and series show the right length and time.
- Fewer requests at the same time, so providers that allow one connection no longer refuse playback.

## v2.5.1.0 (2026-12-24)

### Fixed

- Live TV of Stalker portals plays reliably.
- MPEG-TS streams start right away instead of hanging on "Tuning".
- When the provider refuses a stream, the reason is shown and JellyLive stops trying.

### Security

- Addresses with Xtream logins are no longer written to the log.

## v2.5.0.0 (2026-12-24)

### Added

- Error card with **Retry**, a copy button, and technical details when a stream can't be played.
- Favorites and recents of movies and series are kept in sync between devices.
- Category popups, search, and menus for sort and filter on phones.

### Changed

- The player scripts come with the plugin instead of from another website.
- JellyLive's own player controls are the default. Players outside the browser were removed.

### Fixed

- Live TV no longer freezes after 10 seconds ([#22](https://github.com/FitimZulfiju/JellyLive/issues/22)).

## v2.4.0.0 (2026-12-23)

### Added

- Choice of the player in the settings.
- New player controls: favorite, quality, playback info, rewind in Live TV, and double tap to skip.
- Guide and episodes open next to the player, on phones from the bottom.
- The guide address inside an M3U list is used on its own.
- Theme and settings are kept in sync between devices.

## v2.3.2.0 (2026-12-23)

### Fixed

- Fullscreen in landscape is no longer cut off on phones.

## v2.3.1.0 (2026-12-22)

### Added

- Player settings with Fit, Fill, and Stretch, and a speed from 0.5x to 2x.

### Fixed

- Fullscreen on phones no longer crops the picture ([#17](https://github.com/FitimZulfiju/JellyLive/issues/17)).
- Picture-in-picture works in Safari.

## v2.3.0.0 (2026-12-22)

### Added

- Users can hide categories, channels, movies, and series for themselves, protected by an optional PIN ([#15](https://github.com/FitimZulfiju/JellyLive/issues/15)).
- Ratings and release years on movies and series.

## v2.2.0.0 (2026-12-21)

### Added

- Views of a source per user, which share its login and its lists ([#13](https://github.com/FitimZulfiju/JellyLive/issues/13)).
- Filter popup for administrators with a switch for every category, channel, and title.
- Choice of the Jellyfin libraries that show in VOD.

## v2.1.0.4 (2026-12-21)

### Added

- Guide for moving from Jellyfin's own Live TV to JellyLive.

### Fixed

- The entries in the menu and on the home page disappear when JellyLive is turned off.

## v2.1.0.3 (2026-12-21)

### Fixed

- Top bar, VOD tab, and guide fit on narrow phones.

## v2.1.0.2 (2026-12-21)

### Fixed

- The number of titles in the VOD tab on phones is readable.

## v2.1.0.1 (2026-12-21)

### Fixed

- Xtream sources load also from providers that send compressed lists.

## v2.1.0.0 (2026-12-21)

### Added

- New layout for phones with a bottom bar and controls made for touch.
- List, Grid, and Compact layouts for Live TV and VOD.
- Favorites for channels of your own sources.
- Import of the sources from Jellyfin's own Live TV.

## v2.0.0.5 (2026-12-21)

### Fixed

- The JellyLive card on the home page no longer stays above **My Media**.

## v2.0.0.4 (2026-12-21)

### Changed

- The channel number is above the logo, which leaves more room for the name.
- More sound formats that browsers can't play are recognized.

### Fixed

- The seek bar no longer jumps in movies whose sound is converted.

## v2.0.0.3 (2026-12-21)

### Added

- Dolby, DTS, and TrueHD sound of movies and series is converted so that the browser can play it.

### Fixed

- Popups are no longer cut off on phones.

## v2.0.0.2 (2026-12-21)

### Fixed

- Xtream, Stalker, and M3U sources load also when the provider sends its lists in an unusual form, and errors are readable.

## v2.0.0.1 (2026-12-20)

### Added

- Clear messages when testing a Stalker portal.

### Security

- Stream addresses with logins are only sent to administrators.

## v2.0.0.0 (2026-12-20)

### Added

- Sources of your own: M3U lists, Xtream Codes, and Stalker portals, with Live TV, movies, and series, without a native tuner in Jellyfin.

## v1.0.1.0 (2026-12-19)

### Added

- Remove single channels from Recently Watched, or clear all.

### Changed

- **Show all** and **Load all** stay active, and the list keeps its place, when a channel is chosen.

### Fixed

- Program descriptions from XMLTV guides are shown.

## v1.0.0.0 (2026-12-19)

### Added

- Settings per user, with six themes and the theme of Jellyfin.
- Guide for 6, 12, or 24 hours, with a refresh button and areas you can resize.
- A second guide source for channels without programs.
- **Show all** and **Load all** for long lists.

## v0.5.0.0 (2026-12-09)

### Added

- Search popup for phones.

### Changed

- Smaller top bar on phones, and long channel lists load in steps of 150.

### Fixed

- The browser loads the new files after an update.

## v0.4.9.0 (2026-12-09)

### Added

- **Stop** button, and a message when a stream doesn't start within 18 seconds.
- One fast **Refresh all**.

### Fixed

- The login page of Jellyfin works again with the plugin installed.
- Search works on phones.

## v0.4.7.0 (2026-12-07)

### Changed

- The plugin was renamed from LiveFin to JellyLive.

### Fixed

- Fullscreen works on TVs.

## v0.4.6.0 (2026-12-07)

### Added

- First release: Live TV and guide for Jellyfin, with movies and series of your libraries, and an optional XMLTV guide.
