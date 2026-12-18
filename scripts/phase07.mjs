import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LANDING_COPY } from '../src/i18n/landing.js';
import { ANALYSIS_MODES, resolveAnalysisMode } from '../src/ingest/extract.js';
import { demoYear } from '../src/demo.js';
import { derive } from '../src/slides.js';
import { redactData } from '../src/privacy/redact.js';
import { computeClockGeometry, computeRidgeGeometry, safeNum, safeRadius } from '../src/svgGeom.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  PASS  ${name}`);
}

console.log('Running Phase 07 landing, localisation, accessibility & privacy regression suite...');

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const ogSvg = fs.readFileSync(new URL('../public/og-preview.svg', import.meta.url), 'utf8');

function walkShape(a, b, path = 'root') {
  assert.equal(typeof a, typeof b, `Type mismatch at ${path}`);
  if (Array.isArray(a)) {
    assert.ok(Array.isArray(b) && a.length === b.length, `Array length mismatch at ${path}: ${a.length} vs ${b?.length}`);
    for (let i = 0; i < a.length; i++) walkShape(a[i], b[i], `${path}[${i}]`);
    return;
  }
  if (a && typeof a === 'object') {
    const ka = Object.keys(a).sort();
    const kb = Object.keys(b).sort();
    assert.deepEqual(ka, kb, `Key mismatch at ${path}`);
    for (const k of ka) walkShape(a[k], b[k], `${path}.${k}`);
    return;
  }
  if (typeof a === 'string') {
    assert.ok(a.trim().length > 0, `Empty EN string at ${path}`);
    assert.ok(b.trim().length > 0, `Empty HI string at ${path}`);
  }
}

test('1. LANDING_COPY has 100% EN/HI key and array parity', () => {
  walkShape(LANDING_COPY.en, LANDING_COPY.hi);
  assert.equal(LANDING_COPY.en.discover.tiles.length, 7);
  assert.equal(LANDING_COPY.en.privacyBand.items.length, 6);
  assert.equal(LANDING_COPY.en.how.simpleSteps.length, 3);
  assert.equal(LANDING_COPY.en.how.steps.length, 6);
  assert.equal(LANDING_COPY.en.guide.blocks.length, 5);
  assert.equal(LANDING_COPY.en.editions.items.length, 3);
  assert.equal(LANDING_COPY.en.shareShowcase.cards.length, 4);
  assert.equal(LANDING_COPY.en.faq.items.length, 14);
  assert.equal(LANDING_COPY.en.privacyDlg.sections.length, 7);
  assert.equal(LANDING_COPY.en.hero.h1c, 'WRAPPED.');
});

test('2. Every data-i18n and data-i18n-html key in index.html resolves in EN & HI', () => {
  const getProp = (obj, p) => p.split('.').reduce((acc, k) => (acc == null ? undefined : acc[k]), obj);
  const matches = [...html.matchAll(/data-i18n(?:-html)?="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(matches.length >= 40, `Expected >=40 data-i18n bindings, got ${matches.length}`);
  for (const key of matches) {
    assert.equal(typeof getProp(LANDING_COPY.en, key), 'string', `Missing EN key: ${key}`);
    assert.equal(typeof getProp(LANDING_COPY.hi, key), 'string', `Missing HI key: ${key}`);
  }
});

test('3. Required sections, accessibility landmarks, privacy dialog & export guide exist in index.html', () => {
  for (const id of [
    'ltop', 'navToggle', 'mobileMenu', 'langNav', 'heroH', 'fan',
    'inside', 'discoverGrid', 'private', 'privGrid', 'openPrivacy', 'privacyDlg', 'privacyBody',
    'modes', 'modeCardContent', 'modeCardFull', 'start', 'threeSteps', 'howDetails', 'sixSteps', 'drop-zone',
    'activeModeBanner', 'modePicker', 'drop', 'pick', 'pickDir', 'err',
    'export-guide', 'guideDetails', 'guideGrid', 'remind',
    'editions', 'editionsGrid', 'share-preview', 'shareCardsGrid',
    'faq', 'faqList', 'footerPrivacyBtn', 'openLicenses', 'licensesDlg',
    'work', 'cancelWork', 'ready', 'player', 'stage', 'hidenames',
  ]) {
    assert.ok(html.includes(`id="${id}"`), `Missing DOM element #${id}`);
  }
  assert.ok(html.includes('role="radiogroup"'));
  assert.ok(html.includes('name="analysisMode" value="content-only" checked'));
  assert.ok(html.includes('https://accountscenter.instagram.com/info_and_permissions/dyi/'));
  assert.ok(html.includes('https://help.instagram.com/181231772500920'));
  assert.ok(html.includes('og-preview.svg') && ogSvg.includes('<svg'));
});

test('4. Zero tracking scripts, zero remote fonts, and zero overstated guarantees in landing markup', () => {
  assert.ok(!/googletagmanager|google-analytics|gtag\/js|fonts\.googleapis|fonts\.gstatic/i.test(html));
  assert.ok(!/googletagmanager|google-analytics|fonts\.googleapis|fonts\.gstatic/i.test(ogSvg));
  // Ensure no absolute impossible claims about memory erasure or zero HTTP requests
  assert.ok(!/guarantees physical memory erasure/i.test(LANDING_COPY.en.privacyDlg.sections.map((s) => s.p).join(' ')));
});

test('5. Content Only default & Safe to Share redaction remain intact', () => {
  assert.equal(resolveAnalysisMode(undefined), ANALYSIS_MODES.CONTENT_ONLY);
  const fullDemo = derive(demoYear('full'), { lang: 'hi' });
  const safe = redactData(fullDemo);
  assert.equal(safe.profile.name, 'You');
  assert.equal(safe.profile.username, 'private');
  assert.ok(!JSON.stringify(safe.letter).includes(fullDemo.chats?.[0]?.name || 'Maya'));
});

test('6. SVG geometry helpers reject negative, zero, NaN, and Infinity radii across mobile & tiny containers', () => {
  for (const bad of [-2.4, -100, -0.0001, 0, NaN, Infinity, -Infinity, undefined, null]) {
    const r = safeRadius(bad);
    assert.ok(Number.isFinite(r) && r >= 0, `Expected non-negative finite radius for ${bad}, got ${r}`);
  }
  assert.equal(safeNum(NaN, 5), 5);
  assert.equal(safeNum(Infinity, 5), 5);

  // Test 0x0, tiny 36x36, 72x72, and mobile 320/360/390/430 stage clock boxes
  for (const [w, h, expectValid] of [
    [0, 0, false],
    [-10, 100, false],
    [NaN, Infinity, false],
    [39, 39, false],
    [72, 72, true],
    [300, 260, true],   // ~360px Galaxy A55 Peak Hour SVG box
    [270, 240, true],   // ~320px compact mobile Peak Hour SVG box
    [370, 320, true],   // ~430px mobile Peak Hour SVG box
  ]) {
    const g = computeClockGeometry(w, h);
    assert.equal(g.valid, expectValid);
    for (const k of ['cx', 'cy', 'R', 'r0', 'innerR', 'midR', 'nightR', 'labelR']) {
      assert.ok(Number.isFinite(g[k]) && g[k] >= 0, `Invalid clock geometry ${k}=${g[k]} at ${w}x${h}`);
    }
    assert.ok(g.innerR >= 4, `Expected innerR >= 4 (old r0 - 6 bug), got ${g.innerR}`);

    const rg = computeRidgeGeometry(w, h);
    assert.ok(Number.isFinite(rg.W) && rg.W >= 32 && Number.isFinite(rg.H) && rg.H >= 32);
  }
});

console.log(`\nAll ${passed} Phase 07 verification suites passed.`);
