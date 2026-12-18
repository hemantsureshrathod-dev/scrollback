import assert from 'node:assert/strict';
import { DEFAULT_THEME_ID, THEMES, THEME_LIST, resolveTheme, applyEdition } from '../src/config/themes.js';
import { DEFAULT_LANG, SUPPORTED_LANGS, DICTS, resolveLang, tDict } from '../src/i18n/strings.js';
import { POSTER_LAYOUTS, availablePosterMetrics, resolvePosterSelection, resolveSequence } from '../src/config/poster.js';
import { demoYear } from '../src/demo.js';
import { derive, repersonalise, storyFor } from '../src/slides.js';
import { redactData, safeFileStem } from '../src/privacy/redact.js';
import { summarize } from '../src/ingest/extract.js';
import { runChecks } from '../src/dev/checks.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  PASS  ${name}`);
}

const stripHtml = (s) => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

console.log('Running Phase 05 personalisation verification suite...');

test('1. Theme registry, synthetic preview safety & missing theme fallback', () => {
  assert.equal(THEME_LIST.length, 3);
  assert.deepEqual(Object.keys(THEMES), ['editorial', 'after-hours', 'memory-book']);
  for (const T of THEME_LIST) {
    assert.ok(T.name.en && T.name.hi);
    assert.ok(T.tagline.en && T.tagline.hi);
    assert.ok(Array.isArray(T.palette) && T.palette.length >= 5);
    assert.ok(T.preview.stat && T.preview.unit.en && T.preview.unit.hi);
  }
  assert.equal(resolveTheme(null).id, DEFAULT_THEME_ID);
  assert.equal(resolveTheme('').id, DEFAULT_THEME_ID);
  assert.equal(resolveTheme('non-existent-theme').id, DEFAULT_THEME_ID);
  assert.equal(resolveTheme('after-hours').id, 'after-hours');
  assert.equal(resolveTheme('memory-book').id, 'memory-book');

  const fakeNode = { dataset: {} };
  applyEdition(fakeNode, 'memory-book');
  assert.equal(fakeNode.dataset.edition, 'memory-book');
  applyEdition(fakeNode, 'broken-id');
  assert.equal(fakeNode.dataset.edition, 'editorial');
});

test('2. Localisation dictionary 100% key parity between English & Hinglish', () => {
  assert.deepEqual(SUPPORTED_LANGS, ['en', 'hi']);
  assert.equal(resolveLang('unknown'), DEFAULT_LANG);
  assert.equal(resolveLang('hi'), 'hi');

  function compareKeys(enObj, hiObj, path = '') {
    if (Array.isArray(enObj)) {
      assert.ok(Array.isArray(hiObj) && hiObj.length === enObj.length, `Array mismatch at ${path}`);
      return;
    }
    if (enObj && typeof enObj === 'object') {
      assert.ok(hiObj && typeof hiObj === 'object', `Object mismatch at ${path}`);
      const k1 = Object.keys(enObj).sort();
      const k2 = Object.keys(hiObj).sort();
      assert.deepEqual(k2, k1, `Keys differ at ${path}`);
      for (const k of k1) compareKeys(enObj[k], hiObj[k], `${path}.${k}`);
    } else if (typeof enObj === 'function') {
      assert.equal(typeof hiObj, 'function', `Expected function at ${path}`);
    } else {
      assert.equal(typeof hiObj, typeof enObj, `Type mismatch at ${path}`);
      if (typeof enObj === 'string') assert.ok(hiObj.trim().length > 0, `Empty string at ${path}`);
    }
  }
  compareKeys(DICTS.en, DICTS.hi, 'DICTS');
  assert.equal(Object.keys(DICTS.en.cardNames).length, 32);
  assert.equal(Object.keys(DICTS.hi.cardNames).length, 32);
});

test('3. All 32 cards render cleanly in English & Hinglish with zero undefined/NaN/translation errors', () => {
  for (const lang of ['en', 'hi']) {
    const D = derive(demoYear(), { lang });
    assert.equal(D._lang, lang);
    const cards = storyFor(D);
    assert.equal(cards.length, 32, `Expected 32 cards in ${lang}`);
    for (const c of cards) {
      const html = c.html(D);
      const txt = stripHtml(html);
      assert.ok(txt.length > 0, `Empty render on ${c.id} (${lang})`);
      assert.ok(!/\b(undefined|NaN|Infinity)\b/.test(txt), `Invalid value on ${c.id} (${lang}): ${txt}`);
    }
    for (const chk of runChecks(D)) {
      assert.ok(chk.ok, `runChecks failed in ${lang}: ${chk.name}`);
    }
  }
});

test('4. Dynamic Hinglish switching & sparse/long-text export resilience', () => {
  const longThread = {
    title: 'Aarav Vardhan Singhania-Chatterjee Longest Name',
    participants: ['hemant', 'Aarav'],
    messages: Array.from({ length: 30 }, (_, i) => ({
      s: i % 2 ? 'hemant' : 'Aarav',
      t: Date.UTC(2026, 2, 1 + (i % 20), 19, 15),
      c: 'ekdum badiya bhai kal milte hain 😂😂😂',
      reel: i % 2 === 0,
      att: i % 2 === 0,
      r: [],
    })),
  };
  const sparseRaw = {
    me: 'hemant', username: 'hemant_sparse', fullName: 'Hemant', bio: '',
    analysisMode: 'full',
    exportedAt: Date.UTC(2026, 11, 31, 12, 0),
    threads: [longThread],
    liked: [], watched: [], saved: [], comments: [], likedComments: [],
    storyViews: [], storyLikes: [], emojiReacts: [], polls: [], quizzes: [],
    postsViewed: [], adsViewed: [], links: [], searches: [], savedMusic: [],
    adCategories: [], places: [], posts: [], myStories: [], followers: [],
    following: [], unfollowed: [], closeFriends: [],
  };
  const sum = summarize(sparseRaw, { year: 2026, tz: 'Asia/Kolkata' });
  const Den = derive(sum, { lang: 'en' });
  const Dhi = repersonalise(Den, { lang: 'hi' });
  assert.notEqual(Den.letter.paragraphs[0], Dhi.letter.paragraphs[0]);
  assert.ok(Dhi.midnightPerson?.name === longThread.title); // Source names untouched by translation!
  const avail = availablePosterMetrics(Dhi, 'hi');
  assert.ok(!avail.some((m) => m.id === 'posts' || m.id === 'topCreator'));
  for (const c of storyFor(Dhi)) {
    const txt = stripHtml(c.html(Dhi));
    assert.ok(!/\b(undefined|NaN|Infinity)\b/.test(txt), `Bad token on sparse ${c.id}`);
  }
});

test('5. Poster layouts (numbers max 8, personality max 4, memory max 6) & metric selection', () => {
  const D = derive(demoYear(), { lang: 'hi' });
  const allAvail = availablePosterMetrics(D, 'hi');
  assert.ok(allAvail.length >= 10);
  const tooMany = allAvail.map((m) => m.id);

  for (const [lay, expectedMax] of [['numbers', 8], ['personality', 4], ['memory', 6]]) {
    assert.ok(POSTER_LAYOUTS.includes(lay));
    const sel = resolvePosterSelection(D, { layout: lay, metrics: tooMany }, 'hi');
    assert.equal(sel.layout, lay);
    assert.equal(sel.max, expectedMax);
    assert.equal(sel.items.length, expectedMax, `Expected cap ${expectedMax} for ${lay}`);

    const customD = repersonalise(D, { poster: { layout: lay, metrics: sel.selectedIds } });
    const summarySlide = storyFor(customD).find((s) => s.id === 'summary');
    const html = summarySlide.html(customD);
    assert.ok(html.includes(`layout-${lay}`), `Missing layout-${lay} class`);
  }

  // Fallback on invalid layout name
  const fallback = resolvePosterSelection(D, { layout: 'invalid-layout' }, 'en');
  assert.equal(fallback.layout, 'numbers');
});

test('6. Story sequence customisation keeps cover & summary bookends and restores cleanly', () => {
  const D = derive(demoYear());
  const all = storyFor(D);
  assert.equal(resolveSequence(all, null).length, all.length);
  const subset = resolveSequence(all, ['midnight', 'streak', 'awards', 'letter']);
  assert.deepEqual(subset.map((s) => s.id), ['cover', 'midnight', 'streak', 'awards', 'letter', 'summary']);
});

test('7. Privacy redaction across Hinglish letter, awards, poster metrics, and filenames', () => {
  const D = derive(demoYear(), { lang: 'hi', poster: { layout: 'memory', metrics: ['likes', 'topCreator', 'dmTotal'] } });
  const R = redactData(D);
  assert.equal(R._lang, 'hi');
  assert.equal(R._redacted, true);
  assert.equal(safeFileStem(D, true), `scrollback-${D.year}`);
  assert.notEqual(safeFileStem(D, false), safeFileStem(D, true));

  const leaks = ['Maya', 'Jonah', 'the flat', 'Sam', 'Noor', 'Dev', 'latenight.recipes', 'the.daily.sketch'];
  const summarySlide = storyFor(R).find((s) => s.id === 'summary');
  const fullSafeDump = JSON.stringify({
    letter: R.letter,
    awards: R.awards,
    posterHtml: summarySlide.html(R),
  });
  for (const name of leaks) {
    assert.ok(!fullSafeDump.toLowerCase().includes(name.toLowerCase()), `Privacy leak in Hinglish export: ${name}`);
  }
});

console.log(`All ${passed} Phase 05 verification suites passed.`);
