# ScrollBack — Pre-Release Checklist (Phase 08)

## Automated Checks (Completed on `d4a9cc5` + Phase 08 fixes)
- [x] `node scripts/phase04.mjs` (7/7)
- [x] `node scripts/phase05.mjs` (7/7)
- [x] `node scripts/phase05b.mjs` (6/6)
- [x] `node scripts/phase06.mjs` (10/10)
- [x] `node scripts/phase07.mjs` (6/6)
- [x] `node scripts/phase08.mjs` (5/5)
- [x] `npm run audit -- --demo` (64/64)
- [x] `npm run edge` (39/39)
- [x] `npm run population` (300 profiles)
- [x] `npm run build` + `dist/` tracker/font scan (`DIST_CLEAN`)
- [x] `npm audit --omit=dev` (0 vulnerabilities)
- [x] Headless Chrome & Edge CDP checks (`320px`–`1440px`, Worker ZIP upload, `360×800` Peak Hour SVG `r` check, PNG export, `0` console errors, `0` external requests)

## Manual Owner Verification Required Before Phase 09 Deployment
- [ ] Real ~616 MB Instagram export: Test A (Content Only), Test B (Mid-run Cancel), Test C (Optional Full Experience) — see [MANUAL_TEST_GUIDE.md](file:///c:/Users/Hemant%20Rathod/Desktop/Scrollback/docs/MANUAL_TEST_GUIDE.md)
- [ ] Physical mobile device QA (Android Chrome & iOS Safari): touch targets, keyboard, Safe to Share PNG download/Share sheet, and MP4 export / fallback
- [ ] Visual inspection of exported 1080×1920 PNGs across all 3 editions & EN/Hinglish and full MP4 playback
- [ ] Phase 09 production host verification of `public/_headers` (CSP, Referrer-Policy, Permissions-Policy)
