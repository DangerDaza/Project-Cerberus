// Call Lightning cast in a storm that is there already (docs/rulebook.md R272).
//
// spells/spell-descriptions/call-lightning: "If you're outdoors in a storm when you cast this spell, the spell gives you
// control over that storm instead of creating a new one. Under such conditions, the spell's damage increases by 1d10."
//
// Whether there is a storm is the story's to say. The app reads it off the weather and the place, and the form has it
// ticked or not as it reads; whoever casts can say otherwise. Under a roof or in a cave there is nothing to tick.

export const CALL_LIGHTNING = "Call Lightning";

/** What is over them: a storm, a sky with none, or a roof. */
export type Sky = "storm" | "open" | "roof";

// The weather and the place say it in any words. What was told last has to name a storm as one: somebody "storms out" often enough.
const STORM = /\b(?:\w*storms?|stormy|thunder|thundery|thundering|lightning|tempest|squalls?)\b/i;
const A_STORM = /\b(?:thunder-?storms?|(?:a|the|this|that) (?:[a-z]+ )?storm(?! (?:cellar|drain|door|window|lantern))|peals? of thunder|thunder (?:rolls?|rolled|cracks?|cracked|booms?|boomed))\b/i;
// "No storm", "before the storm", "the storm has passed": none of them is one that is there.
const NO_STORM = /\b(?:(?:no|without|before|after) (?:a |any |the |sign of )*\w*storm|storm(?:s)? (?:has|have|had) (?:passed|gone|blown|cleared|broken up)|brainstorm\w*)\b/i;

const says = (words: string, what: RegExp): boolean => what.test(words.replace(new RegExp(NO_STORM.source, "gi"), ""));

/** What is over a place, by its kind of ground and by what the story says. */
export function skyOver(w: { kind?: string | undefined; place: string; weather?: string; why?: string; told?: string }): Sky {
  if (w.kind === "room" || w.kind === "cave") return "roof";
  return says(`${w.weather ?? ""}. ${w.place}`, STORM) || says(`${w.why ?? ""}. ${w.told ?? ""}`, A_STORM) ? "storm" : "open";
}

/** How many dice more such a spell throws: as many as one cast with a spell slot one level higher. */
export const stormDice = (s: { storm?: boolean } | undefined): number => (s?.storm ? 1 : 0);

export const STORM_TICK = "Outdoors in a storm";
export const STORM_DOES = "It takes hold of the storm that is there, and does 1d10 more damage";
export const stormSays = (who: string): string => `${who} takes hold of the storm that is over them already, and the damage increases by 1d10.`;
export const NO_SKY = "There is no storm over them here: they are not outdoors.";
