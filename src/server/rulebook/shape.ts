// Playing by the rule book: a Druid in a Beast's form.
//
// The rules are in src/shared/rulebook-shape.ts. Here is the reading: which
// form someone is in now, read back from the story's lines like everything
// else of the rule book, and their sheet as the story plays it while the form
// lasts. Wherever a story rolls for someone, it reads their sheet with
// `sheetIn`, so the Beast's Strength, Armor Class and attacks are the ones
// that count for exactly as long as the form does, and nothing has to be put
// on a sheet or taken off again.

import { inHand } from "../../shared/rulebook-lamps.ts";
import { abilityModifier, type Sheet } from "../../shared/rulebook-play.ts";
import { weakened } from "../../shared/rulebook-hits.ts";
import { armorNamed } from "../../shared/rulebook-armor.ts";
import { thingKey } from "../../shared/rulebook-goods.ts";
import { eatenAway, eatenOf } from "../../shared/rulebook-eaten.ts";
import { drainedOf, type Given } from "../../shared/rulebook-lasting.ts";
import { formFromStatBlock } from "../../shared/rulebook-sheet.ts";
import { beastNamed, shapedSheet, type BeastForm } from "../../shared/rulebook-shape.ts";
import type { UseEvent } from "../../shared/rulebook-classes.ts";
import { grown } from "../../shared/rulebook-gills.ts";
import { headsOf, withHeads } from "../../shared/rulebook-heads.ts";
import { inForm, shiftOf } from "../../shared/rulebook-forms.ts";
import { bodyOf, inBody } from "../../shared/rulebook-possess.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { srd } from "./library.ts";
import { isReshaped, madeSheet, selfIn } from "./curses.ts";
import { fightNow } from "./fight.ts";
import { packFor } from "./goods.ts";
import { listSheets, sheetOf } from "./light.ts";
import { lastingNow } from "./stance.ts";
import { isOn } from "./used.ts";
import { classLevel } from "../../shared/rulebook-multi.ts";

const TORCH_NAME = "Torch";

/** The book's stat blocks as forms, each read once: the book does not change while the app runs. */
const forms = new Map<string, BeastForm | null>();

/** A Beast of the book as a form, by its stat block's id. Nothing for anything that is no Beast a Druid can become. */
export function formOf(id: string): BeastForm | null {
  if (forms.has(id)) return forms.get(id) ?? null;
  const view = beastNamed(id) ? srd().entry(id) : null;
  const form = view && view.entry.kind === "creature" ? formFromStatBlock(view.entry, view.statBlock) : null;
  forms.set(id, form);
  return form;
}

/**
 * The Beast's form someone is in now, or nothing. The line that switched
 * their Wild Shape on names the Beast; a name the book has no Beast for (one
 * typed in before the forms were a list) gives no form, and they play by
 * their own sheet as they did then.
 */
export function shapeNow(world: WorldDb, storyId: number, personId: number, events?: UseEvent[]): BeastForm | null {
  if (!isOn(world, storyId, personId, "wild-shape", events)) return null;
  let what = "";
  for (const m of world.listMessages(storyId)) {
    const use = m.kind === "dice" ? parseJson<DiceRoll>(m.data)?.use : undefined;
    if (use?.personId === personId && use.on === "wild-shape") what = use.what ?? "";
  }
  const beast = beastNamed(what);
  return beast ? formOf(beast.id) : null;
}

const druid = (sheet: Sheet): boolean => classLevel(sheet.character, "druid") >= 2;

/**
 * One person's sheet as a story plays it now: their own, or in a Beast's form
 * the Beast's stat block laid over it. Never save this one.
 */
export function sheetIn(world: WorldDb, storyId: number, personId: number, events?: UseEvent[]): Sheet {
  const own = selfIn(world, storyId, personId);
  const form = druid(own) ? shapeNow(world, storyId, personId, events) : null;
  // In a Beast's form nothing of what they wear counts, and it is as it was when they have their own again.
  const taken = takes(world, storyId);
  // Nor in a shape a spell gave them (docs/rulebook.md R289).
  const now = weakened(form ? shapedSheet(own, form) : isReshaped(world, storyId, personId) ? own : headed(torchIn(eatenAway(inForm(own, taken, personId), eatenOf(taken, personId, (thing) => hasAnother(world, storyId, personId, thing))), taken, personId), taken, personId), drainedOf(taken, personId));
  // Whoever has somebody's body has its Strength, Dexterity and Constitution (docs/rulebook.md R276).
  const body = bodyOf(taken, personId);
  return body ? inBody(now, sheetIn(world, storyId, body.personId, events)) : now;
}

/** A Hydra bites as often as it has heads, and how many that is changes as it fights (heads.ts). */
function headed(sheet: Sheet, on: readonly Given[], personId: number): Sheet {
  const heads = sheet.multiattack ? headsOf(sheet, on, personId) : undefined;
  return heads === undefined ? sheet : { ...sheet, multiattack: withHeads(sheet.multiattack!, heads) };
}

/**
 * Whether somebody has another of a thing that is gone: then it is that one they wear or wield, and it is whole. Armor
 * is not put on in the middle of a fight: the lightest takes a minute ("The category determines how long it takes to don
 * or doff the armor", equipment/armor).
 */
export const hasAnother = (world: WorldDb, storyId: number, personId: number, thing: string): boolean =>
  !(armorNamed(thing) && fightNow(world, storyId)) && packFor(world, personId).things.some((t) => thingKey(t.name) === thingKey(thing));

/**
 * equipment/adventuring-gear/torch-1-cp: "you can attack with the Torch, using it as a Simple Melee weapon. On a hit,
 * the target takes 1 Fire damage." So it is there for as long as one burns in their hand.
 */
function torchIn(plain: Sheet, on: readonly Given[], personId: number): Sheet {
  // And what Alter Self has them strike with (docs/rulebook.md R285).
  const sheet = grown(plain, on, personId);
  const own = sheet.attacks ?? [];
  if (!inHand(on, personId).some((g) => g.source === TORCH_NAME) || own.some((a) => a.name === TORCH_NAME)) return sheet;
  return { ...sheet, attacks: [...own, { name: TORCH_NAME, reach: "melee", span: "reach 5 ft.", bonus: abilityModifier(sheet.scores.str) + sheet.proficiency, damage: [{ count: 0, sides: 0, plus: 1, kind: "Fire" }], rider: "" }] };
}

/** What has taken from somebody's scores in this story until a Long Rest, and from what they wear and wield until it is mended, the torches that burn, how many heads a Hydra has, which form a Werewolf is in, and whose body a Ghost has. Nearly no story has any, so its lines are read only where one does. */
const takes = (world: WorldDb, storyId: number): Given[] =>
  world.listMessages(storyId).some((m) => m.kind === "dice" && m.data && /"what":"(?:drained|eaten|glows|heads|formed|possessed|altered)"/.test(m.data)) ? lastingNow(world, storyId).filter((g) => g.what === "formed" || g.what === "possessed" || g.what === "drained" || g.what === "eaten" || g.what === "glows" || g.what === "heads" || g.what === "altered") : [];

/** Everyone's sheets as a story plays them now. */
export function sheetsIn(world: WorldDb, storyId: number): Record<number, Sheet> {
  const sheets = listSheets(world);
  const lower = takes(world, storyId);
  for (const [id, plain] of Object.entries(sheets)) {
    const now = madeSheet(world, storyId, Number(id));
    const own = now ?? plain;
    if (now) sheets[Number(id)] = now;
    const form = druid(own) ? shapeNow(world, storyId, Number(id)) : null;
    if (form || lower.length > 0 || shiftOf(own)) sheets[Number(id)] = weakened(form ? shapedSheet(own, form) : isReshaped(world, storyId, Number(id)) ? own : headed(torchIn(eatenAway(inForm(own, lower, Number(id)), eatenOf(lower, Number(id), (thing) => hasAnother(world, storyId, Number(id), thing))), lower, Number(id)), lower, Number(id)), drainedOf(lower, Number(id)));
  }
  for (const g of lower) if (g.what === "possessed" && sheets[g.by] && sheets[g.personId]) sheets[g.by] = inBody(sheets[g.by]!, sheets[g.personId]!);
  return sheets;
}
