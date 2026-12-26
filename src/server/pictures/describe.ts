// Putting a moment, or a person, into words a picture model can draw.
//
// The AI that writes them is the note-taker's, or the narrator's when it has
// none of its own. It is told only what is on the player's own screen: the
// newest lines of the story up to the reply being drawn, where the scene is,
// and how the people in it look. No private note, nothing from memory, and
// nothing sealed is ever in it, so a picture has nothing to give away.

import { WORDS_MAX } from "../../shared/pictures.ts";
import { formatStoryTime } from "../../shared/time.ts";
import type { PlayState } from "../../shared/types.ts";
import type { Prompt } from "../ai/types.ts";
import { edited } from "../edited.ts";
import { UserError } from "../errors.ts";

export const PICTURE_RULES_LABEL = "The rules for describing a moment to draw";
export const PORTRAIT_RULES_LABEL = "The rules for describing a person to draw";

const HOW = `Write plain sentences, 50 to 110 words in all, in the present tense. Only what an eye could see: no sounds, thoughts, reasons, names or story. The one who draws knows nobody, so never write a name: say "a tall woman with cropped grey hair in a green raincoat", and say it for each person. Use what you are told of how they look, word for word where you can, and make up nothing that goes against it.

Anyone who is under eighteen, or might be, is fully and plainly dressed and drawn as the child or teenager they are. Nothing in the picture is sexual. When the moment is, describe the room, the light, or the people before or after it.

Answer with the description and nothing else: no title, no list, no quotation marks round it.`;

export const PICTURE_RULES = `You describe one moment of a story so that a picture can be drawn of it. You are given the newest part of the story, where it is, and how the people in it look.

Pick the one moment at the end of the last passage that would make the best picture. Say who is in it, how each looks, what each is doing with their body and face, how they stand to one another, then the place, the light and the weather, and how near or far it is seen from. No more than three people. If the passage ends on a place or a thing with nobody in it, draw that.

${HOW}`;

export const PORTRAIT_RULES = `You describe one person so that their portrait can be drawn. You are given what is written about them.

Head and shoulders, facing the viewer, against a plain background. Say how old they look, their build, skin, hair, eyes and face, what they wear, and the look on their face that fits who they are. Where something is not written down, choose something particular that fits, not something usual.

${HOW}`;

/** How many of the newest lines the AI is shown. */
const SEEN = 4;
const SEEN_LONGEST = 3500;

/** What is told of one moment of a story: only what the state that a player's screen gets holds. */
export function momentText(state: PlayState, messageId: number): string {
  const at = state.messages.findIndex((m) => m.id === messageId);
  const reply = state.messages[at];
  if (!reply) throw new UserError("That reply doesn't exist.", 404);
  const seen = state.messages
    .slice(0, at + 1)
    .filter((m) => (m.role === "player" || m.role === "narrator") && m.text.trim())
    .slice(-SEEN);
  const passage = seen.map((m) => `<${m.role === "player" ? "player" : "storyteller"}>\n${m.text.trim().slice(-SEEN_LONGEST)}\n</${m.role === "player" ? "player" : "storyteller"}>`).join("\n");
  const scene = state.scenes.find((s) => s.id === reply.sceneId) ?? state.scene;
  const latest = reply.id === state.lastNarratorId;
  const all = seen.map((m) => m.text).join("\n").toLowerCase();
  const named = (name: string): boolean =>
    name
      .toLowerCase()
      .split(/\s+/)
      .some((part) => part.length > 2 && new RegExp(`(?<![\\p{L}\\p{N}])${part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "u").test(all));
  const people = state.people
    .filter((p) => p.id === state.story.playerId || (latest && state.cast.some((c) => c.personId === p.id && c.present)) || named(p.name))
    .slice(0, 8)
    .map((p) => {
      const how = latest ? (state.cast.find((c) => c.personId === p.id && c.present)?.state ?? "") : "";
      const me = p.id === state.story.playerId ? " (the player's character)" : "";
      return `- ${p.name}${me}: ${[p.look.trim() || "how they look is not written down", how.trim() && `Right now: ${how.trim()}`].filter(Boolean).join(". ")}`;
    });
  const where = [
    `Place: ${scene.place.trim() || "not given"}.`,
    scene.storyTime.trim() && `Time: ${formatStoryTime(scene.storyTime)}.`,
    scene.weather.trim() && `Weather: ${scene.weather.trim()}.`,
  ]
    .filter(Boolean)
    .join(" ");
  return [`# Where it is\n${where}`, `# How they look\n${people.join("\n") || "Nobody is written down."}`, `# The story, newest last\n${passage}`].join("\n\n");
}

export function buildMomentPrompt(moment: string): Prompt {
  return {
    system: [{ label: PICTURE_RULES_LABEL, text: edited("picture", PICTURE_RULES), cache: true }],
    messages: [{ role: "user", parts: [{ label: "The moment", text: `${moment}\n\nDescribe the picture.` }] }],
  };
}

export function buildPortraitPrompt(who: { summary: string; look: string }): Prompt {
  const told = [who.look.trim() && `How they look: ${who.look.trim()}`, who.summary.trim() && `Who they are: ${who.summary.trim()}`].filter(Boolean).join("\n");
  return {
    system: [{ label: PORTRAIT_RULES_LABEL, text: edited("portrait", PORTRAIT_RULES), cache: true }],
    messages: [{ role: "user", parts: [{ label: "The person", text: `${told || "Nothing is written about them yet."}\n\nDescribe the portrait.` }] }],
  };
}

/** The description out of an answer: one paragraph, without what a model likes to put round it. */
export function readWords(answer: string): string {
  let text = answer
    .replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, "")
    .replace(/^\s*```\w*|```\s*$/g, "")
    .replace(/^\s*(?:\*\*|#+ ?)?(?:description|picture|portrait)(?:\*\*)?:?(?:\*\*)?\s*\n/i, "")
    .replace(/\s+/g, " ")
    .trim();
  if (/^["“].*["”]$/.test(text)) text = text.slice(1, -1).trim();
  return text.slice(0, WORDS_MAX);
}
