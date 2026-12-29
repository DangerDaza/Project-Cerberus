// A PC on which the database does not load: Cerberus says so, and leaves
// everything on it as it was.

import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { RUNTIME_PAGE, whyNoEngine } from "../../src/server/db/graph.ts";
import { startCerberus } from "../../src/server/start.ts";

describe("a PC that cannot load the database", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "cerberus-no-engine-"));
    // What a library with a missing part looks like: there, and not to be loaded.
    writeFileSync(join(dir, "broken.node"), "not a library");
    process.env.CERBERUS_GRAPH_ENGINE = join(dir, "broken.node");
  });
  afterEach(() => {
    delete process.env.CERBERUS_GRAPH_ENGINE;
    rmSync(dir, { recursive: true, force: true });
  });

  it("is told so in words, with where to get what Windows may lack", () => {
    expect(whyNoEngine("win32")).toContain(RUNTIME_PAGE);
    expect(whyNoEngine("win32")).toContain("broken.node");
    expect(whyNoEngine("linux")).not.toContain(RUNTIME_PAGE);
  });

  it("does not start Cerberus, and writes nothing beside the worlds", async () => {
    const dataDir = join(dir, "data");
    await expect(startCerberus({ dataDir, port: 0 })).rejects.toMatchObject({ code: "engine" });
    expect(readdirSync(dataDir)).toEqual([]);
  });

  it("is no trouble once it loads", () => {
    delete process.env.CERBERUS_GRAPH_ENGINE;
    expect(whyNoEngine()).toBeNull();
  });
});
