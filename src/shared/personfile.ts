// A person as a file, to hand to somebody else.
//
// The file is a character card of the kind SillyTavern reads (version 2), so
// it opens there as well, with a part of its own for what only Cerberus has:
// every box of the person's page, how they are with strangers and friends,
// their tags that are always on, their phases, and what they hide. With a
// picture it is a PNG that carries the card; without one it is a JSON file.
//
// Left out on purpose: the player's own notes, and everything a story did to
// them (their numbers with other people, what was told, what was found).
//
// It runs in a browser as well as on the server.

import type { Manners } from "./between.ts";
import type { ConditionInput, CoverInput, LiarSkill, PhaseCard } from "./rules.ts";
import type { PersonInput } from "./types.ts";

/** Goes up only when an older Cerberus would read a newer file wrongly. */
export const PERSON_FORMAT = 1;

/** What goes with a person besides the boxes of their page. */
export interface PersonExtras {
  manners?: Manners;
  tags?: Omit<ConditionInput, "storyId">[];
  phases?: PhaseCard[];
  covers?: CoverInput[];
  skill?: LiarSkill;
}

/** The boxes of their page that go into the file: all but the player's own notes. */
const BOXES = ["name", "role", "summary", "look", "voice", "sampleLines", "want", "refuses", "notes"] as const;

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const count = (v: unknown): number => (Array.isArray(v) ? v.length : 0);

export function cardOfPerson(person: PersonInput, extras: PersonExtras): Rec {
  const boxes = Object.fromEntries(BOXES.map((key) => [key, person[key]]));
  const part = (label: string, text: string): string => (text.trim() ? `${label}${text.trim()}` : "");
  return {
    spec: "chara_card_v2",
    spec_version: "2.0",
    data: {
      name: person.name,
      description: [person.notes.trim(), part("Looks: ", person.look), part("Talks: ", person.voice), part("Wants: ", person.want), part("Will not: ", person.refuses)].filter(Boolean).join("\n\n"),
      personality: person.summary,
      scenario: "",
      first_mes: "",
      mes_example: person.sampleLines.trim() ? `<START>\n${person.sampleLines.trim().split(/\n+/).map((line) => `{{char}}: ${line}`).join("\n")}` : "",
      creator_notes: "",
      system_prompt: "",
      post_history_instructions: "",
      alternate_greetings: [],
      tags: (extras.tags ?? []).map((t) => t.name),
      creator: "",
      character_version: "",
      extensions: { cerberus: { format: PERSON_FORMAT, person: { ...boxes, colour: person.colour ?? "" }, ...extras } },
    },
  };
}

/** What a card holds of Cerberus's own, or null when it was made elsewhere. The server checks the rest before it keeps any of it. */
export function ownPartOf(extensions: unknown): { person: PersonInput; extras: PersonExtras; said: string[] } | null {
  const own = isRec(extensions) ? extensions.cerberus : undefined;
  if (!isRec(own) || !isRec(own.person)) return null;
  const from = own.person;
  const text = (key: string): string => (typeof from[key] === "string" ? (from[key] as string) : "");
  if (!text("name").trim()) return null;
  const person: PersonInput = {
    name: text("name").trim().slice(0, 80),
    role: from.role === "player" ? "player" : "cast",
    summary: text("summary"),
    look: text("look"),
    voice: text("voice"),
    sampleLines: text("sampleLines"),
    want: text("want"),
    refuses: text("refuses"),
    notes: text("notes"),
    privateNotes: "",
    ...(/^#[0-9a-f]{6}$/i.test(text("colour")) ? { colour: text("colour") } : {}),
  };
  const extras: PersonExtras = {};
  if (isRec(own.manners)) extras.manners = own.manners as unknown as Manners;
  if (count(own.tags)) extras.tags = own.tags as PersonExtras["tags"];
  if (count(own.phases)) extras.phases = own.phases as PhaseCard[];
  if (count(own.covers)) extras.covers = own.covers as CoverInput[];
  if (typeof own.skill === "string") extras.skill = own.skill as LiarSkill;
  const comes = [
    extras.manners && "how they are with strangers and friends",
    extras.tags && `${count(extras.tags)} ${count(extras.tags) === 1 ? "tag" : "tags"}`,
    extras.phases && "the phases they go through",
    extras.covers && "something they hide",
  ].filter(Boolean);
  const said = comes.length > 0 ? [`Coming in with them once you save: ${comes.join(", ")}.${extras.covers ? " What they hide is on the Secrets tab, if you would rather know than find out." : ""}`] : [];
  if (typeof own.format === "number" && own.format > PERSON_FORMAT) said.push("This file was made by a newer Cerberus, so some of it may not come in. Updating Cerberus first is safer.");
  return { person, extras, said };
}

/** Whether there is anything to bring in besides the boxes. */
export const hasExtras = (x: PersonExtras | undefined): x is PersonExtras => x !== undefined && Object.keys(x).some((k) => k !== "skill");

export function personFileName(name: string, picture: boolean): string {
  const plain = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").replace(/[. ]+$/, "").trim();
  return `${plain || "Someone"}.${picture ? "png" : "json"}`;
}

let table: Uint32Array | undefined;
function crc(bytes: Uint8Array): number {
  table ??= Uint32Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  let c = 0xffffffff;
  for (const b of bytes) c = table[(c ^ b) & 255]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A PNG with the card packed inside it, straight after its first part, where every reader of cards looks. */
export function pngWithCard(png: Uint8Array, card: unknown): Uint8Array {
  let raw = "";
  for (const b of new TextEncoder().encode(JSON.stringify(card))) raw += String.fromCharCode(b);
  const part = new TextEncoder().encode(`tEXtchara\u0000${btoa(raw)}`);
  const chunk = new Uint8Array(part.length + 8);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, part.length - 4);
  chunk.set(part, 4);
  view.setUint32(part.length + 4, crc(part));
  const at = 8 + 12 + new DataView(png.buffer, png.byteOffset).getUint32(8);
  const out = new Uint8Array(png.length + chunk.length);
  out.set(png.subarray(0, at));
  out.set(chunk, at);
  out.set(png.subarray(at), at + chunk.length);
  return out;
}
