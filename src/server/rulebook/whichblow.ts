// Which attack, or which spell, the story calls for.
//
// The Attack and Cast screens are filled in as the Roll screen is
// (whichroll.ts): when one opens, an AI reads the latest of the story and the
// line the player has begun, and says who does what to whom. It is handed the
// people there and what is on their sheets, which the player has on the same
// screen, and nothing that is hidden. Code holds its answer to those lists: a
// person who is not there, a weapon or a spell nobody has, is left out and
// never guessed at. Nothing is rolled or spent by it.

import { COVERS, attacksOf } from "../../shared/rulebook-attack.ts";
import { canStrike } from "../../shared/rulebook-openings.ts";
import { plainSheet, type RulebookPlay } from "../../shared/rulebook-play.ts";
import type { FilledAttack, FilledCast, Which } from "../../shared/rulebook-whichblow.ts";
import type { Prompt } from "../ai/types.ts";
import type { AppDb } from "../db/appdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { edited } from "../edited.ts";
import { UserError } from "../errors.ts";
import type { Play } from "../play.ts";
import { fillAsk } from "./filling.ts";
import type { FillAsk } from "./fromstory.ts";
import { requireFull } from "./full.ts";
import { askStory, leanOf, lineOf, namedOf, noneOf, storyAndLine, tagOf } from "./whichroll.ts";

const OPENING = `Someone is playing a text story by the rules of a tabletop game. A storyteller describes the world and plays everyone else; the player writes what one character says, does or tries.`;

const GIVEN = `That line has not happened yet: it is what is about to be done, and it counts for more than anything before it. With no line, go by the newest part of the story.`;

const LEAN = `- When something the story has shown plainly helps or hinders this beyond the ordinary, such as a target who does not see it coming, add edge="advantage" or edge="disadvantage", and because="a few words". Most have neither. Never give one for a wound, an illness, armour or anything else about anyone's body: the app counts those itself.`;

export const ATTACK_RULES_LABEL = "The rules for which attack to make";

export const ATTACK_RULES = `${OPENING} The player has just reached for a weapon. You say which attack the story calls for. The app has everyone's numbers and throws the dice; you never do either.

You are given the latest of the story, the line the player has begun to write, if there is one, and everyone who is there with what each of them can strike with. ${GIVEN}

Answer with one line of this form and nothing else:

<attack target="Name" with="Longsword"/>

- target is whom it is aimed at, and with is what it is made with. Spell both exactly as they are given to you. Leave either out when the story does not settle it: never guess.
- The attack is the player's character's unless the player's line plainly has someone else there make it: then add who="Name".
- When what they strike with can be used both ways, add how="melee" for a blow by hand or how="ranged" for one thrown or shot.
- When the story shows how far apart they are, add near="yes" for within arm's reach or near="no" for further off. For something thrown or shot very far, far="yes". When it is thrown or shot while another enemy stands at the attacker's elbow, crowded="yes".
- When the target is behind something, add cover="half" for a low wall or another person, cover="three-quarters" for an arrow slit or a thick tree, cover="total" when nothing of them shows.
- When the player means to knock them out and not to kill, add gently="yes".
${LEAN}

When nobody is about to be attacked, answer instead with one line that says why in a few words:

<none>nobody is being attacked</none>`;

export const CAST_RULES_LABEL = "The rules for which spell to cast";

export const CAST_RULES = `${OPENING} The player has just reached for a spell. You say which spell the story calls for. The app has everyone's numbers, spends what a spell costs and throws the dice; you never do any of it.

You are given the latest of the story, the line the player has begun to write, if there is one, everyone who is there, and what each of them who casts spells can cast. ${GIVEN}

Answer with one line of this form and nothing else:

<cast spell="Fire Bolt" at="Name"/>

- spell is one the caster can cast, spelled exactly as it is given to you. The player may describe what it does and not name it: give the one it plainly is. When it could be more than one, or is none of theirs, answer that there is none.
- at is whom it is for: names as they are given to you, with "; " between them. The caster can be among them. Leave it out when the story does not settle it, or when it is for nobody.
- The caster is the player's character unless the player's line plainly has someone else there cast it: then add who="Name".
- Only when the player's line says which spell slot to spend, add slot="3". Only when it says the spell is cast slowly, as a ritual, add ritual="yes".
${LEAN}

When no spell is about to be cast, answer instead with one line that says why in a few words:

<none>no spell is being cast</none>`;

/** Someone who can be named in an answer, and what they have to name with them. */
export interface Armed {
  id: number;
  name: string;
  /** What they can strike with, or the spells they can cast. Empty for someone who can only be aimed at. */
  has: string[];
}

function prompt(label: string, rules: string, ask: FillAsk, line: string, people: readonly Armed[], word: string, end: string): Prompt {
  const list = people.map((p) => `- ${p.name}${p.name === ask.player ? ", the player's character" : ""}${p.has.length > 0 ? `, ${word}: ${p.has.join("; ")}` : ""}`);
  return {
    system: [{ label, text: rules, cache: true }],
    messages: [{ role: "user", parts: [{ label: "The latest of the story", text: `${storyAndLine(ask, line)}\n\n# Who is there\n${list.join("\n")}\n\n${end}` }] }],
  };
}

export const buildAttackPrompt = (ask: FillAsk, line: string, people: readonly Armed[]): Prompt =>
  prompt(ATTACK_RULES_LABEL, edited("whichAttack", ATTACK_RULES), ask, line, people, "who can strike with", "Say which attack this calls for.");

export const buildCastPrompt = (ask: FillAsk, line: string, people: readonly Armed[]): Prompt =>
  prompt(CAST_RULES_LABEL, edited("whichCast", CAST_RULES), ask, line, people, "who can cast", "Say which spell this calls for.");

const yes = (said: string): boolean => /^(yes|true)$/i.test(said);
const listed = (has: readonly string[], said: string): string => has.find((x) => x.toLowerCase() === said.toLowerCase()) ?? "";

/** The attack out of an answer. Null when nothing could be read. `people` are those who can take part, the player's own character first. */
export function readAttack(answer: string, people: readonly Armed[]): Which<FilledAttack> | null {
  const said = tagOf(answer, "attack");
  if (!said) {
    const none = noneOf(answer);
    return none === null ? null : { fill: null, why: none };
  }
  const who = namedOf(people, said("who")) ?? people[0];
  if (!who) return null;
  // Everybody has at least their fists, but for a familiar, which makes no attack.
  if (who.has.length === 0) return { fill: null, why: `${who.name} makes no attack` };
  const how = said("how").toLowerCase();
  const near = said("near");
  return {
    fill: {
      personId: who.id,
      targetId: namedOf(people.filter((p) => p.id !== who.id), said("target"))?.id ?? 0,
      attack: listed(who.has, said("with")),
      how: how === "melee" || how === "ranged" ? how : "",
      cover: COVERS.find((c) => c.id === said("cover").toLowerCase())?.id ?? "none",
      close: near === "" ? null : yes(near),
      longRange: yes(said("far")),
      crowded: yes(said("crowded")),
      knockOut: yes(said("gently")),
      ...leanOf(said),
    },
    why: "",
  };
}

/** The spell out of an answer. A spell the caster does not have is said, and nothing is filled in. */
export function readCast(answer: string, people: readonly Armed[]): Which<FilledCast> | null {
  const said = tagOf(answer, "cast");
  if (!said) {
    const none = noneOf(answer);
    return none === null ? null : { fill: null, why: none };
  }
  const casters = people.filter((p) => p.has.length > 0);
  const who = namedOf(casters, said("who")) ?? casters[0];
  if (!who) return null;
  const spell = listed(who.has, said("spell"));
  if (!spell) return { fill: null, why: `the spell it names is not one ${who.name} can cast` };
  const slot = Number(said("slot"));
  return {
    fill: {
      personId: who.id,
      spell,
      targets: [...new Set(said("at").split(/[;,]/).map((n) => namedOf(people, n)?.id ?? 0))].filter((id) => id !== 0),
      slot: Number.isInteger(slot) && slot >= 1 && slot <= 9 ? slot : 0,
      ritual: yes(said("ritual")),
      ...leanOf(said),
    },
    why: "",
  };
}

/** The story and its rule book, when it can be read now. */
function opened(play: Play, world: WorldDb, storyId: number): { playerId: number; book: RulebookPlay } {
  if (!world.getStory(storyId)) throw new UserError("That story doesn't exist in this world.", 404);
  requireFull(world);
  if (play.isWriting(world, storyId)) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  const state = play.getState(world, storyId);
  return { playerId: state.story.playerId, book: state.rulebook! };
}

/** Everyone in the scene who is alive, the player's own character first. */
function alive(book: RulebookPlay, playerId: number, has: (personId: number) => string[]): Armed[] {
  return (book.standing ?? [])
    .filter((s) => s.standing.state !== "dead")
    .map((s) => ({ id: s.personId, name: s.name, has: has(s.personId) }))
    .sort((a, b) => Number(b.id === playerId) - Number(a.id === playerId));
}

export async function whichAttack(app: AppDb, play: Play, world: WorldDb, storyId: number, raw: { line?: unknown }, signal?: AbortSignal): Promise<Which<FilledAttack>> {
  const { playerId, book } = opened(play, world, storyId);
  const people = alive(book, playerId, (id) => (canStrike(book.sheets, id) ? attacksOf(book.sheets[id] ?? plainSheet()).map((a) => a.name) : []));
  if (people.length < 2) throw new UserError("An attack needs two people in the scene who are alive.", 409);
  return askStory(app, play, world, storyId, buildAttackPrompt(fillAsk(play, world, storyId), lineOf(raw), people), (answer) => readAttack(answer, people), signal);
}

export async function whichCast(app: AppDb, play: Play, world: WorldDb, storyId: number, raw: { line?: unknown }, signal?: AbortSignal): Promise<Which<FilledCast>> {
  const { playerId, book } = opened(play, world, storyId);
  const up = new Set((book.standing ?? []).filter((s) => s.standing.state === "up").map((s) => s.personId));
  const people = alive(book, playerId, (id) => (up.has(id) ? ((book.casting ?? []).find((c) => c.personId === id)?.spells ?? []).map((s) => s.name) : []));
  if (!people.some((p) => p.has.length > 0)) throw new UserError("Nobody here who is on their feet has a spell to cast.", 409);
  return askStory(app, play, world, storyId, buildCastPrompt(fillAsk(play, world, storyId), lineOf(raw), people), (answer) => readCast(answer, people), signal);
}
