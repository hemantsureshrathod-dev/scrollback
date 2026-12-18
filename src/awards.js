import { tDict, resolveLang } from './i18n/strings.js';

/**
 * Compute deterministic, evidence-backed personal ScrollBack awards from
 * verified local user metrics. Never fabricates global ranks or percentiles.
 */
export function computeAwards(D, lang = 'en') {
  const L = resolveLang(lang);
  const A = tDict(L).awards;
  const t = D.totals || {};
  const list = [];

  const midnightCount = Math.max(t.lateNightSent || 0, D.midnightPerson?.count || 0);
  if (midnightCount >= 25) {
    list.push({
      id: 'midnight',
      title: A.midnight.title,
      category: A.midnight.cat,
      evidence: t.lateNightSent >= 25 ? A.midnight.evDms(t.lateNightSent) : A.midnight.evLogs(D.midnightPerson.count),
    });
  }

  if ((t.reelsSent || 0) >= 40) {
    list.push({
      id: 'reels',
      title: A.reels.title,
      category: A.reels.cat,
      evidence: A.reels.ev(t.reelsSent),
    });
  }

  if ((D.streak?.days || 0) >= 14) {
    list.push({
      id: 'streak',
      title: A.streak.title,
      category: A.streak.cat,
      evidence: A.streak.ev(D.streak.days),
    });
  }

  const emojiSum = (D.emoji?.dm || []).reduce((acc, x) => acc + (x.count || 0), 0);
  const topEmoji = D.emoji?.dm?.[0];
  if (emojiSum >= 80 && topEmoji) {
    list.push({
      id: 'emoji',
      title: A.emoji.title,
      category: A.emoji.cat,
      evidence: A.emoji.ev(topEmoji.e, topEmoji.count),
    });
  }

  if ((t.saved || 0) >= 60) {
    list.push({
      id: 'saver',
      title: A.saver.title,
      category: A.saver.cat,
      evidence: A.saver.ev(t.saved),
    });
  }

  if ((t.stories || 0) >= 15) {
    list.push({
      id: 'stories',
      title: A.stories.title,
      category: A.stories.cat,
      evidence: A.stories.ev(t.stories),
    });
  }

  if ((t.comments || 0) >= 30) {
    list.push({
      id: 'comments',
      title: A.comments.title,
      category: A.comments.cat,
      evidence: A.comments.ev(t.comments),
    });
  }

  if ((t.activeDays || 0) >= 180) {
    list.push({
      id: 'archivist',
      title: A.archivist.title,
      category: A.archivist.cat,
      evidence: A.archivist.evDays(t.activeDays),
    });
  } else if ((t.musicSaved || 0) >= 15) {
    list.push({
      id: 'archivist',
      title: A.archivist.titleAudio,
      category: A.archivist.catAudio,
      evidence: A.archivist.evAudio(t.musicSaved),
    });
  }

  return list.slice(0, 4);
}
