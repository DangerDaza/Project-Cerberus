// What someone meets who has never had Cerberus on their PC: the check that
// says what is missing and how to get it, and the two files they double-click.
// The .bat files are only run on Windows, which is the machine in
// .github/workflows/app-window.yml.

import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { noRuntime } from "../../src/server/memory/embedder.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));

type Weight = "stop" | "ask" | "note" | "fine";
interface Finding {
  weight: Weight;
  title: string;
  lines: string[];
}
interface Facts {
  node: string;
  arch: string;
  setUp: boolean;
  writable: boolean;
  place: { kind: string; by?: string } | null;
  free: number | null;
  places?: { host: string; why: string }[];
  smartAppControl: boolean;
  missingLibraries: string[];
}
interface SetupCheck {
  nodeTrouble(on: { node: string; arch: string }): Finding | null;
  placeOf(folder: string, env: Record<string, string>): { kind: string; by?: string } | null;
  findings(facts: Facts): Finding[];
  written(found: Finding[]): string[];
}
const check = (await import(pathToFileURL(join(root, "scripts", "setup-check.mjs")).href)) as SetupCheck;

const GB = 1024 ** 3;
const well: Facts = {
  node: "24.24.0",
  arch: "x64",
  setUp: false,
  writable: true,
  place: null,
  free: 60 * GB,
  places: [
    { host: "registry.npmjs.org", why: "" },
    { host: "github.com", why: "" },
  ],
  smartAppControl: false,
  missingLibraries: [],
};
const wrong = (facts: Partial<Facts>) => check.findings({ ...well, ...facts }).filter(({ weight }) => weight !== "fine");

describe("the Node.js a PC has", () => {
  it("is new enough from 22.13, and in the 23s from 23.4, where the database inside it begins", () => {
    for (const node of ["22.13.0", "22.24.0", "23.4.0", "24.0.0", "26.15.1"]) expect(check.nodeTrouble({ node, arch: "x64" }), node).toBeNull();
    for (const node of ["12.22.0", "18.20.0", "20.19.0", "22.12.0", "23.0.0", "23.3.0"]) {
      const trouble = check.nodeTrouble({ node, arch: "x64" });
      expect(trouble?.title, node).toBe(`Node.js ${node} is too old for Cerberus.`);
      expect(trouble?.lines.join(" ")).toContain("https://nodejs.org/en/download");
    }
    expect(check.nodeTrouble({ node: "23.3.0", arch: "x64" })?.lines[0]).toContain("23.4");
  });

  it("is refused when it is the 32-bit one, because Cerberus's parts are not made for it", () => {
    expect(check.nodeTrouble({ node: "22.24.0", arch: "ia32" })?.title).toContain("32-bit");
    expect(check.nodeTrouble({ node: "24.24.0", arch: "arm64" })).toBeNull();
  });
});

describe("the folder Cerberus was put in", () => {
  const env = {
    OneDrive: "C:\\Users\\someone\\OneDrive",
    ProgramFiles: "C:\\Program Files",
    "ProgramFiles(x86)": "C:\\Program Files (x86)",
    SystemRoot: "C:\\Windows",
    TEMP: "C:\\Users\\someone\\AppData\\Local\\Temp",
  };
  const place = (folder: string) => check.placeOf(folder, env);

  it("is known when something copies it to the internet, by the folder or by its name", () => {
    expect(place("c:\\users\\Someone\\onedrive\\Desktop\\Cerberus")).toEqual({ kind: "synced", by: "OneDrive" });
    expect(place("D:\\OneDrive - A School\\Cerberus")).toEqual({ kind: "synced", by: "OneDrive" });
    expect(place("C:\\Users\\someone\\Dropbox\\Cerberus")).toEqual({ kind: "synced", by: "Dropbox" });
    expect(place("G:\\My Drive\\Cerberus")).toEqual({ kind: "synced", by: "Google Drive" });
  });

  it("is known when it is Windows' own or a temporary one", () => {
    expect(place("C:\\Program Files\\Cerberus")).toEqual({ kind: "system" });
    expect(place("C:\\Program Files (x86)\\Cerberus")).toEqual({ kind: "system" });
    expect(place("C:\\Windows\\Cerberus")).toEqual({ kind: "system" });
    expect(place("C:\\Users\\someone\\AppData\\Local\\Temp\\Temp1_Cerberus.zip\\Cerberus")).toEqual({ kind: "temporary" });
  });

  it("is left alone anywhere else, a name that only begins the same included", () => {
    for (const folder of ["C:\\Cerberus", "C:\\Users\\someone\\Downloads\\Cerberus", "C:\\Users\\someone\\OneDriveless\\Cerberus", "C:\\Windows.old\\Cerberus", "D:\\Games\\Cerberus"]) {
      expect(place(folder), folder).toBeNull();
    }
    expect(check.placeOf("C:\\Cerberus", {})).toBeNull();
  });
});

describe("what the check says", () => {
  it("is nothing but good news when all is well", () => {
    expect(wrong({})).toEqual([]);
    expect(check.written(check.findings(well))).toEqual([
      "fine     Node.js 24.24.0",
      "fine     The folder it is in",
      "fine     60.0 GB free on this drive",
      "fine     registry.npmjs.org answers",
      "fine     github.com answers",
    ]);
  });

  it("stops for what cannot work", () => {
    expect(wrong({ node: "20.19.0" }).map(({ weight }) => weight)).toEqual(["stop"]);
    // A folder that can't be written to is said once, whatever kind of folder it is.
    const locked = wrong({ writable: false, place: { kind: "system" } });
    expect(locked.map(({ weight }) => weight)).toEqual(["stop"]);
    expect(locked[0]!.title).toContain("not allowed to write");
  });

  it("says once that the internet did not answer, with whichever places were silent", () => {
    const both = wrong({ places: [{ host: "registry.npmjs.org", why: "ENOTFOUND" }, { host: "github.com", why: "ENOTFOUND" }] });
    expect(both).toHaveLength(1);
    expect(both[0]).toMatchObject({ weight: "stop", title: "registry.npmjs.org and github.com did not answer (ENOTFOUND)." });
    const one = check.findings({ ...well, places: [{ host: "registry.npmjs.org", why: "" }, { host: "github.com", why: "TimeoutError" }] });
    expect(one.map(({ title }) => title)).toContain("registry.npmjs.org answers");
    expect(one.map(({ title }) => title)).toContain("github.com did not answer (TimeoutError).");
  });

  it("asks about what would work and be regretted", () => {
    for (const place of [{ kind: "synced", by: "OneDrive" }, { kind: "system" }, { kind: "temporary" }]) {
      expect(wrong({ place }).map(({ weight }) => weight), place.kind).toEqual(["ask"]);
    }
    expect(wrong({ place: { kind: "synced", by: "Dropbox" } })[0]!.title).toContain("Dropbox");
    expect(wrong({ free: 1.99 * GB })[0]).toMatchObject({ weight: "ask", title: "Only 1.9 GB free on this drive." });
    expect(wrong({ free: 2 * GB })).toEqual([]);
    // Nothing more has to be fetched for a copy that is set up, and a drive that would not say is no reason to stop.
    expect(wrong({ free: 0.1 * GB, setUp: true })).toEqual([]);
    expect(wrong({ free: null })).toEqual([]);
  });

  it("only notes what matters for one thing, or only if something goes wrong", () => {
    expect(wrong({ smartAppControl: true }).map(({ weight }) => weight)).toEqual(["note"]);
    const libraries = wrong({ missingLibraries: ["msvcp140.dll"] });
    expect(libraries.map(({ weight }) => weight)).toEqual(["note"]);
    expect(libraries[0]!.lines.join(" ")).toContain("https://aka.ms/vc14/vc_redist.x64.exe");
    expect(wrong({ missingLibraries: ["msvcp140.dll"], arch: "arm64" })[0]!.lines.join(" ")).toContain("vc_redist.arm64.exe");
  });

  it("fits a console window, whatever it has to say", () => {
    const everything = [
      ...check.findings({ ...well, node: "23.1.0", place: { kind: "synced", by: "Google Drive" }, free: 0, places: [{ host: "registry.npmjs.org", why: "SELF_SIGNED_CERT_IN_CHAIN" }, { host: "github.com", why: "TimeoutError" }], smartAppControl: true, missingLibraries: ["msvcp140.dll"], arch: "arm64" }),
      ...check.findings({ ...well, arch: "ia32", place: { kind: "system" } }),
      ...check.findings({ ...well, writable: false }),
      ...check.findings({ ...well, place: { kind: "temporary" } }),
    ];
    for (const line of check.written(everything)) expect(line.length, line).toBeLessThanOrEqual(110);
  });
});

describe("a Node.js that is years too old", () => {
  // A name a Node.js doesn't have stops a file before its first line, with an
  // error nobody can read, and the player is never told that Node is too old.
  it("can still read the starters, which import by name only what Node has long had", () => {
    const known = ["spawn", "spawnSync", "existsSync", "mkdirSync", "readdirSync", "readFileSync", "statSync", "writeFileSync", "release", "tmpdir", "dirname", "join", "resolve", "fileURLToPath", "pathToFileURL"];
    for (const file of ["app.mjs", "start.mjs", "prepare.mjs", "setup-check.mjs", "shortcut.mjs"]) {
      const text = readFileSync(join(root, "scripts", file), "utf8");
      for (const [, names] of text.matchAll(/^import \{([^}]+)\} from "node:/gm)) {
        for (const name of names!.split(",").map((word) => word.trim())) expect(known, `${name} in ${file}`).toContain(name);
      }
    }
  });
});

describe("search by meaning, when its engine will not load", () => {
  it("says the engine is not there only when it is not there", () => {
    const missing = Object.assign(new Error("Cannot find package"), { code: "ERR_MODULE_NOT_FOUND" });
    expect(noRuntime(missing).message).toContain("npm install");
  });

  it("names what Windows lacks, and never sends anyone to fetch the packages again", () => {
    const refused = Object.assign(new Error("The specified module could not be found."), { code: "ERR_DLOPEN_FAILED" });
    const said = noRuntime(refused, { platform: "win32", arch: "x64" }).message;
    expect(said).toContain("https://aka.ms/vc14/vc_redist.x64.exe");
    expect(said).toContain("The specified module could not be found.");
    expect(said).not.toContain("npm install");
    expect(noRuntime(refused, { platform: "linux", arch: "x64" }).message).not.toContain("aka.ms");
  });
});

// ---- the files a player double-clicks --------------------------------------------------

const starters = [
  { file: "Cerberus.bat", script: "app.mjs" },
  { file: "start.bat", script: "start.mjs" },
];

describe.runIf(process.platform === "win32")("double-clicked on Windows", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "cerberus starter "));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  /** Opens the file the way Explorer does, on a PC whose console knows only Windows' own programs. */
  function open(file: string, programs: string) {
    const system = join(process.env.SystemRoot!, "System32");
    const { stdout, status } = spawnSync(join(system, "cmd.exe"), ["/d", "/c", join(dir, "copy", file), "--hello"], {
      encoding: "utf8",
      // Nobody is there to press a key, so "Press any key" goes on by itself.
      stdio: ["ignore", "pipe", "pipe"],
      env: { SystemRoot: process.env.SystemRoot, ComSpec: process.env.ComSpec, PATHEXT: process.env.PATHEXT, TEMP: process.env.TEMP, PATH: system, ProgramFiles: programs },
      windowsVerbatimArguments: false,
    });
    return { said: stdout, status };
  }

  for (const { file, script } of starters) {
    /** A copy with a stand-in for what the file starts, or with nothing beside the file at all. */
    const copy = (whole: boolean) => {
      mkdirSync(join(dir, "copy", "scripts"), { recursive: true });
      copyFileSync(join(root, file), join(dir, "copy", file));
      if (whole) writeFileSync(join(dir, "copy", "scripts", script), 'console.log("STARTED", ...process.argv.slice(2));');
    };

    it(`${file} says to extract the ZIP first when it is on its own`, () => {
      copy(false);
      const { said, status } = open(file, join(dir, "none"));
      expect(said).toContain('choose "Extract All"');
      expect(said).not.toContain("needs Node.js");
      expect(status).toBe(1);
    });

    it(`${file} says where to get Node.js when there is none`, () => {
      copy(true);
      const { said, status } = open(file, join(dir, "none"));
      expect(said).toContain("Cerberus needs Node.js");
      expect(said).toContain('"Windows Installer (.msi)"');
      expect(said).not.toContain("STARTED");
      expect(status).toBe(1);
    });

    it(`${file} finds a Node.js that was installed a moment ago`, () => {
      copy(true);
      mkdirSync(join(dir, "programs", "nodejs"), { recursive: true });
      copyFileSync(process.execPath, join(dir, "programs", "nodejs", "node.exe"));
      const { said, status } = open(file, join(dir, "programs"));
      expect(said).toContain("STARTED --hello");
      expect(status).toBe(0);
    });
  }
});
