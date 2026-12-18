# ScrollBack — Privacy & Client-Side Architecture (Phase 08 Verified)

> **Scope Note:** Automated privacy invariants are verified via static inspection, instrumented Node suites (`phase04.mjs`–`phase08.mjs`), and headless Chrome/Edge CDP browser tests on synthetic archives. Real ~616 MB personal-archive and physical mobile-device tests are documented in [MANUAL_TEST_GUIDE.md](file:///c:/Users/Hemant%20Rathod/Desktop/Scrollback/docs/MANUAL_TEST_GUIDE.md) as pending owner execution.

## 1. Local Archive Ingestion & Decompression Guards
- Archives are selected locally via `<input type="file">`, drag-and-drop, or `webkitdirectory` ([src/main.js](file:///c:/Users/Hemant%20Rathod/Desktop/Scrollback/src/main.js)).
- `zipSource()` ([src/ingest/source.js](file:///c:/Users/Hemant%20Rathod/Desktop/Scrollback/src/ingest/source.js)) reads central-directory metadata lazily (`useWebWorkers: false` in `@zip.js/zip.js`) and enforces hard decompression caps **both upfront and mid-stream** (`BoundedTextWriter` / `BoundedBlobWriter`):
  - `150 MB` uncompressed max per text/JSON entry (`MAX_TEXT_ENTRY_BYTES`)
  - `100 MB` uncompressed max per media entry (`MAX_BLOB_ENTRY_BYTES`)
  - `1 GB` cumulative read budget (`MAX_TOTAL_READ_BYTES`)
  - `250,000` max archive entries (`MAX_ARCHIVE_ENTRIES`, enforced in both `zipSource` and `fileSource`)
  - Encrypted ZIP entries are rejected with `code: 'encrypted'`.

## 2. Content Only Default & Conservative Message Exclusion
- `Content Only` (`analysisMode: 'content-only'`) is the default in UI, pipeline, and Worker.
- `isMessagePath(path)` ([src/ingest/extract.js](file:///c:/Users/Hemant%20Rathod/Desktop/Scrollback/src/ingest/extract.js)) normalizes backslashes and duplicate slashes, matching `messages/`, `inbox/`, `direct/`, `chat/`, `chats/`, `dm/`, `dms/`, `e2ee/`, `e2ee_cutover/`, `message_requests/`, `archived_threads/`, `filtered_threads/`, `secret_conversations/`, `threads_and_replies/`, `chat_history/`, `*message*.json`, and message media extensions.
- Under `Content Only`, neither main thread nor Web Worker decompresses, reads, or parses any message file or message attachment.

## 3. Web Worker Isolation & Session Reset
- Browser runs execute inside a module Web Worker ([src/ingest/worker.js](file:///c:/Users/Hemant%20Rathod/Desktop/Scrollback/src/ingest/worker.js)) verified in Chrome & Edge (`/assets/worker-*.js`), with an identical in-tab fallback ([src/ingest/pipeline.js](file:///c:/Users/Hemant%20Rathod/Desktop/Scrollback/src/ingest/pipeline.js)).
- `worker.js` coerces missing/invalid `analysisMode` values to `'content-only'` and blocks `summarize` escalation from `content-only` to `full` (`reingest_required`).
- Switching `Full Experience -> Content Only`, cancelling, or clicking *Use a different export* aborts in-flight work, terminates the Worker, clears application state, and revokes generated `blob:` object URLs. Note: ScrollBack cannot delete the user's original ZIP on disk, and physical RAM reclamation depends on browser garbage collection.

## 4. Storage, Network & Export Privacy
- Private Instagram archive data is never written to `localStorage`, `sessionStorage`, `IndexedDB`, or cookies (`sessionStorage` is only used transiently during active MP4 rendering for progress `%` and cleared on completion).
- Zero analytics scripts, zero ad pixels, and zero remote fonts are bundled. Initial asset delivery comes from the static host; optional links to Instagram's official Help/Accounts Centre open only on explicit user click.
- **Safe to Share** defaults `ON` for PNG and MP4 exports (`redactData()`), redacting names, usernames, photos, quotes, searches, creator handles, and export filenames. **Year-End Letters** (`composeLetter()`) never include personal names, handles, searches, or chat quotes regardless of Safe to Share settings.
