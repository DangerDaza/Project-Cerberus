import { describe, expect, test } from "vitest";
import { momentAt, TIMES } from "../../src/web/rulebook/doors/stage.ts";

// What the doors a fight opens with do, moment by moment. How they look is seen in a browser.

const frames = Array.from({ length: Math.round(TIMES.done * 60) + 1 }, (_, i) => i / 60);
const deg = (rad: number): number => (rad * 180) / Math.PI;

describe("the doors a fight opens with", () => {
  test("are shut until they creak, stick on the way, and end wide open", () => {
    for (const t of frames.filter((f) => f < TIMES.creak)) expect(deg(momentAt(t).right)).toBeLessThan(1);
    const creaking = deg(momentAt(TIMES.swing - 0.02).right);
    expect(creaking).toBeGreaterThan(5);
    expect(creaking).toBeLessThan(15);
    expect(deg(momentAt(TIMES.done).right)).toBeGreaterThan(90);
    expect(deg(momentAt(TIMES.done).left)).toBeGreaterThan(90);
  });

  test("never jump: no door turns more than a few degrees between two frames", () => {
    for (let i = 1; i < frames.length; i++) {
      const a = momentAt(frames[i - 1]!);
      const b = momentAt(frames[i]!);
      expect(Math.abs(deg(b.left - a.left))).toBeLessThan(6);
      expect(Math.abs(deg(b.right - a.right))).toBeLessThan(6);
      // And you only ever walk towards them.
      expect(b.away).toBeLessThanOrEqual(a.away);
    }
  });

  test("the fight is seen only through open doors, and wholly at the end", () => {
    for (const t of frames) if (momentAt(t).gone > 0) expect(deg(momentAt(t).right)).toBeGreaterThan(30);
    expect(momentAt(TIMES.done).gone).toBe(1);
    expect(momentAt(TIMES.done).away).toBeCloseTo(4);
  });
});
