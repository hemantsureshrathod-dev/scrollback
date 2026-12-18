# ScrollBack — Privacy & Client-Side Architecture (Phase 06 Updated)

*Internal architecture baseline updated after Phase 06 Web Worker & large-archive optimisations.*

> **Verification Scope Note:** Behaviour marked *Implemented & Tested* has been verified through static source review and Node-based instrumented/benchmark suites (`phase04.mjs`, `phase05.mjs`, `phase05b.mjs`, `phase06.mjs`, `audit`, `edge`, `population`, `vite build`). Items marked *Pending browser verification* require live mobile & desktop browser testing (DevTools Network, Memory/Heap profiler, real 616 MB ZIP upload, PNG download, WebCodecs MP4 encode) in Phase 08.

---

## 1. Archive Selection & Decompression Caps
- Local file selection (`<input type="file">`, drag-and-drop, `webkitdirectory`) in [src/main.js](file:///c:/Users/Hemant%20Rathod/Desktop/Scrollback/src/main.js) accepts single `.zip`, split `.zip` parts, and unzipped folders.
- No Instagram password, login, OAuth token, or backend server is used.
- `zipSource()` ([src/ingest/source.js](file:///c:/Users/Hemant%20Rathod/Desktop/Scrollback/src/ingest/source.js)) inspects only central-directory headers upfront (`useWebWorkers: false` inside `@zip.js/zip.js`) and enforces hard decompression guards:
  - `150 MB` uncompressed max per text/JSON entry (`MAX_TEXT_ENTRY_BYTES`)
  - `100 MB` uncompressed max per media entry (`MAX_BLOB_ENTRY_BYTES`)
  - `1 GB` cumulative decompressed read budget per session (`MAX_TOTAL_READ_BYTES`)
  - `250,000` maximum entry count (`MAX_ARCHIVE_ENTRIES`)
  - Explicit detection and rejection of unsupported encrypted entries (`code: 'encrypted'`).

## 2. O(1) Selective Indexing & Content Only Exclusion
- `makeSource()` ([src/ingest/source.js](file:///c:/Users/Hemant%20Rathod/Desktop/Scrollback/src/ingest/source.js)) builds a basename lookup bucket (`byBase`) once per archive so media URI resolution (`resolve()`) runs in `O(1)` time without linear scans over unrelated files.
- `isMessagePath(path)` ([src/ingest/extract.js](file:///c:/Users/Hemant%20Rathod/Desktop/Scrollback/src/ingest/extract.js)) identifies message JSONs and media (`messages/`, `inbox/`, `e2ee_cutover/`, `message_requests/`, `archived_threads/`, `filtered_threads/`, `secret_conversations/`, `threads_and_replies/`, `chat_history/`, `message_<n>.json`, and attachment images).
- When `analysisMode === 'content-only'` (the default):
  - Neither main thread nor Web Worker calls `text()`, `json()`, `blob()`, or decompression on any message entry or attachment.
  - Non-message lookups filter out `!isMessagePath(p)`.
  - `raw.skippedMessages` records only path counts for empty-archive UX (`messagesOnly`).

## 3. Dedicated Web Worker & Identical Fallback
- Real archive files run inside a module Web Worker ([src/ingest/worker.js](file:///c:/Users/Hemant%20Rathod/Desktop/Scrollback/src/ingest/worker.js)) coordinated by [src/ingest/pipeline.js](file:///c:/Users/Hemant%20Rathod/Desktop/Scrollback/src/ingest/pipeline.js); main thread falls back transparently to identical in-tab execution when `Worker` is unavailable or programmatic `source` objects are used.
- **Independent permission validation**: Inside `worker.js`, `resolveAnalysisMode(msg.analysisMode)` always resets unknown/missing values to `'content-only'`.
- **Zero raw-message transfer across threads**: Raw parsed `threads` remain strictly inside the Worker during `Full Experience`; only compact derived summaries (`data`) and up to ~27 needed non-message `Blob`s (`neededMediaUris(D)`) return via `postMessage`.

## 4. Statistical Aggregation & Media Memory Lifecycle
- Single-pass DM aggregation bounds per-quarter vocabulary maps (`> 4,000` keys prune singletons), bounds `myWords` (`pruneBelow(8000)`), and omits empty `reactions` sub-arrays to keep heap bounded on 100k–250k message exports.
- `extractMediaBlobs()` decodes only required non-message images (profile avatar, up to 18 stories, and max 2 frames for the newest 4 posts) using bounded concurrency (`MEDIA_CONCURRENCY = 4`).
- `attachMedia()` scales oversized photos (`> 1280px` longest edge) via `createImageBitmap` + `OffscreenCanvas`/`canvas`, closes `ImageBitmap` immediately in `finally`, and tracks every `objectURL` for deterministic revocation on year switch, mode switch, cancel, or restart.

## 5. Mode Switching, Cancellation & Session Reset
- Session sequence counters (`seq`) drop stale async responses from canceled or superseded uploads/mode switches.
- Switching **Content Only → Full Experience** requires explicit `window.confirm()` before re-ingesting with `analysisMode: 'full'`.
- Switching **Full Experience → Content Only** or clicking **Cancel processing** (`#cancelWork`) aborts active `AbortController`s, terminates any live Worker immediately (releasing its heap cleanly, subject to browser GC timing), revokes `objectURL`s, closes `ZipReader` instances, clears `lastInput` (on reset), and returns cleanly to Landing/Studio.

## 6. PNG / MP4 Exports & Shareable Letter
- `Safe to Share` defaults ON for all PNG & MP4 exports (`redactData(D)`).
- `composeLetter()` ([src/letter.js](file:///c:/Users/Hemant%20Rathod/Desktop/Scrollback/src/letter.js)) never accesses usernames, partner names, message excerpts, searches, or personal vocabulary in either analysis mode or `Safe to Share` setting.
- PNG export (`player.js` `toStory`) closes temporary `ImageBitmap` and zeroes 1080×1920 `<canvas>` dimensions immediately on completion; MP4 export (`reel.js` `recordReel`) keeps 1 frame in flight, clears shrunk image cache `imgCache`, destroys screenshot context, zeroes the output `<canvas>`, and removes `.reel-rig` in `finally`.

## 7. CSP, Network & Browser Storage
- CSP in [public/_headers](file:///c:/Users/Hemant%20Rathod/Desktop/Scrollback/public/_headers) preserves `worker-src 'self' blob:;` alongside zero external fonts (`@fontsource*` bundled locally) and zero analytics (`src/analytics.js` no-op).
- Private archive data is never persisted to `localStorage`, `IndexedDB`, or cookies (`reel.js` temporarily tracks non-identifying progress `%` only in `sessionStorage` during active MP4 render and clears it afterward).

## 8. Remaining Browser / Phase 08 Verification Queue
1. Manual & DevTools profiling of the owner's real ~616 MB Instagram export in Chrome & Safari (Network, Heap, Main-Thread responsiveness).
2. Mobile browser testing across iOS Safari & Android Chrome (Content Only vs Full Experience, mid-processing cancel, WebCodecs MP4 encode/fallback).
3. Pixel verification of PNG & MP4 exports across all 3 visual themes and English/Hinglish.
