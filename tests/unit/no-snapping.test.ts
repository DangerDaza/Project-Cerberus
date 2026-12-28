// Nothing on a page pulls the window to itself, and no list shuts by itself
// (docs/decisions.md, P26). Held here by name: a file that scrolls the page has
// to be on the list, with the press that asks for it.

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { follows } from "../../src/web/play/away.ts";

const WEB = join(import.meta.dirname, "../../src/web");
const files = (readdirSync(WEB, { recursive: true }) as string[]).map((f) => f.replaceAll("\\", "/")).filter((f) => /\.tsx?$/.test(f));
const read = (f: string): string => readFileSync(join(WEB, f), "utf8");

/** Who may move the page, and what was pressed for it. */
const MAY_SCROLL = [
  "comfort.ts", // the skip link
  "full.tsx", // the phone's keyboard coming up over the box being written in
  "guide/Guide.tsx", // another chapter opens at its top
  "play/Play.tsx", // the newest words, for a reader who is at them, and the round arrow
  "screens/Settings.tsx", // another part opens at its top
  "screens/SettingsSearch.tsx", // a setting that was looked for
];

describe("the page stays where it is", () => {
  it("is moved only by the files that say what was pressed for it", () => {
    const found = files.filter((f) => /\.scrollIntoView\(|\.scrollTo\(|\.scrollBy\(/.test(read(f)));
    expect(found.filter((f) => !MAY_SCROLL.includes(f))).toEqual([]);
  });

  it("has no fold that stands open by how much is chosen in it", () => {
    const found = files.flatMap((f) => [...read(f).matchAll(/<details[^>]*\bopen=\{([^}]*)\}/g)].map((m) => `${f}: ${m[1]}`));
    expect(found.filter((x) => /full|length [<>]=? |\.count\b/.test(x) && !/messages/.test(x))).toEqual([]);
  });
});

describe("following the newest words", () => {
  const at = (top: number, most = 1000) => ({ top, most });

  it("lets go at the smallest scroll up", () => {
    expect(follows(true, at(1000), at(990))).toBe(false);
    expect(follows(true, at(1000), at(998))).toBe(false);
  });

  it("stays let go until the very foot is reached again", () => {
    expect(follows(false, at(900), at(960))).toBe(false);
    expect(follows(false, at(960), at(998))).toBe(true);
  });

  it("keeps following when words arrive, or when the page grows shorter by itself", () => {
    expect(follows(true, at(1000), at(1000, 1100))).toBe(true);
    expect(follows(true, at(1000), at(800, 800))).toBe(true);
  });
});
