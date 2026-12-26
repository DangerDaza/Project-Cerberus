// A preset as a list of panels.
//
// Everything a preset has the narrator read is a panel: who "you" is, how
// much people talk, each standard switch, each patch of the person's own,
// their notes on the prose, and how sex and violence are written. A panel
// can be switched on or off, and moved: up and down among its neighbours,
// and from one place in the prompt to another.
//
// The places are the few spots where the app lets a preset speak (see
// PLACES). Moving a panel never moves one of the app's own parts; those keep
// their order, which is what lets a long story be re-read at the cached
// price.
//
// A preset from before there were panels has no layout, and reads exactly as
// it did: every panel in its standard place, in the standard order.
//
// Pure: no server, no screen. Both use it.

import { SWITCHES, type Patch, type PatchWhere, type Preset } from "./presets.ts";

/** Where in the prompt a panel is read. The same words a patch uses for where it goes. */
export type Place = PatchWhere;

/** The places, in the order the narrator comes to them. */
// Written out here, not taken from presets.ts: the two files use each other, and this list is needed while they load.
export const PLACES: readonly Place[] = ["style", "people", "last"];

export const PLACE_WORDS: Record<Place, { name: string; about: string; cost: string }> = {
  style: {
    name: "With the world, as lasting notes on how to write",
    about: "Read early, with the world. It reads the same from reply to reply, so it is re-read at the cheaper price.",
    cost: "",
  },
  people: {
    name: "With the rules for the people here",
    about: "Read near the end, in one place with what each person in the scene must and cannot do for now. A person's own condition wins where the two differ.",
    cost: "Read at the full price with every reply. It suits rules about how people act and talk.",
  },
  last: {
    name: "Last, right before each reply",
    about: "The last thing the narrator reads before it writes, so it weighs the most.",
    cost: "Read at the full price with every reply. Keep what stands here short.",
  },
};

export type PanelKind = "pov" | "speech" | "switch" | "patch" | "prose" | "tone";

export interface Panel {
  /** "pov", "speech", "prose", "tone", "sw:<switch id>" or "patch:<patch id>". */
  id: string;
  kind: PanelKind;
  name: string;
  /** What it does, for the person choosing. */
  hint: string;
  on: boolean;
  /** What the narrator reads from it while it is on. "" when it says nothing as it stands. */
  text: string;
  /** Where it stands now. */
  place: Place;
  /** Where it stands in a preset nobody has rearranged. */
  home: Place;
  /** True when the words are the person's own, not the app's standard ones. */
  own: boolean;
}

/** The ids of the four panels that are neither a switch nor a patch. */
export const FIXED_PANELS = ["pov", "speech", "prose", "tone"] as const;

type Laid = Pick<Preset, "panel" | "pov" | "tense" | "speech" | "switches" | "own" | "patches" | "prose" | "tone" | "layout" | "off">;

export function povLine(p: Pick<Preset, "pov" | "tense">): string {
  if (p.pov === "third" && p.tense === "past") return 'Write in the third person and the past tense. Call the player\'s character by name and by the pronouns their card gives, not "you".';
  if (p.pov === "third") return 'Write in the third person, in the present tense. Call the player\'s character by name and by the pronouns their card gives, not "you".';
  if (p.tense === "past") return 'Write in the past tense, and call the player\'s character "you".';
  if (p.pov === "second" || p.tense === "present") return 'Write in the present tense, and call the player\'s character "you".';
  return "";
}

export function speechLine(p: Pick<Preset, "speech">): string {
  if (p.speech === "much") return "Let people talk. Where the moment allows it, between a third and a half of a reply is speech, in whole sentences.";
  if (p.speech === "little") return "Let narration carry most of a reply. People speak when they have something to say, and a line or two is usually enough.";
  return "";
}

export const switchPanelId = (switchId: string): string => `sw:${switchId}`;
export const patchPanelId = (patchId: string): string => `patch:${patchId}`;

/** Every panel of a preset in its standard order, each in its standard place, before any layout. */
function standardPanels(p: Laid): Panel[] {
  const patch = (x: Patch): Panel => ({ id: patchPanelId(x.id), kind: "patch", name: x.name.trim() || "My patch", hint: "", on: x.on, text: x.text.trim(), place: x.where, home: x.where, own: true });
  // With the panel taken out, the patches are everything the preset sends.
  if (p.panel === "direct") return p.patches.map(patch);
  const off = new Set(p.off);
  const on = new Set(p.switches);
  const out: Panel[] = [
    {
      id: "pov",
      kind: "pov",
      name: "Point of view and tense",
      hint: 'Who the player\'s character is on the page, "you" or their name, and whether it is told as it happens or afterwards.',
      on: !off.has("pov"),
      text: povLine(p),
      place: "style",
      home: "style",
      own: false,
    },
    { id: "speech", kind: "speech", name: "How much people talk", hint: "How much of a reply is speech.", on: !off.has("speech"), text: speechLine(p), place: "style", home: "style", own: false },
  ];
  for (const s of SWITCHES) {
    const own = p.own[s.id]?.trim() ?? "";
    out.push({ id: switchPanelId(s.id), kind: "switch", name: s.label, hint: s.hint, on: on.has(s.id), text: own || s.tells, place: s.place ?? "style", home: s.place ?? "style", own: own !== "" });
  }
  out.push(...p.patches.map(patch));
  out.push({
    id: "prose",
    kind: "prose",
    name: "The prose, in your own words",
    hint: "Anything else about how it should be written.",
    on: !off.has("prose"),
    text: p.prose.trim(),
    place: "style",
    home: "style",
    own: true,
  });
  out.push({
    id: "tone",
    kind: "tone",
    name: "Sex and violence",
    hint: "How openly each is written.",
    on: !off.has("tone"),
    text: p.tone.trim() ? `Sex and violence: ${p.tone.trim()}` : "",
    place: "style",
    home: "style",
    own: true,
  });
  return out;
}

/**
 * A preset's panels, place by place, in the order the narrator reads them.
 *
 * The layout says which panels stand in a place and in what order. A panel
 * the layout does not name (one from a newer version of the app, or any
 * panel of a preset nobody has rearranged) stands at the end of its standard
 * place, in the standard order.
 */
export function panelsOf(p: Laid): Record<Place, Panel[]> {
  const all = standardPanels(p);
  const byId = new Map(all.map((x) => [x.id, x]));
  const out = Object.fromEntries(PLACES.map((place) => [place, [] as Panel[]])) as Record<Place, Panel[]>;
  const placed = new Set<string>();
  for (const place of PLACES) {
    for (const id of p.layout[place] ?? []) {
      const panel = byId.get(id);
      if (!panel || placed.has(id)) continue;
      placed.add(id);
      out[place].push({ ...panel, place });
    }
  }
  for (const panel of all) if (!placed.has(panel.id)) out[panel.home].push(panel);
  return out;
}

/** One list of all of them, in reading order. */
export function allPanels(p: Laid): Panel[] {
  const by = panelsOf(p);
  return PLACES.flatMap((place) => by[place]);
}

/** The lines a preset has the narrator read in one place, in order. Panels that are off or say nothing give none. */
export function presetLines(p: Laid, where: Place): string[] {
  return panelsOf(p)
    [where].filter((x) => x.on && x.text)
    .map((x) => x.text);
}

/** True when nobody has rearranged this preset: every panel is where the standard puts it. */
export function isStandardOrder(p: Laid): boolean {
  const now = allPanels(p).map((x) => `${x.place}/${x.id}`);
  const standard = allPanels({ ...p, layout: {} }).map((x) => `${x.place}/${x.id}`);
  return now.length === standard.length && now.every((x, i) => x === standard[i]);
}

type Movable<T> = T & Laid;

/** The preset with its panels laid out as given. A patch also remembers its place by itself, for anything that reads patches alone. */
function withLayout<T extends Laid>(p: Movable<T>, by: Record<Place, Panel[]>): T {
  const layout = Object.fromEntries(PLACES.map((place) => [place, by[place].map((x) => x.id)])) as Record<Place, string[]>;
  const placeOf = new Map(PLACES.flatMap((place) => by[place].map((x) => [x.id, place] as const)));
  // The patches themselves are kept in reading order too, so anything that reads them alone sees them as the narrator does.
  const at = new Map(PLACES.flatMap((place) => by[place]).map((x, i) => [x.id, i] as const));
  const patches = p.patches.map((x) => ({ ...x, where: placeOf.get(patchPanelId(x.id)) ?? x.where })).sort((x, y) => (at.get(patchPanelId(x.id)) ?? 0) - (at.get(patchPanelId(y.id)) ?? 0));
  return { ...p, layout, patches };
}

/**
 * Moves a panel to stand at `index` of a place (counted with the panel
 * itself taken out). Out of range is the nearest end. An id that is not a
 * panel of this preset changes nothing.
 */
export function movePanel<T extends Laid>(p: Movable<T>, id: string, place: Place, index: number): T {
  const by = panelsOf(p);
  let moving: Panel | undefined;
  for (const from of PLACES) {
    const at = by[from].findIndex((x) => x.id === id);
    if (at >= 0) moving = by[from].splice(at, 1)[0];
  }
  if (!moving) return p;
  const to = Math.max(0, Math.min(by[place].length, Math.round(index)));
  by[place].splice(to, 0, { ...moving, place });
  return withLayout(p, by);
}

/**
 * One step up (-1) or down (+1). At the edge of a place the panel steps into
 * the next place in that direction; at the very top or bottom it stays.
 */
export function nudgePanel<T extends Laid>(p: Movable<T>, id: string, by: -1 | 1): T {
  const panels = panelsOf(p);
  for (let n = 0; n < PLACES.length; n++) {
    const place = PLACES[n]!;
    const at = panels[place].findIndex((x) => x.id === id);
    if (at < 0) continue;
    const to = at + by;
    if (to >= 0 && to < panels[place].length) return movePanel(p, id, place, to);
    const next = PLACES[n + by];
    if (!next) return p;
    return movePanel(p, id, next, by < 0 ? panels[next].length : 0);
  }
  return p;
}

/** Whether a panel can take a step that way. */
export function canNudge(p: Laid, id: string, by: -1 | 1): boolean {
  const list = allPanels(p);
  const at = list.findIndex((x) => x.id === id);
  if (at < 0) return false;
  if (by < 0) return at > 0 || list[at]!.place !== PLACES[0];
  return at < list.length - 1 || list[at]!.place !== PLACES.at(-1);
}

/** Switches one panel on or off. Its words are kept either way. */
export function togglePanel<T extends Laid>(p: Movable<T>, id: string, on: boolean): T {
  if (id.startsWith("sw:")) {
    const sw = id.slice(3);
    if (!SWITCHES.some((s) => s.id === sw)) return p;
    const rest = p.switches.filter((x) => x !== sw);
    return { ...p, switches: on ? [...rest, sw] : rest };
  }
  if (id.startsWith("patch:")) {
    const patch = id.slice(6);
    return { ...p, patches: p.patches.map((x) => (x.id === patch ? { ...x, on } : x)) };
  }
  if (!(FIXED_PANELS as readonly string[]).includes(id)) return p;
  const rest = p.off.filter((x) => x !== id);
  return { ...p, off: on ? rest : [...rest, id] };
}

/** Every panel back in its standard place and order. Nothing is switched on or off, and no words change. */
export function standardOrder<T extends Laid>(p: Movable<T>): T {
  return { ...p, layout: {}, patches: p.patches.map((x) => ({ ...x, where: PLACES.includes(x.where) ? x.where : "style" })) };
}

/** A layout as read from a form or a file: lists of plain ids per place, each id once. Never throws. */
export function cleanLayout(raw: unknown): Partial<Record<Place, string[]>> {
  const from = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out: Partial<Record<Place, string[]>> = {};
  const seen = new Set<string>();
  for (const place of PLACES) {
    const list = from[place];
    if (!Array.isArray(list)) continue;
    const ids: string[] = [];
    for (const id of list) {
      if (typeof id !== "string" || !/^[A-Za-z0-9_:-]{1,60}$/.test(id) || seen.has(id) || ids.length >= 200) continue;
      seen.add(id);
      ids.push(id);
    }
    out[place] = ids;
  }
  return out;
}

export function cleanOff(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return FIXED_PANELS.filter((id) => raw.includes(id));
}
