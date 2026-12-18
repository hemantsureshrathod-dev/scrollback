# ScrollBack — Pre-Release Security Audit (Phase 08)

## 1. Audit Scope & Threat Model
- **Scope**: Static & runtime review of `index.html`, `public/_headers`, `src/` (ingestion, Web Worker, slides, SVG geometry, PNG/MP4 exports, localisation), `package.json` dependencies, and Vite production bundle (`dist/`).
- **Threat Model**:
  1. Malicious or malformed user-selected Instagram ZIPs (decompression bombs with forged headers, path-explosion archives, traversal/backslash filenames, encrypted entries, malformed JSON).
  2. Untrusted archive text triggering DOM/SVG XSS or external `fetch()` during card rendering or `html-to-image` export.
  3. Unauthorised reading or cross-session leakage of private messages in `Content Only` mode or Safe to Share exports.
  4. Accidental third-party network transmission or persistent private-data storage.
- **No Certification Claim**: This internal pre-release audit does not constitute an independent third-party security audit.

## 2. Audit Issue Register

| ID | Sev | Component | Finding & Root Cause | Correction | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **AUDIT-01** | **P1** | [source.js](file:///c:/Users/Hemant%20Rathod/Desktop/Scrollback/src/ingest/source.js) | `zipSource` checked `commit()` *after* `TextWriter`/`BlobWriter` finished buffering, allowing forged central-directory sizes to bypass mid-stream caps; `fileSource` lacked entry/total caps. | Replaced with streaming `BoundedTextWriter` / `BoundedBlobWriter` (`Writer.writeUint8Array`) + entry/total caps in `fileSource`. | **Resolved & Verified** (`phase08.mjs`) |
| **AUDIT-02** | **P1** | [source.js](file:///c:/Users/Hemant%20Rathod/Desktop/Scrollback/src/ingest/source.js), [extract.js](file:///c:/Users/Hemant%20Rathod/Desktop/Scrollback/src/ingest/extract.js) | Windows backslashes (`\`) and ambiguous `*message*.json` or `direct/`/`chat/`/`dm/`/`e2ee/` folder variants could bypass `isMessagePath()`. | Normalized slashes in `makeSource()` and `isMessagePath()`, and broadened conservative message path/filename regex. | **Resolved & Verified** (`phase08.mjs`) |
| **AUDIT-03** | **P2** | [player.js](file:///c:/Users/Hemant%20Rathod/Desktop/Scrollback/src/player.js) | `exportImage` called `fetch(im.src)` on non-`data:` images without explicitly restricting origin/scheme. | Restricted `fetch` strictly to `blob:` or same-origin URLs (`location.origin + '/'`). | **Resolved & Verified** |
| **AUDIT-04** | **P2** | [svgGeom.js](file:///c:/Users/Hemant%20Rathod/Desktop/Scrollback/src/svgGeom.js), [player.js](file:///c:/Users/Hemant%20Rathod/Desktop/Scrollback/src/player.js) | `charts.clock` produced `r="-2.4000000000000004"` on `0×0` / tiny containers (`<= 72px`). | Added `computeClockGeometry`, `safeRadius`, and pre-layout dimension guards (fixed in Phase 07 corrective pass; browser-verified in Phase 08). | **Resolved & Browser-Verified** (Chrome & Edge `360×800`) |
| **AUDIT-05** | **P2** | [landing.js](file:///c:/Users/Hemant%20Rathod/Desktop/Scrollback/src/i18n/landing.js) | Hero copy used `"Your entire Instagram year"` which overstates partial exports. | Updated to `"Your Instagram year"`. | **Resolved & Verified** |
| **AUDIT-06** | **P3** | [package.json](file:///c:/Users/Hemant%20Rathod/Desktop/Scrollback/package.json) | Unused `@fontsource-variable/archivo` and `@fontsource-variable/instrument-sans` packages remain listed (tree-shaken out of `dist/`). | Documented for optional cleanup; `npm audit --omit=dev` reports **0 vulnerabilities**. | **Documented (Low)** |

## 3. Remaining Limitations
- Production HTTP security headers in `public/_headers` are not applied by `vite preview` and must be verified on the live host in Phase 09.
- Real ~616 MB personal-archive testing and physical iOS/Android device testing remain pending owner execution ([MANUAL_TEST_GUIDE.md](file:///c:/Users/Hemant%20Rathod/Desktop/Scrollback/docs/MANUAL_TEST_GUIDE.md)).
