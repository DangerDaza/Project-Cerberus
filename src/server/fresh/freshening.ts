// Fresh material at work in a story: the two switches, where worn phrases and
// stocks are kept, and having a stock written. What a worn phrase is lives in
// worn.ts; what a stock is, and how one is dealt, lives in stock.ts.
//
// Both switches are off until switched on in Settings. With both off nothing
// in here runs, nothing is asked of any AI, and a prompt is what it always was.
//
// What is kept, is kept in the world's own file, as lines of meta, so a
// backup carries it and a world from before this opens as it always did:
//
//   fresh.worn.<story>      the phrases worn in that story, oldest first
//   fresh.stock.<person>    that person's ways, and which waits longest
//   fresh.dealt.<story>     what was dealt for the reply being written
//
// A stock is written in the background after a reply, one person at a time,
// and never holds a reply up. A request that fails leaves the person without
// one, and it is tried again after a later reply, a few times and no more.

import { logAs } from "../promptlog.ts";
import type { MessageRow } from "../db/worlddb.ts";
import type { Person } from "../../shared/types.ts";
import { makeConnector, resolveModel } from "../ai/connect.ts";
import { aiOptions } from "../ai/inforce.ts";
import { estimateCostUsd } from "../ai/pricing.ts";
import type { AppDb } from "../db/appdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { afterReply, buildStockPrompt, deal, emptyStock, freshPart, MAX_WAY, MOMENTS, readStock, readStockAnswer, type Dealt, type MomentId, type Stock } from "./stock.ts";
import { trimWorn, wornPhrases } from "./worn.ts";

export interface FreshSwitches {
  /** Worn phrases are cut from the copy of the story the narrator reads back. */
  trim: boolean;
  /** Each person's own ways are dealt out before a reply. */
  stock: boolean;
}

export const getFresh = (app: AppDb): FreshSwitches => {
  const kept = app.getSetting<Partial<FreshSwitches>>("fresh", {});
  return { trim: kept.trim === true, stock: kept.stock === true };
};

export function setFresh(app: AppDb, input: Partial<FreshSwitches>): FreshSwitches {
  const now = { ...getFresh(app), ...(typeof input.trim === "boolean" ? { trim: input.trim } : {}), ...(typeof input.stock === "boolean" ? { stock: input.stock } : {}) };
  app.setSetting("fresh", now);
  return now;
}

/** How many times a person's stock is asked for before the app stops trying. */
const TRIES = 3;

const list = (raw: string): string[] => {
  try {
    const v = JSON.parse(raw || "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};

/** The phrases worn in a story so far. */
export function wornOf(world: WorldDb, storyId: number): string[] {
  return list(world.getMeta(`fresh.worn.${storyId}`));
}

/**
 * The story as the narrator reads it back, with worn phrases cut from the
 * narrator's own replies. Works out what is worn from the replies given, adds
 * it to what was worn before, and keeps the list. The rows given are not
 * changed, and neither is the story.
 */
export function trimmedHistory(world: WorldDb, storyId: number, history: readonly MessageRow[], people: readonly Person[]): MessageRow[] {
  const replies = history.filter((m) => m.role === "narrator" && m.text.trim()).map((m) => m.text);
  const before = wornOf(world, storyId);
  const worn = wornPhrases(replies, {
    names: people.map((p) => p.name),
    theirs: people.flatMap((p) => [p.voice, p.sampleLines]),
    already: before,
  });
  if (worn.length !== before.length) world.setMeta(`fresh.worn.${storyId}`, JSON.stringify(worn));
  if (worn.length === 0) return [...history];
  return history.map((m) => {
    if (m.role !== "narrator" || !m.text.trim()) return m;
    const text = trimWorn(m.text, worn);
    return text === m.text ? m : { ...m, text };
  });
}

/** A person's stock, or null while they have none. */
export function stockOf(world: WorldDb, personId: number): Stock | null {
  return readStock(world.getMeta(`fresh.stock.${personId}`));
}

export function setStock(world: WorldDb, personId: number, stock: Stock | null): void {
  world.setMeta(`fresh.stock.${personId}`, stock ? JSON.stringify(stock) : "");
}

/**
 * What the narrator is handed for one reply: one way for each kind of moment,
 * for each person here who has a stock. What was dealt is written down, so the
 * reply can be looked at afterwards. Never for the player's own character.
 */
export function dealFor(world: WorldDb, storyId: number, present: readonly Person[], opts: { remember: boolean }): string {
  const dealt = deal(present.map((p) => ({ id: p.id, name: p.name, stock: stockOf(world, p.id) })));
  if (opts.remember) world.setMeta(`fresh.dealt.${storyId}`, JSON.stringify(dealt));
  return freshPart(dealt);
}

/** After a reply: what was dealt and used goes to the back of each person's stock. */
export function settle(world: WorldDb, storyId: number, reply: string): void {
  let dealt: Dealt[] = [];
  try {
    dealt = JSON.parse(world.getMeta(`fresh.dealt.${storyId}`) || "[]") as Dealt[];
  } catch {
    dealt = [];
  }
  if (!Array.isArray(dealt) || dealt.length === 0) return;
  for (const d of dealt) {
    const stock = stockOf(world, d.personId);
    if (stock) setStock(world, d.personId, afterReply(stock, d.ways, reply));
  }
  world.setMeta(`fresh.dealt.${storyId}`, "");
}

/** Asks an AI for one person's stock. Null when nothing is set up, the AI declined, or the answer could not be read. */
export async function writeStock(app: AppDb, world: WorldDb, person: Person, signal?: AbortSignal): Promise<Stock | null> {
  const notes = app.getNoteTaker();
  const narrator = app.getNarrator();
  const connectionId = notes.connectionId ?? narrator.connectionId;
  const row = connectionId === null ? undefined : app.getConnection(connectionId);
  if (!row) return null;
  const model = resolveModel(row, notes.model.trim() || (connectionId === narrator.connectionId ? narrator.model : ""));
  const result = await makeConnector(row).stream(
    { prompt: buildStockPrompt(person), model, effort: notes.effort, maxTokens: 2500, signal: signal ?? new AbortController().signal, options: aiOptions("noteTaker"), ...logAs(world, null, "stock") },
    () => {},
  );
  const costUsd = estimateCostUsd(result.model || model, result.usage);
  if (costUsd) app.addCost(costUsd);
  if (result.problem === "refusal") return null;
  return readStockAnswer(result.text);
}

const busy = new Set<string>();

/**
 * Has a stock written for everyone given who has none yet, one after the
 * other, in the background. Resolves when it is done, and never throws: a
 * person it could not be written for is tried again after a later reply.
 */
export async function fillStocks(app: AppDb, world: WorldDb, people: readonly Person[]): Promise<void> {
  for (const p of people) {
    const key = `${world.id}:${p.id}`;
    if (busy.has(key) || stockOf(world, p.id)) continue;
    const tries = Number(world.getMeta(`fresh.tries.${p.id}`) || "0");
    if (tries >= TRIES) continue;
    busy.add(key);
    try {
      world.setMeta(`fresh.tries.${p.id}`, String(tries + 1));
      const stock = await writeStock(app, world, p);
      if (stock) {
        setStock(world, p.id, stock);
        world.setMeta(`fresh.tries.${p.id}`, "");
      }
    } catch (err) {
      console.error(`${p.name}'s own ways could not be written:`, err instanceof Error ? err.message : err);
    } finally {
      busy.delete(key);
    }
  }
}

/** A person's ways as a screen shows them: each kind of moment with its lines, in the order they will be dealt. */
export interface WaysView {
  /** Whether each person's own ways are switched on at all. */
  on: boolean;
  moments: { id: MomentId; says: string; lines: string[] }[];
}

export function waysView(app: AppDb, world: WorldDb, personId: number): WaysView {
  const stock = stockOf(world, personId);
  return {
    on: getFresh(app).stock,
    moments: MOMENTS.map((m) => ({ id: m.id, says: m.says, lines: stock ? [...stock[m.id]].sort((a, b) => a.back - b.back).map((w) => w.text) : [] })),
  };
}

/** Ways typed by hand: a list of lines for each kind of moment. A line that was there before keeps its place in the dealing. Nothing left means no stock. */
export function setWays(world: WorldDb, personId: number, raw: unknown): void {
  const from = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const before = stockOf(world, personId);
  const next = emptyStock();
  let any = false;
  for (const m of MOMENTS) {
    const lines = Array.isArray(from[m.id]) ? (from[m.id] as unknown[]) : [];
    for (const v of lines) {
      if (typeof v !== "string" || next[m.id].length >= MAX_WAYS_EACH) continue;
      const text = v.replace(/\s+/g, " ").trim().slice(0, MAX_WAY);
      if (!text || next[m.id].some((w) => w.text === text)) continue;
      const had = before?.[m.id].find((w) => w.text === text);
      next[m.id].push(had ? { ...had } : { text, back: 0, offered: 0 });
      any = true;
    }
  }
  setStock(world, personId, any ? next : null);
  // Someone whose ways were cleared by hand is asked for again.
  if (!any) world.setMeta(`fresh.tries.${personId}`, "");
}

/** The most ways one kind of moment can hold when typed by hand. */
const MAX_WAYS_EACH = 12;
