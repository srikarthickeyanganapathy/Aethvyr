<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/brand/icon.svg">
  <img src="assets/brand/icon-light.svg" width="96" height="96" alt="">
</picture>

# Aethvyr

**An open-source browser player for Chrome and Firefox.**

Play supported streams and local files, tune the picture and sound, and pick up where you left off.

[![Download Aethvyr](https://img.shields.io/badge/Download-GitHub%20Releases-4356bf?style=for-the-badge)](https://github.com/srikarthickeyanganapathy/Aethvyr/releases)

[Installation](#install) · [First playback](#usage) · [Features](#features) · [Build from source](#build-from-source) · [Documentation](#documentation) · [Privacy](PRIVACY.md)

</div>

---

[![Aethvyr Studio open over an animated scene from Hero](website/assets/controls-poster.jpg)](website/assets/controls-demo.mp4)

[Watch the Studio walkthrough](website/assets/controls-demo.mp4)

## A closer look

**Picture comparison.** The same frame from *Hero* shows how Aethvyr’s enhancement changes the outlines around the hair and skyline.

| Original | Enhanced |
| --- | --- |
| ![Original Hero frame](website/assets/picture-original.png) | ![The same Hero frame processed by Aethvyr](website/assets/picture-enhanced.png) |

**Dual subtitles.** Follow two tracks at once or search a transcript. The website preview shows the stacked layout and independent secondary styling in 2.10.5.

![Hero scene used in the dual-subtitle and transcript showcase](website/assets/subtitle-showcase.jpg)

The walkthrough and frame captures use [*Hero* (2018)](https://studio.blender.org/projects/hero/), © Blender Foundation, directed by Daniel Martinez Lara, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Aethvyr captured the frames and processed the enhanced image.

<details>
<summary>See the playback queue</summary>

![Aethvyr Library with its playback queue open](website/assets/library-queue.png)

</details>

## What it does

Open a detected web stream or drop a local video into the same Aethvyr player. Your usual
controls stay close, with advanced tools in Studio.

- **Adaptive buffering** adjusts prefetch workers to the stream and shares a background connection budget across tabs.
- **Optional GPU enhancement** offers device-aware Auto, Detail sharpening, Compression cleanup, Anime4K, and Anime4K High.
- **Personal library** brings together Continue Watching, collections, bookmarks, and categories for anime, donghua, cartoons, movies, and series.
- **Offline / Cached** keeps export progress so interrupted downloads can resume from committed chunks.

Everything runs locally in your browser. Aethvyr has no servers, no accounts, no analytics and
no remote code. See [PRIVACY.md](PRIVACY.md).

## Try it in a minute

| What you want to do | Where to find it |
| --- | --- |
| Watch a website video | Start the site video and choose **Play in Aethvyr** or select the stream in the popup. |
| Watch a local file | Choose **Open Local File** in the popup on a website tab, or drop the file into the overlay. |
| Improve picture or audio | Open **Studio → Display → Graphics** or **Studio → Audio**. |
| Find captions, a transcript, or a chapter | Open the captions button for tracks and transcripts. Open **Studio → Tools** for chapters. |
| Download or save a clip | Open **Studio → Tools** for format and clip controls. Find paused and completed exports in **Library → Offline / Cached**. |
| Learn the controls | Open **Feature guide** from the popup or Studio. Press `?` in the player for keyboard shortcuts. |

<details>
<summary>See the in-extension Feature Guide</summary>

![Aethvyr Feature Guide in Microsoft Edge](docs/media/feature-guide.png)

</details>

## Features

| Area | Highlights |
|------|-----------|
| **Detection** | HLS (`.m3u8`), DASH (`.mpd`) and direct files (MP4/WebM/…) found via network sniffing, `fetch`/XHR hooks, Web Workers (including `blob:` workers), `<video>`/`<source>` scanning and MSE detection, in every frame including cross-origin embeds. Ads and segment playlists are filtered out. |
| **Playback** | Shaka Player 5 (bundled, never loaded from a CDN). muted-autoplay fallback with one-tap unmute, auto-resume per video, remembered volume/speed/quality/audio and subtitle language, per-site profiles, auto-replace on chosen sites. |
| **Pre-buffer engine** | Background service worker downloads ahead with 2–8 adaptive workers, a byte-range accelerator, retries with backoff, an IndexedDB cache read zero-copy by the player, its own ABR, and a live DVR (default 30 min). |
| **GPU enhancement** | Device-aware Auto, Natural, Fast Sharpen, Compression Cleanup, Animation and Animation HQ, Color Studio, and original/enhanced comparison. |
| **Controls** | Configurable double-tap zones (left/centre/right), swipe for volume, brightness and scrubbing, long-press 2×, pinch zoom, mouse wheel and middle click, remappable keyboard shortcuts, frame stepping, A-B loop, zoom/pan/rotate/mirror, aspect presets, seek previews generated for plain video files, Picture-in-Picture with subtitles. |
| **Subtitles** | Site subtitles captured automatically (network, `<track>`, in-memory text tracks), SRT/VTT/ASS files, dual subtitles, sync to the next spoken line, timing speed, pause on hover, click to copy, searchable transcripts, and styling including dyslexia-friendly fonts. |
| **Audio** | Smart loudness normalization, boost up to 300%, presets (voice, bass, night) and 5-band EQ, A/V delay, pitch-preserving speed, mono/left/right channel routing, audio-only battery saver. |
| **Downloads** | HLS and DASH VOD to a single **MP4** (TS→fMP4 remux, audio merged) or the original format, A–B clips, live recording, DVR save, PNG snapshots and frame-burst contact sheets. External handoff to PotPlayer, VLC, mpv, IINA or an Android app, or copy a ready `yt-dlp`/`ffmpeg` command with the right headers. |
| **Player look** | Five skins (Glass, Cinema, Theater, draggable Floating pill, Compact), Minimal / Standard / Pro controls (frame step, A–B loop, snapshot, one-click EQ and GPU), chapter-segment or loudness-heatmap seek bar, bar thickness, background darkness, and per-button show / hide and order. |
| **Local files** | Drag-and-drop, video and folder selection, naturally sorted playlists, sidecar subtitles, and file-handle resume on compatible Chromium browsers. |
| **Library and sync** | Continue Watching, artwork, collections, favorites, and opt-in browser-account sync for settings, watch positions and bookmarks. |
| **Diagnostics** | Export a local playback report with startup time, buffer history, frame counts and error codes. |
| **Accessibility** | Full keyboard operation, screen-reader announcements, focus management, high-contrast mode, reduced motion, interface scaling (85–150 %), simple mode. |

The full tour is in **[docs/USER_GUIDE.md](docs/USER_GUIDE.md)**.

## Install

Open **Assets** on the release for your version. For the first release, choose **v2.10.4**. The browser packages have `aethvyr` in their filenames. GitHub’s *Source code* archives are for building the project yourself. [Browse releases](https://github.com/srikarthickeyanganapathy/Aethvyr/releases)

| Browser | File to choose | How to install |
| --- | --- | --- |
| Chrome, Brave or Edge on desktop | `aethvyr-chrome-2.10.4.zip` | Extract the ZIP into a folder you can keep. Open the browser’s extensions page, enable **Developer mode**, click **Load unpacked**, and select the folder containing `manifest.json`. |
| Firefox on desktop | Mozilla-signed `aethvyr-firefox.xpi`, when offered | Open `about:addons`, click the gear icon, select **Install Add-on From File**, and choose the downloaded XPI. |
| Firefox on desktop, temporary test | `aethvyr-firefox-2.10.4.zip` | Extract the ZIP. In `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on** and select the extracted `manifest.json`. The temporary installation lasts until Firefox restarts. |

**Firefox for Android.** The extension targets Firefox 128 and later. For a signed XPI, follow Mozilla’s Android installation steps. Playback on the reported Anikoto stream still needs verification on a device. [Mozilla’s installation guide](https://extensionworkshop.com/documentation/publish/install-self-distributed/)

**After installing**, open the Aethvyr popup and choose **Allow access to websites** if prompted. Refresh any video tab that was already open. For a GitHub-distributed copy, check Releases for newer builds. If you replace an unpacked Chrome build, click **Reload** on the extensions page and refresh the video tab.

## Usage

1. Open a page with a video and start it once if it does not autoplay.
2. Click the **"Play in Aethvyr"** pill on the video, or open the toolbar popup and pick a stream.
3. The player opens over the site's video. Press <kbd>?</kbd> for all shortcuts and open
   **Studio** (the sliders button) for quality, audio, display, tools and preferences.
4. **Close** restores the site's own player.

Want a site to always open in Aethvyr? Turn on **Always play in Aethvyr** for that site in the popup.

## Documentation

| Document | Contents |
|----------|----------|
| [User guide](docs/USER_GUIDE.md) | Every feature, gesture and shortcut, Studio tabs, downloads, GPU presets |
| [Settings reference](docs/SETTINGS.md) | Every stored setting with defaults, ranges and migrations |
| [Architecture](docs/ARCHITECTURE.md) | Components, message protocol, transport, cache, ABR, export and GPU pipelines |
| [Development](docs/DEVELOPMENT.md) | Build, lint, debug, test and the Chrome Web Store / AMO release checklist |
| [Troubleshooting](docs/TROUBLESHOOTING.md) | Error codes (1001, 1002, 3016, 6xxx…), DRM, fullscreen, detection problems |
| [Permissions](docs/PERMISSIONS.md) | Why each permission is needed (store justification text) |
| [Store listing](docs/STORE_LISTING.md) | Copy-ready AMO and Chrome Web Store text, reviewer notes and form answers |
| [Privacy policy](PRIVACY.md) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) | |

## Build from source

To try Hero with real HTTP byte-range requests, run these commands from the repository root and open `http://127.0.0.1:8734/demo.html`.

```sh
npm ci
npm run preview:website
```

To publish the website, choose **GitHub Actions** under **Settings → Pages → Source**, then run **Publish Aethvyr website** from `main`. The workflow builds the player and uploads `website/` as the Pages artifact.

The hosted demo streams *Hero* in two DASH resolutions. The control bar shows active HTTP requests, recent transfer rate, the percentage of the video buffered, and seconds ready to play. Studio → Quality controls prefetch, cache size and quality. Opening the built website from disk also starts adaptive Hero, using local bytes. The optional Wikimedia source is a single-quality WebM and uses browser buffering.

Requirements: **Node.js 18+**.

```bash
npm ci               # install the locked dependencies
npm run build        # dist/chrome and dist/firefox
npm run lint         # ESLint
npm test             # regression suite
npm run package      # create versioned Chrome and Firefox ZIPs for each build
python scripts/validate-packages.py  # verify both ZIPs against the unpacked builds
```

Other scripts: `npm run build:chrome`, `npm run build:firefox`, `npm run watch` (rebuild on save).
Always load the **built** folder; the sources need the build step to get Shaka and the
browser-specific manifest. Details in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Project layout

```
./   (repository root)
├── manifest.json            MV3 manifest (the build derives the Chrome and Firefox variants)
├── background/              Service worker / event page: the engine
│   ├── engine.js            detection, sessions, launch, transport, export, message router
│   ├── downloader.js        on-demand + prefetch loads, workers, retries, range accelerator
│   ├── abr-controller.js    throughput + buffer adaptive bitrate
│   ├── buffer-manager.js    IndexedDB segment cache (ring buffer, eviction)
│   └── hls-parser.js        M3U8 parser, AES-128 helpers
├── content/
│   ├── interceptor.js       MAIN world: fetch/XHR/Worker/MSE/DRM hooks, page-identity fetch proxy
│   └── sniffer.js           ISOLATED world: relay, DOM scan, subtitles, badge, player mounting
├── player/                  Extension page mounted as an iframe over the site's video
│   ├── player.html / player.js   bootstrap + engine port (auto-reconnect, request replay)
│   ├── player-ui.js         the player: UI, Shaka integration, gestures, subtitles, audio, tools
│   ├── shader-pipeline.js   WebGL2 enhancement presets + thermal guard
│   └── mp4-mux.js           TS→fMP4 remux and audio/video merge for downloads
├── popup/                   Toolbar popup: streams, telemetry, site settings
├── common/shared.js         Settings schema/migration, URL classification, binary codec
└── scripts/                 build.js, package.js
```

## Limitations

- **DRM** (Widevine, PlayReady, FairPlay) cannot be played or saved. Aethvyr detects it and says
  so instead of failing silently. YouTube and most paid services fall in this group.
- **Signed links expire.** Many sites sign stream URLs for minutes. Aethvyr switches to a newer
  link when the page requests one; otherwise reload the page and open the player again.
- **DASH download** covers on-demand streams: MP4 DASH becomes one `.mp4`; WebM (VP9) DASH is saved
  as the original video and audio files. Live DASH cannot be saved.
- A site's **Content Security Policy** or a sandboxed embed can forbid full screen; Aethvyr then
  fills the browser window instead.
- **GPU enhancement** needs WebGL2 and cannot read cross-origin direct files served without CORS.

## Responsible use

Aethvyr is a player and a personal download tool. Only download content you have the right to
keep, and respect each site's terms of service and your local copyright law. Aethvyr does not
circumvent DRM and never will.

## License

[MIT](LICENSE). Bundled [Shaka Player](https://github.com/shaka-project/shaka-player) is Apache-2.0;
its license ships in every build as `lib/SHAKA-LICENSE.txt`. The Anime4K shaders
([bloc97/Anime4K](https://github.com/bloc97/Anime4K) v4.0.1) are MIT; their license ships as
`player/ANIME4K-LICENSE.txt`.

## Release candidate verification

See the [release report](docs/PHASE11-RELEASE.md) for verified browsers and remaining checks, the [playback benchmark](docs/PERFORMANCE.md) for measured tradeoffs, and the [store materials](docs/STORE_LISTING.md) for reviewer instructions and listing assets.
