import assert from 'node:assert/strict';
import { ZipWriter, BlobWriter, TextReader } from '@zip.js/zip.js';
import { makeSource, zipSource, fileSource, MAX_ARCHIVE_ENTRIES } from '../src/ingest/source.js';
import { ANALYSIS_MODES, isMessagePath, load, summarize } from '../src/ingest/extract.js';
import { derive, storyFor } from '../src/slides.js';
import { redactData, safeFileStem } from '../src/privacy/redact.js';
import { composeLetter } from '../src/letter.js';

let passed = 0;
function test(name, fn) {
  return Promise.resolve(fn()).then(() => {
    passed++;
    console.log(`  PASS  ${name}`);
  });
}

console.log('Running Phase 08 pre-release security, privacy & archive-safety suite...');

await test('1. isMessagePath handles backslashes, mixed case, ambiguous names & nested message dirs', () => {
  for (const p of [
    'inst\\your_instagram_activity\\messages\\inbox\\a\\message_1.json',
    'inst/Messages/Direct/thread_1/secret.json',
    'inst/chat_history/dm_export.json',
    'inst/e2ee/thread_9/data.json',
    'inst/your_instagram_activity/custom_message_dump.json',
    'inst/your_instagram_activity/messages/inbox/a/photos/pic.jpg',
  ]) {
    assert.equal(isMessagePath(p), true, `Expected isMessagePath=true for ${p}`);
  }
  for (const safe of [
    'inst/your_instagram_activity/likes/liked_posts.json',
    'inst/your_instagram_activity/saved/saved_posts.json',
    'inst/your_instagram_activity/media/stories.json',
    'inst/connections/followers_and_following/following.json',
  ]) {
    assert.equal(isMessagePath(safe), false, `Expected isMessagePath=false for ${safe}`);
  }
});

await test('2. Malformed/corrupted ZIP header fails gracefully with zip/crash error without hanging', async () => {
  const badZip = new File([new Uint8Array([0x00, 0x11, 0x22, 0x33, 0x44, 0x55])], 'corrupt.zip', { type: 'application/zip' });
  await assert.rejects(zipSource([badZip]), (err) => err instanceof Error);
});

await test('3. fileSource enforces MAX_ARCHIVE_ENTRIES safety limit', () => {
  const fakeFile = new File(['{}'], 'x.json', { type: 'application/json' });
  const oversizedItems = Array.from({ length: MAX_ARCHIVE_ENTRIES + 1 }, (_, i) => ({ path: `p/${i}.json`, file: fakeFile }));
  assert.throws(() => fileSource(oversizedItems), (err) => err?.code === 'limit');
});

await test('4. Untrusted XSS/HTML payloads in archive fields are escaped in all 32 cards & redacted in Safe to Share', async () => {
  const xssName = '<img src=x onerror=alert(1)>';
  const xssSearch = 'javascript:alert(1)<script>bad()</script>';
  const entries = new Map([
    ['p/personal_information/personal_information/personal_information.json', {
      async text() { return JSON.stringify({ profile_user: [{ string_map_data: { Username: { value: xssName }, Name: { value: xssName } } }] }); },
      async blob() { return null; },
    }],
    ['p/your_instagram_activity/likes/liked_posts.json', {
      async text() {
        return JSON.stringify(Array.from({ length: 25 }, (_, i) => ({
          title: `creator_${i % 3}`,
          string_list_data: [{ href: `https://instagram.com/p/${i}/`, timestamp: Math.floor(Date.UTC(2026, i % 12, 5, 20) / 1000) }],
        })));
      },
      async blob() { return null; },
    }],
    ['p/logged_information/recent_searches/word_or_phrase_searches.json', {
      async text() {
        return JSON.stringify({ searches_word: [{ string_map_data: { Search: { value: xssSearch }, Time: { timestamp: Math.floor(Date.UTC(2026, 4, 2) / 1000) } } }] });
      },
      async blob() { return null; },
    }],
    ['p/your_instagram_activity/messages/inbox/t1/message_1.json', {
      async text() {
        return JSON.stringify({
          title: xssName,
          participants: [{ name: xssName }, { name: 'Friend <svg onload=alert(1)>' }],
          messages: Array.from({ length: 25 }, (_, i) => ({
            sender_name: i % 2 ? xssName : 'Friend <svg onload=alert(1)>',
            timestamp_ms: Date.UTC(2026, 5, 1 + i, 1),
            content: `hello ${xssSearch} 😂`,
          })),
        });
      },
      async blob() { return null; },
    }],
  ]);

  const raw = await load(makeSource(entries), () => {}, { analysisMode: ANALYSIS_MODES.FULL });
  const sum = summarize(raw, { year: 2026, tz: 'UTC', analysisMode: ANALYSIS_MODES.FULL });
  const D = derive(sum, { lang: 'en' });
  const slides = storyFor(D);
  for (const s of slides) {
    const html = s.html(D);
    assert.ok(!html.includes('<img src=x onerror='), `Unescaped XSS img tag in slide ${s.id}`);
    assert.ok(!html.includes('<script>bad()</script>'), `Unescaped <script> tag in slide ${s.id}`);
    assert.ok(!html.includes('<svg onload='), `Unescaped <svg onload> tag in slide ${s.id}`);
  }

  // Verify Safe to Share redacts all identifiers & filenames
  const safe = redactData(D);
  assert.equal(safeFileStem(safe, true), 'scrollback-2026');
  for (const s of slides) {
    const safeHtml = s.html(safe);
    assert.ok(!safeHtml.includes('onerror=alert'), `Safe to Share leaked username in ${s.id}`);
    assert.ok(!safeHtml.includes('bad()'), `Safe to Share leaked search/msg in ${s.id}`);
  }

  // Verify Year-End Letter never exposes names, handles, or searches even when unredacted
  const letterEn = composeLetter(D, { lang: 'en' });
  const letterHi = composeLetter(D, { lang: 'hi' });
  for (const l of [letterEn, letterHi]) {
    const txt = JSON.stringify(l);
    assert.ok(!txt.includes('onerror=alert') && !txt.includes('bad()') && !txt.includes('Friend'));
  }
});

await test('5. Real ZipWriter archive with malformed JSON entry degrades gracefully without crashing', async () => {
  const bw = new BlobWriter();
  const zw = new ZipWriter(bw);
  await zw.add('inst/personal_information/personal_information/personal_information.json', new TextReader('{BROKEN_JSON'));
  await zw.add('inst/your_instagram_activity/likes/liked_posts.json', new TextReader(JSON.stringify(
    Array.from({ length: 25 }, (_, i) => ({ title: 'c1', string_list_data: [{ href: `https://instagram.com/p/${i}/`, timestamp: Math.floor(Date.UTC(2026, 2, 1 + i) / 1000) }] }))
  )));
  const zf = new File([await zw.close()], 'partial-bad-json.zip');
  const src = await zipSource([zf]);
  const raw = await load(src, () => {}, { analysisMode: ANALYSIS_MODES.CONTENT_ONLY });
  assert.equal(raw.liked.length, 25);
  await src.close();
});

console.log(`\nAll ${passed} Phase 08 security & reliability suites passed.`);
