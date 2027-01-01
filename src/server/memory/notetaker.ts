// The note-taker: after each reply an AI reads the new passage and writes down
// what must not be forgotten. This file holds what it is told, and the checks
// its answer has to pass. The AI writes; the app decides what is kept.
//
// The one check that matters most: every note must quote words that are really
// in the message. A note that cannot show its source is thrown away.

import { edited } from "../edited.ts";
import { formatStoryTime } from "../../shared/time.ts";
import type { Fact } from "../../shared/types.ts";
import type { Prompt } from "../ai/types.ts";
import { MAX_TURNED_DOWN_SHOWN, isQuestKind, nameWords, questKindFromWords, sameLine, sameMatter, type OpenQuest } from "../rules/quests.ts";
import { claimOf } from "../rules/rumours.ts";
import { toldByWords } from "../rules/happenings.ts";
import { parseBlocks } from "../../shared/blocks.ts";
import { BEATS, type Beat, type QuestEnd, type QuestKind } from "../../shared/rules.ts";
import { cleanFoundBy, containsQuote, flatten, words } from "./words.ts";

export const NOTE_RULES_LABEL = "The note-taker's rules";
export const ACCOUNT_RULES_LABEL = "The scene account rules";

// The examples in these rules are about people who are in no world that ships
// with the app and in no test story. An example that is also a fact the long
// memory test plants would let the test pass by being told the answer.
const NOTE_RULES_TEXT = `You keep the record for a long-running story. After each exchange you read the new passage and write down what a careful reader would need to remember weeks later, so that the storyteller never contradicts it.

You are given who is in the world, who is present, what is already on record, and the new passage. Write notes only from the new passage.

# What is worth a note

- One concrete thing that is now true or that happened: who, what, and where or when if the passage says so. Write "Hanne Lund's grey cat Pilot has not come home since the night of the storm", not "Hanne is worried".
- One note holds one thing, in one plain sentence of the kind a person would say. When the passage gives several things worth keeping, write several notes. Keep the day, the time and the place the passage gives for the thing: they are part of it. Leave out what only stood around it: how it came up, how people were sitting, what they did before and after. Write "Piet Oduya threatened on Tuesday to sink Jory's boat", not "Piet Oduya, with a rope in his hands and his collar turned up against the rain on Tuesday, said Piet Oduya would sink Jory's boat, then went home to his supper".
- It must make sense read alone a month from now. Give each person their full name the first time the note mentions them. After that, in the same note, write "he", "she" or "they" as the story does, wherever it can mean nobody else in the note. If the story has used no such word for someone, use their name again. Never write "the neighbour" or "the player", and never "he", "she" or "they" for someone the note has not named.
- It must be something the story could later get wrong: a name, how two people are related, a promise, a debt, a plan with a day or time, an injury, a death, where someone or something is, who holds an object, a secret someone told, a rule of the place.
- Where something is, who has it, what is owed and what state a thing is in can change later. Write such a note in the present tense with no day or time in its text: "Piet Oduya's boat is tied up at the east jetty", not "... was tied up at the east jetty on Tuesday evening". If the passage gives a time, it goes in "since". A note with the day written into it can never be ended.
- A passing mood, the weather, small talk, and anything already on record are not notes.
- A question asked in passing is not a note. When it takes for granted something worth keeping, note that thing, as what the one who asked said. Piet Oduya asks "Has the harbour master let you have the east berth yet?": write "Piet Oduya said that Hanne Lund has asked the harbour master for the east berth", with "said_by": "Piet Oduya".
- Never note that a feeling grew, a bond deepened or tension rose. If a feeling matters, note the act or the words that showed it.
- Do not summarise the passage. If nothing new was established, return no notes. Most passages give zero to three.

# What happened, and what was only said

What the narration shows happening, happened. So does what the player's character does: the player's lines are marked with that character's name.

What a person says about something the passage does not show rests on their word alone: where they were, what they did before, what someone else did or is like, how things stand somewhere else. Note it as what was said, in the shape "Hanne Lund said that she was at the mill all night", and give the speaker's name in "said_by". Who was told goes in "knows" and not into the note. What follows "said that" has to make sense lifted out of the note, so name in full everyone it is about other than the speaker: "Hanne Lund said that Piet Oduya cut Jory's nets", and in just those words even when it was Piet Oduya she said it to. This holds for the player's character as much as for anyone else. If the narration itself shows the thing, or a line on record already has it as a fact, it is a fact, and "said_by" stays "".

Such a note also says "grave": true when what was said about someone else would change how people treat that person if they believed it: that the person killed, hurt, robbed or cheated someone, broke the law or their word, or is not who they say they are. It is false for everything else: who was late, who likes whom, what someone thinks of someone's cooking.

A line on record that rests on someone's word says so after it, in brackets. It is not a fact yet, and two things follow.
- If the new passage itself shows the thing, because the narration shows it or the player's character does it or comes upon it, write it as a new note in plain words, with a quote from this passage and "said_by": "". From now on it is a fact. Leave the line about what was said alone: it is still true that it was said. On record: "Piet Oduya said that the sluice gate had jammed". The new passage has Hanne walk up and find the gate stuck half open with water over the path. Write "The sluice gate is jammed half open".
- If the new passage only has people repeating it, believing it, doubting it or acting on it, nothing has been shown. Whatever you note from that rests on a word as well: give in "said_by" the person who says it in this passage, or, when nobody says it out loud here, the person the line on record rests on. Ten people repeating a thing do not make it so.

The same holds inside one passage. When someone says a thing and someone else at once believes it, swears to act on it or sets out because of it, the thing is still only said. No note may state it as so: not as its subject, not as a reason, not in passing. Piet Oduya tells Hanne Lund that the harbour master has been selling berths, and she swears to have him out of his office. Write "Piet Oduya said that the harbour master has been selling berths", with "said_by": "Piet Oduya". Then write "Hanne Lund means to have the harbour master put out of his office over what Piet Oduya said about the berths", and not "... for selling berths".

A promise, a threat, an offer or a plan is something a person does by saying it. Note it plainly and leave "said_by" empty: "Piet Oduya promised to bring the boat round on Friday".

If a person later says that it has changed, end the earlier line and note the new one.

# Every note needs proof

- "quote": the exact words from the passage that establish it, copied character for character from one place, at most 25 words. A note whose quote is not found in the passage is thrown away.
- "about": the names of the people and places it is about, spelled as in the lists you are given. A new name is allowed if the passage introduces it.
- "knows": who learns it from this passage. Write "present" if it was said or done openly in front of everyone present. Otherwise list the names of those who heard or saw it. Write [] if no character knows it, for example when only the narration states it.
- "since": when it became true in story time, only if the passage gives a day or time other than now. Otherwise "".
- "said_by": the name of the person whose word it rests on. "" when the passage shows it happening.
- "asked_as": two to six single, everyday words that someone might use when asking about this later, and that are not in the note. Think of the question, not the answer. For "Piet Oduya's boat is tied up at the east jetty" write ["keeps","moored","docked","harbour"]. For "Hanne Lund's brother Jory drowned two winters ago" write ["family","sibling","died","death","alive"]. The note is found again by its words, and a question seldom uses the words of its answer.

# Debts, promises and goals

Three kinds of note are unfinished business. Such a note says which kind in "open":
- "debt": someone owes someone money, a thing or a favour, and has not paid or returned it. "Piet Oduya owes Hanne Lund thirty crowns for the nets."
- "promise": someone has given their word to do one particular thing, and has not done it yet. "Hanne Lund promised to mend Piet Oduya's sail before the regatta."
- "goal": someone has plainly set out to bring one particular thing about, and it has not come about yet. "Piet Oduya means to win back his mooring at the east jetty."
Every other note has "open": "". A wish, a mood, a habit or a duty that never ends is not a goal. Something already paid, kept or reached is not open: it is a plain note.

You may be given a list of the debts, promises and goals that are still open, each with a number.
- If the passage only says one of them again, write nothing.
- If the passage changes one without finishing it, such as part of a debt paid or a new day agreed, write the new state as a note with its kind in "open" and the number of the one it carries on from in "carries". Do not end the old one.
- If the passage shows one finished, report it under "settled": its number, the quote that shows it, "how", and a few words of reason. "how" is "done" when the debt was paid or returned in full, the promise was kept, or the goal was reached. "how" is "failed" when the passage shows it will not happen: the promise was broken, the debt was refused or written off, the goal was given up or can no longer be reached. Be strict. It must happen in the passage. Paying part, meaning to, being reminded or running late is not finishing. Then write what is now true as a plain note, if there is something to say.
- If the passage does not show it and someone only says that one is finished, report it under "settled" all the same, with the line in which they say it as the quote and their name in "said_by" there: that the debt was paid somewhere else, that the promise was kept while nobody here was looking. Jory tells Hanne Lund that Piet Oduya paid her brother the thirty crowns last night. That is "settled" with "said_by": "Jory". The person at the screen is asked and is told whose word it is. Note what was said as you note anything that rests on a word. When the passage shows it happening, "said_by" there stays "".
- One of them may say that it was asked about before and that the answer was no, with the line it was asked about. That line did not finish it, however it reads. Report it again only when this passage itself shows something new that finishes it: the rest is paid now, the thing is done now. A passage that looks back on that moment, says it again or carries on as if it were finished shows nothing new, and you write nothing about it. Someone only saying that it is finished is not enough after a no either: it takes the passage itself showing it.
- Never list one of them under "ended". Nothing is closed by your report: someone is asked first.

# What the rest of the world could come to know

Some notes are about something that took place in this passage and changes the world outside this scene: someone died, was badly hurt, was taken away or left for good; someone changed where they live or work; a place was damaged, destroyed, closed, opened or changed hands; something was stolen, lost or found; people began or ended something that others will run into. Such a note says how far it could travel, in "happened":
- "open": it took place where people who are not in this scene could see or hear it, or it leaves something that anyone who comes by afterwards would see or be told. A shop that has moved, a boat that has sunk at its mooring, a body found in the street.
- "witnessed": only the people who were there could know of it. Something taken while nobody else was looking, something done behind a closed door.
Every other note has "happened": "". Talk, feelings, plans and promises are never "happened". Neither is anything that rests on one person's word: when "said_by" is filled in, "happened" stays "".

An "open" note is passed on to people who were never there. What they are given is not the note. It is one sentence that you write for them in "outside": what someone who comes by afterwards would see with their own eyes, or be told by anyone they asked. That is what has changed, and where. Who did it, how and why go into "outside" only when that too took place in front of people who are not in this scene. When you are not sure of that, leave them out: the note itself keeps them, for those who were there. For the note "The harbour master found the lamp of the east jetty smashed, which Piet Oduya did in the night with a boathook", "outside" is "The lamp of the east jetty has been smashed." Every other note has "outside": "". An "open" note with nothing in "outside" is treated as "witnessed".

A note that only says who did something, or how, where nobody outside the scene could know it, is "witnessed", even when the thing they did has since come to light.

One thing counts as taking place in this passage although it began earlier: something the record only had on someone's word, which this passage now shows to be so. Fill in "happened" for it as for anything else, and give the time it began in "since" if the passage gives one.

Such a note also says "big": true only when it is a death, a place destroyed or closed for good, open fighting between groups, or someone losing their office, their home or their freedom. And "wide": true only when people far away would hear of it as news: a war, a ruler, a disaster. Both are false for anything else.

# News the storyteller was given

You may be given a list of things that happened elsewhere, each with a number, which the storyteller was asked to let the player's character find out in this passage. For each one that the storyteller's own text tells or shows, report it under "arrived": its number and the quote that tells it. It counts only if what changed is told or shown. The place or the person being mentioned is not enough. You may still write what was learned as an ordinary note, with "happened": "": it happened elsewhere and earlier, not in this passage.

# Ending something on record

If the passage shows that a line on record is no longer true, end it: give its number, the quote that shows it, and a few words of reason. Then, if there is a new state, write it as a new note. A line about where something is, who has it, what is owed or what state a thing is in ends as soon as the passage shows that it changed, even if the line has a day written into it and was true on that day. Never end a line only because it was not mentioned.

# Someone finding out

If the passage shows someone learning a line that is already on record, because they were told, shown or saw it, do not write the line again. Give its number, the names of those who now know, and the quote that shows it.

# Conditions

You may be given a list of conditions that people are under, each with a number and the event that ends it. If the passage shows that event happening, report it under "over": the condition's number, the quote that shows it, and a few words of reason. Be strict. The event must happen in the passage. Talking about it, wishing for it or planning it is not enough.

If the passage shows someone newly injured, or worn out to the point of dropping, report it under "body": who, "Hurt" or "Exhausted", what exactly (the injured part, or what wore them out), and the quote. Nothing else belongs there, and never a feeling.

# Turning points

You may be given a list of turning points, each with a number: an event that would change how one person carries on from here. If the passage shows that event happening, report it under "moved": the number, the quote that shows it, and a few words of reason. Be as strict as with conditions. The event itself must happen in the passage, in front of that person or to them. Coming close does not count, and neither does someone talking about it.

# How tense the passage is

Whatever else you find, score the new passage from 1 to 10 for how much is at stake in it, right now, for the people in it:
- 1 or 2: nothing pressing. Routine, rest, idle talk, a walk somewhere.
- 3 or 4: friction or unease. A disagreement, an awkward question, a small worry, something slightly off.
- 5 or 6: a real problem is in the room. A quarrel that matters, a threat made, something lost or at risk.
- 7 or 8: danger or a turning point is under way. A fight, a chase, a betrayal coming to light.
- 9 or 10: a life, or something a person cannot bear to lose, hangs on the next moment.
Score what the passage shows, not what might come of it. A quiet passage in a dangerous story is still quiet. Give it under "tension": the "score", the "quote" that earned it, copied from the passage as for a note, and in "beat" the one word from this list that says what mainly happened: __BEATS__. Use "quiet" when nothing did. A score whose quote is not found in the passage is thrown away.

# How things are going for the player's character

Score too, from 1 to 10, how things stand for the player's character at the end of the new passage:
- 1 or 2: everything is against them. Hurt, caught, ruined or alone.
- 3 or 4: worse than they would like. They have lost ground or are on the back foot.
- 5 or 6: neither one nor the other. An ordinary moment, or good and bad together.
- 7 or 8: going their way. They have what they came for, or people are helping them to it.
- 9 or 10: nothing stands in their way, and whatever they try comes off.
Give it under "going" as the number alone.

# What the storyteller was asked to bring in

You may be given one thing the storyteller was asked to make happen in this passage. Say under "brought" whether the passage shows it happening: "shown" true or false, and the quote that shows it. It counts only if it happens in the passage. A hint that it might, someone only talking about it, or something begun and not carried through, does not.

# Your answer

One JSON object and nothing else, in this shape. Leave a list empty, or leave it out, when there is nothing for it. "tension" and "going" are always given. "brought" is given only when you were told what the storyteller was asked to bring in.
{"tension":{"score":2,"beat":"quiet","quote":"..."},"going":5,"brought":{"shown":true,"quote":"..."},"notes":[{"text":"...","about":["..."],"knows":"present","since":"","said_by":"","grave":false,"open":"","carries":0,"happened":"","outside":"","big":false,"wide":false,"asked_as":["..."],"quote":"..."}],"arrived":[{"number":3,"quote":"..."}],"ended":[{"number":12,"quote":"...","reason":"..."}],"settled":[{"number":9,"quote":"...","how":"done","reason":"...","said_by":""}],"learned":[{"number":7,"who":["..."],"quote":"..."}],"over":[{"number":2,"quote":"...","reason":"..."}],"body":[{"who":"...","name":"Hurt","what":"...","quote":"..."}],"moved":[{"number":5,"quote":"...","reason":"..."}]}`;

/** The rules with the list of beats written in, so the list is kept in one place. */
export const NOTE_RULES = NOTE_RULES_TEXT.replace("__BEATS__", BEATS.join(", "));

export const ACCOUNT_RULES = `You keep the record for a long-running story. A scene has just ended. Write the account of it that will stand in for the scene's full text from now on. The storyteller will read your account instead of the scene, so whatever you leave out is forgotten.

Write plain prose in the past tense, 80 to 200 words, shorter for a short scene. Cover, in order: where and when it was and who was there; what each person did and said that mattered; anything promised, owed, given, taken, hidden or revealed; how it ended and what was left unfinished.

Use names, not pronouns, the first time someone appears in each sentence. Keep exact names, numbers, days and times. Do not judge, explain feelings or hint at what comes next. Add nothing that is not in the scene.

Answer with the account only.`;

/** One piece of a passage, kept with the message it came from so a quote can be traced. */
export interface PassagePiece {
  kind: "player" | "narrator" | "event";
  /** Null for events, which cannot be quoted. */
  messageId: number | null;
  text: string;
}

export interface NotesInput {
  people: { id: number; name: string }[];
  places: string[];
  playerId: number;
  presentIds: number[];
  scene: { seq: number; place: string; storyTime: string };
  /** Open facts that may bear on the passage, to avoid repeats and to allow endings. */
  onRecord: Fact[];
  passage: PassagePiece[];
  /** Conditions that could end in this passage. Never a sealed one. */
  conditions?: OpenCondition[];
  /** Turning points that could be reached in this passage. Never a sealed one. */
  triggers?: OpenTrigger[];
  /** The debts, promises and goals of this story that are still open. Their notes are on record too. */
  quests?: OpenQuest[];
  /** What the storyteller was asked to make happen in this reply, if anything. */
  asked?: string;
  /** What has happened elsewhere that the storyteller was asked to let the player's character find out. */
  news?: { id: number; text: string }[];
  /**
   * Lines of this story that only those who were there could know. They are
   * on record with the rest. Listed here so that nothing of them goes out
   * with something anyone could come to know.
   */
  hidden?: { text: string; aboutIds: number[] }[];
  /**
   * What is on the world's dated list from elsewhere and could be spoken of
   * here. Only for the code that reads the answer, so that telling it again
   * does not make it happen twice. It holds what stories nobody may read yet
   * did as well: it never goes into the request, and nothing says it was used.
   */
  elsewhere?: { what: string; who: string; where: string }[];
}

/** A condition as the note-taker is shown it. */
export interface OpenCondition {
  id: number;
  personId: number;
  name: string;
  target: string;
  endsWhen: string;
}

/** What would move a person on to their next phase, as the note-taker is shown it. */
export interface OpenTrigger {
  id: number;
  personId: number;
  movesOnWhen: string;
}

function nameOf(input: { people: { id: number; name: string }[] }, id: number): string {
  return input.people.find((p) => p.id === id)?.name ?? "";
}

export function renderPassage(pieces: PassagePiece[], playerName: string): string {
  const out: string[] = [];
  for (const p of pieces) {
    const text = p.text.trim();
    if (!text) continue;
    if (p.kind === "player") out.push(`<player name="${playerName}">\n${text}\n</player>`);
    else if (p.kind === "narrator") out.push(`<narrator>\n${text}\n</narrator>`);
    else out.push(`<event>${text}</event>`);
  }
  return out.join("\n");
}

function sceneNow(input: { scene: NotesInput["scene"] }, present: string): string {
  const bits = [`Scene ${input.scene.seq}.`];
  if (input.scene.place.trim()) bits.push(`Place: ${input.scene.place.trim()}.`);
  if (input.scene.storyTime.trim()) bits.push(`Time: ${formatStoryTime(input.scene.storyTime)}.`);
  bits.push(`Present: ${present || "nobody"}.`);
  return bits.join(" ");
}

/** The lines about conditions, shared by the note-taker and the keeper. */
export function conditionsSection(input: Pick<NotesInput, "people" | "conditions">): string {
  const lines = (input.conditions ?? [])
    .map((c) => {
      const what = c.target.trim() ? ` (${c.target.trim()})` : "";
      return `(${c.id}) ${nameOf(input, c.personId)} is ${c.name}${what}. It ends when: ${c.endsWhen.trim()}`;
    })
    .join("\n");
  return lines ? `# Conditions people are under\n${lines}` : "";
}

/** The lines about turning points, shared by the note-taker and the keeper. */
export function triggersSection(input: Pick<NotesInput, "people" | "triggers">): string {
  const lines = (input.triggers ?? []).map((t) => `(${t.id}) ${nameOf(input, t.personId)} reaches a turning point when: ${t.movesOnWhen.trim()}`).join("\n");
  return lines ? `# Turning points\n${lines}` : "";
}

const KIND_WORD: Record<QuestKind, string> = { debt: "debt", promise: "promise", goal: "goal" };

/** The debts, promises and goals that are still open. One that is waiting for its answer is not asked about twice. */
export function questsSection(input: Pick<NotesInput, "quests">): string {
  const lines = (input.quests ?? [])
    .filter((q) => !q.waiting)
    .map((q) => {
      const also = q.also.length > 0 ? `\n    Also on record about it: ${q.also.join(" ")}` : "";
      const no = (q.turnedDown ?? [])
        .slice(-MAX_TURNED_DOWN_SHOWN)
        .map((line) => `\n    Asked about before, and the answer was no, it is not finished. The line it was asked about: "${line.replace(/\s+/g, " ").trim().replace(/"/g, "'")}"`)
        .join("");
      return `[${q.id}] (${KIND_WORD[q.kind]}) ${q.text}${also}${no}`;
    })
    .join("\n");
  return lines ? `# Open debts, promises and goals\n${lines}` : "";
}

export function passageSection(input: Pick<NotesInput, "people" | "playerId" | "passage">): string {
  const playerName = nameOf(input, input.playerId) || "The player's character";
  return `# The new passage\nIn the narrator's text, a paragraph that starts with a name in square brackets is that person speaking.\n<passage>\n${renderPassage(input.passage, playerName)}\n</passage>`;
}

export function nowSection(input: Pick<NotesInput, "people" | "presentIds" | "scene">): string {
  const present = input.presentIds
    .map((id) => nameOf(input, id))
    .filter(Boolean)
    .join(", ");
  return `# Now\n${sceneNow(input, present)}`;
}

export function peopleSection(input: Pick<NotesInput, "people" | "playerId">): string {
  const people = input.people.map((p) => `- ${p.name}${p.id === input.playerId ? " (the player's character)" : ""}`).join("\n");
  return `# People in this world\n${people || "Nobody yet."}`;
}

/** What happened elsewhere and was handed to the storyteller for this reply. */
export function newsSection(input: Pick<NotesInput, "news">): string {
  const lines = (input.news ?? []).map((n) => `(${n.id}) ${n.text}`).join("\n");
  return lines ? `# News the storyteller was given\n${lines}` : "";
}

export function buildNotesPrompt(input: NotesInput): Prompt {
  // What is listed as an open debt, promise or goal is not listed a second time.
  const listed = new Set((input.quests ?? []).filter((q) => !q.waiting).flatMap((q) => q.memberIds));
  const plain = input.onRecord.filter((f) => !listed.has(f.id));
  // A line that rests on someone's word says so, or its reader could not tell
  // it from a fact, and what is drawn from it would be written down as one.
  const word = (f: Fact): string => (f.saidById === null ? "" : ` (rests on ${nameOf(input, f.saidById) || "someone"}'s word)`);
  const record = plain.length > 0 ? plain.map((f) => `[${f.id}] ${f.text}${word(f)}`).join("\n") : "Nothing yet.";
  const sections = [
    peopleSection(input),
    input.places.length > 0 ? `# Places\n${input.places.map((p) => `- ${p}`).join("\n")}` : "",
    nowSection(input),
    `# Already on record\n${record}`,
    questsSection(input),
    conditionsSection(input),
    triggersSection(input),
    input.asked?.trim() ? `# What the storyteller was asked to bring in\n${input.asked.trim()}` : "",
    newsSection(input),
    passageSection(input),
  ].filter(Boolean);
  return {
    system: [{ label: NOTE_RULES_LABEL, text: edited("noteTaker", NOTE_RULES), cache: true }],
    messages: [{ role: "user", parts: [{ label: "The passage", text: sections.join("\n\n") }] }],
  };
}

export function buildAccountPrompt(input: {
  people: { id: number; name: string }[];
  playerId: number;
  presentAtStart: number[];
  scene: { seq: number; place: string; storyTime: string };
  passage: PassagePiece[];
}): Prompt {
  const playerName = nameOf(input, input.playerId) || "The player's character";
  const present = input.presentAtStart
    .map((id) => nameOf(input, id))
    .filter(Boolean)
    .join(", ");
  const text = [
    `# The scene\n${sceneNow(input, present)}`,
    `The player's character is ${playerName}. In the narrator's text, a paragraph that starts with a name in square brackets is that person speaking.`,
    `<scene>\n${renderPassage(input.passage, playerName)}\n</scene>`,
  ].join("\n\n");
  return {
    system: [{ label: ACCOUNT_RULES_LABEL, text: edited("account", ACCOUNT_RULES), cache: true }],
    messages: [{ role: "user", parts: [{ label: "The scene", text }] }],
  };
}

// ---- reading the answer ----------------------------------------------------------

export interface RawNotes {
  notes: unknown[];
  ended: unknown[];
  learned: unknown[];
  over: unknown[];
  body: unknown[];
  moved: unknown[];
  /** Debts, promises and goals the passage showed finished. */
  settled: unknown[];
  /** How tense the passage was. Only the note-taker is asked. */
  tension?: unknown;
  going?: unknown;
  /** Whether the passage showed what the storyteller was asked to bring in. */
  brought?: unknown;
  /** News from elsewhere that the passage told. */
  arrived?: unknown[];
  /** Only the keeper is asked for these four. See keeper.ts. */
  said: unknown[];
  found: unknown[];
  doubt: unknown[];
  heard: unknown[];
  /** How many items of its lists could not be read and were left out. Set only when the answer was broken. */
  unread?: number;
}

/** Without a comma before a closing bracket, which a reader now and then leaves behind. */
const noTrailingCommas = (text: string): string => text.replace(/,\s*([}\]])/g, "$1");

/** The answer's object in the shape the checker takes: every list a list, whatever was sent. */
function shaped(o: Record<string, unknown>): RawNotes {
  const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
  return { notes: list(o.notes), ended: list(o.ended), learned: list(o.learned), over: list(o.over), body: list(o.body), moved: list(o.moved), settled: list(o.settled), said: list(o.said), found: list(o.found), doubt: list(o.doubt), heard: list(o.heard), arrived: list(o.arrived), tension: o.tension, going: o.going, brought: o.brought };
}

/**
 * Reads an object that is broken somewhere inside, piece by piece.
 *
 * One malformed item (a stray string between two keys, say) makes the whole
 * answer unreadable as JSON, and that once cost a reply all of its notes for
 * the sake of one. So the object's keys are walked by hand, each list is read
 * one item at a time, and only the items that cannot be read are left out.
 * Brackets are matched outside strings; nothing is guessed or repaired inside
 * an item. Null when not one item and not one plain value could be read.
 */
export function salvageNotes(body: string): { object: Record<string, unknown>; unread: number } | null {
  const n = body.length;
  const space = (i: number): number => {
    while (i < n && /[\s,]/.test(body[i]!)) i += 1;
    return i;
  };
  /** Just past the string that opens at i. */
  const pastString = (i: number): number => {
    let j = i + 1;
    while (j < n) {
      if (body[j] === "\\") j += 2;
      else if (body[j] === '"') return j + 1;
      else j += 1;
    }
    return n;
  };
  /** Just past the bracket that closes the one at i, or the end of the text where none does. */
  const pastBracket = (i: number): number => {
    let depth = 0;
    let j = i;
    while (j < n) {
      const c = body[j]!;
      if (c === '"') {
        j = pastString(j);
        continue;
      }
      if (c === "{" || c === "[") depth += 1;
      else if (c === "}" || c === "]") {
        depth -= 1;
        if (depth === 0) return j + 1;
      }
      j += 1;
    }
    return n;
  };
  /** Just past a value that is neither a string nor in brackets: a number, true, false, null. */
  const pastPlain = (i: number): number => {
    let j = i;
    while (j < n && !/[,}\]\s]/.test(body[j]!)) j += 1;
    return j;
  };
  const pastValue = (i: number): number => (body[i] === '"' ? pastString(i) : body[i] === "{" || body[i] === "[" ? pastBracket(i) : pastPlain(i));
  const read = (text: string): { ok: true; value: unknown } | { ok: false } => {
    for (const candidate of [text, noTrailingCommas(text)]) {
      try {
        return { ok: true, value: JSON.parse(candidate) as unknown };
      } catch {
        // Try the next form.
      }
    }
    return { ok: false };
  };

  const object: Record<string, unknown> = {};
  let unread = 0;
  let kept = 0;
  let i = body.indexOf("{") + 1;
  if (i === 0) return null;
  while (i < n) {
    i = space(i);
    if (i >= n || body[i] === "}") break;
    if (body[i] !== '"') {
      // Not a key: step over whatever it is.
      i = Math.max(i + 1, pastValue(i));
      continue;
    }
    const keyEnd = pastString(i);
    const key = read(body.slice(i, keyEnd));
    i = space(keyEnd);
    if (body[i] !== ":") continue; // A string with no value after it.
    i = space(i + 1);
    if (i >= n) break;
    const end = pastValue(i);
    if (!key.ok || typeof key.value !== "string") {
      i = end;
      continue;
    }
    if (body[i] === "[") {
      const items: unknown[] = [];
      // Up to the list's own closing bracket, or to the end where the answer was cut off inside it.
      const stop = body[end - 1] === "]" ? end - 1 : end;
      let k = i + 1;
      while (k < stop) {
        k = space(k);
        if (k >= stop) break;
        const itemEnd = Math.min(Math.max(k + 1, pastValue(k)), stop);
        const item = read(body.slice(k, itemEnd));
        if (item.ok) {
          items.push(item.value);
          kept += 1;
        } else unread += 1;
        k = itemEnd;
      }
      object[key.value] = items;
    } else {
      const value = read(body.slice(i, end));
      if (value.ok) {
        object[key.value] = value.value;
        kept += 1;
      } else unread += 1;
    }
    i = end;
  }
  return kept > 0 ? { object, unread } : null;
}

/** Finds the JSON object in an answer, whatever was wrapped around it. Null if there is none. */
export function parseNotes(answer: string): RawNotes | null {
  const start = answer.indexOf("{");
  const end = answer.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  const body = answer.slice(start, end + 1);
  for (const candidate of [body, noTrailingCommas(body)]) {
    try {
      const v: unknown = JSON.parse(candidate);
      if (typeof v !== "object" || v === null || Array.isArray(v)) continue;
      return shaped(v as Record<string, unknown>);
    } catch {
      // Try the next form.
    }
  }
  // Broken somewhere inside: keep what can be read, and say how much could not.
  const saved = salvageNotes(body);
  return saved ? { ...shaped(saved.object), unread: saved.unread } : null;
}

export interface CheckedNote {
  text: string;
  about: string[];
  aboutIds: number[];
  knowerIds: number[];
  since: string;
  /** Words it is also found by, beyond its own. */
  foundBy: string[];
  /** Whose word it rests on, if the passage showed it said and not done. */
  saidById: number | null;
  /** Set for a debt, a promise or a goal. */
  quest: QuestKind | "";
  /** The open quest it carries on from, by the id of that quest's first note. */
  questOf: number | null;
  /**
   * Set when it took place in the passage and changes the world outside the
   * scene: whether anyone could come to know of it, or only those who were there.
   */
  happened: "open" | "witnessed" | "";
  /**
   * For something anyone could come to know: the sentence that is passed on
   * to those who were not there. Never the note itself, which may say more.
   */
  outside: string;
  /** For a note that rests on someone's word: its reader called the claim a grave one. */
  grave: boolean;
  /** A death, a destroyed place, a war: something that asks before it reaches another story. */
  big: boolean;
  /** News for the whole world. */
  wide: boolean;
  quote: string;
  messageId: number;
}

/** A debt, a promise or a goal the passage showed finished. Nothing is closed by it: someone is asked. */
export interface CheckedSettled {
  questId: number;
  how: QuestEnd;
  quote: string;
  reason: string;
  messageId: number;
  /** The name of whoever says so, when the passage only has someone saying it. "" when the passage shows it. */
  saidBy: string;
}

export interface CheckedEnding {
  factId: number;
  quote: string;
  reason: string;
  messageId: number;
}

export interface CheckedLearned {
  factId: number;
  personIds: number[];
  quote: string;
  messageId: number;
}

/** A condition the passage showed coming to its end. */
export interface CheckedOver {
  conditionId: number;
  quote: string;
  reason: string;
  messageId: number;
}

/** Someone the passage showed newly hurt or worn out. */
export interface CheckedBody {
  personId: number;
  name: "Hurt" | "Exhausted";
  what: string;
  quote: string;
  messageId: number;
}

/** A turning point the passage showed being reached. */
export interface CheckedMoved {
  arcId: number;
  quote: string;
  reason: string;
  messageId: number;
}

export interface Checked {
  notes: CheckedNote[];
  endings: CheckedEnding[];
  learned: CheckedLearned[];
  over: CheckedOver[];
  body: CheckedBody[];
  moved: CheckedMoved[];
  settled: CheckedSettled[];
  rejected: { text: string; reason: string }[];
}

const MAX_NOTES = 8;
const MAX_TEXT = 300;

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function names(v: unknown): string[] {
  if (typeof v === "string") return v.trim() ? [v.trim()] : [];
  if (!Array.isArray(v)) return [];
  return v.map(str).filter(Boolean);
}

/** The message a quote is really in, or null if it is in none. */
export function sourceOf(quote: string, passage: PassagePiece[]): number | null {
  for (const p of passage) {
    if (p.messageId !== null && containsQuote(p.text, quote)) return p.messageId;
  }
  return null;
}

/** How tense a reply was, as its reader judged it. */
export interface CheckedTension {
  score: number;
  beat: Beat;
  quote: string;
}

/**
 * The score of a passage, if it can be trusted: a whole number from 1 to 10
 * with words behind it that are really in the passage. Anything else is no
 * score at all, and a missing score changes nothing.
 */
export function checkTension(raw: RawNotes, input: Pick<NotesInput, "passage">): CheckedTension | null {
  const t = raw.tension;
  if (typeof t !== "object" || t === null) return null;
  const o = t as Record<string, unknown>;
  const score = typeof o.score === "number" ? o.score : typeof o.score === "string" && o.score.trim() ? Number(o.score) : Number.NaN;
  if (!Number.isInteger(score) || score < 1 || score > 10) return null;
  const quote = str(o.quote);
  if (!quote || sourceOf(quote, input.passage) === null) return null;
  const beat = str(o.beat).toLowerCase();
  return { score, beat: (BEATS as readonly string[]).includes(beat) ? (beat as Beat) : "other", quote };
}

/** How things stand for the player's character: a whole number from 1 to 10, or nothing. */
export function checkGoing(raw: RawNotes): number | null {
  const score = typeof raw.going === "string" && raw.going.trim() ? Number(raw.going) : raw.going;
  return typeof score === "number" && Number.isInteger(score) && score >= 1 && score <= 10 ? score : null;
}

/**
 * Whether the passage showed what the storyteller was asked to bring in.
 * Null when nothing was asked or the reader did not say. A yes needs words
 * from the storyteller's own part of the passage, or it is a no.
 */
export function checkBrought(raw: RawNotes, input: Pick<NotesInput, "passage" | "asked">): { shown: boolean; quote: string } | null {
  if (!input.asked?.trim()) return null;
  const b = raw.brought;
  if (typeof b !== "object" || b === null) return null;
  const o = b as Record<string, unknown>;
  if (o.shown !== true) return { shown: false, quote: "" };
  const quote = str(o.quote);
  const told = input.passage.filter((p) => p.kind === "narrator");
  return quote && sourceOf(quote, told) !== null ? { shown: true, quote } : { shown: false, quote: "" };
}

/** Words that make a happening a big change, whatever its reader called it. */
const BIG_WORDS = /\b(?:died|is dead|was killed|were killed|has been killed|murdered|burned down|burnt down|burned to the ground|burnt to the ground|was destroyed|has been destroyed|razed)\b/i;

/** Whether a note says again what a line of news said: most of the news line's words are in it. */
function sameNews(news: string, note: string): boolean {
  const mine = new Set(words(note));
  const theirs = [...new Set(words(news.replace(/\(Where:.*$/s, "")))];
  if (theirs.length < 2) return false;
  return theirs.filter((w) => mine.has(w)).length >= Math.ceil(theirs.length * 0.7);
}

/** Words that come with telling a thing again and change nothing about it. "Burned to the ground" is no more than burned. */
const TELLING = new Set(
  words(
    "told tells telling said says heard hears hearing learned knows known news word saw seen remembers mentioned happened morning evening night noon today tonight yesterday day days week weeks hour hours ago since earlier before already still now ground completely",
  ),
);

/** "Sam told Callum that ...": who says it and to whom is no part of what happened. */
const SAYING = /^[^.]*?\b(?:told|tells?|said|says?|heard|hears?|learned|knows?|remembers?|mentioned)\b[^.]*?\bthat\s+/i;

/** How long ago it was, which is said when a thing is told and not when it happens. */
const LONG_AGO = /\blast (?:night|week|month|year|evening)\b|\b(?:(?:about|almost|nearly|just|only|over|some|a) )*(?:couple of|\w+) (?:minutes?|hours?|days?|weeks?|months?|years?) ago\b/gi;

/** Words that turn a thing round, or say that it came a second time. Comparing by words passes over them. */
const TURNED = /\b(?:no|not|never|nobody|nothing|again|anymore)\b|n['’]t\b/i;

/** Words that say a thing has not come about: meant, tried, threatened or only nearly so. The day it does is news. */
const NOT_YET =
  /\b(?:almost|nearly|going to|about to|will|would|could|might|should|plan(?:s|ned|ning)?|mean(?:s|t)? to|want(?:s|ed)?|hop(?:es|ed|ing)|tr(?:y|ies|ied|ying)|attempt(?:s|ed|ing)?|threaten(?:s|ed|ing)?|promis(?:es|ed|ing)|intend(?:s|ed|ing)?|offer(?:s|ed|ing)?|agreed?|refus(?:es|ed|ing))\b/i;

/** Small words that are each other's opposite. Comparing by words passes over these too: a toll goes up, and a toll goes down. */
const SIDES = [
  [/\bup\b/i, /\bdown\b/i],
  [/\bon\b/i, /\boff\b/i],
  [/\bin\b/i, /\bout\b/i],
] as const;

/** Whether one text has only the one of such a pair, and the other text only the other. */
function opposite(a: string, b: string): boolean {
  const only = (text: string, x: RegExp, y: RegExp): boolean => x.test(text) && !y.test(text);
  return SIDES.some(([x, y]) => (only(a, x, y) && only(b, y, x)) || (only(a, y, x) && only(b, x, y)));
}

/**
 * Whether a note only tells again what is on the world's list from elsewhere.
 * It has to say what changed there, and next to nothing besides: "the mill
 * has been rebuilt since it burned" speaks of the fire, and is something new.
 * When in doubt it is new. A thing told twice is a nuisance, and a death that
 * is taken for the fire it happened in is lost to every other story.
 */
function toldAgain(on: { what: string; who: string; where: string }, text: string, whoWords: ReadonlySet<string>): boolean {
  const note = text.replace(SAYING, "").replace(LONG_AGO, "");
  const said = [...new Set(words(note))];
  const listed = [...new Set(words(on.what))];
  const where = new Set(words(on.where));
  if (!sameNews(on.what, note) && !(said.some((w) => where.has(w)) && toldByWords(on, note))) return false;
  if (TURNED.test(note) !== TURNED.test(on.what) || NOT_YET.test(note) !== NOT_YET.test(on.what) || opposite(note, on.what)) return false;
  // The same thing done by, or to, someone else is another thing, and so is a name the list has not got. So is one done the other way round.
  const who = new Set([...words(on.who), ...listed.filter((w) => whoWords.has(w))]);
  const named = said.filter((w) => whoWords.has(w) && !where.has(w));
  if (!named.every((w) => who.has(w))) return false;
  const first = (ws: readonly string[], of: readonly string[]): string => ws.find((w) => of.includes(w)) ?? "";
  const both = named.filter((w) => listed.includes(w));
  if (first(said, both) !== first(listed, both) && /\bby\b/i.test(note) === /\bby\b/i.test(on.what)) return false;
  // What each says beyond who and where.
  const names = new Set([...whoWords, ...who, ...where, ...TELLING]);
  const change = said.filter((w) => !names.has(w));
  const old = listed.filter((w) => !names.has(w));
  const fresh = change.filter((w) => !listed.includes(w));
  const gone = old.filter((w) => !said.includes(w));
  // One word in the place of another is another horse, another number, or the opposite.
  if (fresh.length > 0 && gone.length > 0) return false;
  // With so little to go by, all of it has to be there: a mill that burned is not the town.
  if (old.length < 2 && listed.some((w) => !who.has(w) && !said.includes(w))) return false;
  return change.length - fresh.length >= change.length * 0.8;
}

/**
 * Which of the news the storyteller was given the passage really told. A
 * number that was not handed over, or a quote that is not in the storyteller's
 * own part of the passage, is thrown away.
 */
export function checkArrived(raw: RawNotes, input: Pick<NotesInput, "passage" | "news">): { happeningId: number; quote: string }[] {
  const given = new Set((input.news ?? []).map((n) => n.id));
  const told = input.passage.filter((p) => p.kind === "narrator");
  const out: { happeningId: number; quote: string }[] = [];
  for (const item of raw.arrived ?? []) {
    const o = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const number = typeof o.number === "number" ? o.number : Number(str(o.number));
    const quote = str(o.quote);
    if (!given.has(number) || out.some((x) => x.happeningId === number)) continue;
    if (!quote || sourceOf(quote, told) === null) continue;
    out.push({ happeningId: number, quote });
  }
  return out;
}

/**
 * Who is speaking where a quote stands in the storyteller's text: the name in
 * square brackets at the head of that paragraph. Null when it stands in
 * narration, in the player's own lines, or nowhere in one paragraph.
 */
export function speakerOf(quote: string, passage: readonly PassagePiece[], people: readonly { name: string }[]): string | null {
  const knownNames = people.map((p) => p.name);
  for (const piece of passage) {
    if (piece.kind !== "narrator" || !containsQuote(piece.text, quote)) continue;
    for (const block of parseBlocks(piece.text, { knownNames })) {
      if (containsQuote(block.text, quote)) return block.type === "speech" ? block.speaker : null;
    }
  }
  return null;
}

/**
 * Whether a new note says again what a line on record has only on someone's
 * word: at least two of the words of what was claimed, and half of them,
 * with people's names left out of the count.
 */
export function saysAgain(onRecord: string, note: string, nameWordSet: ReadonlySet<string>): boolean {
  const claim = [...new Set(words(claimOf(onRecord) ?? onRecord))].filter((w) => !nameWordSet.has(w));
  if (claim.length < 2) return false;
  const mine = new Set(words(note));
  const hit = claim.filter((w) => mine.has(w)).length;
  return hit >= 2 && hit >= Math.ceil(claim.length / 2);
}

/**
 * Whether a note leans on a line: it has at least two of the line's words,
 * and a third of them, with people's names left out of the count. Looser than
 * saying it again, for a note that only speaks of the line in passing.
 */
export function leansOn(line: string, note: string, nameWordSet: ReadonlySet<string>): boolean {
  const theirs = [...new Set(words(claimOf(line) ?? line))].filter((w) => !nameWordSet.has(w));
  if (theirs.length < 2) return false;
  const mine = new Set(words(note));
  const hit = theirs.filter((w) => mine.has(w)).length;
  return hit >= 2 && hit >= Math.ceil(theirs.length / 3);
}

/**
 * Words that only say when or how many. A weekday or a sum turns up in notes
 * about quite other things, so sharing one is no sign that two notes speak of
 * the same matter.
 */
const WHEN_OR_HOW_MANY = new Set(
  words(
    "one two three four five six seven eight nine ten eleven twelve twenty thirty forty fifty sixty seventy eighty ninety hundred thousand " +
      "half dozen couple few several first second third " +
      "monday tuesday wednesday thursday friday saturday sunday " +
      "january february march april may june july august september october november december " +
      "today tonight tomorrow yesterday morning afternoon evening night noon midnight day week weekend fortnight month year hour minute clock",
  ),
);
const whenOrHowMany = (word: string): boolean => /^\p{N}+$/u.test(word) || WHEN_OR_HOW_MANY.has(word);

/**
 * How much of a line that rests on someone's word a note says again: how
 * many of the words of what was claimed the note has, and out of how many.
 * The words of names (of people, and of places) are left out of the count,
 * and so are words that only say when or how many. Nothing when the note
 * does not say it again: fewer than two such words in the claim, fewer than
 * two of them in the note, or fewer than half.
 */
export function speaksOf(line: string, note: string, nameWordSet: ReadonlySet<string>): { hit: number; of: number } | null {
  const claim = [...new Set(words(claimOf(line) ?? line))].filter((w) => !nameWordSet.has(w) && !whenOrHowMany(w));
  if (claim.length < 2) return null;
  const mine = new Set(words(note));
  const hit = claim.filter((w) => mine.has(w)).length;
  return hit >= 2 && hit >= Math.ceil(claim.length / 2) ? { hit, of: claim.length } : null;
}

/**
 * What of a note goes on the world's dated list, where other stories read
 * it. For something anyone could come to know that is the sentence written
 * for outsiders and only the people that sentence names: the note may be
 * about someone the sentence rightly leaves out, and a name beside the line
 * gives them away as surely as a name in it.
 */
export function forTheList(n: Pick<CheckedNote, "happened" | "outside" | "text" | "aboutIds">, people: readonly { id: number; name: string }[]): { what: string; whoIds: number[] } {
  if (n.happened !== "open") return { what: n.text, whoIds: n.aboutIds };
  const told = new Set(words(n.outside));
  const named = (id: number): boolean => words(people.find((p) => p.id === id)?.name ?? "").some((w) => told.has(w));
  return { what: n.outside, whoIds: n.aboutIds.filter(named) };
}

/** Whether one quoted line holds the whole of another, whatever the spacing and the case. */
function within(whole: string, part: string): boolean {
  const p = flatten(part);
  return p.length >= 12 && flatten(whole).includes(p);
}

/** Decides which of the note-taker's notes are kept. Nothing here trusts the AI. */
export function checkNotes(raw: RawNotes, input: NotesInput): Checked {
  const byName = new Map(input.people.map((p) => [flatten(p.name), p.id]));
  const idOf = (name: string): number | undefined => byName.get(flatten(name));
  const known = new Set(input.onRecord.map((f) => flatten(f.text)));
  // A line on record that was read from this very passage: a new note with the
  // same quote is the same note again, however it is worded.
  const inPassage = new Set(input.passage.map((p) => p.messageId).filter((id): id is number => id !== null));
  const knownQuotes = new Set(
    input.onRecord
      .filter((f) => f.source?.messageId != null && inPassage.has(f.source.messageId) && f.source.quote.trim())
      .map((f) => flatten(f.source!.quote)),
  );
  const open = new Map(input.onRecord.map((f) => [f.id, f]));
  const onRecord = new Map(input.onRecord.map((f) => [f.id, f]));
  const out: Checked = { notes: [], endings: [], learned: [], over: [], body: [], moved: [], settled: [], rejected: [] };
  // The open debts, promises and goals, found by the number of any of their notes.
  const quests = input.quests ?? [];
  const questOf = new Map<number, OpenQuest>();
  for (const q of quests) for (const id of [q.id, ...q.memberIds]) questOf.set(id, q);
  // Their notes are on record whether or not they were listed with the rest.
  for (const q of quests) for (const text of [q.text, ...q.also]) known.add(flatten(text));
  const whoWords = nameWords(input.people);
  // The words of the names of places, the counterpart of people's: two notes that both name the mill are not thereby about the same matter.
  const namedWords = new Set([...whoWords, ...input.places.flatMap((p) => words(p)), ...words(input.scene.place)]);
  /** The person a text speaks of first, among these: the one a claim is about, where it is about several. */
  const firstNamed = (line: string, ids: readonly number[]): number | null => {
    const ordered = words(line);
    let best: { id: number; at: number } | null = null;
    for (const id of ids) {
      const theirs = new Set(words(nameOf(input, id)));
      const at = ordered.findIndex((w) => theirs.has(w));
      if (at >= 0 && (best === null || at < best.at)) best = { id, at };
    }
    return best?.id ?? null;
  };
  // Notes that are part of a quest only because the reader tied them to one, without calling them unfinished.
  const borrowed = new Set<CheckedNote>();
  // Lines on record that rest on someone's word and still stand.
  const wordOnly: { text: string; aboutIds: number[]; saidById: number | null; quest: boolean }[] = input.onRecord
    .filter((f) => f.saidById !== null && f.ended === null)
    .map((f) => ({ text: f.text, aboutIds: f.aboutIds, saidById: f.saidById, quest: f.quest !== "" }));
  // And what this very answer has on someone's word. A claim and what someone
  // makes of it are often read out of the same passage, in either order.
  for (const item of raw.notes) {
    const o = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const saidById = idOf(str(o.said_by));
    const text = str(o.text);
    if (saidById === undefined || !text) continue;
    wordOnly.push({ text, saidById, aboutIds: names(o.about).map(idOf).filter((id): id is number => id !== undefined), quest: isQuestKind(o.open) || questKindFromWords(text) !== "" });
  }
  /** Whether a text names one of these people, by a word of their name. */
  const namesOneOf = (text: string, ids: readonly number[]): boolean => {
    const mine = new Set(words(text));
    return ids.some((id) => words(nameOf(input, id)).some((w) => mine.has(w)));
  };

  for (const item of raw.notes) {
    const o = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const text = str(o.text);
    const quote = str(o.quote);
    if (!text) continue;
    const reject = (reason: string): void => {
      out.rejected.push({ text, reason });
    };
    if (out.notes.length >= MAX_NOTES) {
      reject("Too many notes for one reply. Only the first eight are kept.");
      continue;
    }
    if (text.length > MAX_TEXT) {
      reject("Too long to be one fact.");
      continue;
    }
    if (!quote) {
      reject("It gave no quote to show where it came from.");
      continue;
    }
    const messageId = sourceOf(quote, input.passage);
    if (messageId === null) {
      reject("Its quote is not in the message.");
      continue;
    }
    const flat = flatten(text);
    if (known.has(flat) || knownQuotes.has(flatten(quote))) {
      reject("Already on record.");
      continue;
    }
    known.add(flat);

    // A debt, a promise or a goal. The reader says which; plain words say so too.
    const own: QuestKind | "" = isQuestKind(o.open) ? o.open : questKindFromWords(text);
    const carried = questOf.get(typeof o.carries === "number" ? o.carries : Number(str(o.carries)));
    // A matter said again in other words belongs to the one already open.
    const carries = carried ?? (own === "" ? undefined : quests.find((q) => q.kind === own && [q.text, ...q.also].some((t) => sameMatter(t, text, whoWords))));
    const quest: QuestKind | "" = own !== "" ? own : (carries?.kind ?? "");

    const about = names(o.about);
    const aboutIds = about.map(idOf).filter((id): id is number => id !== undefined);
    const knows = o.knows;
    const knowerIds =
      typeof knows === "string" && flatten(knows) === "present"
        ? [...input.presentIds]
        : names(knows)
            .map(idOf)
            .filter((id): id is number => id !== undefined);
    // What is read out of the player's own line, the player's character knows:
    // they said it or did it. The reader sometimes answers that nobody does,
    // taking the line for narration, and the note then went to the narrator
    // marked as known to nobody present, the one who had just said it included.
    if (input.passage.some((p) => p.kind === "player" && p.messageId === messageId) && !knowerIds.includes(input.playerId)) knowerIds.push(input.playerId);
    let saidById = idOf(str(o.said_by)) ?? null;
    // A debt, a promise or a goal that someone takes on because of what they
    // were told shows nothing. Where its note says such a claim again about
    // the same person, it rests on the word the claim rests on: not on the
    // word of whoever takes it on, though it is read out of their mouth.
    //
    // Narrowly, since a real run gave 16 quest notes a sayer this way and 2
    // of them the right one. The claim is not itself a debt, a promise or a
    // goal: that is someone's undertaking, not word about the world, and a
    // borrowed name would be handed on from one quest to the next. The note
    // has to say the claim again, not share a weekday, a sum or the name of
    // a place with it. A claim about the very person who speaks the note's
    // line is not one they were told and act on: they are owning up, in
    // their own voice. And of several claims the one the note says most of
    // wins, not the first found.
    if (saidById === null && quest !== "") {
      const voice = speakerOf(quote, input.passage, input.people);
      const voiceId = voice === null ? undefined : idOf(voice);
      let best: { saidById: number; hit: number; of: number } | null = null;
      for (const f of wordOnly) {
        if (f.text === text || f.saidById === null || f.quest || !namesOneOf(text, f.aboutIds)) continue;
        if (voiceId !== undefined && firstNamed(claimOf(f.text) ?? f.text, f.aboutIds) === voiceId) continue;
        const said = speaksOf(f.text, text, namedWords);
        if (said && (best === null || said.hit > best.hit || (said.hit === best.hit && said.hit / said.of > best.hit / best.of))) best = { saidById: f.saidById, ...said };
      }
      if (best) saidById = best.saidById;
    }
    // Someone saying again what the record only has on someone's word has not
    // shown it. A note read out of their mouth that says such a line again
    // rests on a word too: theirs.
    //
    // For a plain note the loose measure stays: taking a fact for someone's
    // word costs little, and taking a false story for a fact puts it on the
    // world's record. A debt, a promise or a goal never goes on that record,
    // and someone who gives their word on the page has done so. So for those
    // the narrow measure holds here too, and another's undertaking is not a
    // claim they are repeating.
    if (saidById === null) {
      const voice = speakerOf(quote, input.passage, input.people);
      const voiceId = voice === null ? undefined : idOf(voice);
      const again = (f: (typeof wordOnly)[number]): boolean => (quest === "" ? saysAgain(f.text, text, whoWords) : !f.quest && speaksOf(f.text, text, namedWords) !== null);
      if (voiceId !== undefined && wordOnly.some((f) => f.text !== text && f.aboutIds.some((id) => aboutIds.includes(id)) && again(f))) saidById = voiceId;
    }
    // What rests on one person's word never becomes something that happened:
    // that is how a false story stays talk and the record keeps the truth.
    // Unfinished business is not an event either, and neither is news of
    // something that happened elsewhere, which this passage only passed on.
    // Nor is what someone here did or saw in another story and speaks of now.
    const marked = flatten(str(o.happened));
    const passedOn =
      (input.news ?? []).some((n) => sameNews(n.text, text)) ||
      (input.elsewhere ?? []).some((e) => [text, str(o.outside)].some((said) => said !== "" && toldAgain(e, said, whoWords)));
    let happened: CheckedNote["happened"] = saidById !== null || quest !== "" || passedOn ? "" : marked === "open" ? "open" : marked === "witnessed" ? "witnessed" : "";
    // What is passed on of something anyone could come to know is a sentence
    // written for that, never the note. With none given, or with one that
    // names someone a hidden line is about and speaks of that line, it
    // travels only with those who were there. One note needs no such
    // sentence: a note that names nobody has nobody in it to give away, and
    // a burned inn must not stay unknown because a field was left empty.
    const namesNobody = !words(text).some((w) => whoWords.has(w));
    const outside = happened === "open" ? str(o.outside).replace(/\s+/g, " ").trim().slice(0, MAX_TEXT) || (namesNobody ? text : "") : "";
    if (happened === "open" && (!outside || (input.hidden ?? []).some((h) => namesOneOf(outside, h.aboutIds) && leansOn(h.text, outside, whoWords)))) happened = "witnessed";
    const note: CheckedNote = {
      text,
      about,
      aboutIds: [...new Set(aboutIds)],
      knowerIds: [...new Set(knowerIds)],
      since: str(o.since),
      foundBy: cleanFoundBy(names(o.asked_as), `${text} ${about.join(" ")}`),
      saidById,
      quest,
      questOf: carries && quest !== "" ? carries.id : null,
      happened,
      outside: happened === "open" ? outside : "",
      // The reader says so, and plain words say so too.
      big: happened !== "" && (o.big === true || BIG_WORDS.test(text)),
      // Only for what rests on someone's word. Plain words are looked at where the talk is started.
      grave: saidById !== null && o.grave === true,
      wide: happened !== "" && o.wide === true,
      quote,
      messageId,
    };
    out.notes.push(note);
    if (own === "" && carries) borrowed.add(note);
  }

  /** A quest is never closed by the reader. What it reports is kept for someone to answer. */
  const settle = (q: OpenQuest, how: QuestEnd, quote: string, reason: string, messageId: number, saidById: number | null = null): void => {
    // Already asked about and not yet answered, or asked about twice in one answer.
    if (q.waiting || out.settled.some((x) => x.questId === q.id)) return;
    // A line that was asked about and answered no does not ask again.
    if ((q.turnedDown ?? []).some((line) => sameLine(line, quote))) {
      out.rejected.push({ text: `Finished: ${q.text}`, reason: "That line was asked about before, and the answer was no." });
      return;
    }
    // One line cannot be both someone's word and the proof of it. When a note
    // of this same answer rests on a word and quotes the line, so does this.
    const claim = saidById === null ? out.notes.find((n) => n.saidById !== null && n.quote.trim() !== "" && (sameLine(n.quote, quote) || within(n.quote, quote) || within(quote, n.quote))) : undefined;
    const by = saidById ?? claim?.saidById ?? null;
    // After a no, nobody's word asks again. The person at the screen has ruled
    // that it stands, and someone speaking as if it were finished is the very
    // thing they ruled on. Only the story showing it raises it once more.
    if (by !== null && (q.turnedDown ?? []).length > 0) {
      out.rejected.push({ text: `Finished: ${q.text}`, reason: "It was asked about before and the answer was no. After that, someone saying it is finished does not ask again: the story has to show it." });
      return;
    }
    out.settled.push({ questId: q.id, how, quote, reason, messageId, saidBy: by === null ? "" : nameOf(input, by) });
  };

  for (const item of raw.settled) {
    const o = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const number = typeof o.number === "number" ? o.number : Number(str(o.number));
    const quest = questOf.get(number);
    const quote = str(o.quote);
    const label = quest ? `Finished: ${quest.text}` : `Finished: line ${String(o.number)}`;
    if (!quest) {
      out.rejected.push({ text: label, reason: "That was not among the open debts, promises and goals it was shown." });
      continue;
    }
    const messageId = quote ? sourceOf(quote, input.passage) : null;
    if (messageId === null) {
      out.rejected.push({ text: label, reason: "Its quote is not in the message." });
      continue;
    }
    const how = flatten(str(o.how));
    settle(quest, how === "failed" || how === "fail" || how === "broken" ? "failed" : "done", quote, str(o.reason), messageId, idOf(str(o.said_by)) ?? null);
  }

  for (const item of raw.ended) {
    const o = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const number = typeof o.number === "number" ? o.number : Number(str(o.number));
    const fact = open.get(number);
    const quote = str(o.quote);
    const label = fact ? `No longer true: ${fact.text}` : `No longer true: line ${String(o.number)}`;
    if (!fact) {
      out.rejected.push({ text: label, reason: "That line was not on the record it was shown." });
      continue;
    }
    const messageId = quote ? sourceOf(quote, input.passage) : null;
    if (messageId === null) {
      out.rejected.push({ text: label, reason: "Its quote is not in the message." });
      continue;
    }
    open.delete(number);
    const quest = questOf.get(fact.id);
    // A note of an open quest ends quietly only when a newer note takes its
    // place that is itself unfinished business. Otherwise the quest itself is
    // said to be over, and that is asked, not done.
    if (quest && !out.notes.some((n) => n.questOf === quest.id && !borrowed.has(n))) {
      settle(quest, "done", quote, str(o.reason), messageId);
      continue;
    }
    out.endings.push({ factId: fact.id, quote, reason: str(o.reason), messageId });
  }

  // What is said about a quest once the story has shown it finished is a plain
  // note: it is what is true now, and a yes must not end it with the quest.
  for (const n of borrowed) {
    const q = n.questOf === null ? undefined : questOf.get(n.questOf);
    if (q && (q.waiting || out.settled.some((x) => x.questId === q.id))) {
      n.quest = "";
      n.questOf = null;
    }
  }

  for (const item of raw.learned) {
    const o = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const number = typeof o.number === "number" ? o.number : Number(str(o.number));
    const fact = onRecord.get(number);
    const quote = str(o.quote);
    const who = names(o.who);
    const label = fact ? `${who.join(", ") || "Someone"} found out: ${fact.text}` : `Someone found out line ${String(o.number)}`;
    if (!fact) {
      out.rejected.push({ text: label, reason: "That line was not on the record it was shown." });
      continue;
    }
    const messageId = quote ? sourceOf(quote, input.passage) : null;
    if (messageId === null) {
      out.rejected.push({ text: label, reason: "Its quote is not in the message." });
      continue;
    }
    const personIds = [
      ...new Set(
        who
          .map(idOf)
          .filter((id): id is number => id !== undefined)
          .filter((id) => !fact.knowerIds.includes(id)),
      ),
    ];
    if (personIds.length > 0) out.learned.push({ factId: fact.id, personIds, quote, messageId });
  }

  const conditions = new Map((input.conditions ?? []).map((c) => [c.id, c]));
  const personName = (id: number): string => input.people.find((p) => p.id === id)?.name ?? "Someone";
  for (const item of raw.over) {
    const o = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const number = typeof o.number === "number" ? o.number : Number(str(o.number));
    const condition = conditions.get(number);
    const quote = str(o.quote);
    const label = condition ? `${personName(condition.personId)} is no longer ${condition.name}` : `Tag ${String(o.number)} is over`;
    if (!condition) {
      out.rejected.push({ text: label, reason: "That tag was not on the list it was shown." });
      continue;
    }
    const messageId = quote ? sourceOf(quote, input.passage) : null;
    if (messageId === null) {
      out.rejected.push({ text: label, reason: "Its quote is not in the message." });
      continue;
    }
    conditions.delete(number);
    out.over.push({ conditionId: condition.id, quote, reason: str(o.reason), messageId });
  }

  for (const item of raw.body) {
    const o = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const who = str(o.who);
    const name = flatten(str(o.name)) === "exhausted" ? "Exhausted" : flatten(str(o.name)) === "hurt" ? "Hurt" : null;
    const quote = str(o.quote);
    const label = `${who || "Someone"} is now ${str(o.name) || "under a tag"}`;
    const personId = idOf(who);
    if (name === null || personId === undefined) {
      out.rejected.push({ text: label, reason: name === null ? "Only Hurt and Exhausted can be noted from a passage." : "Nobody of that name is in this world." });
      continue;
    }
    const messageId = quote ? sourceOf(quote, input.passage) : null;
    if (messageId === null) {
      out.rejected.push({ text: label, reason: "Its quote is not in the message." });
      continue;
    }
    if (out.body.some((b) => b.personId === personId && b.name === name)) continue;
    out.body.push({ personId, name, what: str(o.what).slice(0, 160), quote, messageId });
  }

  const triggers = new Map((input.triggers ?? []).map((t) => [t.id, t]));
  for (const item of raw.moved) {
    const o = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const number = typeof o.number === "number" ? o.number : Number(str(o.number));
    const trigger = triggers.get(number);
    const quote = str(o.quote);
    const label = trigger ? `${personName(trigger.personId)} reached a turning point` : `Turning point ${String(o.number)} was reached`;
    if (!trigger) {
      out.rejected.push({ text: label, reason: "That turning point was not on the list it was shown." });
      continue;
    }
    const messageId = quote ? sourceOf(quote, input.passage) : null;
    if (messageId === null) {
      out.rejected.push({ text: label, reason: "Its quote is not in the message." });
      continue;
    }
    triggers.delete(number);
    out.moved.push({ arcId: trigger.id, quote, reason: str(o.reason), messageId });
  }
  return out;
}
