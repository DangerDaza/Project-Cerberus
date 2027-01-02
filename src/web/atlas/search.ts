// Looking through the whole Atlas at once.
//
// It asks the server for nothing but what the chapters themselves are given,
// so what is sealed is not in it and cannot be found. And it holds back what
// a chapter shows only to whoever opens it: what is really so behind a
// rumour, the steps of a plot that have not happened, the Knives written on
// people, and what a person wants or hides.

import { withoutEnemies } from "../../shared/enemies.ts";
import type { LoreBookView } from "../../shared/lore.ts";
import type { WorldDetail } from "../../shared/types.ts";
import { api } from "../api.ts";
import { href } from "../App.tsx";
import { loreApi } from "../lore/api.ts";
import { chapterWord, type Chapter } from "./chapters.ts";

export interface AtlasFind {
  /** What it is called, or the line itself when it has no name. */
  name: string;
  /** The chapter it is in. */
  where: string;
  text: string;
  to: string;
  /** Words it is found by and does not show. */
  also?: string;
}

/** The most that is listed at once. */
const MOST = 40;

export async function readAtlas(world: WorldDetail, storyId: number | null): Promise<AtlasFind[]> {
  const at = world.id;
  const quiet = <T>(work: Promise<T>, none: T): Promise<T> => work.catch(() => none);
  const [memory, moves, rumours, web, lore, quests, heard] = await Promise.all([
    quiet(api.memory(at).then((m) => m.facts.filter((f) => !f.ended)), []),
    quiet(api.moves(at), null),
    quiet(api.rumours(at).then((r) => r.rumours), []),
    quiet(api.web(at), null),
    quiet(loreApi.view(at).then((v) => Promise.all(v.books.map((b) => quiet<LoreBookView | null>(loreApi.book(at, b.id), null)))), []),
    storyId === null ? [] : quiet(api.quests(at, storyId).then((q) => q.quests), []),
    storyId === null ? [] : quiet(api.heard(at, storyId).then((h) => h.heard), []),
  ]);
  const nameOf = (id: number): string => world.people.find((p) => p.id === id)?.name ?? "Someone";
  const find = (id: Chapter["id"], to: string, name: string, text = "", also = ""): AtlasFind => ({ name, where: chapterWord(id), text, to, also });
  // What is on a character's own page, under the name of the tab it is on.
  const onPage = (where: string, to: string, name: string, text = "", also = ""): AtlasFind => ({ name, where, text, to, also });
  const pageOf = (name: string, tab: string): string => {
    const person = world.people.find((p) => p.name === name);
    return person ? href.person(at, person.id, tab) : page("people");
  };
  const page = (id: Extract<Chapter, { of: "world" }>["id"]): string => href.world(at, id);
  const memoryAt = storyId === null ? page("memory") : href.story(at, storyId, "memory");
  return [
    ...withoutEnemies(world.people).map((p) => find("people", page("people"), p.name, p.summary, p.look)),
    ...world.places.map((p) => find("places", page("places"), p.name, p.description, p.area)),
    ...(web?.items ?? []).map((i) => {
      const held = web!.bonds.find((b) => !b.ended && (b.type === "HOLDS") && (b.from.name === i.name || b.to.name === i.name));
      const who = held ? (held.from.name === i.name ? held.to.name : held.from.name) : "";
      return onPage("Inventory", pageOf(who, "inventory"), i.name, who ? `With ${who}` : "");
    }),
    ...(web?.factions ?? []).map((f) => find("web", page("web"), f.name, f.about)),
    ...(web?.deaths ?? []).map((d) => find("revenge", page("revenge"), d.who.name, d.how)),
    ...quests.map((q) => onPage("Quests", href.you(at, storyId!, "quests"), q.text, q.state === "open" ? "Open" : "Over", q.aboutIds.map(nameOf).join(" "))),
    ...heard.map((h) => onPage("What you were told", href.person(at, h.saidById, "told"), h.claim, `Said by ${nameOf(h.saidById)}`)),
    ...(moves?.happenings ?? []).filter((h) => h.state === "true").map((h) => find("happened", page("happened"), h.what, [h.who, h.where].filter(Boolean).join(", "))),
    ...(moves?.plots ?? []).map((p) => find("plots", page("plots"), p.title, `Behind it: ${p.who}`, p.steps.slice(0, p.state === "waiting" ? p.done - 1 : p.done).map((s) => s.what).join(" "))),
    ...rumours.map((r) => find("talk", page("talk"), r.about, r.versions[0]?.text ?? "")),
    ...lore.flatMap((b) => (b ? b.entries.map((e) => find("lore", href.lore(at, b.book.id, e.id), e.title || e.keys.join(", ") || "An entry with no name", b.book.name, `${e.keys.join(" ")} ${e.content}`)) : [])),
    ...memory.map((f) => find("memory", memoryAt, f.text, "", `${f.about.join(" ")} ${f.foundBy.join(" ")}`)),
  ];
}

const plain = (s: string): string =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();

/** What holds every word that was typed: first what is called that, then what says it. */
export function findIn(all: readonly AtlasFind[], typed: string): AtlasFind[] {
  const words = plain(typed).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const rank = (f: AtlasFind): number => {
    const name = plain(f.name);
    if (words.every((w) => name.includes(w))) return name.startsWith(words[0]!) ? 0 : 1;
    const said = plain(`${f.name} ${f.text} ${f.also ?? ""}`);
    return words.every((w) => said.includes(w)) ? 2 : 3;
  };
  return all
    .map((f, i) => ({ f, i, r: rank(f) }))
    .filter((x) => x.r < 3)
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .slice(0, MOST)
    .map((x) => x.f);
}

/** The chapters themselves, by their names and the other words for them. */
export function chaptersNamed<T extends Chapter>(chapters: readonly T[], typed: string): T[] {
  const words = plain(typed).split(/\s+/).filter(Boolean);
  return chapters.filter((c) => words.every((w) => w.length > 1 && plain(`${c.word} ${c.also ?? ""}`).includes(w)));
}
