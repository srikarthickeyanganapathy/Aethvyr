# Playback performance · Phase 11

Measured on Windows using headless Edge 158.0.4370.45 and the authorized 31,064-byte loopback MP4. Five cold and five warm startup trials per mode alternated execution order. Startup includes automation overhead and time to the first presented frame. Cold starts clear the HTTP cache. Transfer counts include media payload at the fixture origin. The historical reference is the earliest comparable browser sample retained in FOUNDATION.md, recorded on Edge 158.0.4370.33. The original 2.7.1 ZIP was used for upgrade testing. No fresh performance numbers were taken from that ZIP.

| Metric, median unless indicated | Native, current run | Aethvyr, current run | Earliest recorded Aethvyr sample |
| --- | ---: | ---: | ---: |
| Cold startup | 111 ms | 175 ms | 158 ms |
| Warm startup | 105 ms | 162 ms | 151 ms |
| Warm seek to presented frame | 4 ms | 6 ms | 4 ms |
| Cold media payload per launch | 31,064 B | 31,064 B | 31,064 B |
| Warm media payload per launch | 0 B | 31,064 B | 31,064 B |
| Waiting events during five seeks | 5 | 5 | 5 |
| Browser-reported dropped frames | 0 / 100 | 0 / 100 | 0 / 100 |

Aethvyr added 64 ms to median cold startup and 57 ms to warm startup on this fixture. The warm starts fetched media again while the native player reused the HTTP cache. Relative to the historical extension sample, cold startup was 17 ms higher and warm startup was 11 ms higher. The browser point release changed and the sample is small. The 2 ms median seek difference does not establish a perceptible difference.

The separate Vision test measured synchronized CAS draws on one paused frame. Four-draw sample averages were 2.10–2.93 ms at 720 output lines and 3.32–5.40 ms at 2160 output lines. The measurement included a one-pixel readback. It measures processing latency. GPU utilization and VRAM usage were unavailable.

Waiting duration, end-to-end CPU and memory consumption, cache use during representative playback, battery impact, sustained 4K, live DVR, and slower/contended network playback require additional benchmark runs. See the [earlier constrained-network tests](PHASE4-ENGINE.md) for separate scheduler measurements.

Reproduce with the Chromium foundation runner, the 2.7.1 Chromium ZIP and --benchmark. Use --vision for synchronized draw timings. Raw native seek samples were 3, 4, 17, 4 and 4 ms. Overlay samples were 3, 4, 15, 6 and 18 ms. Cold startup samples were native 112, 109, 111, 108 and 115 ms, and overlay 173, 174, 183, 183 and 175 ms. Warm samples were native 112, 112, 104, 105 and 104 ms, and overlay 187, 180, 150, 161 and 162 ms.
