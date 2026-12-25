// Ideas for what to do next.
//
// When a player is stuck, three things their character could do now, each a
// different kind of move, written by an AI that has seen only what the player
// has seen. Pressing one puts it on the line to be changed or sent; nothing is
// ever sent for the player. It is switched off until someone turns it on.
//
// The AI is the pretend player's (its connection and model, or the narrator's
// when it has none of its own), whether or not the pretend player itself is
// switched on: this is the same work, writing a player's line.
//
// It is told nothing the player has not been shown: the story as it stands on
// their screen, where the scene is and who is in it, and their own
// character's card. So an idea can never give away what is hidden.

import { formatStoryTime } from "../shared/time.ts";
import type { Prompt } from "./ai/types.ts";
import { edited } from "./edited.ts";

export const SUGGEST_RULES_LABEL = "The rules for ideas of what to do next";

// The example person is in no world that ships with the app and in no test story.
//
// "leaves" is asked for before each move and is never shown to anyone. It
// gives the AI somewhere else to put how it turns out, so that it need not go
// into the move.
export const SUGGEST_RULES = `Someone is playing a text story. A storyteller describes the world and plays everyone else. The player writes what one character says, does or tries, and the storyteller answers with what comes of it. The player has asked for ideas: what could their character do right now?

Give three, each a different kind of move:
1. One that goes straight at what the character wants, or at whatever stands in the way of it.
2. One that finds something out: a question put to someone present, or a closer look at one particular thing the story has already mentioned.
3. One that nobody in the scene would expect: a change of subject, setting off for somewhere else, or going back to something in the story you are given that everyone has let drop.

Write each as the player would type it, in the first person, one or two sentences: "I put the kettle on and ask Hanne where she was last night."

A move holds only what this one character says, does or tries. It ends where somebody else, or luck, has to answer:
- Never how it turns out. "I try the cellar door", not "I open the cellar door and find the stairs". "I look under the bench", and not what is there.
- Never what anybody else does, says, feels or agrees to. "I hold out my hand for the letter", not "I take the letter from Hanne": whether she lets go of it is up to her. "I ask Hanne to come down to the boat", not "Hanne and I go down to the boat".
- No second step that only works if the first one did. No "until she tells me", no "and he steps back".
- Nothing that has not been shown. An object, a person, a place or something that happened before must be in the story you are given or on the character's card.

Build each from what is in the story: a person who is present, an object that was named, something that was said. An idea that could be dropped into any story is no use. Keep to who the character is. The three must differ in what the character does, not only in wording.

For each, first say in a few words what it leaves to the storyteller, then write the move without it. One JSON object and nothing else:
{"moves": [{"leaves": "whether Hanne answers, and what", "move": "..."}, {"leaves": "...", "move": "..."}, {"leaves": "...", "move": "..."}]}`;

/** How many of the newest messages the AI is shown word for word. */
export const SUGGEST_SEEN = 8;
export const MAX_IDEA = 400;

export interface SuggestAsk {
  name: string;
  who: string;
  want: string;
  refuses: string;
  scene: { place: string; storyTime: string; present: string[] };
  /** The story as the player has seen it, oldest first. */
  seen: { from: "you" | "story"; text: string }[];
}

/** Everything the AI is told of the story. The ideas test shows its judges the same, so that they mark an idea by what it could be built from. */
export function suggestStory(ask: SuggestAsk): string {
  const seen = ask.seen
    .slice(-SUGGEST_SEEN)
    .map((m) => (m.from === "you" ? `<player>\n${m.text.trim()}\n</player>` : `<storyteller>\n${m.text.trim()}\n</storyteller>`))
    .join("\n");
  const now = [
    `Place: ${ask.scene.place.trim() || "not given"}.`,
    ask.scene.storyTime.trim() ? `Time: ${formatStoryTime(ask.scene.storyTime)}.` : "",
    ask.scene.present.length > 0 ? `Present: ${ask.scene.present.join(", ")}.` : "Nobody else is present.",
  ]
    .filter(Boolean)
    .join(" ");
  const card = [
    `Name: ${ask.name}`,
    ask.who.trim() && `Who: ${ask.who.trim()}`,
    ask.want.trim() && `What they want: ${ask.want.trim()}`,
    ask.refuses.trim() && `What they will not do: ${ask.refuses.trim()}`,
  ]
    .filter(Boolean)
    .join("\n");
  return [`# The player's character\n${card}`, `# Where things stand\n${now}`, `# The story so far, newest last\n${seen || "Nothing yet."}`].join("\n\n");
}

export function buildSuggestPrompt(ask: SuggestAsk): Prompt {
  return {
    system: [{ label: SUGGEST_RULES_LABEL, text: edited("suggest", SUGGEST_RULES), cache: true }],
    messages: [
      {
        role: "user",
        parts: [
          {
            label: "The story so far",
            text: `${suggestStory(ask)}\n\nWrite the three ideas.`,
          },
        ],
      },
    ],
  };
}

/**
 * What is said aloud, in any of the marks a story may use. A single mark
 * counts as one only where it opens a word and closes one, so that "don't" and
 * "the dogs' bowl" are not read as speech.
 */
const SPEECH = /"[^"]*"|“[^”]*”|«[^»]*»|(?<![\p{L}\p{N}])‘(?:[^’]|’(?=\p{L}))*’|(?<![\p{L}\p{N}])'(?=\S)(?:[^']|'(?=\p{L}))*'/gu;

const SOMEONE_ELSE = new Set(["he", "she", "they", "it", "we", "everyone", "everybody", "someone", "somebody", "nobody", "the", "there"]);

/**
 * An idea up to the first sentence that is about somebody or something else:
 * "I hold out the key. Tobias takes it." is cut to "I hold out the key."
 *
 * Only whole sentences, and only after one of the character's own, so the cut
 * always leaves a finished line. What is said aloud is never read as something
 * done, and a sentence with "I" in it, a question, or a name called out
 * ("Tobias, wait.") stays. An act of someone else's inside one of the
 * character's own sentences is past what code can tell; the rules ask for
 * that, and the ideas test counts it.
 */
export function ownPart(idea: string, others: readonly string[] = []): string {
  const names = new Set(others.flatMap((n) => n.toLowerCase().split(/\s+/)).filter((w) => w.length > 2));
  // Speech is blanked out letter for letter, all but the mark it ends on, so that places in the text stay the same.
  const bare = idea.replace(SPEECH, (said) => `"${"_".repeat(Math.max(0, said.length - 3))}${said.length > 2 ? said.at(-2) : ""}"`.slice(0, said.length));
  let own = false;
  let from = 0;
  for (const end of [...bare.matchAll(/[.!?…]+["”’)]*\s+/g)].map((m) => m.index + m[0].length).concat(bare.length)) {
    const sentence = bare.slice(from, end).trim();
    if (/\bI\b/.test(sentence)) own = true;
    else if (own && !sentence.endsWith("?")) {
      const [, first = "", next = ""] = /^([\p{L}\p{M}-]+)(?:['’]s\b)?(.?)/u.exec(sentence) ?? [];
      const word = first.toLowerCase();
      if (next !== "," && (SOMEONE_ELSE.has(word) || names.has(word))) return idea.slice(0, from).trim();
    }
    from = end;
  }
  return idea;
}

/**
 * The ideas out of an answer: up to three, each one paragraph and not too
 * long, none twice. Empty when there are none. A move may stand by itself or
 * beside what it leaves open; what it leaves open is dropped. `others` are the
 * people present.
 */
export function readIdeas(answer: string, others: readonly string[] = []): string[] {
  const start = answer.indexOf("{");
  const end = answer.lastIndexOf("}");
  let raw: unknown;
  try {
    raw = start >= 0 && end > start ? (JSON.parse(answer.slice(start, end + 1).replace(/,\s*([}\]])/g, "$1")) as { moves?: unknown }).moves : undefined;
  } catch {
    raw = undefined;
  }
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const v of raw as unknown[]) {
    const move = typeof v === "object" && v !== null ? (v as { move?: unknown }).move : v;
    if (typeof move !== "string") continue;
    let text = move
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^\d+[.)]\s*/, "");
    if (/^".*"$/.test(text) && !text.slice(1, -1).includes('"')) text = text.slice(1, -1).trim();
    text = ownPart(text, others);
    if (text.length > MAX_IDEA) text = `${text.slice(0, MAX_IDEA - 1).trimEnd()}…`;
    if (text && !out.some((o) => o.toLowerCase() === text.toLowerCase())) out.push(text);
  }
  return out.slice(0, 3);
}
