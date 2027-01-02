// A scripted narrator with no AI behind it. It exists so the screen and the
// tests can run for free and give the same result every time. It is honest
// about what it is in every reply.
//
// The model name picks the behaviour, so each kind of failure can be tried:
//   stand-in            a normal scripted reply
//   stand-in-slow       the same, written slowly (for trying Stop)
//   stand-in-refuses    declines to write
//   stand-in-cut-off    stops at the length limit
//   stand-in-empty      answers with nothing
//   stand-in-fails      cannot be reached
//   stand-in-tools      calls for a roll with the tool it was handed, not with a line
//   stand-in-runs-on    writes on past its own request for a roll
//   stand-in-echoes     opens by asking the player's own words back
//   stand-in-rambles    writes on and on, far past any length
//
// It can also stand in for the note-taker. It has no understanding, so it
// follows a script anyone can predict: every sentence the player wrote becomes
// one note, quoted word for word. "[asked as: job, work]" after a sentence
// gives its note the words it is also found by, and "NAME says that X." makes
// a note that rests on NAME's word. "NAME is now hurt: WHAT." puts
// NAME under a condition, "NAME is no longer hurt." ends it, and "NAME reaches
// a turning point." moves NAME on to their next phase. It reads for the keeper
// by the same script, and for someone with something to hide: "NAME gives
// their answer.", "NAME adds that DETAIL.", "NAME slips and says DETAIL." and
// "The truth about NAME is out." (ending in "(about WORDS)" when NAME hides
// more than one thing). "WHO finds the WORDS." reports the thing to find whose
// description has WORDS in it, and "Something does not fit NAME's answer:
// DETAIL." reports a doubt nobody planned. "NAME passes on what they heard."
// reports that NAME told the talk they were handed for that reply. Asked to
// write a Knife's step, it builds one out of the newest line on record, and
// writes nothing when the record is empty. Asked to word a bent telling, it
// tacks a fixed ending onto the old one. It reads for the tracker too, by a
// script of its own: "20 minutes pass.", "An hour passes.", "The next morning
// comes.", "Night falls at last.", "3 days go by.", "We go to PLACE.", "The
// weather turns to WORDS.", "NAME walks out.", "NAME walks in.", "NAME is only
// a voice." (someone who speaks in the reply without being there), "NAME is
// busy with WHAT.", "NAME now wears WHAT.", "NAME seems WORDS.", "It is 14:30,
// 2 days on." (a jump to any time of day), "This place is now WORDS." (how
// the place itself has been left), and for a field of
// the world's own "The FIELD is now WORDS." or "NAME's FIELD is now WORDS.".
// Any other sentence changes nothing. Two more names try the note-taker's
// failures:
//   stand-in-bad-notes         quotes words that are not in the message
//   stand-in-unreadable-notes  answers in a form the app cannot read
//   stand-in-one-bad-note      writes one malformed note among the others
//
// It stands in for Sibyl too. She is asked in the form she answers in: a JSON
// object in what the player says is given back as it is ({"say": ...,
// "changes": [...]} or {"look": [...]}), and after a look she gives back the
// object after the word THEN. "Make a guild book." gives a fixed small book.
// Anything else she only repeats.

import { NEW_PLACE_RULES_LABEL } from "../links/newplaces.ts";
import { PLACE_RULES_LABEL } from "../links/placing.ts";
import { LINK_RULES_LABEL, LINK_START_RULES_LABEL } from "../links/reader.ts";
import { PICTURE_RULES_LABEL, PORTRAIT_RULES_LABEL } from "../pictures/describe.ts";
import { ACCOUNT_RULES_LABEL, NOTE_RULES_LABEL } from "../memory/notetaker.ts";
import { KEEPER_RULES_LABEL } from "../rules/keeper.ts";
import { MYSTERY_CHECK_LABEL, MYSTERY_RULES_LABEL } from "../rules/truth.ts";
import { HAND_RULES_LABEL } from "../rules/knife.ts";
import { GRAPEVINE_RULES_LABEL } from "../rules/rumours.ts";
import { BARGAIN_RULES_LABEL } from "../rules/bargain.ts";
import { BETWEEN_RULES_LABEL, MANNERS_RULES_LABEL } from "../rules/between.ts";
import { RETURN_RULES_LABEL } from "../rules/returns.ts";
import { STILL_RULES_LABEL } from "../rules/exposed.ts";
import { BLANK_RULES_LABEL, CHAOS_RULES_LABEL, EVIL_RULES_LABEL, MADE_RULES_LABEL } from "../rules/heads.ts";
import { DONE_RULES_LABEL } from "../rules/windup.ts";
import { BEATS as BEAT_KINDS } from "../../shared/rules.ts";
import { questKindFromWords } from "../rules/quests.ts";
import { flatten, words } from "../memory/words.ts";
import { PRETEND_RULES_LABEL } from "../pretend.ts";
import { TRACKER_RULES_LABEL } from "../rules/tracker-reader.ts";
import { NEWCOMER_RULES_LABEL } from "../newcomers/newcomers.ts";
import { PICK_RULES_LABEL } from "../rulebook/closecall.ts";
import { FOUGHT_RULES_LABEL, TALK_RULES_LABEL } from "../rulebook/fightwords.ts";
import { TELL_RULES_LABEL } from "../rulebook/tellwords.ts";
import { ATTACK_RULES_LABEL, CAST_RULES_LABEL } from "../rulebook/whichblow.ts";
import { WHICH_RULES_LABEL } from "../rulebook/whichroll.ts";
import { SKILLS } from "../../shared/rulebook-play.ts";
import { FILL_LIST_LABEL, FILL_RULES_LABEL } from "../rulebook/fromstory.ts";
import { DRESS_RULES_LABEL } from "../dungeon/dress.ts";
import { BANTER_RULES_LABEL } from "../dungeon/stock.ts";
import { SEED_RULES_LABEL } from "../seeds/seeds.ts";
import { SIBYL_RULES_LABEL } from "../sibyl/asking.ts";
import { SUGGEST_RULES_LABEL } from "../suggest.ts";
import { DAY_PLAN_RULES_LABEL } from "../rules/dayplan.ts";
import { MOMENTS, STOCK_RULES_LABEL, WAYS_EACH } from "../fresh/stock.ts";
import { failures } from "./failures.ts";
import { AiError, type AiEvent, type AiRequest, type AiResult, type Connector } from "./types.ts";

export const STANDIN_MODELS = [
  "stand-in",
  "stand-in-slow",
  "stand-in-refuses",
  "stand-in-cut-off",
  "stand-in-empty",
  "stand-in-fails",
  "stand-in-tools",
  "stand-in-runs-on",
  "stand-in-echoes",
  "stand-in-rambles",
  "stand-in-bad-notes",
  "stand-in-unreadable-notes",
  "stand-in-one-bad-note",
];

/** The notes with one malformed item put in front: a stray string between two keys, as a small model once wrote. */
const spoilOne = (answer: string): string => answer.replace(/"notes"\s*:\s*\[/, (list) => `${list}{"text":"A note that was spoiled in the writing.","","quote":"none"},`);

const BEATS = [
  "holds still for a moment, the way a room does when someone has just stopped talking.",
  "has not changed, though something in it feels as if it has been moved an inch.",
  "is quiet enough that the clock can be heard from the next room.",
  "smells faintly of rain that has not arrived yet.",
];

const LINES = [
  "I'm only a script, so I can't answer what you just did. A real narrator would.",
  "That's line two of four. Try Another version and you'll get a different one.",
  "If you can read this under my name, the speaker tags are working.",
  "Last line of the script. After this I start again from the top.",
];

const GUILD_BOOK = {
  say: "A book for the guild, with its ranks, its hall and its fees.",
  changes: [
    { do: "make_book", name: "The Lamplighters' Guild", note: "Who lights the lamps, and what it costs.", in_use: ["world"] },
    { do: "make_entry", book: "The Lamplighters' Guild", title: "Ranks", text: "The guild has three ranks: wick, lamp and keeper. A wick carries oil, a lamp lights a street of their own, and a keeper answers for a whole quarter.", keys: ["guild rank", "wick", "keeper"], known: "all" },
    { do: "make_entry", book: "The Lamplighters' Guild", title: "The hall", text: "The guild hall stands behind the fish market. Its door is never locked while a lamp is still dark.", keys: ["guild hall", "lamplighters"], known: "all" },
    { do: "make_entry", book: "The Lamplighters' Guild", title: "What it hides", text: "The guild waters the oil and sells the rest. Only its keepers know.", keys: ["lamp oil"], known: "none" },
  ],
};

/** Sibyl by a script: what the player wrote in her own form is given back, one look at a time. */
function standinSibyl(req: AiRequest): string {
  const said = (req.prompt.messages[0]?.parts.find((p) => p.label === "What they say now")?.text ?? "").replace("# What they say now\n", "");
  if (/make a guild book/i.test(said)) return JSON.stringify(GUILD_BOOK);
  const steps = said.split(/\bTHEN\b/);
  const step = steps[Math.min(steps.length - 1, (req.prompt.messages.length - 1) / 2)]!.trim();
  return step.startsWith("{") ? step : JSON.stringify({ say: `You said: ${said.trim()}`, changes: [] });
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException("Stopped", "AbortError"));
    const t = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = (): void => {
      clearTimeout(t);
      reject(new DOMException("Stopped", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/** Reads the director's "Present now" line to find someone who can speak. */
function findSpeaker(req: AiRequest): { speaker: string; place: string } {
  const last = req.prompt.messages.at(-1);
  const text = last ? last.parts.map((p) => p.text).join("\n") : "";
  const present = /Present now:\s*(.+)/.exec(text)?.[1] ?? "";
  const names = present
    .split(",")
    .map((n) => n.trim().replace(/\.$/, ""))
    .filter((n) => n && !/\(the player\)/i.test(n));
  const all = req.prompt.messages.flatMap((m) => m.parts.map((p) => p.text)).join("\n");
  const places = [...all.matchAll(/Place:\s*([^.\n\]]+)/g)];
  const place = places.at(-1)?.[1]?.trim() ?? "";
  return { speaker: names[0] ?? "", place };
}

export function standinReply(req: AiRequest, salt = 0): string {
  const { speaker, place } = findSpeaker(req);
  const turn = req.prompt.messages.filter((m) => m.role === "assistant").length + salt;
  const beat = BEATS[turn % BEATS.length]!;
  const line = LINES[turn % LINES.length]!;
  const where = place ? place.charAt(0).toUpperCase() + place.slice(1) : "The room";
  const parts = ["(Stand-in narrator: scripted text, no AI.)", `${where} ${beat}`];
  if (speaker) parts.push(`[${speaker}] "${line}"`);
  // A script brings in someone the world has no card for with a line that says
  // "Mrs Okafor comes in." The stand-in then has them speak, as a narrator would.
  const comesIn = /(?:^|[\s"])((?:\p{Lu}[\p{L}'.-]*\s){1,3}?\p{Lu}[\p{L}'-]*) comes in\./u.exec((req.prompt.messages.at(-1)?.parts ?? []).map((p) => p.text).join("\n"));
  if (comesIn?.[1]) parts.push(`${comesIn[1]} stands in the doorway in a wet green coat.`, `[${comesIn[1]}] "Evening. I will not keep you."`);
  // What a head chose to happen is brought in word for word, unless the
  // player's line says "Nothing may happen now.", which is how a script gets
  // a narrator that leaves it out.
  const last = (req.prompt.messages.at(-1)?.parts ?? []).map((p) => p.text).join("\n");
  const happens = /<happens>\n(?:This happens in this reply|.+ and nobody is in time to stop it): (.+)\n/.exec(last)?.[1]?.trim();
  if (happens && !last.includes("Nothing may happen now.")) parts.push(happens);
  else parts.push("Nothing else happens, because nobody is here to imagine it.");
  // A person's own way of showing a moment is used, word for word, when the
  // player's line says "Show how they are.", and otherwise passed over.
  const way = /<fresh>[\s\S]*?\n- [^:\n]+: (.+)\n/.exec(last)?.[1]?.trim();
  if (way && last.includes("Show how they are.")) parts.push(way);
  // News from elsewhere is passed on word for word, a paragraph a line, unless
  // the player's line says "No news may come now."
  if (!last.includes("No news may come now.")) {
    for (const m of last.matchAll(/^- New, [^:]+: (.+?) \(Where: /gm)) parts.push(`Word reaches you: ${m[1] ?? ""}`);
  }
  // What people have heard of the player's character is let slip, word for
  // word, by the first of them it reached, unless the player's line says
  // "Nobody lets on."
  const word = last.includes("Nobody lets on.") ? null : /^- (.+?) \(Where: .*\) It has reached (.+?)(?:,| and| as| because| through) /m.exec(last);
  if (word) parts.push(`${word[2] ?? ""} has heard about you: ${word[1] ?? ""}`);
  // In a world played by the rule book, a roll the app made is carried into
  // the story as it came out. And where the narrator may ask for a roll, a
  // player's line that says "This needs a roll: Dexterity (Stealth), hard."
  // has the stand-in ask for exactly that one, on the last line of its reply
  // ("This needs only a roll: ..." has it write nothing but the request;
  // "Dexterity (Sleight of Hand) with Thieves' Tools, hard." names a tool).
  const book = req.prompt.system.find((p) => p.label === "The rule book");
  if (book) {
    // The line may go on after how it came out: a die thrown again, or a roll that was mended.
    for (const m of last.matchAll(/<dice>(?:Check|Saving throw) for ([^,]+),[^<]*? (Succeeded|Failed)\.[^<]*<\/dice>/g)) {
      parts.push(`${m[1] ?? "Someone"} ${m[2] === "Succeeded" ? "manages it" : "does not manage it"}.`);
    }
    // "This changes hands: Sam Calloway gets a silver key; 12 GP." has it write that down the way a narrator would.
    const hands = /This changes hands: (.+?) (gets|gives) ([^.]+)\./.exec(last);
    if (hands && book.text.includes("What people carry")) parts.push(`<${hands[2]} who="${hands[1]}">${hands[3]}</${hands[2]}>`);
    // Only the player's own new line counts: the same words come back later inside what the story remembers.
    // And a line a roll has already answered counts for nothing: after a reply that was only a request, the
    // player's line and the roll that settled it reach the narrator together.
    const latest = req.prompt.messages.at(-1)?.parts ?? [];
    const settled = latest.findLastIndex((p) => p.label === "Dice");
    const said = latest
      .filter((p, i) => p.label === "Player" && i > settled)
      .map((p) => p.text)
      .join("\n");
    // "This comes to blows: against Goblin Warrior x2, Sarah; beside Bob; surprised Bob; for an ambush at the ford." has it call that fight.
    const blows = /This comes to blows: against ([^;.]+)(?:; beside ([^;.]+))?(?:; surprised ([^;.]+))?(?:; for ([^;.]+))?\./.exec(said);
    if (blows && book.text.includes("Starting a fight")) {
      const more = `${blows[2] ? ` beside="${blows[2]}"` : ""}${blows[3] ? ` surprised="${blows[3]}"` : ""}`;
      parts.push(`<fight against="${blows[1]}"${more}>${blows[4] ?? "a fight"}</fight>`);
    }
    // "This comes to a dungeon: The Salt Crypt; who=dead ground=crypt size=small; for a lost girl." has it bring them there.
    const place = /This comes to a dungeon: ([^;.]+)(?:; ([^;.]+))?(?:; for ([^;.]+))?\./.exec(said);
    if (place && book.text.includes("Coming to a dungeon")) parts.push(`<dungeon name="${place[1]}"${(place[2] ?? "").replace(/(\w+)=(\w+)/g, ' $1="$2"').replace(/\s+/g, " ").replace(/^(?=\S)/, " ").trimEnd()}>${place[3] ?? "nobody has been inside yet"}</dungeon>`);
    // "This is cast: Cure Wounds at Bob by Sarah; Healing Word at Sarah." has it call for those, by the player's character where nobody is named.
    const cast = /This is cast: ([^.]+)\./.exec(said);
    if (cast && book.text.includes("<spell who=")) {
      const calls = cast[1]!.split(";").map((one) => /^\s*(.+?)(?: at (.+?))?(?: by (.+?))?\s*$/.exec(one)!);
      parts.push(calls.map((c) => `<spell${c[3] ? ` who="${c[3]}"` : ""} name="${c[1]}"${c[2] ? ` at="${c[2]}"` : ""} />`).join("\n"));
    }
    // "This does harm: at=Sarah by=a falling beam how=deadly save=Dexterity; by=the drop feet=30." has it call for that.
    const harm = /This does harm: ([^.]+)\./.exec(said);
    if (harm && book.text.includes("<harm at=")) {
      parts.push(harm[1]!.split(";").map((one) => `<harm ${[...one.matchAll(/(\w+)=(.+?)(?= \w+=|$)/g)].map((m) => `${m[1]}="${m[2]!.trim()}"`).join(" ")} />`).join("\n"));
    }
    // "This is a rest: kind=long who=Sarah hour=21:00." has it call for that; broken=fight hours=3 for one that was broken.
    const rest = /This is a rest: ([^.]+)\./.exec(said);
    if (rest && book.text.includes("<rest kind=")) parts.push(`<rest ${[...rest[1]!.matchAll(/(\w+)=(.+?)(?= \w+=|$)/g)].map((m) => `${m[1]}="${m[2]!.trim()}"`).join(" ")} />`);
    const ask = /This needs (only )?a (roll|saving throw): ([A-Za-z]+)(?: \(([^)]+)\))?(?: with ([A-Za-z' -]+?))?, ([a-z ]+?)(?:, against ([A-Z][a-z]+))?(?:, for ([^.]+))?\./.exec(said);
    if (ask && book.text.includes("Asking for a roll")) {
      const save = ask[2] === "saving throw" ? ' save="yes"' : "";
      const skill = ask[4] ? ` skill="${ask[4]}"` : "";
      const tool = ask[5] ? ` tool="${ask[5]}"` : "";
      // "..., against Frightened" has it say which condition the roll is made to avoid or end.
      const against = ask[7] ? ` against="${ask[7]}"` : "";
      const who = ask[8] ? ` who="${ask[8]}"` : "";
      const tag = `<check ability="${ask[3]}"${skill}${tool} difficulty="${ask[6]}"${save}${against}${who}>what was just tried</check>`;
      // "This needs only a roll: ..." has it write the request and not a word more, as a real narrator sometimes does.
      if (ask[1]) return tag;
      parts.push(tag);
    }
  }
  return parts.join("\n\n");
}

function sentencesOf(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((x) => x.trim())
    .filter((x) => x.split(/\s+/).length >= 3);
}

/** Whether a sentence names someone, by their whole name or their first name alone. */
function mentions(sentence: string, name: string): boolean {
  if (sentence.toLowerCase().includes(name.toLowerCase())) return true;
  const first = name.trim().split(/\s+/)[0] ?? "";
  return first.length > 2 && new RegExp(`(^|[^\\p{L}])${first.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\p{L}]|$)`, "u").test(sentence);
}

function playerLines(text: string): string[] {
  return [...text.matchAll(/<player name="[^"]*">\n([\s\S]*?)\n<\/player>/g)].map((m) => m[1] ?? "");
}

const NUMBER_WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twenty: 20, thirty: 30, forty: 40 };
const numberOf = (word: string): number => NUMBER_WORDS[word.toLowerCase()] ?? Number(word);

/**
 * Standing in for the tracker. It has no understanding, so it reports only
 * what a sentence of the player's says outright, and quotes that sentence.
 * Everything else leaves things as they stood.
 */
export function standinTracker(req: AiRequest): string {
  const text = req.prompt.messages[0]?.parts.map((p) => p.text).join("\n") ?? "";
  const section = (title: string): string => new RegExp(`# ${title}\\n([\\s\\S]*?)(?:\\n\\n# |$)`).exec(text)?.[1] ?? "";
  const people = section("People in this world")
    .split("\n")
    .map((l) => l.replace(/^- /, "").replace(/ \(the player's character\)$/, "").trim())
    .filter(Boolean);
  const fields = [...section("Fields of this story's own").matchAll(/^- "(.+?)" \(kept for /gm)].map((m) => m[1] ?? "");
  const person = (words: string): string | undefined => people.find((name) => mentions(words, name));
  const bad = req.model === "stand-in-bad-notes";
  const out: Record<string, unknown> = {};
  const left: unknown[] = [];
  const arrived: unknown[] = [];
  const apart: unknown[] = [];
  const lines = new Map<string, Record<string, string>>();
  const own: unknown[] = [];
  const line = (who: string, key: string, value: string, quote: string): void => {
    lines.set(who, { ...(lines.get(who) ?? { who }), [key]: value, quote });
  };
  for (const sentence of playerLines(text).flatMap(sentencesOf)) {
    const quote = bad ? "words that were never said in this story" : sentence;
    const bare = sentence.replace(/[.!?]+$/, "");
    const passed = /^(\w+) (minutes?|hours?) pass(?:es)?$/i.exec(bare);
    if (passed && Number.isFinite(numberOf(passed[1] ?? ""))) {
      out.minutes = numberOf(passed[1] ?? "") * (/^hour/i.test(passed[2] ?? "") ? 60 : 1);
      out.quote = quote;
      continue;
    }
    if (/^the next morning comes$/i.test(bare)) {
      out.jump = { days: 1, clock: "07:00", quote };
      continue;
    }
    if (/^night falls at last$/i.test(bare)) {
      out.jump = { days: 0, clock: "23:00", quote };
      continue;
    }
    const days = /^(\w+) days? go(?:es)? by$/i.exec(bare);
    if (days && Number.isFinite(numberOf(days[1] ?? ""))) {
      out.jump = { days: numberOf(days[1] ?? ""), clock: "09:00", quote };
      continue;
    }
    const jumped = /^it is (\d\d:\d\d), (\w+) days? on$/i.exec(bare);
    if (jumped && Number.isFinite(numberOf(jumped[2] ?? ""))) {
      out.jump = { days: numberOf(jumped[2] ?? ""), clock: jumped[1], quote };
      continue;
    }
    const went = /^we go to (.+)$/i.exec(bare);
    if (went) {
      out.place = { name: went[1], quote };
      continue;
    }
    const weather = /^the weather turns to (.+)$/i.exec(bare);
    if (weather) {
      out.weather = { now: weather[1], quote };
      continue;
    }
    const stands = /^this place is now (.+)$/i.exec(bare);
    if (stands) {
      out.stands = { now: stands[1], quote };
      continue;
    }
    const walked = /^(.+?) walks (out|in)$/i.exec(bare);
    if (walked) {
      (walked[2]?.toLowerCase() === "out" ? left : arrived).push({ who: person(walked[1] ?? "") ?? walked[1], quote });
      continue;
    }
    const voice = /^(.+?) is only a voice$/i.exec(bare);
    if (voice) {
      apart.push({ who: person(voice[1] ?? "") ?? voice[1], quote });
      continue;
    }
    const busy = /^(.+?) is busy with (.+)$/i.exec(bare);
    const wears = /^(.+?) now wears (.+)$/i.exec(bare);
    const seems = /^(.+?) seems (.+)$/i.exec(bare);
    const about = busy ?? wears ?? seems;
    const who = about && person(about[1] ?? "");
    if (about && who) {
      if (busy) line(who, "doing", `Busy with ${busy[2] ?? ""}.`, quote);
      else if (wears) line(who, "look", `Wears ${wears[2] ?? ""}.`, quote);
      else line(who, "seems", `${(about[2] ?? "").slice(0, 1).toUpperCase()}${(about[2] ?? "").slice(1)}.`, quote);
      continue;
    }
    const sceneField = /^the (.+?) is now (.+)$/i.exec(bare);
    const ofScene = sceneField && fields.find((f) => f.toLowerCase() === (sceneField[1] ?? "").toLowerCase());
    if (sceneField && ofScene) {
      own.push({ field: ofScene, who: "", now: sceneField[2], quote });
      continue;
    }
    const personField = /^(.+?)'s (.+?) is now (.+)$/i.exec(bare);
    const ofPerson = personField && fields.find((f) => f.toLowerCase() === (personField[2] ?? "").toLowerCase());
    const whose = personField && person(personField[1] ?? "");
    if (personField && ofPerson && whose) own.push({ field: ofPerson, who: whose, now: personField[3], quote });
  }
  return JSON.stringify({ ...out, left, arrived, apart, people: [...lines.values()], fields: own });
}

/** Plain words for the kinds of link the scripted reader knows. */
const LINK_WORDS: [RegExp, string][] = [
  [/^(.+?) is (.+?)'s (sister|brother|mother|father|son|daughter|cousin|uncle|aunt)$/i, "family"],
  [/^(.+?) is a friend of (.+)$/i, "friend"],
  [/^(.+?) is an enemy of (.+)$/i, "enemy"],
  [/^(.+?) works for (.+)$/i, "serves"],
  [/^(.+?) loves (.+)$/i, "loves"],
  [/^(.+?) lives at (.+)$/i, "lives"],
  [/^(.+?) belongs to (.+)$/i, "member"],
  [/^(.+?) leads (.+)$/i, "leads"],
];

/**
 * The scripted reader of links, for a reply and for a world's pages alike:
 * "X is Y's sister.", "X is a friend of Y.", "X works for Y.", "X lives at
 * PLACE.", "X belongs to FACTION.", "X is no longer a friend of Y.", "X
 * carries a mace.", "X wields a mace.", "X gives the mace to Y.", "X loses the
 * mace.", "X dies.", "X kills Y.", "There is a place called PLACE, WORDS
 * inside PLACE." and "We are at PLACE."
 */
export function standinLinks(req: AiRequest): string {
  const text = req.prompt.messages[0]?.parts.map((p) => p.text).join("\n") ?? "";
  const start = req.prompt.system[0]?.label === LINK_START_RULES_LABEL;
  const lines = start ? text.split("\n").map((l) => l.replace(/^(?:Who|Looks|Wants|Will not|More|In): /, "")) : playerLines(text);
  const out = { links: [] as unknown[], ended: [] as unknown[], things: [] as unknown[], gone: [] as unknown[], deaths: [] as unknown[], places: [] as unknown[] };
  const placesToo = req.prompt.system.some((s) => s.label === NEW_PLACE_RULES_LABEL);
  for (const sentence of lines.flatMap(sentencesOf)) {
    const quote = req.model === "stand-in-bad-notes" ? "words that were never said in this story" : sentence;
    const bare = sentence.replace(/[.!?]+$/, "").trim();
    const link = LINK_WORDS.map(([re, kind]) => ({ m: re.exec(bare), kind })).find((x) => x.m);
    if (link?.m) {
      out.links.push({ who: link.m[1], kind: link.kind, to: link.m[2], words: link.m[3] ?? "", quote });
      continue;
    }
    const place = /^(We are at|There is a place called) (.+?)(?:, (.+?))?(?: inside (.+))?$/.exec(bare);
    if (place && placesToo) {
      out.places.push({ name: place[2], about: place[3] ?? "", size: "", inside: place[4] ?? "", here: place[1] === "We are at", quote });
      continue;
    }
    const over = /^(.+?) is no longer an? (friend|enemy) of (.+)$/i.exec(bare);
    if (over) {
      out.ended.push({ who: over[1], kind: over[2]?.toLowerCase(), to: over[3], quote });
      continue;
    }
    const has = /^(.+?) (carries|wields|wears) an? (.+)$/i.exec(bare);
    if (has) {
      out.things.push({ who: has[1], item: has[3], sort: "", how: has[2]?.toLowerCase(), quote });
      continue;
    }
    const gives = /^(.+?) gives the (.+?) to (.+)$/i.exec(bare);
    const loses = /^(.+?) loses the (.+)$/i.exec(bare);
    if (gives || loses) {
      out.gone.push({ who: (gives ?? loses)?.[1], item: (gives ?? loses)?.[2], to: gives?.[3] ?? "", quote });
      continue;
    }
    const kills = /^(.+?) kills (.+)$/i.exec(bare);
    const dies = /^(.+?) dies$/i.exec(bare);
    if (kills) out.deaths.push({ who: kills[2], by: kills[1], how: "", quote });
    else if (dies) out.deaths.push({ who: dies[1], by: "", how: "", quote });
  }
  return JSON.stringify(out);
}

/** The scripted reader of places: "X is inside the city of Y.", with site, region or continent for city. Anything else is left where it is. */
export function standinPlaces(req: AiRequest): string {
  const text = req.prompt.messages[0]?.parts.map((p) => p.text).join("\n") ?? "";
  const listed = new Set([...text.matchAll(/^## (.+)$/gm)].map((m) => m[1]!));
  const out = { new: [] as unknown[], places: [] as unknown[], seats: [] as unknown[], lands: false };
  const size = new Map<string, string>();
  const inside = new Map<string, string>();
  for (const m of text.matchAll(/([A-Z][^.\n]*?) is inside the (site|city|region|continent) of ([^.\n]+)\./g)) {
    inside.set(m[1]!, m[3]!);
    size.set(m[3]!, m[2]!);
  }
  for (const name of new Set([...inside.keys(), ...size.keys()])) (listed.has(name) ? out.places : out.new).push({ name, size: size.get(name) ?? "", inside: inside.get(name) ?? "" });
  for (const m of text.matchAll(/([A-Z][^.\n]*?) has its seat at ([^.\n]+)\./g)) out.seats.push({ faction: m[1], place: m[2] });
  out.lands = /There are lands beyond\./.test(text);
  return JSON.stringify(out);
}

/** How the scripted note-taker tells a goal: someone means, wants, aims or intends to do something. */
const GOAL = /\b(?:means?|wants?|aims?|intends?) to\b/i;

/**
 * The scripted note-taker. Each sentence of the player's message becomes a note.
 * "It is no longer true that X." ends the line on record that says X, and
 * "NAME finds out that X." adds NAME to those who know it.
 *
 * A sentence that says someone owes, promised or means to do something is
 * marked as a debt, a promise or a goal. If an open one of the same kind names
 * the same person and shares three words with it, the new note carries on
 * from that one. "It is done: X." reports the open one that says X as
 * finished, and "It has fallen through: X." as over without that.
 */
export function standinNotes(req: AiRequest): string {
  const text = req.prompt.messages[0]?.parts.map((p) => p.text).join("\n") ?? "";
  const section = (title: string): string => new RegExp(`# ${title}\\n([\\s\\S]*?)(?:\\n\\n# |$)`).exec(text)?.[1] ?? "";
  const people = section("People in this world")
    .split("\n")
    .map((l) => l.replace(/^- /, "").replace(/ \(the player's character\)$/, "").trim())
    .filter(Boolean);
  const places = section("Places")
    .split("\n")
    .map((l) => l.replace(/^- /, "").trim())
    .filter(Boolean);
  const openOnes = [...section("Open debts, promises and goals").matchAll(/^\[(\d+)\] \((debt|promise|goal)\) (.+)$/gm)].map((m) => ({
    number: Number(m[1]),
    kind: m[2] ?? "",
    text: m[3] ?? "",
  }));
  const record = [
    ...[...section("Already on record").matchAll(/^\[(\d+)\] (.+)$/gm)].map((m) => ({ number: Number(m[1]), text: m[2] ?? "" })),
    ...openOnes,
  ];
  /** The open debt, promise or goal that says these words. */
  const openOne = (said: string): number | undefined => {
    const want = flatten(said).replace(/[.!?]+$/, "");
    return openOnes.find((q) => flatten(q.text).includes(want))?.number;
  };
  const onRecord = (words: string): number | undefined => {
    const want = flatten(words).replace(/[.!?]+$/, "");
    return record.find((r) => flatten(r.text).includes(want) || want.includes(flatten(r.text).replace(/[.!?]+$/, "")))?.number;
  };

  const conditions = [...section("Conditions people are under").matchAll(/^\((\d+)\) (.+?) is (\S+?)[ .]/gm)].map((m) => ({
    number: Number(m[1]),
    person: m[2] ?? "",
    name: m[3] ?? "",
  }));

  const triggers = [...section("Turning points").matchAll(/^\((\d+)\) (.+?) reaches a turning point when:/gm)].map((m) => ({
    number: Number(m[1]),
    person: m[2] ?? "",
  }));

  // Only the keeper is shown these.
  const matters = [...section("Matters").matchAll(/^\((\d+)\) (.+?), about (.+?)\.$/gm)].map((m) => ({
    number: Number(m[1]),
    person: m[2] ?? "",
    matter: m[3] ?? "",
  }));
  const finds = [...section("Matters").matchAll(/^\s+\((\d+)\) At (.+?): (.+)$/gm)].map((m) => ({ number: Number(m[1]), what: m[3] ?? "" }));
  const talk = [...section("Talk").matchAll(/^\((\d+)\) (.+?) has heard: /gm)].map((m) => ({ number: Number(m[1]), person: m[2] ?? "" }));
  /** The matter a sentence is about: the one it names in brackets, or that person's first. */
  const matterOf = (who: string, about: string | undefined): { number: number } | undefined => {
    const mine = matters.filter((m) => mentions(who, m.person));
    return about ? mine.find((m) => m.matter.toLowerCase().includes(about.toLowerCase())) : mine[0];
  };

  const notes: unknown[] = [];
  const ended: unknown[] = [];
  const learned: unknown[] = [];
  const conditionsOver: unknown[] = [];
  const bodies: unknown[] = [];
  const moved: unknown[] = [];
  const settled: unknown[] = [];
  const said: unknown[] = [];
  const foundThings: unknown[] = [];
  const doubts: unknown[] = [];
  const heard: unknown[] = [];
  const bad = req.model === "stand-in-bad-notes";
  for (const sentence of playerLines(text).flatMap(sentencesOf)) {
    const quote = bad ? "words that were never said in this story" : sentence;
    // "NAME is no longer CONDITION." ends that condition, and
    // "NAME is now hurt: WHAT." or "NAME is now exhausted." starts one.
    const done = /^(.+?) is no longer (\w+)[.!]?$/i.exec(sentence);
    const condition = done && conditions.find((c) => mentions(done[1] ?? "", c.person) && c.name.toLowerCase() === (done[2] ?? "").toLowerCase());
    if (condition) {
      conditionsOver.push({ number: condition.number, quote, reason: "The player said so." });
      continue;
    }
    const turned = /^(.+?) reaches a turning point[.!]?$/i.exec(sentence);
    const trigger = turned && triggers.find((t) => mentions(turned[1] ?? "", t.person));
    if (trigger) {
      moved.push({ number: trigger.number, quote, reason: "The player said so." });
      continue;
    }
    // What someone says about a thing they hide. "(about WORDS)" at the end picks which thing.
    const which = /^(.*?)(?: \(about (.+?)\))?[.!]?$/i.exec(sentence);
    const plain = which?.[1] ?? sentence;
    const gave = /^(.+?) gives (?:his|her|their) answer$/i.exec(plain);
    const added = /^(.+?) adds that (.+)$/i.exec(plain);
    const slipped = /^(.+?) slips and says (.+)$/i.exec(plain);
    const outed = /^The truth about (.+?) is out$/i.exec(plain);
    const spoke = gave ?? added ?? slipped ?? outed;
    const matter = spoke && matterOf(spoke[1] ?? "", which?.[2]);
    if (matter) {
      said.push({
        number: matter.number,
        how: gave ? "told" : added ? "added" : slipped ? "against" : "out",
        quote,
        detail: outed ? "The player said so." : ((added ?? slipped)?.[2] ?? ""),
      });
      continue;
    }
    // "WHO finds the WORDS." is a find, if WORDS are in a thing listed to be found.
    const came = /^.+? finds (?!out that )(?:the |a |an )?(.+?)[.!]?$/i.exec(sentence);
    const thing = came && finds.find((f) => f.what.toLowerCase().includes((came[1] ?? "").toLowerCase()));
    if (thing) {
      foundThings.push({ number: thing.number, quote });
      continue;
    }
    const unfit = /^Something does not fit (.+?)'s answer: (.+?)[.!]?$/i.exec(plain);
    const doubted = unfit && matterOf(unfit[1] ?? "", which?.[2]);
    if (unfit && doubted) {
      doubts.push({ number: doubted.number, quote, detail: unfit[2] ?? "" });
      continue;
    }
    // "NAME passes on what they heard." tells the talk NAME was handed for this reply.
    const passed = /^(.+?) passes on what (?:he|she|they) heard[.!]?$/i.exec(sentence);
    const told = passed && talk.find((t) => mentions(passed[1] ?? "", t.person));
    if (told) {
      heard.push({ number: told.number, quote });
      continue;
    }
    const struck = /^(.+?) is now (hurt|exhausted)(?:: (.+?))?[.!]?$/i.exec(sentence);
    const who = struck && people.find((name) => mentions(struck[1] ?? "", name));
    if (struck && who) {
      bodies.push({ who, name: struck[2], what: struck[3] ?? "", quote });
      continue;
    }
    // "NAME says it is done: X." reports the open quest that says X as finished on NAME's word alone.
    const vouched = /^(.+?) says it is done: (.+)$/i.exec(sentence);
    const voucher = vouched && people.find((name) => mentions(vouched[1] ?? "", name));
    if (vouched && voucher) {
      const number = openOne(vouched[2] ?? "");
      if (number !== undefined) settled.push({ number, quote, how: "done", reason: "Someone said so.", said_by: voucher });
      continue;
    }
    const finished = /^it is done: (.+)$/i.exec(sentence) ?? /^it has fallen through: (.+)$/i.exec(sentence);
    if (finished) {
      const number = openOne(finished[1] ?? "");
      if (number !== undefined) settled.push({ number, quote, how: /^it is done/i.test(sentence) ? "done" : "failed", reason: "The player said so." });
      continue;
    }
    const over = /^it is no longer true that (.+)$/i.exec(sentence);
    if (over) {
      const number = onRecord(over[1] ?? "");
      if (number !== undefined) ended.push({ number, quote, reason: "The player said so." });
      continue;
    }
    const found = /^(.+?) finds out that (.+)$/i.exec(sentence);
    if (found) {
      const number = onRecord(found[2] ?? "");
      if (number !== undefined) {
        learned.push({ number, who: [found[1]], quote });
        continue;
      }
    }
    // "[asked as: job, work]" gives the note before it the words it is also found by.
    const askedAs = /^\[asked as: (.+)\][.!]?$/i.exec(sentence);
    if (askedAs) {
      const last = notes.at(-1) as { asked_as?: string[] } | undefined;
      if (last) last.asked_as = (askedAs[1] ?? "").split(",").map((w) => w.trim());
      continue;
    }
    // "For all to see: X." is something anyone could come to know of, and
    // "Seen only by those here: X." something only those present could.
    // "News for the whole world: X." travels everywhere. Each can go on
    // ", and it is a big change" before the colon.
    const spread = /^(For all to see|Seen only by those here|News for the whole world)(, and it is a big change)?: (.+)$/i.exec(sentence);
    if (spread) {
      const what = spread[3] ?? "";
      notes.push({
        text: what,
        about: [...people.filter((name) => mentions(what, name)), ...places.filter((name) => what.toLowerCase().includes(name.toLowerCase()))],
        knows: "present",
        since: "",
        said_by: "",
        open: "",
        carries: 0,
        happened: /^seen only/i.test(spread[1] ?? "") ? "witnessed" : "open",
        outside: /^seen only/i.test(spread[1] ?? "") ? "" : what,
        big: spread[2] !== undefined,
        wide: /^news for/i.test(spread[1] ?? ""),
        quote,
      });
      continue;
    }
    // "NAME says that X." and "NAME tells WHO that X." rest on NAME's word.
    const claimed = /^(.+?) (?:says|tells .+?) that .+$/i.exec(sentence);
    const about = people.filter((name) => mentions(sentence, name));
    const open = questKindFromWords(sentence) || (GOAL.test(sentence) && !/\bnot\b|n't\b/i.test(sentence) ? "goal" : "");
    const mine = new Set(words(sentence));
    const carries =
      open === ""
        ? undefined
        : openOnes.find(
            (q) => q.kind === open && about.some((name) => mentions(q.text, name)) && words(q.text).filter((w) => mine.has(w)).length >= 3,
          )?.number;
    notes.push({
      text: sentence,
      about,
      knows: "present",
      since: "",
      said_by: (claimed && people.find((name) => mentions(claimed[1] ?? "", name))) || "",
      open,
      carries: carries ?? 0,
      quote,
    });
  }
  // How tense it was: 2, unless the player's message says "The tension is 7."
  // The beat is "quiet" unless it says "The beat is threat."
  const told = /<narrator>\n([\s\S]*?)\n<\/narrator>/.exec(text)?.[1] ?? "";
  const newest = playerLines(text).at(-1) ?? "";
  const scoreSaid = /\bThe tension is (\d+)\./.exec(newest)?.[1];
  const beatSaid = /\bThe beat is ([a-z]+)\./.exec(text)?.[1] ?? "";
  const proof = sentencesOf(told)[0] ?? sentencesOf(playerLines(text).join(" "))[0] ?? "";
  const tension = { score: scoreSaid ? Number(scoreSaid) : 2, beat: (BEAT_KINDS as readonly string[]).includes(beatSaid) ? beatSaid : "quiet", quote: proof };
  // How well things go: 5, unless the player's message says "The going is 9."
  const going = Number(/\bThe going is (\d+)\./.exec(newest)?.[1] ?? 5);
  // Whether the narrator brought in what it was asked to: only if its words are there.
  const askedFor = section("What the storyteller was asked to bring in").trim();
  const brought = askedFor ? { shown: flatten(told).includes(flatten(askedFor)), quote: askedFor.split(/\s+/).slice(0, 12).join(" ") } : undefined;
  // News from elsewhere has arrived when the narrator's text has its words.
  const arrived = [...section("News the storyteller was given").matchAll(/^\((\d+)\) (.+?) \(Where: /gm)]
    .map((m) => ({ number: Number(m[1]), quote: m[2] ?? "" }))
    .filter((n) => flatten(told).includes(flatten(n.quote)));
  // Wrapped the way a chatty model might, to keep the reader honest.
  return `Here are the notes.\n\n\`\`\`json\n${JSON.stringify({ tension, going, brought, notes, arrived, ended, settled, learned, over: conditionsOver, body: bodies, moved, said, found: foundThings, doubt: doubts, heard }, null, 1)}\n\`\`\``;
}

/**
 * The scripted hand. It has no ideas of its own: the step it writes is the
 * newest line on record with the step's kind in front of it.
 */
export function standinHand(req: AiRequest): string {
  const text = req.prompt.messages[0]?.parts.map((p) => p.text).join("\n") ?? "";
  const record = [...text.matchAll(/^\[(\d+)\] (.+)$/gm)].map((m) => ({ number: Number(m[1]), text: m[2] ?? "" }));
  const proof = text.includes("This step is proof.");
  const kind = /# What happens next\n(.+)/.exec(text)?.[1]?.trim() ?? "";
  const place = /\nPlace: (.+?)\. Time:/.exec(text)?.[1]?.trim() ?? "";
  const newest = record.at(-1);
  if (!newest && !proof) return '{"nothing":true}';
  const about = newest ? newest.text.replace(/[.!?]+$/, "") : "what was kept";
  return JSON.stringify({
    from: newest?.number ?? 0,
    what: `(Stand-in hand) ${kind}: ${about}.`,
    where: place && place !== "not given" ? place : "the yard",
    innocent: proof ? "" : "The stand-in calls it an ordinary accident.",
    really: "The stand-in's person did it.",
    matter: proof ? "" : `what came of this: ${about}`,
    answer: proof ? "" : "The stand-in has them say they know nothing about it.",
  });
}

const HEAD_KINDS: [RegExp, string][] = [
  [/\bowes?\b|\bdebt|\bunpaid|\brent\b/i, "demand"],
  [/\barriv|\bvisitor|\bstranger|\bcomes back|\breturns?\b/i, "arrival"],
  [/\bletter|\bnews\b|\bword from|\bmessage/i, "news"],
  [/\bthreat|\benemy|\bgrudge|\bhates?\b|\bswore\b/i, "threat"],
  [/\bfound\b|\bfinds?\b|\bhidden\b|\bturns up/i, "find"],
  [/\bfair\b|\bwins?\b|\bcoins?\b|\bgift|\bprize/i, "windfall"],
  [/\bstorm|\bfire\b|\bbreaks?\b|\baccident|\bflood|\bcollapses?\b/i, "accident"],
  [/\bsecret|\blied\b/i, "secret"],
  [/\bill\b|\bsick\b|\bfever/i, "illness"],
];

/**
 * A scripted head. It has no ideas: for each piece it was handed it says the
 * piece itself comes to a head now, and names the kind by the piece's words.
 * A piece that says "(never fits)" is given no place. With a blank page it
 * says the same thing every time, which is the point the test makes. Asked to
 * write something as done, it does, unless the event says "(never done)"; and
 * an event of someone's is still possible unless the passage says "Number 1
 * can't happen now."
 */
export function standinHead(req: AiRequest): string {
  if (req.prompt.system[0]?.label === BLANK_RULES_LABEL) {
    return JSON.stringify({ ideas: [{ idea: "(Stand-in head with a blank page) A stranger arrives with bad news.", kind: "arrival", likely: 3 }] });
  }
  const text = req.prompt.messages[0]?.parts.map((p) => p.text).join("\n") ?? "";
  const label = req.prompt.system[0]?.label ?? "";
  if (label === STILL_RULES_LABEL) return JSON.stringify(Object.fromEntries([1, 2].map((n) => [n, text.includes(`Number ${n} can't happen now.`) ? "no" : "yes"])));
  if (label === DONE_RULES_LABEL) {
    const events = [...text.matchAll(/^\[(\d+)\] (.+)$/gm)].map((m) => ({ number: Number(m[1]), event: (m[2] ?? "").includes("(never done)") ? m[2] : (m[2] ?? "").replace(/\b(?:starts|begins|tries|is about) to (\w+)/g, "does $1") }));
    return JSON.stringify({ events });
  }
  if (Object.values(MADE_RULES_LABEL).includes(label)) {
    return JSON.stringify({ ideas: [{ idea: "(Stand-in head, making it up) The lamp goes out and the cash box is gone when it is lit again.", kind: "loss", likely: 3 }] });
  }
  const pieces = /# The pieces\n([\s\S]*?)(?:\n\n# |$)/.exec(text)?.[1] ?? "";
  const ideas = [...pieces.matchAll(/^\[(\d+)\] (.+)$/gm)].map((m) => {
    const piece = m[2] ?? "";
    if (piece.includes("(never fits)")) return { piece: Number(m[1]), idea: "", kind: "other", likely: 0 };
    const kind = HEAD_KINDS.find(([re]) => re.test(piece))?.[1] ?? "other";
    return { piece: Number(m[1]), idea: `(Stand-in head) ${piece.replace(/[.!?]+$/, "")}. It comes to a head now.`, kind, likely: 3 };
  });
  return `My ideas.\n${JSON.stringify({ ideas })}`;
}

/**
 * The scripted Evil with something to sell. It sees a loss only in a line that
 * says "has lost" something, and the first two people on its list pay for it.
 */
export function standinBargain(req: AiRequest): string {
  const text = req.prompt.messages[0]?.parts.map((p) => p.text).join("\n") ?? "";
  const quote = /[^.\n"]*\bhas lost (?:the |a |his |her |their )?([^.\n"]+)/.exec(text);
  const names = [...(/# Who the player's character knows\n([\s\S]*?)(?:\n\n# |$)/.exec(text)?.[1] ?? "").matchAll(/^- ([^:(\n]+)/gm)].map((m) => m[1]!.trim());
  if (!quote || names.length === 0) return JSON.stringify({ lost: null });
  const offer = (gain: string, becomes: string, who: string, heals: boolean) => ({ gain, becomes: `(Stand-in Evil) ${becomes}`, ...(heals ? { heals: true } : {}), who, price: `${who} breaks a leg. It will never be right.`, event: `(Stand-in Evil) ${who} falls on the stairs and breaks a leg badly.` });
  return JSON.stringify({
    lost: { what: `You have lost ${quote[1]!.trim()}.`, weight: 4, quote: quote[0].trim() },
    offers: [
      offer("You get up whole, as if nothing had touched you.", "All that was lost is back as it was.", names[0]!, true),
      offer("Whoever beat you loses more than you did.", "Whoever won it loses it all again.", names[1] ?? names[0]!, false),
    ],
  });
}

/** The scripted grapevine. It has no ear for talk: it tacks one fixed ending onto the telling it was given. */
export function standinBend(req: AiRequest): string {
  const text = req.prompt.messages[0]?.parts.map((p) => p.text).join("\n") ?? "";
  const telling = (/^How the teller has it: (.+)$/m.exec(text)?.[1] ?? "").replace(/[.!?]+$/, "");
  const how = /^How it changes: (\w+)(?:\. The name: (.+))?$/m.exec(text);
  const ending = how?.[1] === "blame" ? `and ${how[2] ?? "someone"} was behind it` : how?.[1] === "detail" ? "though it was a day later than first said" : "and it was worse than first said";
  return `${telling}, ${ending}.`;
}

/**
 * The scripted pretend player. Told to do something, it types exactly that,
 * so a plan written in the scripted note-taker's own phrases plays out word
 * for word. Told nothing, it keeps to itself.
 */
export function standinPretend(req: AiRequest): string {
  const text = req.prompt.messages[0]?.parts.map((p) => p.text).join("\n") ?? "";
  const does = /# What your character does next\n([\s\S]*?)\n\nWrite your next message\./.exec(text)?.[1]?.trim();
  return does || "I look about and keep to myself.";
}

/** Scripted ideas of what to do next: three, built from who is present, and no AI. */
export function standinIdeas(req: AiRequest): string {
  const text = req.prompt.messages[0]?.parts.map((p) => p.text).join("\n") ?? "";
  const first = /Present: ([^,.]+)/.exec(text)?.[1]?.trim();
  const moves = first ? [`I ask ${first} what they want from me.`, `I take a closer look at ${first}.`, "I get up and walk out without a word."] : ["I look for what I came for.", "I take a closer look at the room.", "I get up and walk out without a word."];
  return JSON.stringify({ moves: moves.map((move) => ({ leaves: "what comes of it", move })) });
}

/** How each room is told of, and one line for each moment from everyone in the party, each naming who says it and when. */
export function standinBanter(req: AiRequest): string {
  const text = req.prompt.messages[0]?.parts.map((p) => p.text).join("\n") ?? "";
  const party = /# The party\n[^\n]*\n\n([\s\S]*?)(?=\n\n# )/.exec(text)?.[1] ?? "";
  const who = party.startsWith("Nobody else") ? [] : party.split("\n\n").map((p) => p.split(":")[0]!.trim()).filter(Boolean);
  const moments = [...(text.split("# The moments\n")[1] ?? "").matchAll(/^(\S+) \((told of)?[^)]*\): (.*)$/gm)];
  return JSON.stringify({
    parts: moments.flatMap(([, at, tells, says]) => [...(tells ? [{ at, tell: `(Stand-in) As ${says!.split(" To be seen in it")[0]}` }] : []), ...who.map((name) => ({ at, who: name, line: `${name.split(" ")[0]} has something to say (${at}).` }))]),
  });
}

/** Every room and thing of a made dungeon gets its plain name with "salted" in it, and words that say which it is. */
export function standinDress(req: AiRequest): string {
  const plan = (req.prompt.messages[0]?.parts.map((p) => p.text).join("\n") ?? "").split("# The plan\n")[1] ?? "";
  const salted = (name: string): string => name.replace(/^(the|an?) /, "the salted ");
  return JSON.stringify({
    key: "the salt key",
    prize: "a silver censer",
    rooms: [...plan.matchAll(/^(r\d+): ([^.]+)\./gm)].map(([, id, name]) => ({ id, name: salted(name!), found: `(Stand-in) Salt lies on everything in ${id}.` })),
    things: [...plan.matchAll(/^ {2}(t\d+), \w+: ([^.]+)\.( tells:)?/gm)].map(([, id, name, tells]) => ({ id, name: salted(name!), ...(tells ? { tells: `(Stand-in) There is salt on ${id}.` } : {}) })),
    foes: [...plan.matchAll(/^(r\d+):[^\n]*(?:\n {2}[^\n]*)*?\n {2}who waits:/gm)].map(([, room]) => ({ room, comes: `(Stand-in) They come out of the salt in ${room}.` })),
  });
}

/** The scripted account of a scene: what the player wrote in it, and nothing else. */
export function standinAccount(req: AiRequest): string {
  const text = req.prompt.messages[0]?.parts.map((p) => p.text).join("\n") ?? "";
  const said = playerLines(text).join(" ").replace(/\s+/g, " ").trim();
  const body = said ? `The player wrote: ${said}` : "The player wrote nothing in this scene.";
  return `(Stand-in account: scripted text, no AI.) ${body}`.slice(0, 900);
}

/** A scene went 6 for everyone, unless the player wrote "The scene went 1." A person's ways are their name and the level. */
export function standinBetween(req: AiRequest): string {
  const text = req.prompt.messages[0]?.parts.map((p) => p.text).join("\n") ?? "";
  const score = Number([...playerLines(text).join("\n").matchAll(/\bThe scene went (\d+)\./g)].at(-1)?.[1] ?? 6);
  const [lines = "", met = ""] = (text.split("# The lines\n")[1] ?? "").split("# For the last time they met\n");
  const numbers = (block: string): string[] => [...block.matchAll(/^(\d+)\. /gm)].map((m) => m[1] ?? "");
  const all = (block: string, say: unknown): object => Object.fromEntries(numbers(block).map((n) => [n, say]));
  return JSON.stringify({ scores: all(lines, score), wrongs: score === 1 ? all(lines, "(Stand-in) They were sold out for forty crowns.") : {}, last: all(met, "(Stand-in) They shared a table and talked about the weather.") });
}

export function standinManners(req: AiRequest): string {
  const name = /^Name: (.+)$/m.exec(req.prompt.messages[0]?.parts.map((p) => p.text).join("\n") ?? "")?.[1] ?? "They";
  return JSON.stringify({ stranger: `${name} calls the other friend and gives no name.`, familiar: `${name} uses the other's name and talks shop.`, close: `${name} uses a nickname and answers what is asked.` });
}

/** The first one or two beside the player call back. "Name, take Enemy" makes that one go for them, if both are there. */
export function standinTalk(req: AiRequest): string {
  const text = req.prompt.messages[0]?.parts.map((p) => p.text).join("\n") ?? "";
  const part = (head: string): string => new RegExp(`# ${head}[^\\n]*\\n([\\s\\S]*?)(?=\\n\\n# |$)`).exec(text)?.[1] ?? "";
  const names = (block: string): string[] => [...block.matchAll(/^([^:\n]+): [^\n]*\.$/gm)].map((m) => m[1] ?? "").filter((n) => !/^(Who they are|How they talk|Lines of theirs|What they will not do)$/.test(n));
  const beside = names(part("Beside them"));
  const against = names(part("Against them"));
  const line = text.slice(text.lastIndexOf("calls out\n") + "calls out\n".length).trim();
  const called = beside.filter((n) => line.toLowerCase().includes(n.toLowerCase().split(" ")[0] ?? n));
  const target = against.filter((n) => line.toLowerCase().includes(n.toLowerCase())).sort((a, b) => b.length - a.length)[0] ?? "";
  const who = called.length > 0 ? called.slice(0, 1) : beside.slice(0, 2);
  return JSON.stringify({ answers: who.map((n) => ({ who: n, says: target ? `On ${target}!` : "I hear you!", target })) });
}

/**
 * What the player tells the narrator in a fight, for the stand-in. It knows a
 * few words: "behind the cart" moves the one whose turn it is into half cover,
 * "first aid" to NAME asks for Medicine, "potion" gives NAME one the player's
 * character carries, "berry" has NAME eat one (whoever's turn it is when nobody
 * is named), "strike NAME" attacks with their first attack, "help against
 * NAME" or "distract NAME" is the Help action against that enemy, "help NAME"
 * for one of the player's side is a hand lent with a task, "hide" is the Hide
 * action (behind three-quarters cover when it comes with "behind the cart"),
 * "look for" is the Search action for whoever is hidden,
 * "throw" with something they carry throws it at NAME,
 * "ready" with one of their attacks or spells is the Ready action, for when the
 * enemy it names "attacks", "moves" or "casts", or else comes near,
 * "guard" guards, "dash" is the Dash action,
 * "I send" has a companion move, and "grab", "shove down", "break free" and
 * "let go" do that with NAME.
 * Anything else is only seen.
 */
export function standinTell(req: AiRequest): string {
  const text = req.prompt.messages[0]?.parts.map((p) => p.text).join("\n") ?? "";
  const part = (head: string): string => new RegExp(`# ${head}[^\\n]*\\n([\\s\\S]*?)(?=\\n\\n# |$)`).exec(text)?.[1] ?? "";
  const people = (block: string): string[] => [...block.matchAll(/^(?!Out of sight:|Holds back with:|Within reach of:|Attacks:|Spells:|Carries:)([^:\n]+?)(?: \(the player's character\))?: /gm)].map((m) => m[1] ?? "");
  const own = /^([^:\n]+?) \(the player's character\): /m.exec(text)?.[1] ?? "";
  const line = part("The player tells you").trim();
  const said = line.toLowerCase();
  const turn = /^(.+), (?:on the player's side|against the player)\./m.exec(part("Whose turn it is"))?.[1] ?? own;
  const beside = people(part("On the player's side"));
  const named = [...people(part("Against them")), ...beside].filter((n) => said.includes(n.toLowerCase()) || beside.includes(n) && said.includes(n.toLowerCase().split(" ")[0]!)).sort((a, b) => b.length - a.length)[0] ?? "";
  // The enemy the words name, for what is done to an enemy only.
  const foe = people(part("Against them")).filter((n) => said.includes(n.toLowerCase())).sort((a, b) => b.length - a.length)[0] ?? "";
  const place = /\bbehind (?:the |a )?\w+/.exec(said)?.[0];
  // Whoever goes behind something to hide goes behind enough of it.
  const hides = /\bhide\b/.test(said);
  const where = place ? [{ who: turn, place, cover: hides ? "three-quarters" : "half" }] : [];
  const says = (what: string): string => `(Stand-in: scripted.) ${what}`;
  const answer = { says: says(place ? `${turn} gets ${place}.` : "The narrator sees it."), does: [] as unknown[], where, next: [] as unknown[], guard: [] as string[], roll: null as unknown, uses: "none", feet: place ? 15 : 0, dash: false, near: said.includes("stay close") && named ? [named] : ([] as string[]), slips: said.includes("slip") };
  if (said.includes("first aid") && named) {
    answer.says = says(`${turn} kneels beside ${named}.`);
    answer.roll = { who: turn, kind: "check", ability: "Wisdom", skill: "Medicine", difficulty: "easy", for: `keeping ${named} alive`, yes: { says: `The bleeding stops. Only healing would wake ${named}.`, does: [{ do: "first aid", who: named }] }, no: { says: "It does not stop." } };
  } else if (said.includes("potion") && named) answer.does = [{ do: "potion", who: named, from: own, with: "Potion of Healing" }];
  else if (/\bpour\w*\b.*\boil\b/.test(said)) answer.does = [{ do: "use", who: turn, with: "Oil", target: "" }];
  else if (/\blight\b.*\boil\b/.test(said)) answer.does = [{ do: "use", who: turn, with: "Tinderbox", target: "" }];
  else if (/\b(?:spread|spill|set)\b.*\b(?:caltrops|ball bearings|hunting trap)\b/.test(said)) answer.does = [{ do: "use", who: turn, with: /\b(?:caltrops|ball bearings|hunting trap)\b/.exec(said)![0] }];
  else if (/\bthrow\b/.test(said) && foe) answer.does = [{ do: "use", who: turn, with: /\bnet\b/.test(said) ? "Net" : (/\b(?:acid|alchemist's fire|holy water|oil)\b/.exec(said)?.[0] ?? ""), target: foe }];
  else if (/\bberr(?:y|ies)\b/.test(said)) answer.does = [{ do: "berry", who: named || turn }];
  else if (/grab|shove down|break free|let go/.test(said) && named) answer.does = [{ do: /grab|shove down|break free|let go/.exec(said)![0], who: turn, target: named }];
  // A wound closed, and a fire put out: the one named, and whoever's turn it is when nobody is.
  else if (said.includes("stanch the wound")) answer.does = [{ do: "stanch", who: turn, target: named || turn }];
  else if (said.includes("put out the fire")) answer.does = [{ do: "put out", who: turn, target: named || turn }];
  else if (/\bready\b/.test(said)) {
    const has = [...(new RegExp(`^${turn}[^\\n]*(?:\\n(?!\\n)[^\\n]+)*`, "m").exec(text)?.[0] ?? "").matchAll(/^(?:Attacks|Spells): (.+)\.$/gm)].flatMap((m) => (m[1] ?? "").split(", "));
    answer.does = [{ do: "ready", who: turn, with: has.find((x) => said.includes(x.toLowerCase())) ?? has[0] ?? "", when: /\battacks\b/.test(said) ? "attacks" : /\bmoves\b/.test(said) ? "moves" : /\bcasts\b/.test(said) ? "casts" : "near", target: foe }];
  } else if (said.includes("scare") && named) answer.does = [{ do: "leaves", who: named }];
  else if (said.includes("strike") && named) answer.does = [{ do: "attack", who: turn, target: named, with: new RegExp(`^${turn}[^\\n]*\\nAttacks: ([^,.\\n]+)`, "m").exec(text)?.[1] ?? "" }];
  else if (hides) answer.does = [{ do: "hide", who: turn }];
  else if (said.includes("look for")) answer.does = [{ do: "search", who: turn }];
  else if (/help|distract/.test(said) && foe) answer.does = [{ do: "help", who: turn, target: foe }];
  // A hand lent to a friend with something that is no attack: the action, and nothing the app does about it.
  else if (said.includes("help") && named) answer.uses = "action";
  else if (said.includes("guard")) answer.guard = [turn];
  // Running: the Dash action, which takes their action.
  if (/\bdash\b/.test(said)) {
    answer.dash = true;
    answer.uses = "action";
  }
  // Whoever acts in the same turn is the one who moves when they are sent.
  const sent = said.startsWith("i send ") ? /write "mover": "([^"]+)"/.exec(text)?.[1] : undefined;
  return JSON.stringify(sent ? { ...answer, mover: sent, where: where.map((w) => ({ ...w, who: sent })) } : answer);
}

/** The fight told in short: how it ended, and who stands how. */
export function standinFought(req: AiRequest): string {
  const text = req.prompt.messages[0]?.parts.map((p) => p.text).join("\n") ?? "";
  const ended = /# How it ended\n([^\n]+)(?:\nThe player says of the end: ([^\n]+))?/.exec(text);
  const stand = /# How everyone stands now\n([\s\S]*?)\n\n/.exec(text)?.[1]?.replace(/\n/g, " ") ?? "";
  return `(Stand-in telling: scripted text, no AI.) ${ended?.[1] ?? ""}${ended?.[2] ? ` ${ended[2]}` : ""} ${stand}`.trim();
}

/** Counts replies since the app started, so "Another version" really gives another one. */
let calls = 0;

/** One request the stand-in was sent. */
export interface Heard {
  /** The label of the rules it was given, which says whose job it was standing in for. */
  job: string;
  /** Everything it was sent. */
  all: string;
  /** The last turn it was sent: the newest message and what was added for this reply only. */
  last: string;
}

/**
 * The last few requests the stand-in was sent, newest last. Nothing is saved
 * from a prompt that holds something sealed, so this is how a test sees what
 * an AI was really told.
 */
export const standinHeard: Heard[] = [];

/** What the stand-in says it thought. It thinks nothing, so these are only words to show. */
export const STANDIN_THOUGHT = "Who is in the room, and what was said last? Nothing new has happened, so nothing new is mentioned.";

export class StandinConnector implements Connector {
  readonly name: string;
  private readonly delayMs: number;

  constructor(name: string, delayMs = Number(process.env.CERBERUS_STANDIN_DELAY_MS ?? 30)) {
    this.name = name;
    this.delayMs = delayMs;
  }

  async stream(req: AiRequest, onEvent: (e: AiEvent) => void): Promise<AiResult> {
    const where = { name: this.name, address: "", model: req.model };
    const delay = req.model === "stand-in-slow" ? Math.max(this.delayMs, 150) : this.delayMs;
    const inputChars = [...req.prompt.system, ...req.prompt.messages.flatMap((m) => m.parts)].reduce(
      (n, p) => n + p.text.length,
      0,
    );
    const usage = (outChars: number) => ({
      inputTokens: Math.ceil(inputChars / 4),
      outputTokens: Math.ceil(outChars / 4),
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    });

    standinHeard.push({
      job: req.prompt.system[0]?.label ?? "",
      all: [...req.prompt.system, ...req.prompt.messages.flatMap((m) => m.parts)].map((p) => p.text).join("\n"),
      last: (req.prompt.messages.at(-1)?.parts ?? []).map((p) => p.text).join("\n"),
    });
    if (standinHeard.length > 60) standinHeard.splice(0, standinHeard.length - 60);

    try {
      if (req.model === "stand-in-fails") {
        throw new AiError(failures.unreachable(where, "The stand-in was asked to fail."));
      }
      onEvent({ type: "thinking", text: STANDIN_THOUGHT });
      await sleep(delay * 4, req.signal);

      // Standing in for the note-taker, not the narrator.
      const job = req.prompt.system[0]?.label;
      if (job === SUGGEST_RULES_LABEL) {
        const answer = req.model === "stand-in-unreadable-notes" ? "I have no ideas in the form you asked for." : standinIdeas(req);
        return { text: answer, stopReason: "end_turn", problem: null, problemDetail: "", usage: usage(answer.length), model: req.model };
      }
      if (job === BANTER_RULES_LABEL) {
        const answer = req.model === "stand-in-unreadable-notes" ? "They say nothing." : standinBanter(req);
        return { text: answer, stopReason: "end_turn", problem: null, problemDetail: "", usage: usage(answer.length), model: req.model };
      }
      if (job === DRESS_RULES_LABEL) {
        const answer = req.model === "stand-in-unreadable-notes" ? "It is dark in there." : standinDress(req);
        return { text: answer, stopReason: "end_turn", problem: null, problemDetail: "", usage: usage(answer.length), model: req.model };
      }
      if (job === TELL_RULES_LABEL) {
        const answer = req.model === "stand-in-unreadable-notes" ? "You try." : standinTell(req);
        return { text: answer, stopReason: "end_turn", problem: null, problemDetail: "", usage: usage(answer.length), model: req.model };
      }
      // A close call: the second of the list, so that it shows whose word it was.
      if (job === PICK_RULES_LABEL) {
        const answer = req.model === "stand-in-unreadable-notes" ? "The one in front." : "<pick>2</pick>";
        return { text: answer, stopReason: "end_turn", problem: null, problemDetail: "", usage: usage(answer.length), model: req.model };
      }
      if (job === TALK_RULES_LABEL || job === FOUGHT_RULES_LABEL) {
        const answer = req.model === "stand-in-unreadable-notes" ? "" : job === TALK_RULES_LABEL ? standinTalk(req) : standinFought(req);
        return { text: answer, stopReason: "end_turn", problem: null, problemDetail: "", usage: usage(answer.length), model: req.model };
      }
      if (job === BETWEEN_RULES_LABEL || job === MANNERS_RULES_LABEL) {
        const answer = req.model === "stand-in-unreadable-notes" ? "Nothing in the form you asked for." : job === MANNERS_RULES_LABEL ? standinManners(req) : standinBetween(req);
        return { text: answer, stopReason: "end_turn", problem: null, problemDetail: "", usage: usage(answer.length), model: req.model };
      }
      if (job === RETURN_RULES_LABEL) {
        const said = /Takes a wrong in way (\d)/.exec(req.prompt.messages.at(-1)?.parts.map((x) => x.text).join("\n") ?? "");
        const answer = JSON.stringify(said ? { way: Number(said[1]), words: said[0] } : { way: 0, words: "" });
        return { text: answer, stopReason: "end_turn", problem: null, problemDetail: "", usage: usage(answer.length), model: req.model };
      }
      if (job === MYSTERY_RULES_LABEL || job === MYSTERY_CHECK_LABEL) {
        const answer = req.model === "stand-in-unreadable-notes" ? "It was someone." : job === MYSTERY_RULES_LABEL ? standinMystery(req) : standinMysteryCheck(req);
        return { text: answer, stopReason: "end_turn", problem: null, problemDetail: "", usage: usage(answer.length), model: req.model };
      }
      if (job === DAY_PLAN_RULES_LABEL) {
        const answer = standinDays(req);
        return { text: answer, stopReason: "end_turn", problem: null, problemDetail: "", usage: usage(answer.length), model: req.model };
      }
      if (job === PICTURE_RULES_LABEL || job === PORTRAIT_RULES_LABEL) {
        if (req.model === "stand-in-refuses") return { text: "", stopReason: "refusal", problem: "refusal", problemDetail: "The stand-in was asked to refuse.", usage: usage(0), model: req.model };
        const answer = job === PICTURE_RULES_LABEL ? "Two people stand in a small lamplit kitchen while rain runs down the window behind them." : "A weathered woman with a grey braid and a patient smile, in a blue work coat.";
        return { text: answer, stopReason: "end_turn", problem: null, problemDetail: "", usage: usage(answer.length), model: req.model };
      }
      if (job === WHICH_RULES_LABEL || job === ATTACK_RULES_LABEL || job === CAST_RULES_LABEL) {
        if (req.model === "stand-in-refuses") return { text: "", stopReason: "refusal", problem: "refusal", problemDetail: "The stand-in was asked to refuse.", usage: usage(0), model: req.model };
        const answer = job === WHICH_RULES_LABEL ? standinWhich(req) : standinBlow(req, job === CAST_RULES_LABEL);
        return { text: answer, stopReason: "end_turn", problem: null, problemDetail: "", usage: usage(answer.length), model: req.model };
      }
      if (job === FILL_RULES_LABEL) {
        if (req.model === "stand-in-refuses") return { text: "", stopReason: "refusal", problem: "refusal", problemDetail: "The stand-in was asked to refuse.", usage: usage(0), model: req.model };
        const answer = standinFill(req);
        return { text: answer, stopReason: "end_turn", problem: null, problemDetail: "", usage: usage(answer.length), model: req.model };
      }
      if (job === SEED_RULES_LABEL) {
        const answer = standinSeeds(req);
        return { text: answer, stopReason: "end_turn", problem: null, problemDetail: "", usage: usage(answer.length), model: req.model };
      }
      if (job === SIBYL_RULES_LABEL) {
        if (req.model === "stand-in-refuses") return { text: "", stopReason: "refusal", problem: "refusal", problemDetail: "The stand-in was asked to refuse.", usage: usage(0), model: req.model };
        const answer = req.model === "stand-in-unreadable-notes" ? '{"say": "I have' : standinSibyl(req);
        return { text: answer, stopReason: "end_turn", problem: null, problemDetail: "", usage: usage(answer.length), model: req.model };
      }
      if (job === LINK_RULES_LABEL || job === LINK_START_RULES_LABEL) {
        const answer = req.model === "stand-in-unreadable-notes" ? "Nothing in the form you asked for." : standinLinks(req);
        return { text: answer, stopReason: "end_turn", problem: null, problemDetail: "", usage: usage(answer.length), model: req.model };
      }
      if (job === PLACE_RULES_LABEL) {
        const answer = req.model === "stand-in-unreadable-notes" ? "Nothing in the form you asked for." : standinPlaces(req);
        return { text: answer, stopReason: "end_turn", problem: null, problemDetail: "", usage: usage(answer.length), model: req.model };
      }
      if (job === BARGAIN_RULES_LABEL) {
        const answer = standinBargain(req);
        return { text: answer, stopReason: "end_turn", problem: null, problemDetail: "", usage: usage(answer.length), model: req.model };
      }
      const isHead = job === EVIL_RULES_LABEL || job === CHAOS_RULES_LABEL || job === BLANK_RULES_LABEL || job === DONE_RULES_LABEL || job === STILL_RULES_LABEL || Object.values(MADE_RULES_LABEL).includes(job ?? "");
      if (isHead || job === NOTE_RULES_LABEL || job === ACCOUNT_RULES_LABEL || job === KEEPER_RULES_LABEL || job === HAND_RULES_LABEL || job === GRAPEVINE_RULES_LABEL || job === PRETEND_RULES_LABEL || job === TRACKER_RULES_LABEL || job === NEWCOMER_RULES_LABEL || job === STOCK_RULES_LABEL) {
        const answer =
          isHead
            ? standinHead(req)
            : job === NEWCOMER_RULES_LABEL
            ? standinNewcomer(req)
            : job === STOCK_RULES_LABEL
            ? standinStock(req)
            : job === TRACKER_RULES_LABEL
            ? standinTracker(req)
            : job === PRETEND_RULES_LABEL
            ? standinPretend(req)
            : job === ACCOUNT_RULES_LABEL
            ? standinAccount(req)
            : job === GRAPEVINE_RULES_LABEL
              ? standinBend(req)
            : job === HAND_RULES_LABEL
              ? standinHand(req)
              : req.model === "stand-in-unreadable-notes"
              ? "I read the passage, but I have nothing in the form you asked for."
              : req.model === "stand-in-one-bad-note"
                ? spoilOne(standinNotes(req))
                : standinNotes(req);
        return { text: answer, stopReason: "end_turn", problem: null, problemDetail: "", usage: usage(answer.length), model: req.model };
      }

      if (req.model === "stand-in-refuses") {
        return { text: "", stopReason: "refusal", problem: "refusal", problemDetail: "The stand-in was asked to refuse.", usage: usage(0), model: req.model };
      }
      if (req.model === "stand-in-empty") {
        return { text: "", stopReason: "end_turn", problem: null, problemDetail: "", usage: usage(0), model: req.model };
      }

      let full = standinReply(req, calls++);
      // The same request as the line it would have written, given to the tool instead. With no tool in hand it writes the line.
      let called: AiResult["called"];
      const line = /<check ability="([^"]*)"(?: skill="([^"]*)")?(?: tool="([^"]*)")? difficulty="([^"]*)"( save="yes")?(?: against="([^"]*)")?(?: who="([^"]*)")?>([^<]*)<\/check>/.exec(full);
      const spells = [...full.matchAll(/<spell(?: who="([^"]*)")? name="([^"]*)"(?: at="([^"]*)")? \/>/g)];
      if (spells.length > 0 && req.model === "stand-in-tools" && req.tools?.some((x) => x.name === "spell")) {
        called = { name: "spell", input: { spells: spells.map((m) => ({ ...(m[1] ? { who: m[1] } : {}), name: m[2], at: m[3] ? m[3].split(", ") : [] })) } };
        full = full.slice(0, spells[0]!.index).trimEnd();
      }
      const harms = [...full.matchAll(/<harm ([^>]*) \/>/g)];
      if (harms.length > 0 && req.model === "stand-in-tools" && req.tools?.some((x) => x.name === "harm")) {
        called = { name: "harm", input: { harms: harms.map((m) => Object.fromEntries([...m[1]!.matchAll(/(\w+)="([^"]*)"/g)].map((a) => [a[1], a[1] === "at" ? a[2]!.split(", ") : a[2]]))) } };
        full = full.slice(0, harms[0]!.index).trimEnd();
      }
      const rests = /<rest ([^>]*) \/>/.exec(full);
      if (rests && req.model === "stand-in-tools" && req.tools?.some((x) => x.name === "rest")) {
        called = { name: "rest", input: Object.fromEntries([...rests[1]!.matchAll(/(\w+)="([^"]*)"/g)].map((a) => [a[1], a[1] === "who" ? a[2]!.split(", ") : a[2]])) };
        full = full.slice(0, rests.index).trimEnd();
      }
      if (line && req.model === "stand-in-tools" && req.tools?.[0]) {
        const [whole, ability, skill, tool, difficulty, save, against, who, reason] = line;
        called = { name: req.tools[0].name, input: { ability, difficulty, reason, ...(skill ? { skill } : {}), ...(tool ? { tool } : {}), ...(save ? { kind: "save" } : {}), ...(against ? { against } : {}), ...(who ? { who } : {}) } };
        full = full.replace(whole, "").trimEnd();
      }
      if (line && req.model === "stand-in-runs-on") full += "\n\nAnd it goes perfectly, with nobody the wiser.";
      if (req.model === "stand-in-echoes") {
        const { speaker } = findSpeaker(req);
        const said = /([^.!?"\n]+)[.!?"]*\s*$/.exec(req.prompt.messages.flatMap((m) => m.parts).filter((p) => p.label === "Player").at(-1)?.text ?? "")?.[1]?.trim();
        if (said) full = `[${speaker || "Someone"}] "${said}? I had not thought of that."\n\n${full}`;
      }
      if (req.model === "stand-in-rambles") full += `\n\n${"The rain goes on, and so does this sentence. ".repeat(400)}`;
      if (req.model === "stand-in-cut-off") full = full.slice(0, Math.floor(full.length / 2));

      const words = full.split(/(?<=\s)/);
      let sent = "";
      for (const w of words) {
        await sleep(delay, req.signal);
        sent += w;
        onEvent({ type: "text", text: w });
      }
      const cut = req.model === "stand-in-cut-off";
      return {
        text: sent,
        stopReason: cut ? "max_tokens" : called ? "tool_use" : "end_turn",
        problem: cut ? "cut_off" : null,
        problemDetail: "",
        usage: usage(sent.length),
        model: req.model,
        ...(called ? { called } : {}),
      };
    } catch (err) {
      if (err instanceof AiError) throw err;
      if (err instanceof Error && err.name === "AbortError") throw new AiError(failures.stopped());
      throw err;
    }
  }

  async listModels(): Promise<string[]> {
    return [...STANDIN_MODELS];
  }
}

const HOW_MANY: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, twenty: 20 };

/**
 * Opponents from the story, for the stand-in: every "three bandits" or "a
 * giant rat" in the story it is shown, where the words after the number are
 * one of the names on the list it was handed. A longer name is looked for
 * first, so "a bandit captain" is not a Bandit. One model writes a name the
 * list does not have besides, as an AI that ignored the rules would, so the
 * reader's throwing-away is tried.
 */
export function standinFill(req: AiRequest): string {
  if (req.model === "stand-in-unreadable-notes") return "I read the story, but I have nothing in the form you asked for.";
  const list = req.prompt.system.find((p) => p.label === FILL_LIST_LABEL)?.text ?? "";
  const names = [...list.matchAll(/^- (.+?) \(/gm)].map((m) => m[1]!).sort((a, b) => b.length - a.length);
  const asked = req.prompt.messages.at(-1)?.parts.map((p) => p.text).join("\n") ?? "";
  let story = asked.slice(Math.max(0, asked.indexOf("# The latest of the story")));
  const opponents: { name: string; count: number; for: string }[] = [];
  for (const name of names) {
    const plain = name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // "Two wolves" is two of Wolf, and "three spies" three of Spy: the plain plurals a story writes.
    const more = /(?:f|fe)$/.test(plain) ? `|${plain.replace(/(?:f|fe)$/, "ves")}` : /[^aeiou]y$/.test(plain) ? `|${plain.replace(/y$/, "ies")}` : /man$/.test(plain) ? `|${plain.replace(/man$/, "men")}` : "";
    const found = new RegExp(`\\b(${Object.keys(HOW_MANY).join("|")}|\\d+)\\s+(?:${plain}(?:e?s)?${more})\\b`, "gi");
    let count = 0;
    let first = "";
    story = story.replace(found, (all: string, many: string) => {
      count += HOW_MANY[many.toLowerCase()] ?? Number(many);
      first ||= all.toLowerCase();
      // What was read is blanked out, so a shorter name inside it is not read again.
      return " ".repeat(all.length);
    });
    if (count > 0) opponents.push({ name, count, for: first });
  }
  if (req.model === "stand-in-one-bad-note") opponents.push({ name: "Lantern Wight", count: 2, for: "a name the rule book does not have" });
  return "```json\n" + JSON.stringify({ opponents }) + "\n```";
}

/**
 * Which roll to make, for the stand-in: the first of the book's skills named
 * in the line the player has begun ("I try Stealth, hard"), as hard as the
 * line says, and with "a friend helps" in it, with Advantage. A line that
 * names no skill calls for no roll.
 */
export function standinWhich(req: AiRequest): string {
  if (req.model === "stand-in-unreadable-notes") return "I read the story, but I have nothing in the form you asked for.";
  const asked = req.prompt.messages.at(-1)?.parts.map((p) => p.text).join("\n") ?? "";
  const line = asked.slice(asked.indexOf("# The line the player has begun"));
  const skill = SKILLS.find((s) => line.includes(s.name));
  if (!skill) return "<none>nothing uncertain is being tried</none>";
  const hard = /\b(very easy|easy|very hard|hard)\b/.exec(line)?.[1] ?? "medium";
  const edge = line.includes("a friend helps") ? ' edge="advantage" because="a friend helps"' : "";
  return `<check ability="${skill.ability}" skill="${skill.name}" difficulty="${hard}"${edge}>what was just begun</check>`;
}

/**
 * Which attack or spell, for the stand-in: the first thing on the lists it is
 * handed that the begun line names, aimed at the others the line names.
 */
export function standinBlow(req: AiRequest, spell: boolean): string {
  if (req.model === "stand-in-unreadable-notes") return "I read the story, but I have nothing in the form you asked for.";
  const asked = req.prompt.messages.at(-1)?.parts.map((p) => p.text).join("\n") ?? "";
  const line = asked.slice(asked.indexOf("# The line the player has begun"), asked.lastIndexOf("# Who is there"));
  const there = asked
    .slice(asked.lastIndexOf("# Who is there"))
    .split("\n")
    .filter((l) => l.startsWith("- "))
    .map((l) => ({ name: l.slice(2).split(", ")[0]!, has: (/, who can [a-z ]+: (.+)$/.exec(l)?.[1] ?? "").split("; ") }));
  const what = there.flatMap((p) => p.has).find((x) => x !== "" && line.includes(x));
  const at = there.slice(1).filter((p) => line.includes(p.name)).map((p) => p.name);
  const edge = line.includes("unseen") ? ' edge="advantage" because="nobody saw it coming"' : "";
  if (spell) return what ? `<cast spell="${what}"${at.length > 0 ? ` at="${at.join("; ")}"` : ""}${edge}/>` : "<none>no spell is being cast</none>";
  if (!what && at.length === 0) return "<none>nobody is being attacked</none>";
  return `<attack${at[0] ? ` target="${at[0]}"` : ""}${what ? ` with="${what}"` : ""}${line.includes("behind the wall") ? ' cover="half"' : ""}${edge}/>`;
}

/**
 * Starting material, for the stand-in: people named from the letters it was
 * dealt, and one piece that names someone the world already has, as an AI
 * that ignored the rules would write, so the reader's throwing-away is tried.
 */
const mysteryText = (req: AiRequest): string => req.prompt.messages.flatMap((m) => m.parts.map((p) => p.text)).join("\n");

/** A mystery about the first person it may be about, with its clues in the first place. Asked for "one that falls apart", its first plan is refused. */
function standinMystery(req: AiRequest): string {
  const text = mysteryText(req);
  const under = (head: string): string[] => (text.split(`# ${head}\n`)[1]?.split("\n\n")[0] ?? "").split("\n").filter((l) => l.startsWith("- "));
  const who = under("Whom it can be about")[0]?.slice(2) ?? "";
  const where = under("Its places")[0]?.slice(2).split(":")[0] ?? "";
  const weak = text.includes("one that falls apart") && !text.includes("# What is wrong with it");
  return JSON.stringify({
    question: "Who emptied the blue tin?",
    person: who,
    matter: "the blue tin",
    truth: `${who} emptied the blue tin on Sunday night to pay a debt.${weak ? " Nobody knows why." : ""}`,
    because: "It would cost them everyone's trust.",
    story: "I never went near the tin.",
    admits: "",
    does: `${who} leaves on the morning bus with what is left of the money.`,
    clues: [
      { what: "The blue tin is light, and empty when it is opened.", where, innocent: "Somebody paid the milkman.", comes: true, proof: false },
      { what: "A pawn ticket lies folded in the bread bin.", where, innocent: "It is an old one.", comes: false, proof: false },
      { what: "A bus timetable has one line underlined.", where, innocent: "Someone was going to the coast.", comes: false, proof: false },
      { what: "A signed receipt for the debt is behind the clock.", where, innocent: "", comes: false, proof: true },
    ],
  });
}

function standinMysteryCheck(req: AiRequest): string {
  return JSON.stringify({ fails: mysteryText(req).includes("Nobody knows why.") ? [{ question: 1, weight: "breaks", why: "It never says why." }] : [{ question: 7, weight: "small", why: "They could have asked for a loan." }] });
}

export function standinSeeds(req: AiRequest): string {
  if (req.model === "stand-in-unreadable-notes") return "I read about the world, but I have nothing in the form you asked for.";
  const text = req.prompt.messages.at(-1)?.parts.map((p) => p.text).join("\n") ?? "";
  const letters = (/names start with: ([A-Z, ]+)\./.exec(text)?.[1] ?? "A, B").split(", ");
  const have = /# People the world already has\n(.+)/.exec(text)?.[1] ?? "";
  const first = have.startsWith("Nobody") ? "" : (have.split(", ")[0] ?? "");
  const plots = !text.includes("No plots:");
  const names = letters.map((l, i) => `${l}${["arrow", "ell", "inder", "ostrum"][i % 4]} ${["Vane", "Quill", "Marsh", "Holt"][i % 4]}`);
  return "```json\n" + JSON.stringify({
    people: [
      ...names.map((name, i) => ({ name, summary: `${name}, who keeps the ${["ferry", "lamp", "ledger", "gate"][i % 4]}.`, look: "A grey coat, mended twice.", voice: "Short sentences.", want: `Wants ${names[(i + 1) % names.length]} gone by spring.`, refuses: "Will not ask twice." })),
      ...(first ? [{ name: first, summary: "Someone the world already has.", look: "", voice: "", want: "", refuses: "" }] : []),
    ],
    places: [
      { name: "The ferry stage", description: "Wet boards and a bell on a post. The far bank is a line in the fog.", area: "The river" },
      { name: "The lamp room", description: "A stair, a lens, and a logbook nobody else may write in.", area: "The river" },
    ],
    knives: [
      { on: names[0], text: `${names[0]} let the bell go unrung the night the barge was lost.` },
      { on: "Nobody Atall", text: "A Knife on someone who is not here." },
    ],
    cards: [
      { luck: "good", text: "The fog lifts for an hour." },
      { luck: "bad", text: "The ferry rope parts." },
    ],
    plots: plots ? [{ title: "The stage changes hands", who: names[0], wants: "To own the ferry stage outright.", where: "The ferry stage", steps: [{ what: "The old lease is quietly bought up.", afterDays: 2 }, { what: "The toll doubles.", afterDays: 5 }] }] : [],
  }) + "\n```";
}

/**
 * A newcomer's card, for the stand-in: who and how they talk from the passages,
 * and the want it was given, word for word, so the name it hangs on is in it.
 * A want line that says nothing was decided gets none.
 */
export function standinNewcomer(req: AiRequest): string {
  if (req.model === "stand-in-unreadable-notes") return "I read the passages, but I have nothing in the form you asked for.";
  const text = req.prompt.messages.at(-1)?.parts.map((p) => p.text).join("\n") ?? "";
  const name = /# The newcomer\n(.+)/.exec(text)?.[1]?.trim() ?? "Someone";
  const dealt = /# What they want, decided by the app\n(.+)/.exec(text)?.[1]?.trim() ?? "";
  const decided = dealt && !dealt.startsWith("Nothing was decided");
  // This model writes a want that names nobody, as an AI that ignored the deal would.
  const drift = req.model === "stand-in-drifting-want";
  return JSON.stringify({
    summary: `${name}, who came in out of the rain.`,
    // The stand-in narrator never says why anyone came in, so these words are in no passage and the summary is thrown away.
    summaryFrom: "came in out of the rain",
    look: text.includes("wet green coat") ? "A wet green coat." : "",
    lookFrom: text.includes("wet green coat") ? "in a wet green coat" : "",
    voice: "Brief and polite.",
    want: decided ? (drift ? "Wants a quiet life." : dealt) : "",
    refuses: decided ? "Will not say so outright." : "",
  });
}

/**
 * Days for the people asked for, for the stand-in: at the first listed place by
 * day and at home by night, each an hour later than the one before. Its own
 * faults are left in, as an AI's would be: one line with no hour in it, and
 * somebody nobody asked for.
 */
export function standinDays(req: AiRequest): string {
  if (req.model === "stand-in-unreadable-notes") return "I read the cards, but I have nothing in the form you asked for.";
  const text = req.prompt.messages.at(-1)?.parts.map((p) => p.text).join("\n") ?? "";
  const place = /# Its places\n- ([^:\n]+)/.exec(text)?.[1]?.trim() ?? "the square";
  const people = [...text.slice(text.indexOf("# Write a day for these people")).matchAll(/^## (.+)$/gm)].map((m) => m[1]!.trim());
  const day = (name: string, i: number): object => ({
    name,
    lines: [
      { days: "mon-fri", from: `${8 + (i % 4)}:00`, to: "18:00", place: place.toLowerCase(), doing: "going about the day's work." },
      { days: "every day", from: "22:00", to: "06:00", place: "home", doing: "asleep" },
      { days: "sunday", from: "in the morning", to: "", place, doing: "" },
    ],
  });
  return JSON.stringify({ days: [...people.map(day), day("Nobody At All", 0)] });
}

/**
 * A person's own ways, for the stand-in: made from their name so two people
 * never share one, and each with a word that can be found again in a reply.
 */
export function standinStock(req: AiRequest): string {
  if (req.model === "stand-in-unreadable-notes") return "I read the card, but I have nothing in the form you asked for.";
  const text = req.prompt.messages.at(-1)?.parts.map((p) => p.text).join("\n") ?? "";
  const name = /^Name: (.+)$/m.exec(text)?.[1]?.trim() ?? "Someone";
  const first = name.split(/\s+/)[0]!.toLowerCase();
  // One thing for each way, none used twice, so a reply that uses one way is not taken to have used another.
  const things = "ledger thermos lantern whistle compass thimble kettle hammer bucket ribbon candle saddle anchor barrel chisel shovel bottle basket blanket button funnel ladder pencil mirror".split(" ");
  const out: Record<string, string[]> = {};
  MOMENTS.forEach((m, at) => {
    out[m.id] = Array.from({ length: WAYS_EACH }, (_, i) => `Sets the ${first} ${things[(at * WAYS_EACH + i) % things.length]!} down.`);
  });
  return JSON.stringify(out);
}
