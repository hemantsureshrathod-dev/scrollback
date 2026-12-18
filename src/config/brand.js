// Centralized ScrollBack brand, attribution, and public-URL configuration.
// Keep publicUrl empty ('') until the final production domain is decided,
// or set VITE_PUBLIC_URL at build time once Vercel assigns a production domain.

export function normalizePublicHttpsUrl(raw) {
  if (!raw || typeof raw !== 'string') return '';
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'https:') return '';
    if (!u.hostname || /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])$/i.test(u.hostname)) return '';
    return u.origin + (u.pathname === '/' ? '' : u.pathname.replace(/\/+$/, ''));
  } catch {
    return '';
  }
}

const ENV_PUBLIC_URL = normalizePublicHttpsUrl((typeof import.meta !== 'undefined' && import.meta.env?.VITE_PUBLIC_URL) || '');

export const BRAND = {
  name: 'ScrollBack',
  slug: 'scrollback',
  edition: '2026 Edition',
  tagline: 'Your year. Beyond the feed.',
  description: 'Discover your Instagram year through the posts you liked, creators you loved, moments you saved and more. Your year. Your data. Your choice.',
  creator: 'Hemant Rathod',
  creatorHandle: '@mindofhemant',
  creatorLine: 'Designed & developed by Hemant Rathod',
  publicUrl: ENV_PUBLIC_URL,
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
