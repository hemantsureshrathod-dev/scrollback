import { tDict, resolveLang, fmt } from '../i18n/strings.js';

const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const hourLabel = (h) => (h === 0 ? '12 AM' : h < 12 ? `${h} AM` : h === 12 ? '12 PM' : `${h - 12} PM`);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const POSTER_LAYOUTS = ['numbers', 'personality', 'memory'];

export const POSTER_METRICS = [
  { id: 'likes', available: (D) => (D.totals?.likes || 0) > 0, value: (D) => fmt(D.totals.likes) },
  { id: 'dmTotal', available: (D) => (D.totals?.dmTotal || 0) > 0, value: (D) => fmt(D.totals.dmTotal) },
  { id: 'reelsTraded', available: (D) => (D.reelsTraded || 0) > 0, value: (D) => fmt(D.reelsTraded) },
  { id: 'textAge', available: (D) => !!D.textAge && D.textAge.top?.length >= 2, value: (D) => `${D.textAge.age}<span class="gen">${esc(D.textAge.gen)}</span>` },
  { id: 'peakHour', available: (D) => (D.allEvents || 0) >= 100, value: (D) => hourLabel(D.peakHour) },
  { id: 'peakMonth', available: (D) => !!D.peakMonth?.all, value: (D) => MONTHS_LONG[MONTHS.indexOf(D.peakMonth.m)] || esc(D.peakMonth.m) },
  { id: 'topEmoji', available: (D) => !!D.emoji?.dm?.[0], value: (D) => `${esc(D.emoji.dm[0].e)} ×${fmt(D.emoji.dm[0].count)}` },
  { id: 'streak', available: (D) => (D.streak?.days || 0) >= 3, value: (D, lang) => `${fmt(D.streak.days)}${lang === 'hi' ? ' din' : 'd'}` },
  { id: 'stories', available: (D) => (D.totals?.stories || 0) > 0, value: (D) => fmt(D.totals.stories) },
  { id: 'saved', available: (D) => (D.totals?.saved || 0) > 0, value: (D) => fmt(D.totals.saved) },
  { id: 'topCreator', available: (D) => !!D.creators?.liked?.[0], value: (D) => `@${esc(D.creators.liked[0].handle)}` },
  { id: 'posts', available: (D) => (D.totals?.posts || 0) > 0, value: (D) => fmt(D.totals.posts) },
  { id: 'comments', available: (D) => (D.totals?.comments || 0) > 0, value: (D) => fmt(D.totals.comments) },
  { id: 'followers', available: (D) => (D.profile?.followers || 0) > 0, value: (D) => fmt(D.profile.followers) },
];

export function resolvePosterLayout(layout) {
  return POSTER_LAYOUTS.includes(layout) ? layout : 'numbers';
}

export function availablePosterMetrics(D, lang = 'en') {
  const L = resolveLang(lang);
  const labels = tDict(L).posterMetrics;
  return POSTER_METRICS
    .filter((m) => { try { return m.available(D); } catch { return false; } })
    .map((m) => ({ id: m.id, label: labels[m.id] || m.id, htmlValue: m.value(D, L) }));
}

export function resolvePosterSelection(D, custom = {}, lang = 'en') {
  const L = resolveLang(lang);
  const layout = resolvePosterLayout(custom?.layout);
  const layoutMeta = tDict(L).posterLayouts[layout];
  const max = layoutMeta.max;
  const avail = availablePosterMetrics(D, L);
  const availMap = new Map(avail.map((m) => [m.id, m]));

  let picked = Array.isArray(custom?.metrics)
    ? custom.metrics.filter((id) => availMap.has(id))
    : [];

  // Default to even-count grid for 'numbers' when unset
  if (!picked.length) {
    const cap = layout === 'numbers' ? Math.min(max, avail.length - (avail.length % 2 || 0) || avail.length) : max;
    picked = avail.slice(0, cap).map((m) => m.id);
  }

  picked = [...new Set(picked)].slice(0, max);
  return {
    layout,
    layoutName: layoutMeta.name,
    max,
    available: avail,
    selectedIds: picked,
    items: picked.map((id) => availMap.get(id)).filter(Boolean),
  };
}

export function resolveSequence(allSlides, selectedIds) {
  if (!Array.isArray(selectedIds) || !selectedIds.length) return allSlides;
  const want = new Set(selectedIds);
  const filtered = allSlides.filter((s) => s.id === 'cover' || s.id === 'summary' || want.has(s.id));
  // Ensure at least cover + summary (never empty)
  return filtered.length >= 2 ? filtered : allSlides;
}
