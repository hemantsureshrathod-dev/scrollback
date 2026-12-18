// ScrollBack: landing → reading the export → ready → the story.
// Everything happens in this tab; the export is never uploaded anywhere.
import '@fontsource-variable/archivo/wdth.css';
import '@fontsource-variable/instrument-sans/index.css';
import './styles/tokens.css';
import './style.css';
import { zipSource, fileSource, readDroppedEntries, makeSource } from './ingest/source.js';
import { load, years as yearsOf, defaultYear, summarize, attachMedia } from './ingest/extract.js';
import { derive, storyFor, fmt, esc } from './slides.js';
import { play } from './player.js';
import { demoYear } from './demo.js';
import { BRAND, publicShareUrl } from './config/brand.js';
import { track } from './analytics.js';
import { QUOTES } from './quotes.js';

const $ = (id) => document.getElementById(id);
const screens = { landing: $('landing'), work: $('work'), ready: $('ready'), player: $('player') };
const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

let raw = null;          // the parsed export, kept so switching year doesn't re-read it
let D = null;            // the year being shown
let revokeMedia = null;
let stop = null;

function show(name) {
  for (const [k, el] of Object.entries(screens)) el.hidden = k !== name;
  document.documentElement.className = name === 'player' ? 'playing' : '';
  scrollTo({ top: 0, behavior: 'instant' });
}

// ---------- landing ----------
const ERRORS = {
  html: "This export is in <b>HTML</b>, which is Instagram’s default. Create a new export: <b>Export your information → Create export</b>, set <b>Format → JSON</b>, then <b>Start export</b>.",
  empty: "No Instagram data was found in that file. Make sure it’s the JSON zip Instagram emailed you.",
  unknown: "That doesn’t look like an Instagram export. Look for a zip named like <b>instagram-yourname-2026-…</b>.",
  thin: "There isn’t enough activity in this export to build a year in review. An export with Date range set to <b>All time</b> works best.",
  zip: "That zip couldn’t be opened. It may still be downloading or got cut short — try downloading it again.",
  limit: "One of the files inside that archive exceeded ScrollBack’s decompression safety limit. Make sure it’s a genuine Instagram JSON export with Media quality set to Low.",
  crash: 'Something went wrong while reading that archive. Try again, or download the export again.',
};
function fail(code) {
  track('report_failed', { reason: ERRORS[code] ? code : 'crash' });
  show('landing');
  const e = $('err');
  e.innerHTML = ERRORS[code] || ERRORS.crash;
  e.hidden = false;
  $('drop').scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
}

$('pick').onclick = () => $('file').click();
$('pickDir').onclick = () => $('dir').click();
$('drop').addEventListener('keydown', (e) => {
  if (e.target === $('drop') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); $('file').click(); }
});
$('file').onchange = () => { const f = [...$('file').files]; $('file').value = ''; if (f.length) open({ files: f }); };
$('dir').onchange = () => {
  const items = [...$('dir').files].map((file) => ({ path: file.webkitRelativePath || file.name, file }));
  $('dir').value = '';
  if (items.length) open({ items });
};
$('pickHero').onclick = () => $('file').click();
$('demo').onclick = () => { track('demo_started', { from: 'hero' }); startDemo(); };
document.querySelectorAll('[data-demo]').forEach((b) => (b.onclick = () => { track('demo_started', { from: 'nav' }); startDemo(); }));
// sticky top bar border on scroll
new IntersectionObserver(([e]) => $('ltop')?.classList.toggle('past', !e.isIntersecting && e.boundingClientRect.top < 0))
  .observe(document.querySelector('.hero-cta'));
// each preview card on the landing plays that card from the demo year
document.querySelectorAll('[data-card]').forEach((b) => (b.onclick = () => { track('demo_started', { from: 'tile' }); startDemo(b.dataset.card); }));
$('restart').onclick = () => { cleanup(); show('landing'); };

// Open Source Licenses modal
const licDlg = $('licensesDlg');
$('openLicenses')?.addEventListener('click', () => licDlg?.showModal());
$('closeLicenses')?.addEventListener('click', () => licDlg?.close());
licDlg?.addEventListener('click', (e) => { if (e.target === licDlg) licDlg.close(); });

// drop anywhere on the landing page
let depth = 0;
addEventListener('dragenter', (e) => { if (screens.landing.hidden) return; e.preventDefault(); depth++; document.body.classList.add('dragging'); });
addEventListener('dragover', (e) => { if (!screens.landing.hidden) e.preventDefault(); });
addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; document.body.classList.remove('dragging'); } });
addEventListener('drop', async (e) => {
  if (screens.landing.hidden) return;
  e.preventDefault();
  depth = 0; document.body.classList.remove('dragging');
  const entries = [...(e.dataTransfer.items || [])].map((it) => it.webkitGetAsEntry?.()).filter(Boolean);
  if (entries.some((x) => x.isDirectory)) open({ items: await readDroppedEntries(entries) });
  else if (e.dataTransfer.files.length) open({ files: [...e.dataTransfer.files] });
});

// ---------- reading ----------
const STEPS = [
  ['open', 'Opening your archive', 'Rewinding your year…'],
  ['files', 'Reading likes, saves, stories & posts', 'Finding your little moments…'],
  ['messages', 'Reading your conversations', 'Finding your little moments…'],
  ['count', 'Counting your year', 'Putting your story together…'],
  ['photos', 'Picking out your photos', 'Putting your story together…'],
];
function progressUI() {
  $('workSteps').innerHTML = STEPS.map(([k, t]) => `<li data-k="${k}"><i></i><span>${t}</span><em></em></li>`).join('');
  $('workBar').style.transform = 'scaleX(0)';
  const order = STEPS.map((s) => s[0]);
  return (step, note, frac = 0) => {
    const at = order.indexOf(step);
    $('workSteps').querySelectorAll('li').forEach((li, k) => { li.className = k < at ? 'done' : k === at ? 'now' : ''; });
    if (note != null) $('workSteps').children[at].querySelector('em').textContent = note;
    $('workH').textContent = STEPS[at][1];
    if ($('workSub')) $('workSub').textContent = STEPS[at][2];
    $('workBar').style.transform = `scaleX(${(at + Math.min(1, frac)) / order.length})`;
  };
}

async function open({ files, items, source }) {
  cleanup();
  $('err').hidden = true;
  show('work');
  const step = progressUI();
  const zips = (files || []).filter((f) => /\.zip$/i.test(f.name) || /zip/.test(f.type));
  if (!(import.meta.env.DEV && source)) track('export_submitted', { source_type: zips.length ? 'zip' : 'folder' });
  try {
    step('open');
    let src;
    if (source) src = source;
    else if (zips.length) {
      try { src = await zipSource(zips); } catch (e) { console.error(e); return fail('zip'); }
    } else {
      src = fileSource(items || files.map((file) => ({ path: file.name, file })));
    }
    step('files');
    raw = await load(src, ({ step: s, done, total }) => {
      if (s === 'files') step('files', '', done / total);
      if (s === 'messages') step('messages', total ? `${fmt(done)} of ${fmt(total)}` : '', done / Math.max(1, total));
    });
    step('count');
    await new Promise((r) => setTimeout(r, 30));
    const ys = yearsOf(raw, tz).filter((y) => y.n >= 20);
    if (!ys.length) return fail('thin');
    await pickYear(defaultYear(raw, tz));
    step('photos', '', 1);
    ready(ys.map((y) => y.year));
    track('report_ready');
  } catch (e) {
    console.error(e);
    fail(e.code || 'crash');
  }
}

async function pickYear(year) {
  revokeMedia?.();
  const data = summarize(raw, { year, tz });
  revokeMedia = await attachMedia(raw, data);
  D = derive(data);
}

// ---------- ready ----------
function ready(years = []) {
  show('ready');
  const first = (D.profile.name || '').trim().split(/\s+/)[0] || D.profile.username || 'there';
  const cards = storyFor(D).length;
  $('readyWho').innerHTML = `${D.profile.avatar ? `<img class="ready-av" src="${esc(D.profile.avatar)}" alt="">` : ''}<span>@${esc(D.profile.username || 'you')}</span>`;
  $('readyH').innerHTML = `Hey ${esc(first)}.`;
  $('readyP').textContent = `${D.year} is ready: ${cards} cards, built from ${fmt(D.totals.likes + D.totals.dmTotal + D.totals.saved + D.totals.stories)} moments in your export. Tap through it like a story; hold to pause.`;
  $('years').innerHTML = years.length > 1 ? years.map((y) => `<button type="button" data-y="${y}" aria-pressed="${y === D.year}">${y}</button>`).join('') : '';
  $('years').querySelectorAll('button').forEach((b) => (b.onclick = async () => {
    b.textContent = '…';
    await pickYear(+b.dataset.y);
    ready(years);
  }));
  $('play').innerHTML = `Play my ${D.year} <span aria-hidden="true">→</span>`;
  $('play').onclick = () => startStory();
  $('play').focus({ preventScroll: true });
  readyYears = years;
}
let readyYears = [];

// ---------- the story ----------
function startStory(startAt) {
  if (!D?.demo) track('report_viewed');
  show('player');
  // in the demo the close control is a labelled pill, so nobody has to guess how to leave
  const demo = !!D?.demo;
  $('stage').toggleAttribute('data-demo', demo);
  $('close').setAttribute('aria-label', demo ? 'Exit the demo' : 'Close the story');
  stop?.();
  stop = play(D, storyFor(D), { start: startAt, onExit: exitStory });
  $('stage').focus({ preventScroll: true });
}
function exitStory() {
  stop?.(); stop = null;
  if (D?.demo) { show('landing'); scrollTo({ top: landingY, behavior: 'instant' }); D = null; return; }
  ready(readyYears);
}
let landingY = 0;
async function startDemo(startAt) {
  landingY = screens.landing.hidden ? 0 : scrollY;
  cleanup();
  // dev only: ?demo=lk plays the fictional Sri Lankan year used for the promo video
  const year = import.meta.env.DEV && q.get('demo') === 'lk' ? (await import('./dev/lankaDemo.js')).lankaYear() : demoYear();
  D = derive(year);
  startStory(startAt);
}
function cleanup() {
  stop?.(); stop = null;
  revokeMedia?.(); revokeMedia = null;
  raw?.src?.close?.().catch?.(() => {});
  raw = null; D = null;
}

// ---------- credits ----------
(function credits() {
  if ($('footBy')) $('footBy').textContent = `${BRAND.creatorLine} · ${BRAND.creatorHandle}`;
  if ($('readyBy')) $('readyBy').innerHTML = `${esc(BRAND.name)} runs locally in your browser with zero tracking. <a href="/LICENSE.txt" target="_blank" rel="noopener">MIT License</a>.`;
})();

// ---------- the hero phone plays real cards from the demo year ----------
// Same slides, same motion as the story: a mini copy of the stage, drawn at the real 390px width and
// scaled down to fit the phone. It pauses while off screen and sits still for reduced motion.
function heroPhone() {
  const screen = document.querySelector('.ph-screen');
  if (!screen) return;
  const mini = $('stage').cloneNode(true);
  mini.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
  for (const a of ['id', 'tabindex', 'aria-live']) mini.removeAttribute(a);
  mini.className = 'stage mini';
  mini.setAttribute('aria-hidden', 'true');
  mini.inert = true;
  screen.replaceChildren(mini);
  const place = () => {
    const k = screen.clientWidth / 390;
    if (!k) return;
    mini.style.cssText = `width:390px;height:${screen.clientHeight / k}px;transform:scale(${k})`;
  };
  place();
  new ResizeObserver(place).observe(screen);
  const Dm = derive(demoYear());
  const all = storyFor(Dm);
  const list = ['textage', 'clock', 'type'].map((id) => all.find((s) => s.id === id)).filter(Boolean);
  const stopHero = play(Dm, list, {
    mini: true,
    els: { stage: mini, slides: mini.querySelector('.slides'), bars: mini.querySelector('.bars'), chap: mini.querySelector('.chap') },
  });
  new IntersectionObserver(([e]) => stopHero.pause(!e.isIntersecting)).observe(screen);
}
heroPhone();

// ---------- the landing's little cards ----------
(function decorate() {
  // the hero collage shifts subtly toward the pointer
  const fan = $('fan');
  if (fan && !reduced && matchMedia('(pointer: fine)').matches) {
    addEventListener('pointermove', (e) => {
      if (screens.landing.hidden) return;
      const x = e.clientX / innerWidth - 0.5, y = e.clientY / innerHeight - 0.5;
      fan.style.setProperty('--px', x.toFixed(3));
      fan.style.setProperty('--py', y.toFixed(3));
    });
  }
})();

// ---------- spreading it ----------
// Only the site's own address is shared. Nothing from anyone's export ever goes into these.
const SHARE_TEXT = `${BRAND.name} — ${BRAND.tagline} ${BRAND.description} Everything runs locally in your browser.`;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('on'), 2200);
}
async function copyLink() {
  const url = publicShareUrl();
  try { await navigator.clipboard.writeText(url); toast('Link copied'); }
  catch { toast(url); }
  track('site_shared', { method: 'copy' });
}
document.querySelectorAll('[data-copy]').forEach((b) => (b.onclick = copyLink));
document.querySelectorAll('[data-share]').forEach((b) => (b.onclick = async () => {
  const url = publicShareUrl();
  if (navigator.share) {
    try { await navigator.share({ title: BRAND.name, text: SHARE_TEXT, url }); track('site_shared', { method: 'sheet' }); }
    catch (e) { if (e.name !== 'AbortError') copyLink(); }
  } else copyLink();
}));
const shareSite = publicShareUrl();
if ($('waLink')) {
  $('waLink').href = `https://wa.me/?text=${encodeURIComponent(`${SHARE_TEXT} ${shareSite}`.trim())}`;
  $('waLink').onclick = () => track('site_shared', { method: 'whatsapp' });
}
if ($('xLink')) {
  $('xLink').href = `https://x.com/intent/post?text=${encodeURIComponent(SHARE_TEXT)}${shareSite ? `&url=${encodeURIComponent(shareSite)}` : ''}`;
  $('xLink').onclick = () => track('site_shared', { method: 'x' });
}

// a calendar reminder for when the export is ready, made right here as a file
$('remind').onclick = () => {
  const url = publicShareUrl();
  const at = new Date(); at.setDate(at.getDate() + 1); at.setHours(19, 0, 0, 0);
  const stamp = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ScrollBack//EN', 'BEGIN:VEVENT',
    `UID:${Date.now()}@scrollback`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(at)}`, `DTEND:${stamp(new Date(at.getTime() + 15 * 60000))}`,
    'SUMMARY:Download your Instagram export',
    `DESCRIPTION:The download link expires 4 days after Instagram makes it. Then drop the zip into ${BRAND.name}${url ? ` at ${url}` : ''}`,
    ...(url ? [`URL:${url}`] : []), 'BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY', 'DESCRIPTION:Download your Instagram export', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })), download: 'scrollback-reminder.ics' });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  track('reminder_added');
};

// inside Instagram's, TikTok's or another app's own browser, picking a big zip is unreliable
(function inApp() {
  const ua = navigator.userAgent;
  const app = /Instagram/.test(ua) ? 'Instagram' : /FBAN|FBAV|FB_IAB/.test(ua) ? 'Facebook' : /musical_ly|BytedanceWebview|TikTok/i.test(ua) ? 'TikTok'
    : /LinkedInApp/.test(ua) ? 'LinkedIn' : /Snapchat/.test(ua) ? 'Snapchat' : /Twitter/.test(ua) ? 'X' : '';
  if (!app) return;
  $('inappName').textContent = app;
  $('inapp').hidden = false;
})();

// real quotes from src/quotes.js; the section stays hidden until there are some
const safeHref = (u) => {
  try { const p = new URL(u); return p.protocol === 'https:' || p.protocol === 'http:' ? p.href : ''; } catch { return ''; }
};
if (QUOTES.length) {
  $('quoteList').innerHTML = QUOTES.map((q) => {
    const href = q.url ? safeHref(q.url) : '';
    return `<li><blockquote>${esc(q.text)}</blockquote><cite>${href ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(q.who)}</a>` : esc(q.who)}</cite></li>`;
  }).join('');
  $('quotes').hidden = false;
}

// deep links for trying things out: ?demo, ?demo&card=<card id>
const q = new URLSearchParams(location.search);
if (q.has('demo')) startDemo(q.get('card') ?? q.get('s'));
else if (import.meta.env.DEV && q.has('persona')) openPersona(q.get('persona'));
else show('landing');

// dev only: open one of the fake extremes from src/dev/personas.js (?persona=long-names)
async function openPersona(id) {
  const [{ fakeExport }, { PERSONAS }] = await Promise.all([import('./dev/fakeExport.js'), import('./dev/personas.js')]);
  const files = fakeExport(PERSONAS[id] || {});
  await open({ source: makeSource(files, [...files.keys()].slice(0, 1)) });
}

// local testing hook: feed files in without the picker
if (import.meta.env.DEV) window.__scrollbackApp = { open, openPersona, startDemo, startStory, ids: () => storyFor(D).map((s) => s.id), get D() { return D; } };
