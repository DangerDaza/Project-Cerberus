import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Words on the screen are written in letters every device can draw and every
// screen reader can say. The mathematical alphabets (bold, script, Fraktur,
// double-struck: U+1D400 to U+1D7FF) look like fancy letters, but a phone
// without a font for them shows empty boxes, and they are read out one symbol
// at a time or not at all.

const root = fileURLToPath(new URL("../../src/web", import.meta.url));

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(tsx?|css|html)$/.test(name) ? [path] : [];
  });
}

describe("the words on the screen", () => {
  it("use no mathematical alphabet in place of plain letters", () => {
    const found = files(root).flatMap((path) => {
      const at = [...readFileSync(path, "utf8").matchAll(/[\u{1D400}-\u{1D7FF}]+/gu)];
      return at.map((m) => `${path.slice(root.length + 1)}: ${m[0]}`);
    });
    expect(found).toEqual([]);
  });
});
