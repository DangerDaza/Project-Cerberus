// The lock on this PC's saved keys.
//
// An AI key is as good as money, and the settings are a file that anyone who
// gets hold of a copy could read it out of. So keys are locked before they are
// saved. Each is locked with one lock of Cerberus's own, made up at random and
// kept beside the settings in `keys.lock`. That lock is itself wrapped by
// Windows (DPAPI), which unwraps it for the same Windows account on the same PC
// and for nobody else. A copy of the data folder on another PC holds no key.
//
// What it does not do: another program running under the same Windows account
// can ask Windows the same thing.
//
// Two rules. A key is never lost to this: where Windows cannot wrap the lock,
// keys are saved as they always were, and Settings says so. And what cannot be
// unlocked is kept as it is, since it may only be Windows that is slow today.

import { execFileSync } from "node:child_process";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const LOCK_FILE = "keys.lock";

/** Wraps a few bytes so that only the same person on the same PC gets them back. */
export interface Wrapper {
  /** Written into the lock's file, so that one kind is never handed what another wrapped. */
  readonly id: string;
  wrap(plain: Buffer): Buffer;
  /** Throws `Refused` when it was asked and said no, and any other error when it could not be asked. */
  unwrap(wrapped: Buffer): Buffer;
}

/** Windows looked at the lock and will not open it: another account, or another PC. */
export class Refused extends Error {}

/** Base64 goes in and comes out by the pipes, so that no secret is ever part of a command line. */
const SCRIPT = (verb: "Protect" | "Unprotect"): string =>
  [
    "$ErrorActionPreference = 'Stop'",
    "try {",
    "  Add-Type -AssemblyName System.Security",
    "  $in = [Convert]::FromBase64String([Console]::In.ReadToEnd().Trim())",
    `  $out = [Security.Cryptography.ProtectedData]::${verb}($in, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)`,
    "  [Console]::Out.Write('ok ' + [Convert]::ToBase64String($out))",
    "} catch {",
    "  $why = $_.Exception.GetBaseException()",
    "  if ($why -is [Security.Cryptography.CryptographicException]) { [Console]::Out.Write('refused') } else { [Console]::Out.Write('failed ' + $why.Message) }",
    "}",
  ].join("\n");

function askWindows(verb: "Protect" | "Unprotect", bytes: Buffer): Buffer {
  const shell = join(process.env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  let said = "";
  try {
    said = execFileSync(shell, ["-NoProfile", "-NonInteractive", "-Command", SCRIPT(verb)], {
      input: bytes.toString("base64"),
      encoding: "utf8",
      windowsHide: true,
      timeout: 10_000,
      stdio: ["pipe", "pipe", "ignore"],
    }).trim();
  } catch (err) {
    // The error's own words hold the whole script, which tells nobody anything.
    const code = (err as NodeJS.ErrnoException).code;
    throw new Error(`Windows PowerShell did not answer${code ? ` (${code})` : ""}.`);
  }
  if (said.startsWith("ok ")) return Buffer.from(said.slice(3), "base64");
  if (said === "refused") throw new Refused("Windows did not open the lock on the keys.");
  throw new Error(said.replace(/^failed /, "").split("\n")[0]!.slice(0, 200) || "Windows gave no answer.");
}

export const WINDOWS: Wrapper = { id: "windows", wrap: (plain) => askWindows("Protect", plain), unwrap: (wrapped) => askWindows("Unprotect", wrapped) };

/** What this PC has to wrap a lock with. Nothing yet outside Windows. */
export const wrapperHere = (): Wrapper | null => (process.platform === "win32" ? WINDOWS : null);

interface LockFile {
  version: 1;
  /** Which lock this is. Every locked key says which one it was locked with. */
  id: string;
  by: string;
  wrapped: string;
}

const MARK = "locked:1:";
export const isLocked = (kept: string): boolean => kept.startsWith(MARK);

export class KeyLock {
  private readonly path: string;
  private readonly by: Wrapper | null;
  private lock: { id: string; key: Buffer } | undefined;
  private asked = false;
  /** True when Windows said no to the lock that is there: it will not say yes tomorrow either. */
  refused = false;
  /** Why keys cannot be locked or unlocked just now. Empty when they can, or when nobody has asked yet. */
  problem = "";

  /** Nothing is asked of Windows until a key is saved or read, so a PC with no keys never waits for it. */
  constructor(dataDir: string, by: Wrapper | null = wrapperHere()) {
    this.path = join(dataDir, LOCK_FILE);
    this.by = by;
  }

  /** Whether this kind of PC has anything to lock keys with. */
  get possible(): boolean {
    return this.by !== null;
  }

  private open(): void {
    if (this.asked) return;
    this.asked = true;
    if (!this.by || !existsSync(this.path)) return;
    try {
      const file = JSON.parse(readFileSync(this.path, "utf8")) as Partial<LockFile>;
      if (file.version !== 1 || file.by !== this.by.id || !file.id || !file.wrapped) throw new Refused("The lock on the keys is not one this PC made.");
      this.lock = { id: file.id, key: this.by.unwrap(Buffer.from(file.wrapped, "base64")) };
    } catch (err) {
      this.refused = err instanceof Refused || err instanceof SyntaxError;
      this.problem = (err as Error).message;
      console.error(`The saved AI keys could not be unlocked: ${this.problem}`);
    }
  }

  /** Makes a lock where there is none, or where the one there will never open again. That one is set aside, not thrown away. */
  private make(): void {
    if (!this.by || this.lock || (existsSync(this.path) && !this.refused)) return;
    try {
      const key = randomBytes(32);
      const id = randomBytes(4).toString("hex");
      const wrapped = this.by.wrap(key);
      // Tried before anything is locked with it.
      if (!this.by.unwrap(wrapped).equals(key)) throw new Error("Windows did not give the lock back as it was.");
      const file: LockFile = { version: 1, id, by: this.by.id, wrapped: wrapped.toString("base64") };
      writeFileSync(`${this.path}.new`, `${JSON.stringify(file)}\n`, { flush: true });
      if (existsSync(this.path)) renameSync(this.path, `${this.path}.${id}.before`);
      renameSync(`${this.path}.new`, this.path);
      this.lock = { id, key };
      this.refused = false;
      this.problem = "";
    } catch (err) {
      this.problem = (err as Error).message;
      console.error(`AI keys are saved without a lock, because Windows could not make one: ${this.problem}`);
    }
  }

  /** A key as it is to be saved: locked, or as it is where that is not possible. */
  close(key: string): string {
    if (!key || isLocked(key)) return key;
    this.open();
    this.make();
    if (!this.lock) return key;
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.lock.key, iv);
    const body = Buffer.concat([cipher.update(key, "utf8"), cipher.final()]);
    return `${MARK}${this.lock.id}:${Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64")}`;
  }

  /** A key as it was typed. Null when it is locked and cannot be unlocked here. */
  read(kept: string): string | null {
    if (!isLocked(kept)) return kept;
    this.open();
    const [id, text] = kept.slice(MARK.length).split(":");
    if (!this.lock || this.lock.id !== id || !text) return null;
    try {
      const all = Buffer.from(text, "base64");
      const decipher = createDecipheriv("aes-256-gcm", this.lock.key, all.subarray(0, 12));
      decipher.setAuthTag(all.subarray(12, 28));
      return Buffer.concat([decipher.update(all.subarray(28)), decipher.final()]).toString("utf8");
    } catch {
      return null;
    }
  }
}
