import { describe, expect, it } from "vitest";
import { canFill } from "../../src/web/full.tsx";

describe("the full screen word", () => {
  const phone = { enabled: true, finger: true, installed: false };

  it("is for a finger, in a browser that can do it, where there are bars to take away", () => {
    expect(canFill(phone)).toBe(true);
    expect(canFill({ ...phone, enabled: false })).toBe(false);
    expect(canFill({ ...phone, finger: false })).toBe(false);
    expect(canFill({ ...phone, installed: true })).toBe(false);
  });
});
