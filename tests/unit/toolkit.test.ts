// What the test tools share: borrowing the settings of the copy of Cerberus that is in use.

import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AppDb } from "../../src/server/db/appdb.ts";
import { borrowSettings } from "../../src/server/tools/toolkit.ts";

describe("borrowing the settings of the copy in use", () => {
  it("copies its connections and its choice of AI for each job, and leaves it as it was", () => {
    const mainFile = join(mkdtempSync(join(tmpdir(), "cerberus-toolkit-main-")), "app.db");
    const main = new AppDb(mainFile);
    main.createConnection({ name: "Spare", kind: "standin", baseUrl: "", apiKey: "", defaultModel: "", refusalFallback: false });
    const used = main.createConnection({ name: "The one in use", kind: "standin", baseUrl: "", apiKey: "", defaultModel: "a-model", refusalFallback: false });
    main.setNarrator({ ...main.getNarrator(), connectionId: used.id });
    main.setNoteTaker({ ...main.getNoteTaker(), connectionId: used.id });
    main.db.close();

    const mine = new AppDb(join(mkdtempSync(join(tmpdir(), "cerberus-toolkit-own-")), "app.db"));
    // Something left from an earlier run goes: the copy in use is the only source.
    mine.createConnection({ name: "Left over", kind: "standin", baseUrl: "", apiKey: "", defaultModel: "", refusalFallback: false });
    expect(mine.getNarrator().connectionId).toBeNull();
    borrowSettings(mine, mainFile);

    expect(mine.listConnections().map((c) => c.name).sort()).toEqual(["Spare", "The one in use"]);
    const narrator = mine.getNarrator().connectionId;
    expect(narrator).not.toBeNull();
    expect(mine.getConnection(narrator!)).toMatchObject({ name: "The one in use", default_model: "a-model" });
    expect(mine.getConnection(mine.getNoteTaker().connectionId!)?.name).toBe("The one in use");
    mine.db.close();

    const after = new AppDb(mainFile);
    expect(after.listConnections().map((c) => c.name).sort()).toEqual(["Spare", "The one in use"]);
    after.db.close();
  });
});
