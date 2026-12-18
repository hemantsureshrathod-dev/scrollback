const fmt = (n) => Math.round(n).toLocaleString('en-US');

/**
 * Compute deterministic, evidence-backed personal ScrollBack awards from
 * verified local user metrics. Never fabricates global ranks or percentiles.
 */
export function computeAwards(D) {
  const t = D.totals || {};
  const list = [];

  const midnightCount = Math.max(t.lateNightSent || 0, D.midnightPerson?.count || 0);
  if (midnightCount >= 25) {
    list.push({
      id: 'midnight',
      title: 'Midnight Messenger',
      category: 'HOURS & RHYTHM',
      evidence: t.lateNightSent >= 25
        ? `${fmt(t.lateNightSent)} DMs sent (12–4 AM)`
        : `${fmt(D.midnightPerson.count)} late-night DMs logged`,
    });
  }

  if ((t.reelsSent || 0) >= 40) {
    list.push({
      id: 'reels',
      title: 'Reel Distributor',
      category: 'MOTION & SHARING',
      evidence: `${fmt(t.reelsSent)} reels forwarded`,
    });
  }

  if ((D.streak?.days || 0) >= 14) {
    list.push({
      id: 'streak',
      title: 'Conversation Marathoner',
      category: 'INBOX CONSISTENCY',
      evidence: `${fmt(D.streak.days)}-day consecutive streak`,
    });
  }

  const emojiSum = (D.emoji?.dm || []).reduce((acc, x) => acc + (x.count || 0), 0);
  const topEmoji = D.emoji?.dm?.[0];
  if (emojiSum >= 80 && topEmoji) {
    list.push({
      id: 'emoji',
      title: 'Emoji Enthusiast',
      category: 'EXPRESSION',
      evidence: `${topEmoji.e} used ${fmt(topEmoji.count)}× in DMs`,
    });
  }

  if ((t.saved || 0) >= 60) {
    list.push({
      id: 'saver',
      title: 'Serial Saver',
      category: 'BOOKMARKS',
      evidence: `${fmt(t.saved)} posts archived`,
    });
  }

  if ((t.stories || 0) >= 15) {
    list.push({
      id: 'stories',
      title: 'Story Regular',
      category: 'PUBLISHING',
      evidence: `${fmt(t.stories)} stories shared`,
    });
  }

  if ((t.comments || 0) >= 30) {
    list.push({
      id: 'comments',
      title: 'Comment Section Regular',
      category: 'PUBLIC VOICE',
      evidence: `${fmt(t.comments)} comments posted`,
    });
  }

  if ((t.activeDays || 0) >= 180) {
    list.push({
      id: 'archivist',
      title: 'Digital Archivist',
      category: 'PRESENCE',
      evidence: `${fmt(t.activeDays)} active days logged`,
    });
  } else if ((t.musicSaved || 0) >= 15) {
    list.push({
      id: 'archivist',
      title: 'Soundtrack Collector',
      category: 'AUDIO',
      evidence: `${fmt(t.musicSaved)} tracks bookmarked`,
    });
  }

  return list.slice(0, 4);
}
