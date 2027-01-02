// What the narrator is asked when the player tells it what they do in a fight,
// and how its answer is read. Asking, and doing what the answer says, is in
// tell.ts.
//
// The answer is a short passage and a list of things the app can do. The AI
// never rolls and never writes a number of Hit Points: when something hangs on
// a roll it says which, and what follows either way, and the app throws the
// die and keeps the half that came true.

import type { Grab } from "../../shared/rulebook-grapple.ts";
import type { Cover } from "../../shared/rulebook-attack.ts";
import { abilityFrom, askedDifficulty, skillFrom, type SkillId } from "../../shared/rulebook-play.ts";
import type { Ability } from "../../shared/rulebook.ts";
import type { Prompt } from "../ai/types.ts";
import { readyOn, type ReadyOn } from "../../shared/rulebook-ready.ts";
import { edited } from "../edited.ts";

export const TELL_RULES_LABEL = "The rules for what you tell the narrator in a fight";

export const TELL_RULES = `A fight is on in a story, played turn by turn by the D&D rule book. You are its narrator. The player tells you, in their own words, something they do, try or ask that no button covers. You answer at once and in short, and you say what it comes to, so that the app can do it.

How to answer
- "says" is what happens, one to three sentences, fifty words at most, in the manner of the story. When the player asks something, answer from what they could see or know.
- Someone beside the player may say a few words in it. Never speak or decide for the player's character beyond what the player told you.
- No numbers and no words from a game in "says", with one exception: when it cannot be done, say so plainly and what would do it instead.
- Take what the player tells you as tried, not as done. What is easy and safe simply happens. What could fail, and matters, needs a roll.
- Only the one whose turn it is acts. When it is not a turn of the player's side, nothing is done: say that it has to wait. A few words or a question need no turn.
- An attack or a spell the player tells you of is real: put it under "does", and leave out of "says" whether it lands. Never write a wound, a fall, a death or a healing that is not under "does".

What the app can do, under "does", three things at most
- {"do": "attack", "who": "", "target": "", "with": "one of their attacks"}
- {"do": "cast", "who": "", "spell": "one of their spells", "at": ["names"]}
- {"do": "first aid", "who": "the one who is down"}: they stop dying, and stay unconscious. A Medicine check (Wisdom, easy) unless a Healer's Kit is used.
- {"do": "potion", "who": "who drinks it", "from": "who carries it", "with": "Potion of Healing"}: only one that someone is listed as carrying. This does wake someone who is down.
- {"do": "berry", "who": "who eats it", "from": "who carries them"}: one of the berries a spell made, only where someone is listed as carrying them. Whoever eats one does it themselves, in their own turn, so someone who is down cannot be fed one. It is counted by itself, so "uses" is "none" for it.
- {"do": "use", "who": "", "with": "", "target": ""}: something "who" is listed as carrying. Acid, Alchemist's Fire, Holy Water, Oil or a Net is thrown at "target", in place of a blow, and the app rolls whether it gets them. Antitoxin is drunk. Basic Poison is put on a weapon, and "target" is then the weapon. Caltrops, Ball Bearings and a Hunting Trap are laid on the ground between them and whoever comes, and the app rolls for whoever steps there. Oil with no "target" is poured out over the ground, and a Tinderbox sets light to oil that lies on the ground right beside them. A Rope, a Chain or Manacles go on "target", who has to be held, helpless or caught already, and the app rolls whether they are got on. It is counted by itself, so "uses" is "none" for it.
- {"do": "grab", "who": "", "target": ""}: takes hold of someone, who then cannot move away. {"do": "shove down", "who": "", "target": ""} puts them on the ground, {"do": "shove back", "who": "", "target": ""} drives them off. Each is in place of a blow, and the app rolls whether it works.
- {"do": "break free", "who": "", "target": "who holds them"}: someone who is held tries to get loose, or pulls off what clings to them, or to a friend right beside them: "target" is then the one that clings. Someone inside what swallowed them climbs out of it in the same way, once it is dead. Someone in the middle of something that closed over them or swept them up fights to get out in the same way, and a friend beside it pulls them out: "target" is then whoever is in there. Someone bound or caught in something gets out of it in the same way, and a friend beside them gets them out of it: "target" is then whoever is in it. The app settles whether it works. {"do": "let go", "who": "", "target": "whom they hold"} takes no effort.
- {"do": "put out", "who": "", "target": "who is on fire"}: someone who is burning drops and rolls until the fire is out, or a friend right beside them smothers it; for oneself, "who" and "target" are the same. Only when somebody is given to you as on fire. It takes their action.
- {"do": "stanch", "who": "", "target": "who is bleeding"}: someone whose wound will not stop bleeding closes it, or a friend right beside them does; for oneself, "who" and "target" are the same. Only when somebody is given to you as bleeding from such a wound. The app rolls whether it is closed, and it takes their action.
- {"do": "cut free", "who": "", "target": "who is in the web"}: someone who is stuck in a web, or held by a limb that can be struck off, strikes at the web or the limb itself, or a friend right beside them does it for them; for oneself, "who" and "target" are the same. Only when somebody is given to you as stuck or held like that. It is in place of a blow, and the app rolls whether it gives.
- {"do": "hide", "who": ""}: someone tries to get out of sight where they are. Only behind something that covers nearly all of them, which you give under "where" with "cover" three-quarters in the same answer, or in fog or darkness. The app rolls it, and it takes their action.
- {"do": "search", "who": ""}: someone looks and listens for an enemy who is out of sight. Only when somebody against them is given to you as out of sight. The app rolls it, and it takes their action: never say whether they find anybody.
- {"do": "ready", "who": "", "with": "one of their attacks or spells", "when": "near", "target": "the one enemy they wait for, or empty for any"}: someone holds back to strike or cast later, the moment an enemy does something. "when" is "near" (comes within reach), "moves", "attacks" or "casts", and nothing else can be waited for. It takes their action now, and the app does the rest when that happens: in "says" they only wait.
- {"do": "help", "who": "", "target": "the enemy"}: someone keeps an enemy beside them busy, so that the next attack a friend makes at that enemy comes easier. It is no blow of their own, and it takes their action. Helping a friend in a fight is always this, with the enemy that friend is up against.
- {"do": "hurt", "who": "", "dice": "1d6", "kind": "Bludgeoning"}: from a fall, a fire, something thrown over them. Never for an attack.
- {"do": "leaves", "who": ""}: an enemy who yields or runs. Only when the story gives them reason to.
Someone who is down gets back on their feet only by healing: a spell, a potion, or a feature of a class (the button "Features"). If the player wants them up and nobody has any of it, give first aid and say what would wake them.

What else counts
- "where": who has moved, and where they are now, in under six words: {"who": "", "place": "behind the cart", "cover": "none"}. "cover" is none, half or three-quarters.
- "next": whose next attack is made easier or harder by where they are or what has just happened: {"who": "", "way": "advantage"}. Never for someone who helps a friend: that is "help" under "does".
- "guard": the names of those who do nothing this turn but guard themselves.

What it takes of the turn
A turn holds one action, one Bonus Action when something gives them one, and moving as far as their speed. You are told what is left of it.
- "uses": "action" for what takes real effort: first aid, lending a hand with a task, searching for some thing, guarding, forcing a door, running twice as far. "bonus" for drinking a potion or giving someone one, and for a Rogue or a Monk who runs or slips away. "none" for a few words, a look, a question, picking up or dropping one thing, opening a door, and moving. An attack, a spell, a grab, a shove, breaking free, "put out", "stanch", "ready", "hide", "search" or "help" under "does" is counted by itself, so "uses" is "none" for it.
- "near": when the one whose turn it is moves, the names of the enemies they are still within arm's reach of, or now are, where they end up. [] when it is nobody. You are told who is within reach now. Leaving an enemy's reach gives that enemy a blow at them, and the app rolls it: never write of it.
- "slips": true when they take care to slip away so that nobody gets that blow. It takes the action. Only when the player says they take that care: running and slipping away in the same turn are two things, and take an action each.
- "feet": how far the one whose turn it is moves, 0 when they stay. "dash": true when they use the action to run. Someone who is held goes nowhere until they are free, and whoever holds someone drags them along at half the pace.
- When what is left does not cover it, nothing happens: say in one sentence that it has to wait for the next turn, with "uses" "none" and nothing else filled in.

When it needs a roll
Fill in "roll", and say what follows each way. "says" then stops at the moment of trying.
{"who": "", "kind": "check", "ability": "Dexterity", "skill": "Stealth", "difficulty": "medium", "for": "slipping behind the cart", "yes": {"says": "", "does": [], "where": [], "next": []}, "no": {"says": "", "does": [], "where": [], "next": []}}
"kind" is check, or save when someone has to withstand it: then "who" is the one who withstands, "skill" is empty, and "yes" is what follows when they do. "difficulty" is very easy, easy, medium, hard or very hard.

Use every name exactly as it is given to you. One JSON object and nothing else:
{"says": "", "uses": "none", "feet": 0, "dash": false, "near": [], "slips": false, "does": [], "where": [], "next": [], "guard": [], "roll": null}`;

export interface TellPerson {
  personId: number;
  name: string;
  words: string;
  place: string;
  attacks: string[];
  spells: string[];
  carries: string;
  /** The enemies within reach of them, by name. */
  near: string[];
  /** Who holds them, and whom they hold, by name. */
  held: string[];
  holds: string[];
  /** They are hidden from everybody against them. */
  hidden: boolean;
  /** They are on fire (src/shared/rulebook-fire.ts). */
  burning: boolean;
  /** Stuck in a web that can be cut (docs/rulebook.md R225). */
  webbed?: boolean;
  /** Held by a limb that can be struck off by itself, and which: a Roper's tentacle (docs/rulebook.md R273). */
  limbed?: string;
  /** Caught in a net, or tied up, and with what (docs/rulebook.md R270). */
  caught?: string;
  /** Bleeding from a wound that has to be stanched (docs/rulebook.md R262). */
  bleeding?: boolean;
  /** What clings to them, by name, and to whom they cling (src/shared/rulebook-clings.ts). */
  clung: string[];
  clings: string;
  /** What swallowed them whole, by name, and whom they have inside (src/shared/rulebook-swallow.ts). */
  inside?: string;
  /** What closed over them, or swept them up, and has them in the middle of it, by name (src/shared/rulebook-engulf.ts). */
  amid?: string;
  swallowed?: string[];
  /** Who is inside them and has their body, by name; and whose body they have (src/shared/rulebook-possess.ts). */
  ridden?: string;
  rides?: string;
  /** They cannot breathe. */
  chokes: boolean;
  /** What they hold back with, and for when: "Longsword, for when Walter Brask attacks". */
  ready: string;
}

export interface TellAsk {
  /** The player's character. */
  name: string;
  line: string;
  /** Whose turn it is, and whether they are on the player's side. */
  turn: { name: string; mine: boolean };
  /** What is left of it, in words. */
  left: string;
  why: string;
  /** The last of the story before the fight, for its manner and what is around them. */
  before: string;
  beside: TellPerson[];
  against: TellPerson[];
  conditions: string;
  lately: string[];
}

const personLines = (p: TellPerson, own: string): string =>
  [
    `${p.name}${p.name === own ? " (the player's character)" : ""}: ${p.words}${p.place ? `, ${p.place}` : ""}.`,
    p.hidden ? "Out of sight: nobody against them knows quite where." : "",
    p.burning ? "On fire." : "",
    p.bleeding ? "Bleeding from a wound that will not close by itself." : "",
    p.webbed ? "Stuck fast in a web, and can go nowhere until it is cut." : "",
    p.limbed ? `Held by a ${p.limbed} that can be struck off by itself.` : "",
    p.caught ? `Bound or caught, and can be got out of it: ${p.caught}.` : "",
    p.ready ? `Holds back with: ${p.ready}.` : "",
    p.near.length > 0 ? `Within reach of: ${p.near.join(", ")}.` : "",
    p.held.length > 0 ? `Held fast by: ${p.held.join(", ")}.` : "",
    p.holds.length > 0 ? `Has hold of: ${p.holds.join(", ")}.` : "",
    p.clung.length > 0 ? `Clinging to them: ${p.clung.join(", ")}.` : "",
    p.clings ? `Clings to: ${p.clings}.` : "",
    p.inside ? `Swallowed whole, and inside: ${p.inside}. Nothing outside gets at them, and they get at nothing outside.` : "",
    p.amid ? `In the middle of: ${p.amid}, and carried along by it. Somebody beside it can pull them out.` : "",
    p.swallowed?.length ? `Has inside it: ${p.swallowed.join(", ")}.` : "",
    p.ridden ? `${p.ridden} is inside them and has their body: it does what ${p.ridden} wants, and they can only look on.` : "",
    p.rides ? `Inside the body of ${p.rides}, out of sight, and moves it. Nothing gets at them there.` : "",
    p.chokes ? "Cannot breathe." : "",
    p.attacks.length > 0 ? `Attacks: ${p.attacks.join(", ")}.` : "",
    p.spells.length > 0 ? `Spells: ${p.spells.join(", ")}.` : "",
    p.carries ? `Carries: ${p.carries}.` : "",
  ]
    .filter(Boolean)
    .join("\n");

export function buildTellPrompt(ask: TellAsk): Prompt {
  const text = [
    ask.before.trim() ? `# The story just before the fight\n${ask.before.trim()}` : "",
    ask.why.trim() ? `# The fight\n${ask.why.trim()}` : "",
    `# On the player's side\n${ask.beside.map((p) => personLines(p, ask.name)).join("\n\n")}`,
    `# Against them\n${ask.against.map((p) => personLines(p, ask.name)).join("\n\n") || "Nobody is left."}`,
    ask.conditions.trim(),
    ask.lately.length > 0 ? `# What just happened, newest last\n${ask.lately.join("\n")}` : "",
    `# Whose turn it is\n${ask.turn.name}, ${ask.turn.mine ? "on the player's side" : "against the player"}.${ask.left ? ` ${ask.left}` : ""}`,
    `# The player tells you\n${ask.line}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  return { system: [{ label: TELL_RULES_LABEL, text: edited("fightTell", TELL_RULES), cache: true }], messages: [{ role: "user", parts: [{ label: "The fight", text }] }] };
}

// ---- the answer ----------------------------------------------------------------------

export type Deed =
  | { do: "attack"; who: number; target: number; with: string }
  | { do: "grab"; who: number; target: number; does: Grab | "help" | "douse" | "stanch" | "cut" }
  | { do: "hide"; who: number }
  | { do: "search"; who: number }
  | { do: "ready"; who: number; with: string; on: ReadyOn; target?: number }
  | { do: "cast"; who: number; spell: string; at: number[] }
  | { do: "first aid"; who: number }
  | { do: "potion"; who: number; from: number; with: string }
  /** A berry of Goodberry (src/shared/rulebook-berries.ts). `from`: whose it is, where the answer names them. */
  | { do: "berry"; who: number; from?: number }
  /** Something carried (src/shared/rulebook-carried.ts): at somebody, or on a weapon of theirs. */
  | { do: "use"; who: number; with: string; target?: number; on?: string }
  | { do: "hurt"; who: number; count: number; sides: number; plus: number; kind: string }
  | { do: "leaves"; who: number };

/** One half of an answer: what happens, and what the app does about it. */
export interface Outcome {
  says: string;
  does: Deed[];
  places: { who: number; place: string; cover: Exclude<Cover, "total"> }[];
  next: { who: number; way: "advantage" | "disadvantage" }[];
  guard: number[];
}

export interface TellRoll {
  who: number;
  kind: "check" | "save";
  ability: Ability;
  skill: SkillId | "";
  dc: number;
  why: string;
  yes: Outcome;
  no: Outcome;
}

/** The whole answer: the first half, the roll it needs, and what it takes of the turn. */
export type Told = Outcome & { roll: TellRoll | null; uses: "none" | "action" | "bonus"; feet: number; dash: boolean; near: number[] | null; slips: boolean; /** Who it is that moves, when the answer names somebody. */ mover?: number };

/** What an answer calls each thing done with the hands, and what the app calls it. */
const HANDS: Readonly<Record<string, Grab | "help" | "douse" | "stanch" | "cut">> = { "put out": "douse", douse: "douse", stanch: "stanch", staunch: "stanch", "cut free": "cut", "cut loose": "cut", cut: "cut", grab: "grapple", grapple: "grapple", "shove down": "prone", "shove back": "push", shove: "push", "break free": "escape", "let go": "release", help: "help", distract: "help" };

const SAYS_MOST = 600;
const DOES_MOST = 3;

const record = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const listOf = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const flat = (v: unknown, most: number): string => {
  const text = typeof v === "string" ? v.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim() : "";
  if (text.length <= most) return text;
  const head = text.slice(0, most);
  const end = Math.max(head.lastIndexOf("."), head.lastIndexOf("!"), head.lastIndexOf("?"));
  return end > 20 ? head.slice(0, end + 1) : `${head.slice(0, head.lastIndexOf(" "))}…`;
};

/** What somebody waits for, however it was written: "near", or "comes within reach". */
const waitsFor = (v: unknown): ReadyOn | undefined => {
  const said = flat(v, 80).toLowerCase();
  return readyOn(said) ?? (/\b(?:near|reach|range|close)/.test(said) ? "near" : /\b(?:attack|strike)/.test(said) ? "attacks" : /\b(?:cast|spell)/.test(said) ? "casts" : /\bmove/.test(said) ? "moves" : undefined);
};

/**
 * What the AI wrote, read against who is in the fight. Null when it cannot be
 * read: then nothing has happened, and the player is told to say it again.
 * A deed that names nobody in the fight, or a roll that is not one of the
 * book's, makes the whole answer unreadable too: half of it would be a story
 * the dice do not know of.
 */
export function readTell(answer: string, people: readonly { personId: number; name: string }[]): Told | null {
  const start = answer.indexOf("{");
  const end = answer.lastIndexOf("}");
  let raw: Record<string, unknown>;
  try {
    raw = record(JSON.parse(answer.slice(start, end + 1).replace(/,\s*([}\]])/g, "$1")));
  } catch {
    return null;
  }
  const named = (v: unknown): number | undefined => {
    const n = typeof v === "string" ? v.trim().toLowerCase() : "";
    if (!n) return undefined;
    const whole = people.find((p) => p.name.toLowerCase() === n);
    if (whole) return whole.personId;
    const first = people.filter((p) => p.name.toLowerCase().split(/\s+/)[0] === n);
    return first.length === 1 ? first[0]!.personId : undefined;
  };
  let bad = false;
  const must = (v: unknown): number => {
    const id = named(v);
    if (id === undefined) bad = true;
    return id ?? 0;
  };
  const deed = (v: unknown): Deed | undefined => {
    const d = record(v);
    const kind = typeof d.do === "string" ? d.do.trim().toLowerCase().replace(/[-_]+/g, " ") : "";
    switch (kind) {
      case "attack":
        return { do: "attack", who: must(d.who), target: must(d.target), with: flat(d.with, 80) };
      case "grab":
      case "grapple":
      case "shove down":
      case "shove back":
      case "shove":
      case "break free":
      case "let go":
      // The Help action against an enemy (src/shared/rulebook-help.ts): asked for through the same door.
      case "help":
      case "distract":
      // And putting a fire out (src/shared/rulebook-fire.ts), on whoever does it where nobody else is named.
      case "put out":
      case "douse":
      // And closing a wound that bleeds on (src/shared/rulebook-wound.ts).
      case "stanch":
      case "staunch":
      // And an attack at the web that holds somebody (src/shared/rulebook-web.ts), in the same way.
      case "cut free":
      case "cut loose":
      case "cut":
        return { do: "grab", who: must(d.who), target: must((HANDS[kind] === "escape" && named(d.target) === undefined) || (HANDS[kind] === "douse" || HANDS[kind] === "stanch" || HANDS[kind] === "cut") && !d.target ? d.who : d.target), does: HANDS[kind]! };
      case "hide":
        return { do: "hide", who: must(d.who) };
      // The Search action for whoever is hidden from them (src/shared/rulebook-search.ts).
      case "search":
        return { do: "search", who: must(d.who) };
      // The Ready action (src/shared/rulebook-ready.ts). What the app cannot see happen cannot be waited for.
      case "ready": {
        const on = waitsFor(d.when);
        if (!on) bad = true;
        return { do: "ready", who: must(d.who), with: flat(d.with, 80) || flat(d.spell, 80), on: on ?? "near", ...(d.target ? { target: must(d.target) } : {}) };
      }
      case "cast":
        return { do: "cast", who: must(d.who), spell: flat(d.spell, 80), at: (Array.isArray(d.at) ? d.at : typeof d.at === "string" && d.at.trim() ? [d.at] : []).map(must) };
      case "first aid":
        return { do: "first aid", who: must(d.who) };
      case "potion":
        // A berry written as a potion is a berry all the same.
        if (/berr(?:y|ies)\b/i.test(flat(d.with, 80))) return { do: "berry", who: must(d.who), ...(d.from ? { from: must(d.from) } : {}) };
        return { do: "potion", who: must(d.who), from: d.from ? must(d.from) : must(d.who), with: flat(d.with, 80) || "Potion of Healing" };
      case "berry":
      case "goodberry":
      case "eat berry":
      case "eat a berry":
        return { do: "berry", who: must(d.who), ...(d.from ? { from: must(d.from) } : {}) };
      case "use":
      case "throw": {
        const target = named(d.target);
        const on = flat(d.target, 80);
        return { do: "use", who: must(d.who), with: flat(d.with, 80), ...(target !== undefined ? { target } : on ? { on } : {}) };
      }
      case "hurt": {
        const dice = /^(?:(\d+)d(\d+))?\s*\+?\s*(\d+)?$/.exec(typeof d.dice === "string" ? d.dice.trim() : "");
        const [count, sides, plus] = [Number(dice?.[1] ?? 0), Number(dice?.[2] ?? 0), Number(dice?.[3] ?? 0)];
        // What the surroundings do to someone is no more than a hard fall.
        if (!dice || count > 6 || sides > 12 || plus > 12 || count * sides + plus < 1) bad = true;
        return { do: "hurt", who: must(d.who), count, sides, plus, kind: flat(d.kind, 30) };
      }
      case "leaves":
        return { do: "leaves", who: must(d.who) };
      case "":
        return undefined;
      default:
        bad = true;
        return undefined;
    }
  };
  const half = (v: unknown): Outcome => {
    const o = record(v);
    return {
      says: flat(o.says, SAYS_MOST),
      does: listOf(o.does)
        .slice(0, DOES_MOST)
        .map(deed)
        .filter((d): d is Deed => d !== undefined),
      places: listOf(o.where).flatMap((w) => {
        const p = record(w);
        const who = named(p.who);
        const cover = p.cover === "half" || p.cover === "three-quarters" ? p.cover : "none";
        return who === undefined ? [] : [{ who, place: flat(p.place, 60).replace(/[.]$/, ""), cover } as const];
      }),
      next: listOf(o.next).flatMap((n) => {
        const x = record(n);
        const who = named(x.who);
        const way = typeof x.way === "string" ? x.way.trim().toLowerCase() : "";
        return who === undefined || (way !== "advantage" && way !== "disadvantage") ? [] : [{ who, way } as const];
      }),
      guard: listOf(o.guard).map(named).filter((x): x is number => x !== undefined),
    };
  };
  const first = half(raw);
  let roll: TellRoll | null = null;
  if (raw.roll && typeof raw.roll === "object") {
    const r = record(raw.roll);
    const ability = abilityFrom(typeof r.ability === "string" ? r.ability : "");
    const dc = askedDifficulty(typeof r.difficulty === "string" ? r.difficulty : "");
    const kind = r.kind === "save" ? "save" : "check";
    if (!ability || dc === undefined) return null;
    const skill = kind === "check" && typeof r.skill === "string" ? (skillFrom(r.skill) ?? "") : "";
    roll = { who: must(r.who), kind, ability, skill, dc, why: flat(r.for, 100), yes: half(r.yes), no: half(r.no) };
    if (!roll.yes.says && !roll.no.says) return null;
  }
  if (bad || (!first.says && !roll)) return null;
  const all = [...first.does, ...(roll?.yes.does ?? []), ...(roll?.no.does ?? [])];
  const dash = raw.dash === true;
  const slips = raw.slips === true;
  // What the book prices is priced so, whatever was written: first aid, guarding and running take the action, a potion the Bonus Action.
  // What a run and a slip away take beside each other and beside these is counted where it is done (tell.ts).
  // Hiding, searching, getting ready and helping are priced as they are done: an action written beside one of them is that same action, counted once.
  // So is a berry of Goodberry, which takes the Bonus Action of whoever eats it: what is written beside it for a run
  // is the run's, and stays.
  const paid = first.does.some((d) => d.do === "hide" || d.do === "search" || d.do === "ready" || d.do === "use" || (d.do === "grab" && (d.does === "help" || d.does === "douse" || d.does === "stanch" || d.does === "cut"))) || (first.does.some((d) => d.do === "berry") && !dash && !slips);
  const uses =
    first.guard.length > 0 || all.some((d) => d.do === "first aid") || ((dash || slips) && raw.uses !== "bonus") ? "action" : all.some((d) => d.do === "potion") && raw.uses !== "action" ? "bonus" : paid ? "none" : raw.uses === "action" || raw.uses === "bonus" ? raw.uses : "none";
  const feet = typeof raw.feet === "number" && Number.isFinite(raw.feet) ? Math.min(500, Math.max(0, Math.round(raw.feet))) : 0;
  // Left out, it is not known who they are still beside: near is null, and they have left everyone.
  const near = Array.isArray(raw.near) ? raw.near.map(named).filter((x): x is number => x !== undefined) : null;
  const mover = named(raw.mover);
  return { ...first, roll, uses, feet, dash, near, slips, ...(mover === undefined ? {} : { mover }) };
}
