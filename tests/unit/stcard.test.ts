import { readFileSync } from "node:fs";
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
    // As Cerberus itself writes a book out, and as the newest card format has one by itself.
    expect(personFromCard({ name: "A book", description: "What the quay knows.", entries: {} })).toBeNull();
    expect(personFromCard({ spec: "lorebook_v3", data: { name: "A book", description: "What the quay knows.", entries: [] } })).toBeNull();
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
    expect(cardInPng(pngWith({ chara: V2 }))).toMatchObject({ carries: true, parsed: { data: { name: "Hanne Lund" } } });
    const both = pngWith({ chara: { name: "Old", description: "x" }, ccv3: { spec: "chara_card_v3", data: { name: "Zoë Åström", description: "Naïve — “quoted”." } } });
    expect(cardInPng(both).parsed).toMatchObject({ data: { name: "Zoë Åström", description: "Naïve — “quoted”." } });
    expect(cardInPng(new Uint8Array(PICTURE))).toEqual({ carries: false, parsed: undefined });
    expect(cardInPng(new Uint8Array([1, 2, 3]))).toEqual({ carries: false, parsed: undefined });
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
    expect(readCardFile(new TextEncoder().encode('{"entries":{}}'))).toEqual({ ok: false, why: expect.stringContaining("is a lorebook") });
    expect(readCardFile(new TextEncoder().encode('{"hello":1}'))).toEqual({ ok: false, why: expect.stringContaining("not a character card") });
    expect(readCardFile(pngWith({ chara: "just a string" }))).toMatchObject({ ok: false });
    const cut = pngWith({ chara: V2 }).subarray(0, 60);
    expect(readCardFile(cut)).toMatchObject({ ok: false });
  });
});

describe("a card as SillyTavern 1.20 exports it", () => {
  const REAL = JSON.parse(readFileSync(new URL("../fixtures/sillytavern/Mira Holt.json", import.meta.url), "utf8")) as Record<string, unknown> & { data: Record<string, unknown> };
  const read = (more: Record<string, unknown> = {}) => personFromCard({ ...REAL, data: { ...REAL.data, ...more } })!;

  it("takes every example of their voice, also the one that starts on the mark's own line", () => {
    expect(read().person.sampleLines).toBe('"Eleven, and the lamp oil."\n"Sit down first."');
  });

  it("knows the third way a card writes its own character", () => {
    expect(read().person.notes).toBe("Mira Holt keeps the ledger at the Salt Inn. Mira Holt has never left the island. the player's character owes her money.");
  });

  it("names everything that was left out or put elsewhere", () => {
    const { said, person } = read();
    const all = said.join("\n");
    expect(all).toContain("character's note");
    expect(all).toContain('tied to a lorebook called "Salt Inn", which is not inside this file');
    expect(all).toContain("2 more first messages");
    expect(all).toContain("instructions of its own");
    expect(all).toContain("no use for it: 1 regex script, how readily they speak up in a group chat.");
    expect(person.privateNotes).toContain("The card's character's note:\nMira Holt never forgives a debt.");
    expect(person.privateNotes).toContain("Made by A. Maker, version 1.2.");
  });

  it("says nothing of what isn't there", () => {
    const { said } = read({ alternate_greetings: [], system_prompt: "", first_mes: "", scenario: "", extensions: { talkativeness: "0.5", fav: false, world: "", depth_prompt: { prompt: "", depth: 4, role: "system" } } });
    expect(said).toEqual([]);
  });

  it("names the newest cards' own things: a nickname, first messages for groups, more pictures", () => {
    const { said, person } = read({
      nickname: "Mirrie",
      group_only_greetings: ["Two of you, then."],
      assets: [
        { type: "icon", name: "main", uri: "ccdefault:", ext: "png" },
        { type: "emotion", name: "glad", uri: "embeded://glad.png", ext: "png" },
      ],
    });
    expect(person.privateNotes).toContain("also calls them: Mirrie");
    expect(said.join("\n")).toContain("1 first message for group chats only. It can be brought in");
    expect(said.join("\n")).toContain("1 more picture or sound");
  });

  it("keeps example talk that never says who is speaking, and says where it went", () => {
    const { said, person } = read({ mes_example: "<START>\n\"Sit down first.\"\n\"The ferry is late.\"" });
    expect(person.sampleLines).toBe("");
    expect(person.privateNotes).toContain('The card\'s example talk:\n"Sit down first."\n"The ferry is late."');
    expect(said.join("\n")).toContain("doesn't mark which lines are theirs");
  });

  it("does not put a third person's lines in their mouth", () => {
    expect(linesInVoice("{{char}}: Sit.\n{{random_user_1}}: No.\nAnd he left.\n<CHAR>: Then stand.", "Mira Holt")).toBe("Sit.\nThen stand.");
  });

  it("names the marks it leaves as written", () => {
    const { said } = read({ description: "She is {{random::glad::cross}} today, {{getvar::mood}}. {{char}} waits." });
    expect(said.join("\n")).toContain("only SillyTavern fills in: {{random}} {{getvar}}. They");
  });

  it("says so when a name or the notes had to be cut", () => {
    const { said, person } = read({ name: "M".repeat(90), creator_notes: "x".repeat(21000) });
    expect(person.name).toHaveLength(80);
    expect(person.privateNotes).toHaveLength(20000);
    expect(said.join("\n")).toContain("name was longer");
    expect(said.join("\n")).toContain("your own notes was longer than Cerberus keeps and has been cut at 20,000");
  });

  it("takes from the card's top what its newer part doesn't say", () => {
    const card = personFromCard({ name: "Mira Holt", description: "Keeps the ledger.", creatorcomment: "Slow.", spec: "chara_card_v2", data: { name: "Mira Holt", personality: "dry" } })!;
    expect(card.person.notes).toBe("Keeps the ledger.");
    expect(card.person.privateNotes).toContain("Slow.");
    // A card with a name and nothing else is still a card.
    expect(personFromCard({ spec: "chara_card_v2", data: { name: "Mira Holt" } })!.person.name).toBe("Mira Holt");
  });
});

describe("a file that can't be read as a card", () => {
  const why = (v: unknown): string => {
    const got = readCardFile(v instanceof Uint8Array ? v : new TextEncoder().encode(typeof v === "string" ? v : JSON.stringify(v)));
    return got.ok ? "it was read" : got.why;
  };

  it("reads the older card where the newer one in the same picture is damaged, and says so when neither can be", () => {
    const broken = (word: string, cards: Record<string, unknown>): Uint8Array => {
      const out = pngWith(cards);
      const at = Buffer.from(out).indexOf(`${word}\0`) + word.length + 1;
      return out.fill(65, at, at + 40);
    };
    expect(readCardFile(broken("ccv3", { chara: V2, ccv3: V2 }))).toMatchObject({ ok: true, picture: true });
    expect(why(broken("chara", { chara: V2 }))).toMatch(/card is damaged/);
  });

  it("reads a card packed with the web's two other letters, or in lines", () => {
    const text = JSON.stringify({ name: "Zoë", description: "Hmm? ~~ >>> ÿÿÿ" });
    const packed = Buffer.from(text, "utf8").toString("base64url").replace(/(.{20})/g, "$1\n");
    const body = Buffer.concat([Buffer.from("tEXtchara\0"), Buffer.from(packed)]);
    const head = Buffer.alloc(4);
    head.writeUInt32BE(body.length - 4);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc32(body));
    const end = PICTURE.length - 12;
    expect(cardInPng(new Uint8Array(Buffer.concat([PICTURE.subarray(0, end), head, body, sum, PICTURE.subarray(end)]))).parsed).toMatchObject({ name: "Zoë" });
  });

  it("says what other kinds of character file are, and the way round", () => {
    expect(why(new Uint8Array([0x50, 0x4b, 3, 4, 20, 0]))).toMatch(/\.charx or \.byaf.*as PNG or JSON/);
    expect(why(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16]))).toMatch(/JPEG/);
    expect(why(new Uint8Array([...Buffer.from("RIFF"), 1, 2, 3, 4, ...Buffer.from("WEBPVP8 ")]))).toMatch(/WebP/);
    expect(why("name: Mira Holt\ncontext: |\n  Keeps the ledger.\ngreeting: Late.\n")).toMatch(/YAML/);
  });

  it("says what a file is that belongs somewhere else", () => {
    expect(why({ entries: { 0: { key: ["a"], content: "b" } } })).toMatch(/Lorebooks page/);
    expect(why('{"chat_metadata":{},"user_name":"unused","character_name":"unused"}\n{"name":"Mira","is_user":false,"mes":"Hm."}')).toMatch(/Stories page/);
    expect(why({ prompts: [{ identifier: "main" }], prompt_order: [] })).toMatch(/in Settings/);
    expect(why({ personas: {}, persona_descriptions: {} })).toMatch(/personas/);
    expect(why("<!DOCTYPE html><html><body>Sign in</body></html>")).toMatch(/web page/);
    expect(why("")).toMatch(/empty/);
    expect(why('{"name": "Mira Holt", "descr')).toMatch(/damaged/);
  });
});
