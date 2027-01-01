// The addresses of extensions. They are called by the Cerberus page, never by
// an extension: a frame has no way to any address (frame.ts).

import type { Context, Hono } from "hono";
import { EXTENSION_LIMITS, readManifest, repoIn, type Extension, type Offered } from "../../shared/extensions.ts";
import { makeConnector } from "../ai/connect.ts";
import { aiOptions } from "../ai/inforce.ts";
import { estimateCostUsd } from "../ai/pricing.ts";
import type { AppDb } from "../db/appdb.ts";
import { UserError } from "../errors.ts";
import { linksJob } from "../links/web.ts";
import { logAs } from "../promptlog.ts";
import { FRAME_RULES, framePage } from "./frame.ts";
import { GitHub } from "./github.ts";
import type { Extensions } from "./store.ts";

type Body = Record<string, unknown>;
const str = (b: Body, key: string, most: number): string => (typeof b[key] === "string" ? (b[key] as string).slice(0, most) : "");

export function extensionRoutes(hono: Hono, d: { app: AppDb; store: Extensions; github?: GitHub; body: (c: Context) => Promise<Body> }): void {
  const github = d.github ?? new GitHub();
  const asking = new Set<string>();
  const list = (c: Context): Response => c.json({ extensions: d.store.list() });
  const repoOf = (b: Body): string => {
    const repo = repoIn(str(b, "repo", 400));
    if (!repo) throw new UserError("That is not a link to a repository on GitHub. It looks like https://github.com/someone/something.");
    return repo;
  };

  hono.get("/api/extensions", list);

  /** Looks for them on GitHub. Nobody has looked at what it finds. */
  hono.get("/api/extensions/find", async (c) => c.json({ found: await github.find() }));

  /** What a link leads to, before anything is put in. */
  hono.post("/api/extensions/look", async (c) => {
    const repo = repoOf(await d.body(c));
    const { manifest, commit } = await github.look(repo);
    const was = d.store.get(d.store.idFor(repo, manifest));
    return c.json({ manifest, repo, commit, here: was ? { version: was.version, newUses: manifest.uses.filter((u) => !was.uses.includes(u)) } : null } satisfies Offered);
  });

  /** Puts in exactly the version that was shown. */
  hono.post("/api/extensions", async (c) => {
    const b = await d.body(c);
    const repo = repoOf(b);
    const commit = str(b, "commit", 40);
    d.store.put(await github.files(repo, commit), { repo, commit });
    return list(c);
  });

  /** One from files on this PC, for whoever is making one. */
  hono.post("/api/extensions/files", async (c) => {
    const b = await d.body(c);
    const files = { manifest: str(b, "manifest", EXTENSION_LIMITS.manifest), code: str(b, "code", EXTENSION_LIMITS.code + 1), style: str(b, "style", EXTENSION_LIMITS.style + 1) };
    const manifest = readManifest(files.manifest);
    if ("why" in manifest) throw new UserError(manifest.why);
    d.store.put(files, { repo: "", commit: "" });
    return list(c);
  });

  const one = (c: Context): Extension => d.store.need(c.req.param("id") ?? "");

  hono.put("/api/extensions/:id", async (c) => {
    const b = await d.body(c);
    d.store.change(one(c).id, { ...(typeof b.on === "boolean" ? { on: b.on } : {}), ...(typeof b.dayCap === "number" ? { dayCap: b.dayCap } : {}) });
    return list(c);
  });

  hono.delete("/api/extensions/:id", (c) => {
    d.store.remove(one(c).id);
    return list(c);
  });

  /** The page it runs in. Opened by itself it is as closed off as it is in its frame. */
  hono.get("/api/extensions/:id/frame", (c) => {
    const ext = one(c);
    if (!ext.on) throw new UserError("That extension is switched off.", 409);
    const { code, style } = d.store.code(ext.id);
    c.header("Content-Security-Policy", FRAME_RULES);
    c.header("X-DNS-Prefetch-Control", "off");
    return c.html(framePage(code, style));
  });

  hono.get("/api/extensions/:id/saved", (c) => c.json({ value: d.store.saved(one(c).id) }));

  hono.put("/api/extensions/:id/saved", async (c) => {
    d.store.save(one(c).id, (await d.body(c)).value);
    return c.json({ ok: true });
  });

  /**
   * An extension's own question to an AI. It names no AI and no address: the
   * one that does the helpers' work answers, and Cerberus adds the key. One at
   * a time, and only while it is inside its limit for the day.
   */
  hono.post("/api/extensions/:id/ask", async (c) => {
    const ext = one(c);
    const b = await d.body(c);
    if (!ext.on || !ext.uses.includes("ai")) throw new UserError(`${ext.name} may not ask an AI anything.`, 403);
    const text = str(b, "text", EXTENSION_LIMITS.ask + 1);
    const system = str(b, "system", EXTENSION_LIMITS.ask + 1);
    if (!text.trim()) throw new UserError("There is nothing to ask.");
    if (text.length + system.length > EXTENSION_LIMITS.ask) throw new UserError("That is more than an extension may send at once.", 413);
    if (ext.today.usd >= ext.dayCap || ext.today.asked >= EXTENSION_LIMITS.perDay) throw new UserError(`${ext.name} has reached its limit for today. The limit is in Settings, under Extensions.`, 429);
    if (asking.has(ext.id)) throw new UserError("It is still waiting for its last answer. One question at a time.", 429);
    const job = linksJob(d.app);
    if (!job) throw new UserError("No AI is set up to answer. Add a connection in Settings.", 409);
    asking.add(ext.id);
    try {
      const prompt = { system: system.trim() ? [{ label: `From the extension ${ext.name}`, text: system }] : [], messages: [{ role: "user" as const, parts: [{ label: `From the extension ${ext.name}`, text }] }] };
      const result = await makeConnector(job.row).stream({ prompt, model: job.model, effort: job.effort, maxTokens: 2000, signal: c.req.raw.signal, options: aiOptions(job.kind), ...logAs(null, null, "extension") }, () => {});
      const cost = estimateCostUsd(result.model || job.model, result.usage);
      d.store.spent(ext.id, cost);
      if (cost) d.app.addCost(cost);
      if (result.problem) throw new UserError("The AI gave no answer that could be used.", 502);
      return c.json({ text: result.text });
    } finally {
      asking.delete(ext.id);
    }
  });
}
