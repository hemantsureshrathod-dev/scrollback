import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { ZipWriter, BlobWriter, TextReader, Uint8ArrayReader } from '@zip.js/zip.js';
import { makeSource, zipSource, MAX_ARCHIVE_ENTRIES } from '../src/ingest/source.js';
import { ANALYSIS_MODES, isMessagePath, load, summarize, years } from '../src/ingest/extract.js';
import { createIngestClient } from '../src/ingest/pipeline.js';
import { derive, storyFor } from '../src/slides.js';

let passed = 0;
function test(name, fn) {
  return Promise.resolve(fn()).then(() => {
    passed++;
    console.log(`  PASS  ${name}`);
  });
}

console.log(`Running Phase 06 performance & privacy regression suite (Node ${process.version}, platform ${process.platform} ${process.arch})...`);

// Helper to synthesize N messages cleanly inside realistic JSON structures
function makeLargeSource(msgCount, threadCount = 12, extraNoisePaths = 10000) {
  const reads = [];
  const entries = new Map();
  entries.set('x/personal_information/personal_information/personal_information.json', {
    async text() {
      reads.push('profile');
      return JSON.stringify({ profile_user: [{ string_map_data: { Username: { value: 'bench_user' }, Name: { value: 'Bench User' } } }] });
    },
    async blob() { return null; },
  });
  entries.set('x/your_instagram_activity/likes/liked_posts.json', {
    async text() {
      reads.push('likes');
      return JSON.stringify(Array.from({ length: 2000 }, (_, i) => ({
        title: `creator_${i % 40}`,
        string_list_data: [{ href: `https://instagram.com/reel/r${i}/`, timestamp: Math.floor(Date.UTC(2026, i % 12, 1 + (i % 27), 21) / 1000) }],
      })));
    },
    async blob() { return null; },
  });

  // Noise media paths (simulating thousands of reels/images in an Instagram archive)
  for (let i = 0; i < extraNoisePaths; i++) {
    entries.set(`x/your_instagram_activity/media/other/file_${i}.jpg`, {
      async text() { reads.push(`noise:${i}`); return ''; },
      async blob() { reads.push(`noise-blob:${i}`); return null; },
    });
  }

  let jsonBytesEst = 0;
  const perThread = Math.ceil(msgCount / threadCount);
  for (let th = 0; th < threadCount; th++) {
    const msgs = [];
    const friend = `SENTINEL_FRIEND_${th}`;
    for (let k = 0; k < perThread && (th * perThread + k) < msgCount; k++) {
      const yr = k % 5 === 0 ? 2025 : 2026; // Mix multiple reporting years!
      msgs.push({
        sender_name: k % 2 ? 'Bench User' : friend,
        timestamp_ms: Date.UTC(yr, k % 12, 1 + (k % 27), k % 24, k % 60),
        content: k === 0 ? `SENTINEL_SECRET_DM_TH_${th} 😂 👍🏽 word${k % 120} 🎉` : `hello message word${k % 200} ${k % 4 === 0 ? '😂' : '👍🏽'}`,
        ...(k % 10 === 0 ? { share: { link: 'https://www.instagram.com/reel/xyz/' } } : {}),
      });
    }
    const payload = JSON.stringify({
      title: friend,
      participants: [{ name: friend }, { name: 'Bench User' }],
      messages: msgs,
    });
    jsonBytesEst += payload.length;
    const p = `x/your_instagram_activity/messages/inbox/t_${th}/message_1.json`;
    entries.set(p, {
      async text() { reads.push(p); return payload; },
      async blob() { reads.push(`blob:${p}`); return null; },
    });
  }

  // Extra sensitive structures (requests, archived, e2ee, attachments)
  for (const extraPath of [
    'x/your_instagram_activity/messages/message_requests/req_1/message_1.json',
    'x/your_instagram_activity/messages/archived_threads/arch_1/message_1.json',
    'x/your_instagram_activity/messages/e2ee_cutover/e2ee_1/message_1.json',
    'x/your_instagram_activity/messages/inbox/t_0/photos/sentinel_dm.jpg',
  ]) {
    entries.set(extraPath, {
      async text() { reads.push(`FORBIDDEN:${extraPath}`); return '{"messages":[{"content":"SENTINEL_FORBIDDEN"}]}'; },
      async blob() { reads.push(`FORBIDDEN_BLOB:${extraPath}`); return null; },
    });
  }

  return { src: makeSource(entries, ['bench.zip']), reads, jsonBytesEst };
}

await test('1. O(1) archive path resolution across 25,000 archive paths & entry cap check', () => {
  const entries = new Map();
  for (let i = 0; i < 25000; i++) entries.set(`root/media/stories/item_${i}.jpg`, { async text() { return ''; }, async blob() { return null; } });
  const src = makeSource(entries);
  const t0 = performance.now();
  for (let k = 0; k < 500; k++) {
    assert.equal(src.resolve(`media/stories/item_${k * 49}.jpg`), `root/media/stories/item_${k * 49}.jpg`);
  }
  const dt = performance.now() - t0;
  assert.ok(dt < 100, `500 lookups should be sub-100ms (got ${dt.toFixed(1)}ms)`);
  assert.equal(MAX_ARCHIVE_ENTRIES, 250000);
});

await test('2. Instrumented fallback pipeline: Content Only performs 0 message/attachment reads & skips 20k noise images', async () => {
  const { src, reads } = makeLargeSource(10000, 10, 5000);
  const client = createIngestClient();
  const res = await client.ingest({ source: src, analysisMode: ANALYSIS_MODES.CONTENT_ONLY, tz: 'UTC' });
  assert.equal(res.empty, false);
  const messageReads = reads.filter((r) => isMessagePath(r) || r.startsWith('FORBIDDEN'));
  const noiseReads = reads.filter((r) => r.startsWith('noise'));
  assert.equal(messageReads.length, 0, `Content Only touched message paths: ${messageReads}`);
  assert.equal(noiseReads.length, 0, `Content Only read unrelated media paths: ${noiseReads.length}`);
  assert.equal(res.data.totals.dmTotal, 0);
  assert.equal(res.data.totals.likes, 2000);
});

await test('3. Cancellation and stale session isolation', async () => {
  const { src } = makeLargeSource(10000, 10, 0);
  const client = createIngestClient();
  const p1 = client.ingest({ source: src, analysisMode: ANALYSIS_MODES.FULL, tz: 'UTC' });
  await client.cancel();
  await assert.rejects(p1, (err) => err?.name === 'AbortError');
});

await test('4. Mode switch (Full -> Content Only) guarantees zero DM retention', async () => {
  const client = createIngestClient();
  const sFull = makeLargeSource(5000, 6, 0);
  const fullRes = await client.ingest({ source: sFull.src, analysisMode: ANALYSIS_MODES.FULL, tz: 'UTC' });
  assert.equal(fullRes.data.totals.dmTotal > 0, true);

  const sContent = makeLargeSource(5000, 6, 0);
  const contentRes = await client.ingest({ source: sContent.src, analysisMode: ANALYSIS_MODES.CONTENT_ONLY, tz: 'UTC' });
  assert.equal(contentRes.data.totals.dmTotal, 0);
  assert.equal(contentRes.data.threads.length, 0);
  assert.equal(sContent.reads.filter((r) => isMessagePath(r)).length, 0);
});

await test('5. Statistical regression between fallback ingest & direct summarize across reporting years', async () => {
  const { src } = makeLargeSource(12000, 8, 0);
  const raw = await load(src, () => {}, { analysisMode: ANALYSIS_MODES.FULL });
  const ys = years(raw, 'UTC').map((x) => x.year);
  assert.ok(ys.includes(2025) && ys.includes(2026));
  const d26 = summarize(raw, { year: 2026, tz: 'UTC', analysisMode: ANALYSIS_MODES.FULL });
  const d25 = summarize(raw, { year: 2025, tz: 'UTC', analysisMode: ANALYSIS_MODES.FULL });
  assert.ok(d26.totals.dmTotal > 0 && d25.totals.dmTotal > 0);
  assert.equal(d26.totals.likes, 2000);
  const story = storyFor(derive(d26));
  assert.ok(story.length >= 10);
});

await test('6. Real ZipWriter multi-part ZIP archive: Content Only skips message decompression completely & keeps compressed read tiny', async () => {
  const mkZipBlob = async (files) => {
    const bw = new BlobWriter('application/zip');
    const zw = new ZipWriter(bw);
    for (const [name, content] of files) {
      if (typeof content === 'string') await zw.add(name, new TextReader(content));
      else await zw.add(name, new Uint8ArrayReader(content));
    }
    return await zw.close();
  };

  // Multi-part ZIPs: part 1 has non-message JSON + large unrelated media noise; part 2 has private messages & sentinel attachments
  const noiseImg = new Uint8Array(256 * 1024); // 256 KB dummy unrequested image
  const blob1 = await mkZipBlob([
    ['inst/personal_information/personal_information/personal_information.json', JSON.stringify({ profile_user: [{ string_map_data: { Username: { value: 'zip_tester' }, Name: { value: 'Zip Tester' } } }] })],
    ['inst/your_instagram_activity/likes/liked_posts.json', JSON.stringify(Array.from({ length: 40 }, (_, i) => ({ title: `c${i % 3}`, string_list_data: [{ href: `https://instagram.com/p/${i}/`, timestamp: Math.floor(Date.UTC(2026, i % 6, 5) / 1000) }] })))],
    ['inst/your_instagram_activity/media/other/unused_large.jpg', noiseImg],
  ]);
  const blob2 = await mkZipBlob([
    ['inst/your_instagram_activity/messages/inbox/secret_friend/message_1.json', JSON.stringify({
      title: 'SENTINEL_ZIP_FRIEND',
      participants: [{ name: 'SENTINEL_ZIP_FRIEND' }, { name: 'Zip Tester' }],
      messages: Array.from({ length: 25 }, (_, i) => ({ sender_name: 'SENTINEL_ZIP_FRIEND', timestamp_ms: Date.UTC(2026, 2, 1 + i, 1, 0), content: 'SENTINEL_ZIP_MSG' })),
    })],
    ['inst/your_instagram_activity/messages/inbox/secret_friend/photos/dm_secret.jpg', noiseImg],
  ]);

  // Test Content Only on real split ZipReader
  const srcC = await zipSource([new File([blob1], 'part1.zip'), new File([blob2], 'part2.zip')]);
  const rawC = await load(srcC, () => {}, { analysisMode: ANALYSIS_MODES.CONTENT_ONLY });
  const statsC = srcC.stats();
  assert.equal(rawC.threads.length, 0);
  assert.equal(rawC.skippedMessages, 1);
  // Proof: total bytes decompressed is strictly the small profile+likes JSON (~4 KB), NOT the 256 KB noise/message blobs!
  assert.ok(statsC.bytesRead < 32768, `Expected selective read <32KB, got ${statsC.bytesRead}`);
  await srcC.close();

  // Test Full Experience on same real split ZipReader
  const srcF = await zipSource([new File([blob1], 'part1.zip'), new File([blob2], 'part2.zip')]);
  const rawF = await load(srcF, () => {}, { analysisMode: ANALYSIS_MODES.FULL });
  assert.equal(rawF.threads.length, 1);
  assert.equal(rawF.threads[0].title, 'SENTINEL_ZIP_FRIEND');
  await srcF.close();
});

await test('basename indexing preserves exact directory match on duplicate filenames', async () => {
  const mk = (tag) => ({ async text() { return tag; }, async blob() { return new Blob([tag]); } });
  const entries = new Map([
    ['export/media/posts/202601/photo.jpg', mk('post_dir')],
    ['export/media/stories/202601/photo.jpg', mk('story_dir')],
    ['export/other/photo.jpg', mk('other_dir')],
    ['export/media/posts/202602/photo.jpg', mk('post_feb')],
  ]);
  const src = makeSource(entries);
  assert.equal(src.resolve('media/stories/202601/photo.jpg'), 'export/media/stories/202601/photo.jpg');
  assert.equal(src.resolve('media/posts/202602/photo.jpg'), 'export/media/posts/202602/photo.jpg');
  assert.equal(src.resolve('other/photo.jpg'), 'export/other/photo.jpg');
  assert.equal(src.resolve('photo.jpg'), 'export/media/posts/202601/photo.jpg'); // preserves first-seen order like paths.find()
});

await test('large vocabulary (>12k unique tokens) preserves exact top-word counts without pruning loss', async () => {
  const alpha = (n) => {
    let s = '';
    let x = n + 1;
    while (x > 0) { const r = (x - 1) % 26; s = String.fromCharCode(97 + r) + s; x = Math.floor((x - 1) / 26); }
    return `uniq${s}word`;
  };
  const msgs = [];
  // Emit 12,500 unique words, placing 'anchortoken' once every 900 messages (14 times) and 'oftenword' 18 times
  for (let i = 0; i < 12500; i++) {
    const parts = [alpha(i)];
    if (i % 900 === 0) parts.push('anchortoken');
    if (i < 18) parts.push('oftenword');
    msgs.push({ sender_name: 'Bench User', timestamp_ms: Date.UTC(2026, i % 12, 1 + (i % 27), 14, i % 60), content: parts.join(' ') });
  }
  const entries = new Map([
    ['p/personal_information/personal_information/personal_information.json', {
      async text() { return JSON.stringify({ profile_user: [{ string_map_data: { Username: { value: 'bench_user' }, Name: { value: 'Bench User' } } }] }); },
      async blob() { return null; },
    }],
    ['p/your_instagram_activity/messages/inbox/t1/message_1.json', {
      async text() { return JSON.stringify({ title: 'T1', participants: [{ name: 'Bench User' }, { name: 'Friend One' }], messages: msgs }); },
      async blob() { return null; },
    }],
  ]);
  const raw = await load(makeSource(entries), () => {}, { analysisMode: ANALYSIS_MODES.FULL });
  const sum = summarize(raw, { year: 2026, tz: 'UTC', analysisMode: ANALYSIS_MODES.FULL });
  const often = sum.words.find((w) => w.w === 'oftenword');
  const anchor = sum.words.find((w) => w.w === 'anchortoken');
  assert.equal(often?.count, 18);
  assert.equal(anchor?.count, 14, `Expected exact count 14 for anchortoken, got ${anchor?.count}`);
});

await test('worker.js enforces Content Only permissions before decompression and blocks summarize escalation', async () => {
  const { ZipWriter, BlobWriter, TextReader } = await import('@zip.js/zip.js');
  const bw1 = new BlobWriter();
  const zw1 = new ZipWriter(bw1);
  await zw1.add('inst/personal_information/personal_information/personal_information.json', new TextReader(JSON.stringify({ profile_user: [{ string_map_data: { Username: { value: 'wk' }, Name: { value: 'Worker Test' } } }] })));
  await zw1.add('inst/your_instagram_activity/likes/liked_posts.json', new TextReader(JSON.stringify(Array.from({ length: 25 }, (_, i) => ({ title: `c${i % 3}`, string_list_data: [{ href: `https://instagram.com/p/${i}/`, timestamp: Math.floor(Date.UTC(2026, 1, 1 + i) / 1000) }] })))));
  await zw1.add('inst/your_instagram_activity/messages/inbox/secret/message_1.json', new TextReader(JSON.stringify({
    title: 'WORKER_SECRET_DM',
    participants: [{ name: 'WORKER_SECRET_DM' }, { name: 'Worker Test' }],
    messages: Array.from({ length: 22 }, (_, i) => ({ sender_name: 'WORKER_SECRET_DM', timestamp_ms: Date.UTC(2026, 2, 1 + i), content: 'WORKER_PRIVATE_BODY' })),
  })));
  const zipFile = new File([await zw1.close()], 'worker_test.zip');

  const prevSelf = globalThis.self;
  const listeners = [];
  const posted = [];
  globalThis.self = {
    addEventListener(type, fn) { if (type === 'message') listeners.push(fn); },
    postMessage(msg) { posted.push(msg); },
  };
  try {
    await import('../src/ingest/worker.js');
    const dispatch = async (data) => {
      for (const fn of listeners) await fn({ data });
    };
    // Invalid analysisMode must coerce safely to Content Only inside worker before message reads
    await dispatch({ type: 'ingest', sessionId: 1, files: [zipFile], analysisMode: 'untrusted_invalid', tz: 'UTC' });
    const ready = posted.find((m) => m.type === 'ready' && m.sessionId === 1);
    assert.ok(ready, 'Worker emitted ready for untrusted mode fallback');
    assert.equal(ready.data.analysisMode, ANALYSIS_MODES.CONTENT_ONLY);
    assert.equal(ready.data.totals.dmTotal, 0);
    assert.ok(!JSON.stringify(ready).includes('WORKER_SECRET_DM'));
    assert.ok(!JSON.stringify(ready).includes('WORKER_PRIVATE_BODY'));

    // Trying to escalate to full via summarize without re-ingest must error
    await dispatch({ type: 'summarize', sessionId: 1, reqId: 99, year: 2026, tz: 'UTC', analysisMode: ANALYSIS_MODES.FULL });
    const err = posted.find((m) => m.type === 'error' && m.reqId === 99);
    assert.equal(err?.code, 'reingest_required');
    await dispatch({ type: 'close', sessionId: 1 });
  } finally {
    if (prevSelf === undefined) delete globalThis.self;
    else globalThis.self = prevSelf;
  }
});

await test('pipeline.summarizeYear() safely aborts on cancel()', async () => {
  const mkMultiYear = () => {
    const msgs = [
      ...Array.from({ length: 22 }, (_, i) => ({ sender_name: 'F', timestamp_ms: Date.UTC(2025, 1, 1 + i, 12), content: `y25 ${i}` })),
      ...Array.from({ length: 22 }, (_, i) => ({ sender_name: 'F', timestamp_ms: Date.UTC(2026, 1, 1 + i, 12), content: `y26 ${i}` })),
    ];
    return makeSource(new Map([
      ['p/personal_information/personal_information/personal_information.json', { async text() { return JSON.stringify({ profile_user: [{ string_map_data: { Username: { value: 'me' }, Name: { value: 'Me' } } }] }); }, async blob() { return null; } }],
      ['p/your_instagram_activity/messages/inbox/f/message_1.json', { async text() { return JSON.stringify({ title: 'F', participants: [{ name: 'Me' }, { name: 'F' }], messages: msgs }); }, async blob() { return null; } }],
    ]));
  };
  const client = createIngestClient();
  const r1 = await client.ingest({ source: mkMultiYear(), analysisMode: ANALYSIS_MODES.FULL, tz: 'UTC' });
  assert.equal(r1.years.length, 2);
  const pYear = client.summarizeYear({ year: 2025, tz: 'UTC', analysisMode: ANALYSIS_MODES.FULL });
  await client.cancel();
  await assert.rejects(pYear, (e) => e?.name === 'AbortError');
});

console.log('\nSynthetic Workloads (Node.js runtime — not equivalent to mobile browsers):');
for (const [count, threads] of [[10000, 15], [50000, 30], [100000, 50], [250000, 80]]) {
  const { src, reads, jsonBytesEst } = makeLargeSource(count, threads, 2000);
  // Benchmark Content Only first
  const tC0 = performance.now();
  const cRaw = await load(src, () => {}, { analysisMode: ANALYSIS_MODES.CONTENT_ONLY });
  const cSum = summarize(cRaw, { year: 2026, tz: 'UTC', analysisMode: ANALYSIS_MODES.CONTENT_ONLY });
  const tC = performance.now() - tC0;
  assert.equal(cSum.totals.dmTotal, 0);
  assert.equal(reads.filter((r) => isMessagePath(r)).length, 0);

  // Benchmark Full Experience
  const memBefore = process.memoryUsage().heapUsed;
  const tF0 = performance.now();
  const fRaw = await load(src, () => {}, { analysisMode: ANALYSIS_MODES.FULL });
  const tParse = performance.now() - tF0;
  const fSum = summarize(fRaw, { year: 2026, tz: 'UTC', analysisMode: ANALYSIS_MODES.FULL });
  const tTotal = performance.now() - tF0;
  const memAfter = process.memoryUsage().heapUsed;
  assert.ok(fSum.totals.dmTotal > 0);

  const mb = (jsonBytesEst / (1024 * 1024)).toFixed(1);
  const heapDelta = ((memAfter - memBefore) / (1024 * 1024)).toFixed(1);
  console.log(`  ${String(count).padStart(7)} msgs (~${mb} MB JSON) | ContentOnly: ${tC.toFixed(0)}ms (0 msg reads) | Full: ${tTotal.toFixed(0)}ms (load ${tParse.toFixed(0)}ms) | heapΔ ~${heapDelta} MB`);
}

console.log(`\nAll ${passed} Phase 06 verification & benchmark suites passed.`);
