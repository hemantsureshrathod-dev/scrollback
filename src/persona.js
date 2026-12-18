// The personality engine: turns a year of numbers into a type that reads as written for you.
// Runs in the browser, deterministic, no AI and no server. Three steps:
//
//  1. MEASURE  ~22 signals (who you talk to, what you make, how you consume, when you're on).
//              Each gets a level: log2(value / bar), where `bar` is our line for "clearly notable".
//              0 = right at the line, +1 = twice it. Logs keep one huge number from drowning the
//              rest. Each level is weighted by confidence: how much data backs it.
//  2. NAME     your strongest behaviour names you, in the words people already use about
//              themselves ("Double Texter", "3 AM Scroller"). One name, never stacked; the next
//              most distinctive thing comes along as a small "also" tag.
//  3. WRITE    a headline sentence from your own numbers and names, a "tension" line when two of
//              your habits pull against each other, and stamps giving the evidence.
//
// The bars are our judgement of "a lot", not population statistics: nothing here compares you to
// other people, so the copy never claims to.

const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const pct = (x) => `${Math.round(x * 100)}%`;
const plural = (n, one, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;
const first = (name) => String(name || '').trim().split(/\s+/)[0];
const hour = (h) => (h === 0 ? '12 AM' : h < 12 ? `${h} AM` : h === 12 ? '12 PM' : `${h - 12} PM`);
const per = (n, days, unit) => { // "about 5 a week" in the unit that reads best
  const d = n / days;
  if (d >= 1.5) return `about ${Math.round(d)} a day`;
  if (d * 7 >= 1.5) return `about ${Math.round(d * 7)} a week`;
  return `about ${Math.max(1, Math.round(d * 30.4))} a month`;
};
const level = (value, bar) => (value > 0 ? Math.max(-3, Math.min(4, Math.log2(value / bar))) : -3);
const sure = (n, enough) => Math.min(1, n / enough); // confidence from sample size

export function measure(D) {
  const t = D.totals, days = Math.max(1, D.days), weeks = days / 7, months = days / 30.4;
  const dm = t.dmTotal;
  const groupMsgs = D.threads.filter((x) => x.group).reduce((a, x) => a + x.total, 0);
  const top = D.top;
  const loyal = D.creators?.loyal;
  const viewDays = D.windows?.storyViews?.days || days;
  const morning = [5, 6, 7, 8, 9].reduce((a, h) => a + (D.hourly[h]?.all || 0), 0) / Math.max(1, D.allEvents);
  const wd = D.weekday || [];
  const wdAll = wd.reduce((a, x) => a + x.n, 0);
  const weekend = wdAll ? wd.filter((x) => /Sat|Sun/.test(x.d)).reduce((a, x) => a + x.n, 0) / wdAll : 0;
  const monthAll = D.monthly.reduce((a, m) => a + m.all, 0);
  const peakMonth = D.monthly.reduce((a, m) => (m.all > a.all ? m : a), D.monthly[0] || { m: 'Jan', all: 0 });
  const activeShare = t.activeDays / days;
  const avgActive = D.allEvents / Math.max(1, t.activeDays);
  const posted = t.posts + t.stories;
  const consumed = t.likes + (t.storyViews / viewDays) * days;

  const S = [
    // ----- who you talk to
    { id: 'groups', kind: 'what', value: groupMsgs / days, bar: 15, n: groupMsgs, enough: 300, on: D.groups >= 2,
      noun: 'Group Chat CEO', stamp: `${plural(D.groups, 'group chat')}`,
      say: () => `${pct(groupMsgs / Math.max(1, dm))} of your ${fmt(dm)} messages happened in group chats. ${D.groups >= 3 ? `${D.groups} of them` : 'They'} would go quiet without you.` },
    { id: 'confidant', kind: 'what', value: D.topShare, bar: 0.25, n: top?.total || 0, enough: 300, on: !!top && !top.group && dm >= 100,
      noun: 'Has a Person', stamp: `${pct(D.topShare)} with ${first(top?.name)}`,
      say: () => `${pct(D.topShare)} of your whole inbox was one conversation: ${first(top.name)}. You don't need a crowd.` },
    { id: 'talker', kind: 'what', value: t.dmSent / Math.max(1, dm), bar: 0.6, n: dm, enough: 300, on: dm >= 100,
      noun: 'Double Texter', stamp: `${pct(t.dmSent / Math.max(1, dm))} of the talking`,
      say: () => `You sent ${pct(t.dmSent / Math.max(1, dm))} of the messages in your chats. Somebody has to start them.` },
    { id: 'listener', kind: 'what', value: t.dmReceived / Math.max(1, dm), bar: 0.72, n: dm, enough: 300, on: dm >= 100,
      noun: 'Leaves Everyone on Read', stamp: `${(t.dmReceived / Math.max(1, t.dmSent)).toFixed(1)} replies per message`,
      say: () => `For every message you sent, ${(t.dmReceived / Math.max(1, t.dmSent)).toFixed(1)} came back. People want your attention.` },
    { id: 'reels', kind: 'what', value: t.reelsSent / Math.max(200, t.dmSent), bar: 0.1, n: t.reelsSent, enough: 60, on: t.reelsSent >= 20,
      noun: ['The Reel Plug', 'Reel Dealer'], stamp: `${fmt(t.reelsSent)} reels sent`,
      say: () => `${fmt(t.reelsSent)} reels sent: ${pct(t.reelsSent / Math.max(1, t.dmSent))} of what you sent was a forward. You don't text, you curate.` },
    // ----- what you make
    { id: 'stories', kind: 'what', value: t.stories / weeks, bar: 6, n: t.stories, enough: 20, on: t.stories >= 3,
      noun: 'Story Spammer', stamp: per(t.stories, days).replace(/^about /, '').replace(/^(\S+) /, '$1 stories '),
      say: () => `${plural(t.stories, 'story', 'stories')}, ${per(t.stories, days)}. If it happened, your followers saw it the same day.` },
    { id: 'posts', kind: 'what', value: t.posts / months, bar: 2, n: t.posts, enough: 10, on: t.posts >= 3,
      noun: 'Main Character', stamp: `${plural(t.posts, 'post')}`,
      say: () => `${plural(t.posts, 'post')} on the grid, ${per(t.posts, days)}. You don't just watch the year, you publish it.` },
    { id: 'comments', kind: 'what', value: t.comments / weeks, bar: 3, n: t.comments, enough: 30, on: t.comments >= 10,
      noun: 'Comment Section Menace', stamp: `${plural(t.comments, 'comment')}`,
      say: () => `${plural(t.comments, 'comment')}, ${per(t.comments, days)}. You don't just like it, you say something.` },
    // ----- how you consume
    { id: 'saves', kind: 'what', value: t.saved / Math.max(300, t.likes), bar: 0.08, n: t.saved, enough: 80, on: t.saved >= 30, // floor: 40 saves next to 30 likes isn't a habit yet
      noun: 'Saves It for Later', stamp: `${plural(t.saved, 'save')}`,
      say: () => `${plural(t.saved, 'thing')} saved${t.likes >= t.saved * 1.5 ? `, one for every ${Math.round(t.likes / t.saved)} likes` : t.likes > t.saved ? ', almost as many as you liked' : ', more than you liked'}. Kept for a future version of you.` },
    { id: 'likes', kind: 'what', value: t.likes / days, bar: 25, n: t.likes, enough: 200, on: t.likes >= 50,
      noun: 'Serial Liker', stamp: per(t.likes, days).replace(/^about /, '').replace(/^(\S+) /, '$1 likes '),
      say: () => `${fmt(t.likes)} likes, ${per(t.likes, days)}. Your thumb is generous.` },
    { id: 'viewer', kind: 'what', value: t.storyViews / viewDays, bar: 150, n: t.storyViews, enough: 500, trust: viewDays < days * 0.5 ? 0.6 : 1, on: t.storyViews >= 50,
      noun: 'Watches Every Story', stamp: `${Math.round(t.storyViews / viewDays)} stories watched a day`,
      say: () => `About ${Math.round(t.storyViews / viewDays)} stories watched a day. Whatever your friends posted, you saw it.` },
    { id: 'superfan', kind: 'what', value: loyal ? loyal.likes / Math.max(300, t.likes) : 0, bar: 0.04, // their share of all your likes n: loyal?.likes || 0, enough: 30,
      on: !!loyal && loyal.months >= Math.max(3, D.monthly.length * 0.75),
      noun: 'Lowkey a Stan', stamp: loyal ? `@${loyal.handle}, ${loyal.months} months` : '',
      say: () => `@${loyal.handle} had your loyalty: ${pct(loyal.likes / Math.max(1, t.likes))} of all your likes, spread over ${loyal.months} months.` },
    { id: 'rising', kind: 'what', value: D.profile.newFollowers / Math.max(100, D.profile.newFollows), bar: 2, n: D.profile.newFollowers, enough: 200, on: D.profile.newFollowers >= 50,
      noun: 'Lowkey Famous', stamp: `+${fmt(D.profile.newFollowers)} followers`,
      say: () => `${plural(D.profile.newFollowers, 'new follower')}${D.profile.newFollows ? ` while you followed ${fmt(D.profile.newFollows)}` : ''}. People came looking for you.` },
    { id: 'explorer', kind: 'what', value: D.profile.newFollows / months, bar: 25, n: D.profile.newFollows, enough: 100, on: D.profile.newFollows >= 30,
      noun: 'On a Follow Spree', stamp: `+${fmt(D.profile.newFollows)} follows`,
      say: () => `${plural(D.profile.newFollows, 'new account')} followed, ${per(D.profile.newFollows, days)}. Your feed never stood still.` },
    // ----- absences that say something (only when you were clearly around)
    { id: 'ghost', kind: 'what', value: posted === 0 ? consumed / days : 0, bar: 15, n: consumed, enough: 500, on: posted === 0 && consumed >= 300,
      noun: 'Professional Lurker', stamp: 'Posted nothing',
      say: () => `Not a single post or story all year, yet ${fmt(t.likes)} likes${t.storyViews ? ` and ${fmt(t.storyViews)} stories watched` : ''}. Everyone's audience, nobody's subject.` },
    // ----- when you're on
    { id: 'night', kind: 'when', value: D.nightShare, bar: 0.3, n: D.allEvents, enough: 500,
      noun: '3 AM Scroller', stamp: `${pct(D.nightShare)} after 10 PM`, when: `after dark (${pct(D.nightShare)} of it after 10 PM)` },
    { id: 'morning', kind: 'when', value: morning, bar: 0.2, n: D.allEvents, enough: 500,
      noun: ['Scrolls Before Coffee', 'Early Bird'], stamp: `${pct(morning)} before 10 AM`, when: `early (${pct(morning)} of it between 5 and 10 AM)` },
    { id: 'weekend', kind: 'when', value: weekend, bar: 0.4, n: wdAll, enough: 500,
      noun: ['Weekend-Only', 'Weekend Warrior'], stamp: `${pct(weekend)} on weekends`, when: `on weekends (${pct(weekend)} of it on Saturdays and Sundays)` },
    { id: 'season', kind: 'when', value: monthAll ? peakMonth.all / monthAll : 0, bar: 0.2, n: monthAll, enough: 500, on: D.monthly.length >= 6,
      noun: `In Their ${MONTHS_LONG[MONTHS.indexOf(peakMonth.m)]} Era`, stamp: `${MONTHS_LONG[MONTHS.indexOf(peakMonth.m)]} peak`, when: `in bursts (${pct(peakMonth.all / Math.max(1, monthAll))} of your year happened in ${MONTHS_LONG[MONTHS.indexOf(peakMonth.m)]})` },
    { id: 'always', kind: 'when', value: activeShare, bar: 0.97, n: days, enough: 60, curve: 12, on: activeShare >= 0.9,
      noun: 'Never Logged Off', stamp: `${t.activeDays} of ${days} days`, when: `every single day (${t.activeDays} of ${days})` },
    { id: 'binge', kind: 'when', value: D.busiestDay ? D.busiestDay.n / Math.max(1, avgActive) : 0, bar: 8, n: D.allEvents, enough: 300,
      noun: 'Zero to a Hundred', stamp: D.busiestDay ? `${fmt(D.busiestDay.n)} in one day` : '', when: 'in big bursts, then not at all' },
    { id: 'dropin', kind: 'when', value: 1 - activeShare, bar: 0.6, n: days, enough: 60, curve: 3, on: activeShare <= 0.5,
      noun: 'Touches Grass', stamp: `${t.activeDays} active days`, when: `now and then (${t.activeDays} of ${days} days)` },
  ];
  for (const s of S) {
    const ok = s.on !== false && s.n > 0;
    // `curve` sharpens signals that live in a narrow range (a 97% vs 90% active year matters)
    const lv = ok ? (s.curve ? Math.max(-3, Math.min(4, (s.value / s.bar - 1) * s.curve)) : level(s.value, s.bar)) : -3;
    s.level = lv;
    s.score = ok ? lv * sure(s.n, s.enough) * (s.trust ?? 1) : -3;
  }
  return S.sort((a, b) => b.score - a.score);
}

// two habits that pull against each other make the line people screenshot
const TENSIONS = [
  { a: 'viewer', b: 'posts', when: (D) => D.totals.posts + D.totals.stories <= 5,
    say: (D) => `${fmt(D.totals.storyViews)} stories watched, ${plural(D.totals.posts + D.totals.stories, 'thing')} posted. You're in every audience and rarely on stage.` },
  { a: 'likes', b: 'posts', when: (D) => D.totals.posts + D.totals.stories <= 5 && D.totals.likes >= 500,
    say: (D) => `${fmt(D.totals.likes)} likes given, ${plural(D.totals.posts + D.totals.stories, 'thing')} posted. Generous with everyone but yourself.` },
  { a: 'saves', b: 'posts', when: (D) => D.totals.saved >= 5 * Math.max(1, D.totals.posts + D.totals.stories),
    say: (D) => `${plural(D.totals.saved, 'save')}, ${plural(D.totals.posts + D.totals.stories, 'post')} and stories. Always collecting, rarely sharing.` },
  { a: 'stories', b: 'talk', when: (D) => D.totals.stories >= 50 && D.totals.dmSent < D.totals.stories * 3,
    say: (D) => `${plural(D.totals.stories, 'story', 'stories')} out, only ${plural(D.totals.dmSent, 'message')} sent. You broadcast; you don't chat.` },
  { a: 'groups', b: 'confidant', when: (D) => D.groups >= 3 && D.top && !D.top.group && D.topShare >= 0.15,
    say: (D) => `${D.groups} group chats, but one person above all: ${first(D.top.name)}.` },
  { a: 'rising', b: 'posts', when: (D) => D.totals.posts + D.totals.stories <= 10 && D.profile.newFollowers >= 50,
    say: (D) => `You barely posted, and ${fmt(D.profile.newFollowers)} people followed you anyway.` },
  { a: 'talker', b: 'listener', when: (D) => D.totals.dmSent > 2.5 * D.totals.dmReceived && D.totals.dmTotal >= 300,
    say: (D) => `You sent ${fmt(D.totals.dmSent)} messages and got ${fmt(D.totals.dmReceived)} back. You carry your conversations.` },
  { a: 'listener', b: 'talker', when: (D) => D.totals.dmReceived > 2.5 * D.totals.dmSent && D.totals.dmTotal >= 300,
    say: (D) => `${fmt(D.totals.dmReceived)} messages came in, ${fmt(D.totals.dmSent)} went out. Everyone talks to you; you choose your words.` },
];

// a signal can have two names; each person always gets the same one (picked from their username)
const seed = (str) => [...String(str || '')].reduce((h, c) => (h * 31 + c.codePointAt(0)) >>> 0, 7);
const nameOf = (noun, k) => (Array.isArray(noun) ? noun[k % noun.length] : noun);

const HI_LINES = {
  groups: (D, g) => `Tumhare inbox ke ${fmt(g)} group chats mein har waqt raunak rahi — tumhare bina sab shaant pad jaata.`,
  confidant: (D, _, who) => `Poore inbox mein ek hi naam chhaya raha: ${who}. Bheed ki zaroorat hi nahi padi.`,
  talker: () => `Baatcheet start karna ho ya aage badhana — zyada tar messages tumhari hi taraf se gaye.`,
  listener: () => `Jitne messages tumne bheje usse zyada jawaab aaye. Sab tumhari reply ka wait karte hain.`,
  reels: (D) => `${fmt(D.totals.reelsSent)} reels bhejin: tum sirf text nahi karte, pura mood curate karte ho.`,
  stories: (D) => `${fmt(D.totals.stories)} stories share kin — jo bhi din mein hua, followers tak turant pahucha.`,
  posts: (D) => `${fmt(D.totals.posts)} grid posts — tumne saal sirf dekha nahi, apni frame mein publish bhi kiya.`,
  comments: (D) => `${fmt(D.totals.comments)} comments chhode — sirf like pe nahi ruke, apni baat bhi likhi.`,
  saves: (D) => `${fmt(D.totals.saved)} posts bookmark kar rakhin — future reference ke liye poora khazana.`,
  likes: (D) => `${fmt(D.totals.likes)} likes tap kiye — scroll karne mein haath bilkul khula raha.`,
  viewer: () => `Har friend ki story par nazar rahi — jo bhi unhone daala, tumne dekha zaroor.`,
  superfan: (D, _, h) => `@${h} par poori wafadari rahi — mahinon tak sabse zyada likes unhin ko gaye.`,
  rising: (D) => `+${fmt(D.profile.newFollowers)} naye followers aaye — log khud tumhe dhoondhte hue pahuche.`,
  explorer: (D) => `+${fmt(D.profile.newFollows)} naye accounts follow kiye — tumhara feed kabhi ek jagah nahi ruka.`,
  ghost: (D) => `Poore saal ek post nahi, phir bhi ${fmt(D.totals.likes)} likes. Silent observer mode full on.`,
  quiet: () => `Sab kuch notice kiya, zaroorat bhar bola, aur app ko khud par haavi nahi hone diya.`,
};

export function persona(D, lang = 'en') {
  const k = seed(D.profile?.username);
  const S = measure(D).map((s) => ({ ...s, noun: nameOf(s.noun, k) }));
  const what = S.filter((s) => s.kind === 'what');
  const when = S.filter((s) => s.kind === 'when');
  const lead = what[0];
  const rhythm = when[0];
  const strong = (s) => s && s.score >= 0;          // at or past its line, with enough data
  const evidence = S.filter((s) => strong(s) && s.stamp);

  const close = (s) => s && s.score >= -1.2;       // not past the line, but clearly your biggest thing
  const pair = (a, b) => (a.id === 'talker' && b.id === 'listener') || (a.id === 'listener' && b.id === 'talker');

  // one name, never stacked; the next most distinctive thing rides along as a small "also" tag
  let noun, also = '', line, id;
  if (strong(lead) || (close(lead) && !strong(rhythm))) {
    noun = lead.noun; id = lead.id;
    also = S.find((s) => s !== lead && strong(s) && !pair(lead, s))?.noun || '';
    line = lang === 'hi' && HI_LINES[id]
      ? HI_LINES[id](D, D.groups, id === 'superfan' ? D.creators?.loyal?.handle : first(D.top?.name))
      : lead.say();
  } else if (strong(rhythm)) {
    noun = rhythm.noun; id = rhythm.id;
    also = strong(what[0]) ? what[0].noun : '';
    line = lang === 'hi'
      ? `Tum Instagram par ${rhythm.id === 'night' ? 'der raat ko' : rhythm.id === 'morning' ? 'subah jaldi' : rhythm.id === 'weekend' ? 'weekends par' : 'khaas waqt mein'} sabse zyada active rahe.`
      : `You were on Instagram ${rhythm.when}.`;
  } else {
    id = 'quiet'; noun = 'Just Here to Look';
    line = lang === 'hi' ? HI_LINES.quiet(D) : 'You see everything, say just enough, and never let the app run your year.';
  }

  // rhythm sentence, unless the name already is the rhythm
  const whenLine = lang === 'hi'
    ? (rhythm && strong(rhythm) && rhythm.id !== id ? ` Zyada tar ${rhythm.id === 'night' ? 'raat 10 baje ke baad' : rhythm.id === 'morning' ? 'subah ke waqt' : rhythm.id === 'weekend' ? 'Saturday-Sunday ko' : 'apne favourite waqt mein'} active.` : '')
    : (rhythm && strong(rhythm) && rhythm.id !== id && rhythm.when ? ` Mostly ${rhythm.when}.` : '');
  const tension = lang === 'hi' ? null : TENSIONS.find((x) => (x.a === id || evidence.some((s) => s.id === x.a)) && x.when?.(D));
  const extra = tension ? ` ${tension.say(D)}` : whenLine;

  const stamps = evidence.filter((s) => s.id !== id).slice(0, 3).map((s) => s.stamp);
  if (stamps.length < 2 && lead?.stamp && strong(lead)) stamps.unshift(lead.stamp);
  return {
    id, noun, also,
    name: noun,
    line: line + extra,
    traits: stamps.slice(0, 3),
    side: what[1] && strong(what[1]) ? what[1].noun : null,
    signals: S.map(({ id: sid, kind, level: lv, score }) => ({ id: sid, kind, level: +lv.toFixed(2), score: +score.toFixed(2) })),
  };
}
