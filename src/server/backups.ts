// Backups that make themselves.
//
// A copy of every world used to be made only before an update, or when its
// player thought to press a button. Now each world that changed is copied by
// itself once play goes quiet, and about once an hour while it doesn't.
//
// A copy is the same file "Save a backup" gives, so it can be brought back
// here or on another PC. They lie in `backups` beside the worlds, and, when a
// second place is chosen in Settings, there as well: a copy on the same disk
// is no help when it is the disk that dies.
//
// Nothing here ever stops play. What could not be done is said in Settings and
// tried again later.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { copyFile, mkdir, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { hostname } from "node:os";
import { isAbsolute, join, parse, relative, resolve } from "node:path";
import type { BackupsInfo, WorldBackups } from "../shared/backups.ts";
import type { AppDb } from "./db/appdb.ts";
import type { WorldDb } from "./db/worlddb.ts";
import type { Worlds } from "./db/worlds.ts";
import { UserError } from "./errors.ts";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** How long nothing must have been written before a world is copied. */
export const QUIET_MS = 10 * MINUTE;
/** In a long session a world is copied this often all the same. */
export const AT_LEAST_MS = 60 * MINUTE;
/** After a copy that failed, this long before the next try. */
const AGAIN_MS = 10 * MINUTE;

const FOLDER = "backups";
const SECOND_FOLDER = "Cerberus backups";
const PLACE = "backups.second";
const ABOUT = "about.json";
const FILE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2})(\d{2})(\d{2})Z\.cerberus$/;
const WORLD = /^[A-Za-z0-9_-]+$/;

const fileOf = (at: Date): string => `${at.toISOString().slice(0, 19).replaceAll(":", "")}Z.cerberus`;

function timeOf(file: string): number {
  const m = FILE.exec(file);
  return m ? Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!) : NaN;
}

/** Which copies stay: the newest three, the last of each of the last seven days that have one, and the last of each of the last five such weeks. */
export function whichStay(files: readonly string[]): Set<string> {
  const newest = files.filter((f) => FILE.test(f)).sort().reverse();
  const stay = new Set(newest.slice(0, 3));
  const lastOfEach = (length: number, many: number): void => {
    const seen = new Set<number>();
    for (const f of newest) {
      const which = Math.floor(timeOf(f) / length);
      if (seen.has(which)) continue;
      if (seen.size === many) break;
      seen.add(which);
      stay.add(f);
    }
  };
  lastOfEach(DAY, 7);
  lastOfEach(7 * DAY, 5);
  return stay;
}

interface About {
  name: string;
  /** Of the newest copy, so that a world nobody changed is not copied again. */
  hash: string;
}

interface Watched {
  /** The world's count of writes when it was last found to be safe. */
  safe?: number;
  /** That count when it was last looked at, and when it was last seen to move. */
  seen?: number;
  movedAt: number;
  copiedAt: number;
  /** Not before this, after a try that failed. */
  notBefore: number;
  problem: string;
}

export interface BackupsDeps {
  app: AppDb;
  worlds: Worlds;
  dataDir: string;
  /** Whether something is being written in a world this moment. */
  busy: (world: WorldDb) => boolean;
  now?: () => number;
}

export class Backups {
  private readonly d: BackupsDeps;
  private readonly dir: string;
  private readonly now: () => number;
  private readonly watched = new Map<string, Watched>();
  private timer: NodeJS.Timeout | undefined;
  private secondProblem = "";
  /** One at a time, so two never write the same file. */
  private sending: Promise<void> = Promise.resolve();
  private owed = true;

  constructor(d: BackupsDeps) {
    this.d = d;
    this.dir = join(d.dataDir, FOLDER);
    this.now = d.now ?? Date.now;
  }

  start(): void {
    this.timer = setInterval(() => this.tick(), MINUTE);
    this.timer.unref();
  }

  /** Waits for a copy that is on its way to the second place, for a moment and no longer. */
  async stop(): Promise<void> {
    clearInterval(this.timer);
    await Promise.race([this.sending, new Promise((done) => setTimeout(done, 1000).unref())]);
  }

  private watch(id: string): Watched {
    let w = this.watched.get(id);
    if (!w) this.watched.set(id, (w = { movedAt: 0, copiedAt: this.now(), notBefore: 0, problem: "" }));
    return w;
  }

  /** Looks at every world and copies one that is due. One a minute is plenty, and nobody notices it. */
  tick(): void {
    let copied = false;
    for (const id of this.d.worlds.ids()) {
      const w = this.watch(id);
      const now = this.now();
      if (now < w.notBefore) continue;
      try {
        const world = this.d.worlds.get(id);
        if (!world) continue;
        const writes = world.db.version();
        if (w.safe === writes) continue;
        // One not looked at since the start may have changed before it: it is compared at once.
        if (w.seen !== undefined && w.seen !== writes) w.movedAt = now;
        w.seen = writes;
        const due = now - w.movedAt >= QUIET_MS || now - w.copiedAt >= AT_LEAST_MS;
        if (!due || copied || this.d.busy(world)) continue;
        copied = true;
        this.copy(id, world);
      } catch (err) {
        this.failed(id, err);
      }
    }
    if (this.owed) void this.send();
  }

  private failed(id: string, err: unknown): void {
    const w = this.watch(id);
    w.problem = (err as Error).message;
    w.notBefore = this.now() + AGAIN_MS;
    console.error(`The world ${id} could not be backed up: ${w.problem}`);
  }

  /** Keeps a copy of a world as it is now, before something changes much of it. Throws when it can't. */
  keep(world: WorldDb): void {
    this.copy(world.id, world);
  }

  /** Copies one world, unless the newest copy already is what it is now. */
  private copy(id: string, world: WorldDb): void {
    const bytes = this.d.worlds.backup(id)!.bytes;
    const w = this.watch(id);
    const hash = createHash("sha256").update(bytes).digest("hex");
    const folder = join(this.dir, id);
    const newest = this.files(id)[0];
    if (!newest || this.about(id)?.hash !== hash) {
      mkdirSync(folder, { recursive: true });
      const file = join(folder, fileOf(new Date(this.now())));
      writeFileSync(`${file}.part`, bytes, { flush: true });
      if (createHash("sha256").update(readFileSync(`${file}.part`)).digest("hex") !== hash) throw new Error("The copy did not read back as it was written.");
      renameSync(`${file}.part`, file);
      const about: About = { name: world.getMeta("name") || id, hash };
      writeFileSync(join(folder, ABOUT), `${JSON.stringify(about, null, 2)}\n`);
      this.prune(id);
      this.owed = true;
    }
    w.safe = w.seen = world.db.version();
    w.copiedAt = this.now();
    w.notBefore = 0;
    w.problem = "";
  }

  private prune(id: string): void {
    const files = this.files(id);
    const stay = whichStay(files);
    for (const f of files) if (!stay.has(f)) rmSync(join(this.dir, id, f), { force: true });
    // A copy that was cut off half way, by a power cut or a full disk.
    for (const f of readdirSync(join(this.dir, id))) if (f.endsWith(".part")) rmSync(join(this.dir, id, f), { force: true });
  }

  /** Newest first. */
  private files(id: string): string[] {
    const folder = join(this.dir, id);
    if (!existsSync(folder)) return [];
    return readdirSync(folder).filter((f) => FILE.test(f)).sort().reverse();
  }

  private about(id: string): About | null {
    try {
      return JSON.parse(readFileSync(join(this.dir, id, ABOUT), "utf8")) as About;
    } catch {
      return null;
    }
  }

  /** What a world that can't be read was called, and when it was last copied, if it ever was. */
  lastOf(id: string): { name: string; at: string | null } {
    const newest = this.files(id)[0];
    return { name: this.about(id)?.name ?? id, at: newest ? new Date(timeOf(newest)).toISOString() : null };
  }

  /** Every world, now. One that is being written in is left for later. */
  async all(): Promise<BackupsInfo> {
    let busy = 0;
    for (const id of this.d.worlds.ids()) {
      try {
        const world = this.d.worlds.get(id);
        if (!world) continue;
        if (this.d.busy(world)) busy++;
        else if (this.watch(id).safe !== world.db.version()) this.copy(id, world);
      } catch (err) {
        this.failed(id, err);
      }
      // Someone with many worlds still gets answers from the rest of Cerberus meanwhile.
      await new Promise((next) => setImmediate(next));
    }
    await this.send();
    return { ...this.info(), busy };
  }

  info(): BackupsInfo {
    const here = this.d.worlds.ids();
    const kept = existsSync(this.dir) ? readdirSync(this.dir, { withFileTypes: true }).filter((e) => e.isDirectory() && WORLD.test(e.name)).map((e) => e.name) : [];
    const worlds: WorldBackups[] = [];
    for (const id of new Set([...here, ...kept])) {
      const copies = this.files(id).map((file) => ({ file, at: new Date(timeOf(file)).toISOString(), bytes: statSync(join(this.dir, id, file)).size }));
      const isHere = here.includes(id);
      if (!isHere && copies.length === 0) continue;
      let name = this.about(id)?.name ?? id;
      try {
        if (isHere) name = this.d.worlds.get(id)?.getMeta("name") || name;
      } catch {
        // A world that does not open is just the one whose copies are wanted.
      }
      worlds.push({ id, name, here: isHere, copies, problem: isHere ? (this.watched.get(id)?.problem ?? "") : "" });
    }
    worlds.sort((a, b) => Number(b.here) - Number(a.here) || a.name.localeCompare(b.name));
    return { worlds, folder: this.dir, second: { folder: this.place(), problem: this.secondProblem }, suggestions: this.suggestions(), busy: 0 };
  }

  /** Brings a copy back as a world of its own, beside the one it was made from. */
  bringBack(id: string, file: string): WorldDb {
    if (!WORLD.test(id) || !FILE.test(file) || !existsSync(join(this.dir, id, file))) throw new UserError("That backup isn't there any more.", 404);
    return this.d.worlds.restore(readFileSync(join(this.dir, id, file)));
  }

  /** For a world that is deleted for good: its copies go too, in both places. */
  async forget(id: string): Promise<void> {
    if (!WORLD.test(id)) return;
    this.watched.delete(id);
    rmSync(join(this.dir, id), { recursive: true, force: true });
    const second = this.secondDir();
    if (!second) return;
    await this.sending;
    const folder = join(second, id);
    // Only what Cerberus put there. The folder goes too when that leaves it empty.
    try {
      for (const f of await readdir(folder)) if (FILE.test(f) || f === ABOUT) await rm(join(folder, f), { force: true });
      if ((await readdir(folder)).length === 0) await rm(folder, { recursive: true });
    } catch (err) {
      if (existsSync(folder)) console.error(`The backups in ${folder} could not be deleted: ${(err as Error).message}`);
    }
  }

  // ---- the second place -----------------------------------------------------------

  private place(): string {
    return this.d.app.getSetting<string>(PLACE, "");
  }

  private secondDir(): string {
    const place = this.place();
    return place && join(place, SECOND_FOLDER, hostname().replace(/[^A-Za-z0-9._-]/g, "-") || "PC");
  }

  /** Choose it, or with nothing, do without. What is there already stays there. */
  async choose(typed: string): Promise<BackupsInfo> {
    const folder = typed.trim();
    if (folder) {
      if (!isAbsolute(folder)) throw new UserError("Write the whole address of the folder, from the drive on, like D:\\ or D:\\Backups.");
      const inside = relative(resolve(this.d.dataDir), resolve(folder));
      if (inside === "" || (!inside.startsWith("..") && !isAbsolute(inside))) throw new UserError("That folder is where Cerberus keeps its worlds already. Pick one somewhere else.");
      const found = await stat(folder).catch(() => null);
      if (!found?.isDirectory()) throw new UserError("There is no such folder on the PC. Check the address, and that the drive is plugged in.");
      const probe = join(folder, `.cerberus-try-${process.pid}`);
      try {
        await writeFile(probe, "");
        await rm(probe, { force: true });
      } catch {
        throw new UserError("Cerberus isn't allowed to save in that folder. Pick another.");
      }
    }
    this.d.app.setSetting(PLACE, folder ? resolve(folder) : "");
    this.secondProblem = "";
    await this.send();
    return this.info();
  }

  /** Brings the second place level with the first. */
  private send(): Promise<void> {
    this.sending = this.sending.then(async () => {
      const place = this.place();
      if (!place) {
        this.owed = false;
        return;
      }
      try {
        // Never made here: a missing drive would turn into a folder of that name on this one.
        if (!(await stat(place).catch(() => null))) throw new Error("The folder can't be found. If it is on a drive, plug that in.");
        for (const id of existsSync(this.dir) ? await readdir(this.dir) : []) if (WORLD.test(id)) await this.sendWorld(id, join(this.secondDir(), id));
        this.owed = false;
        this.secondProblem = "";
      } catch (err) {
        this.owed = true;
        this.secondProblem = (err as Error).message;
      }
    });
    return this.sending;
  }

  private async sendWorld(id: string, to: string): Promise<void> {
    const files = this.files(id);
    if (files.length === 0) return;
    await mkdir(to, { recursive: true });
    const there = new Set(await readdir(to));
    for (const f of files) {
      if (there.has(f)) continue;
      await copyFile(join(this.dir, id, f), join(to, `${f}.part`));
      await rename(join(to, `${f}.part`), join(to, f));
    }
    await copyFile(join(this.dir, id, ABOUT), join(to, ABOUT));
    const all = (await readdir(to)).filter((f) => FILE.test(f));
    const stay = whichStay(all);
    for (const f of all) if (!stay.has(f)) await rm(join(to, f), { force: true });
  }

  /** Places on this PC that are not the disk the worlds are on. */
  private suggestions(): string[] {
    if (process.platform !== "win32") return [];
    const out: string[] = [];
    const cloud = process.env.OneDrive;
    if (cloud && existsSync(cloud)) out.push(cloud);
    const mine = parse(resolve(this.d.dataDir)).root.toUpperCase();
    for (const letter of "DEFGHIJKLMNOPQRSTUVWXYZC") {
      const root = `${letter}:\\`;
      if (root !== mine && existsSync(root)) out.push(root);
    }
    return out;
  }
}
