// Expeditious Retreat (docs/rulebook.md R144): the casting is the Dash action as well, and while the spell is held
// the caster's Bonus Action takes that action, on a map, told to the narrator, and out of a spell's area. Every rule
// is held against the book's sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { canRun, standOf } from "../../src/shared/rulebook-board.ts";
import { givenWords, lastingSprint, type Given } from "../../src/shared/rulebook-lasting.ts";
import type { Square } from "../../src/shared/rulebook-map.ts";
import { givenShort } from "../../src/shared/rulebook-short.ts";
import { SPELL_LEAVES, dashesSays, spellKeeps } from "../../src/shared/rulebook-spell-leaves.ts";
import { feetLeft } from "../../src/shared/rulebook-turn.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { boardNow, mapView, walkTo } from "../../src/server/rulebook/board.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { lastingNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { tellInFight } from "../../src/server/rulebook/tell.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const plainWords = (blocks: readonly RuleBlock[]): string =>
  blocks
    .map((b) => ("text" in b ? b.text : "items" in b ? (b.items as string[]).join("\n") : ""))
    .join("\n")
    .replace(/\u2019/g, "'")
    .replace(/\*/g, "");
const words = (id: string): string => plainWords((book.section(id) ?? fail(`no section ${id}`)).section.blocks);
const spellWords = (id: string): string => plainWords((book.entry(id) ?? fail(`no entry ${id}`)).at.section.blocks);
const facts = (id: string) => (book.entry(id) ?? fail(`no entry ${id}`)).entry as unknown as { castingTime: string; range: string; duration: string; concentration: boolean };

const SAM = "Sam Calloway";
const ER = "Expeditious Retreat";
const FC = "Fog Cloud";

describe("what the book says", () => {
  const spell = spellWords("spell:expeditious-retreat");

  it("has the caster take the Dash action as it is cast, and again as a Bonus Action until the spell ends", () => {
    expect(spell).toContain("You take the Dash action, and until the spell ends, you can take that action again as a Bonus Action.");
    expect(facts("spell:expeditious-retreat")).toMatchObject({ castingTime: "Bonus Action", range: "Self", duration: "Concentration, up to 10 minutes", concentration: true });
  });

  it("makes the Dash action their Speed in movement more that turn, each time it is taken", () => {
    const dash = words("rules-glossary/rules-definitions/dash-action");
    expect(dash).toContain("When you take the Dash action, you gain extra movement for the current turn. The increase equals your Speed after applying any modifiers.");
    expect(dash).toContain("With a Speed of 30 feet, for example, you can move up to 60 feet on your turn if you Dash.");
  });

  it("names the Dash action alone: slipping away is another action, and a turn holds one Bonus Action", () => {
    expect(spellWords("spell:expeditious-retreat")).not.toContain("Disengage");
    expect(words("rules-glossary/rules-definitions/disengage-action")).toContain("If you take the Disengage action, your movement doesn't provoke Opportunity Attacks for the rest of the current turn.");
    expect(words("rules-glossary/rules-definitions/bonus-action")).toContain("You can't take more than one Bonus Action on a turn");
  });
});

describe("the words", () => {
  const given: Given = { what: "sprints", personId: 1, who: SAM, by: 1, source: ER, until: "fight", minutes: 10, cast: true, spell: ER };

  it("is on the list of what spells leave, on the caster, for the spell's ten minutes, with the casting's own Dash", () => {
    expect(SPELL_LEAVES[ER]).toEqual({ on: "self", leaves: [{ what: "sprints", until: "fight", minutes: 10 }], dashes: true });
    // No other spell on the list is a Dash as it is cast.
    expect(Object.entries(SPELL_LEAVES).filter(([, l]) => l.dashes).map(([name]) => name)).toEqual([ER]);
  });

  it("says what is on them, long and short", () => {
    expect(givenWords(given)).toBe("Sam Calloway can take the Dash action as a Bonus Action for 10 minutes, while Expeditious Retreat is held.");
    expect(givenShort(given)).toBe("runs for a Bonus Action");
    expect(dashesSays(SAM)).toBe("Sam Calloway takes the Dash action with it.");
  });

  it("tells the caster on the form what the app keeps of it", () => {
    expect(spellKeeps(ER, "the caster", true)).toBe("The caster can take the Dash action as a Bonus Action for 10 minutes, while Expeditious Retreat is held. In a fight the caster takes the Dash action as it is cast.");
  });

  it("knows who runs for a Bonus Action, and when a walk can take the Dash action", () => {
    expect(lastingSprint([given], 1)).toBe(true);
    expect(lastingSprint([given], 2)).toBe(false);
    expect(lastingSprint([{ ...given, what: "blurred" }], 1)).toBe(false);
    // Their action or the one Haste gives takes it, or their Bonus Action by this spell.
    expect(canRun({ hurry: ["action"] }, false)).toBe(true);
    expect(canRun({ hurry: [] }, false)).toBe(false);
    expect(canRun({ hurry: [], sprint: true }, false)).toBe(true);
    // Slipping away takes the first of what there is: running beside it takes a second thing, or this spell's.
    expect(canRun({ hurry: ["action"] }, true)).toBe(false);
    expect(canRun({ hurry: ["bonus", "action"] }, true)).toBe(true);
    expect(canRun({ hurry: ["action"], sprint: true }, true)).toBe(true);
  });
});

describe("in a story", () => {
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
  const sarah = (): number => personId(t.world, "Sarah");
  const walter = (): number => personId(t.world, "Walter Brask");
  const state = (storyId: number): PlayState => t.play.getState(t.world, storyId);
  const last = (storyId: number): { text: string; dice: DiceRoll } => {
    const m = state(storyId).messages.filter((x) => x.kind === "dice" && x.dice).at(-1)!;
    return { text: m.text, dice: m.dice! };
  };
  const cast = (storyId: number, by: number, name: string, targets: number[] = [], more: Record<string, unknown> = {}): DiceRoll => castSpell(t.world, storyId, { personId: by, spell: name, targets, ...more }, quiet);
  const hit = (storyId: number, by: number, at: number): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack: "Fists" }, quiet);
  const turn = (storyId: number): number => fightNow(t.world, storyId)!.turn;
  const next = (storyId: number): void => fightDo(t.world, storyId, { do: "next" }, quiet);
  const until = (storyId: number, who: number): void => {
    for (let n = 0; n < 8 && turn(storyId) !== who; n++) next(storyId);
    expect(turn(storyId)).toBe(who);
  };
  /** Round the table, to Sam's next turn. */
  const round = (storyId: number): void => {
    next(storyId);
    until(storyId, sam());
  };
  const left = (storyId: number, who: number) => turnLeftNow(t.world, storyId, who)!.left;
  const feet = (storyId: number, who: number): number => feetLeft(left(storyId, who), 30);
  const on = (storyId: number, who: number): Given[] => lastingNow(t.world, storyId).filter((g) => g.what === "sprints" && g.personId === who);
  const tell = (storyId: number, text: string) => tellInFight(t.app, t.world, storyId, { text }, quiet);

  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (initiative: number) => ({ hpMax: 200, ac: 12, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const SPELLS = [ER, FC, "Blur", "Misty Step", "Fire Bolt"];
  const casting = () => ({ ability: "int", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: SPELLS.map((name) => ({ name, per: 0, asLevel: 0 })) });
  const side = (who: number, s: "with" | "against") => ({ personId: who, side: s, surprised: false });
  /** Sam and Sarah cast, Walter has his fists. Sam acts first, then Sarah, then Walter. */
  const ready = async (): Promise<number> => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(9), attacks: [fists], casting: casting() } as never);
    setSheet(t.world, sarah(), { scores: plain, proficiency: 3, vitals: vitals(5), attacks: [fists], casting: casting() } as never);
    setSheet(t.world, walter(), { scores: plain, proficiency: 3, vitals: vitals(1), attacks: [fists] } as never);
    return startStory(t, ["Sarah", "Walter Brask"]);
  };
  const begun = async (ground?: string): Promise<number> => {
    const storyId = await ready();
    fightDo(t.world, storyId, { do: "start", ...(ground ? { ground } : {}), fighters: [side(sam(), "with"), side(sarah(), "with"), side(walter(), "against")] }, quiet);
    until(storyId, sam());
    return storyId;
  };

  describe("as it is cast", () => {
    it("takes the Bonus Action and a spell slot, and is the Dash action: twice their Speed that turn, with the action still theirs", async () => {
      const storyId = await begun();
      expect(feet(storyId, sam())).toBe(30);
      const roll = cast(storyId, sam(), ER);
      expect(roll.spends).toEqual({ personId: sam(), costs: ["bonus", "slot"], dash: true });
      expect(feet(storyId, sam())).toBe(60);
      expect(left(storyId, sam())).toMatchObject({ actions: 1, bonus: false, dashes: 1 });
      expect(last(storyId).text).toContain("Spell. Sam Calloway casts Expeditious Retreat. Sam Calloway takes the Dash action with it.");
      // The action is still there for the Dash action once more: three times their Speed.
      await tell(storyId, "I dash for the far door");
      expect(last(storyId).dice.spends).toMatchObject({ costs: ["action"], dash: true });
      expect(feet(storyId, sam())).toBe(90);
    });

    it("leaves it on the caster for ten minutes, while the spell is held", async () => {
      const storyId = await begun();
      const roll = cast(storyId, sam(), ER);
      // What lasts by the minute says when in the story it began.
      expect(roll.gives).toEqual([{ what: "sprints", personId: sam(), who: SAM, by: sam(), source: ER, until: "fight", minutes: 10, since: expect.any(String), cast: true, spell: ER }]);
      expect(on(storyId, sam())).toHaveLength(1);
      expect(on(storyId, sarah())).toHaveLength(0);
      expect(state(storyId).rulebook?.casting?.find((c) => c.personId === sam())?.holding).toBe(ER);
    });

    it("spent and not rolled, is no Dash and leaves nothing", async () => {
      const storyId = await begun();
      const roll = cast(storyId, sam(), ER, [], { plain: true });
      expect(roll.spends).toEqual({ personId: sam(), costs: ["bonus", "slot"] });
      expect(feet(storyId, sam())).toBe(30);
      expect(on(storyId, sam())).toHaveLength(0);
    });

    it("does not make any other spell a Dash", async () => {
      const storyId = await begun();
      const roll = cast(storyId, sam(), "Misty Step");
      expect(roll.spends?.dash).toBeUndefined();
      expect(feet(storyId, sam())).toBe(30);
    });

    it("cast before a fight, takes no Dash, and is on them when the fight begins", async () => {
      const storyId = await ready();
      const roll = cast(storyId, sam(), ER);
      expect(roll.spends).toBeUndefined();
      expect(last(storyId).text).not.toContain("takes the Dash action");
      fightDo(t.world, storyId, { do: "start", fighters: [side(sam(), "with"), side(sarah(), "with"), side(walter(), "against")] }, quiet);
      until(storyId, sam());
      expect(on(storyId, sam())).toHaveLength(1);
      await tell(storyId, "I dash across the yard");
      expect(last(storyId).dice.spends).toMatchObject({ costs: ["bonus"], dash: true });
    });
  });

  describe("told to the narrator on a later turn", () => {
    /** Sam cast it a round ago, and it is his turn again. */
    const held = async (): Promise<number> => {
      const storyId = await begun();
      cast(storyId, sam(), ER);
      round(storyId);
      expect(left(storyId, sam())).toMatchObject({ actions: 1, bonus: true, dashes: 0 });
      return storyId;
    };

    it("takes their Bonus Action for running, whatever the answer wrote, and leaves the action", async () => {
      const storyId = await held();
      await tell(storyId, "I dash for the far door");
      // The stand-in prices running as the action, as the book does for everyone else.
      expect(last(storyId).dice.spends).toMatchObject({ personId: sam(), costs: ["bonus"], dash: true });
      expect(left(storyId, sam())).toMatchObject({ actions: 1, bonus: false });
      expect(feet(storyId, sam())).toBe(60);
      // The action is still there for a blow.
      hit(storyId, sam(), walter());
      expect(left(storyId, sam()).actions).toBe(0);
    });

    it("tells the narrator that running takes only their Bonus Action, while that is there", async () => {
      const storyId = await held();
      await tell(storyId, "I look around");
      expect(standinHeard.at(-1)!.all).toContain("Running takes only their Bonus Action: slipping away still takes their action.");
      await tell(storyId, "I dash for the far door");
      await tell(storyId, "I look around again");
      expect(standinHeard.at(-1)!.all).not.toContain("Running takes only their Bonus Action");
    });

    it("takes the action for a second Dash in the turn, the Bonus Action being spent", async () => {
      const storyId = await held();
      await tell(storyId, "I dash for the far door");
      await tell(storyId, "I dash on down the lane");
      expect(last(storyId).dice.spends).toMatchObject({ costs: ["action"], dash: true });
      expect(feet(storyId, sam())).toBe(90);
      // Nothing is left to run with a third time.
      await expect(tell(storyId, "I dash once more")).rejects.toThrow(/Their action is used this turn/);
      expect(feet(storyId, sam())).toBe(90);
    });

    it("takes the action for slipping away, as for everyone", async () => {
      const storyId = await held();
      await tell(storyId, "I slip away from them");
      expect(last(storyId).dice.spends).toMatchObject({ costs: ["action"] });
      expect(left(storyId, sam())).toMatchObject({ actions: 0, bonus: true });
    });

    it("is nobody else's: somebody without the spell on them runs with their action", async () => {
      const storyId = await held();
      next(storyId);
      expect(turn(storyId)).toBe(sarah());
      await tell(storyId, "I dash for the far door");
      expect(last(storyId).dice.spends).toMatchObject({ personId: sarah(), costs: ["action"], dash: true });
    });

    it("ends when the spell is held no longer", async () => {
      const storyId = await held();
      // Another spell that is held takes its place.
      cast(storyId, sam(), "Blur");
      expect(on(storyId, sam())).toHaveLength(0);
      round(storyId);
      await tell(storyId, "I dash for the far door");
      expect(last(storyId).dice.spends).toMatchObject({ costs: ["action"], dash: true });
    });
  });

  describe("out of a spell's area", () => {
    it("takes the Bonus Action for the Dash that gets them out of the fog", async () => {
      const storyId = await begun();
      cast(storyId, sam(), ER);
      next(storyId);
      // Sarah's fog is around Sam: 20 feet to its edge, and no Difficult Terrain.
      cast(storyId, sarah(), FC, [sam()]);
      until(storyId, sam());
      // His action is spent, and he has walked 15 of his 30 feet: 15 are left, and the way out is 20.
      t.world.addMessage({ storyId, sceneId: t.world.currentScene(storyId)!.id, turnId: null, role: "event", kind: "dice", text: "He looks for the way.", data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, spends: { personId: sam(), costs: ["action"], feet: 15 } } });
      expect(left(storyId, sam())).toMatchObject({ actions: 0, bonus: true });
      const fog = lastingNow(t.world, storyId).find((g) => g.what === "within" && g.personId === sam())!;
      const roll = grab(t.world, storyId, { personId: sam(), targetId: sam(), does: "leave", by: fog.by, source: fog.source, dash: true }, quiet);
      expect(roll.spends).toMatchObject({ personId: sam(), costs: ["bonus"], dash: true });
      expect(lastingNow(t.world, storyId).some((g) => g.what === "within" && g.personId === sam())).toBe(false);
    });
  });

  describe("on a map", () => {
    const at = (storyId: number, id: number): Square => {
      const s = standOf(boardNow(t.world, storyId)!, id)!;
      return { x: s.x, y: s.y };
    };
    const walkView = (storyId: number) => mapView(t.world, storyId)!.walks.find((w) => w.personId === sam())!;
    const walk = (storyId: number, to: Square, more: Record<string, unknown> = {}): void => walkTo(t.world, storyId, { personId: sam(), to, ...more }, quiet);

    it("the casting's Dash is in the feet the map shows, and the Bonus Action takes a walk past their Speed from the next turn", async () => {
      const storyId = await begun("open");
      expect(walkView(storyId)).toMatchObject({ feet: 30, dashed: 60, hurry: ["action"] });
      expect(walkView(storyId).sprint).toBeUndefined();
      cast(storyId, sam(), ER);
      // Cast, it has spent the Bonus Action: this turn only the action takes the Dash action again.
      expect(walkView(storyId)).toMatchObject({ feet: 60, dashed: 90, hurry: ["action"] });
      expect(walkView(storyId).sprint).toBeUndefined();
      round(storyId);
      expect(walkView(storyId)).toMatchObject({ feet: 30, dashed: 60, hurry: ["action"], sprint: true });
      const from = at(storyId, sam());
      // Eight squares along the row: 40 feet, 10 more than their Speed.
      walk(storyId, { x: from.x - 8, y: from.y }, { dash: true });
      expect(last(storyId).dice.spends).toMatchObject({ personId: sam(), costs: ["bonus"], feet: 40, dash: true });
      expect(left(storyId, sam())).toMatchObject({ actions: 1, bonus: false });
      expect(walkView(storyId)).toMatchObject({ feet: 20, dashed: 50, hurry: ["action"] });
      expect(walkView(storyId).sprint).toBeUndefined();
    });

    it("a walk within their Speed takes nothing, and a second one past it takes the action", async () => {
      const storyId = await begun("open");
      cast(storyId, sam(), ER);
      round(storyId);
      const from = at(storyId, sam());
      walk(storyId, { x: from.x - 2, y: from.y }, { dash: true });
      expect(last(storyId).dice.spends).toMatchObject({ costs: [], feet: 10 });
      expect(last(storyId).dice.spends?.dash).toBeUndefined();
      walk(storyId, { x: from.x - 7, y: from.y }, { dash: true });
      expect(last(storyId).dice.spends).toMatchObject({ costs: ["bonus"], dash: true });
      // 35 feet are walked of 60. Three squares on take 15 more; then 10 are left, and three more squares are past them.
      walk(storyId, { x: from.x - 9, y: from.y });
      walk(storyId, { x: from.x - 9, y: from.y - 3 });
      expect(walkView(storyId)).toMatchObject({ feet: 0, dashed: 30, hurry: ["action"] });
      walk(storyId, { x: from.x - 9, y: from.y - 6 }, { dash: true });
      expect(last(storyId).dice.spends).toMatchObject({ costs: ["action"], dash: true });
      expect(left(storyId, sam())).toMatchObject({ actions: 0, bonus: false, dashes: 2 });
    });

    it("slipping away takes the action, and running beside it the Bonus Action", async () => {
      const storyId = await begun("open");
      cast(storyId, sam(), ER);
      round(storyId);
      const from = at(storyId, sam());
      walk(storyId, { x: from.x - 8, y: from.y }, { dash: true, slips: true });
      expect(last(storyId).dice.spends).toMatchObject({ costs: ["action", "bonus"], dash: true });
      expect(left(storyId, sam())).toMatchObject({ actions: 0, bonus: false });
    });

    it("with the action spent, still runs for the Bonus Action, and cannot slip away", async () => {
      const storyId = await begun("open");
      cast(storyId, sam(), ER);
      round(storyId);
      cast(storyId, sam(), "Fire Bolt", [walter()]);
      expect(walkView(storyId)).toMatchObject({ feet: 30, dashed: 60, hurry: [], sprint: true });
      const from = at(storyId, sam());
      expect(() => walk(storyId, { x: from.x - 8, y: from.y }, { dash: true, slips: true })).toThrow(/nothing left this turn to take the Disengage action with/);
      walk(storyId, { x: from.x - 8, y: from.y }, { dash: true });
      expect(last(storyId).dice.spends).toMatchObject({ costs: ["bonus"], dash: true });
    });

    it("without the spell, a walk past their Speed takes the action", async () => {
      const storyId = await begun("open");
      const from = at(storyId, sam());
      walk(storyId, { x: from.x - 8, y: from.y }, { dash: true });
      expect(last(storyId).dice.spends).toMatchObject({ costs: ["action"], dash: true });
    });
  });
});
