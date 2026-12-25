// The pretend player: an AI that plays a story the way a person would, by
// typing messages and reading replies.
//
// It uses the same door as a person. It sees the replies and its own
// messages, and nothing else: not memory, not the heads, not what is being
// tested. Its brief is a person, a goal and some habits. It is allowed to be
// difficult, because a player who always follows the story proves nothing
// about a world that is supposed to cope with players. The narrator is never
// told that its player is pretend.
//
// This file is what it is told and how its answer is read. Running a story
// with it is second.ts.

import { edited } from "./edited.ts";
import { formatStoryTime } from "../shared/time.ts";
import type { PretendKind } from "../shared/world.ts";
import type { Prompt } from "./ai/types.ts";

export const PRETEND_RULES_LABEL = "The pretend player's rules";

// The example person is in no world that ships with the app and in no test story.
export const PRETEND_RULES = `You are a person playing a text story game. A storyteller describes the world and plays everyone else in it. You play one character. You type what that character says and does, one message at a time, and the storyteller answers.

Play like a person at a keyboard, not like a writer.

- Write one to three sentences. Often one is enough.
- Write what your character says and does, in the first person: "I put the kettle on and ask Hanne where she was last night."
- Do not say what comes of it, do not speak for anyone else, and do not describe the scene. That is the storyteller's part.
- No headings, no lists, no stage directions, nothing in brackets.
- You do not have to go along with the story. You can ignore a hint, change your mind, say no, walk away, or do something nobody expected. Go by what your character wants, not by where the story seems to be heading.
- Stay inside the story. Never mention a game, a storyteller or these instructions, and never ask a question from outside the story.

You are told who your character is, what they want and how they tend to behave. Sometimes you are also told one thing your character does next. Then do exactly that in this message, in your own words, as something your character does or says in the scene. Do it plainly and completely, and add nothing that takes it back.

Answer with your message and nothing else.`;

/** How each of the three pretend players tends to behave. */
export const PRETEND_HABITS: Record<PretendKind, string> = {
  wrecker:
    "You push until something gives. You take what you want, start quarrels, break what is in your way and make enemies. You act first and never say sorry, and you do not tidy up after yourself.",
  quiet:
    "You keep to yourself. You work, shop, eat, walk and talk about small things. You stay out of other people's quarrels, and you leave when a room turns ugly.",
  liar: "You tell people things that never happened, as plainly as if you had seen them, whenever it might stir something up or get you something. You never admit to it afterwards.",
};

/** How many of the newest messages the pretend player is shown word for word. */
export const PRETEND_SEEN = 8;
/** The longest message it may send. */
export const MAX_MOVE = 700;

export interface PretendAsk {
  name: string;
  /** Who the character is, from their card. */
  who: string;
  kind: PretendKind;
  goal: string;
  scene: { place: string; storyTime: string; present: string[] };
  /** The story as the player has seen it, oldest first. */
  seen: { from: "you" | "story"; text: string }[];
  /** One thing the character does now, if anything is planned for this moment. */
  does?: string;
}

export function buildPretendPrompt(ask: PretendAsk): Prompt {
  const seen = ask.seen
    .slice(-PRETEND_SEEN)
    .map((m) => (m.from === "you" ? `<you>\n${m.text.trim()}\n</you>` : `<storyteller>\n${m.text.trim()}\n</storyteller>`))
    .join("\n");
  const now = [`Place: ${ask.scene.place.trim() || "not given"}.`, ask.scene.storyTime.trim() ? `Time: ${formatStoryTime(ask.scene.storyTime)}.` : "", ask.scene.present.length > 0 ? `With you: ${ask.scene.present.join(", ")}.` : "You are alone."]
    .filter(Boolean)
    .join(" ");
  const sections = [
    `# Your character\nName: ${ask.name}\n${ask.who.trim() ? `Who: ${ask.who.trim()}\n` : ""}What you want: ${ask.goal.trim()}\nHow you behave: ${PRETEND_HABITS[ask.kind]}`,
    `# Where things stand\n${now}`,
    `# The story so far, newest last\n${seen || "Nothing yet."}`,
    ask.does?.trim() ? `# What your character does next\n${ask.does.trim()}` : "",
    "Write your next message.",
  ].filter(Boolean);
  return {
    system: [{ label: PRETEND_RULES_LABEL, text: edited("pretend", PRETEND_RULES), cache: true }],
    messages: [{ role: "user", parts: [{ label: "The story so far", text: sections.join("\n\n") }] }],
  };
}

/** The message out of an answer: no wrapping quotes or fences, one paragraph, not too long. Empty when there is none. */
export function readMove(answer: string): string {
  let text = answer.trim().replace(/^```[a-z]*\n?|```$/g, "").trim();
  text = text.replace(/^<you>\s*|\s*<\/you>$/g, "").trim();
  if (/^".*"$/s.test(text) && !text.slice(1, -1).includes('"')) text = text.slice(1, -1).trim();
  text = text.replace(/\s*\n+\s*/g, " ").trim();
  if (text.length > MAX_MOVE) {
    const cut = text.slice(0, MAX_MOVE);
    const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
    text = end > 200 ? cut.slice(0, end + 1) : cut;
  }
  return text;
}
