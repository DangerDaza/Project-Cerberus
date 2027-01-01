// Starting material: the switch, the one request, and keeping what was
// picked. What is asked and how the answer is read is in seeds.ts.
//
// Off until switched on in Settings. An AI is asked only when the player
// presses the button, once per press. Nothing is written to the world by a
// suggestion: only `keepSeeds` writes, and only what it is handed.

import { logAs } from "../promptlog.ts";
import { isStoryDate } from "../../shared/time.ts";
import { SEED_LIMITS, type SeedAnswer, type SeedKeep, type SeedKept } from "../../shared/seeds.ts";
import { makeConnector, resolveModel } from "../ai/connect.ts";
import { aiOptions } from "../ai/inforce.ts";
import { estimateCostUsd } from "../ai/pricing.ts";
import type { AppDb } from "../db/appdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { addBlade, addCard } from "../rules/heads.ts";
import { addPlot } from "../rules/plots.ts";
import { buildSeedPrompt, dealLetters, readSeeds, type Dice } from "./seeds.ts";

export const getSeeds = (app: AppDb): boolean => app.getSetting<boolean>("seeds.on", true) === true;
export const setSeeds = (app: AppDb, on: boolean): void => app.setSetting("seeds.on", on);

const realDice: Dice = (n) => Math.floor(Math.random() * n);
const messageOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** One request to the note-taker's AI for material to start from. Writes nothing to the world. */
export async function suggestSeeds(app: AppDb, world: WorldDb, raw: { line: unknown; starts: unknown }, opts: { signal?: AbortSignal; dice?: Dice } = {}): Promise<SeedAnswer> {
  if (!getSeeds(app)) throw new UserError("Starting material is switched off. Switch it on in Settings.", 409);
  const line = typeof raw.line === "string" ? raw.line.trim().slice(0, SEED_LIMITS.line) : "";
  if (!line) throw new UserError("Say a line or two about this world first.");
  const starts = typeof raw.starts === "string" ? raw.starts.trim() : "";
  if (starts && !isStoryDate(starts)) throw new UserError("Give the world's first day as a date, or leave it empty and no plots are suggested.");

  const notes = app.getNoteTaker();
  const narrator = app.getNarrator();
  const connectionId = notes.connectionId ?? narrator.connectionId;
  const row = connectionId === null ? undefined : app.getConnection(connectionId);
  if (!row) throw new UserError("No AI is set up to suggest anything. Add a connection in Settings.", 409);
  const model = resolveModel(row, notes.model.trim() || (connectionId === narrator.connectionId ? narrator.model : ""));

  const people = world.listPeople().map((p) => p.name);
  const places = world.listPlaces().map((p) => p.name);
  const prompt = buildSeedPrompt({
    worldName: world.getMeta("name"),
    premise: world.getMeta("premise"),
    line,
    people,
    places,
    letters: dealLetters(SEED_LIMITS.people, people, opts.dice ?? realDice),
    starts,
  });
  const result = await makeConnector(row).stream({ prompt, model, effort: notes.effort, maxTokens: 4000, signal: opts.signal ?? new AbortController().signal, options: aiOptions("noteTaker"), ...logAs(world, null, "seeds") }, () => {});
  const costUsd = estimateCostUsd(result.model || model, result.usage);
  if (costUsd) app.addCost(costUsd);
  if (result.problem === "refusal") throw new UserError("The AI declined to suggest material for this world.", 502);
  const suggestions = readSeeds(result.text, { people, places, plots: starts !== "" });
  if (!suggestions) throw new UserError("The AI wrote nothing that could be read. Nothing was added. Try again.", 502);
  return { suggestions, requests: 1 };
}

const text = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
const items = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null) : []);

/**
 * Add what the player picked, and only that. Each piece goes in through the
 * same checks a player's own typing goes through; one that does not pass is
 * left out and said so, and the rest still go in.
 */
export function keepSeeds(app: AppDb, world: WorldDb, raw: Partial<Record<keyof SeedKeep, unknown>>): SeedKept {
  if (!getSeeds(app)) throw new UserError("Starting material is switched off. Switch it on in Settings.", 409);
  const kept: SeedKept = { people: 0, places: 0, knives: 0, cards: 0, plots: 0, leftOut: [], missed: [] };
  const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();
  const leave = (kind: SeedKept["missed"][number]["kind"], at: number, why: string): void => {
    kept.leftOut.push(why);
    kept.missed.push({ kind, at });
  };

  for (const [at, p] of items(raw.people).slice(0, SEED_LIMITS.people).entries()) {
    const name = text(p.name, 80);
    if (!name || /[[\]\n]/.test(name)) leave("people", at, "A person with no name, or with square brackets in it, was left out.");
    else if (world.listPeople().some((x) => same(x.name, name))) leave("people", at, `${name} was left out: this world already has someone of that name.`);
    else {
      world.createPerson({
        name,
        role: "cast",
        summary: text(p.summary, 300),
        look: text(p.look, 4000),
        voice: text(p.voice, 4000),
        sampleLines: "",
        want: text(p.want, 1000),
        refuses: text(p.refuses, 1000),
        notes: "",
        privateNotes: "Suggested by the AI as material to start this world from, and kept by you. Change anything you like.",
      });
      kept.people += 1;
    }
  }

  for (const [at, p] of items(raw.places).slice(0, SEED_LIMITS.places).entries()) {
    const name = text(p.name, 120);
    if (!name) leave("places", at, "A place with no name was left out.");
    else if (world.listPlaces().some((x) => same(x.name, name))) leave("places", at, `${name} was left out: this world already has a place of that name.`);
    else {
      world.createPlace({ name, description: text(p.description, 4000), area: text(p.area, 120) });
      kept.places += 1;
    }
  }

  for (const [at, k] of items(raw.knives).slice(0, SEED_LIMITS.knives).entries()) {
    const on = text(k.on, 80);
    const person = world.listPeople().find((x) => same(x.name, on));
    if (!person) {
      leave("knives", at, `The Knife on ${on || "nobody"} was left out: they are not one of this world's people. Keep them too, or add them first.`);
      continue;
    }
    try {
      addBlade(world, { personId: person.id, text: k.text });
      kept.knives += 1;
    } catch (err) {
      leave("knives", at, `The Knife on ${person.name} was left out: ${messageOf(err)}`);
    }
  }

  for (const [at, c] of items(raw.cards).slice(0, SEED_LIMITS.cards).entries()) {
    try {
      addCard(world, { luck: c.luck, text: c.text });
      kept.cards += 1;
    } catch (err) {
      leave("cards", at, `A chance card was left out: ${messageOf(err)}`);
    }
  }

  const plots = items(raw.plots).slice(0, SEED_LIMITS.plots);
  const starts = text(raw.starts, 40);
  for (const [at, p] of plots.entries()) {
    const title = text(p.title, 120) || "A plot";
    try {
      addPlot(world, {
        title: p.title,
        who: p.who,
        wants: p.wants,
        where: p.where,
        starts,
        steps: items(p.steps).map((s) => ({ what: s.what, who: "", where: "", afterDays: s.afterDays, size: "small", seen: "open", wide: false })),
      });
      kept.plots += 1;
    } catch (err) {
      leave("plots", at, `The plot "${title}" was left out: ${messageOf(err)}`);
    }
  }
  return kept;
}
