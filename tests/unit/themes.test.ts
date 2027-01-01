// Themes: what one is, the checks that keep every theme readable, reading
// one that came from anywhere, the file a theme is saved in, and what the
// PC keeps about the look.

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import { apartInColour, cleanHex, contrast, isHex, mix, standingOff } from "../../src/shared/colour.ts";
import { BLOCK, shipped, themeOf, THEMES } from "../../src/shared/theme-list.ts";
import {
  BLACK,
  checkTheme,
  deviceFace,
  FACES,
  fromThemeFile,
  greysFor,
  hasStop,
  isDark,
  isOwnId,
  LIMITS,
  MOST_OWN,
  newOwnId,
  READABLE,
  readTheme,
  paled,
  themeCss,
  themeFileName,
  themeVars,
  toThemeFile,
  type Theme,
} from "../../src/shared/themes.ts";
import type { AppState } from "../../src/shared/types.ts";
import { createApp } from "../../src/server/app.ts";
import { Look, themedPage } from "../../src/server/look.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

const read = (raw: unknown): Theme => {
  const r = readTheme(raw);
  if (!r.ok) throw new Error(r.error);
  return r.theme;
};
const refusal = (raw: unknown): string => {
  const r = readTheme(raw);
  if (r.ok) throw new Error("It was taken.");
  return r.error;
};

describe("colours", () => {
  it("measures how far one stands off another the way the web's own rule does", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrast("#ffffff", "#000000")).toBeCloseTo(21, 5);
    expect(contrast("#767676", "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#777777", "#ffffff")).toBeLessThan(4.5);
    expect(contrast("#123456", "#123456")).toBe(1);
  });

  it("takes a colour only as three or six letters after a #, and writes it out small", () => {
    expect(isHex("#1a2B3c")).toBe(true);
    expect(cleanHex(" #1A2B3C ")).toBe("#1a2b3c");
    expect(cleanHex("#AbC")).toBe("#aabbcc");
    for (const no of ["#ab", "#abcd", "red", "#12345g", "rgb(1,2,3)", "#1234567", "", 7, null, undefined, "#000000;}body{display:none}", "url(http://x)"]) {
      expect(cleanHex(no)).toBeNull();
    }
  });

  it("mixes two colours as the stylesheet's own mixing does", () => {
    expect(mix("#000000", "#ffffff", 0.5)).toBe("#808080");
    // The share is how far from the first towards the second.
    expect(mix("#ff0000", "#0000ff", 0)).toBe("#ff0000");
    expect(mix("#ff0000", "#0000ff", 1)).toBe("#0000ff");
    expect(mix("#ff0000", "#0000ff", 7)).toBe("#0000ff");
  });

  it("finds the colour between a ground and an ink that stands off by what was asked", () => {
    for (const [ground, ink] of [
      ["#000000", "#ffffff"],
      ["#f0eadd", "#1d1a15"],
      ["#130f0b", "#eadcc0"],
    ] as const) {
      for (const ratio of [1.4, 3, 4.6, 7]) {
        const c = standingOff(ground, ink, ratio);
        // Never short of what was asked, and not far over it.
        expect(contrast(c, ground)).toBeGreaterThanOrEqual(ratio);
        expect(contrast(c, ground)).toBeLessThan(ratio * 1.08);
      }
    }
    // What can't be reached is the ink itself.
    expect(standingOff("#000000", "#444444", 15)).toBe("#444444");
  });
});

describe("the themes that come with Cerberus", () => {
  it("are Block letters, the look it starts with, Black, and ten more", () => {
    expect(THEMES[0]).toBe(BLOCK);
    expect(THEMES[1]).toBe(BLACK);
    expect(THEMES).toHaveLength(12);
    expect(new Set(THEMES.map((t) => t.id)).size).toBe(12);
    expect(new Set(THEMES.map((t) => t.name)).size).toBe(12);
    for (const t of THEMES) {
      expect(t.id).toMatch(/^[a-z]{3,12}$/);
      expect(isOwnId(t.id)).toBe(false);
      expect(t.about.length).toBeGreaterThan(20);
      expect(shipped(t.id)).toBe(t);
    }
  });

  it("are not all dark", () => {
    const light = THEMES.filter((t) => !isDark(t));
    expect(light.length).toBeGreaterThanOrEqual(3);
    expect(isDark(BLACK)).toBe(true);
  });

  it("can each be read: nothing in any of them is flagged, not even as a warning", () => {
    for (const t of THEMES) expect({ theme: t.id, problems: checkTheme(t) }).toEqual({ theme: t.id, problems: [] });
  });

  it("keep every step of the words, and both heads' colours, readable with ease", () => {
    for (const t of THEMES) {
      for (const step of t.text) expect(contrast(step, t.ground), `${t.id} ${step}`).toBeGreaterThanOrEqual(READABLE);
      for (const head of ["evil", "chaos"] as const) {
        expect(contrast(t[head], t.ground), `${t.id} ${head}`).toBeGreaterThanOrEqual(READABLE);
        // Paled, it is still read with ease, not merely made out.
        expect(contrast(paled(t, head), t.ground), `${t.id} ${head} paled`).toBeGreaterThanOrEqual(READABLE);
      }
      // The words go from strongest to faintest, never back.
      const off = t.text.map((c) => contrast(c, t.ground));
      for (let i = 1; i < off.length; i++) expect(off[i]!, `${t.id} step ${i}`).toBeLessThanOrEqual(off[i - 1]!);
    }
  });

  it("keep red red and blue blue: the two heads are never mistaken for each other or for the words", () => {
    for (const t of THEMES) {
      expect(apartInColour(t.evil, t.chaos), t.id).toBeGreaterThan(0.2);
      expect(apartInColour(t.evil, t.text[0]), t.id).toBeGreaterThan(0.1);
      expect(apartInColour(t.chaos, t.text[0]), t.id).toBeGreaterThan(0.07);
      // Even paled, each is still told from the grey of old words and from the other.
      expect(apartInColour(paled(t, "evil"), t.text[3]), t.id).toBeGreaterThan(0.04);
      expect(apartInColour(paled(t, "chaos"), t.text[3]), t.id).toBeGreaterThan(0.04);
      expect(apartInColour(paled(t, "evil"), paled(t, "chaos")), t.id).toBeGreaterThan(0.1);
      // Red is warmer than blue in every one: more red than blue in Evil, more blue than red in Chaos.
      const [er, , eb] = [1, 3, 5].map((i) => parseInt(t.evil.slice(i, i + 2), 16)) as [number, number, number];
      const [cr, , cb] = [1, 3, 5].map((i) => parseInt(t.chaos.slice(i, i + 2), 16)) as [number, number, number];
      expect(er, t.id).toBeGreaterThan(eb + 60);
      expect(cb, t.id).toBeGreaterThan(cr + 60);
    }
  });

  it("are each exactly what reading them gives back, so none leans on a value outside its limits", () => {
    for (const t of THEMES) expect(read(t)).toEqual(t);
  });

  it("use only typefaces that travel with the app", () => {
    const ids = new Set(FACES.map((f) => f.id));
    for (const t of THEMES) {
      expect(ids.has(t.face), t.id).toBe(true);
      expect(FACES.find((f) => f.id === t.face)!.headsOnly ?? false, t.id).toBe(false);
      if (t.headFace !== "") expect(ids.has(t.headFace), t.id).toBe(true);
    }
  });

  it("do not all look like one layout in other colours", () => {
    const faces = new Set(THEMES.map((t) => t.face));
    expect(faces.size).toBeGreaterThanOrEqual(8);
    expect(new Set(THEMES.map((t) => t.mark)).size).toBeGreaterThanOrEqual(5);
    expect(new Set(THEMES.map((t) => t.caret)).size).toBe(3);
    expect(new Set(THEMES.map((t) => t.column)).size).toBeGreaterThanOrEqual(5);
    expect(THEMES.some((t) => t.headCase === "upper")).toBe(true);
    expect(THEMES.some((t) => t.faceShape === "square")).toBe(true);
  });
});

describe("the stylesheet and Black", () => {
  const css = readFileSync(fileURLToPath(new URL("../../src/web/styles.css", import.meta.url)), "utf8");
  const root = css.slice(css.indexOf(":root {"), css.indexOf("\n}", css.indexOf(":root {")));
  const starts = new Map<string, string>();
  for (const m of root.matchAll(/^\s*(--[a-z0-9-]+|color-scheme):\s*([^;]+);/gm)) starts.set(m[1]!, m[2]!.trim());

  it("starts with every name a theme sets, so a page with no theme at all is still drawn", () => {
    for (const name of Object.keys(themeVars(BLACK))) expect(starts.has(name), name).toBe(true);
  });

  it("starts with exactly Black's values: the look did not change when themes arrived", () => {
    const vars = themeVars(BLACK);
    for (const [name, value] of Object.entries(vars)) {
      const start = starts.get(name)!;
      // What the stylesheet works out from another name is checked below.
      if (start.includes("var(") || start.includes("color-mix(")) continue;
      expect({ name, value }).toEqual({ name, value: start });
    }
    expect(starts.get("--wipe")).toBe("var(--evil)");
    expect(vars["--wipe"]).toBe(BLACK.evil);
    expect(starts.get("--type-head")).toBe("var(--type)");
    expect(vars["--type-head"]).toBe(vars["--type"]);
    expect(starts.get("--evil-then")).toBe("color-mix(in srgb, var(--evil) 50%, var(--k3))");
    expect(vars["--evil-then"]).toBe(mix(BLACK.evil, BLACK.text[3], 0.5));
    expect(vars["--chaos-then"]).toBe(mix(BLACK.chaos, BLACK.text[3], 0.5));
  });

  it("names no colour of its own outside those starting values", () => {
    const rest = css.replace(root, "").replace(/\/\*[\s\S]*?\*\//g, "");
    const found = rest.match(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/g) ?? [];
    expect(found).toEqual([]);
  });
});

describe("people's pictures", () => {
  it("are in their own colours in every theme that ships, and in greys only when a theme says so", () => {
    for (const t of THEMES) expect(themeVars(t)["--face-filter"], t.id).toBe("none");
    expect(read({}).pictures).toBe("colour");
    expect(themeVars(read({ pictures: "grey" }))["--face-filter"]).toBe("grayscale(1)");
  });
});

describe("working the greys out", () => {
  it("gives back Black's own greys from Black's ground and ink, near enough", () => {
    const w = greysFor(BLACK.ground, BLACK.text[0]);
    expect(w.text[0]).toBe(BLACK.text[0]);
    w.text.forEach((c, i) => expect(Math.abs(contrast(c, BLACK.ground) - contrast(BLACK.text[i]!, BLACK.ground)), `step ${i}`).toBeLessThan(0.25));
    expect(Math.abs(contrast(w.hair, BLACK.ground) - contrast(BLACK.hair, BLACK.ground))).toBeLessThan(0.1);
    expect(Math.abs(contrast(w.edge, BLACK.ground) - contrast(BLACK.edge, BLACK.ground))).toBeLessThan(0.2);
  });

  it("never makes a step that can't be read with ease, on a dark ground or a light one", () => {
    for (const [ground, ink] of [
      ["#000000", "#ffffff"],
      ["#101418", "#9fb2c8"],
      ["#ffffff", "#000000"],
      ["#f3efe4", "#3a3327"],
      ["#1b1022", "#e9d8ff"],
    ] as const) {
      const w = greysFor(ground, ink);
      for (const c of w.text) expect(contrast(c, ground), `${ground} ${c}`).toBeGreaterThanOrEqual(READABLE);
      expect(contrast(w.edge, ground)).toBeGreaterThan(contrast(w.hair, ground));
    }
  });
});

describe("the checks on a theme", () => {
  const with_ = (patch: Partial<Theme>): Theme => ({ ...BLACK, ...patch });

  it("stop one whose words can't be read", () => {
    const p = checkTheme(with_({ ...greysFor("#000000", "#5a5a5a"), text: ["#5a5a5a", "#555555", "#505050", "#4b4b4b", "#464646", "#414141"] }));
    expect(hasStop(p)).toBe(true);
    expect(p[0]!.text).toMatch(/newest words stand off the ground by/i);
  });

  it("stop one where a head's colour can't be read, or would pass for the words", () => {
    expect(hasStop(checkTheme(with_({ evil: "#5a0a00" })))).toBe(true);
    expect(hasStop(checkTheme(with_({ chaos: "#10206a" })))).toBe(true);
    const grey = checkTheme(with_({ evil: "#d0d0d0" }));
    expect(hasStop(grey)).toBe(true);
    expect(grey.map((p) => p.text).join(" ")).toMatch(/Nobody could tell what Evil did/);
    // A grey is named once, as a grey: not also as "too like the other head".
    expect(grey.map((p) => p.text).join(" ")).not.toMatch(/too alike/);
  });

  it("stop one where the two heads can't be told apart", () => {
    const p = checkTheme(with_({ evil: "#ff5a3c", chaos: "#ff6a4c" }));
    expect(hasStop(p)).toBe(true);
    expect(p.map((x) => x.text).join(" ")).toMatch(/too alike to tell which head acted/);
  });

  it("only warn where something is faint but can still be made out", () => {
    const text: Theme["text"] = ["#e2e2e2", "#c2c2c2", "#a6a6a6", "#8e8e8e", "#7c7c7c", "#6a6a6a"];
    const p = checkTheme(with_({ text }));
    expect(p).toHaveLength(1);
    expect(p[0]!.level).toBe("warn");
    expect(hasStop(p)).toBe(false);
  });

  it("pass a light theme as readily as a dark one", () => {
    const light = with_({ ground: "#ffffff", ...greysFor("#ffffff", "#111111"), evil: "#b3200f", chaos: "#0f62b8" });
    expect(checkTheme(light)).toEqual([]);
    expect(isDark(light)).toBe(false);
    expect(themeVars(light)["color-scheme"]).toBe("light");
  });
});

describe("reading a theme that came from somewhere", () => {
  it("takes what is missing from the look Cerberus starts with", () => {
    const t = read({ name: "Mine", ground: "#101010" });
    expect(t).toEqual({ ...BLACK, id: "", name: "Mine", about: "", ground: "#101010" });
    expect(read({}).name).toBe("A theme with no name");
  });

  it("works the greys out when it is told only the colour of the words", () => {
    const t = read({ ground: "#f0eadd", ink: "#1d1a15" });
    expect(t.text).toEqual(greysFor("#f0eadd", "#1d1a15").text);
    expect(t.hair).toBe(greysFor("#f0eadd", "#1d1a15").hair);
    expect(read({ ground: "#f0eadd", text: "#1d1a15" }).text).toEqual(t.text);
  });

  it("pulls a number back inside its limits, and rounds it", () => {
    const t = read({ size: 400, storySize: 2, lead: 9, column: "700", headWeight: 123456, rule: 0, faceSize: 51.6, storyLead: 1.6666, weight: "heavy", track: null });
    expect(t.size).toBe(LIMITS.size[1]);
    expect(t.storySize).toBe(LIMITS.storySize[0]);
    expect(t.lead).toBe(LIMITS.lead[1]);
    expect(t.column).toBe(700);
    expect(t.headWeight).toBe(LIMITS.headWeight[1]);
    expect(t.rule).toBe(1);
    expect(t.faceSize).toBe(52);
    expect(t.storyLead).toBe(1.67);
    expect(t.weight).toBe(BLACK.weight);
    expect(t.track).toBe(BLACK.track);
    for (const no of [NaN, Infinity, -Infinity, {}, [], true]) expect(read({ size: no }).size).toBe(BLACK.size);
  });

  it("refuses, in words, anything that is not a colour where a colour belongs", () => {
    expect(refusal({ ground: "black" })).toBe('"black" is not a colour Cerberus can use for the ground. Write it like #1a2b3c.');
    expect(refusal({ evil: "#f0" })).toMatch(/for Evil/);
    expect(read({ evil: "#F40" }).evil).toBe("#ff4400");
    expect(refusal({ chaos: 12 })).toMatch(/for Chaos/);
    expect(refusal({ text: ["#ffffff", "#eeeeee"] })).toMatch(/six greys/);
    expect(refusal({ text: ["#ffffff", "#eeeeee", "#dddddd", "#cccccc", "#bbbbbb", "url(x)"] })).toMatch(/for the words/);
    expect(refusal({ hair: "#12345" })).toMatch(/for the lines/);
    for (const no of [null, undefined, "a theme", 4, [], [BLACK]]) expect(refusal(no)).toBe("That is not a theme.");
  });

  it("keeps a typeface only from the list, or the plain name of one on the device", () => {
    expect(read({ face: "newsreader" }).face).toBe("newsreader");
    expect(read({ face: "comic-sans" }).face).toBe(BLACK.face);
    expect(read({ face: 7 }).face).toBe(BLACK.face);
    // A face made for headings is not taken for the words.
    expect(read({ face: "grenze" }).face).toBe(BLACK.face);
    expect(read({ headFace: "grenze" }).headFace).toBe("grenze");
    expect(read({ headFace: "" }).headFace).toBe("");
    expect(read({ face: deviceFace("Georgia") }).face).toBe("device:Georgia");
    expect(read({ face: deviceFace("  Segoe UI  ") }).face).toBe("device:Segoe UI");
    for (const bad of ['x"; } body { display: none', "x, url(http://example.com/a.woff)", "</style><script>alert(1)</script>", "a\\62", "", "x".repeat(60), "'x'", "a;b", "a{b}"]) {
      expect(read({ face: deviceFace(bad) }).face, bad).toBe(BLACK.face);
    }
  });

  it("keeps a mark, a caret, a shape and a case only from their lists", () => {
    const t = read({ mark: "<b>", caret: "spinner", faceShape: "star", headCase: "small-caps", pictures: "neon" });
    expect([t.mark, t.caret, t.faceShape, t.headCase, t.pictures]).toEqual([BLACK.mark, BLACK.caret, BLACK.faceShape, BLACK.headCase, BLACK.pictures]);
    const u = read({ mark: "†", caret: "under", faceShape: "round", headCase: "lower", pictures: "colour" });
    expect([u.mark, u.caret, u.faceShape, u.headCase, u.pictures]).toEqual(["†", "under", "round", "lower", "colour"]);
    expect(read({ mark: "" }).mark).toBe("");
  });

  it("makes a name one line of ordinary letters, however it was written", () => {
    expect(read({ name: "  Long\n\tnight\u2028 " }).name).toBe("Long night");
    expect(read({ name: "x".repeat(200) }).name).toHaveLength(40);
    expect(read({ about: "y".repeat(500) }).about).toHaveLength(140);
    expect(read({ name: 12 }).name).toBe("A theme with no name");
    // Marks are kept as the letters they are; the screen writes them as letters too.
    expect(read({ name: "<script>alert(1)</script>" }).name).toBe("<script>alert(1)</script>");
  });

  it("keeps an id only when it is shaped like one", () => {
    expect(read({ id: "own-abc123" }).id).toBe("own-abc123");
    expect(read({ id: "../../etc" }).id).toBe("");
    expect(read({ id: 5 }).id).toBe("");
    expect(isOwnId(newOwnId())).toBe(true);
    expect(isOwnId("black")).toBe(false);
    expect(isOwnId("own-ABC123")).toBe(false);
  });
});

describe("what a theme puts into a page", () => {
  const HOSTILE = {
    id: "x\"><script>alert(1)</script>",
    name: "</style><script>alert(1)</script>",
    about: "}*{display:none}",
    ground: "#000000",
    ink: "#ffffff",
    face: 'device:x"; } * { display: none } /*',
    headFace: "device:</style><img src=x onerror=alert(1)>",
    mark: '"; } body { background: url(http://example.com/x) } /*',
    caret: "bar; } body { display:none",
    faceShape: "round) ; } *{color:red",
    headCase: "upper; background:url(x)",
    pictures: "none; } * {",
    size: "17px; } * { display:none",
    column: "620px;}*{}",
  };

  it("is one rule of names and values, whatever went in", () => {
    for (const raw of [HOSTILE, ...THEMES, { face: deviceFace("Segoe UI Variable"), mark: "§" }]) {
      const css = themeCss(read(raw));
      expect(css).toMatch(/^:root\[data-theme\]\{[^{}<>@]*\}$/);
      expect(css).not.toMatch(/url\(|expression|javascript:|\/\*|\\[^0-9a-f]/i);
      // One value to a name: as many as there are names, no more.
      expect(css.slice(css.indexOf("{") + 1, -1).split(";")).toHaveLength(Object.keys(themeVars(BLACK)).length);
    }
  });

  it("writes a device's typeface as a quoted name with plain letters only", () => {
    const vars = themeVars(read({ face: deviceFace("Segoe UI"), headFace: deviceFace("Old-Style 2") }));
    expect(vars["--type"]).toBe('"Segoe UI", system-ui, sans-serif');
    expect(vars["--type-head"]).toBe('"Old\\2d Style 2", system-ui, sans-serif');
  });

  it("gives every theme the same names, so no theme leaves another's value behind", () => {
    const names = Object.keys(themeVars(BLACK)).sort();
    for (const t of THEMES) expect(Object.keys(themeVars(t)).sort()).toEqual(names);
  });

  it("goes into the page it is handed out with: its name, dark or light, and the rule", () => {
    const html = '<!doctype html><html lang="en"><head><meta name="color-scheme" content="dark" /><meta name="theme-color" content="#000000" /><title>Cerberus</title></head><body></body></html>';
    const bone = shipped("bone")!;
    const page = themedPage(html, bone);
    expect(page).toContain('<html lang="en" data-theme="bone" data-dress="plain">');
    expect(page).toContain('<meta name="color-scheme" content="light" />');
    expect(page).toContain(`<meta name="theme-color" content="${bone.ground}" />`);
    expect(page).toContain(`<style id="theme">${themeCss(bone)}</style></head>`);
    // Handed out twice, it is not themed twice over.
    const again = themedPage(themedPage(html, bone).replace(/<style id="theme">[^<]*<\/style>/, ""), BLACK);
    expect(again.match(/data-theme=/g)).toHaveLength(1);
    expect(again.match(/data-dress=/g)).toHaveLength(1);
    expect(again).toContain('data-theme="black"');
    expect(again).toContain('content="dark"');
  });

  it("says how pages are dressed, and only in a word Cerberus knows", () => {
    expect(BLOCK.dress).toBe("block");
    for (const t of THEMES) if (t !== BLOCK) expect(t.dress, t.id).toBe("plain");
    expect(read({ dress: "block" }).dress).toBe("block");
    for (const dress of [undefined, 7, 'block"><script>', "pixels"]) expect(read({ dress }).dress).toBe("plain");
    expect(themedPage("<html><head></head><body></body></html>", BLOCK)).toContain('data-dress="block"');
  });

  it("never lets a theme's name or id out into the page as written", () => {
    const html = "<html><head></head><body></body></html>";
    const page = themedPage(html, { ...read(HOSTILE), id: 'x"><script>alert(1)</script>' });
    expect(page).toContain('data-theme="black"');
    expect(page).not.toContain("<script>");
    expect(page).not.toContain("alert(1)");
    expect(page.match(/<\/style>/g)).toHaveLength(1);
  });
});

describe("a theme as a file", () => {
  it("comes back as it went, without its place in anyone's list", () => {
    for (const t of THEMES) {
      const back = fromThemeFile(JSON.stringify(toThemeFile(t)));
      expect(back).toEqual({ ok: true, theme: { ...t, id: "" } });
    }
    const file = toThemeFile(BLACK);
    expect(file.cerberus).toBe("theme");
    expect(file.version).toBe(1);
    expect("id" in file.theme).toBe(false);
  });

  it("says what is wrong with a file that is not one", () => {
    const why = (text: string): string => {
      const r = fromThemeFile(text);
      return r.ok ? "taken" : r.error;
    };
    expect(why("not json at all")).toBe("That file is not a Cerberus theme: it could not be read.");
    expect(why("[]")).toBe("That file is not a Cerberus theme.");
    expect(why("null")).toBe("That file is not a Cerberus theme.");
    expect(why('{"name":"A world, perhaps"}')).toBe("That file is not a Cerberus theme.");
    expect(why(JSON.stringify({ cerberus: "theme", version: 2, theme: {} }))).toMatch(/newer Cerberus/);
    expect(why(JSON.stringify({ cerberus: "theme", version: 1, theme: { ground: "blue" } }))).toMatch(/not a colour/);
  });

  it("is named after its theme, in letters a file can carry", () => {
    expect(themeFileName({ name: "Long night" })).toBe("Long-night.cerberus-theme.json");
    expect(themeFileName({ name: "../../etc/passwd" })).toBe("etc-passwd.cerberus-theme.json");
    expect(themeFileName({ name: "???" })).toBe("theme.cerberus-theme.json");
    expect(themeFileName({ name: "Nuit d'été" })).toMatch(/^Nuit-d-e.?te.?\.cerberus-theme\.json$/);
  });
});

describe("what the PC keeps about the look", () => {
  let t: TestApp;
  let look: Look;
  beforeEach(() => {
    t = makeTestApp();
    look = new Look(t.app);
  });
  afterEach(() => t.cleanup());

  const mine = (patch: Record<string, unknown> = {}): Record<string, unknown> => ({ name: "Harbour", ground: "#0b1014", ink: "#d8e2ea", ...patch });

  it("starts on Block letters with nothing made here", () => {
    expect(look.state()).toEqual({ chosen: "block", own: [] });
    expect(look.theme()).toBe(BLOCK);
  });

  it("puts on any theme that ships, and refuses one that isn't there", () => {
    look.choose("candle");
    expect(look.state().chosen).toBe("candle");
    expect(look.theme().name).toBe("Candle");
    expect(() => look.choose("nowhere")).toThrow("That theme isn't here any more.");
    expect(look.state().chosen).toBe("candle");
  });

  it("keeps a theme somebody made, under an id of its own", () => {
    const kept = look.save(mine());
    expect(isOwnId(kept.id)).toBe(true);
    expect(look.state().own).toEqual([kept]);
    expect(look.find(kept.id)).toEqual(kept);
    // Saved, it is not yet on.
    expect(look.state().chosen).toBe("block");
    look.choose(kept.id);
    expect(look.theme()).toEqual(kept);
    // A new Cerberus on the same files has it too.
    expect(new Look(t.app).theme()).toEqual(kept);
  });

  it("gives colour to the pictures in themes made before there was any, once, and leaves greys picked after that", () => {
    const old = makeTestApp();
    try {
      old.app.setSetting("look.own", ["junk", { ...mine(), id: "own-before0001", pictures: "grey" }]);
      const first = new Look(old.app);
      expect(first.state().own.map((o) => [o.id, o.name, o.pictures])).toEqual([["own-before0001", "Harbour", "colour"]]);
      first.save({ ...first.state().own[0]!, pictures: "grey" });
      expect(new Look(old.app).state().own[0]!.pictures).toBe("grey");
    } finally {
      old.cleanup();
    }
  });

  it("changes one in place when it is saved under its own id", () => {
    const kept = look.save(mine());
    const changed = look.save({ ...kept, name: "Harbour at night", ground: "#05080a" });
    expect(changed.id).toBe(kept.id);
    expect(look.state().own).toHaveLength(1);
    expect(look.state().own[0]!.name).toBe("Harbour at night");
    // An id that is not one of these makes a new theme, never a theme that ships.
    const other = look.save({ ...kept, id: "candle" });
    expect(other.id).not.toBe("candle");
    expect(isOwnId(other.id)).toBe(true);
    expect(shipped("candle")!.name).toBe("Candle");
  });

  it("never keeps two of one name, or one named like a theme that ships", () => {
    const a = look.save(mine());
    const b = look.save(mine());
    const c = look.save(mine({ name: "Black" }));
    expect([a.name, b.name, c.name]).toEqual(["Harbour", "Harbour 2", "Black 2"]);
    // Saving one again under its own id does not rename it.
    expect(look.save({ ...b }).name).toBe("Harbour 2");
  });

  it("refuses one that could not be read on screen, and says why", () => {
    expect(() => look.save(mine({ ink: "#1c2228" }))).toThrow(/can't be used as it is\. The newest words stand off the ground by/);
    expect(() => look.save(mine({ evil: "#d8e2ea" }))).toThrow(/Nobody could tell what Evil did/);
    expect(() => look.save(mine({ ground: "sea" }))).toThrow(/not a colour/);
    expect(() => look.save("a theme")).toThrow("That is not a theme.");
    expect(look.state().own).toEqual([]);
  });

  it("brings one in from a file as a new theme, however many times", () => {
    const text = JSON.stringify(toThemeFile(shipped("bone")!));
    const a = look.bringIn(text);
    const b = look.bringIn(text);
    expect(a.name).toBe("Bone 2");
    expect(b.name).toBe("Bone 3");
    expect(a.id).not.toBe(b.id);
    expect({ ...a, id: "", name: "" }).toEqual({ ...shipped("bone")!, id: "", name: "" });
    expect(() => look.bringIn("{")).toThrow(/could not be read/);
    expect(() => look.bringIn(JSON.stringify({ cerberus: "theme", version: 1, theme: mine({ ink: "#10161a" }) }))).toThrow(/can't be used as it is/);
  });

  it("deletes one made here, and goes back to Block letters if it was the one that was on", () => {
    const a = look.save(mine());
    const b = look.save(mine({ name: "Other" }));
    look.choose(a.id);
    look.remove(b.id);
    expect(look.state().chosen).toBe(a.id);
    look.remove(a.id);
    expect(look.state()).toEqual({ chosen: "block", own: [] });
    expect(() => look.remove(a.id)).toThrow("That theme isn't here any more.");
    expect(() => look.remove("candle")).toThrow("The themes that come with Cerberus can't be deleted.");
  });

  it(`keeps ${MOST_OWN} of them and then asks for room`, () => {
    for (let i = 0; i < MOST_OWN; i++) look.save(mine({ name: `Theme ${i}` }));
    expect(() => look.save(mine({ name: "One too many" }))).toThrow(`Cerberus keeps ${MOST_OWN} themes of your own. Delete one to make room.`);
    // One that is already here can still be changed.
    const first = look.state().own[0]!;
    expect(look.save({ ...first, about: "Changed." }).about).toBe("Changed.");
  });

  it("hands a theme out as its file", () => {
    const { theme, file } = look.file("vigil");
    expect(theme.id).toBe("vigil");
    expect(fromThemeFile(JSON.stringify(file))).toEqual({ ok: true, theme: { ...theme, id: "" } });
    expect(() => look.file("nowhere")).toThrow("That theme isn't here any more.");
  });

  it("draws from nothing it has not read afresh, whatever its files hold", () => {
    t.app.setSetting("look.own", [
      "junk",
      null,
      { id: "own-goodone1", name: "Good", ground: "#101010" },
      { id: "own-goodone1", name: "The same id again" },
      { id: "black", name: "Pretends to ship" },
      { id: "own-badcolour", ground: "javascript:alert(1)" },
      { id: "own-hostile99", name: "x", face: 'device:"; } * { display:none', size: "99999" },
    ]);
    t.app.setSetting("look.chosen", { not: "a string" });
    const state = look.state();
    expect(state.chosen).toBe("block");
    expect(state.own.map((o) => o.id)).toEqual(["own-goodone1", "own-hostile99"]);
    expect(state.own[1]!.face).toBe(BLACK.face);
    expect(state.own[1]!.size).toBe(LIMITS.size[1]);
    t.app.setSetting("look.own", "not a list");
    expect(look.state().own).toEqual([]);
    // One that was chosen and is gone leaves Block letters on.
    t.app.setSetting("look.chosen", "own-goneaway1");
    expect(look.state().chosen).toBe("block");
    expect(themeOf({ chosen: "own-goneaway1", own: [] })).toBe(BLOCK);
  });
});

describe("the look over the wire", () => {
  let t: TestApp;
  let api: Hono;
  let web: string;
  const headers = { host: "localhost:42070", "content-type": "application/json" };
  const call = (method: string, path: string, data?: unknown): Promise<Response> =>
    Promise.resolve(api.request(`http://localhost${path}`, { method, headers, body: data === undefined ? undefined : JSON.stringify(data) }));

  beforeEach(() => {
    t = makeTestApp();
    web = mkdtempSync(join(tmpdir(), "cerberus-web-"));
    writeFileSync(join(web, "manifest.webmanifest"), readFileSync(fileURLToPath(new URL("../../src/web/public/manifest.webmanifest", import.meta.url)), "utf8"));
    writeFileSync(
      join(web, "index.html"),
      '<!doctype html><html lang="en"><head><meta name="color-scheme" content="dark" /><meta name="theme-color" content="#000000" /><title>Cerberus</title></head><body><div id="root"></div></body></html>',
    );
    api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test", webDir: web });
  });
  afterEach(() => {
    t.cleanup();
    rmSync(web, { recursive: true, force: true });
  });

  it("says which look is on with everything else the app knows", async () => {
    const state = (await (await call("GET", "/api/state")).json()) as AppState;
    expect(state.look).toEqual({ chosen: "block", own: [] });
  });

  it("puts a theme on, keeps one, hands it out as a file, takes it back in and deletes it", async () => {
    let res = await call("PUT", "/api/look", { chosen: "teletype" });
    expect(res.status).toBe(200);
    expect(((await res.json()) as AppState).look.chosen).toBe("teletype");

    res = await call("POST", "/api/look/themes", { theme: { name: "Harbour", ground: "#0b1014", ink: "#d8e2ea" }, choose: true });
    expect(res.status).toBe(200);
    const made = (await res.json()) as { id: string; app: AppState };
    expect(isOwnId(made.id)).toBe(true);
    expect(made.app.look.chosen).toBe(made.id);

    res = await call("GET", `/api/look/themes/${made.id}/file`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toBe(`attachment; filename="Harbour.cerberus-theme.json"; filename*=UTF-8''Harbour.cerberus-theme.json`);
    expect(res.headers.get("content-type")).toMatch(/^application\/json/);
    const file = await res.text();
    expect(JSON.parse(file).cerberus).toBe("theme");

    res = await call("POST", "/api/look/themes", { file });
    const brought = (await res.json()) as { id: string; app: AppState };
    expect(brought.app.look.own.map((o) => o.name)).toEqual(["Harbour", "Harbour 2"]);
    // Brought in, it is not put on.
    expect(brought.app.look.chosen).toBe(made.id);

    res = await call("DELETE", `/api/look/themes/${made.id}`);
    const after = (await res.json()) as AppState;
    expect(after.look.chosen).toBe("block");
    expect(after.look.own.map((o) => o.name)).toEqual(["Harbour 2"]);
  });

  it("tells a phone that installs it about itself, in the theme that is on", async () => {
    await call("PUT", "/api/look", { chosen: "bone" });
    const res = await call("GET", "/manifest.webmanifest");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/manifest+json");
    const { ground } = shipped("bone")!;
    expect(await res.json()).toMatchObject({ name: "Cerberus", display: "standalone", background_color: ground, theme_color: ground });
  });

  it("answers in words when it can't", async () => {
    const said = async (res: Response): Promise<[number, string]> => [res.status, ((await res.json()) as { error: string }).error];
    expect(await said(await call("PUT", "/api/look", { chosen: "nowhere" }))).toEqual([404, "That theme isn't here any more."]);
    expect(await said(await call("POST", "/api/look/themes", { theme: { ground: "#000000", ink: "#222222" } }))).toEqual([
      400,
      expect.stringMatching(/^That theme can't be used as it is\. The newest words stand off the ground by/),
    ]);
    expect(await said(await call("POST", "/api/look/themes", { file: "{}" }))).toEqual([400, "That file is not a Cerberus theme."]);
    expect(await said(await call("DELETE", "/api/look/themes/black"))).toEqual([400, "The themes that come with Cerberus can't be deleted."]);
    expect(await said(await call("GET", "/api/look/themes/own-nothere12/file"))).toEqual([404, "That theme isn't here any more."]);
    // A file far too large to be a theme is not read at all.
    const res = await call("POST", "/api/look/themes", { file: "x".repeat(70_000) });
    expect(res.status).toBe(400);
  });

  it("hands the page out already in the theme that is on, and never to be kept", async () => {
    for (const path of ["/", "/index.html", "/a/page/inside/the/app"]) {
      const res = await call("GET", path);
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("no-store");
      const html = await res.text();
      expect(html).toContain('data-theme="block" data-dress="block"');
      expect(html).toContain(`<style id="theme">${themeCss(BLOCK)}</style>`);
    }
    await call("PUT", "/api/look", { chosen: "concrete" });
    const html = await (await call("GET", "/")).text();
    const concrete = shipped("concrete")!;
    expect(html).toContain('data-theme="concrete"');
    expect(html).toContain('<meta name="color-scheme" content="light" />');
    expect(html).toContain(`content="${concrete.ground}"`);
    expect(html).toContain(themeCss(concrete));
    // The page's own rules still allow a style written into it, and nothing from anywhere else.
    const rules = (await call("GET", "/")).headers.get("content-security-policy")!;
    expect(rules).toContain("style-src 'self' 'unsafe-inline'");
    expect(rules).toContain("font-src 'self' data:");
    expect(rules).toContain("default-src 'self'");
  });
});
