# Phase 11 · Aethvyr release candidate

The Chromium and Firefox 2.10.0 archives passed local structural validation. These are unsigned submission candidates. Store certification, the Firefox data declaration review, and the coverage gaps below remain release gates.

## Validation record

| Check | Result |
| --- | --- |
| Lint and unit tests | Passed. 65 tests, including retry/backoff, checkpoint capacity, recovery primitives, malformed inputs, migration, sync conflicts and diagnostic redaction. |
| Chromium 158 on Windows | Edge ran detection, playback, seek, native restoration, Studio keyboard and fullscreen checks, reduced motion and small viewport layouts. Subtitle and audio fixtures exercised parsing, study interactions, controlled local language processing and real Web Audio graphs. |
| Network and export | Separate Edge run verified authorized HLS/DASH playback with manifest-scoped credentials. Progressive exports matched their source bytes after pause/resume. HLS/DASH saved-job exports decoded and sought. A corrupt response left a retryable job. |
| GPU | Edge simulated context loss and checked native fallback and context recreation. |
| Updates and storage | Edge verified 2.7.1 upgrade and private isolation. Firefox 161 verified upgrade, repeat upgrade and private-history isolation with synchronization enabled and disabled. |
| Build and security advisory check | Chromium and Firefox ZIPs validated. npm production audit returned zero advisories at run time. |
| Hosted CI | Windows integration command ran locally. GitHub execution and store validators remain pending. |

Declared minimums are Chromium 111 and Firefox 128 for desktop and Android builds. Interactive validation used Edge 158, and Firefox 161 ran the upgrade/privacy fixture. Google Chrome, older declared browser versions and Firefox for Android still need direct playback testing. Current coverage also leaves multi-rendition quality switching, real live DVR, forced worker termination during active media, real disk exhaustion, hardware battery measurements and installed-model inference open.

## Insight security and privacy

Insight labels ABR throughput as an estimate and separates manifest bitrate, sampled frame cadence, the browser frame counter, measured request time and GPU timer or CPU submission time. Global active transport requests count requests handled by the extension scheduler. Browser sockets are outside that measurement. Cache hit rate is calculated from session hits and misses. Diagnostic export uses a schema allowlist for metric fields and recognized codec strings. It omits URL, header, cookie, page title, arbitrary error messages and tab/frame identifiers. The report is saved locally at user direction. See the [security review](PHASE3.md), [permission rationale](PERMISSIONS.md) and [privacy policy](../PRIVACY.md).

Broad HTTP(S) host access and request permissions remain a store review concern. Exact-resource credential scoping and private isolation passed local fixture checks. The dependency scan reports known advisories and complements code review. A basic playback retry disables GPU enhancement, picture effects and ambient lighting for the session. Native restoration and cache purge are accessible from the existing player actions.

## Release materials and gates

The [store packet](STORE_LISTING.md) contains listing copy, permission and privacy references, artwork and reviewer instructions. The [performance report](PERFORMANCE.md) gives the startup and transfer regressions alongside seek and frame measurements. Release notes are in [Changelog](../CHANGELOG.md). The [roadmap](ROADMAP.md) tracks wider browser and hardware measurement. Before submission, verify the exact signed/uploadable artifact in each store's validator and confirm the publisher privacy declarations against user-directed sync, artwork and dictionary behavior.
