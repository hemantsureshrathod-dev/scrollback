// A "source" is the export as a flat list of paths, however it arrived:
// one or more zip files (read lazily, so multi-GB exports never load whole),
// or a folder someone already unzipped (Safari unzips downloads by itself).
//
// source = { names, paths, text(path), blob(path), find(key) }

const ANCHORS = /(^|\/)(your_instagram_activity|personal_information|connections|ads_information|logged_information|media|content|messages|likes|comments|account_information)\//;

export function makeSource(entries, names = []) {
  const paths = [...entries.keys()].filter((p) => !/(^|\/)(__MACOSX|\.DS_Store)/.test(p));
  // where the export starts inside the archive ("instagram-name-2026-12-09/…" or nothing)
  const roots = new Map();
  for (const p of paths) {
    const m = ANCHORS.exec(p);
    if (m) { const r = p.slice(0, m.index + m[1].length); roots.set(r, (roots.get(r) || 0) + 1); }
  }
  const root = [...roots].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';

  const resolve = (uri) => {
    if (!uri) return null;
    if (entries.has(root + uri)) return root + uri;
    if (entries.has(uri)) return uri;
    return paths.find((p) => p.endsWith('/' + uri)) || null;
  };

  return {
    names,
    paths,
    root,
    has: (p) => entries.has(p),
    resolve,
    text: (p) => entries.get(p).text(),
    async json(p) {
      try { return JSON.parse(await entries.get(p).text()); } catch { return null; }
    },
    blob: (p) => entries.get(p)?.blob?.() ?? null,
    // all paths matching the first pattern group that matches anything
    find(patterns, exclude) {
      for (const re of patterns) {
        const hit = paths.filter((p) => re.test(p) && !(exclude && exclude.test(p)));
        if (hit.length) return hit.sort();
      }
      return [];
    },
  };
}

const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic', mp4: 'video/mp4' };
const mimeOf = (p) => MIME[p.split('.').pop().toLowerCase()] || 'application/octet-stream';

// Decompression safety caps: generous enough for multi-year legitimate exports,
// while protecting the browser tab against malformed archives or ZIP bombs.
const MAX_TEXT_ENTRY_BYTES = 150 * 1024 * 1024;   // 150 MB uncompressed per JSON/text entry
const MAX_BLOB_ENTRY_BYTES = 100 * 1024 * 1024;   // 100 MB uncompressed per media entry
const MAX_TOTAL_READ_BYTES = 1024 * 1024 * 1024;  // 1 GB cumulative decompressed read budget

function limitError(message) {
  return Object.assign(new Error(message), { code: 'limit' });
}

// zip files, read with zip.js: only the central directory is read up front
export async function zipSource(files) {
  const { ZipReader, BlobReader, TextWriter, BlobWriter } = await import('@zip.js/zip.js');
  const entries = new Map();
  const readers = [];
  let bytesRead = 0;

  const reserve = (size, maxEntry, label) => {
    if (size > maxEntry) throw limitError(`Archive entry exceeds safety limit (${label}).`);
    if (bytesRead + size > MAX_TOTAL_READ_BYTES) throw limitError('Archive exceeds cumulative decompression budget.');
  };
  const commit = (size, maxEntry, label) => {
    if (size > maxEntry) throw limitError(`Decompressed entry exceeds safety limit (${label}).`);
    bytesRead += size;
    if (bytesRead > MAX_TOTAL_READ_BYTES) throw limitError('Archive exceeds cumulative decompression budget.');
  };

  for (const f of files) {
    const reader = new ZipReader(new BlobReader(f));
    readers.push(reader);
    const list = await reader.getEntries();
    for (const e of list) {
      if (e.directory) continue;
      const reported = Number(e.uncompressedSize) || 0;
      entries.set(e.filename, {
        async text() {
          reserve(reported, MAX_TEXT_ENTRY_BYTES, e.filename);
          const str = await e.getData(new TextWriter('utf-8'));
          commit(str.length * 2, MAX_TEXT_ENTRY_BYTES * 2, e.filename);
          return str;
        },
        async blob() {
          reserve(reported, MAX_BLOB_ENTRY_BYTES, e.filename);
          const b = await e.getData(new BlobWriter(mimeOf(e.filename)));
          commit(b.size, MAX_BLOB_ENTRY_BYTES, e.filename);
          return b;
        },
      });
    }
  }
  const source = makeSource(entries, files.map((f) => f.name));
  source.close = async () => { await Promise.allSettled(readers.map((r) => r.close())); };
  return source;
}

// loose files with their folder paths (folder picker or a dropped folder)
export function fileSource(items) {
  const entries = new Map();
  for (const { path, file } of items) {
    entries.set(path, { text: () => file.text(), blob: () => Promise.resolve(file) });
  }
  return makeSource(entries, [items[0]?.path.split('/')[0] || 'folder']);
}

// walk a dropped folder (DataTransferItem.webkitGetAsEntry)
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
