// Fetching an extension from GitHub, and finding them by their topic. Only
// when the player presses for it, and only these two addresses: nothing is
// looked up by itself, and nothing about this PC or its player goes along.

import { EXTENSION_LIMITS, MANIFEST, readManifest, TOPIC, type Found, type Manifest } from "../../shared/extensions.ts";
import { UserError } from "../errors.ts";
import type { Files } from "./store.ts";

const API = "https://api.github.com";
const RAW = "https://raw.githubusercontent.com";

export type Fetch = (url: string, init: { headers: Record<string, string>; signal: AbortSignal; redirect: "error" | "follow" }) => Promise<Response>;

export class GitHub {
  private readonly fetch: Fetch;
  constructor(fetchFn: Fetch = (url, init) => fetch(url, init)) {
    this.fetch = fetchFn;
  }

  private async get(url: string, accept: string, most: number, missing: string): Promise<string> {
    let res: Response;
    try {
      res = await this.fetch(url, { headers: { accept, "user-agent": "Cerberus" }, signal: AbortSignal.timeout(20_000), redirect: "follow" });
    } catch {
      throw new UserError("GitHub could not be reached. Is this PC online?", 502);
    }
    if (res.status === 404 || res.status === 422) throw new UserError(missing, 404);
    if (res.status === 403 || res.status === 429) throw new UserError("GitHub wants fewer questions from this address just now. Try again in an hour.", 429);
    if (!res.ok) throw new UserError(`GitHub answered with ${res.status}. Try again later.`, 502);
    const reader = res.body?.getReader();
    if (!reader) return "";
    const parts: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > most) {
        await reader.cancel();
        throw new UserError("One of its files is larger than an extension may be.", 413);
      }
      parts.push(value);
    }
    return Buffer.concat(parts).toString("utf8");
  }

  /** What stands in a repository right now, with the exact version it was read at. */
  async look(repo: string): Promise<{ manifest: Manifest; text: string; commit: string }> {
    const commit = (await this.get(`${API}/repos/${repo}/commits/HEAD`, "application/vnd.github.sha", 200, `There is no repository "${repo}" on GitHub that anyone may read.`)).trim();
    if (!/^[0-9a-f]{40}$/.test(commit)) throw new UserError("GitHub gave no version for that repository. Try again later.", 502);
    return { ...(await this.manifestAt(repo, commit)), commit };
  }

  private async manifestAt(repo: string, commit: string): Promise<{ manifest: Manifest; text: string }> {
    const text = await this.get(`${RAW}/${repo}/${commit}/${MANIFEST}`, "*/*", EXTENSION_LIMITS.manifest, `"${repo}" is not a Cerberus extension: it has no ${MANIFEST}.`);
    const manifest = readManifest(text);
    if ("why" in manifest) throw new UserError(manifest.why);
    return { manifest, text };
  }

  /** Its files at exactly the version that was shown. */
  async files(repo: string, commit: string): Promise<Files> {
    if (!/^[0-9a-f]{40}$/.test(commit)) throw new UserError("That is not a version of a repository.");
    const { manifest, text } = await this.manifestAt(repo, commit);
    const file = (path: string, most: number): Promise<string> => this.get(`${RAW}/${repo}/${commit}/${path}`, "*/*", most, `Its ${MANIFEST} names "${path}", and there is no such file.`);
    const [code, style] = await Promise.all([file(manifest.code, EXTENSION_LIMITS.code), manifest.style ? file(manifest.style, EXTENSION_LIMITS.style) : ""]);
    return { manifest: text, code, style };
  }

  async find(): Promise<Found[]> {
    const text = await this.get(`${API}/search/repositories?q=topic:${TOPIC}&sort=stars&per_page=50`, "application/vnd.github+json", 3_000_000, "GitHub found nothing.");
    const items = (JSON.parse(text) as { items?: unknown }).items;
    return (Array.isArray(items) ? (items as Record<string, unknown>[]) : []).flatMap((r) =>
      typeof r.full_name === "string" && /^[\w.-]+\/[\w.-]+$/.test(r.full_name) ? [{ repo: r.full_name, about: typeof r.description === "string" ? r.description.slice(0, 300) : "", stars: Number(r.stargazers_count) || 0, updated: typeof r.pushed_at === "string" ? r.pushed_at : "" }] : [],
    );
  }
}
