// The reader of links: what an AI is asked, and what is believed of its
// answer. It is asked twice over. Once before play, about what is written on
// the world's pages; and after each reply, about what that reply changed.
//
// The AI reports, the code decides, as with the note-taker: every link needs a
// quote that is really in what was read, both ends must be people, places or
// factions the world has (a faction may be new), and a kind must be one of
// ours. It is given nothing sealed and none of the player's private notes, so
// nothing it reports can give one away.

import { BOND_KINDS, LINK_LIMITS, kindInfo, type BondType } from "../../shared/links.ts";
import { containsQuote, flatten } from "../../shared/quote.ts";
import type { Prompt } from "../ai/types.ts";
import { edited } from "../edited.ts";
import { passageSection, peopleSection, sourceOf, type PassagePiece } from "../memory/notetaker.ts";
import { tidy } from "./bonds.ts";
import { NEW_PLACE_RULES, NEW_PLACE_RULES_LABEL, placeCalled, readNewPlaces, type FoundPlace } from "./newplaces.ts";

export const LINK_RULES_LABEL = "The rules for keeping links";
export const LINK_START_RULES_LABEL = "The rules for a world's first links";

const KINDS_TEXT = `# The kinds

Between two people ("who" and "to" are both people):
- family: related by blood or marriage. Say how in "words": "older sister", "nephew by marriage".
- partner: married, engaged or together.
- loves: loves them, whether or not it is returned.
- friend
- protects: has taken it on to look after them.
- serves: works for them or answers to them.
- owes: money, a favour, their life. Say what in "words".
- trusts, distrusts, fears
- rival: they want the same thing. enemy: they wish each other harm.
- knows: they have met and are nothing more to each other yet. Leave it out when any other kind fits.
Between a person and a faction (a guild, a gang, a family firm, a crew, a council, a temple):
- member, leads, against
Between a person and a place:
- lives, works, owns
Between two factions:
- allied, against, part (the first is part of the second)
Between a faction and a place:
- seat, rules

A link is read from "who" to "to": in {"who":"Edda","kind":"serves","to":"Bram"} Edda works for Bram. In "words" you may say in up to eight words what the kind leaves out, as seen from "who": "his younger sister", "owes her three crowns". Leave it empty when there is nothing to add.`;

export const LINK_RULES = `You keep the web of a long-running story: who is what to whom, who belongs where, who has what on them, and who has died. You are shown what already stands for the people in the passage, and then the new passage. Report only what the passage adds or ends. A program lays your report over what it holds, so whatever you leave out stays exactly as it was.

Most passages change nothing here. When nothing changed, an empty report is the right report.

# What counts

Only what the passage itself shows to be so. Not what someone merely claims, boasts, suspects, threatens or hopes: if Edda says that Bram is her brother and nothing bears it out, that is not a link yet. A mood is not a link either: one sharp answer does not make a rival, and one kind word does not make a friend. Report a change between two people when it will still be so tomorrow.

# Quotes

Every item needs a quote: one unbroken run of words, at least two, copied from the passage letter for letter, in which it can be seen. Copy them, do not tidy them. An item whose quote is not in the passage is thrown away, however true it is.

${KINDS_TEXT}

# What the answer holds

"links": links that are new with this passage. When what two people are to each other changes from one kind to another, report the new one here and the old one under "ended".
"ended": links that stood before and are over: a partner who left, a debt that was paid, someone thrown out of a guild. Use "who", "kind" and "to" exactly as they are listed.
"things": something a person now has that they did not have before, or that the passage shows on them for the first time, the player's character too. Weapons, tools, clothes worth naming, keys, letters, money in a purse, a horse. "how" is wields (in hand, or the weapon they fight with), wears, carries or owns (theirs, but not on them). "sort" is the one plain word for what it is: "Old Bitter, her grandfather's mace" is a mace. Never something they only touch or use where it stands, such as a chair, a cup or a door.
"gone": something a person had and no longer has: lost, broken, used up, given away, taken. If someone else has it now, name them under "to"; do not report it again under "things".
"deaths": someone who dies in the passage, or whose death the passage shows beyond doubt. "by" is who killed them, only when the passage shows it, and otherwise empty. "how" is a few words. Someone hurt, missing or only said to be dead has not died.

Use only people from the list, by their names as listed. Places as listed. A faction may be new: name it as the passage does.

# The answer

Answer with one JSON object and nothing else. Leave out whatever is empty.

{"links":[{"who":"","kind":"","to":"","words":"","quote":""}],"ended":[{"who":"","kind":"","to":"","quote":""}],"things":[{"who":"","item":"","sort":"","how":"","quote":""}],"gone":[{"who":"","item":"","to":"","quote":""}],"deaths":[{"who":"","by":"","how":"","quote":""}]}`;

export const LINK_START_RULES = `You are shown everything that is written about a world before a story is told in it: its people, its places, and its lore. Work out how all of it hangs together: who is what to whom, who belongs to which faction, who lives and works where, and what people carry.

# What counts

Only what is written, or what follows from it without a doubt. If a card says "Edda keeps the books for her brother Bram", then Edda is family of Bram and also works for him. Never fill a gap with what would make a good story. If the text only hints, leave it out: the story will show it.

Go through the people one by one, and for each look for every other name on the pages. A link that is written on one person's page and not on the other's is still a link.

# Quotes

Every item needs a quote: one unbroken run of words, at least two, copied from the text letter for letter, that shows it. Copy them, do not tidy them. An item whose quote is not in the text is thrown away.

${KINDS_TEXT}

# What the answer holds

"factions": every group of people that acts together and that the text names, with one sentence on what it is.
"links": every link, as above.
"things": what someone is said to have on them or to own, when it is worth naming: a weapon, a tool of their trade, a horse, an heirloom. "how" is wields, wears, carries or owns. "sort" is the one plain word for what it is: "Old Bitter, her grandfather's mace" is a mace.

Use people and places by their names as listed.

# The answer

Answer with one JSON object and nothing else. Leave out whatever is empty.

{"factions":[{"name":"","about":""}],"links":[{"who":"","kind":"","to":"","words":"","quote":""}],"things":[{"who":"","item":"","sort":"","how":"","quote":""}]}`;

// ---- what is asked ------------------------------------------------------------------------

export interface LinksInput {
  people: { id: number; name: string }[];
  playerId: number;
  places: { id: number; name: string; formerly?: readonly string[] }[];
  /** Where the scene is, with what that is in. Given when places the story makes up are asked for too. */
  newPlaces?: { at: string };
  factions: { id: number; name: string }[];
  /** What stands for whoever is in the passage, one line each. */
  standing: string[];
  passage: PassagePiece[];
}

export function buildLinksPrompt(input: LinksInput): Prompt {
  const sections = [
    peopleSection(input),
    input.places.length > 0 ? `# Places\n${input.places.map((p) => `- ${p.name}`).join("\n")}` : "",
    input.factions.length > 0 ? `# Factions\n${input.factions.map((f) => `- ${f.name}`).join("\n")}` : "",
    `# What already stands\n${input.standing.length > 0 ? input.standing.map((l) => `- ${l}`).join("\n") : "Nothing yet for the people in this passage."}`,
    input.newPlaces?.at ? `# Where the scene is\n${input.newPlaces.at}` : "",
    passageSection(input),
  ].filter(Boolean);
  return {
    system: [
      { label: LINK_RULES_LABEL, text: edited("links", LINK_RULES), cache: true },
      ...(input.newPlaces ? [{ label: NEW_PLACE_RULES_LABEL, text: edited("newplaces", NEW_PLACE_RULES), cache: true }] : []),
    ],
    messages: [{ role: "user", parts: [{ label: "The passage", text: sections.join("\n\n") }] }],
  };
}

export interface StartInput {
  people: { name: string; text: string }[];
  places: { name: string; text: string }[];
  world: string;
  lore: string[];
  standing: string[];
}

export function buildLinkStartPrompt(input: StartInput): Prompt {
  const text = [
    `# The world\n${input.world}`,
    `# People\n${input.people.map((p) => `## ${p.name}\n${p.text}`).join("\n\n")}`,
    input.places.length > 0 ? `# Places\n${input.places.map((p) => `## ${p.name}\n${p.text}`).join("\n\n")}` : "",
    input.lore.length > 0 ? `# Lore\n${input.lore.join("\n\n")}` : "",
    input.standing.length > 0 ? `# Links that are already kept, and need no report\n${input.standing.map((l) => `- ${l}`).join("\n")}` : "",
    "Work out the links.",
  ]
    .filter(Boolean)
    .join("\n\n");
  return {
    system: [{ label: LINK_START_RULES_LABEL, text: edited("linkstart", LINK_START_RULES), cache: true }],
    messages: [{ role: "user", parts: [{ label: "The world", text }] }],
  };
}

// ---- what is believed ---------------------------------------------------------------------

/** One end as the answer named it: someone or somewhere the world has, or a faction or a place it may not have yet. */
export type NamedEnd = { kind: "person" | "place" | "faction"; id: number } | { kind: "faction" | "place"; name: string };

export interface FoundLink {
  type: BondType;
  kind: string;
  from: NamedEnd;
  to: NamedEnd;
  words: string;
  quote: string;
  messageId: number | null;
}

export interface FoundLinks {
  /** Places the world does not have. Not all of them are kept: see newplaces.ts. */
  places: FoundPlace[];
  factions: { name: string; about: string }[];
  links: FoundLink[];
  ended: Omit<FoundLink, "words">[];
  things: { personId: number; name: string; sort: string; how: string; quote: string; messageId: number | null }[];
  gone: { personId: number; name: string; toId: number | null; quote: string; messageId: number | null }[];
  deaths: { personId: number; byId: number | null; how: string; quote: string; messageId: number | null }[];
}

const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x)) : []);

export function parse(answer: string): Record<string, unknown> | null {
  const from = answer.indexOf("{");
  const to = answer.lastIndexOf("}");
  if (from < 0 || to <= from) return null;
  const body = answer.slice(from, to + 1);
  for (const candidate of [body, body.replace(/,\s*([}\]])/g, "$1")]) {
    try {
      const v: unknown = JSON.parse(candidate);
      if (typeof v === "object" && v !== null && !Array.isArray(v)) return v as Record<string, unknown>;
    } catch {
      // Try the next form.
    }
  }
  return null;
}

const bare = (name: string): string => flatten(name).replace(/^the /, "");

/** The sort of link a kind makes between these two ends, or null when it makes none. */
function typeOf(from: NamedEnd, to: NamedEnd, kind: string): BondType | null {
  const type = (Object.keys(BOND_KINDS) as BondType[]).find((t) => {
    const ends: Record<BondType, string> = { TIE: "person person", MEMBER: "person faction", HOME: "person place", HOLDS: "person item", SIDE: "faction faction", SEAT: "faction place" };
    return ends[t] === `${from.kind} ${to.kind}`;
  });
  return type && kindInfo(type, kind) ? type : null;
}

/**
 * What is believed of an answer. Null when it cannot be read at all. `quoteIn`
 * says where a quote was found: the message, null for a page of the world, or
 * undefined for nowhere.
 */
function read(
  answer: string,
  have: { people: { id: number; name: string }[]; places: LinksInput["places"]; factions: { id: number; name: string }[] },
  quoteIn: (quote: string) => number | null | undefined,
  newIn?: string,
): FoundLinks | null {
  const raw = parse(answer);
  if (!raw) return null;
  const found: FoundLinks = { places: [], factions: [], links: [], ended: [], things: [], gone: [], deaths: [] };

  const person = (v: unknown): number | null => {
    const name = bare(tidy(v, LINK_LIMITS.name));
    if (!name) return null;
    const whole = have.people.find((p) => bare(p.name) === name);
    if (whole) return whole.id;
    const first = have.people.filter((p) => bare(p.name).split(" ")[0] === name);
    return first.length === 1 ? first[0]!.id : null;
  };
  const end = (v: unknown, faction: boolean): NamedEnd | null => {
    const name = tidy(v, LINK_LIMITS.name);
    const id = person(name);
    if (id !== null) return { kind: "person", id };
    const place = have.places.find((p) => bare(p.name) === bare(name)) ?? (faction ? undefined : placeCalled(have.places, name));
    const known = have.factions.find((f) => bare(f.name) === bare(name));
    // A guild can be a place's name as well; which is meant, the kind of link says.
    if (known && (faction || !place)) return { kind: "faction", id: known.id };
    if (place && !(faction && !known && found.factions.some((f) => bare(f.name) === bare(name)))) return { kind: "place", id: place.id };
    const fresh = faction ? undefined : placeCalled(found.places, name);
    if (fresh) return { kind: "place", name: fresh.name };
    return name && faction && !/[[\]{}]/.test(name) ? { kind: "faction", name } : null;
  };
  const quoted = (v: unknown): { quote: string; messageId: number | null } | null => {
    const quote = tidy(v, LINK_LIMITS.quote);
    const at = quote ? quoteIn(quote) : undefined;
    return at === undefined ? null : { quote, messageId: at };
  };

  if (newIn !== undefined) found.places = readNewPlaces(list(raw.places).slice(0, 40), have, newIn, quoted);

  for (const f of list(raw.factions).slice(0, 40)) {
    const name = tidy(f.name, LINK_LIMITS.name);
    // Someone's name is never a faction's.
    if (name && person(name) === null && !/[[\]{}]/.test(name)) found.factions.push({ name, about: tidy(f.about, LINK_LIMITS.about) });
  }

  const FACTION_FROM = new Set(["allied", "against", "part", "seat", "rules"]);
  const FACTION_TO = new Set(["member", "leads", "against", "allied", "part"]);
  const linkOf = (l: Record<string, unknown>): Omit<FoundLink, "words"> | null => {
    const kind = tidy(l.kind, 20).toLowerCase();
    const from = end(l.who, FACTION_FROM.has(kind));
    const to = end(l.to, FACTION_TO.has(kind));
    const at = quoted(l.quote);
    if (!from || !to || !at) return null;
    const type = typeOf(from, to, kind);
    if (!type || ("id" in from && "id" in to && from.kind === to.kind && from.id === to.id)) return null;
    return { type, kind, from, to, ...at };
  };
  for (const l of list(raw.links).slice(0, 200)) {
    const link = linkOf(l);
    if (link) found.links.push({ ...link, words: tidy(l.words, LINK_LIMITS.words) });
  }
  for (const l of list(raw.ended).slice(0, 30)) {
    const link = linkOf(l);
    if (link) found.ended.push(link);
  }
  for (const t of list(raw.things).slice(0, 100)) {
    const personId = person(t.who);
    const name = tidy(t.item, LINK_LIMITS.name);
    const at = quoted(t.quote);
    if (personId === null || !name || !at) continue;
    found.things.push({ personId, name, sort: tidy(t.sort, 60).toLowerCase(), how: tidy(t.how, 20).toLowerCase(), ...at });
  }
  for (const t of list(raw.gone).slice(0, 30)) {
    const personId = person(t.who);
    const name = tidy(t.item, LINK_LIMITS.name);
    const at = quoted(t.quote);
    if (personId === null || !name || !at) continue;
    const toId = person(t.to);
    found.gone.push({ personId, name, toId: toId === personId ? null : toId, ...at });
  }
  for (const d of list(raw.deaths).slice(0, 10)) {
    const personId = person(d.who);
    const at = quoted(d.quote);
    if (personId === null || !at || found.deaths.some((x) => x.personId === personId)) continue;
    const byId = person(d.by);
    found.deaths.push({ personId, byId: byId === personId ? null : byId, how: tidy(d.how, 160), ...at });
  }
  return found;
}

export function readLinks(answer: string, input: LinksInput): FoundLinks | null {
  const found = read(answer, input, (q) => sourceOf(q, input.passage) ?? undefined, input.newPlaces ? input.passage.map((p) => p.text).join("\n") : undefined);
  // A faction is made only by a link to it, never named for its own sake, once a story is under way.
  if (found) found.factions = [];
  return found;
}

export function readLinkStart(answer: string, have: Pick<LinksInput, "people" | "places" | "factions">, pages: string): FoundLinks | null {
  const found = read(answer, have, (q) => (containsQuote(pages, q) ? null : undefined));
  if (found) Object.assign(found, { ended: [], gone: [], deaths: [] });
  return found;
}
