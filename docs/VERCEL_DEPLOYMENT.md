# ScrollBack — Vercel Deployment Guide (Phase 09A)

> **Important:** ScrollBack is a 100% static client-side Vite application. Do **not** enable Vercel Web Analytics, Vercel Speed Insights, serverless functions, or third-party scripts.

## 1. Safe GitHub Remote Migration (Required Before Pushing)
Currently, `origin` points to the upstream Afterscroll repository (`https://github.com/salmanfaraj06/afterscroll.git`). Preserve upstream safely and point `origin` to your own new GitHub repository:

```bash
# 1. Inspect current remotes
git remote -v

# 2. Rename upstream remote so you never push to it accidentally
git remote rename origin upstream

# 3. Create an empty GitHub repository in your account, then add it as origin
git remote add origin https://github.com/<YOUR_GITHUB_USERNAME>/<YOUR_REPO_NAME>.git

# 4. Verify destination before pushing
git remote -v

# 5. Push your approved branch (or merge scrollback-development -> main first)
git checkout -b main
git push -u origin main
```

## 2. Recommended Vercel Project Settings
Import your GitHub repository in the Vercel Dashboard with:
- **Framework Preset:** `Vite`
- **Root Directory:** `.` (repository root)
- **Install Command:** `npm ci`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Node.js Version:** `20.x` or `22.x` / `24.x` (tested locally on `v24.22.1`)
- **Production Branch:** `main` (or `scrollback-development` if deploying directly from dev)
- **Environment Variables:** None required initially. Once your final custom domain or `.vercel.app` production URL is decided, optionally set:
  - `VITE_PUBLIC_URL` = `https://<YOUR_PRODUCTION_DOMAIN>` (public build-time variable used only for `Copy ScrollBack link` and watermark host; never add secrets).

## 3. Security Headers (`vercel.json` vs `public/_headers`)
Vercel uses [vercel.json](file:///c:/Users/Hemant%20Rathod/Desktop/Scrollback/vercel.json) (not `public/_headers`, which is retained for Cloudflare Pages portability):
- **Content-Security-Policy:** `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' data:; connect-src 'self' blob: data:; media-src 'self' blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'`
  - *Narrow `'unsafe-inline'` in `style-src`*: Required only for dynamic `style="..."` bar widths/animation durations and `html-to-image` inline computed styles. Zero `'unsafe-eval'` or inline scripts.
- **Strict-Transport-Security:** `max-age=63072000; includeSubDomains; preload`
- **X-Content-Type-Options:** `nosniff`
- **Referrer-Policy:** `strict-origin-when-cross-origin`
- **Permissions-Policy:** `camera=(), microphone=(), geolocation=(), interest-cohort=()` (leaves `web-share` enabled).

## 4. Vercel Account Checks & Privacy Notes
- Keep **Vercel Web Analytics** and **Vercel Speed Insights** **disabled**.
- Check **Vercel Deployment Protection** if you want preview deployments restricted to your account before sharing links.
- Standard HTTP access logs (IP, User-Agent, requested static URL) are handled by Vercel's edge network for initial asset delivery; Instagram archives themselves never leave the user's browser.
- Once your final domain is assigned, update `<link rel="canonical">` and absolute `og:image` / `twitter:image` URLs in [index.html](file:///c:/Users/Hemant%20Rathod/Desktop/Scrollback/index.html) and set `VITE_PUBLIC_URL`.

## 5. Rollback & Usage Monitoring
- **Instant Rollback:** In Vercel Dashboard → *Deployments*, select the previous verified deployment → **Promote to Production**.
- **Monitoring:** Check Vercel Bandwidth/Build usage in *Usage* (static assets only; zero function invocations).
