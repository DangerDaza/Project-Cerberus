// A fight the narrator calls, in a world played the Full way.
//
// The narrator decides when it comes to blows. It ends that reply with one
// line that says who is in it (src/shared/rulebook-call.ts), and here the
// line is taken out of the reply and made into a fight: everyone it names is
// found, whoever is not in the scene yet is brought in, whoever has no
// numbers is given a stat block's out of the rule book, and Initiative is
// rolled. No AI is asked anything. The screen then goes to the fight.
//
// A name is looked for in this order: someone in the scene, someone of this
// world, someone left over from a fight that was taken back, and at last
// somebody new, with the numbers of the stat block the narrator gave or the
// nearest the book has to the name.

import { isMadeForFight, madeForFight } from "../../shared/enemies.ts";
import type { CreatureEntry } from "../../shared/rulebook.ts";
import { calledWords, readFightTag, withoutFightTag, type CalledFighter, type FightCall, type RawFightCall } from "../../shared/rulebook-call.ts";
import { OPPONENTS_MOST, opponentNames } from "../../shared/rulebook-encounter.ts";
import { FIGHTERS_MOST, sideGuess, type FighterInput, type Side } from "../../shared/rulebook-fight.ts";
import type { DiceRoll, Person } from "../../shared/types.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { fightDo, fightNow, sidesBefore } from "./fight.ts";
import { sceneIds, standingIn } from "./full.ts";
import { NO_GROUND, groundBefore } from "./board.ts";
import { STORY_GROUND } from "../../shared/rulebook-ground-make.ts";
import { getSetting, hasSheet, listSheets, setSheet } from "./light.ts";
import type { Rulebook } from "./library.ts";
import { numbersOf, type OpponentsDeps } from "./opponents.ts";

const CALL = "book_fight_call";
const CALL_SKIPPED = "book_fight_call_skipped";

interface CallBody extends RawFightCall {
  messageId: number;
  variantId: number;
}

/**
 * Takes the narrator's call out of a finished reply and keeps it, tied to
 * that version of that reply. Answers with the reply as it is saved. A reply
 * that was stopped or cut short calls nothing, and neither does one written
 * while a fight is already on.
 */
export function takeFight(world: WorldDb, storyId: number, reply: { turnId: number; messageId: number; variantId: number; status: string; text: string }): string {
  if (getSetting(world).mode !== "full") return reply.text;
  if (reply.status !== "done" && reply.status !== "stopped") return reply.text;
  const kept = withoutFightTag(reply.text);
  if (kept === reply.text.trimEnd()) return reply.text;
  // In a story nobody plays there is nobody to fight it: its narrator tells it on.
  const played = world.getStory(storyId)?.sealed === 0;
  const call = played && reply.status === "done" && !fightNow(world, storyId) ? readFightTag(reply.text) : undefined;
  if (call) {
    const body: CallBody = { ...call, messageId: reply.messageId, variantId: reply.variantId };
    world.rules.open.add({ kind: CALL, storyId, turnId: reply.turnId, body });
  }
  // As with a roll that is asked for: a reply that was nothing but the call has no words of its own.
  return kept.trim() === "" && !call ? reply.text : kept;
}

/** The call in the latest reply, if its fight has not begun: the reply stands as written and the call was not waved away. */
function waiting(world: WorldDb, storyId: number): { id: number; body: CallBody } | null {
  if (getSetting(world).mode !== "full") return null;
  const turn = world.lastTurn(storyId);
  if (!turn) return null;
  const reply = world.turnMessages(turn.id).filter((m) => m.role === "narrator").at(-1);
  if (!reply || reply.scene_id !== world.currentScene(storyId)?.id) return null;
  const entry = world.rules.open
    .list<CallBody>(CALL, { storyId, turnId: turn.id })
    .filter((e) => e.body.messageId === reply.id && e.body.variantId === reply.active_variant_id)
    .at(-1);
  if (!entry || world.rules.open.list(CALL_SKIPPED, { refId: entry.id }).length > 0) return null;
  // Any fight since the reply is the one it called, whoever began it.
  if (world.pendingEvents(storyId).some((m) => m.kind === "dice" && parseJson<DiceRoll>(m.data)?.fight)) return null;
  return { id: entry.id, body: entry.body };
}

export function openFightCall(world: WorldDb, storyId: number): FightCall | null {
  const call = waiting(world, storyId);
  return call ? { id: call.id, why: call.body.why, against: call.body.against.map(calledWords) } : null;
}

/** Wave the narrator's call away. The story goes on without the fight. */
export function skipFightCall(world: WorldDb, storyId: number, id: number): void {
  if (waiting(world, storyId)?.id !== id) throw new UserError("That fight is no longer waiting to begin.", 409);
  world.rules.open.add({ kind: CALL_SKIPPED, storyId, refId: id, turnId: world.lastTurn(storyId)?.id ?? null, body: {} });
}

// ---- finding the numbers -------------------------------------------------------------

const plain = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[^a-z' -]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** The last word of a name as one of them: "goblin warriors" is "goblin warrior", "wolves" is "wolf". */
function oneOf(name: string): string {
  const words = name.split(" ");
  const last = words.pop() ?? "";
  const single = /[^aeiou]ies$/.test(last)
    ? last.replace(/ies$/, "y")
    : /(?:wol|thie|el|dwar)ves$/.test(last)
      ? last.replace(/ves$/, "f")
      : /men$/.test(last)
        ? last.replace(/men$/, "man")
        : /(?:ch|sh|x|ss)es$/.test(last)
          ? last.replace(/es$/, "")
          : last.replace(/([^s])s$/, "$1");
  return [...words, single].join(" ");
}

/**
 * What people who are in no stat block by their own name fight as. The book
 * has 330 creatures and a story has any number of words for them; the first
 * line that fits a word of the name is used, and a Bandit for the rest.
 */
const NEAREST: readonly [RegExp, string][] = [
  [/\b(captain|commander|sergeant)\b/, "Guard Captain"],
  [/\b(guard|guardsman|watch|watchman|sentry|soldier|militia|constable|officer)\b/, "Guard"],
  [/\b(knight|paladin|templar)\b/, "Knight"],
  [/\b(assassin|killer)\b/, "Spy"],
  [/\b(spy|agent|rogue|thief|cutpurse|burglar)\b/, "Spy"],
  [/\b(archer|hunter|ranger|tracker|scout|sniper)\b/, "Scout"],
  [/\b(cultist|zealot|fanatic|acolyte)\b/, "Cultist"],
  [/\b(mage|wizard|sorcerer|warlock|witch)\b/, "Priest Acolyte"],
  [/\b(sailor|pirate|corsair|raider)\b/, "Pirate"],
  [/\b(thug|brute|bouncer|enforcer|orc|bruiser|mercenary|gangster|ogrekin)\b/, "Tough"],
  [/\b(hound|dog|mastiff|cur)\b/, "Mastiff"],
  [/\b(bear)\b/, "Brown Bear"],
  [/\b(snake|serpent|viper)\b/, "Venomous Snake"],
  [/\b(spider)\b/, "Giant Spider"],
  [/\b(rat)\b/, "Giant Rat"],
  [/\b(undead|corpse|revenant)\b/, "Zombie"],
  [/\b(ghost|spirit|wraith|shade)\b/, "Shadow"],
  [/\b(villager|farmer|merchant|servant|townsman|drunk)\b/, "Commoner"],
];
const OTHERWISE = "Bandit";

/** The stat block for a name, exactly or by its people's ordinary warrior: "Goblin" is a Goblin Warrior. */
function creatureNamed(book: Rulebook, name: string): CreatureEntry | undefined {
  const all = book.ofKind("creature").filter((e): e is CreatureEntry => e.kind === "creature");
  const wanted = plain(name);
  if (wanted === "") return undefined;
  for (const n of new Set([wanted, oneOf(wanted)])) {
    const found = all.find((e) => plain(e.name) === n) ?? all.find((e) => plain(e.name) === `${n} warrior`);
    if (found) return found;
  }
  return undefined;
}

/** The stat block someone in a call fights as: the one the narrator gave, the one their name is, or the nearest the book has. */
export function blockFor(book: Rulebook, called: Pick<CalledFighter, "name" | "block">, summary = ""): CreatureEntry {
  const nearest = (text: string): string | undefined => {
    const words = plain(text);
    return NEAREST.find(([word]) => word.test(words) || word.test(oneOf(words)))?.[1];
  };
  const found =
    creatureNamed(book, called.block) ??
    creatureNamed(book, called.name) ??
    creatureNamed(book, nearest(called.block) ?? nearest(called.name) ?? nearest(summary) ?? OTHERWISE);
  if (!found) throw new UserError("The rule book has no stat blocks to fight with.", 500);
  return found;
}

// ---- making it a fight ---------------------------------------------------------------

const titled = (name: string): string => name.replace(/(^|[\s-])\p{Ll}/gu, (m) => m.toUpperCase());

/** Whoever was made for a fight that was then taken back: brought in from the book, and in no scene of any story. */
function leftOver(world: WorldDb, base: string): Person[] {
  const made = world.listPeople().filter((p) => isMadeForFight(p) && isOneOf(p.name, base));
  if (made.length === 0) return [];
  const used = new Set(world.listStories({ sealed: "all" }).flatMap((s) => world.listScenes(s.id).flatMap((scene) => world.listCast(scene.id).map((c) => c.personId))));
  return made.filter((p) => !used.has(p.id));
}

/** Whether a name is `base` or a numbered one of them: "Bandit", "Bandit 3". */
const isOneOf = (name: string, base: string): boolean => {
  const n = name.toLowerCase();
  const b = base.toLowerCase();
  return n === b || (n.startsWith(`${b} `) && /^\d+$/.test(n.slice(b.length + 1)));
};

/**
 * Begins the fight the narrator called: brings in who it names and rolls
 * Initiative. Everything it does is an ordinary line of the story, so Undo
 * takes it back like anything else.
 */
export function startCalledFight(world: WorldDb, storyId: number, id: number, opts: { writing: boolean }, deps: OpponentsDeps): void {
  const call = waiting(world, storyId);
  if (!call || call.id !== id) throw new UserError("That fight is no longer waiting to begin.", 409);
  if (opts.writing) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  const story = world.getStory(storyId);
  if (!story) throw new UserError("That story doesn't exist in this world.", 404);
  const { against, beside, surprised, why, light } = call.body;

  world.db.transaction(() => {
    const own = world.getPerson(story.player_id);
    const side = new Map<number, Side>([[story.player_id, "with"]]);
    const dead = (personId: number): boolean => standingIn(world, storyId, personId).standing.state === "dead";
    const present = (): Person[] => sceneIds(world, storyId).map((p) => world.getPerson(p)).filter((p): p is Person => p !== undefined);
    const free = (p: Person): boolean => !side.has(p.id) && !dead(p.id);
    const first = (name: string): string => name.toLowerCase().split(/\s+/)[0] ?? "";
    let made = 0;

    const add = (called: CalledFighter, on: Side): void => {
      const name = called.name.toLowerCase();
      // The player's own character is always in it, on their own side.
      if (own && (name === own.name.toLowerCase() || name === first(own.name) || name === "you" || name === "player")) return;
      const single = called.count > 1 ? titled(oneOf(called.name)) : titled(called.name);
      const here = present().filter(free);
      const one = here.find((p) => p.name.toLowerCase() === name) ?? here.find((p) => first(p.name) === name);
      const found: Person[] =
        called.count === 1 && one
          ? [one]
          : here.filter((p) => isOneOf(p.name, single)).slice(0, called.count);
      if (found.length === 0 && called.count === 1) {
        const elsewhere = world.listPeople().find((p) => p.name.toLowerCase() === name && free(p));
        if (elsewhere) found.push(elsewhere);
      }
      for (const p of leftOver(world, single)) if (found.length < called.count && free(p)) found.push(p);

      const wanting = Math.min(called.count - found.length, OPPONENTS_MOST - made, FIGHTERS_MOST - side.size - found.length);
      // Nobody is made up to stand beside the player: a friend is someone the world has.
      if (on === "against" && wanting > 0) {
        const entry = blockFor(deps.book, called);
        const from = numbersOf(deps.book, entry, { words: wordsOf(called) });
        for (const n of opponentNames(single, wanting, world.listPeople().map((p) => p.name))) {
          const person = world.createPerson({
            name: n,
            role: "cast",
            summary: from.summary,
            look: "",
            voice: "",
            sampleLines: "",
            want: "",
            refuses: "",
            notes: "",
            privateNotes: madeForFight(entry.name, entry.page),
          });
          setSheet(world, person.id, from.sheet);
          found.push(person);
          made += 1;
        }
      }
      for (const p of found) {
        if (side.size >= FIGHTERS_MOST) return;
        // Someone met in the story with no sheet would fight as an ordinary villager. They fight as what they are.
        if (!hasSheet(world, p.id) && (on === "against" || called.block)) setSheet(world, p.id, numbersOf(deps.book, blockFor(deps.book, called, p.summary), { words: wordsOf(called, p.summary) }).sheet);
        if (!sceneIds(world, storyId).includes(p.id)) deps.setCast({ personId: p.id, present: true, state: "" });
        side.set(p.id, on);
      }
    };
    /** What the story says of them, for what their stat block leaves open (docs/rulebook.md R259). */
    const wordsOf = (called: CalledFighter, summary = ""): string => `${called.name}. ${called.block}. ${summary} ${why}`;

    for (const f of against) add(f, "against");
    if (side.size < 2) throw new UserError("Nobody the narrator named can be fought. Begin the fight yourself with Fight.", 409);
    for (const f of beside) add(f, "with");
    // Whoever has stood beside the player before is in it too, named or not.
    const sheets = listSheets(world);
    const last = sidesBefore(world);
    for (const p of present()) if (free(p) && side.size < FIGHTERS_MOST && sideGuess(sheets[p.id], last[p.id]) === "with") side.set(p.id, "with");

    const caught = surprised.map((n) => oneOf(plain(n)));
    const fighters: FighterInput[] = [...side].map(([personId, s]) => {
      const name = plain(world.getPerson(personId)?.name ?? "");
      return { personId, side: s, surprised: caught.some((n) => n === oneOf(name) || n === first(name) || isOneOf(world.getPerson(personId)?.name ?? "", n)) };
    });
    // On a ground drawn from what was told, unless the world's last fight was told to go without a map.
    fightDo(world, storyId, { do: "start", fighters, ground: groundBefore(world) === NO_GROUND ? NO_GROUND : STORY_GROUND, ...(light ? { light } : {}) }, { ...opts, called: { id, why } });
  });
}
