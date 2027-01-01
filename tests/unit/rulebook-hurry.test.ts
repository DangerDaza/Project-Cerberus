// Running and slipping away in one turn (docs/rulebook.md R203): the Dash action and the Disengage action are two, and
// each takes one thing of the turn, told to the narrator or walked on a map. So do guarding and first aid beside them.
// Every rule is held against the book's sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { standOf } from "../../src/shared/rulebook-board.ts";
import { feetLeft, hurriesOf, hurryCosts, hurryWhy } from "../../src/shared/rulebook-turn.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { boardNow, mapView, walkTo } from "../../src/server/rulebook/board.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { stanceNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { tellInFight } from "../../src/server/rulebook/tell.ts";
import { TELL_RULES } from "../../src/server/rulebook/tellwords.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const plainWords = (blocks: readonly RuleBlock[]): string =>
  blocks
    .map((b) => ("text" in b ? b.text : ""))
    .join("\n")
    .replace(/\u2019/g, "'")
    .replace(/\*/g, "");
const words = (id: string): string => plainWords((book.section(id) ?? fail(`no section ${id}`)).section.blocks);
const spellWords = (id: string): string => plainWords((book.entry(id) ?? fail(`no entry ${id}`)).at.section.blocks);

describe("what the book says", () => {
  it("running and slipping away are two actions, and a turn is one action at a time", () => {
    expect(words("rules-glossary/rules-definitions/dash-action")).toContain("When you take the Dash action, you gain extra movement for the current turn.");
    expect(words("rules-glossary/rules-definitions/disengage-action")).toContain("If you take the Disengage action, your movement doesn't provoke Opportunity Attacks for the rest of the current turn.");
    expect(words("playing-the-game/actions/one-thing-at-a-time")).toContain("You can take only one action at a time.");
    expect(words("playing-the-game/combat/the-order-of-combat/your-turn")).toContain("On your turn, you can move a distance up to your Speed and take one action.");
  });

  it("a Rogue takes one of them as a Bonus Action, and Haste gives one action more that either can be", () => {
    expect(words("classes/rogue/rogue-class-features/level-2-cunning-action")).toContain("On your turn, you can take one of the following actions as a Bonus Action: Dash, Disengage, or Hide.");
    expect(spellWords("spell:haste")).toContain("That action can be used to take only the Attack (one attack only), Dash, Disengage, Hide, or Utilize action.");
  });
});

describe("what of a turn can pay for them", () => {
  const full = { actions: 1, bonus: true, haste: false };

  it("the Bonus Action for a Rogue or a Monk, each action, and Haste's own last", () => {
    expect(hurriesOf(full, false)).toEqual(["action"]);
    expect(hurriesOf(full, true)).toEqual(["bonus", "action"]);
    expect(hurriesOf({ ...full, actions: 2 }, false)).toEqual(["action", "action"]);
    expect(hurriesOf({ ...full, haste: true }, false)).toEqual(["action", "haste"]);
    expect(hurriesOf({ actions: 0, bonus: false, haste: true }, true)).toEqual(["haste"]);
    expect(hurriesOf({ actions: -1, bonus: false, haste: false }, true)).toEqual([]);
  });

  it("each of the two takes one of its own, or there is not enough", () => {
    expect(hurryCosts(["action"], { dash: true }, false)).toEqual(["action"]);
    expect(hurryCosts(["action"], { slips: true }, false)).toEqual(["action"]);
    expect(hurryCosts(["action"], { dash: true, slips: true }, false)).toBeNull();
    expect(hurryCosts(["bonus", "action"], { dash: true, slips: true }, false)).toEqual(["bonus", "action"]);
    expect(hurryCosts(["action", "haste"], { dash: true, slips: true }, false)).toEqual(["action", "haste"]);
    // Expeditious Retreat's Bonus Action is for the run alone.
    expect(hurryCosts(["action"], { dash: true, slips: true }, true)).toEqual(["action", "bonus"]);
    expect(hurryCosts([], { slips: true }, true)).toBeNull();
    expect(hurryCosts([], {}, false)).toEqual([]);
  });

  it("says why a turn does not hold what was told", () => {
    expect(hurryWhy(["slipping away", "running"])).toBe("Slipping away and running take an action each, and the turn does not hold that many.");
    expect(hurryWhy(["guarding", "slipping away", "running"])).toBe("Guarding, slipping away and running take an action each, and the turn does not hold that many.");
    expect(TELL_RULES).toContain("Only when the player says they take that care: running and slipping away in the same turn are two things, and take an action each.");
  });
});

describe("in a fight", () => {
  let t: TestApp;
  const d20 = bookDice.d20;
  const die = bookDice.die;

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    bookDice.d20 = () => 10;
    bookDice.die = () => 2;
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => {
    bookDice.d20 = d20;
    bookDice.die = die;
    t.cleanup();
  });

  const quiet = { writing: false };
  const sam = (): number => personId(t.world, "Sam Calloway");
  const walter = (): number => personId(t.world, "Walter Brask");
  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (initiative: number) => ({ hpMax: 200, ac: 12, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const casting = { ability: "int", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: ["Haste", "Expeditious Retreat"].map((name) => ({ name, per: 0, asLevel: 0 })) };
  const cls = (key: string, level: number) => ({ character: { cls: `class:${key}`, level, species: null, background: null, choices: { method: "own", scores: plain, subclass: level >= 3 } } });
  const turn = (storyId: number): number => fightNow(t.world, storyId)!.turn;
  const until = (storyId: number, who: number): void => {
    for (let n = 0; n < 8 && turn(storyId) !== who; n++) fightDo(t.world, storyId, { do: "next" }, quiet);
    expect(turn(storyId)).toBe(who);
  };
  const round = (storyId: number): void => {
    until(storyId, walter());
    until(storyId, sam());
  };
  /** Sam against Walter, and it is Sam's turn. */
  const begun = async (sheet: Record<string, unknown> = {}, ground?: string): Promise<number> => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(9), attacks: [fists], ...sheet } as never);
    setSheet(t.world, walter(), { scores: plain, proficiency: 3, vitals: vitals(1), attacks: [fists] } as never);
    const storyId = await startStory(t, ["Walter Brask"]);
    fightDo(t.world, storyId, { do: "start", ...(ground ? { ground } : {}), fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }] }, quiet);
    until(storyId, sam());
    return storyId;
  };
  const left = (storyId: number) => turnLeftNow(t.world, storyId, sam())!.left;
  const tell = (storyId: number, text: string) => tellInFight(t.app, t.world, storyId, { text }, quiet);
  const rolls = (storyId: number): DiceRoll[] => t.play.getState(t.world, storyId).messages.flatMap((m) => (m.dice ? [m.dice] : []));
  const spent = (storyId: number) => rolls(storyId).filter((d) => d.tell && d.spends).at(-1)?.spends;
  const BOTH = "I dash behind the cart and slip away";
  const REFUSED = "Sam Calloway: Slipping away and running take an action each, and the turn does not hold that many. Tell the narrator something that takes less, or end the turn.";

  it("told both in one breath with one action, nothing happens and nothing is spent", async () => {
    const storyId = await begun();
    const before = rolls(storyId).length;
    await expect(tell(storyId, BOTH)).rejects.toThrow(REFUSED);
    expect(rolls(storyId)).toHaveLength(before);
    expect(left(storyId)).toMatchObject({ actions: 1, bonus: true, feet: 0, dashes: 0 });
    // Either of them alone is theirs to do.
    await tell(storyId, "I slip away behind the cart");
    expect(spent(storyId)).toMatchObject({ costs: ["action"] });
    expect(stanceNow(t.world, storyId).slips.has(sam())).toBe(true);
    await expect(tell(storyId, "I dash behind the stove")).rejects.toThrow("Their action is used this turn.");
  });

  it("a Rogue does both, one for the Bonus Action and one for the action", async () => {
    const storyId = await begun(cls("rogue", 2));
    await tell(storyId, BOTH);
    expect(spent(storyId)).toMatchObject({ costs: ["action", "bonus"], dash: true, feet: 15 });
    expect(left(storyId)).toMatchObject({ actions: 0, bonus: false, dashes: 1 });
    expect(stanceNow(t.world, storyId).slips.has(sam())).toBe(true);
    expect(feetLeft(left(storyId), 30)).toBe(45);
  });

  it("a Rogue who runs for the action keeps the Bonus Action, and runs for the Bonus Action once the action is gone", async () => {
    const storyId = await begun(cls("rogue", 2));
    await tell(storyId, "I dash behind the cart");
    expect(spent(storyId)).toMatchObject({ costs: ["action"], dash: true });
    await tell(storyId, "I dash behind the stove");
    expect(spent(storyId)).toMatchObject({ costs: ["bonus"], dash: true });
    await expect(tell(storyId, "I dash behind the door")).rejects.toThrow("Their action is used this turn.");
  });

  it("with Haste the second of them takes the action it gives", async () => {
    const storyId = await begun({ casting });
    castSpell(t.world, storyId, { personId: sam(), spell: "Haste", targets: [sam()] }, quiet);
    round(storyId);
    await tell(storyId, BOTH);
    expect(spent(storyId)).toMatchObject({ costs: ["action", "haste"], dash: true });
    expect(left(storyId)).toMatchObject({ actions: 0, haste: false, bonus: true });
  });

  it("with Action Surge the second of them takes the action it gives", async () => {
    const storyId = await begun(cls("fighter", 2));
    useFeature(t.world, storyId, { personId: sam(), action: "action-surge" }, quiet);
    await tell(storyId, BOTH);
    expect(spent(storyId)).toMatchObject({ costs: ["action", "action"], dash: true });
    expect(left(storyId).actions).toBe(0);
  });

  it("with Expeditious Retreat the run takes the Bonus Action and slipping away the action", async () => {
    const storyId = await begun({ casting });
    castSpell(t.world, storyId, { personId: sam(), spell: "Expeditious Retreat", targets: [] }, quiet);
    await expect(tell(storyId, BOTH)).rejects.toThrow(REFUSED);
    round(storyId);
    await tell(storyId, BOTH);
    expect(spent(storyId)).toMatchObject({ costs: ["action", "bonus"], dash: true });
  });

  it("guarding and first aid beside a run take an action of their own", async () => {
    const storyId = await begun();
    await expect(tell(storyId, "I dash behind the cart and guard myself")).rejects.toThrow("Sam Calloway: Guarding and running take an action each, and the turn does not hold that many.");
    await expect(tell(storyId, "I dash behind the cart and give Walter Brask first aid")).rejects.toThrow("Sam Calloway: First aid and running take an action each, and the turn does not hold that many.");
    expect(left(storyId)).toMatchObject({ actions: 1, feet: 0 });

    const rogue = await begun(cls("rogue", 2));
    await tell(rogue, "I dash behind the cart and guard myself");
    expect(spent(rogue)).toMatchObject({ costs: ["action", "bonus"], dash: true });
    expect(stanceNow(t.world, rogue).guard.has(sam())).toBe(true);
  });

  it("with the action gone on a blow, both are refused for that", async () => {
    const storyId = await begun();
    attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: "Fists" }, quiet);
    await expect(tell(storyId, BOTH)).rejects.toThrow("Sam Calloway: Their action is used this turn.");
  });

  it("on a map it is the same: Haste's action pays for the second of them", async () => {
    const storyId = await begun({ casting }, "open");
    const view = () => mapView(t.world, storyId)!.walks.find((w) => w.personId === sam())!;
    const at = () => standOf(boardNow(t.world, storyId)!, sam())!;
    castSpell(t.world, storyId, { personId: sam(), spell: "Haste", targets: [sam()] }, quiet);
    round(storyId);
    expect(view()).toMatchObject({ feet: 60, dashed: 120, hurry: ["action", "haste"] });
    // Away from Walter and back, until their feet alone carry them no farther: then the next step is a run.
    const from = at();
    const there = { x: from.x - 7, y: from.y };
    walkTo(t.world, storyId, { personId: sam(), to: there }, quiet);
    expect(rolls(storyId).at(-1)!.spends).toMatchObject({ costs: [], feet: 35 });
    walkTo(t.world, storyId, { personId: sam(), to: { x: from.x, y: from.y }, dash: true, slips: true }, quiet);
    expect(rolls(storyId).at(-1)!.spends).toMatchObject({ costs: ["action", "haste"], dash: true, feet: 35 });
    expect(left(storyId)).toMatchObject({ actions: 0, haste: false });
  });
});
