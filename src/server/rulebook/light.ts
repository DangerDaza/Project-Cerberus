// Playing by the rule book, the Light way: a world's switch, people's sheets,
// rolling a check, and the narrator asking for one.
//
// Four rules hold this together:
//
//   1. Off means off. A world starts with the switch off, and while it is off
//      nothing in this file adds a word to what the narrator is sent or
//      changes a word of what it writes. Sheets written earlier are kept and
//      simply not used.
//   2. Code decides and rolls; the narrator describes. Whether a check
//      succeeds is worked out here, from the sheet, the conditions and the
//      app's own die. The narrator is told the outcome and never rolls.
//   3. Nothing sealed moves a die. Rolls are shown with their numbers, so a
//      condition the player may not know about would give itself away by
//      changing one. Only conditions a screen may see are counted.
//   4. Nothing new is kept in a world's file that an older Cerberus could not
//      open: the switch is two lines of the world's meta, and sheets and the
//      narrator's requests are entries in the rules store.

import type { Apart } from "../../shared/rulebook-tell.ts";
import { MULTIATTACK_MOST } from "../../shared/rulebook-multiattack.ts";
import { readActs } from "../../shared/rulebook-acts.ts";
import { readWorn } from "../../shared/rulebook-armor.ts";
import { randomInt } from "node:crypto";
import type { Condition } from "../../shared/rules.ts";
import {
  ABILITIES,
  CREATURE_SIZES,
  ABILITY_NAME,
  BOOK_CONDITIONS,
  DC_MAX,
  DC_MIN,
  DIFFICULTIES,
  PROFICIENCY_MAX,
  PROFICIENCY_MIN,
  RULEBOOK_MODES,
  SCORE_MAX,
  SCORE_MIN,
  SKILLS,
  TOOLS,
  bookCondition,
  checkName,
  difficultyWords,
  plainSheet,
  planCheckBest,
  readAgainst,
  readCheckTag,
  skillOf,
  toolOf,
  withoutCheckTag,
  type CheckAsk,
  type CompanionOf,
  type CalledOf,
  type FamiliarOf,
  type CheckInput,
  type RollLean,
  type CheckRoll,
  type RulebookPlay,
  type RulebookSetting,
  type RulebookWorldView,
  type Sheet,
  type SkillId,
  EXHAUSTION_MAX,
} from "../../shared/rulebook-play.ts";
import type { Ability } from "../../shared/rulebook.ts";
import { readAttacks } from "../../shared/rulebook-attack.ts";
import { eventLine, readVitals, type BookEvent, type Stood } from "../../shared/rulebook-full.ts";
import { readChallenge } from "../../shared/rulebook-encounter.ts";
import { readCharacter, readExperience, type Character, type OwnSpecies } from "../../shared/rulebook-levels.ts";
import { bornProblem, bornSettled, featProblem } from "../../shared/rulebook-born-swap.ts";
import { CLASS_EXTRAS } from "../../shared/rulebook-character.ts";
import { takenProblem } from "../../shared/rulebook-featlist.ts";
import { featsBeside } from "../../shared/rulebook-feats.ts";
import { drilledAt, swapProblem } from "../../shared/rulebook-mastery-swap.ts";
import { settledAt, spellSwapProblem } from "../../shared/rulebook-spell-swap.ts";
import { chosenOf, mostPrepared, spellHolds, syncChoices } from "./spellswap.ts";
import { FEATURES, featuresFor, readFeatures } from "../../shared/rulebook-features.ts";
import { classKeyOf } from "../../shared/rulebook-classes.ts";
import type { Drawn } from "../../shared/rulebook-answers.ts";
import { companionSheet, readCompanion } from "../../shared/rulebook-companion.ts";
import { readCalled, readFamiliar } from "../../shared/rulebook-familiar.ts";
import { readPiece } from "../../shared/rulebook-split.ts";
import { readKind } from "../../shared/rulebook-kind.ts";
import { playedSheet, sheetAs } from "../../shared/rulebook-played.ts";
import type { OwnDone } from "../../shared/rulebook-subplay.ts";
import { pathSaved, pathTimes } from "../../shared/rulebook-path-swap.ts";
import { heldPicks } from "../../shared/rulebook-subpath.ts";
import type { OwnSubclass } from "../../shared/rulebook-subclass.ts";
import { groundOf, type OwnBackground } from "../../shared/rulebook-background.ts";
import { groundIn, ownBackgrounds } from "./backgrounds.ts";
import { featsNamed, ownFeats } from "./ownfeats.ts";
import type { OwnFeat } from "../../shared/rulebook-own-feat.ts";
import { ownSpells } from "./ownspells.ts";
import { ownGrounds } from "./grounds.ts";
import { ownSubclasses } from "./subclasses.ts";
import { shownBy } from "../../shared/rulebook-lamps.ts";
import { lastingConditions, type Given, type Lift } from "../../shared/rulebook-lasting.ts";
import { agedLevels, chokedLevels, limbsMissing } from "../../shared/rulebook-clings.ts";
import { exhaustionName } from "../../shared/rulebook-rest.ts";
import type { SpellEntry } from "../../shared/rulebook.ts";
import { silencedNow } from "./hush.ts";
import { d4sNow, lastingNow } from "./stance.ts";
import { heldNow } from "./hold.ts";
import { guided } from "../../shared/rulebook-held.ts";
import { proofNow } from "./proof.ts";
import { checkFor, evenOut } from "./throw.ts";
import { allSpells, srd } from "./library.ts";
import { heldLine, readCasting, type Held } from "../../shared/rulebook-spells.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { now } from "../db/sqlite.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import type { AiTool } from "../ai/types.ts";
import { UserError } from "../errors.ts";
import { countsAt, listConditions } from "../rules/conditions.ts";
import { spellNamed } from "./library.ts";
import { lastRests } from "./longrest.ts";
import { pathHolds, pathProblem, pickHolds, pickProblem, pickedAt } from "./pickswap.ts";
import { ownSpecies } from "./species.ts";
import { linked } from "../rules/happenings.ts";
import { beginRoll, dieOf, noTape, writeRoll } from "./dice.ts";
import { sheetIn, sheetsIn } from "./shape.ts";
import { isMulti, multiWhy, partOf, partsOf, keyOfClass } from "../../shared/rulebook-multi.ts";

const MODE_KEY = "rulebook";
const ASKS_KEY = "rulebook_asks";
const DEATH_KEY = "rulebook_death";
const PARTY_KEY = "rulebook_party";
const SHOTS_KEY = "rulebook_close_shots";
const FOES_KEY = "rulebook_foes";
const CLOSE_KEY = "rulebook_close_calls";
const SHEET = "book_sheet";
const ASK = "book_ask";
const ASK_SKIPPED = "book_ask_skipped";
const ASK_DROPPED = "book_ask_dropped";

// ---- the switch -------------------------------------------------------------------

/**
 * Whether the party of a world that was never asked acts for itself. It does; the browser tests that make everybody's
 * moves by hand start with CERBERUS_PARTY set to "hand".
 */
const partyAtFirst = (): boolean => process.env.CERBERUS_PARTY !== "hand";

/** How a world is played. A world that has never been asked is played without the book. */
export function getSetting(world: WorldDb): RulebookSetting {
  const stored = world.getMeta(MODE_KEY);
  const mode = RULEBOOK_MODES.find((m) => m === stored) ?? "off";
  return { mode, narratorAsks: world.getMeta(ASKS_KEY) !== "no", ownMayDie: world.getMeta(DEATH_KEY) === "dice", partyActs: ((kept) => (kept === "acts" || kept === "hand" ? kept === "acts" : partyAtFirst()))(world.getMeta(PARTY_KEY)), ...(world.getMeta(SHOTS_KEY) === "free" ? { shotsFree: true as const } : {}), ...(world.getMeta(FOES_KEY) === "plain" ? { foesPlain: true as const } : {}), ...(world.getMeta(CLOSE_KEY) === "ai" ? { partyAsks: true as const } : {}) };
}

export function setSetting(world: WorldDb, input: { mode?: unknown; narratorAsks?: unknown; ownMayDie?: unknown; partyActs?: unknown; shotsFree?: unknown; foesPlain?: unknown; partyAsks?: unknown }): RulebookSetting {
  const now = getSetting(world);
  let mode = now.mode;
  if (input.mode !== undefined) {
    const picked = RULEBOOK_MODES.find((m) => m === input.mode);
    if (!picked) throw new UserError('The rule book can be "off", "light" or "full".');
    mode = picked;
  }
  const asks = typeof input.narratorAsks === "boolean" ? input.narratorAsks : now.narratorAsks;
  const ownMayDie = typeof input.ownMayDie === "boolean" ? input.ownMayDie : now.ownMayDie;
  const partyActs = typeof input.partyActs === "boolean" ? input.partyActs : now.partyActs;
  world.db.transaction(() => {
    if (typeof input.partyActs === "boolean") world.setMeta(PARTY_KEY, partyActs ? "acts" : "hand");
    world.setMeta(MODE_KEY, mode);
    world.setMeta(ASKS_KEY, asks ? "yes" : "no");
    world.setMeta(DEATH_KEY, ownMayDie ? "dice" : "spared");
    if (typeof input.shotsFree === "boolean") world.setMeta(SHOTS_KEY, input.shotsFree ? "free" : "book");
    if (typeof input.foesPlain === "boolean") world.setMeta(FOES_KEY, input.foesPlain ? "plain" : "think");
    if (typeof input.partyAsks === "boolean") world.setMeta(CLOSE_KEY, input.partyAsks ? "ai" : "app");
  });
  return getSetting(world);
}

function requireOn(world: WorldDb): RulebookSetting {
  const setting = getSetting(world);
  if (setting.mode === "off") throw new UserError("This world is not played by the rule book. It can be switched on on the world's Rule book page.", 409);
  return setting;
}

// ---- sheets -----------------------------------------------------------------------

/** Checks a sheet that came from outside and puts it in shape. Says in plain words what is wrong with it. */
export function checkSheet(raw: unknown): Sheet {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const rawScores = (r.scores && typeof r.scores === "object" ? r.scores : {}) as Record<string, unknown>;
  const sheet = plainSheet();
  for (const a of ABILITIES) {
    const v = rawScores[a];
    if (v === undefined || v === null) continue;
    if (typeof v !== "number" || !Number.isInteger(v) || v < SCORE_MIN || v > SCORE_MAX) {
      throw new UserError(`${ABILITY_NAME[a]} should be a whole number from ${SCORE_MIN} to ${SCORE_MAX}.`);
    }
    sheet.scores[a] = v;
  }
  if (r.proficiency !== undefined && r.proficiency !== null) {
    const p = r.proficiency;
    if (typeof p !== "number" || !Number.isInteger(p) || p < PROFICIENCY_MIN || p > PROFICIENCY_MAX) {
      throw new UserError(`The Proficiency Bonus should be a whole number from ${PROFICIENCY_MIN} to ${PROFICIENCY_MAX}.`);
    }
    sheet.proficiency = p;
  }
  const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  const skills = new Set(list(r.skills));
  const expertise = new Set(list(r.expertise));
  const saves = new Set(list(r.saves));
  const tools = new Set(list(r.tools));
  // Kept in the book's order, each once, and anything the book does not know dropped.
  sheet.skills = SKILLS.map((s) => s.id).filter((id) => skills.has(id));
  sheet.expertise = SKILLS.map((s) => s.id).filter((id) => expertise.has(id));
  sheet.saves = ABILITIES.filter((a) => saves.has(a));
  sheet.tools = TOOLS.map((t) => t.id).filter((id) => tools.has(id));
  // rules-glossary/rules-definitions/expertise: "you gain it in one skill in which you have proficiency".
  const without = sheet.expertise.find((id) => !skills.has(id));
  if (without) {
    const name = SKILLS.find((s) => s.id === without)?.name ?? without;
    throw new UserError(`Expertise in ${name} needs proficiency in ${name}: the book gives Expertise only in a skill they are already proficient in.`);
  }
  // What a fight needs to know about them. A sheet may leave it out.
  if (r.vitals !== undefined && r.vitals !== null) {
    const read = readVitals(r.vitals);
    if ("problem" in read) throw new UserError(read.problem);
    sheet.vitals = read.vitals;
  }
  // What they attack with. A sheet may leave it out, and one with none keeps no empty list.
  if (r.attacks !== undefined && r.attacks !== null) {
    const read = readAttacks(r.attacks);
    if ("problem" in read) throw new UserError(read.problem);
    if (read.attacks.length > 0) sheet.attacks = read.attacks;
  }
  if (typeof r.multiattack === "string" && r.multiattack.trim() !== "") sheet.multiattack = r.multiattack.trim().slice(0, MULTIATTACK_MOST);
  const acts = readActs(r.acts);
  if (acts.length > 0) sheet.acts = acts;
  // What they wear. A sheet may leave it out, and then nothing follows from it.
  const worn = readWorn(r.worn);
  if ("problem" in worn) throw new UserError(worn.problem);
  if (worn.worn) sheet.worn = worn.worn;
  // Their spellcasting. A sheet may leave it out. Every spell on it is one of the rule book's, kept under the book's own spelling.
  if (r.casting !== undefined && r.casting !== null) {
    const read = readCasting(r.casting);
    if ("problem" in read) throw new UserError(read.problem);
    if (read.casting) {
      for (const spell of read.casting.spells) {
        const entry = spellNamed(spell.name);
        if (!entry) throw new UserError(`"${spell.name}" is not a spell of the rule book.`);
        spell.name = entry.name;
      }
      // classes/wizard/wizard-class-features/level-1-spellcasting: "The book contains the level 1+ spells you know."
      if (read.casting.spellbook) {
        read.casting.spellbook = read.casting.spellbook.map((name) => {
          const entry = spellNamed(name);
          if (!entry) throw new UserError(`"${name}" is not a spell of the rule book.`);
          if (entry.level < 1) throw new UserError(`${entry.name} is a cantrip, and a spellbook holds spells of level 1 or higher.`);
          return entry.name;
        });
      }
      sheet.casting = read.casting;
    }
  }
  // The always-on features that change a roll of theirs. A sheet with none keeps no empty list.
  if (r.features !== undefined && r.features !== null) {
    const read = readFeatures(r.features);
    if ("problem" in read) throw new UserError(read.problem);
    if (read.features.length > 0) sheet.features = read.features;
  }
  // What they are worth as an opponent. A character's sheet has none.
  const challenge = readChallenge(r.challenge);
  if (challenge.error) throw new UserError(challenge.error);
  if (challenge.challenge) sheet.challenge = challenge.challenge;
  // What the sheet was made from, and their Experience Points: what going up a level needs. A sheet may leave both out.
  const character = readCharacter(r.character);
  if (character.error) throw new UserError(character.error);
  if (character.character) sheet.character = character.character;
  const size = CREATURE_SIZES.find((x) => x === r.size);
  if (size) sheet.size = size;
  const kind = readKind(r.kind);
  if (kind) sheet.kind = kind;
  if (kind === "Fiend" && r.demon === true) sheet.demon = true;
  const companion = readCompanion(r.companion);
  if (companion) sheet.companion = companion;
  const familiar = readFamiliar(r.familiar);
  if (familiar) sheet.familiar = familiar;
  const called = readCalled(r.called);
  if (called) sheet.called = called;
  const piece = readPiece(r.piece);
  if (piece) sheet.piece = piece;
  const experience = readExperience(r.experience);
  if (experience.error) throw new UserError(experience.error);
  if (experience.experience !== null && experience.experience > 0) sheet.experience = experience.experience;
  return sheet;
}

/** Whether someone has a sheet of their own. Someone with none still rolls, as someone average. */
export function hasSheet(world: WorldDb, personId: number): boolean {
  return world.rules.open.list<Sheet>(SHEET, { personId }).length > 0;
}

/**
 * A sheet as the app plays it. Two things are worked out here each time a
 * sheet is read, and never trusted from what was kept: which of the book's
 * species counts for the character (a species a world made for itself plays
 * as one of the book's, or as none), and the features their class, level and
 * species give for certain. So a sheet made before the app knew a feature has
 * it all the same, and nobody has to tick what the rules give anyway. Nothing
 * is ever taken off a sheet here, and a sheet that names no class is left as
 * it is.
 */
export function heldSheet(sheet: Sheet, own: () => readonly OwnSpecies[], full: boolean, subclasses: () => readonly OwnSubclass[] = () => [], backgrounds: () => readonly OwnBackground[] = () => [], feats: () => readonly OwnFeat[] = () => []): Sheet {
  const c = sheet.character;
  if (!c) return sheet;
  const named = c.species?.startsWith("own:") ? (own().find((s) => s.id === c.species)?.like ?? null) : c.species;
  const kin = named?.startsWith("species:") ? named.slice("species:".length) : undefined;
  const { kin: _kept, ...rest } = c;
  const character: Character = kin ? { ...rest, kin } : rest;
  // The subclass of the world's own they took, as the world has it now, and only the choices it allows at their level.
  // Each class of theirs has its own.
  if (character.also) character.also = character.also.map((o) => ({ ...o }));
  const views = partsOf(c);
  [character, ...(character.also ?? [])].forEach((to, i) => {
    const part = views[i]!;
    delete to.own;
    const mine = part.path && subclasses().find((s) => s.id === part.path!.id && s.cls === classKeyOf(part.cls));
    if (mine) Object.assign(to, { own: mine, path: { id: mine.id, picks: heldPicks(mine, isMulti(c) ? { ...sheet, character: part } : sheet, part.path!.picks, { spells: allSpells() }) } });
  });
  // And the background of the world's own they have, for the feat it gives.
  delete character.ground;
  const ground = groundOf(c.background, backgrounds);
  if (ground) character.ground = ground;
  // The feats of the world's own the sheet names.
  delete character.ownFeats;
  const theirs = featsNamed(c, feats);
  if (theirs.length > 0) character.ownFeats = theirs;
  // A feature of a fight is left for a world played the Full way, as a new sheet leaves it.
  const certain = views.flatMap((p) => featuresFor(classKeyOf(p.cls) ?? "", p.level, kin ?? null)).filter((id) => full || !(FEATURES.find((f) => f.id === id) as { full?: boolean } | undefined)?.full);
  const all = new Set<string>([...(sheet.features ?? []), ...certain]);
  const features = FEATURES.filter((f) => all.has(f.id)).map((f) => f.id);
  const out: Sheet = { ...sheet, character };
  if (features.length > 0) out.features = features;
  return out;
}

/** The sheet of everyone who has one, as it is kept: what the page that changes a sheet is given. */
export function keptSheets(world: WorldDb): Record<number, Sheet> {
  const out: Record<number, Sheet> = {};
  let species: OwnSpecies[] | null = null;
  const own = (): OwnSpecies[] => (species ??= ownSpecies(world));
  let subclasses: OwnSubclass[] | null = null;
  const mine = (): OwnSubclass[] => (subclasses ??= ownSubclasses(world));
  let backgrounds: OwnBackground[] | null = null;
  const grounds = (): OwnBackground[] => (backgrounds ??= ownBackgrounds(world));
  let feats: OwnFeat[] | null = null;
  const taken = (): OwnFeat[] => (feats ??= ownFeats(world));
  const full = getSetting(world).mode === "full";
  for (const e of world.rules.open.list<Sheet>(SHEET)) {
    if (e.personId !== null) out[e.personId] = heldSheet(checkSheet(e.body), own, full, mine, grounds, taken);
  }
  for (const [id, sheet] of Object.entries(out)) if (sheet.companion) out[Number(id)] = grown(sheet, out[sheet.companion.of], full);
  return out;
}

/**
 * A companion's sheet at the level its holder has now (rulebook-companion.ts). When its holder's sheet no longer gives
 * it, or is another companion's, it stays as it was last written.
 */
function grown(sheet: Sheet, holder: Sheet | undefined, full: boolean): Sheet {
  const c = sheet.companion;
  if (!c || !holder || holder.companion) return sheet;
  return companionSheet(playedSheet(holder, full), c.of, c.id) ?? sheet;
}

/** The sheet of everyone who has one, as it is played: with what they chose of their species worked into it. */
export function listSheets(world: WorldDb): Record<number, Sheet> {
  const full = getSetting(world).mode === "full";
  return Object.fromEntries(Object.entries(keptSheets(world)).map(([id, sheet]) => [id, playedSheet(sheet, full)]));
}

/**
 * One person's sheet as it is played. Someone with none is average at
 * everything and trained in nothing. Never save this one again: what their
 * species gives is worked into it, and keptSheet is the one without.
 */
export function sheetOf(world: WorldDb, personId: number): Sheet {
  return playedSheet(keptSheet(world, personId), getSetting(world).mode === "full");
}

/**
 * The conditions their own sheet says never take hold of them (a stat block's Immunity), read straight off what is
 * kept: asked for every line that lasts on somebody, so nothing else of the sheet is worked out for it.
 */
export function ownProof(world: WorldDb, personId: number): readonly string[] {
  const proof = world.rules.open.list<{ vitals?: { proof?: unknown } }>(SHEET, { personId }).at(-1)?.body.vitals?.proof;
  return Array.isArray(proof) ? proof.filter((x): x is string => typeof x === "string") : [];
}

/** One person's sheet as it is kept, to be changed and saved again. */
export function keptSheet(world: WorldDb, personId: number): Sheet {
  const entry = world.rules.open.list<Sheet>(SHEET, { personId }).at(-1);
  if (!entry) return plainSheet();
  const full = getSetting(world).mode === "full";
  const sheet = heldSheet(checkSheet(entry.body), () => ownSpecies(world), full, () => ownSubclasses(world), () => ownBackgrounds(world), () => ownFeats(world));
  const holder = sheet.companion && sheet.companion.of !== personId ? world.rules.open.list<Sheet>(SHEET, { personId: sheet.companion.of }).at(-1) : undefined;
  return holder ? grown(sheet, heldSheet(checkSheet(holder.body), () => ownSpecies(world), full, () => ownSubclasses(world), () => ownBackgrounds(world), () => ownFeats(world)), full) : sheet;
}

type Classes = NonNullable<Character["also"]>;

/**
 * Why the classes of a sheet cannot be what was sent, or nothing when they can. character-creation/multiclassing/prerequisites:
 * "To qualify for a new class, you must have a score of at least 13 in the primary ability of the new class and your
 * current classes." A level taken stays taken, in the class it was taken in.
 */
function classesProblem(saved: Character | undefined, next: Character, scores: Sheet["scores"]): string {
  if (saved) {
    const gone = partsOf(saved).find((p) => (partOf(next, p.cls)?.level ?? 0) < p.level);
    if (gone) return `Level ${gone.level} in the class ${classKeyOf(gone.cls) ?? gone.cls} was taken for good. Only a character made anew starts from other classes.`;
  }
  const had: Character = saved ?? partsOf(next)[0]!;
  for (const p of partsOf(next)) {
    const why = partOf(had, p.cls) ? "" : multiWhy(had, scores, p.cls);
    if (why) return why;
  }
  return "";
}

/**
 * Keeps a person's sheet. In a world played the Full way the weapons they have
 * the mastery of, the spells they prepared, their cantrips and what they chose
 * of their species change only as the book lets them, unless the sheet was made anew from a class (`remade`).
 * When each was last settled is written here, whatever the sheet that came
 * says. `studied`: a feature of theirs makes the change (a Wizard's Memorize
 * Spell), which is no change of the list after a rest and is asked nothing.
 */
export function setSheet(world: WorldDb, personId: number, raw: unknown, opts: { studied?: boolean } = {}): Sheet {
  if (!world.getPerson(personId)) throw new UserError("That person isn't in this world.", 404);
  const sheet = checkSheet(raw);
  if (sheet.character) {
    const remade = (raw as { remade?: unknown }).remade === true;
    const kept = remade ? undefined : keptSheet(world, personId);
    // The world's own background as the world has it, for what its feat has them choose.
    const ground = groundIn(world, sheet.character.background);
    if (ground) sheet.character.ground = ground;
    const theirs = featsNamed(sheet.character, () => ownFeats(world));
    if (theirs.length > 0) sheet.character.ownFeats = theirs;
    const saved = kept?.character;
    const full = getSetting(world).mode === "full";
    const next = sheet.character;
    const many = isMulti(next) || isMulti(saved);
    if (full && many) {
      const wrong = classesProblem(saved, next, sheet.scores);
      if (wrong) throw new UserError(wrong, 409);
    }
    const rests = lastRests(world);
    const rested = rests.long[personId];
    if (saved && full) {
      const wrong = bornProblem(saved, next, rested);
      if (wrong) throw new UserError(wrong, 409);
    }
    const bornAt = bornSettled(saved, next, now());
    // Each class of theirs by itself: its spells, its choices and its weapons are held by its own rules and its own level.
    const whole = { ...next };
    const raws: Classes[number][] = [next, ...(next.also ?? [])];
    partsOf(whole).forEach((part, i) => {
      const before = many ? (saved && partOf(saved, part.cls)) : saved;
      const keptAs = kept && before ? (many ? sheetAs(kept, part.cls) : kept) : undefined;
      const sheetNow = many ? sheetAs({ ...sheet, character: whole }, part.cls) : sheet;
      // The spells of their own choosing, before and now. Another class is another list: nothing of it is held.
      const same = before && before.cls === part.cls ? before : undefined;
      const was = keptAs && same ? chosenOf(keptAs) : undefined;
      const is = chosenOf(sheetNow);
      const held = (sheetNow.casting?.spells ?? []).map((s) => s.name);
      // The world's own subclass they keep, for what it changes of the class's questions; it is never kept from what was sent.
      const asked: Character = same?.own && part.path?.id === same.own.id ? { ...part, own: same.own } : part;
      if (full && part.choices?.feats) {
        const improves = CLASS_EXTRAS[classKeyOf(part.cls) ?? ""]?.improvements ?? [];
        const wrong = takenProblem(before, part, sheet.scores, improves, featsBeside(whole), asked.own, many ? whole : undefined);
        if (wrong) throw new UserError(wrong, 409);
      } else if (full && before?.choices?.feats && same) {
        const wrong = takenProblem(before, part, sheet.scores, [], [], asked.own);
        if (wrong) throw new UserError(wrong, 409);
      }
      if (before && full) {
        // The class's own choices are held to what the book lets change, for the same class as saved and not made anew.
        const problem =
          swapProblem(before, part, rested) ||
          featProblem(before, part) ||
          (same && !opts.studied ? pickProblem(same, asked, { long: rested, any: rests.any[personId] }) : "") ||
          (same && !opts.studied ? pathProblem(keptAs!, many ? { ...sheetNow, character: part } : sheet, { long: rested, any: rests.any[personId] }) : "") ||
          (was && !opts.studied
            ? spellSwapProblem({ cls: before.cls, from: before.level, to: part.level, saved: was, next: is, held, rested, spellsAt: before.spellsAt, cantripsAt: before.cantripsAt, most: mostPrepared(part), mostSaved: mostPrepared(before) })
            : "");
        if (problem) throw new UserError(problem, 409);
      }
      const to = raws[i]!;
      const drilled = drilledAt(before, part, now());
      if (drilled) to.drilled = drilled;
      else delete to.drilled;
      const at = opts.studied
        ? { spells: before?.spellsAt, cantrips: before?.cantripsAt }
        : { spells: settledAt(was?.spells, is.spells, held, was ? before?.spellsAt : undefined, now()), cantrips: settledAt(was?.cantrips, is.cantrips, held, was ? before?.cantripsAt : undefined, now()) };
      if (at.spells) to.spellsAt = at.spells;
      else delete to.spellsAt;
      if (at.cantrips) to.cantripsAt = at.cantrips;
      else delete to.cantripsAt;
      const mine = part.path && ownSubclasses(world).find((s) => s.id === part.path!.id);
      const picked = { ...pickedAt(same, asked, now()), ...pathTimes(same && pathSaved(keptAs), part, mine || undefined, now()) };
      if (Object.keys(picked).length > 0) to.pickedAt = picked;
      else delete to.pickedAt;
      if (was) syncChoices(part, was, is, held);
    });
    if (bornAt) next.bornAt = bornAt;
    else delete next.bornAt;
    // Only its name is kept: the world has the rest.
    delete sheet.character.ground;
    delete sheet.character.ownFeats;
  }
  world.db.transaction(() => {
    const entries = world.rules.open.list<Sheet>(SHEET, { personId });
    const kept = entries.at(-1);
    // Whose companion they are is not the page's to change, and one that does not know of it leaves it as it is.
    if (kept?.body.companion && !sheet.companion) sheet.companion = kept.body.companion;
    // Nor whose familiar they are: the casting that gives them a form writes it, and nothing else takes it off.
    if (kept?.body.familiar && !sheet.familiar) sheet.familiar = kept.body.familiar;
    if (kept?.body.called && !sheet.called) sheet.called = kept.body.called;
    if (kept?.body.piece && !sheet.piece) sheet.piece = kept.body.piece;
    if (kept) world.rules.open.setBody(kept.id, sheet);
    else world.rules.open.add({ kind: SHEET, personId, body: sheet });
  });
  return sheetOf(world, personId);
}

const links = new WeakMap<WorldDb, { at: number; links: ReadonlyMap<number, CompanionOf> }>();
/** Everyone in the world who is somebody's companion, and whose. Read again only when something was written. */
export function companionLinks(world: WorldDb): ReadonlyMap<number, CompanionOf> {
  const at = world.db.version();
  const kept = links.get(world);
  if (kept?.at === at) return kept.links;
  const found = new Map<number, CompanionOf>();
  for (const e of world.rules.open.list<Sheet>(SHEET)) {
    const link = e.personId === null ? undefined : readCompanion(e.body.companion);
    if (link) found.set(e.personId!, link);
  }
  links.set(world, { at, links: found });
  return found;
}

const served = new WeakMap<WorldDb, { at: number; links: ReadonlyMap<number, FamiliarOf> }>();
/** Everyone in the world who is somebody's familiar, and whose. Read again only when something was written. */
export function familiarLinks(world: WorldDb): ReadonlyMap<number, FamiliarOf> {
  const at = world.db.version();
  const kept = served.get(world);
  if (kept?.at === at) return kept.links;
  const found = new Map<number, FamiliarOf>();
  for (const e of world.rules.open.list<Sheet>(SHEET)) {
    const link = e.personId === null ? undefined : readFamiliar(e.body.familiar);
    if (link) found.set(e.personId!, link);
  }
  served.set(world, { at, links: found });
  return found;
}

const spirits = new WeakMap<WorldDb, { at: number; links: ReadonlyMap<number, CalledOf> }>();
/** Everyone in the world who is a spirit somebody's spell called, and whose. Read again only when something was written. */
export function calledLinks(world: WorldDb): ReadonlyMap<number, CalledOf> {
  const at = world.db.version();
  const kept = spirits.get(world);
  if (kept?.at === at) return kept.links;
  const found = new Map<number, CalledOf>();
  for (const e of world.rules.open.list<Sheet>(SHEET)) {
    const link = e.personId === null ? undefined : readCalled(e.body.called);
    if (link) found.set(e.personId!, link);
  }
  spirits.set(world, { at, links: found });
  return found;
}

/** Takes a person's sheet away. They roll as someone average from then on. */
export function clearSheet(world: WorldDb, personId: number): void {
  for (const e of world.rules.open.list<Sheet>(SHEET, { personId })) world.rules.open.remove(e.id);
}

export function worldView(world: WorldDb): RulebookWorldView {
  const setting = getSetting(world);
  if (setting.mode !== "full") return { setting, sheets: keptSheets(world), species: ownSpecies(world), subclasses: ownSubclasses(world), backgrounds: ownBackgrounds(world), feats: ownFeats(world), spells: ownSpells(world), grounds: ownGrounds(world) };
  const sheets = keptSheets(world);
  const rests = lastRests(world);
  const rested = rests.long;
  return { setting, sheets, species: ownSpecies(world), subclasses: ownSubclasses(world), backgrounds: ownBackgrounds(world), feats: ownFeats(world), spells: ownSpells(world), grounds: ownGrounds(world), rested, holds: spellHolds(sheets, rested), picksHeld: pickHolds(sheets, rested, rests.any), pathsHeld: pathHolds(sheets, rested, rests.any), ...classHolds(sheets, rested, rests.any) };
}

/** The same holds for each class of everybody who has more than one, by the class's key. */
function classHolds(sheets: Readonly<Record<number, Sheet>>, long: Readonly<Record<number, string>>, any: Readonly<Record<number, string>>): Pick<RulebookWorldView, "classHolds"> {
  const out: NonNullable<RulebookWorldView["classHolds"]> = {};
  for (const [key, sheet] of Object.entries(sheets)) {
    if (!isMulti(sheet.character)) continue;
    const id = Number(key);
    out[id] = Object.fromEntries(
      partsOf(sheet.character!).map((p) => {
        const one = { [id]: sheetAs(sheet, p.cls) };
        const [spells, picks, path] = [spellHolds(one, long)[id], pickHolds(one, long, any)[id], pathHolds(one, long, any)[id]];
        return [keyOfClass(p.cls), { ...(spells ? { spells } : {}), ...(picks ? { picks } : {}), ...(path ? { path } : {}) }];
      }),
    );
  }
  return Object.keys(out).length > 0 ? { classHolds: out } : {};
}

// ---- the die ----------------------------------------------------------------------

/**
 * The app's twenty-sided die. Tests put a loaded one in; with
 * CERBERUS_BOOK_D20 set to numbers ("14,3"), the browser tests get those
 * numbers in turn, over and over, so a run plays the same every time.
 */
export const bookDice: { d20: () => number; die: (sides: number) => number } = { d20: makeDie(), die: makeDamageDie() };

/**
 * Runs a piece of work and keeps every die it drew, in order. With `again`,
 * the dice of an earlier run of the same work fall the same way once more,
 * for as long as the same dice are asked for in the same order; from the
 * first die that differs, fresh ones are thrown. That is how an attack is
 * made a second time when a Reaction answers it (src/shared/rulebook-answers.ts):
 * the attack roll that was seen is the attack roll that stands.
 */
export function withDice<T>(work: () => T, again?: Drawn): { out: T; drawn: Drawn } {
  const real = { d20: bookDice.d20, die: bookDice.die };
  const queue = again ? [...again] : [];
  const drawn: Drawn = [];
  const draw = (sides: number, fresh: () => number): number => {
    const next = queue[0];
    let fell: number;
    if (next && next[0] === sides) {
      queue.shift();
      fell = next[1];
    } else {
      queue.length = 0;
      fell = fresh();
    }
    drawn.push([sides, fell]);
    return fell;
  };
  bookDice.d20 = () => draw(20, real.d20);
  bookDice.die = (sides) => draw(sides, () => real.die(sides));
  try {
    return { out: work(), drawn };
  } finally {
    bookDice.d20 = real.d20;
    bookDice.die = real.die;
  }
}

function makeDie(): () => number {
  const fixed = (process.env.CERBERUS_BOOK_D20 ?? "")
    .split(",")
    .map((x) => Number(x.trim()))
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 20);
  if (fixed.length === 0) return () => randomInt(1, 21);
  let i = 0;
  return () => fixed[i++ % fixed.length]!;
}

/**
 * The dice damage is rolled with, of any number of sides. With
 * CERBERUS_BOOK_DIE set to numbers ("3,1"), the browser tests get those in
 * turn, each no higher than the die has sides.
 */
function makeDamageDie(): (sides: number) => number {
  const fixed = (process.env.CERBERUS_BOOK_DIE ?? "")
    .split(",")
    .map((x) => Number(x.trim()))
    .filter((n) => Number.isInteger(n) && n >= 1);
  if (fixed.length === 0) return (sides) => randomInt(1, Math.max(1, Math.floor(sides)) + 1);
  let i = 0;
  return (sides) => Math.min(Math.max(1, Math.floor(sides)), fixed[i++ % fixed.length]!);
}

// ---- a check ----------------------------------------------------------------------

const clean = (text: string, max: number): string => text.replace(/\s+/g, " ").trim().slice(0, max);

/** Checks what was asked of the dice and puts it in shape. */
export function checkInput(raw: unknown): CheckInput {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const ability = ABILITIES.find((a) => a === r.ability);
  if (!ability) throw new UserError("Choose which ability the roll is made with.");
  const kind = r.kind === "save" ? "save" : "check";
  const skill = kind === "check" && typeof r.skill === "string" && r.skill !== "" ? skillOf(r.skill)?.id : "";
  if (skill === undefined) throw new UserError("That is not a skill the rule book has.");
  const tool = kind === "check" && typeof r.tool === "string" && r.tool !== "" ? toolOf(r.tool)?.id : "";
  if (tool === undefined) throw new UserError("That is not a tool the rule book has.");
  const dc = r.dc;
  if (typeof dc !== "number" || !Number.isInteger(dc) || dc < DC_MIN || dc > DC_MAX) {
    throw new UserError(`Say how hard it is: one of the book's difficulties, or a number from ${DC_MIN} to ${DC_MAX}.`);
  }
  if (typeof r.personId !== "number" || !Number.isInteger(r.personId)) throw new UserError("Say who makes the roll.");
  return {
    personId: r.personId,
    kind,
    ability,
    skill,
    tool,
    dc,
    advantage: r.advantage === true,
    disadvantage: r.disadvantage === true,
    needsSight: r.needsSight === true,
    needsHearing: r.needsHearing === true,
    fearOutOfSight: r.fearOutOfSight === true,
    ...(readAgainst(r.against).length > 0 ? { against: readAgainst(r.against) } : {}),
    label: typeof r.label === "string" ? clean(r.label, 120) : "",
    askId: typeof r.askId === "number" && Number.isInteger(r.askId) ? r.askId : null,
  };
}

/** Whether someone is where the story now is: the player's own character always, anyone else while they are present. */
function inScene(world: WorldDb, storyId: number, personId: number): boolean {
  const scene = world.currentScene(storyId);
  if (!scene) return false;
  return personId === world.getStory(storyId)?.player_id || world.listCast(scene.id).some((c) => c.personId === personId && c.present);
}

/** A condition that counts for a roll: one of the world's cards, or only its name when a line of the fight left it on someone. */
export type Counted = Pick<Condition, "name"> & Partial<Condition>;

/**
 * The conditions that count for one person's rolls in one story: those a
 * screen may see, still in force, not from a story set later than this one's
 * clock, and not left behind in another story when the stories of this world
 * have been cut apart.
 */
export function countedConditions(world: WorldDb, storyId: number, personId: number): Counted[] {
  const all = allConditions(world, storyId, personId);
  if (all.length === 0) return all;
  // What does not take hold of them: Heroism's "immune to the Frightened condition", and what a feature of their
  // own class keeps off them (a raging Berserker, a Land Druid, a Paladin in their own aura: proof.ts).
  const proof = proofNow(world, storyId, personId, all.map((c) => c.name)).map((p) => p.key);
  // "can't benefit from the Invisible condition": they have it still, and it does nothing for them (docs/rulebook.md R245).
  if (all.some((c) => bookCondition(c.name)?.key === "invisible") && getSetting(world).mode === "full" && shownBy(lastingNow(world, storyId), personId)) proof.push("invisible");
  return proof.length > 0 ? all.filter((c) => !proof.includes(bookCondition(c.name)?.key ?? "")) : all;
}

/** Every condition on someone in one story, before any they are proof against is left out. */
export function allConditions(world: WorldDb, storyId: number, personId: number): Counted[] {
  const apart = !linked(world);
  const clock = world.currentScene(storyId)?.storyTime ?? "";
  const cards = listConditions(world.rules.open, { personId }).filter((c) => countsAt(c, storyId, clock) && !(apart && c.origin !== "player" && c.storyId !== null && c.storyId !== storyId));
  // What a line of the fight left on them until a turn comes round. A card that says the same already says it.
  const lasting = getSetting(world).mode === "full" ? lastingNow(world, storyId) : [];
  const lines = lastingConditions(lasting, personId);
  // "creatures have the Deafened condition while entirely inside it" (Silence; docs/rulebook.md R268).
  if (lasting.length > 0 && !lines.includes("deafened") && silencedNow(world, storyId).has(personId)) lines.push("deafened");
  const more = lines.filter((key) => !cards.some((c) => bookCondition(c.name)?.key === key)).map((key) => ({ name: `${key[0]!.toUpperCase()}${key.slice(1)}` }));
  // The levels of Exhaustion a fight's lines have on them for want of breath come on top of a card's: "This condition is
  // cumulative" (docs/rulebook.md R222).
  // So do those a Troll has for the limbs it is short of (R250).
  const worn = Math.min(EXHAUSTION_MAX, chokedLevels(lasting, personId) + limbsMissing(lasting, personId) + agedLevels(lasting, personId));
  return [...cards, ...more, ...(worn > 0 ? [{ name: exhaustionName(worn) }] : [])];
}

/**
 * The line a check leaves in the story, as the narrator reads it. It says who
 * rolled, what for, how hard it was and how it came out. It never says which
 * condition moved the dice: the narrator is told conditions as behaviour and
 * never by name, and a roll must not be the place a name slips through.
 */
export function checkLine(roll: DiceRoll): string {
  const c = roll.check;
  if (!c) return "";
  const what = c.kind === "save" ? "Saving throw" : "Check";
  const purpose = roll.label.trim() ? `, ${c.kind === "save" ? "against" : "for"}: ${roll.label.trim()}` : "";
  const head = `${what} for ${c.who}, ${checkName(c.ability, c.skill, c.tool ?? "")}${purpose}. Difficulty: ${difficultyWords(c.dc)}.`;
  if (c.dice.length === 0) return `${head} No roll was needed. Failed.`;
  const two = c.dice.length === 2 ? ` (the ${c.mode === "advantage" ? "higher" : "lower"} of ${c.dice[0]} and ${c.dice[1]})` : "";
  const bonus = roll.bonus === 0 ? "" : roll.bonus > 0 ? `, plus ${roll.bonus}` : `, minus ${Math.abs(roll.bonus)}`;
  return `${head} d20 rolled ${roll.rolled}${two}${bonus}, total ${roll.total}. ${c.success ? "Succeeded" : "Failed"}.`;
}

/**
 * Roll a check for someone in the scene. The result goes into the story as a
 * dice line, belongs to the next reply, and comes off with Undo like any
 * other roll.
 */
export function rollCheck(
  world: WorldDb,
  storyId: number,
  raw: unknown,
  opts: {
    writing: boolean;
    /** What else counts as a condition for someone, in a world that keeps Hit Points (rollCheckNow in full.ts). */
    counting?: (personId: number, names: string[]) => string[];
    /** Whether someone's Rage is on, which only a world played the Full way knows. */
    raging?: (personId: number) => boolean;
    /** Whether a Goliath's Large Form is on, which only a world played the Full way knows. */
    large?: (personId: number) => boolean;
    /** What else helps the roll now, which only a world played the Full way knows. */
    leaning?: (input: CheckInput) => RollLean;
    /** What a subclass of the world's own can add to it, paid for on the line. */
    adding?: (person: { id: number; name: string }, skill: string, id: string) => { extra: number; why: string; own: OwnDone };
    /** Something else is done at once by what comes of it, so its die is not thrown again. */
    settles?: boolean;
    /** What the roll takes off anyone of what a line of the fight left on them: a saving throw made again that succeeds (lasting.ts). */
    lifts?: (success: boolean) => Lift[];
    /** What the roll's line leaves on someone in a fight, by how it came out: what a failed second saving throw brings. */
    gives?: (success: boolean) => Given[];
    /** It is the saving throw something left on them asks for again as their turn ends: who did that, and with what (lasting.ts). */
    due?: { by: number; source: string };
    /** The app rolls it as their turn begins, with no one asking (area.ts): "Take it back" passes over its line. */
    began?: true;
    /** It is a saving throw against a spell. */
    spell?: true;
    /** What comes of it, said under its line with its reasons (area.ts). */
    comes?: (success: boolean) => string[];
    /**
     * Damage the saving throw is for, thrown with it and kept in its own line (area.ts): what it did to them, what
     * became of a spell they hold, and the words under the line. One line, so that a die of it can be thrown again.
     */
    hurts?: (success: boolean) => { book?: BookEvent; stood?: Stood; held?: Held; says: string[]; lifts?: Lift[] } | null;
    /** Whom it drives off, by how it came out, and who does it (Gust of Wind). */
    away?: (success: boolean) => Apart[];
    /** Whose doing that damage is, where the line is no saving throw of a turn's end. */
    dealer?: number;
  },
): DiceRoll {
  const story = world.getStory(storyId);
  if (!story) throw new UserError("That story doesn't exist in this world.", 404);
  requireOn(world);
  if (opts.writing) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  // A roll that answers the narrator's request is the roll the narrator asked
  // for: who, what and how hard come from the request, not from the screen.
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  let askId: number | null = null;
  let asked: Record<string, unknown> = {};
  /** Why the narrator said the moment leans the way it does. */
  let leans = { edge: "", why: "" };
  if (r.askId !== undefined && r.askId !== null) {
    const ask = openAsk(world, storyId);
    if (!ask || ask.id !== r.askId) throw new UserError("That request for a roll is no longer waiting.", 409);
    askId = ask.id;
    // What the narrator said the roll is against stands, and so does anything the player adds to it.
    asked = { personId: ask.personId, kind: ask.kind, ability: ask.ability, skill: ask.skill, tool: ask.tool ?? "", dc: ask.dc, needsSight: ask.needsSight, needsHearing: ask.needsHearing, label: ask.why, against: [...(ask.against ?? []), ...readAgainst(r.against)], ...(ask.edge ? { [ask.edge]: true } : {}) };
    if (ask.edge && ask.because) leans = { edge: ask.edge === "advantage" ? "Advantage" : "Disadvantage", why: ask.because };
  }
  const input = checkInput({ ...r, ...asked });
  const scene = world.currentScene(storyId);
  const person = world.getPerson(input.personId);
  if (!scene || !person) throw new UserError("That person isn't in this world.", 404);
  if (!inScene(world, storyId, person.id)) throw new UserError(`${person.name} is not in the scene, so there is nothing for them to roll.`);

  const sheet = sheetIn(world, storyId, person.id);
  const names = countedConditions(world, storyId, person.id).map((c) => c.name);
  // A raging Barbarian's Primal Knowledge makes some checks with Strength when that is the better chance.
  const { plan, ability } = planCheckBest(
    sheet,
    opts.counting?.(person.id, names) ?? names,
    { ...input, raging: opts.raging?.(person.id) ?? false, large: opts.large?.(person.id) ?? false, unworn: getSetting(world).mode !== "full", ...(opts.spell ? { againstSpell: true } : {}), ...(opts.leaning ? { lean: opts.leaning(input) } : {}) },
    input.dc,
  );
  if (leans.why) plan.because = plan.because.map((line) => (line === `${leans.edge}, as asked.` ? `${leans.edge}: ${leans.why}.` : line));
  if (opts.settles) noTape();
  else beginRoll("check", raw);
  // Bless and Bane: a d4 on a saving throw, or off it. Full worlds only, where a fight's lines can leave them.
  if (!plan.fails && !plan.succeeds && getSetting(world).mode === "full") {
    const d4 = d4sNow(world, storyId, person.id, (sides) => dieOf(person.id, sides), { kind: input.kind });
    plan.extra += d4.plus;
    plan.because.push(...d4.because);
  }
  // Guidance: "the creature adds 1d4 to any ability check using the chosen skill", for as long as it is held on them.
  if (input.kind === "check" && input.skill && !plan.fails && getSetting(world).mode === "full" && guided(heldNow(world, storyId), person.id, skillOf(input.skill)?.name ?? "")) {
    const d = dieOf(person.id, 4);
    plan.extra += d;
    plan.because.push(`Guidance: 1d4 more on the roll, a ${d}.`);
  }
  // The app rolls, never the AI and never the browser.
  const added = typeof r.adds === "string" && r.adds !== "" && opts.adding ? opts.adding(person, input.kind === "check" ? input.skill : "", r.adds) : undefined;
  if (added) {
    plan.extra += added.extra;
    plan.because.push(added.why);
  }
  evenOut(world, storyId, person.id, plan);
  const thrown = checkFor(world, storyId, person.id, plan, input.dc, { kind: input.kind, ability, skill: input.skill, tool: input.tool ?? "" });
  const hurt = opts.hurts?.(thrown.success) ?? null;
  const check: CheckRoll = {
    personId: person.id,
    who: person.name,
    kind: input.kind,
    ability,
    skill: input.skill,
    tool: input.tool ?? "",
    dc: input.dc,
    dice: thrown.dice,
    mode: plan.mode,
    modifier: plan.modifier,
    proficiency: plan.proficiency,
    penalty: plan.penalty,
    success: thrown.success,
    because: [...plan.because, ...thrown.notes, ...(opts.comes?.(thrown.success) ?? []), ...(hurt?.says ?? [])],
    askId,
    ...(input.against && input.against.length > 0 ? { against: input.against } : {}),
    ...(opts.due ? { due: opts.due } : {}),
    ...(opts.dealer !== undefined ? { dealer: opts.dealer } : {}),
  };
  const roll: DiceRoll = {
    label: input.label,
    sides: 20,
    rolled: thrown.used,
    bonus: plan.modifier + plan.proficiency + plan.extra - plan.penalty,
    total: thrown.total,
    check,
    ...(added ? { own: [added.own] } : {}),
    ...(opts.began ? { began: true as const } : {}),
    ...(hurt?.book && hurt.stood ? { book: hurt.book, stood: hurt.stood } : {}),
    ...(hurt?.held ? { held: hurt.held } : {}),
  };
  const lifts = [...(opts.lifts?.(thrown.success) ?? []), ...(hurt?.lifts ?? [])];
  if (lifts.length > 0) roll.lifts = lifts;
  const gives = opts.gives?.(thrown.success) ?? [];
  if (gives.length > 0) roll.gives = gives;
  const away = opts.away?.(thrown.success) ?? [];
  if (away.length > 0) roll.away = away;
  // What the damage did is told in the same line, as a blow's is in the attack's.
  const told = `${checkLine(roll)}${hurt?.book && hurt.stood ? ` ${eventLine(hurt.book, hurt.stood)}` : ""}${hurt?.held ? ` ${heldLine(hurt.held)}` : ""}`;
  writeRoll(world, { storyId, sceneId: scene.id, text: told, data: roll });
  return roll;
}

// ---- what the narrator is told -----------------------------------------------------

export const SKILL_NAMES = SKILLS.map((s) => s.name).join(", ");
export const ABILITY_NAMES = ABILITIES.map((a) => ABILITY_NAME[a]).join(", ");
export const DIFFICULTY_NAMES = DIFFICULTIES.map((d) => d.name.toLowerCase()).join(", ");
export const TOOL_NAMES = TOOLS.map((t) => t.name).join(", ");
// In plain small letters: the narrator is never taught the game's names for what is wrong with someone, and these are ordinary words.
export const AGAINST_NAMES = BOOK_CONDITIONS.map((c) => c.name)
  .filter((name) => name !== "Exhaustion" && name !== "Invisible")
  .map((name) => name.toLowerCase())
  .join(", ");

const RESULTS = `# Playing by the rule book

This world is played by a rule book. The app keeps every sheet and throws every die. You never roll, never decide a roll's result and never make one up.

A <dice> line that begins "Check" or "Saving throw" reports one roll made by those rules: who rolled, what it was for, how hard it was, and whether it succeeded or failed. The result is final. Succeeded means the thing was done. Failed means it was not, and something follows from that. Write what that outcome looks like in the story and carry on from it. Do not turn a failure into a success or a success into a failure, and do not undo either in the same reply. The story itself never speaks of dice, of a roll or its total, of how hard something was rated, or of rules.`;

const ASKING = `Asking for a roll

When someone attempts something that could go wrong, and going wrong would change what happens next, it is rolled. You do not decide it, however likely it looks and however well it is written, and you do not pass over it in a sentence. The player does not have to ask. It is so whenever a person, a place or their own body stands against them, for instance:

- moving where the footing, the height, the weather or a wound could beat them, or carrying, forcing or holding something heavy;
- going unseen or unheard, taking something unnoticed, picking a lock;
- lying, hiding what they feel, or talking, frightening or charming someone into what that person does not already want to do;
- searching for, noticing, recalling or making sense of something that is not plain;
- holding out against pain, poison, fear, magic or a sudden danger. That is a saving throw.

Write the story up to the moment of the attempt and stop there, before anything shows how it goes. Then call the roll tool, if you have one. If you have none, end your reply with one line of this form instead, alone on the last line:

<check ability="Dexterity" skill="Stealth" difficulty="hard">crossing the yard unseen</check>

- ability is one of: ${ABILITY_NAMES}.
- skill may be left out. If given, it is one of: ${SKILL_NAMES}.
- difficulty is one of: ${DIFFICULTY_NAMES}.
- When the attempt is made with a tool, add tool="Thieves' Tools". It is one of: ${TOOL_NAMES}.
- For something to be withstood or escaped rather than attempted, add save="yes" and leave the skill out.
- When the roll is made so as not to be, or to stop being, one of these, add against="frightened". It is one of: ${AGAINST_NAMES}. Some people are harder to frighten, to charm or to poison than others, and the app can only count that when you say which.
- When something the story has shown plainly helps or hinders this attempt beyond how hard it is, such as a friend helping or a gale blowing, add edge="advantage" or edge="disadvantage", and because="a few words". Most rolls have neither. Never give one for a wound, an illness, armour or anything else about the body of whoever rolls: the app counts those itself.
- The roll is the player's character's unless you add who="Name" for someone else present, spelled exactly as in the cast.
- The words inside say, in a few words, what the roll is for.

The app rolls at once and gives you the result in a <dice> line, and you go on from there. Anything you write after the request is thrown away. Ask for one roll at a time, and never again for an attempt a <dice> line has settled. What is certain, trivial or the same either way is not rolled, and neither is ordinary talk or someone agreeing to what they wanted anyway.`;

const oneOf = (names: string): string[] => names.split(", ");

/**
 * The same request as a tool call, for an AI that knows them. It names nobody
 * and changes never, so it is read again at the cached price. A call is turned
 * into the line it stands for (checkTagOf), so nothing after it is told apart.
 */
export const ROLL_TOOL: AiTool = {
  name: "roll",
  description:
    "Rolls a d20 check or saving throw for someone in the scene, on their own sheet. Call it whenever someone attempts something that could go wrong and going wrong would change what happens next, right after writing the story up to the moment of the attempt and before anything shows how it goes. The app throws the die at once. The result is final and reaches you as a <dice> line, and you go on from it. Never write how an uncertain attempt went without it. Do not call it for what is certain or trivial, or for an attempt a <dice> line has settled.",
  takes: {
    type: "object",
    properties: {
      kind: { type: "string", enum: ["check", "save"], description: "check: someone attempts something. save: someone withstands or escapes something." },
      ability: { type: "string", enum: oneOf(ABILITY_NAMES), description: "The ability it is made with." },
      skill: { type: "string", enum: oneOf(SKILL_NAMES), description: "The skill that fits a check. Left out when none does, and for a save." },
      difficulty: { type: "string", enum: oneOf(DIFFICULTY_NAMES), description: "How hard this very attempt is for anyone who tries it. Their own skill is counted by the app." },
      reason: { type: "string", description: "What the roll is for, in a few words: crossing the yard unseen." },
      who: { type: "string", description: "Who rolls, spelled exactly as in the cast. Left out for the player's character." },
      tool: { type: "string", enum: TOOLS.map((t) => t.name), description: "The tool a check is made with, if any." },
      against: { type: "string", enum: oneOf(AGAINST_NAMES), description: "What the roll is made so as not to be, or to stop being, if it is one of these." },
      edge: { type: "string", enum: ["advantage", "disadvantage"], description: "Only when something the story has shown plainly helps or hinders the attempt, and never for the body of whoever rolls. Most rolls have neither." },
      because: { type: "string", description: "What gives that edge, in a few words." },
    },
    required: ["ability", "difficulty", "reason"],
  },
};

/** What the narrator may call for in this world: a roll, where it is allowed to ask for one. */
export function toolsOf(world: WorldDb): AiTool[] {
  const setting = getSetting(world);
  return setting.mode !== "off" && setting.narratorAsks ? [ROLL_TOOL] : [];
}

/**
 * What the narrator is told about playing by the book: nothing at all while
 * the world's switch is off. It changes only when the switch does, so it sits
 * with the parts of the prompt that are read again at the cached price.
 */
export function bookPart(world: WorldDb): string {
  const setting = getSetting(world);
  if (setting.mode === "off") return "";
  return setting.narratorAsks ? `${RESULTS}\n\n${ASKING}` : RESULTS;
}

// ---- the narrator asks -------------------------------------------------------------

interface AskBody extends Omit<CheckAsk, "id"> {
  messageId: number;
  variantId: number;
}

/**
 * Called with a reply's words as it is saved. With the switch off, or the
 * narrator not allowed to ask, the words come back exactly as they went in.
 * Otherwise a request for a roll is taken out of them and kept as something
 * the player can answer. It belongs to the version of the reply it was written
 * in: undo the reply or pick another version and it is no longer asked. A
 * narrator may write the request and nothing else, when the player's own line
 * was the attempt; that reply then has no words of its own.
 */
export function takeAsk(
  world: WorldDb,
  storyId: number,
  reply: { turnId: number; messageId: number; variantId: number; status: string; text: string },
): string {
  const setting = getSetting(world);
  if (setting.mode === "off" || !setting.narratorAsks) return reply.text;
  if (reply.status !== "done" && reply.status !== "stopped") return reply.text;
  const kept = withoutCheckTag(reply.text);
  if (kept === reply.text.trimEnd()) return reply.text;
  const story = world.getStory(storyId);
  const scene = world.currentScene(storyId);
  const asked = reply.status === "done" ? readCheckTag(reply.text) : undefined;
  let taken = false;
  if (asked && story && scene) {
    const present = world
      .listCast(scene.id)
      .filter((c) => c.present)
      .map((c) => world.getPerson(c.personId))
      .filter((p) => p !== undefined);
    const named = asked.who.trim().toLowerCase();
    const who = named === "" ? undefined : byName(present, named);
    // A name nobody here answers to is not guessed at: the request is dropped.
    if (named !== "" && !who) dropped(world, storyId, reply, "nobody");
    if (named === "" || who) {
      const body: AskBody = {
        personId: who?.id ?? story.player_id,
        kind: asked.kind,
        ability: asked.ability,
        skill: asked.skill,
        tool: asked.tool,
        dc: asked.dc,
        needsSight: asked.needsSight,
        needsHearing: asked.needsHearing,
        why: asked.why,
        ...(asked.against && asked.against.length > 0 ? { against: asked.against } : {}),
        ...(asked.edge ? { edge: asked.edge, ...(asked.because ? { because: asked.because } : {}) } : {}),
        messageId: reply.messageId,
        variantId: reply.variantId,
      };
      world.rules.open.add({ kind: ASK, storyId, turnId: reply.turnId, body });
      taken = true;
    }
  } else if (reply.status === "done" && story && scene) {
    dropped(world, storyId, reply, "unreadable");
  }
  // A reply that was nothing but a request: when the request became a roll to
  // make, the reply is left with no words and the screen says the narrator
  // stopped to ask. When it did not, the words stay as written, because an
  // empty reply with nothing to do about it would be worse than a line of markup.
  if (kept.trim() === "") return taken ? "" : reply.text;
  return kept;
}

const byName = <P extends { name: string }>(people: P[], name: string): P | undefined => people.find((p) => p.name.toLowerCase() === name || p.name.toLowerCase().split(/\s+/)[0] === name);

/** Whether a request is for somebody who is there to roll: the player's own character, or anyone present by the name it gives. */
export function someoneRolls(world: WorldDb, storyId: number, who: string): boolean {
  const name = who.trim().toLowerCase();
  if (name === "") return true;
  const scene = world.currentScene(storyId);
  if (!scene) return false;
  return byName(world.listCast(scene.id).filter((c) => c.present).map((c) => world.getPerson(c.personId)).filter((p) => p !== undefined), name) !== undefined;
}

/** Why a request the narrator wrote came to nothing: it could not be read, or it named someone who is not here. */
export type DroppedWhy = "unreadable" | "nobody";

/**
 * A request that was taken out of a reply and could not be made into a roll
 * leaves this behind, so that it can be counted. It goes with its reply, as a
 * request does.
 */
function dropped(world: WorldDb, storyId: number, reply: { turnId: number; messageId: number; variantId: number }, why: DroppedWhy): void {
  world.rules.open.add({ kind: ASK_DROPPED, storyId, turnId: reply.turnId, body: { messageId: reply.messageId, variantId: reply.variantId, why } });
}

/** The requests of one story that came to nothing, oldest first. */
export function droppedAsks(world: WorldDb, storyId: number): { messageId: number; variantId: number; why: DroppedWhy }[] {
  return world.rules.open.list<{ messageId: number; variantId: number; why: DroppedWhy }>(ASK_DROPPED, { storyId }).map((e) => e.body);
}

/**
 * The roll the narrator asked for in the latest reply, if it still waits:
 * the reply stands as written, nothing has been sent since, and the roll has
 * neither been thrown nor waved away.
 */
export function openAsk(world: WorldDb, storyId: number): CheckAsk | null {
  const setting = getSetting(world);
  if (setting.mode === "off" || !setting.narratorAsks) return null;
  const turn = world.lastTurn(storyId);
  if (!turn) return null;
  const reply = world.turnMessages(turn.id).filter((m) => m.role === "narrator").at(-1);
  if (!reply || reply.scene_id !== world.currentScene(storyId)?.id) return null;
  const entry = world.rules.open
    .list<AskBody>(ASK, { storyId, turnId: turn.id })
    .filter((e) => e.body.messageId === reply.id && e.body.variantId === reply.active_variant_id)
    .at(-1);
  if (!entry) return null;
  if (world.rules.open.list(ASK_SKIPPED, { refId: entry.id }).length > 0) return null;
  const rolled = world.pendingEvents(storyId).some((m) => m.kind === "dice" && parseJson<DiceRoll>(m.data)?.check?.askId === entry.id);
  if (rolled) return null;
  // Whoever was to roll may have left the scene since.
  if (!world.getPerson(entry.body.personId) || !inScene(world, storyId, entry.body.personId)) return null;
  const b = entry.body;
  return { id: entry.id, personId: b.personId, kind: b.kind, ability: b.ability, skill: b.skill, tool: b.tool ?? "", dc: b.dc, needsSight: b.needsSight, needsHearing: b.needsHearing, why: b.why, ...(b.against && b.against.length > 0 ? { against: b.against } : {}), ...(b.edge ? { edge: b.edge, ...(b.because ? { because: b.because } : {}) } : {}) };
}

/** Wave the narrator's request away. The story goes on without the roll. */
export function skipAsk(world: WorldDb, storyId: number, askId: number): void {
  const ask = openAsk(world, storyId);
  if (!ask || ask.id !== askId) throw new UserError("That request for a roll is no longer waiting.", 409);
  // It goes with the reply it answers: undo that reply and this is forgotten with it.
  world.rules.open.add({ kind: ASK_SKIPPED, storyId, refId: askId, turnId: world.lastTurn(storyId)?.id ?? null, body: {} });
}

// ---- what the play screen is told ---------------------------------------------------

/** The rule book's part of a story's state, or null while the world's switch is off. */
export function playView(world: WorldDb, storyId: number): RulebookPlay | null {
  const setting = getSetting(world);
  if (setting.mode === "off") return null;
  const story = world.getStory(storyId);
  const scene = world.currentScene(storyId);
  const counted: Record<number, string[]> = {};
  // The cards among them: a card has a number of its own, and what a line of a fight left has none.
  const carded: Record<number, string[]> = {};
  if (story && scene) {
    const here = [story.player_id, ...world.listCast(scene.id).filter((c) => c.present).map((c) => c.personId)];
    for (const personId of new Set(here)) {
      const all = countedConditions(world, storyId, personId).filter((c) => bookCondition(c.name) !== undefined);
      if (all.length > 0) counted[personId] = all.map((c) => c.name);
      const cards = all.filter((c) => c.id !== undefined).map((c) => c.name);
      if (cards.length > 0) carded[personId] = cards;
    }
  }
  // The sheets as this story plays them now: a Druid in a Beast's form has the Beast's numbers on theirs (shape.ts).
  return { mode: setting.mode, narratorAsks: setting.narratorAsks, sheets: setting.mode === "full" ? sheetsIn(world, storyId) : listSheets(world), counted, ...(Object.keys(carded).length > 0 ? { carded } : {}), ask: openAsk(world, storyId) };
}

export type { Ability, SkillId };
