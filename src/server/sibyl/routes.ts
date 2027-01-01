// The addresses Sibyl's page talks to. What they do is in sibyl.ts.

import type { Context, Hono } from "hono";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import type { Sibyl } from "./sibyl.ts";

type Body = Record<string, unknown>;

async function body(c: Context): Promise<Body> {
  try {
    const b: unknown = await c.req.json();
    if (b && typeof b === "object" && !Array.isArray(b)) return b as Body;
  } catch {
    // fall through
  }
  throw new UserError("The request was not understood.");
}

const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 200) : []);

export function sibylRoutes(hono: Hono, deps: { world: (c: Context) => WorldDb; sibyl: Sibyl }): void {
  const { world, sibyl } = deps;
  const at = "/api/worlds/:world/sibyl";

  hono.get(at, (c) => c.json(sibyl.view(world(c))));

  hono.post(`${at}/ask`, async (c) => {
    const w = world(c);
    sibyl.ask(w, (await body(c)).text);
    return c.json(sibyl.view(w));
  });
  hono.post(`${at}/again`, (c) => {
    const w = world(c);
    sibyl.again(w);
    return c.json(sibyl.view(w));
  });
  hono.post(`${at}/stop`, async (c) => {
    const w = world(c);
    sibyl.stop(w);
    await sibyl.settled(w);
    return c.json(sibyl.view(w));
  });
  hono.post(`${at}/clear`, (c) => {
    const w = world(c);
    sibyl.clear(w);
    return c.json(sibyl.view(w));
  });

  hono.patch(`${at}/cards/:card`, async (c) => {
    const w = world(c);
    sibyl.edit(w, c.req.param("card") ?? "", await body(c));
    return c.json(sibyl.view(w));
  });
  hono.post(`${at}/pass`, async (c) => {
    const w = world(c);
    const b = await body(c);
    sibyl.pass(w, ids(b.cards), b.back === true);
    return c.json(sibyl.view(w));
  });
  hono.post(`${at}/keep`, async (c) => {
    const w = world(c);
    const b = await body(c);
    const cards = (Array.isArray(b.cards) ? b.cards : [])
      .filter((x): x is { id: string; stamp?: unknown } => typeof x === "object" && x !== null && typeof (x as { id?: unknown }).id === "string")
      .slice(0, 200)
      .map((x) => ({ id: x.id, ...(typeof x.stamp === "string" ? { stamp: x.stamp } : {}) }));
    sibyl.keep(w, cards);
    return c.json(sibyl.view(w));
  });
  hono.post(`${at}/undo`, async (c) => {
    const w = world(c);
    const b = await body(c);
    return c.json(sibyl.undo(w, typeof b.lot === "number" ? b.lot : 0, b.changed === "back" || b.changed === "leave" ? b.changed : "ask"));
  });
}
