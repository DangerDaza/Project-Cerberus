// The spells a world has of its own: read from a file, kept, offered and taken out (docs/rulebook.md R200).
// Every spell here is made up.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ownSpellFile, readOwnSpell, readOwnSpellFile, type OwnSpell } from "../../src/shared/rulebook-own-spell.ts";
import type { RulebookWorldView } from "../../src/shared/rulebook-play.ts";
import { createApp } from "../../src/server/app.ts";
import { importSpells, inWorld, ownSpells, removeSpell } from "../../src/server/rulebook/ownspells.ts";
import { allSpells } from "../../src/server/rulebook/library.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { madeUp, OWN } from "../helpers/ownspells.ts";

const toss = OWN.find((s) => s.name === "Gravel Toss")!;
const coat = OWN.find((s) => s.name === "Nettle Coat")!;
const asFile = (s: OwnSpell) => ({ name: `${s.id}.json`, text: ownSpellFile(s) });
/** Gravel Toss as a file holds it, with this about it changed. */
const changed = (more: Record<string, unknown>): string => {
  const file = JSON.parse(ownSpellFile(toss)) as { spell: Record<string, unknown> };
  return JSON.stringify({ ...file, spell: { ...file.spell, ...more } });
};

describe("a spell file", () => {
  it("is read back as it was written, every one of them", () => {
    for (const s of OWN) expect(readOwnSpellFile(ownSpellFile(s))).toEqual({ spell: s });
  });
  it("is refused when it is none, or of a later version", () => {
    expect(readOwnSpellFile("not json").error).toBeTruthy();
    expect(readOwnSpellFile('{"dear":"Sam"}').error).toBeTruthy();
    expect(readOwnSpellFile(JSON.stringify({ ...JSON.parse(ownSpellFile(toss)), format: 99 })).error).toBeTruthy();
    expect(readOwnSpellFile(" ".repeat(70_000)).error).toBeTruthy();
  });
  it("is refused over a piece the app does not know, and says where", () => {
    for (const does of [{ wins: true }, { effect: { save: "luck" } }, { effect: { attack: "melee", save: "dex" } }, { effect: { damage: [{ count: 1, sides: 7, kind: "Fire" }] } }, { effect: { damage: [{ count: 1, sides: 6, kind: "Glue" }] } }, { effect: {} }]) {
      const { spell, error } = readOwnSpellFile(changed({ does }));
      expect(spell).toBeUndefined();
      expect(error).toBeTruthy();
    }
    expect(readOwnSpellFile(changed({ level: 10 })).error).toBeTruthy();
    expect(readOwnSpellFile(changed({ classes: ["Plumber"] })).error).toBeTruthy();
  });
  it("needs nothing the app plays: one that is only words is a spell too", () => {
    expect(readOwnSpell({ ...(JSON.parse(ownSpellFile(toss)) as { spell: object }).spell, does: undefined }).spell?.does).toBeUndefined();
  });
});

describe("in a world", () => {
  let t: TestApp;
  beforeEach(() => {
    t = makeTestApp();
  });
  afterEach(() => t.cleanup());

  it("keeps all of them or none, and says which took the place of one it had", () => {
    expect(importSpells(t.world, [asFile(coat), asFile(toss)])).toEqual({ added: ["Nettle Coat", "Gravel Toss"], replaced: [] });
    // By level, then by name.
    expect(ownSpells(t.world).map((s) => s.name)).toEqual(["Gravel Toss", "Nettle Coat"]);
    const wool = OWN.find((s) => s.name === "Wool Head")!;
    expect(() => importSpells(t.world, [asFile(wool), { name: "bad.json", text: "{}" }])).toThrow("bad.json");
    expect(() => importSpells(t.world, [asFile(wool), asFile(wool)])).toThrow("the same spell");
    expect(() => importSpells(t.world, [])).toThrow("one to a hundred");
    expect(ownSpells(t.world)).toHaveLength(2);
    expect(importSpells(t.world, [{ name: "a", text: changed({ about: "Other words." }) }])).toEqual({ added: [], replaced: ["Gravel Toss"] });
    expect(ownSpells(t.world)[0]!.about).toBe("Other words.");
  });
  it("takes none by the name of a spell the book prints, or of another it has", () => {
    expect(() => importSpells(t.world, [asFile(madeUp("Fireball", undefined))])).toThrow("the rule book has a spell called Fireball");
    importSpells(t.world, [asFile(toss)]);
    expect(() => importSpells(t.world, [{ name: "a", text: changed({ id: "gravel-toss-two" }) }])).toThrow("another spell called Gravel Toss");
  });
  it("is known by its name to its own world alone, and no more once it is taken out", () => {
    importSpells(t.world, [asFile(toss)]);
    const known = () => allSpells().some((x) => x.name === "Gravel Toss");
    expect(known()).toBe(false);
    expect(inWorld(t.world, known)).toBe(true);
    const other = t.worlds.create({ name: "Elsewhere", premise: "", style: "" });
    expect(inWorld(other, known)).toBe(false);
    removeSpell(t.world, toss.id);
    expect(ownSpells(t.world)).toEqual([]);
    expect(inWorld(t.world, known)).toBe(false);
    expect(() => removeSpell(t.world, toss.id)).toThrow("no spell by that name");
  });
  it("is brought in, listed and taken out through its addresses", async () => {
    const api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
    const call = async (method: string, path: string, body?: unknown): Promise<{ status: number; json: unknown }> => {
      const res = await api.request(`http://localhost/api/worlds/${t.worlds.ids()[0]}/rulebook/spells${path}`, {
        method,
        headers: { host: "localhost:42070", ...(body === undefined ? {} : { "content-type": "application/json" }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: res.status, json: await res.json() };
    };
    const names = (json: unknown): string[] => (json as RulebookWorldView).spells.map((s) => s.name);
    const put = await call("POST", "", { files: [asFile(toss), asFile(coat)] });
    expect(put.status).toBe(200);
    expect(names(put.json)).toEqual(["Gravel Toss", "Nettle Coat"]);
    expect((await call("GET", "")).json).toHaveLength(2);
    expect((await call("POST", "", { files: [{ name: "x", text: "{}" }] })).status).toBe(400);
    expect(names((await call("DELETE", `/${toss.id}`)).json)).toEqual(["Nettle Coat"]);
  });
});
