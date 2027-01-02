// Harm told in the story outside a fight is really dealt (docs/rulebook.md R174).
//
// The narrator calls for it as it calls for a spell (spoken.ts), and says in
// words what does it and how bad it is. The dice, the difficulty and what
// becomes of everybody are the app's.

import type { Ability } from "../../shared/rulebook.ts";
import { DAMAGE_TYPES, damageTypeFrom, type DamageType } from "../../shared/rulebook-full.ts";
import { fallDice } from "../../shared/rulebook-aloft.ts";
import { hasFeature } from "../../shared/rulebook-features.ts";
import type { Given } from "../../shared/rulebook-lasting.ts";
import { harmDice, HARMS, HARM_ABILITIES, WATER_DC, type RawHarmCall } from "../../shared/rulebook-harm.ts";
import { abilityModifier, incapacitated } from "../../shared/rulebook-play.ts";
import type { AiTool } from "../ai/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { changeHitPoints, hurtNow, rollCheckNow, sceneIds, standingIn } from "./full.ts";
import { bookDice, countedConditions, sheetOf } from "./light.ts";
import { conditionsFor } from "../../shared/rulebook-attack.ts";
import { enclosedIn, goneFrom, outside } from "../../shared/rulebook-wards.ts";
import { sheetIn } from "./shape.ts";
import { lastingNow } from "./stance.ts";
import { totalLevel } from "../../shared/rulebook-multi.ts";

export const HARM_TOOL: AiTool = {
  name: "harm",
  description:
    "Deals harm that comes to people in the scene outside a fight: a fall, a trap, fire, falling stone, poison. Call it when something in the story would hurt somebody, right after writing the story up to the moment it reaches them. The app rolls it, with any saving throw, and the result reaches you as <dice> lines, and you go on from them. This is the only way anyone is hurt outside a fight. Give everything that happens at the same moment in one call. Never for blows people strike at each other, which are a fight, never for a harm a <dice> line has settled, and never while a fight is on.",
  takes: {
    type: "object",
    properties: {
      harms: {
        type: "array",
        items: {
          type: "object",
          properties: {
            at: { type: "array", items: { type: "string" }, description: "Whom it reaches, spelled exactly as in the cast. Left out for the player's character." },
            by: { type: "string", description: "What does it, in a few words: a falling beam." },
            how: { type: "string", enum: [...HARMS], description: "slight bruises or singes, serious lays somebody up, deadly kills ordinary people. Left out for a fall." },
            kind: { type: "string", enum: [...DAMAGE_TYPES] },
            save: { type: "string", enum: HARM_ABILITIES.split(", "), description: "Only where they could still leap clear or withstand it. Left out for a fall, and where a roll has just failed and this follows from it." },
            feet: { type: "number", description: "Only for a fall: how far they fall, in feet." },
            water: { type: "boolean", description: "Only for a fall: they come down in deep water." },
          },
          required: ["by"],
        },
      },
    },
    required: ["harms"],
  },
};

type Someone = { id: number; name: string };

export const helpless = (world: WorldDb, storyId: number, id: number): boolean =>
  incapacitated(conditionsFor(countedConditions(world, storyId, id).map((c) => c.name), standingIn(world, storyId, id).standing));

/** Deals one harm to everybody it reaches. `find` knows people by the names the narrator gives; `say` writes a line of the app's own. */
export function doHarm(world: WorldDb, storyId: number, call: RawHarmCall, find: (name: string) => Someone | undefined, say: (text: string, shown?: string) => void): void {
  const known: Someone[] = [];
  const others: string[] = [];
  const add = (p: Someone | undefined): void => {
    if (p && !known.some((k) => k.id === p.id)) known.push(p);
  };
  if (call.at.length === 0) add(world.getPerson(world.getStory(storyId)!.player_id));
  for (const name of call.at) {
    if (/^(?:everyone|everybody|all|all of them)$/i.test(name)) sceneIds(world, storyId).forEach((id) => add(world.getPerson(id)));
    else {
      const person = find(name);
      if (person) add(person);
      else others.push(name);
    }
  }
  const living = known.filter((p) => standingIn(world, storyId, p.id).standing.state !== "dead");
  if (living.length === 0 && others.length === 0) throw new UserError("Whom it was for is dead, and nothing hurts them any more.");

  // Whoever is on another plane or shut in a Resilient Sphere is not reached by it (docs/rulebook.md R172).
  const on = lastingNow(world, storyId);
  const reached = living.filter((p) => !outside(on, p.id));
  for (const p of living) if (!reached.includes(p)) say(`${call.by[0]!.toUpperCase()}${call.by.slice(1)} does not reach ${p.name}: ${(goneFrom(on, p.id) ?? enclosedIn(on, p.id))!.source}.`);

  // One thing that comes down on several is rolled once for all of them, as the book rolls a spell. Levels set how many dice are used.
  const pool: number[] = [];
  const dice = (count: number, sides: number): number[] => {
    while (pool.length < count) pool.push(bookDice.die(sides));
    return pool.slice(0, count);
  };
  for (const p of reached) {
    if (call.feet !== undefined) fall(world, storyId, p, call, say);
    else strike(world, storyId, p, call, dice);
  }
  if (others.length > 0) {
    const one = others.length === 1;
    const line = `${others.join(" and ")} ${call.feet !== undefined ? `${one ? "falls" : "fall"} ${call.feet} feet` : `${one ? "is" : "are"} reached by ${call.by}`}.`;
    say(`${line} No count is kept of them: write what a ${call.feet === undefined ? call.size : call.feet >= 30 ? "deadly" : "serious"} harm does to an ordinary person.`, line[0]!.toUpperCase() + line.slice(1));
  }
}

/** rules-glossary/rules-definitions/falling-hazard: "takes 1d6 Bludgeoning damage at the end of the fall for every 10 feet it fell, to a maximum of 20d6". */
function fall(world: WorldDb, storyId: number, p: Someone, call: RawHarmCall, say: (text: string) => void): void {
  const count = fallDice(call.feet!);
  if (count < 1) return say(`${p.name} falls ${call.feet} feet, which is too little to harm them.`);
  const rolled = Array.from({ length: count }, () => bookDice.die(6)).reduce((a, b) => a + b, 0);
  let half = false;
  if (call.water && !helpless(world, storyId, p.id)) {
    // "can use its Reaction to make a DC 15 Strength (Athletics) or Dexterity (Acrobatics) check": the better of the two is theirs.
    const sheet = sheetIn(world, storyId, p.id);
    const worth = (ability: "str" | "dex", skill: "athletics" | "acrobatics"): number =>
      abilityModifier(sheet.scores[ability]) + (sheet.expertise.includes(skill) ? 2 : sheet.skills.includes(skill) ? 1 : 0) * sheet.proficiency;
    const athletic = worth("str", "athletics") >= worth("dex", "acrobatics");
    const roll = rollCheckNow(world, storyId, { personId: p.id, kind: "check", ability: athletic ? "str" : "dex", skill: athletic ? "athletics" : "acrobatics", dc: WATER_DC, label: "coming down into the water head or feet first" }, { writing: false, settles: true });
    half = roll.check?.success === true;
  }
  const amount = half ? Math.floor(rolled / 2) : rolled;
  if (amount < 1) return;
  changeHitPoints(world, storyId, { personId: p.id, action: "damage", amount, kind: "Bludgeoning" }, { writing: false, from: "the fall", why: [`A fall of ${call.feet} feet${call.water ? ", into water" : ""}.`] });
}

function strike(world: WorldDb, storyId: number, p: Someone, call: RawHarmCall, dice: (count: number, sides: number) => number[]): void {
  const size = harmDice(call.size, totalLevel(sheetOf(world, p.id).character) || 1);
  const thrown = dice(size.count, size.sides);
  const rolled = thrown.reduce((a, b) => a + b, 0);
  const kind = damageTypeFrom(call.kind) ?? "";
  if (!call.save) {
    changeHitPoints(world, storyId, { personId: p.id, action: "damage", amount: rolled, ...(kind ? { kind } : {}) }, { writing: false, from: call.by, why: [`From ${call.by}.`] });
    return;
  }
  harmSaved(world, storyId, p, { by: call.by, save: call.save, dc: size.dc, thrown, sides: size.sides, kind, halves: true });
}

/** Harm a saving throw is made against: what it is, and what a success does to it. */
export interface SavedHarm {
  by: string;
  save: Ability;
  dc: number;
  /** The dice as they fell, and what kind of dice. */
  thrown: readonly number[];
  sides: number;
  kind: DamageType | "";
  /** A success halves it. False: it is then not hurt at all. */
  halves: boolean;
  /** The conditions the saving throw is made to avoid, by key. */
  against?: string[];
  /** What a failure leaves on them, and what is said of it. */
  leaves?: { gives: Given[]; says: string };
}

/** Somebody's saving throw against harm, with what it does to them, in one line. Answers whether they made it. */
export function harmSaved(world: WorldDb, storyId: number, p: Someone, h: SavedHarm): boolean {
  const rolled = h.thrown.reduce((a, b) => a + b, 0);
  // classes/rogue/rogue-class-features/level-7-evasion: no damage on a success and half on a failure, and not while Incapacitated.
  // It is for what "allows you to make a Dexterity saving throw to take only half damage".
  const evades = h.halves && h.save === "dex" && hasFeature(sheetIn(world, storyId, p.id).features, "evasion") && !helpless(world, storyId, p.id);
  const made = h.halves ? Math.floor(rolled / 2) : 0;
  const roll = rollCheckNow(
    world,
    storyId,
    { personId: p.id, kind: "save", ability: h.save, dc: h.dc, label: h.by, ...(h.against ? { against: h.against } : {}) },
    {
      writing: false,
      settles: true,
      ...(h.leaves ? { gives: (success: boolean) => (success ? [] : h.leaves!.gives) } : {}),
      hurts: (success) => {
        const amount = evades ? (success ? 0 : Math.floor(rolled / 2)) : success ? made : rolled;
        const says = [
          `${h.by[0]!.toUpperCase()}${h.by.slice(1)}: ${h.thrown.length}d${h.sides}, ${h.thrown.join(" + ")}${amount === rolled ? "" : `, and ${amount} of it reaches them`}.`,
          ...(evades ? ["Evasion."] : []),
          ...(!success && h.leaves ? [h.leaves.says] : []),
        ];
        const hurt = amount > 0 ? hurtNow(world, storyId, p.id, amount, h.kind, { from: h.by }) : null;
        return { ...(hurt ?? {}), says };
      },
    },
  );
  return roll.check?.success === true;
}
