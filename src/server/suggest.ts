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
export const SUGGEST_RULES = `Someone is playing a text story. A storyteller describes the world and plays everyone else; the player writes what one character says and does. The player has asked for ideas: what could their character do right now?

Write three, each a different kind of move:
1. One that goes straight at what the character wants, or at whatever stands in the way of it.
2. One that finds something out: a question put to someone present, or a closer look at one particular thing the story has already mentioned.
3. One that nobody in the scene would expect: it changes the subject, changes the place, or uses something from earlier in the story that everyone has forgotten.

For each:
- Write it as the player would type it, in the first person, one or two sentences: "I put the kettle on and ask Hanne where she was last night."
- Make it something the character does or says, never what comes of it. Speak for nobody else.
- Build it from what is in the story: a person who is present, an object that was named, something that was said. An idea that could be dropped into any story is no use.
- Keep to who the character is. The three must differ in what happens, not only in wording.

One JSON object and nothing else:
{"moves": ["...", "...", "..."]}`;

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

export function buildSuggestPrompt(ask: SuggestAsk): Prompt {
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
  return {
    system: [{ label: SUGGEST_RULES_LABEL, text: edited("suggest", SUGGEST_RULES), cache: true }],
    messages: [
      {
        role: "user",
        parts: [
          {
            label: "The story so far",
            text: [`# The player's character\n${card}`, `# Where things stand\n${now}`, `# The story so far, newest last\n${seen || "Nothing yet."}`, "Write the three ideas."].join("\n\n"),
          },
        ],
      },
    ],
  };
}

/** The ideas out of an answer: up to three, each one paragraph and not too long, none twice. Empty when there are none. */
export function readIdeas(answer: string): string[] {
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
  for (const v of raw) {
    if (typeof v !== "string") continue;
    let text = v
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^\d+[.)]\s*/, "");
    if (/^".*"$/.test(text) && !text.slice(1, -1).includes('"')) text = text.slice(1, -1).trim();
    if (text.length > MAX_IDEA) text = `${text.slice(0, MAX_IDEA - 1).trimEnd()}…`;
    if (text && !out.some((o) => o.toLowerCase() === text.toLowerCase())) out.push(text);
  }
  return out.slice(0, 3);
}
