// A dungeon walked on a map: the plan, what a story's lines make of it, and what the narrator and the party's lines are told.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dungeonDo } from "../../src/server/dungeon/dungeon.ts";
import { STARTER_CONDITIONS } from "../../src/shared/rules.ts";
import { buildBanterPrompt, BANTER_RULES_LABEL, readBanter } from "../../src/server/dungeon/stock.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { changeHitPoints, standingIn } from "../../src/server/rulebook/full.ts";
import { fightDo, writeEnd } from "../../src/server/rulebook/fight.ts";
import { plainVitals } from "../../src/shared/rulebook-full.ts";
import type { Outcome } from "../../src/shared/rulebook-fight.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { goodsWords } from "../../src/shared/rulebook-goods.ts";
import { goodsOf } from "../../src/server/rulebook/goods.ts";
import { bookDice, setSetting, setSheet, sheetOf } from "../../src/server/rulebook/light.ts";
import { CRYPT, DUNGEONS } from "../../src/shared/dungeon-crypt.ts";
import { faultsOf, fightGround, groundNow, isKnown, isLive, pressedAt, runOf, wayToReach, type DungeonRequest } from "../../src/shared/dungeon.ts";
import { sameSquare } from "../../src/shared/rulebook-map.ts";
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
    const answer = `{"parts": [{"at": "room:foot", "tell": "Cold air.\\nTwo torches."}, {"at": "room:foot", "who": "Ada Finch", "line": "\\"Who lit these?\\""}, {"at": "won:tomb", "who": "Ada", "line": "Hats off."}, {"at": "room:foot", "who": "Bo", "line": "Hm."}, {"at": "lunch", "who": "Ada", "line": "Hungry."}, {"at": "use:chest", "tell": "Gold."}, {"at": "down", "who": "Ada", "line": "*shivers*"}, {"at": "down", "who": "Ada", "li`;
    expect(readBanter(answer, { party, d: CRYPT })).toEqual({
      tells: { foot: "Cold air. Two torches." },
      lines: [
        { personId: 7, at: "room:foot", line: "Who lit these?" },
        { personId: 7, at: "won:tomb", line: "Hats off." },
      ],
    });
  });
  it("are asked for with what is known at each moment, and only the rooms when nobody came along", () => {
    const ask = { name: "Sam", party, conditions: "", d: CRYPT, style: "", lately: [] };
    const text = JSON.stringify(buildBanterPrompt(ask));
    for (const r of CRYPT.rooms) expect(text).toContain(r.found);
    const alone = JSON.stringify(buildBanterPrompt({ ...ask, party: [] }));
    expect(alone).toContain("room:tomb (told of):");
    expect(alone).not.toContain("won:tomb");
  });
});

describe("in a story", () => {
  let t: TestApp;
  let storyId: number;
  let sarah: number;
  const does = (r: DungeonRequest): void => dungeonDo(t.app, t.world, storyId, { ...r }, { writing: () => false, changed: () => {} });
  const now = () => t.play.getState(t.world, storyId).dungeon!.now!;
  const deeds = () => t.play.getState(t.world, storyId).messages.flatMap((m) => (m.deed ? [m.deed] : []));
  const spoken = () => deeds().filter((d) => d.do === "say").length;
  /** Goes to where a door or a thing is in reach, and does what there is to do with it. */
  const use = (id: string): void => {
    const d = CRYPT.doors.find((x) => x.id === id);
    const p = d ? { kind: "door" as const, door: d } : { kind: "thing" as const, thing: CRYPT.things.find((x) => x.id === id)! };
    // A trap on the way is made safe first.
    const trap = CRYPT.traps.find((x) => !x.on && isKnown(now(), x) && isLive(now(), x));
    if (trap) {
      does({ do: "move", to: wayToReach(groundNow(CRYPT, now()), now().at, { kind: "trap", trap })!.at(-1) ?? now().at });
      does({ do: "use", id: trap.id });
    }
    const way = wayToReach(groundNow(CRYPT, now()), now().at, p)!;
    const knew = now().sprung.length + now().noticed.length;
    if (way.length > 0) does({ do: "move", to: way.at(-1)! });
    if (now().sprung.length + now().noticed.length > knew && !(way.length === 0 || sameSquare(now().at, way.at(-1)!))) return use(id);
    does({ do: "use", id });
  };
  const fight = () => t.play.getState(t.world, storyId).rulebook?.fight ?? null;
  const over = (how: Outcome): void => writeEnd(t.world, storyId, how, "It was short.");
  /** The same, and whoever is met on the way is beaten. */
  const past = (id: string): void => {
    for (let n = 0; n < 4; n++) {
      try {
        return use(id);
      } catch (err) {
        if (!fight()) throw err;
        over("won");
      }
    }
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
    sturdy(sam());
    sturdy(sarah);
    standinHeard.length = 0;
    does({ do: "enter", dungeon: "crypt", party: [sarah] });
    await linesCame();
    expect(now().walks.map((w) => w.name)).toEqual(["Sam Calloway", "Sarah"]);
    for (const id of ["hall-door", "gate"]) use(id);
    expect(now().open).toEqual(["hall-door"]);
    expect(() => does({ do: "move", to: { x: 17, y: 4 } })).toThrow("no way");
    for (const id of ["mound", "gate", "coffin", "chest"]) past(id);
    expect(now().has).toEqual(["the saint's key", "the silver lantern"]);
    past("bone-door");
    does({ do: "move", to: { x: 5, y: 21 } });
    past("chapel-door");
    does({ do: "move", to: { x: 28, y: 14 } });
    expect(new Set(now().met)).toEqual(new Set(CRYPT.foes.map((f) => f.room)));
    expect(new Set(now().rooms).size).toBe(CRYPT.rooms.length);
    expect(spoken()).toBeGreaterThan(3);
    expect(new Set(now().said).size).toBe(now().said.length);
    expect(standinHeard.map((h) => h.job)).toEqual([BANTER_RULES_LABEL]);
  });

  it("takes a door's opening back with Undo, and nobody is left behind it", async () => {
    does({ do: "enter", dungeon: "crypt", party: [] });
    await linesCame();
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

  const atLevel = (who: number, level: number): void => {
    const sheet = sheetOf(t.world, who);
    setSheet(t.world, who, { ...sheet, vitals: { ...plainVitals(sheet), hitDice: { count: level, die: 10 } } });
  };
  /** Nobody falls by a trap, and how well they see is known. */
  const sturdy = (who: number, wis = 10, dex = 10): void => {
    const sheet = sheetOf(t.world, who);
    setSheet(t.world, who, { ...sheet, scores: { ...sheet.scores, wis, dex }, vitals: { ...plainVitals(sheet), hpMax: 300 } });
  };
  const down = (who: number): void => void changeHitPoints(t.world, storyId, { personId: who, action: "damage", amount: 400, kind: "" }, { writing: false });
  /** Into the ossuary, by the door from the hall. */
  const toBones = (): void => {
    use("hall-door");
    does({ do: "move", to: { x: 17, y: 14 } });
    does({ do: "move", to: { x: 8, y: 14 } });
  };
  const sam = () => t.world.getStory(storyId)!.player_id;
  const foes = () => fight()!.fighters.filter((f) => f.side === "against");

  it("stops the party where it meets somebody, and the fight is on the squares they all stand on", () => {
    does({ do: "enter", dungeon: "crypt", party: [sarah] });
    toBones();
    const { map, fight: on } = t.play.getState(t.world, storyId).rulebook!;
    expect(map!.ground.id).toBe("dungeon:crypt");
    const at = (id: number) => map!.stands.find((s) => s.personId === id)!;
    // The passage from the hall ends here, two squares short of where they were going.
    expect(at(sam())).toMatchObject({ x: 9, y: 14 });
    expect(Math.abs(at(sarah).x - 9) + Math.abs(at(sarah).y - 14)).toBeLessThan(3);
    for (const f of foes()) expect(CRYPT.foes[0]!.groups.at(-1)).toContainEqual(expect.objectContaining({ x: at(f.personId).x, y: at(f.personId).y }));
    expect(on!.fighters.map((f) => f.side).sort().slice(-2)).toEqual(["with", "with"]);
    // What nobody has seen is a wall, a heap is something to hide behind, and a saint fills its square.
    expect([map!.ground.rows[22]![27], map!.ground.rows[12]![7], map!.ground.rows[12]![14], map!.ground.rows[14]![11]]).toEqual(["#", "o", "T", "."]);
    expect(() => fightDo(t.world, storyId, { do: "map", ground: "open" }, { writing: false })).toThrow("stays on its map");
    expect(() => does({ do: "move", to: { x: 9, y: 15 } })).toThrow("A fight is on");
  });

  it("meets more of them the stronger the party is", async () => {
    const meets = async (level: number): Promise<number> => {
      // A dungeon stays as it was left, so each party goes down in a story of its own.
      storyId = await startStory(t);
      for (const id of [sam(), sarah]) atLevel(id, level);
      does({ do: "enter", dungeon: "crypt", party: [sarah] });
      toBones();
      const n = foes().length;
      over("won");
      does({ do: "leave" });
      return n;
    };
    expect([await meets(1), await meets(2), await meets(3)]).toEqual([3, 4, 4]);
  });

  it("leaves the beaten where they fell, and nobody meets them again", () => {
    does({ do: "enter", dungeon: "crypt", party: [sarah] });
    toBones();
    const all = foes();
    for (const f of all) down(f.personId);
    over("won");
    expect(new Map(now().foes.map((f) => [f.personId, f.down]))).toEqual(new Map(all.map((f) => [f.personId, true])));
    expect(now().at).toEqual({ x: 9, y: 14 });
    does({ do: "move", to: { x: 8, y: 14 } });
    expect(fight()).toBeNull();
    expect(now().at).toEqual({ x: 8, y: 14 });
    // They are in nobody's party, and out of the scene once the party is out of the dungeon. Undo brings both back.
    const here = () => t.world.listCast(t.world.currentScene(storyId)!.id).filter((c) => c.present).map((c) => c.personId);
    expect(here()).toEqual(expect.arrayContaining(all.map((f) => f.personId)));
    does({ do: "leave" });
    expect(here().sort()).toEqual([sam(), sarah].sort());
    expect(t.play.getState(t.world, storyId).dungeon!.could.map((w) => w.personId)).toEqual([sarah]);
    t.play.undo(t.world, storyId);
    expect(here()).toEqual(expect.arrayContaining(all.map((f) => f.personId)));
    expect(now().foes).toHaveLength(all.length);
  });

  it("has a picture of everyone in the fight, and of whoever dies in it", () => {
    does({ do: "enter", dungeon: "crypt", party: [sarah] });
    toBones();
    down(sarah);
    expect(now().walks.map((w) => w.personId)).toEqual([sam()]);
    expect(new Set(now().looks.map((l) => l.personId))).toEqual(new Set(fight()!.fighters.map((f) => f.personId)));
    over("won");
    expect(now().foes.find((f) => f.personId === sarah)).toMatchObject({ down: true });
  });

  it("keeps those the party ran from where they were, and the party is back at the stairs", () => {
    does({ do: "enter", dungeon: "crypt", party: [sarah] });
    toBones();
    const all = foes().map((f) => f.personId).sort();
    down(all[0]!);
    over("fled");
    expect(now().at).toEqual(CRYPT.begins);
    expect(now().foes.filter((f) => !f.down).map((f) => f.personId).sort()).toEqual(all.slice(1));
    does({ do: "move", to: { x: 8, y: 14 } });
    expect(foes().map((f) => f.personId).sort()).toEqual(all.slice(1));
  });

  it("begins with the same enemies when the fight was taken back, and takes them out of the scene with it", () => {
    does({ do: "enter", dungeon: "crypt", party: [sarah] });
    toBones();
    const all = foes().map((f) => f.personId).sort();
    const here = () => t.world.listCast(t.world.currentScene(storyId)!.id).filter((c) => c.present).map((c) => c.personId);
    t.play.undo(t.world, storyId);
    expect(fight()).toBeNull();
    // Wherever they try to go now, they are in the room with them.
    does({ do: "move", to: { x: 17, y: 14 } });
    expect(foes().map((f) => f.personId).sort()).toEqual(all);
    t.play.undo(t.world, storyId);
    t.play.undo(t.world, storyId);
    expect(here().sort()).toEqual([sam(), sarah].sort());
    t.play.redo(t.world, storyId);
    expect(here()).toEqual(expect.arrayContaining(all));
    t.play.undo(t.world, storyId);
    does({ do: "move", to: { x: 9, y: 15 } });
    expect(foes().map((f) => f.personId).sort()).toEqual(all);
    // The People page has each of them once.
    expect(t.world.listPeople().filter((p) => p.name.startsWith("Skeleton"))).toHaveLength(all.length);
  });

  it("goes nowhere while the one who leads is down, and a fight begun in the story is on the same map", () => {
    does({ do: "enter", dungeon: "crypt", party: [sarah] });
    does({ do: "move", to: { x: 19, y: 23 } });
    const walter = personId(t.world, "Walter Brask");
    t.play.setCast(t.world, storyId, { personId: walter, present: true, state: "" });
    fightDo(t.world, storyId, { do: "start", ground: "story", fighters: [{ personId: sam(), side: "with" }, { personId: sarah, side: "with" }, { personId: walter, side: "against" }] }, { writing: false });
    const { map } = t.play.getState(t.world, storyId).rulebook!;
    expect(map!.ground.id).toBe("dungeon:crypt");
    expect(map!.stands.find((s) => s.personId === sam())).toMatchObject({ x: 19, y: 23 });
    expect(map!.stands).toHaveLength(3);
    down(sam());
    over("won");
    expect(now().walks[0]!.down).toBe(true);
    expect(() => does({ do: "move", to: { x: 17, y: 22 } })).toThrow("is down");
    does({ do: "leave" });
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
    await linesCame();
    const entered = t.play.getState(t.world, storyId).messages.findLast((m) => m.deed?.do === "enter")!;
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
    expect(took).toEqual([all.at(-1), "Is anyone there?", CRYPT.doors.find((d) => d.id === "hall-door")!.tells, all[before.length + 1]]);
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

  const told = () => t.play.getState(t.world, storyId).messages.filter((m) => m.deed && m.deed.do !== "enter").map((m) => m.text);

  it("tells of each room as it was written for this visit, and what is said is about what is there", async () => {
    does({ do: "enter", dungeon: "crypt", party: [sarah] });
    expect(now().rooms).toEqual(["foot"]);
    await linesCame();
    expect(told()).toEqual([expect.stringContaining("(Stand-in) As they come into the foot of the stairs.")]);
    does({ do: "move", to: { x: 19, y: 23 } });
    use("hall-door");
    does({ do: "move", to: { x: 17, y: 14 } });
    use("saint-1");
    use("gate");
    expect(told().filter((x) => x.startsWith("Sarah"))).toEqual(["room:foot", "room:saints", "use:saint-1", "lock:gate"].map((at) => `Sarah: "Sarah has something to say (${at})."`));
    does({ do: "move", to: { x: 8, y: 14 } });
    over("won");
    does({ do: "move", to: { x: 8, y: 15 } });
    expect(told().at(-1)).toContain("(won:bones)");
  });

  it("does not wait for it: whoever walks on at once has the plan's own words, in the order of the rooms", () => {
    does({ do: "enter", dungeon: "crypt", party: [] });
    does({ do: "move", to: { x: 5, y: 22 } });
    expect(told()).toEqual(["foot", "watch"].map((id) => CRYPT.rooms.find((r) => r.id === id)!.found));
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

  describe("with traps", () => {
    const die = { ...bookDice };
    afterEach(() => void Object.assign(bookDice, die));
    const falls = (d20: number, other = 1): void => void Object.assign(bookDice, { d20: () => d20, die: () => other });
    const hurt = (who: number): number => 300 - standingIn(t.world, storyId, who).standing.hp;
    const rolls = () => t.play.getState(t.world, storyId).messages.flatMap((m) => m.dice?.check ?? []);
    const enter = (...party: number[]): void => does({ do: "enter", dungeon: "crypt", party });
    /** To the vault, past everybody. */
    const toVault = (): void => {
      for (const id of ["hall-door", "mound", "gate"]) past(id);
      does({ do: "move", to: { x: 20, y: 7 } });
      if (fight()) over("won");
    };

    it("stops where somebody sees one, and the way is free once it is cut", () => {
      sturdy(sam());
      sturdy(sarah, 14);
      enter(sarah);
      does({ do: "move", to: { x: 24, y: 22 } });
      expect(now()).toMatchObject({ at: { x: 20, y: 22 }, noticed: ["wire"], sprung: [] });
      expect(told().at(-1)).toMatch(/^Sarah sees it in time\. A wire/);
      expect(rolls()).toEqual([]);
      expect(() => does({ do: "move", to: { x: 24, y: 22 } })).toThrow("no way");
      expect(() => does({ do: "use", id: "wire" })).toThrow("closer");
      does({ do: "move", to: { x: 21, y: 22 } });
      does({ do: "use", id: "wire" });
      does({ do: "move", to: { x: 24, y: 22 } });
      expect(now()).toMatchObject({ at: { x: 24, y: 22 }, safe: ["wire"], sprung: [] });
      // Undo sets it again.
      t.play.undo(t.world, storyId);
      expect(now()).toMatchObject({ safe: [], noticed: ["wire"] });
    });

    it("goes off under whoever does not see it, and comes down on whoever is under it", () => {
      for (const id of [sam(), sarah]) sturdy(id);
      enter(sarah);
      falls(5, 10);
      does({ do: "move", to: { x: 24, y: 22 } });
      expect(now()).toMatchObject({ at: { x: 22, y: 22 }, sprung: ["wire"] });
      // 2d10 for levels 1 to 4, once for both, and DC 13.
      expect(rolls().map((c) => [c.personId, c.ability, c.dc, c.success])).toEqual([[sam(), "dex", 13, false], [sarah, "dex", 13, false]]);
      expect([hurt(sam()), hurt(sarah)]).toEqual([20, 20]);
      // It is spent, and what came down is hard ground in a fight.
      does({ do: "move", to: { x: 24, y: 22 } });
      expect(now().sprung).toEqual(["wire"]);
      expect(fightGround(CRYPT, now()).rows[22]!.slice(21, 25)).toBe("~~~.");
    });

    it("halves it for whoever gets out of the way", () => {
      sturdy(sam());
      enter();
      falls(20, 10);
      does({ do: "move", to: { x: 24, y: 22 } });
      expect(hurt(sam())).toBe(10);
    });

    it("shoots only whoever steps on the slab, who does not stay on it", () => {
      for (const id of [sam(), sarah]) sturdy(id);
      enter(sarah);
      toVault();
      falls(5, 3);
      does({ do: "move", to: { x: 25, y: 5 } });
      expect(now()).toMatchObject({ at: { x: 22, y: 5 }, sprung: ["plate"] });
      // Three darts of 1d6.
      expect([hurt(sam()), hurt(sarah)]).toEqual([9, 0]);
      does({ do: "use", id: "plate" });
      does({ do: "move", to: { x: 25, y: 5 } });
      expect(now().at).toEqual({ x: 25, y: 5 });
    });

    it("has a needle in the chest, which is found, taken out, or poisons whoever opens it", () => {
      for (const id of [sam(), sarah]) sturdy(id);
      enter(sarah);
      toVault();
      falls(20, 1);
      does({ do: "move", to: { x: 25, y: 5 } });
      does({ do: "use", id: "plate" });
      does({ do: "move", to: { x: 27, y: 4 } });
      falls(2, 4);
      const before = hurt(sam());
      use("chest");
      expect(hurt(sam()) - before).toBe(4);
      expect(lastingNow(t.world, storyId)).toEqual([expect.objectContaining({ what: "poisoned", personId: sam(), minutes: 60 })]);
      expect(now().used).toContain("chest");
      // Taken back, and looked for first: a good look finds it, and a steady hand takes it out.
      while (now().sprung.includes("needle")) t.play.undo(t.world, storyId);
      expect(lastingNow(t.world, storyId)).toEqual([]);
      falls(18);
      does({ do: "search" });
      expect(now()).toMatchObject({ noticed: ["needle"], searched: ["vault"] });
      expect(() => does({ do: "search" })).toThrow("already");
      expect(() => does({ do: "use", id: "chest" })).toThrow("trap on it");
      expect(pressedAt(CRYPT, now(), { x: 28, y: 3 })).toMatchObject({ kind: "trap", trap: { id: "needle" } });
      does({ do: "use", id: "needle" });
      expect(rolls().at(-1)).toMatchObject({ kind: "check", skill: "sleight-of-hand", dc: 15, success: true });
      use("chest");
      expect([now().safe, now().sprung]).toEqual([["plate", "needle"], ["plate"]]);
      expect(lastingNow(t.world, storyId)).toEqual([]);
    });

    it("says the same of a place with nothing in it as of one where something was missed", () => {
      sturdy(sam());
      enter();
      falls(2);
      does({ do: "move", to: { x: 19, y: 22 } });
      does({ do: "search" });
      expect(told().at(-1)).toBe("Sam Calloway looks the foot of the stairs over for traps and finds none.");
      does({ do: "move", to: { x: 11, y: 22 } });
      does({ do: "search" });
      expect(told().at(-1)).toBe("Sam Calloway looks the passage over for traps and finds none.");
      expect(now().noticed).toEqual([]);
    });
  });

  it("puts what is found into Belongings, and Undo takes it out again", () => {
    sturdy(sam());
    const has = (): string => goodsWords(goodsOf(t.world, sam()));
    const before = has();
    does({ do: "enter", dungeon: "crypt", party: [] });
    for (const id of ["hall-door", "mound"]) past(id);
    expect(has()).toContain("Saint's Key");
    expect(told().at(-1)).toContain("Sam Calloway takes ");
    t.play.undo(t.world, storyId);
    expect(has()).toBe(before);
  });

  it("is as it was left when they come back, and is told of afresh", async () => {
    for (const id of [sam(), sarah]) sturdy(id);
    does({ do: "enter", dungeon: "crypt", party: [sarah] });
    await linesCame();
    toBones();
    const all = foes().map((f) => f.personId).sort();
    down(all[0]!);
    over("fled");
    does({ do: "leave" });
    expect(t.play.getState(t.world, storyId).dungeon!.ready[0]).toMatchObject({ id: "crypt", again: true });
    standinHeard.length = 0;
    does({ do: "enter", dungeon: "crypt", party: [sarah] });
    await linesCame();
    expect(now()).toMatchObject({ at: CRYPT.begins, open: ["hall-door"], said: [] });
    expect(now().rooms).toEqual(["foot", "saints", "bones"].filter((id) => now().rooms.includes(id)));
    expect(now().foes.map((f) => f.down).sort()).toEqual([false, false, true]);
    expect(standinHeard[0]!.all).toContain("they were down here before");
    expect(standinHeard[0]!.all).not.toContain("room:saints (told of");
    does({ do: "move", to: { x: 18, y: 22 } });
    expect(told().at(-1)).toContain("(back)");
    does({ do: "move", to: { x: 8, y: 14 } });
    expect(foes().map((f) => f.personId).sort()).toEqual(all.slice(1));
  });

  it("is not there in a world without the full rules", () => {
    setSetting(t.world, { mode: "light" });
    expect(t.play.getState(t.world, storyId).dungeon).toBeNull();
    expect(() => does({ do: "enter", dungeon: "crypt", party: [] })).toThrow("full rules");
  });
});
