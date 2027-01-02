// A fight for the tests of one spell at a time: Sam casts, Sarah stands beside him, Walter Brask is against them.
//
// Everyone has an Armor Class of 12 and hits with +5: a 10 on the d20 is 15, a hit. Sam's spell save DC is 11
// (8 + 3 + 0), and nobody adds anything to a saving throw: a 10 fails, an 11 succeeds. Every other die is a 2.

import type { RuleBlock } from "../../src/shared/rulebook.ts";
import type { Attack, DamagePart } from "../../src/shared/rulebook-attack.ts";
import type { Given } from "../../src/shared/rulebook-lasting.ts";
import type { LightPick } from "../../src/shared/rulebook-lit.ts";
import type { CreatureSize } from "../../src/shared/rulebook-play.ts";
import type { SpellView } from "../../src/shared/rulebook-spells.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow, linesToTakeBack } from "../../src/server/rulebook/fight.ts";
import { standingIn } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { lastingNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { enterWorld, importSpells } from "../../src/server/rulebook/ownspells.ts";
import { ownSpellFile, ownSpellFileName, type OwnSpell } from "../../src/shared/rulebook-own-spell.ts";
import { makeTestApp, personId, startStory, type TestApp } from "./app.ts";

const plainWords = (blocks: readonly RuleBlock[]): string =>
  blocks
    .map((b) => ("text" in b ? b.text : "items" in b ? (b.items as string[]).join("\n") : ""))
    .join("\n")
    .replace(/\u2019/g, "'")
    .replace(/\*/g, "");
/** The book's own words for a spell, by its place in the book: "heat-metal". */
export function spellSays(id: string): string {
  const found = srd().entry(`spell:${id}`);
  if (!found) throw new Error(`no entry spell:${id}`);
  return plainWords(found.at.section.blocks);
}

export const blow = (name: string, sides = 8, kind: DamagePart["kind"] = "Slashing", reach: Attack["reach"] = "melee"): Attack => ({ name, reach, span: reach === "melee" ? "reach 5 ft." : "range 80/320 ft.", bonus: 5, damage: [{ count: 1, sides, plus: 2, kind }], rider: "" });
export const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false, ...more });
const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const quiet = { writing: false };

export interface SpellFight {
  t: TestApp;
  sam: number;
  sarah: number;
  walter: number;
  storyId: number;
  /** The sheets, before `begin`. */
  sheet(who: "sam" | "sarah" | "walter", more: Record<string, unknown>): void;
  story(): Promise<number>;
  /** A fight with Sam and Sarah against Walter Brask, on Sam's turn. They act in that order. `light`: how light it is there, when not as the hour has it. `more`: what else its start says. */
  begin(ground?: string, light?: LightPick, more?: Record<string, unknown>): Promise<number>;
  /** On a map: where somebody stands from here on. */
  put(who: number, x: number, y: number, size?: CreatureSize): void;
  /** "Take it back", as the fight screen does it. */
  takeBack(): void;
  cast(name: string, targets?: number[], more?: Record<string, unknown>, by?: number): DiceRoll;
  hit(by: number, at: number, attack?: string, more?: Record<string, unknown>): DiceRoll;
  next(): void;
  play(): void;
  until(who: number): void;
  lines(): { text: string; dice: DiceRoll }[];
  last(): { text: string; dice: DiceRoll };
  hp(who: number): number;
  held(who: number): Given[];
  whats(who: number): string[];
  view(name: string, by?: number): SpellView;
  holding(by?: number): string;
  left(who: number): NonNullable<ReturnType<typeof turnLeftNow>>["left"];
  /** The d20 comes up as these, one after the other, and then as the last of them. */
  d20s(...rolls: number[]): void;
  dies(...rolls: number[]): void;
  done(): void;
}

/** `own`: spells of the world's own, brought in from their files before anybody has a sheet. */
export function spellFight(spells: readonly string[], own: readonly OwnSpell[] = []): SpellFight {
  const was = { d20: bookDice.d20, die: bookDice.die };
  const t = makeTestApp();
  t.connect({});
  bookDice.d20 = () => 10;
  bookDice.die = () => 2;
  setSetting(t.world, { mode: "full" });
  if (own.length > 0) {
    importSpells(t.world, own.map((spell) => ({ name: ownSpellFileName(spell), text: ownSpellFile(spell) })));
    enterWorld(t.world);
  }
  const ids = { sam: personId(t.world, "Sam Calloway"), sarah: personId(t.world, "Sarah"), walter: personId(t.world, "Walter Brask") };
  const casting = { ability: "int", level: 17, slots: [4, 4, 4, 4, 4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: spells.map((name) => ({ name, per: 0, asLevel: 0 })) };
  const fists = blow("Fists", 4, "Bludgeoning");
  const queue = (rolls: number[]): (() => number) => () => (rolls.length > 1 ? rolls.shift()! : rolls[0]!);
  const f: SpellFight = {
    t,
    ...ids,
    storyId: 0,
    sheet: (who, more) => void setSheet(t.world, ids[who], { scores: plain, proficiency: 3, vitals: vitals(who === "walter" ? 200 : 60), attacks: [fists], ...(who === "sam" ? { casting } : {}), ...more } as never),
    story: async () => (f.storyId = await startStory(t, ["Sarah", "Walter Brask"])),
    begin: async (ground, light, more = {}) => {
      await f.story();
      fightDo(t.world, f.storyId, { do: "start", ...more, ...(ground ? { ground } : {}), ...(light ? { light } : {}), fighters: [{ personId: ids.sam, side: "with", surprised: false }, { personId: ids.sarah, side: "with", surprised: false }, { personId: ids.walter, side: "against", surprised: false }] }, quiet);
      f.until(ids.sam);
      return f.storyId;
    },
    put: (who, x, y, size = "medium") => {
      const data: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, board: { stands: [{ personId: who, size, x, y }] } };
      t.world.addMessage({ storyId: f.storyId, sceneId: t.world.currentScene(f.storyId)!.id, turnId: null, role: "event", kind: "dice", text: "They stand elsewhere.", data });
    },
    takeBack: () => {
      for (let n = linesToTakeBack(t.world, f.storyId); n > 0; n--) t.world.db.remove("Message", t.world.listMessages(f.storyId).at(-1)!.id);
    },
    cast: (name, targets = [], more = {}, by = ids.sam) => castSpell(t.world, f.storyId, { personId: by, spell: name, targets, ...more }, quiet),
    hit: (by, at, attack = "Fists", more = {}) => attackWith(t.world, f.storyId, { personId: by, targetId: at, attack, ...more }, quiet),
    next: () => void fightDo(t.world, f.storyId, { do: "next" }, quiet),
    play: () => void fightDo(t.world, f.storyId, { do: "play" }, quiet),
    until: (who) => {
      // A Legendary Action of theirs is no turn.
      const theirs = (): boolean => fightNow(t.world, f.storyId)!.turn === who && !fightNow(t.world, f.storyId)!.legend;
      for (let n = 0; n < 12 && !theirs(); n++) f.next();
      if (!theirs()) throw new Error("their turn never came");
    },
    lines: () => t.play.getState(t.world, f.storyId).messages.filter((m) => m.kind === "dice" && m.dice).map((m) => ({ text: m.text, dice: m.dice! })),
    last: () => f.lines().at(-1)!,
    hp: (who) => standingIn(t.world, f.storyId, who).standing.hp,
    held: (who) => lastingNow(t.world, f.storyId).filter((g) => g.personId === who),
    whats: (who) => f.held(who).map((g) => g.what),
    view: (name, by = ids.sam) => castingView(t.world, f.storyId).find((c) => c.personId === by)!.spells.find((s) => s.name === name)!,
    holding: (by = ids.sam) => castingView(t.world, f.storyId).find((c) => c.personId === by)?.holding ?? "",
    left: (who) => turnLeftNow(t.world, f.storyId, who)!.left,
    d20s: (...rolls) => void (bookDice.d20 = queue(rolls)),
    dies: (...rolls) => void (bookDice.die = queue(rolls)),
    done: () => {
      Object.assign(bookDice, was);
      t.cleanup();
    },
  };
  for (const who of ["sam", "sarah", "walter"] as const) f.sheet(who, {});
  return f;
}
