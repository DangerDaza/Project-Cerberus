// The lock on the saved keys: what lies in the file, what was saved before
// there was a lock, and what happens when Windows can't or won't open it.

import { randomBytes } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppDb } from "../../src/server/db/appdb.ts";
import { KeyLock, LOCK_FILE, Refused, wrapperHere, type Wrapper } from "../../src/server/db/keylock.ts";
import { clearOldKeys, oldOpenKeys, withSettingsOf } from "../../src/server/db/settingsgraph.ts";
import { KEPT_FOLDER, keepBeforeNewVersion } from "../../src/server/keptcopy.ts";
import { createVoiceService, listVoiceServices, updateVoiceService } from "../../src/server/voice/store.ts";

const KEY = "not-a-real-key-KEYTAILQ7XW";
const VOICE = "not-a-real-key-VOICETAILB2K";

/** One PC's Windows: it opens only what it wrapped itself. */
function pc(): Wrapper & { asked: number; down: boolean } {
  const pad = randomBytes(32);
  const mark = randomBytes(8);
  const turn = (b: Buffer): Buffer => Buffer.from(b.map((x, i) => x ^ pad[i]!));
  return {
    id: "windows",
    asked: 0,
    down: false,
    wrap(plain) {
      this.asked++;
      if (this.down) throw new Error("not today");
      return Buffer.concat([mark, turn(plain)]);
    },
    unwrap(wrapped) {
      this.asked++;
      if (this.down) throw new Error("not today");
      if (!wrapped.subarray(0, 8).equals(mark)) throw new Refused("no");
      return turn(wrapped.subarray(8));
    },
  };
}

let dir: string;
let here: ReturnType<typeof pc>;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "cerberus-keylock-"));
  here = pc();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

function open<T>(use: (app: AppDb) => T, by: Wrapper | null = here): T {
  const app = new AppDb(dir, by);
  try {
    return use(app);
  } finally {
    app.db.close();
  }
}
const input = (name: string, apiKey = "") => ({ name, kind: "openai" as const, baseUrl: "http://127.0.0.1:9", apiKey, defaultModel: "m", refusalFallback: false });
const voice = (apiKey = "") => ({ name: "Reader", kind: "openai" as const, baseUrl: "http://127.0.0.1:9", apiKey, model: "v" });

/** Every file under a folder that holds one of the keys as it was typed. */
function holding(folder = dir): string[] {
  return readdirSync(folder, { recursive: true })
    .map(String)
    .filter((f) => statSync(join(folder, f)).isFile())
    .filter((f) => {
      const bytes = readFileSync(join(folder, f));
      return bytes.includes(KEY) || bytes.includes(VOICE);
    });
}

const saveBoth = (app: AppDb): void => {
  app.createConnection(input("One", KEY));
  createVoiceService(app, voice(VOICE));
};
const both = (by: Wrapper | null = here): [string | undefined, string | undefined] => open((app) => [app.listConnections()[0]?.api_key, listVoiceServices(app)[0]?.apiKey], by);

function oldFile(): void {
  const db = new DatabaseSync(join(dir, "app.db"));
  db.exec(`
    CREATE TABLE connections (id INTEGER PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, base_url TEXT NOT NULL DEFAULT '', api_key TEXT NOT NULL DEFAULT '',
      default_model TEXT NOT NULL DEFAULT '', refusal_fallback INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL) STRICT;
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
    PRAGMA user_version = 1;
    INSERT INTO connections VALUES (1, 'One', 'openai', 'http://127.0.0.1:9', '${KEY}', 'm', 0, '2026-01-01');
    INSERT INTO connections VALUES (2, 'Two', 'openai', 'http://127.0.0.1:9', '${KEY}', 'm', 0, '2026-01-01');
    INSERT INTO settings VALUES ('voice.services', '${JSON.stringify([{ id: 1, ...voice(VOICE) }])}');`);
  db.close();
}

describe("the lock on the saved keys", () => {
  it("saves no key as it was typed, and reads each back at the next start", () => {
    open(saveBoth);
    expect(holding()).toEqual([]);
    expect(both()).toEqual([KEY, VOICE]);
    expect(open((app) => app.db.savedKeys())).toEqual({ all: 2, open: 0 });
  });

  it("asks Windows nothing while no key is saved", () => {
    open((app) => app.createConnection(input("Local")));
    open((app) => app.listConnections());
    expect(here.asked).toBe(0);
    expect(existsSync(join(dir, LOCK_FILE))).toBe(false);
  });

  it("locks the keys saved before there was a lock, and leaves nothing of them in the file", () => {
    open((app) => {
      saveBoth(app);
      app.setSetting("some.thing", { a: 1 });
    }, null);
    expect(holding()).not.toEqual([]);
    expect(both()).toEqual([KEY, VOICE]);
    expect(holding()).toEqual([]);
    expect(open((app) => app.getSetting("some.thing", null))).toEqual({ a: 1 });
    expect(readdirSync(dir).filter((f) => f.includes(".new"))).toEqual([]);
  });

  it("keeps a key as it was typed where there is no lock to be had, and locks it once there is", () => {
    here.down = true;
    open(saveBoth);
    expect(both()).toEqual([KEY, VOICE]);
    expect(open((app) => [app.db.savedKeys().open, app.db.lock.problem])).toEqual([2, "not today"]);
    here.down = false;
    expect(both()).toEqual([KEY, VOICE]);
    expect(holding()).toEqual([]);
  });

  it("loses nothing on a day the lock can't be opened, whatever is saved meanwhile", () => {
    open(saveBoth);
    here.down = true;
    open((app) => {
      expect(app.listConnections()[0]!.api_key).toBe("");
      expect(app.db.stuckKeys()).toEqual({ connections: [1], voices: [1] });
      app.updateConnection(1, input("One, renamed"));
      updateVoiceService(app, 1, { ...voice(), name: "Reader, renamed" });
    });
    here.down = false;
    expect(both()).toEqual([KEY, VOICE]);
    expect(open((app) => app.listConnections()[0]!.name)).toBe("One, renamed");
  });

  it("asks for the key again on another PC, and then has a lock of its own", () => {
    open(saveBoth);
    const other = pc();
    open((app) => {
      expect(app.db.stuckKeys()).toEqual({ connections: [1], voices: [1] });
      expect(app.db.lock.refused).toBe(true);
      app.updateConnection(1, input("One", KEY));
      expect(app.db.stuckKeys()).toEqual({ connections: [], voices: [1] });
    }, other);
    expect(both(other)).toEqual([KEY, ""]);
    expect(holding()).toEqual([]);
  });

  it("goes along with the settings when the tools borrow them, and into the copy before an update", () => {
    open(saveBoth);
    expect(
      withSettingsOf(dir, (folder) => {
        const app = new AppDb(folder, here);
        const key = app.listConnections()[0]!.api_key;
        app.db.close();
        return key;
      }),
    ).toBe(KEY);
    const kept = keepBeforeNewVersion(dir, "next")!;
    expect(existsSync(join(kept, LOCK_FILE))).toBe(true);
    expect(holding()).toEqual([]);
  });
});

describe("keys in older copies", () => {
  it("takes keys over from an earlier Cerberus locked, and its file is left alone until someone asks", () => {
    oldFile();
    expect(both()).toEqual([KEY, VOICE]);
    expect(holding()).toEqual(["app.db"]);
    expect(oldOpenKeys(dir, KEPT_FOLDER)).toBe(1);
  });

  it("clears them on a press: what is used now stays, and nothing deleted comes back", () => {
    oldFile();
    open((app) => app.deleteConnection(2));
    // A copy from before there was a lock.
    const kept = join(dir, KEPT_FOLDER, "2026-12-01-from-x");
    mkdirSync(kept, { recursive: true });
    const plain = mkdtempSync(join(tmpdir(), "cerberus-keylock-plain-"));
    const before = new AppDb(plain, null);
    saveBoth(before);
    before.db.close();
    cpSync(plain, kept, { recursive: true });
    rmSync(plain, { recursive: true, force: true });
    expect(oldOpenKeys(dir, KEPT_FOLDER)).toBe(2);

    open((app) => {
      expect(clearOldKeys(dir, KEPT_FOLDER)).toBe(0);
      app.db.oldIsAsItWas();
    });
    expect(holding()).toEqual([]);
    expect(oldOpenKeys(dir, KEPT_FOLDER)).toBe(0);
    for (let start = 0; start < 2; start++) {
      expect(both()).toEqual([KEY, VOICE]);
      expect(open((app) => app.listConnections().map((c) => c.name))).toEqual(["One"]);
    }
    const copy = new AppDb(kept, null);
    expect(copy.listConnections().map((c) => [c.name, c.api_key])).toEqual([["One", ""]]);
    copy.db.close();
  });
});

describe.runIf(process.platform === "win32")("Windows itself", () => {
  it("wraps a lock and opens it again, and says no to one that isn't its own", { timeout: 60_000 }, () => {
    const lock = new KeyLock(dir);
    const kept = lock.close(KEY);
    expect(lock.problem).toBe("");
    expect(kept).toMatch(/^locked:1:/);
    expect(new KeyLock(dir).read(kept)).toBe(KEY);
    expect(() => wrapperHere()!.unwrap(randomBytes(200))).toThrow(Refused);
  });
});
