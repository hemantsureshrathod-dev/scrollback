// The story player: plays a list of cards for one person's data D.
// play() returns a stop() that removes every listener and timer it added.
import { fmt, dotUnit, ringUnit } from './slides.js';
import { computeClockGeometry, computeRidgeGeometry, safeNum, safeRadius } from './svgGeom.js';
import { track } from './analytics.js';
import { BRAND, watermarkLabel } from './config/brand.js';
import { applyEdition, DEFAULT_THEME_ID } from './config/themes.js';
import { tDict } from './i18n/strings.js';
import { redactData, safeFileStem } from './privacy/redact.js';
import { openShareModal } from './share.js';

const SITE = watermarkLabel();

const FONT_SPECS = [
  '800 96px "Bricolage Grotesque Variable"',
  '700 96px "Space Grotesk Variable"',
  '500 16px "Manrope Variable"',
  '700 16px "Manrope Variable"',
  '400 32px "Instrument Serif"',
  '400 italic 32px "Instrument Serif"',
  '500 14px "IBM Plex Mono"',
  '600 14px "IBM Plex Mono"',
];
let fontsReadyPromise = null;
export function ensureFontsReady() {
  if (!fontsReadyPromise) {
    fontsReadyPromise = Promise.all(FONT_SPECS.map((f) => document.fonts.load(f).catch(() => null)))
      .then(() => document.fonts.ready)
      .catch(() => undefined);
  }
  return fontsReadyPromise;
}

// the real clock; the video recorder (reel.js) passes its own so it can step time frame by frame
const REAL = {
  now: () => performance.now(),
  raf: (f) => requestAnimationFrame(f),
  timeout: (f, ms) => setTimeout(f, ms),
  clear: (t) => clearTimeout(t),
};

// mini: a quiet, looping copy for the landing page's phone. It takes its own elements (els), has no
// controls or key handling, and never touches the page's theme colour.
// clock / reducedMotion / hideNames / autoStart: for the video recorder, which drives the cards itself
// (stop.go) on its own clock, always with motion, and with names hidden if the viewer hid them.
export function play(D, slides, { onExit, onStudio, onCustomPoster, start, theme = DEFAULT_THEME_ID, mini = false, els = null, clock = null, reducedMotion = null, hideNames = false, safeMode = false, autoStart = true } = {}) {
  const T = clock || REAL;
  const $ = (id) => (els ? els[id] : document.getElementById(id));
  const life = new AbortController();
  const sig = { signal: life.signal };
  const stage = $('stage');
  applyEdition(stage, theme);
  const host = $('slides');
  const barsEl = $('bars');
  const pauseBtn = $('pause');
  const chapEl = $('chap');
  const closeBtn = $('close');
  const studioBtn = $('studioBtn');
  const saveBtn = $('savecard');
  const saveStatus = $('saveStatus');
  const UI = tDict(D._lang).ui;
  const CH = tDict(D._lang).chapters;
  host.innerHTML = '';
  chapEl.textContent = '';
  stage.classList.remove('paused');
  const reduced = reducedMotion ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ease = 'cubic-bezier(.2,.85,.25,1)';
  const expo = 'cubic-bezier(.16,1,.3,1)';
  const inOut = 'cubic-bezier(.76,0,.24,1)';
  const spring = 'cubic-bezier(.34,1.56,.64,1)';
  let i = -1;
  let paused = false;
  let timer = null;
  let swapT = null;
  let left = 0;
  let startedAt = 0;
  let B = 0; // base delay: lets content wait for the colour wipe

  // progress bars, grouped by chapter
  const groups = [];
  slides.forEach((s, k) => {
    if (!groups.length || groups[groups.length - 1].ch !== s.ch) groups.push({ ch: s.ch, ks: [] });
    groups[groups.length - 1].ks.push(k);
  });
  barsEl.innerHTML = groups.map((g) => `<span class="grp" style="flex:${g.ks.length}">${g.ks.map(() => '<i><b></b></i>').join('')}</span>`).join('');
  const bars = [...barsEl.querySelectorAll('i')];
  // Safe to Share Mode: redacts usernames, chat names, photos, quotes, searches, creator handles, and filenames.
  // Public exports default to Safe to Share ON unless the user explicitly opts in to include personal details.
  const hideBtn = $('hidenames');
  let safePreview = !!(safeMode || hideNames);
  let includePersonal = false;
  let safeCache = null;
  const getSafeD = () => (safeCache ??= redactData(D));
  const activeD = () => (safePreview ? getSafeD() : D);
  const isExportSafe = () => safePreview || !includePersonal;

  if (hideBtn) {
    hideBtn.setAttribute('aria-pressed', String(safePreview));
    hideBtn.setAttribute('aria-label', safePreview ? 'Safe to Share preview on: show personal details' : 'Preview Safe to Share mode');
  }
  const chapterName = (ch) => (ch === BRAND.name ? `${BRAND.name} ’${D.year % 100}` : (CH[ch] || ch));

  const css = (el, name) => getComputedStyle(el).getPropertyValue(name).trim();
  const rng = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const canvas2d = (cv) => {
    const W = cv.clientWidth, H = cv.clientHeight, dpr = devicePixelRatio || 1;
    cv.width = W * dpr; cv.height = H * dpr;
    const ctx = cv.getContext('2d');
    ctx.scale(dpr, dpr);
    return { W, H, ctx };
  };
  const loop = (cv, ms, frame) => {
    if (reduced) return frame(1);
    const t0 = T.now() + B;
    const step = (t) => {
      if (!cv.isConnected) return;
      const p = Math.max(0, Math.min(1, (t - t0) / ms));
      frame(p, t - t0);
      if (p < 1) T.raf(step);
    };
    T.raf(step);
  };

  // ---------- graphics ----------
  const charts = {
    // every like as one dot; reels in the accent
    dots(cv, root) {
      const { W, H, ctx } = canvas2d(cv);
      if (!Number.isFinite(W) || !Number.isFinite(H) || W < 8 || H < 8) return;
      const unit = dotUnit(D.totals.likes);
      const N = Math.max(1, Math.round(D.totals.likes / unit)), reels = Math.round(D.totals.reelsLiked / unit);
      const cell = Math.sqrt((W * H) / N);
      const cols = Math.max(1, Math.floor(W / cell)), rows = Math.ceil(N / cols);
      const ch = H / rows, cw = W / cols, r = Math.max(0.7, Math.min(cw, ch) * 0.36);
      const fg = css(root, '--fg'), ac = css(root, '--ac');
      const rnd = rng(7);
      const kinds = Array.from({ length: N }, (_, k) => (k < reels ? 1 : 0)).sort(() => rnd() - 0.5);
      let done = 0;
      loop(cv, 2400, (p) => {
        const target = Math.floor(N * (1 - (1 - p) ** 3));
        for (let k = done; k < target; k++) {
          ctx.fillStyle = kinds[k] ? ac : fg;
          ctx.beginPath(); ctx.arc((k % cols) * cw + cw / 2, Math.floor(k / cols) * ch + ch / 2, r, 0, 7); ctx.fill();
        }
        done = target;
      });
    },

    // 24-hour Swiss chronometer: concentric dial, late-night band, sweeping hand
    clock(svg) {
      const g = computeClockGeometry(svg.clientWidth, svg.clientHeight);
      if (!g.valid) return;
      const { cx, cy, R, r0, innerR, midR, nightR, labelR } = g;
      const max = Math.max(1, ...D.hourly.map((h) => safeNum(h.all, 0)));
      const a = (h) => (h / 24) * Math.PI * 2 - Math.PI / 2;
      const bw = ((Math.PI * 2) / 24) * 0.56;
      const pt = (rr, aa) => `${(cx + safeRadius(rr) * Math.cos(aa)).toFixed(1)},${(cy + safeRadius(rr) * Math.sin(aa)).toFixed(1)}`;
      const wedge = (h, len) => {
        const safeLen = Math.max(2, safeNum(len, 2));
        const a0 = a(h) - bw / 2, a1 = a(h) + bw / 2, r1 = safeRadius(r0 + safeLen);
        return `M${pt(r0, a0)} L${pt(r1, a0)} A${r1},${r1} 0 0 1 ${pt(r1, a1)} L${pt(r0, a1)} A${r0},${r0} 0 0 0 ${pt(r0, a0)}Z`;
      };
      // late-night arc (10 PM -> 4 AM)
      const nightStroke = css(svg, '--ed-night') || '#B7A1FF';
      const n0 = a(22), n1 = a(28);
      const nightArc = `M${pt(nightR, n0)} A${nightR},${nightR} 0 0 1 ${pt(nightR, n1)}`;
      const pk = D.peakHour || 0, peakDeg = (pk / 24) * 360;
      const ticks = Array.from({ length: 24 }, (_, h) => {
        const aa = a(h);
        return `<line x1="${(cx + (R - 3) * Math.cos(aa)).toFixed(1)}" y1="${(cy + (R - 3) * Math.sin(aa)).toFixed(1)}" x2="${(cx + R * Math.cos(aa)).toFixed(1)}" y2="${(cy + R * Math.sin(aa)).toFixed(1)}" stroke="currentColor" stroke-opacity="${h % 6 === 0 ? 0.5 : 0.2}" stroke-width="${h % 6 === 0 ? 1.5 : 1}"/>`;
      }).join('');
      const labels = [0, 6, 12, 18].map((h) => {
        const x = cx + labelR * Math.cos(a(h)), y = cy + labelR * Math.sin(a(h));
        return `<text x="${x}" y="${y}" font-size="12" font-weight="700" fill="currentColor" opacity=".82" text-anchor="middle" dominant-baseline="middle">${['12A', '6A', '12P', '6P'][h / 6]}</text>`;
      }).join('');
      const spokeMax = Math.max(4, R - r0 - 4);
      svg.innerHTML = `
        <circle cx="${cx}" cy="${cy}" r="${safeRadius(R)}" fill="none" stroke="currentColor" stroke-opacity=".14"/>
        <circle cx="${cx}" cy="${cy}" r="${midR}" fill="none" stroke="currentColor" stroke-opacity=".08" stroke-dasharray="3 4"/>
        <path d="${nightArc}" fill="none" stroke="${nightStroke}" stroke-width="3" stroke-linecap="round" opacity=".75"/>
        ${ticks}
        ${D.hourly.map((h) => {
          const val = Math.max(0, safeNum(h.all, 0));
          return `<path d="${wedge(h.h, Math.max(4, (spokeMax * val) / max))}" fill="${h.h === pk ? 'var(--ac)' : 'currentColor'}" fill-opacity="${h.h === pk ? 1 : 0.22 + 0.55 * (val / max)}" style="transform-origin:${cx}px ${cy}px" data-spoke="${h.h}"/>`;
        }).join('')}
        ${labels}
        <line x1="${cx}" y1="${cy}" x2="${cx}" y2="${cy - R + 4}" stroke="var(--ac)" stroke-width="2.5" stroke-linecap="round" style="transform-origin:${cx}px ${cy}px;transform:rotate(${peakDeg}deg)" data-hand/>
        <circle cx="${cx}" cy="${cy}" r="${innerR}" fill="var(--bg)" stroke="currentColor" stroke-opacity=".14"/>
        <circle cx="${cx}" cy="${cy}" r="4.5" fill="var(--ac)"/>
        <text x="${cx}" y="${cy - 14}" text-anchor="middle" font-size="12" fill="currentColor" opacity=".78">PEAK ${pk > 12 ? pk - 12 : pk || 12}${pk >= 12 ? 'PM' : 'AM'}</text>
        <text x="${cx}" y="${cy + 18}" text-anchor="middle" font-size="16" font-weight="800" fill="var(--ac)">${fmt(D.hourly[pk]?.all || 0)}</text>`;
      if (reduced) return;
      const T = 2100;
      svg.querySelector('[data-hand]').animate([{ transform: `rotate(${peakDeg - 352.5}deg)` }, { transform: `rotate(${peakDeg}deg)` }], { duration: T, delay: B + 300, easing: 'cubic-bezier(.4,.05,.3,1)', fill: 'both' });
      svg.querySelectorAll('[data-spoke]').forEach((p) => {
        const h = +p.dataset.spoke, order = (h - pk - 1 + 24) % 24;
        const at = B + 300 + T * (0.04 + 0.92 * ((order + 1) / 24) ** 0.85);
        p.animate([{ transform: 'scale(.15)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 520, delay: at, easing: spring, fill: 'both' });
        if (h === pk) p.animate([{ transform: 'none' }, { transform: 'scale(1.1)' }, { transform: 'none' }], { duration: 700, delay: at + 500, easing: ease });
      });
    },

    // zero-baseline monthly editorial timeline giving every month a clear marker
    ridge(svg) {
      const g = computeRidgeGeometry(svg.clientWidth, svg.clientHeight);
      if (!g.valid) return;
      const { W, H } = g;
      const m = D.monthly, n = m.length;
      if (!n) return;
      const pad = { l: 8, r: 8, t: 36, b: 26 };
      const max = Math.max(1, ...m.map((x) => x.all));
      const X = (k) => (n <= 1 ? W / 2 : pad.l + (k * (W - pad.l - pad.r)) / (n - 1));
      const Y = (v) => H - pad.b - (v / max) * (H - pad.t - pad.b);
      let d = `M${X(0)},${Y(m[0].all)}`;
      for (let k = 1; k < n; k++) {
        const x0 = X(k - 1), x1 = X(k), xm = (x0 + x1) / 2;
        d += ` C${xm},${Y(m[k - 1].all)} ${xm},${Y(m[k].all)} ${x1},${Y(m[k].all)}`;
      }
      const pk = m.indexOf(D.peakMonth);
      const px = X(pk), py = Y(D.peakMonth.all);
      const anchor = px > W * 0.7 ? 'end' : px < W * 0.3 ? 'start' : 'middle';
      const midY = Y(max / 2);
      svg.innerHTML = `
        <line x1="${pad.l}" y1="${H - pad.b}" x2="${W - pad.r}" y2="${H - pad.b}" stroke="currentColor" stroke-opacity=".28"/>
        <line x1="${pad.l}" y1="${midY}" x2="${W - pad.r}" y2="${midY}" stroke="currentColor" stroke-opacity=".16" stroke-dasharray="3 4"/>
        <defs><clipPath id="ridge-clip"><rect x="0" y="0" width="${W}" height="${H}" data-sweep/></clipPath></defs>
        <g clip-path="url(#ridge-clip)">
          <path d="${d} L${X(n - 1)},${H - pad.b} L${X(0)},${H - pad.b}Z" fill="currentColor" fill-opacity=".16"/>
          <path d="${d}" fill="none" stroke="var(--ac)" stroke-width="3" stroke-linecap="round"/>
          ${m.map((x, k) => `<circle cx="${X(k)}" cy="${Y(x.all)}" r="${k === pk ? 5 : 2.5}" fill="${k === pk ? 'var(--ac)' : 'currentColor'}" opacity="${k === pk ? 1 : 0.65}"/>`).join('')}
        </g>
        <g data-peak>
          <line x1="${px}" y1="${py}" x2="${px}" y2="${H - pad.b}" stroke="var(--ac)" stroke-width="1.5" stroke-dasharray="3 3"/>
          <circle cx="${px}" cy="${py}" r="6.5" fill="var(--ac)" stroke="var(--bg)" stroke-width="2.5"/>
          <text x="${px}" y="${py - 15}" text-anchor="${anchor}" font-size="13.5" font-weight="800" fill="var(--ac)">${fmt(D.peakMonth.all)} actions</text>
        </g>
        ${m.map((x, k) => `<text x="${X(k)}" y="${H - 5}" text-anchor="${k === 0 ? 'start' : k === n - 1 ? 'end' : 'middle'}" font-size="${n > 8 ? 11.5 : 13}" font-weight="${k === pk ? 800 : 600}" fill="${k === pk ? 'var(--ac)' : 'currentColor'}" opacity="${k === pk ? 1 : 0.72}">${n > 6 ? x.m[0] : x.m}</text>`).join('')}`;
      if (reduced) return;
      const sweep = svg.querySelector('[data-sweep]');
      sweep.animate([{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: 1500, delay: B + 250, easing: inOut, fill: 'both' });
      svg.querySelector('[data-peak]').animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 500, delay: B + 250 + 1500 * ((pk + 0.5) / Math.max(1, n)), easing: ease, fill: 'both' });
    },

    // reels as energetic directional frame stacks: received vs sent
    reels(svg) {
      const g = computeRidgeGeometry(svg.clientWidth, svg.clientHeight);
      if (!g.valid) return;
      const { W, H } = g;
      const per = [1, 2, 5, 10, 25, 50, 100, 250, 500].find((u) => Math.max(D.totals.reelsReceived, D.totals.reelsSent) / u <= 110) || 1000;
      const a = Math.ceil(D.totals.reelsReceived / per), b = Math.ceil(D.totals.reelsSent / per);
      const cols = Math.ceil(Math.max(a, b) / Math.max(1, Math.floor((H - 34) / 16)));
      const colW = (W / 2 - 18) / Math.max(1, cols);
      const rowsMax = Math.ceil(Math.max(a, b) / Math.max(1, cols));
      const ch = Math.min(13, (H - 34) / Math.max(1, rowsMax) - 2.5);
      const stack = (count, x0, fill) => Array.from({ length: count }, (_, k) => {
        const c = k % cols, rI = Math.floor(k / cols);
        return `<rect x="${x0 + c * colW + 1}" y="${H - 30 - (rI + 1) * (ch + 2.5)}" width="${Math.max(2, colW - 3)}" height="${Math.max(2, ch)}" rx="2" fill="${fill}" data-k="${rI * cols + c}"/>`;
      }).join('');
      svg.innerHTML = `
        <line x1="0" y1="${H - 26}" x2="${W}" y2="${H - 26}" stroke="currentColor" stroke-opacity=".2"/>
        ${stack(a, 0, 'var(--ac)')}${stack(b, W / 2 + 18, '#D7F568')}
        <text x="0" y="${H - 6}" font-size="13.5" font-weight="700" fill="var(--ac)">↙ Came in</text>
        <text x="${W / 2 + 18}" y="${H - 6}" font-size="13.5" font-weight="700" fill="#D7F568">↗ Went out</text>
        <text x="${W}" y="14" text-anchor="end" font-size="12.5" fill="currentColor" opacity=".75">each frame = ${per} reel${per === 1 ? '' : 's'}</text>`;
      if (reduced) return;
      svg.querySelectorAll('[data-k]').forEach((r) => {
        r.animate([{ opacity: 0, transform: `translateY(${-H * 0.5}px)` }, { opacity: 1, transform: 'none' }], { duration: 580, delay: B + 220 + +r.dataset.k * 16, easing: expo, fill: 'both' });
      });
    },

    // story rings, one per 25 stories watched, opening in a diagonal wave
    rings(cv, root) {
      const { W, H, ctx } = canvas2d(cv);
      const top = 22, n = Math.ceil(D.totals.storyViews / ringUnit(D.totals.storyViews));
      const h = H - top;
      const cell = Math.sqrt((W * h) / n);
      const cols = Math.max(1, Math.floor(W / cell)), rows = Math.ceil(n / cols);
      const cw = W / cols, ch = h / rows, r = Math.min(cw, ch) * 0.38;
      const fg = css(root, '--fg'), ac = css(root, '--ac');
      const span = cols + rows - 2 || 1;
      loop(cv, 1700, (p) => {
        ctx.clearRect(0, 0, W, H);
        for (let k = 0; k < n; k++) {
          const c = k % cols, rr = Math.floor(k / cols);
          const q = Math.max(0, Math.min(1, (p * 1.25 - ((c + rr) / span)) * 4));
          if (!q) continue;
          const x = c * cw + cw / 2, y = top + rr * ch + ch / 2;
          ctx.lineWidth = Math.max(1.2, r * 0.28);
          ctx.strokeStyle = ac;
          ctx.beginPath(); ctx.arc(x, y, r * q, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * q); ctx.stroke();
          ctx.fillStyle = fg;
          ctx.beginPath(); ctx.arc(x, y, r * 0.38 * q, 0, 7); ctx.fill();
        }
      });
    },

    // the top emoji rains down into a mound; the unit adapts so the mound fits its box
    rain(cv) {
      const { W, H, ctx } = canvas2d(cv);
      const e = D.emoji.dm[0];
      const size = Math.max(20, Math.min(36, W / 11));
      const cols = Math.max(6, Math.floor(W / (size * 0.74))), cw = W / cols, rowH = size * 0.52;
      const maxRows = Math.max(2, Math.floor((H - 30) / rowH));
      const mid = (cols - 1) / 2;
      const profile = Array.from({ length: cols }, (_, c) => Math.max(1, Math.round(maxRows * 0.95 * Math.max(0, 1 - ((c - mid) / (cols / 2 + 0.5)) ** 2) ** 0.45)));
      const capacity = profile.reduce((a, b) => a + b, 0);
      const per = [10, 20, 25, 50, 100, 200, 500].find((u) => e.count / u <= capacity) || Math.ceil(e.count / capacity);
      const n = Math.round(e.count / per);
      const note = cv.parentElement.querySelector('.note');
      if (note) note.textContent = `each one falling = ${per} sent`;
      const heights = new Array(cols).fill(0);
      const r = rng(5);
      const items = [];
      for (let k = 0; k < n; k++) {
        let col = Math.min(cols - 1, Math.floor(((r() + r()) / 2) * cols));
        for (let d = 1; heights[col] >= profile[col] && d < cols; d++) {
          const a = col + (r() > 0.5 ? d : -d);
          if (a >= 0 && a < cols && heights[a] < profile[a]) { col = a; break; }
        }
        if (heights[col] >= profile[col]) break;
        const lvl = heights[col]++;
        items.push({ x: (col + 0.5) * cw + (r() - 0.5) * cw * 0.55, sy: -size - r() * 80, ty: H - (lvl + 0.55) * rowH + (r() - 0.5) * rowH * 0.3, delay: k * (1500 / n), rot: (r() - 0.5) * 1.3 });
      }
      const bounce = (x) => {
        const n1 = 7.5625, d1 = 2.75;
        if (x < 1 / d1) return n1 * x * x;
        if (x < 2 / d1) return n1 * (x -= 1.5 / d1) * x + 0.75;
        if (x < 2.5 / d1) return n1 * (x -= 2.25 / d1) * x + 0.9375;
        return n1 * (x -= 2.625 / d1) * x + 0.984375;
      };
      ctx.font = `${size}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const dur = 760;
      loop(cv, 1500 + dur, (p, t) => {
        ctx.clearRect(0, 0, W, H);
        for (const it of items) {
          const q = reduced ? 1 : Math.max(0, Math.min(1, (t - it.delay) / dur));
          if (!reduced && t < it.delay) continue;
          const y = it.sy + (it.ty - it.sy) * bounce(q);
          ctx.save(); ctx.translate(it.x, y); ctx.rotate(it.rot * q); ctx.fillText(e.e, 0, 0); ctx.restore();
        }
      });
    },

    // dual-constellation social circle viz: two distinct groups (followed vs followers)
    faces(cv, root) {
      const { W, H, ctx } = canvas2d(cv);
      const p = D.profile, total = Math.max(1, p.newFollows + p.newFollowers);
      const per = [1, 2, 5, 10, 20, 50, 100, 250, 500].find((u) => total / u <= 160) || Math.ceil(total / 160);
      const a = Math.min(90, Math.round(p.newFollows / per));
      const b = Math.min(90, Math.round(p.newFollowers / per));
      const note = cv.parentElement.querySelector('.note');
      if (note) note.textContent = per === 1 ? 'each node = 1 account' : `each node ≈ ${per} accounts`;
      const fg = css(root, '--fg'), ac = css(root, '--ac'), bg = css(root, '--bg');
      const cy = H * 0.52;
      const rA = Math.min(W * 0.22, H * 0.36);
      const rB = Math.min(W * 0.22, H * 0.36);
      const cxA = W * 0.28, cxB = W * 0.72;
      const golden = Math.PI * (3 - Math.sqrt(5));
      const plot = (count, cx, cy0, maxR, fill, ring) => {
        const pts = [];
        for (let k = 0; k < count; k++) {
          const rad = maxR * 0.85 * Math.sqrt((k + 0.5) / Math.max(1, count));
          const ang = k * golden;
          pts.push({ x: cx + rad * Math.cos(ang), y: cy0 + rad * Math.sin(ang), r: Math.max(2.4, Math.min(5.5, maxR * 0.14)), fill, ring });
        }
        return pts;
      };
      const nodes = [...plot(a, cxA, cy, rA, fg, false), ...plot(b, cxB, cy, rB, ac, true)];
      loop(cv, 1500, (q) => {
        ctx.clearRect(0, 0, W, H);
        // subtle orbital boundary circles
        ctx.strokeStyle = fg; ctx.globalAlpha = 0.16; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(cxA, cy, rA, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = ac; ctx.globalAlpha = 0.35;
        ctx.beginPath(); ctx.arc(cxB, cy, rB, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1;
        // labels
        ctx.font = `700 11px ${getComputedStyle(document.documentElement).getPropertyValue('--text') || 'sans-serif'}`;
        ctx.textAlign = 'center';
        ctx.fillStyle = fg; ctx.fillText('YOU FOLLOWED', cxA, cy + rA + 16);
        ctx.fillStyle = ac; ctx.fillText('FOLLOWED YOU', cxB, cy + rB + 16);
        const shown = Math.ceil(nodes.length * Math.min(1, q * 1.15));
        for (let k = 0; k < shown; k++) {
          const nd = nodes[k];
          const s = Math.max(0, Math.min(1, (q * 1.25 - (k / Math.max(1, nodes.length)) * 0.7)));
          if (!s) continue;
          ctx.fillStyle = nd.fill;
          ctx.beginPath(); ctx.arc(nd.x, nd.y, nd.r * s, 0, Math.PI * 2); ctx.fill();
          if (nd.ring) {
            ctx.fillStyle = bg;
            ctx.beginPath(); ctx.arc(nd.x, nd.y, nd.r * 0.36 * s, 0, Math.PI * 2); ctx.fill();
          }
        }
      });
    },

    // a wall calendar of the year, one square per day, shaded by messages
    calendar(svg) {
      const W = svg.clientWidth, H = svg.clientHeight;
      const days = D.dmDaily || [];
      const max = Math.max(1, ...days), peak = days.indexOf(max);
      const gap = 10, labelH = 17;
      let best = null;
      for (const mc of [3, 4, 6]) {
        const mr = 12 / mc;
        const cell = Math.min((W - (mc - 1) * gap) / mc / 7, (H - mr * labelH - (mr - 1) * gap) / mr / 6);
        if (!best || cell > best.cell) best = { mc, mr, cell };
      }
      const { mc, mr, cell } = best;
      const blockW = cell * 7, blockH = labelH + cell * 6;
      const ox = (W - (mc * blockW + (mc - 1) * gap)) / 2, oy = (H - (mr * blockH + (mr - 1) * gap)) / 2;
      const s = cell * 0.8;
      let k = 0, out = '';
      for (let mo = 0; mo < 12; mo++) {
        const first = new Date(D.year, mo, 1), len = new Date(D.year, mo + 1, 0).getDate();
        const off = (first.getDay() + 6) % 7;
        const bx = ox + (mo % mc) * (blockW + gap), by = oy + Math.floor(mo / mc) * (blockH + gap);
        let g = `<text x="${bx}" y="${by + 12}" font-size="13" fill="currentColor" opacity=".82">${first.toLocaleDateString('en-US', { month: 'short' })}</text>`;
        for (let d = 0; d < len; d++, k++) {
          const idx = d + off, x = bx + (idx % 7) * cell, y = by + labelH + Math.floor(idx / 7) * cell;
          if (k >= days.length) { g += `<rect x="${x + 0.5}" y="${y + 0.5}" width="${s - 1}" height="${s - 1}" rx="${s * 0.25}" fill="none" stroke="currentColor" stroke-opacity=".18"/>`; continue; }
          const v = Math.sqrt(days[k] / max);
          g += `<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="${s * 0.25}" fill="${k === peak ? 'var(--ac)' : 'currentColor'}" fill-opacity="${k === peak ? 1 : days[k] ? 0.12 + 0.88 * v : 0.05}"${k === peak ? ' data-peakday' : ''}/>`;
        }
        out += `<g data-month="${mo}">${g}</g>`;
      }
      svg.innerHTML = out;
      if (reduced) return;
      svg.querySelectorAll('[data-month]').forEach((g) => {
        g.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 600, delay: B + 200 + +g.dataset.month * 75, easing: expo, fill: 'both' });
      });
      const pd = svg.querySelector('[data-peakday]');
      if (pd) {
        pd.style.transformBox = 'fill-box'; pd.style.transformOrigin = 'center';
        pd.animate([{ transform: 'none' }, { transform: 'scale(2.2)' }, { transform: 'none' }], { duration: 900, delay: B + 1400, easing: ease });
      }
    },
  };

  // ---------- scripted moments ----------
  const scenes = {
    // the most recent search types itself out, then the history drops in under it
    search(el) {
      if (reduced) return;
      const typed = el.querySelector('.typed');
      const text = typed.dataset.text;
      typed.textContent = '';
      const t0 = B + 500, per = Math.max(35, Math.min(85, 1300 / text.length));
      [...text].forEach((c, k) => T.timeout(() => { if (typed.isConnected) typed.textContent += c; }, t0 + k * per));
      el.querySelectorAll('.history li').forEach((li, k) =>
        li.animate([{ opacity: 0, transform: 'translateY(-10px)' }, { opacity: 1, transform: 'none' }], { duration: 450, delay: t0 + text.length * per + 200 + k * 120, easing: expo, fill: 'both' }));
    },
    chat(el) {
      if (reduced) return;
      const q = (s) => el.querySelector(s);
      q('.ts').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, delay: B + 250, fill: 'both' });
      q('.typing').animate([
        { opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'none', offset: 0.14 },
        { opacity: 1, transform: 'none', offset: 0.86 }, { opacity: 0, transform: 'scale(.7)' },
      ], { duration: 1500, delay: B + 450, easing: 'ease-out', fill: 'both' });
      q('.bubble.me').animate([{ opacity: 0, transform: 'translateY(40%) scale(.5)' }, { opacity: 1, transform: 'none' }], { duration: 760, delay: B + 1850, easing: spring, fill: 'both' });
      q('.seen').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: B + 2550, fill: 'both' });
    },
  };

  // ---------- figures ----------
  // every [data-count] becomes a rolling odometer; rightmost digits spin longest
  function buildOdometers(root) {
    if (reduced) return;
    root.querySelectorAll('[data-count]').forEach((el) => {
      const str = fmt(+el.dataset.count);
      const nDigits = str.replace(/\D/g, '').length;
      el.textContent = '';
      el.classList.add('odo');
      const sr = document.createElement('span');
      sr.className = 'sr'; sr.textContent = str;
      el.append(sr);
      let di = 0;
      for (const c of str) {
        if (!/\d/.test(c)) {
          const s = document.createElement('span');
          s.className = 'sep'; s.textContent = c; s.setAttribute('aria-hidden', 'true');
          el.append(s);
          continue;
        }
        const rows = (1 + di) * 10 + +c;
        const w = document.createElement('span');
        w.className = 'dg'; w.setAttribute('aria-hidden', 'true');
        w.innerHTML = `<span class="col" data-to="${rows}" data-i="${di}" data-n="${nDigits}">${Array.from({ length: rows + 2 }, (_, k) => `<span>${k % 10}</span>`).join('')}</span>`;
        el.append(w);
        di++;
      }
    });
  }

  // big figures and names shrink to fit their column instead of overflowing
  // The type card holds a name, a sentence, up to three stamps and two figures, and a long name or a wordy line can
  // be taller than the card. The "also" tag shrinks to one line; then everything steps down together until the
  // figures at the bottom are inside the card.
  function fitType(card) {
    card.style.removeProperty('--tf');
    const adj = card.querySelector('.type-adj');
    if (adj) {
      adj.style.fontSize = '';
      const cs = getComputedStyle(card), as = getComputedStyle(adj);
      const avail = card.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const padX = parseFloat(as.paddingLeft) + parseFloat(as.paddingRight);
      if (adj.offsetWidth > avail + 1) adj.style.fontSize = `${parseFloat(as.fontSize) * Math.max(0.55, (avail - padX) / (adj.offsetWidth - padX)) * 0.99}px`;
    }
    const last = card.querySelector('.stats');
    if (!last) return;
    const floor = card.clientHeight - parseFloat(getComputedStyle(card).paddingBottom) + 1;
    for (let tf = 1; last.offsetTop + last.offsetHeight > floor && tf > 0.5;) {
      tf = +(tf - 0.04).toFixed(2);
      card.style.setProperty('--tf', tf);
    }
  }

  function fit(root) {
    root.querySelectorAll('.type-card').forEach(fitType);
    root.querySelectorAll('.num, [data-fit], .stat strong').forEach((el) => {
      el.style.fontSize = '';
      const pc = getComputedStyle(el.parentElement);
      const avail = el.parentElement.clientWidth - parseFloat(pc.paddingLeft) - parseFloat(pc.paddingRight);
      // text inside a mask (.reveal) overflows the inner span, not the element itself
      const need = Math.max(el.scrollWidth, ...[...el.querySelectorAll('.reveal > span')].map((x) => x.scrollWidth));
      if (need > avail + 1) el.style.fontSize = `${parseFloat(getComputedStyle(el).fontSize) * (avail / need) * 0.98}px`;
    });
    // a list that has to fit the box it sits in: drop items from the end and say how many were left out
    root.querySelectorAll('[data-trim]').forEach((list) => {
      const box = list.parentElement;
      list.querySelector('.more')?.remove();
      const items = [...list.children];
      items.forEach((c) => (c.hidden = false));
      const last = [...box.children].filter((c) => getComputedStyle(c).position !== 'absolute').pop();
      const floor = () => box.clientHeight - parseFloat(getComputedStyle(box).paddingBottom) + 1;
      let shown = items.length, more = null;
      while (last.offsetTop + last.offsetHeight > floor() && shown > 3) {
        items[--shown].hidden = true;
        if (!more) { more = document.createElement('span'); more.className = `${items[0].className} more`; list.append(more); }
        more.textContent = `+${items.length - shown} more`;
      }
    });
  }

  // ---------- entrance choreography ----------
  function enter(root) {
    if (reduced) return;
    let k = 0;
    const wipeDelay = (el) => (el.closest('[data-wipe]') ? 1050 : 0);
    root.querySelectorAll('[data-a], .reveal > span').forEach((el) => {
      const isReveal = el.parentElement.classList.contains('reveal');
      el.animate(
        isReveal ? [{ transform: 'translateY(108%)' }, { transform: 'none' }] : [{ opacity: 0, transform: 'translateY(26px)' }, { opacity: 1, transform: 'none' }],
        { duration: isReveal ? 950 : 700, delay: B + 60 + k++ * 85 + wipeDelay(el), easing: expo, fill: 'both' });
    });
    root.querySelectorAll('[data-stretch]').forEach((el, j) => {
      const cs = getComputedStyle(el);
      const fin = parseFloat(cs.fontStretch) || 100;
      el.animate([{ fontStretch: `${fin >= 110 ? 62 : 125}%` }, { fontStretch: `${fin}%` }], { duration: 1500, delay: B + 80 + j * 110 + wipeDelay(el), easing: expo, fill: 'both' });
    });
    root.querySelectorAll('.odo .col').forEach((col) => {
      const di = +col.dataset.i;
      col.animate([{ transform: 'translateY(0)' }, { transform: `translateY(${-col.dataset.to}em)` }],
        { duration: 1300 + di * 160, delay: B + 200 + di * 60, easing: 'cubic-bezier(.15,.75,.2,1.035)', fill: 'both' });
    });
    root.querySelectorAll('[data-grow]').forEach((el, j) =>
      el.animate([{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: 1000, delay: B + 450 + j * 90, easing: expo, fill: 'both' }));
    root.querySelectorAll('[data-rise]').forEach((el, j) =>
      el.animate([{ transform: 'scaleY(0)' }, { transform: 'none' }], { duration: 800, delay: B + 450 + j * 55, easing: spring, fill: 'both' }));
    root.querySelectorAll('[data-pop]').forEach((el) =>
      el.animate([{ transform: 'scale(.2) rotate(-30deg)' }, { transform: 'scale(1.12) rotate(6deg)', offset: 0.7 }, { transform: 'none' }], { duration: 950, delay: B + 200, easing: ease, fill: 'both' }));
    root.querySelectorAll('[data-wipe]').forEach((el) =>
      el.animate([{ clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 950, delay: B + 900, easing: inOut, fill: 'both' }));
    root.querySelectorAll('[data-stick]').forEach((el, j) => {
      const r = el.style.getPropertyValue('--r') || '0deg';
      el.animate([
        { opacity: 0, transform: `rotate(${r}) scale(1.9)`, easing: 'cubic-bezier(.6,0,.9,.5)' },
        { opacity: 1, transform: `rotate(${r}) scale(.93)`, offset: 0.7, easing: 'ease-out' },
        { opacity: 1, transform: `rotate(${r})` },
      ], { duration: 480, delay: B + 1400 + j * 220, fill: 'both' });
    });
    root.querySelectorAll('[data-slam]').forEach((el) => {
      const at = B + 1700;
      el.animate([
        { opacity: 0, transform: 'translate(-50%,-50%) rotate(-26deg) scale(3)', easing: 'cubic-bezier(.6,0,.9,.5)' },
        { opacity: 1, transform: 'translate(-50%,-50%) rotate(-11deg) scale(.92)', offset: 0.72, easing: 'ease-out' },
        { opacity: 1, transform: 'translate(-50%,-50%) rotate(-11deg) scale(1)' },
      ], { duration: 560, delay: at, fill: 'both' });
      (el.closest('.dossier') || el.parentElement).animate([{ transform: 'none' }, { transform: 'translate(3px,2px) rotate(.4deg)' }, { transform: 'translate(-2px,-1px)' }, { transform: 'none' }], { duration: 260, delay: at + 400 });
    });
  }

  // ---------- navigation ----------
  function schedule(ms) {
    T.clear(timer);
    left = ms;
    if (!ms || reduced || paused) return;
    startedAt = T.now();
    timer = T.timeout(() => go(mini ? (i + 1) % slides.length : i + 1), ms);
  }

  function setPaused(v) {
    paused = v;
    stage.classList.toggle('paused', v);
    pauseBtn?.setAttribute('aria-label', v ? 'Play' : 'Pause');
    if (v) { T.clear(timer); left -= T.now() - startedAt; }
    else schedule(left);
  }

  function setChapter(name) {
    if (chapEl.textContent === name) return;
    if (reduced || !chapEl.textContent) { chapEl.textContent = name; return; }
    chapEl.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(-110%)', opacity: 0 }], { duration: 260, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'forwards' })
      .finished.then(() => {
        chapEl.textContent = name;
        chapEl.animate([{ transform: 'translateY(110%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 520, easing: expo, fill: 'forwards' });
      }, () => { chapEl.textContent = name; });
  }

  function go(n, origin, { force = false } = {}) {
    if (life.signal.aborted || n < 0 || n >= slides.length || (!force && n === i)) return;
    if (saveStatus) saveStatus.textContent = '';
    const dir = n > i ? 1 : -1;
    i = n;
    const s = slides[i];
    const data = activeD();
    while (host.children.length > 1) host.firstElementChild.remove();
    const old = host.lastElementChild;
    old?._wipe?.finish();

    const el = document.createElement('section');
    el.className = `slide ${s.theme}${s.flush ? ' flush' : ''}`;
    el.setAttribute('aria-label', `${s.ch}, slide ${i + 1} of ${slides.length}`);
    el.innerHTML = s.html(data);
    el.querySelectorAll('img').forEach((im) => {
      const swapBroken = () => {
        if (im.dataset.ini != null) {
          const sp = document.createElement('span');
          sp.className = `${im.className} ini`;
          sp.setAttribute('aria-hidden', 'true');
          sp.textContent = im.dataset.ini || '?';
          im.replaceWith(sp);
        } else {
          im.hidden = true;
        }
      };
      im.addEventListener('error', swapBroken, { once: true });
      if (im.complete && im.naturalWidth === 0 && im.src) swapBroken();
    });
    host.append(el);
    buildOdometers(el);
    fit(el);
    document.fonts.ready.then(() => el.isConnected && fit(el));

    const W = stage.clientWidth, H = stage.clientHeight;
    const o = origin || { x: dir > 0 ? W * 0.92 : W * 0.08, y: H * 0.55 };
    const swap = () => {
      stage.className = `stage${mini ? ' mini' : ''} ${s.theme}${paused ? ' paused' : ''}`;
      if (mini) return;
      document.documentElement.className = `playing ${s.theme}`;
      document.querySelector('meta[name=theme-color]').content = css(el, '--bg');
    };
    T.clear(swapT);
    const wiping = !force && old?.classList.contains('slide') && !reduced;
    if (wiping) {
      const R = Math.hypot(Math.max(o.x, W - o.x), Math.max(o.y, H - o.y)) + 4;
      el._wipe = el.animate([{ clipPath: `circle(0px at ${o.x}px ${o.y}px)` }, { clipPath: `circle(${R}px at ${o.x}px ${o.y}px)` }], { duration: 860, easing: inOut });
      old.animate([{ transform: 'none', opacity: 1 }, { transform: `scale(.9) translateX(${-dir * 5}%)`, opacity: 0.35 }], { duration: 860, easing: inOut, fill: 'forwards' });
      el._wipe.finished.then(() => old.remove(), () => {});
      swapT = T.timeout(swap, 330);
    } else { if (old) old.remove(); swap(); }
    B = wiping ? 280 : 0;

    setChapter(chapterName(s.ch));
    bars.forEach((b, k) => {
      b.className = k < i ? 'done' : k === i ? (s.dur ? 'now' : 'done') : '';
      b.style.setProperty('--dur', `${s.dur || 1}s`);
    });
    const nb = bars[i].firstChild; nb.style.animation = 'none'; void nb.offsetWidth; nb.style.animation = '';

    T.raf(() => {
      el.querySelectorAll('[data-chart]').forEach((c) => charts[c.dataset.chart]?.(c, el));
      el.querySelectorAll('[data-scene]').forEach((c) => scenes[c.dataset.scene]?.(c));
      enter(el);
    });
    if (s.id === 'summary' && !mini) wireSummary(el);
    schedule(s.dur * 1000);
  }

  // render a node to a PNG, then share it (phones) or download it (desktop)
  let canShareFiles = false;
  try { canShareFiles = !!navigator.canShare?.({ files: [new File([''], 'a.png', { type: 'image/png' })] }) && matchMedia('(pointer: coarse)').matches; } catch { canShareFiles = false; }
  // place the render on a 1080x1920 (9:16) canvas so it fills an Instagram story exactly
  async function toStory(raw, node) {
    const W = 1080, H = 1920;
    let bg = 'transparent', n = node;
    while (n && (bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)')) { bg = getComputedStyle(n).backgroundColor; n = n.parentElement; }
    if (node.id === 'poster') { n = node.parentElement; while (n) { const c = getComputedStyle(n).backgroundColor; if (c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') { bg = c; break; } n = n.parentElement; } }
    const img = await createImageBitmap(raw);
    const px = node.id === 'poster' ? 64 : 0, py = node.id === 'poster' ? 140 : 0; // clear of Instagram's top/bottom bars while preserving footer breathing room
    const k = Math.min((W - px * 2) / img.width, (H - py * 2) / img.height);
    const w = Math.round(img.width * k), h = Math.round(img.height * k);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = bg && bg !== 'rgba(0, 0, 0, 0)' ? bg : '#141011'; g.fillRect(0, 0, W, H);
    g.imageSmoothingQuality = 'high';
    try {
      const x = Math.round((W - w) / 2), y = Math.round((H - h) / 2);
      g.drawImage(img, x, y, w, h);
      if (node.id !== 'poster') stamp(g, node, x, y, w, h);
    } finally {
      img.close?.();
    }
    return new Promise((r, j) => c.toBlob((b) => {
      c.width = 0; c.height = 0;
      b ? r(b) : j(new Error('Could not render this card as a PNG.'));
    }, 'image/png'));
  }
  // write the site's address in the card's empty bottom padding, so a card shared on its own still
  // leads back here (the poster already carries it)
  function stamp(g, node, x, y, w, h) {
    const foot = node.classList.contains('flush') ? node.lastElementChild || node : node;
    const css = getComputedStyle(foot);
    const k = w / node.clientWidth; // canvas px per CSS px
    const band = Math.max(parseFloat(css.paddingBottom) || 0, 36) * k;
    const size = Math.round(Math.min(30, Math.max(22, band * 0.3)));
    const family = getComputedStyle(document.documentElement).getPropertyValue('--text').trim() || 'system-ui, sans-serif';
    g.save();
    g.font = `700 ${size}px ${family}`;
    g.fillStyle = css.color;
    g.globalAlpha = 0.6;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(SITE, x + w / 2, y + h - band / 2);
    g.restore();
  }
  async function renderPngBlob(node) {
    const { toBlob } = await import('html-to-image');
    await ensureFontsReady();
    // Safari drops <img> pixels from html-to-image's first pass: inline every image as a data URL,
    // wait for it to decode, and render twice (the first pass only warms Safari's image cache).
    const restore = [];
    await Promise.all([...node.querySelectorAll('img')].map(async (im) => {
      if (!im.src || im.src.startsWith('data:')) return;
      if (!im.src.startsWith('blob:') && !im.src.startsWith(`${location.origin}/`)) return;
      try {
        const b = await (await fetch(im.src)).blob();
        const url = await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });
        restore.push([im, im.src]); im.src = url; await im.decode().catch(() => {});
      } catch { /* keep the original src */ }
    }));
    const opts = { pixelRatio: Math.max(2, 1080 / node.clientWidth), filter: (n) => !n.classList?.contains('actions') && !n.classList?.contains('share-opt') };
    let raw;
    try { await toBlob(node, opts).catch(() => {}); raw = await toBlob(node, opts); }
    finally { restore.forEach(([im, src]) => { im.src = src; }); }
    if (!raw) throw new Error('Could not render this card as a PNG.');
    return await toStory(raw, node);
  }
  async function exportImage(node, name, { returnBlob = false } = {}) {
    const blob = await renderPngBlob(node);
    if (returnBlob) return blob;
    if (canShareFiles) {
      await navigator.share({ files: [new File([blob], name, { type: 'image/png' })], title: `${BRAND.name} ’${D.year % 100}` });
      return 'shared';
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return 'saved';
  }
  const fileName = (what, safe = isExportSafe()) => `${safeFileStem(D, safe)}-${what}.png`;

  // Renders a genuine redacted DOM/canvas copy off-screen when Safe to Share is active for exports
  // while the user is viewing unredacted slides on screen (no removable visual overlay).
  async function exportSafeSlide(slideObj, posterOnly, name, { returnBlob = false } = {}) {
    const rig = document.createElement('div');
    rig.className = 'reel-rig';
    rig.setAttribute('aria-hidden', 'true');
    rig.inert = true;
    const rigStage = document.getElementById('stage').cloneNode(true);
    rigStage.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
    for (const a of ['id', 'tabindex', 'aria-live']) rigStage.removeAttribute(a);
    rigStage.className = 'stage mini';
    rigStage.style.cssText = `width:${stage.clientWidth || 390}px;height:${stage.clientHeight || 693}px`;
    rig.append(rigStage);
    document.body.append(rig);
    const rigHost = rigStage.querySelector('.slides');
    const stopRig = play(getSafeD(), [slideObj], {
      mini: true, theme: stage.dataset.edition || theme, reducedMotion: true, autoStart: false,
      els: { stage: rigStage, slides: rigHost, bars: rigStage.querySelector('.bars'), chap: rigStage.querySelector('.chap') },
    });
    try {
      stopRig.go(0);
      await ensureFontsReady();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      await new Promise((r) => setTimeout(r, 30));
      const rigSlide = rigHost.lastElementChild;
      const target = posterOnly ? rigSlide.querySelector('#poster') : rigSlide;
      return await exportImage(target, name, { returnBlob });
    } finally {
      stopRig();
      rig.remove();
    }
  }

  function wireSummary(el) {
    el.querySelector('#again').addEventListener('click', (e) => { e.stopPropagation(); go(0); });
    const opt = el.querySelector('#includePersonal');
    if (opt) {
      opt.checked = includePersonal;
      opt.addEventListener('change', (e) => {
        e.stopPropagation();
        if (opt.checked && !D.demo) {
          const ok = window.confirm('Include personal usernames, chat names, photos, searches, and message quotes in exported images and videos?');
          if (!ok) { opt.checked = false; includePersonal = false; return; }
        }
        includePersonal = opt.checked;
        if (saveStatus) saveStatus.textContent = isExportSafe() ? UI.safeOn : UI.safeOff;
      });
    }
    // the highlight reel as an MP4, made on this device (reel.js loads only when asked for)
    el.querySelector('#customPoster')?.addEventListener('click', (e) => {
      e.stopPropagation();
      onCustomPoster?.();
    });
    const vid = el.querySelector('#video');
    vid?.addEventListener('click', async (e) => {
      e.stopPropagation();
      try {
        const { openReel } = await import('./reel.js');
        openReel(D, slides, { safeShare: isExportSafe(), includePersonal, theme: stage.dataset.edition || theme });
      } catch (err) {
        console.error(err);
        track('reel_failed', { reason: 'load_error', stage: 'opening' });
        vid.textContent = UI.tryAgain;
      }
    });
    el.querySelector('#shareWrapped')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const safe = isExportSafe();
      const name = fileName('poster', safe);
      openShareModal({
        title: `${BRAND.name} ’${D.year % 100}`,
        fileName: name,
        mime: 'image/png',
        isSafe: safe,
        lang: D._lang,
        prepareFile: () => (safe && !safePreview
          ? exportSafeSlide(slides[i], true, name, { returnBlob: true })
          : exportImage(el.querySelector('#poster'), name, { returnBlob: true })),
      });
    });
    const btn = el.querySelector('#save');
    const idle = UI.saveImage;
    btn.textContent = idle;
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      btn.textContent = UI.rendering;
      try {
        const safe = isExportSafe();
        const name = fileName('poster', safe);
        const method = safe && !safePreview
          ? await exportSafeSlide(slides[i], true, name)
          : await exportImage(el.querySelector('#poster'), name);
        btn.textContent = method === 'saved' ? (safe ? UI.savedSafe : UI.saved) : idle;
        track('card_exported', { card_id: 'summary', method });
      } catch (err) {
        if (err?.name !== 'AbortError') console.error(err);
        btn.textContent = err?.name === 'AbortError' ? idle : UI.tryAgain;
        if (err?.name !== 'AbortError') track('card_export_failed', { card_id: 'summary' });
      }
    });
  }

  // save whichever card is on screen, finished, as an image
  let downAt = 0, holdT = null, held = false;
  if (!mini) {
    saveBtn?.addEventListener('click', async (e) => {
      e.stopPropagation();
      const el = host.lastElementChild;
      if (!el?.classList.contains('slide') || saveBtn.classList.contains('busy')) return;
      const was = paused;
      if (!paused) setPaused(true);
      document.getAnimations().forEach((a) => { try { if (a.effect?.getTiming().iterations !== Infinity) a.finish(); } catch { /* ignore */ } });
      saveBtn.classList.add('busy');
      const safe = isExportSafe();
      if (saveStatus) saveStatus.textContent = safe ? UI.preparingSafePng : UI.preparingPng;
      try {
        const name = fileName(slides[i].id, safe);
        const method = safe && !safePreview
          ? await exportSafeSlide(slides[i], false, name)
          : await exportImage(el, name);
        if (saveStatus) saveStatus.textContent = method === 'saved' ? (safe ? UI.dlSafe : UI.dlDone) : (safe ? UI.sharedSafe : UI.sharedDone);
        track('card_exported', { card_id: slides[i].id, method });
      } catch (err) {
        if (err?.name !== 'AbortError') {
          console.error(err);
          if (saveStatus) saveStatus.textContent = 'Could not save. Tap to retry.';
          track('card_export_failed', { card_id: slides[i].id });
        } else if (saveStatus) saveStatus.textContent = 'Canceled';
      } finally {
        saveBtn.classList.remove('busy');
        if (!was) setPaused(false);
      }
    }, sig);

    // tap zones: left third back, rest forward; press-and-hold pauses (ignore controls/dialogs)
    stage.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button, label, input, a, .top, .actions, .share-opt, dialog')) return;
      downAt = performance.now(); held = false;
      holdT = setTimeout(() => { held = true; if (!paused) setPaused(true); }, 260);
    }, sig);
    stage.addEventListener('pointerup', (e) => {
      clearTimeout(holdT);
      if (e.target.closest('button, label, input, a, .top, .actions, .share-opt, dialog') || !downAt) return;
      downAt = 0;
      if (held) { setPaused(false); return; }
      const r = stage.getBoundingClientRect();
      const o = { x: e.clientX - r.left, y: e.clientY - r.top };
      navigator.vibrate?.(6);
      go(o.x < r.width * 0.3 ? i - 1 : i + 1, o);
    }, sig);
    stage.addEventListener('pointercancel', () => { clearTimeout(holdT); downAt = 0; if (held) setPaused(false); }, sig);
    pauseBtn.addEventListener('click', (e) => { e.stopPropagation(); setPaused(!paused); }, sig);
    hideBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      safePreview = !safePreview;
      hideBtn.setAttribute('aria-pressed', String(safePreview));
      hideBtn.setAttribute('aria-label', safePreview ? UI.safePreviewOn : UI.safePreviewOff);
      go(i, null, { force: true });
      if (saveStatus) saveStatus.textContent = safePreview ? UI.safePreviewOn : UI.safePreviewOff;
    }, sig);
    closeBtn?.addEventListener('click', (e) => { e.stopPropagation(); onExit?.(); }, sig);
    studioBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      const wasPaused = paused;
      if (!paused) setPaused(true);
      onStudio?.(slides[i]?.id, () => { if (!wasPaused) setPaused(false); });
    }, sig);
    document.querySelector('.nav-prev').addEventListener('click', () => go(i - 1), sig);
    document.querySelector('.nav-next').addEventListener('click', () => go(i + 1), sig);
    addEventListener('keydown', (e) => {
      if (document.querySelector('dialog[open]')) return;
      if (e.key === 'ArrowRight') go(i + 1);
      else if (e.key === 'ArrowLeft') go(i - 1);
      else if (e.key === ' ') { e.preventDefault(); setPaused(!paused); }
      else if (e.key === 'Escape') onExit?.();
    }, sig);
    document.addEventListener('visibilitychange', () => { if (document.hidden && !paused) setPaused(true); }, sig);
  }

  // refit and redraw at real size when the stage resizes
  let rz;
  const ro = new ResizeObserver(() => {
    clearTimeout(rz);
    rz = setTimeout(() => {
      const el = host.lastElementChild;
      if (!el?.classList.contains('slide')) return;
      fit(el);
      B = 0;
      el.querySelectorAll('[data-chart]').forEach((c) => charts[c.dataset.chart]?.(c, el));
    }, 150);
  });
  if (!clock) ro.observe(stage); // a recorder's stage never resizes, and a redraw on real time would break its frames

  if (!mini) window.__scrollback = { go, slides: slides.map((s) => s.id) }; // debug hook for layout checks

  // preload images and bundled local OFL fonts, then start
  if (autoStart) {
    [D.profile.avatar, ...D.storyMedia.map((s) => s.src), ...D.posts.flatMap((p) => p.images)].filter(Boolean).forEach((src) => { const im = new Image(); im.src = src; });
    ensureFontsReady().then(() => { if (!life.signal.aborted) go(Math.max(0, slides.findIndex((s) => s.id === start))); });
  }

  function stop() {
    life.abort();
    ro.disconnect();
    T.clear(timer); T.clear(swapT); clearTimeout(holdT); clearTimeout(rz);
    host.innerHTML = '';
    i = -1;
    if (!mini) document.documentElement.className = '';
  }
  stop.pause = (v) => { if (i >= 0 && v !== paused) setPaused(v); };
  stop.go = (n) => go(n);
  stop.setTheme = (th) => applyEdition(stage, th);
  return stop;
}
