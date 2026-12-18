import assert from 'node:assert/strict';
import { demoYear } from '../src/demo.js';
import { derive, storyFor, slides } from '../src/slides.js';
import { tDict } from '../src/i18n/strings.js';
import { detectShareSupport, isPublicShareOrigin } from '../src/share.js';
import { normalizePublicHttpsUrl } from '../src/config/brand.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  PASS  ${name}`);
}

console.log('Running Phase 08C player responsiveness, terminology & native sharing suite...');

test('1. Default story sequence prioritizes familiar Content Only stats first', () => {
  const cIds = storyFor(derive(demoYear('content-only'))).map((s) => s.id);
  assert.equal(cIds[0], 'cover');
  assert.equal(cIds[1], 'likes');
  assert.equal(cIds[2], 'creators');
  assert.equal(cIds[3], 'tags');
  assert.equal(cIds[4], 'clock');
  assert.equal(cIds[5], 'year');
  assert.equal(cIds.at(-1), 'summary');
  assert.equal(cIds.at(-2), 'letter');
  assert.equal(slides.length, 32);
});

test('2. Audience-friendly headings, Top 5 creator cap, Comments Made & Share my Wrapped button render in EN & HI', () => {
  for (const lang of ['en', 'hi']) {
    const D = derive(demoYear('full'), { lang });
    const deck = storyFor(D);
    const likesHtml = deck.find((s) => s.id === 'likes').html(D);
    assert.ok(likesHtml.includes('Total Likes'));
    assert.ok(likesHtml.includes(lang === 'hi' ? 'comments kiye' : 'comments made'));

    const creatorsHtml = deck.find((s) => s.id === 'creators').html(D);
    const rankItems = (creatorsHtml.match(/<li>/g) || []).length;
    assert.ok(rankItems <= 4, `Expected Top 5 total (1 hero + <=4 ranked), got ${1 + rankItems}`);

    const summaryHtml = deck.find((s) => s.id === 'summary').html(D);
    assert.ok(summaryHtml.includes('id="shareWrapped"'));
    assert.ok(summaryHtml.includes('Your Instagram Wrapped'));
  }
});

test('3. Native share feature detection & public URL guard never expose localhost', () => {
  assert.equal(isPublicShareOrigin(''), false);
  assert.equal(isPublicShareOrigin('http://localhost:5182/'), false);
  assert.equal(isPublicShareOrigin('http://127.0.0.1:5185/'), false);
  assert.equal(isPublicShareOrigin('https://[::1]:5185/'), false);
  assert.equal(isPublicShareOrigin('https://scrollback.example/'), true);

  assert.equal(normalizePublicHttpsUrl(''), '');
  assert.equal(normalizePublicHttpsUrl('http://scrollback.example/'), '');
  assert.equal(normalizePublicHttpsUrl('https://localhost:5180/'), '');
  assert.equal(normalizePublicHttpsUrl('javascript:alert(1)'), '');
  assert.equal(normalizePublicHttpsUrl('https://scrollback.example/'), 'https://scrollback.example');

  const unsupported = detectShareSupport({}, { isSecureContext: false });
  assert.equal(unsupported.canSharePng, false);
  assert.equal(unsupported.canShareMp4, false);

  const mockNav = {
    share: async () => {},
    canShare: ({ files }) => files?.[0]?.type === 'image/png',
  };
  const pngOnly = detectShareSupport(mockNav, { isSecureContext: true });
  assert.equal(pngOnly.canSharePng, true);
  assert.equal(pngOnly.canShareMp4, false);
});

test('4. EN and HI nativeShare localisation dictionaries have full key parity', () => {
  const enKeys = Object.keys(tDict('en').ui.nativeShare).sort();
  const hiKeys = Object.keys(tDict('hi').ui.nativeShare).sort();
  assert.deepEqual(hiKeys, enKeys);
  for (const k of enKeys) {
    assert.ok(tDict('en').ui.nativeShare[k].length > 0);
    assert.ok(tDict('hi').ui.nativeShare[k].length > 0);
  }
});

console.log(`\nAll ${passed} Phase 08C verification suites passed.`);
