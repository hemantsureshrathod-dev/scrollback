// Runs the browser extractor in Node against an unzipped export folder (or a .zip) and prints what
// each card would get. Usage: node scripts/check.mjs <export folder|zip> [year] [time zone] [--compare file.json]
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { makeSource } from '../src/ingest/source.js';
import { load, years, defaultYear, summarize } from '../src/ingest/extract.js';

const [dir, y, tzArg] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const cmpAt = process.argv.indexOf('--compare');
const tz = tzArg || Intl.DateTimeFormat().resolvedOptions().timeZone;

const entries = new Map();
const walk = (d) => readdirSync(d).forEach((n) => {
  const p = join(d, n);
  if (statSync(p).isDirectory()) walk(p);
  else entries.set(`${dir.split('/').filter(Boolean).pop()}/${relative(dir, p)}`, { text: async () => readFileSync(p, 'utf8'), blob: async () => null });
});
walk(dir);

const t0 = performance.now();
const raw = await load(makeSource(entries, [dir]), undefined, { analysisMode: 'full' });
const year = +y || defaultYear(raw, tz);
const D = summarize(raw, { year, tz });
console.log(`read ${entries.size} files in ${Math.round(performance.now() - t0)} ms · you are "${raw.me}" · years`, years(raw, tz).slice(0, 4), '· showing', year, tz);
console.log(JSON.stringify({ days: D.days, totals: D.totals, peakHour: D.peakHour, quietHour: D.quietHour, nightShare: D.nightShare, busiestDay: D.busiestDay, busiestDmDay: D.busiestDmDay, windows: D.windows, first: D.firstMessage, top: D.threads[0]?.name, emoji: D.emoji.dm.slice(0, 3), words: D.words.slice(0, 5), creators: D.creators.liked.slice(0, 3), loyal: D.creators.loyal, tags: [D.tags.feed[0], D.tags.saved[0]], stories: D.storyMedia.length, posts: D.posts.length, ads: D.adCategories.length, music: D.music.length, silent: D.dmDaily.filter((n) => !n).length, dmDays: D.dmDaily.length }, null, 1));

if (cmpAt > 0) {
  const ref = JSON.parse(readFileSync(process.argv[cmpAt + 1], 'utf8'));
  const diffs = [];
  const cmp = (a, b, path) => {
    if (typeof a === 'object' && a && typeof b === 'object' && b) { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) cmp(a[k], b[k], `${path}.${k}`); return; }
    if (a !== b && !(a == null && b == null)) diffs.push(`${path}: python=${JSON.stringify(a)?.slice(0, 60)} js=${JSON.stringify(b)?.slice(0, 60)}`);
  };
  for (const k of ['totals', 'monthly', 'hourly', 'weekday', 'windows', 'peakHour', 'quietHour', 'nightShare', 'busiestDay', 'busiestDmDay', 'dmDaily', 'creators', 'tags', 'threads', 'groups', 'emoji', 'words', 'camera', 'storyMonths', 'searches', 'music', 'adCategories', 'places']) cmp(ref[k], D[k], k);
  console.log(`\n${diffs.length} differences from the Python extractor:\n` + diffs.slice(0, 60).join('\n'));
}
