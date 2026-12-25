// The rule book's addresses. They only ever read: nothing here changes a world
// or a story, and no AI is asked anything.
//
//   GET /api/rulebook                 what the book is, its credit line and its chapters
//   GET /api/rulebook/search?q=...    look something up (kind= and limit= narrow it)
//   GET /api/rulebook/entries?kind=   every spell, creature, magic item ... of one kind
//   GET /api/rulebook/entry?id=       one of them, with its text
//   GET /api/rulebook/section?id=     one heading of the book, with what is under it

import type { Hono } from "hono";
import type { RuleKind } from "../../shared/rulebook.ts";
import { UserError } from "../play.ts";
import { RULE_KINDS, srd, type Rulebook } from "./library.ts";

function kindOf(value: string | undefined, withSection: boolean): RuleKind | "section" | undefined {
  if (!value) return undefined;
  if (withSection && value === "section") return "section";
  const kind = RULE_KINDS.find((k) => k === value);
  if (!kind) throw new UserError(`"${value}" is not a kind of thing in the rule book. The kinds are: ${RULE_KINDS.join(", ")}.`);
  return kind;
}

export function addRulebookRoutes(hono: Hono, book: () => Rulebook = srd): void {
  hono.get("/api/rulebook", (c) => c.json(book().info()));

  hono.get("/api/rulebook/search", (c) => {
    const q = c.req.query("q") ?? "";
    if (q.length > 200) throw new UserError("That is too long to look up.");
    const limit = Number(c.req.query("limit") ?? 20);
    if (!Number.isFinite(limit)) throw new UserError('"limit" should be a number.');
    return c.json(book().search(q, { kind: kindOf(c.req.query("kind"), true), limit }));
  });

  hono.get("/api/rulebook/entries", (c) => {
    const kind = kindOf(c.req.query("kind"), false);
    if (!kind || kind === "section") throw new UserError(`Say which kind: ${RULE_KINDS.join(", ")}.`);
    return c.json(book().ofKind(kind));
  });

  hono.get("/api/rulebook/entry", (c) => {
    const view = book().entry(c.req.query("id") ?? "");
    if (!view) throw new UserError("The rule book has nothing by that name.", 404);
    return c.json(view);
  });

  hono.get("/api/rulebook/section", (c) => {
    const view = book().section(c.req.query("id") ?? "");
    if (!view) throw new UserError("The rule book has no such section.", 404);
    return c.json(view);
  });
}
