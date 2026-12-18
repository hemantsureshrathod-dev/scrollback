export const DEFAULT_THEME_ID = 'editorial';

export const THEMES = {
  editorial: {
    id: 'editorial',
    number: '01',
    name: { en: 'The Editorial Edition', hi: 'The Editorial Edition' },
    tagline: {
      en: 'Swiss grids, bold numerals, and warm ivory print energy.',
      hi: 'Crisp Swiss grids, bold numbers aur warm ivory vibe.',
    },
    palette: ['#F5F1E8', '#111111', '#B7A1FF', '#D7F568', '#FF8075'],
    chartColors: {
      bg: '#F5F1E8',
      fg: '#111111',
      accent: '#382477',
      highlight: '#D7F568',
      nightArc: '#B7A1FF',
    },
    preview: {
      stat: '41',
      unit: { en: 'day streak', hi: 'din ki streak' },
      note: { en: 'Bold Helvetica numerals · High contrast', hi: 'Oversized bold type · Print contrast' },
    },
  },
  'after-hours': {
    id: 'after-hours',
    number: '02',
    name: { en: 'After Hours', hi: 'After Hours' },
    tagline: {
      en: 'Obsidian cinema, cool ice-blue highlights, late-night rhythm.',
      hi: 'Late-night cinema mood, cool ice-blue aur violet accents.',
    },
    palette: ['#0C0D12', '#141827', '#F2EEE7', '#A78BFA', '#8CD8FF', '#F29CA3'],
    chartColors: {
      bg: '#0C0D12',
      fg: '#F2EEE7',
      accent: '#8CD8FF',
      highlight: '#A78BFA',
      nightArc: '#8CD8FF',
    },
    preview: {
      stat: '164',
      unit: { en: 'midnight msgs', hi: 'raat ke msgs' },
      note: { en: 'Restrained nocturnal framing · Soft ivory', hi: 'Cinematic dark mode · Restrained glow' },
    },
  },
  'memory-book': {
    id: 'memory-book',
    number: '03',
    name: { en: 'The Memory Book', hi: 'The Memory Book' },
    tagline: {
      en: 'Warm paper cream, terracotta ink, and heirloom serif warmth.',
      hi: 'Warm paper cream, terracotta rang aur diary jaisa feel.',
    },
    palette: ['#F7EBD8', '#342923', '#C96C52', '#D9A3A3', '#8A9672', '#DDB96C'],
    chartColors: {
      bg: '#F7EBD8',
      fg: '#342923',
      accent: '#C96C52',
      highlight: '#DDB96C',
      nightArc: '#C96C52',
    },
    preview: {
      stat: '94',
      unit: { en: 'keepsake frames', hi: 'yaadgaar moments' },
      note: { en: 'Printed diary grain · Serif emphasis', hi: 'Archival diary texture · Warm serif' },
    },
  },
};

export const THEME_LIST = Object.values(THEMES);

export function resolveTheme(id) {
  if (typeof id === 'string' && Object.hasOwn(THEMES, id)) return THEMES[id];
  return THEMES[DEFAULT_THEME_ID];
}

export function applyEdition(node, themeId) {
  const theme = resolveTheme(themeId);
  if (node?.dataset) node.dataset.edition = theme.id;
  return theme;
}
