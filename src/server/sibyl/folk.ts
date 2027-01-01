// People and places, as Sibyl may suggest them: which lines of them she may
// write, how long each may be, and how they are made, changed and put back.
//
// A person's private notes, picture, colour, phases, sheet and what they hide
// are not among the lines, so nothing she suggests can reach them, and taking
// something back leaves them as they are.

import { withoutEnemies } from "../../shared/enemies.ts";
import type { SibylWords } from "../../shared/sibyl.ts";
import type { Person, Place } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { whyNotDeleted } from "../deletable.ts";
import { UserError } from "../errors.ts";

export type FolkKind = "person" | "place";
/** What is written of someone or somewhere. Only what is given is set. */
export type FolkPart = Record<string, string>;

interface Line {
  key: string;
  label: string;
  /** As long as the page for it lets it be. */
  max: number;
  long?: boolean;
}

const LINES: Record<FolkKind, readonly Line[]> = {
  person: [
    { key: "name", label: "Name", max: 80 },
    { key: "role", label: "Who plays them", max: 10 },
    { key: "summary", label: "Who they are", max: 300 },
    { key: "look", label: "How they look", max: 4000, long: true },
    { key: "voice", label: "How they talk", max: 4000, long: true },
    { key: "sampleLines", label: "Lines of theirs", max: 4000, long: true },
    { key: "want", label: "What they want", max: 1000, long: true },
    { key: "refuses", label: "What they will not do", max: 1000, long: true },
    { key: "notes", label: "More about them", max: 8000, long: true },
  ],
  place: [
    { key: "name", label: "Name", max: 120 },
    { key: "area", label: "The part of the world it is in", max: 120 },
    { key: "description", label: "What it is like", max: 4000, long: true },
  ],
};

const ROLES: Record<string, string> = { player: "You can", cast: "The narrator" };
const inWords = (key: string, value: string): string => (key === "role" ? (ROLES[value] ?? value) : value || "Nothing");

export const label = (kind: FolkKind): "Person" | "Place" => (kind === "person" ? "Person" : "Place");
const pile = (kind: FolkKind): "people" | "places" => (kind === "person" ? "people" : "places");
export const sameName = (a: string, b: string): boolean => a.replace(/\s+/g, " ").trim().toLowerCase() === b.replace(/\s+/g, " ").trim().toLowerCase();

/** Everyone or everywhere the world's pages list. An enemy out of a fight is not somebody yet. */
export const listFolk = (world: WorldDb, kind: FolkKind): (Person | Place)[] => (kind === "person" ? withoutEnemies(world.listPeople()) : world.listPlaces());
export const findFolk = (world: WorldDb, kind: FolkKind, id: number): Person | Place | undefined => listFolk(world, kind).find((x) => x.id === id);
export const byName = (world: WorldDb, kind: FolkKind, name: string): Person | Place | undefined => listFolk(world, kind).find((x) => sameName(x.name, name));

const valueOf = (of: Person | Place, key: string): string => String((of as unknown as Record<string, unknown>)[key] ?? "");
/** Every line of someone or somewhere that could be in a card, as it is now. */
export const partOf = (kind: FolkKind, of: Person | Place): FolkPart => Object.fromEntries(LINES[kind].map((l) => [l.key, valueOf(of, l.key)]));

/** What she wrote of them, cut to what the page for it takes. Anything that is not one of the lines is not read. */
export function readPart(kind: FolkKind, raw: Record<string, unknown>): FolkPart {
  const out: FolkPart = {};
  for (const l of LINES[kind]) {
    const v = raw[l.key];
    if (typeof v !== "string") continue;
    if (l.key === "role" && !(v in ROLES)) continue;
    out[l.key] = (l.long ? v.trim() : v.replace(/\s+/g, " ").trim()).slice(0, l.max);
  }
  return out;
}

/** Why a name can't be used, or nothing. */
export const nameTrouble = (kind: FolkKind, name: string): string =>
  !name ? `A ${kind} needs a name.` : kind === "person" && /[[\]]/.test(name) ? "A name can't contain square brackets." : "";

/** Someone who may be the same one under a longer or a shorter name: "Mara" and "Mara Venn". */
export function nearName(world: WorldDb, kind: FolkKind, name: string): string | undefined {
  const words = (s: string): string[] => s.toLowerCase().split(/[\s,]+/).filter((w) => w.length > 2 && w !== "the");
  const mine = words(name);
  return listFolk(world, kind).find((x) => {
    const theirs = words(x.name);
    const [few, many] = mine.length <= theirs.length ? [mine, theirs] : [theirs, mine];
    return few.length > 0 && few.every((w) => many.includes(w));
  })?.name;
}

export const isDeletedName = (world: WorldDb, kind: FolkKind, name: string): boolean => world.listDeleted()[pile(kind)].some((x) => sameName(x.name, name));

export function folkRows(kind: FolkKind, part: FolkPart, was: Person | Place | null): { label: string; was: string | null; now: string }[] {
  return LINES[kind]
    .filter((l) => part[l.key] !== undefined && (was || (l.key !== "name" && part[l.key] && !(l.key === "role" && part.role === "cast"))))
    .map((l) => ({ label: l.label, was: was ? inWords(l.key, valueOf(was, l.key)) : null, now: inWords(l.key, part[l.key]!) }));
}

/** The lines a player may change in a card before keeping it. */
export const wordsOf = (kind: FolkKind, part: FolkPart): SibylWords[] =>
  LINES[kind].filter((l) => part[l.key] !== undefined && l.key !== "role").map((l) => ({ key: l.key, label: l.label, value: part[l.key]!, long: l.long === true }));

export const folkStamp = (kind: FolkKind, of: Person | Place): string => JSON.stringify(Object.values(partOf(kind, of)));

const BLANK = { look: "", voice: "", sampleLines: "", want: "", refuses: "", notes: "", summary: "", privateNotes: "" };

/** Makes them, or writes these lines of them. Everything else about them stays. */
export function writeFolk(world: WorldDb, kind: FolkKind, id: number | null, part: FolkPart): number {
  const text = part as Record<string, string> & { name: string; role?: "player" | "cast"; description?: string };
  if (kind === "person") {
    if (id === null) return world.createPerson({ ...BLANK, role: "cast", ...text }).id;
    const { picture: _p, colour: _c, id: _i, ...now } = world.getPerson(id)!;
    world.updatePerson(id, { ...now, ...text });
  } else {
    if (id === null) return world.createPlace({ description: "", ...text }).id;
    world.updatePlace(id, { ...(world.listPlaces().find((p) => p.id === id)!), ...text });
  }
  return id;
}

/** Why it can't be deleted, in the words the page for it uses. Empty when it can. */
export const keptFromDeleting = (world: WorldDb, kind: FolkKind, id: number): string => (kind === "person" ? (whyNotDeleted(world, id) ?? "") : "");

/** Deleted the way the pages delete: off every list, and kept in the world's file. */
export function deleteFolk(world: WorldDb, kind: FolkKind, id: number): void {
  const why = keptFromDeleting(world, kind, id);
  if (why) throw new UserError(why, 409);
  world.setDeleted(pile(kind), id, true);
}
export const bringBackFolk = (world: WorldDb, kind: FolkKind, id: number): boolean => world.setDeleted(pile(kind), id, false);
export const isDeletedFolk = (world: WorldDb, kind: FolkKind, id: number): boolean => world.deletedIds(pile(kind)).has(id);

// ---- copies, for taking back --------------------------------------------------------------

/** Someone or somewhere as they stood: their lines, and when they were made. */
export interface FolkCopy {
  born: string;
  deleted: boolean;
  part: FolkPart;
}

export function copyFolk(world: WorldDb, kind: FolkKind, id: number): FolkCopy | null {
  const row = world.db.thing<{ created_at: string; name: string } & Record<string, string>>(label(kind), id);
  if (!row) return null;
  const part = Object.fromEntries(LINES[kind].map((l) => [l.key, String(row[l.key === "sampleLines" ? "sample_lines" : l.key] ?? "")]));
  return { born: String(row.created_at), deleted: isDeletedFolk(world, kind, id), part };
}

export const folkMark = (c: FolkCopy): string => JSON.stringify([c.part, c.deleted]);
export const folkWords = (kind: FolkKind, c: FolkCopy): string => LINES[kind].filter((l) => c.part[l.key]).map((l) => (l.key === "name" ? c.part.name! : `${l.label}: ${inWords(l.key, c.part[l.key]!)}`)).join("\n");
