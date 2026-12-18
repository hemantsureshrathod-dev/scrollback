// Centralized ScrollBack brand, attribution, and public-URL configuration.
// Keep publicUrl empty ('') until the final production domain is decided.

export const BRAND = {
  name: 'ScrollBack',
  slug: 'scrollback',
  edition: '2026 Edition',
  tagline: 'Your year. Beyond the feed.',
  description: 'A privacy-first, personalized year-in-review experience built from your Instagram data.',
  creator: 'Hemant Rathod',
  creatorHandle: '@mindofhemant',
  creatorLine: 'Designed & developed by Hemant Rathod',
  publicUrl: '',
  upstream: {
    name: 'Afterscroll',
    author: 'Salman Faraj',
    license: 'MIT License',
    repo: 'https://github.com/salmanfaraj06/afterscroll',
    acknowledgment: 'Built upon the open-source Afterscroll project by Salman Faraj (MIT License).',
  },
};

export function publicShareUrl() {
  if (BRAND.publicUrl) return BRAND.publicUrl;
  if (typeof window !== 'undefined' && window.location) {
    return `${window.location.origin}${window.location.pathname}`;
  }
  return '';
}

export function watermarkLabel() {
  if (BRAND.publicUrl) {
    try {
      return new URL(BRAND.publicUrl).host;
    } catch {
      return BRAND.name;
    }
  }
  return BRAND.name;
}
