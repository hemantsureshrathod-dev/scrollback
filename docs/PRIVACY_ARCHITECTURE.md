# ScrollBack — Privacy & Client-Side Architecture

*Internal baseline document for Phase 05B and foundation for the Phase 08 privacy and security audit.*

> **Note on verification scope:** Behaviour marked as *Implemented* has been built and verified via static inspection and Node-based synthetic/unit suites. Items marked *Pending runtime verification* require live browser DevTools, network-tab, and WebCodecs export testing before making production claims.

---

## 1. Archive Selection
- Users select local `.zip` files (including multi-part exports) via `<input type="file">`, drag-and-drop, or unzipped directories via `webkitdirectory` in [index.html](file:///c:/Users/Hemant%20Rathod/Desktop/Scrollback/index.html) and [src/main.js](file:///c:/Users/Hemant%20Rathod/Desktop/Scrollback/src/main.js).
- No Instagram credentials, OAuth flows, tokens, or passwords are requested or handled.

## 2. Archive Metadata & Central Directory Inspection
- `zipSource()` ([src/ingest/source.js](file:///c:/Users/Hemant%20Rathod/Desktop/Scrollback/src/ingest/source.js)) uses `@zip.js/zip.js` to read only the ZIP central directory and index entry paths (`paths`). Entries are decoded lazily per file.
- Safety caps enforced on decompression: `150 MB` per text/JSON entry (`MAX_TEXT_ENTRY_BYTES`), `100 MB` per media blob (`MAX_BLOB_ENTRY_BYTES`), and `1 GB` cumulative session decompression budget (`MAX_TOTAL_READ_BYTES`).

## 3. Analysis-Mode Permissions (`Content Only` vs `Full Experience`)
- **`Content Only`** (`ANALYSIS_MODES.CONTENT_ONLY`, selected by default): permits only non-message activity categories (likes, saves, searches, followers/following, creators, content interests, ads interests, stories, grid posts, saved music).
- **`Full Experience`** (`ANALYSIS_MODES.FULL`, explicit opt-in required): additionally permits reading supported DM conversation JSON threads (`inbox/<thread>/message_*.json`).
- Permission is passed explicitly to `load(src, progress, { analysisMode })` and `summarize(raw, { year, tz, analysisMode })` in [src/ingest/extract.js](file:///c:/Users/Hemant%20Rathod/Desktop/Scrollback/src/ingest/extract.js).

## 4. Message File Exclusion & In-Memory Bounds
- `isMessagePath(path)` conservatively identifies message folders and filenames (`messages/`, `inbox/`, `e2ee_cutover/`, `message_requests/`, `archived_threads/`, `filtered_threads/`, `secret_conversations/`, `threads_and_replies/`, `chat_history/`, `message_<n>.json`, and message media attachments).
- In `Content Only` mode:
  - `load()` inspects only path strings to count skipped message paths (`raw.skippedMessages`) and does **not** call `src.text()`, `src.json()`, or `src.blob()` on any message entry.
  - Non-message `FILES` lookups also filter `!isMessagePath(p)`.
  - `summarize()` skips DM thread iteration completely (`threadsInput = []`).
  - `attachMedia()` refuses resolving message-directory media URIs cleanly.

## 5. Local Parsing & Aggregation
- All JSON extraction and date/timezone math happen strictly inside browser memory (`extract.js`).
- Quarterly vocabulary counters bound in-memory maps (`> 4,000` keys prune singletons) and strip email addresses, phone patterns, URLs, and `@handles` before tokenization.
- Derived statistics flow into `derive()` (`src/slides.js`), `persona()` (`src/persona.js`), `computeAwards()` (`src/awards.js`), and `composeLetter()` (`src/letter.js`).

## 6. Inherently Shareable Year-End Letter
- `composeLetter()` (`src/letter.js`) never interpolates conversation partner names, usernames, message quotes, searches, identifying vocabulary, or relationship labels — regardless of `Safe to Share` state.
- In `Content Only` mode, it reads strictly non-message statistics. In `Full Experience`, it reads only non-identifying aggregate figures.

## 7. Story Sequence & Poster Personalisation
- Visual edition (`editorial`, `after-hours`, `memory-book`), language (`en`, `hi`), poster layout (`numbers`, `personality`, `memory`), poster metric picks, and story sequence choices are kept solely in ephemeral in-memory session state (`prefs` inside `src/main.js`).
- Theme selection previews use hardcoded synthetic demo snippets (`THEMES[id].preview`) so private data never appears inside selection UIs.

## 8. Safe to Share Redaction & PNG / MP4 Exports
- `Safe to Share` defaults to **ON** for both single-card/poster PNG saves and WebCodecs MP4 exports (`player.js`, `reel.js`). Disabling it requires user interaction (plus confirmation dialog on real exports).
- `redactData(D)` (`src/privacy/redact.js`) produces a separate redacted clone (`R`) replacing usernames (`private`), profile photos, chat/group names (`Friend 1`, `Group 1`), creator handles (`creator.1`), searches, captions, locations, visited domains, and clearing `vocabEvolution` before off-screen DOM rasterisation (`exportSafeSlide` / `recordReel`).
- Exported filenames use `safeFileStem(D, safeMode)` (`scrollback-<year>-<context>.png` vs `scrollback-<year>-<handle>-<context>.png`).

## 9. Mode Switching, Session Reset & Cleanup
- Switching **Content Only → Full Experience** prompts explicit confirmation (`window.confirm`) before re-running `open({ ...lastInput, analysisMode: 'full' })`.
- Switching **Full Experience → Content Only** or triggering `Restart` calls `cleanup()`, revokes created object URLs (`revokeMedia()`), closes `ZipReader` streams, nulls `raw` and `D`, and re-ingests with `analysisMode: 'content-only'` so zero private DM state lingers.

## 10. Network Dependencies & Browser Storage
- **Network requests**: Implemented cleanly zero-tracker (`src/analytics.js` no-op), zero Google Fonts CDNs (`@fontsource*` bundled locally under SIL OFL 1.1), tightened CSP in [public/_headers](file:///c:/Users/Hemant%20Rathod/Desktop/Scrollback/public/_headers). *Runtime confirmation via browser network monitor for every flow remains part of Phase 08.*
- **Browser storage**: Private Instagram archives, DMs, parsed JSON trees, and user preferences are **never** written to `localStorage`, IndexedDB, or cookies. (`reel.js` writes only non-identifying crash-recovery card count/progress `%` temporarily to `sessionStorage` during active video encoding and deletes it upon completion/abort.)

## 11. Remaining Runtime Verification Queue (Phase 08)
1. Live Chromium/Safari network inspection across landing, upload (`Content Only` & `Full Experience`), mode switch, PNG download, and WebCodecs MP4 encode confirming zero unexpected outbound requests.
2. Live heap profiling on >500 MB and >1 GB ZIP exports across mobile & desktop browsers.
3. End-to-end visual + export verification of `Safe to Share` redaction pixels on generated PNGs and decoded MP4 frames.
4. Security review of ZIP parser error recovery and CSP headers on target production host.
