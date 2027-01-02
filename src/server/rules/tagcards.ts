// The tags of a world: the cards a tag is given from.
//
// Every world starts with the same set (STARTER_CONDITIONS). A world that
// changes one, writes one of its own or takes one away keeps its whole list,
// and from then on that list is what is offered wherever a tag is given, by
// hand or by the note-taker. A tag somebody already has is not touched: it
// carries the words it was given with.

import { MAX_TAG_CARDS, STARTER_CONDITIONS, type ConditionCard, type TagCardsView } from "../../shared/rules.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { checkConditionInput } from "./conditions.ts";

const KEY = "tag_cards";

const starters = (): ConditionCard[] => STARTER_CONDITIONS.map((c) => ({ ...c }));

function kept(w: WorldDb): ConditionCard[] | null {
  const raw = w.getMeta(KEY);
  if (!raw) return null;
  try {
    const list: unknown = JSON.parse(raw);
    return Array.isArray(list) ? (list as ConditionCard[]) : null;
  } catch {
    return null;
  }
}

/** The cards a tag is given from in this world. */
export function tagCards(w: WorldDb): ConditionCard[] {
  return kept(w) ?? starters();
}

export function tagCardsView(w: WorldDb): TagCardsView {
  const own = kept(w);
  return { cards: own ?? starters(), changed: own !== null };
}

/** One card, checked and put in shape by the same rules as a tag that is given. */
function checked(raw: unknown): ConditionCard {
  const r = (raw ?? {}) as Record<string, unknown>;
  const text = (key: string): string => (typeof r[key] === "string" ? (r[key] as string) : "");
  const c = checkConditionInput({
    name: text("name"),
    rank: text("rank") as ConditionCard["rank"],
    must: text("must"),
    cant: text("cant"),
    endsWhen: text("endsWhen"),
    changes: text("changes"),
    cause: "",
    target: "",
    how: "",
    strength: 2,
    seen: "open",
  });
  return { name: c.name, rank: c.rank, must: c.must, cant: c.cant, endsWhen: c.endsWhen, changes: c.changes };
}

/** Keeps the whole list as it was sent. Throws in plain words if a card cannot be used. */
export function setTagCards(w: WorldDb, raw: unknown): TagCardsView {
  if (!Array.isArray(raw)) throw new UserError("Send the tags as a list.");
  if (raw.length > MAX_TAG_CARDS) throw new UserError(`A world can have ${MAX_TAG_CARDS} tags at most.`);
  const cards = raw.map(checked);
  const names = new Set<string>();
  for (const c of cards) {
    const key = c.name.toLowerCase();
    if (names.has(key)) throw new UserError(`Two tags are called ${c.name}. Give one of them another name.`);
    names.add(key);
  }
  w.setMeta(KEY, JSON.stringify(cards));
  return tagCardsView(w);
}

/** The set every world starts with, back as it was. */
export function resetTagCards(w: WorldDb): TagCardsView {
  w.setMeta(KEY, "");
  return tagCardsView(w);
}
