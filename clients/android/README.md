<p align="center">
  <a href="../../README.md">Overview</a> &nbsp;·&nbsp;
  <a href="../../docs/PLUGIN.md">Jellyfin Plugin</a> &nbsp;·&nbsp;
  <a href="../../docs/ANDROID.md">Android App</a>
</p>

# JellyLive Android Client (`v1.0`)

Native **Kotlin + Jetpack Compose + Media3 (ExoPlayer)** APK client (`dev.jellylive.app`) with built-in **On Device** mode (M3U, Xtream Codes, Stalker Portal), plus optional **JellyLive.Server** and **Jellyfin** modes.

For full feature documentation, screenshots, architecture details, and roadmap, see **[docs/ANDROID.md](../../docs/ANDROID.md)**.

## Download & Changelog

- **Latest APK:** [GitHub Releases](https://github.com/FitimZulfiju/JellyLive/releases/latest) (`jellylive-android-v1.0.apk`)
- **Changelog:** [CHANGELOG.md](CHANGELOG.md)

## Quick Build

```bash
cd clients/android
./gradlew assembleDebug    # or .\gradlew.bat assembleDebug on Windows
```

Output APK: `app/build/outputs/apk/debug/app-debug.apk`

Install via ADB:
```bash
adb install -r app/build/outputs/apk/debug/app-debug.apk
```
- Android TV emulator: `http://10.0.2.2:8080`
- Physical phone on Wi-Fi: `http://<pc-lan-ip>:8080`

## License

[MIT](../../LICENSE)
