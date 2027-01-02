// A line a fight leaves in the story, in as few words as it takes. The line the narrator reads says how a die fell, what
// was added and what it was held against, all in one run of sentences (attackLine, castRollLine, eventLine). On the
// screen a player wants to know what happened, so these say that and leave the dice to be opened (docs/rulebook.md R51).
//
// Nothing here is sent to an AI: what the narrator reads is the line itself, unchanged.

import { AQUATIC, LOOKS } from "./rulebook-alter.ts";
import { headCount } from "./rulebook-heads.ts";
import { curseShort } from "./rulebook-curses.ts";
import type { AttackRoll } from "./rulebook-attack.ts";
import { areaOf, inArea } from "./rulebook-area.ts";
import { bondOn } from "./rulebook-bonds.ts";
import { commandShort } from "./rulebook-command.ts";
import { bloodied, type BookEvent, type Stood } from "./rulebook-full.ts";
import { eatenTo } from "./rulebook-armor.ts";
import { allEaten, baseSum, type Given } from "./rulebook-lasting.ts";
import { ABILITY_NAME, bookCondition, signed } from "./rulebook-play.ts";
import { conditionWord, endedShort } from "./rulebook-restore.ts";
import { SHIELDS } from "./rulebook-wards.ts";
import type { Ability } from "./rulebook.ts";
import type { CastResult } from "./rulebook-spells.ts";

/** How someone stands after it: "is badly hurt", "goes down", "dies". */
export function afterWords(stood: Stood): string {
  const { before, after, max } = stood;
  if (after.state === "dead") return before.state === "dead" ? "is dead" : "dies";
  // Somebody dying whom first aid or Spare the Dying reached: still down, and making no more Death Saving Throws.
  if (before.state === "dying" && after.state === "stable") return "is Stable, no longer dying";
  if (after.turned) return `does not fall, and is ${/^[aeiou]/i.test(after.turned) ? "an" : "a"} ${after.turned} now`;
  if (after.state !== "up") return before.state === "up" ? "goes down" : after.state === "dying" ? "is down and dying" : "is down";
  const how = after.hp >= max ? "unhurt" : bloodied(after, max) ? "badly hurt" : "hurt";
  if (before.state === "dead") return `comes back to life, ${how}`;
  return before.state === "up" ? `is ${how}` : `gets up, ${how}`;
}

/** What it took or gave: "6 Slashing damage", "3 Piercing damage from Ensnaring Strike", "no harm", "8 healed". Empty for what is neither. */
export function didWords(e: BookEvent): string {
  if (e.type === "heal") return e.barred ? "cannot be healed" : e.raised ? `Hit Points and their maximum ${e.raised} higher` : `${e.amount} healed`;
  if (e.type !== "damage") return "";
  if (e.bled) return `${e.taken} Hit Points lost`;
  return `${e.taken <= 0 ? "no harm" : `${e.taken}${e.kind ? ` ${e.kind}` : ""} damage`}${e.from ? ` from ${e.from}` : ""}`;
}

/** What lasts on somebody, in a word or two: for their card in a fight, and for the short line that left it. */
export function givenShort(g: Given): string {
  if (g.what === "grappled" && g.escape !== undefined) return g.web?.limb ? `held, ${g.web.limb} ${g.web.hp} HP` : "held";
  if (g.web) return `stuck in a web, ${g.web.hp} HP`;
  if (g.what === "ac") return `Armor Class ${signed(g.amount ?? 0)}`;
  if (g.what === "speed") return (g.amount ?? 0) <= -200 ? "cannot move" : `Speed ${signed(g.amount ?? 0)}`;
  if (g.what === "ac-base") return g.dex === undefined ? `base Armor Class ${g.amount ?? 0} + Dexterity` : `base Armor Class ${(g.amount ?? 0) + g.dex} (${baseSum(g.amount ?? 0, g.dex)})`;
  if (g.what === "ac-least") return `Armor Class at least ${g.amount ?? 0}`;
  if (g.what === "hp-max") return `Hit Point maximum ${signed(g.amount ?? 0)}`;
  if (g.what === "eaten") return allEaten(g) ? `no ${g.word} left` : `${g.word} ${signed(-eatenTo(g.word ?? "", g.amount ?? 0).by)}`;
  if (g.what === "split") return `${(g.amount ?? 1) > 1 ? `${g.amount} sizes` : "one size"} smaller`;
  if (g.what === "accursed") return curseShort(g.curse, g.turned === true);
  if (g.what === "aged") return `exhaustion ${g.amount ?? 1}`;
  if (g.what === "limbs") return `${(g.amount ?? 1) > 1 ? `${g.amount} limbs` : "a limb"} short, exhaustion ${g.amount ?? 1}`;
  if (g.what === "heads") return `${headCount(g.amount ?? 1)} head${g.amount === 1 ? "" : "s"}`;
  if (g.what === "drained") return `${ABILITY_NAME[g.ability as Ability] ?? ""} ${signed(g.amount ?? 0)}`;
  if (g.what === "duplicates") return `${g.amount ?? 0} duplicate${g.amount === 1 ? "" : "s"}`;
  if (g.what === "berries") return `holds ${g.amount ?? 0} ${g.amount === 1 ? "berry" : "berries"}`;
  if (g.what === "commanded") return commandShort(g.word, g.until !== "turn", g.source);
  if (g.what === "honed") return `magic ${g.word ?? "weapon"}, ${signed(g.amount ?? 1)}`;
  if (g.what === "resists") return `resists ${(g.kinds ?? []).join(", ")}`.trim();
  if (g.what === "braced") return `better saves against ${g.against ? `${g.against[0]!.toUpperCase()}${g.against.slice(1)}` : "a condition"}`;
  if (g.what === "dropped") return `${g.word ?? "weapon"} on the ground`;
  if (g.what === "heated") return (g.amount ?? 0) > 0 ? `red-hot ${g.word ?? "metal"}` : `${g.word ?? "weapon"} dropped, red-hot`;
  if (g.what === "aloft") return (g.amount ?? 0) > 0 ? `${g.amount} feet up` : "on the ground";
  if (g.what === "falls") return `falls ${g.amount ?? 0} feet`;
  const words: Partial<Record<Given["what"], string>> = {
    flies: "can fly",
    berserk: "berserk",
    deathward: "warded against death",
    bonded: "bonded, shares harm",
    flames: g.word === SHIELDS[1] ? "chill flames" : "warm flames",
    hallowed: "in a holy aura",
    unbound: "moves freely",
    hopeful: "hopeful, heals best",
    gone: `gone (${g.source})`,
    enclosed: "shut in a sphere",
    blinks: "blinks in and out",
    ruled: g.word === "stay" ? "ruled, stands still" : g.word === "leave" ? "ruled, goes away" : "ruled, fights for the other side",
    swayed: g.word ? `told to ${g.word[0]!.toLowerCase()}${g.word.slice(1)}` : "swayed",
    driven: g.word === "toward" ? "drawn near next turn" : "driven off next turn",
    lured: "walks to the song",
    confused: "confused",
    panicked: "runs each turn",
    calmed: "calm",
    indifferent: "indifferent",
    dulled: `worse ${ABILITY_NAME[g.ability as Ability] ?? ""} checks`,
    dithers: "may lose each turn",
    cowed: "only guards themselves",
    withered: "wounds go deeper, +1d8",
    enlarged: "a size larger, +1d4 damage",
    reduced: "a size smaller, -1d4 damage",
    maimed: bondOn(g) ? "in manacles" : "worse at attacks",
    scorched: "worse at attacks and checks",
    phantasm: "believes in an illusion",
    dances: "dances on the spot",
    goaded: "goaded",
    open: "open to the next blow",
    feinted: "off guard",
    more: "next blow harder",
    hindered: "next attack worse",
    helped: "next attack better",
    distracted: "distracted",
    formed: `as ${g.as ?? "something else"}`,
    gazed: "shares their senses",
    trueform: "cannot shape-shift",
    sprints: "runs for a Bonus Action",
    "no-reaction": "no Reaction",
    "no-action": "no action, no Bonus Action",
    marked: "open to the next attack",
    addled: "no Opportunity Attack",
    staggered: "next saving throw worse",
    fended: "harder to hit",
    rattled: "next saving throw less",
    muddled: "rolls less",
    unsettled: "worse Concentration",
    charged: g.coat ? "poison on a weapon" : "hits harder",
    barbed: "barbed",
    proofed: "proof against spells",
    hushed: "no Verbal spells",
    sundered: "next attack against them +5",
    "one-thing": "one thing a turn",
    numbed: "numb with cold",
    slowed: "slowed",
    either: "an action or a Bonus Action",
    unmoved: `proof against ${g.source}`,
    hasted: "hasted",
    warded: "warded",
    blessed: "blessed, +1d4",
    baned: "baned, -1d4",
    enfeebled: "enfeebled, -1d8 damage",
    within: inArea(g.source),
    emanates: `with ${areaOf(g.source)} around them`,
    lays: `keeps ${areaOf(g.source)}`,
    lit: "outlined, easier to hit",
    glows: g.glow ? "ablaze" : g.cast ? `sheds light, ${g.source}` : g.word === "down" ? `lit ${g.source.toLowerCase()} set down` : `holds a lit ${g.source.toLowerCase()}${g.word === "low" ? ", hood lowered" : ""}`,
    darksight: `sees ${g.amount ?? 0} feet in the dark`,
    seared: "seared, burns each turn",
    burning: "on fire",
    bleeding: "bleeding",
    oiled: "covered in oil",
    attached: "something clings to them",
    swallowed: g.slain ? "inside what swallowed them, and can climb out" : g.breaks !== undefined ? "engulfed" : "swallowed whole",
    possessed: `possessed by ${g.as ?? "somebody"}`,
    swept: "swept up",
    choking: g.amount ? `cannot breathe, exhaustion ${g.amount}` : "cannot breathe",
    breath: `holding their breath, to round ${g.amount ?? 0}`,
    breathes: "breathes under water",
    reshaped: `as ${/^[aeiou]/i.test(g.word ?? "") ? "an" : "a"} ${g.word ?? "something else"}`,
    altered: g.word === AQUATIC ? "gills and webbed fingers" : g.word === LOOKS ? "changed looks" : (g.word ?? "claws").toLowerCase(),
    unhealed: "cannot be healed",
    guarded: "protected from evil and good",
    shunned: "harder to hit for fey, fiends and the like",
    blurred: "blurred, harder to hit",
    bold: "better at attacks",
    steeled: "better at saves",
    exposed: "open to every attack",
    sworn: "sworn against",
    cursed: "next save against a spell worse",
    awed: "worse against one enemy",
    foretold: `next die is a ${g.amount}`,
    evened: "next roll plain",
    jinxed: `worse ${ABILITY_NAME[g.ability as Ability] ?? ""} saves`,
    enhanced: g.ability === "any" ? "better at checks" : `better ${ABILITY_NAME[g.ability as Ability] ?? ""} checks`,
  };
  return words[g.what] ?? g.what;
}

/** A condition card on a fighter, as their card on the fight's screen names it. */
export interface CardOn {
  /** The book's name for it, with its level: "Poisoned", "Exhaustion 2". */
  name: string;
  /** The same in the few words of a fighter's card: "poisoned", "exhaustion 2". */
  short: string;
}

/**
 * The condition cards on somebody that the fight's screen names on their card (docs/rulebook.md R127): the book's
 * conditions they carry as cards, but for what their card there already says, such as what a line of the fight left
 * on them, or that they lie on the ground. `said` holds those, as the book's names in small letters.
 */
export function cardsOn(carded: readonly string[], said: ReadonlySet<string>): CardOn[] {
  const out: CardOn[] = [];
  for (const raw of carded) {
    const read = bookCondition(raw);
    if (!read || said.has(read.key)) continue;
    const level = read.key === "exhaustion" && read.level > 1 ? ` ${read.level}` : "";
    const short = `${read.key}${level}`;
    if (out.some((c) => c.short === short)) continue;
    out.push({ name: `${read.key[0]!.toUpperCase()}${read.key.slice(1)}${level}`, short });
  }
  return out;
}

/** What a card on a fighter says when it is pointed at: no turn ends a card. */
export const cardOnWords = (who: string, name: string): string => `${who} has the ${name} card: it lasts until it is ended, and no turn of the fight ends it.`;

/** What an attack did: "hits", "misses", "lands a critical hit on". */
export const strikeWords = (a: Pick<AttackRoll, "hit" | "crit" | "image">): string => (a.image ? "hits a duplicate of" : a.hit ? (a.crit ? "lands a critical hit on" : "hits") : "misses");

/** How a spell came out for one target: "saves, 12 Fire damage, is hurt". Empty when the app settled nothing for them. */
export function castResultWords(r: CastResult): string {
  const struck = r.sure ? (r.sure.stopped ? `${r.sure.stopped} stops ${r.sure.count === 1 ? `the ${r.sure.one}` : `all ${r.sure.count} ${r.sure.one}s`}` : `${r.sure.count} ${r.sure.one}${r.sure.count === 1 ? "" : "s"}`) : "";
  const met = r.attack ? (r.attack.image ? "hit a duplicate" : r.attack.hit ? (r.attack.crit ? "critical hit" : "hit") : "missed") : r.save ? (r.save.success ? "saves" : "fails the save") : r.strike ? `with the hit${r.strike.crit ? ", a critical hit" : ""}` : struck;
  return [met, r.book ? didWords(r.book) : "", r.book && r.stood ? afterWords(r.stood) : "", r.ended ? endedShort(r.ended) : "", r.freed?.length ? `no longer ${r.freed.map(conditionWord).join(", ")}` : ""].filter((t) => t !== "").join(", ");
}

/** A class feature's line without how each saving throw's die fell: "Saving throw for Sarah, Wisdom: Failed." */
export const withoutDice = (text: string): string => text.replace(/^(?:Class feature|From the pack|First aid)\. /, "").replace(/: d20 rolled [^.]*\./g, ":");
