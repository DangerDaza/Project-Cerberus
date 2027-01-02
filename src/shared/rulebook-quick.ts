// Who runs, slips away or hides for a Bonus Action (docs/rulebook.md R227).
//
// For most people each of the three is their action. A Rogue's Cunning Action takes any of them as a Bonus Action, a
// Monk's Patient Defense and Step of the Wind the first two, and a stat block says which of them its own can: a
// goblin's Nimble Escape is "takes the Disengage or Hide action", a spy's Cunning Action all three, a vampire's
// Deathless Agility the first two. A sheet filled from a stat block has each ticked as a feature.

import { actsOf } from "./rulebook-acts.ts";
import { classStateOf, levelIn } from "./rulebook-classes.ts";
import { hasFeature, type FeatureId } from "./rulebook-features.ts";
import type { Sheet } from "./rulebook-play.ts";

export interface Quick {
  dash: boolean;
  slips: boolean;
  hides: boolean;
}

/** monsters-a-z/shadow: "While in Dim Light or Darkness, the shadow takes the Hide action." */
const SHADOWY = /^While in Dim Light or Darkness, the [\w ]+? takes the Hide action\.$/;

/** Which of the three somebody's sheet, as it is now, takes for a Bonus Action. `gloom`: they stand out of Bright Light (rulebook-lit.ts). */
export function quickOf(sheet: Sheet, gloom = false): Quick {
  const s = classStateOf(sheet);
  const rogue = levelIn(s, "rogue") >= 2;
  const both = rogue || levelIn(s, "monk") >= 2;
  const own = (id: FeatureId): boolean => hasFeature(sheet.features, id);
  return { dash: both || own("quick-dash"), slips: both || own("quick-slip"), hides: rogue || own("quick-hide") || (gloom && actsOf(sheet).some((a) => SHADOWY.test(a.text.trim()))) };
}

/** "Running or slipping away takes only their Bonus Action, and so does hiding.", for the narrator. Empty for whoever has none of them. */
export function quickWords(q: Quick): string {
  const moves = q.dash && q.slips ? "Running or slipping away" : q.dash ? "Running" : q.slips ? "Slipping away" : "";
  if (!moves) return q.hides ? "Hiding takes only their Bonus Action." : "";
  return `${moves} takes only their Bonus Action${q.hides ? ", and so does hiding" : ""}.`;
}
