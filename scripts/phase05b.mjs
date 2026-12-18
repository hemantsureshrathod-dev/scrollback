import assert from 'node:assert/strict';
import { ANALYSIS_MODES, resolveAnalysisMode, isMessagePath, load, years, defaultYear, summarize, attachMedia } from '../src/ingest/extract.js';
import { makeSource } from '../src/ingest/source.js';
import { demoYear } from '../src/demo.js';
import { derive, storyFor } from '../src/slides.js';
import { availablePosterMetrics, resolvePosterSelection } from '../src/config/poster.js';
import { runChecks } from '../src/dev/checks.js';

let passed = 0;
function test(name, fn) {
  return Promise.resolve(fn()).then(() => {
    passed++;
    console.log(`  PASS  ${name}`);
  });
}

const stripHtml = (s) => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

function buildInstrumentedArchive({ includeNonMessages = true, includeMessages = true } = {}) {
  const reads = [];
  const entries = new Map();
  const addJson = (path, obj, isSentinel = false) => {
    entries.set(path, {
      async text() {
        reads.push({ path, kind: 'text', isSentinel });
        return JSON.stringify(obj);
      },
      async blob() {
        reads.push({ path, kind: 'blob', isSentinel });
        return null;
      },
    });
  };

  if (includeNonMessages) {
    addJson('x/personal_information/personal_information/personal_information.json', {
      profile_user: [{ string_map_data: { Username: { value: 'sentinel_user_99' }, Name: { value: 'Hemant Test' } } }],
    });
    const likes = Array.from({ length: 35 }, (_, i) => ({
      title: `creator_${i % 5}`,
      string_list_data: [{ href: `https://instagram.com/reel/abc${i}/`, timestamp: Math.floor(Date.UTC(2026, i % 6, 10, 22) / 1000) }],
    }));
    addJson('x/your_instagram_activity/likes/liked_posts.json', { likes_media_likes: likes });
    const saved = Array.from({ length: 65 }, (_, i) => ({
      title: `saved_${i % 4}`,
      string_map_data: { 'Saved on': { timestamp: Math.floor(Date.UTC(2026, i % 6, 12, 20) / 1000), href: `https://instagram.com/p/s${i}/` } },
    }));
    addJson('x/your_instagram_activity/saved/saved_posts.json', { saved_saved_media: saved });
    addJson('x/your_instagram_activity/saved/saved_music.json', [
      { timestamp: Math.floor(Date.UTC(2026, 3, 5) / 1000), label_values: [{ label: 'Title', value: 'Night Track' }, { label: 'Artist', value: 'Local Synth' }] },
      { timestamp: Math.floor(Date.UTC(2026, 4, 5) / 1000), label_values: [{ label: 'Title', value: 'Second Track' }, { label: 'Artist', value: 'Indie Band' }] },
      { timestamp: Math.floor(Date.UTC(2026, 5, 5) / 1000), label_values: [{ label: 'Title', value: 'Third Track' }, { label: 'Artist', value: 'Dream Pop' }] },
    ]);
    addJson('x/logged_information/recent_searches/word_or_phrase_searches.json', {
      searches_keyword: [
        { string_map_data: { Search: { value: 'SENTINEL_SECRET_SEARCH' }, Time: { timestamp: Math.floor(Date.UTC(2026, 5, 1) / 1000) } } },
        { string_map_data: { Search: { value: 'coffee brew guide' }, Time: { timestamp: Math.floor(Date.UTC(2026, 5, 2) / 1000) } } },
        { string_map_data: { Search: { value: 'monsoon trek pune' }, Time: { timestamp: Math.floor(Date.UTC(2026, 5, 3) / 1000) } } },
      ],
    });
    addJson('x/your_instagram_activity/media/stories.json', {
      ig_stories: Array.from({ length: 18 }, (_, i) => ({ uri: `media/stories/st_${i}.jpg`, creation_timestamp: Math.floor(Date.UTC(2026, i % 6, 8) / 1000) })),
    });
  }

  if (includeMessages) {
    const msgs = Array.from({ length: 24 }, (_, i) => ({
      sender_name: i % 2 ? 'Hemant Test' : 'SENTINEL_PARTNER_ALICE',
      timestamp_ms: Date.UTC(2026, 2, 1 + (i % 15), 1, 10 + i),
      content: i === 0 ? 'SENTINEL_PRIVATE_DM_QUOTE_NEVER_READ' : 'secret late night ping 😭',
    }));
    addJson('x/your_instagram_activity/messages/inbox/alice_123/message_1.json', {
      title: 'SENTINEL_PARTNER_ALICE',
      participants: [{ name: 'SENTINEL_PARTNER_ALICE' }, { name: 'Hemant Test' }],
      messages: msgs,
    }, true);
    addJson('x/your_instagram_activity/messages/archived_threads/bob_456/message_1.json', {
      title: 'SENTINEL_ARCHIVED_BOB',
      participants: [{ name: 'SENTINEL_ARCHIVED_BOB' }, { name: 'Hemant Test' }],
      messages: msgs,
    }, true);
    addJson('x/your_instagram_activity/messages/e2ee_cutover/carol/message_1.json', {
      title: 'SENTINEL_E2EE_CAROL',
      participants: [{ name: 'SENTINEL_E2EE_CAROL' }, { name: 'Hemant Test' }],
      messages: msgs,
    }, true);
    addJson('x/your_instagram_activity/messages/secret_conversations.json', { secret: true }, true);
    entries.set('x/your_instagram_activity/messages/inbox/alice_123/photos/dm_pic.jpg', {
      async text() { reads.push({ path: 'dm_pic.jpg', kind: 'text', isSentinel: true }); return ''; },
      async blob() { reads.push({ path: 'dm_pic.jpg', kind: 'blob', isSentinel: true }); return new Blob(['x'], { type: 'image/jpeg' }); },
    });
  }

  return { src: makeSource(entries, ['instagram-test.zip']), reads };
}

console.log('Running Phase 05B verification & privacy instrumentation suite...');

await test('1. Content Only is default & isMessagePath catches all message structures', () => {
  assert.equal(resolveAnalysisMode(), ANALYSIS_MODES.CONTENT_ONLY);
  assert.equal(resolveAnalysisMode(undefined), ANALYSIS_MODES.CONTENT_ONLY);
  assert.equal(resolveAnalysisMode('bogus'), ANALYSIS_MODES.CONTENT_ONLY);
  assert.equal(resolveAnalysisMode('full'), ANALYSIS_MODES.FULL);

  for (const p of [
    'x/your_instagram_activity/messages/inbox/a/message_1.json',
    'messages/archived_threads/b/message_1.json',
    'messages/e2ee_cutover/c/message_2.json',
    'messages/message_requests/d/message_1.json',
    'messages/filtered_threads/e/message_1.json',
    'messages/secret_conversations.json',
    'inbox/friend/message_3.json',
    'messages/inbox/a/photos/pic.jpg',
  ]) {
    assert.ok(isMessagePath(p), `Should classify as message path: ${p}`);
  }
  assert.ok(!isMessagePath('x/your_instagram_activity/likes/liked_posts.json'));
  assert.ok(!isMessagePath('x/your_instagram_activity/media/stories.json'));
});

await test('2. Instrumented ingestion: Content Only NEVER reads, parses, or decodes message files/attachments', async () => {
  const { src, reads } = buildInstrumentedArchive({ includeNonMessages: true, includeMessages: true });
  // Also override json() spy cleanly by monitoring reads array!
  const raw = await load(src); // Default Content Only!
  const sentinelReads = reads.filter((r) => r.isSentinel || isMessagePath(r.path));
  assert.equal(sentinelReads.length, 0, `Message entries were read in Content Only mode: ${JSON.stringify(sentinelReads)}`);
  assert.equal(raw.analysisMode, ANALYSIS_MODES.CONTENT_ONLY);
  assert.equal(raw.threads.length, 0);
  assert.ok(raw.skippedMessages >= 4);

  const data = summarize(raw, { year: 2026, tz: 'UTC' });
  assert.equal(data.totals.dmTotal, 0);
  assert.equal(data.totals.likes, 35);
  assert.equal(data.totals.saved, 65);
  assert.equal(data.totals.stories, 18);
  assert.equal(data.music.length, 3);
  assert.equal(data.searches.length, 3);
  assert.equal(data.midnightPerson, null);
  assert.equal(data.streak, null);

  // Confirm attachMedia skips message attachment URI if manually injected
  data.storyMedia.push({ uri: 'x/your_instagram_activity/messages/inbox/alice_123/photos/dm_pic.jpg', src: null, date: 'Jan 01' });
  await attachMedia(raw, data);
  assert.equal(reads.filter((r) => r.isSentinel).length, 0);

  const D = derive(data, { lang: 'en' });
  const cards = storyFor(D);
  const ids = cards.map((c) => c.id);
  for (const dmCard of ['first', 'inbox', 'person', 'midnight', 'timing', 'streak', 'quiet', 'unexpected', 'comeback', 'reels', 'emojiEvo', 'vocabEvo', 'language', 'textage']) {
    assert.ok(!ids.includes(dmCard), `DM card ${dmCard} appeared in Content Only mode!`);
  }
  assert.ok(ids.includes('likes') && ids.includes('stories') && ids.includes('awards') && ids.includes('letter') && ids.includes('summary'));
  assert.ok(D.awards.some((a) => a.id === 'saver') && D.awards.some((a) => a.id === 'stories'));
  const posterMetrics = availablePosterMetrics(D).map((m) => m.id);
  assert.ok(!posterMetrics.includes('dmTotal') && !posterMetrics.includes('reelsTraded') && !posterMetrics.includes('streak'));
  assert.ok(posterMetrics.includes('likes') && posterMetrics.includes('saved') && posterMetrics.includes('stories'));
});

await test('3. Explicit Full Experience reads messages cleanly and restores all messaging metrics', async () => {
  const { src, reads } = buildInstrumentedArchive({ includeNonMessages: true, includeMessages: true });
  const raw = await load(src, () => {}, { analysisMode: ANALYSIS_MODES.FULL });
  assert.equal(raw.analysisMode, ANALYSIS_MODES.FULL);
  assert.ok(reads.some((r) => r.isSentinel && r.path.includes('inbox/alice_123')));
  assert.equal(raw.threads.length, 1);

  const data = summarize(raw, { year: 2026, tz: 'UTC', analysisMode: ANALYSIS_MODES.FULL });
  assert.equal(data.totals.dmTotal, 24);
  assert.equal(data.midnightPerson?.name, 'SENTINEL_PARTNER_ALICE');
});

await test('4. Messages-only archive under Content Only skips all message reads gracefully', async () => {
  const { src, reads } = buildInstrumentedArchive({ includeNonMessages: false, includeMessages: true });
  const raw = await load(src, () => {}, { analysisMode: ANALYSIS_MODES.CONTENT_ONLY });
  assert.equal(reads.length, 0, 'Messages-only archive triggered unexpected file reads');
  assert.equal(raw.threads.length, 0);
  assert.ok(raw.skippedMessages > 0);
  assert.equal(years(raw, 'UTC').filter((y) => y.n >= 20).length, 0);
});

await test('5. Year-End Letter NEVER exposes names, usernames, message quotes, or searches (even with Safe to Share OFF!)', () => {
  for (const mode of ['content-only', 'full']) {
    for (const lang of ['en', 'hi']) {
      const D = derive(demoYear(mode), { lang });
      assert.equal(D._redacted, undefined); // Safe to Share is NOT applied here!
      const letterSlide = storyFor(D).find((s) => s.id === 'letter');
      assert.ok(letterSlide);
      const html = letterSlide.html(D);
      const text = stripHtml(html);

      const forbidden = ['Maya', 'Jonah', 'the flat', 'Sam', 'Noor', 'Dev', 'lena.marlow', 'Lena', 'pasta al limone', 'HAPPY NEW YEAR', 'latenight.recipes'];
      for (const word of forbidden) {
        assert.ok(!text.toLowerCase().includes(word.toLowerCase()), `Forbidden identifier "${word}" leaked into unredacted ${mode} ${lang} letter: ${text}`);
      }
      assert.ok(text.includes('With love,') && text.includes('ScrollBack.'), `Missing closing signature in ${lang}`);
      if (mode === 'content-only') {
        assert.ok(!/\bmessages?\b|\breels?\b|\bthreads?\b|\bstreak\b/i.test(text), `Content Only ${lang} letter referenced messaging copy: ${text}`);
      }
    }
  }
});

await test('6. Content Only & Full Experience demo modes pass full audit checks across EN & HI & 3 poster layouts', () => {
  for (const mode of ['content-only', 'full']) {
    for (const lang of ['en', 'hi']) {
      const D = derive(demoYear(mode), { lang });
      for (const c of runChecks(D)) {
        assert.ok(c.ok, `${mode}/${lang} check failed: ${c.name} (${c.detail})`);
      }
      for (const layout of ['numbers', 'personality', 'memory']) {
        const sel = resolvePosterSelection(D, { layout }, lang);
        assert.ok(sel.items.length >= 1 && sel.items.length <= sel.max);
      }
    }
  }
});

console.log(`All ${passed} Phase 05B verification suites passed.`);
