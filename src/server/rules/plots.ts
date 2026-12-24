// Plots: what is moving in the world whether or not anyone is in the room.
//
// A plot is written beforehand, like every other piece of material in this
// app: who is behind it, what they want, where, and the steps it takes, each
// a number of days after the one before. Nothing here is made up on the day.
// When a story's clock passes the day a step is due, the step becomes a line
// on the world's dated list (happenings.ts), dated the day it was due, and
// from there the gate decides which stories it reaches and when.
//
// Three rules:
//
//   1. A step has to say what changed, who and where. "Trouble in the north"
//      is refused when the plot is saved, not discovered later.
//   2. A big step does not simply happen. It waits for an answer, and the
//      plot waits with it. "Never" stops the plot at that step.
//   3. A plot is never behind. If its clock was held up, the steps that came
//      due meanwhile happen one after another, each dated the day it was due.

import { addDays, isLater, isStoryDate } from "../../shared/time.ts";
import { PLOT_LIMITS, type Plot, type PlotInput, type PlotState, type PlotStep } from "../../shared/world.ts";
import type { Entry, Ledger } from "../db/rulesdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { flatten } from "../memory/words.ts";
import { addHappening, findPlace, happeningEntries, type HappeningBody } from "./happenings.ts";

const PLOT = "plot";

interface PlotBody extends PlotInput {
  /** How many steps have happened. */
  done: number;
  /** Story time the newest step happened. */
  lastWhen: string;
  stopped?: boolean;
}

function clean(v: unknown, max = PLOT_LIMITS.text): string {
  return typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "";
}

/** What someone typed, checked. Every step must say who, where and what changed, its own or the plot's. */
export function readPlotInput(raw: Record<string, unknown>): PlotInput {
  const input: PlotInput = {
    title: clean(raw.title, 120),
    who: clean(raw.who, 200),
    wants: clean(raw.wants),
    where: clean(raw.where, 200),
    starts: clean(raw.starts, 40),
    steps: [],
  };
  if (!input.title) throw new UserError("Give the plot a name.");
  if (!input.who) throw new UserError("Say who is behind it.");
  if (!input.wants) throw new UserError("Say what they want.");
  if (!isStoryDate(input.starts)) throw new UserError("Give the day it starts as a date, so the app can tell when each step is due.");
  const steps = Array.isArray(raw.steps) ? raw.steps : [];
  if (steps.length === 0) throw new UserError("A plot needs at least one step.");
  if (steps.length > PLOT_LIMITS.steps) throw new UserError(`A plot can have up to ${PLOT_LIMITS.steps} steps.`);
  steps.forEach((item, i) => {
    const o = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const days = typeof o.afterDays === "number" ? o.afterDays : Number(o.afterDays);
    const step: PlotStep = {
      what: clean(o.what),
      who: clean(o.who, 200),
      where: clean(o.where, 200),
      afterDays: Number.isFinite(days) ? Math.round(days) : Number.NaN,
      size: o.size === "big" ? "big" : "small",
      seen: o.seen === "witnessed" ? "witnessed" : "open",
      wide: o.wide === true,
    };
    const n = `Step ${i + 1}`;
    if (!step.what) throw new UserError(`${n} does not say what changes.`);
    if (!step.where && !input.where) throw new UserError(`${n} does not say where it happens, and the plot has no place of its own.`);
    if (!(step.afterDays >= 0 && step.afterDays <= PLOT_LIMITS.afterDays)) throw new UserError(`${n} needs a number of days, from 0 to ${PLOT_LIMITS.afterDays}.`);
    input.steps.push(step);
  });
  return input;
}

function moveOf(all: Ledger, plotId: number, step: number): Entry<HappeningBody> | undefined {
  return happeningEntries(all).find((h) => h.body.plotId === plotId && h.body.step === step);
}

function stateOf(world: WorldDb, p: Entry<PlotBody>): PlotState {
  const b = p.body;
  if (b.stopped) return "stopped";
  const last = b.done > 0 ? moveOf(world.rules.all, p.id, b.done - 1) : undefined;
  if (last && last.body.state === "never") return "stopped";
  if (last && last.body.state !== "true") return "waiting";
  return b.done >= b.steps.length ? "done" : "moving";
}

function toPlot(world: WorldDb, p: Entry<PlotBody>): Plot {
  const b = p.body;
  const state = stateOf(world, p);
  const dates: string[] = [];
  let at = b.starts;
  for (let i = 0; i < b.steps.length; i++) {
    if (i < b.done) {
      at = moveOf(world.rules.all, p.id, i)?.body.when ?? addDays(at, b.steps[i]!.afterDays);
      dates.push(at);
    } else {
      // What comes after a step that is waiting or was refused has no day yet.
      at = state === "moving" && at ? addDays(i === b.done ? b.lastWhen || b.starts : at, b.steps[i]!.afterDays) : "";
      dates.push(at);
    }
  }
  return { id: p.id, title: b.title, who: b.who, wants: b.wants, where: b.where, starts: b.starts, steps: b.steps, done: b.done, state, dates };
}

/** The plots a screen may see. A sealed one is not among them. */
export function listPlots(world: WorldDb): Plot[] {
  return world.rules.open.list<PlotBody>(PLOT).map((p) => toPlot(world, p));
}

export function addPlot(world: WorldDb, raw: Record<string, unknown>, opts: { sealed?: boolean } = {}): number {
  const body: PlotBody = { ...readPlotInput(raw), done: 0, lastWhen: "" };
  return (opts.sealed ? world.rules.all : world.rules.open).add({ kind: PLOT, sealed: opts.sealed === true, body });
}

/** Change a plot. Steps that have happened stay as they happened. */
export function changePlot(world: WorldDb, id: number, raw: Record<string, unknown>): void {
  const p = world.rules.open.get<PlotBody>(id, PLOT);
  if (!p) throw new UserError("That plot is no longer there.", 404);
  const input = readPlotInput(raw);
  if (input.steps.length < p.body.done) throw new UserError(`${p.body.done} of its steps have already happened. They cannot be taken out, only what comes after.`);
  const steps = [...p.body.steps.slice(0, p.body.done), ...input.steps.slice(p.body.done)];
  world.rules.open.setBody(id, { ...p.body, ...input, steps } satisfies PlotBody);
}

export function removePlot(world: WorldDb, id: number): void {
  if (!world.rules.open.get(id, PLOT)) throw new UserError("That plot is no longer there.", 404);
  world.rules.open.remove(id);
}

/**
 * Move every plot up to where a story's clock now stands. With `area`, only
 * the plots whose next step is in that part of the world: that is the ring
 * around the player, which moves as story time passes and not only when a
 * scene ends. Returns how many steps happened.
 */
export function advancePlots(world: WorldDb, clock: string, opts: { area?: string } = {}): number {
  if (!isStoryDate(clock)) return 0;
  const all = world.rules.all;
  const places = world.listPlaces();
  let made = 0;
  for (const p of all.list<PlotBody>(PLOT)) {
    let body = p.body;
    for (let guard = 0; guard <= PLOT_LIMITS.steps; guard++) {
      if (body.stopped || body.done >= body.steps.length) break;
      if (body.done > 0) {
        const last = moveOf(all, p.id, body.done - 1);
        if (last && last.body.state !== "true") {
          if (last.body.state === "never") {
            body = { ...body, stopped: true };
            all.setBody(p.id, body);
          }
          break;
        }
      }
      const step = body.steps[body.done]!;
      const due = addDays(body.lastWhen || body.starts, step.afterDays);
      if (!due || isLater(due, clock)) break;
      const where = step.where || body.where;
      if (opts.area !== undefined) {
        const place = findPlace(places, where);
        if ((place ? flatten(place.area) : "") !== opts.area) break;
      }
      addHappening(world, {
        what: step.what,
        who: step.who || body.who,
        where,
        when: due,
        size: step.size,
        seen: step.seen,
        wide: step.wide,
        cause: `A plot that was already moving, "${body.title}". Behind it: ${body.who}. What they want: ${body.wants}`,
        from: "plot",
        state: step.size === "big" ? "waiting" : "true",
        sealed: p.sealed,
        plotId: p.id,
        step: body.done,
      });
      body = { ...body, done: body.done + 1, lastWhen: due };
      all.setBody(p.id, body);
      made++;
    }
  }
  return made;
}
