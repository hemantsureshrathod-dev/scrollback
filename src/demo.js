// A made-up year for the demo button: same shape as summarize() returns.
// The person, names and handles are fictional; the photos are free stock photos (public/demo/CREDITS.md).

import { createStyle } from './ingest/textstyle.js';

// how the demo person (and their friends) type, fed through the real tally so the texting-age card works
function demoStyle(lines, n, seed) {
  const r = rng(seed), st = createStyle();
  let t = 0, prevMine = false;
  for (let k = 0; k < n; k++) { const gap = r() < 0.5 ? 15000 : 3600000; t += gap; st.add(lines[Math.floor(r() * lines.length)], t, prevMine, t - gap); prevMine = gap < 60000; }
  return st.result();
}

const rng = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function demoYear(mode = 'full') {
  const isContentOnly = mode === 'content-only';
  const r = rng(42);
  const year = new Date().getFullYear() - (new Date().getMonth() < 1 ? 1 : 0);
  const days = 365;
  const hourShape = [5, 3, 1.4, 0.6, 0.15, 0.2, 0.8, 2.2, 3, 3.2, 3.4, 3.6, 4.4, 4, 3.6, 3.8, 4.2, 4.8, 5.4, 6.2, 6.8, 7.4, 8.2, 7];
  const hourly = hourShape.map((v, h) => {
    const likes = Math.round(v * 130);
    const dms = isContentOnly ? 0 : Math.round(v * 210);
    const baseOther = Math.max(0, Math.round(v * 420 + r() * 120) - Math.round(v * 210) - likes);
    return { h, all: isContentOnly ? likes + baseOther : likes + dms + baseOther, dms, likes };
  });
  const monthShape = [1.1, 0.9, 1, 1.05, 1.2, 1.45, 1.7, 1.55, 1.1, 1, 0.95, 1.3];
  // everything below is derived, so the totals always agree with their breakdowns
  const dmDaily = isContentOnly
    ? new Array(days).fill(0)
    : Array.from({ length: days }, (_, k) => Math.max(0, Math.round((12 + 18 * monthShape[Math.floor(k / 30.5)]) * (0.4 + r() * 1.3) - (r() < 0.04 ? 40 : 0))));
  const monthOf = (k) => new Date(Date.UTC(year, 0, 1 + k)).getUTCMonth();
  const storyMonths = [9, 6, 8, 10, 14, 18, 24, 19, 11, 9, 8, 18];
  const monthly = monthShape.map((v, k) => {
    const likes = Math.round(v * 610), dms = dmDaily.reduce((a, n, d) => a + (monthOf(d) === k ? n : 0), 0), saved = Math.round(v * 52);
    return { m: MONTHS[k], likes, dms, stories: storyMonths[k], saved, all: likes + dms + storyMonths[k] + saved };
  });
  const sum = (xs) => xs.reduce((a, b) => a + b, 0);
  const likes = sum(monthly.map((m) => m.likes)), dmTotal = sum(dmDaily);
  const sent = isContentOnly ? 0 : Math.round(dmTotal * 0.42), got = dmTotal - sent;
  const peakDay = dmDaily.indexOf(Math.max(...dmDaily));
  const iso = (k) => new Date(Date.UTC(year, 0, 1 + k)).toISOString().slice(0, 10);
  return {
    demo: true,
    analysisMode: isContentOnly ? 'content-only' : 'full',
    year, tz: 'UTC', days, partialLast: false,
    profile: { username: 'lena.marlow', name: 'Lena Marlow', bio: '', avatar: '/demo/avatar.jpg', followers: 612, following: 804, closeFriends: 14, newFollows: 96, newFollowers: 71 },
    totals: {
      likes, reelsLiked: Math.round(likes * 0.73), postsLiked: likes - Math.round(likes * 0.73), watched: 1890, saved: sum(monthly.map((m) => m.saved)), storyViews: 4120,
      storyLikes: 310, emojiReactions: 48, polls: 21, quizzes: 3, comments: 186, likedComments: 240,
      postsSeen: 1200, adsSeen: 760, linksOpened: 44, stories: sum(storyMonths), posts: 9, musicSaved: 3, searches: 5,
      dmSent: sent, dmReceived: got, dmTotal, reelsSent: isContentOnly ? 0 : Math.round(sent * 0.2), reelsReceived: isContentOnly ? 0 : 2360, threads: isContentOnly ? 0 : 64, unfollowed: 31,
      voiceNotes: isContentOnly ? 0 : 120, photosSent: isContentOnly ? 0 : 210, laughs: isContentOnly ? 0 : 1900, lateNightSent: isContentOnly ? 0 : Math.round(sent * 0.16), activeDays: isContentOnly ? 312 : dmDaily.filter(Boolean).length,
    },
    monthly, hourly,
    weekday: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d, k) => ({ d, n: 2000 + k * 140 })),
    windows: { storyViews: { from: 'Dec 01', days: 30 }, adsSeen: { from: 'Dec 18', days: 12 } },
    peakHour: 22, quietHour: 4, nightShare: [22, 23, 0, 1, 2, 3].reduce((a, h) => a + hourly[h].all, 0) / hourly.reduce((a, b) => a + b.all, 0), allEvents: hourly.reduce((a, b) => a + b.all, 0),
    busiestDay: { date: iso(peakDay), n: (isContentOnly ? 84 : dmDaily[peakDay] + 40) }, busiestDmDay: isContentOnly ? null : { date: iso(peakDay), n: dmDaily[peakDay] },
    dmDaily,
    creators: {
      liked: [['latenight.recipes', 84], ['the.daily.sketch', 61], ['softfocus.club', 55], ['tiny.flat.plants', 47], ['citywalks.archive', 39], ['monday.memes.co', 31]].map(([handle, count]) => ({ handle, count })),
      watched: [], saved: [], stories: [], storyLiked: [],
      loyal: { handle: 'the.daily.sketch', months: 12, likes: 61 }, distinctLiked: 2210,
    },
    tags: {
      feed: ['fyp', 'reels', 'cooking', 'travel', 'design', 'memes', 'running'].map((tag, k) => ({ tag, count: 300 - k * 30 })),
      saved: ['recipes', 'typography', 'lisbon', 'workout', 'houseplants'].map((tag, k) => ({ tag, count: 40 - k * 5 })),
    },
    threads: isContentOnly ? [] : [
      { name: 'Maya', total: 3120, sent: 1490, received: 1630, reels: 410, group: false, months: 12, replyMe: 4 * 6e4, replyThem: 11 * 6e4, nReplyMe: 1180, nReplyThem: 1240 },
      { name: 'the flat ✨', total: 2240, sent: 610, received: 1630, reels: 520, group: true, months: 12 },
      { name: 'Jonah', total: 1310, sent: 640, received: 670, reels: 180, group: false, months: 11 },
      { name: 'running club', total: 880, sent: 190, received: 690, reels: 40, group: true, months: 9 },
      { name: 'Ines', total: 640, sent: 300, received: 340, reels: 75, group: false, months: 10 },
      { name: 'Sam', total: 420, sent: 210, received: 210, reels: 60, group: false, months: 7 },
    ],
    groups: isContentOnly ? 0 : 7,
    starts: isContentOnly ? null : { mine: 1140, all: 2010 },
    streak: isContentOnly ? null : { name: 'Maya', days: 41, group: false, startDate: `${year}-05-12`, endDate: `${year}-06-21`, sent: 318, received: 344 },
    funniest: isContentOnly ? null : { name: 'the flat ✨', laughs: 610, total: 2240, group: true },
    midnightPerson: isContentOnly ? null : { name: 'Jonah', count: 164, sent: 78, received: 86, total: 1310, months: 8 },
    reelPartner: isContentOnly ? null : { name: 'the flat ✨', group: true, total: 520, sent: 210, received: 310 },
    wentQuiet: isContentOnly ? null : { name: 'Sam', earlier: 390, later: 0, quietDays: 142, lastDate: `${year}-08-10`, total: 420 },
    unexpected: isContentOnly ? null : { name: 'Noor', earlier: 6, later: 248, total: 254, startMonth: 6 },
    comeback: isContentOnly ? null : { name: 'Dev', gapDays: 74, returnedDate: `${year}-09-18`, returnedMonth: 8, before: 86, after: 112 },
    emoji: {
      dm: isContentOnly ? [] : [['😂', 2031], ['😭', 1210], ['❤️', 806], ['🙏', 340], ['🔥', 210]].map(([e, count]) => ({ e, count })),
      comments: [{ e: '🔥', count: 40 }], reactions: isContentOnly ? [] : [{ e: '😂', count: 880 }], stories: [], emojiOnlyComments: 60,
    },
    emojiEvolution: isContentOnly ? [] : [
      { q: 'Q1', emoji: '😭', count: 412, msgs: 1190 },
      { q: 'Q2', emoji: '😂', count: 694, msgs: 1480 },
      { q: 'Q3', emoji: '❤️', count: 520, msgs: 1310 },
      { q: 'Q4', emoji: '😂', count: 815, msgs: 1620 },
    ],
    style: isContentOnly ? { me: null, circle: null } : {
      me: demoStyle(['literally dying 😭😭', 'omg wait', 'no bc why is this so me 😂', 'coming tonight?', 'honestly same', 'lmao', 'ok but tomorrow tho', 'Haha yes', 'ngl kinda mid', 'stopppp 😭', 'see you at 8', 'this is so us 😂😂', 'fr', 'im so tired', 'Yesss 🙌'], 2400, 7),
      circle: demoStyle(['haha yes', 'lol ok', 'coming!', 'omg 😂', 'see u there', 'sounds good', 'hahaha', 'where are u', 'lol', 'nice 😂', 'tomorrow?', 'im dead 😭', 'literally same'], 3000, 9),
    },
    words: isContentOnly ? [] : [['literally', 312], ['tonight', 240], ['honestly', 198], ['coming', 170], ['tomorrow', 151]].map(([w, count]) => ({ w, count })),
    vocabEvolution: isContentOnly ? [] : [
      { q: 'Q1', top: [{ w: 'coffee', count: 64 }, { w: 'cold', count: 41 }, { w: 'later', count: 38 }], msgs: 1190 },
      { q: 'Q2', top: [{ w: 'literally', count: 112 }, { w: 'tonight', count: 88 }, { w: 'balcony', count: 42 }], msgs: 1480 },
      { q: 'Q3', top: [{ w: 'lisbon', count: 94 }, { w: 'honestly', count: 79 }, { w: 'tomorrow', count: 61 }], msgs: 1310 },
      { q: 'Q4', top: [{ w: 'literally', count: 118 }, { w: 'coming', count: 96 }, { w: 'pasta', count: 71 }], msgs: 1620 },
    ],
    firstMessage: isContentOnly ? null : { month: 0, day: 1, time: '00:04', weekday: 'Wednesday', text: 'HAPPY NEW YEAR 🎆' },
    camera: { back: 96, front: 41 },
    storyMonths,
    unfollowMonths: [1, 1, 10, 3, 2, 1, 2, 3, 2, 2, 1, 3],
    searches: ['pasta al limone', 'lisbon in october', 'how to repot a monstera', 'running shoes flat feet', 'kerning'],
    music: [['Late Bloom', 'The Paper Lanterns'], ['Afterglow Drive', 'Mira Vale'], ['Sundays', 'Northbound Choir']].map(([title, artist]) => ({ title, artist })),
    adCategories: ['Frequent travellers', 'Home cooks', 'Running', 'Interior design', 'Coffee', 'Early technology adopters', 'Online shoppers', 'Podcasts'],
    places: ['Lisbon', 'Porto'],
    linkDomains: [],
    storyMedia: [['story1', 'Jan 12'], ['story10', 'Feb 03'], ['story3', 'Apr 19'], ['story2', 'May 30'], ['story7', 'Jun 14'], ['story5', 'Jul 06'], ['story8', 'Jul 22'], ['story6', 'Aug 15'], ['story9', 'Sep 07'], ['story4', 'Oct 26']]
      .map(([f, date]) => ({ uri: f, src: `/demo/${f}.jpg`, date })),
    // oldest first, like the extractor returns them
    posts: [
      ['Jan 19', 'new year, same coffee order', 1, ['story10']],
      ['Feb 22', 'first real run since november', 2, ['story3']],
      ['Mar 30', 'spring, apparently', 1, ['story2']],
      ['Apr 27', 'the flat, minus the flat', 3, ['story5']],
      ['May 18', 'found my new reading spot', 2, ['post4']],
      ['Jun 21', 'summer, mostly on a balcony', 6, ['post1', 'story1']],
      ['Aug 30', 'canal days', 3, ['post5']],
      ['Oct 02', 'lisbon, again', 4, ['post2', 'story6']],
      ['Nov 16', 'pasta al limone, attempt #4', 1, ['post3']],
    ].map(([date, caption, count, imgs]) => ({ date, caption, count, images: imgs.map((f) => `/demo/${f}.jpg`) })),
  };
}
