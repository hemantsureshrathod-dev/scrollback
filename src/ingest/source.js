// A "source" is the export as a flat list of paths, however it arrived:
// one or more zip files (read lazily from central directory, so multi-GB exports never load whole),
// or a folder someone already unzipped (Safari unzips downloads by itself).
//
// source = { names, paths, root, has, resolve, text, json, blob, find, close, stats }

const ANCHORS = /(^|\/)(your_instagram_activity|personal_information|connections|ads_information|logged_information|media|content|messages|likes|comments|account_information)\//;

export const MAX_TEXT_ENTRY_BYTES = 150 * 1024 * 1024;   // 150 MB uncompressed per JSON/text entry
export const MAX_BLOB_ENTRY_BYTES = 100 * 1024 * 1024;   // 100 MB uncompressed per media entry
export const MAX_TOTAL_READ_BYTES = 1024 * 1024 * 1024;  // 1 GB cumulative decompressed read budget
export const MAX_ARCHIVE_ENTRIES = 250000;               // Protect tab against path-explosion ZIP bombs

function normalizeArchivePath(p) {
  return String(p || '').replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\.\//, '');
}

export function makeSource(rawEntries, names = [], opts = {}) {
  const entries = new Map();
  for (const [rawPath, val] of rawEntries) {
    const norm = normalizeArchivePath(rawPath);
    if (!norm || /(^|\/)(__MACOSX|\.DS_Store)/.test(norm)) continue;
    entries.set(norm, val);
  }
  const paths = [...entries.keys()];
  // Where the export starts inside the archive ("instagram-name-2026-12-09/…" or nothing)
  const roots = new Map();
  const byBase = new Map();
  for (const p of paths) {
    const m = ANCHORS.exec(p);
    if (m) { const r = p.slice(0, m.index + m[1].length); roots.set(r, (roots.get(r) || 0) + 1); }
    const slash = p.lastIndexOf('/');
    const base = slash >= 0 ? p.slice(slash + 1) : p;
    let bucket = byBase.get(base);
    if (!bucket) { bucket = []; byBase.set(base, bucket); }
    bucket.push(p);
  }
  const root = [...roots].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';

  // O(1) resolution via root prefix, direct key, or basename bucket
  const resolve = (uri) => {
    if (!uri) return null;
    if (entries.has(root + uri)) return root + uri;
    if (entries.has(uri)) return uri;
    const base = uri.slice(uri.lastIndexOf('/') + 1);
    const cands = byBase.get(base);
    if (!cands) return null;
    const needle = '/' + uri;
    return cands.find((p) => p.endsWith(needle) || p === uri) || null;
  };

  return {
    names,
    paths,
    root,
    has: (p) => entries.has(p),
    resolve,
    text: (p) => entries.get(p).text(),
    async json(p) {
      const e = entries.get(p);
      if (!e) return null;
      const raw = await e.text();
      try { return JSON.parse(raw); } catch { return null; }
    },
    blob: (p) => entries.get(p)?.blob?.() ?? null,
    // All paths matching the first pattern group that matches anything
    find(patterns, exclude) {
      for (const re of patterns) {
        const hit = paths.filter((p) => re.test(p) && !(exclude && exclude.test(p)));
        if (hit.length) return hit.sort();
      }
      return [];
    },
    close: opts.close || (async () => {}),
    stats: opts.stats || (() => ({ entriesTotal: paths.length, bytesRead: 0 })),
  };
}

const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic', mp4: 'video/mp4' };
const mimeOf = (p) => MIME[p.split('.').pop().toLowerCase()] || 'application/octet-stream';

function limitError(message) {
  return Object.assign(new Error(message), { code: 'limit' });
}

function encryptedError(label) {
  return Object.assign(new Error(`Archive entry uses unsupported encryption (${label}).`), { code: 'encrypted' });
}

// Zip files read lazily from central directory via zip.js; never extracts unneeded media or skipped entries.
export async function zipSource(files, { signal } = {}) {
  const { ZipReader, BlobReader, Writer } = await import('@zip.js/zip.js');
  const entries = new Map();
  const readers = [];
  let bytesRead = 0;
  let totalEntries = 0;
  let closed = false;

  const abortCheck = () => {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    if (closed) throw new DOMException('Archive reader closed', 'AbortError');
  };

  const reserve = (size, maxEntry, label) => {
    abortCheck();
    if (size > maxEntry) throw limitError(`Archive entry exceeds safety limit (${label}).`);
    if (bytesRead + size > MAX_TOTAL_READ_BYTES) throw limitError('Archive exceeds cumulative decompression budget.');
  };
  const spendStream = (delta, entrySoFar, maxEntry, label) => {
    abortCheck();
    if (entrySoFar > maxEntry) throw limitError(`Decompressed entry exceeds safety limit (${label}).`);
    bytesRead += delta;
    if (bytesRead > MAX_TOTAL_READ_BYTES) throw limitError('Archive exceeds cumulative decompression budget.');
  };

  class BoundedTextWriter extends Writer {
    constructor(maxBytes, label) {
      super();
      this.maxBytes = maxBytes;
      this.label = label;
      this.total = 0;
      this.chunks = [];
      this.dec = new TextDecoder('utf-8', { fatal: false });
    }
    async writeUint8Array(arr) {
      this.total += arr.byteLength;
      spendStream(arr.byteLength, this.total, this.maxBytes, this.label);
      this.chunks.push(this.dec.decode(arr, { stream: true }));
    }
    async getData() {
      this.chunks.push(this.dec.decode());
      return this.chunks.join('');
    }
  }

  class BoundedBlobWriter extends Writer {
    constructor(mime, maxBytes, label) {
      super();
      this.mime = mime;
      this.maxBytes = maxBytes;
      this.label = label;
      this.total = 0;
      this.chunks = [];
    }
    async writeUint8Array(arr) {
      this.total += arr.byteLength;
      spendStream(arr.byteLength, this.total, this.maxBytes, this.label);
      this.chunks.push(new Uint8Array(arr));
    }
    async getData() {
      return new Blob(this.chunks, { type: this.mime });
    }
  }

  try {
    for (const f of files) {
      abortCheck();
      const reader = new ZipReader(new BlobReader(f), { useWebWorkers: false });
      readers.push(reader);
      const list = await reader.getEntries();
      for (const e of list) {
        if (e.directory) continue;
        if (++totalEntries > MAX_ARCHIVE_ENTRIES) {
          throw limitError('Archive entry count exceeds safety limit.');
        }
        const reported = Number(e.uncompressedSize) || 0;
        entries.set(e.filename, {
          async text() {
            if (e.encrypted) throw encryptedError(e.filename);
            reserve(reported, MAX_TEXT_ENTRY_BYTES, e.filename);
            try {
              return await e.getData(new BoundedTextWriter(MAX_TEXT_ENTRY_BYTES, e.filename));
            } catch (err) {
              if (/encrypt|password/i.test(String(err?.message))) throw encryptedError(e.filename);
              throw err;
            }
          },
          async blob() {
            if (e.encrypted) throw encryptedError(e.filename);
            reserve(reported, MAX_BLOB_ENTRY_BYTES, e.filename);
            try {
              return await e.getData(new BoundedBlobWriter(mimeOf(e.filename), MAX_BLOB_ENTRY_BYTES, e.filename));
            } catch (err) {
              if (/encrypt|password/i.test(String(err?.message))) throw encryptedError(e.filename);
              throw err;
            }
          },
        });
      }
    }
  } catch (err) {
    await Promise.allSettled(readers.map((r) => r.close()));
    throw err;
  }

  const close = async () => {
    if (closed) return;
    closed = true;
    await Promise.allSettled(readers.map((r) => r.close()));
  };
  return makeSource(entries, files.map((f) => f.name), {
    close,
    stats: () => ({ entriesTotal: totalEntries, bytesRead }),
  });
}

// Loose files with their folder paths (folder picker or dropped folder)
export function fileSource(items) {
  const entries = new Map();
  let bytesRead = 0;
  let totalEntries = 0;
  for (const { path, file } of items) {
    if (++totalEntries > MAX_ARCHIVE_ENTRIES) {
      throw limitError('Archive entry count exceeds safety limit.');
    }
    entries.set(path, {
      text: async () => {
        if (file.size > MAX_TEXT_ENTRY_BYTES) throw limitError(`File exceeds safety limit (${path}).`);
        if (bytesRead + file.size > MAX_TOTAL_READ_BYTES) throw limitError('Archive exceeds cumulative read budget.');
        const s = await file.text();
        bytesRead += file.size;
        return s;
      },
      blob: async () => {
        if (file.size > MAX_BLOB_ENTRY_BYTES) throw limitError(`Media exceeds safety limit (${path}).`);
        if (bytesRead + file.size > MAX_TOTAL_READ_BYTES) throw limitError('Archive exceeds cumulative read budget.');
        bytesRead += file.size;
        return file;
      },
    });
  }
  return makeSource(entries, [items[0]?.path.split('/')[0] || 'folder'], {
    stats: () => ({ entriesTotal: entries.size, bytesRead }),
  });
}

// Walk a dropped folder (DataTransferItem.webkitGetAsEntry)
export async function readDroppedEntries(entries) {
  const out = [];
  const walk = async (entry, prefix) => {
    if (entry.isFile) {
      const file = await new Promise((res, rej) => entry.file(res, rej));
      out.push({ path: prefix + entry.name, file });
    } else if (entry.isDirectory) {
      const reader = entry.createReader();
      let batch;
      do {
        batch = await new Promise((res, rej) => reader.readEntries(res, rej));
        for (const e of batch) await walk(e, `${prefix}${entry.name}/`);
      } while (batch.length);
    }
  };
  for (const e of entries) await walk(e, '');
  return out;
}
