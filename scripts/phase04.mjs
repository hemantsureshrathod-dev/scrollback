import assert from 'node:assert/strict';
import { summarize } from '../src/ingest/extract.js';
import { demoYear } from '../src/demo.js';
import { derive, storyFor } from '../src/slides.js';
import { redactData } from '../src/privacy/redact.js';
import { computeAwards } from '../src/awards.js';
import { composeLetter } from '../src/letter.js';
import { runChecks } from '../src/dev/checks.js';

const UTC = (y, m, d, h = 12, mi = 0) => Date.UTC(y, m, d, h, mi);
const makeRaw = (threads, extra = {}) => ({
  me: 'hemant',
  username: 'hemant_test',
  fullName: 'Hemant Rathod',
  bio: '',
  analysisMode: 'full',
  exportedAt: UTC(2026, 11, 31, 20, 0),
  threads,
  liked: [], watched: [], saved: [], comments: [], likedComments: [],
  storyViews: [], storyLikes: [], emojiReacts: [], polls: [], quizzes: [],
  postsViewed: [], adsViewed: [], links: [], searches: [], savedMusic: [],
  adCategories: [], places: [], posts: [], myStories: [], followers: [],
  following: [], unfollowed: [], closeFriends: [],
  ...extra,
});

const msg = (s, t, c = 'hello world', opts = {}) => ({
  s, t, c,
  reel: !!opts.reel,
  audio: !!opts.audio,
  photo: !!opts.photo,
  att: !!opts.att,
  r: opts.r || [],
});

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  PASS  ${name}`);
}

console.log('Running Phase 04 verification suite...');

test('1. Full-year archive: midnightPerson (1:1 only, ties), reelPartner (>top 8), wentQuiet, unexpected, comeback, streak', () => {
  const thMidnightGroup = {
    title: 'Night Owls Group',
    participants: ['hemant', 'a', 'b'],
    messages: Array.from({ length: 40 }, (_, i) => msg('a', UTC(2026, 2, 1 + (i % 10), 1, i), 'late group')),
  };
  const thMidnight1 = {
    title: 'Aria Chen',
    participants: ['hemant', 'Aria Chen'],
    messages: [
      ...Array.from({ length: 18 }, (_, i) => msg(i % 2 ? 'hemant' : 'Aria Chen', UTC(2026, i % 4, 5, 2, i), 'late chat')),
      ...Array.from({ length: 10 }, (_, i) => msg('hemant', UTC(2026, 5, 1 + i, 14, 0), 'day chat')),
    ],
  };
  // Heavy wentQuiet in Jan-Feb (90 msgs), silent Mar-Dec (>150d span, >60d quiet)
  const thQuiet = {
    title: 'Rohan <script>K',
    participants: ['hemant', 'Rohan K'],
    messages: Array.from({ length: 90 }, (_, i) => msg(i % 2 ? 'hemant' : 'Rohan K', UTC(2026, Math.floor(i / 45), (i % 25) + 1, 15), 'spring catchup')),
  };
  // Unexpected connection: 6 in Feb, 90 in Oct-Nov
  const thUnexpected = {
    title: 'Elena Vance-Montgomery-Longname',
    participants: ['hemant', 'Elena'],
    messages: [
      ...Array.from({ length: 6 }, (_, i) => msg('hemant', UTC(2026, 1, 10 + i, 16), 'early check')),
      ...Array.from({ length: 90 }, (_, i) => msg(i % 2 ? 'hemant' : 'Elena', UTC(2026, 9 + Math.floor(i / 45), (i % 25) + 1, 18), 'autumn spike')),
    ],
  };
  // Comeback across year boundary: 20 msgs in Nov 2025, 70d gap, 30 msgs in Feb-Mar 2026
  const thComeback = {
    title: 'Zane Mercer',
    participants: ['hemant', 'Zane Mercer'],
    messages: [
      ...Array.from({ length: 20 }, (_, i) => msg('hemant', UTC(2025, 10, 1 + i, 19), 'last year')),
      ...Array.from({ length: 30 }, (_, i) => msg(i % 2 ? 'hemant' : 'Zane Mercer', UTC(2026, 1, 10 + i * 2, 19), 'back again')),
    ],
  };
  // 8 larger text-only chats so #9 reelPartner sits outside top 8!
  const fillers = Array.from({ length: 8 }, (_, k) => ({
    title: `Filler ${k}`,
    participants: ['hemant', `f${k}`],
    messages: Array.from({ length: 120 }, (_, i) => msg('hemant', UTC(2026, 0 + (i % 11), 1 + (i % 20), 14), `filler ${k}`)),
  }));
  const thReels9 = {
    title: 'Reel Buddy #9',
    participants: ['hemant', 'Reel Buddy #9'],
    messages: [
      ...Array.from({ length: 12 }, (_, i) => msg('hemant', UTC(2026, 4, 1 + i, 20), '', { reel: true, att: true })),
      ...Array.from({ length: 15 }, (_, i) => msg('Reel Buddy #9', UTC(2026, 6, 1 + i, 20), '', { reel: true, att: true })),
    ],
  };
  // Streak with duplicate timestamps inside each day (35 days > all other threads)
  const thStreak = {
    title: 'Daily Friend',
    participants: ['hemant', 'Daily Friend'],
    messages: Array.from({ length: 35 }, (_, i) => [
      msg('hemant', UTC(2026, 3, 1 + i, 11, 0), 'streak'),
      msg('Daily Friend', UTC(2026, 3, 1 + i, 11, 0), 'dup ts'), // duplicate timestamp
    ]).flat(),
  };

  const sum = summarize(makeRaw([thMidnightGroup, thMidnight1, thQuiet, thUnexpected, thComeback, ...fillers, thReels9, thStreak]), { year: 2026, tz: 'UTC' });
  assert.equal(sum.midnightPerson?.name, 'Aria Chen');
  assert.equal(sum.midnightPerson?.count, 18);
  assert.equal(sum.reelPartner?.name, 'Reel Buddy #9');
  assert.equal(sum.reelPartner?.sent, 12);
  assert.equal(sum.reelPartner?.received, 15);
  assert.equal(sum.wentQuiet?.name, 'Rohan <script>K');
  assert.equal(sum.wentQuiet?.earlier, 90);
  assert.equal(sum.unexpected?.name, 'Elena Vance-Montgomery-Longname');
  assert.equal(sum.comeback?.name, 'Zane Mercer');
  assert.ok(sum.comeback?.gapDays >= 60);
  assert.equal(sum.streak?.days, 35);
  assert.equal(sum.streak?.startDate, '2026-04-01');
  assert.equal(sum.streak?.endDate, '2026-05-05');

  // Verify derived XSS escaping in slides
  const D = derive(sum);
  const cards = storyFor(D);
  const qCard = cards.find((c) => c.id === 'quiet');
  assert.ok(qCard);
  const qHtml = qCard.html(D);
  assert.ok(qHtml.includes('Rohan &lt;script&gt;K'));
  assert.ok(!qHtml.includes('<script>K'));
});

test('2. Timezone boundary check (UTC+5:30 shifts 19:00 UTC into 00:30 local midnight window)', () => {
  const th = {
    title: 'IST Night',
    participants: ['hemant', 'IST Night'],
    messages: Array.from({ length: 18 }, (_, i) => msg('hemant', UTC(2026, 2, 1 + i, 19, 0), 'ist late')),
  };
  const utcSum = summarize(makeRaw([th]), { year: 2026, tz: 'UTC' });
  const istSum = summarize(makeRaw([th]), { year: 2026, tz: 'Asia/Kolkata' });
  assert.equal(utcSum.midnightPerson, null);
  assert.equal(istSum.midnightPerson?.name, 'IST Night');
});

test('3. Partial-year & sparse export omits wentQuiet/unexpected and graceful sparse letter', () => {
  const th = {
    title: 'Short Export',
    participants: ['hemant', 'Short Export'],
    messages: Array.from({ length: 45 }, (_, i) => msg('hemant', UTC(2026, 1, 1 + (i % 14), 15), 'short span')),
  };
  const sum = summarize(makeRaw([th]), { year: 2026, tz: 'UTC' });
  assert.equal(sum.wentQuiet, null);
  assert.equal(sum.unexpected, null);
  assert.deepEqual(sum.emojiEvolution, []);
  const D = derive(sum);
  assert.ok(!storyFor(D).some((c) => c.id === 'awards'));
  assert.ok(D.letter?.paragraphs?.length >= 1);
  assert.ok(!/undefined|NaN|null/.test(JSON.stringify(D.letter)));
});

test('4. Unicode emoji sequences, ZWJ skin-tones, and PII sanitization in vocabEvolution', () => {
  const msgs = [];
  for (const mo of [0, 3]) {
    for (let i = 0; i < 24; i++) {
      msgs.push(msg('hemant', UTC(2026, mo, 1 + (i % 20), 14), 'coffeeshop espresso test@example.com +1 555 234 5678 👩‍💻 👍🏽 https://example.com/secret'));
    }
  }
  const sum = summarize(makeRaw([{ title: 'Emoji Friend', participants: ['hemant', 'Emoji Friend'], messages: msgs }]), { year: 2026, tz: 'UTC' });
  assert.equal(sum.emojiEvolution.length, 2);
  assert.ok(['👩‍💻', '👍🏽'].includes(sum.emojiEvolution[0].emoji));
  assert.equal(sum.vocabEvolution.length, 2);
  const allWords = sum.vocabEvolution.flatMap((q) => q.top.map((w) => w.w));
  assert.ok(allWords.includes('coffeeshop'));
  assert.ok(!allWords.some((w) => w.includes('example') || w.includes('555') || w.includes('secret')));
});

test('5. Deterministic ties across similarly named threads', () => {
  const makeT = (title) => ({
    title,
    participants: ['hemant', title],
    messages: Array.from({ length: 18 }, (_, i) => msg('hemant', UTC(2026, 1, 1 + i, 1, 0), 'hi')),
  });
  const sA = summarize(makeRaw([makeT('Sam Beta'), makeT('Sam Alpha')]), { year: 2026, tz: 'UTC' });
  const sB = summarize(makeRaw([makeT('Sam Alpha'), makeT('Sam Beta')]), { year: 2026, tz: 'UTC' });
  assert.equal(sA.midnightPerson?.name, 'Sam Alpha');
  assert.equal(sB.midnightPerson?.name, 'Sam Alpha');
});

test('6. Safe to Share redaction covers all Phase 04 fields, letter prose, awards, and vocab', () => {
  const D = derive(demoYear());
  const deck = storyFor(D);
  assert.equal(deck.length, 32); // All 32 cards present on rich synthetic demo!
  const R = redactData(D);
  assert.equal(R._redacted, true);
  assert.deepEqual(R.vocabEvolution, []);
  const sensitiveNames = ['Maya', 'Jonah', 'the flat', 'Sam', 'Noor', 'Dev', 'hemant', 'latenight'];
  const serialized = JSON.stringify({
    midnightPerson: R.midnightPerson,
    reelPartner: R.reelPartner,
    wentQuiet: R.wentQuiet,
    unexpected: R.unexpected,
    comeback: R.comeback,
    streak: R.streak,
    vocabEvolution: R.vocabEvolution,
    awards: R.awards,
    letter: R.letter,
  });
  for (const leak of sensitiveNames) {
    assert.ok(!serialized.toLowerCase().includes(leak.toLowerCase()), `Leak found: ${leak}`);
  }
  const safeDeck = storyFor(R);
  assert.ok(!safeDeck.some((c) => c.id === 'vocabEvo'));
  for (const check of runChecks(D)) {
    assert.ok(check.ok, `runChecks(D) failed: ${check.name} (${check.detail})`);
  }
  for (const check of runChecks(R)) {
    assert.ok(check.ok, `runChecks(R) failed: ${check.name} (${check.detail})`);
  }
});

test('7. Missing optional fields & large count stability (12k messages)', () => {
  const bigMsgs = Array.from({ length: 12000 }, (_, i) => msg(i % 2 ? 'hemant' : 'Heavy', UTC(2026, i % 12, (i % 27) + 1, i % 24), `word${i % 50} extra 😂`));
  const rawMin = {
    me: 'hemant',
    analysisMode: 'full',
    exportedAt: UTC(2026, 11, 31, 20, 0),
    threads: [{ title: 'Heavy', participants: ['hemant', 'Heavy'], messages: bigMsgs }],
    liked: [], watched: [], saved: [], comments: [], likedComments: [],
    storyViews: [], storyLikes: [], emojiReacts: [], polls: [], quizzes: [],
    postsViewed: [], adsViewed: [], links: [], searches: [], savedMusic: [],
    adCategories: [], places: [], posts: [], myStories: [], followers: [],
    following: [], unfollowed: [],
  };
  const sum = summarize(rawMin, { year: 2026, tz: 'UTC' });
  const D = derive(sum);
  assert.equal(D.totals.dmTotal, 12000);
  assert.ok(storyFor(D).length >= 5);
  assert.ok(computeAwards(D).length >= 1);
  assert.ok(composeLetter(D).paragraphs.length >= 1);
});

console.log(`All ${passed} Phase 04 test suites passed.`);
