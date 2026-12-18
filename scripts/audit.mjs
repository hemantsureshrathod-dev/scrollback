// Cross-checks the numbers a story would show against each other and against what each card lists.
// Usage: node scripts/audit.mjs <unzipped export folder> [year] [time zone]
// Exits non-zero when a check fails. Works on the demo year too: node scripts/audit.mjs --demo
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { makeSource } from '../src/ingest/source.js';
import { load, defaultYear, summarize } from '../src/ingest/extract.js';
import { derive, storyFor, slides } from '../src/slides.js';
import { demoYear } from '../src/demo.js';

const args = process.argv.slice(2);
let data;
if (args[0] === '--demo') data = demoYear();
else {
  const [dir, y, tzArg] = args;
  const tz = tzArg || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const entries = new Map();
  const walk = (d) => readdirSync(d).forEach((n) => {
    const p = join(d, n);
    if (statSync(p).isDirectory()) walk(p);
    else entries.set(`x/${relative(dir, p)}`, { text: async () => readFileSync(p, 'utf8'), blob: async () => null });
  });
  walk(dir);
  const raw = await load(makeSource(entries, [dir]), undefined, { analysisMode: 'full' });
  data = summarize(raw, { year: +y || defaultYear(raw, tz), tz });
}
const D = derive(data);
const t = D.totals;
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const results = [];
const check = (name, ok, detail) => results.push({ name, ok: !!ok, detail });

// ---- totals agree with their breakdowns
check('likes = reels liked + posts liked', t.likes === t.reelsLiked + t.postsLiked, `${t.likes} vs ${t.reelsLiked}+${t.postsLiked}`);
check('messages = sent + received', t.dmTotal === t.dmSent + t.dmReceived, `${t.dmTotal} vs ${t.dmSent}+${t.dmReceived}`);
check('daily messages add up to the total', sum(D.dmDaily) === t.dmTotal, `${sum(D.dmDaily)} vs ${t.dmTotal}`);
check('story months add up to stories posted', sum(D.storyMonths) === t.stories, `${sum(D.storyMonths)} vs ${t.stories}`);
check('monthly likes add up to likes', sum(D.monthly.map((m) => m.likes)) === t.likes, `${sum(D.monthly.map((m) => m.likes))} vs ${t.likes}`);
check('monthly messages add up to messages', sum(D.monthly.map((m) => m.dms)) === t.dmTotal, `${sum(D.monthly.map((m) => m.dms))} vs ${t.dmTotal}`);
check('hourly totals add up to all events', sum(D.hourly.map((h) => h.all)) === D.allEvents, `${sum(D.hourly.map((h) => h.all))} vs ${D.allEvents}`);
check('one entry per day in the message calendar', D.dmDaily.length === D.days, `${D.dmDaily.length} vs ${D.days}`);
check('active days within the year', t.activeDays <= D.days, `${t.activeDays} of ${D.days}`);
check('posts listed = posts counted', D.posts.length === t.posts, `${D.posts.length} listed vs ${t.posts} counted`);
check('chat count covers every chat listed', t.threads >= D.threads.length, `${t.threads} vs ${D.threads.length}`);
if (D.threads.length) {
  check('top chat is the biggest', D.threads.every((x) => x.total <= D.top.total));
  check('each chat: sent + received = total', D.threads.every((x) => x.sent + x.received === x.total), D.threads.filter((x) => x.sent + x.received !== x.total).map((x) => x.name).join(', '));
  check('top chat share under 100%', D.topShare <= 1, D.topShare);
  check('group count covers group chats listed', D.groups >= D.threads.filter((x) => x.group).length);
}
check('reels sent within messages sent', t.reelsSent <= t.dmSent, `${t.reelsSent} vs ${t.dmSent}`);
check('late-night messages within messages sent', t.lateNightSent <= t.dmSent);
check('night share is a fraction', D.nightShare >= 0 && D.nightShare <= 1, D.nightShare);
check('peak hour is the busiest hour', D.hourly.every((h) => h.all <= D.hourly[D.peakHour].all));
check('busiest message day matches the calendar', !D.busiestDmDay || D.busiestDmDay.n === Math.max(...D.dmDaily), `${D.busiestDmDay?.n} vs ${Math.max(...D.dmDaily)}`);
check('creator ranking is sorted', D.creators.liked.every((c, i, a) => !i || a[i - 1].count >= c.count));
check('top creator likes within total likes', !D.creators.liked[0] || D.creators.liked[0].count <= t.likes);
check('emoji ranking is sorted', D.emoji.dm.every((c, i, a) => !i || a[i - 1].count >= c.count));
check('word ranking is sorted', D.words.every((c, i, a) => !i || a[i - 1].count >= c.count));
check('new followers within followers', !D.profile.followers || D.profile.newFollowers <= D.profile.followers, `${D.profile.newFollowers} of ${D.profile.followers}`);
check('new follows within following', !D.profile.following || D.profile.newFollows <= D.profile.following, `${D.profile.newFollows} of ${D.profile.following}`);
check('songs counted = songs listed or more', (t.musicSaved ?? D.music.length) >= D.music.length);
check('searches counted = searches listed or more', (t.searches ?? D.searches.length) >= D.searches.length);

// ---- every number a card prints next to a list matches that list
const story = storyFor(D);
const strip = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
for (const s of story) {
  const html = s.html(D);
  const text = strip(html);
  if (s.id === 'posts') {
    const shown = (html.match(/class="post"/g) || []).length;
    check(`posts card shows every post it counts (or says which)`, shown === t.posts || /latest|newest|most recent/i.test(text), `says ${t.posts}, shows ${shown}`);
  }
  if (s.id === 'music') {
    const shown = (html.match(/<li>/g) || []).length;
    const said = +(text.match(/(\d+) saved/)?.[1] || shown);
    check('music card count matches', said === (t.musicSaved ?? D.music.length) && (shown === said || /latest|newest/i.test(text)), `says ${said}, shows ${shown}, really ${t.musicSaved}`);
  }
  if (s.id === 'searches') {
    const shown = (html.match(/<li>/g) || []).length + 1;
    const said = +(text.match(/(\d+) searches/)?.[1] || shown);
    check('search card count matches', shown === said || /latest|most recent \d|of \d/i.test(text), `says ${said}, shows ${shown}`);
  }
  if (s.id === 'type') {
    check('type line agrees with the numbers', !(/barely post/.test(text) && D.posted >= 40), D.archetype.name);
  }
  check(`${s.id}: no NaN, undefined or Infinity`, !/NaN|undefined|Infinity|\[object/.test(text), text.match(/.{0,30}(NaN|undefined|Infinity|\[object).{0,30}/)?.[0]);
}

const bad = results.filter((r) => !r.ok);
for (const r of results) console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.name}${!r.ok && r.detail != null ? `  (${r.detail})` : ''}`);
console.log(`\n${results.length - bad.length}/${results.length} passed · cards: ${story.map((s) => s.id).join(' ')}`);
console.log(`left out: ${slides.filter((s) => !story.includes(s)).map((s) => s.id).join(' ') || 'none'}`);
process.exit(bad.length ? 1 : 0);
