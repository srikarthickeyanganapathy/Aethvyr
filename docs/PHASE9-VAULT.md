# Phase 9 · Aethvyr Vault

Open **Studio → Tools** to save authorized media. Choose playback quality and audio language before exporting. HLS uses the active playlists. DASH chooses a clear representation within the player quality cap and favors the currently playing language. Save subtitles separately as SRT from the active cues. Library → Offline / Cached shows transfer progress, estimated remaining time where size is known, retry state and the last confirmed save time. Select jobs for a sequential batch and start it from the export page. Rename an output in that page before starting.

## Supported paths

| Source | Output and limits |
| --- | --- |
| Progressive file | Writes byte ranges where supported and checks returned offsets and available identity validators. Large servers that ignore Range may exceed the 64 MiB per-response limit. |
| HLS | Saves supported original media or muxes compatible transport streams and fragmented MP4. Live recording follows the available DVR window. Use Stop & save or Discard recording. The elapsed timer measures the recording session. A–B clips use cached segments and cut at segment boundaries. |
| DASH | On-demand compatible MP4 tracks can be merged. WebM audio and video save as separate originals. Live DASH export is unsupported. |
| Local files | Pick files explicitly or drag and drop into the local player. The existing audio, subtitle and GPU compatibility rules apply. |
| Snapshots, contact sheets and external player handoff | Available from the existing Studio actions where supported. These are separate from Vault transfer jobs. |

Protected formats are outside the export path. A resumed job reuses committed chunks. Any remaining requests still need a reachable and authorized source. A source tab, session or signed URL can expire. Resume recreates the output file from checkpoints. It cannot append directly to an interrupted browser download.

## Resource limits and storage

Database version 2 builds a byte counter from existing jobs. Checkpoint, progress and quota changes commit together. Saved checkpoint bytes have a 4 GiB aggregate ceiling. Legacy jobs remain readable if already above the ceiling. A direct writable destination streams output when the browser offers it. Otherwise, temporary file and merge staging have 4 GiB ceilings, and memory-only paths cap at 128 MiB. Browser quota and free disk space can impose lower limits. Delete cached jobs to recover checkpoint space. Confirmed save times require a writer close or browser download completion event.

## Validation

The local Edge fixture paused and resumed a progressive batch and matched both saved files byte for byte. Separate HLS and DASH job plans produced 31,014-byte MP4 files that decoded and sought to eight seconds. The segmented fixture enters at the persisted job plan. Unit tests cover range validation, checkpoint reconstruction, bounded response reads, quota boundaries and separate audio/video MP4 muxing. Verification used short local fixtures. Physical storage exhaustion, multi-gigabyte streaming, a forced worker stop during a live transfer and interactive Firefox export remain unverified.
