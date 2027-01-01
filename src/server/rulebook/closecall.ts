// The AI settles a close call of somebody who fights beside the player (docs/rulebook.md R211).
//
// The app weighs everything they could do (think.ts). Where one thing is plainly best it is done, and no AI hears of
// it. Where the best few are worth nearly the same, and the world is set to it, an AI is shown those few with who the
// person is, and answers with the number of one. It can pick nothing that is not on the list, so it can neither break a
// rule nor do something foolish. When it is slow, fails, or answers with anything else, the app's own best is done.

import type { Choice } from "../../shared/rulebook-choose.ts";
import type { AppDb } from "../db/appdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { edited } from "../edited.ts";
import { UserError } from "../errors.ts";
import type { Prompt } from "../ai/types.ts";
import { conditionLines, countsAt, listConditions } from "../rules/conditions.ts";
import { alone, ask, inPlainWords, newestLine } from "./fightask.ts";
import { fightDo, fightNow, fightSoFar } from "./fight.ts";
import { storyReader } from "./filling.ts";
import { clipped } from "./fightwords.ts";
import { standingView } from "./full.ts";
import { getSetting } from "./light.ts";
import { takesHold } from "./proof.ts";

/** How long the fight waits for an answer before the app's own best is done. */
const PICK_MS = 12_000;
const LATELY = 8;

export const PICK_RULES_LABEL = "The rules for a close call in a fight";

export const PICK_RULES = `A fight is on in a story. Somebody who fights beside the player's character has the turn, and there are a few things they could do that are about as good as each other. You say which of them this person would do.

You are given who they are, how everybody stands, what just happened, and the list. Go by their character first: somebody who protects others steps in sooner, somebody careful hangs back sooner, somebody with a score to settle goes for the one it is with. Then by what just happened. Everything on the list is allowed and sensible, so none of it is a mistake.

Answer with the number of one of them, in this form, and with nothing else:

<pick>2</pick>`;

export interface PickAsk {
  who: string;
  about: string;
  refuses: string;
  /** What they must and cannot do for now. Empty when nothing is so. */
  conditions: string;
  /** Everybody in the fight, each in one line. */
  people: readonly string[];
  lately: readonly string[];
  could: readonly string[];
}

export function buildPickPrompt(q: PickAsk): Prompt {
  const text = [
    `# Who has the turn\n${[q.who, q.about.trim() && `Who they are: ${clipped(q.about, 500)}`, q.refuses.trim() && `What they will not do: ${clipped(q.refuses, 200)}`].filter(Boolean).join("\n")}`,
    q.conditions.trim(),
    `# How everybody stands\n${q.people.join("\n")}`,
    q.lately.length > 0 ? `# What just happened, newest last\n${q.lately.join("\n")}` : "",
    `# What ${q.who} could do\n${q.could.map((c, i) => `${i + 1}. ${c}`).join("\n")}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  return { system: [{ label: PICK_RULES_LABEL, text: edited("fightPick", PICK_RULES), cache: true }], messages: [{ role: "user", parts: [{ label: "The fight", text }] }] };
}

/** Which of so many the answer names, from 0, or null where it names none. */
export function readPick(answer: string, many: number): number | null {
  const said = [...answer.matchAll(/<pick>\s*(\d{1,2})\s*\.?\s*<\/pick\s*>/gi)].at(-1)?.[1] ?? /^\s*(\d{1,2})\s*\.?\s*$/.exec(answer)?.[1];
  const n = Number(said) - 1;
  return said !== undefined && n >= 0 && n < many ? n : null;
}

/** Thrown out of a turn that is only looked at, with what it came to. Everything done up to there is taken back. */
class Looked extends Error {
  readonly close: readonly Choice[];
  constructor(close: readonly Choice[]) {
    super("Only looked at.");
    this.close = close;
  }
}

/** What somebody would weigh their turn's action between, without any of it being done. Empty when one thing is plainly best. */
export function closeCall(world: WorldDb, storyId: number, raw: unknown): Choice[] {
  try {
    world.db.transaction(() => {
      fightDo(world, storyId, raw, {
        writing: false,
        pick: (close) => {
          throw new Looked(close.map((c) => ({ ...c })));
        },
      });
      throw new Looked([]);
    });
  } catch (err) {
    if (err instanceof Looked) return [...err.close];
    // What keeps them from their turn is said when it is played.
    if (err instanceof UserError) return [];
    throw err;
  }
  return [];
}

/** Has the app play the turn that is on. In a world set to it, an AI is asked first where it is a close call for a companion. */
export async function playAsking(app: AppDb, world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): Promise<void> {
  const state = opts.writing ? null : fightNow(world, storyId);
  const me = state?.fighters.find((f) => f.personId === state.turn);
  const asks = getSetting(world).partyAsks === true && me?.side === "with" && !me.own;
  const close = asks ? closeCall(world, storyId, raw) : [];
  if (!state || !me || close.length < 2) return fightDo(world, storyId, raw, opts);
  const query = pickAsk(world, storyId, me, close);
  await alone(world, storyId, async () => {
    const mark = newestLine(world, storyId);
    const picked = await answered(app, world, storyId, query);
    // Somebody did something while it was being thought about: this turn is not what it was, and is asked for anew.
    if (newestLine(world, storyId) !== mark || fightNow(world, storyId)?.turn !== me.personId) return;
    const key = picked === null ? undefined : close[picked]?.key;
    fightDo(world, storyId, raw, { ...opts, ...(key ? { pick: () => key } : {}) });
  });
}

async function answered(app: AppDb, world: WorldDb, storyId: number, query: PickAsk): Promise<number | null> {
  let by: ReturnType<typeof storyReader>;
  try {
    by = storyReader(app, "No AI is set up.");
  } catch (err) {
    if (err instanceof UserError) return null;
    throw err;
  }
  const answer = await ask(app, world, storyId, buildPickPrompt(query), 1500, PICK_MS, by);
  return answer === null ? null : readPick(answer, query.could.length);
}

function pickAsk(world: WorldDb, storyId: number, me: { personId: number; name: string }, close: readonly Choice[]): PickAsk {
  const state = fightNow(world, storyId)!;
  const standing = standingView(world, storyId);
  const words = (id: number): string => inPlainWords(standing.find((s) => s.personId === id)?.words ?? "no longer here");
  const person = world.getPerson(me.personId);
  const own = world.getStory(storyId)?.player_id ?? 0;
  const time = world.currentScene(storyId)?.storyTime ?? "";
  const holds = takesHold(world, storyId);
  const inForce = listConditions(world.rules.open).filter((c) => c.personId === me.personId && countsAt(c, storyId, time) && holds(c));
  return {
    who: me.name,
    about: person?.summary ?? "",
    refuses: person?.refuses ?? "",
    // As the player is shown them: nothing sealed is among these.
    conditions: conditionLines([{ id: me.personId, name: me.name }], inForce, own).shown,
    people: state.fighters.map((f) => `${f.name}${f.personId === me.personId ? "" : f.own ? ", the player's character" : f.side === "with" ? ", beside them" : ", against them"}: ${words(f.personId)}.`),
    lately: fightSoFar(world, storyId).slice(-LATELY).map((l) => l.text),
    could: close.map((c) => c.says),
  };
}
