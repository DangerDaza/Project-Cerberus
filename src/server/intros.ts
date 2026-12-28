// The story intros a world keeps, and the mark of a story that opened with one.
//
// They are one list in the world's own settings, so that they travel with its
// file and its backups, and nothing has to be made in the database for them.

import type { Context, Hono } from "hono";
import { INTRO_LIMITS, introWords, type Intro, type IntroInput } from "../shared/stintro.ts";
import { parseJson, type WorldDb } from "./db/worlddb.ts";
import { UserError } from "./errors.ts";

const KEY = "intros";
const NEXT = "intros_next";
const openedKey = (storyId: number): string => `intro:${storyId}`;

const isIntro = (v: unknown): v is Intro => {
  if (!v || typeof v !== "object") return false;
  const i = v as Partial<Intro>;
  return typeof i.id === "number" && typeof i.set === "number" && typeof i.title === "string" && typeof i.text === "string" && typeof i.from === "string";
};

export function listIntros(world: WorldDb): Intro[] {
  const saved = parseJson<unknown>(world.getMeta(KEY) || null);
  return Array.isArray(saved) ? saved.filter(isIntro) : [];
}

function keep(world: WorldDb, intros: readonly Intro[]): void {
  world.setMeta(KEY, JSON.stringify(intros));
}

/** One intro out of a request, or a refusal in plain words. */
function introFrom(raw: unknown): IntroInput {
  const b = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const words = (key: string): string => (typeof b[key] === "string" ? (b[key] as string).trim() : "");
  const text = words("text");
  if (!text) throw new UserError("An intro needs some words.");
  if (text.length > INTRO_LIMITS.text) throw new UserError(`An intro can be up to ${INTRO_LIMITS.text.toLocaleString("en-GB")} characters long.`);
  return { title: words("title").slice(0, INTRO_LIMITS.title) || "An intro", text, from: words("from").slice(0, INTRO_LIMITS.name) };
}

/** Adds intros that belong together. One whose words are already in the list is not added twice. */
export function addIntros(world: WorldDb, raw: unknown): { added: Intro[]; had: Intro[] } {
  if (!Array.isArray(raw) || raw.length === 0) throw new UserError("There was no intro to add.");
  const given = raw.map(introFrom);
  return world.db.transaction(() => {
    const list = listIntros(world);
    let next = Math.max(Number(world.getMeta(NEXT)) || 1, ...list.map((i) => Math.max(i.id, i.set) + 1));
    const had: Intro[] = [];
    const added: Intro[] = [];
    // One brought in before from the same card keeps the newcomers with it.
    const before = given.map((g) => list.find((i) => i.text === g.text && i.from === g.from));
    const set = before.find((i) => i !== undefined)?.set ?? next++;
    given.forEach((g, n) => {
      const old = before[n];
      if (old) had.push(old);
      else added.push({ ...g, id: next++, set });
    });
    if (list.length + added.length > INTRO_LIMITS.perWorld) throw new UserError(`A world keeps up to ${INTRO_LIMITS.perWorld} intros.`);
    keep(world, [...list, ...added]);
    world.setMeta(NEXT, String(next));
    return { added, had };
  });
}

function requireIntro(world: WorldDb, id: number): Intro {
  const intro = listIntros(world).find((i) => i.id === id);
  if (!intro) throw new UserError("That intro is not in this world any more.", 404);
  return intro;
}

export function changeIntro(world: WorldDb, id: number, raw: unknown): void {
  const was = requireIntro(world, id);
  const next = { ...was, ...introFrom({ ...(raw as object), from: was.from }) };
  keep(world, listIntros(world).map((i) => (i.id === id ? next : i)));
}

/** Takes an intro off the list. A story that opened with it keeps its own copy. */
export function removeIntro(world: WorldDb, id: number): void {
  requireIntro(world, id);
  keep(world, listIntros(world).filter((i) => i.id !== id));
}

/** What a story opens with: the picked intro first, then the others it came with, each with the names filled in. */
export function openingsOf(world: WorldDb, introId: number, playerName: string): string[] {
  const picked = requireIntro(world, introId);
  const people = world.listPeople().map((p) => p.name);
  const all = [picked, ...listIntros(world).filter((i) => i.set === picked.set && i.id !== picked.id)];
  const words = all.map((i) => introWords(i, { playerName, people }));
  if (!words[0]) throw new UserError("Nothing is left of that intro once its marks are taken out. Change it, or pick another.");
  return [...new Set(words.filter(Boolean))];
}

/** Marks a story as one that opened with an intro, word for word. */
export function markOpened(world: WorldDb, storyId: number): void {
  world.setMeta(openedKey(storyId), "1");
}

/** Whether a story's opening stands in the story itself, so that it needs telling to nobody a second time. */
export function openedWithIntro(world: WorldDb, storyId: number): boolean {
  return world.getMeta(openedKey(storyId)) === "1";
}

export function introRoutes(hono: Hono, deps: { world: (c: Context) => WorldDb; id: (c: Context, name: string) => number; fullWorld: (w: WorldDb) => unknown }): void {
  const at = "/api/worlds/:world/intros";
  const body = async (c: Context): Promise<Record<string, unknown>> => {
    const b: unknown = await c.req.json().catch(() => null);
    if (b && typeof b === "object" && !Array.isArray(b)) return b as Record<string, unknown>;
    throw new UserError("The request was not understood.");
  };

  hono.post(at, async (c) => {
    const w = deps.world(c);
    const { added, had } = addIntros(w, (await body(c)).intros);
    return c.json({ added, had, world: deps.fullWorld(w) });
  });

  hono.put(`${at}/:id`, async (c) => {
    const w = deps.world(c);
    changeIntro(w, deps.id(c, "id"), await body(c));
    return c.json(deps.fullWorld(w));
  });

  hono.delete(`${at}/:id`, (c) => {
    const w = deps.world(c);
    removeIntro(w, deps.id(c, "id"));
    return c.json(deps.fullWorld(w));
  });
}
