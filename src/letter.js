import { resolveLang } from './i18n/strings.js';

const MONTHS_FULL = {
  Jan: 'January', Feb: 'February', Mar: 'March', Apr: 'April',
  May: 'May', Jun: 'June', Jul: 'July', Aug: 'August',
  Sep: 'September', Oct: 'October', Nov: 'November', Dec: 'December',
};
const MONTHS_ARR = Object.values(MONTHS_FULL);

const fmt = (n) => Math.round(n).toLocaleString('en-US');
const pl = (n, one, many) => `${fmt(n)} ${Math.round(n) === 1 ? one : many}`;
const hourText = (h) => (h === 0 ? 'midnight' : h < 12 ? `${h} AM` : h === 12 ? 'noon' : `${h - 12} PM`);
const hourHi = (h) => (h === 0 ? 'raat 12 baje' : h < 12 ? `${h} baje subah` : h === 12 ? 'dopahar 12 baje' : `${h - 12} baje`);
const safeThread = (D, name, fallback) => {
  if (D._redacted || !name || name === 'Instagram user' || /^Chat \d+$|^Top conversation$/i.test(name)) {
    return fallback;
  }
  return name;
};

/**
 * Generate a deterministic, rule-based ~60–100 word closing letter from
 * verified user statistics. Supports English ('en') and Hinglish ('hi'), runs
 * locally without AI APIs, and strips identifiers under Safe to Share.
 */
export function composeLetter(D, lang = 'en') {
  const L = resolveLang(lang);
  const t = D.totals || {};
  const pm = D.peakMonth?.m ? (MONTHS_FULL[D.peakMonth.m] || D.peakMonth.m) : '';
  const hasDm = (t.dmTotal || 0) >= 20;
  const hasLikes = (t.likes || 0) >= 20;

  if (L === 'hi') {
    let p1 = '';
    if (hasDm && t.dmTotal >= (t.likes || 0)) {
      const thr = Math.max(1, t.threads || D.threads?.length || 1);
      p1 = `Tumhara ${D.year} zyada tar baaton mein guzra — ${fmt(thr)} threads mein ${pl(t.dmTotal, 'message', 'messages')} bheje aur paaye, aur sabse zyada activity ${hourHi(D.peakHour ?? 22)}${pm ? ` par rahi, jismein ${pm} sabse busy mahina raha` : ''}.`;
    } else if (hasLikes) {
      p1 = `${D.year} ke ${fmt(D.days || 1)} dinon mein tumne ${pl(t.likes, 'like', 'likes')} diye${pm ? ` aur ${pm} sabse active mahina raha` : ''}${hasDm ? `, saath hi inbox mein ${pl(t.dmTotal, 'message', 'messages')} chale` : ''}.`;
    } else if ((D.allEvents || 0) > 0) {
      p1 = `${D.year} mein tumhare archive ne ${fmt(D.allEvents)} moments record kiye — jo chhoti chhoti aadaton ko dikhate hain.`;
    } else {
      p1 = `Is export mein ${D.year} ki kuch chuni hui yaadein hi darj hain — bas ek halka sa snapshot.`;
    }

    let p2 = '';
    if ((D.streak?.days || 0) >= 14 && D.top && !D.top.group) {
      const label = safeThread(D, D.top.name, 'ek khaas chat');
      const streakLabel = safeThread(D, D.streak.name, 'ek steady thread');
      p2 = label === streakLabel
        ? `${label} inbox ka sabse bada hissa raha, ${fmt(D.top.total)} messages aur lagatar ${fmt(D.streak.days)} din ki streak ke saath.`
        : `${label} inbox mein sabse aage raha, aur ${streakLabel} ke saath lagatar ${fmt(D.streak.days)} din tak baat hui.`;
    } else if (D.midnightPerson && D.midnightPerson.count >= 15) {
      const who = safeThread(D, D.midnightPerson.name, 'ek regular thread');
      p2 = `Raat 12 se 4 baje ke beech ${who} ke saath ${fmt(D.midnightPerson.count)} late-night messages chale.`;
    } else if ((D.reelsTraded || 0) >= 30) {
      p2 = `Feed bhi chalta raha — poore saal mein ${fmt(D.reelsTraded)} reels idhar se udhar forward huin.`;
    } else if (D.top && D.top.total >= 20) {
      const label = safeThread(D, D.top.name, 'ek conversation');
      p2 = `${label} mein tumhare saal ke ${pl(D.top.total, 'message', 'messages')} record hue.`;
    } else if ((t.saved || 0) >= 15) {
      p2 = `Raaste mein tumne ${pl(t.saved, 'post', 'posts')} save karke rakh li taaki baad mein dekh sako.`;
    }

    let p3 = '';
    if (D.comeback && D.comeback.gapDays >= 30) {
      const who = safeThread(D, D.comeback.name, 'ek purani baat');
      const retMo = MONTHS_ARR[D.comeback.returnedMonth] || 'baad ke mahinon';
      p3 = `${fmt(D.comeback.gapDays)} shaant dinon ke baad, ${who} ${retMo} mein phir se active hui.`;
    } else if (D.emoji?.dm?.[0] && (t.stories || 0) >= 8) {
      p3 = `${D.emoji.dm[0].e} tumhara sabse pasandida reaction raha, aur tumne ${pl(t.stories, 'story', 'stories')} bhi share kin.`;
    } else if ((t.saved || 0) >= 25 && !p2.includes('save')) {
      p3 = `Chupke se ${fmt(t.saved)} pasandida posts tumhare bookmarks mein jama hoti gaye.`;
    } else if ((t.stories || 0) >= 10) {
      p3 = `Apne feed par tumne poore saal mein ${pl(t.stories, 'story', 'stories')} share ki.`;
    }

    return {
      greeting: 'Tumhare saal ke naam,',
      paragraphs: [p1, p2, p3].filter(Boolean),
      closing: [
        'In sab numbers ke peeche ek poora saal tha jo sirf tumhara tha.',
        'Aur yeh sirf woh hissa hai jo tumhari screen ko yaad raha.',
        '— ScrollBack',
      ],
    };
  }

  let p1 = '';
  if (hasDm && t.dmTotal >= (t.likes || 0)) {
    const thr = Math.max(1, t.threads || D.threads?.length || 1);
    p1 = `Your ${D.year} lived largely in conversation — ${pl(t.dmTotal, 'message', 'messages')} across ${pl(thr, 'thread', 'threads')}, peaking around ${hourText(D.peakHour ?? 22)}${pm ? ` with ${pm} as your busiest month` : ''}.`;
  } else if (hasLikes) {
    p1 = `Across ${pl(D.days || 1, 'day', 'days')} in ${D.year}, you tapped through ${pl(t.likes, 'like', 'likes')}${pm ? `, reaching your busiest rhythm in ${pm}` : ''}${hasDm ? ` alongside ${pl(t.dmTotal, 'message', 'messages')} in your inbox` : ''}.`;
  } else if ((D.allEvents || 0) > 0) {
    p1 = `Across ${D.year}, your archive captured ${pl(D.allEvents, 'recorded moment', 'recorded moments')} — quiet traces of what caught your eye and how you spent time online.`;
  } else {
    p1 = `Your ${D.year} left only a light footprint in this export, a brief snapshot of the moments that were saved.`;
  }

  let p2 = '';
  if ((D.streak?.days || 0) >= 14 && D.top && !D.top.group) {
    const label = safeThread(D, D.top.name, 'one direct thread');
    const streakLabel = safeThread(D, D.streak.name, 'your steadier chat');
    p2 = label === streakLabel
      ? `${label} anchored your year with ${pl(D.top.total, 'message', 'messages')} and a ${pl(D.streak.days, 'consecutive day', 'consecutive days')} run.`
      : `${label} held the busiest corner of your inbox, while ${streakLabel} ran for ${pl(D.streak.days, 'consecutive day', 'consecutive days')}.`;
  } else if (D.midnightPerson && D.midnightPerson.count >= 15) {
    const who = safeThread(D, D.midnightPerson.name, 'one recurring thread');
    p2 = `Between midnight and 4 AM, ${who} stayed active across ${pl(D.midnightPerson.count, 'late-night exchange', 'late-night exchanges')}.`;
  } else if ((D.reelsTraded || 0) >= 30) {
    p2 = `You also kept the feed moving in motion, passing ${pl(D.reelsTraded, 'reel', 'reels')} back and forth through the inbox.`;
  } else if (D.top && D.top.total >= 20) {
    const label = safeThread(D, D.top.name, 'one conversation');
    p2 = `${label} carried the largest share of your chats at ${pl(D.top.total, 'message', 'messages')}.`;
  } else if ((t.saved || 0) >= 15) {
    p2 = `Along the way, you tucked away ${pl(t.saved, 'saved post', 'saved posts')} to revisit later.`;
  }

  let p3 = '';
  if (D.comeback && D.comeback.gapDays >= 30) {
    const who = safeThread(D, D.comeback.name, 'an earlier conversation');
    const retMo = MONTHS_ARR[D.comeback.returnedMonth] || 'later in the year';
    p3 = `After ${pl(D.comeback.gapDays, 'quiet day', 'quiet days')}, ${who} picked back up in ${retMo}.`;
  } else if (D.unexpected && !p2.includes('reel') && (D.reelsTraded || 0) >= 20) {
    p3 = `You traded ${pl(D.reelsTraded, 'reel', 'reels')}, while late-year conversations found fresh momentum.`;
  } else if (D.emoji?.dm?.[0] && (t.stories || 0) >= 8) {
    p3 = `${D.emoji.dm[0].e} became your most-used shorthand, while ${pl(t.stories, 'story', 'stories')} marked the frames you posted.`;
  } else if ((t.saved || 0) >= 25 && !p2.includes('saved')) {
    p3 = `Quietly, ${pl(t.saved, 'saved post', 'saved posts')} stacked up in your bookmarks.`;
  } else if ((t.stories || 0) >= 10) {
    p3 = `In your own corner of the feed, you shared ${pl(t.stories, 'story', 'stories')} across the months.`;
  }

  return {
    greeting: 'Dear you,',
    paragraphs: [p1, p2, p3].filter(Boolean),
    closing: [
      'Behind all those numbers was a year that belonged entirely to you.',
      'And this was just the part your screen remembered.',
      '— ScrollBack',
    ],
  };
}
