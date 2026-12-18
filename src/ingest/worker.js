// Dedicated ScrollBack Web Worker: performs central-directory inspection, selective ZIP
// decompression, JSON parsing, Content Only / Full Experience enforcement, and statistical
// aggregation off the main UI thread. Raw archives & messages never cross back to the UI thread.

import { zipSource, fileSource } from './source.js';
import {
  ANALYSIS_MODES,
  resolveAnalysisMode,
  load,
  years as yearsOf,
  defaultYear,
  summarize,
  extractMediaBlobs,
} from './extract.js';

let raw = null;
let activeCtl = null;
let activeSession = 0;

async function resetSession() {
  activeCtl?.abort();
  activeCtl = null;
  const prev = raw;
  raw = null;
  try { await prev?.src?.close?.(); } catch { /* ignore */ }
}

self.addEventListener('message', async (ev) => {
  const msg = ev.data || {};
  const { type, sessionId } = msg;

  if (type === 'cancel' || type === 'close') {
    if (!sessionId || sessionId === activeSession) {
      await resetSession();
    }
    return;
  }

  if (type === 'ingest') {
    await resetSession();
    activeSession = sessionId;
    const ctl = new AbortController();
    activeCtl = ctl;

    // Independent worker-side validation: invalid or missing modes strictly default to Content Only
    const mode = resolveAnalysisMode(msg.analysisMode);
    const tz = msg.tz || 'UTC';
    const progress = (p) => {
      if (ctl.signal.aborted || sessionId !== activeSession) return;
      self.postMessage({ type: 'progress', sessionId, mode, ...p });
    };

    try {
      progress({ step: 'open', frac: 0 });
      const zips = (msg.files || []).filter((f) => /\.zip$/i.test(f.name) || /zip/.test(f.type));
      let src;
      if (zips.length) {
        try {
          src = await zipSource(zips, { signal: ctl.signal });
        } catch (err) {
          if (err?.name === 'AbortError') return;
          throw Object.assign(new Error(err?.message || 'ZIP error'), { code: err?.code || 'zip' });
        }
      } else {
        const items = msg.items || (msg.files || []).map((file) => ({ path: file.name, file }));
        src = fileSource(items);
      }

      raw = await load(src, progress, { analysisMode: mode, signal: ctl.signal });
      if (ctl.signal.aborted || sessionId !== activeSession) return;

      if (mode === ANALYSIS_MODES.CONTENT_ONLY) {
        progress({ step: 'messages', skipped: raw.skippedMessages, frac: 1 });
      }
      progress({ step: 'count', frac: 0.4 });

      const ys = yearsOf(raw, tz).filter((y) => y.n >= 20);
      if (!ys.length) {
        self.postMessage({
          type: 'empty',
          sessionId,
          code: mode === ANALYSIS_MODES.CONTENT_ONLY && raw.skippedMessages > 0 ? 'messagesOnly' : 'thin',
        });
        return;
      }

      const year = defaultYear(raw, tz);
      const data = summarize(raw, { year, tz, analysisMode: mode });
      progress({ step: 'photos', frac: 0.2 });
      const mediaMap = await extractMediaBlobs(raw, data, { signal: ctl.signal });
      if (ctl.signal.aborted || sessionId !== activeSession) return;

      progress({ step: 'photos', frac: 1 });
      // Transfer ONLY compact derived summary + requested non-message image Blobs (never raw messages)
      self.postMessage({
        type: 'ready',
        sessionId,
        years: ys.map((y) => y.year),
        year,
        data,
        media: [...mediaMap.entries()],
      });
    } catch (err) {
      if (err?.name === 'AbortError' || ctl.signal.aborted || sessionId !== activeSession) return;
      self.postMessage({
        type: 'error',
        sessionId,
        code: err?.code || 'crash',
        message: String(err?.message || 'Processing failed'),
      });
    }
    return;
  }

  if (type === 'summarize') {
    if (!raw || sessionId !== activeSession) return;
    const mode = resolveAnalysisMode(msg.analysisMode);
    if (mode === ANALYSIS_MODES.FULL && raw.analysisMode !== ANALYSIS_MODES.FULL) {
      self.postMessage({ type: 'error', sessionId, reqId: msg.reqId, code: 'reingest_required' });
      return;
    }
    activeCtl?.abort();
    const ctl = new AbortController();
    activeCtl = ctl;
    try {
      const data = summarize(raw, { year: msg.year, tz: msg.tz || 'UTC', analysisMode: mode });
      const mediaMap = await extractMediaBlobs(raw, data, { signal: ctl.signal });
      if (ctl.signal.aborted || sessionId !== activeSession) return;
      self.postMessage({
        type: 'yearReady',
        sessionId,
        reqId: msg.reqId,
        year: msg.year,
        data,
        media: [...mediaMap.entries()],
      });
    } catch (err) {
      if (err?.name === 'AbortError' || ctl.signal.aborted) return;
      self.postMessage({ type: 'error', sessionId, reqId: msg.reqId, code: err?.code || 'crash' });
    }
  }
});
