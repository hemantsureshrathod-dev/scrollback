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

/**
 * Inherently shareable year-end letter generator.
 * NEVER includes conversation partner names, usernames, message excerpts,
 * search queries, or personal vocabulary — regardless of Safe to Share state.
 * Content Only mode reads strictly non-message statistics; Full Experience
 * uses only anonymous aggregate messaging patterns.
 */
export function composeLetter(D, lang = 'en') {
  const L = resolveLang(lang);
  const t = D.totals || {};
  const allowMessages = D.analysisMode !== 'content-only' && (t.dmTotal || 0) > 0;
  const pm = D.peakMonth?.m ? (MONTHS_FULL[D.peakMonth.m] || D.peakMonth.m) : '';
  const hasLikes = (t.likes || 0) >= 20;

  if (L === 'hi') {
    let p1 = '';
    if (allowMessages && t.dmTotal >= (t.likes || 0)) {
      const thr = Math.max(1, t.threads || D.threads?.length || 1);
      p1 = `Tumhara ${D.year} zyada tar baaton mein guzra — ${pl(thr, 'thread', 'threads')} mein ${pl(t.dmTotal, 'message', 'messages')} chale, aur sabse zyada activity ${hourHi(D.peakHour ?? 22)}${pm ? ` par rahi jismein ${pm} sabse active mahina raha` : ''}.`;
    } else if (hasLikes) {
      p1 = `${D.year} ke ${pl(D.days || 1, 'day', 'days')} mein tumne ${pl(t.likes, 'like', 'likes')} diye${pm ? ` aur ${pm} sabse tez mahina raha` : ''}${D.allEvents >= 100 ? `, peak time ${hourHi(D.peakHour ?? 22)} ke aaspaas` : ''}.`;
    } else if ((D.allEvents || 0) > 0) {
      p1 = `${D.year} mein tumhare archive ne ${pl(D.allEvents, 'recorded moment', 'recorded moments')} darj kiye — chhoti chhoti aadaton ki ek shant tasveer.`;
    } else {
      p1 = `Is export mein ${D.year} ki kuch chuni hui jhalakiyan hi darj hain — bas ek halka sa snapshot.`;
    }

    let p2 = '';
    if (allowMessages && (D.streak?.days || 0) >= 14) {
      p2 = `Inbox mein ek thread lagatar ${pl(D.streak.days, 'day', 'days')} tak active raha${(D.reelsTraded || 0) >= 30 ? `, jabki poore saal ${pl(D.reelsTraded, 'reel', 'reels')} forward huin` : ''}.`;
    } else if (allowMessages && (D.reelsTraded || 0) >= 30) {
      p2 = `Baaton ke saath reels bhi chaltin rahin — ${pl(D.reelsTraded, 'reel', 'reels')} inbox mein exchange huin.`;
    } else if ((t.saved || 0) >= 25 && (t.stories || 0) >= 10) {
      p2 = `Tumne ${pl(t.saved, 'post', 'posts')} baad ke liye save kar rakhin aur apni feed par ${pl(t.stories, 'story', 'stories')} share kin.`;
    } else if ((t.saved || 0) >= 20) {
      p2 = `Scroll karte waqt jo cheezein kaam ki lagin, unmein se ${pl(t.saved, 'post', 'posts')} tumne bookmark kar lin.`;
    } else if ((t.stories || 0) >= 10) {
      p2 = `Apne feed par tumne mahinon mein ${pl(t.stories, 'story', 'stories')} share kin.`;
    }

    let p3 = '';
    if (allowMessages && D.comeback && D.comeback.gapDays >= 30) {
      const retMo = MONTHS_ARR[D.comeback.returnedMonth] || 'baad ke mahinon';
      p3 = `${pl(D.comeback.gapDays, 'quiet day', 'quiet days')} ke gap ke baad ek purani baatcheet ${retMo} mein phir shuru hui.`;
    } else if ((t.comments || 0) >= 20) {
      p3 = `Saath hi tumne sirf scroll nahi kiya, ${pl(t.comments, 'comment', 'comments')} ke zariye apni baat bhi chhodi.`;
    } else if ((t.musicSaved || 0) >= 3) {
      p3 = `Saal bhar mein ${pl(t.musicSaved, 'track', 'tracks')} bhi save hue — tumhare scroll ka apna soundtrack.`;
    } else if ((t.posts || 0) >= 1) {
      p3 = `Feed par ${pl(t.posts, 'grid post', 'grid posts')} ke zariye tumne apni chosen frames archive kin.`;
    }

    return {
      greeting: 'Dear you,',
      paragraphs: [p1, p2, p3].filter(Boolean),
      closing: [
        'In sab numbers ke peeche ek poora saal tha jo sirf tumhara tha.',
        'Aur yeh sirf woh hissa hai jo tumhari screen ko yaad raha.',
        'With love,',
        'ScrollBack.',
      ],
    };
  }

  let p1 = '';
  if (allowMessages && t.dmTotal >= (t.likes || 0)) {
    const thr = Math.max(1, t.threads || D.threads?.length || 1);
    p1 = `Your ${D.year} unfolded largely in conversation — ${pl(t.dmTotal, 'message', 'messages')} across ${pl(thr, 'thread', 'threads')}, peaking around ${hourText(D.peakHour ?? 22)}${pm ? ` with ${pm} marking your busiest month` : ''}.`;
  } else if (hasLikes) {
    p1 = `Across ${pl(D.days || 1, 'day', 'days')} in ${D.year}, you tapped through ${pl(t.likes, 'like', 'likes')}${pm ? `, reaching your busiest pace in ${pm}` : ''}${D.allEvents >= 100 ? ` and gravitating toward ${hourText(D.peakHour ?? 22)}` : ''}.`;
  } else if ((D.allEvents || 0) > 0) {
    p1 = `Across ${D.year}, your archive captured ${pl(D.allEvents, 'recorded moment', 'recorded moments')} — quiet traces of what caught your attention across the calendar.`;
  } else {
    p1 = `Your ${D.year} left only a light footprint in this export, capturing a quiet snapshot of the moments on record.`;
  }

  let p2 = '';
  if (allowMessages && (D.streak?.days || 0) >= 14) {
    p2 = `Inside the inbox, one thread kept pace for ${pl(D.streak.days, 'consecutive day', 'consecutive days')}${(D.reelsTraded || 0) >= 30 ? `, alongside ${pl(D.reelsTraded, 'reel', 'reels')} passed in motion` : ''}.`;
  } else if (allowMessages && (D.reelsTraded || 0) >= 30) {
    p2 = `You kept links moving in motion too, trading ${pl(D.reelsTraded, 'reel', 'reels')} across the year.`;
  } else if ((t.saved || 0) >= 25 && (t.stories || 0) >= 10) {
    p2 = `Along the way, you tucked away ${pl(t.saved, 'saved post', 'saved posts')} while sharing ${pl(t.stories, 'story', 'stories')} of your own.`;
  } else if ((t.saved || 0) >= 20) {
    p2 = `Quietly, ${pl(t.saved, 'saved post', 'saved posts')} accumulated in your bookmarks as things worth revisiting.`;
  } else if ((t.stories || 0) >= 10) {
    p2 = `In your corner of the feed, you posted ${pl(t.stories, 'story', 'stories')} across the months.`;
  }

  let p3 = '';
  if (allowMessages && D.comeback && D.comeback.gapDays >= 30) {
    const retMo = MONTHS_ARR[D.comeback.returnedMonth] || 'later in the year';
    p3 = `After a pause of ${pl(D.comeback.gapDays, 'day', 'days')}, a dormant thread quietly resumed in ${retMo}.`;
  } else if ((t.comments || 0) >= 20) {
    p3 = `Beyond double-taps, you left ${pl(t.comments, 'comment', 'comments')} across the posts that stood out.`;
  } else if ((t.musicSaved || 0) >= 3) {
    p3 = `Even your scroll had a backdrop, with ${pl(t.musicSaved, 'track', 'tracks')} saved along the way.`;
  } else if ((t.posts || 0) >= 1) {
    p3 = `When moments stayed on your grid, ${pl(t.posts, 'post', 'posts')} held the frame.`;
  }

  return {
    greeting: 'Dear you,',
    paragraphs: [p1, p2, p3].filter(Boolean),
    closing: [
      'Behind all those numbers was a year that belonged entirely to you.',
      'And this was just the part your screen remembered.',
      'With love,',
      'ScrollBack.',
    ],
  };
}
