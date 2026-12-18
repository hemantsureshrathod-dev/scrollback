// The video: a highlight reel of the cards the viewer picks (about 30 s by default), made on their device.
//
// How it works: a hidden 9:16 copy of the story stage plays the chosen cards on a virtual clock. For every
// frame the clock steps 1/30 s, every animation on the stage (Web Animations and CSS ones) is paused at
// exactly that moment, the stage is rasterised with modern-screenshot (html-to-image only supplies the font CSS),
// and the frame goes to the browser's own H.264 encoder (WebCodecs, through mediabunny) into an MP4.
// Nothing leaves the device.
import { play, ensureFontsReady } from './player.js';
import { track } from './analytics.js';
import { BRAND, watermarkLabel } from './config/brand.js';
import { applyEdition, DEFAULT_THEME_ID } from './config/themes.js';
import { tDict } from './i18n/strings.js';
import { redactData, safeFileStem } from './privacy/redact.js';
import { openShareModal } from './share.js';
import { esc } from './slides.js';

const W = 1080, H = 1920;          // the video, in pixels: an Instagram story exactly
const SW = 432, SH = 768;          // the hidden stage, in CSS pixels: 9:16, a large phone's width, exactly 2.5× smaller
const FPS = 30;

// The progress bar front-loads: the first 30% of the work fills 68% of the bar, and the last 70% fill the
// remaining 32%. Early good news keeps people waiting (Conrad et al., "First impressions matter", 2005), and the
// tail still moves steadily, because a bar that looks stuck feels longer (Harrison et al., 2007). It only ever
// goes up and reaches 100% when the video is done.
const FAST_AT = 0.3, FAST_TO = 0.68;
const shown = (f) => (f <= FAST_AT ? (f * FAST_TO) / FAST_AT : FAST_TO + ((f - FAST_AT) * (1 - FAST_TO)) / (1 - FAST_AT));
const SITE = watermarkLabel();

// Roughly how long one frame of each card takes to draw (ms), measured after the counter stand-ins and the overlapped
// encode made drawing cheaper; only the ratios matter. A busy card costs ten times a quiet one, so the
// bar counts work done rather than frames done; otherwise it crawls through the heavy cards and races the light ones.
const FRAME_COST = {
  cover: 106, first: 58, likes: 30, clock: 26, year: 28, creators: 21, tags: 17, searches: 25, audience: 41,
  inbox: 115, person: 69, midnight: 28, timing: 29, streak: 25, quiet: 24, unexpected: 24, comeback: 25,
  reels: 68, emojiEvo: 28, vocabEvo: 26, language: 50, textage: 36, stories: 66, posts: 31, faces: 29,
  unfollows: 26, music: 30, algorithm: 19, type: 25, awards: 30, letter: 24, summary: 18, outro: 21,
};
const DEFAULT_COST = 60;

// cards worth showing, best first; unless the viewer picks, the reel takes the first four they have, plus their type
const PICKS = ['textage', 'clock', 'person', 'midnight', 'streak', 'awards', 'emojiEvo', 'reels', 'unexpected', 'comeback', 'quiet', 'vocabEvo', 'letter', 'year', 'tags', 'likes', 'searches', 'creators', 'inbox', 'timing', 'language', 'audience', 'stories', 'faces', 'music', 'posts', 'unfollows', 'algorithm', 'first'];
const MIDDLE = 4;
const MIN_PICKS = 5;           // fewer and it's barely a reel (or every card the viewer has, if that's fewer)
const STORY_MAX = 60;          // seconds an Instagram story plays in one piece; longer videos are split into parts
// always in: the cover first, then the poster and the outro; everything else can be picked
const LOCKED = new Set(['cover', 'summary']);
// what each card is called in the picker
const NAMES = {
  first: 'First moment', likes: 'Your likes', clock: 'Favourite hour', year: 'Loudest month', creators: 'Top creator',
  tags: 'What you scrolled', searches: 'Searches', audience: 'What you watched', inbox: 'Messages sent',
  person: 'Number one chat', midnight: 'Midnight person', timing: 'Reply speed', streak: 'Unbroken streak',
  quiet: 'Gone quiet', unexpected: 'Unexpected spike', comeback: 'The comeback', reels: 'Reels & partner',
  emojiEvo: 'Emoji arc', vocabEvo: 'Words by quarter', language: 'Your word', textage: 'Texting age',
  stories: 'Stories', posts: 'Posts', faces: 'New faces', unfollows: 'Unfollows', music: 'Songs saved',
  algorithm: 'The algorithm', type: 'Your type', awards: 'ScrollBack awards', letter: 'Year-end letter',
};
// seconds each card holds, counted from the moment it starts to wipe in
const HOLD = { cover: 3.2, middle: 4.2, type: 4.6, summary: 4.4, outro: 3 };
// A picked card holds for as long as it takes to finish moving, plus time to read it. These are the seconds each
// card's animation takes to settle (measured on the virtual clock, ignoring endless ambient loops).
const SETTLE = {
  first: 3.2, likes: 2.7, clock: 3.8, year: 2.1, creators: 2.1, tags: 3.0, searches: 3.0, audience: 2.4, inbox: 2.6,
  person: 2.2, midnight: 2.2, timing: 2.2, streak: 2.4, quiet: 2.2, unexpected: 2.2, comeback: 2.2, reels: 2.8,
  emojiEvo: 2.3, vocabEvo: 2.2, language: 2.6, textage: 2.6, stories: 2.2, posts: 1.3, faces: 2.1,
  unfollows: 2.1, music: 1.4, algorithm: 2.6, awards: 2.5, letter: 2.2,
};
const READ = 1.5, MIN_HOLD = 3;
// cards with more to read than the usual line or two get extra time on top of READ
const READ_MORE = { person: 0.7, awards: 0.8, letter: 1.4 };
const holdFor = (id) => (id === 'type' ? HOLD.type : SETTLE[id] == null ? HOLD.middle : Math.max(MIN_HOLD, SETTLE[id] + READ + (READ_MORE[id] ?? 0)));

// the last card: where to make your own
const OUTRO = {
  id: 'outro', ch: 'The mirror', theme: 't-tomato', dur: 0,
  html: () => `
    <div class="grow"></div>
    <div class="outro">
      <h2 class="outro-h"><span class="reveal"><span data-stretch>${esc(BRAND.name)}</span></span></h2>
      <p class="p" data-a>${esc(BRAND.tagline)} ${esc(BRAND.description)} No tracking, nothing uploaded.</p>
      <span class="outro-url" data-a>${esc(SITE)}</span>
    </div>
    <div class="grow"></div>`,
};

// the cards the viewer can choose from, in story order
export function pickable(slides) {
  return slides.filter((s) => !LOCKED.has(s.id) && NAMES[s.id]).map((s) => s.id);
}
// the reel's cards when the viewer doesn't choose
export function defaultPicks(slides) {
  const all = pickable(slides), have = new Set(all);
  const picks = new Set([...PICKS.filter((id) => have.has(id)).slice(0, MIDDLE), ...(have.has('type') ? ['type'] : [])]);
  for (const id of all) { if (picks.size >= MIN_PICKS) break; picks.add(id); } // top up to the minimum
  return all.filter((id) => picks.has(id));
}
export const reelSeconds = (picks) => HOLD.cover + picks.reduce((t, id) => t + holdFor(id), 0) + HOLD.summary + HOLD.outro;

export function reelPlan(slides, picks = defaultPicks(slides)) {
  const by = (id) => slides.find((s) => s.id === id);
  const chosen = new Set(picks);
  const middle = pickable(slides).filter((id) => chosen.has(id));
  const plan = [
    [by('cover'), HOLD.cover],
    ...middle.map((id) => [by(id), holdFor(id)]),
    [by('summary'), HOLD.summary],
    [OUTRO, HOLD.outro],
  ].filter(([s]) => s);
  return plan.map(([s, hold]) => ({ slide: { ...s, dur: 0 }, hold }));
}

// ---------- can this browser make the video? ----------
const IN_APP = /Instagram|FBAN|FBAV|FB_IAB|musical_ly|BytedanceWebview|TikTok|LinkedInApp|Snapchat|Twitter/i;
let support = null;
export function canMakeVideo() {
  support ??= (async () => {
    if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return false;
    try {
      const { canEncodeVideo, QUALITY_HIGH } = await import('mediabunny');
      return await canEncodeVideo('avc', { width: W, height: H, quality: QUALITY_HIGH, frameRate: FPS });
    } catch { return false; }
  })();
  return support;
}

// ---------- a virtual clock the player runs on ----------
function virtualClock() {
  let now = 0, seq = 0;
  const timers = new Map(); // id → { at, f }
  let rafs = [];
  return {
    now: () => now,
    raf(f) { rafs.push(f); return ++seq; },
    timeout(f, ms) { const id = ++seq; timers.set(id, { at: now + Math.max(0, +ms || 0), f, id }); return id; },
    clear(id) { timers.delete(id); },
    set(t) { now = t; },
    // run everything due by time t, in order; after each callback, onCallback(time) can see what it made
    run(t, onCallback) {
      let ran = false;
      for (;;) {
        let next = null;
        for (const tm of timers.values()) if (tm.at <= t && (!next || tm.at < next.at || (tm.at === next.at && tm.id < next.id))) next = tm;
        if (!next) break;
        timers.delete(next.id);
        now = next.at;
        next.f();
        onCallback(now);
        ran = true;
      }
      now = t;
      if (rafs.length) {
        const due = rafs; rafs = [];
        due.forEach((f) => f(t));
        onCallback(t);
        ran = true;
      }
      return ran;
    },
    busy: () => rafs.length > 0,
  };
}

// Safari (iPhones above all) keeps a canvas's memory until much later than Chrome does, and every frame makes a
// fresh 1080×1920 one. Shrinking a canvas to nothing frees it at once; without this a phone runs out of memory
// partway through and the tab is killed.
const release = (c) => { c.width = c.height = 0; };

// ---------- images: small copies, so every frame stays light ----------
async function shrink(src, longSide, cache) {
  const key = `${src}|${longSide}`;
  if (cache.has(key)) return cache.get(key);
  const p = (async () => {
    const im = new Image();
    im.src = src;
    await im.decode();
    const k = Math.min(1, longSide / Math.max(im.naturalWidth, im.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(im, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', 0.86);
    release(c);
    return url;
  })().catch(() => src);
  cache.set(key, p);
  return p;
}

// Every frame carries its fonts. Keep only the @font-face blocks whose unicode-range covers a character the
// reel can show (a block without a range is kept), so each frame embeds a fraction of the font data.
function onlyNeededFonts(css, text) {
  const cps = new Set([...text].map((c) => c.codePointAt(0)));
  const covers = (range) => range.split(',').some((part) => {
    const m = part.trim().match(/^U\+([0-9A-F?]+)(?:-([0-9A-F]+))?$/i);
    if (!m) return true;
    const lo = parseInt(m[1].replace(/\?/g, '0'), 16);
    const hi = m[2] ? parseInt(m[2], 16) : parseInt(m[1].replace(/\?/g, 'F'), 16);
    for (const c of cps) if (c >= lo && c <= hi) return true;
    return false;
  });
  return css.split(/(?=@font-face)/).filter((block) => {
    const r = block.match(/unicode-range:\s*([^;}]+)/i);
    return !r || covers(r[1]);
  }).join('');
}

// The paper grain over the stage: drawn once into a tile, then multiplied onto every frame the way the browser
// composites it on screen. (Rasterised inside each snapshot it came out about twice as dark, and it was slow.)
async function grainOver(stage, scale) {
  const el = stage.querySelector('.grain');
  if (!el) return null;
  const cs = getComputedStyle(el);
  const url = cs.backgroundImage.match(/^url\("?(.*?)"?\)$/s)?.[1];
  if (!url) return null;
  const im = new Image();
  im.src = url;
  await im.decode();
  const size = parseFloat(cs.backgroundSize) || im.naturalWidth || 180;
  const tile = document.createElement('canvas');
  tile.width = tile.height = Math.round(size * scale);
  tile.getContext('2d').drawImage(im, 0, 0, tile.width, tile.height);
  const alpha = +cs.opacity;
  return (g) => {
    g.save();
    g.globalCompositeOperation = 'multiply';
    g.globalAlpha = alpha;
    g.fillStyle = g.createPattern(tile, 'repeat');
    g.fillRect(0, 0, W, H);
    g.restore();
  };
}

// the site's address in a card's empty bottom band, so the video leads back here (not on the poster or the outro)
function addStamp(el) {
  if (el.querySelector('.reel-stamp') || /\b(summary|outro)\b/.test(el.dataset.reel || '')) return;
  const foot = el.classList.contains('flush') ? el.lastElementChild || el : el;
  const s = document.createElement('span');
  s.className = 'reel-stamp';
  s.textContent = SITE;
  s.style.color = getComputedStyle(foot).color;
  el.append(s);
}

// A rolling counter is a column of every digit it rolls past (about 110 spans for a four-digit number) sliding
// behind a one-digit window. Each snapshot copies every element's styles, so these columns were most of the work
// on a counter card. The window only ever shows two neighbouring digits: give each column a two-digit stand-in at
// the same offset, and leave the real column out of the snapshot (see the filter in recordReel). Same pixels,
// give or take sub-pixel edge smoothing.
export function showCounters(root) {
  for (const col of root.querySelectorAll('.odo .col:not(.reel-col)')) {
    let proxy = col.nextElementSibling;
    if (!proxy?.classList.contains('reel-col')) { proxy = document.createElement('span'); proxy.className = 'col reel-col'; col.after(proxy); }
    const ty = new DOMMatrixReadOnly(getComputedStyle(col).transform).m42;  // px; 'none' reads as 0
    const pos = Math.max(0, -ty / parseFloat(getComputedStyle(col).fontSize)); // rows scrolled, in em
    const row = Math.floor(pos);
    const html = `<span>${row % 10}</span><span>${(row + 1) % 10}</span>`;
    if (proxy.innerHTML !== html) proxy.innerHTML = html;
    proxy.style.transform = `translateY(${-(pos - row)}em)`;
  }
}
export const hiddenFromSnapshot = (n) => n.classList?.contains('col') && !n.classList.contains('reel-col');

// resolves when the page is in front again (rejects if the job is cancelled meanwhile)
const comesBack = (signal) => new Promise((resolve, reject) => {
  const cleanup = () => { document.removeEventListener('visibilitychange', visible); signal?.removeEventListener('abort', cancelled); };
  const visible = () => { if (!document.hidden) { cleanup(); resolve(); } };
  const cancelled = () => { cleanup(); reject(new DOMException('Canceled', 'AbortError')); };
  document.addEventListener('visibilitychange', visible);
  signal?.addEventListener('abort', cancelled);
});

/**
 * Record the reel. Resolves with an MP4 Blob.
 * onProgress(fraction) is called as frames are made, with the estimated share of the work done (not of the frames);
 * onPause(true/false) when the page goes to the background (it waits there, and carries on when it is back);
 * signal cancels.
 */
export async function recordReel(D, slides, { picks, theme = DEFAULT_THEME_ID, safeShare = true, hideNames = false, onProgress = () => {}, onPause = () => {}, signal } = {}) {
  const [{ Output, Mp4OutputFormat, BufferTarget, CanvasSource, QUALITY_HIGH }, { getFontEmbedCSS }, shot] = await Promise.all([import('mediabunny'), import('html-to-image'), import('modern-screenshot')]);
  const plan = reelPlan(slides, picks);
  const starts = [];
  let total = 0;
  for (const p of plan) { starts.push(total); total += p.hold * 1000; }
  const frames = Math.round((total / 1000) * FPS);
  // the work done once each frame is made, as a share of the whole
  const workDone = [];
  for (let k = 0, c = 0, sum = 0; k < frames; k++) {
    while (c + 1 < plan.length && starts[c + 1] <= (k * 1000) / FPS + 0.001) c++;
    sum += FRAME_COST[plan[c].slide.id] ?? DEFAULT_COST;
    workDone.push(sum);
  }

  // Apply Safe to Share redaction directly to the source data before rendering video frames
  const safe = !!(safeShare || hideNames);
  const baseD = safe ? redactData(D) : D;
  // a light copy of the year for the cover's photo wall: a couple of dozen photos is all it can show
  const Dv = { ...baseD, images: (baseD.images || []).slice(0, 24) };

  // the hidden stage: the real one, cloned, without its controls
  const rig = document.createElement('div');
  rig.className = 'reel-rig';
  rig.setAttribute('aria-hidden', 'true');
  rig.inert = true;
  const stage = document.getElementById('stage').cloneNode(true);
  stage.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
  for (const a of ['id', 'tabindex', 'aria-live']) stage.removeAttribute(a);
  stage.className = 'stage mini';
  stage.style.cssText = `width:${SW}px;height:${SH}px`;
  rig.append(stage);
  document.body.append(rig);

  const clock = virtualClock();
  const host = stage.querySelector('.slides');
  let stopPlayer = null, output = null, ctx = null, frame = null;
  let encoding = null; // the frame still being handed to the encoder
  try {
    await ensureFontsReady();
    applyEdition(stage, theme);
    stopPlayer = play(Dv, plan.map((p) => p.slide), {
      mini: true, clock, theme, reducedMotion: false, safeMode: safe, autoStart: false,
      els: { stage, slides: host, bars: stage.querySelector('.bars'), chap: stage.querySelector('.chap') },
    });

    // every animation on the stage, with the virtual time it began
    const born = new Map();
    const done = new WeakSet();
    const notice = (t) => { for (const a of stage.getAnimations({ subtree: true })) if (!born.has(a) && !done.has(a)) { born.set(a, t); a.pause(); } };
    // put every animation at time t; say whether anything is still moving
    const pose = (t) => {
      let moving = false;
      for (const [a, b] of born) {
        // gone with its card (a removed card's CSS animations are cancelled): it no longer counts
        if (a.playState === 'idle' || !a.effect?.target?.isConnected) { born.delete(a); done.add(a); continue; }
        const local = t - b;
        const end = a.effect?.getComputedTiming().endTime ?? 0;
        if (end !== Infinity && local >= end) {
          try { a.currentTime = end; a.finish(); } catch { /* removed with its card */ }
          born.delete(a); done.add(a);
          continue;
        }
        a.currentTime = Math.max(0, local);
        moving = true;
      }
      return moving;
    };

    // small copies of the photos on each card, swapped in before it is drawn
    const imgCache = new Map();
    const ratio = W / SW;
    const lighten = async () => {
      const imgs = [...host.querySelectorAll('img:not([data-reel-img])')];
      await Promise.all(imgs.map(async (im) => {
        im.dataset.reelImg = '';
        if (!im.src || im.src.startsWith('data:')) return;
        const long = Math.min(900, Math.ceil(Math.max(im.clientWidth, im.clientHeight, 60) * ratio));
        im.src = await shrink(im.src, long, imgCache);
        await im.decode().catch(() => {});
      }));
      return imgs.length > 0;
    };

    const fontEmbedCSS = onlyNeededFonts(await getFontEmbedCSS(stage), plan.map((p) => p.slide.html(Dv)).join(' ') + SITE);
    // one capture context for the whole reel: it keeps fetched images and fonts between frames.
    // Its own Safari workaround (redrawing after 100 ms per image) is off: new things are drawn twice below.
    ctx = await shot.createContext(stage, {
      width: SW, height: SH, scale: ratio, autoDestruct: false,
      font: { cssText: fontEmbedCSS },
      features: { fixSvgXmlDecode: false },
      filter: (n) => !(n.classList?.contains('bars') || n.classList?.contains('top') || n.classList?.contains('grain') || hiddenFromSnapshot(n)),
    });
    const grain = await grainOver(stage, ratio).catch(() => null);
    frame = document.createElement('canvas');
    frame.width = W; frame.height = H;
    const g = frame.getContext('2d');

    output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
    const source = new CanvasSource(frame, { codec: 'avc', quality: QUALITY_HIGH, keyFrameInterval: 2 });
    output.addVideoTrack(source, { frameRate: FPS });
    await output.start();

    let card = -1, drawn = false;
    for (let k = 0; k < frames; k++) {
      if (signal?.aborted) throw new DOMException('Canceled', 'AbortError');
      // a page in the background gets frozen or throttled by the browser: wait for it to come back, then carry on
      if (document.hidden) { onPause(true); await comesBack(signal); onPause(false); }
      const t = (k * 1000) / FPS;
      // the next card starts on the frame where its time comes
      let changed = false;
      while (card + 1 < plan.length && starts[card + 1] <= t + 0.001) {
        card++;
        clock.set(starts[card]);
        stopPlayer.go(card);
        const el = host.lastElementChild;
        el.dataset.reel = plan[card].slide.id;
        notice(starts[card]);
        changed = true;
      }
      changed = clock.run(t, notice) || changed;
      for (const el of host.children) addStamp(el);
      const fresh = await lighten();
      const moving = pose(t);
      await Promise.resolve(); // let finished animations settle (an old card removes itself)
      showCounters(host);

      // a still frame is drawn once and reused
      if (!drawn || changed || moving || clock.busy() || fresh) {
        // Safari can drop images and fonts the first time it draws something new: draw it twice then
        if (fresh || !drawn) await shot.domToCanvas(ctx).then(release, () => {});
        const c = await shot.domToCanvas(ctx);
        g.clearRect(0, 0, W, H);
        g.drawImage(c, 0, 0, W, H);
        release(c);
        grain?.(g);
        drawn = true;
      }
      // add() copies the canvas straight away, so the next frame can be drawn while this one encodes;
      // waiting for the previous one first keeps a single frame in flight (memory stays flat on phones)
      await encoding;
      encoding = source.add(k / FPS, 1 / FPS);
      onProgress(workDone[k] / workDone[frames - 1]);
    }
    await encoding;
    source.close();
    await output.finalize();
    return new Blob([output.target.buffer], { type: 'video/mp4' });
  } catch (err) {
    encoding?.catch(() => {}); // cancelled mid-frame: its error is the cancel's, not news
    if (output && output.state !== 'finalized' && output.state !== 'canceled') await output.cancel().catch(() => {});
    throw err;
  } finally {
    imgCache.clear();
    if (frame) { try { frame.width = 0; frame.height = 0; } catch { /* ignore */ } }
    if (ctx) shot.destroyContext(ctx);
    stopPlayer?.();
    rig.remove();
  }
}

// ---------- the dialog: picking the cards, making it, then sharing it ----------
let open = false;
let lastPicks = null; // the viewer's last choice, kept while the page is open

// While a video is being made, a note ({ cards, pct }) sits in sessionStorage. If the tab is killed (a phone running
// out of memory reloads the page) the note survives the reload, so the next time the picker opens we know it
// happened, and how far it got.
const RUNNING = 'scrollback.reel';
const setRunning = (info) => { try { info ? sessionStorage.setItem(RUNNING, JSON.stringify(info)) : sessionStorage.removeItem(RUNNING); } catch { /* storage off */ } };
const takeKilled = () => {
  try {
    const raw = sessionStorage.getItem(RUNNING);
    if (!raw) return null;
    sessionStorage.removeItem(RUNNING);
    const info = JSON.parse(raw);
    return info && typeof info === 'object' ? info : {};
  } catch { return null; }
};
export async function openReel(D, slides, { safeShare = true, includePersonal = false, theme = DEFAULT_THEME_ID } = {}) {
  if (open) return;
  open = true;
  const RL = tDict(D._lang).ui.reel;
  const cardNames = tDict(D._lang).cardNames;
  let wantPersonal = !!includePersonal && !safeShare;
  const inApp = IN_APP.test(navigator.userAgent);
  const killedInfo = takeKilled();
  const killed = !!killedInfo;
  if (killed) track('reel_killed', { cards: killedInfo.cards ?? 0, progress_pct: killedInfo.pct ?? 0 });
  track('reel_opened', { in_app: inApp ? 'yes' : 'no', after_killed: killed ? 'yes' : 'no' });
  const dlg = document.createElement('dialog');
  dlg.className = 'reel-dlg';
  dlg.setAttribute('aria-labelledby', 'reelTitle');
  document.body.append(dlg);
  // keys stay in the dialog: the story underneath listens for arrows and Escape
  dlg.addEventListener('keydown', (e) => { e.stopPropagation(); }, true);
  dlg.addEventListener('pointerdown', (e) => e.stopPropagation());
  dlg.addEventListener('pointerup', (e) => e.stopPropagation());

  const ctl = new AbortController();
  let url = null, wake = null;
  let state = 'picking';  // picking | making | ready | other
  let saved = false;      // the viewer has shared or saved the finished video
  let job = { cards: 0, pct: 0, pauses: 0, pausedAt: 0, readyAt: 0, saves: 0 }; // the current video, for analytics
  const where = () => ({ stage: state, cards: job.cards, progress_pct: job.pct });
  const close = () => {
    ctl.abort();
    wake?.release?.().catch(() => {});
    if (url) URL.revokeObjectURL(url);
    dlg.close();
    dlg.remove();
    open = false;
  };

  // Closing mid-way, or with an unsaved video, would throw the work away, so ask first (right in the dialog).
  const ask = (message, stopLabel, onStop) => {
    const box = dlg.querySelector('.reel-in');
    if (!box || box.querySelector('.reel-ask')) return;
    const row = box.querySelector('.reel-btns');
    row.hidden = true;
    const q = document.createElement('div');
    q.className = 'reel-ask';
    q.setAttribute('role', 'alert');
    q.innerHTML = `<p class="reel-p"><b>${message}</b></p><div class="reel-btns"><button class="btn" type="button" data-keep>Keep going</button><button class="btn ghost" type="button" data-stop>${stopLabel}</button></div>`;
    box.append(q);
    q.querySelector('[data-keep]').onclick = () => { track('reel_stop_kept', where()); q.remove(); row.hidden = false; };
    q.querySelector('[data-stop]').onclick = onStop;
    q.querySelector('[data-keep]').focus();
  };
  // leaving for good before the video is saved: the viewer gave up at this stage
  const cancelled = () => { track('reel_cancelled', where()); close(); };
  const leave = () => {
    if (state === 'making') { track('reel_stop_prompt', where()); ask('Stop making the video? You’d have to start again.', 'Stop', cancelled); }
    else if (state === 'ready' && !saved) { track('reel_stop_prompt', where()); ask('You haven’t saved it yet. Close and lose the video?', 'Close', cancelled); }
    else if (state === 'ready') { track('reel_closed', { after: 'saved', cards: job.cards }); close(); }
    else if (state === 'picking') cancelled();
    else close();
  };
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); leave(); });
  // desktop browsers also warn before a refresh or tab close while it's being made
  const unloadGuard = (e) => { if (state === 'making') { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', unloadGuard);
  ctl.signal.addEventListener('abort', () => window.removeEventListener('beforeunload', unloadGuard));

  const view = (html) => { dlg.innerHTML = `<div class="reel-in">${html}</div>`; };
  const on = (sel, f) => dlg.querySelector(sel)?.addEventListener('click', f);

  const unsupported = () => {
    track('reel_unsupported', { in_app: inApp ? 'yes' : 'no', reason: typeof VideoEncoder === 'undefined' ? 'no_webcodecs' : 'no_h264' });
    view(`
      <h2 class="reel-h" id="reelTitle">Videos don’t work in this browser</h2>
      <p class="reel-p">${inApp
        ? `The app you opened this link in can’t make videos. Open <b>${esc(SITE)}</b> in Safari or Chrome instead (tap <b>•••</b>, then <b>Open in browser</b>). You’ll need to open your export there again.`
        : 'Your browser can’t encode video on this device. Try the latest Chrome or Safari. You can still save each card as an image.'}</p>
      <div class="reel-btns"><button class="btn" type="button" data-close>OK</button></div>`);
    on('[data-close]', () => { track('reel_closed', { after: 'unsupported' }); close(); });
    state = 'other';
  };

  const failed = (err) => {
    const background = document.hidden || /reclaim|background|inactiv/i.test(String(err?.message));
    const reason = background ? 'background' : (err?.name || 'error').slice(0, 40);
    track('reel_failed', { reason, cards: job.cards, progress_pct: job.pct });
    view(`
      <h2 class="reel-h" id="reelTitle">The video didn’t finish</h2>
      <p class="reel-p">${background ? 'It stopped when the page went to the background. Keep this page open until it’s done, then try again.' : 'Something went wrong while making it. Try again, and keep this page open until it’s done.'}</p>
      <div class="reel-btns"><button class="btn" type="button" data-retry>Try again</button><button class="btn ghost" type="button" data-close>Close</button></div>`);
    on('[data-retry]', () => { track('reel_retry', { after: reason }); make(); });
    on('[data-close]', () => { track('reel_closed', { after: 'failed', cards: job.cards }); close(); });
    state = 'other';
  };

  const ready = (blob, ms, activeSafe) => {
    url = URL.createObjectURL(blob);
    const name = `${safeFileStem(D, activeSafe)}-reel.mp4`;
    const file = new File([blob], name, { type: 'video/mp4' });
    let canShare = false;
    try { canShare = !!navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches; } catch { canShare = false; }
    job.readyAt = performance.now();
    track('reel_ready', { render_s: Math.round(ms / 1000), size_mb: Math.round(blob.size / 1e5) / 10, cards: job.cards, paused_n: job.pauses, can_share: canShare ? 'yes' : 'no' });
    view(`
      <h2 class="reel-h" id="reelTitle">${esc(RL.readyTitle)}</h2>
      <video class="reel-video" src="${url}" autoplay muted loop playsinline aria-label="Preview of your ${esc(BRAND.name)} video"></video>
      <p class="reel-p small">${esc(RL.readySub(activeSafe))}</p>
      <div class="reel-btns"><button class="btn" type="button" data-share>${esc(tDict(D._lang).ui.shareWrapped)}</button><button class="btn ghost" type="button" data-save>${esc(RL.saveVideo)}</button><button class="btn ghost" type="button" data-close>${esc(RL.done)}</button></div>`);
    const savedWith = (method) => ({ method, cards: job.cards, seconds_to_save: Math.round((performance.now() - job.readyAt) / 1000), save_n: ++job.saves });
    state = 'ready';
    on('[data-close]', leave);
    on('[data-share]', () => {
      openShareModal({
        title: `My ${BRAND.name} ’${D.year % 100}`,
        fileName: name,
        mime: 'video/mp4',
        isSafe: activeSafe,
        lang: D._lang,
        prepareFile: async () => blob,
        onDownload: () => {
          const a = document.createElement('a');
          a.href = url; a.download = name; a.click();
          saved = true;
          track('reel_saved', savedWith('saved'));
        },
      });
    });
    on('[data-save]', async () => {
      if (canShare) {
        try {
          await navigator.share({ files: [file], title: `My ${BRAND.name}` });
          saved = true;
          track('reel_saved', savedWith('shared'));
        } catch (err) {
          if (err?.name === 'AbortError') track('reel_share_dismissed', { cards: job.cards }); // closed the share sheet without choosing
          else { console.error(err); track('reel_share_failed', { reason: (err?.name || 'error').slice(0, 40), cards: job.cards }); }
        }
        return;
      }
      const a = document.createElement('a');
      a.href = url; a.download = name; a.click();
      saved = true;
      track('reel_saved', savedWith('saved'));
    });
    dlg.querySelector('[data-save]')?.focus();
  };

  const picker = () => {
    const ids = pickable(slides);
    const theme = Object.fromEntries(slides.map((s) => [s.id, s.theme]));
    const picked = new Set((lastPicks || defaultPicks(slides)).filter((id) => ids.includes(id)));
    const min = Math.min(MIN_PICKS, ids.length);
    view(`
      <h2 class="reel-h" id="reelTitle">${esc(RL.pickTitle)}</h2>
      ${killed ? '<p class="reel-p reel-warn" role="status">Last time the video stopped partway, most likely because the phone ran out of memory. Try fewer cards, and keep this page open and in front until it’s done.</p>' : ''}
      <p class="reel-p small" id="reelHint">${esc(RL.pickHint(min))}</p>
      <div class="reel-picks" role="group" aria-labelledby="reelTitle" aria-describedby="reelHint">
        ${ids.map((id) => `<button type="button" class="reel-pick ${esc(theme[id] || 't-paper')}" data-id="${esc(id)}" aria-pressed="false"><span>${esc(cardNames[id] || NAMES[id])}</span><i aria-hidden="true"></i></button>`).join('')}
      </div>
      <label class="reel-safe"><input type="checkbox" data-personal /><span>${esc(RL.safeLabel)} <small>${esc(RL.safeSmall)}</small></span></label>
      <div class="reel-foot">
        <p class="reel-p small reel-count" aria-live="polite"></p>
        <div class="reel-btns"><button class="btn" type="button" data-make>${esc(RL.makeBtn)}</button><button class="btn ghost" type="button" data-close>${esc(RL.cancelBtn)}</button></div>
      </div>`);
    const count = dlg.querySelector('.reel-count'), makeBtn = dlg.querySelector('[data-make]'), personalBox = dlg.querySelector('[data-personal]');
    if (personalBox) {
      personalBox.checked = wantPersonal;
      personalBox.addEventListener('change', () => {
        if (personalBox.checked && !D.demo) {
          const ok = window.confirm('Include personal usernames, chat names, photos, searches, and message quotes in the exported video?');
          if (!ok) { personalBox.checked = false; wantPersonal = false; return; }
        }
        wantPersonal = personalBox.checked;
      });
    }
    const sync = () => {
      for (const b of dlg.querySelectorAll('.reel-pick')) b.setAttribute('aria-pressed', String(picked.has(b.dataset.id)));
      const chosen = ids.filter((id) => picked.has(id));
      const secs = Math.round(reelSeconds(chosen));
      const short = min - chosen.length;
      count.textContent = short > 0
        ? `${chosen.length} picked · pick ${short} more`
        : `${chosen.length} picked · about ${secs} seconds` + (secs > STORY_MAX ? '. Instagram will split it into parts.' : '');
      makeBtn.disabled = short > 0;
    };
    dlg.querySelector('.reel-picks').addEventListener('click', (e) => {
      const b = e.target.closest('.reel-pick');
      if (!b) return;
      const id = b.dataset.id;
      if (picked.has(id)) picked.delete(id);
      else picked.add(id);
      sync();
    });
    on('[data-make]', () => {
      if (picked.size < min) return;
      lastPicks = ids.filter((id) => picked.has(id));
      make();
    });
    on('[data-close]', leave);
    state = 'picking';
    sync();
    dlg.querySelector('[data-make]')?.focus();
  };

  async function make() {
    const picks = lastPicks || defaultPicks(slides);
    view(`
      <h2 class="reel-h" id="reelTitle">Making your video</h2>
      <p class="reel-p">Your cards, made on this device. Keep this page in front until it’s done. If you switch away it waits, and carries on when you’re back.</p>
      <div class="reel-bar" role="progressbar" aria-label="Video progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><b></b></div>
      <p class="reel-pct" aria-hidden="true">0%</p>
      <p class="reel-p small reel-note" role="status"></p>
      <div class="reel-btns"><button class="btn ghost" type="button" data-close>Cancel</button></div>`);
    state = 'making';
    on('[data-close]', leave);
    const bar = dlg.querySelector('.reel-bar'), fill = bar.firstElementChild, pct = dlg.querySelector('.reel-pct'), note = dlg.querySelector('.reel-note');
    // the screen lock is dropped whenever the page goes to the background: ask for it again when it's back
    const keepAwake = async () => { try { wake?.release?.().catch(() => {}); wake = await navigator.wakeLock?.request('screen'); } catch { wake = null; } };
    const onVisible = () => { if (!document.hidden && state === 'making') keepAwake(); };
    document.addEventListener('visibilitychange', onVisible);
    await keepAwake();
    const t0 = performance.now();
    const usual = defaultPicks(slides);
    const planned = Math.round(reelSeconds(picks));
    job = { cards: picks.length, pct: 0, pauses: 0, pausedAt: 0, readyAt: 0, saves: 0 };
    track('reel_started', {
      cards: picks.length,
      cards_list: picks.join(',').slice(0, 100),
      custom_picks: picks.length !== usual.length || picks.some((id) => !usual.includes(id)) ? 'yes' : 'no',
      planned_s: planned,
      over_60: planned > STORY_MAX ? 'yes' : 'no',
    });
    setRunning({ cards: picks.length, pct: 0 });
    let nextMark = 10; // the note in sessionStorage is refreshed every 10%
    try {
      const activeSafe = !wantPersonal;
      const blob = await recordReel(D, slides, {
        picks,
        theme,
        safeShare: activeSafe,
        signal: ctl.signal,
        onPause: (paused) => {
          note.textContent = paused ? 'Paused while this page is in the background. Come back to it and it carries on.' : '';
          if (paused) { job.pauses++; job.pausedAt = performance.now(); track('reel_paused', { cards: job.cards, progress_pct: job.pct }); }
          else track('reel_resumed', { cards: job.cards, progress_pct: job.pct, paused_s: Math.round((performance.now() - job.pausedAt) / 1000) });
        },
        onProgress: (f) => {
          job.pct = Math.min(100, Math.round(f * 100)); // the real share of work done, not what the bar shows
          if (job.pct >= nextMark) { setRunning({ cards: job.cards, pct: job.pct }); nextMark = job.pct - (job.pct % 10) + 10; }
          const v = shown(Math.min(1, f));
          const p = Math.min(100, Math.floor(v * 100));
          fill.style.transform = `scaleX(${v})`;
          bar.setAttribute('aria-valuenow', String(p));
          pct.textContent = `${p}%`;
        },
      });
      wake?.release?.().catch(() => {}); wake = null;
      if (!ctl.signal.aborted) ready(blob, performance.now() - t0, activeSafe);
    } catch (err) {
      wake?.release?.().catch(() => {}); wake = null;
      if (err?.name === 'AbortError' || ctl.signal.aborted) return;
      console.error(err);
      failed(err);
    } finally {
      document.removeEventListener('visibilitychange', onVisible);
      setRunning(null);
    }
  }

  view('<h2 class="reel-h" id="reelTitle">Getting ready…</h2>');
  dlg.showModal();
  if (await canMakeVideo()) picker();
  else unsupported();
}
