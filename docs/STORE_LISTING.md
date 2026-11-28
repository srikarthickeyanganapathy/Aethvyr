# Store listing · Aethvyr

**Name** — Aethvyr — Universal Video Player

**Summary** — Experience the unseen. Adaptive web video playback, GPU enhancement, advanced subtitles and a private media library.

Aethvyr opens compatible web video in an accessible player with adjustable controls, adaptive buffering, and optional GPU and audio processing. Use dual subtitles, search a transcript, or save vocabulary locally. Return to videos through a personal library and playback queue. Save authorized media to supported formats, with retry available for eligible cached downloads. Format, codec and device compatibility vary. Protected media stays with the website player. On-device language tools are experimental and require a supported browser with installed language packs.

## Publication materials

| Item | Prepared material |
| --- | --- |
| Package | Chromium and Firefox ZIPs built with npm ci, npm run build and npm run package |
| Icon | [128 × 128 brand icon](../icons/icon-128.png) |
| Screenshots | [Studio and Insight](media/playback-diagnostics.png), [guide](media/feature-guide.png) |
| Promotion | [440 × 280 tile](media/store-promo.png), [source](../assets/brand/promo.svg), [local demonstration video](media/playback-demo.webm) |
| Disclosures | [Privacy policy](../PRIVACY.md), [permission justifications](PERMISSIONS.md), [security policy](../SECURITY.md) |
| Support | Existing [Velostream repository](https://github.com/srikarthickeyanganapathy/Velostream) |

Chrome's dashboard calls for a 128 × 128 icon and at least one 1280 × 800 screenshot. Use the prepared 440 × 280 tile wherever the listing requests a small promotional image. The optional video field uses a YouTube URL. The local demo is available for review. Complete the privacy and permission fields in the publisher account. [Chrome dashboard requirements](https://developer.chrome.com/docs/webstore/cws-dashboard-listing) · [Listing policies](https://developer.chrome.com/docs/webstore/program-policies/listing-requirements)

Edge uses the Chromium package and 1280 × 800 screenshots. Partner Center requests single-purpose, permissions, remote-code, data-use and privacy disclosures. Its asset guidance specifies a square logo of at least 128 × 128 and supports 1280 × 800 screenshots. [Microsoft submission guide](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension)

Firefox uses the Firefox ZIP and existing extension identity. Provide reviewer notes, an accessible privacy policy, and source/build instructions for bundled compiled code as requested by AMO. The Firefox manifest declares no collection category. Confirm that declaration against user-directed browser sync, artwork requests and dictionary navigation before submission. Firefox for Android remains a declared target pending device validation. [AMO submission](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/) · [Source review](https://extensionworkshop.com/documentation/publish/source-code-submission/) · [Data consent](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/)

## Reviewer instructions

Install from the supplied archive using browser development tools. Build with Node 22 and npm ci, then npm run build and npm run package. The repository includes generated 12-second licensed-for-testing media under scripts/fixtures. Run the Chromium foundation fixture against Edge with the --current argument to serve the media over loopback and reproduce detection, launch, seek, restoration and storage checks. Use Studio → Tools → Save playback diagnostics to produce a local JSON file. No reviewer account is required for these fixtures.

Shaka Player 5.3.3 is bundled from its official compiled ES2021 distribution. The package includes lib/SHAKA-LICENSE.txt. The Anime4K shader code and weights include their MIT notice in player/ANIME4K-LICENSE.txt. [Shaka release source](https://github.com/shaka-project/shaka-player/releases/tag/v5.3.3) · [Anime4K source](https://github.com/bloc97/Anime4K)
