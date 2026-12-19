// ScrollBack: landing → reading the export → personalise studio → the story.
// Everything happens in this tab; the export is never uploaded anywhere.
import '@fontsource-variable/bricolage-grotesque/wdth.css';
import '@fontsource-variable/space-grotesk/wght.css';
import '@fontsource-variable/manrope/wght.css';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import '@fontsource/ibm-plex-mono/latin-600.css';
import './styles/tokens.css';
import './style.css';
import { readDroppedEntries, makeSource } from './ingest/source.js';
import { ANALYSIS_MODES, resolveAnalysisMode, attachMedia } from './ingest/extract.js';
import { createIngestClient } from './ingest/pipeline.js';
import { derive, repersonalise, storyFor, fmt, esc } from './slides.js';
import { play } from './player.js';
import { demoYear } from './demo.js';
import { BRAND, publicShareUrl } from './config/brand.js';
import { DEFAULT_THEME_ID, THEME_LIST, resolveTheme } from './config/themes.js';
import { tDict, resolveLang } from './i18n/strings.js';
import { LANDING_COPY } from './i18n/landing.js';
import { POSTER_LAYOUTS, availablePosterMetrics, resolvePosterSelection, resolveSequence } from './config/poster.js';
import { track } from './analytics.js';
import { QUOTES } from './quotes.js';

const $ = (id) => document.getElementById(id);
const screens = { landing: $('landing'), work: $('work'), ready: $('ready'), player: $('player') };
const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const q = new URLSearchParams(location.search);

let D = null;            // the year being shown
let revokeMedia = null;
let stop = null;
let readyYears = [];
let lastInput = null;    // retained in memory only for clean reprocessing if switching Content Only <-> Full Experience
const ingester = createIngestClient();
let prefs = {
  mode: resolveAnalysisMode(q.get('mode') || ANALYSIS_MODES.CONTENT_ONLY),
  theme: resolveTheme(q.get('theme') || DEFAULT_THEME_ID).id,
  lang: resolveLang(q.get('lang') || 'en'),
  poster: null,          // { layout, metrics }
  sequence: null,        // array of active slide IDs or null (all)
};

function show(name) {
  for (const [k, el] of Object.entries(screens)) el.hidden = k !== name;
  document.documentElement.className = name === 'player' ? 'playing' : '';
  scrollTo({ top: 0, behavior: 'instant' });
}

// ---------- landing localisation, mode sync, mobile nav & privacy dialog ----------
const DISCOVER_CARDS = ['clock', 'year', 'tags', 'creators', 'type', 'letter', 'person'];
const DISCOVER_STYLES = ['ed-wide ed-dark', 'ed-white', 'ed-lime', 'ed-coral', 'ed-wide ed-indigo', 'ed-white', 'ed-lav'];

function syncModeUI() {
  const L = LANDING_COPY[prefs.lang] || LANDING_COPY.en;
  const isFull = prefs.mode === ANALYSIS_MODES.FULL;
  document.querySelectorAll('input[name="analysisMode"]').forEach((r) => {
    r.checked = r.value === prefs.mode;
  });
  if ($('activeModeVal')) {
    $('activeModeVal').textContent = isFull ? L.upload.modeFullPill : L.upload.modeContentPill;
  }
  if ($('activeModeBanner')) {
    $('activeModeBanner').classList.toggle('is-full', isFull);
  }
  if ($('modeChatsNote')) {
    $('modeChatsNote').hidden = !isFull;
  }
  const cCard = $('modeCardContent');
  const fCard = $('modeCardFull');
  cCard?.classList.toggle('is-active', !isFull);
  fCard?.classList.toggle('is-active', isFull);
  const cBtn = cCard?.querySelector('[data-set-mode="content-only"]');
  const fBtn = fCard?.querySelector('[data-set-mode="full"]');
  if (cBtn) {
    cBtn.textContent = !isFull ? L.modes.contentActive : L.modes.contentBtn;
    cBtn.className = `sb-btn md ${!isFull ? 'primary' : 'ghost'} mode-choose`;
    cBtn.setAttribute('aria-pressed', String(!isFull));
  }
  if (fBtn) {
    fBtn.textContent = isFull ? L.modes.fullActive : L.modes.fullBtn;
    fBtn.className = `sb-btn md ${isFull ? 'primary' : 'ghost'} mode-choose`;
    fBtn.setAttribute('aria-pressed', String(isFull));
  }
}

function getProp(obj, path) {
  return path.split('.').reduce((acc, k) => (acc == null ? undefined : acc[k]), obj);
}

function applyLandingLang() {
  const UI = tDict(prefs.lang).ui;
  const UP = UI.upload;
  const AN = UI.analysis;
  const L = LANDING_COPY[prefs.lang] || LANDING_COPY.en;
  document.documentElement.lang = prefs.lang === 'hi' ? 'hi-Latn' : 'en';

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const val = getProp(L, el.dataset.i18n);
    if (typeof val === 'string') el.textContent = val;
  });
  document.querySelectorAll('[data-i18n-html]').forEach((el) => {
    const val = getProp(L, el.dataset.i18nHtml);
    if (typeof val === 'string') el.innerHTML = val;
  });

  if ($('inappText')) $('inappText').innerHTML = L.inappHtml;
  if ($('inappCopy')) $('inappCopy').textContent = L.copyLink;
  if ($('dropVeilText')) $('dropVeilText').textContent = L.dropVeil;
  if ($('navToggle')) $('navToggle').setAttribute('aria-label', L.nav.menuLabel);

  if ($('dropTitle')) $('dropTitle').textContent = UP.dropTitle;
  if ($('dropHint')) $('dropHint').textContent = UP.dropHint;
  if ($('pick')) $('pick').textContent = UP.pickZip;
  if ($('pickDir')) $('pickDir').textContent = UP.pickDir;
  if ($('mContTitle')) $('mContTitle').textContent = AN.contentTitle;
  if ($('mContBadge')) $('mContBadge').textContent = AN.contentBadge;
  if ($('mContDesc')) $('mContDesc').textContent = AN.contentDesc;
  if ($('mFullTitle')) $('mFullTitle').textContent = AN.fullTitle;
  if ($('mFullBadge')) $('mFullBadge').textContent = AN.fullBadge;
  if ($('mFullDesc')) $('mFullDesc').textContent = AN.fullDesc;

  if ($('ribbonTrack')) {
    const items = [...L.ribbon, ...L.ribbon].map((x) => `<span>${esc(x)}</span>`).join('');
    $('ribbonTrack').innerHTML = items;
  }

  if ($('discoverGrid')) {
    $('discoverGrid').innerHTML = L.discover.tiles.map((t, idx) => `
      <button class="ed-card ${DISCOVER_STYLES[idx] || 'ed-white'}" type="button" data-card="${DISCOVER_CARDS[idx] || 'clock'}">
        <div class="ed-top"><span>${esc(t.tag)}</span></div>
        <div class="ed-body">
          <strong class="ed-stat${idx === 0 ? ' lime' : idx === 4 ? ' lav' : ''}">${esc(t.stat)}</strong>
          <h3>${esc(t.title)}</h3>
          <p>${esc(t.desc)}</p>
        </div>
        <span class="ed-go">${esc(t.go)}</span>
      </button>`).join('');
    $('discoverGrid').querySelectorAll('[data-card]').forEach((b) => {
      b.onclick = () => { track('demo_started', { from: 'tile' }); startDemo(b.dataset.card); };
    });
  }

  if ($('privGrid')) {
    $('privGrid').innerHTML = L.privacyBand.items.map((it) => `
      <li>
        <span class="priv-idx">${esc(it.idx)}</span>
        <h3>${esc(it.title)}</h3>
        <p>${esc(it.desc)}</p>
      </li>`).join('');
  }

  if ($('modeContentList')) $('modeContentList').innerHTML = L.modes.contentList.map((li) => `<li>${esc(li)}</li>`).join('');
  if ($('modeFullList')) $('modeFullList').innerHTML = L.modes.fullList.map((li) => `<li>${esc(li)}</li>`).join('');

  if ($('threeSteps')) {
    $('threeSteps').innerHTML = L.how.simpleSteps.map((s) => `
      <li class="three-step">
        <span class="six-num">${esc(s.n)}</span>
        <h3>${esc(s.title)}</h3>
        <p>${esc(s.desc)}</p>
      </li>`).join('');
  }

  if ($('sixSteps')) {
    $('sixSteps').innerHTML = L.how.steps.map((s) => `
      <li class="six-step">
        <span class="six-num">${esc(s.n)}</span>
        <h3>${esc(s.title)}</h3>
        <p>${esc(s.desc)}</p>
      </li>`).join('');
  }

  if ($('guideGrid')) {
    $('guideGrid').innerHTML = L.guide.blocks.map((b) => `
      <article class="guide-card">
        <h3>${esc(b.title)}</h3>
        <p>${esc(b.body)}</p>
      </article>`).join('');
  }

  if ($('editionsGrid')) {
    $('editionsGrid').innerHTML = L.editions.items.map((ed) => `
      <article class="ed-preview ed-prev-${esc(ed.id)}">
        <div class="ed-prev-top"><span>${esc(ed.tag)}</span></div>
        <div class="ed-prev-sample">
          <strong class="ed-prev-stat">${esc(ed.stat)}</strong>
          <span class="ed-prev-unit">${esc(ed.unit)}</span>
        </div>
        <h3>${esc(ed.name)}</h3>
        <p>${esc(ed.desc)}</p>
        <button type="button" class="sb-btn sm ${ed.id === 'after-hours' ? 'ghost inv-btn' : 'primary'}" data-choose-edition="${esc(ed.id)}">${esc(ed.btn)}</button>
      </article>`).join('');
    $('editionsGrid').querySelectorAll('[data-choose-edition]').forEach((b) => {
      b.onclick = () => {
        prefs.theme = resolveTheme(b.dataset.chooseEdition).id;
        startDemo();
      };
    });
  }

  if ($('shareCardsGrid')) {
    $('shareCardsGrid').innerHTML = L.shareShowcase.cards.map((c) => `
      <article class="share-card-tile">
        <span class="share-tag">${esc(c.tag)}</span>
        <h3>${esc(c.title)}</h3>
        <p>${esc(c.desc)}</p>
      </article>`).join('');
  }

  if ($('faqList')) {
    $('faqList').innerHTML = L.faq.items.map((f) => `
      <details class="faq-item">
        <summary><span>${esc(f.q)}</span><i aria-hidden="true">+</i></summary>
        <p>${esc(f.a)}</p>
      </details>`).join('');
  }

  if ($('privDlgTitle')) $('privDlgTitle').textContent = L.privacyDlg.title;
  if ($('privDlgSub')) $('privDlgSub').textContent = L.privacyDlg.subtitle;
  if ($('privacyBody')) {
    $('privacyBody').innerHTML = L.privacyDlg.sections.map((s) => `
      <section class="priv-sec">
        <h3>${esc(s.h)}</h3>
        <p>${esc(s.p)}</p>
      </section>`).join('');
  }

  if ($('playerHint')) $('playerHint').textContent = UI.playerHint;
  document.querySelector('.nav-prev')?.setAttribute('aria-label', UI.prevCard);
  document.querySelector('.nav-next')?.setAttribute('aria-label', UI.nextCard);
  if ($('studioBtn')) $('studioBtn').setAttribute('aria-label', UI.studioBtn);
  if ($('savecard')) $('savecard').setAttribute('aria-label', UI.saveImage);
  if ($('close')) $('close').setAttribute('aria-label', UI.close);
  if ($('close') && $('close').querySelector('.tool-label')) $('close').querySelector('.tool-label').textContent = UI.exitDemo;

  if ($('langNav')) {
    $('langNav').textContent = prefs.lang === 'hi' ? 'HI / EN' : 'EN / HI';
    $('langNav').setAttribute('aria-pressed', String(prefs.lang === 'hi'));
  }
  syncModeUI();
}

document.querySelectorAll('input[name="analysisMode"]').forEach((r) => {
  r.addEventListener('change', () => {
    if (r.checked) {
      prefs.mode = resolveAnalysisMode(r.value);
      syncModeUI();
    }
  });
});
document.querySelectorAll('[data-set-mode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    prefs.mode = resolveAnalysisMode(btn.dataset.setMode);
    syncModeUI();
  });
});
$('langNav')?.addEventListener('click', () => {
  prefs.lang = prefs.lang === 'en' ? 'hi' : 'en';
  applyLandingLang();
});
applyLandingLang();

const navToggle = $('navToggle');
const mobileMenu = $('mobileMenu');
const closeMobileMenu = () => {
  if (!mobileMenu || !navToggle) return;
  mobileMenu.hidden = true;
  navToggle.setAttribute('aria-expanded', 'false');
};
navToggle?.addEventListener('click', () => {
  const openMenu = mobileMenu.hidden;
  mobileMenu.hidden = !openMenu;
  navToggle.setAttribute('aria-expanded', String(openMenu));
});
mobileMenu?.querySelectorAll('a, button').forEach((el) => el.addEventListener('click', closeMobileMenu));
addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMobileMenu(); });

function fail(code) {
  const errs = tDict(prefs.lang).ui.errors;
  track('report_failed', { reason: errs[code] ? code : 'crash' });
  show('landing');
  const e = $('err');
  e.innerHTML = errs[code] || errs.crash;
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
$('showHowBtn')?.addEventListener('click', () => {
  if ($('guideDetails')) $('guideDetails').open = true;
  $('export-guide')?.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
});
$('demo').onclick = () => { track('demo_started', { from: 'hero' }); startDemo(); };
document.querySelectorAll('[data-demo]').forEach((b) => (b.onclick = () => { track('demo_started', { from: 'nav' }); startDemo(); }));
new IntersectionObserver(([e]) => $('ltop')?.classList.toggle('past', !e.isIntersecting && e.boundingClientRect.top < 0))
  .observe(document.querySelector('.hero-cta'));
document.querySelectorAll('[data-card]').forEach((b) => (b.onclick = () => { track('demo_started', { from: 'tile' }); startDemo(b.dataset.card); }));
$('restart').onclick = () => { cleanup(true); prefs.sequence = null; prefs.poster = null; show('landing'); };

const licDlg = $('licensesDlg');
$('openLicenses')?.addEventListener('click', () => licDlg?.showModal());
$('closeLicenses')?.addEventListener('click', () => licDlg?.close());
licDlg?.addEventListener('click', (e) => { if (e.target === licDlg) licDlg.close(); });

const privDlg = $('privacyDlg');
const openPrivDlg = () => privDlg?.showModal();
$('openPrivacy')?.addEventListener('click', openPrivDlg);
$('footerPrivacyBtn')?.addEventListener('click', openPrivDlg);
$('closePrivacy')?.addEventListener('click', () => privDlg?.close());
privDlg?.addEventListener('click', (e) => { if (e.target === privDlg) privDlg.close(); });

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
function progressUI(mode) {
  const UI = tDict(prefs.lang).ui;
  const steps = mode === ANALYSIS_MODES.CONTENT_ONLY ? UI.stepsContent : UI.steps;
  $('workSteps').innerHTML = steps.map(([k, t]) => `<li data-k="${k}"><i></i><span>${esc(t)}</span><em></em></li>`).join('');
  $('workBar').style.transform = 'scaleX(0)';
  if ($('workNote')) $('workNote').textContent = mode === ANALYSIS_MODES.CONTENT_ONLY ? UI.workNoteContent : UI.workNoteFull;
  if ($('cancelWork')) $('cancelWork').textContent = UI.workCancel;
  const order = steps.map((s) => s[0]);
  return (step, note, frac = 0) => {
    const at = order.indexOf(step);
    if (at < 0) return;
    $('workSteps').querySelectorAll('li').forEach((li, k) => { li.className = k < at ? 'done' : k === at ? 'now' : ''; });
    if (note != null) $('workSteps').children[at].querySelector('em').textContent = note;
    $('workH').textContent = steps[at][1];
    if ($('workSub')) $('workSub').textContent = steps[at][2];
    $('workBar').style.transform = `scaleX(${(at + Math.min(1, frac)) / order.length})`;
  };
}

$('cancelWork')?.addEventListener('click', async () => {
  await cleanup(true);
  show('landing');
});

async function open({ files, items, source, analysisMode } = {}) {
  const mode = resolveAnalysisMode(analysisMode ?? prefs.mode);
  prefs.mode = mode;
  document.querySelectorAll('input[name="analysisMode"]').forEach((r) => { r.checked = r.value === mode; });
  await cleanup(false);
  lastInput = { files, items, source };
  prefs.sequence = null;
  prefs.poster = null;
  $('err').hidden = true;
  show('work');
  const step = progressUI(mode);
  const zips = (files || []).filter((f) => /\.zip$/i.test(f.name) || /zip/.test(f.type));
  if (!(import.meta.env.DEV && source)) track('export_submitted', { source_type: zips.length ? 'zip' : 'folder' });
  try {
    const res = await ingester.ingest({
      files, items, source, analysisMode: mode, tz,
      onProgress: (p) => {
        if (p.step === 'open') step('open', '', p.frac || 0);
        else if (p.step === 'files') step('files', '', p.total ? p.done / p.total : (p.frac || 0));
        else if (p.step === 'messages') {
          if (mode === ANALYSIS_MODES.CONTENT_ONLY) step('messages', '0 read', 1);
          else step('messages', p.total ? `${fmt(p.done)} of ${fmt(p.total)}` : '', p.done / Math.max(1, p.total || 1));
        } else if (p.step === 'count') step('count', '', p.frac || 0.5);
        else if (p.step === 'photos') step('photos', '', p.frac || 0.5);
      },
    });
    if (res.empty) return fail(res.code || 'thin');
    revokeMedia?.();
    revokeMedia = await attachMedia(null, res.data, { blobs: res.media });
    D = derive(res.data, { lang: prefs.lang, poster: prefs.poster });
    step('photos', '', 1);
    ready(res.years);
    track('report_ready');
  } catch (e) {
    if (e?.name === 'AbortError') return;
    console.error(e);
    const code = e instanceof RangeError || /memory|out of memory/i.test(String(e?.message)) ? 'memory' : (e?.code || 'crash');
    fail(code);
  }
}

async function pickYear(year) {
  revokeMedia?.();
  revokeMedia = null;
  const res = await ingester.summarizeYear({ year, tz, analysisMode: prefs.mode });
  revokeMedia = await attachMedia(null, res.data, { blobs: res.media });
  D = derive(res.data, { lang: prefs.lang, poster: prefs.poster });
}

// ---------- Personalisation Studio (#ready) ----------
function activeSlides() {
  const all = storyFor(D);
  return resolveSequence(all, prefs.sequence);
}

function syncStudioText() {
  const lang = prefs.lang;
  const UI = tDict(lang).ui;
  const cardNames = tDict(lang).cardNames;
  const all = storyFor(D);
  const seq = activeSlides();
  const first = (D.profile.name || '').trim().split(/\s+/)[0] || D.profile.username || 'there';

  $('readyWho').innerHTML = `${D.profile.avatar ? `<img class="ready-av" src="${esc(D.profile.avatar)}" alt="">` : ''}<span>${D.demo ? esc(UI.demoNote) : `@${esc(D.profile.username || 'you')}`}</span>`;
  $('readyH').innerHTML = lang === 'hi' ? `Namaste ${esc(first)}.` : `Hey ${esc(first)}.`;
  $('readyP').textContent = lang === 'hi'
    ? `${D.year} tayyar hai: ${seq.length} cards, ${fmt(D.totals.likes + D.totals.dmTotal + D.totals.saved + D.totals.stories)} moments se bana.`
    : `${D.year} is ready: ${seq.length} cards, built from ${fmt(D.totals.likes + D.totals.dmTotal + D.totals.saved + D.totals.stories)} moments in your export.`;
  $('play').innerHTML = `${esc(UI.playStory(D.year))} <span aria-hidden="true">→</span>`;
  $('restart').textContent = UI.changeExport;
  $('edTitle').textContent = UI.chooseEdition;
  $('edSub').textContent = UI.studioSub;
  if ($('modeState') && $('modeToggle')) {
    const AN = UI.analysis;
    const isFull = prefs.mode === ANALYSIS_MODES.FULL;
    $('modeState').textContent = isFull ? AN.activeFull : AN.activeContent;
    $('modeToggle').textContent = isFull ? AN.btnContent : AN.btnFull;
  }
  $('seqTitle').textContent = UI.customiseSequence;
  $('seqNote').textContent = UI.customiseSequenceNote;
  $('seqRestore').textContent = UI.restoreDefault;
  $('seqCount').textContent = UI.selectedCount(seq.length, all.length);

  // Language pills
  $('langSwitch')?.querySelectorAll('button').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.lang === lang));
  });

  // Render 3 Edition Preview Cards with purely synthetic preview samples (never personal export data)
  $('themeGrid').innerHTML = THEME_LIST.map((T) => `
    <button type="button" class="ed-preview pv-${esc(T.id)}" data-theme="${esc(T.id)}" aria-pressed="${prefs.theme === T.id}">
      <div class="pv-top">
        <span class="pv-num">${T.number}</span>
        <div class="pv-swatches" aria-hidden="true">${T.palette.map((hex) => `<i style="background:${hex}"></i>`).join('')}</div>
      </div>
      <div class="pv-sample" aria-hidden="true">
        <span class="pv-yr">${D.year} PREVIEW</span>
        <strong class="pv-stat">${T.preview.stat}</strong>
        <span class="pv-unit">${esc(T.preview.unit[lang])}</span>
      </div>
      <div class="pv-meta">
        <h4>${esc(T.name[lang])}</h4>
        <p>${esc(T.tagline[lang])}</p>
        <small>${esc(T.preview.note[lang])}</small>
      </div>
    </button>`).join('');

  $('themeGrid').querySelectorAll('[data-theme]').forEach((btn) => {
    btn.onclick = () => {
      prefs.theme = resolveTheme(btn.dataset.theme).id;
      syncStudioText();
    };
  });

  // Story sequence selector grid
  const activeSet = new Set(seq.map((s) => s.id));
  const middleAll = all.filter((s) => s.id !== 'cover' && s.id !== 'summary');
  const minMiddle = Math.min(3, middleAll.length);
  $('seqGrid').innerHTML = all.map((s) => {
    const locked = s.id === 'cover' || s.id === 'summary';
    const checked = activeSet.has(s.id);
    return `
      <label class="seq-chip${locked ? ' locked' : ''}">
        <input type="checkbox" data-sid="${esc(s.id)}" ${checked ? 'checked' : ''} ${locked ? 'disabled' : ''} />
        <span>${esc(cardNames[s.id] || s.id)}</span>
      </label>`;
  }).join('');

  $('seqGrid').querySelectorAll('input[data-sid]:not(:disabled)').forEach((cb) => {
    cb.onchange = () => {
      const checkedIds = [...$('seqGrid').querySelectorAll('input[data-sid]:checked')].map((x) => x.dataset.sid);
      const midCount = checkedIds.filter((id) => id !== 'cover' && id !== 'summary').length;
      if (midCount < minMiddle) {
        cb.checked = true;
        toast(lang === 'hi' ? `Kam se kam ${minMiddle} middle cards chuno.` : `Keep at least ${minMiddle} story cards.`);
        return;
      }
      prefs.sequence = checkedIds.length === all.length ? null : checkedIds;
      $('seqCount').textContent = UI.selectedCount(checkedIds.length, all.length);
      $('readyP').textContent = lang === 'hi'
        ? `${D.year} tayyar hai: ${checkedIds.length} cards, ${fmt(D.totals.likes + D.totals.dmTotal + D.totals.saved + D.totals.stories)} moments se bana.`
        : `${D.year} is ready: ${checkedIds.length} cards, built from ${fmt(D.totals.likes + D.totals.dmTotal + D.totals.saved + D.totals.stories)} moments in your export.`;
    };
  });
}

function ready(years = []) {
  show('ready');
  readyYears = years;
  $('years').innerHTML = years.length > 1 ? years.map((y) => `<button type="button" data-y="${y}" aria-pressed="${y === D.year}">${y}</button>`).join('') : '';
  $('years').querySelectorAll('button').forEach((b) => (b.onclick = async () => {
    const orig = b.textContent;
    b.textContent = '…';
    try {
      await pickYear(+b.dataset.y);
      ready(years);
    } catch (err) {
      b.textContent = orig;
      if (err?.name !== 'AbortError') fail(err?.code || 'crash');
    }
  }));
  $('langSwitch')?.querySelectorAll('button').forEach((b) => {
    b.onclick = () => {
      prefs.lang = resolveLang(b.dataset.lang);
      D = repersonalise(D, { lang: prefs.lang, poster: prefs.poster });
      applyLandingLang();
      syncStudioText();
    };
  });
  $('seqRestore').onclick = () => {
    prefs.sequence = null;
    syncStudioText();
  };
  if ($('modeToggle')) {
    $('modeToggle').onclick = async () => {
      const AN = tDict(prefs.lang).ui.analysis;
      if (prefs.mode === ANALYSIS_MODES.CONTENT_ONLY) {
        if (!D.demo && !window.confirm(AN.switchToFull)) return;
        if (D.demo) {
          prefs.mode = ANALYSIS_MODES.FULL;
          prefs.sequence = null;
          D = derive(demoYear('full'), { lang: prefs.lang, poster: prefs.poster });
          ready([]);
        } else if (lastInput) {
          await open({ ...lastInput, analysisMode: ANALYSIS_MODES.FULL });
        }
      } else {
        // Discarding Full Experience message data completely and returning to Content Only
        prefs.mode = ANALYSIS_MODES.CONTENT_ONLY;
        prefs.sequence = null;
        if (D.demo) {
          D = derive(demoYear('content-only'), { lang: prefs.lang, poster: prefs.poster });
          toast(AN.switchToContent);
          ready([]);
        } else if (lastInput) {
          await open({ ...lastInput, analysisMode: ANALYSIS_MODES.CONTENT_ONLY });
          toast(AN.switchToContent);
        }
      }
    };
  }
  syncStudioText();
  $('play').onclick = () => startStory();
  $('play').focus({ preventScroll: true });
}

// ---------- In-player Studio & Poster Customisation Dialog ----------
function openCustomModal({ mode = 'studio', currentId = 'cover', onDone }) {
  const dlg = document.createElement('dialog');
  dlg.className = 'lic-dlg studio-dlg';
  dlg.setAttribute('aria-labelledby', 'custTitle');
  document.body.append(dlg);
  dlg.addEventListener('keydown', (e) => e.stopPropagation(), true);
  dlg.addEventListener('pointerdown', (e) => e.stopPropagation());
  dlg.addEventListener('pointerup', (e) => e.stopPropagation());

  const renderModal = () => {
    const lang = prefs.lang;
    const UI = tDict(lang).ui;
    const P = resolvePosterSelection(D, prefs.poster, lang);
    const layouts = tDict(lang).posterLayouts;
    const avail = availablePosterMetrics(D, lang);
    const allCards = storyFor(D);
    const seqIds = new Set(activeSlides().map((s) => s.id));
    const cardNames = tDict(lang).cardNames;
    const middleAll = allCards.filter((s) => s.id !== 'cover' && s.id !== 'summary');
    const minMid = Math.min(3, middleAll.length);

    dlg.innerHTML = `
      <div class="lic-in">
        <div class="lic-top">
          <h2 id="custTitle">${esc(mode === 'poster' ? UI.posterCustomise : UI.studioBtn)}</h2>
          <button type="button" class="lic-close" data-close aria-label="Close">✕</button>
        </div>
        <div class="cust-block">
          <span class="cust-lbl">${esc(UI.chooseEdition)}</span>
          <div class="cust-pills">
            ${THEME_LIST.map((T) => `<button type="button" class="cust-pill" data-th="${esc(T.id)}" aria-pressed="${prefs.theme === T.id}">${esc(T.name[lang])}</button>`).join('')}
          </div>
        </div>
        <div class="cust-block">
          <span class="cust-lbl">${esc(UI.chooseLang)}</span>
          <div class="cust-pills">
            <button type="button" class="cust-pill" data-lg="en" aria-pressed="${lang === 'en'}">English</button>
            <button type="button" class="cust-pill" data-lg="hi" aria-pressed="${lang === 'hi'}">Hinglish</button>
          </div>
        </div>
        ${mode === 'poster' ? `
          <div class="cust-block">
            <span class="cust-lbl">${esc(UI.posterLayout)}</span>
            <div class="cust-layouts">
              ${POSTER_LAYOUTS.map((id) => `<button type="button" class="cust-lay" data-lay="${id}" aria-pressed="${P.layout === id}"><b>${esc(layouts[id].name)}</b><small>${esc(layouts[id].desc)} (max ${layouts[id].max})</small></button>`).join('')}
            </div>
          </div>
          <div class="cust-block">
            <span class="cust-lbl">${esc(UI.posterMetrics)} · ${P.selectedIds.length}/${P.max}</span>
            <p class="lic-sub">${esc(UI.posterLimitNote(P.max))}</p>
            <div class="cust-metrics">
              ${avail.map((m) => `<label class="seq-chip"><input type="checkbox" data-pm="${esc(m.id)}" ${P.selectedIds.includes(m.id) ? 'checked' : ''} /><span>${esc(m.label)}</span></label>`).join('')}
            </div>
          </div>
        ` : `
          <div class="cust-block">
            <span class="cust-lbl">${esc(UI.customiseSequence)} (${seqIds.size}/${allCards.length})</span>
            <div class="cust-metrics">
              ${allCards.map((s) => {
                const locked = s.id === 'cover' || s.id === 'summary';
                return `<label class="seq-chip${locked ? ' locked' : ''}"><input type="checkbox" data-cs="${esc(s.id)}" ${seqIds.has(s.id) ? 'checked' : ''} ${locked ? 'disabled' : ''} /><span>${esc(cardNames[s.id] || s.id)}</span></label>`;
              }).join('')}
            </div>
          </div>
        `}
        <div class="cust-foot">
          ${mode !== 'poster' ? `<button type="button" class="sb-btn sm ghost" data-reset>${esc(UI.restoreDefault)}</button>` : '<span></span>'}
          <button type="button" class="sb-btn md primary" data-close>${esc(lang === 'hi' ? 'Ho gaya' : 'Done')}</button>
        </div>
      </div>`;

    dlg.querySelectorAll('[data-th]').forEach((b) => (b.onclick = () => {
      prefs.theme = resolveTheme(b.dataset.th).id;
      stop?.setTheme?.(prefs.theme);
      renderModal();
    }));
    dlg.querySelectorAll('[data-lg]').forEach((b) => (b.onclick = () => {
      prefs.lang = resolveLang(b.dataset.lg);
      D = repersonalise(D, { lang: prefs.lang, poster: prefs.poster });
      applyLandingLang();
      renderModal();
    }));
    dlg.querySelectorAll('[data-lay]').forEach((b) => (b.onclick = () => {
      const prev = resolvePosterSelection(D, prefs.poster, prefs.lang);
      const nextLay = b.dataset.lay;
      const max = tDict(prefs.lang).posterLayouts[nextLay].max;
      prefs.poster = { layout: nextLay, metrics: prev.selectedIds.slice(0, max) };
      D = repersonalise(D, { poster: prefs.poster });
      renderModal();
    }));
    dlg.querySelectorAll('[data-pm]').forEach((cb) => (cb.onchange = () => {
      const Pnow = resolvePosterSelection(D, prefs.poster, prefs.lang);
      const picked = [...dlg.querySelectorAll('[data-pm]:checked')].map((x) => x.dataset.pm);
      if (picked.length > Pnow.max) { cb.checked = false; toast(UI.posterLimitNote(Pnow.max)); return; }
      if (picked.length < 1) { cb.checked = true; return; }
      prefs.poster = { layout: Pnow.layout, metrics: picked };
      D = repersonalise(D, { poster: prefs.poster });
      dlg.querySelector('.cust-lbl:last-of-type')?.scrollIntoView?.({ block: 'nearest' });
      renderModal();
    }));
    dlg.querySelectorAll('[data-cs]:not(:disabled)').forEach((cb) => (cb.onchange = () => {
      const picked = [...dlg.querySelectorAll('[data-cs]:checked')].map((x) => x.dataset.cs);
      if (picked.filter((id) => id !== 'cover' && id !== 'summary').length < minMid) { cb.checked = true; return; }
      prefs.sequence = picked.length === allCards.length ? null : picked;
      renderModal();
    }));
    dlg.querySelector('[data-reset]')?.addEventListener('click', () => { prefs.sequence = null; renderModal(); });
    dlg.querySelectorAll('[data-close]').forEach((b) => (b.onclick = finish));
  };

  const finish = () => {
    dlg.close();
    dlg.remove();
    startStory(currentId);
    onDone?.();
  };
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); finish(); });
  renderModal();
  dlg.showModal();
}

// ---------- the story ----------
function startStory(startAt) {
  if (!D?.demo) track('report_viewed');
  show('player');
  const demo = !!D?.demo;
  $('stage').toggleAttribute('data-demo', demo);
  const UI = tDict(D._lang).ui;
  $('close').setAttribute('aria-label', demo ? UI.exitDemo : UI.close);
  if ($('player .hint')) $('player .hint').textContent = UI.playerHint;
  const seq = activeSlides();
  const target = seq.some((s) => s.id === startAt) ? startAt : seq[0]?.id;
  stop?.();
  stop = play(D, seq, {
    start: target,
    theme: prefs.theme,
    onExit: exitStory,
    onStudio: (curId, resume) => openCustomModal({ mode: 'studio', currentId: curId, onDone: resume }),
    onCustomPoster: () => openCustomModal({ mode: 'poster', currentId: 'summary' }),
  });
  $('stage').focus({ preventScroll: true });
}
function exitStory() {
  stop?.(); stop = null;
  if (D?.demo) { ready([]); return; }
  ready(readyYears);
}
let landingY = 0;
async function startDemo(startAt) {
  landingY = screens.landing.hidden ? 0 : scrollY;
  cleanup(true);
  prefs.sequence = null;
  prefs.poster = null;
  // Opening a direct tile preview uses full synthetic showcase if a DM card is requested; Studio honors user mode.
  const mode = startAt ? ANALYSIS_MODES.FULL : prefs.mode;
  const year = import.meta.env.DEV && q.get('demo') === 'lk' ? (await import('./dev/lankaDemo.js')).lankaYear() : demoYear(mode);
  D = derive(year, { lang: prefs.lang, poster: prefs.poster });
  if (startAt) startStory(startAt);
  else ready([]);
}
async function cleanup(clearInput = true) {
  stop?.(); stop = null;
  revokeMedia?.(); revokeMedia = null;
  D = null;
  if (clearInput) {
    lastInput = null;
    await ingester.cancel();
  }
}

// ---------- credits ----------
(function credits() {
  if ($('footBy')) $('footBy').textContent = `${BRAND.creatorLine} · ${BRAND.creatorHandle}`;
  if ($('readyBy')) $('readyBy').innerHTML = `${esc(BRAND.name)} runs locally in your browser with zero tracking. <a href="/LICENSE.txt" target="_blank" rel="noopener">MIT License</a>.`;
})();

// ---------- hero phone mini stage ----------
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
  const Dm = derive(demoYear('content-only'));
  const all = storyFor(Dm);
  const list = ['year', 'clock', 'type', 'letter'].map((id) => all.find((s) => s.id === id)).filter(Boolean);
  const stopHero = play(Dm, list, {
    mini: true,
    els: { stage: mini, slides: mini.querySelector('.slides'), bars: mini.querySelector('.bars'), chap: mini.querySelector('.chap') },
  });
  new IntersectionObserver(([e]) => stopHero.pause(!e.isIntersecting)).observe(screen);
}
heroPhone();

// ---------- subtle hero parallax ----------
(function decorate() {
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

// ---------- share & calendar reminder ----------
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

(function inApp() {
  const ua = navigator.userAgent;
  const app = /Instagram/.test(ua) ? 'Instagram' : /FBAN|FBAV|FB_IAB/.test(ua) ? 'Facebook' : /musical_ly|BytedanceWebview|TikTok/i.test(ua) ? 'TikTok'
    : /LinkedInApp/.test(ua) ? 'LinkedIn' : /Snapchat/.test(ua) ? 'Snapchat' : /Twitter/.test(ua) ? 'X' : '';
  if (!app) return;
  $('inappName').textContent = app;
  $('inapp').hidden = false;
})();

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

if (q.has('demo')) startDemo(q.get('card') ?? q.get('s'));
else if (import.meta.env.DEV && q.has('persona')) openPersona(q.get('persona'));
else show('landing');

async function openPersona(id) {
  const [{ fakeExport }, { PERSONAS }] = await Promise.all([import('./dev/fakeExport.js'), import('./dev/personas.js')]);
  const files = fakeExport(PERSONAS[id] || {});
  await open({ source: makeSource(files, [...files.keys()].slice(0, 1)) });
}

if (import.meta.env.DEV) window.__scrollbackApp = { open, openPersona, startDemo, startStory, ids: () => activeSlides().map((s) => s.id), get D() { return D; } };
