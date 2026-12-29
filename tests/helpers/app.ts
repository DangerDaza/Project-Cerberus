// A whole Cerberus, in a throwaway folder, for tests.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ConnectionInput } from "../../src/shared/types.ts";
import { AppDb } from "../../src/server/db/appdb.ts";
import { seedStarter } from "../../src/server/db/starter.ts";
import type { WorldDb } from "../../src/server/db/worlddb.ts";
import { Worlds } from "../../src/server/db/worlds.ts";
import type { MeaningOptions } from "../../src/server/memory/fingerprints.ts";
import { Play } from "../../src/server/play.ts";
import { addHours } from "../../src/shared/time.ts";
import { STREET } from "./street.ts";

export interface TestApp {
  dir: string;
  app: AppDb;
  worlds: Worlds;
  play: Play;
  world: WorldDb;
  /** Add a connection and give it the narrator's job. */
  connect(input: Partial<ConnectionInput> & { model?: string }): number;
  cleanup(): void;
}

/** `meaning` is handed to search by meaning, for the tests that switch it on. */
export function makeTestApp(meaning: MeaningOptions = {}): TestApp {
  process.env.CERBERUS_STANDIN_DELAY_MS = "0";
  // The heads sleep unless a test wakes them: their dice would change stories that are checked word for word.
  process.env.CERBERUS_HEADS = "off";
  const dir = mkdtempSync(join(tmpdir(), "cerberus-test-"));
  const app = new AppDb(join(dir, "app.db"));
  const worlds = new Worlds(join(dir, "worlds"));
  const play = new Play(app, meaning);
  const world = worlds.create(STREET.world, { seed: (w) => seedStarter(w, STREET) });
  return {
    dir,
    app,
    worlds,
    play,
    world,
    connect(input) {
      const row = app.createConnection({
        name: input.name ?? "Stand-in",
        kind: input.kind ?? "standin",
        baseUrl: input.baseUrl ?? "",
        apiKey: input.apiKey ?? "",
        defaultModel: input.defaultModel ?? "",
        refusalFallback: input.refusalFallback ?? false,
      });
      app.setNarrator({ ...app.getNarrator(), connectionId: row.id, model: input.model ?? "" });
      return row.id;
    },
    cleanup() {
      play.stopAll();
      worlds.closeAll();
      app.db.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

/** The test world's people by name, so tests don't depend on row numbers. */
export function personId(world: WorldDb, name: string): number {
  const p = world.listPeople().find((x) => x.name === name);
  if (!p) throw new Error(`No one called ${name} in the test world`);
  return p.id;
}

/** Start the suggested opening story and wait for the opening reply. */
export async function startStory(t: TestApp, castNames: string[] = ["Sarah"]): Promise<number> {
  const storyId = t.play.createStory(t.world, {
    title: "A quiet night",
    playerId: personId(t.world, "Sam Calloway"),
    scene: { place: "The kitchen at home", storyTime: "2026-03-03T19:40", weather: "Rain" },
    castIds: castNames.map((n) => personId(t.world, n)),
    opening: "Sam gets home from a late shift.",
  });
  await t.play.settled(t.world, storyId);
  return storyId;
}

/** The story's clock moved on, by hand: a day, so that nobody has to wait for another Long Rest. */
export function hoursLater(t: TestApp, storyId: number, hours = 24): void {
  const scene = t.world.currentScene(storyId)!;
  const row = t.world.rawScene(scene.id)!;
  const value = addHours(scene.storyTime, hours);
  t.world.track.handFact(storyId, scene.id, "time", { value, rowWas: row.storyTime, locked: false });
  t.world.updateScene(scene.id, { place: row.place, storyTime: value, weather: row.weather });
}
