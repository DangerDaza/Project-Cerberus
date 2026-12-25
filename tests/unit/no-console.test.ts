// Opening Cerberus with no console at all: the shortcut, the settings it
// carries, and the window updating itself when the code is newer than what
// was built. The parts that can be tested without a window; the rest is in
// tests/app, and on Windows in tests/app/no-console.ps1.

import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { argsFromSettings, settingsFromArgs } from "../../src/desktop/args.ts";
import { ACTIONS, actionOf, needsPackagesPage } from "../../src/desktop/pages.ts";
import { update, type Stale, type UpdateDeps } from "../../src/desktop/update.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));

interface ShortcutParts {
  file: string;
  target: string;
  args: string;
  folder: string;
  icon: string;
}
interface ShortcutModule {
  SHORTCUT: string;
  quoted(word: string): string;
  shortcutFor(input: { root: string; program: string; settings: string[] }): ShortcutParts;
  makeShortcut(input: { root: string; program: string; settings: string[] }): string;
}
const fromScripts = <T>(name: string): Promise<T> => import(pathToFileURL(join(root, "scripts", name)).href) as Promise<T>;

describe("settings a shortcut carries", () => {
  it("are read from the words after the program's name", () => {
    expect(
      settingsFromArgs(["C:\\app\\electron.exe", "C:\\Cerberus", "--cerberus-port=42100", "--cerberus-outside-port=42101", "--cerberus-data=D:\\My worlds"]),
    ).toEqual({ CERBERUS_PORT: "42100", CERBERUS_OUTSIDE_PORT: "42101", CERBERUS_DATA: "D:\\My worlds" });
  });

  it("leaves everything else on the line alone, and an empty one counts for nothing", () => {
    expect(settingsFromArgs(["electron", ".", "--check", "--updated", "--port=1", "--cerberus-port="])).toEqual({});
  });

  it("come back out as the same words, for whichever are set", () => {
    const args = argsFromSettings({ CERBERUS_PORT: "42100", CERBERUS_DATA: "/home/me/worlds", CERBERUS_OUTSIDE_PORT: undefined, PATH: "/bin" });
    expect(args).toEqual(["--cerberus-port=42100", "--cerberus-data=/home/me/worlds"]);
    expect(settingsFromArgs(args)).toEqual({ CERBERUS_PORT: "42100", CERBERUS_DATA: "/home/me/worlds" });
    expect(argsFromSettings({})).toEqual([]);
  });
});

describe("the shortcut", () => {
  it("points straight at the window's program, with this copy and its settings after it", async () => {
    const { shortcutFor, SHORTCUT } = await fromScripts<ShortcutModule>("shortcut.mjs");
    const made = shortcutFor({
      root: join("C:", "Users", "someone", "My Cerberus"),
      program: join("C:", "Users", "someone", "My Cerberus", "node_modules", "electron", "dist", "electron.exe"),
      settings: ["--cerberus-port=42100", "--cerberus-data=D:\\My worlds"],
    });
    expect(made.file.endsWith(SHORTCUT)).toBe(true);
    expect(made.target.endsWith("electron.exe")).toBe(true);
    // Words with a space in them are quoted whole; the others are left bare.
    expect(made.args).toBe(`"${join("C:", "Users", "someone", "My Cerberus")}" --cerberus-port=42100 "--cerberus-data=D:\\My worlds"`);
    expect(made.folder).toBe(join("C:", "Users", "someone", "My Cerberus"));
    expect(made.icon.endsWith(join("assets", "icon.ico"))).toBe(true);
  });

  it("never ends a quoted word with a backslash, and refuses a double quote", async () => {
    const { quoted } = await fromScripts<ShortcutModule>("shortcut.mjs");
    expect(quoted("C:\\My folder\\")).toBe('"C:\\My folder"');
    expect(quoted("C:\\plain\\")).toBe("C:\\plain\\");
    expect(() => quoted('say "hello"')).toThrow();
  });

  it("is only made on Windows, and never stops a start when it cannot be made", async () => {
    const { makeShortcut } = await fromScripts<ShortcutModule>("shortcut.mjs");
    if (process.platform !== "win32") {
      expect(makeShortcut({ root, program: "/nowhere/electron", settings: [] })).toBe("");
    }
    expect(makeShortcut({ root, program: "/nowhere/electron", settings: ['--cerberus-data=a "quoted" place'] })).toBe("");
  });
});

describe("what is out of date", () => {
  it("is one answer, asked of the starter's own code", async () => {
    const { stale } = await fromScripts<{ stale(): Stale }>("prepare.mjs");
    const answer = stale();
    expect(typeof answer.packages).toBe("boolean");
    expect(typeof answer.build).toBe("boolean");
  });
});

describe("the window bringing itself up to date", () => {
  function deps(over: Partial<UpdateDeps> = {}): UpdateDeps & { told: string[]; builds: number } {
    const made = {
      told: [] as string[],
      builds: 0,
      fromCode: true,
      justRebuilt: false,
      off: false,
      stale: async (): Promise<Stale> => ({ packages: false, build: false }),
      tell: (what: string) => void made.told.push(what),
      build: async () => {
        made.builds++;
        return 0;
      },
      ...over,
    };
    return made;
  }

  it("does nothing when the build is as new as the code", async () => {
    const d = deps();
    expect(await update(d)).toEqual({ kind: "fresh" });
    expect(d.builds).toBe(0);
    expect(d.told).toEqual([]);
  });

  it("builds out of sight when the code is newer, says so, and asks to start over", async () => {
    const d = deps({ stale: async () => ({ packages: false, build: true }) });
    expect(await update(d)).toEqual({ kind: "rebuilt" });
    expect(d.builds).toBe(1);
    expect(d.told).toEqual(["Getting the new version ready. This takes a few seconds."]);
  });

  it("never fetches packages itself: that replaces the window's own program", async () => {
    const d = deps({ stale: async () => ({ packages: true, build: true }) });
    expect(await update(d)).toEqual({ kind: "packages" });
    expect(d.builds).toBe(0);
  });

  it("says so when the build did not finish", async () => {
    const d = deps({ stale: async () => ({ packages: false, build: true }), build: async () => 1 });
    const result = await update(d);
    expect(result.kind).toBe("failed");
    expect(result.kind === "failed" && result.message).toContain("could not be built");
  });

  it("never goes round twice: the start after a rebuild does not look again", async () => {
    let asked = 0;
    const d = deps({
      justRebuilt: true,
      stale: async () => {
        asked++;
        return { packages: false, build: true };
      },
    });
    expect(await update(d)).toEqual({ kind: "fresh" });
    expect(asked).toBe(0);
    expect(d.builds).toBe(0);
  });

  it("leaves an installed Cerberus alone, and one that was told not to", async () => {
    const staleNow = async (): Promise<Stale> => ({ packages: true, build: true });
    expect(await update(deps({ fromCode: false, stale: staleNow }))).toEqual({ kind: "fresh" });
    expect(await update(deps({ off: true, stale: staleNow }))).toEqual({ kind: "fresh" });
  });

  it("starts what is there when it cannot even look", async () => {
    const d = deps({
      stale: async () => {
        throw new Error("no scripts folder");
      },
    });
    expect(await update(d)).toEqual({ kind: "fresh" });
  });
});

describe("the page that says packages have to be fetched", () => {
  it("offers to fetch where a console can do it, and always offers the version from before", () => {
    const windows = needsPackagesPage({ canFetch: true });
    expect(windows).toContain(`${ACTIONS}fetch`);
    expect(windows).toContain(`${ACTIONS}old`);
    expect(windows).toContain(`${ACTIONS}quit`);
    expect(windows).not.toContain("<script");

    const elsewhere = needsPackagesPage({ canFetch: false });
    expect(elsewhere).not.toContain(`${ACTIONS}fetch`);
    expect(elsewhere).toContain("node scripts/app.mjs");
    expect(elsewhere).toContain(`${ACTIONS}old`);
  });

  it("has its two links understood by the window", () => {
    expect(actionOf(`${ACTIONS}fetch`)).toBe("fetch");
    expect(actionOf(`${ACTIONS}old`)).toBe("old");
    expect(actionOf(`${ACTIONS}toString`)).toBeNull();
  });
});
