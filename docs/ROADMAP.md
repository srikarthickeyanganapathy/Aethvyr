# Aethvyr roadmap

| Phase | Focus |
| --- | --- |
| 1. Foundation — complete | Branding, shared design tokens, CI, private storage protections, desktop upgrades and the installed-player lifecycle are documented in the [foundation checklist](FOUNDATION.md). |
| 2. Intelligence (complete) | Unified profiles, shared resource budgets, adaptive buffering, GPU fallback, diagnostics, failure handling and [desktop benchmark results](FOUNDATION.md#phase-2-completion-report). |
| 3. Experience (complete) | Full, lightweight and enhancement-only playback, reversible cinema dimming, keyboard-accessible help and unified session controls. |
| 4. Library and Vault (complete) | Episode identity, confirmed next links, persistent playback queue, Library layouts, local statistics and batch download management. See the [browser verification report](FOUNDATION.md#phase-4-library-and-vault). |
| 5. Whisper (implemented) | Sentence practice, vocabulary exports and capability-gated browser-local language tools. See [desktop verification and model limits](FOUNDATION.md#phase-5-whisper). |
| 6. Experimental research (complete) | Six browser experiments evaluated. Production release decisions, raw measurements and reproduction commands are in the [research report](PHASE6.md). |

## Popup and Library follow-up

1. Run the Chromium library checks with the built extension and a clean profile. Check that the slash shortcut focuses search, Escape clears only the query, and Clear filters restores all results without changing the layout or sort order.
2. Check the popup at 360 px and the Library at 320, 768 and 1280 px. Repeat in Firefox, with enlarged text and high contrast. Verify visible focus, screen reader announcements and the order of playback controls.
3. Test a mixed library with multiple sites, completed episodes and named bookmarks. Confirm that the navigation totals stay stable and that Queue, Favorites and Offline open the correct section from Activity.
4. Review the player controls during full-screen and lightweight playback. Prioritize any actions that require leaving playback or cannot be reached by keyboard.

## Benchmark protocol

Compare the site's native player with Aethvyr using the same browser version, device, media,
resolution, and network conditions. Record the Aethvyr version and profile. Run cold-cache and
warm-cache tests separately and repeat each case at least five times.

Measure startup, stalls, seek response, dropped frames and transferred bytes. Record CPU, GPU,
memory and battery where the platform exposes comparable measurements. Use Aethvyr's
diagnostics JSON for its playback timings and browser tooling for native playback and resource
measurements. Publish medians, the test conditions, and regressions alongside improvements.

## Release follow-up

Prioritize interactive Firefox and Android playback, multi-rendition switching, real live DVR, worker termination during a transfer, quota exhaustion, and accessible operation with a screen reader. Extend the benchmark across constrained networks and device classes before changing defaults. Preserve the redacted benchmark evidence and validate the exact store artifacts. See the [release candidate report](PHASE11-RELEASE.md).
