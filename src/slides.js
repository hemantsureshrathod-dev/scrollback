// Every slide: { id, ch (chapter), theme, dur (s), flush?, html(D) -> string }
// Copy is derived from the data; nothing below is hard-coded about the person.
// Markup hooks read by main.js:
//   data-count   rolling odometer figure        data-a      staggered entrance
//   .reveal>span masked line reveal            data-stretch width-axis squeeze on entrance
//   data-fit     shrink to fit its column       data-chart  drawn graphic   data-scene  scripted moment
//   data-grow / data-rise  bar growth           data-pop    springy pop     data-slam   rubber stamp
//   data-wipe    panel wipes up from below

import { persona } from './persona.js';
import { textingAge } from './textage.js';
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

export function derive(raw) {
  const D = structuredClone(raw);
  const t = D.totals;
  D.likesPerDay = t.likes / D.days;
  D.dmPerDay = t.dmTotal / D.days;
  D.replyRatio = t.dmReceived / Math.max(1, t.dmSent);
  D.top = D.threads[0] || null;
  D.topShare = D.top ? D.top.total / Math.max(1, t.dmTotal) : 0;
  const bal = (x) => Math.min(x.sent, x.received) / Math.max(1, Math.max(x.sent, x.received));
  D.topIsMostEven = !!D.top && D.threads.length > 2 && D.threads.every((x) => bal(x) <= bal(D.top));
  D.reelThread = [...D.threads].sort((a, b) => b.reels - a.reels)[0];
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
  D.archetype = persona(D);
  D.textAge = textingAge(D);
  D.traits = D.archetype.traits;
  D.searchCard = D.searchesClean.length >= 3;
  return D;
}

const avatar = (D, cls = 'avatar') => (D.profile.avatar
  ? `<img class="${cls}" src="${esc(D.profile.avatar)}" alt="">`
  : `<span class="${cls} ini" aria-hidden="true">${esc((D.profile.name || D.profile.username || '?').trim()[0]?.toUpperCase() || '?')}</span>`);
const andList = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

const ICONS = {
  search: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/></svg>',
  clock: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
};

const ghostBubbles = () => {
  let s = 11;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: 18 }, () => `<i class="${r() > 0.45 ? 'r' : 'l'}" style="width:${28 + Math.round(r() * 46)}%;height:${2.4 + Math.round(r() * 2) * 1.6}em"></i>`).join('');
};

// Every card says what it needs; cards without enough data are left out and the story closes the gap.
export const slides = [
  // ---------------- Prologue ----------------
  {
    id: 'cover', ch: BRAND.name, theme: 't-night', dur: 6.5,
    needs: () => true,
    html: (D) => {
      const imgs = D.images.length >= 3 ? D.images : null;
      const words = [...D.tags.feed.map((x) => `#${x.tag}`), ...D.emoji.dm.map((x) => x.e), ...D.words.map((x) => x.w)].slice(0, 9);
      const tiles = imgs || (words.length ? words : ['✦', '↺', '26', '♥', '◈', '♪']);
      const col = (c) => [...tiles, ...tiles].filter((_, k) => k % 3 === c)
        .map((x) => (imgs ? `<img src="${esc(x)}" alt="">` : `<span class="tile">${esc(x)}</span>`)).join('');
      return `
      <div class="cover-wall${imgs ? '' : ' type'}" aria-hidden="true">${[0, 1, 2].map((c) => `<div class="cover-col">${col(c)}</div>`).join('')}</div>
      <div class="cover-veil"></div>
      <div class="cov-meta" data-a><span>${D.year} EDITION</span><span>${D.days >= 360 ? 'FULL YEAR' : `${D.days} DAYS`}</span></div>
      <div class="grow"></div>
      <div class="cover-body">
        <div class="who" data-a>${avatar(D)}<span>@${esc(D.profile.username || 'you')}</span></div>
        <h1>${stretch(esc(BRAND.name), 'cover-title')}<span class="reveal"><span class="cover-year">’${count(D.year % 100)}</span></span></h1>
        <p class="p" data-a>${D.days >= 360 ? `What ${D.year} left behind` : `What ${D.days} days left behind`} — <em class="serif-ac">${esc(BRAND.tagline)}</em></p>
        <span class="cta" data-a>Tap to rewind <i>&rarr;</i></span>
      </div>`;
    },
  },
  {
    id: 'first', ch: BRAND.name, theme: 't-night', dur: 7,
    needs: (D) => !!D.first?.text && D.totals.dmSent >= 10,
    html: (D) => `
      <p class="k serif-k" data-a>Opening scene</p>
      <h2 class="h">${D.first.newYear ? `${reveal('Your year began')}${reveal(`at <span class="ac">${esc(D.first.time)}</span>.`)}` : `${reveal(`Your ${D.year} began`)}${reveal(`on <span class="ac">${esc(D.first.label)}</span>.`)}`}</h2>
      <div class="chat grow" data-scene="chat">
        <div class="ghosts" aria-hidden="true"><div>${ghostBubbles()}${ghostBubbles()}</div></div>
        <div class="thread">
          <span class="ts">${esc(D.first.weekday)}, ${esc(D.first.label)}, ${esc(D.first.time)}</span>
          <div class="stack">
            <div class="bubble typing" aria-hidden="true"><i></i><i></i><i></i></div>
            <div class="bubble me">${esc(D.first.text)}</div>
          </div>
          <span class="seen">Sent</span>
        </div>
      </div>
      <p class="p" data-a>The first message you typed in ${D.year}. <span class="mark">${fmt(D.totals.dmSent - 1)}</span> more followed.</p>`,
  },

  // ---------------- The scroll ----------------
  {
    id: 'likes', ch: 'The scroll', theme: 't-cobalt', dur: 8,
    needs: (D) => D.totals.likes >= 20,
    html: (D) => {
      const per = dotUnit(D.totals.likes);
      const reels = D.totals.reelsLiked > 0;
      return `
      <p class="k" data-a>01 · Double-taps</p>
      <h2 class="h">${reveal('You double-tapped')}</h2>
      <div class="num">${count(D.totals.likes)}</div>
      <p class="p" data-a>times. ${per === 1 ? 'Every dot is one like' : `Every dot equals ${per} likes`}: about <b>${D.likesPerDay >= 1 ? `${Math.round(D.likesPerDay)} a day` : `${Math.round(D.likesPerDay * 7)} a week`}</b>${reels ? `, and ${pct(D.reelShare)} were reels` : ''}.</p>
      <div class="grow"><canvas class="fill" data-chart="dots"></canvas></div>
      ${reels ? `<div class="legend" data-a><span style="--c:var(--ac)">${fmt(D.totals.reelsLiked)} reels</span><span style="--c:var(--fg)">${fmt(D.totals.postsLiked)} posts</span></div>` : ''}`;
    },
  },
  {
    id: 'clock', ch: 'The scroll', theme: 't-night', dur: 8,
    needs: (D) => D.allEvents >= 100,
    html: (D) => {
      const quiet = D.hourly[D.quietHour].all / Math.max(1, D.allEvents);
      return `
      <p class="k serif-k" data-a>Daily rhythm</p>
      <h2 class="h">${reveal("Your phone's")}${reveal('favourite hour')}</h2>
      <div class="num mid ac" data-a>${hourLabel(D.peakHour)}</div>
      <div class="grow"><svg class="fill" data-chart="clock" role="img" aria-label="Activity by hour of day, peaking at ${hourLabel(D.peakHour)}"></svg></div>
      <p class="p" data-a><b>${pct(D.nightShare)}</b> of everything you did happened between 10 PM and 4 AM. ${quiet < 0.005 ? `${hourLabel(D.quietHour)} was the only hour you really let go.` : `${hourLabel(D.quietHour)} was your quietest hour.`}</p>`;
    },
  },
  {
    id: 'year', ch: 'The scroll', theme: 't-yolk', dur: 8,
    needs: (D) => D.monthly.filter((m) => m.all > 0).length >= 3 && !!D.busiestDay,
    html: (D) => `
      <p class="k" data-a>Monthly pulse</p>
      <h2 class="h">${reveal(`${esc(MONTHS_LONG[MONTHS.indexOf(D.peakMonth.m)])} was`)}${reveal('your loudest month.')}</h2>
      <div class="grow"><svg class="fill" data-chart="ridge" role="img" aria-label="Likes, messages, saves and stories by month"></svg></div>
      <div class="ticket" data-a><span>Busiest single day · ${isoDay(D.busiestDay.date)}</span><b>${fmt(D.busiestDay.n)} ${D.busiestDay.n === 1 ? 'action' : 'likes, DMs, saves & stories'}</b></div>`,
  },
  {
    id: 'creators', ch: 'The scroll', theme: 't-paper', dur: 8,
    needs: (D) => D.creators.liked.length >= 3 && D.creators.liked[0].count >= 3,
    html: (D) => {
      const [first, ...rest] = D.creators.liked.slice(0, 6);
      const max = rest[0]?.count || 1;
      const loyal = D.creators.loyal;
      const all = loyal && loyal.months >= D.monthly.length;
      return `
      <p class="k" data-a>02 · Most-liked account</p>
      <h2 class="h wide" data-fit>${stretch(`@${esc(first.handle)}`)}</h2>
      <p class="p" data-a>had your double tap <b>${fmt(first.count)} times</b>, more than any other account.</p>
      <div class="grow"></div>
      <ol class="rank" data-a>${rest.map((r, i) => `<li><span class="n">${i + 2}</span><span class="lbl">@${esc(r.handle)}</span><span class="v">${fmt(r.count)}</span><span class="bar"><b data-grow style="width:${(r.count / max) * 100}%"></b></span></li>`).join('')}</ol>
      <div class="grow"></div>
      <p class="p" data-a>${fmt(D.creators.distinctLiked)} different accounts got at least one like.${loyal && loyal.months >= 3 ? ` The most loyal: <span class="mark">@${esc(loyal.handle)}</span>, liked ${all ? 'every single month' : `in ${loyal.months} separate months`}.` : ''}</p>`;
    },
  },
  {
    id: 'tags', ch: 'The scroll', theme: 't-cobalt', dur: 9, flush: true,
    needs: (D) => D.tags.feed.length >= 3 && savedTags(D).length >= 1,
    html: (D) => {
      const feed = D.tags.feed.slice(0, 7);
      const saved = savedTags(D);
      return `
      <div class="half">
        <p class="k" data-a>What you scrolled past</p>
        <div class="mega" data-fit>${stretch(`#${esc(feed[0].tag)}`)}</div>
        <p class="tagrow" data-a>${feed.slice(1).map((t) => `#${esc(t.tag)}`).join(' ')}</p>
      </div>
      <div class="half t-yolk" data-wipe>
        <p class="k">What you saved for later</p>
        <div class="mega" data-fit>${stretch(`#${esc(saved[0].tag)}`)}</div>
        <p class="tagrow">${saved.slice(1).map((t) => `#${esc(t.tag)}`).join(' ')}</p>
        <p class="p">${fmt(D.totals.saved)} saves, and they tell a different story than the feed.${!D.searchCard && D.searchesClean.length ? ` Your search bar agrees: ${D.searchesClean.slice(0, 3).map((s) => `<span class="mark">${esc(s)}</span>`).join(' ')}` : ''}</p>
      </div>`;
    },
  },
  {
    id: 'searches', ch: 'The scroll', theme: 't-blush', dur: 8,
    needs: (D) => D.searchCard,
    html: (D) => {
      const [q, ...rest] = D.searchesClean.slice(0, 6);
      return `
      <p class="k" data-a>03 · Search history</p>
      <h2 class="h">${reveal('What you asked')}${reveal('the search bar')}</h2>
      <div class="grow"></div>
      <div class="search" data-scene="search" data-a>
        <div class="search-bar">${ICONS.search}<span class="typed" data-text="${esc(q)}">${esc(q)}</span><i class="caret" aria-hidden="true"></i></div>
        <ol class="history">${rest.map((x) => `<li>${ICONS.clock}<span>${esc(x)}</span></li>`).join('')}</ol>
      </div>
      <div class="grow"></div>
      <p class="p" data-a>${(() => { const shown = rest.length + 1, all = D.totals.searches ?? D.searches.length; return all > shown ? `The newest ${shown} of ${fmt(all)} searches this year.` : `Your ${shown} searches this year, newest first.`; })()}</p>`;
    },
  },
  {
    id: 'audience', ch: 'The scroll', theme: 't-mint', dur: 8,
    needs: (D) => D.totals.storyViews >= 50,
    html: (D) => {
      const w = D.windows.storyViews?.days || D.days;
      const partial = w < D.days * 0.8;
      const est = Math.round(((D.totals.storyViews / w) * D.days) / 1000) * 1000;
      const stats = [
        [D.totals.storyLikes, 'stories liked'],
        [D.totals.polls, 'polls answered'],
        [D.totals.comments, `comments${D.emoji.comments[0] ? `, mostly ${esc(D.emoji.comments[0].e)}` : ''}`],
        [D.totals.emojiReactions, 'emoji reactions'],
      ].filter(([n]) => n > 0).slice(0, 3);
      return `
      <p class="k" data-a>04 · Stories watched</p>
      <h2 class="h">${reveal('You watched')}</h2>
      <div class="num">${count(D.totals.storyViews)}</div>
      <p class="p" data-a>${partial ? `stories in just the last ${w} days. Instagram only keeps about a month of this, so your full year was likely nearer <span class="mark">${fmt(est)}</span>.` : `stories this year.`}</p>
      <div class="grow"><canvas class="fill" data-chart="rings"></canvas><span class="note">each ring = ${ringUnit(D.totals.storyViews)} stories</span></div>
      ${stats.length ? `<div class="stats sm" data-a>${stats.map(([n, l]) => `<div class="stat"><strong>${count(n)}</strong><span>${l}</span></div>`).join('')}</div>` : ''}`;
    },
  },

  // ---------------- The inbox ----------------
  {
    id: 'inbox', ch: 'The inbox', theme: 't-tomato', dur: 9,
    needs: (D) => D.totals.dmTotal >= 50 && D.dmDaily.length > 0,
    html: (D) => {
      const n = D.dmDaily.length, active = n - D.silentDays;
      const days = D.silentDays === 0 ? ` Not a single silent day: <span class="mark">${n} out of ${n}</span>.`
        : D.silentDays <= n * 0.1 ? ` Only ${D.silentDays} silent day${D.silentDays === 1 ? '' : 's'} all year.`
          : ` You messaged on <span class="mark">${active} of ${n} days</span>.`;
      const ratio = D.replyRatio >= 1 ? `For every message you sent, ${D.replyRatio.toFixed(1)} came back.` : `You sent ${(1 / Math.max(0.01, D.replyRatio)).toFixed(1)} messages for every one that came back.`;
      return `
      <p class="k" data-a>Inbox volume</p>
      <div class="num">${count(D.totals.dmTotal)}</div>
      <p class="p" data-a>messages across <b>${fmt(D.totals.threads)} chat${D.totals.threads === 1 ? '' : 's'}</b>.${days}</p>
      <div class="grow"><svg class="fill" data-chart="calendar" role="img" aria-label="Messages per day across the year"></svg></div>
      <div class="split" data-a>
        <div class="a" style="flex:${Math.max(1, D.totals.dmSent)}" data-grow><small>You sent</small><strong>${fmt(D.totals.dmSent)}</strong></div>
        <div class="b" style="flex:${Math.max(1, D.totals.dmReceived)}" data-grow><small>You got</small><strong>${fmt(D.totals.dmReceived)}</strong></div>
      </div>
      <p class="p" data-a>${ratio}${D.busiestDmDay ? ` Loudest day: ${isoDay(D.busiestDmDay.date)}, with ${fmt(D.busiestDmDay.n)}.` : ''}</p>`;
    },
  },
  {
    id: 'person', ch: 'The inbox', theme: 't-blush', dur: 9,
    needs: (D) => D.threads.length >= 2 && D.top.total >= 20,
    html: (D) => {
      const rest = D.threads.slice(1, 5);
      const max = rest[0]?.total || 1;
      const len = [...D.top.name.trim()].length;
      return `
      <div class="pc-head">
        <span class="pc-badge" data-a>№ 1 ${D.top.group ? 'group chat' : 'conversation'}</span>
        <div class="pc-hero">
          <div class="pc-id"><span class="pc-av" data-pop>${monogram(D.top.name)}</span><p class="pc-count"><strong>${count(D.top.total)}</strong> messages</p></div>
          <div class="person${len > 26 ? ' xlong' : len > 13 ? ' long' : ''}" data-fit>${stretch(esc(D.top.name.trim()))}</div>
        </div>
        <p class="p pc-share" data-a><span class="mark">${pct(D.topShare)}</span> of your whole inbox lived in this one chat.${D.topIsMostEven ? ' It was also your most even conversation: nobody carried it.' : ''}</p>
        <div class="pc-meter" data-a aria-hidden="true"><b data-grow style="width:${Math.max(2, Math.round(D.topShare * 100))}%"></b></div>
      </div>
      <div class="pc-block pc-who">
        <p class="pc-sub" data-a>Who did the talking</p>
        <div class="split slim" data-a>
          <div class="a" style="flex:${Math.max(1, D.top.sent)}" data-grow><small>You</small><strong>${fmt(D.top.sent)}</strong></div>
          <div class="b" style="flex:${Math.max(1, D.top.received)}" data-grow><small>${D.top.group ? 'Everyone else' : 'Them'}</small><strong>${fmt(D.top.received)}</strong></div>
        </div>
      </div>
      <div class="pc-block">
        <p class="pc-sub" data-a>Also near the top</p>
        <ol class="rank pc-rank" data-a>${rest.map((r, i) => `<li><span class="n">${i + 2}</span><span class="av">${monogram(r.name)}</span><span class="lbl">${esc(r.name)}${r.group ? ' <em>group</em>' : ''}</span><span class="v">${fmt(r.total)}</span><span class="bar"><b data-grow style="width:${(r.total / max) * 100}%"></b></span></li>`).join('')}</ol>
      </div>`;
    },
  },
  {
    id: 'timing', ch: 'The inbox', theme: 't-cobalt', dur: 9,
    needs: (D) => !!D.replyChat,
    html: (D) => {
      const c = D.replyChat, who = esc(c.name.trim().split(/\s+/)[0]);
      const same = took(c.replyMe) === took(c.replyThem);
      const st = D.starts?.all >= 20 ? D.starts : null, sk = D.streak?.days >= 3 ? D.streak : null, fun = D.funniest;
      const every = fun && Math.round(fun.total / fun.laughs);
      const rows = [
        st && [`${pct(st.mine / st.all)}`, `of your conversations were started by you, after ${GAP_H}+ hours of quiet`],
        sk && [count(sk.days), `days in a row talking to <span class="mark wrap">${esc(sk.name)}</span>`],
        fun && [count(fun.laughs), `laughs in <span class="mark wrap">${esc(fun.name)}</span>, your funniest chat: ${every >= 2 ? `one every ${every} messages` : 'nearly one a message'}`],
      ].filter(Boolean);
      return `
      <p class="k" data-a>Reply speed, with ${who}</p>
      <h2 class="h">${reveal(same ? 'You both reply in' : 'You reply in')}${reveal(`<span class="ac">${took(c.replyMe)}</span>.`)}</h2>
      <p class="p" data-a>${same ? 'Perfectly matched.' : `${who} takes <b>${took(c.replyThem)}</b>.`}</p>
      <div class="grow"></div>
      ${rows.length ? `<div class="ledger tm" data-a>${rows.map(([n, l]) => `<div><span class="num mid">${n}</span><span class="lbl">${l}</span></div>`).join('')}</div>` : ''}
      <div class="grow"></div>`;
    },
  },
  {
    id: 'language', ch: 'The inbox', theme: 't-yolk', dur: 9,
    needs: (D) => (D.emoji.dm[0]?.count || 0) >= 10,
    html: (D) => {
      const e = D.emoji.dm[0];
      const words = D.words.slice(0, 5);
      const react = D.emoji.reactions[0];
      return `
      <p class="k" data-a>Top emoji &amp; vocabulary</p>
      <div class="lang-top"><div class="emo" data-pop>${esc(e.e)}</div><div><div class="num mid">${count(e.count)}</div><p class="p">times you sent it.</p></div></div>
      <div class="grow"><canvas class="fill" data-chart="rain"></canvas><span class="note"></span></div>
      ${words.length ? `
      <p class="p" data-a>${react && react.count >= 5 ? `Plus <b>${fmt(react.count)}</b> ${esc(react.e)} reactions. ` : ''}And the word you typed more than any other:</p>
      <h2 class="h wide" data-fit>${stretch(`“${esc(words[0].w)}”`)}</h2>
      <div class="chips" data-a><span class="chip hot">${esc(words[0].w)}<b>${fmt(words[0].count)}</b></span>${words.slice(1).map((w) => `<span class="chip">${esc(w.w)}<b>${fmt(w.count)}</b></span>`).join('')}</div>`
        : `<div class="chips" data-a>${D.emoji.dm.slice(1, 6).map((x) => `<span class="chip">${esc(x.e)}<b>${fmt(x.count)}</b></span>`).join('')}</div>`}`;
    },
  },
  {
    id: 'reels', ch: 'The inbox', theme: 't-forest', dur: 8,
    needs: (D) => D.reelsTraded >= 20,
    html: (D) => `
      <p class="k serif-k" data-a>Forwarded in DMs</p>
      <h2 class="h">${reveal('Your love language')}${reveal('is a reel.')}</h2>
      <div class="num mid">${count(D.reelsTraded)}</div>
      <p class="p" data-a>reels traded in your DMs. <b>${fmt(D.totals.reelsReceived)}</b> came in, <b>${fmt(D.totals.reelsSent)}</b> went out.</p>
      <div class="grow"><svg class="fill" data-chart="reels" role="img" aria-label="Reels received versus sent"></svg></div>
      ${D.reelThread?.reels ? `<p class="p" data-a>The reel factory: <span class="mark wrap">${esc(D.reelThread.name)}</span>, with ${fmt(D.reelThread.reels)} shared.</p>` : ''}`,
  },

  {
    id: 'textage', ch: 'The inbox', theme: 't-night', dur: 11,
    needs: (D) => !!D.textAge && D.textAge.top.length >= 2,
    html: (D) => {
      const A = D.textAge;
      // the generation timeline, by birth year
      const G = [['Boomer', 1946, 1965, 'Boomer'], ['Gen X', 1965, 1981, 'Gen X'], ['Millennial', 1981, 1997, 'Millennial'], ['Gen Z', 1997, 2013, 'Gen Z'], ['Gen Alpha', 2013, 2025, 'Alpha']];
      const lo = 1946, hi = 2025, at = (y) => ((y - lo) / (hi - lo)) * 100;
      const pin = Math.max(4, Math.min(96, at(A.born + 0.5)));
      const side = pin > 72 ? 'end' : pin < 28 ? 'start' : 'mid';   // keep the label on screen
      const circleBorn = A.circleAge == null ? null : 2026 - A.circleAge;
      const gap = A.circleAge == null ? 0 : A.circleAge - A.age;
      const genOn = (g) => g === A.gen || (A.gen === 'Zillennial' && (g === 'Millennial' || g === 'Gen Z'));
      // one receipt, not a report: the single habit that moved the guess most, in the direction of the verdict
      const tell = (A.age < 30 ? A.younger[0] : A.older[0]) || A.top[0];
      return `
      <div class="ta">
        <header class="ta-verdict">
          <p class="k" data-a>Your texting age</p>
          <div class="ta-sent" data-a><small>I text like I’m</small><b>${count(A.age)}</b></div>
          <h2 class="ta-gen" data-a>${esc(A.title)}</h2>
        </header>

        <section class="ta-sec">
          <p class="ta-label" data-a>Where you land</p>
          <div class="ta-line" data-a>
            <div class="ta-band">
              <div class="ta-pin ${side}" style="left:${pin}%">${avatar(D, 'ta-face')}<b class="ta-you">you</b></div>
              ${G.map(([g, a, b, label], i) => { const l = i ? 2 : 0, r = i < G.length - 1 ? 2 : 0;   // a 4px gutter between sections, none at the ends
                return `<span class="g${genOn(g) ? ' on' : ''}" style="left:calc(${at(a)}% + ${l}px);width:calc(${at(b) - at(a)}% - ${l + r}px)">${label}</span>`; }).join('')}
              ${circleBorn == null ? '' : `<i class="ta-ring" style="left:${Math.max(3, Math.min(97, at(circleBorn + 0.5)))}%"></i>`}</div>
            <div class="ta-ticks">${[1946, 1965, 1981, 1997, 2013, 2025].map((y) => `<span style="left:${at(y)}%">${y}</span>`).join('')}</div>
          </div>
          ${circleBorn == null ? '' : `<p class="ta-cmp" data-a><i class="ta-ring" aria-hidden="true"></i><span>The people you text sound ${A.circleAge}${gap === 0 ? ', same as you.' : `. You text <b>${Math.abs(gap)} year${Math.abs(gap) === 1 ? '' : 's'} ${gap > 0 ? 'younger' : 'older'}</b> than them.`}</span></p>`}
        </section>

        <section class="ta-sec">
          <p class="ta-label" data-a>The giveaway</p>
          <div class="ta-msg ${tell.side}" data-a><p>${esc(tell.text)}</p>
            <p class="ta-effect">${tell.years < 0 ? 'Took' : 'Added'} <b>${Math.max(1, Math.round(Math.abs(tell.years)))} year${Math.max(1, Math.round(Math.abs(tell.years))) === 1 ? '' : 's'}</b> ${tell.years < 0 ? 'off' : 'to'} your texting age.</p></div>
        </section>
      </div>`;
    },
  },

  // ---------------- The camera ----------------
  {
    id: 'stories', ch: 'The camera', theme: 't-tomato', dur: 9,
    needs: (D) => D.totals.stories >= 3,
    html: (D) => {
      const max = Math.max(...D.storyMonths);
      const imgs = D.storyMedia.length >= 3 ? [...D.storyMedia, ...D.storyMedia] : null;
      return `
      <p class="k" data-a>Behind the camera</p>
      <div class="num">${count(D.totals.stories)}</div>
      <p class="p" data-a>stories posted. ${esc(D.storyPeak.month)} was your loudest, with ${D.storyPeak.n}.</p>
      ${imgs ? `<div class="strip-wrap" data-a><div class="strip">${imgs.map((s) => `<img src="${esc(s.src)}" alt="Story from ${esc(s.date)}">`).join('')}</div></div>` : '<div class="grow"></div>'}
      <div class="minibars" data-a>${D.storyMonths.map((n, i) => `<div class="${n === max ? 'pk' : ''}" data-rise style="height:${Math.max(4, (n / max) * 100)}%"><span>${MONTHS[i][0]}</span></div>`).join('')}</div>
      <div class="grow"></div>
      ${D.camLogged >= 10 && D.camRatio >= 1.5 ? `<p class="p" data-a>Where your phone logged the camera, it faced the world <span class="mark">${Math.round(D.camRatio)}× more</span> than it faced&nbsp;you.</p>`
        : D.camLogged >= 10 && D.camRatio <= 0.67 ? `<p class="p" data-a>Where your phone logged the camera, it faced <span class="mark">you</span> more often than the&nbsp;world.</p>` : ''}`;
    },
  },
  {
    id: 'posts', ch: 'The camera', theme: 't-night', dur: 7,
    needs: (D) => D.totals.posts >= 1,
    html: (D) => {
      const n = D.totals.posts, few = n <= 12;
      // every post when there are four or fewer, otherwise the newest four (and the copy says so)
      const shown = [...D.posts].slice(-4).reverse();
      const pics = shown.some((p) => p.images.length);
      const words = ['', 'one', 'two', 'three', 'four'];
      return `
      <p class="k serif-k" data-a>On the grid</p>
      <h2 class="h tall">${reveal(few ? `Just ${n} post${n === 1 ? '' : 's'}.` : `${n} posts.`)}</h2>
      <div class="posts grow n${shown.length}${pics ? '' : ' text-only'}" data-a>${shown.map((p) => `<figure class="post">${pics ? `<div class="pic">${p.images.length ? p.images.slice(0, 2).map((s) => `<img src="${esc(s)}" alt="">`).join('') : `<span class="pic-none">${esc(p.date)}</span>`}</div>` : ''}<small>${esc(p.date)}${p.count > 1 ? `, ${p.count} photos` : ''}</small>${p.caption ? `<p>${esc(p.caption)}</p>` : ''}</figure>`).join('')}</div>
      <p class="p" data-a>${n > shown.length ? `Your newest ${words[shown.length]}. ` : ''}${few ? 'You post rarely, and you post on purpose.' : (D.days / n < 1.5 ? `About ${Math.round(n / D.days)} a day.` : `About one every ${Math.round(D.days / n)} days.`)}${D.profile.followers ? ` ${fmt(D.profile.followers)} followers saw ${n === 1 ? 'it' : n === 2 ? 'both' : 'them'}.` : ''}</p>`;
    },
  },
  {
    id: 'faces', ch: 'The camera', theme: 't-mint', dur: 8,
    needs: (D) => D.profile.newFollows + D.profile.newFollowers >= 10,
    html: (D) => {
      const p = D.profile;
      const allNew = p.followers > 0 && p.newFollowers >= p.followers * 0.95;
      const line = p.newFollows > p.newFollowers * 2 ? 'You handed out follows faster than they came back. Generous.'
        : p.newFollowers > p.newFollows * 1.5 ? 'More people found you than you found. Noted.'
          : 'Almost an even trade.';
      return `
      <p class="k" data-a>New faces in ${D.year}</p>
      <div class="ledger" data-a>
        <div><span class="num mid">+${count(p.newFollows)}</span><span class="lbl">accounts you started following</span></div>
        <div class="ac-row"><span class="num mid">+${count(p.newFollowers)}</span><span class="lbl">new followers${!allNew && p.followers ? `, ${fmt(p.followers)} in total` : ''}</span></div>
      </div>
      <div class="grow"><canvas class="fill" data-chart="faces"></canvas><span class="note"></span></div>
      <p class="p" data-a>${line} <span class="soft">Followers count only people who still follow you.</span></p>`;
    },
  },
  {
    // counts and months only: never a name, so nobody is singled out on a shared card
    id: 'unfollows', ch: 'The camera', theme: 't-blush', dur: 8,
    needs: (D) => (D.totals.unfollowed || 0) >= 5 && !!D.unfollowMonths,
    html: (D) => {
      const n = D.totals.unfollowed, um = D.unfollowMonths, max = Math.max(...um), pk = um.indexOf(max);
      const w = D.windows.unfollowed, nf = D.profile.newFollows;
      const since = w && w.days < D.days * 0.8 ? `since ${esc(w.from)}` : `in ${D.year}`;
      return `
      <p class="k" data-a>Your feed got lighter</p>
      <div class="num">${count(n)}</div>
      <p class="p" data-a>accounts you let go ${since}.${nf ? ` You followed <b>${fmt(nf)}</b> new ${nf === 1 ? 'one' : 'ones'}, so ${nf >= n ? 'your feed still grew' : 'you end the year following fewer'}.` : ''}</p>
      <div class="grow"></div>
      <div class="minibars" data-a>${um.map((x, i) => `<div class="${x === max ? 'pk' : ''}" data-rise style="height:${Math.max(4, (x / max) * 100)}%"><span>${MONTHS[i][0]}</span></div>`).join('')}</div>
      <div class="grow"></div>
      <p class="p" data-a>${n >= 10 && max >= n * 0.3 ? `${MONTHS_LONG[pk]} was your big clear-out: ${max} in one month. ` : ''}<span class="soft">Only accounts you unfollowed. Instagram doesn't say who unfollowed you.</span></p>`;
    },
  },
  {
    id: 'music', ch: 'The camera', theme: 't-forest', dur: 8,
    needs: (D) => D.music.length >= 1,
    html: (D) => `
      <p class="k serif-k" data-a>Saved audio</p>
      <h2 class="h">${reveal(D.music.length === 1 ? 'The song' : 'The songs')}${reveal('you saved')}</h2>
      <div class="grow"></div>
      <ol class="tracks" data-a>${D.music.slice(0, 5).map((m, k) => `<li><span class="disc" style="animation-delay:${-k * 0.4}s"></span><div><b>${esc(m.title.replace(/\s*\(From.*\)$/, ''))}</b><span>${esc(m.artist)}</span></div></li>`).join('')}</ol>
      <div class="grow"></div>
      <p class="p" data-a>${(() => { const all = D.totals.musicSaved ?? D.music.length, shown = Math.min(5, D.music.length); return all === 1 ? 'Saved this year.' : all === shown ? `${all} saved this year, newest first.` : `${fmt(all)} saved this year. The newest ${shown}.`; })()}</p>`,
  },

  // ---------------- The mirror ----------------
  {
    id: 'algorithm', ch: 'The mirror', theme: 't-paper', dur: 10,
    needs: (D) => D.adClean.length >= 3,
    html: (D) => {
      const missed = [
        D.top && D.topShare >= 0.05 ? `a chat holding <span class="mark">${pct(D.topShare)}</span> of your messages` : '',
        D.emoji.dm[0]?.count >= 10 ? `<span class="mark">${fmt(D.emoji.dm[0].count)} ${esc(D.emoji.dm[0].e)}</span>` : '',
        D.words[0] ? `a favourite word no ad can target: <span class="mark">${esc(D.words[0].w)}</span>` : '',
      ].filter(Boolean);
      const seen = [D.places.length ? `${D.places.length} place${D.places.length === 1 ? '' : 's'} of interest` : '', D.totals.adsSeen ? `${fmt(D.totals.adsSeen)} ads in your last ${D.windows.adsSeen?.days || D.days} days alone` : ''].filter(Boolean);
      return `
      <p class="k" data-a>The mirror · Ad dossier</p>
      <h2 class="h">${reveal('Instagram’s')}${reveal('file on you')}</h2>
      <div class="dossier grow" data-a>
        <div class="dossier-head"><span>Ad profile</span><span>@${esc(D.profile.username)}</span></div>
        <div class="labels" data-trim>${D.adClean.map((c) => `<span class="label">${esc(c)}</span>`).join('')}</div>
        <div class="stamp-zone"><div class="stamp-big" data-slam>Incomplete</div></div>
        <small>Built from your activity${seen.length ? `, ${andList(seen)}` : ''}.</small>
      </div>
      ${missed.length ? `<p class="p" data-a>What it missed: ${andList(missed)}.</p>` : ''}`;
    },
  },
  {
    id: 'type', ch: 'The mirror', theme: 't-cobalt', dur: 9,
    needs: () => true,
    html: (D) => {
      // the two numbers that back the type up
      const t = D.totals;
      const by = {
        groups: [[t.dmTotal, 'messages'], [D.groups, 'group chats']],
        confidant: [[D.top?.total, `with ${esc((D.top?.name || '').split(' ')[0])}`], [t.dmTotal, 'messages in all']],
        talker: [[t.dmSent, 'messages sent'], [t.dmReceived, 'received']],
        listener: [[t.dmReceived, 'messages received'], [t.dmSent, 'sent']],
        reels: [[t.reelsSent, 'reels sent'], [t.reelsReceived, 'received']],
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
      <p class="k serif-k" data-a>Your ScrollBack archetype</p>
      <div class="type-card" data-a>
        <div class="badge" data-pop aria-hidden="true"></div>
        <p class="type-adj" data-a>${D.archetype.also ? `also: ${esc(D.archetype.also)}` : 'Your type'}</p>
        <h2 class="h">${D.archetype.noun.split(' ').map((w) => stretch(esc(w))).join('')}</h2>
        <p class="p">${esc(D.archetype.line)}</p>
        <div class="traits">${D.traits.map((t, k) => `<span class="trait" data-stick style="--r:${[-6, 4, -2][k]}deg">${esc(t)}</span>`).join('')}</div>
        <div class="stats">${pair.map(([n, l]) => `<div class="stat"><strong>${count(n)}</strong><span>${l}</span></div>`).join('')}</div>
      </div>`;
    },
  },
  {
    id: 'summary', ch: 'The mirror', theme: 't-night', dur: 0,
    needs: () => true,
    html: (D) => {
      const t = D.totals;
      const cells = [
        t.likes && ['Likes given', fmt(t.likes)],
        t.dmTotal && ['Messages', fmt(t.dmTotal)],
        D.textAge && D.textAge.top.length >= 2 && ['Texting age', `${D.textAge.age}<span class="gen">${esc(D.textAge.gen)}</span>`],
        t.stories && ['Stories posted', fmt(t.stories)],
        t.saved && ['Saved posts', fmt(t.saved)],
        D.allEvents >= 100 && ['Peak hour', hourLabel(D.peakHour)],
        D.emoji.dm[0] && ['Top emoji', `${esc(D.emoji.dm[0].e)} ×${fmt(D.emoji.dm[0].count)}`],
        D.creators.liked[0] && ['Top creator', `@${esc(D.creators.liked[0].handle)}`],
        D.words[0] && ['Top word', esc(D.words[0].w)],
        t.posts && ['Grid posts', fmt(t.posts)],
        t.comments && ['Comments', fmt(t.comments)],
        D.profile.followers && ['Followers', fmt(D.profile.followers)],
      ].filter(Boolean);
      const grid = cells.slice(0, Math.min(10, cells.length - (cells.length % 2)));   // 10 on tall screens; CSS drops the last row on short ones
      return `
      <div class="poster" id="poster" data-a>
        <div class="pt">
          <div class="pt-l">
            <span class="pt-ed">${D.year} EDITION · ${D.dmDaily.length && D.silentDays === 0 ? 'ZERO SILENT DAYS' : D.days >= 360 ? 'FULL YEAR' : `${D.days} DAYS`}</span>
            <h2 class="h">${esc(BRAND.name)} <em>’${D.year % 100}</em></h2>
          </div>
          ${avatar(D)}
        </div>
        <div class="pt-hero">
          <div class="pt-type">
            <small class="lbl">${D.archetype.also ? `Also: ${esc(D.archetype.also)}` : 'Year-end Archetype'}</small>
            <div class="h type-name">${esc(D.archetype.name)}</div>
          </div>
          <span class="pt-user">@${esc(D.profile.username)}</span>
        </div>
        <div class="grid">${grid.map(([k, v]) => `<div><small>${k}</small><b data-fit>${v}</b></div>`).join('')}</div>
        <div class="foot">
          <span class="sig"><svg class="sb-mark" viewBox="0 0 200 200" aria-hidden="true" focusable="false"><rect x="20" y="20" width="160" height="160" rx="34" fill="#101010"/><path d="M96 66L58 100l38 34V66zm42 0l-38 34 38 34V66z" fill="#B9A3FF"/><circle cx="148" cy="52" r="10" fill="#D9FA72"/></svg>${esc(watermarkLabel())}</span>
          <span class="foot-tag">${esc(BRAND.tagline)}</span>
        </div>
        <div class="ribbon" aria-hidden="true"><i style="background:var(--sb-midnight)"></i><i style="background:var(--sb-lavender)"></i><i style="background:var(--sb-lime)"></i><i style="background:var(--sb-coral)"></i></div>
      </div>
      <label class="share-opt" data-a><input type="checkbox" id="includePersonal" /><span>Include personal info in saved exports <small>(Safe to Share is on by default)</small></span></label>
      <div class="actions" data-a><button class="btn" id="save">Save image</button><button class="btn" id="video">Save video</button><button class="btn ghost again" id="again" aria-label="Watch again"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1"/><path d="M3.5 4v4.6h4.6"/></svg></button></div>`;
    },
  },
];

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
// one dot per like, until there are too many to see
export const dotUnit = (n) => [1, 2, 5, 10, 20, 50, 100].find((u) => n / u <= 9000) || Math.ceil(n / 9000);
export const ringUnit = (n) => [5, 10, 25, 50, 100, 250].find((u) => n / u <= 400) || Math.ceil(n / 400);

export const storyFor = (D) => slides.filter((s) => { try { return s.needs(D); } catch { return false; } });
