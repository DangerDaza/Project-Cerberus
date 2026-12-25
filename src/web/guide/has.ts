// Which parts this copy of Cerberus has.
//
// Some parts are built on branches of their own and come together later. A
// chapter of the guide that needs one is shown only where the part is there,
// so the guide never describes a page that does not exist.
//
// Two of them can be seen from the app's own list of pages. The other two add
// no page of their own, so the change that brings one in also flips its line
// here: that is the whole of what it has to do for its chapter to appear.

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
    /** Reading aloud. Set to true by the change that brings voices in. */
    voices: false,
    /** SillyTavern character cards. Set to true by the change that brings them in. */
    cards: false,
  };
}
