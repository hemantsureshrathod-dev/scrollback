# ScrollBack — Live Vercel Acceptance Test Plan

Complete this checklist on the live HTTPS Vercel URL **before** sharing ScrollBack publicly. Tests marked *(Local)* were verified in headless Chrome/Edge; tests marked *(Live HTTPS)* / *(Physical Device)* require actual deployment.

## 1. Security & Privacy Headers *(Live HTTPS)*
- [ ] Confirm site loads over `https://` with valid TLS certificate.
- [ ] Inspect response headers (`curl -I https://<DOMAIN>/` or DevTools → Network):
  - `Content-Security-Policy` matches `vercel.json` (no `unsafe-eval`, no external script/font hosts).
  - `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy` are present.
- [ ] Confirm zero CSP violations in Browser Console during load, demo, ZIP upload, PNG, and MP4 export.
- [ ] Confirm `/assets/worker-*.js` loads and executes with zero errors.
- [ ] Confirm **Network** tab shows zero requests to external analytics, fonts, or APIs during upload/export.
- [ ] Confirm `localStorage` and `sessionStorage` remain empty before, during, and after reset (aside from transient MP4 progress `%` cleared on completion).

## 2. Functionality & Real Archive *(Live HTTPS)*
- [ ] Synthetic demo (`?demo`): EN & Hinglish, all 3 visual editions, poster customiser, story sequence selector.
- [ ] **Content Only** (real ~616 MB Instagram export): verify `0` conversation cards and responsive progress/cancellation.
- [ ] **Full Experience** (optional, explicit consent): verify DM insights, mode switch back to Content Only, and full reset.
- [ ] Download Safe to Share **PNG** (`1080×1920`) and inspect output (name, handle, avatar, quotes, searches redacted).
- [ ] Generate and play a full **MP4** highlight reel in a desktop/mobile video player.

## 3. Physical Mobile Devices *(Physical Device over HTTPS)*
- [ ] **Android Chrome** (physical device): responsive story player (`360×800`), ZIP picker, `Share my Wrapped` native share sheet over HTTPS, Instagram destination check if available, PNG/MP4 download fallback.
- [ ] **iOS Safari** (physical device): responsive story player, Safari auto-unzipped folder/ZIP selection, `Share my Wrapped` native share sheet, PNG save/share, and graceful MP4/fallback behavior.
- [ ] **Instagram In-App Browser**: confirm top `#inapp` banner appears instructing user to tap `••• → Open in browser`.

## 4. Deployment & Metadata *(Live HTTPS)*
- [ ] Confirm `VITE_PUBLIC_URL` (if set) powers `Copy ScrollBack link` without exposing `localhost` or preview URLs.
- [ ] Test social preview card (`/og-preview.png`, title, description) via social debugger / link paste.
- [ ] Confirm GitHub repository has no private `.zip`, `.env`, or `instagram-*` files committed.
- [ ] Confirm previous Vercel deployment rollback works cleanly.
