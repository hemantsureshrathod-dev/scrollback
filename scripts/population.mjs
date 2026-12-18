// 300 random people with every setting drawn from a realistic range: how varied are the types?
// Usage: npm run population [-- count]
import { makeSource } from '../src/ingest/source.js';
import { load, defaultYear, summarize } from '../src/ingest/extract.js';
import { derive } from '../src/slides.js';
import { fakeExport } from '../src/dev/fakeExport.js';

const N = +process.argv[2] || 300;
let s = 7;
const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
const logU = (lo, hi) => Math.round(Math.exp(Math.log(lo) + r() * (Math.log(hi) - Math.log(lo)))) - 1; // skewed, like real usage
const names = new Map(), nouns = new Map();
for (let k = 0; k < N; k++) {
  // draws are tied together the way real usage is: saves and comments are a slice of likes, etc.
  const likes = logU(20, 40000), newFollows = logU(1, 600);
  const spec = {
    seed: k + 1, username: `person.${k}`, likes, saved: Math.round(likes * Math.exp(Math.log(0.005) + r() * Math.log(0.4 / 0.005))), stories: logU(1, 1500), posts: logU(1, 150),
    comments: Math.round(likes * Math.exp(Math.log(0.001) + r() * Math.log(0.15 / 0.001))),
    storyViews: logU(1, 8000), dms: logU(1, 60000), threads: 1 + logU(1, 200), groups: logU(1, 20), topShare: 0.04 + r() * 0.6,
    sentShare: 0.2 + r() * 0.6, reelsInSent: r() * 0.3, newFollows, newFollowers: Math.round((newFollows + 20) * Math.exp(Math.log(0.2) + r() * Math.log(25))), followers: 3000, following: 1500,
    peakHour: Math.floor(r() * 24), spread: 2 + r() * 5, weekend: r() < 0.15 ? 3 + r() * 5 : 1, spikeMonth: r() < 0.15 ? Math.floor(r() * 12) : -1, spike: 6,
    silentDays: r() < 0.2 ? 0.5 + r() * 0.45 : r() * 0.1, music: 0, searches: 0, ads: 0,
  };
  try {
    const raw = await load(makeSource(fakeExport(spec), ['x']), undefined, { analysisMode: 'full' });
    const D = derive(summarize(raw, { year: defaultYear(raw, 'UTC'), tz: 'UTC' }));
    { const k = D.archetype.name + (D.archetype.also ? ' + ' + D.archetype.also : ''); names.set(k, (names.get(k) || 0) + 1); }
    nouns.set(D.archetype.noun, (nouns.get(D.archetype.noun) || 0) + 1);
  } catch (e) { names.set(`CRASH ${e.message}`, (names.get(`CRASH ${e.message}`) || 0) + 1); }
}
const top = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${String(v).padStart(4)}  ${k}`).join('\n');
console.log(`${N} people → ${names.size} different names, ${nouns.size} different nouns`);
console.log(`most common name covers ${Math.round((Math.max(...names.values()) / N) * 100)}% of people\n\nnouns:\n${top(nouns, 30)}\n\nmost common names:\n${top(names, 12)}`);
