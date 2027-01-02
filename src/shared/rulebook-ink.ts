// What an octopus and a Kraken let out into the water (docs/rulebook.md R287).
//
// monsters-a-z/giant-octopus: "The octopus releases ink that fills a 10-foot Cube centered on itself, and the octopus
// moves up to its Swim Speed." The cloud is an area that stays and hides whoever is in it (rulebook-sight.ts); only
// whoever is under water is in it at all.
//
// Pure: words and numbers.

/** The name the cloud is kept under, as an area on the map. */
export const INK = "Ink Cloud";

/** What its button asks, where the player has one: where it goes is theirs to say, and the two that there are. */
export const INK_GOES = "And swim away";
export const INK_STAYS = "And stay";

export const inkSays = (who: string, goes: boolean): string => `A cloud of ink spreads through the water about ${who}${goes ? ", and it is off behind it" : ""}.`;
export const inkWould = (who: string, goes: boolean): string => `The harm is done. A cloud of ink hides ${who}'s place for a minute, and ${goes ? `${who} swims as far from everybody they fight as their Swim Speed goes` : `${who} stays in it`}.`;

/** Why there is no letting it out now, for the one that answers somebody who stays beside it. */
export const INK_DRY = "It is let out under water only.";
export const inkWaits = (feet: number): string => `It is for right after somebody ends their turn within ${feet} feet of them.`;
