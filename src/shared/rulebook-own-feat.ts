// The feats a world has beside the seventeen the rule book prints (docs/rulebook.md R189).
//
// Like a subclass and a background of its own, a feat is data and nothing else, brought in from a file and read here,
// piece by piece, into exactly the shape below. What it does is written as a subclass's features are, and played by the
// same lines. Where a number goes by "the ability increased by this feat", the file says "raised" in its place, and the
// score the player raised is put there when the feat is read for them. The app ships none.

import { LEVEL_GIVES, featFeaturesAt } from "./rulebook-background.ts";
import type { FeatEntry, FeatKind, FeatNeed } from "./rulebook-featlist.ts";
import { ABILITIES } from "./rulebook-play.ts";
import { Bad, bad, idAt, known, listAt, objectAt, oneOf, several, whole, words, type Raw, type SubFeature } from "./rulebook-subclass.ts";
import type { Ability } from "./rulebook.ts";

/** What a file says it is, and the version of the shape. A later version is refused by name. */
export const FEAT_FILE = "cerberus-feat";
export const FEAT_FORMAT = 1;
export const OWN_FEATS_MOST = 120;
/** The most a file may weigh, in letters. */
export const FEAT_FILE_MOST = 100_000;
/** What a feat's id begins with on a sheet when it is one of the world's own. */
export const OWN_FEAT = "own-feat";
export type OwnFeatId = `own-feat:${string}`;
export const isOwnFeat = (id: unknown): id is OwnFeatId => typeof id === "string" && /^own-feat:[a-z0-9][a-z0-9-]{0,47}$/.test(id);

const KINDS = ["origin", "general", "style", "boon"] as const satisfies readonly FeatKind[];
const NEEDS = ["style", "spells", "magic", "light", "medium", "heavy", "shield"] as const satisfies readonly FeatNeed[];

export interface OwnFeat {
  /** "lamp-bearer": small letters, digits and dashes. */
  id: string;
  name: string;
  kind: FeatKind;
  /** What it gives, in a few sentences: what is read before it is taken. */
  does: string;
  /** One of these scores has to be at least this. */
  least?: { among: Ability[]; score: number };
  /** The feature or the training it asks for. */
  needs?: FeatNeed;
  /** It raises one of these scores by 1: to 20 at most, and a boon to 30. */
  raises?: Ability[];
  /** Only a score whose saving throw they are not proficient in can be raised. */
  lacking?: true;
  again?: boolean;
  /** As the file has them, with "raised" for the score the player raised. They were read once with every score it can be. */
  features: unknown[];
}

/** The level a kind asks for. A Fighting Style feat asks for the feature and not for a level. */
export const FROM_OF: Readonly<Record<FeatKind, number>> = { origin: 0, general: 4, style: 0, boon: 19 };
const MOST_OF = (kind: FeatKind): number => (kind === "boon" ? 30 : 20);

/** Puts the score the player raised wherever the file says "raised". */
function withRaised(raw: unknown, ability: Ability): unknown {
  if (raw === "raised") return ability;
  if (Array.isArray(raw)) return raw.map((x) => withRaised(x, ability));
  return raw && typeof raw === "object" ? Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, withRaised(v, ability)])) : raw;
}

/** The feat's features for someone who raised this score. While none is chosen the first it can raise stands in. */
export function ownFeatFeatures(feat: Pick<OwnFeat, "name" | "features" | "raises">, ability: Ability | undefined): SubFeature[] {
  return feat.features.length > 0 ? featFeaturesAt(withRaised(feat.features, ability ?? feat.raises?.[0] ?? "str"), feat.name) : [];
}

/** Reads one feat. Says in plain words what is wrong with it, and where. */
export function readOwnFeat(raw: unknown): { feat?: OwnFeat; error?: string } {
  try {
    const r = known(objectAt(raw, "The feat"), "The feat", ["id", "name", "kind", "does", "least", "needs", "raises", "lacking", "again", "features"]);
    const name = words(r.name, "The feat's name", 80);
    const kind = oneOf<FeatKind>(r.kind, KINDS, name);
    const raises = r.raises === undefined ? undefined : several<Ability>(r.raises, ABILITIES, `${name}, raises`);
    if (raises && (kind === "origin" || kind === "style")) return { error: `${name}: an Origin feat and a Fighting Style raise no score.` };
    const list = r.features === undefined ? [] : listAt(r.features, name, 12, (x) => x);
    if (!raises && JSON.stringify(list).includes('"raised"')) bad(name, 'it goes by the score "raised", and raises none.');
    const least = r.least === undefined ? undefined : known(objectAt(r.least, name), name, ["among", "score"]);
    if (r.again !== undefined && typeof r.again !== "boolean") bad(name, "yes or no (true or false) is needed.");
    const feat: OwnFeat = {
      id: idAt(r.id, name),
      name,
      kind,
      does: words(r.does, name, 1000),
      ...(least ? { least: { among: several<Ability>(least.among, ABILITIES, name), score: whole(least.score, name, 1, 30) } } : {}),
      ...(r.needs === undefined ? {} : { needs: oneOf<FeatNeed>(r.needs, NEEDS, name) }),
      ...(raises ? { raises } : {}),
      ...(r.lacking === true ? { lacking: true as const } : {}),
      ...(r.again === true ? { again: true } : {}),
      features: list,
    };
    if (list.length === 0 && !raises) bad(name, "it gives nothing.");
    if (feat.lacking && !raises) bad(name, "it asks for a saving throw they lack, and raises no score.");
    for (const ability of raises ?? [undefined]) {
      const asks = ownFeatFeatures(feat, ability).flatMap((f) => LEVEL_GIVES.filter((k) => f.gives?.[k] !== undefined));
      if (asks.length > 0 && kind !== "general" && kind !== "boon") bad(name, `only a feat that is taken with a level gives "${asks[0]}".`);
      if (new Set(asks).size < asks.length) bad(name, `it gives "${asks.find((k, i) => asks.indexOf(k) !== i)}" twice.`);
    }
    return { feat };
  } catch (e) {
    if (e instanceof Bad) return { error: e.message };
    throw e;
  }
}

/** Reads the text of a file. */
export function readFeatFile(text: string): { feat?: OwnFeat; error?: string } {
  if (text.length > FEAT_FILE_MOST) return { error: "That file is too large to be a feat." };
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    return { error: 'That file could not be read. A feat file is made by Cerberus, with "Save as a file".' };
  }
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Raw) : {};
  if (r.kind !== FEAT_FILE) return { error: "That file is not a Cerberus feat." };
  if (typeof r.format !== "number" || r.format < 1) return { error: "That file does not say which form it has." };
  if (r.format > FEAT_FORMAT) return { error: "That file was made by a newer Cerberus. Update this one, then bring it in again." };
  return readOwnFeat(r.feat);
}

export const featFile = (feat: OwnFeat): string => `${JSON.stringify({ kind: FEAT_FILE, format: FEAT_FORMAT, feat }, null, 2)}\n`;
export const featFileName = (feat: Pick<OwnFeat, "id">): string => `${feat.id}.cerberus-feat.json`;

/** Reads a world's whole list. */
export function readOwnFeats(raw: unknown): { feats: OwnFeat[]; error?: string } {
  if (!Array.isArray(raw)) return { feats: [], error: "The feats should come as a list." };
  if (raw.length > OWN_FEATS_MOST) return { feats: [], error: `A world holds up to ${OWN_FEATS_MOST} feats of its own.` };
  const feats: OwnFeat[] = [];
  for (const x of raw) {
    const read = readOwnFeat(x);
    if (!read.feat) return { feats: [], error: read.error ?? "A feat was not understood." };
    if (feats.some((f) => f.id === read.feat!.id)) return { feats: [], error: `Two feats have the id "${read.feat.id}".` };
    feats.push(read.feat);
  }
  return { feats };
}

/** One of the world's own in the shape the book's have, so that whatever asks about a feat asks about it too. */
export function ownFeatEntry(own: OwnFeat): FeatEntry {
  const from = FROM_OF[own.kind];
  return {
    id: `${OWN_FEAT}:${own.id}`,
    name: own.name,
    kind: own.kind,
    does: own.does,
    ...(from > 0 ? { from } : {}),
    ...(own.kind === "style" ? { needs: "style" as const } : own.needs ? { needs: own.needs } : {}),
    ...(own.least ? { least: own.least } : {}),
    ...(own.raises ? { raises: { among: own.raises, most: MOST_OF(own.kind), ...(own.lacking ? { lacking: true as const } : {}) } } : {}),
    ...(own.again ? { again: true as const } : {}),
    ...(own.features.length > 0 ? { features: (ability) => ownFeatFeatures(own, ability) } : {}),
    own,
  };
}
