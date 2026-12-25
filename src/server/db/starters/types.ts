// What a starter world is made of. Everything here is written beforehand and
// in plain words, by names and never by numbers: starter.ts turns the names
// into the people of the world it makes, through the same checks a player's
// own typing goes through.

import type { ClueCard, CoverCard, LiarSkill, Luck } from "../../../shared/rules.ts";
import type { PersonInput, PlaceInput, SuggestedStory, WorldInput } from "../../../shared/types.ts";
import type { HappeningInput, PlotInput } from "../../../shared/world.ts";

/** Something people are saying, with what is really so beside it. */
export interface StarterTalk {
  about: string;
  text: string;
  truth: string;
  /** Who started it, by name. Null when nobody knows. Never the character the player plays. */
  source: string | null;
  sourceKnows: boolean;
  /** Who else has heard it, by name. */
  heardBy: string[];
}

/** What one person hides, and what can be found about it. */
export interface StarterHidden {
  who: string;
  skill: LiarSkill;
  covers: (CoverCard & { clues: ClueCard[] })[];
}

export interface StarterWorld {
  /** Never changes: it is how a screen asks for this world. */
  id: string;
  /** What kind of story it is, in a few plain words. */
  kind: string;
  /** One sentence for whoever is choosing. It gives nothing away. */
  line: string;
  world: WorldInput;
  people: PersonInput[];
  places: PlaceInput[];
  suggested: SuggestedStory;
  /** What is moving whether or not anyone is in the room. */
  plots?: PlotInput[];
  /** What everyone already knows has happened when the first story begins. */
  happened?: HappeningInput[];
  talk?: StarterTalk[];
  hidden?: StarterHidden[];
  /** One true thing about a person that could be turned against them. */
  knives?: {
    who: string;
    text: string;
    /**
     * Knives are never sealed: they are what Evil works from, and the player's
     * to read and change. So a Knife that would give one of the world's sealed
     * secrets away is worded like this instead when the world keeps them.
     */
    kept?: string;
  }[];
  /** One thing that could simply happen here. */
  cards?: { luck: Luck; text: string }[];
}
