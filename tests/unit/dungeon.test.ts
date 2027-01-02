// A dungeon walked on a map: the plan, what a story's lines make of it, and what the narrator and the party's lines are told.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dungeonDo } from "../../src/server/dungeon/dungeon.ts";
import { STARTER_CONDITIONS } from "../../src/shared/rules.ts";
import { buildBanterPrompt, BANTER_RULES_LABEL, readBanter } from "../../src/server/dungeon/stock.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { setSetting } from "../../src/server/rulebook/light.ts";
import { DUNGEONS, CRYPT } from "../../src/shared/dungeon-crypt.ts";
import { faultsOf, groundNow, pressedAt, runOf, wayToReach, type DungeonRequest } from "../../src/shared/dungeon.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

describe("the plans", () => {
  it.each(DUNGEONS.map((d) => [d.name, d] as const))("%s can be played from end to end", (_, d) => expect(faultsOf(d)).toEqual([]));

  it("finds what is wrong with one", () => {
    const noKey = { ...CRYPT, things: CRYPT.things.map((t) => (t.id === "mound" ? { ...t, act: { ...t.act!, gives: undefined } } : t)) };
    expect(faultsOf(noKey)).toContain("nobody can get to the saint's tomb");
  });

  it("presses a shut door, and nothing once it is open", () => {
    expect(pressedAt(CRYPT, { open: [] }, { x: 17, y: 19 })).toMatchObject({ kind: "door", door: { id: "hall-door" } });
    expect(pressedAt(CRYPT, { open: ["hall-door"] }, { x: 17, y: 19 })).toBeNull();
  });

  it("forgets a visit that ended", () => {
    expect(runOf([{ do: "enter", dungeon: "crypt", party: [], figures: [] }, { do: "room", id: "foot" }, { do: "leave" }], () => CRYPT)).toBeNull();
  });
});

describe("the party's lines", () => {
  const party = [{ personId: 7, name: "Ada Finch", who: "a thief", voice: "", samples: "", want: "", refuses: "" }];
  it("keeps what can be used and drops the rest, even out of an answer that was cut off", () => {
    const answer = `{"lines": [{"who": "Ada Finch", "when": "bones", "line": "\\"Mind your feet.\\""}, {"who": "Ada", "when": "tomb", "line": "Hats off."}, {"who": "Bo", "when": "tomb", "line": "Hm."}, {"who": "Ada", "when": "lunch", "line": "Hungry."}, {"who": "Ada", "when": "dark", "line": "*shivers*"}, {"who": "Ada", "when": "dark", "li`;
    expect(readBanter(answer, party)).toEqual([
      { personId: 7, when: "bones", line: "Mind your feet." },
      { personId: 7, when: "tomb", line: "Hats off." },
    ]);
  });
  it("are asked for without a word of what is down there", () => {
    const text = JSON.stringify(buildBanterPrompt({ name: "Sam", party, conditions: "", place: CRYPT, lately: [] }));
    for (const r of CRYPT.rooms) expect(text).not.toContain(r.found);
    expect(text).not.toContain("key");
  });
});

describe("in a story", () => {
  let t: TestApp;
  let storyId: number;
  let sarah: number;
  const does = (r: DungeonRequest): void => dungeonDo(t.app, t.world, storyId, { ...r }, { writing: false, changed: () => {} });
  const now = () => t.play.getState(t.world, storyId).dungeon!.now!;
  const deeds = () => t.play.getState(t.world, storyId).messages.flatMap((m) => (m.deed ? [m.deed] : []));
  const spoken = () => deeds().filter((d) => d.do === "say").length;
  /** Goes to where a door or a thing is in reach, and does what there is to do with it. */
  const use = (id: string): void => {
    const d = CRYPT.doors.find((x) => x.id === id);
    const p = d ? { kind: "door" as const, door: d } : { kind: "thing" as const, thing: CRYPT.things.find((x) => x.id === id)! };
    const way = wayToReach(groundNow(CRYPT, now()), now().at, p)!;
    if (way.length > 0) does({ do: "move", to: way.at(-1)! });
    does({ do: "use", id });
  };
  const linesCame = (): Promise<unknown> => vi.waitFor(() => expect(t.world.getMeta(`dungeon.lines.${storyId}`)).not.toBe(""));

  beforeEach(async () => {
    t = makeTestApp();
    t.connect({});
    setSetting(t.world, { mode: "full" });
    storyId = await startStory(t);
    sarah = personId(t.world, "Sarah");
  });
  afterEach(() => t.cleanup());

  it("walks the whole crypt with one request, and the key is needed for the gate", async () => {
    standinHeard.length = 0;
    does({ do: "enter", dungeon: "crypt", party: [sarah] });
    await linesCame();
    expect(now().walks.map((w) => w.name)).toEqual(["Sam Calloway", "Sarah"]);
    for (const id of ["hall-door", "gate"]) use(id);
    expect(now().open).toEqual(["hall-door"]);
    expect(() => does({ do: "move", to: { x: 17, y: 4 } })).toThrow("no way");
    for (const id of ["mound", "gate", "coffin", "chest"]) use(id);
    expect(now().has).toEqual(["the saint's key", "the silver lantern"]);
    for (const r of [{ x: 28, y: 13 }, { x: 5, y: 21 }]) {
      if (groundNow(CRYPT, now()).rows[r.y]![r.x] === "#") r.y += 1;
      for (const id of r.x === 5 ? ["bone-door"] : ["chapel-door"]) use(id);
      does({ do: "move", to: r });
    }
    does({ do: "move", to: { x: 27, y: 22 } });
    expect(new Set(now().rooms).size).toBe(CRYPT.rooms.length);
    expect(spoken()).toBeGreaterThan(3);
    expect(new Set(now().said).size).toBe(now().said.length);
    expect(standinHeard.map((h) => h.job)).toEqual([BANTER_RULES_LABEL]);
  });

  it("takes a door's opening back with Undo, and nobody is left behind it", async () => {
    does({ do: "enter", dungeon: "crypt", party: [] });
    use("hall-door");
    does({ do: "move", to: { x: 17, y: 14 } });
    expect(now().rooms).toEqual(["foot", "saints"]);
    t.play.undo(t.world, storyId);
    expect(now().rooms).toEqual(["foot"]);
    t.play.undo(t.world, storyId);
    expect(now()).toMatchObject({ open: [], at: CRYPT.begins });
    // Put back, the door is open again, and they stand where they stood.
    t.play.redo(t.world, storyId);
    expect(now()).toMatchObject({ open: ["hall-door"], at: { x: 17, y: 14 } });
  });

  it("never takes the story back with the map's Undo, however often it is pressed, and gives back a step at a time what was done before something was said", async () => {
    const words = () => t.play.getState(t.world, storyId).messages.map((m) => m.text);
    const says = async (text: string): Promise<void> => {
      t.play.send(t.world, storyId, { text, note: "" });
      await t.play.settled(t.world, storyId);
    };
    await says("We need a light.");
    await says("And some rope.");
    const before = words();
    does({ do: "enter", dungeon: "crypt", party: [] });
    const entered = t.play.getState(t.world, storyId).messages.at(-2)!;
    expect(entered.deed?.do).toBe("enter");
    use("hall-door");
    await says("Is anyone there?");
    does({ do: "move", to: { x: 17, y: 14 } });
    const all = words();
    const took: string[] = [];
    let refused = 0;
    for (let i = 0; i < 25; i++) {
      try {
        took.push(t.play.undo(t.world, storyId, entered.id).took);
      } catch (err) {
        expect(String(err)).toContain("nothing more to take back in here");
        refused++;
      }
    }
    expect(took).toEqual([expect.stringContaining("hooded stone saints"), "Is anyone there?", CRYPT.doors.find((d) => d.id === "hall-door")!.tells, CRYPT.rooms.find((r) => r.id === "foot")!.found]);
    expect(refused).toBe(21);
    expect(words()).toEqual([...before, entered.text]);
    expect(now().open).toEqual([]);
    // All of it can be put back, and what was done before the words belongs to them again.
    for (const _ of took) t.play.redo(t.world, storyId);
    expect(words()).toEqual(all);
    expect(t.world.pendingEvents(storyId)).toHaveLength(1);
    // On the story's own page the words come off by themselves too, and then Undo goes on as it always did.
    for (const _ of [1, 2, 3, 4, 5]) t.play.undo(t.world, storyId);
    expect(words()).toEqual(before);
    t.play.undo(t.world, storyId);
    expect(words().length).toBeLessThan(before.length);
  });

  it("tells the narrator where they stand and what they do not know yet, and only while they are down there", async () => {
    does({ do: "enter", dungeon: "crypt", party: [sarah] });
    use("hall-door");
    does({ do: "move", to: { x: 17, y: 14 } });
    const heard = async (map = false): Promise<string> => {
      t.play.send(t.world, storyId, { text: "What do you make of it?", note: "", map });
      await t.play.settled(t.world, storyId);
      return standinHeard.findLast((h) => h.all.includes("What do you make of it?") && !h.all.includes("<passage>"))!.all;
    };
    const down = await heard();
    expect(down).toContain("They stand in the hall of saints.");
    expect(down).toContain("the iron gate, which is shut");
    expect(down).toContain("the first saint (not looked at yet)");
    expect(down).not.toContain("SHE KEEPS THE LIGHT");
    // Said on the story's page it is a page of the story, and said on the map it is a few words beside it.
    expect(down).toContain("Write 120 to 220 words");
    expect(down).not.toContain("beside the map");
    const beside = await heard(true);
    expect(beside).toContain("Write 30 to 90 words");
    expect(beside).toContain("beside the map");
    does({ do: "leave" });
    const up = await heard(true);
    expect(up).not.toContain("<dungeon>");
    expect(up).toContain("Write 120 to 220 words");
  });

  it("sends nothing sealed when the lines are asked for", async () => {
    giveCondition(t.world, { ...STARTER_CONDITIONS.find((c) => c.name === "Exhausted")!, cause: "the cellar is hungry", target: "", how: "", strength: 2, seen: "sealed" }, { personId: sarah, origin: "player", since: "" });
    standinHeard.length = 0;
    does({ do: "enter", dungeon: "crypt", party: [sarah] });
    await linesCame();
    expect(standinHeard[0]!.all).not.toMatch(/hungry|exhaust/i);
  });

  it("walks in silence when the lines cannot be written, and asks no more than twice", async () => {
    t.app.setNarrator({ ...t.app.getNarrator(), model: "stand-in-fails" });
    standinHeard.length = 0;
    does({ do: "enter", dungeon: "crypt", party: [sarah] });
    for (const x of [18, 19, 18, 19]) {
      await new Promise((r) => setTimeout(r, 20));
      does({ do: "move", to: { x, y: 22 } });
    }
    expect(spoken()).toBe(0);
    expect(standinHeard).toHaveLength(2);
  });

  it("is not there in a world without the full rules", () => {
    setSetting(t.world, { mode: "light" });
    expect(t.play.getState(t.world, storyId).dungeon).toBeNull();
    expect(() => does({ do: "enter", dungeon: "crypt", party: [] })).toThrow("full rules");
  });
});
