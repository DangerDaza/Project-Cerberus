// This PC's own settings and connections: kept in the graph, taken over from an
// earlier Cerberus's file, and that file never touched.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppDb } from "../../src/server/db/appdb.ts";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "cerberus-settings-test-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Changes the earlier Cerberus's own file, as it would itself. */
function inOld(change: string): void {
  const isNew = !existsSync(join(dir, "app.db"));
  const db = new DatabaseSync(join(dir, "app.db"));
  if (isNew) {
    db.exec(`
      CREATE TABLE connections (id INTEGER PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, base_url TEXT NOT NULL DEFAULT '', api_key TEXT NOT NULL DEFAULT '',
        default_model TEXT NOT NULL DEFAULT '', refusal_fallback INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL) STRICT;
      CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
      PRAGMA user_version = 1;`);
  }
  db.exec(change);
  db.close();
}
const connect = (id: number, name: string, key = ""): string => `INSERT INTO connections VALUES (${id}, '${name}', 'openai', 'http://127.0.0.1:9', '${key}', 'm', 1, '2026-01-01');`;
const setting = (key: string, value: unknown): string => `INSERT OR REPLACE INTO settings VALUES ('${key}', '${JSON.stringify(value)}');`;
const oldFile = (): string => createHash("sha256").update(readFileSync(join(dir, "app.db"))).digest("hex");

function open<T>(use: (app: AppDb) => T): T {
  const app = new AppDb(dir);
  try {
    return use(app);
  } finally {
    app.db.close();
  }
}
const names = (): string[] => open((app) => app.listConnections().map((c) => c.name));

const input = (name: string, apiKey = "") => ({ name, kind: "openai" as const, baseUrl: "", apiKey, defaultModel: "", refusalFallback: false });

describe("settings in the graph", () => {
  it("keeps connections and settings between starts", () => {
    const id = open((app) => {
      const made = app.createConnection(input("One", " a-key "));
      app.setSetting("some.thing", { a: ["b'\\\n"] });
      app.updateConnection(made.id, input("One, renamed"));
      return made.id;
    });
    open((app) => {
      expect(app.getConnection(id)).toMatchObject({ name: "One, renamed", api_key: "a-key", refusal_fallback: 0 });
      expect(app.getSetting("some.thing", null)).toEqual({ a: ["b'\\\n"] });
      app.deleteConnection(id);
    });
    expect(names()).toEqual([]);
    expect(existsSync(join(dir, "app.db"))).toBe(false);
  });

  it("takes over everything an earlier Cerberus had, and leaves its file as it was", () => {
    inOld(connect(1, "First", "secret-1") + connect(4, "Second") + setting("job.narrator", { connectionId: 4, model: "x" }) + setting("look.chosen", "ink"));
    const before = oldFile();
    open((app) => {
      expect(app.listConnections()).toEqual([
        { id: 1, name: "First", kind: "openai", base_url: "http://127.0.0.1:9", api_key: "secret-1", default_model: "m", refusal_fallback: 1 },
        { id: 4, name: "Second", kind: "openai", base_url: "http://127.0.0.1:9", api_key: "", default_model: "m", refusal_fallback: 1 },
      ]);
      expect(app.getNarrator()).toMatchObject({ connectionId: 4, model: "x" });
      app.setSetting("look.chosen", "paper");
      app.deleteConnection(1);
      app.createConnection(input("Made here"));
    });
    expect(oldFile()).toBe(before);
    expect(readdirSync(dir).filter((f) => f.startsWith("app.db"))).toEqual(["app.db"]);
    // What was chosen or taken away here stays so at the next start.
    expect(names()).toEqual(["Second", "Made here"]);
    expect(open((app) => app.getSetting("look.chosen", ""))).toBe("paper");
  });

  it("takes what was changed there since, unless it was changed here too", () => {
    inOld(connect(1, "First", "k") + setting("remote.password", "old") + setting("look.chosen", "ink"));
    open((app) => {
      app.setSetting("look.chosen", "paper");
      app.createConnection(input("Made here"));
    });
    inOld(connect(2, "Added there") + "UPDATE connections SET api_key = 'k2' WHERE id = 1;" + setting("remote.password", "new") + setting("look.chosen", "amber") + setting("only.there", 1));
    open((app) => {
      expect(app.listConnections().map((c) => [c.name, c.api_key])).toEqual([["First", "k2"], ["Added there", ""], ["Made here", ""]]);
      expect(app.getSetting("remote.password", "")).toBe("new");
      expect(app.getSetting("look.chosen", "")).toBe("paper");
      expect(app.getSetting("only.there", 0)).toBe(1);
    });
  });

  it("does not keep the key of a connection that was deleted here", () => {
    inOld(connect(1, "First", "secret-key-to-forget"));
    open((app) => {
      app.deleteConnection(1);
      expect(JSON.stringify(app.db)).not.toContain("secret-key-to-forget");
    });
    expect(names()).toEqual([]);
  });

  it("starts with what is here when the earlier file cannot be read, and refuses when there is nothing here yet", () => {
    mkdirSync(join(dir, "app.db"));
    expect(() => new AppDb(dir)).toThrow();
    expect(existsSync(join(dir, "settings.graph"))).toBe(false);
    rmSync(join(dir, "app.db"), { recursive: true });
    open((app) => app.createConnection(input("Here")));
    writeFileSync(join(dir, "app.db"), "not a database at all".repeat(100));
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(names()).toEqual(["Here"]);
    expect(said).toHaveBeenCalledOnce();
    said.mockRestore();
  });
});
