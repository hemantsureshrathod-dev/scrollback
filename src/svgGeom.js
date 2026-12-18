// Safe SVG geometry helpers for ScrollBack radial & timeline charts.
// Guarantees finite, non-negative dimensions and radii across 0x0 pre-layout
// mounts, tiny mobile viewports, zero-activity exports, and animation frames.

export function safeNum(v, fallback = 0) {
  return Number.isFinite(v) ? v : fallback;
}

export function safeRadius(v) {
  return Math.max(0, safeNum(v, 0));
}

export function computeClockGeometry(W, H) {
  const valid = Number.isFinite(W) && Number.isFinite(H) && W >= 40 && H >= 40;
  const sw = Math.max(40, safeNum(W, 40));
  const sh = Math.max(40, safeNum(H, 40));
  const cx = sw / 2;
  const cy = sh / 2;
  // Minimum R=24 ensures r0 >= 10 and innerR (r0 - 6) >= 4 (never negative)
  const R = Math.max(24, Math.min(sw, sh) / 2 - 26);
  const r0 = Math.max(10, R * 0.36);
  const innerR = safeRadius(r0 - 6);
  const midR = safeRadius((r0 + R) / 2);
  const nightR = safeRadius(R + 4);
  const labelR = safeRadius(R + 16);
  return { valid, cx, cy, R, r0, innerR, midR, nightR, labelR };
}

export function computeRidgeGeometry(W, H) {
  const valid = Number.isFinite(W) && Number.isFinite(H) && W >= 32 && H >= 32;
  const sw = Math.max(32, safeNum(W, 32));
  const sh = Math.max(32, safeNum(H, 32));
  return { valid, W: sw, H: sh };
}
