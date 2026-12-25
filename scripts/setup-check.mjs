// Is this PC ready for Cerberus? Says in plain words what is missing and how
// to get it. Run it yourself with: node scripts/setup-check.mjs
//
// The starters ask it before a copy is set up for the first time, and say
// nothing when all is well. When fetching goes wrong, it prints the whole
// list, so there is one thing to read, or to send to whoever is helping.
//
// It only looks. The one file it writes is a test of whether the folder can
// be written to, and that is removed again. It changes no setting, installs
// nothing, and asks the internet only for the two places Cerberus's own parts
// come from, and only when told to look at everything.
//
// It has to run in a Node.js that is years too old for Cerberus, or it could
// not say so. So nothing newer than Node 14 is imported by name here, or in
// the starters: a name that is missing stops the file before its first line.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { release, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { root, say, stop } from "./prepare.mjs";

const GB = 1024 ** 3;
/** Measured on a Windows PC: about 1 GB set up, window and search by meaning included. The rest is room to get there. */
const ROOM = 2 * GB;

const GET_NODE = [
  "Go to https://nodejs.org/en/download and press \"Windows Installer (.msi)\".",
  "Open what it fetched and leave every choice as it is. Then close this",
  "window and start Cerberus again.",
];

/** Where Cerberus's parts come from the first time: the packages it is built from, and the window it opens in. */
const PLACES = ["https://registry.npmjs.org/", "https://github.com/"];

// ---- what is wrong, from what was found --------------------------------------------

/**
 * What stands between this Node.js and Cerberus, or null. Worlds are kept with
 * the database that comes inside Node, which is there from 22.13, and in the
 * 23s from 23.4. The packages come in 64-bit only.
 */
export function nodeTrouble({ node, arch }) {
  const [major, minor] = node.split(".").map(Number);
  if (major < 22 || (major === 22 && minor < 13) || (major === 23 && minor < 4)) {
    return {
      weight: "stop",
      title: `Node.js ${node} is too old for Cerberus.`,
      lines: [major === 23 ? "Of the 23s it needs 23.4 or newer." : "It needs 22.13 or newer.", ...GET_NODE, "SillyTavern keeps working with the newer one."],
    };
  }
  if (arch === "ia32") {
    return {
      weight: "stop",
      title: "The Node.js on this PC is the 32-bit one, and Cerberus needs the 64-bit one.",
      lines: ["Remove Node.js in Windows Settings, under Apps.", ...GET_NODE],
    };
  }
  return null;
}

/** Whether `path` is `folder` or lies inside it, the way Windows compares: capitals don't count. */
function inside(path, folder) {
  const plain = (text) => text.replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();
  return folder !== "" && `${plain(path)}\\`.startsWith(`${plain(folder)}\\`);
}

/** Where Windows says these folders are. */
const SYNCED = ["OneDrive", "OneDriveConsumer", "OneDriveCommercial"];
const SYSTEM = ["ProgramFiles", "ProgramFiles(x86)", "ProgramW6432", "SystemRoot"];

/**
 * Whether a folder on Windows is a poor home for Cerberus: "synced" (with the
 * name of what keeps it in step with the internet), "system" or "temporary".
 */
export function placeOf(folder, env) {
  const under = (names) => names.some((name) => inside(folder, env[name] ?? ""));
  if (under(SYNCED)) return { kind: "synced", by: "OneDrive" };
  for (const part of folder.split(/[\\/]/)) {
    const by = /^(OneDrive|Dropbox|Google Drive|My Drive|iCloudDrive)( - .*)?$/i.exec(part)?.[1];
    if (by) return { kind: "synced", by: by === "My Drive" ? "Google Drive" : by };
  }
  if (under(SYSTEM)) return { kind: "system" };
  if (under(["TEMP"])) return { kind: "temporary" };
  return null;
}

/**
 * Everything worth saying about what was found, in the order to read it. Each
 * has a weight: "stop" (Cerberus cannot work until it is put right), "ask" (it
 * would work, and you would regret it), "note" (it matters for one thing only,
 * or only if something goes wrong) or "fine".
 */
export function findings(facts) {
  const found = [];
  const add = (weight, title, ...lines) => found.push({ weight, title, lines });

  const node = nodeTrouble(facts);
  if (node) found.push(node);
  else add("fine", `Node.js ${facts.node}`);

  if (!facts.writable) {
    add(
      "stop",
      "Cerberus is not allowed to write in its own folder.",
      "Everything it needs and everything you play is kept there. Move the whole",
      "folder somewhere of your own, such as C:\\Cerberus, and start it from there.",
    );
  } else if (facts.place?.kind === "synced") {
    add(
      "ask",
      `This folder is one that ${facts.place.by} copies to the internet.`,
      `${facts.place.by} would copy about 1 GB of Cerberus's own parts, and may get in the`,
      "way while a story is being saved. On many PCs the Desktop and Documents are",
      "such folders too. Move the whole folder somewhere else, such as C:\\Cerberus,",
      "and start it from there.",
    );
  } else if (facts.place?.kind === "system") {
    add(
      "ask",
      "This folder belongs to Windows and its programs.",
      "Windows may stop Cerberus from saving here. Move the whole folder somewhere",
      "of your own, such as C:\\Cerberus, and start it from there.",
    );
  } else if (facts.place?.kind === "temporary") {
    add(
      "ask",
      "This folder is a temporary one, which Windows may clear away, stories and all.",
      "If you opened Cerberus from inside the ZIP, close this window, right-click",
      "the ZIP, choose \"Extract All\", and start it from the folder that makes.",
    );
  } else {
    add("fine", "The folder it is in");
  }

  if (facts.free !== null && !facts.setUp) {
    const free = `${(Math.floor((facts.free / GB) * 10) / 10).toFixed(1)} GB free on this drive`;
    if (facts.free >= ROOM) add("fine", free);
    else add("ask", `Only ${free}.`, "Cerberus takes about 1 GB, and needs some room to get there. Make room for", "2 GB first.");
  }

  const silent = (facts.places ?? []).filter(({ why }) => why !== "");
  for (const { host, why } of facts.places ?? []) if (why === "") add("fine", `${host} answers`);
  if (silent.length > 0) {
    add(
      "stop",
      `${silent.map(({ host }) => host).join(" and ")} did not answer (${silent[0].why}).`,
      "Cerberus gets its parts from there, this one time. Check that this PC is",
      "online, and that no firewall or virus scanner is in the way. Then start",
      "Cerberus again.",
    );
  }

  if (facts.smartAppControl) {
    add(
      "note",
      "Windows' Smart App Control is on.",
      "It stops programs it does not know, and may count parts of Cerberus among",
      "them. If Windows says it blocked something, this is why. There is no way to",
      "let one program through, only to switch it off for the whole PC, in Windows",
      "Security under App & browser control. It is there to protect you, so weigh",
      "that first.",
    );
  }
  if (facts.missingLibraries.length > 0) {
    add(
      "note",
      "Search by meaning would not work yet. Everything else does.",
      "It needs the Microsoft Visual C++ Redistributable, which this PC lacks. If",
      `you want it, get https://aka.ms/vc14/vc_redist.${facts.arch === "arm64" ? "arm64" : "x64"}.exe from Microsoft and`,
      "open it. It can be done at any time.",
    );
  }
  return found;
}

const MARKS = { stop: "MISSING", ask: "CAREFUL", note: "note", fine: "fine" };

/** The findings as lines of text, a mark in front of each. */
export function written(found) {
  const lines = [];
  for (const { weight, title, lines: more } of found) {
    lines.push(`${MARKS[weight].padEnd(9)}${title}`);
    for (const line of more) lines.push(`${" ".repeat(9)}${line}`);
  }
  return lines;
}

// ---- looking ------------------------------------------------------------------------

/** The folder's own name for itself: whole, where Windows may have handed over a shortened one. */
function whole(path) {
  try {
    return fs.realpathSync.native(path);
  } catch {
    return path;
  }
}

function canWrite(folder) {
  const file = join(folder, `.setup-check-${process.pid}`);
  try {
    fs.writeFileSync(file, "");
    return true;
  } catch {
    return false;
  } finally {
    fs.rmSync(file, { force: true });
  }
}

function freeIn(folder) {
  try {
    const drive = fs.statfsSync(folder);
    return drive.bavail * drive.bsize;
  } catch {
    return null;
  }
}

/** Reads whether Smart App Control is on. 1 is on; 0 is off and 2 is only watching. */
function smartAppControl() {
  const key = "HKLM\\SYSTEM\\CurrentControlSet\\Control\\CI\\Policy";
  const reg = join(process.env.SystemRoot ?? "C:\\Windows", "System32", "reg.exe");
  const answer = spawnSync(reg, ["query", key, "/v", "VerifiedAndReputablePolicyState"], { encoding: "utf8", windowsHide: true });
  return /REG_DWORD\s+0x1\s/i.test(`${answer.stdout ?? ""} `);
}

/** What search by meaning's engine needs from Windows, and a PC that has never had it may lack. */
const LIBRARIES = ["msvcp140.dll", "msvcp140_1.dll", "msvcp140_atomic_wait.dll", "vcruntime140.dll", "vcruntime140_1.dll"];

/** What there is to know about this PC and this copy, without asking the internet anything. */
export function look() {
  const windows = process.platform === "win32";
  const folder = whole(root);
  // Asked for one by one: Windows doesn't mind how a name is spelled, but a copy of the whole list would.
  const env = { TEMP: whole(tmpdir()) };
  for (const name of [...SYNCED, ...SYSTEM]) env[name] = process.env[name] ?? "";
  return {
    node: process.versions.node,
    arch: process.arch,
    setUp: fs.existsSync(join(root, "node_modules", ".package-lock.json")) && fs.existsSync(join(root, "node_modules", "electron", "path.txt")),
    writable: canWrite(folder),
    place: windows ? placeOf(folder, env) : null,
    free: freeIn(folder),
    smartAppControl: windows && smartAppControl(),
    missingLibraries: windows ? LIBRARIES.filter((name) => !fs.existsSync(join(process.env.SystemRoot ?? "C:\\Windows", "System32", name))) : [],
  };
}

/** Asks the two places Cerberus's parts come from whether they are there. Any answer will do. */
async function lookOutside() {
  return Promise.all(
    PLACES.map(async (address) => {
      const { host } = new URL(address);
      try {
        await fetch(address, { method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(10_000) });
        return { host, why: "" };
      } catch (err) {
        return { host, why: err?.cause?.code ?? err?.name ?? "no reason given" };
      }
    }),
  );
}

// ---- what the starters call ------------------------------------------------------------

/**
 * Before anything is fetched or built. A copy that is already set up is only
 * asked for a Node.js that is new enough. The first time, what cannot work
 * stops here, and what would be regretted waits for a yes when someone is
 * there to give one. When all is well it says nothing.
 */
export async function checkSetup() {
  const node = nodeTrouble({ node: process.versions.node, arch: process.arch });
  if (node) stop([node.title, ...node.lines]);
  if (fs.existsSync(join(root, "node_modules"))) return;

  const found = findings(look()).filter(({ weight }) => weight === "stop" || weight === "ask");
  if (found.length === 0) return;
  if (found.some(({ weight }) => weight === "stop")) stop(written(found));
  console.log("");
  for (const line of written(found)) say(line);
  console.log("");
  if (!process.stdin.isTTY || !process.stdout.isTTY) return;
  const { createInterface } = await import("node:readline/promises");
  const ask = createInterface({ input: process.stdin, output: process.stdout });
  ask.on("SIGINT", () => process.exit(1));
  await ask.question("  Close this window to stop here, or press Enter to go on anyway. ");
  ask.close();
  console.log("");
}

// ---- run by itself ---------------------------------------------------------------------

if (process.argv[1] && whole(process.argv[1]) === whole(fileURLToPath(import.meta.url))) {
  const facts = look();
  // Once everything has been fetched, the two places are not needed again. A
  // Node.js that has to be replaced may not know how to ask them.
  const found = findings({ ...facts, places: facts.setUp || nodeTrouble(facts) ? [] : await lookOutside() });
  const wrong = found.filter(({ weight }) => weight === "stop").length;
  console.log("");
  say(`Is this PC ready for Cerberus? (${process.platform === "win32" ? "Windows" : process.platform} ${release()}, ${process.arch})`);
  console.log("");
  for (const line of written(found)) say(line);
  console.log("");
  say(wrong === 0 ? "Nothing is missing." : wrong === 1 ? "One thing has to be put right first." : `${wrong} things have to be put right first.`);
  console.log("");
  process.exitCode = wrong === 0 ? 0 : 1;
}
