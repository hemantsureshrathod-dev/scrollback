# ScrollBack

**Your year. Beyond the feed.**

A privacy-first, personalized year-in-review experience built from your Instagram data. A project by `mindofhemant`.

Everything runs locally inside your browser tab: no server, no account, no third-party analytics, no cookies, and no AI. Fonts and libraries are bundled locally.

## Key Features

- **Bring your export any way.** Drop a JSON Instagram export zip, multiple split zips at once, or an unzipped folder.
- **Zero tracking.** All Google Tag Manager / Google Analytics scripts, Vercel/remote analytics, remote badges, and tracking beacons are absent.
- **Content Only by default.** Skips private message entries before decompression unless you explicitly opt in to Full Experience.
- **Safe to Share Mode (on by default for exports).** Saved PNG cards, summary posters, and MP4 videos redact usernames, chat names, profile photos, private message quotes, search queries, personal photos and captions, creator handles, locations, and downloaded filenames unless you explicitly opt in to include personal info.
- **Story player & exports.** Responsive 9:16 story cards across 3 visual editions and English/Hinglish, 1080×1920 PNG export, Web Share API support (`Share my Wrapped`), and client-side WebCodecs H.264 MP4 highlight reel generation.
- **Static Vercel hosting ready.** Configured via `vercel.json` with strict CSP, HSTS, and static asset headers. See `docs/VERCEL_DEPLOYMENT.md`.
- **Demo year.** Append `?demo` (or `?demo&card=clock`) to explore a fictional year with stock photos.

## Run Locally

```bash
npm ci
npm run dev        # http://localhost:5180
npm run build      # static site in dist/
```

## Verification

- `npm run check -- <unzipped export folder> [year] [time zone]` — runs the extractor on a local export folder.
- `npm run audit -- --demo` — cross-checks all totals, breakdowns, and card invariants on the demo year.
- `npm run edge` — runs ~40 synthetic extreme personas through the extractor and all cards.
- `npm run population` — runs 300 randomized synthetic profiles to verify type diversity.

## Privacy & Security

- Your Instagram export is read with the browser File API, held in memory, and cleared when the tab closes.
- Decompression enforces per-entry and cumulative byte safety limits in `src/ingest/source.js` and validates extracted image formats in `src/ingest/extract.js`.
- Personal `.zip` and `instagram-*` folders are excluded via `.gitignore`. Never commit real export data.

## Attribution & License

MIT License. See [LICENSE](LICENSE) and [public/LICENSE.txt](public/LICENSE.txt).

Built upon the open-source [Afterscroll](https://github.com/salmanfaraj06/afterscroll) project by Salman Faraj (MIT License).
