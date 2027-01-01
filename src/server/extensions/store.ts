// The extensions on this PC: a folder each, beside the worlds and in no backup
// of one. What is in a folder is the files as they came, what the player chose
// for it, what it cost, and whatever the extension asked to have kept.

import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DAY_CAP, EXTENSION_LIMITS, readManifest, type Extension, type Manifest } from "../../shared/extensions.ts";
import { UserError } from "../errors.ts";

interface Kept {
  repo: string;
  commit: string;
  on: boolean;
  day: string;
  asked: number;
  usd: number;
  totalUsd: number;
  dayCap: number;
}

export interface Files {
  /** cerberus.json as it came. */
  manifest: string;
  code: string;
  style: string;
}

const ID = /^[a-z0-9][a-z0-9._-]{0,140}$/;
const today = (now: Date): string => `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;

export class Extensions {
  private readonly dir: string;
  private readonly now: () => Date;

  constructor(dir: string, now: () => Date = () => new Date()) {
    this.dir = dir;
    this.now = now;
  }

  private at(id: string, file = ""): string {
    if (!ID.test(id)) throw new UserError("There is no such extension here.", 404);
    return join(this.dir, id, file);
  }

  private read(id: string, file: string): string {
    try {
      return readFileSync(this.at(id, file), "utf8");
    } catch {
      return "";
    }
  }

  /** Written beside and moved into place, so that a PC that stops halfway leaves the old one. */
  private write(id: string, file: string, text: string): void {
    const to = this.at(id, file);
    writeFileSync(`${to}.new`, text);
    renameSync(`${to}.new`, to);
  }

  private kept(id: string): Kept {
    let raw: Partial<Kept> = {};
    try {
      raw = JSON.parse(this.read(id, "kept.json")) as Partial<Kept>;
    } catch {
      // As for one just put in.
    }
    const num = (v: unknown, usual: number): number => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : usual);
    const day = today(this.now());
    const same = raw.day === day;
    return { repo: raw.repo ?? "", commit: raw.commit ?? "", on: raw.on === true, day, asked: same ? num(raw.asked, 0) : 0, usd: same ? num(raw.usd, 0) : 0, totalUsd: num(raw.totalUsd, 0), dayCap: Math.min(DAY_CAP.most, num(raw.dayCap, DAY_CAP.usual)) };
  }

  get(id: string): Extension | null {
    const manifest = readManifest(this.read(id, "cerberus.json"));
    if ("why" in manifest) return null;
    const k = this.kept(id);
    return { ...manifest, id, repo: k.repo, commit: k.commit, on: k.on, today: { asked: k.asked, usd: k.usd }, totalUsd: k.totalUsd, dayCap: k.dayCap, stamp: String(Math.round(statSync(this.at(id, "cerberus.json")).mtimeMs)) };
  }

  /** The one of that name, or a refusal. */
  need(id: string): Extension {
    const found = this.get(id);
    if (!found) throw new UserError("There is no such extension here.", 404);
    return found;
  }

  list(): Extension[] {
    if (!existsSync(this.dir)) return [];
    return readdirSync(this.dir)
      .filter((id) => ID.test(id))
      .map((id) => this.get(id))
      .filter((x) => x !== null)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  idFor(repo: string, manifest: Manifest): string {
    const from = repo ? repo.replace("/", "--") : `here--${manifest.name.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "extension"}`;
    return from.toLowerCase();
  }

  /** Puts one in, or a newer one over the old: what the player chose, what it cost and what it kept stay. */
  put(files: Files, from: { repo: string; commit: string }): Extension {
    const manifest = readManifest(files.manifest);
    if ("why" in manifest) throw new UserError(manifest.why);
    if (files.code.length > EXTENSION_LIMITS.code || files.style.length > EXTENSION_LIMITS.style) throw new UserError("Its files are larger than an extension may be.");
    const id = this.idFor(from.repo, manifest);
    const was = this.get(id);
    mkdirSync(this.at(id), { recursive: true });
    this.write(id, "code.js", files.code);
    this.write(id, "style.css", files.style);
    this.write(id, "kept.json", JSON.stringify({ ...this.kept(id), ...from, on: was ? was.on : true }));
    // Last, since it is what makes the folder one that counts.
    this.write(id, "cerberus.json", files.manifest);
    return this.need(id);
  }

  change(id: string, to: { on?: boolean; dayCap?: number }): Extension {
    this.need(id);
    const k = this.kept(id);
    if (to.on !== undefined) k.on = to.on;
    if (to.dayCap !== undefined && Number.isFinite(to.dayCap)) k.dayCap = Math.min(DAY_CAP.most, Math.max(0, to.dayCap));
    this.write(id, "kept.json", JSON.stringify(k));
    return this.need(id);
  }

  spent(id: string, usd: number | null): void {
    if (!this.get(id)) return;
    const k = this.kept(id);
    k.asked += 1;
    k.usd += usd ?? 0;
    k.totalUsd += usd ?? 0;
    this.write(id, "kept.json", JSON.stringify(k));
  }

  remove(id: string): void {
    this.need(id);
    rmSync(this.at(id), { recursive: true, force: true });
  }

  code(id: string): { code: string; style: string } {
    this.need(id);
    return { code: this.read(id, "code.js"), style: this.read(id, "style.css") };
  }

  saved(id: string): unknown {
    try {
      return JSON.parse(this.read(id, "saved.json"));
    } catch {
      return null;
    }
  }

  save(id: string, value: unknown): void {
    this.need(id);
    const text = JSON.stringify(value ?? null);
    if (text.length > EXTENSION_LIMITS.saved) throw new UserError("That is more than an extension may keep.", 413);
    this.write(id, "saved.json", text);
  }
}
