// Text helpers shared by the extractor. No network, no models: plain string work.

const utf8 = new TextDecoder('utf-8', { fatal: true });

// Instagram writes UTF-8 bytes as if each byte were a code point ("Ã°ÂŸÂ˜Â‚" instead of 😂).
// When every code point fits in a byte, re-read the bytes as UTF-8; anything else is left alone.
export function fix(s) {
  if (typeof s !== 'string' || !s) return s ?? '';
  let high = false;
  for (let k = 0; k < s.length; k++) {
    const c = s.charCodeAt(k);
    if (c > 255) return s;
    if (c > 127) high = true;
  }
  if (!high) return s;
  try {
    return utf8.decode(Uint8Array.from(s, (ch) => ch.charCodeAt(0)));
  } catch {
    return s;
  }
}

const PICTO = /\p{Extended_Pictographic}/u;
const graphemes = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('en', { granularity: 'grapheme' }) : null;

// every emoji in a string, whole (skin tones and joined sequences stay one emoji)
export function emojiIn(s) {
  if (!s || !PICTO.test(s)) return [];
  const out = [];
  if (graphemes) {
    for (const { segment } of graphemes.segment(s)) if (PICTO.test(segment)) out.push(segment);
  } else {
    for (const ch of s) if (PICTO.test(ch)) out.push(ch);
  }
  return out;
}
// the same emoji with and without the "show as emoji" selector count as one
export const emojiKey = (e) => e.replace(/️/g, '');

export const TAG_RE = /#([\p{L}\p{N}_]+)/gu;

// Common words in the languages Instagram users chat in most, plus chat filler.
// Short (1–2 letter) words never count, so they are not listed.
const STOP_LISTS = [
  // English + chat
  `the and but for with are was were been its this that you your our his her them they she him
   what why how when who where which there then than too also all one get got going come came know dont don't it's that's
   not did done have has had will can just like yes yeah yea nah nope okay lol lmao haha hahaha hahahaha hehe hmm
   from about out into over just really very much more some any here would could should shall might must
   sent attachment reacted message messages liked photo video reel story audio call missed
   bro bruh dude man guys yall you're i'm i'll i've can't won't didn't isn't aren't wasn't doesn't im ive ill
   thanks thank thx pls plz please sure fine good nice cool wow omg ohh ahh yup yep hey hii hiii hello`,
  // Spanish
  `que los las del por una con para como pero mas más muy sus les fue son era está esta este eso esa ese
   ya sí tambien también porque cuando donde todo nada bien jaja jajaja jajajaja`,
  // Portuguese
  `não nao uma com para por mais mas como dos das isso essa esse ele ela eles você voce tá ta né kkk kkkk kkkkk`,
  // French
  `les des une est pas que qui pour dans sur avec mais tout plus son ses vous nous elle ils mdr ptdr ça cest c'est`,
  // German
  `der die das und ist nicht ich du er sie wir ihr mit auf für ein eine den dem des sich auch noch aber`,
  // Italian
  `che non per una con del della sono come anche più ma ho hai cosa questo quello ahah ahahah`,
  // Indonesian / Malay
  `yang dan itu ini aku kamu dia ada tidak gak nggak ga udah sudah bisa juga sama aja wkwk wkwkwk`,
  // Romanised South Asian chat filler
  `machan machang aiyo aiyoo hai hain nahi nahin kya kyu kuch acha accha haan bhai yaar`,
];
export const STOP = new Set(STOP_LISTS.join(' ').split(/\s+/).filter(Boolean));

const WORD_RE = /[\p{L}\p{M}][\p{L}\p{M}']{2,}/gu;
const URL_RE = /https?:\/\/\S+|www\.\S+/gi;

// the words someone typed, lowercased, without stop words or the names in `skip`
export function wordsIn(s, skip) {
  const out = [];
  const clean = s.replace(URL_RE, ' ').toLocaleLowerCase();
  for (const m of clean.matchAll(WORD_RE)) {
    const w = m[0].replace(/^'+|'+$/g, '');
    if (w.length < 3 || STOP.has(w) || skip?.has(w)) continue;
    out.push(w);
  }
  return out;
}

// Instagram's own lines inside a chat, which nobody typed (bounded prefixes prevent backtracking)
export const SYSTEM_LINE = /^(you )?(sent an attachment|reacted [^\n]{1,32}? to your message|liked a message|unsent a message|started (a|an) (video|audio) (call|chat)|[^\n]{0,80}?(missed|ended) [^\n]{0,40}?call|changed the (group|theme|chat)|named the group|added [^\n]{1,80}? to the group|left the group|[^\n]{0,80}? sent an attachment\.?|[^\n]{0,80}? shared a (story|post|reel)|mentioned you in their story|replied to your story|reacted to your story)/i;

export const LAUGH_RE = /\b(?:ha){2,}h?\b|\blo+l+\b|\blmao+\b|😂|🤣/giu;
