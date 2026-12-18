# ScrollBack — Browser Compatibility Matrix (Phase 08)

> **Testing Distinction:** Desktop Chrome and Desktop Edge were executed via isolated headless CDP automation against the production build (`vite preview`). Mobile widths (`320px`–`430px`) were verified via DevTools device emulation; **physical mobile devices, Safari, Firefox, and Instagram's in-app browser have not yet been tested.**

| Environment | Method | Worker | PNG Export | MP4 (WebCodecs) | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Desktop Chrome** (Windows) | Headless CDP (isolated profile) | Verified (`/assets/worker-*.js`) | Verified (`Downloaded (Safe to Share)`) | `VideoEncoder` detected (`true`); full encode pending manual check | **Automated Pass** |
| **Desktop Edge** (Windows) | Headless CDP (isolated profile) | Verified (`/assets/worker-*.js`) | Verified (`Downloaded (Safe to Share)`) | `VideoEncoder` detected (`true`); full encode pending manual check | **Automated Pass** |
| **Mobile Emulation** (`320px`–`430px`) | Chrome & Edge DevTools emulation | Verified | Verified | N/A (emulated) | **Automated Pass (Layout)** |
| **Desktop Firefox / Safari** | Not tested | Fallback ready if Worker restricted | Supported via `html-to-image` | Varies (fallback to PNG) | **Pending Manual QA** |
| **Android Chrome / Brave (Physical)** | Not tested | Expected supported | Supported | Device-dependent (`VideoEncoder`) | **Pending Physical QA** |
| **iOS Safari (Physical)** | Not tested | Expected supported | Supported (may use Share sheet) | Often unavailable; PNG fallback shown | **Pending Physical QA** |
| **Instagram In-App Browser** | Static detection banner (`#inapp`) | Restricted / unreliable downloads | Unreliable in WebView | Unavailable | **Unsupported — Guide User to Safari/Chrome** |
