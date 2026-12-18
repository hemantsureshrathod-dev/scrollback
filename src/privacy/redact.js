// Safe to Share Mode: creates a redacted copy of derived report data D so personal
// identifiers, private quotes, photos, handles, and search queries are removed from
// the actual rendered DOM, PNG exports, MP4 video frames, and downloaded filenames.

import { persona } from '../persona.js';
import { computeAwards } from '../awards.js';
import { composeLetter } from '../letter.js';

export function safeFileStem(D, safeMode) {
  if (safeMode) return `scrollback-${D.year}`;
  const handle = (D.profile?.username || 'me').replace(/[^\w.-]/g, '') || 'me';
  return `scrollback-${D.year}-${handle}`;
}

export function redactData(D) {
  if (!D) return D;
  const R = structuredClone(D);

  // 1. Profile identity & photograph
  if (R.profile) {
    R.profile.username = 'private';
    R.profile.name = 'You';
    R.profile.bio = '';
    R.profile.avatar = null;
  }
  R._avatarUri = null;
  R._redacted = true;

  // 2. Consistent anonymization of chat & group names
  const chatMap = new Map();
  let friendN = 0;
  let groupN = 0;
  const aliasChat = (name, isGroup) => {
    const key = String(name || '').trim();
    if (!key) return isGroup ? 'Group chat' : 'Friend';
    if (!chatMap.has(key)) {
      chatMap.set(key, isGroup ? `Group ${++groupN}` : `Friend ${++friendN}`);
    }
    return chatMap.get(key);
  };

  for (const th of R.threads || []) {
    th.name = aliasChat(th.name, !!th.group);
  }
  if (R.top) R.top.name = aliasChat(R.top.name, !!R.top.group);
  if (R.replyChat) R.replyChat.name = aliasChat(R.replyChat.name, !!R.replyChat.group);
  if (R.reelThread) R.reelThread.name = aliasChat(R.reelThread.name, !!R.reelThread.group);
  if (R.reelPartner) R.reelPartner.name = aliasChat(R.reelPartner.name, !!R.reelPartner.group);
  if (R.midnightPerson) R.midnightPerson.name = aliasChat(R.midnightPerson.name, false);
  if (R.wentQuiet) R.wentQuiet.name = aliasChat(R.wentQuiet.name, false);
  if (R.unexpected) R.unexpected.name = aliasChat(R.unexpected.name, false);
  if (R.comeback) R.comeback.name = aliasChat(R.comeback.name, false);
  if (R.streak) R.streak.name = aliasChat(R.streak.name, !!R.streak.group);
  if (R.funniest) R.funniest.name = aliasChat(R.funniest.name, !!R.funniest.group);

  // 3. Consistent anonymization of creator handles
  const creatorMap = new Map();
  let creatorN = 0;
  const aliasHandle = (handle) => {
    const key = String(handle || '').trim();
    if (!key) return 'creator';
    if (!creatorMap.has(key)) creatorMap.set(key, `creator.${++creatorN}`);
    return creatorMap.get(key);
  };
  if (R.creators) {
    for (const k of ['liked', 'watched', 'saved', 'stories', 'storyLiked']) {
      for (const item of R.creators[k] || []) item.handle = aliasHandle(item.handle);
    }
    if (R.creators.loyal) R.creators.loyal.handle = aliasHandle(R.creators.loyal.handle);
  }

  // 4. Private message quotations & potentially identifying chat words
  if (R.firstMessage) R.firstMessage.text = 'Private message hidden';
  if (R.first) {
    R.first.text = 'Private message hidden';
    R.first.redacted = true;
  }
  R.words = [];
  R.vocabEvolution = [];

  // 5. Search queries
  if (Array.isArray(R.searches)) R.searches = R.searches.map((_, i) => `Search query ${i + 1}`);
  if (Array.isArray(R.searchesClean)) R.searchesClean = R.searchesClean.map((_, i) => `Search query ${i + 1}`);

  // 6. Personal photographs & captions
  R.storyMedia = [];
  R.images = [];
  if (Array.isArray(R.posts)) {
    R.posts = R.posts.map((p) => ({
      ...p,
      uris: [],
      images: [],
      caption: p.caption ? 'Caption hidden' : '',
    }));
  }

  // 7. Geographic locations & visited domains
  R.places = [];
  R.linkDomains = [];

  // 8. Recompute archetype, awards, and year-end letter in active language against redacted names/handles
  const lang = R._lang || 'en';
  R.archetype = persona(R, lang);
  R.traits = R.archetype.traits;
  R.awards = computeAwards(R, lang);
  R.letter = composeLetter(R, lang);

  return R;
}
