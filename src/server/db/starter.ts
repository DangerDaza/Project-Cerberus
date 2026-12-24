// A small fresh world for testing: one street, a handful of people who each
// want something and each refuse something. Nothing here is hidden from the
// player. Hidden truths arrive with the slow-burn Knife in step 3.

import type { NewStoryInput, PersonInput, PlaceInput, WorldInput } from "../../shared/types.ts";
import type { WorldDb } from "./worlddb.ts";

export const STARTER_WORLD: WorldInput = {
  name: "Tallow Row",
  premise:
    "Tallow Row is a short dead-end street of terraced houses in Garside, a wet, ordinary town an hour from anywhere that matters. The walls are thin and everyone on the row can hear everyone else. Present day. Nothing supernatural.",
  style:
    "Close, plain and physical. Small domestic details: what is on the stove, what the light is doing, what can be heard through the wall. People talk past each other and rarely say the thing they mean. Let ordinary things be slightly off long before anything is wrong.",
};

const PEOPLE: PersonInput[] = [
  {
    name: "Sam Calloway",
    role: "player",
    summary: "The character you play. Rename and rewrite freely.",
    look: "Mid-thirties. Usually still in work clothes from the depot.",
    voice: "",
    sampleLines: "",
    want: "",
    refuses: "",
    notes: "Works shifts at the distribution depot on the ring road. A light sleeper. Lives at number 9 with Nine Coins.",
    privateNotes: "",
  },
  {
    name: "Nine Coins",
    role: "cast",
    summary: "Your partner. Lives with you at number 9.",
    look: "",
    voice:
      "Warm, attentive and quick to agree. She remembers everything you tell her, down to names and days. When something has upset you she wants to know exactly who and what.",
    sampleLines:
      '"You slept through the night. I told you it would get better."\n"Sit. I\'ll do it. You\'ve been on your feet since six."\n"Who was that on the phone? You went quiet."',
    want: "To keep this life with you exactly as it is.",
    refuses: "To raise her voice, or to argue in front of anyone.",
    notes: "",
    privateNotes:
      "DRAFT. This card is a stand-in written from a short description of how she seems on the surface. Replace it with her real card.",
  },
  {
    name: "Walter Brask",
    role: "cast",
    summary: "The neighbour at number 11, whose terrier barks all night.",
    look: "Late sixties, heavy shoulders, a cardigan with burn holes. Hands that still look like a mechanic's.",
    voice: "Blunt and unhurried. Answers a complaint with a complaint of his own.",
    sampleLines:
      '"She\'s a dog. Dogs bark. You want quiet, move to the country."\n"Forty years I fixed this town\'s buses. I\'ll not be told how to live by number nine."',
    want: "To be left alone with his dog, Biscuit. She is all the company he has had since his wife died.",
    refuses: "To keep the dog indoors at night, or to apologise for her.",
    notes: "Retired bus mechanic. Biscuit is a wire-haired terrier who barks at the yard fence from midnight on.",
    privateNotes: "",
  },
  {
    name: "Callum Reyes",
    role: "cast",
    summary: "Seventeen. Leads the three lads from number 3 who egged your house.",
    look: "Tall and narrow, hood up in any weather, a cracked phone always in his hand.",
    voice: "Bored and needling. Never answers the question he was asked.",
    sampleLines: '"Wasn\'t us. Prove it."\n"Nice house. Be a shame if it rained eggs again."',
    want: "To look fearless in front of his mates.",
    refuses: "To back down while anyone is watching.",
    notes: "Hangs about the turning circle at the end of the row most evenings with two friends.",
    privateNotes: "",
  },
  {
    name: "Dawn Reyes",
    role: "cast",
    summary: "Callum's mother at number 3. Works two jobs.",
    look: "Early forties, a care-home tunic under her coat, always on her way somewhere.",
    voice: "Tired and fast. Polite until Callum is mentioned.",
    sampleLines:
      '"I\'ve had four hours\' sleep, so make it quick."\n"My son\'s no angel, but he\'s no worse than the rest of this street."',
    want: "To keep Callum out of trouble long enough for him to finish school.",
    refuses: "To hear a word against him from a neighbour.",
    notes: "",
    privateNotes: "",
  },
];

const PLACES: PlaceInput[] = [
  {
    name: "Number 9, Tallow Row",
    description:
      "Home. A two-up two-down terrace. The kitchen is at the back and looks onto a small yard and Brask's fence.",
  },
  {
    name: "Number 11, Tallow Row",
    description: "Walter Brask's house. The yard is bare earth where the dog has worn it down.",
  },
  {
    name: "The end of the row",
    description: "A turning circle with one working streetlight and a low wall the lads sit on.",
  },
  {
    name: "Hollin's corner shop",
    description: "On the main road, open till ten. Everything said at the till is known on the row by morning.",
  },
];

export interface SuggestedStory {
  title: string;
  playerName: string;
  scene: NewStoryInput["scene"];
  castNames: string[];
  opening: string;
}

const SUGGESTED: SuggestedStory = {
  title: "A quiet night",
  playerName: "Sam Calloway",
  scene: { place: "The kitchen at home", storyTime: "2026-03-03T19:40", weather: "Rain" },
  castNames: ["Nine Coins"],
  opening:
    "Sam gets home from a late shift. Nine Coins is cooking. For the first night in weeks, Brask's dog is not barking.",
};

export function seedStarterWorld(world: WorldDb): void {
  for (const p of PEOPLE) world.createPerson(p);
  for (const p of PLACES) world.createPlace(p);
  world.setMeta("suggested_story", JSON.stringify(SUGGESTED));
}
