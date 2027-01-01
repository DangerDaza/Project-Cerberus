// A close call of a companion, settled by an AI where the world is set to it (docs/rulebook.md R211).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { closeTo, type Choice } from "../../src/shared/rulebook-choose.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { PICK_RULES, buildPickPrompt, closeCall, playAsking, readPick } from "../../src/server/rulebook/closecall.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { getSetting, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { USE, type UseBody } from "../../src/server/used.ts";
import { personId, startStory } from "../helpers/app.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const quiet = { writing: false };
const play = { do: "play" };
let f: SpellFight;
let callum: number;
beforeEach(() => {
  f = spellFight([]);
  callum = personId(f.t.world, "Callum Reyes");
  for (const id of [f.walter, callum]) setSheet(f.t.world, id, { scores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, proficiency: 2, vitals: vitals(40), attacks: [blow("Claw", 6)] } as never);
  f.sheet("sarah", { attacks: [blow("Longsword")] });
});
afterEach(() => f.done());

/** Sarah's turn, with two against her who are as like as two peas. */
const twins = async (): Promise<void> => {
  f.storyId = await startStory(f.t, ["Sarah", "Walter Brask", "Callum Reyes"]);
  fightDo(f.t.world, f.storyId, { do: "start", fighters: [f.sam, f.sarah, f.walter, callum].map((id) => ({ personId: id, side: id === f.sam || id === f.sarah ? "with" : "against", surprised: false })) }, quiet);
  f.until(f.sarah);
};
const asking = (raw: object = play): Promise<void> => playAsking(f.t.app, f.t.world, f.storyId, raw, quiet);
const struck = (lines: { dice: DiceRoll }[]): number[] => lines.flatMap((l) => (l.dice.attack?.personId === f.sarah ? [l.dice.attack.targetId] : []));
const requests = (): UseBody[] => f.t.world.rules.open.list<UseBody>(USE, { storyId: f.storyId }).map((e) => e.body).filter((b) => b.job === "fights");
const since = async (work: () => Promise<void>): Promise<{ text: string; dice: DiceRoll }[]> => {
  const before = f.lines().length;
  await work();
  return f.lines().slice(before);
};

describe("what is a close call", () => {
  const c = (key: string, worth: number, more: Partial<Choice> = {}): Choice => ({ key, worth, takes: "action", says: key, ...more });
  it("is what comes near the best of them and takes the same, four at most", () => {
    const best = c("a", 10);
    expect(closeTo([best, c("b", 8), c("c", 7)], best).map((x) => x.key)).toEqual(["a", "b"]);
    expect(closeTo([best, c("b", 9, { takes: "bonus" }), c("c", 9, { first: true }), c("d", 9, { says: "a" }), c("e", 9, { says: "" })], best).map((x) => x.key)).toEqual(["a"]);
    expect(closeTo([best, c("b", 8), c("c", 9), c("d", 9.5), c("e", 7.6)], best).map((x) => x.key)).toEqual(["a", "d", "c", "b"]);
  });
});

describe("the answer", () => {
  it("is a number from the list, and nothing else counts", () => {
    expect(readPick("<pick>2</pick>", 3)).toBe(1);
    expect(readPick("She would.\n<pick> 3. </pick>", 3)).toBe(2);
    expect(readPick("1", 3)).toBe(0);
    for (const bad of ["<pick>4</pick>", "<pick>0</pick>", "the 2nd one", "", "<pick>two</pick>", "I rolled 2 and hit for 9"]) expect(readPick(bad, 3)).toBeNull();
  });
  it("is asked for with who they are and the list, numbered", () => {
    const text = JSON.stringify(buildPickPrompt({ who: "Sarah", about: "A farmer who looks after her own.", refuses: "", conditions: "", people: ["Sarah: unhurt."], lately: [], could: ["Sarah goes for A.", "Sarah goes for B."] }));
    expect(text).toContain("1. Sarah goes for A.\\n2. Sarah goes for B.");
    expect(text).toContain("A farmer who looks after her own.");
    expect(text).not.toContain("What just happened");
    expect(PICK_RULES).toContain("<pick>2</pick>");
  });
});

describe("in a fight", () => {
  it("is off as it starts: nothing is asked, and the app does what it thinks best", async () => {
    await twins();
    expect(getSetting(f.t.world).partyAsks).toBeUndefined();
    const lines = await since(asking);
    expect(struck(lines)[0]).toBe(f.walter);
    expect(requests()).toHaveLength(0);
  });

  it("looked at, it leaves the story as it was", async () => {
    await twins();
    const before = f.lines().length;
    expect(closeCall(f.t.world, f.storyId, play).map((c) => c.key)).toEqual([`attack/${f.walter}`, `attack/${callum}`]);
    expect(f.lines()).toHaveLength(before);
    expect(fightNow(f.t.world, f.storyId)?.turn).toBe(f.sarah);
  });

  it("switched on, the AI's pick is done, by the same dice and the same rules, for one request", async () => {
    setSetting(f.t.world, { partyAsks: true });
    await twins();
    const lines = await since(asking);
    expect(struck(lines)).toEqual([callum]);
    expect(lines[0]!.dice.tell?.says).toBe("Sarah goes for Callum Reyes.");
    expect(fightNow(f.t.world, f.storyId)?.turn).not.toBe(f.sarah);
    expect(requests()).toMatchObject([{ job: "fights", ok: true }]);
    f.takeBack();
    expect(fightNow(f.t.world, f.storyId)?.turn).toBe(f.sarah);
  });

  it("asks nobody where one thing is plainly best, nor about an enemy", async () => {
    setSetting(f.t.world, { partyAsks: true });
    f.sheet("walter", { vitals: vitals(40), attacks: [blow("Claw", 6)] });
    await twins();
    changeHitPoints(f.t.world, f.storyId, { personId: f.walter, action: "damage", amount: 35 }, quiet);
    expect(struck(await since(asking))[0]).toBe(f.walter);
    f.until(callum);
    await asking();
    expect(requests()).toHaveLength(0);
  });

  it("does the app's own best when the answer can't be read, and when no AI is set up", async () => {
    setSetting(f.t.world, { partyAsks: true });
    f.t.app.setNarrator({ ...f.t.app.getNarrator(), model: "stand-in-unreadable-notes" });
    await twins();
    expect(struck(await since(asking))).toEqual([f.walter]);
    f.takeBack();
    f.t.app.setNarrator({ ...f.t.app.getNarrator(), connectionId: null });
    f.t.app.setNoteTaker({ ...f.t.app.getNoteTaker(), connectionId: null });
    expect(struck(await since(asking))).toEqual([f.walter]);
  });

  it("does nothing when the fight went on while it was thought about", async () => {
    setSetting(f.t.world, { partyAsks: true });
    await twins();
    const wait = asking();
    f.next();
    const now = f.lines().length;
    await wait;
    expect(f.lines()).toHaveLength(now);
  });

  it("the switch is kept with the world", () => {
    expect(setSetting(f.t.world, { partyAsks: true }).partyAsks).toBe(true);
    expect(setSetting(f.t.world, { mode: "full" }).partyAsks).toBe(true);
    expect(setSetting(f.t.world, { partyAsks: false }).partyAsks).toBeUndefined();
  });
});
