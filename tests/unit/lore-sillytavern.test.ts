// Books written for SillyTavern: in, and back out, with nothing lost.
// Every book and card here is made up for the test.

import { readFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  blankPortable,
  blankSt,
  fileNameFor,
  fromSt,
  readLoreFile,
  toSt,
  writeLoreFile,
} from "../../src/server/lore/sillytavern.ts";
import type { BookToWrite } from "../../src/server/lore/sillytavern.ts";

const bytes = (v: unknown): Uint8Array => new TextEncoder().encode(typeof v === "string" ? v : JSON.stringify(v));

/** A lorebook file with every setting SillyTavern writes set to something that is not its default. */
function fullEntry(uid: number): Record<string, unknown> {
  return {
    uid,
    key: ["lantern", "/lamp(s)?/i"],
    keysecondary: ["harbour", "quay"],
    comment: "The harbour lanterns",
    content: "The harbour lanterns burn whale oil. {{user}} can smell it.",
    constant: false,
    vectorized: true,
    selective: true,
    selectiveLogic: 3,
    addMemo: true,
    order: 250,
    position: 4,
    disable: false,
    ignoreBudget: true,
    excludeRecursion: true,
    preventRecursion: true,
    matchPersonaDescription: true,
    matchCharacterDescription: true,
    matchCharacterPersonality: false,
    matchCharacterDepthPrompt: true,
    matchScenario: true,
    matchCreatorNotes: true,
    delayUntilRecursion: 2,
    probability: 40,
    useProbability: true,
    depth: 6,
    outletName: "",
    group: "lights, harbour",
    groupOverride: true,
    groupWeight: 250,
    scanDepth: 7,
    caseSensitive: true,
    matchWholeWords: false,
    useGroupScoring: true,
    automationId: "qr-lanterns",
    role: 2,
    sticky: 3,
    cooldown: 2,
    delay: 10,
    triggers: ["normal", "continue", "swipe"],
    displayIndex: 4,
    characterFilter: { isExclude: true, names: ["Orrin Vale"], tags: ["sailor"] },
    somethingNew: { that: "Cerberus has never heard of" },
  };
}

describe("reading a SillyTavern entry", () => {
  it("takes every setting across", () => {
    const { fields, kept, flags } = fromSt(fullEntry(3));
    expect(fields).toMatchObject({
      title: "The harbour lanterns",
      content: "The harbour lanterns burn whale oil. {{user}} can smell it.",
      enabled: true,
      always: false,
      keys: ["lantern", "/lamp(s)?/i"],
      alsoKeys: ["harbour", "quay"],
      alsoRule: "all",
      byMeaning: true,
      place: "reply",
      order: 250,
      chance: 40,
      who: "never",
      whoNames: ["Orrin Vale"],
      groups: ["lights", "harbour"],
      groupWeight: 250,
      groupFirst: true,
      groupScoring: true,
      sticky: 3,
      cooldown: 2,
      delay: 10,
      notByOthers: true,
      bringsNoOthers: true,
      onlyByOthers: 2,
      scanDepth: 7,
      caseSensitive: true,
      wholeWords: false,
      ignoreBudget: true,
      lookAtPlayer: true,
      lookAtCast: true,
      lookAtWorld: true,
      kinds: ["send", "continue", "again"],
      known: "all",
    });
    expect([...flags].sort()).toEqual(["automation", "creator", "depth", "role", "tags"]);
    expect(kept.join(" ")).toContain("6 deep inside the chat");
    expect(kept.join(" ")).toContain("qr-lanterns");
    expect(kept.join(" ")).toContain("sailor");
  });

  it("reads the four ways a second list narrows", () => {
    expect([0, 1, 2, 3].map((n) => fromSt({ ...blankSt(0), selectiveLogic: n }).fields.alsoRule)).toEqual(["any", "notAll", "none", "all"]);
  });

  it("chooses where an entry is told from where it sat", () => {
    const at = (more: Record<string, unknown>) => fromSt({ ...blankSt(0), ...more }).fields.place;
    expect(at({ constant: true, position: 0 })).toBe("world");
    expect(at({ constant: true, position: 1 })).toBe("world");
    expect(at({ constant: false, position: 0 })).toBe("reply");
    expect(at({ constant: true, position: 2 })).toBe("reply");
    expect(at({ position: 4, depth: 4 })).toBe("reply");
    expect(at({ position: 4, depth: 1 })).toBe("last");
    expect(at({ position: 4, depth: 0, constant: true })).toBe("last");
    expect(at({ position: 7, outletName: "side" })).toBe("reply");
  });

  it("reads chance as certain when the file has it switched off", () => {
    expect(fromSt({ ...blankSt(0), probability: 30, useProbability: false }).fields.chance).toBe(100);
    expect(fromSt({ ...blankSt(0), probability: 30, useProbability: true }).fields.chance).toBe(30);
  });

  it("reads the older ways of writing things", () => {
    const old = fromSt({ uid: 1, key: "moon, tide", keysecondary: [], content: "x", delayUntilRecursion: true, sticky: null });
    expect(old.fields.keys).toEqual(["moon", "tide"]);
    expect(old.fields.onlyByOthers).toBe(1);
    expect(old.fields.sticky).toBe(0);
    expect(old.fields.chance).toBe(100);
  });

  it("does not use a second list the file has switched off, and says so", () => {
    const r = fromSt({ ...blankSt(0), key: ["moon"], keysecondary: ["tide"], selective: false });
    expect(r.fields.alsoKeys).toEqual([]);
    expect(r.flags.has("secondOff")).toBe(true);
  });

  it("switches off an entry that is only for requests Cerberus never makes, and says so", () => {
    const r = fromSt({ ...blankSt(0), key: ["moon"], triggers: ["impersonate", "quiet"] });
    expect(r.fields.enabled).toBe(false);
    expect(r.fields.kinds).toEqual([]);
    expect(r.flags.has("kinds")).toBe(true);
    const mixed = fromSt({ ...blankSt(0), key: ["moon"], triggers: ["impersonate", "regenerate"] });
    expect(mixed.fields.enabled).toBe(true);
    expect(mixed.fields.kinds).toEqual(["again"]);
  });

  it("names the marks it will send as written", () => {
    const r = fromSt({ ...blankSt(0), content: "@@depth 2\nIt is {{time}} for {{user}}." });
    expect(r.flags.has("macros")).toBe(true);
    expect(r.flags.has("decorators")).toBe(true);
    expect(r.kept.join(" ")).toContain("{{time}}");
  });
});

describe("who an entry is for", () => {
  const who = (characterFilter: unknown) => {
    const { fields, flags, kept } = fromSt({ ...blankSt(0), content: "x", characterFilter });
    return { who: fields.who, names: fields.whoNames, flags: [...flags], kept: kept.slice(0, -1).join(" ") };
  };
  const item = (type: string, name: string, state: string) => ({ type, name, state });

  it("reads the list SillyTavern writes today", () => {
    expect(who([item("character", "Mira Holt", "oneOf"), item("character", "Tomas Reed", "oneOf")])).toEqual({ who: "only", names: ["Mira Holt", "Tomas Reed"], flags: [], kept: "" });
    expect(who([item("character", "Mira Holt", "required"), item("character", "Tomas Reed", "oneOf")])).toMatchObject({ who: "only", names: ["Mira Holt"] });
    expect(who([item("character", "Mira Holt", "excluded")])).toMatchObject({ who: "never", names: ["Mira Holt"] });
    expect(who([])).toMatchObject({ who: "any", names: [] });
    expect(who([null, 4, { type: "character" }, { name: "Mira Holt" }])).toMatchObject({ who: "any", names: [] });
  });

  it("reads the list as it was for a while, with a yes or no in place of a state", () => {
    expect(who([{ type: "character", name: "Mira Holt", exclude: true }])).toMatchObject({ who: "never", names: ["Mira Holt"] });
    expect(who([{ type: "character", name: "Mira Holt", exclude: false }])).toMatchObject({ who: "only", names: ["Mira Holt"] });
  });

  it("says what of it is kept and not used: tags, personas, and a filter that goes both ways", () => {
    const read = who([item("character", "Mira Holt", "oneOf"), item("character", "Tomas Reed", "excluded"), item("tag", "winter", "excluded"), item("persona", "wren.png", "oneOf")]);
    expect(read).toMatchObject({ who: "only", names: ["Mira Holt"] });
    expect(read.flags.sort()).toEqual(["bothWays", "personas", "tags"]);
    expect(read.kept).toContain("barred from these characters in SillyTavern: Tomas Reed");
    expect(read.kept).toContain("by tag in SillyTavern: winter (all but these)");
    expect(read.kept).toContain("your own personas in SillyTavern: wren.png.");
  });

  it("goes back out as the list it was, with only the characters said again when they were changed", () => {
    const base = { ...blankSt(3), content: "x", characterFilter: [item("character", "Mira Holt", "oneOf"), item("tag", "winter", "required")] };
    const { fields } = fromSt(base);
    expect(toSt(fields, base, 3)).toEqual(base);
    expect(toSt({ ...fields, who: "never", whoNames: ["Tomas Reed"] }, base, 3).characterFilter).toEqual([item("tag", "winter", "required"), item("character", "Tomas Reed", "excluded")]);
    const anyone = toSt({ ...fields, who: "any", whoNames: [] }, base, 3);
    expect(anyone.characterFilter).toEqual([item("tag", "winter", "required")]);
    expect(fromSt(anyone).fields.who).toBe("any");
  });
});

describe("writing an entry back", () => {
  it("gives back exactly the record it came in with when nothing was changed", () => {
    for (const st of [fullEntry(3), blankSt(9), { uid: 4, key: "moon, tide", content: "x", delayUntilRecursion: true, odd: [1, 2] }]) {
      expect(toSt(fromSt(st).fields, st, st.uid as number)).toEqual(st);
    }
  });

  it("changes only what was changed", () => {
    const st = fullEntry(3);
    const fields = { ...fromSt(st).fields, content: "New words.", chance: 80 };
    const out = toSt(fields, st, 3);
    expect(out).toEqual({ ...st, content: "New words.", probability: 80 });
  });

  it("writes every setting of an entry made here so that it reads back the same", () => {
    const fields = {
      ...blankPortable(),
      title: "The tide gate",
      content: "The tide gate shuts at dusk.",
      always: true,
      keys: ["gate", "/tide(s)?/"],
      alsoKeys: ["dusk"],
      alsoRule: "none" as const,
      byMeaning: true,
      place: "last" as const,
      order: 7,
      chance: 55,
      known: "some" as const,
      knowerNames: ["Orrin Vale"],
      who: "only" as const,
      whoNames: ["Orrin Vale", "Tamsin Reed"],
      groups: ["gates"],
      groupWeight: 3,
      groupFirst: true,
      groupScoring: false,
      sticky: 2,
      cooldown: 4,
      delay: 6,
      notByOthers: true,
      bringsNoOthers: true,
      onlyByOthers: 3,
      scanDepth: 0,
      caseSensitive: false,
      wholeWords: true,
      ignoreBudget: true,
      lookAtPlayer: true,
      lookAtCast: true,
      lookAtWorld: true,
      kinds: ["continue" as const, "again" as const],
    };
    const st = toSt(fields, null, 12);
    expect(st).toMatchObject({
      uid: 12,
      comment: "The tide gate",
      constant: true,
      key: ["gate", "/tide(s)?/"],
      keysecondary: ["dusk"],
      selective: true,
      selectiveLogic: 2,
      vectorized: true,
      position: 4,
      depth: 0,
      order: 7,
      probability: 55,
      group: "gates",
      groupOverride: true,
      delayUntilRecursion: 3,
      triggers: ["continue", "regenerate", "swipe"],
      characterFilter: { isExclude: false, names: ["Orrin Vale", "Tamsin Reed"], tags: [] },
      extensions: { cerberus: { known: "some", knowers: ["Orrin Vale"] } },
    });
    expect(fromSt(st).fields).toEqual(fields);
  });

  it("keeps what only Cerberus knows where SillyTavern leaves it alone", () => {
    const st = toSt({ ...blankPortable(), content: "A secret.", keys: ["secret"], known: "none", place: "world" }, null, 0);
    expect(st.extensions).toEqual({ cerberus: { known: "none", place: "world" } });
    const back = fromSt(st).fields;
    expect(back.known).toBe("none");
    expect(back.place).toBe("world");
    // ... and takes it out again when it no longer holds.
    const plain = toSt({ ...back, known: "all", place: "reply" }, st, 0);
    expect(plain.extensions).toEqual({});
  });

  it("switching on an entry that was only for other requests makes it for every kind", () => {
    const st = { ...blankSt(0), key: ["moon"], triggers: ["quiet"] };
    const fields = { ...fromSt(st).fields, enabled: true };
    const out = toSt(fields, st, 0);
    expect(out.triggers).toEqual([]);
    expect(fromSt(out).fields.enabled).toBe(true);
  });

  it("moving an entry to another place reads back as that place", () => {
    const deep = { ...blankSt(0), position: 4, depth: 0 };
    expect(fromSt(deep).fields.place).toBe("last");
    const moved = toSt({ ...fromSt(deep).fields, place: "reply" }, deep, 0);
    expect(fromSt(moved).fields.place).toBe("reply");
    const sat = { ...blankSt(0), position: 2, constant: true };
    const toWorld = toSt({ ...fromSt(sat).fields, place: "world" }, sat, 0);
    expect(fromSt(toWorld).fields.place).toBe("world");
    expect(toWorld.position).toBe(0);
  });
});

describe("reading a lorebook file", () => {
  const file = {
    entries: {
      "0": { ...blankSt(0), key: ["well"], comment: "The well", content: "The well is dry.", displayIndex: 1 },
      "5": fullEntry(5),
      "2": { ...blankSt(2), key: ["mill"], content: "The mill burned.", displayIndex: 0, position: 7, outletName: "side" },
    },
    originalData: { name: "kept as it is" },
    somethingAtTheTop: true,
  };

  it("reads the entries in the order the book's own list showed them", () => {
    const book = readLoreFile(bytes(file), "Harbour Town.json");
    expect(book.name).toBe("Harbour Town");
    expect(book.origin).toBe("sillytavern");
    expect(book.entries.map((e) => e.uid)).toEqual([2, 0, 5]);
    expect(book.original).toEqual({ originalData: { name: "kept as it is" }, somethingAtTheTop: true });
  });

  it("says what Cerberus does differently, with how many entries each touches", () => {
    const book = readLoreFile(bytes(file), "Harbour Town.json");
    const texts = book.notes.map((n) => n.text).join("\n");
    expect(texts).toContain("1 entry sat at a depth inside the chat");
    expect(texts).toContain("so it is told with the things for this reply, in its order");
    expect(texts).toContain("1 entry was sent to a named outlet");
    expect(texts).toContain("1 entry carries an automation ID");
    expect(texts).toContain("1 entry is kept to characters by tag");
    expect(book.notes.every((n) => n.count === 1)).toBe(true);
  });

  it("goes back out exactly as it came in", () => {
    const book = readLoreFile(bytes(file), "Harbour Town.json");
    const out = writeLoreFile({
      name: book.name,
      about: book.about,
      origin: book.origin,
      original: book.original,
      entries: book.entries.map((e) => ({ uid: e.uid, fields: e.fields, original: e.original })),
    });
    expect(out).toEqual(file);
  });

  it("reads entries written as a list, and gives a number to an entry that has none", () => {
    const book = readLoreFile(bytes({ entries: [{ key: ["a"], content: "A" }, { uid: 0, key: ["b"], content: "B" }, { uid: 0, key: ["c"], content: "C" }] }), "x.json");
    expect(book.entries.length).toBe(3);
    expect(new Set(book.entries.map((e) => e.uid)).size).toBe(3);
  });

  it("refuses a file that is something else, in plain words", () => {
    expect(() => readLoreFile(bytes("not json"), "x.json")).toThrow(/could not be read/);
    expect(() => readLoreFile(bytes({ hello: 1 }), "x.json")).toThrow(/no entries/);
    expect(() => readLoreFile(bytes([1, 2]), "x.json")).toThrow(/not a lorebook/);
  });

  it("reads a book as SillyTavern 1.20 writes it", () => {
    const real = JSON.parse(readFileSync(new URL("../fixtures/sillytavern/Salt Inn.json", import.meta.url), "utf8")) as { entries: Record<string, Record<string, unknown>> };
    const book = readLoreFile(bytes(real), "Salt Inn.json");
    expect(book.entries.map((e) => [e.fields.title, e.fields.who, e.fields.whoNames])).toEqual([
      ["The ledger", "only", ["Mira Holt"]],
      ["ferry", "never", ["Mira Holt"]],
    ]);
    const out = writeLoreFile({ name: book.name, about: "", origin: book.origin, original: book.original, entries: book.entries.map((e) => ({ uid: e.uid, fields: e.fields, original: e.original })) });
    // Its place in the list is the one thing added: the file leaves it out while nobody has moved an entry.
    expect(out.entries).toEqual({ 0: { ...real.entries["0"], displayIndex: 0 }, 1: { ...real.entries["1"], displayIndex: 1 } });
  });

  it("names a lorebook of another app, instead of bringing in entries without a word in them", () => {
    const novel = { lorebookVersion: 5, entries: [{ text: "The well is dry.", keys: ["well"], displayName: "The well" }] };
    expect(() => readLoreFile(bytes(novel), "a.lorebook")).toThrow(/from NovelAI.*bring it into SillyTavern/);
    expect(() => readLoreFile(bytes({ kind: "memory", entries: [{ name: "The well", entry: "Dry.", keywords: ["well"] }] }), "a.json")).toThrow(/from Agnai/);
    expect(() => readLoreFile(bytes({ type: "risu", ver: 1, data: [{ key: "well", content: "Dry." }] }), "a.json")).toThrow(/from RisuAI/);
    expect(() => readLoreFile(cardPicture({ naidata: novel }), "a.png")).toThrow(/from NovelAI/);
    // One nobody has heard of.
    expect(() => readLoreFile(bytes({ entries: [{ words: "The well is dry." }] }), "a.json")).toThrow(/not one of them is written the way SillyTavern/);
  });

  it("says what a file is that belongs somewhere else, or is damaged", () => {
    expect(() => readLoreFile(bytes({ prompts: [], prompt_order: [] }), "a.json")).toThrow(/is a preset.*in Settings/);
    expect(() => readLoreFile(bytes('{"chat_metadata":{},"user_name":"unused"}\n{"name":"Mira","is_user":false,"mes":"Hm."}'), "a.jsonl")).toThrow(/is a chat.*Stories page/);
    expect(() => readLoreFile(bytes('{"entries": {"0": {"key": ["we'), "a.json")).toThrow(/damaged/);
    expect(() => readLoreFile(bytes({ entries: "gone" }), "a.json")).toThrow(/damaged/);
    expect(() => readLoreFile(bytes(""), "a.json")).toThrow(/empty/);
    expect(() => readLoreFile(new Uint8Array([0x50, 0x4b, 3, 4, 0, 0]), "a.charx")).toThrow(/zipped/);
  });

  it("counts entries that are damaged, and leaves only those out", () => {
    const book = readLoreFile(bytes({ entries: { 0: { ...blankSt(0), key: ["well"], content: "Dry." }, 1: null, 2: "?" } }), "a.json");
    expect(book.entries.length).toBe(1);
    expect(book.notes).toContainEqual({ text: "2 entries in the file were damaged, with nothing in them to read, and were left out.", count: 2 });
    // A book with nothing in it yet is still a book.
    expect(readLoreFile(bytes({ entries: {} }), "a.json").entries).toEqual([]);
  });

  it("makes a file name any computer will take", () => {
    expect(fileNameFor("Harbour: Town / 2")).toBe("Harbour Town 2.json");
    expect(fileNameFor("???")).toBe("lorebook.json");
  });
});

// ---- character cards -------------------------------------------------------------------

const card = {
  spec: "chara_card_v2",
  spec_version: "2.0",
  data: {
    name: "Tamsin Reed",
    description: "A lamplighter.",
    first_mes: "Evening.",
    character_book: {
      name: "",
      description: "What Tamsin knows of the quay.",
      scan_depth: 4,
      token_budget: 900,
      recursive_scanning: false,
      extensions: { world: "quay" },
      entries: [
        {
          id: 7,
          keys: ["oil", "whale oil"],
          secondary_keys: ["price"],
          comment: "The price of oil",
          content: "Whale oil costs {{char}} a week's pay.",
          constant: false,
          selective: true,
          insertion_order: 30,
          enabled: true,
          position: "before_char",
          priority: 5,
          extensions: {
            position: 4,
            depth: 2,
            role: 0,
            probability: 75,
            useProbability: true,
            selectiveLogic: 0,
            exclude_recursion: true,
            group: "prices",
            group_weight: 40,
            sticky: 2,
            match_whole_words: true,
            display_index: 1,
            regex_scripts: ["kept"],
          },
        },
        { id: 8, keys: ["ladder"], content: "Her ladder is marked with her name.", enabled: false, insertion_order: 10, extensions: { display_index: 0 } },
      ],
    },
  },
};

function crc32(buf: Uint8Array): number {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(new TextEncoder().encode(type), 4);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** A one-pixel PNG with a card tucked into it the way SillyTavern does. */
function cardPicture(cards: Record<string, unknown>): Uint8Array {
  const header = new Uint8Array(13);
  new DataView(header.buffer).setUint32(0, 1);
  new DataView(header.buffer).setUint32(4, 1);
  header.set([8, 2, 0, 0, 0], 8);
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(new Uint8Array([0, 0, 0, 0]))),
    ...Object.entries(cards).map(([word, value]) => chunk("tEXt", new TextEncoder().encode(`${word}\0${Buffer.from(JSON.stringify(value), "utf8").toString("base64")}`))),
    chunk("IEND", new Uint8Array(0)),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

describe("reading a character card", () => {
  it("brings in the book inside a card file", () => {
    const book = readLoreFile(bytes(card), "tamsin.json");
    expect(book.origin).toBe("card");
    expect(book.cardName).toBe("Tamsin Reed");
    expect(book.name).toBe("Tamsin Reed");
    expect(book.about).toBe("What Tamsin knows of the quay.");
    expect(book.entries.map((e) => e.uid)).toEqual([8, 7]);
    const oil = book.entries[1]!;
    expect(oil.fields).toMatchObject({
      title: "The price of oil",
      keys: ["oil", "whale oil"],
      alsoKeys: ["price"],
      order: 30,
      chance: 75,
      place: "reply",
      notByOthers: true,
      groups: ["prices"],
      groupWeight: 40,
      sticky: 2,
      wholeWords: true,
    });
    expect(book.entries[0]!.fields.enabled).toBe(false);
    // What a lorebook file has no place for is kept beside the rest.
    expect(oil.original.extensions).toEqual({ regex_scripts: ["kept"], card: { priority: 5 } });
    expect(book.original).toMatchObject({ scan_depth: 4, token_budget: 900, recursive_scanning: false, extensions: { world: "quay" } });
    const texts = book.notes.map((n) => n.text).join("\n");
    expect(texts).toContain("looking 4 messages back, room for 900 tokens, no entries bringing in entries");
    expect(texts).toContain("came out of a character card");
  });

  it("brings in the book inside a card's picture, the newer card first", () => {
    const older = structuredClone(card);
    older.data.character_book.entries.pop();
    const picture = cardPicture({ chara: older, ccv3: { ...card, spec: "chara_card_v3" } });
    const book = readLoreFile(picture, "tamsin.png");
    expect(book.entries.length).toBe(2);
    expect(readLoreFile(cardPicture({ chara: older }), "tamsin.png").entries.length).toBe(1);
  });

  it("says so when a card or a picture carries no book", () => {
    expect(() => readLoreFile(bytes({ spec: "chara_card_v2", data: { name: "Orrin Vale", first_mes: "Well?" } }), "o.json")).toThrow(
      /Orrin Vale carries no lorebook/,
    );
    // An empty place for a book is no book. One whose entries are something else is damaged.
    expect(() => readLoreFile(bytes({ spec: "chara_card_v2", data: { name: "Orrin Vale", first_mes: "Well?", character_book: {} } }), "o.json")).toThrow(
      /Orrin Vale carries no lorebook/,
    );
    expect(() => readLoreFile(bytes({ spec: "chara_card_v2", data: { name: "Orrin Vale", first_mes: "Well?", character_book: { entries: "none" } } }), "o.json")).toThrow(
      /lorebook is damaged/,
    );
    expect(() => readLoreFile(cardPicture({}), "plain.png")).toThrow(/carries no character card/);
  });

  it("reads the older card where the newer one in the same picture is damaged, and says so when neither can be read", () => {
    const whole = cardPicture({ chara: card, ccv3: card });
    const at = Buffer.from(whole).indexOf("ccv3") + 5;
    const broken = Uint8Array.from(whole);
    broken.fill(65, at, at + 40);
    expect(readLoreFile(broken, "tamsin.png").entries.length).toBe(2);
    const alone = cardPicture({ chara: card });
    alone.fill(65, Buffer.from(alone).indexOf("chara") + 6, Buffer.from(alone).indexOf("chara") + 46);
    expect(() => readLoreFile(alone, "tamsin.png")).toThrow(/card is damaged/);
  });

  it("names the lorebook a card is only tied to", () => {
    const tied = { spec: "chara_card_v3", data: { name: "Mira Holt", first_mes: "", extensions: { world: "Salt Inn" } } };
    expect(() => readLoreFile(bytes(tied), "m.json")).toThrow(/Mira Holt carries no lorebook.*"Salt Inn"/);
  });

  it("reads a book saved in the newest card format, by itself", () => {
    const book = readLoreFile(bytes({ spec: "lorebook_v3", data: { ...card.data.character_book, name: "The quay" } }), "quay.json");
    expect([book.name, book.origin, book.entries.length]).toEqual(["The quay", "card", 2]);
  });

  it("goes back out as a lorebook file that reads back the same", () => {
    const book = readLoreFile(bytes(card), "tamsin.json");
    const toWrite: BookToWrite = {
      name: book.name,
      about: book.about,
      origin: book.origin,
      original: book.original,
      entries: book.entries.map((e) => ({ uid: e.uid, fields: e.fields, original: e.original })),
    };
    const out = writeLoreFile(toWrite);
    const again = readLoreFile(bytes(out), "Tamsin Reed.json");
    expect(again.origin).toBe("sillytavern");
    expect(again.entries.map((e) => e.fields)).toEqual(book.entries.map((e) => e.fields));
    expect(again.entries.map((e) => e.original)).toEqual(book.entries.map((e) => e.original));
    expect(out.extensions).toEqual({ cerberus: { card: book.original } });
  });

  it("reads a card's book saved by itself", () => {
    const book = readLoreFile(bytes(card.data.character_book), "quay.json");
    expect(book.origin).toBe("card");
    expect(book.name).toBe("quay");
    expect(book.entries.length).toBe(2);
  });
});
