// The door for other devices: who may come in, and what happens to guessers.
//
// There is one password and no user names, so there is one count of wrong
// guesses for the whole door, whoever makes them. Counting by the guesser's
// address would not work: everything that comes through the tunnel arrives
// from this PC itself.
//
//   - The first four wrong guesses in a row cost nothing.
//   - The fifth starts a wait of one minute. While a wait lasts, no password
//     is even looked at, right or wrong.
//   - Every wrong guess after that doubles the wait, up to an hour.
//   - The twentieth shuts the door. The PC, or a device that is still signed in,
//     can open it again.
//   - A right password, or the PC, sets the count back to nothing.

import { createHash, randomBytes } from "node:crypto";
import type {
  DoorInfo,
  LoginResult,
  RemoteDevice,
  RemoteEvent,
  RemoteEventKind,
  RemoteStatus,
  TunnelProgram,
  TunnelStatus,
} from "../../shared/remote.ts";
import type { AppDb } from "../db/appdb.ts";
import { UserError } from "../errors.ts";
import {
  checkPassword,
  hashPassword,
  PASSWORD_MAX,
  PASSWORD_MIN,
  SCRYPT_COST,
  suggestPassword,
  verifyPassword,
  type ScryptCost,
  type StoredPassword,
} from "./password.ts";

/** Wrong guesses in a row that start the first wait. */
export const FREE_TRIES = 5;
export const FIRST_WAIT_S = 60;
export const LONGEST_WAIT_S = 60 * 60;
/** Wrong guesses in a row that shut the door until it is opened again. */
export const SHUT_AT = 20;

/** A device that has not been used for this long has to sign in again. */
export const IDLE_MS = 7 * 24 * 60 * 60 * 1000;
/** However much it is used, a device signs in again after this long. */
export const LONGEST_MS = 30 * 24 * 60 * 60 * 1000;
export const MAX_DEVICES = 8;
const MAX_EVENTS = 40;
/** Password checks that may stand in line. Each one takes about 128 MB while it runs. */
const MAX_WAITING = 3;

/** How long the wait is after this many wrong guesses in a row. */
export function waitAfter(wrong: number): number {
  if (wrong < FREE_TRIES) return 0;
  return Math.min(FIRST_WAIT_S * 2 ** (wrong - FREE_TRIES), LONGEST_WAIT_S);
}

interface Guard {
  wrong: number;
  /** When the wait ends, as a clock time in milliseconds. */
  lockedUntil: number;
  shut: boolean;
}

interface SessionRow {
  id: string;
  /** SHA-256 of the secret in the device's cookie. The secret itself is never saved. */
  hash: string;
  device: string;
  created: number;
  seen: number;
}

interface EventRow {
  at: number;
  kind: RemoteEventKind;
  device: string;
}

/** What opens and closes the outside door's port. */
export interface Door {
  /** Starts answering. Gives a sentence when it could not, else "". */
  open(): Promise<string>;
  close(): Promise<void>;
  readonly port: number;
}

/** What starts and stops the tunnel. */
export interface TunnelControl {
  start(): void;
  stop(): void;
  status(): TunnelStatus;
  /** Lets go of the tunnel without stopping it, for the Cerberus that starts next. Answers whether it was kept. */
  leave?(): boolean;
}

/** What fetches Cloudflare's tunnel program for a PC that has none. */
export interface ProgramControl {
  status(): TunnelProgram;
  /** Fetches it. `beforeSwap` runs just before the new program takes the old one's place. */
  get(beforeSwap?: () => void): Promise<void>;
}

const NO_GUARD: Guard = { wrong: 0, lockedUntil: 0, shut: false };
const NO_PROGRAM: TunnelProgram = { canFetch: false, file: "", state: "idle", received: 0, total: 0, problem: "", have: null };

function hashOf(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * What kind of device this is, from what its browser says about itself. That
 * text comes from outside, so only one of these fixed names is ever kept.
 */
export function deviceName(userAgent: string | undefined): string {
  const ua = userAgent ?? "";
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua)) return "iPad";
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? "Android phone" : "Android tablet";
  if (/Windows/.test(ua)) return "Windows PC";
  if (/Macintosh|Mac OS X/.test(ua)) return "Mac";
  if (/Linux|X11/.test(ua)) return "Linux PC";
  return "A device";
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** "2 minutes", "45 seconds", "1 hour". */
export function waitWords(seconds: number): string {
  if (seconds >= 3600) return plural(Math.ceil(seconds / 3600), "hour", "hours");
  if (seconds >= 60) return plural(Math.ceil(seconds / 60), "minute", "minutes");
  return plural(Math.max(1, Math.ceil(seconds)), "second", "seconds");
}

export class Remote {
  private readonly app: AppDb;
  private readonly now: () => number;
  private readonly cost: ScryptCost;
  private door: Door | null = null;
  private tunnel: TunnelControl | null = null;
  private program: ProgramControl | null = null;
  private doorProblem = "";
  /** Password checks happen one after another, never side by side. */
  private line: Promise<unknown> = Promise.resolve();
  private waiting = 0;

  constructor(app: AppDb, opts: { now?: () => number; cost?: ScryptCost } = {}) {
    this.app = app;
    this.now = opts.now ?? Date.now;
    this.cost = opts.cost ?? SCRYPT_COST;
  }

  /**
   * Give the door its port and its tunnel. Without them it only keeps the
   * books. `program` is what can fetch the tunnel's program; without it the
   * program has to be on the PC already.
   */
  attach(door: Door, tunnel: TunnelControl, program?: ProgramControl): void {
    this.door = door;
    this.tunnel = tunnel;
    this.program = program ?? null;
  }

  // ---- what is saved ---------------------------------------------------------

  private stored(): StoredPassword | null {
    return this.app.getSetting<StoredPassword | null>("remote.password", null);
  }

  private guard(): Guard {
    return { ...NO_GUARD, ...this.app.getSetting<Partial<Guard>>("remote.guard", {}) };
  }

  private setGuard(guard: Guard): void {
    this.app.setSetting("remote.guard", guard);
  }

  private sessions(): SessionRow[] {
    const now = this.now();
    const all = this.app.getSetting<SessionRow[]>("remote.sessions", []);
    const alive = all.filter((s) => now - s.seen < IDLE_MS && now - s.created < LONGEST_MS);
    if (alive.length !== all.length) this.app.setSetting("remote.sessions", alive);
    return alive;
  }

  private note(kind: RemoteEventKind, device = ""): void {
    const events = this.app.getSetting<EventRow[]>("remote.events", []);
    events.unshift({ at: this.now(), kind, device });
    this.app.setSetting("remote.events", events.slice(0, MAX_EVENTS));
  }

  isOn(): boolean {
    return this.app.getSetting<boolean>("remote.on", false) && this.stored() !== null;
  }

  private waitSeconds(guard: Guard): number {
    return Math.max(0, Math.ceil((guard.lockedUntil - this.now()) / 1000));
  }

  // ---- for the PC ------------------------------------------------------------

  /** How the door stands. `token` is the cookie of the device that asks, so its own line can be told from the others. */
  status(token?: string): RemoteStatus {
    const you = token ? hashOf(token) : "";
    const guard = this.guard();
    const iso = (ms: number): string => new Date(ms).toISOString();
    return {
      hasPassword: this.stored() !== null,
      on: this.isOn(),
      port: this.door?.port ?? 0,
      doorProblem: this.doorProblem,
      shut: guard.shut,
      wrong: guard.wrong,
      waitSeconds: this.waitSeconds(guard),
      devices: this.sessions().map(
        (s): RemoteDevice => ({ id: s.id, device: s.device, since: iso(s.created), seen: iso(s.seen), ...(s.hash === you ? { you: true as const } : {}) }),
      ),
      events: this.app
        .getSetting<EventRow[]>("remote.events", [])
        .map((e): RemoteEvent => ({ at: iso(e.at), kind: e.kind, device: e.device })),
      tunnel: this.tunnel?.status() ?? { state: "off", address: "", problem: "" },
      program: this.program?.status() ?? NO_PROGRAM,
      passwordMin: PASSWORD_MIN,
      freeTries: FREE_TRIES,
      shutAt: SHUT_AT,
    };
  }

  suggest(): string {
    return suggestPassword();
  }

  /** A new password. Every device that was signed in has to sign in again with it, but for the one `keep` is the cookie of. */
  async setPassword(password: string, keep?: string): Promise<void> {
    const problem = checkPassword(password);
    if (problem) throw new UserError(problem);
    const stored = await hashPassword(password, this.cost);
    const stays = keep ? hashOf(keep) : "";
    this.app.setSetting("remote.password", stored);
    this.app.setSetting(
      "remote.sessions",
      this.sessions().filter((s) => s.hash === stays),
    );
    this.setGuard(NO_GUARD);
    this.note("password");
  }

  /**
   * A new password, set from a device that is signed in. It has to know the
   * one in use, and a wrong one counts as a wrong guess at the door. The
   * device stays signed in; every other one is signed out.
   */
  async changePassword(current: string, next: string, token: string | undefined, userAgent?: string): Promise<void> {
    const problem = checkPassword(next);
    if (problem) throw new UserError(problem);
    const said = await this.inLine(() => this.guess(current, deviceName(userAgent)));
    if (!said.ok) throw new UserError(said.reason === "wrong" ? `That is not the password in use. ${said.message}` : said.message, 409);
    // Signed out while the password was being looked at: then this is no longer its to change.
    if (!this.session(token)) throw new UserError("This device was signed out. Sign in and try again.", 409);
    await this.setPassword(next, token);
  }

  /** Open or close the door for other devices. Closing it signs every device out. */
  async turn(on: boolean): Promise<void> {
    if (on && !this.stored()) throw new UserError("Set a password first. Without one, the door stays closed.");
    this.app.setSetting("remote.on", on);
    if (!on) this.app.setSetting("remote.sessions", []);
    this.note(on ? "on" : "off");
    await this.apply();
  }

  /** Make the port and the tunnel match what is saved. Called once at start, and on every change. */
  async apply(): Promise<void> {
    if (!this.door || !this.tunnel) return;
    if (this.isOn()) {
      this.doorProblem = await this.door.open();
      if (!this.doorProblem && this.tunnel.status().state !== "on" && this.tunnel.status().state !== "starting") {
        this.tunnel.start();
      }
    } else {
      this.tunnel.stop();
      await this.door.close();
      this.doorProblem = "";
    }
  }

  /** Stop answering other devices because the app is closing. What is saved stays as it is. */
  async shutDown(keepTunnel = false): Promise<void> {
    // Starting over after an update: the tunnel keeps running, and with it the address a phone is playing at.
    if (keepTunnel && this.tunnel?.leave) this.tunnel.leave();
    else this.tunnel?.stop();
    await this.door?.close();
  }

  /** Try the tunnel again after it failed or after cloudflared was put on the PC. */
  restartTunnel(): void {
    if (!this.isOn()) throw new UserError("Switch playing from other devices on first.");
    if (this.doorProblem) throw new UserError(this.doorProblem);
    this.tunnel?.stop();
    this.tunnel?.start();
  }

  /**
   * Fetch Cloudflare's tunnel program, because the player pressed for it.
   * This answers at once; `status().program` says how far it has got. When
   * it is done, the tunnel starts with what is on the PC then, if the door
   * is open: the new program, or the old one when the fetching failed.
   */
  fetchProgram(): void {
    const program = this.program;
    if (!program) throw new UserError("This copy of Cerberus cannot fetch Cloudflare's tunnel program. Get it by hand from Cloudflare's downloads page.");
    // A running tunnel holds the old program open, so it lets go just before the new one takes its place.
    void program
      .get(() => this.tunnel?.stop())
      .then(() => {
        const running = this.tunnel?.status().state;
        if (this.isOn() && !this.doorProblem && running !== "on" && running !== "starting") this.tunnel?.start();
      });
  }

  /** Forget the wrong guesses and end any wait. For the PC, and for a device that is signed in already. */
  reopen(): void {
    this.setGuard(NO_GUARD);
    this.note("reopened");
  }

  /** Sign one device out, or all of them. */
  signOut(id?: string): void {
    const sessions = this.sessions();
    const gone = id === undefined ? sessions : sessions.filter((s) => s.id === id);
    if (gone.length === 0) return;
    this.app.setSetting(
      "remote.sessions",
      sessions.filter((s) => !gone.includes(s)),
    );
    for (const s of gone) this.note("signed_out", s.device);
  }

  // ---- for the outside door ----------------------------------------------------

  doorInfo(token: string | undefined): DoorInfo {
    const guard = this.guard();
    return {
      door: "outside",
      signedIn: this.session(token) !== null,
      waitSeconds: this.waitSeconds(guard),
      shut: guard.shut,
    };
  }

  private refusal(guard: Guard): Extract<LoginResult, { ok: false }> | null {
    if (!this.isOn()) {
      return { ok: false, reason: "off", waitSeconds: 0, triesLeft: 0, message: "Playing from other devices is switched off." };
    }
    if (guard.shut) {
      return {
        ok: false,
        reason: "shut",
        waitSeconds: 0,
        triesLeft: 0,
        message: "Too many wrong passwords. The door is shut. It is opened again at the PC that Cerberus runs on, or from a device that is still signed in.",
      };
    }
    const wait = this.waitSeconds(guard);
    if (wait > 0) {
      return {
        ok: false,
        reason: "wait",
        waitSeconds: wait,
        triesLeft: 0,
        message: `Too many wrong passwords. Try again in ${waitWords(wait)}.`,
      };
    }
    return null;
  }

  /**
   * Try a password. A right one gives the secret for the device's cookie.
   * While a wait lasts or the door is shut, the password is not looked at.
   */
  async login(password: string, userAgent?: string): Promise<{ result: LoginResult; token: string | null }> {
    const device = deviceName(userAgent);
    const result = await this.inLine(() => this.guess(password, device));
    if (!result.ok) return { result, token: null };
    const token = randomBytes(32).toString("base64url");
    const now = this.now();
    const sessions = this.sessions();
    sessions.push({ id: randomBytes(6).toString("base64url"), hash: hashOf(token), device, created: now, seen: now });
    // The devices used longest ago make room.
    sessions.sort((a, b) => a.seen - b.seen);
    this.app.setSetting("remote.sessions", sessions.slice(-MAX_DEVICES));
    this.note("signed_in", device);
    return { result, token };
  }

  /** Password checks stand in one line, and the line is short. */
  private async inLine(work: () => Promise<LoginResult>): Promise<LoginResult> {
    const early = this.refusal(this.guard());
    if (early) return early;
    if (this.waiting >= MAX_WAITING) {
      return { ok: false, reason: "busy", waitSeconds: 2, triesLeft: 0, message: "Cerberus is busy checking another password. Try again in a moment." };
    }
    this.waiting++;
    const turn = this.line.then(work);
    this.line = turn.catch(() => undefined);
    try {
      return await turn;
    } finally {
      this.waiting--;
    }
  }

  /** Whether this is the password, with every wrong one counted. */
  private async guess(password: string, device: string): Promise<LoginResult> {
    // Things may have changed while this try stood in line.
    const guard = this.guard();
    const early = this.refusal(guard);
    if (early) return early;
    const stored = this.stored();
    const right =
      stored !== null && password.length > 0 && password.length <= PASSWORD_MAX * 4 && (await verifyPassword(password, stored));

    if (right) {
      this.setGuard(NO_GUARD);
      return { ok: true };
    }

    const wrong = guard.wrong + 1;
    if (wrong >= SHUT_AT) {
      this.setGuard({ wrong, lockedUntil: 0, shut: true });
      this.note("shut", device);
      return this.refusal(this.guard()) ?? { ok: false, reason: "shut", waitSeconds: 0, triesLeft: 0, message: "" };
    }
    const wait = waitAfter(wrong);
    this.setGuard({ wrong, lockedUntil: wait > 0 ? this.now() + wait * 1000 : 0, shut: false });
    this.note(wait > 0 ? "locked" : "wrong", device);
    const triesLeft = Math.max(0, FREE_TRIES - wrong);
    return {
      ok: false,
      reason: wait > 0 ? "wait" : "wrong",
      waitSeconds: wait,
      triesLeft,
      message:
        wait > 0
          ? `Wrong password. Too many wrong tries: wait ${waitWords(wait)} before the next one.`
          : `Wrong password. ${triesLeft === 1 ? "One more wrong try" : `${triesLeft} more wrong tries`} and there will be a wait.`,
    };
  }

  /** The signed-in device this cookie belongs to, or null. */
  session(token: string | undefined): RemoteDevice | null {
    if (!token || token.length > 200 || !this.isOn()) return null;
    const hash = hashOf(token);
    const sessions = this.sessions();
    const found = sessions.find((s) => s.hash === hash);
    if (!found) return null;
    const now = this.now();
    // Remember that it was here, but not on every single request.
    if (now - found.seen > 60_000) {
      found.seen = now;
      this.app.setSetting("remote.sessions", sessions);
    }
    return {
      id: found.id,
      device: found.device,
      since: new Date(found.created).toISOString(),
      seen: new Date(found.seen).toISOString(),
    };
  }

  /** Sign out the device this cookie belongs to. */
  logout(token: string | undefined): void {
    const device = this.session(token);
    if (device) this.signOut(device.id);
  }
}
