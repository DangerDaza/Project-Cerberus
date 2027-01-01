// Which roll the story calls for.
//
// The Roll screen used to ask the player for all of it: who rolls, which
// skill, how hard it is, which way the moment leans. The rule book leaves
// most of that to whoever runs the game, and the story has usually settled it
// already. So when the screen opens, an AI reads the latest of the story and
// the line the player has begun, and says which roll that is. Its answer
// fills the screen's boxes. Nothing is rolled by it, and every box can still
// be changed.
//
// The AI answers with the same one line the narrator writes when it asks for
// a roll, so the same code reads both, and an ability, a skill or a
// difficulty the book does not have is never guessed at. What it is told is
// what the player has been shown and nothing else: nothing in its answer can
// give away what is hidden.
//
// It is the note-taker's AI, as it is for opponents (filling.ts). One request
// each time the screen is opened.

import { logAs } from "../promptlog.ts";
import { readCheckTag } from "../../shared/rulebook-play.ts";
import type { FilledRoll, WhichRoll } from "../../shared/rulebook-whichroll.ts";
import { makeConnector } from "../ai/connect.ts";
import { aiOptions } from "../ai/inforce.ts";
import { estimateCostUsd } from "../ai/pricing.ts";
import type { Prompt } from "../ai/types.ts";
import type { AppDb } from "../db/appdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { edited } from "../edited.ts";
import { UserError } from "../errors.ts";
import type { Play } from "../play.ts";
import { useOf } from "../used.ts";
import { fillAsk, storyReader } from "./filling.ts";
import { fillStory, type FillAsk } from "./fromstory.ts";
import { ABILITY_NAMES, AGAINST_NAMES, DIFFICULTY_NAMES, SKILL_NAMES, TOOL_NAMES, getSetting } from "./light.ts";

export const WHICH_RULES_LABEL = "The rules for which roll to make";

export const WHICH_RULES = `Someone is playing a text story by the rules of a tabletop game. A storyteller describes the world and plays everyone else; the player writes what one character says, does or tries. The player has just reached for the dice. You say which roll the story calls for, the way whoever runs the game would. The app has everyone's numbers and throws the dice; you never do either.

You are given the latest of the story, who is in the scene, and the line the player has begun to write, if there is one. That line has not happened yet: it is what the character is about to try, and it counts for more than anything before it. With no line, go by the newest part of the story.

Answer with one line of this form and nothing else:

<check ability="Dexterity" skill="Stealth" difficulty="medium">crossing the yard unseen</check>

- ability is one of: ${ABILITY_NAMES}.
- skill is left out when none fits. If given, it is one of: ${SKILL_NAMES}.
- difficulty is one of: ${DIFFICULTY_NAMES}. Go by how hard the story makes this very attempt for anyone who tries it, and not by who is trying: their own skill is counted by the app. Where the story says nothing about it, medium.
- When it is done with a tool, add tool="Thieves' Tools". It is one of: ${TOOL_NAMES}.
- For something to be withstood or escaped rather than attempted, add save="yes" and leave the skill out.
- When it cannot be done without seeing, add needs="sight". When it cannot be done without hearing, needs="hearing".
- When it is made so as not to be, or to stop being, one of these, add against="frightened". It is one of: ${AGAINST_NAMES}.
- When something the story has shown plainly helps or hinders this attempt beyond how hard it is, such as a friend helping or a gale blowing, add edge="advantage" or edge="disadvantage", and because="a few words". Most rolls have neither. Never give one for a wound, an illness, armour or anything else about the body of whoever rolls: the app counts those itself.
- The roll is the player's character's unless the player's line plainly has someone else in the scene do it: then add who="Name", spelled as it is given to you.
- The words inside say, in a few words, what the roll is for. Say nothing there the story has not shown.

When there is nothing uncertain to roll for, answer instead with one line that says why in a few words:

<none>nothing is being attempted</none>`;

/** How much of the line the player has begun is sent, from its start. */
export const WHICH_LINE = 2000;

/** The story as the player has it, then the line they have begun. */
export function storyAndLine(ask: FillAsk, line: string): string {
  return `${fillStory(ask)}\n\n# The line the player has begun\n${line.trim().slice(0, WHICH_LINE) || "Nothing yet."}`;
}

export function buildWhichPrompt(ask: FillAsk, line: string): Prompt {
  return {
    system: [{ label: WHICH_RULES_LABEL, text: edited("whichRoll", WHICH_RULES), cache: true }],
    messages: [
      {
        role: "user",
        parts: [
          {
            label: "The latest of the story",
            text: `${storyAndLine(ask, line)}\n\nSay which roll this calls for.`,
          },
        ],
      },
    ],
  };
}

export const few = (text: string): string => text.replace(/\s+/g, " ").trim().slice(0, 120);

/**
 * The roll out of an answer, for the people it may name. Null when nothing
 * could be read. A name nobody here answers to makes the roll the player's
 * own character's, which the screen shows and lets them change.
 */
export function readWhich(answer: string, people: readonly { id: number; name: string }[], playerId: number): WhichRoll | null {
  const asked = readCheckTag(answer);
  if (!asked) {
    const none = noneOf(answer);
    return none === null ? null : { roll: null, why: none };
  }
  const { who, why, ...rest } = asked;
  return { roll: { ...rest, personId: namedOf(people, who)?.id ?? playerId, why: few(why), ...leanOf(tagOf(answer, "check") ?? (() => "")) }, why: "" };
}

/** A person an answer names, by their whole name or their first. */
export function namedOf<T extends { name: string }>(people: readonly T[], said: string): T | undefined {
  const name = said.trim().toLowerCase();
  return name === "" ? undefined : (people.find((p) => p.name.toLowerCase() === name) ?? people.find((p) => p.name.toLowerCase().split(/\s+/)[0] === name));
}

/** The last tag of that name in an answer, and what each of its words is set to. Null when there is none. */
export function tagOf(answer: string, tag: string): ((name: string) => string) | null {
  const open = [...answer.matchAll(new RegExp(`<${tag}\\b(?:"[^"]*"|'[^']*'|[^>"'])*>`, "gi"))].at(-1)?.[0];
  if (open === undefined) return null;
  return (name) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(open)?.slice(1).find((x) => x !== undefined)?.trim() ?? "";
}

/** The reason an answer gives for there being nothing to fill in, or null when it does not say so. */
export function noneOf(answer: string): string | null {
  const none = /<none\s*(?:\/>|>([\s\S]*?)<\/none\s*>)/i.exec(answer);
  return none ? few(none[1] ?? "") : null;
}

/** Which way an answer says the moment leans, and what in the story makes it. */
export function leanOf(said: (name: string) => string): { edge: FilledRoll["edge"]; because: string } {
  const leans = said("edge").toLowerCase();
  const edge = leans === "advantage" || leans === "disadvantage" ? leans : "none";
  return { edge, because: edge === "none" ? "" : few(said("because")) };
}

/**
 * One request to the note-taker's AI about the story as it stands: what the
 * Roll, Attack and Cast screens are filled in from. Counted as "rolls". Throws
 * in plain words when it cannot.
 */
export async function askStory<T>(app: AppDb, play: Play, world: WorldDb, storyId: number, prompt: Prompt, read: (answer: string) => T | null, signal?: AbortSignal): Promise<T> {
  const { row, model, effort } = storyReader(app, "No AI is set up to read the story. Add a connection in Settings.");
  const used = useOf({ world, storyId, as: "rolls" });
  const result = await makeConnector(row)
    .stream({ prompt, model, effort, maxTokens: 2000, signal: signal ?? new AbortController().signal, options: aiOptions("noteTaker"), ...logAs(world, storyId, "rolls") }, () => {})
    .catch((err: unknown) => {
      used(false, model, null);
      throw err;
    });
  const costUsd = estimateCostUsd(result.model || model, result.usage);
  if (costUsd) app.addCost(costUsd);
  const out = result.problem === "refusal" ? null : read(result.text);
  used(out !== null, result.model || model, result.usage);
  if (result.problem === "refusal") throw new UserError("The AI declined to read this part of the story.", 502);
  if (out === null) throw new UserError("The AI wrote nothing that could be read.", 502);
  return out;
}

/** Asks which roll the latest of the story, and the line the player has begun, call for. */
export async function whichRoll(app: AppDb, play: Play, world: WorldDb, storyId: number, raw: { line?: unknown }, signal?: AbortSignal): Promise<WhichRoll> {
  if (!world.getStory(storyId)) throw new UserError("That story doesn't exist in this world.", 404);
  if (getSetting(world).mode === "off") throw new UserError("This world is not played by the rule book. It can be switched on on the world's Rule book page.", 409);
  if (play.isWriting(world, storyId)) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  const state = play.getState(world, storyId);
  const here = new Set([state.story.playerId, ...state.cast.filter((c) => c.present).map((c) => c.personId)]);
  const people = state.people.filter((p) => here.has(p.id));
  const prompt = buildWhichPrompt(fillAsk(play, world, storyId), lineOf(raw));
  return askStory(app, play, world, storyId, prompt, (answer) => readWhich(answer, people, state.story.playerId), signal);
}

/** The line the player has begun, out of a request. */
export const lineOf = (raw: { line?: unknown }): string => (typeof raw.line === "string" ? raw.line : "");
