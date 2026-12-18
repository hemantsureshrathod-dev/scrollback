// Native device sharing (Web Share API) with two-step user-activation preservation,
// Safe to Share enforcement, and clean Instagram download fallback.
import { BRAND } from './config/brand.js';
import { tDict } from './i18n/strings.js';

export function isPublicShareOrigin(url) {
  if (!url) return false;
  try {
    const u = new URL(url);
    return (u.protocol === 'https:' || u.protocol === 'http:')
      && !/^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])$/i.test(u.hostname);
  } catch {
    return false;
  }
}

export function detectShareSupport(nav = typeof navigator !== 'undefined' ? navigator : null, win = typeof window !== 'undefined' ? window : null) {
  const isSecure = !!(win?.isSecureContext);
  const hasShare = typeof nav?.share === 'function';
  const hasCanShare = typeof nav?.canShare === 'function';
  const testFile = (mime) => {
    if (!isSecure || !hasShare || !hasCanShare || typeof File === 'undefined') return false;
    try {
      return !!nav.canShare({ files: [new File([new Uint8Array(1)], mime.startsWith('video/') ? 'scrollback.mp4' : 'scrollback.png', { type: mime })] });
    } catch {
      return false;
    }
  };
  return {
    isSecure,
    hasShare,
    hasCanShare,
    canSharePng: testFile('image/png'),
    canShareMp4: testFile('video/mp4'),
  };
}

export async function openShareModal({
  title = `${BRAND.name} ’26`,
  fileName = 'scrollback-2026.png',
  mime = 'image/png',
  isSafe = true,
  lang = 'en',
  prepareFile,
  onDownload,
  onDone,
} = {}) {
  const UI = tDict(lang).ui;
  const SH = UI.nativeShare;
  const support = detectShareSupport();
  const canShareKind = mime.startsWith('video/') ? support.canShareMp4 : support.canSharePng;
  const publicLink = isPublicShareOrigin(BRAND.publicUrl) ? BRAND.publicUrl : '';

  const dlg = document.createElement('dialog');
  dlg.className = 'lic-dlg share-dlg';
  dlg.setAttribute('aria-labelledby', 'shareDlgTitle');
  document.body.append(dlg);
  dlg.addEventListener('keydown', (e) => e.stopPropagation(), true);
  dlg.addEventListener('pointerdown', (e) => e.stopPropagation());
  dlg.addEventListener('pointerup', (e) => e.stopPropagation());

  dlg.innerHTML = `
    <div class="lic-in">
      <div class="lic-top">
        <h2 id="shareDlgTitle">${SH.title}</h2>
        <button type="button" class="lic-close" data-close aria-label="${UI.close}">✕</button>
      </div>
      <div class="share-safe-pill ${isSafe ? 'is-safe' : 'is-personal'}" role="status">
        ${isSafe ? SH.safeBadge : SH.personalWarn}
      </div>
      <p class="lic-lead" id="shareMsg">${SH.preparing}</p>
      <div class="share-dlg-actions">
        <button type="button" class="sb-btn md primary" id="shareGoBtn" hidden>${SH.shareBtn}</button>
        <button type="button" class="sb-btn md ghost" id="shareDlBtn" disabled>${mime.startsWith('video/') ? UI.saveVideo : UI.saveImage}</button>
        ${publicLink ? `<button type="button" class="sb-btn sm ghost" id="shareCopyBtn">${SH.copyLink}</button>` : ''}
      </div>
      <p class="lic-sub share-dlg-note" id="shareNote">${SH.igNote}</p>
    </div>`;

  const close = () => {
    dlg.close();
    dlg.remove();
    onDone?.();
  };
  dlg.querySelector('[data-close]').onclick = close;
  dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  dlg.showModal();

  const msgEl = dlg.querySelector('#shareMsg');
  const goBtn = dlg.querySelector('#shareGoBtn');
  const dlBtn = dlg.querySelector('#shareDlBtn');
  const copyBtn = dlg.querySelector('#shareCopyBtn');

  if (copyBtn && publicLink) {
    copyBtn.onclick = async () => {
      try { await navigator.clipboard.writeText(publicLink); msgEl.textContent = SH.linkCopied; }
      catch { msgEl.textContent = publicLink; }
    };
  }

  let preparedBlob = null;
  let preparedFile = null;
  try {
    preparedBlob = await prepareFile();
    if (!preparedBlob) throw new Error('Empty export');
    preparedFile = new File([preparedBlob], fileName, { type: mime });
    dlBtn.disabled = false;

    const triggerDownload = () => {
      if (onDownload) {
        onDownload(preparedBlob, fileName);
      } else {
        const u = URL.createObjectURL(preparedBlob);
        const a = document.createElement('a');
        a.href = u;
        a.download = fileName;
        a.click();
        setTimeout(() => URL.revokeObjectURL(u), 4000);
      }
      msgEl.textContent = isSafe ? UI.dlSafe : UI.dlDone;
    };
    dlBtn.onclick = triggerDownload;

    if (canShareKind && typeof navigator.canShare === 'function' && navigator.canShare({ files: [preparedFile] })) {
      msgEl.textContent = SH.readyNative;
      goBtn.hidden = false;
      goBtn.focus();
      goBtn.onclick = async () => {
        try {
          await navigator.share({
            files: [preparedFile],
            title,
            text: `${BRAND.name} ’26 — ${BRAND.tagline}`,
          });
          msgEl.textContent = isSafe ? UI.sharedSafe : UI.sharedDone;
        } catch (err) {
          if (err?.name === 'AbortError') {
            msgEl.textContent = SH.canceled;
          } else {
            msgEl.textContent = SH.fallback;
            goBtn.hidden = true;
            dlBtn.classList.remove('ghost');
            dlBtn.classList.add('primary');
          }
        }
      };
    } else {
      msgEl.textContent = SH.fallback;
      dlBtn.classList.remove('ghost');
      dlBtn.classList.add('primary');
      dlBtn.focus();
    }
  } catch (err) {
    if (err?.name === 'AbortError') {
      msgEl.textContent = SH.canceled;
    } else {
      msgEl.textContent = SH.renderFailed;
    }
  }
}
