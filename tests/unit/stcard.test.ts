import { crc32 } from "node:zlib";
import { describe, expect, it } from "vitest";
import { cardInPng, firstSentence, linesInVoice, personFromCard, plainCardText, readCardFile } from "../../src/shared/stcard.ts";

/** A real picture, as small as one can be made: 8 by 10 of one colour, as a PNG. */
const PICTURE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAKCAIAAAAGpYjXAAAAFElEQVR4nGOcVhHFgA0wYRUdRhIAZ8kBfLWLoYkAAAAASUVORK5CYII=", "base64");

/** That picture with a card packed into it the way SillyTavern does: a tEXt chunk before the end. */
function pngWith(chunks: Record<string, unknown>): Uint8Array {
  const made = Object.entries(chunks).map(([word, card]) => {
    const body = Buffer.concat([Buffer.from("tEXt"), Buffer.from(`${word}\0`, "latin1"), Buffer.from(Buffer.from(JSON.stringify(card), "utf8").toString("base64"), "latin1")]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(body.length - 4);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  });
  const end = PICTURE.length - 12;
  return new Uint8Array(Buffer.concat([PICTURE.subarray(0, end), ...made, PICTURE.subarray(end)]));
}

const V2 = {
  spec: "chara_card_v2",
  spec_version: "2.0",
  data: {
    name: "Hanne Lund",
    description: "{{char}} keeps the lighthouse at Skagen. She is fifty, weathered, and slow to trust. {{user}} is the first visitor in a month.",
    personality: "dry, watchful, kind under it",
    scenario: "{{user}} arrives at the lighthouse in a storm.",
    first_mes: "*The door opens a hand's width.* \"You're early, or lost.\"",
    mes_example: "<START>\n{{user}}: Is the light always on?\n{{char}}: \"Since before you were born.\"\nShe does not look up.\n<START>\n{{char}}: \"Tea is there. Help yourself.\"\n{{user}}: Thanks.",
    creator_notes: "Works best in slow scenes.",
    alternate_greetings: ["Another way in.", ""],
    tags: ["lighthouse", "slow burn"],
    system_prompt: "Write as {{char}} only.",
    character_book: { entries: [{ keys: ["light"], content: "The lamp is oil." }, { keys: ["sea"], content: "Cold." }] },
  },
};

describe("a SillyTavern character card as a person", () => {
  it("lays a card out: who they are, a line for lists, lines in their voice", () => {
    const read = personFromCard(V2)!;
    expect(read.person.name).toBe("Hanne Lund");
    expect(read.person.role).toBe("cast");
    expect(read.person.summary).toBe("dry, watchful, kind under it");
    expect(read.person.notes).toBe("Hanne Lund keeps the lighthouse at Skagen. She is fifty, weathered, and slow to trust. the player's character is the first visitor in a month.");
    expect(read.person.sampleLines).toBe('"Since before you were born." She does not look up.\n"Tea is there. Help yourself."');
    // Left for the person to fill in: a card has no such fields.
    expect([read.person.look, read.person.voice, read.person.want, read.person.refuses]).toEqual(["", "", "", ""]);
  });

  it("keeps what a person has no place for in notes no AI reads", () => {
    const { person } = personFromCard(V2)!;
    expect(person.privateNotes).toContain("Brought in from a SillyTavern character card.");
    expect(person.privateNotes).toContain("Works best in slow scenes.");
    expect(person.privateNotes).toContain("the player's character arrives at the lighthouse in a storm.");
    expect(person.privateNotes).toContain("You're early, or lost.");
    expect(person.privateNotes).toContain("Tags: lighthouse, slow burn");
    // None of it is told to the narrator.
    expect(person.notes).not.toContain("early, or lost");
    expect(person.notes).not.toContain("Write as");
  });

  it("says what it left behind", () => {
    const read = personFromCard(V2)!;
    expect(read.bookEntries).toBe(2);
    expect(read.greetings).toBe(1);
    const all = read.said.join("\n");
    expect(all).toContain("1 more first message");
    expect(all).toContain("lorebook of 2 entries");
    expect(all).toContain("instructions of its own");
  });

  it("reads the oldest cards, whose fields are at the top or under older names", () => {
    expect(personFromCard({ name: "Piet Oduya", description: "A ferryman.", personality: "", first_mes: "Hello.", mes_example: "", scenario: "" })!.person).toMatchObject({ name: "Piet Oduya", summary: "A ferryman.", notes: "A ferryman." });
    expect(personFromCard({ char_name: "Piet Oduya", char_persona: "A ferryman. He hums.", char_greeting: "Hello.", example_dialogue: "Piet Oduya: Mind the rope.\nYou: Sorry." })!.person).toMatchObject({
      name: "Piet Oduya",
      summary: "A ferryman.",
      sampleLines: "Mind the rope.",
    });
  });

  it("puts a long personality with the description and takes the first sentence for the line", () => {
    const long = "She is patient to a fault and answers every question with another, which people take for wisdom until they have known her a year, and for evasion after that, and both are right.";
    const { person } = personFromCard({ name: "Hanne Lund", description: "Keeps the light. Lives alone.", personality: long })!;
    expect(person.summary).toBe("Keeps the light.");
    expect(person.notes).toBe(`Keeps the light. Lives alone.\n\nTheir nature: ${long}`);
  });

  it("is not fooled by a lorebook or by nothing", () => {
    expect(personFromCard({ entries: { 0: { key: ["a"], content: "b" } } })).toBeNull();
    expect(personFromCard({ name: "A book", entries: {} })).toBeNull();
    expect(personFromCard(null)).toBeNull();
    expect(personFromCard("Hanne")).toBeNull();
  });

  it("cuts what is far too long and says so", () => {
    const read = personFromCard({ name: "Hanne Lund", description: "x".repeat(17000), first_mes: "" })!;
    expect(read.person.notes).toHaveLength(16000);
    expect(read.said.join(" ")).toContain("cut at 16,000 characters");
  });
});

describe("the small readers", () => {
  it("puts a card's marks into plain words", () => {
    expect(plainCardText("{{char}} nods at {{user}}. <BOT> waits for <USER>.{{// a note}}", "Hanne")).toBe("Hanne nods at the player's character. Hanne waits for the player's character.");
  });

  it("puts a name in as it is written, whatever signs it is made of", () => {
    // In a replacement, "$'" means "the rest of the text" and "$&" "what was found".
    expect(plainCardText("{{char}} nods. {{char}} waits.", "$'")).toBe("$' nods. $' waits.");
    expect(plainCardText("<BOT> pays in $$.", "Mr $& Cash")).toBe("Mr $& Cash pays in $$.");
    // A card made to grow: every mark would have copied in all that follows it.
    const marks = 4000;
    const card = personFromCard({ name: "$'", description: "{{char}} ".repeat(marks), first_mes: "Hello." })!;
    expect(card.person.name).toBe("$'");
    expect(card.person.notes.length).toBeLessThanOrEqual(marks * 3);
    expect(card.person.notes.startsWith("$' $' $'")).toBe(true);
  });

  it("takes only what the character says from example talk", () => {
    expect(linesInVoice("{{user}}: Hi\n{{char}}: Hello.\n{{user}}: Bye\nand more from them", "Hanne")).toBe("Hello.");
    expect(linesInVoice("", "Hanne")).toBe("");
    // A name with marks a pattern would trip on.
    expect(linesInVoice("Dr. (M) Voss: Sit.", "Dr. (M) Voss")).toBe("Sit.");
  });

  it("finds a first sentence, or cuts at a word", () => {
    expect(firstSentence("One thing. Another.", 200)).toBe("One thing.");
    expect(firstSentence("no full stop here", 200)).toBe("no full stop here");
    expect(firstSentence("a very long run of words with no stop anywhere in it at all", 30)).toBe("a very long run of words…");
  });
});

describe("a card's file", () => {
  it("finds the card inside a picture, the newest version first, with letters outside English whole", () => {
    expect(JSON.parse(cardInPng(pngWith({ chara: V2 }))!).data.name).toBe("Hanne Lund");
    const both = pngWith({ chara: { name: "Old", description: "x" }, ccv3: { spec: "chara_card_v3", data: { name: "Zoë Åström", description: "Naïve — “quoted”." } } });
    expect(JSON.parse(cardInPng(both)!).data).toEqual({ name: "Zoë Åström", description: "Naïve — “quoted”." });
    expect(cardInPng(new Uint8Array(PICTURE))).toBeNull();
    expect(cardInPng(new Uint8Array([1, 2, 3]))).toBeNull();
  });

  it("reads a picture or a JSON file and says which it was", () => {
    const fromPicture = readCardFile(pngWith({ chara: V2 }));
    expect(fromPicture).toMatchObject({ ok: true, picture: true });
    const fromJson = readCardFile(new TextEncoder().encode(`\uFEFF${JSON.stringify(V2)}`));
    expect(fromJson).toMatchObject({ ok: true, picture: false });
    if (fromJson.ok) expect(fromJson.card.person.name).toBe("Hanne Lund");
  });

  it("says in plain words why a file is not a card, and never throws", () => {
    expect(readCardFile(new Uint8Array(PICTURE))).toEqual({ ok: false, why: expect.stringContaining("carries no character card") });
    expect(readCardFile(new TextEncoder().encode("not json"))).toEqual({ ok: false, why: expect.stringContaining("could not be read") });
    expect(readCardFile(new TextEncoder().encode('{"entries":{}}'))).toEqual({ ok: false, why: expect.stringContaining("not a character card") });
    expect(readCardFile(pngWith({ chara: "just a string" }))).toMatchObject({ ok: false });
    const cut = pngWith({ chara: V2 }).subarray(0, 60);
    expect(readCardFile(cut)).toMatchObject({ ok: false });
  });
});
