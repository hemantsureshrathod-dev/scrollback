// Unified ingestion coordinator: runs inside a dedicated Web Worker in the browser
// and falls back seamlessly to an identical main-thread pipeline when Workers are
// unavailable (or when a programmatic custom `source` object is provided in tests).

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

export function createIngestClient() {
  let worker = null;
  let seq = 0;
  let yearReq = 0;
  let fallbackCtl = null;
  let fallbackRaw = null;
  let activeAbortReject = null;

  const terminateWorker = () => {
    if (worker) {
      try { worker.postMessage({ type: 'close' }); } catch { /* ignore */ }
      try { worker.terminate(); } catch { /* ignore */ }
      worker = null;
    }
  };

  const resetFallback = async () => {
    fallbackCtl?.abort();
    fallbackCtl = null;
    const prev = fallbackRaw;
    fallbackRaw = null;
    try { await prev?.src?.close?.(); } catch { /* ignore */ }
  };

  async function cancel() {
    seq++;
    const rej = activeAbortReject;
    activeAbortReject = null;
    terminateWorker();
    await resetFallback();
    rej?.(new DOMException('Canceled', 'AbortError'));
  }

  async function runFallback({ files, items, source, mode, tz, sessionId, onProgress }) {
    await resetFallback();
    const ctl = new AbortController();
    fallbackCtl = ctl;
    const report = (p) => {
      if (!ctl.signal.aborted && sessionId === seq) onProgress?.(p);
    };
    report({ step: 'open', frac: 0 });
    let src = source;
    if (!src) {
      const zips = (files || []).filter((f) => /\.zip$/i.test(f.name) || /zip/.test(f.type));
      if (zips.length) {
        try { src = await zipSource(zips, { signal: ctl.signal }); }
        catch (err) {
          if (err?.name === 'AbortError') throw err;
          throw Object.assign(new Error(err?.message || 'ZIP error'), { code: err?.code || 'zip' });
        }
      } else {
        src = fileSource(items || (files || []).map((file) => ({ path: file.name, file })));
      }
    }
    fallbackRaw = await load(src, report, { analysisMode: mode, signal: ctl.signal });
    if (ctl.signal.aborted || sessionId !== seq) throw new DOMException('Aborted', 'AbortError');
    if (mode === ANALYSIS_MODES.CONTENT_ONLY) {
      report({ step: 'messages', skipped: fallbackRaw.skippedMessages, frac: 1 });
    }
    report({ step: 'count', frac: 0.4 });
    const ys = yearsOf(fallbackRaw, tz).filter((y) => y.n >= 20);
    if (!ys.length) {
      return {
        empty: true,
        code: mode === ANALYSIS_MODES.CONTENT_ONLY && fallbackRaw.skippedMessages > 0 ? 'messagesOnly' : 'thin',
      };
    }
    const year = defaultYear(fallbackRaw, tz);
    const data = summarize(fallbackRaw, { year, tz, analysisMode: mode });
    report({ step: 'photos', frac: 0.2 });
    const mediaMap = await extractMediaBlobs(fallbackRaw, data, { signal: ctl.signal });
    if (ctl.signal.aborted || sessionId !== seq) throw new DOMException('Aborted', 'AbortError');
    report({ step: 'photos', frac: 1 });
    return {
      empty: false,
      usedWorker: false,
      years: ys.map((y) => y.year),
      year,
      data,
      media: mediaMap,
    };
  }

  async function ingest({ files, items, source, analysisMode, tz = 'UTC', onProgress }) {
    const mode = resolveAnalysisMode(analysisMode);
    const sessionId = ++seq;
    const prevRej = activeAbortReject;
    activeAbortReject = null;
    terminateWorker();
    prevRej?.(new DOMException('Superseded', 'AbortError'));
    await resetFallback();
    if (sessionId !== seq) throw new DOMException('Aborted', 'AbortError');

    // Fallback when Workers are unavailable or caller supplies a custom source mock
    if (source || typeof Worker === 'undefined') {
      return runFallback({ files, items, source, mode, tz, sessionId, onProgress });
    }

    return new Promise((resolve, reject) => {
      let settled = false;
      activeAbortReject = (err) => {
        if (!settled) { settled = true; activeAbortReject = null; reject(err); }
      };
      try {
        worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      } catch {
        // Fallback smoothly if module Worker is blocked by embedded runtime
        runFallback({ files, items, source: null, mode, tz, sessionId, onProgress }).then(
          (res) => { if (!settled) { settled = true; activeAbortReject = null; resolve(res); } },
          (err) => { if (!settled) { settled = true; activeAbortReject = null; reject(err); } },
        );
        return;
      }

      const cleanupListeners = () => {
        if (!worker) return;
        worker.onmessage = null;
        worker.onerror = null;
      };

      worker.onerror = () => {
        if (settled || sessionId !== seq) return;
        cleanupListeners();
        terminateWorker();
        // Recover seamlessly via main-thread fallback with identical permissions
        runFallback({ files, items, source: null, mode, tz, sessionId, onProgress }).then(
          (res) => { if (!settled) { settled = true; activeAbortReject = null; resolve(res); } },
          (err) => { if (!settled) { settled = true; activeAbortReject = null; reject(err); } },
        );
      };

      worker.onmessage = (ev) => {
        const msg = ev.data || {};
        if (msg.sessionId !== sessionId || sessionId !== seq || settled) return;
        if (msg.type === 'progress') {
          onProgress?.(msg);
          return;
        }
        if (msg.type === 'empty') {
          settled = true; activeAbortReject = null;
          resolve({ empty: true, code: msg.code });
          return;
        }
        if (msg.type === 'ready') {
          settled = true; activeAbortReject = null;
          resolve({
            empty: false,
            usedWorker: true,
            years: msg.years,
            year: msg.year,
            data: msg.data,
            media: new Map(msg.media || []),
          });
          return;
        }
        if (msg.type === 'error') {
          settled = true; activeAbortReject = null;
          const err = new Error(msg.message || 'Processing failed');
          err.code = msg.code || 'crash';
          reject(err);
        }
      };

      worker.postMessage({ type: 'ingest', sessionId, files, items, analysisMode: mode, tz });
    });
  }

  async function summarizeYear({ year, tz = 'UTC', analysisMode }) {
    const mode = resolveAnalysisMode(analysisMode);
    const sessionId = seq;
    const reqId = ++yearReq;
    const prevRej = activeAbortReject;
    activeAbortReject = null;
    prevRej?.(new DOMException('Superseded', 'AbortError'));
    if (fallbackRaw) {
      fallbackCtl?.abort();
      const ctl = new AbortController();
      fallbackCtl = ctl;
      const data = summarize(fallbackRaw, { year, tz, analysisMode: mode });
      const media = await extractMediaBlobs(fallbackRaw, data, { signal: ctl.signal });
      if (ctl.signal.aborted || sessionId !== seq || reqId !== yearReq) {
        throw new DOMException('Aborted', 'AbortError');
      }
      return { year, data, media };
    }
    if (!worker) throw Object.assign(new Error('No active session'), { code: 'reingest_required' });
    return new Promise((resolve, reject) => {
      let settled = false;
      activeAbortReject = (err) => {
        if (!settled) { settled = true; activeAbortReject = null; reject(err); }
      };
      const prevOnMsg = worker.onmessage;
      const prevOnErr = worker.onerror;
      const restore = () => {
        if (worker) {
          worker.onmessage = prevOnMsg;
          worker.onerror = prevOnErr;
        }
      };
      worker.onerror = () => {
        if (settled) return;
        settled = true; activeAbortReject = null;
        terminateWorker();
        reject(Object.assign(new Error('Worker failed while switching year'), { code: 'crash' }));
      };
      worker.onmessage = (ev) => {
        const msg = ev.data || {};
        if (settled || msg.sessionId !== sessionId || sessionId !== seq) return;
        if (msg.reqId != null && (msg.reqId !== reqId || reqId !== yearReq)) return;
        if (msg.type === 'yearReady') {
          settled = true; activeAbortReject = null; restore();
          resolve({ year: msg.year, data: msg.data, media: new Map(msg.media || []) });
        } else if (msg.type === 'error') {
          settled = true; activeAbortReject = null; restore();
          const err = new Error(msg.message || 'Year switch failed');
          err.code = msg.code || 'crash';
          reject(err);
        }
      };
      worker.postMessage({ type: 'summarize', sessionId, reqId, year, tz, analysisMode: mode });
    });
  }

  return { ingest, summarizeYear, cancel, get currentSession() { return seq; } };
}
