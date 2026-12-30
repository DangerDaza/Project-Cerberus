// What the rule book says about the plain things a new character is offered:
// the tools they can learn and what is in their starting equipment. The words
// are the book's own, picked out of the sections they are printed in
// (equipment/tools and equipment/adventuring-gear), so whoever shows them
// shows the book's credit too. Also where the book prints each option of a
// question, for reading the whole of it.

import type { RuleBlock, RuleSection } from "./rulebook.ts";
import { toolFrom, toolOf, type ToolId } from "./rulebook-play.ts";

type Printed = Pick<RuleSection, "title" | "blocks">;

/** The sections the words are read from, each asked for with everything under it. */
export const TOOLS_AT = "equipment/tools";
export const GEAR_AT = "equipment/adventuring-gear";

const plain = (text: string): string => text.replace(/\*+/g, "").replace(/[’`]/g, "'").replace(/\s+/g, " ").trim();
/** "Scholar's Pack (40 GP)" is the Scholar's Pack, and "Clothes, Traveler's" is Traveler's Clothes. */
function titleName(title: string): string {
  const name = plain(title).replace(/\s*\([^)]*\)\s*$/, "");
  const turned = /^(.+), (.+)$/.exec(name);
  return (turned ? `${turned[2]} ${turned[1]}` : name).toLowerCase();
}
const named = (sections: readonly Printed[], name: string): Printed | undefined => sections.find((s) => titleName(s.title) === name.toLowerCase());
const prop = (blocks: readonly RuleBlock[], label: string): string => {
  for (const b of blocks) if (b.type === "props") for (const item of b.items) if (item.label === label) return plain(item.value);
  return "";
};
const firstText = (blocks: readonly RuleBlock[]): string => plain(blocks.find((b): b is Extract<RuleBlock, { type: "p" }> => b.type === "p")?.text ?? "");
const stop = (text: string): string => (text === "" || /[.!?]$/.test(text) ? text : `${text}.`);

/** What a tool is used for, and what is made with it. */
export function toolWords(id: ToolId, tools: readonly Printed[]): string {
  const tool = toolOf(id);
  if (!tool) return "";
  // A Gaming Set and a Musical Instrument are printed once, for every kind there is of them.
  const at = named(tools, tool.group === "game" ? "Gaming Set" : tool.group === "instrument" ? "Musical Instrument" : tool.name);
  if (!at) return "";
  const craft = prop(at.blocks, "Craft");
  return [stop(prop(at.blocks, "Utilize")), craft ? stop(`Makes: ${craft}`) : ""].filter(Boolean).join(" ");
}

/** What the book has no line of its own for, or has under another name. */
const OTHERWISE: readonly [RegExp, string][] = [
  [/^\d* ?arrows$/i, "Ammunition for a bow. Each shot takes one."],
  [/^spellbook$/i, "The book a Wizard writes their spells in, and prepares them from."],
  [/^artisan's tools or musical instrument/i, "The tool they were trained in as a Monk."],
];

/** What a thing in someone's starting equipment is, from its name as the equipment line prints it. Empty when the book says nothing of it. */
export function thingWords(item: string, gear: readonly Printed[], tools: readonly Printed[]): string {
  const said = OTHERWISE.find(([test]) => test.test(plain(item)))?.[1];
  if (said) return said;
  const name = plain(item)
    .replace(/^\d+ /, "")
    .replace(/\s*\([^)]*\)\s*$/, "")
    .replace(/ of your choice$/i, "");
  const at = named(gear, name) ?? named(gear, name.replace(/e?s$/, "")) ?? named(gear, name.replace(/s$/, ""));
  if (at) return stop(firstText(at.blocks));
  const tool = toolFrom(name);
  if (tool) return toolWords(tool, tools);
  const kind = named(tools, name);
  return kind ? stop(prop(kind.blocks, "Utilize")) : "";
}

// ---- where an option is printed -----------------------------------------------------------------

const SPECIES = "character-origins/character-species/species-descriptions";
export const speciesAt = (kin: string): string => `${SPECIES}/${kin}`;
export const ORIGIN_FEATS_AT = "feats/feat-descriptions/origin-feats";

/** The features whose options are printed inside them, by the question they ask. */
const INSIDE: Readonly<Record<string, string>> = {
  prey: "classes/ranger/ranger-subclass-hunter/level-3-hunters-prey",
  tactics: "classes/ranger/ranger-subclass-hunter/level-7-defensive-tactics",
  land: "classes/druid/druid-subclass-circle-of-the-land/level-3-circle-of-the-land-spells",
  "blessed-strikes": "classes/cleric/cleric-class-features/level-7-blessed-strikes",
  "elemental-fury": "classes/druid/druid-class-features/level-7-elemental-fury",
};

/** The section that prints an option of a question, or nothing where the option's own line says all there is. `cls` and `kin` are the book's ids without what they are. */
export function optionAt(question: string, option: string, cls: string, kin: string): string | undefined {
  if (question === "invocations") return `classes/warlock/eldritch-invocation-options/${option.split(":")[0]}`;
  if (question === "metamagic") return `classes/sorcerer/metamagic-options/${option}`;
  if (question === "style") return /-warrior$/.test(option) ? `classes/${cls}/${cls}-class-features/level-2-fighting-style` : `feats/feat-descriptions/fighting-style-feats/${option}`;
  if (question === "order") return `classes/${cls}/${cls}-class-features/level-1-${cls === "cleric" ? "divine" : "primal"}-order`;
  if (question === "feat") return `${ORIGIN_FEATS_AT}/${option}`;
  if (question === "lineage" || question === "gift" || question === "ancestry") return kin ? speciesAt(kin) : undefined;
  return INSIDE[question];
}

/** The feat a background gives, as the book prints it: "Magic Initiate (Cleric)" is Magic Initiate. Nothing for one the book does not print. */
export function featAt(feat: string): string | undefined {
  const name = plain(feat).replace(/\s*\(.*$/, "").toLowerCase();
  return ["alert", "magic initiate", "savage attacker", "skilled"].includes(name) ? `${ORIGIN_FEATS_AT}/${name.replace(" ", "-")}` : undefined;
}
