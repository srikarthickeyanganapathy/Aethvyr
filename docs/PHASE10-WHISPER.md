# Phase 10 · Aethvyr Whisper

Open **Subtitles and audio tracks → Transcript & search → Whisper**. Search or seek to a line, step forward or back, bookmark it, and choose whether sentence playback repeats or pauses at the end. Select a word in a transcript row or type it. Saved vocabulary includes the term, subtitle context and language code. Export flashcards as UTF-8 TSV. Dictionary lookup shows the term and waits for a separate confirmation before opening Wiktionary. Private playback vocabulary is held in memory.

Primary and secondary visibility are independent. Secondary subtitles have separate size, text color and delay. Positive delay makes the secondary cue appear later. Existing discovery, captured tracks, SRT/VTT import, subtitle copying, SRT export and Picture-in-Picture remain available through their existing controls. ASS import reads timed Events text, including Unicode and embedded commas. WebVTT-supplied Japanese readings appear in parentheses. The player does not generate readings for unannotated text.

## Experimental language processing

| Option | Evaluation |
| --- | --- |
| Installed browser speech and translation | Edge exposed both interfaces but reported missing local packs for English speech and English-to-Spanish translation. Test doubles verified cue insertion, timing and cleanup. The player starts jobs only when the browser reports an installed pack. [Chrome Translator guidance](https://developer.chrome.com/docs/modern-web-guidance/guides/built-in-ai/translator) |
| WASM Whisper | The upstream SIMD demo reports about 20–30 seconds for 60 seconds of audio on a modern machine. Upstream lists tiny at 75 MiB on disk and roughly 273 MB of memory. These are upstream figures. Extension playback performance has yet to be measured. [Demo and requirements](https://github.com/ggml-org/whisper.cpp/tree/master/examples/whisper.wasm) · [Model footprint](https://github.com/ggml-org/whisper.cpp#memory-usage) |
| WebGPU | The earlier local transfer experiment reported an Edge adapter and no adapter in the tested Firefox profile. Transfer timings cannot establish inference latency, playback contention or word error rate. See [playback research](PHASE6.md). |
| Native helper | Upstream provides an offline CLI. An extension integration would also need host installation, per-browser native messaging registration, and explicit lifecycle and input limits. It remains a research path. [Upstream CLI](https://github.com/ggml-org/whisper.cpp#quick-start) |

Speech captures the current clear audio track and ends after ten minutes or 1,000 cues. Translation accepts up to 1,500 cues, 120,000 characters total and 2,000 per cue, with a two-minute processing limit after initialization. Eco and devices reporting 2 GiB of memory or less disable the model controls. Stop cancels processing, and switching streams or closing the player releases resources. Generated captions can miss words, mishandle names and lag speech. The bundled features use local browser processing and request no models or remote translation. Real inference accuracy, processing speed, GPU contention and low-end stability await installed-model benchmarks.

## Skipping and correction

The existing chapter action offers a skip for a recognized intro, recap or credits range when chapter metadata is present. Use **Studio → Tools → Undo chapter skip** to go back. The existing black-and-silence acceleration remains optional. User-defined recurring episode markers and uncertain analysis remain research candidates. Manual seeking remains available for correction.

## Verification

Run the Chromium foundation fixture with --whisper. Edge exercised navigation, repeat and pause, bookmarking, Japanese readings, downloaded TSV contents and dictionary confirmation without visiting the external site. The local provider fixtures exercised independent delay and color, subtitle visibility, transcription capture and cancellation. Unit tests cover ASS Events, invalid timing, VTT readings, escaping and multilingual text. Both browser packages passed validation. Interactive Firefox features and real model output were outside the fixture run.
