// Which parts this copy of Cerberus has.
//
// Some parts are built on branches of their own and come together later. A
// chapter of the guide that needs one is shown only where the part is there,
// so the guide never describes a page that does not exist.
//
// Two of them can be seen from the app's own list of pages. The other two add
// no page of their own, so each has a line here that says whether it is in.
// Both are: reading aloud and SillyTavern characters came in on 25 December
// 2026. Lorebooks are the one part still to come, and its chapter appears by
// itself when its page does.

import { STORY_SECTIONS, WORLD_SECTIONS } from "../App.tsx";

export type Part = "tracker" | "lorebooks" | "voices" | "cards";

const pages = (list: readonly string[], page: string): boolean => list.includes(page);

/**
 * Asked when the guide is drawn, not when this file is first read: the app's
 * list of pages and this file lean on each other, and the list is not there
 * yet while the app is still being put together.
 */
export function partsHere(): Record<Part, boolean> {
  return {
    /** The tracker brings a page to every story: "The world now". */
    tracker: pages(STORY_SECTIONS, "now"),
    /** Lorebooks bring a page to every world. */
    lorebooks: pages(WORLD_SECTIONS, "lore"),
    /** Reading aloud: "Voices" in Settings, "Listen" on every row of a reply. */
    voices: true,
    /** SillyTavern character cards: "Bring in a SillyTavern character" on a world's People page. */
    cards: true,
  };
}
