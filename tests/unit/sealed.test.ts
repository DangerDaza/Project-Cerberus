// Sealed means the screen cannot ask for it. These tests guard the two things
// that make that true: which door the web routes read through, and what the
// scrambling does.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Scrambler } from "../../src/server/db/rulesdb.ts";
import { makeTestApp, personId, type TestApp } from "../helpers/app.ts";

describe("the two doors", () => {
  it("no file that answers a screen reads through the door that sees sealed entries", () => {
    // Addresses are added in more files than one. Every file that adds any is looked at, so a new one is too.
    const server = join(import.meta.dirname, "../../src/server");
    const answering = (readdirSync(server, { recursive: true }) as string[])
      .filter((name) => name.endsWith(".ts") && !name.startsWith("tools"))
      .filter((name) => /\bhono\s*\.\s*(get|post|put|patch|delete)\(/.test(readFileSync(join(server, name), "utf8")));
    expect(answering).toContain("app.ts");
    expect(answering.length).toBeGreaterThanOrEqual(7);
    for (const name of answering) expect(readFileSync(join(server, name), "utf8"), name).not.toMatch(/rules\s*(\.\s*all\b|\[\s*["'`]all["'`]\s*\])/);
  });

  let t: TestApp;
  beforeEach(() => {
    t = makeTestApp();
  });
  afterEach(() => t.cleanup());

  it("the open door cannot write, read, change or remove a sealed entry", () => {
    const { open, all } = t.world.rules;
    const who = personId(t.world, "Nine Coins");
    expect(() => open.add({ kind: "test", personId: who, sealed: true, body: { secret: "x" } })).toThrow(/open door/);
    const id = all.add({ kind: "test", personId: who, sealed: true, body: { secret: "CANARY" } });
    open.add({ kind: "test", personId: who, body: { plain: "seen" } });

    expect(open.list("test").map((e) => e.body)).toEqual([{ plain: "seen" }]);
    expect(open.get(id)).toBeUndefined();
    open.setBody(id, { secret: "overwritten" });
    expect(open.remove(id)).toBe(false);
    expect(all.get<{ secret: string }>(id)?.body.secret).toBe("CANARY");
    expect(all.list("test").length).toBe(2);
  });

  it("an entry stops counting when its turn is undone, and nothing is deleted", async () => {
    const { all } = t.world.rules;
    t.connect({});
    const storyId = t.play.createStory(t.world, {
      title: "A quiet night",
      playerId: personId(t.world, "Sam Calloway"),
      scene: { place: "The kitchen at home", storyTime: "", weather: "" },
      castIds: [],
      opening: "",
    });
    await t.play.settled(t.world, storyId);
    const turn = t.world.createTurn(storyId, t.world.currentScene(storyId)!.id, "send", "");
    const id = all.add({ kind: "test", turnId: turn.id, body: {} });
    expect(all.list("test").length).toBe(1);
    t.world.markTurnUndone(turn.id);
    expect(all.list("test").length).toBe(0);
    expect(all.list("test", { includeDead: true }).map((e) => [e.id, e.live])).toEqual([[id, false]]);
  });
});

describe("scrambling", () => {
  it("gives back what was put in, and never the same bytes twice", () => {
    const s = new Scrambler(Buffer.from(Scrambler.newKey(), "base64"));
    const a = s.scramble("She did it.");
    const b = s.scramble("She did it.");
    expect(a).not.toBe(b);
    expect(a).not.toContain("She did it");
    expect(s.unscramble(a)).toBe("She did it.");
    expect(s.unscramble("plain text is left alone")).toBe("plain text is left alone");
  });

  it("cannot be read with another world's key", () => {
    const one = new Scrambler(Buffer.from(Scrambler.newKey(), "base64"));
    const two = new Scrambler(Buffer.from(Scrambler.newKey(), "base64"));
    expect(() => two.unscramble(one.scramble("She did it."))).toThrow();
  });
});
