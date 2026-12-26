import jsQR from "jsqr";
import { describe, expect, it } from "vitest";
import { QR_RIM, qrCode, qrPath, qrPenalty, qrRoom, type Qr, type QrLevel } from "../../src/shared/qr.ts";

// The QR code is worked out by Cerberus itself. Whether it is a real one is
// asked of a reader that shares no code with it: the squares are painted the
// way the screen paints them, black on white with the empty rim, and jsQR is
// given the picture and nothing else.

const LEVELS: QrLevel[] = ["L", "M", "Q", "H"];
const ADDRESS = "https://stand-in-tunnel-for-tests.trycloudflare.com";

/** The squares as a picture: `scale` dots a square, black on white. */
function painted(rows: boolean[][], scale: number, rim = QR_RIM): { data: Uint8ClampedArray; side: number } {
  const side = (rows.length + rim * 2) * scale;
  const data = new Uint8ClampedArray(side * side * 4).fill(255);
  rows.forEach((row, y) => {
    row.forEach((dark, x) => {
      if (!dark) return;
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const at = (((y + rim) * scale + dy) * side + (x + rim) * scale + dx) * 4;
          data[at] = data[at + 1] = data[at + 2] = 0;
        }
      }
    });
  });
  return { data, side };
}

function read(rows: boolean[][], scale = 4): string | null {
  const { data, side } = painted(rows, scale);
  return jsQR(data, side, side, { inversionAttempts: "dontInvert" })?.data ?? null;
}

/** The squares a path draws, read back from its bars. */
function fromPath(path: string, side: number): boolean[][] {
  const rows = Array.from({ length: side }, () => new Array<boolean>(side).fill(false));
  for (const bar of path.matchAll(/M(\d+) (\d+)h(\d+)v1h-(\d+)z/g)) {
    const [x, y, length, back] = bar.slice(1).map(Number) as [number, number, number, number];
    expect(back).toBe(length);
    for (let i = 0; i < length; i++) rows[y]![x + i] = true;
  }
  return rows;
}

describe("the QR code Cerberus draws itself", () => {
  it("reads back as the address, letter for letter", () => {
    const code = qrCode(ADDRESS)!;
    expect(code.level).toBe("M");
    expect(code.size).toBe(code.version * 4 + 17);
    expect(code.rows).toHaveLength(code.size);
    expect(code.rows.every((row) => row.length === code.size)).toBe(true);
    expect(read(code.rows)).toBe(ADDRESS);
  });

  it("reads back with each of the eight patterns laid over it", () => {
    for (let mask = 0; mask < 8; mask++) {
      const code = qrCode(ADDRESS, "M", mask)!;
      expect(code.mask).toBe(mask);
      expect(read(code.rows), `pattern ${mask}`).toBe(ADDRESS);
    }
  });

  it("picks the pattern that is easiest on a camera", () => {
    for (const text of [ADDRESS, "a", "https://example.com/a/rather/longer/address?with=things&and=more"]) {
      const chosen = qrCode(text)!;
      const penalties = Array.from({ length: 8 }, (_, mask) => qrPenalty(qrCode(text, "M", mask)!.rows));
      expect(qrPenalty(chosen.rows)).toBe(Math.min(...penalties));
      expect(penalties[chosen.mask]).toBe(Math.min(...penalties));
    }
  });

  it("is the same code every time for the same text", () => {
    expect(qrCode(ADDRESS)).toEqual(qrCode(ADDRESS));
  });

  it("has the three corner marks, and none in the fourth corner", () => {
    const { rows, size } = qrCode(ADDRESS)!;
    const mark = ["1111111", "1000001", "1011101", "1011101", "1011101", "1000001", "1111111"];
    const at = (left: number, top: number): string[] =>
      mark.map((_, y) => rows[top + y]!.slice(left, left + 7).map((dark) => (dark ? "1" : "0")).join(""));
    expect(at(0, 0)).toEqual(mark);
    expect(at(size - 7, 0)).toEqual(mark);
    expect(at(0, size - 7)).toEqual(mark);
    expect(at(size - 7, size - 7)).not.toEqual(mark);
  });

  it("reads back at every size and every level", () => {
    // For each of the 160, the longest text that size holds: one letter more would need the next size up.
    for (const level of LEVELS) {
      let longest = 0;
      for (let version = 1; version <= 40; version++) {
        // Found by halving; the room only ever grows with the size.
        let fits = longest + 1;
        let tooLong = 3000;
        while (tooLong - fits > 1) {
          const middle = (fits + tooLong) >> 1;
          if ((qrCode("x".repeat(middle), level, 0)?.version ?? 41) <= version) fits = middle;
          else tooLong = middle;
        }
        longest = fits;
        const text = Array.from({ length: longest }, (_, i) => "abcdefghijklmnopqrstuvwxyz0123456789-./:"[(i * 7 + version) % 40]).join("");
        const code = qrCode(text, level)!;
        expect(code.version, `${level} ${version}`).toBe(version);
        expect(qrCode(`${text}x`, level, 0)?.version ?? 41, `${level} ${version}`).toBe(version + 1);
        // The reader's own table has a slip at size 23: it looks for one of the
        // small square marks at 74 where the standard puts it at 78. The three
        // stronger levels mend what that costs it; the weakest cannot. A
        // second reader (zxing-cpp) read this very code when it was written.
        if (version === 23 && level === "L") continue;
        expect(read(code.rows, 3), `size ${version} at level ${level}`).toBe(text);
      }
      expect(longest).toBe(qrRoom(level));
    }
  }, 120_000);

  it("holds what the standard says each level holds, and says no to more", () => {
    expect(LEVELS.map((level) => qrRoom(level))).toEqual([2953, 2331, 1663, 1273]);
    expect(qrCode("x".repeat(2331))?.version).toBe(40);
    expect(qrCode("x".repeat(2332))).toBeNull();
    // The smallest code holds 14 letters at the usual level, and the next size starts at 15.
    expect(qrCode("x".repeat(14))?.version).toBe(1);
    expect(qrCode("x".repeat(15))?.version).toBe(2);
    expect(qrCode("")?.version).toBe(1);
  });

  it("keeps letters outside plain English whole", () => {
    const text = "https://example.com/Dünmärch/ウェブ?q=née&ok=✓";
    expect(read(qrCode(text)!.rows)).toBe(text);
  });

  it("draws exactly its dark squares, with the empty rim around them", () => {
    for (const text of [ADDRESS, "a"]) {
      const code = qrCode(text) as Qr;
      const side = code.size + QR_RIM * 2;
      const drawn = fromPath(qrPath(code), side);
      // The rim is empty on all four sides.
      for (let i = 0; i < side; i++) {
        for (let r = 0; r < QR_RIM; r++) {
          expect(drawn[r]![i] || drawn[side - 1 - r]![i] || drawn[i]![r] || drawn[i]![side - 1 - r]).toBe(false);
        }
      }
      const inner = drawn.slice(QR_RIM, side - QR_RIM).map((row) => row.slice(QR_RIM, side - QR_RIM));
      expect(inner).toEqual(code.rows);
      expect(read(inner)).toBe(text);
    }
  });
});
