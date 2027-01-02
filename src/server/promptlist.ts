// Every prompt a person can change in Settings: its name, what it is for,
// its default, and what in it the code leans on.
//
// The texts stay where they are, beside the code that uses them. This list
// only names them. A new job's prompt gets a line here and an `edited(...)`
// where it is read.

import { PLACE_RULES } from "./links/placing.ts";
import { createHash } from "node:crypto";
import type { PromptEdit } from "../shared/types.ts";
import { ACCOUNT_RULES, NOTE_RULES } from "./memory/notetaker.ts";
import { LORE_WORDS } from "./lore/words.ts";
import { NARRATOR_RULES } from "./narrator/rules.ts";
import { PRETEND_RULES } from "./pretend.ts";
import { SUGGEST_RULES } from "./suggest.ts";
import { CHAOS_RULES, EVIL_RULES } from "./rules/heads.ts";
import { BARGAIN_RULES } from "./rules/bargain.ts";
import { MYSTERY_CHECK, MYSTERY_RULES } from "./rules/truth.ts";
import { KEEPER_RULES } from "./rules/keeper.ts";
import { NEWCOMER_RULES } from "./newcomers/newcomers.ts";
import { PICTURE_RULES, PORTRAIT_RULES } from "./pictures/describe.ts";
import { DRESS_RULES } from "./dungeon/dress.ts";
import { BANTER_RULES } from "./dungeon/stock.ts";
import { PICK_RULES } from "./rulebook/closecall.ts";
import { FOUGHT_RULES, TALK_RULES } from "./rulebook/fightwords.ts";
import { TELL_RULES } from "./rulebook/tellwords.ts";
import { FILL_RULES } from "./rulebook/fromstory.ts";
import { ATTACK_RULES, CAST_RULES } from "./rulebook/whichblow.ts";
import { WHICH_RULES } from "./rulebook/whichroll.ts";
import { SEED_RULES } from "./seeds/seeds.ts";
import { SIBYL_RULES } from "./sibyl/asking.ts";
import { STOCK_RULES } from "./fresh/stock.ts";
import { NEW_PLACE_RULES } from "./links/newplaces.ts";
import { LINK_RULES, LINK_START_RULES } from "./links/reader.ts";
import { TRACKER_RULES } from "./rules/tracker-reader.ts";
import { HAND_RULES } from "./rules/knife.ts";
import { GRAPEVINE_RULES } from "./rules/rumours.ts";
import { WORD_RULES } from "./rules/wordof.ts";
import { DAY_RULES } from "./rules/days.ts";
import { DAY_PLAN_RULES } from "./rules/dayplan.ts";

const JSON_SHAPE =
  "It ends by asking for one JSON object, and the app reads the answer by the names in it. Keep that part as it is, or the answer can't be read and is thrown away.";

interface Listed {
  id: string;
  name: string;
  about: string;
  /** What in the text the code depends on. */
  leansOn: string;
  theDefault: string;
}

export const PROMPT_LIST: readonly Listed[] = [
  {
    id: "narrator",
    name: "The narrator's rules",
    about:
      "What the narrator is told about its job, before every reply in every world.",
    leansOn:
      "It explains each tag the app sends (<memory>, <now>, <says>, <here>, <heard>, <news>, <conditions>, <happens>, <director>). Sealed secrets rest on those lines: without them the narrator can give away what a person hides. It also sets how a spoken line is written, with the name in square brackets, which is how the story is drawn.",
    theDefault: NARRATOR_RULES,
  },
  {
    id: "noteTaker",
    name: "The note-taker's rules",
    about: "How a reply is turned into memory notes.",
    leansOn: `${JSON_SHAPE} A note that rests on someone's word must read "NAME said that ...": talk between people and what a character's page says they were told are built from that wording. Quotes are checked word for word against the story.`,
    theDefault: NOTE_RULES,
  },
  {
    id: "account",
    name: "The scene account rules",
    about:
      "How a finished scene is told in short, which is what the narrator rereads in place of the scene.",
    leansOn:
      "The account is sent to the narrator as what happened. One that leaves things out is how a story forgets.",
    theDefault: ACCOUNT_RULES,
  },
  {
    id: "lore",
    name: "What the narrator is told about lorebooks",
    about:
      "The words that go in front of what a world's lorebooks say, whenever any of it is told to the narrator.",
    leansOn:
      "It is three texts with a line of three dashes between them, and the two lines of dashes must stay: the app cuts it there. The first goes before entries told with the world's description, the second before entries that come up for a reply, the third before entries kept for last. The sentence that says the story is right where it has moved on is what stops an old book from overruling the story.",
    theDefault: LORE_WORDS,
  },
  {
    id: "tracker",
    name: "The scene tracker's rules",
    about:
      "How a reply is read for what it changed in the scene: the time, the place, the weather, who came and went, and what can be seen of each person.",
    leansOn: `${JSON_SHAPE} Every change has to quote the story, and the quotes are checked word for word. Time is asked for as minutes gone by or a jump of days to a time of day, never as a date: the app does the sums, and it never turns the clock back.`,
    theDefault: TRACKER_RULES,
  },
  {
    id: "links",
    name: "The rules for keeping links",
    about: "How a reply is read for what it changed between people, places, factions and things: who became what to whom, who has what now, and who died.",
    leansOn: `${JSON_SHAPE} The kinds of link are fixed names. Every item has to quote the story, and the quotes are checked word for word.`,
    theDefault: LINK_RULES,
  },
  {
    id: "newplaces",
    name: "The rules for places the story makes up",
    about: "Sent after the rules for keeping links, in the same request, while places the story makes up are kept: which new places a reply names, what they are and what they are inside.",
    leansOn: `${JSON_SHAPE} The name and the quote are checked against the story word for word, and the app decides which places are kept.`,
    theDefault: NEW_PLACE_RULES,
  },
  {
    id: "linkstart",
    name: "The rules for a world's first links",
    about: "How a world's relationships are worked out before play, from what is written about its people and places and in its lorebooks.",
    leansOn: `${JSON_SHAPE} The kinds of link are fixed names. Every item has to quote what is written about the world, and the quotes are checked word for word.`,
    theDefault: LINK_START_RULES,
  },
  {
    id: "places",
    name: "The rules for what is inside what",
    about: "How a world's places are put inside one another, up to the world, from what is written about it. Once for each world, and whenever you press the button on its Places page.",
    leansOn: `${JSON_SHAPE} The sizes are fixed names. A place that is made to hold others must be named in what is written about the world.`,
    theDefault: PLACE_RULES,
  },
  {
    id: "seed",
    name: "The rules for a world's starting material",
    about: "How people, places, Knives, chance cards and plots are suggested for a new world from a line or two about it. Only used when starting material is switched on in Settings, and only when you press the button.",
    leansOn: `${JSON_SHAPE} The first letter of each person's name is dealt by the app. Anything that names someone the world already has is thrown away, and nothing is added until you pick it.`,
    theDefault: SEED_RULES,
  },
  {
    id: "sibyl",
    name: "Sibyl's rules",
    about: "How Sibyl helps you build a world: what she may suggest, and how she writes a lorebook entry. Only used when you ask her something.",
    leansOn: `${JSON_SHAPE} The names of the changes ("make_entry" and the rest) are fixed, and one that is not on the app's own list never becomes a card, whatever is written here. Nothing she writes is saved until you keep it.`,
    theDefault: SIBYL_RULES,
  },
  {
    id: "opponents",
    name: "The rules for opponents from the story",
    about: "How the latest of a story is read for who your character is up against, as stat blocks of the rule book and how many of each. Only used in a world played by the rule book the Full way, and only when you press \"Fill in from the story\" on the Fight panel.",
    leansOn: `${JSON_SHAPE} A name that is not one of the rule book's stat blocks is thrown away and said, and nobody is brought in until you press the button for that.`,
    theDefault: FILL_RULES,
  },
  {
    id: "whichRoll",
    name: "The rules for which roll to make",
    about: "How the latest of a story, and the line you have begun, are read for the roll they call for: who, which skill, how hard and what for. Only used in a world played by the rule book, each time you open the Roll screen.",
    leansOn: "It ends by asking for one <check> line, or one <none> line, and the app reads the answer by the names in it. Keep both as they are, or the answer can't be read and nothing is filled in. Nothing is rolled until you press Roll.",
    theDefault: WHICH_RULES,
  },
  {
    id: "whichAttack",
    name: "The rules for which attack to make",
    about: "How the latest of a story, and the line you have begun, are read for the attack they call for: who, whom, with what, and what stands in the way. Only used in a world played the Full way, each time you open the Attack screen.",
    leansOn: "It ends by asking for one <attack> line, or one <none> line, and the app reads the answer by the names in it. Keep both as they are, or the answer can't be read and nothing is filled in. Nothing is rolled until you press Roll the attack.",
    theDefault: ATTACK_RULES,
  },
  {
    id: "whichCast",
    name: "The rules for which spell to cast",
    about: "How the latest of a story, and the line you have begun, are read for the spell they call for: who casts it, which one, and at whom. Only used in a world played the Full way, each time you open the Cast screen.",
    leansOn: "It ends by asking for one <cast> line, or one <none> line, and the app reads the answer by the names in it. Keep both as they are, or the answer can't be read and nothing is filled in. Nothing is cast until you press Cast it.",
    theDefault: CAST_RULES,
  },
  {
    id: "newcomer",
    name: "The rules for a newcomer's card",
    about: "How someone the narrator made up is given a card, once they have spoken in two replies. Only used when keeping newcomers is switched on in Settings.",
    leansOn: `${JSON_SHAPE} What they want is decided by the app and handed over in one line; a want that comes back without the name it was given is thrown away.`,
    theDefault: NEWCOMER_RULES,
  },
  {
    id: "stock",
    name: "The rules for a person's own ways",
    about: "How each person's own ways of showing a moment are written, once, from their card. Only used when fresh material is switched on in Settings.",
    leansOn: `${JSON_SHAPE} The six kinds of moment are fixed names in the answer; a kind that is left out simply has nothing to deal.`,
    theDefault: STOCK_RULES,
  },
  {
    id: "keeper",
    name: "The keeper's rules",
    about:
      "The check after each reply: which conditions ended, what was found, what was heard.",
    leansOn: JSON_SHAPE,
    theDefault: KEEPER_RULES,
  },
  {
    id: "evil",
    name: "Evil's rules",
    about: "How the head called Evil offers its ideas.",
    leansOn: JSON_SHAPE,
    theDefault: EVIL_RULES,
  },
  {
    id: "bargain",
    name: "Evil's bargain",
    about: "How Evil tells that your character has lost something, and makes its two offers.",
    leansOn: JSON_SHAPE,
    theDefault: BARGAIN_RULES,
  },
  {
    id: "chaos",
    name: "Chaos's rules",
    about: "How the head called Chaos offers its ideas.",
    leansOn: JSON_SHAPE,
    theDefault: CHAOS_RULES,
  },
  {
    id: "hand",
    name: "The hand's rules",
    about:
      "How the next step of a slow-burning secret is planned, off the page.",
    leansOn: `${JSON_SHAPE} It plans from what is sealed, so a change here can make a secret come out early or not at all.`,
    theDefault: HAND_RULES,
  },
  {
    id: "grapevine",
    name: "The grapevine's rules",
    about:
      "How a piece of talk is reworded as it passes from one person to the next.",
    leansOn: "The answer is kept as the new telling, as it is written.",
    theDefault: GRAPEVINE_RULES,
  },
  {
    id: "pretend",
    name: "The pretend player's rules",
    about: "How the app plays a second story by itself.",
    leansOn:
      "The answer is sent to that story's narrator as the player's message.",
    theDefault: PRETEND_RULES,
  },
  {
    id: "suggest",
    name: "The rules for ideas of what to do next",
    about: "How the app writes three things your character could do, when you ask for ideas. Off until switched on in Settings.",
    leansOn: "The answer must be one JSON object with a list called moves, each a line of text or an object with the line under move. Anything else is read as no ideas.",
    theDefault: SUGGEST_RULES,
  },
  {
    id: "mystery",
    name: "The rules for a mystery",
    about: "How a story's mystery is thought up, its answer first. Off until switched on in Settings.",
    leansOn: `${JSON_SHAPE} A plan needs at least four clues, each at a place or with a person of the world, with exactly one that comes by itself and one that settles it.`,
    theDefault: MYSTERY_RULES,
  },
  {
    id: "mysteryCheck",
    name: "The rules for checking a mystery",
    about: "What a second request looks for in the plan of a mystery. One that fails is thrown out and another is written.",
    leansOn: "The answer must be one JSON object with a list called fails, empty when the plan holds. Anything else counts as not passed.",
    theDefault: MYSTERY_CHECK,
  },
  {
    id: "fightTalk",
    name: "The rules for talk in a fight",
    about: "What the people fighting beside you call back when you say something to them. Only in a world played the Full way.",
    leansOn: `${JSON_SHAPE} An enemy named under target is whom that person goes for from then on, when the app plays their turn.`,
    theDefault: TALK_RULES,
  },
  {
    id: "fightPick",
    name: "The rules for a close call in a fight",
    about: "How an AI picks between moves that are about as good as each other for somebody who fights beside you. Only in a world played the Full way where that is switched on, in Settings under Rules.",
    leansOn: "The answer must be one number inside <pick></pick>. Anything else, or a number that is not on the list, is not used, and the app does what it thinks best.",
    theDefault: PICK_RULES,
  },
  {
    id: "dungeonStock",
    name: "The rules for what is told and said in a dungeon",
    about: "How each room of a dungeon is told of as you find it, and the short things said by those who walk it with you. All of it is written once, as you go in. Only in a world played the Full way.",
    leansOn: "The answer must be JSON with a list called parts, each with at and tell, or with at, who and line. A part in any other form is not used. With none, the rooms are told of in the dungeon's own words and the party walks in silence.",
    theDefault: BANTER_RULES,
  },
  {
    id: "dungeonDress",
    name: "The rules for making a dungeon fit the story",
    about: "How the rooms of a dungeon the story has come to get their names, and what there is to see and find in them. The app has laid it out by then. Written once for each dungeon, as the story comes to it. Only in a world played the Full way.",
    leansOn: "The answer must be JSON with key, prize, and the lists rooms, things and foes, each with the ids of the plan. A part in any other form is not used, and the plan's own plain words stay for it.",
    theDefault: DRESS_RULES,
  },
  {
    id: "fightTell",
    name: "The rules for what you tell the narrator in a fight",
    about: "How the narrator answers when you tell it what you do in a fight, and what the app then does by the rule book. Only in a world played the Full way.",
    leansOn: `${JSON_SHAPE} The app does what stands under does, where, next and guard, and throws the die for roll. Any other word there is not understood, and the answer is not used.`,
    theDefault: TELL_RULES,
  },
  {
    id: "fightTold",
    name: "The rules for telling a fight in short",
    about: "How a finished fight becomes the few sentences that stand for it in the story. Only in a world played the Full way.",
    leansOn: "The answer goes into the story as it is written, and the narrator is given it in place of every roll. What it leaves out is forgotten.",
    theDefault: FOUGHT_RULES,
  },
  {
    id: "word",
    name: "What people have heard of you",
    about:
      "What the narrator is told, for one reply, about how to use what the people in the scene could have heard of your character. Off until switched on in Settings.",
    leansOn:
      "It stands above a list the app makes by itself, of who has heard what. The list is sent as it is whatever you write here.",
    theDefault: WORD_RULES,
  },
  {
    id: "days",
    name: "What people would be at, at this hour",
    about: "What the narrator is told, for one reply, about how to use where people usually are at the story's hour. Off until switched on in Settings.",
    leansOn: "It stands above a list the app makes by itself from the days on a world's page. The sentence that says the story wins is what stops a habit from overruling what has happened.",
    theDefault: DAY_RULES,
  },
  {
    id: "dayplan",
    name: "The rules for writing someone's day",
    about: "How the app writes days for the people you tick, when you ask for that on a world's page Schedules. Only there when days are switched on in Settings.",
    leansOn: `${JSON_SHAPE} A line with no day, no hour or no place is left out.`,
    theDefault: DAY_PLAN_RULES,
  },
  {
    id: "picture",
    name: "The rules for describing a moment to draw",
    about: "How a reply is put into words for a picture of it. Only used once ComfyUI is set up in Settings, under Pictures.",
    leansOn: "The whole answer is what is drawn, so it must hold the description and nothing else. The rule about anyone under eighteen, and that nothing is sexual, is in here and nowhere else.",
    theDefault: PICTURE_RULES,
  },
  {
    id: "portrait",
    name: "The rules for describing a person to draw",
    about: "How a person is put into words for their portrait, when you ask for that. Only used once ComfyUI is set up in Settings, under Pictures.",
    leansOn: "The whole answer goes into the box of words, so it must hold the description and nothing else. The rule about anyone under eighteen, and that nothing is sexual, is in here and nowhere else.",
    theDefault: PORTRAIT_RULES,
  },
];

export const PROMPT_MAX = 60_000;

/** A short mark of a text, to tell later whether a default has changed. */
export function markOf(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 16);
}

/** What was saved for one prompt: the person's text, and the mark of the default it was made from. */
export interface StoredEdit {
  text: string;
  base: string;
}

/** The list as Settings shows it. */
export function promptEdits(stored: Record<string, StoredEdit>): PromptEdit[] {
  return PROMPT_LIST.map((p) => {
    const own = stored[p.id];
    const text =
      own && own.text.trim() && own.text !== p.theDefault ? own.text : null;
    return {
      id: p.id,
      name: p.name,
      about: p.about,
      leansOn: p.leansOn,
      theDefault: p.theDefault,
      text,
      // The default has been rewritten by an update since the person made theirs. Theirs is kept.
      defaultChanged:
        text !== null && own !== undefined && own.base !== markOf(p.theDefault),
    };
  });
}
