// Where the names stand in the picture of a world's web. Names that are tied
// pull each other close, all others push apart, and whoever has most ties ends
// up in the middle. No library and no chance in it: the same web is drawn the
// same way every time, so a player learns where to look.

export interface Spot {
  key: string;
  x: number;
  y: number;
}

/** Roughly how much room a mark and the name under it take, so that they do not stand on each other. */
const WIDE = 128;
const HIGH = 62;

export function layOut(keys: readonly string[], ties: readonly (readonly [string, string])[], tall = false): Spot[] {
  const n = keys.length;
  const index = new Map(keys.map((k, i) => [k, i]));
  const pairs = ties.map(([a, b]) => [index.get(a), index.get(b)] as const).filter((p): p is readonly [number, number] => p[0] !== undefined && p[1] !== undefined && p[0] !== p[1]);
  const many = new Array<number>(n).fill(0);
  for (const [a, b] of pairs) {
    many[a]! += 1;
    many[b]! += 1;
  }
  // Begun on a spiral with the most tied in the middle, which is close to where they belong.
  const order = keys.map((_, i) => i).sort((a, b) => many[b]! - many[a]! || a - b);
  const x = new Array<number>(n).fill(0);
  const y = new Array<number>(n).fill(0);
  order.forEach((i, at) => {
    const r = 70 * Math.sqrt(at);
    x[i] = r * Math.cos(at * 2.4) * 1.4;
    y[i] = r * Math.sin(at * 2.4);
  });
  const rounds = n > 250 ? 90 : n > 100 ? 180 : 320;
  const room = 118;
  for (let step = 0; step < rounds; step++) {
    const heat = 34 * (1 - step / rounds) + 1;
    const dx = new Array<number>(n).fill(0);
    const dy = new Array<number>(n).fill(0);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        // Names are wide and low, so side by side they need more room than one over the other.
        const ax = (x[i]! - x[j]!) / 1.5 || 0.1 * (i - j);
        const ay = y[i]! - y[j]! || 0.1;
        const d2 = Math.max(60, ax * ax + ay * ay);
        const push = (room * room) / d2;
        dx[i]! += ax * push * 0.06;
        dy[i]! += ay * push * 0.06;
        dx[j]! -= ax * push * 0.06;
        dy[j]! -= ay * push * 0.06;
      }
      dx[i]! -= x[i]! * 0.03;
      dy[i]! -= y[i]! * 0.055;
    }
    for (const [a, b] of pairs) {
      const ax = x[a]! - x[b]!;
      const ay = y[a]! - y[b]!;
      const d = Math.hypot(ax, ay) || 1;
      const pull = ((d - room) / d) * 0.09;
      dx[a]! -= ax * pull;
      dy[a]! -= ay * pull;
      dx[b]! += ax * pull;
      dy[b]! += ay * pull;
    }
    for (let i = 0; i < n; i++) {
      const far = Math.hypot(dx[i]!, dy[i]!) || 1;
      const go = Math.min(far, heat) / far;
      x[i]! += dx[i]! * go;
      y[i]! += dy[i]! * go;
    }
  }
  // On a screen held upright the picture stands up too.
  if (tall) {
    for (let i = 0; i < n; i++) [x[i], y[i]] = [y[i]! * 0.95, x[i]! * 0.8];
  }
  // Last, any two that still stand on each other are moved apart.
  for (let step = 0; step < 40; step++) {
    let moved = false;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const ax = x[i]! - x[j]!;
        const ay = y[i]! - y[j]!;
        if (Math.abs(ax) >= WIDE || Math.abs(ay) >= HIGH) continue;
        const by = (HIGH - Math.abs(ay)) / 2 + 0.5;
        const way = ay >= 0 ? 1 : -1;
        y[i]! += by * way;
        y[j]! -= by * way;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return keys.map((key, i) => ({ key, x: Math.round(x[i]!), y: Math.round(y[i]!) }));
}

/**
 * Whose names there is room to write, at this closeness. Given in the order
 * they matter: a name that would stand on one already written, or on somebody
 * else's mark, is left out, and its own mark still stands. Coming closer makes
 * room for the rest. `size` is how tall the letters are on the screen, and
 * `r` how far a mark reaches there. A name that must be written has `must`.
 */
export function roomFor(names: readonly { key: string; name: string; x: number; y: number; r: number; must?: boolean }[], scale: number, size: number): Set<string> {
  const marks = names.map((n) => ({ key: n.key, x: n.x * scale, y: n.y * scale, r: n.r }));
  const put: { x0: number; x1: number; y: number }[] = [];
  const out = new Set<string>();
  for (const [i, n] of names.entries()) {
    const half = (n.name.length * size * 0.54) / 2 + 3;
    const x = marks[i]!.x;
    const y = marks[i]!.y + n.r + size;
    const taken = put.some((p) => Math.abs(p.y - y) < size * 1.15 && x + half > p.x0 && x - half < p.x1) || marks.some((m) => m.key !== n.key && Math.abs(m.y - y) < m.r + size * 0.4 && Math.abs(m.x - x) < m.r + half - 4);
    if (taken && !n.must) continue;
    put.push({ x0: x - half, x1: x + half, y });
    out.add(n.key);
  }
  return out;
}
