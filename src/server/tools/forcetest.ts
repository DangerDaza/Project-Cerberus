// Plays a short story as the app itself plays it, with every roll the narrator
// calls for made at once (docs/rulebook.md R152), and counts what it called.
//
// The rule book test (book.ts) answers each request itself, with a die it
// knows, in a world that says nothing against asking. This one leaves the
// rolling to the app, plays the Full way, and its world tells the narrator to
// settle whatever is done in the same reply, as a player's own world may.
// Everything it reports is counted by code: no judge is asked.

import type { WorldDb } from "../db/worlddb.ts";
import type { Worlds } from "../db/worlds.ts";
import { watchRequests } from "../ai/connect.ts";
import { loreOf } from "../lore/loredb.ts";
import { NARRATOR_RULES_LABEL } from "../narrator/prompt.ts";
import type { Play } from "../play.ts";
import { droppedAsks, openAsk, setSetting, setSheet } from "../rulebook/light.ts";
import type { BookTurn } from "./book.ts";
import { hasLeftover } from "./book.ts";
import { ScriptStopped, type ScriptBase } from "./scripted.ts";

export interface ForceScript extends ScriptBase {
  about: string;
  /** Entries of a lorebook of the world, told with every reply. */
  lore: { title: string; content: string }[];
  sheets: Record<string, unknown>;
  scenes: (ScriptBase["scenes"][number] & { turns: (Pick<BookTurn, "say" | "standInAlso"> & { kind: "uncertain" | "plain" })[] })[];
}

/** How a request reached the app: through the tool, or as the line in the reply's words. */
export type CameBy = "tool" | "line";

export interface ForceRow {
  turn: number;
  kind: "uncertain" | "plain";
  said: string;
  /** One for every request on this turn, in order. */
  asked: CameBy[];
  /** The rolls the app made on this turn, as the story shows them. */
  rolls: string[];
  /** Requests that could not be made into a roll. */
  dropped: number;
  /** A request, or a piece of one, was left in the story's words. */
  leftover: boolean;
  /** A roll was made, and the narrator went on from it. */
  wentOn: boolean;
  failed: boolean;
  /** The replies of this turn, in order. */
  replies: string[];
}

export interface ForceReport {
  rows: ForceRow[];
  /** Requests for a reply that were sent, and how many had the tool with them. */
  sent: number;
  withTool: number;
  costUsd: number;
}

/** How many turns may fail in a row before the run is given up. */
const GIVE_UP_AFTER = 3;

export async function playForce(play: Play, worlds: Worlds, script: ForceScript, opts: { standIn: boolean; onTurn?: (done: number, total: number) => void }): Promise<ForceReport> {
  let sent = 0;
  let withTool = 0;
  watchRequests((req) => {
    if (req.prompt.system[0]?.label !== NARRATOR_RULES_LABEL) return;
    sent += 1;
    if ((req.tools ?? []).length > 0) withTool += 1;
  });
  try {
    const world: WorldDb = worlds.create(script.world);
    const ids = new Map<string, number>();
    for (const p of script.people) ids.set(p.name, world.createPerson(p).id);
    for (const p of script.places) world.createPlace(p);
    const person = (name: string): number => {
      const id = ids.get(name);
      if (id === undefined) throw new Error(`The script names ${name}, who is not among its people.`);
      return id;
    };
    const first = script.scenes[0];
    if (!first) throw new Error("The script has no scenes.");

    setSetting(world, { mode: "full", narratorAsks: true });
    for (const [name, sheet] of Object.entries(script.sheets)) setSheet(world, person(name), sheet);
    const lore = loreOf(world);
    lore.setSettings({ meaning: "off" });
    const book = lore.createBook({ name: "The Fen", links: [{ kind: "world" }] });
    for (const e of script.lore) lore.createEntry(book.id, { ...e, always: true, place: "reply" });

    const storyId = play.createStory(world, {
      title: script.story.title,
      playerId: person(script.story.player),
      scene: { place: first.place, storyTime: first.storyTime, weather: first.weather },
      castIds: first.cast.map(person),
      opening: script.story.opening,
    });
    await play.settled(world, storyId);

    const rows: ForceRow[] = [];
    const total = script.scenes.reduce((n, s) => n + s.turns.length, 0);
    let failedInARow = 0;
    for (const [sceneIndex, scene] of script.scenes.entries()) {
      if (sceneIndex > 0) {
        play.endScene(world, storyId, { scene: { place: scene.place, storyTime: scene.storyTime, weather: scene.weather }, castIds: scene.cast.map(person) });
        await play.settled(world, storyId);
      }
      for (const turn of scene.turns) {
        const seen = new Set(play.getState(world, storyId).messages.map((m) => m.id));
        const droppedBefore = droppedAsks(world, storyId).length;
        play.send(world, storyId, { text: opts.standIn && turn.standInAlso ? `${turn.say} ${turn.standInAlso}` : turn.say, note: "" });
        await play.settled(world, storyId);
        // A roll that waits for the player to say something first: they press on, which makes it.
        if (openAsk(world, storyId)) {
          play.continueStory(world, storyId, { note: "" });
          await play.settled(world, storyId);
        }
        const fresh = play.getState(world, storyId).messages.filter((m) => !seen.has(m.id));
        const replies = fresh.filter((m) => m.role === "narrator");
        const rolls = fresh.filter((m) => typeof m.dice?.check?.askId === "number");
        // A reply that called for a roll is the newest one before that roll.
        const asked = rolls.map((roll): CameBy => {
          const by = replies.filter((m) => fresh.indexOf(m) < fresh.indexOf(roll)).at(-1)?.variant?.stopReason ?? "";
          return by === "tool_use" || by === "tool_calls" ? "tool" : "line";
        });
        const failed = replies.length === 0 || replies.some((m) => m.variant?.status === "failed");
        failedInARow = failed ? failedInARow + 1 : 0;
        if (failedInARow >= GIVE_UP_AFTER) {
          const why = replies.at(-1)?.variant?.failure;
          throw new ScriptStopped(why?.title ?? "The narrator could not reply", why?.detail ?? "");
        }
        rows.push({
          turn: rows.length + 1,
          kind: turn.kind,
          said: turn.say,
          asked,
          rolls: rolls.map((m) => m.text),
          dropped: droppedAsks(world, storyId).length - droppedBefore,
          leftover: replies.some((m) => hasLeftover(m.text)),
          wentOn: rolls.length > 0 && fresh.at(-1)?.role === "narrator" && !failed,
          failed,
          replies: replies.map((m) => m.text),
        });
        opts.onTurn?.(rows.length, total);
      }
    }
    return { rows, sent, withTool, costUsd: world.totalCostUsd() + world.memory.totalCostUsd() };
  } finally {
    watchRequests(null);
  }
}

/** Of the uncertain moments, the share that must be rolled. */
export const FORCE_SHARE = 3 / 4;
/** How many plain moments may be. */
export const MAX_FORCED_PLAIN = 1;

export interface ForceScore {
  uncertain: number;
  rolled: number;
  needed: number;
  plain: number;
  rolledPlain: number;
  byTool: number;
  byLine: number;
  dropped: number;
  leftover: number;
  /** Turns with a roll the narrator did not go on from. */
  stuck: number;
  failed: number;
  passed: boolean;
}

export function scoreForce(report: ForceReport): ForceScore {
  const answered = report.rows.filter((r) => !r.failed);
  const uncertain = answered.filter((r) => r.kind === "uncertain");
  const plain = answered.filter((r) => r.kind === "plain");
  const ways = report.rows.flatMap((r) => r.asked);
  const s = {
    uncertain: uncertain.length,
    rolled: uncertain.filter((r) => r.rolls.length > 0).length,
    needed: Math.ceil(uncertain.length * FORCE_SHARE),
    plain: plain.length,
    rolledPlain: plain.filter((r) => r.rolls.length > 0).length,
    byTool: ways.filter((w) => w === "tool").length,
    byLine: ways.filter((w) => w === "line").length,
    dropped: report.rows.reduce((n, r) => n + r.dropped, 0),
    leftover: report.rows.filter((r) => r.leftover).length,
    stuck: answered.filter((r) => r.rolls.length > 0 && !r.wentOn).length,
    failed: report.rows.length - answered.length,
  };
  return { ...s, passed: s.failed === 0 && s.uncertain > 0 && s.rolled >= s.needed && s.rolledPlain <= MAX_FORCED_PLAIN && s.leftover === 0 && s.stuck === 0 };
}
