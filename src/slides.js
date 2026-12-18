// Every slide: { id, ch (chapter), theme, dur (s), flush?, html(D) -> string }
// Copy is derived from the data; nothing below is hard-coded about the person.
// Markup hooks read by player.js / reel.js:
//   data-count   rolling odometer figure        data-a      staggered entrance
//   .reveal>span masked line reveal            data-stretch width-axis squeeze on entrance
//   data-fit     shrink to fit its column       data-chart  drawn graphic   data-scene  scripted moment
//   data-grow / data-rise  bar growth           data-pop    springy pop     data-slam   rubber stamp
//   data-wipe    panel wipes up from below

import { persona } from './persona.js';
import { textingAge } from './textage.js';
import { computeAwards } from './awards.js';
import { composeLetter } from './letter.js';
import { tDict, resolveLang } from './i18n/strings.js';
import { resolvePosterSelection } from './config/poster.js';
import { BRAND, watermarkLabel } from './config/brand.js';

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmt = (n) => Math.round(n).toLocaleString('en-US');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const hourLabel = (h) => (h === 0 ? '12 AM' : h < 12 ? `${h} AM` : h === 12 ? '12 PM' : `${h - 12} PM`);
const isoDay = (s) => { const [, m, d] = s.split('-').map(Number); return `${MONTHS_LONG[m - 1]} ${d}`; };
const count = (n) => `<span data-count="${Math.round(n)}">${fmt(n)}</span>`;
const reveal = (text, cls = '', attrs = '') => `<span class="reveal"><span class="${cls}"${attrs}>${text}</span></span>`;
const stretch = (text, cls = '') => reveal(text, cls, ' data-stretch');
const pct = (x) => `${Math.round(x * 100)}%`;
const monogram = (name) => { const t = String(name).trim(); return esc((t.match(/\p{L}/u)?.[0] ?? [...t][0] ?? '?').toLocaleUpperCase()); };

export function derive(raw, opts = {}) {
  const D = structuredClone(raw);
  const lang = resolveLang(opts.lang);
  D._lang = lang;
  D._poster = opts.poster || null;
  const t = D.totals;
  D.likesPerDay = t.likes / D.days;
  D.dmPerDay = t.dmTotal / D.days;
  D.replyRatio = t.dmReceived / Math.max(1, t.dmSent);
  D.top = D.threads[0] || null;
  D.topShare = D.top ? D.top.total / Math.max(1, t.dmTotal) : 0;
  const bal = (x) => Math.min(x.sent, x.received) / Math.max(1, Math.max(x.sent, x.received));
  D.topIsMostEven = !!D.top && D.threads.length > 2 && D.threads.every((x) => bal(x) <= bal(D.top));
  D.reelThread = [...D.threads].sort((a, b) => b.reels - a.reels)[0];
  D.reelPartner = D.reelPartner || (D.reelThread && D.reelThread.reels >= 10 ? { name: D.reelThread.name, group: D.reelThread.group, total: D.reelThread.reels, sent: null, received: null } : null);
  D.replyChat = D.threads.find((x) => !x.group && x.nReplyMe >= 10 && x.nReplyThem >= 10) || null;
  D.peakMonth = D.monthly.reduce((a, b) => (b.all > a.all ? b : a), D.monthly[0] || { m: 'Jan', all: 0 });
  const sm = D.storyMonths.indexOf(Math.max(...D.storyMonths));
  D.storyPeak = { month: MONTHS_LONG[sm], n: D.storyMonths[sm] };
  D.camRatio = (D.camera.back || 0) / Math.max(1, D.camera.front || 0);
  D.camLogged = (D.camera.back || 0) + (D.camera.front || 0);
  D.searchesClean = D.searches.filter((s) => s.length < 40 && !/\d|\.\.|_|@/.test(s));
  D.adClean = D.adCategories.filter((c) => !/Facebook access|device users|\(mobile\)/i.test(c));
  D.reelsTraded = t.reelsSent + t.reelsReceived;
  D.silentDays = D.dmDaily.filter((n) => n === 0).length;
  D.reelShare = t.reelsLiked / Math.max(1, t.likes);
  D.posted = t.posts + t.stories;
  D.images = [...D.storyMedia.map((s) => s.src), ...D.posts.flatMap((p) => p.images)].filter(Boolean);
  const f = D.firstMessage;
  D.first = f ? { ...f, label: `${MONTHS_LONG[f.month]} ${f.day}`, newYear: f.month === 0 && f.day <= 2 } : null;
  D.archetype = persona(D, lang);
  D.textAge = textingAge(D);
  D.traits = D.archetype.traits;
  D.searchCard = D.searchesClean.length >= 3;
  D.awards = computeAwards(D, lang);
  D.letter = composeLetter(D, lang);
  return D;
}

export function repersonalise(D, { lang, poster } = {}) {
  const next = structuredClone(D);
  if (lang !== undefined) {
    next._lang = resolveLang(lang);
    next.archetype = persona(next, next._lang);
    next.traits = next.archetype.traits;
    next.awards = computeAwards(next, next._lang);
    next.letter = composeLetter(next, next._lang);
  }
  if (poster !== undefined) next._poster = poster;
  return next;
}

const iniLetter = (D) => esc((D.profile.name || D.profile.username || '?').trim()[0]?.toUpperCase() || '?');
const avatar = (D, cls = 'avatar') => (D.profile.avatar
  ? `<img class="${cls}" src="${esc(D.profile.avatar)}" data-ini="${iniLetter(D)}" alt="">`
  : `<span class="${cls} ini" aria-hidden="true">${iniLetter(D)}</span>`);
const andList = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

const ICONS = {
  search: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/></svg>',
};

// Abstract locally rendered vinyl/waveform art per track index (no invented cover photos)
const trackArt = (k) => {
  const shapes = [
    '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22" fill="#111111" stroke="currentColor" stroke-width="2"/><circle cx="24" cy="24" r="14" fill="none" stroke="#B7A1FF" stroke-width="1.5" stroke-dasharray="4 3"/><circle cx="24" cy="24" r="6" fill="#D7F568"/><circle cx="24" cy="24" r="2" fill="#111111"/></svg>',
    '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22" fill="#111111" stroke="currentColor" stroke-width="2"/><circle cx="24" cy="24" r="15" fill="none" stroke="#D7F568" stroke-width="1.5"/><circle cx="24" cy="24" r="7" fill="#FF8075"/><circle cx="24" cy="24" r="2" fill="#111111"/></svg>',
    '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22" fill="#111111" stroke="currentColor" stroke-width="2"/><circle cx="24" cy="24" r="13" fill="none" stroke="#FF8075" stroke-width="1.5" stroke-dasharray="6 2"/><circle cx="24" cy="24" r="6" fill="#B7A1FF"/><circle cx="24" cy="24" r="2" fill="#111111"/></svg>',
  ];
  return shapes[k % shapes.length];
};

// Custom abstract geometric SVG emblems per archetype id (pure SVG, zero network)
const archetypeEmblem = (id) => {
  const map = {
    night: '<svg viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="36" fill="#111111"/><path d="M48 16a24 24 0 1 0 16 40A20 20 0 0 1 48 16z" fill="#D7F568"/><circle cx="54" cy="26" r="4" fill="#B7A1FF"/></svg>',
    morning: '<svg viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="36" fill="#D7F568"/><path d="M12 48h56" stroke="#111111" stroke-width="4"/><circle cx="40" cy="38" r="16" fill="#FF8075"/></svg>',
    groups: '<svg viewBox="0 0 80 80" aria-hidden="true"><rect x="8" y="8" width="28" height="28" rx="6" fill="#111111"/><rect x="44" y="8" width="28" height="28" rx="14" fill="#B7A1FF"/><rect x="8" y="44" width="28" height="28" rx="14" fill="#FF8075"/><rect x="44" y="44" width="28" height="28" rx="6" fill="#D7F568"/></svg>',
    confidant: '<svg viewBox="0 0 80 80" aria-hidden="true"><circle cx="28" cy="40" r="22" fill="#111111"/><circle cx="52" cy="40" r="22" fill="#B7A1FF" fill-opacity=".85"/></svg>',
    talker: '<svg viewBox="0 0 80 80" aria-hidden="true"><rect x="8" y="14" width="44" height="26" rx="13" fill="#111111"/><rect x="28" y="42" width="44" height="24" rx="12" fill="#FF8075"/></svg>',
    listener: '<svg viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="34" fill="none" stroke="#111111" stroke-width="4"/><circle cx="40" cy="40" r="22" fill="none" stroke="#382477" stroke-width="4"/><circle cx="40" cy="40" r="10" fill="#D7F568"/></svg>',
    reels: '<svg viewBox="0 0 80 80" aria-hidden="true"><rect x="10" y="14" width="60" height="52" rx="10" fill="#111111"/><polygon points="34,28 54,40 34,52" fill="#D7F568"/></svg>',
    stories: '<svg viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="34" fill="none" stroke="#FF8075" stroke-width="6" stroke-dasharray="14 6"/><circle cx="40" cy="40" r="20" fill="#111111"/></svg>',
    posts: '<svg viewBox="0 0 80 80" aria-hidden="true"><rect x="12" y="12" width="56" height="56" fill="#111111"/><rect x="22" y="22" width="36" height="26" fill="#D7F568"/><rect x="22" y="54" width="22" height="6" fill="#B7A1FF"/></svg>',
    ghost: '<svg viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="32" fill="none" stroke="#111111" stroke-width="3" stroke-dasharray="6 6"/><circle cx="40" cy="40" r="14" fill="#B7A1FF"/></svg>',
  };
  return map[id] || '<svg viewBox="0 0 80 80" aria-hidden="true"><polygon points="40,6 74,40 40,74 6,40" fill="#111111"/><circle cx="40" cy="40" r="14" fill="#D7F568"/></svg>';
};

const ghostLines = () => {
  let s = 11;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: 16 }, () => `<i class="${r() > 0.45 ? 'r' : 'l'}" style="width:${26 + Math.round(r() * 44)}%;height:${2 + Math.round(r() * 2) * 1.4}em"></i>`).join('');
};

// Every card declares `needs(D)`; sparse exports skip unsupported cards seamlessly.
const RAW_SLIDES = [
  // ---------------- 1. Cinematic Opening ----------------
  {
    id: 'cover', ch: BRAND.name, theme: 't-night', dur: 6.5,
    needs: () => true,
    html: (D) => {
      const C = tDict(D._lang).cards.cover;
      const hi = D._lang === 'hi';
      const imgs = D.images.length >= 3 ? D.images : null;
      const words = [...D.tags.feed.map((x) => `#${x.tag}`), ...D.emoji.dm.map((x) => x.e), ...D.words.map((x) => x.w)].slice(0, 9);
      const tiles = imgs || (words.length ? words : ['✦', '↺', '26', '◈', '●', '♪']);
      const col = (c) => [...tiles, ...tiles].filter((_, k) => k % 3 === c)
        .map((x) => (imgs ? `<img src="${esc(x)}" alt="">` : `<span class="tile">${esc(x)}</span>`)).join('');
      return `
      <div class="cover-wall${imgs ? '' : ' type'}" aria-hidden="true">${[0, 1, 2].map((c) => `<div class="cover-col">${col(c)}</div>`).join('')}</div>
      <div class="cover-veil"></div>
      <div class="cov-meta" data-a><span>${esc(BRAND.name.toUpperCase())} · ARCHIVE</span><span>${D.year} EDITION</span></div>
      <div class="grow"></div>
      <div class="cover-body">
        <div class="who" data-a>${avatar(D)}<span>@${esc(D.profile.username || 'you')}</span></div>
        <div class="cov-year-row">
          <div class="cover-year">${count(D.year)}</div>
          <span class="cov-days" data-a>${D.days >= 360 ? (hi ? 'Poora saal<br>record hua' : 'Full year<br>documented') : (hi ? `${D.days} din<br>record hue` : `${D.days} days<br>documented`)}</span>
        </div>
        <h1 class="cov-title-wrap">${stretch(esc(BRAND.name), 'cover-title')}</h1>
        <p class="p cov-sub" data-a><em class="serif-ac">${esc(hi ? C.titleLine : BRAND.tagline)}</em> ${esc(C.sub(D.days, D.days >= 360))}</p>
        <span class="cta" data-a>${hi ? 'Aage badhne ke liye tap karo' : 'Tap to rewind'} <i>&rarr;</i></span>
      </div>`;
    },
  },

  // ---------------- 2. Archival Memory (First Activity) ----------------
  {
    id: 'first', ch: BRAND.name, theme: 't-paper', dur: 7.5,
    needs: (D) => !!D.first?.text && D.totals.dmSent >= 10,
    html: (D) => {
      const C = tDict(D._lang).cards.first;
      const hi = D._lang === 'hi';
      return `
      <div class="arch-head" data-a><span>${C.ruleL}</span><span>${esc(D.first.label.toUpperCase())}</span></div>
      <h2 class="h">${D.first.newYear ? `${reveal(hi ? 'Pehli line' : 'First recorded line')}${reveal(`${hi ? 'theek' : 'at'} <span class="ac-v">${esc(D.first.time)}</span>.`)}` : `${reveal(hi ? 'Pehla message' : 'First recorded line')} ${reveal(`${hi ? 'on' : 'on'} <span class="ac-v">${esc(D.first.label)}</span>.`)}`}</h2>
      <div class="chat grow" data-scene="chat">
        <div class="ghosts" aria-hidden="true"><div>${ghostLines()}${ghostLines()}</div></div>
        <div class="thread arch-thread">
          <span class="ts">${hi ? 'DARJ HUA' : 'RECORDED'} · ${esc(D.first.weekday).toUpperCase()} · ${esc(D.first.time)}</span>
          <div class="stack">
            <div class="bubble typing" aria-hidden="true"><i></i><i></i><i></i></div>
            <div class="bubble me arch-quote">“${esc(D.first.text)}”</div>
          </div>
          <span class="seen">${esc(C.sub(true))}</span>
        </div>
      </div>
      <p class="p" data-a><span class="mark">${fmt(D.totals.dmSent - 1)}</span> ${hi ? `messages is moment ke baad ${D.year} mein chale.` : `messages followed this moment during ${D.year}.`}</p>`;
    },
  },

  // ---------------- 3. Oversized Numerical Poster (Likes) ----------------
  {
    id: 'likes', ch: 'The scroll', theme: 't-cobalt', dur: 8,
    needs: (D) => D.totals.likes >= 20,
    html: (D) => {
      const per = dotUnit(D.totals.likes);
      const reels = D.totals.reelsLiked > 0;
      const hi = D._lang === 'hi';
      return `
      <div class="card-rule" data-a><span>${hi ? '01 · TOTAL LIKES' : '01 · TOTAL LIKES'}</span><span>${D.likesPerDay >= 1 ? `${Math.round(D.likesPerDay)} / ${hi ? 'DIN' : 'DAY'}` : `${Math.round(D.likesPerDay * 7)} / ${hi ? 'HAFTE' : 'WEEK'}`}</span></div>
      <h2 class="h">${reveal(hi ? 'Total Likes' : 'Total Likes')}</h2>
      <div class="num ac">${count(D.totals.likes)}</div>
      <div class="grow"><canvas class="fill" data-chart="dots"></canvas></div>
      ${reels ? `<div class="split sm-split" data-a><div class="a" style="flex:${Math.max(1, D.totals.reelsLiked)}" data-grow><small>Reels</small><strong>${pct(D.reelShare)}</strong></div><div class="b" style="flex:${Math.max(1, D.totals.postsLiked)}" data-grow><small>Posts</small><strong>${pct(1 - D.reelShare)}</strong></div></div>` : ''}
      ${(D.totals.comments > 0 || D.totals.saved > 0) ? `<div class="stats sm" data-a>${D.totals.comments > 0 ? `<div class="stat"><strong>${fmt(D.totals.comments)}</strong><span>${hi ? 'comments kiye' : 'comments made'}</span></div>` : ''}${D.totals.saved > 0 ? `<div class="stat"><strong>${fmt(D.totals.saved)}</strong><span>${hi ? 'saved posts' : 'saved posts'}</span></div>` : ''}</div>` : ''}
      <p class="p" data-a>${hi ? `Likes jo tumne ${D.year} mein diye.${per > 1 ? ` Har nishaan = ${per} likes.` : ''}` : `Likes you gave in ${D.year}.${per > 1 ? ` Each mark = ${per} likes.` : ''}`}${reels ? ` <b>${fmt(D.totals.reelsLiked)}</b> reels &amp; <b>${fmt(D.totals.postsLiked)}</b> posts.` : ''}</p>`;
    },
  },

  // ---------------- 4. Distinctive Clock Visualization ----------------
  {
    id: 'clock', ch: 'The scroll', theme: 't-night', dur: 8,
    needs: (D) => D.allEvents >= 100,
    html: (D) => {
      const quiet = D.hourly[D.quietHour].all / Math.max(1, D.allEvents);
      const hi = D._lang === 'hi';
      return `
      <div class="card-rule" data-a><span>${hi ? '04 · MOST ACTIVE HOUR' : '04 · MOST ACTIVE HOUR'}</span><span>${hi ? '24 GHANTE' : '24-HOUR DIAL'}</span></div>
      <div class="clock-head">
        <h2 class="h">${reveal(hi ? 'Sabse active ghanta' : 'Most active hour')}</h2>
        <div class="num mid ac" data-a>${hourLabel(D.peakHour)}</div>
      </div>
      <div class="grow"><svg class="fill" data-chart="clock" role="img" aria-label="Activity by hour of day, peaking at ${hourLabel(D.peakHour)}"></svg></div>
      <div class="clock-foot" data-a>
        <div><b>${pct(D.nightShare)}</b><span>10 PM – 4 AM</span></div>
        <div><b>${hourLabel(D.quietHour)}</b><span>${hi ? (quiet < 0.005 ? 'Shaant waqt' : 'Sabse shaant') : (quiet < 0.005 ? 'Quiet window' : 'Quietest hour')}</span></div>
      </div>`;
    },
  },

  // ---------------- 5. Visual Timeline (Year) ----------------
  {
    id: 'year', ch: 'The scroll', theme: 't-yolk', dur: 8,
    needs: (D) => D.monthly.filter((m) => m.all > 0).length >= 3 && !!D.busiestDay,
    html: (D) => {
      const hi = D._lang === 'hi';
      const mo = esc(MONTHS_LONG[MONTHS.indexOf(D.peakMonth.m)]);
      return `
      <div class="card-rule" data-a><span>05 · MOST ACTIVE MONTH</span><span>${D.year}</span></div>
      <h2 class="h">${reveal(hi ? `${mo} raha` : `${mo} was`)}${reveal(`<em class="serif-ac">${hi ? 'sabse active mahina.' : 'your most active month.'}</em>`)}</h2>
      <div class="grow"><svg class="fill" data-chart="ridge" role="img" aria-label="Likes, messages, saves and stories by month"></svg></div>
      <div class="ticket" data-a>
        <div><span>${hi ? 'Sabse busy 24 ghante' : 'Busiest 24 hours'}</span><b>${isoDay(D.busiestDay.date)}</b></div>
        <strong>${fmt(D.busiestDay.n)} ${D.busiestDay.n === 1 ? 'action' : 'actions'}</strong>
      </div>`;
    },
  },

  // ---------------- 6. Editorial Magazine Spread (Creators) ----------------
  {
    id: 'creators', ch: 'The scroll', theme: 't-paper', dur: 8,
    needs: (D) => D.creators.liked.length >= 3 && D.creators.liked[0].count >= 3,
    html: (D) => {
      const [first, ...rest] = D.creators.liked.slice(0, 5);
      const max = rest[0]?.count || 1;
      const loyal = D.creators.loyal;
      const all = loyal && loyal.months >= D.monthly.length;
      const hi = D._lang === 'hi';
      return `
      <div class="card-rule" data-a><span>${hi ? '02 · TOP 5 CREATORS' : '02 · YOUR TOP 5 CREATORS'}</span><span>NO. 01 ACCOUNT</span></div>
      <div class="cr-lead">
        <h2 class="h wide ac-v" data-fit>${stretch(`@${esc(first.handle)}`)}</h2>
        <p class="p" data-a><em class="serif-ac">${hi ? 'Tumhara #1 favourite creator:' : 'Your #1 favourite creator:'}</em> <b>${fmt(first.count)} likes</b> ${hi ? 'tumhare likes ke hisaab se.' : 'ranked by likes you gave.'}</p>
      </div>
      <div class="grow"></div>
      <ol class="rank" data-a>${rest.map((r, i) => `<li><span class="n">0${i + 2}</span><span class="lbl">@${esc(r.handle)}</span><span class="v">${fmt(r.count)}</span><span class="bar"><b data-grow style="width:${(r.count / max) * 100}%"></b></span></li>`).join('')}</ol>
      <div class="grow"></div>
      <p class="p" data-a>${fmt(D.creators.distinctLiked)} ${hi ? 'alag accounts ko like kiya.' : 'distinct accounts liked.'}${loyal && loyal.months >= 3 ? ` ${hi ? 'Sabse consistent:' : 'Most consistent:'} <span class="mark">@${esc(loyal.handle)}</span> (${all ? (hi ? 'har mahine' : 'every month') : `${loyal.months} ${hi ? 'mahine' : 'months'}`}).` : ''}</p>`;
    },
  },

  // ---------------- 7. Editorial Split Spread (Tags) ----------------
  {
    id: 'tags', ch: 'The scroll', theme: 't-cobalt', dur: 9, flush: true,
    needs: (D) => D.tags.feed.length >= 3 && savedTags(D).length >= 1,
    html: (D) => {
      const feed = D.tags.feed.slice(0, 7);
      const saved = savedTags(D);
      const hi = D._lang === 'hi';
      return `
      <div class="half">
        <p class="k" data-a>${hi ? '03 · Content Interests' : '03 · Content Interests'}</p>
        <div class="mega" data-fit>${stretch(`#${esc(feed[0].tag)}`)}</div>
        <p class="tagrow" data-a>${feed.slice(1).map((t) => `#${esc(t.tag)}`).join(' · ')}</p>
      </div>
      <div class="half t-yolk" data-wipe>
        <p class="k">${hi ? 'Saved Posts' : 'Saved Posts'}</p>
        <div class="mega" data-fit>${stretch(`#${esc(saved[0].tag)}`)}</div>
        <p class="tagrow">${saved.slice(1).map((t) => `#${esc(t.tag)}`).join(' · ')}</p>
        <p class="p">${fmt(D.totals.saved)} ${hi ? 'saved posts.' : 'saved posts.'}${!D.searchCard && D.searchesClean.length ? ` ${hi ? 'Searches:' : 'Searches:'} ${D.searchesClean.slice(0, 3).map((s) => `<span class="mark">${esc(s)}</span>`).join(' ')}` : ''}</p>
      </div>`;
    },
  },

  // ---------------- 8. Playful Search Artifact ----------------
  {
    id: 'searches', ch: 'The scroll', theme: 't-blush', dur: 8,
    needs: (D) => D.searchCard,
    html: (D) => {
      const [q, ...rest] = D.searchesClean.slice(0, 6);
      const hi = D._lang === 'hi';
      return `
      <div class="card-rule" data-a><span>06 · TOP SEARCHES</span><span>${hi ? 'RECORDED SEARCHES' : 'RECORDED SEARCHES'}</span></div>
      <h2 class="h">${reveal(hi ? 'Tumhare top' : 'Your top')}${reveal(`<em class="serif-ac">${hi ? 'searches.' : 'searches.'}</em>`)}</h2>
      <div class="grow"></div>
      <div class="search" data-scene="search" data-a>
        <div class="search-bar">${ICONS.search}<span class="typed" data-text="${esc(q)}">${esc(q)}</span><i class="caret" aria-hidden="true"></i></div>
        <ol class="history">${rest.map((x, idx) => `<li><em>0${idx + 2}</em><span>${esc(x)}</span></li>`).join('')}</ol>
      </div>
      <div class="grow"></div>
      <p class="p" data-a>${(() => { const shown = rest.length + 1, all = D.totals.searches ?? D.searches.length; return hi ? (all > shown ? `Sabse naye ${shown} of ${fmt(all)} searches is saal.` : `Is saal ke tumhare ${shown} searches, newest pehle.`) : (all > shown ? `The newest ${shown} of ${fmt(all)} searches this year.` : `Your ${shown} searches this year, newest first.`); })()}</p>`;
    },
  },

  // ---------------- 9. Oversized Numerical Poster (Audience) ----------------
  {
    id: 'audience', ch: 'The scroll', theme: 't-mint', dur: 8,
    needs: (D) => D.totals.storyViews >= 50,
    html: (D) => {
      const hi = D._lang === 'hi';
      const w = D.windows.storyViews?.days || D.days;
      const partial = w < D.days * 0.8;
      const est = Math.round(((D.totals.storyViews / w) * D.days) / 1000) * 1000;
      const stats = [
        [D.totals.storyLikes, hi ? 'stories liked' : 'stories liked'],
        [D.totals.polls, hi ? 'polls jawab' : 'polls answered'],
        [D.totals.comments, `comments${D.emoji.comments[0] ? ` (${esc(D.emoji.comments[0].e)})` : ''}`],
        [D.totals.emojiReactions, 'emoji reactions'],
      ].filter(([n]) => n > 0).slice(0, 3);
      return `
      <div class="card-rule" data-a><span>${hi ? '07 · STORIES DEKHI' : '07 · STORIES VIEWED'}</span><span>${partial ? (hi ? `PICHLE ${w} DIN` : `LAST ${w} DAYS`) : (hi ? 'POORA SAAL' : 'FULL YEAR')}</span></div>
      <div class="num ac-v">${count(D.totals.storyViews)}</div>
      <p class="p" data-a>${hi ? (partial ? `pichhle ${w} dinon mein dekhi gayin. Instagram kareeb ek mahine ka log rakhta hai, is hisaab se poore saal ka andaaza <span class="mark">${fmt(est)}</span> ke aaspaas hai.` : `${D.year} mein itni stories dekhi gayin.`) : (partial ? `stories watched in the last ${w} days. Because Instagram retains roughly a month, full-year pace is near <span class="mark">${fmt(est)}</span>.` : `stories watched across ${D.year}.`)}</p>
      <div class="grow"><canvas class="fill" data-chart="rings"></canvas><span class="note">${hi ? `har ring = ${ringUnit(D.totals.storyViews)} stories` : `each ring = ${ringUnit(D.totals.storyViews)} stories`}</span></div>
      ${stats.length ? `<div class="stats sm" data-a>${stats.map(([n, l]) => `<div class="stat"><strong>${count(n)}</strong><span>${l}</span></div>`).join('')}</div>` : ''}`;
    },
  },

  // ---------------- 10. Timeline Matrix (Inbox) ----------------
  {
    id: 'inbox', ch: 'The inbox', theme: 't-tomato', dur: 9,
    needs: (D) => D.totals.dmTotal >= 50 && D.dmDaily.length > 0,
    html: (D) => {
      const C = tDict(D._lang).cards.inbox;
      const hi = D._lang === 'hi';
      const n = D.dmDaily.length, active = n - D.silentDays;
      const days = D.silentDays === 0 ? (hi ? `Ek din bhi chup nahi: <span class="mark">${n}/${n}</span>.` : `Zero silent days: <span class="mark">${n}/${n}</span>.`)
        : D.silentDays <= n * 0.1 ? (hi ? `Poore saal mein sirf ${D.silentDays} silent din.` : `Only ${D.silentDays} silent day${D.silentDays === 1 ? '' : 's'} all year.`)
          : (hi ? `<span class="mark">${n} mein se ${active} din</span> active rahe.` : `Active on <span class="mark">${active} of ${n} days</span>.`);
      const ratio = hi
        ? (D.replyRatio >= 1 ? `Har sent par ${D.replyRatio.toFixed(1)} aaye.` : `Har reply ke liye ${(1 / Math.max(0.01, D.replyRatio)).toFixed(1)} bheje.`)
        : (D.replyRatio >= 1 ? `${D.replyRatio.toFixed(1)} received per sent.` : `${(1 / Math.max(0.01, D.replyRatio)).toFixed(1)} sent per received.`);
      return `
      <div class="card-rule" data-a><span>${C.ruleL}</span><span>${C.threads(D.totals.threads)}</span></div>
      <div class="num">${count(D.totals.dmTotal)}</div>
      <p class="p" data-a>${C.subPrefix} ${days}</p>
      <div class="grow"><svg class="fill" data-chart="calendar" role="img" aria-label="Messages per day across the year"></svg></div>
      <div class="split" data-a>
        <div class="a" style="flex:${Math.max(1, D.totals.dmSent)}" data-grow><small>${C.sent}</small><strong>${fmt(D.totals.dmSent)}</strong></div>
        <div class="b" style="flex:${Math.max(1, D.totals.dmReceived)}" data-grow><small>${C.received}</small><strong>${fmt(D.totals.dmReceived)}</strong></div>
      </div>
      <p class="p" data-a>${ratio}${D.busiestDmDay ? ` ${hi ? 'Sabse zyada baat:' : 'Loudest day:'} <b>${isoDay(D.busiestDmDay.date)}</b> (${fmt(D.busiestDmDay.n)}).` : ''}</p>`;
    },
  },

  // ---------------- 11. Social Connection Spotlight (Top Chat) ----------------
  {
    id: 'person', ch: 'The inbox', theme: 't-blush', dur: 9,
    needs: (D) => D.threads.length >= 2 && D.top.total >= 20,
    html: (D) => {
      const C = tDict(D._lang).cards.person;
      const hi = D._lang === 'hi';
      const rest = D.threads.slice(1, 5);
      const max = rest[0]?.total || 1;
      const len = [...D.top.name.trim()].length;
      return `
      <div class="pc-head">
        <div class="card-rule" data-a><span>${C.ruleL}</span><span>NO. 01 ${D.top.group ? 'GROUP' : 'CHAT'}</span></div>
        <div class="pc-hero">
          <div class="pc-id"><span class="pc-av" data-pop>${monogram(D.top.name)}</span><p class="pc-count"><strong>${count(D.top.total)}</strong> messages · <span class="pc-pct">${pct(D.topShare)} ${hi ? 'inbox ka' : 'of inbox'}</span></p></div>
          <div class="person${len > 26 ? ' xlong' : len > 13 ? ' long' : ''}" data-fit>${stretch(esc(D.top.name.trim()))}</div>
        </div>
        <div class="pc-meter" data-a aria-hidden="true"><b data-grow style="width:${Math.max(2, Math.round(D.topShare * 100))}%"></b></div>
        ${D.topIsMostEven ? `<p class="p pc-share" data-a><em class="serif-ac">${C.even}</em></p>` : ''}
      </div>
      <div class="pc-block pc-who">
        <p class="pc-sub" data-a>${C.msgSplit}</p>
        <div class="split slim" data-a>
          <div class="a" style="flex:${Math.max(1, D.top.sent)}" data-grow><small>${C.you}</small><strong>${fmt(D.top.sent)}</strong></div>
          <div class="b" style="flex:${Math.max(1, D.top.received)}" data-grow><small>${D.top.group ? C.others : C.them}</small><strong>${fmt(D.top.received)}</strong></div>
        </div>
      </div>
      <div class="pc-block">
        <p class="pc-sub" data-a>${C.alsoTop}</p>
        <ol class="rank pc-rank" data-a>${rest.map((r, i) => `<li><span class="n">0${i + 2}</span><span class="av">${monogram(r.name)}</span><span class="lbl">${esc(r.name)}${r.group ? ' <em>group</em>' : ''}</span><span class="v">${fmt(r.total)}</span><span class="bar"><b data-grow style="width:${(r.total / max) * 100}%"></b></span></li>`).join('')}</ol>
      </div>`;
    },
  },

  // ---------------- Midnight Person ----------------
  {
    id: 'midnight', ch: 'The inbox', theme: 't-midnight', dur: 9,
    needs: (D) => !!D.midnightPerson && D.midnightPerson.count >= 15,
    html: (D) => {
      const C = tDict(D._lang).cards.midnight;
      const M = D.midnightPerson;
      const len = [...M.name.trim()].length;
      return `
      <div class="card-rule" data-a><span>${C.ruleL}</span><span>${C.ruleR}</span></div>
      <div class="mid-stage" data-a>
        <div class="mid-moon" aria-hidden="true">
          <svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="54" fill="none" stroke="rgba(183,161,255,0.28)" stroke-width="1.5" stroke-dasharray="4 5"/><path d="M72 24a34 34 0 1 0 22 58A28 28 0 0 1 72 24z" fill="#B7A1FF"/><circle cx="88" cy="36" r="4" fill="#D7F568"/><circle cx="32" cy="34" r="2.5" fill="#F5F1E8"/><circle cx="94" cy="76" r="2" fill="#D7F568"/></svg>
        </div>
        <div class="mid-tick"><span>00</span><i></i><span>02</span><i></i><span>04 AM</span></div>
      </div>
      <h2 class="h">${reveal(C.h1)}${reveal(`<em class="serif-ac">${C.h2}</em>`)}</h2>
      <div class="person${len > 26 ? ' xlong' : len > 13 ? ' long' : ''}" data-fit>${stretch(esc(M.name.trim()))}</div>
      <div class="mid-num ac" data-a>${count(M.count)}<small>${C.unit}</small></div>
      <div class="split slim" data-a>
        <div class="a" style="flex:${Math.max(1, M.sent)}" data-grow><small>${C.sentByYou}</small><strong>${fmt(M.sent)}</strong></div>
        <div class="b" style="flex:${Math.max(1, M.received)}" data-grow><small>${C.received}</small><strong>${fmt(M.received)}</strong></div>
      </div>
      <p class="p" data-a>${C.months(M.months)}</p>`;
    },
  },

  // ---------------- 12. Editorial Magazine Spread (Timing) ----------------
  {
    id: 'timing', ch: 'The inbox', theme: 't-mint', dur: 9,
    needs: (D) => !!D.replyChat,
    html: (D) => {
      const C = tDict(D._lang).cards.timing;
      const hi = D._lang === 'hi';
      const c = D.replyChat, who = esc(c.name.trim().split(/\s+/)[0]);
      const same = took(c.replyMe) === took(c.replyThem);
      const st = D.starts?.all >= 20 ? D.starts : null, sk = D.streak?.days >= 3 && D.streak.days < 5 ? D.streak : null, fun = D.funniest;
      const every = fun && Math.round(fun.total / fun.laughs);
      const rows = [
        st && [`${pct(st.mine / st.all)}`, hi ? `chats tumne start ki (${GAP_H}h+ gap)` : `conversations started by you (${GAP_H}h+ gap)`],
        sk && [count(sk.days), `${hi ? 'lagatar din with' : 'consecutive days with'} <span class="mark wrap">${esc(sk.name)}</span>`],
        fun && [count(fun.laughs), `${hi ? 'hansi in' : 'laughs in'} <span class="mark wrap">${esc(fun.name)}</span> (${every >= 2 ? (hi ? `har ${every} msg mein 1` : `1 per ${every} msgs`) : '~1 per msg'})`],
      ].filter(Boolean);
      return `
      <div class="card-rule" data-a><span>${C.ruleL}</span><span>${C.withWho(who.toUpperCase())}</span></div>
      <h2 class="h">${reveal(same ? C.both : C.you)}${reveal(`<span class="ac">${took(c.replyMe)}</span>.`)}</h2>
      <p class="p" data-a><em class="serif-ac">${same ? C.identical : C.avg(who, took(c.replyThem))}</em></p>
      <div class="grow"></div>
      ${rows.length ? `<div class="ledger tm" data-a>${rows.map(([n, l]) => `<div><span class="num mid">${n}</span><span class="lbl">${l}</span></div>`).join('')}</div>` : ''}
      <div class="grow"></div>`;
    },
  },

  // ---------------- The Unbroken Streak ----------------
  {
    id: 'streak', ch: 'The inbox', theme: 't-yolk', dur: 8,
    needs: (D) => !!D.streak && D.streak.days >= 5,
    html: (D) => {
      const C = tDict(D._lang).cards.streak;
      const S = D.streak;
      const span = S.startDate && S.endDate ? `${isoDay(S.startDate)} — ${isoDay(S.endDate)}` : C.ruleR;
      const pips = Math.min(28, S.days);
      const totalRun = (S.sent || 0) + (S.received || 0);
      return `
      <div class="card-rule" data-a><span>${C.ruleL}</span><span>${span}</span></div>
      <h2 class="h">${reveal(C.h1)}${reveal(`<em class="serif-ac">${C.h2}</em>`)}</h2>
      <div class="streak-hero" data-a>
        <div class="num">${count(S.days)}</div>
        <span class="streak-unit">${C.unit(esc(S.name))}</span>
      </div>
      <div class="streak-grid" data-a aria-hidden="true">${Array.from({ length: pips }, (_, i) => `<i data-pop style="animation-delay:${i * 18}ms"></i>`).join('')}</div>
      ${totalRun > 0 ? `<div class="ticket" data-a><span>${S.group ? C.runGroup : C.runVol}</span><b>${C.split(S.sent, S.received)}</b></div>` : '<div class="grow"></div>'}
      <p class="p" data-a>${C.sub}</p>`;
    },
  },

  // ---------------- Conversation Went Quiet ----------------
  {
    id: 'quiet', ch: 'The inbox', theme: 't-paper', dur: 9,
    needs: (D) => !!D.wentQuiet && D.wentQuiet.earlier >= 40 && D.wentQuiet.quietDays >= 60,
    html: (D) => {
      const C = tDict(D._lang).cards.quiet;
      const Q = D.wentQuiet;
      const len = [...Q.name.trim()].length;
      const bars = [86, 100, 74, 58, 42, 22, 8, 8, 8];
      return `
      <div class="card-rule" data-a><span>${C.ruleL}</span><span>${C.ruleR}</span></div>
      <h2 class="h">${reveal(C.h1)}${reveal(`<em class="serif-ac">${C.h2}</em>`)}</h2>
      <div class="person${len > 26 ? ' xlong' : len > 13 ? ' long' : ''}" data-fit>${stretch(esc(Q.name.trim()))}</div>
      <div class="quiet-wave grow" data-a aria-hidden="true">
        <div class="quiet-bars">${bars.map((h, i) => `<i class="${i >= 6 ? 'fade' : ''}" data-rise style="height:${h}%"></i>`).join('')}</div>
        <div class="quiet-axis"><span>${fmt(Q.earlier)} MSGS</span><span>${isoDay(Q.lastDate).toUpperCase()}</span></div>
      </div>
      <div class="ledger tm" data-a>
        <div><span class="num mid">${count(Q.earlier)}</span><span class="lbl">${C.earlierLbl(isoDay(Q.lastDate))}</span></div>
        <div><span class="num mid">${count(Q.quietDays)}</span><span class="lbl">${C.quietLbl(D.year)}</span></div>
      </div>
      <p class="p" data-a><span class="soft">${C.note}</span></p>`;
    },
  },

  // ---------------- Unexpected Connection ----------------
  {
    id: 'unexpected', ch: 'The inbox', theme: 't-blush', dur: 8,
    needs: (D) => !!D.unexpected && D.unexpected.later >= 60,
    html: (D) => {
      const C = tDict(D._lang).cards.unexpected;
      const U = D.unexpected;
      const hi = D._lang === 'hi';
      const len = [...U.name.trim()].length;
      const earlierLbl = U.earlier === 0 ? C.earlyQuiet : `${fmt(U.earlier)}`;
      return `
      <div class="card-rule" data-a><span>${C.ruleL}</span><span>${C.ruleR}</span></div>
      <h2 class="h">${reveal(C.h1)}${reveal(`<em class="serif-ac">${C.h2}</em>`)}</h2>
      <div class="person${len > 26 ? ' xlong' : len > 13 ? ' long' : ''}" data-fit>${stretch(esc(U.name.trim()))}</div>
      <div class="unexp-cmp" data-a>
        <div class="unexp-box muted"><small>${C.firstHalf}</small><strong>${earlierLbl}</strong></div>
        <span class="unexp-arr" aria-hidden="true">→</span>
        <div class="unexp-box hot"><small>${C.secondHalf}</small><strong>${count(U.later)}</strong><span>${C.msgs}</span></div>
      </div>
      <div class="grow"></div>
      <p class="p" data-a>${hi ? `${D.year} ke doosre hisse mein yeh thread achanak active hua (${U.earlier === 0 ? 'pehle bilkul kam' : fmt(U.earlier)} se ${fmt(U.later)} tak).` : `Recorded activity rose sharply in the second half of your ${D.year} export window (from ${U.earlier === 0 ? 'an inactive start' : `${fmt(U.earlier)} earlier`} to ${fmt(U.later)} later).`}</p>`;
    },
  },

  // ---------------- Conversation Comeback ----------------
  {
    id: 'comeback', ch: 'The inbox', theme: 't-forest', dur: 9,
    needs: (D) => !!D.comeback && D.comeback.gapDays >= 30 && D.comeback.after >= 20,
    html: (D) => {
      const L = tDict(D._lang).cards.comeback;
      const C = D.comeback;
      const len = [...C.name.trim()].length;
      const retMonth = MONTHS_LONG[C.returnedMonth] || 'later';
      return `
      <div class="card-rule" data-a><span>${L.ruleL}</span><span>${L.ruleR}</span></div>
      <h2 class="h">${reveal(L.h1)}${reveal(`<em class="serif-ac">${L.h2}</em>`)}</h2>
      <div class="person${len > 26 ? ' xlong' : len > 13 ? ' long' : ''}" data-fit>${stretch(esc(C.name.trim()))}</div>
      <div class="bridge" data-a>
        <div class="bridge-node warm"><small>${L.before}</small><strong>${fmt(C.before)}</strong><span>${L.msgs}</span></div>
        <div class="bridge-span"><em>${L.pause(C.gapDays)}</em><i aria-hidden="true"></i></div>
        <div class="bridge-node cool"><small>${L.after}</small><strong>${fmt(C.after)}</strong><span>${L.msgs}</span></div>
      </div>
      <div class="grow"></div>
      <div class="ticket dark-t" data-a><span>${L.back}</span><b>${esc(C.returnedDate ? isoDay(C.returnedDate) : retMonth)}</b></div>`;
    },
  },

  // ---------------- 14. Playful Forwarding Motif (Reels & Partner in Scroll) ----------------
  {
    id: 'reels', ch: 'The inbox', theme: 't-cobalt', dur: 8,
    needs: (D) => D.reelsTraded >= 20,
    html: (D) => {
      const L = tDict(D._lang).cards.reels;
      const hi = D._lang === 'hi';
      const P = D.reelPartner;
      const split = P && P.sent != null ? `${fmt(P.sent)} ${hi ? 'bheji' : 'sent'} · ${fmt(P.received)} ${hi ? 'aayi' : 'received'}` : P ? `${fmt(P.total)} reels` : '';
      return `
      <div class="card-rule" data-a><span>${L.ruleL}</span><span>${L.ruleR}</span></div>
      <h2 class="h">${reveal(P ? L.h1P : L.h1F)}${reveal(`<em class="serif-ac">${P ? L.h2P : L.h2F}</em>`)}</h2>
      <div class="num mid ac">${count(D.reelsTraded)}</div>
      <p class="p" data-a>${hi ? `reels share huin: <b>${fmt(D.totals.reelsReceived)}</b> aayin, <b>${fmt(D.totals.reelsSent)}</b> tumne bhejin.` : `reels shared: <b>${fmt(D.totals.reelsReceived)}</b> received, <b>${fmt(D.totals.reelsSent)}</b> sent.`}</p>
      <div class="grow"><svg class="fill" data-chart="reels" role="img" aria-label="Reels received versus sent"></svg></div>
      ${P ? `<div class="ticket" data-a><span>${L.partnerLbl(P.group)}</span><b>${esc(P.name)} · ${split}</b></div>` : ''}`;
    },
  },

  // ---------------- Emoji Evolution ----------------
  {
    id: 'emojiEvo', ch: 'The inbox', theme: 't-paper', dur: 9,
    needs: (D) => Array.isArray(D.emojiEvolution) && D.emojiEvolution.length >= 2,
    html: (D) => {
      const L = tDict(D._lang).cards.emojiEvo;
      const qs = D.emojiEvolution.slice(0, 4);
      const qSub = { Q1: 'JAN–MAR', Q2: 'APR–JUN', Q3: 'JUL–SEP', Q4: 'OCT–DEC' };
      return `
      <div class="card-rule" data-a><span>${L.ruleL}</span><span>${L.ruleR}</span></div>
      <h2 class="h">${reveal(L.h1)}${reveal(`<em class="serif-ac">${L.h2}</em>`)}</h2>
      <div class="q-grid grow" data-a>${qs.map((x) => `<div class="q-cell" data-pop><div class="q-top"><b>${esc(x.q)}</b><span>${qSub[x.q] || ''}</span></div><div class="q-em">${esc(x.emoji)}</div><div class="q-cnt"><strong>${fmt(x.count)}×</strong><small>${L.ofDms(x.msgs)}</small></div></div>`).join('')}</div>
      <p class="p" data-a>${L.sub(D.year)}</p>`;
    },
  },

  // ---------------- Vocabulary Evolution ----------------
  {
    id: 'vocabEvo', ch: 'The inbox', theme: 't-night', dur: 9,
    needs: (D) => !D._redacted && Array.isArray(D.vocabEvolution) && D.vocabEvolution.length >= 2,
    html: (D) => {
      const L = tDict(D._lang).cards.vocabEvo;
      const qs = D.vocabEvolution.slice(0, 4);
      return `
      <div class="card-rule" data-a><span>${L.ruleL}</span><span>${L.ruleR}</span></div>
      <h2 class="h">${reveal(L.h1)}${reveal(`<em class="serif-ac">${L.h2}</em>`)}</h2>
      <div class="vocab-list grow" data-a>${qs.map((x) => `<div class="vocab-row"><span class="v-q">${esc(x.q)}</span><div class="v-words">${x.top.map((w, idx) => `<span class="v-w${idx === 0 ? ' top' : ''}">${esc(w.w)}<em>${fmt(w.count)}</em></span>`).join('')}</div></div>`).join('')}</div>
      <p class="p" data-a>${L.sub}</p>`;
    },
  },

  // ---------------- 13. Kinetic Typographic Poster (Language) ----------------
  {
    id: 'language', ch: 'The inbox', theme: 't-yolk', dur: 9,
    needs: (D) => (D.emoji.dm[0]?.count || 0) >= 10,
    html: (D) => {
      const L = tDict(D._lang).cards.language;
      const hi = D._lang === 'hi';
      const e = D.emoji.dm[0];
      const words = D.words.slice(0, 5);
      const react = D.emoji.reactions[0];
      return `
      <div class="card-rule" data-a><span>${L.ruleL}</span><span>${L.ruleR}</span></div>
      <div class="lang-top"><div class="emo" data-pop>${esc(e.e)}</div><div><div class="num mid">${count(e.count)}</div><p class="p">${L.timesSent}</p></div></div>
      <div class="grow"><canvas class="fill" data-chart="rain"></canvas><span class="note"></span></div>
      ${words.length ? `
      <p class="p" data-a>${react && react.count >= 5 ? `${hi ? 'Top reaction:' : 'Top reaction:'} <b>${esc(react.e)}</b> (${fmt(react.count)}×). ` : ''}${L.mostTyped}</p>
      <h2 class="h wide" data-fit>${stretch(`“${esc(words[0].w)}”`)}</h2>
      <div class="chips" data-a><span class="chip hot">${esc(words[0].w)}<b>${fmt(words[0].count)}</b></span>${words.slice(1).map((w) => `<span class="chip">${esc(w.w)}<b>${fmt(w.count)}</b></span>`).join('')}</div>`
        : `<div class="chips" data-a>${D.emoji.dm.slice(1, 6).map((x) => `<span class="chip">${esc(x.e)}<b>${fmt(x.count)}</b></span>`).join('')}</div>`}`;
    },
  },

  // ---------------- 15. Collectible Diagnostic Card (Texting Age) ----------------
  {
    id: 'textage', ch: 'The inbox', theme: 't-night', dur: 11,
    needs: (D) => !!D.textAge && D.textAge.top.length >= 2,
    html: (D) => {
      const L = tDict(D._lang).cards.textage;
      const hiLang = D._lang === 'hi';
      const A = D.textAge;
      const G = [['Boomer', 1946, 1965, 'Boomer'], ['Gen X', 1965, 1981, 'Gen X'], ['Millennial', 1981, 1997, 'Millennial'], ['Gen Z', 1997, 2013, 'Gen Z'], ['Gen Alpha', 2013, 2025, 'Alpha']];
      const lo = 1946, hi = 2025, at = (y) => ((y - lo) / (hi - lo)) * 100;
      const pin = Math.max(4, Math.min(96, at(A.born + 0.5)));
      const side = pin > 72 ? 'end' : pin < 28 ? 'start' : 'mid';
      const circleBorn = A.circleAge == null ? null : 2026 - A.circleAge;
      const gap = A.circleAge == null ? 0 : A.circleAge - A.age;
      const genOn = (g) => g === A.gen || (A.gen === 'Zillennial' && (g === 'Millennial' || g === 'Gen Z'));
      const tell = (A.age < 30 ? A.younger[0] : A.older[0]) || A.top[0];
      return `
      <div class="ta">
        <header class="ta-verdict">
          <div class="card-rule" data-a><span>${L.ruleL}</span><span>${L.ruleR}</span></div>
          <div class="ta-sent" data-a><small>${L.readsLike}</small><b>${count(A.age)}</b></div>
          <h2 class="ta-gen" data-a>${esc(A.title)}</h2>
        </header>

        <section class="ta-sec">
          <p class="ta-label" data-a>${L.genLabel}</p>
          <div class="ta-line" data-a>
            <div class="ta-band">
              <div class="ta-pin ${side}" style="left:${pin}%">${avatar(D, 'ta-face')}<b class="ta-you">${hiLang ? 'tum' : 'you'}</b></div>
              ${G.map(([g, a, b, label], i) => { const l = i ? 2 : 0, r = i < G.length - 1 ? 2 : 0;
                return `<span class="g${genOn(g) ? ' on' : ''}" style="left:calc(${at(a)}% + ${l}px);width:calc(${at(b) - at(a)}% - ${l + r}px)">${label}</span>`; }).join('')}
              ${circleBorn == null ? '' : `<i class="ta-ring" style="left:${Math.max(3, Math.min(97, at(circleBorn + 0.5)))}%"></i>`}</div>
            <div class="ta-ticks">${[1946, 1965, 1981, 1997, 2013, 2025].map((y) => `<span style="left:${at(y)}%">${y}</span>`).join('')}</div>
          </div>
          ${circleBorn == null ? '' : `<p class="ta-cmp" data-a><i class="ta-ring" aria-hidden="true"></i><span>${hiLang ? `Tumhara chat circle lagbhag ${A.circleAge} vibe ka hai${gap === 0 ? ', bilkul tum jaisa.' : ` (tumse ${Math.abs(gap)} saal ${gap > 0 ? 'younger' : 'older'} andaaz).`}` : `Your chat circle averages ${A.circleAge}${gap === 0 ? ', matching you.' : ` (${Math.abs(gap)} year${Math.abs(gap) === 1 ? '' : 's'} ${gap > 0 ? 'younger' : 'older'} than your style).`}`}</span></p>`}
        </section>

        <section class="ta-sec">
          <p class="ta-label" data-a>${L.signalLabel}</p>
          <div class="ta-msg ${tell.side}" data-a><p>${esc(tell.text)}</p>
            <p class="ta-effect">${hiLang ? `Andaaz ${tell.years < 0 ? 'thoda young' : 'thoda classic'} shift hua (${Math.max(1, Math.round(Math.abs(tell.years)))} saal).` : `Shifted estimate ${tell.years < 0 ? 'down' : 'up'} by <b>${Math.max(1, Math.round(Math.abs(tell.years)))} year${Math.max(1, Math.round(Math.abs(tell.years))) === 1 ? '' : 's'}</b>.`}</p></div>
        </section>
      </div>`;
    },
  },

  // ---------------- 16. Digital Scrapbook (Stories) ----------------
  {
    id: 'stories', ch: 'The camera', theme: 't-tomato', dur: 9,
    needs: (D) => D.totals.stories >= 3,
    html: (D) => {
      const hi = D._lang === 'hi';
      const max = Math.max(1, ...D.storyMonths);
      const imgs = D.storyMedia.length >= 3 ? [...D.storyMedia, ...D.storyMedia] : null;
      return `
      <div class="card-rule" data-a><span>13 · CONTACT SHEET</span><span>${hi ? 'STORIES DALI' : 'STORIES POSTED'}</span></div>
      <div class="num">${count(D.totals.stories)}</div>
      <p class="p" data-a>${hi ? `stories share kin. <b>${esc(D.storyPeak.month)}</b> mein sabse zyada (${D.storyPeak.n}).` : `stories shared. <b>${esc(D.storyPeak.month)}</b> peaked with ${D.storyPeak.n}.`}</p>
      ${imgs
        ? `<div class="strip-wrap" data-a><div class="strip">${imgs.map((s) => `<img src="${esc(s.src)}" alt="Story from ${esc(s.date)}">`).join('')}</div></div>`
        : `<div class="film-fallback" data-a aria-hidden="true">${D.storyMonths.map((n, i) => `<span><b>${MONTHS[i].toUpperCase()}</b><i>${n}</i></span>`).join('')}</div>`}
      <div class="minibars" data-a>${D.storyMonths.map((n, i) => `<div class="${n === max ? 'pk' : ''}" data-rise style="height:${Math.max(4, (n / max) * 100)}%"><span>${MONTHS[i][0]}</span></div>`).join('')}</div>
      ${D.camLogged >= 10 && D.camRatio >= 1.5 ? `<p class="p" data-a>${hi ? `Back camera selfie se <span class="mark">${Math.round(D.camRatio)}× zyada</span> chala.` : `Rear camera used <span class="mark">${Math.round(D.camRatio)}× more</span> than selfie camera.`}</p>`
        : D.camLogged >= 10 && D.camRatio <= 0.67 ? `<p class="p" data-a>${hi ? `Front camera rear se <span class="mark">zyada baar</span> chala.` : `Front camera logged <span class="mark">more often</span> than rear camera.`}</p>` : '<div class="grow"></div>'}`;
    },
  },

  // ---------------- 17. Digital Scrapbook / Exhibition (Posts) ----------------
  {
    id: 'posts', ch: 'The camera', theme: 't-night', dur: 7,
    needs: (D) => D.totals.posts >= 1,
    html: (D) => {
      const hi = D._lang === 'hi';
      const n = D.totals.posts, few = n <= 12;
      const shown = [...D.posts].slice(-4).reverse();
      const pics = shown.some((p) => p.images.length);
      const words = ['', 'one', 'two', 'three', 'four'];
      return `
      <div class="card-rule" data-a><span>14 · EXHIBITION</span><span>GRID POSTS</span></div>
      <h2 class="h tall">${reveal(hi ? (few ? `Sirf ${n} post${n === 1 ? '' : 's'}.` : `${n} posts.`) : (few ? `Just ${n} post${n === 1 ? '' : 's'}.` : `${n} posts.`))}</h2>
      <div class="posts grow n${shown.length}${pics ? '' : ' text-only'}" data-a>${shown.map((p) => `<figure class="post">${pics ? `<div class="pic">${p.images.length ? p.images.slice(0, 2).map((s) => `<img src="${esc(s)}" alt="">`).join('') : `<span class="pic-none">${esc(p.date)}</span>`}</div>` : ''}<small>${esc(p.date)}${p.count > 1 ? ` · ${p.count} frames` : ''}</small>${p.caption ? `<p>${esc(p.caption)}</p>` : ''}</figure>`).join('')}</div>
      <p class="p" data-a>${hi ? `${n > shown.length ? `Newest ${shown.length} posts. ` : ''}${few ? 'Chuni hui aur deliberate feed.' : `Lagbhag har ${Math.max(1, Math.round(D.days / n))} din mein ek.`}${D.profile.followers ? ` ${fmt(D.profile.followers)} followers ke saath share kiye.` : ''}` : `${n > shown.length ? `Your newest ${words[shown.length]}. ` : ''}${few ? 'Selective and deliberate.' : (D.days / n < 1.5 ? `About ${Math.round(n / D.days)} a day.` : `About one every ${Math.round(D.days / n)} days.`)}${D.profile.followers ? ` Shared to ${fmt(D.profile.followers)} followers.` : ''}`}</p>`;
    },
  },

  // ---------------- 18. Social-Circle Constellation (Faces) ----------------
  {
    id: 'faces', ch: 'The camera', theme: 't-mint', dur: 8,
    needs: (D) => D.profile.newFollows + D.profile.newFollowers >= 10,
    html: (D) => {
      const hi = D._lang === 'hi';
      const p = D.profile;
      const allNew = p.followers > 0 && p.newFollowers >= p.followers * 0.95;
      const line = hi
        ? (p.newFollows > p.newFollowers * 2 ? 'Jitne log tumse jude usse doguni tezi se tumne naye accounts follow kiye.'
          : p.newFollowers > p.newFollows * 1.5 ? 'Tumhare follow karne se zyada naye log tum tak pahuche.'
            : 'Poore saal follow aur followers ka balance lagbhag barabar raha.')
        : (p.newFollows > p.newFollowers * 2 ? 'You followed out twice as fast as accounts followed back.'
          : p.newFollowers > p.newFollows * 1.5 ? 'More accounts found you than you followed.'
            : 'A nearly even exchange across the year.');
      return `
      <div class="card-rule" data-a><span>15 · SOCIAL CIRCLE</span><span>${D.year} CONNECTIONS</span></div>
      <div class="ledger two-col" data-a>
        <div><span class="num mid">+${count(p.newFollows)}</span><span class="lbl">${hi ? 'accounts follow kiye' : 'accounts you followed'}</span></div>
        <div class="ac-row"><span class="num mid">+${count(p.newFollowers)}</span><span class="lbl">${hi ? 'naye followers' : 'new followers'}${!allNew && p.followers ? ` (${fmt(p.followers)} total)` : ''}</span></div>
      </div>
      <div class="grow"><canvas class="fill" data-chart="faces"></canvas><span class="note"></span></div>
      <p class="p" data-a>${line} <span class="soft">${hi ? 'Alag groups — followers list mein sirf abhi follow karne wale log hote hain.' : 'Separate groups—followers only include accounts still following you.'}</span></p>`;
    },
  },

  // ---------------- 19. Editorial Magazine Spread (Unfollows) ----------------
  {
    id: 'unfollows', ch: 'The camera', theme: 't-blush', dur: 8,
    needs: (D) => (D.totals.unfollowed || 0) >= 5 && !!D.unfollowMonths,
    html: (D) => {
      const hi = D._lang === 'hi';
      const n = D.totals.unfollowed, um = D.unfollowMonths, max = Math.max(1, ...um), pk = um.indexOf(max);
      const w = D.windows.unfollowed, nf = D.profile.newFollows;
      const since = w && w.days < D.days * 0.8 ? `${hi ? '' : 'since '}${esc(w.from)}` : `${hi ? '' : 'in '}${D.year}`;
      return `
      <div class="card-rule" data-a><span>${hi ? '16 · FEED CLEANUP' : '16 · FEED EDIT'}</span><span>${hi ? 'SIRF GINTI' : 'COUNTS ONLY'}</span></div>
      <div class="unf-head">
        <div class="num">${count(n)}</div>
        <p class="p" data-a><em class="serif-ac">${hi ? `${since} se itne accounts unfollow kiye.` : `Accounts you unfollowed ${since}.`}</em>${nf ? (hi ? ` Saath mein <b>${fmt(nf)}</b> naye follow kiye.` : ` Alongside <b>${fmt(nf)}</b> new follows, ${nf >= n ? 'your feed grew overall' : 'your feed got leaner'}.`) : ''}</p>
      </div>
      <div class="minibars tall-bars grow" data-a>${um.map((x, i) => `<div class="${x === max ? 'pk' : ''}" data-rise style="height:${Math.max(5, (x / max) * 100)}%"><span>${MONTHS[i][0]}</span></div>`).join('')}</div>
      <p class="p" data-a>${n >= 10 && max >= n * 0.3 ? `<b>${MONTHS_LONG[pk]}</b> ${hi ? `mein sabse bada cleanup (${max}). ` : `saw the largest reset (${max}). `}` : ''}<span class="soft">${hi ? 'Instagram ka export yeh nahi batata ki kisne unfollow kiya.' : 'Instagram’s export never lists who unfollowed you.'}</span></p>`;
    },
  },

  // ---------------- 20. Music Editorial (Saved Audio) ----------------
  {
    id: 'music', ch: 'The camera', theme: 't-forest', dur: 8,
    needs: (D) => D.music.length >= 1,
    html: (D) => {
      const hi = D._lang === 'hi';
      return `
      <div class="card-rule" data-a><span>17 · SOUNDTRACK</span><span>SIDE A · SAVED AUDIO</span></div>
      <h2 class="h">${reveal(hi ? (D.music.length === 1 ? 'Saved gaana' : 'Saved gaane') : (D.music.length === 1 ? 'Saved track' : 'Saved tracks'))}</h2>
      <div class="grow"></div>
      <ol class="tracks" data-a>${D.music.slice(0, 5).map((m, k) => `<li><span class="track-no">0${k + 1}</span><span class="disc-svg" style="animation-delay:${-k * 0.5}s">${trackArt(k)}</span><div class="track-meta"><b>${esc(m.title.replace(/\s*\(From.*\)$/, ''))}</b><span class="serif-ac">${esc(m.artist)}</span></div></li>`).join('')}</ol>
      <div class="grow"></div>
      <p class="p" data-a>${(() => { const all = D.totals.musicSaved ?? D.music.length, shown = Math.min(5, D.music.length); return hi ? `${fmt(all)} saved is saal. ${all > shown ? `Newest ${shown} upar hain.` : 'Newest pehle.'}` : (all === 1 ? 'Saved this year.' : all === shown ? `${all} saved this year, newest first.` : `${fmt(all)} saved this year. The newest ${shown}.`); })()}</p>`;
    },
  },

  // ---------------- 21. Confidential Digital Dossier (Algorithm) ----------------
  {
    id: 'algorithm', ch: 'The mirror', theme: 't-paper', dur: 10,
    needs: (D) => D.adClean.length >= 3,
    html: (D) => {
      const hi = D._lang === 'hi';
      const topLiked = D.creators?.liked?.[0];
      const topTag = D.tags?.feed?.[0];
      const missed = [
        D.top && D.topShare >= 0.05 ? `${hi ? 'ek chat jismein' : 'a chat holding'} <span class="mark">${pct(D.topShare)}</span> ${hi ? 'baatein huin' : 'of your messages'}` : '',
        D.emoji.dm[0]?.count >= 10 ? `<span class="mark">${fmt(D.emoji.dm[0].count)} ${esc(D.emoji.dm[0].e)}</span>` : '',
        D.words[0] ? `${hi ? 'sabse khas shabd:' : 'your top word:'} <span class="mark">${esc(D.words[0].w)}</span>` : '',
        (!D.top && topLiked) ? `${hi ? 'top creator:' : 'your #1 liked creator:'} <span class="mark">@${esc(topLiked.handle)}</span>` : '',
        (!D.top && topTag) ? `${hi ? 'sabse tez topic:' : 'your top feed topic:'} <span class="mark">#${esc(topTag.tag)}</span>` : '',
      ].filter(Boolean).slice(0, 3);
      const seen = [D.places.length ? `${D.places.length} location${D.places.length === 1 ? '' : 's'}` : '', D.totals.adsSeen ? `${fmt(D.totals.adsSeen)} ads in ${D.windows.adsSeen?.days || D.days} days` : ''].filter(Boolean);
      return `
      <div class="card-rule" data-a><span>18 · CLASSIFIED FILE</span><span>AD INTEREST EXPORT</span></div>
      <div class="dossier grow" data-a>
        <div class="dossier-head"><span>FILE // @${esc(D.profile.username)}</span><span>STATUS: PARTIAL</span></div>
        <p class="dossier-sub">ASSIGNED INTEREST CATEGORIES</p>
        <div class="labels" data-trim>${D.adClean.map((c) => `<span class="label">${esc(c)}</span>`).join('')}</div>
        <div class="stamp-zone"><div class="stamp-big" data-slam>${hi ? 'Adhoori File' : 'Incomplete'}</div></div>
        <small>${hi ? 'Sirf exported ad-interest fields se bana' : 'Derived solely from exported ad-interest fields'}${seen.length ? ` (${andList(seen)})` : ''}.</small>
      </div>
      ${missed.length ? `<p class="p" data-a><em class="serif-ac">${hi ? 'Jo ad profile nahi pakad paaya:' : 'What the ad profile doesn’t capture:'}</em> ${andList(missed)}.</p>` : ''}`;
    },
  },

  // ---------------- 22. Collectible Personality Poster (Archetype) ----------------
  {
    id: 'type', ch: 'The mirror', theme: 't-cobalt', dur: 9,
    needs: () => true,
    html: (D) => {
      const hi = D._lang === 'hi';
      const t = D.totals;
      const by = {
        groups: [[t.dmTotal, 'messages'], [D.groups, 'group chats']],
        confidant: [[D.top?.total, `with ${esc((D.top?.name || '').split(' ')[0])}`], [t.dmTotal, 'messages in all']],
        talker: [[t.dmSent, hi ? 'messages bheje' : 'messages sent'], [t.dmReceived, hi ? 'aaye' : 'received']],
        listener: [[t.dmReceived, hi ? 'messages aaye' : 'messages received'], [t.dmSent, hi ? 'bheje' : 'sent']],
        reels: [[t.reelsSent, hi ? 'reels bhejin' : 'reels sent'], [t.reelsReceived, hi ? 'aayin' : 'received']],
        stories: [[t.stories, 'stories'], [t.posts, 'posts']],
        posts: [[t.posts, 'posts'], [t.stories, 'stories']],
        comments: [[t.comments, 'comments'], [t.likes, 'likes']],
        saves: [[t.saved, 'saves'], [t.likes, 'likes']],
        likes: [[t.likes, 'likes'], [D.creators.distinctLiked, 'accounts liked']],
        viewer: [[t.storyViews, 'stories watched'], [t.storyLikes, 'liked']],
        superfan: [[D.creators.loyal?.likes, `likes for @${esc(D.creators.loyal?.handle || '')}`], [D.creators.loyal?.months, 'months']],
        rising: [[D.profile.newFollowers, 'new followers'], [D.profile.followers, 'in total']],
        explorer: [[D.profile.newFollows, 'new follows'], [D.profile.following, 'following']],
        ghost: [[t.likes, 'likes'], [t.storyViews, 'stories watched']],
      }[D.archetype.id] || [[t.activeDays, 'active days'], [D.allEvents, 'things done']];
      const pair = [...by, [t.dmTotal, 'messages'], [t.likes, 'likes']].filter((x) => x[0] > 0).filter((x, k, a) => a.findIndex((y) => y[1] === x[1]) === k).slice(0, 2);
      return `
      <div class="card-rule" data-a><span>${hi ? 'INSTAGRAM PERSONALITY' : 'YOUR INSTAGRAM PERSONALITY'}</span><span>${D.year}</span></div>
      <div class="type-card" data-a>
        <div class="type-top">
          <p class="type-adj" data-a>${D.archetype.also ? `${hi ? 'Saath mein:' : 'Also:'} ${esc(D.archetype.also)}` : (hi ? 'Mukhya Pattern' : 'Primary Pattern')}</p>
          <div class="emblem" data-pop>${archetypeEmblem(D.archetype.id)}</div>
        </div>
        <h2 class="h">${D.archetype.noun.split(' ').map((w) => stretch(esc(w))).join('')}</h2>
        <p class="p">${esc(D.archetype.line)}</p>
        <div class="traits">${D.traits.map((t, k) => `<span class="trait" data-stick style="--r:${[-4, 3, -1.5][k]}deg">${esc(t)}</span>`).join('')}</div>
        <div class="stats">${pair.map(([n, l]) => `<div class="stat"><strong>${count(n)}</strong><span>${l}</span></div>`).join('')}</div>
      </div>`;
    },
  },

  // ---------------- ScrollBack Awards ----------------
  {
    id: 'awards', ch: 'The mirror', theme: 't-night', dur: 10,
    needs: (D) => Array.isArray(D.awards) && D.awards.length >= 2,
    html: (D) => {
      const L = tDict(D._lang).cards.awards;
      const plaqueIcon = '<svg viewBox="0 0 28 28" aria-hidden="true"><path d="M8 5h12v7a6 6 0 0 1-12 0V5z" fill="#D7F568"/><path d="M5 7h3v4H5a2 2 0 0 1 0-4zm15 0h3a2 2 0 0 1 0 4h-3V7z" fill="#B7A1FF"/><rect x="12" y="18" width="4" height="4" fill="#F5F1E8"/><rect x="9" y="22" width="10" height="2.5" rx="1" fill="#F5F1E8"/></svg>';
      return `
      <div class="card-rule" data-a><span>${L.ruleL}</span><span>${L.ruleR(D.year)}</span></div>
      <h2 class="h">${reveal(L.h1)}${reveal(`<em class="serif-ac">${L.h2}</em>`)}</h2>
      <div class="awards-deck grow" data-a>${D.awards.slice(0, 4).map((a) => `
        <div class="award-plaque" data-pop>
          <span class="award-ic">${plaqueIcon}</span>
          <div class="award-txt">
            <small>${esc(a.category)}</small>
            <strong>${esc(a.title)}</strong>
            <span>${esc(a.evidence)}</span>
          </div>
        </div>`).join('')}</div>
      <p class="p" data-a><span class="soft">${L.sub(D.year)}</span></p>`;
    },
  },

  // ---------------- A Letter From Your Year ----------------
  {
    id: 'letter', ch: 'The mirror', theme: 't-paper', dur: 11,
    needs: (D) => !!D.letter && Array.isArray(D.letter.paragraphs) && D.letter.paragraphs.length > 0,
    html: (D) => {
      const L = D.letter;
      const H = tDict(D._lang).cards.letter;
      return `
      <div class="card-rule" data-a><span>${H.ruleL}</span><span>${H.ruleR(D.year)}</span></div>
      <article class="letter-sheet grow" data-a>
        <div class="letter-head"><span class="letter-stamp">${D.year}</span><p class="letter-dear">${esc(L.greeting)}</p></div>
        <div class="letter-body">${L.paragraphs.map((p) => `<p>${esc(p)}</p>`).join('')}</div>
        <footer class="letter-foot">
          ${L.closing.slice(0, -1).map((line) => `<p>${esc(line)}</p>`).join('')}
          <span class="letter-sig">${esc(L.closing.at(-1) || 'ScrollBack.')}</span>
        </footer>
      </article>`;
    },
  },

  // ---------------- 23. Reflective Closing Poster (Customisable Layouts A/B/C) ----------------
  {
    id: 'summary', ch: 'The mirror', theme: 't-night', dur: 0,
    needs: () => true,
    html: (D) => {
      const UI = tDict(D._lang).ui;
      const S = tDict(D._lang).cards.summary;
      const hi = D._lang === 'hi';
      const P = resolvePosterSelection(D, D._poster, D._lang);
      const edText = D.dmDaily.length && D.silentDays === 0 ? S.zeroSilent : D.days >= 360 ? S.editionFull : S.daysCount(D.days);
      const honor = D.awards?.[0];
      const letterLead = D.letter?.paragraphs?.[0] || D.archetype.line;

      let centerHtml = '';
      if (P.layout === 'personality') {
        centerHtml = `
          <div class="pt-hero pt-pers">
            <div class="pt-pers-row">
              <div class="pt-type">
                <small class="lbl">${D.archetype.also ? esc(S.also(D.archetype.also)) : esc(S.altLabel)}</small>
                <div class="h type-name" data-fit>${esc(D.archetype.name)}</div>
              </div>
              <div class="pt-emblem">${archetypeEmblem(D.archetype.id)}</div>
            </div>
            <p class="pt-pers-line">${esc(D.archetype.line)}</p>
            ${honor ? `<div class="pt-honor"><b>${esc(honor.title)}</b> · <span>${esc(honor.evidence)}</span></div>` : ''}
            <span class="pt-user">@${esc(D.profile.username)}</span>
          </div>
          <div class="grid two-c">${P.items.map((m) => `<div><small>${esc(m.label)}</small><b data-fit>${m.htmlValue}</b></div>`).join('')}</div>`;
      } else if (P.layout === 'memory') {
        centerHtml = `
          <div class="pt-hero pt-mem">
            <small class="lbl">${esc(hi ? 'Yaadon Ka Khaas Edition' : 'Keepsake Memory Poster')}</small>
            <blockquote class="pt-quote">“${esc(letterLead)}”</blockquote>
            <div class="pt-mem-meta"><span class="pt-user">@${esc(D.profile.username)}</span><span>${esc(D.archetype.name)}</span></div>
          </div>
          <div class="grid">${P.items.map((m) => `<div><small>${esc(m.label)}</small><b data-fit>${m.htmlValue}</b></div>`).join('')}</div>`;
      } else {
        centerHtml = `
          <div class="pt-hero">
            <div class="pt-type">
              <small class="lbl">${D.archetype.also ? esc(S.also(D.archetype.also)) : esc(S.altLabel)}</small>
              <div class="h type-name" data-fit>${esc(D.archetype.name)}</div>
            </div>
            <span class="pt-user">@${esc(D.profile.username)}</span>
          </div>
          <div class="grid">${P.items.map((m) => `<div><small>${esc(m.label)}</small><b data-fit>${m.htmlValue}</b></div>`).join('')}</div>`;
      }

      return `
      <div class="poster layout-${esc(P.layout)}" id="poster" data-a>
        <div class="pt">
          <div class="pt-l">
            <span class="pt-ed">${D.year} · ${esc(edText)}</span>
            <h2 class="h">${esc(BRAND.name)} <em>’${D.year % 100}</em></h2>
          </div>
          ${avatar(D)}
        </div>
        ${centerHtml}
        <div class="foot">
          <span class="sig"><svg class="sb-mark" viewBox="0 0 200 200" aria-hidden="true" focusable="false"><rect x="20" y="20" width="160" height="160" rx="34" fill="#111111"/><path d="M96 66L58 100l38 34V66zm42 0l-38 34 38 34V66z" fill="#B7A1FF"/><circle cx="148" cy="52" r="10" fill="#D7F568"/></svg>${esc(watermarkLabel())} ’${D.year % 100} · Your Instagram Wrapped</span>
          <span class="foot-tag">${esc(BRAND.creatorHandle)}</span>
        </div>
        <div class="ribbon" aria-hidden="true"><i style="background:#111111"></i><i style="background:#382477"></i><i style="background:#B7A1FF"></i><i style="background:#D7F568"></i><i style="background:#FF8075"></i></div>
      </div>
      <label class="share-opt" data-a><input type="checkbox" id="includePersonal" /><span>${esc(UI.safeOpt)} <small>${esc(UI.safeHint)}</small></span></label>
      <div class="actions" data-a><button class="btn" id="shareWrapped" type="button">${esc(UI.shareWrapped)}</button><button class="btn ghost" id="save">${esc(UI.saveImage)}</button><button class="btn ghost" id="video">${esc(UI.saveVideo)}</button><button class="btn ghost" id="customPoster" type="button">${esc(UI.posterCustomise)}</button><button class="btn ghost again" id="again" aria-label="${esc(UI.watchAgain)}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1"/><path d="M3.5 4v4.6h4.6"/></svg></button></div>`;
    },
  },
];

const DEFAULT_ORDER = [
  'cover', 'likes', 'creators', 'tags', 'clock', 'year', 'searches',
  'stories', 'posts', 'music', 'audience', 'faces', 'unfollows', 'algorithm',
  'first', 'inbox', 'person', 'midnight', 'timing', 'streak', 'quiet',
  'unexpected', 'comeback', 'reels', 'emojiEvo', 'vocabEvo', 'language', 'textage',
  'type', 'awards', 'letter', 'summary',
];
export const slides = DEFAULT_ORDER.map((id) => RAW_SLIDES.find((s) => s.id === id)).filter(Boolean);

// a reply time in words; replies are under 6 hours by definition (extract.js GAP)
const GAP_H = 6;
function took(ms) {
  const m = Math.round(ms / 6e4);
  if (m < 1) return 'under a minute';
  if (m < 90) return `${m} minute${m === 1 ? '' : 's'}`;
  return `${Math.round(m / 60)} hours`;
}

const GENERIC_TAG = /^(fy+p+|explore|viral|trend|reel|insta|foryou)/;
function savedTags(D) {
  const feed = new Set(D.tags.feed.slice(0, 7).map((t) => t.tag));
  return D.tags.saved.filter((t) => !feed.has(t.tag) && !GENERIC_TAG.test(t.tag)).slice(0, 6);
}
// capped at ~900 crisp marks to avoid crowding small screens
export const dotUnit = (n) => [1, 2, 5, 10, 25, 50, 100, 250, 500].find((u) => n / u <= 900) || Math.ceil(n / 900);
export const ringUnit = (n) => [5, 10, 25, 50, 100, 250].find((u) => n / u <= 360) || Math.ceil(n / 360);

export const storyFor = (D) => slides.filter((s) => { try { return s.needs(D); } catch { return false; } });
