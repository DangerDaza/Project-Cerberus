// A QR code, worked out here and nowhere else.
//
// The address a phone opens is long and random, so the PC shows it as a QR
// code for the phone's camera. Nothing about that address may leave the PC to
// be turned into a picture by someone else's service, so the squares are
// worked out by this file from the text alone: no package, no request.
//
// What it makes is an ordinary QR code as ISO/IEC 18004 describes it: the
// text as bytes (UTF-8), in the smallest size that holds it, with the
// pattern over the squares ("mask") that leaves the fewest shapes a camera
// could mistake for the corner marks.

/**
 * How much of the code may be dirty or hidden and still be read:
 * about 7%, 15%, 25% and 30%. More safety means a bigger code.
 */
export type QrLevel = "L" | "M" | "Q" | "H";

export interface Qr {
  /** 1 to 40. Each step is four squares wider. */
  version: number;
  /** How many squares along one side, without the empty rim. */
  size: number;
  level: QrLevel;
  /** Which of the eight patterns was laid over the squares. */
  mask: number;
  /** `rows[y][x]` is true where a square is dark. */
  rows: boolean[][];
}

/** The empty rim a reader needs around the code, in squares. */
export const QR_RIM = 4;

const LEVELS: QrLevel[] = ["L", "M", "Q", "H"];
/** The two bits that say which level a code has. */
const LEVEL_BITS: Record<QrLevel, number> = { L: 1, M: 0, Q: 3, H: 2 };

// How many check bytes each block gets, and how many blocks the bytes are
// split into, for every size (1 to 40) at every level. From the standard's
// table 9.
const CHECK_BYTES: Record<QrLevel, number[]> = {
  L: [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  M: [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  Q: [13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  H: [17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
};
const BLOCKS: Record<QrLevel, number[]> = {
  L: [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  M: [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  Q: [1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
  H: [1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
};

/** Where the small square marks sit along a side, for a size. Size 1 has none. */
function alignmentAt(version: number): number[] {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2;
  const step = version === 32 ? 26 : Math.ceil((version * 4 + 4) / (count * 2 - 2)) * 2;
  const at = [6];
  for (let pos = version * 4 + 10; at.length < count; pos -= step) at.splice(1, 0, pos);
  return at;
}

/** How many squares are left for the text and its check bytes once every fixed mark is drawn. */
function freeSquares(version: number): number {
  let free = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const count = Math.floor(version / 7) + 2;
    free -= (25 * count - 10) * count - 55;
    if (version >= 7) free -= 36;
  }
  return free;
}

/** How many bytes of text and padding a size holds at a level. */
function dataBytes(version: number, level: QrLevel): number {
  return Math.floor(freeSquares(version) / 8) - CHECK_BYTES[level][version - 1]! * BLOCKS[level][version - 1]!;
}

/** The most bytes of text a code can hold at this level. */
export function qrRoom(level: QrLevel = "M"): number {
  // The biggest size spends 4 bits on the kind of text and 16 on its length.
  return dataBytes(40, level) - 3;
}

// ---- the check bytes (Reed-Solomon over GF(256), polynomial 0x11D) ---------------

function times(a: number, b: number): number {
  let out = 0;
  for (let i = 7; i >= 0; i--) {
    out = (out << 1) ^ ((out >>> 7) * 0x11d);
    out ^= ((b >>> i) & 1) * a;
  }
  return out;
}

/** The divisor that makes `degree` check bytes. */
function divisor(degree: number): number[] {
  const out = new Array<number>(degree).fill(0);
  out[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      out[j] = times(out[j]!, root);
      if (j + 1 < degree) out[j] = out[j]! ^ out[j + 1]!;
    }
    root = times(root, 2);
  }
  return out;
}

function checkBytes(data: number[], by: number[]): number[] {
  const out = new Array<number>(by.length).fill(0);
  for (const byte of data) {
    const factor = byte ^ out.shift()!;
    out.push(0);
    by.forEach((coefficient, i) => {
      out[i] = out[i]! ^ times(coefficient, factor);
    });
  }
  return out;
}

// ---- the bytes, in the order they are laid down ----------------------------------

function utf8(text: string): number[] {
  return [...new TextEncoder().encode(text)];
}

/** The smallest size that holds this many bytes of text, or 0 when none does. */
function versionFor(bytes: number, level: QrLevel): number {
  for (let version = 1; version <= 40; version++) {
    const bits = 4 + (version < 10 ? 8 : 16) + bytes * 8;
    if (bits <= dataBytes(version, level) * 8) return version;
  }
  return 0;
}

/** The text with its kind, its length and its padding, as the bytes a size holds. */
function packed(text: number[], version: number, level: QrLevel): number[] {
  const bits: number[] = [];
  const put = (value: number, length: number): void => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  put(0b0100, 4); // "what follows is bytes"
  put(text.length, version < 10 ? 8 : 16);
  for (const byte of text) put(byte, 8);

  const room = dataBytes(version, level) * 8;
  put(0, Math.min(4, room - bits.length));
  put(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < room; pad ^= 0xec ^ 0x11) put(pad, 8);

  const out: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j]!;
    out.push(byte);
  }
  return out;
}

/** Split into blocks, give each its check bytes, and deal them out a byte from each in turn. */
function dealt(data: number[], version: number, level: QrLevel): number[] {
  const blocks = BLOCKS[level][version - 1]!;
  const check = CHECK_BYTES[level][version - 1]!;
  const all = Math.floor(freeSquares(version) / 8);
  const short = blocks - (all % blocks);
  const shortLength = Math.floor(all / blocks) - check;
  const by = divisor(check);

  const texts: number[][] = [];
  const checks: number[][] = [];
  for (let i = 0, from = 0; i < blocks; i++) {
    const length = shortLength + (i < short ? 0 : 1);
    const part = data.slice(from, from + length);
    from += length;
    texts.push(part);
    checks.push(checkBytes(part, by));
  }

  const out: number[] = [];
  for (let i = 0; i <= shortLength; i++) for (const part of texts) if (i < part.length) out.push(part[i]!);
  for (let i = 0; i < check; i++) for (const part of checks) out.push(part[i]!);
  return out;
}

// ---- the squares ------------------------------------------------------------------

/** The eight patterns. True where a square of text is turned over. */
const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

class Grid {
  readonly size: number;
  readonly dark: boolean[][];
  /** True where a square belongs to a fixed mark and holds no text. */
  readonly fixed: boolean[][];

  constructor(size: number) {
    this.size = size;
    this.dark = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
    this.fixed = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  }

  mark(x: number, y: number, dark: boolean): void {
    this.dark[y]![x] = dark;
    this.fixed[y]![x] = true;
  }
}

function drawFixed(grid: Grid, version: number): void {
  const size = grid.size;
  // The two dotted lines.
  for (let i = 0; i < size; i++) {
    grid.mark(6, i, i % 2 === 0);
    grid.mark(i, 6, i % 2 === 0);
  }
  // The three corner marks, each with a light rim.
  for (const [cx, cy] of [
    [3, 3],
    [size - 4, 3],
    [3, size - 4],
  ] as const) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || x >= size || y < 0 || y >= size) continue;
        const ring = Math.max(Math.abs(dx), Math.abs(dy));
        grid.mark(x, y, ring !== 2 && ring !== 4);
      }
    }
  }
  // The small square marks, everywhere but on the three corners.
  const at = alignmentAt(version);
  const last = at.length - 1;
  at.forEach((cx, i) => {
    at.forEach((cy, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) grid.mark(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    });
  });
  // Room for the level and the pattern, filled in once the pattern is chosen.
  drawFormat(grid, "L", 0);
  drawVersion(grid, version);
}

/** The level and the pattern, written twice beside the corner marks, with their own check bits. */
function drawFormat(grid: Grid, level: QrLevel, mask: number): void {
  const data = (LEVEL_BITS[level] << 3) | mask;
  let rest = data;
  for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
  const bits = ((data << 10) | rest) ^ 0x5412;
  const bit = (i: number): boolean => ((bits >>> i) & 1) === 1;
  const size = grid.size;

  for (let i = 0; i <= 5; i++) grid.mark(8, i, bit(i));
  grid.mark(8, 7, bit(6));
  grid.mark(8, 8, bit(7));
  grid.mark(7, 8, bit(8));
  for (let i = 9; i < 15; i++) grid.mark(14 - i, 8, bit(i));

  for (let i = 0; i < 8; i++) grid.mark(size - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) grid.mark(8, size - 15 + i, bit(i));
  // One square that is always dark.
  grid.mark(8, size - 8, true);
}

/** From size 7 up, the size itself is written twice, with its own check bits. */
function drawVersion(grid: Grid, version: number): void {
  if (version < 7) return;
  let rest = version;
  for (let i = 0; i < 12; i++) rest = (rest << 1) ^ ((rest >>> 11) * 0x1f25);
  const bits = (version << 12) | rest;
  for (let i = 0; i < 18; i++) {
    const dark = ((bits >>> i) & 1) === 1;
    const a = grid.size - 11 + (i % 3);
    const b = Math.floor(i / 3);
    grid.mark(a, b, dark);
    grid.mark(b, a, dark);
  }
}

/** Lay the bytes down in the two-square-wide path that snakes up and down from the bottom right. */
function drawBytes(grid: Grid, bytes: number[]): void {
  const size = grid.size;
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    // The upright dotted line is stepped over.
    if (right === 6) right = 5;
    for (let step = 0; step < size; step++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const up = ((right + 1) & 2) === 0;
        const y = up ? size - 1 - step : step;
        if (grid.fixed[y]![x]) continue;
        // Squares left over once the bytes run out stay light.
        if (i < bytes.length * 8) grid.dark[y]![x] = ((bytes[i >>> 3]! >>> (7 - (i & 7))) & 1) === 1;
        i++;
      }
    }
  }
}

function turnOver(grid: Grid, mask: number): void {
  const over = MASKS[mask]!;
  for (let y = 0; y < grid.size; y++) {
    for (let x = 0; x < grid.size; x++) {
      if (!grid.fixed[y]![x] && over(x, y)) grid.dark[y]![x] = !grid.dark[y]![x];
    }
  }
}

/**
 * How hard a code is on a camera, by the standard's four counts: long runs
 * of one colour, blocks of one colour, shapes that look like a corner mark,
 * and too much of one colour over all. Lower is better.
 */
export function qrPenalty(rows: boolean[][]): number {
  const size = rows.length;
  const cols = rows.map((_, x) => rows.map((row) => row[x]!));
  let penalty = 0;

  for (const lines of [rows, cols]) {
    for (const line of lines) {
      // Five or more in a row of one colour.
      for (let from = 0; from < size; ) {
        let to = from + 1;
        while (to < size && line[to] === line[from]) to++;
        if (to - from >= 5) penalty += 3 + (to - from - 5);
        from = to;
      }
      // Dark, light, three dark, light, dark, with four light before or after: a corner mark's stripe.
      const drawn = line.map((dark) => (dark ? "1" : "0")).join("");
      for (const stripe of ["10111010000", "00001011101"]) {
        for (let at = drawn.indexOf(stripe); at >= 0; at = drawn.indexOf(stripe, at + 1)) penalty += 40;
      }
    }
  }

  let dark = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const here = rows[y]![x]!;
      if (here) dark++;
      if (x + 1 < size && y + 1 < size && here === rows[y]![x + 1] && here === rows[y + 1]![x] && here === rows[y + 1]![x + 1]) penalty += 3;
    }
  }
  // Every whole five percent away from half dark, half light.
  const total = size * size;
  penalty += Math.floor(Math.abs(dark * 20 - total * 10) / total) * 10;
  return penalty;
}

/**
 * The QR code for a text, or null when the text is too long for any QR code
 * at this level (about 2,300 letters at the usual one).
 *
 * `mask` picks one of the eight patterns by hand. Left out, the one that is
 * easiest on a camera is chosen, which is what anything shown to a player uses.
 */
export function qrCode(text: string, level: QrLevel = "M", mask?: number): Qr | null {
  if (!LEVELS.includes(level)) return null;
  const bytes = utf8(text);
  const version = versionFor(bytes.length, level);
  if (version === 0) return null;

  const laid = new Grid(version * 4 + 17);
  drawFixed(laid, version);
  drawBytes(laid, dealt(packed(bytes, version, level), version, level));

  const tryMask = (which: number): { rows: boolean[][]; penalty: number } => {
    const grid = new Grid(laid.size);
    laid.dark.forEach((row, y) => row.forEach((dark, x) => (grid.dark[y]![x] = dark)));
    laid.fixed.forEach((row, y) => row.forEach((fixed, x) => (grid.fixed[y]![x] = fixed)));
    turnOver(grid, which);
    drawFormat(grid, level, which);
    return { rows: grid.dark, penalty: qrPenalty(grid.dark) };
  };

  let chosen = mask !== undefined && Number.isInteger(mask) && mask >= 0 && mask < 8 ? mask : -1;
  let best = chosen >= 0 ? tryMask(chosen) : null;
  if (!best) {
    for (let which = 0; which < 8; which++) {
      const tried = tryMask(which);
      if (!best || tried.penalty < best.penalty) {
        best = tried;
        chosen = which;
      }
    }
  }
  return { version, size: laid.size, level, mask: chosen, rows: best!.rows };
}

/**
 * The dark squares as one SVG path, on a field `size + 2 * rim` wide whose
 * every square is one unit. Squares side by side in a row are drawn as one
 * bar, so no hair of light shows between them at any zoom.
 */
export function qrPath(code: Qr, rim = QR_RIM): string {
  let path = "";
  code.rows.forEach((row, y) => {
    for (let x = 0; x < row.length; ) {
      if (!row[x]) {
        x++;
        continue;
      }
      let to = x + 1;
      while (to < row.length && row[to]) to++;
      path += `M${x + rim} ${y + rim}h${to - x}v1h${x - to}z`;
      x = to;
    }
  });
  return path;
}
