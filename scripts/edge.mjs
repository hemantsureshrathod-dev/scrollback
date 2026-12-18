// Runs every fake extreme through the real extractor and every card, and reports what breaks.
// Usage: npm run edge [-- persona-id ...]
import { makeSource } from '../src/ingest/source.js';
import { load, years, defaultYear, summarize } from '../src/ingest/extract.js';
import { derive, storyFor } from '../src/slides.js';
import { fakeExport } from '../src/dev/fakeExport.js';
import { PERSONAS } from '../src/dev/personas.js';
import { runChecks } from '../src/dev/checks.js';

const only = process.argv.slice(2);
let failed = 0;
for (const [id, spec] of Object.entries(PERSONAS)) {
  if (only.length && !only.includes(id)) continue;
  const t0 = performance.now();
  let line;
  try {
    const files = fakeExport(spec);
    const raw = await load(makeSource(files, [...files.keys()].slice(0, 1)), undefined, { analysisMode: 'full' });
    const ys = years(raw, 'UTC').filter((y) => y.n >= 20);
    if (!ys.length) { console.log(`${id.padEnd(22)} → no year with 20+ events: the app says "not enough activity" (expected for empty exports)`); continue; }
    const D = derive(summarize(raw, { year: defaultYear(raw, 'UTC'), tz: 'UTC' }));
    const res = runChecks(D);
    const bad = res.filter((r) => !r.ok);
    failed += bad.length;
    const cards = storyFor(D).map((s) => s.id);
    line = `${id.padEnd(22)} ${String(Math.round(performance.now() - t0)).padStart(5)} ms  ${String(cards.length).padStart(2)} cards  ${D.archetype.name}`;
    console.log(line + (bad.length ? `\n${bad.map((b) => `    FAIL ${b.name}${b.detail != null ? `  (${b.detail})` : ''}`).join('\n')}` : ''));
    if (only.length) console.log('    cards:', cards.join(' '), '\n    traits:', D.traits?.join(' · '), '\n    line:', D.archetype.line);
  } catch (e) {
    failed++;
    console.log(`${id.padEnd(22)} CRASH ${e.stack.split('\n').slice(0, 3).join(' | ')}`);
  }
}
// one chat with known answers: reply speed, who starts, streak, laughs
{
  const at = (d, h, m = 0) => Date.UTC(2026, 0, d, h, m);
  const msgs = [];
  for (let d = 1; d <= 34; d++) { // 34 days in a row; Me opens each, Ana answers in 30 min, Me in 2
    msgs.push({ sender_name: 'Me', timestamp_ms: at(d, 9), content: 'hey' });
    msgs.push({ sender_name: 'Ana', timestamp_ms: at(d, 9, 30), content: 'haha hi' });
    msgs.push({ sender_name: 'Me', timestamp_ms: at(d, 9, 32), content: 'lol ok' });
  }
  msgs.push({ sender_name: 'Ana', timestamp_ms: at(50, 9), content: 'Reacted 😂 to your message' });
  const files = new Map([['x/personal_information/personal_information/personal_information.json', { text: async () => JSON.stringify({ profile_user: [{ string_map_data: { Username: { value: 'me' }, Name: { value: 'Me' } } }] }) }],
    ['x/your_instagram_activity/messages/inbox/ana_1/message_1.json',
    { text: async () => JSON.stringify({ title: 'Ana', participants: [{ name: 'Ana' }, { name: 'Me' }], messages: msgs.reverse() }) }]]);
  const D = derive(summarize(await load(makeSource(files), undefined, { analysisMode: 'full' }), { year: 2026, tz: 'UTC' }));
  const c = D.replyChat;
  const want = [[c?.replyMe, 2 * 6e4], [c?.replyThem, 30 * 6e4], [c?.nReplyMe, 34], [D.starts.mine, 34], [D.starts.all, 35], [D.streak?.days, 34], [D.threads[0].total, 103], [D.funniest?.laughs, 68]];
  const bad = want.filter(([got, exp]) => got !== exp);
  if (bad.length) { failed++; console.log('known-chat FAIL', bad); } else console.log('known-chat             reply speed, starts, streak and laughs correct');
}
console.log(failed ? `\n${failed} problems` : '\nall extremes pass');
process.exit(failed ? 1 : 0);
