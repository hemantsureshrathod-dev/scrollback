// Reads an Instagram data export (JSON format) and summarises one year of it.
// Runs entirely in the browser (and in Node for tests). Nothing is sent anywhere.
//
//   const raw = await load(source, onProgress)   parse the files once
//   years(raw, tz)                               which years have activity
//   summarize(raw, { year, tz })                 the numbers the story is built from
//   await attachMedia(raw, data)                 object URLs for photos (browser only)
//
// Exports differ by age, account and language. So files are found by name wherever they sit,
// every reader tolerates the older and newer shapes it knows, and anything missing becomes
// "not available" instead of an error. The story only shows cards whose data is there.

import { fix, emojiIn, emojiKey, wordsIn, TAG_RE, SYSTEM_LINE, LAUGH_RE } from './text.js';
import { createStyle } from './textstyle.js';

export class ExportError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

// Threads (the app) ships files with the same names; requests, broadcast channels and old insights are not "your" activity
const NOT_HERE = /(^|\/)(threads|message_requests|broadcast|past_instagram_insights)\//;
const F = (...names) => names.map((n) => new RegExp(`(^|/)${n}$`));
const FILES = {
  profile: F('personal_information/personal_information\\.json', 'personal_information\\.json'),
  followers: F('followers_\\d+\\.json', 'followers\\.json'),
  following: F('following\\.json'),
  unfollowed: F('recently_unfollowed_(profiles|accounts)\\.json'), // accounts *you* unfollowed; Instagram never says who unfollowed you
  closeFriends: F('close_friends\\.json'),
  liked: F('liked_posts\\.json'),
  likedComments: F('liked_comments\\.json'),
  saved: F('saved_posts\\.json'),
  savedMusic: F('saved_music\\.json'),
  watched: F('videos_watched\\.json'),
  postsViewed: F('posts_viewed\\.json'),
  adsViewed: F('ads_viewed\\.json'),
  storyViews: F('stories_viewed\\.json'),
  storyLikes: F('story_likes\\.json'),
  emojiReacts: F('emoji_story_reactions\\.json'),
  polls: F('polls\\.json'),
  quizzes: F('quizzes\\.json'),
  comments: F('(post_comments(_\\d+)?|reels_comments|comments)\\.json'),
  stories: F('media/stories\\.json', 'stories\\.json'),
  posts: F('media/posts(_\\d+)?\\.json', 'posts_\\d+\\.json'),
  searches: F('word_or_phrase_searches\\.json', 'keyword_searches\\.json'),
  adCategories: F('other_categories_used_to_reach_you\\.json', 'ads_interests\\.json'),
  places: F('locations_of_interest\\.json'),
  links: F('link_history\\.json'),
};
export const ANALYSIS_MODES = {
  CONTENT_ONLY: 'content-only',
  FULL: 'full',
};

export function resolveAnalysisMode(mode) {
  return mode === ANALYSIS_MODES.FULL ? ANALYSIS_MODES.FULL : ANALYSIS_MODES.CONTENT_ONLY;
}

const MESSAGE_PATH_RE = /(^|\/)(messages|inbox|direct|chat|chats|dm|dms|e2ee|e2ee_cutover|message_requests|archived_threads|filtered_threads|secret_conversations|threads_and_replies|chat_history)\/|(?:^|\/)(.*message.*|autofill_information|secret_conversations)\.json$/i;
const MESSAGE_MEDIA_RE = /(^|\/)(messages|inbox|direct|e2ee_cutover)\/.*\.(jpe?g|png|webp|gif|mp4|mov|aac|m4a|mp3|ogg|opus|wav)$/i;
export const isMessagePath = (p) => {
  const norm = String(p || '').replace(/\\/g, '/').replace(/\/+/g, '/');
  return MESSAGE_PATH_RE.test(norm) || MESSAGE_MEDIA_RE.test(norm);
};

const MESSAGE_FILE = /(^|\/)inbox\/[^/]+\/message_\d+\.json$/;

// short-retention logs: Instagram keeps only a few weeks of these
const SHORT = ['watched', 'storyViews', 'postsViewed', 'adsViewed'];

// ---------- shape helpers ----------
const asList = (j) => {
  if (Array.isArray(j)) return j;
  if (j && typeof j === 'object') {
    if ('timestamp' in j || 'string_map_data' in j) return [j]; // a file holding one record
    const arr = Object.values(j).find(Array.isArray);
    if (arr) return arr;
  }
  return [];
};
// names can carry invisible text-direction marks; they break matching and layout
const clean = (s) => fix(s || '').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim();
const ms = (t) => (t > 1e11 ? t : t * 1000);
function tsOf(x) {
  if (!x || typeof x !== 'object') return 0;
  for (const k of ['timestamp', 'creation_timestamp', 'timestamp_ms']) if (typeof x[k] === 'number' && x[k] > 0) return ms(x[k]);
  const sl = x.string_list_data?.[0]?.timestamp;
  if (sl) return ms(sl);
  if (x.string_map_data) for (const v of Object.values(x.string_map_data)) if (v?.timestamp) return ms(v.timestamp);
  const m = x.media?.[0]?.creation_timestamp;
  return m ? ms(m) : 0;
}
const lv = (x, label) => {
  for (const it of x?.label_values || []) if (it.label === label) return fix(it.value ?? '');
  return '';
};
const smd = (x, key) => fix(x?.string_map_data?.[key]?.value ?? '');
function hrefOf(x) {
  const u = lv(x, 'URL') || x?.string_list_data?.[0]?.href || x?.href;
  if (u) return u;
  for (const v of Object.values(x?.string_map_data || {})) if (v?.href) return v.href;
  return '';
}
const USER_RE = /^[A-Za-z0-9._]{1,30}$/;
const RESERVED = new Set(['p', 'reel', 'reels', 'stories', 'tv', 'explore', 'accounts', 'direct', 'music', 'audio']);
function owner(x) {
  for (const it of x?.label_values || []) {
    if (it.title !== 'Owner') continue;
    for (const d of it.dict || []) for (const y of d.dict || []) if (y.label === 'Username' && y.value) return fix(y.value);
  }
  if (typeof x?.title === 'string' && USER_RE.test(x.title)) return x.title;
  const m = /instagram\.com\/(?:_u\/|stories\/)?([A-Za-z0-9._]{1,30})(?:[/?#]|$)/.exec(hrefOf(x));
  return m && !RESERVED.has(m[1].toLowerCase()) ? m[1] : null;
}
function tagsOf(x) {
  const out = new Set();
  for (const it of x?.label_values || []) {
    if (it.title !== 'Hashtags') continue;
    for (const d of it.dict || []) for (const y of d?.dict || [d]) { const v = fix(y?.value || ''); if (v) out.add(v.replace(/^#/, '').toLowerCase()); }
  }
  const cap = lv(x, 'Caption') || fix(x?.title || '');
  for (const m of cap.matchAll(TAG_RE)) out.add(m[1].toLowerCase());
  return out;
}
const vecValues = (j) => {
  if (!j) return [];
  if (j.label_values) return j.label_values.flatMap((x) => (x.vec || []).map((v) => fix(v.value))).filter(Boolean);
  return asList(j).map((x) => fix(Object.values(x?.string_map_data || {})[0]?.value || x?.value || '')).filter(Boolean);
};

// ---------- counters ----------
class Counter extends Map {
  add(k, n = 1) { this.set(k, (this.get(k) || 0) + n); }
  pruneBelow(limit = 8000) {
    if (this.size <= limit) return;
    for (const [k, v] of this) if (v <= 1) this.delete(k);
  }
  top(n, key = 'handle') { return [...this].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => ({ [key]: k, count: v })); }
}

// local clock in a time zone, without a date library: one Intl lookup per 15 minutes of history
function makeClock(tz) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
  const cache = new Map();
  return (t) => {
    const b = Math.floor(t / 9e5);
    let off = cache.get(b);
    if (off === undefined) {
      const p = {};
      for (const x of f.formatToParts(new Date(b * 9e5))) p[x.type] = x.value;
      off = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute) - b * 9e5;
      cache.set(b, off);
    }
    const d = new Date(t + off);
    return { y: d.getUTCFullYear(), mo: d.getUTCMonth(), d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), wd: (d.getUTCDay() + 6) % 7 };
  };
}
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (c) => `${c.y}-${pad(c.mo + 1)}-${pad(c.d)}`;
const dayIndex = (y, mo, d) => Math.round((Date.UTC(y, mo, d) - Date.UTC(y, 0, 1)) / 864e5);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WEEKDAY_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const tick = () => new Promise((r) => setTimeout(r, 0));

// ---------- 1. read the files ----------
export async function load(src, progress = () => {}, { analysisMode = ANALYSIS_MODES.CONTENT_ONLY, signal } = {}) {
  const abortCheck = () => { if (signal?.aborted) throw new DOMException('Aborted', 'AbortError'); };
  abortCheck();
  const mode = resolveAnalysisMode(analysisMode);
  const allowMessages = mode === ANALYSIS_MODES.FULL;
  const json = src.paths.filter((p) => p.endsWith('.json'));
  if (!json.length) {
    if (src.paths.some((p) => p.endsWith('.html'))) throw new ExportError('html', 'This export is in HTML format.');
    throw new ExportError('empty', 'No Instagram data found in this file.');
  }
  const skippedMessagePaths = json.filter((p) => isMessagePath(p));
  const nonMessageKnown = Object.values(FILES).some((pats) => src.find(pats, NOT_HERE).some((p) => !isMessagePath(p)));
  const messageKnown = skippedMessagePaths.length > 0 || json.some((p) => MESSAGE_FILE.test(p));
  if (!nonMessageKnown && !messageKnown) throw new ExportError('unknown', "This doesn't look like an Instagram export.");

  const raw = {
    names: src.names,
    root: src.root,
    src,
    analysisMode: mode,
    skippedMessages: allowMessages ? 0 : skippedMessagePaths.length,
    threads: [],
    me: '',
  };
  const keys = Object.keys(FILES);
  let k = 0;
  for (const key of keys) {
    abortCheck();
    progress({ step: 'files', done: k++, total: keys.length });
    // Conservative boundary: non-message lookups exclude message paths in Content Only mode.
    const paths = src.find(FILES[key], NOT_HERE).filter((p) => allowMessages || !isMessagePath(p));
    if (key === 'profile' || key === 'adCategories' || key === 'places') {
      raw[key] = paths.length ? await src.json(paths[0]) : null;
    } else {
      const items = [];
      // a loop, not push(...list): spreading a 300k-record file overflows the call stack
      for (const p of paths) {
        abortCheck();
        for (const x of asList(await src.json(p))) items.push(x);
      }
      raw[key] = items;
    }
    await tick();
  }

  // Messages are only read, parsed, or decoded after explicit Full Experience opt-in.
  if (allowMessages) {
    const byThread = new Map();
    for (const p of json) if (MESSAGE_FILE.test(p) && !NOT_HERE.test(p)) {
      const dir = p.slice(0, p.lastIndexOf('/'));
      if (!byThread.has(dir)) byThread.set(dir, []);
      byThread.get(dir).push(p);
    }
    let t = 0;
    for (const files of byThread.values()) {
      abortCheck();
      if (t % 8 === 0) { progress({ step: 'messages', done: t, total: byThread.size }); await tick(); }
      t++;
      const th = { title: '', participants: [], messages: [] };
      for (const p of files.sort()) {
        abortCheck();
        const d = await src.json(p);
        if (!d) continue;
        th.title = clean(d.title) || th.title;
        if (d.participants?.length) th.participants = d.participants.map((x) => clean(x.name));
        for (const m of d.messages || []) {
          const link = m.share?.link || '';
          const reacts = m.reactions?.length ? m.reactions.map((x) => [fix(x.actor || ''), fix(x.reaction || '')]) : undefined;
          th.messages.push({
            t: ms(m.timestamp_ms || m.timestamp || 0),
            s: clean(m.sender_name),
            c: fix(m.content || ''),
            reel: link.includes('/reel'),
            audio: !!m.audio_files?.length,
            photo: !!m.photos?.length,
            att: !!(m.photos || m.videos || m.audio_files || m.sticker || m.gifs || m.share),
            r: reacts,
          });
        }
      }
      if (th.messages.length) raw.threads.push(th);
    }
    progress({ step: 'messages', done: byThread.size, total: byThread.size });
  }

  // who "you" are in chats: the profile name if it shows up, otherwise whoever is in the most chats
  const pu = raw.profile?.profile_user?.[0];
  raw.username = fix(pu?.string_map_data?.Username?.value || '') || (/instagram-([^/]+?)-\d{4}-\d{2}-\d{2}/.exec(src.root || src.names[0] || '')?.[1] ?? '');
  raw.fullName = clean(pu?.string_map_data?.Name?.value);
  raw.bio = fix(pu?.string_map_data?.Bio?.value || '');
  raw.avatarUri = pu?.media_map_data?.['Profile Photo']?.uri || null;
  if (allowMessages) {
    const seen = new Counter();
    for (const th of raw.threads) for (const n of new Set(th.participants)) seen.add(n);
    const most = seen.top(1)[0];
    raw.me = raw.fullName && (seen.get(raw.fullName) || 0) >= (most?.count || 0) * 0.5 ? raw.fullName : most?.handle || raw.fullName;
  }

  // when the export was made: from the folder or file name, else the newest thing in it
  const named = /(\d{4})-(\d{2})-(\d{2})/.exec(`${src.root} ${src.names.join(' ')}`);
  raw.exportedAt = named ? Date.UTC(+named[1], +named[2] - 1, +named[3], 12) : latest(raw) + 864e5;
  return raw;
}

function latest(raw) {
  let max = 0;
  for (const key of ['liked', 'saved', 'stories', 'comments', 'storyViews']) for (const x of raw[key] || []) { const t = tsOf(x); if (t > max) max = t; }
  for (const th of raw.threads) for (const m of th.messages) if (m.t > max) max = m.t;
  return max || Date.now();
}

// ---------- 2. which years have activity ----------
export function years(raw, tz) {
  const clock = makeClock(tz);
  const c = new Counter();
  for (const key of ['liked', 'saved', 'stories', 'comments']) for (const x of raw[key] || []) { const t = tsOf(x); if (t) c.add(clock(t).y); }
  for (const th of raw.threads) for (const m of th.messages) if (m.t) c.add(clock(m.t).y);
  return [...c].sort((a, b) => b[0] - a[0]).map(([year, n]) => ({ year, n }));
}

// the year to show first: the latest one, unless the export was made in its first weeks
export function defaultYear(raw, tz) {
  const ys = years(raw, tz).filter((y) => y.n >= 20);
  if (!ys.length) return makeClock(tz)(raw.exportedAt).y;
  const ex = makeClock(tz)(raw.exportedAt);
  const [a, b] = ys;
  if (a.year === ex.y && dayIndex(ex.y, ex.mo, ex.d) < 45 && b?.year === a.year - 1) return b.year;
  return a.year;
}

// ---------- 3. summarise one year ----------
export function summarize(raw, { year, tz, analysisMode } = {}) {
  const mode = resolveAnalysisMode(analysisMode || raw.analysisMode);
  const allowMessages = mode === ANALYSIS_MODES.FULL;
  const clock = makeClock(tz);
  const inYear = (t) => t > 0 && clock(t).y === year;
  const ex = clock(raw.exportedAt);
  const current = ex.y === year;

  const hourly = Array.from({ length: 24 }, () => new Counter());
  const weekday = new Array(7).fill(0);
  const daily = new Counter();
  const monthly = Array.from({ length: 12 }, () => new Counter());
  const stamp = (t, kind) => {
    const c = clock(t);
    hourly[c.h].add(kind); weekday[c.wd]++; daily.add(dayKey(c)); monthly[c.mo].add(kind);
  };
  const windows = {};
  const activity = (key, kind, fullYear = true) => {
    const items = (raw[key] || []).filter((x) => inYear(tsOf(x)));
    if (fullYear) for (const x of items) stamp(tsOf(x), kind);
    else if (items.length) {
      const ts = items.map(tsOf);
      let first = Infinity, last = -Infinity;
      for (const v of ts) { if (v < first) first = v; if (v > last) last = v; }
      const c = clock(first);
      windows[kind] = { from: `${MONTHS[c.mo]} ${pad(c.d)}`, days: Math.max(1, Math.round((last - first) / 864e5)) };
    }
    return items;
  };

  // profile & connections
  const followers = raw.followers || [];
  const following = raw.following || [];

  // likes, watches, saves
  const liked = activity('liked', 'likes');
  const watched = activity('watched', 'watched', false);
  const saved = activity('saved', 'saved');
  const storyViews = activity('storyViews', 'storyViews', false);
  const storyLikes = activity('storyLikes', 'storyLikes');
  const emojiReacts = (raw.emojiReacts || []).filter((x) => inYear(tsOf(x)));
  const polls = (raw.polls || []).filter((x) => inYear(tsOf(x)));
  const quizzes = (raw.quizzes || []).filter((x) => inYear(tsOf(x)));
  const likedComments = (raw.likedComments || []).filter((x) => inYear(tsOf(x)));
  const postsViewed = activity('postsViewed', 'postsSeen', false);
  const adsViewed = activity('adsViewed', 'adsSeen', false);
  const unfollowed = activity('unfollowed', 'unfollowed', false); // a window, not stamped: unfollows aren't time on the app
  const unfollowMonths = new Array(12).fill(0);
  for (const x of unfollowed) unfollowMonths[clock(tsOf(x)).mo]++;

  const reelsLiked = liked.filter((x) => hrefOf(x).includes('/reel/')).length;
  const by = (items) => { const c = new Counter(); for (const x of items) { const o = owner(x); if (o) c.add(o); } return c; };
  const likedBy = by(liked), watchedBy = by(watched), savedBy = by(saved), storiesBy = by(storyViews), storyLikedBy = by(storyLikes);
  const tagFeed = new Counter(), tagSaved = new Counter();
  for (const x of liked) for (const t of tagsOf(x)) tagFeed.add(t);
  for (const x of saved) for (const t of tagsOf(x)) tagSaved.add(t);
  const reactEmoji = new Counter();
  for (const x of emojiReacts) { const e = lv(x, 'Emoji'); if (e) reactEmoji.add(e); }

  // the creator liked in the most separate months
  const monthsPer = new Map();
  for (const x of liked) { const o = owner(x); if (!o) continue; if (!monthsPer.has(o)) monthsPer.set(o, new Set()); monthsPer.get(o).add(clock(tsOf(x)).mo); }
  const loyal = [...monthsPer].sort((a, b) => b[1].size - a[1].size || likedBy.get(b[0]) - likedBy.get(a[0]))[0];

  // comments you wrote
  const comments = (raw.comments || []).filter((x) => inYear(tsOf(x))).map((x) => smd(x, 'Comment') || lv(x, 'Comment')).filter((c) => c !== undefined);
  const commentEmoji = new Counter();
  let emojiOnlyComments = 0;
  for (const c of comments) {
    const es = emojiIn(c);
    for (const e of es) commentEmoji.add(emojiKey(e));
    if (c.trim() && es.length && !c.replace(/\p{Extended_Pictographic}|️|‍|[\u{1F3FB}-\u{1F3FF}]|\s/gu, '')) emojiOnlyComments++;
  }

  // your own stories and posts
  const myStories = (raw.stories || []).filter((s) => inYear(tsOf(s)));
  for (const s of myStories) stamp(tsOf(s), 'stories');
  const camera = new Counter();
  for (const s of myStories) {
    const md = s.media_metadata || {};
    const exif = (md.photo_metadata || md.video_metadata || {}).exif_data || [{}];
    camera.add((exif[0] || {}).camera_position || 'unknown');
  }
  const storyMonths = new Array(12).fill(0);
  for (const s of myStories) storyMonths[clock(tsOf(s)).mo]++;

  // posts come in two shapes (and sometimes both, for the same post)
  // (posts_1.json lists a carousel in full; posts.json lists each post once with its flags, a second apart)
  const postsAll = [];
  for (const p of raw.posts || []) {
    if (/^true$/i.test(lv(p, 'Draft')) || /^false$/i.test(lv(p, 'Published'))) continue;
    const media = p.media?.length ? p.media : (p.label_values || []).find((l) => l.media?.length)?.media || [];
    const t = ms(p.creation_timestamp || media[0]?.creation_timestamp || p.timestamp || 0);
    if (inYear(t)) postsAll.push({ t, caption: fix(p.title || media[0]?.title || lv(p, 'Caption') || ''), media: media.map((m) => m.uri).filter(Boolean) });
  }
  postsAll.sort((a, b) => a.t - b.t);
  const posts = [];
  for (const p of postsAll) {
    const prev = posts[posts.length - 1];
    if (prev && p.t - prev.t <= 10000) {
      if (p.media.length > prev.media.length) prev.media = p.media;
      prev.caption ||= p.caption;
    } else posts.push(p);
  }

  // messages
  const me = raw.me;
  const skip = new Set();
  const threadsInput = allowMessages ? (raw.threads || []) : [];
  for (const th of threadsInput) for (const n of th.participants) for (const w of n.toLocaleLowerCase().split(/[^\p{L}]+/u)) if (w.length > 2) skip.add(w);
  const threads = [];
  let dmSent = 0, dmRecv = 0, reelsOut = 0, reelsIn = 0, voiceNotes = 0, photosSent = 0, laughs = 0, lateNight = 0;
  const myEmoji = new Counter(), myWords = new Counter(), myReactions = new Counter(), dmDay = new Counter();
  const emojiShape = new Map();
  let first = null;
  // how you type, and how the people you talk to type (their norms are the local baseline)
  const myStyle = createStyle(), circleStyle = createStyle();
  let startsMine = 0, startsAll = 0, streak = null, funniest = null;
  const GAP = 6 * 36e5; // 6 quiet hours: the next message starts a new conversation, not a reply
  const COMEBACK_GAP = 30 * 864e5;
  const median = (xs) => (xs.length ? xs.sort((a, b) => a - b)[xs.length >> 1] : null);
  const isoDate = (c) => `${c.y}-${String(c.mo + 1).padStart(2, '0')}-${String(c.d).padStart(2, '0')}`;
  const cleanVocab = (s) => s
    .replace(/\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/gi, ' ')
    .replace(/\+?\d[\d\s\-().]{5,}\d/g, ' ')
    .replace(/(?:^|\s)@[\w.]+/g, ' ');

  // Effective reporting window within the selected year across all recorded DMs.
  let minYearDi = Infinity, maxYearDi = -Infinity;
  for (const th of threadsInput) {
    for (const m of th.messages) {
      if (!inYear(m.t)) continue;
      const c = clock(m.t);
      const di = dayIndex(c.y, c.mo, c.d);
      if (di < minYearDi) minYearDi = di;
      if (di > maxYearDi) maxYearDi = di;
    }
  }
  const dmSpanDays = Number.isFinite(maxYearDi) ? (maxYearDi - minYearDi + 1) : 0;
  const quietCutoffDi = maxYearDi - 60;
  const midYearDi = Math.floor((minYearDi + maxYearDi) / 2);

  const qMsgs = [0, 0, 0, 0];
  const qEmoji = [new Map(), new Map(), new Map(), new Map()];
  const qWords = [new Map(), new Map(), new Map(), new Map()];
  let midnightPerson = null, reelPartner = null, wentQuiet = null, unexpected = null, comeback = null;

  for (const th of threadsInput) {
    const s = { sent: 0, received: 0, reels: 0, reelsSent: 0, reelsRecv: 0, lateSent: 0, lateRecv: 0, months: new Set(), lateMonths: new Set() };
    const replyMe = [], replyThem = [];
    const name = th.title || 'Instagram user', group = new Set(th.participants).size > 2;
    let prev = null, run = 0, best = 0, lastDay = -2, thLaughs = 0;
    let curStartC = null, curSent = 0, curRecv = 0, bestStreak = null;
    let earlyHalf = 0, lateHalf = 0, earlierQuiet = 0, duringQuiet = 0, lastYearDi = -Infinity, lastYearC = null, firstYearMo = 11;
    let anyPrevT = null, priorTotal = 0;
    const gapCands = [];
    th.messages.sort((a, b) => a.t - b.t);
    for (const m of th.messages) {
      const inY = inYear(m.t);
      if (inY && anyPrevT !== null && m.t - anyPrevT >= COMEBACK_GAP && priorTotal >= 15) {
        gapCands.push({
          gapDays: Math.floor((m.t - anyPrevT) / 864e5),
          returnedC: clock(m.t),
          beforeCount: priorTotal,
          inYearBefore: s.sent + s.received,
        });
      }
      anyPrevT = m.t;
      priorTotal++;
      if (!inY) continue;
      const isTyped = m.c && !SYSTEM_LINE.test(m.c) && !(m.att && /attachment|shared/i.test(m.c));
      if (isTyped) (m.s === me ? myStyle : circleStyle).add(m.c, m.t, prev && prev.s === m.s, prev?.t);
      const c = clock(m.t);
      const mine = m.s === me;
      if (!prev || m.t - prev.t > GAP) { startsAll++; if (mine) startsMine++; }
      else if (m.s !== prev.s) (mine ? replyMe : replyThem).push(m.t - prev.t);
      prev = m;
      const di = dayIndex(c.y, c.mo, c.d);
      if (di !== lastDay) {
        if (di === lastDay + 1) { run += 1; } else { run = 1; curStartC = c; curSent = 0; curRecv = 0; }
        lastDay = di;
      }
      if (mine) curSent++; else curRecv++;
      if (run > best || (run === best && bestStreak && curSent + curRecv > bestStreak.sent + bestStreak.received)) {
        best = run;
        bestStreak = { name, days: run, group, startDate: isoDate(curStartC || c), endDate: isoDate(c), sent: curSent, received: curRecv };
      }
      if (di <= midYearDi) earlyHalf++; else lateHalf++;
      if (di < quietCutoffDi) earlierQuiet++; else duringQuiet++;
      if (di >= lastYearDi) { lastYearDi = di; lastYearC = c; }
      if (c.mo < firstYearMo) firstYearMo = c.mo;
      if (m.c && !SYSTEM_LINE.test(m.c)) thLaughs += (m.c.toLocaleLowerCase().match(LAUGH_RE) || []).length;
      stamp(m.t, 'dms');
      dmDay.add(dayKey(c));
      s.months.add(c.mo);
      if (m.reel) s.reels++;
      for (const [actor, r] of m.r || []) if (actor === me && r) myReactions.add(r);
      if (c.h < 4) {
        s.lateMonths.add(c.mo);
        if (mine) s.lateSent++; else s.lateRecv++;
      }
      if (mine) {
        s.sent++; dmSent++;
        if (m.reel) { reelsOut++; s.reelsSent++; }
        if (m.audio) voiceNotes++;
        if (m.photo) photosSent++;
        if (c.h < 4) lateNight++;
        const typed = m.c && !SYSTEM_LINE.test(m.c) && !(m.att && /attachment|shared/i.test(m.c));
        if (typed) {
          const qi = Math.min(3, Math.floor(c.mo / 3));
          qMsgs[qi]++;
          for (const e of emojiIn(m.c)) {
            const k = emojiKey(e);
            myEmoji.add(k);
            if (!emojiShape.has(k)) emojiShape.set(k, e);
            qEmoji[qi].set(k, (qEmoji[qi].get(k) || 0) + 1);
          }
          laughs += (m.c.toLocaleLowerCase().match(LAUGH_RE) || []).length;
          for (const w of wordsIn(m.c, skip)) myWords.add(w);
          const vwMap = qWords[qi];
          for (const w of wordsIn(cleanVocab(m.c), skip)) {
            if (w.length < 2 || /\d/.test(w)) continue;
            vwMap.set(w, (vwMap.get(w) || 0) + 1);
            if (vwMap.size > 4000) {
              for (const [wk, wv] of vwMap) if (wv <= 1) vwMap.delete(wk);
            }
          }
          if (!first || m.t < first.t) first = { t: m.t, text: m.c.slice(0, 80) };
        }
      } else {
        s.received++; dmRecv++;
        if (m.reel) { reelsIn++; s.reelsRecv++; }
      }
    }
    const total = s.sent + s.received;
    if (!total) continue;
    threads.push({ name, total, sent: s.sent, received: s.received, reels: s.reels, reelsSent: s.reelsSent, reelsRecv: s.reelsRecv, group, months: s.months.size,
      replyMe: median(replyMe), replyThem: median(replyThem), nReplyMe: replyMe.length, nReplyThem: replyThem.length });
    if (bestStreak && (bestStreak.days > (streak?.days || 0) || (bestStreak.days === streak?.days && name.localeCompare(streak.name) < 0))) {
      streak = bestStreak;
    }
    if (total >= 100 && thLaughs >= 20 && thLaughs / total > (funniest ? funniest.laughs / funniest.total : 0)) funniest = { name, laughs: thLaughs, total, group };

    if (!group && name !== 'Instagram user') {
      const lateTotal = s.lateSent + s.lateRecv;
      if (lateTotal >= 15 && (lateTotal / total >= 0.1 || lateTotal >= 25)) {
        const better = !midnightPerson
          || lateTotal > midnightPerson.count
          || (lateTotal === midnightPerson.count && s.lateSent > midnightPerson.sent)
          || (lateTotal === midnightPerson.count && s.lateSent === midnightPerson.sent && (total > midnightPerson.total || (total === midnightPerson.total && name.localeCompare(midnightPerson.name) < 0)));
        if (better) midnightPerson = { name, count: lateTotal, sent: s.lateSent, received: s.lateRecv, total, months: s.lateMonths.size };
      }

      if (dmSpanDays >= 150 && earlierQuiet >= 40 && duringQuiet === 0 && lastYearC) {
        const quietDays = maxYearDi - lastYearDi;
        if (quietDays >= 60) {
          const better = !wentQuiet
            || earlierQuiet > wentQuiet.earlier
            || (earlierQuiet === wentQuiet.earlier && (quietDays > wentQuiet.quietDays || (quietDays === wentQuiet.quietDays && name.localeCompare(wentQuiet.name) < 0)));
          if (better) wentQuiet = { name, earlier: earlierQuiet, later: duringQuiet, quietDays, lastDate: isoDate(lastYearC), total };
        }
      }

      if (dmSpanDays >= 150 && lateHalf >= 60 && earlyHalf <= 15 && lateHalf >= 4 * Math.max(5, earlyHalf)) {
        const gain = lateHalf - earlyHalf;
        const prevGain = unexpected ? unexpected.later - unexpected.earlier : -1;
        const better = !unexpected || gain > prevGain || (gain === prevGain && name.localeCompare(unexpected.name) < 0);
        if (better) unexpected = { name, earlier: earlyHalf, later: lateHalf, total, startMonth: firstYearMo };
      }

      if (gapCands.length) {
        for (const g of gapCands) {
          const afterCount = total - g.inYearBefore;
          if (afterCount >= 20) {
            const better = !comeback
              || g.gapDays > comeback.gapDays
              || (g.gapDays === comeback.gapDays && (afterCount > comeback.after || (afterCount === comeback.after && name.localeCompare(comeback.name) < 0)));
            if (better) comeback = { name, gapDays: g.gapDays, returnedDate: isoDate(g.returnedC), returnedMonth: g.returnedC.mo, before: g.beforeCount, after: afterCount };
          }
        }
      }
    }

    if (name !== 'Instagram user' && s.reels >= 10) {
      const better = !reelPartner
        || s.reels > reelPartner.total
        || (s.reels === reelPartner.total && (s.reelsSent > reelPartner.sent || (s.reelsSent === reelPartner.sent && name.localeCompare(reelPartner.name) < 0)));
      if (better) reelPartner = { name, group, total: s.reels, sent: s.reelsSent, received: s.reelsRecv };
    }
  }
  threads.sort((a, b) => b.total - a.total);

  const emojiEvolution = [0, 1, 2, 3].flatMap((qi) => {
    if (qMsgs[qi] < 10 || !qEmoji[qi].size) return [];
    const sorted = [...qEmoji[qi].entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const [k, count] = sorted[0];
    if (count < 5) return [];
    return [{ q: `Q${qi + 1}`, emoji: emojiShape.get(k) || k, count, msgs: qMsgs[qi] }];
  });

  const vocabEvolution = [0, 1, 2, 3].flatMap((qi) => {
    if (qMsgs[qi] < 20 || !qWords[qi].size) return [];
    const top = [...qWords[qi].entries()]
      .filter(([, c]) => c >= 3)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 3)
      .map(([w, count]) => ({ w, count }));
    if (top.length < 2) return [];
    return [{ q: `Q${qi + 1}`, top, msgs: qMsgs[qi] }];
  });

  // discovery and the ad profile
  const newest = (a, b) => tsOf(b) - tsOf(a);
  const searches = (raw.searches || []).filter((x) => !tsOf(x) || inYear(tsOf(x))).sort(newest).map((x) => smd(x, 'Search') || lv(x, 'Search') || fix(Object.values(x?.string_map_data || {})[0]?.value || '')).filter(Boolean);
  const music = (raw.savedMusic || []).filter((x) => inYear(tsOf(x))).sort(newest).map((x) => ({ title: lv(x, 'Title'), artist: lv(x, 'Artist').replace(/;/g, ', ') })).filter((x) => x.title);
  const adCategories = [...new Set(vecValues(raw.adCategories))];
  const places = [...new Set(vecValues(raw.places))];
  const links = (raw.links || []).filter((x) => inYear(tsOf(x)));
  const linkDomains = new Counter();
  for (const x of links) {
    const u = lv(x, 'Website link that you visited') || hrefOf(x);
    const m = /^https?:\/\/(?:www\.)?([^/?#]+)/.exec(u);
    if (m) linkDomains.add(m[1]);
  }

  // the shape of time
  const hourTotal = (h) => [...hourly[h].values()].reduce((a, b) => a + b, 0);
  const totals24 = Array.from({ length: 24 }, (_, h) => hourTotal(h));
  const allEvents = totals24.reduce((a, b) => a + b, 0);
  const peakHour = totals24.indexOf(Math.max(...totals24));
  const quietHour = totals24.indexOf(Math.min(...totals24));
  const night = [22, 23, 0, 1, 2, 3].reduce((a, h) => a + totals24[h], 0);
  const busiest = daily.top(1, 'date')[0];
  const busiestDm = dmDay.top(1, 'date')[0];

  // how many days of this year the export covers
  const yearLen = Math.round((Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / 864e5);
  const lastDay = Math.max(-1, ...[...daily.keys()].map((k) => { const [y, mo, d] = k.split('-').map(Number); return dayIndex(y, mo - 1, d); }));
  const days = current ? Math.min(yearLen, Math.max(dayIndex(ex.y, ex.mo, ex.d), lastDay + 1, 1)) : yearLen;
  const dmDaily = [];
  for (let k = 0; k < days; k++) { // always one entry per day, even with no messages
    const d = new Date(Date.UTC(year, 0, 1 + k));
    dmDaily.push(dmDay.get(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`) || 0);
  }
  const lastMonth = current ? ex.mo + 1 : 12;

  // a spread of your own story photos for the cover and the strip
  const isImg = (u) => /\.(jpe?g|png|webp)$/i.test(u || '');
  const storyImgs = myStories.filter((s) => isImg(s.uri) && raw.src?.resolve(s.uri)).sort((a, b) => tsOf(a) - tsOf(b));
  const step = Math.max(1, storyImgs.length / 18);
  const pickedStories = Array.from({ length: Math.min(18, storyImgs.length) }, (_, k) => storyImgs[Math.floor(k * step)]);
  const short = (t) => { const c = clock(t); return `${MONTHS[c.mo]} ${pad(c.d)}`; };

  const firstC = first && clock(first.t);

  return {
    year, tz,
    analysisMode: mode,
    hasSkippedMessages: !allowMessages && (raw.skippedMessages || 0) > 0,
    days,
    partialLast: current && ex.d < 28,
    profile: {
      username: raw.username, name: raw.fullName, bio: raw.bio, avatar: null,
      followers: followers.length, following: following.length, closeFriends: (raw.closeFriends || []).length,
      newFollows: following.filter((f) => inYear(tsOf(f))).length, newFollowers: followers.filter((f) => inYear(tsOf(f))).length,
    },
    totals: {
      likes: liked.length, reelsLiked, postsLiked: liked.length - reelsLiked,
      watched: watched.length, saved: saved.length, storyViews: storyViews.length,
      storyLikes: storyLikes.length, emojiReactions: emojiReacts.length, polls: polls.length,
      quizzes: quizzes.length, comments: comments.length, likedComments: likedComments.length,
      postsSeen: postsViewed.length, adsSeen: adsViewed.length, linksOpened: links.length,
      stories: myStories.length, posts: posts.length, musicSaved: music.length, searches: searches.length,
      dmSent, dmReceived: dmRecv, dmTotal: dmSent + dmRecv,
      reelsSent: reelsOut, reelsReceived: reelsIn, threads: threads.length,
      unfollowed: unfollowed.length,
      voiceNotes, photosSent, laughs, lateNightSent: lateNight, activeDays: daily.size,
    },
    monthly: Array.from({ length: lastMonth }, (_, k) => ({ m: MONTHS[k], likes: monthly[k].get('likes') || 0, dms: monthly[k].get('dms') || 0, stories: monthly[k].get('stories') || 0, saved: monthly[k].get('saved') || 0, all: [...monthly[k].values()].reduce((a, b) => a + b, 0) })),
    hourly: totals24.map((all, h) => ({ h, all, dms: hourly[h].get('dms') || 0, likes: hourly[h].get('likes') || 0 })),
    weekday: weekday.map((n, k) => ({ d: WD[k], n })),
    windows,
    peakHour, quietHour,
    nightShare: allEvents ? Math.round((night / allEvents) * 1000) / 1000 : 0,
    allEvents,
    busiestDay: busiest ? { date: busiest.date, n: busiest.count } : null,
    busiestDmDay: busiestDm ? { date: busiestDm.date, n: busiestDm.count } : null,
    dmDaily,
    creators: {
      liked: likedBy.top(8), watched: watchedBy.top(8), saved: savedBy.top(6), stories: storiesBy.top(6), storyLiked: storyLikedBy.top(5),
      loyal: loyal ? { handle: loyal[0], months: loyal[1].size, likes: likedBy.get(loyal[0]) } : null,
      distinctLiked: likedBy.size,
    },
    tags: { feed: tagFeed.top(14, 'tag'), saved: tagSaved.top(12, 'tag') },
    threads: threads.slice(0, 8),
    groups: threads.filter((x) => x.group).length,
    starts: { mine: startsMine, all: startsAll },
    streak, funniest,
    midnightPerson, reelPartner, wentQuiet, unexpected, comeback,
    emoji: {
      dm: myEmoji.top(8, 'e').map((x) => ({ ...x, e: emojiShape.get(x.e) || x.e })),
      comments: commentEmoji.top(5, 'e'), reactions: myReactions.top(5, 'e'), stories: reactEmoji.top(5, 'e'), emojiOnlyComments,
    },
    emojiEvolution: emojiEvolution.length >= 2 ? emojiEvolution : [],
    words: myWords.top(20, 'w'),
    vocabEvolution: vocabEvolution.length >= 2 ? vocabEvolution : [],
    style: { me: myStyle.result(), circle: circleStyle.result() },
    firstMessage: first ? { month: firstC.mo, day: firstC.d, time: `${pad(firstC.h)}:${pad(firstC.mi)}`, weekday: WEEKDAY_LONG[firstC.wd], text: first.text } : null,
    camera: Object.fromEntries(camera),
    storyMonths,
    unfollowMonths,
    searches: searches.slice(0, 10),
    music: music.slice(0, 8),
    adCategories, places,
    linkDomains: linkDomains.top(5, 'd'),
    // filled in by attachMedia
    storyMedia: pickedStories.map((s) => ({ uri: s.uri, src: null, date: short(tsOf(s)) })),
    posts: posts.map((p) => ({ date: short(p.t), caption: p.caption, count: p.media.length, uris: p.media.filter(isImg).slice(0, 6), images: [] })),
    _avatarUri: raw.avatarUri,
  };
}

const SAFE_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MAX_MEDIA_DIM = 1280;
const MEDIA_CONCURRENCY = 4;

async function runPool(items, concurrency, fn, signal) {
  let idx = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (idx < items.length) {
      if (signal?.aborted) return;
      const item = items[idx++];
      await fn(item);
    }
  });
  await Promise.all(workers);
}

// Return unique image URIs actually shown on cards (avatar + up to 18 stories + 2 frames for newest 4 posts)
export function neededMediaUris(D) {
  const uris = new Set();
  if (D._avatarUri) uris.add(D._avatarUri);
  for (const s of D.storyMedia || []) if (s.uri) uris.add(s.uri);
  for (const p of (D.posts || []).slice(-4)) {
    for (const u of (p.uris || []).slice(0, 2)) uris.add(u);
  }
  return [...uris];
}

// Extract only needed raw Blobs with bounded concurrency, obeying Content Only path exclusion.
export async function extractMediaBlobs(raw, D, { signal } = {}) {
  const blobs = new Map();
  if (!raw?.src) return blobs;
  const list = neededMediaUris(D);
  await runPool(list, MEDIA_CONCURRENCY, async (uri) => {
    if (signal?.aborted || !/\.(jpe?g|png|webp|gif)$/i.test(uri || '')) return;
    const p = raw.src.resolve(uri);
    if (!p || (raw.analysisMode !== ANALYSIS_MODES.FULL && isMessagePath(p))) return;
    try {
      const b = await raw.src.blob(p);
      if (b && b.size && (!b.type || SAFE_IMAGE_MIME.has(b.type.toLowerCase()))) {
        blobs.set(uri, b);
      }
    } catch { /* ignore individual bad image */ }
  }, signal);
  return blobs;
}

async function decodeAndScaleBlob(blob) {
  if (typeof createImageBitmap !== 'function') return blob;
  let bmp = null;
  try {
    bmp = await createImageBitmap(blob).catch(() => null);
    if (!bmp) return null;
    const maxSide = Math.max(bmp.width, bmp.height);
    if (maxSide <= MAX_MEDIA_DIM) return blob;
    const scale = MAX_MEDIA_DIM / maxSide;
    const w = Math.max(1, Math.round(bmp.width * scale));
    const h = Math.max(1, Math.round(bmp.height * scale));
    if (typeof OffscreenCanvas !== 'undefined') {
      const cv = new OffscreenCanvas(w, h);
      const ctx = cv.getContext('2d');
      ctx.drawImage(bmp, 0, 0, w, h);
      return await cv.convertToBlob({ type: 'image/jpeg', quality: 0.86 });
    }
    if (typeof document !== 'undefined') {
      const cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      cv.getContext('2d').drawImage(bmp, 0, 0, w, h);
      return await new Promise((res) => cv.toBlob((out) => res(out || blob), 'image/jpeg', 0.86));
    }
    return blob;
  } finally {
    bmp?.close?.();
  }
}

// ---------- 4. photos, as object URLs (browser only) ----------
export async function attachMedia(raw, D, { blobs = null, signal } = {}) {
  const urls = [];
  const resolved = new Map();
  const list = neededMediaUris(D);
  await runPool(list, MEDIA_CONCURRENCY, async (uri) => {
    if (signal?.aborted || !/\.(jpe?g|png|webp|gif)$/i.test(uri || '')) return;
    let blob = blobs?.get(uri) || null;
    if (!blob && raw?.src) {
      const p = raw.src.resolve(uri);
      if (!p || (raw.analysisMode !== ANALYSIS_MODES.FULL && isMessagePath(p))) return;
      try { blob = await raw.src.blob(p); } catch { blob = null; }
    }
    if (!blob || !blob.size || (blob.type && !SAFE_IMAGE_MIME.has(blob.type.toLowerCase()))) return;
    const safeBlob = await decodeAndScaleBlob(blob);
    if (!safeBlob || signal?.aborted) return;
    const u = URL.createObjectURL(safeBlob);
    urls.push(u);
    resolved.set(uri, u);
  }, signal);

  D.profile.avatar = D._avatarUri ? (resolved.get(D._avatarUri) || null) : null;
  for (const s of D.storyMedia) s.src = resolved.get(s.uri) || null;
  D.storyMedia = D.storyMedia.filter((s) => s.src);
  const shownPosts = new Set(D.posts.slice(-4));
  for (const p of D.posts) {
    p.images = shownPosts.has(p) ? p.uris.slice(0, 2).map((u) => resolved.get(u)).filter(Boolean) : [];
  }
  return () => urls.forEach((u) => URL.revokeObjectURL(u));
}
