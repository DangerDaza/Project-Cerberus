// The worlds folder: one file per world. A world can be backed up by copying
// its file, and restored by dropping the file back into this folder.

import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { WorldInput, WorldSummary } from "../../shared/types.ts";
import { failures } from "../ai/failures.ts";
import { now } from "./sqlite.ts";
import { seedStarterWorld } from "./starter.ts";
import { WorldDb } from "./worlddb.ts";

const WORLD_ID = /^[a-z0-9][a-z0-9-]{0,80}$/;

function slug(name: string): string {
  const s = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return s || "world";
}

export class Worlds {
  private readonly dir: string;
  private readonly open = new Map<string, WorldDb>();

  constructor(dir: string) {
    this.dir = dir;
    mkdirSync(dir, { recursive: true });
  }

  private path(id: string): string {
    return join(this.dir, `${id}.db`);
  }

  ids(): string[] {
    return readdirSync(this.dir)
      .filter((f) => f.endsWith(".db"))
      .map((f) => f.slice(0, -3))
      .filter((id) => WORLD_ID.test(id))
      .sort();
  }

  get(id: string): WorldDb | undefined {
    if (!WORLD_ID.test(id)) return undefined;
    const cached = this.open.get(id);
    if (cached) return cached;
    if (!existsSync(this.path(id))) return undefined;
    const world = new WorldDb(id, this.path(id));
    // A reply that was mid-way when the app last closed can never finish.
    world.failInterruptedVariants(failures.interrupted());
    this.open.set(id, world);
    return world;
  }

  create(input: WorldInput, opts: { starter?: boolean } = {}): WorldDb {
    let id = `${slug(input.name)}-${randomBytes(2).toString("hex")}`;
    while (existsSync(this.path(id))) id = `${slug(input.name)}-${randomBytes(3).toString("hex")}`;
    const world = new WorldDb(id, this.path(id));
    world.db.transaction(() => {
      world.setMeta("id", id);
      world.setMeta("created_at", now());
      world.setWorldInput(input);
      if (opts.starter) seedStarterWorld(world);
    });
    this.open.set(id, world);
    return world;
  }

  summaries(): WorldSummary[] {
    const out: WorldSummary[] = [];
    for (const id of this.ids()) {
      const world = this.get(id);
      if (!world) continue;
      const stories = world.listStories();
      const last = stories
        .map((s) => s.lastPlayedAt ?? s.createdAt)
        .sort()
        .at(-1);
      const meta = world.getWorldInput();
      out.push({
        id,
        name: meta.name || id,
        premise: meta.premise,
        storyCount: stories.length,
        peopleCount: world.listPeople().length,
        lastPlayedAt: last ?? null,
      });
    }
    return out;
  }

  closeAll(): void {
    for (const w of this.open.values()) w.close();
    this.open.clear();
  }
}
