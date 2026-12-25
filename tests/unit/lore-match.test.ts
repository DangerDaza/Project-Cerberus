// Which lorebook entries are told: the matching by itself, with loaded dice.
// Every book here is made up for the test.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { LoreFields, LoreSettings } from "../../src/shared/lore.ts";
import { DEFAULT_LORE_SETTINGS, aboutTokens, blankFields, cleanSettings, keysFromText } from "../../src/shared/lore.ts";
import type { Candidate, MatchInput } from "../../src/server/lore/match.ts";
import { MOST_MATCH_MS, PATTERN_MS, canStayWithWorld, forgetSlowKeys, isSlowKey, keyIn, matchLore, messagesNeeded, timingOf } from "../../src/server/lore/match.ts";
import { fillMacros, readDecorators, saysChar, unknownDecorators, unknownMacros, varies } from "../../src/server/lore/macros.ts";

let nextId = 1;

function entry(text: string, keys: string, more: Partial<LoreFields> & { lastAt?: number | null; force?: "on" | "off" | null } = {}): Candidate {
  const { lastAt = null, force = null, ...rest } = more;
  const fields: LoreFields = { ...blankFields(), content: text, keys: keysFromText(keys), ...rest };
  const id = nextId++;
  return {
    id,
    bookId: 1,
    rank: id,
    fields,
    keys: fields.keys,
    alsoKeys: fields.alsoKeys,
    text,
    tokens: aboutTokens(text),
    force,
    stable: canStayWithWorld(fields, { personOnly: false, varies: false, force }),
    lastAt,
  };
}

function run(entries: Candidate[], said: string | string[], more: Partial<MatchInput> & { set?: Partial<LoreSettings> } = {}) {
  const { set, ...rest } = more;
  const messages = Array.isArray(said) ? said : [said];
  return matchLore({
    entries,
    settings: { ...DEFAULT_LORE_SETTINGS, ...set },
    messages,
    scene: "",
    player: "",
    cast: "",
    world: "",
    count: 10,
    kind: "send",
    present: [],
    meaning: new Set(),
    random: () => 0.5,
    ...rest,
  });
}

const ids = (r: ReturnType<typeof run>): number[] => r.told.map((t) => t.id);

describe("a keyword", () => {
  it("brings its entry in when it is said, and not otherwise", () => {
    const well = entry("The well in Harrow Lane is dry.", "well");
    const mill = entry("The mill burned down.", "mill");
    const r = run([well, mill], "Sera: I walk to the well.");
    expect(ids(r)).toEqual([well.id]);
    expect(r.told[0]?.how).toBe("key");
    expect(r.told[0]?.key).toBe("well");
  });

  it("is a whole word when it is one word", () => {
    const well = entry("The well is dry.", "well");
    expect(ids(run([well], "Sera: Farewell, then."))).toEqual([]);
    expect(ids(run([well], "Sera: The well, then."))).toEqual([well.id]);
    expect(ids(run([well], "Sera: Farewell, then.", { set: { wholeWords: false } }))).toEqual([well.id]);
  });

  it("knows a word with an accent is one word", () => {
    const e = entry("About the café.", "caf");
    expect(ids(run([e], "Sera: To the café."))).toEqual([]);
  });

  it("of several words is found as written", () => {
    const e = entry("The old king is dead.", "old king");
    expect(ids(run([e], "Sera: Tell me of the old kings."))).toEqual([e.id]);
  });

  it("does not mind capitals unless it is told to", () => {
    const e = entry("Rook is a thief.", "Rook");
    expect(ids(run([e], "Sera: a rook flew by"))).toEqual([e.id]);
    const strict = entry("Rook is a thief.", "Rook", { caseSensitive: true });
    expect(ids(run([strict], "Sera: a rook flew by"))).toEqual([]);
    expect(ids(run([strict], "Sera: Rook flew by"))).toEqual([strict.id]);
  });

  it("can be a pattern, commas and all", () => {
    const e = entry("Wyrms sleep under the hill.", "/wyr(m|ms){1,2}/i, serpent");
    expect(e.fields.keys).toEqual(["/wyr(m|ms){1,2}/i", "serpent"]);
    expect(ids(run([e], "Sera: Two WYRMS circle."))).toEqual([e.id]);
  });

  it("that is a broken pattern is read as plain words and harms nothing", () => {
    expect(keyIn("/(unclosed/i", { raw: "x /(unclosed/i y", low: "x /(unclosed/i y" }, false, false)).toBe(true);
    expect(keyIn("/(unclosed/i", { raw: "nothing", low: "nothing" }, false, true)).toBe(false);
  });

  it("is looked for only as far back as the world, or the entry, says", () => {
    const e = entry("The bell is cracked.", "bell");
    const said = ["Sera: Onward.", "Narrator: Quiet.", "Sera: I hear a bell."];
    expect(ids(run([e], said))).toEqual([]);
    expect(ids(run([e], said, { set: { scanDepth: 3 } }))).toEqual([e.id]);
    const deep = entry("The bell is cracked.", "bell", { scanDepth: 3 });
    expect(ids(run([deep], said))).toEqual([deep.id]);
    expect(ids(run([e], said.slice(2), { set: { scanDepth: 0 } }))).toEqual([]);
  });

  it("is found in the speaker's name too", () => {
    const e = entry("Sera limps.", "Sera");
    expect(ids(run([e], "Sera: Onward."))).toEqual([e.id]);
  });

  it("is found in where the scene is and who is there, when the world says so", () => {
    const e = entry("The Gilded Eel waters its ale.", "Gilded Eel");
    expect(ids(run([e], "Sera: Another.", { scene: "The Gilded Eel. Here: Sera, Mott." }))).toEqual([e.id]);
    expect(ids(run([e], "Sera: Another.", { scene: "The Gilded Eel.", set: { lookAtScene: false } }))).toEqual([]);
  });

  it("is found in a card only by an entry that looks there", () => {
    const plain = entry("Smiths owe the guild.", "smith");
    const looking = entry("Smiths owe the guild.", "smith", { lookAtPlayer: true });
    const r = run([plain, looking], "Sera: Onward.", { player: "Sera is a smith." });
    expect(ids(r)).toEqual([looking.id]);
    const cast = entry("Priests fast.", "priest", { lookAtCast: true });
    const world = entry("The plague year.", "plague", { lookAtWorld: true });
    expect(ids(run([cast, world], "Sera: Onward.", { cast: "Mott, a priest.", world: "After the plague." }))).toEqual([cast.id, world.id]);
  });
});

describe("the second list", () => {
  const said = "Sera: The dragon lands on the tower.";
  const make = (alsoRule: LoreFields["alsoRule"], also: string) => entry("x", "dragon", { alsoRule, alsoKeys: keysFromText(also) });

  it("any: one of them must be said too", () => {
    expect(ids(run([make("any", "tower, cave")], said)).length).toBe(1);
    expect(ids(run([make("any", "cave, lake")], said)).length).toBe(0);
  });
  it("all: every one of them must be said too", () => {
    expect(ids(run([make("all", "tower, lands")], said)).length).toBe(1);
    expect(ids(run([make("all", "tower, cave")], said)).length).toBe(0);
  });
  it("none: not one of them may be said", () => {
    expect(ids(run([make("none", "cave, lake")], said)).length).toBe(1);
    expect(ids(run([make("none", "cave, tower")], said)).length).toBe(0);
  });
  it("notAll: at least one of them must be missing", () => {
    expect(ids(run([make("notAll", "tower, cave")], said)).length).toBe(1);
    expect(ids(run([make("notAll", "tower, lands")], said)).length).toBe(0);
  });
  it("does nothing when it is empty", () => {
    expect(ids(run([make("all", "")], said)).length).toBe(1);
  });
});

describe("always, never and switched off", () => {
  it("tells an always entry with nothing said", () => {
    const e = entry("Magic is outlawed.", "", { always: true });
    const r = run([e], "Sera: Onward.");
    expect(ids(r)).toEqual([e.id]);
    expect(r.told[0]?.how).toBe("always");
    expect(r.told[0]?.place).toBe("reply");
  });

  it("puts an always entry with the world's description only when it may stay there", () => {
    const stays = entry("Magic is outlawed.", "", { always: true, place: "world" });
    const chancy = entry("It rains.", "", { always: true, place: "world", chance: 50 });
    const r = run([stays, chancy], "Sera: Onward.", { random: () => 0.1 });
    expect(r.told.find((t) => t.id === stays.id)?.place).toBe("world");
    expect(r.told.find((t) => t.id === chancy.id)?.place).toBe("reply");
  });

  it("never tells an entry that is off, or has no keyword, or says never", () => {
    const off = entry("x", "well", { enabled: false });
    const none = entry("x", "");
    const never = entry("x", "well", { force: "off" });
    expect(ids(run([off, none, never], "Sera: the well"))).toEqual([]);
  });

  it("tells an entry whose text says so whatever its keywords", () => {
    const e = entry("x", "nothing-said", { force: "on" });
    expect(ids(run([e], "Sera: the well"))).toEqual([e.id]);
  });

  it("keeps an entry to the kinds of reply it is for", () => {
    const e = entry("x", "well", { kinds: ["continue"] });
    expect(ids(run([e], "Sera: the well"))).toEqual([]);
    expect(ids(run([e], "Sera: the well", { kind: "continue" }))).toEqual([e.id]);
  });
});

describe("who is in the scene", () => {
  it("only: told while one of them is there", () => {
    const e = entry("x", "well", { who: "only", whoIds: [7] });
    expect(ids(run([e], "Sera: the well", { present: [3] }))).toEqual([]);
    expect(ids(run([e], "Sera: the well", { present: [3, 7] }))).toEqual([e.id]);
  });
  it("never: not told while one of them is there", () => {
    const e = entry("x", "well", { who: "never", whoIds: [7] });
    expect(ids(run([e], "Sera: the well", { present: [3] }))).toEqual([e.id]);
    expect(ids(run([e], "Sera: the well", { present: [7] }))).toEqual([]);
  });
  it("only, for people who are nobody in this world: never told", () => {
    const e = entry("x", "well", { who: "only", whoIds: [], whoMissing: ["Somebody Else"] });
    expect(ids(run([e], "Sera: the well", { present: [3] }))).toEqual([]);
  });
});

describe("chance", () => {
  it("rolls once, and a failed entry is not rolled again in a later round", () => {
    const rolls = [0.9, 0.0, 0.0];
    const chancy = entry("The fog is thick. Beacon.", "fog", { chance: 50 });
    const other = entry("The beacon is lit.", "beacon");
    let i = 0;
    const r = run([chancy, other], "Sera: fog", { random: () => rolls[i++] ?? 0 });
    expect(ids(r)).toEqual([]);
    expect(r.held).toEqual([{ id: chancy.id, bookId: 1, why: "chance" }]);
  });
  it("tells it when the roll is under", () => {
    const chancy = entry("The fog is thick.", "fog", { chance: 50 });
    expect(ids(run([chancy], "Sera: fog", { random: () => 0.49 }))).toEqual([chancy.id]);
    expect(ids(run([chancy], "Sera: fog", { random: () => 0.5 }))).toEqual([]);
  });
});

describe("groups", () => {
  it("keeps one of the entries that came up together, by weight", () => {
    const a = entry("Rain.", "weather", { groups: ["sky"], groupWeight: 100 });
    const b = entry("Sun.", "weather", { groups: ["sky"], groupWeight: 300 });
    expect(ids(run([a, b], "Sera: weather", { random: () => 0.1 }))).toEqual([a.id]);
    expect(ids(run([a, b], "Sera: weather", { random: () => 0.3 }))).toEqual([b.id]);
    const r = run([a, b], "Sera: weather", { random: () => 0.99 });
    expect(ids(r)).toEqual([b.id]);
    expect(r.held).toEqual([{ id: a.id, bookId: 1, why: "group" }]);
  });

  it("lets an entry marked to go first win with no dice, the highest order among them", () => {
    const a = entry("Rain.", "weather", { groups: ["sky"], groupFirst: true, order: 10 });
    const b = entry("Sun.", "weather", { groups: ["sky"], groupFirst: true, order: 50 });
    const c = entry("Hail.", "weather", { groups: ["sky"], order: 900 });
    expect(ids(run([a, b, c], "Sera: weather", { random: () => 0.99 }))).toEqual([b.id]);
  });

  it("with scoring keeps the entries that found the most keywords", () => {
    const one = entry("One.", "storm, hail", { groups: ["sky"], groupScoring: true });
    const two = entry("Two.", "storm, wind", { groups: ["sky"], groupScoring: true });
    expect(ids(run([one, two], "Sera: a storm with wind", { random: () => 0.0 }))).toEqual([two.id]);
  });

  it("keeps an entry that is still staying over a newcomer", () => {
    const staying = entry("Rain.", "nothing", { groups: ["sky"], sticky: 4, lastAt: 8 });
    const fresh = entry("Sun.", "weather", { groups: ["sky"], groupFirst: true });
    const r = run([staying, fresh], "Sera: weather");
    expect(ids(r)).toEqual([staying.id]);
    expect(r.told[0]?.how).toBe("sticky");
  });

  it("lets nothing more of a group in once one of it is told", () => {
    const first = entry("Rain falls on the mill.", "weather", { groups: ["sky"] });
    const later = entry("Sun.", "mill", { groups: ["sky"] });
    const said = "Sera: weather";
    expect(ids(run([first, later], said))).toEqual([first.id]);
  });

  it("an entry in two groups that loses one is out of the other", () => {
    const both = entry("Both.", "weather", { groups: ["sky", "mood"], groupWeight: 1 });
    const sky = entry("Sky.", "weather", { groups: ["sky"], groupFirst: true });
    const mood = entry("Mood.", "weather", { groups: ["mood"], groupWeight: 1 });
    expect(ids(run([both, sky, mood], "Sera: weather")).sort()).toEqual([sky.id, mood.id].sort());
  });

  it("an entry with nothing to say can win, so that sometimes nothing happens", () => {
    const nothing = entry("", "weather", { groups: ["sky"], groupWeight: 100 });
    const rain = entry("Rain.", "weather", { groups: ["sky"], groupWeight: 100 });
    const r = run([nothing, rain], "Sera: weather", { random: () => 0.1 });
    expect(ids(r)).toEqual([nothing.id]);
    expect(r.tokens).toBe(0);
  });
});

describe("staying, resting and waiting", () => {
  it("counts in messages: stays 3, rests 2, then can come up again", () => {
    const f = { ...blankFields(), sticky: 3, cooldown: 2 };
    // It came up when the story had 1 message.
    expect(timingOf(f, 1, 1)).toEqual({ staying: false, resting: false });
    for (const count of [2, 3, 4]) expect(timingOf(f, 1, count)).toEqual({ staying: true, resting: false });
    for (const count of [5, 6]) expect(timingOf(f, 1, count)).toEqual({ staying: false, resting: true });
    expect(timingOf(f, 1, 7)).toEqual({ staying: false, resting: false });
    expect(timingOf(f, null, 7)).toEqual({ staying: false, resting: false });
  });

  it("tells an entry that is staying though nothing says its keyword, with no roll", () => {
    const e = entry("The alarm rings.", "alarm", { sticky: 4, chance: 1, lastAt: 8 });
    const r = run([e], "Sera: Onward.", { count: 10, random: () => 0.99 });
    expect(ids(r)).toEqual([e.id]);
    expect(r.told[0]?.fresh).toBe(false);
  });

  it("holds an entry back while it rests, and says so", () => {
    const e = entry("The alarm rings.", "alarm", { cooldown: 4, lastAt: 8 });
    const r = run([e], "Sera: the alarm", { count: 10 });
    expect(ids(r)).toEqual([]);
    expect(r.held[0]?.why).toBe("cooldown");
    expect(ids(run([e], "Sera: the alarm", { count: 13 }))).toEqual([e.id]);
  });

  it("holds an entry back until the story is long enough", () => {
    const e = entry("The siege begins.", "siege", { delay: 20 });
    expect(run([e], "Sera: siege", { count: 19 }).held[0]?.why).toBe("delay");
    expect(ids(run([e], "Sera: siege", { count: 20 }))).toEqual([e.id]);
  });
});

describe("entries bringing in entries", () => {
  const said = "Sera: I ask about the guild.";

  it("looks through what is told for more keywords", () => {
    const guild = entry("The guild answers to Master Orrin.", "guild");
    const orrin = entry("Orrin keeps a ledger of debts.", "Orrin");
    const ledger = entry("The ledger is bound in red.", "ledger");
    const r = run([guild, orrin, ledger], said);
    expect(ids(r).sort()).toEqual([guild.id, orrin.id, ledger.id].sort());
    expect(r.told.find((t) => t.id === orrin.id)?.how).toBe("other");
  });

  it("does not when the world has it switched off", () => {
    const guild = entry("The guild answers to Master Orrin.", "guild");
    const orrin = entry("Orrin keeps a ledger.", "Orrin");
    expect(ids(run([guild, orrin], said, { set: { recursive: false } }))).toEqual([guild.id]);
  });

  it("an entry that brings no others in brings none", () => {
    const guild = entry("The guild answers to Master Orrin.", "guild", { bringsNoOthers: true });
    const orrin = entry("Orrin keeps a ledger.", "Orrin");
    expect(ids(run([guild, orrin], said))).toEqual([guild.id]);
  });

  it("an entry others cannot bring in is not brought in", () => {
    const guild = entry("The guild answers to Master Orrin.", "guild");
    const orrin = entry("Orrin keeps a ledger.", "Orrin", { notByOthers: true });
    expect(ids(run([guild, orrin], said))).toEqual([guild.id]);
    expect(ids(run([guild, orrin], "Sera: I ask Orrin about the guild.")).sort()).toEqual([guild.id, orrin.id].sort());
  });

  it("an always entry brings others in too, and one that stays with the world does", () => {
    const law = entry("The Reeve hangs smugglers.", "", { always: true, place: "world" });
    const reeve = entry("The Reeve is blind in one eye.", "Reeve");
    const r = run([law, reeve], "Sera: Onward.");
    expect(ids(r).sort()).toEqual([law.id, reeve.id].sort());
    const quiet = entry("The Reeve is blind in one eye.", "Reeve", { notByOthers: true });
    expect(ids(run([law, quiet], "Sera: Onward."))).toEqual([law.id]);
  });

  it("an entry only others can bring in waits for one, lowest level first", () => {
    const guild = entry("The guild answers to Orrin.", "guild");
    const orrin = entry("Orrin fears the Reeve.", "Orrin", { onlyByOthers: 1 });
    const reeve = entry("The Reeve is blind.", "Reeve", { onlyByOthers: 2 });
    // Said outright, an entry that only others can bring in does not come up.
    expect(ids(run([orrin], "Sera: Orrin!"))).toEqual([]);
    const r = run([guild, orrin, reeve], said);
    expect(ids(r).sort()).toEqual([guild.id, orrin.id, reeve.id].sort());
  });

  it("stops after the rounds the world allows", () => {
    const guild = entry("The guild answers to Master Orrin.", "guild");
    const orrin = entry("Orrin keeps a ledger of debts.", "Orrin");
    const ledger = entry("The ledger is bound in red.", "ledger");
    expect(ids(run([guild, orrin, ledger], said, { set: { maxSteps: 1 } }))).toEqual([guild.id]);
    expect(ids(run([guild, orrin, ledger], said, { set: { maxSteps: 2 } })).sort()).toEqual([guild.id, orrin.id].sort());
  });

  it("two entries that name each other do not go round for ever", () => {
    const a = entry("See the ledger.", "guild, seal");
    const b = entry("See the seal.", "ledger");
    const r = run([a, b], said);
    expect(ids(r).sort()).toEqual([a.id, b.id].sort());
    expect(r.rounds).toBeLessThan(5);
  });
});

describe("looking further back", () => {
  it("goes one message back at a time until enough is told", () => {
    const said = ["Sera: Onward.", "Narrator: Quiet.", "Sera: a bell", "Narrator: the mill", "Sera: the well"];
    const bell = entry("The bell is cracked.", "bell");
    const mill = entry("The mill burned.", "mill");
    const well = entry("The well is dry.", "well");
    const r = run([bell, mill, well], said, { set: { minTold: 2 } });
    expect(ids(r).sort()).toEqual([bell.id, mill.id].sort());
    expect(r.told.every((t) => t.how === "more")).toBe(true);
    // ... and no further than the world allows.
    expect(ids(run([bell, mill, well], said, { set: { minTold: 3, maxDepth: 3 } }))).toEqual([bell.id]);
  });

  it("asks for all the messages it may need", () => {
    const deep = entry("x", "y", { scanDepth: 6 });
    expect(messagesNeeded([deep], DEFAULT_LORE_SETTINGS, 40)).toBe(6);
    expect(messagesNeeded([deep], { ...DEFAULT_LORE_SETTINGS, minTold: 1 }, 40)).toBe(40);
    expect(messagesNeeded([deep], { ...DEFAULT_LORE_SETTINGS, minTold: 1, maxDepth: 12 }, 40)).toBe(12);
    expect(messagesNeeded([deep], DEFAULT_LORE_SETTINGS, 3)).toBe(3);
  });

  it("is one or the other with a limit on rounds", () => {
    expect(cleanSettings({ minTold: 2 }, { ...DEFAULT_LORE_SETTINGS, maxSteps: 3 })).toMatchObject({ minTold: 2, maxSteps: 0 });
    expect(cleanSettings({ maxSteps: 3 }, { ...DEFAULT_LORE_SETTINGS, minTold: 2 })).toMatchObject({ minTold: 0, maxSteps: 3 });
  });
});

describe("room", () => {
  const long = "word ".repeat(40); // 50 tokens by the rule of thumb

  it("gives room to always entries first, then to the highest order", () => {
    const low = entry(long, "well", { order: 10 });
    const high = entry(long, "well", { order: 900 });
    const always = entry(long, "", { always: true, order: 1 });
    const r = run([low, high, always], "Sera: the well", { set: { budget: 100 } });
    expect(ids(r).sort()).toEqual([high.id, always.id].sort());
    expect(r.held).toEqual([{ id: low.id, bookId: 1, why: "room" }]);
    expect(r.tokens).toBe(100);
  });

  it("gives room to what stays with the world before anything else", () => {
    const staying = entry(long, "x", { sticky: 5, lastAt: 9 });
    const world = entry(long, "", { always: true, place: "world" });
    const r = run([staying, world], "Sera: Onward.", { set: { budget: 50 } });
    expect(ids(r)).toEqual([world.id]);
  });

  it("lets an entry marked for it in though the room is used up", () => {
    const a = entry(long, "well", { order: 900 });
    const b = entry(long, "well", { order: 10, ignoreBudget: true });
    const c = entry(long, "well", { order: 5 });
    const r = run([a, b, c], "Sera: the well", { set: { budget: 60 } });
    expect(ids(r).sort()).toEqual([a.id, b.id].sort());
  });

  it("has no limit at 0", () => {
    const many = Array.from({ length: 30 }, () => entry(long, "well"));
    expect(ids(run(many, "Sera: the well", { set: { budget: 0 } })).length).toBe(30);
  });

  it("tells direct finds before what they bring in", () => {
    const guild = entry(`${long} Orrin`, "guild", { order: 1 });
    const orrin = entry(long, "Orrin", { order: 900 });
    const r = run([guild, orrin], "Sera: the guild", { set: { budget: 60 } });
    expect(ids(r)).toEqual([guild.id]);
  });
});

describe("meaning", () => {
  it("stands in for the keyword", () => {
    const e = entry("The harbour chain is raised at dusk.", "chain");
    const r = run([e], "Sera: Can ships leave at night?", { meaning: new Set([e.id]) });
    expect(ids(r)).toEqual([e.id]);
    expect(r.told[0]?.how).toBe("meaning");
  });
  it("says keyword when the keyword is there as well", () => {
    const e = entry("The harbour chain.", "chain");
    expect(run([e], "Sera: the chain", { meaning: new Set([e.id]) }).told[0]?.how).toBe("key");
  });
  it("still listens to a second list that keeps the entry out", () => {
    const e = entry("The harbour chain.", "chain", { alsoRule: "none", alsoKeys: ["winter"] });
    expect(ids(run([e], "Sera: ships in winter?", { meaning: new Set([e.id]) }))).toEqual([]);
    const narrowed = entry("The harbour chain.", "chain", { alsoRule: "all", alsoKeys: ["winter"] });
    expect(ids(run([narrowed], "Sera: ships at night?", { meaning: new Set([narrowed.id]) }))).toEqual([narrowed.id]);
  });
  it("still rolls chance and still needs room", () => {
    const e = entry("The harbour chain.", "chain", { chance: 10 });
    expect(ids(run([e], "Sera: ships?", { meaning: new Set([e.id]), random: () => 0.5 }))).toEqual([]);
  });
});

describe("the order things are told in", () => {
  it("is the world's part, then this reply's, then last; within each the highest order last", () => {
    const a = entry("a", "well", { order: 50 });
    const b = entry("b", "well", { order: 10 });
    const c = entry("c", "well", { order: 10, place: "last" });
    const d = entry("d", "", { always: true, place: "world", order: 999 });
    const r = run([a, b, c, d], "Sera: the well");
    expect(ids(r)).toEqual([d.id, b.id, a.id, c.id]);
  });
});

describe("marks inside an entry's text", () => {
  const names = { user: "Sera", char: "Mott" };

  it("fills in the player's character and the book's own", () => {
    expect(fillMacros("{{user}} owes {{char}}. <USER> pays <BOT>.", names, () => 0)).toBe("Sera owes Mott. Sera pays Mott.");
    expect(fillMacros("{{char}} waits.", { user: "Sera", char: "" }, () => 0)).toBe("{{char}} waits.");
    expect(saysChar("x {{ char }} y")).toBe(true);
    expect(saysChar("x {{user}} y")).toBe(false);
  });

  it("takes out notes to self, and trims", () => {
    expect(fillMacros("a{{// not for the narrator}}b", names, () => 0)).toBe("ab");
    expect(fillMacros("a\n\n{{trim}}\n\nb", names, () => 0)).toBe("ab");
    expect(fillMacros("a{{newline}}b{{noop}}", names, () => 0)).toBe("a\nb");
  });

  it("chooses with the dice it is handed", () => {
    expect(fillMacros("{{random::red::green::blue}}", names, () => 0)).toBe("red");
    expect(fillMacros("{{random::red::green::blue}}", names, () => 0.99)).toBe("blue");
    expect(fillMacros("{{random:red, green}}", names, () => 0.6)).toBe("green");
    expect(fillMacros("{{roll:d6}}", names, () => 0.99)).toBe("6");
    expect(fillMacros("{{roll:2d6+1}}", names, () => 0)).toBe("3");
    expect(fillMacros("{{roll:20}}", names, () => 0.5)).toBe("11");
    expect(varies("{{roll:d6}}")).toBe(true);
    expect(varies("{{pick::a::b}} {{user}}")).toBe(false);
  });

  it("keeps a choice that is made once, the same for the same entry", () => {
    const once = fillMacros("{{pick::a::b::c::d}}", names, () => 0, "story 1, entry 4");
    for (let i = 0; i < 5; i++) expect(fillMacros("{{pick::a::b::c::d}}", names, () => Math.random(), "story 1, entry 4")).toBe(once);
  });

  it("leaves a mark it does not know as written, and names it", () => {
    expect(fillMacros("It is {{time}}. {{getvar::mood}}", names, () => 0)).toBe("It is {{time}}. {{getvar::mood}}");
    expect(unknownMacros("It is {{time}}. {{getvar::mood}} {{user}} {{// x}} {{time}}")).toEqual(["{{time}}", "{{getvar}}"]);
  });

  it("reads the lines at the top that say always or never", () => {
    expect(readDecorators("@@activate\nThe gate is shut.")).toEqual({ text: "The gate is shut.", force: "on" });
    expect(readDecorators("@@dont_activate\nThe gate is shut.")).toEqual({ text: "The gate is shut.", force: "off" });
    expect(readDecorators("The gate is shut.\n@@activate")).toEqual({ text: "The gate is shut.\n@@activate", force: null });
    expect(readDecorators("@@@not a mark")).toEqual({ text: "@@not a mark", force: null });
    expect(readDecorators("@@depth 4\nThe gate.")).toEqual({ text: "@@depth 4\nThe gate.", force: null });
    expect(unknownDecorators("@@depth 4\n@@activate\nThe gate.")).toEqual(["@@depth"]);
  });
});

// A lorebook is a file anyone can write. Nothing in one may be able to hold the app up.
describe("a file that would hold the app up", () => {
  const timed = <T>(work: () => T): { ms: number; got: T } => {
    const from = performance.now();
    const got = work();
    return { ms: performance.now() - from, got };
  };

  it("cannot do it with a mark that is never closed, however many spaces follow it", () => {
    const spaces = `{{${" ".repeat(200_000)}`;
    expect(timed(() => unknownMacros(spaces)).ms).toBeLessThan(500);
    expect(timed(() => varies(spaces)).ms).toBeLessThan(500);
    expect(timed(() => fillMacros(spaces, { user: "Sera", char: "Odile" }, () => 0.5)).got).toBe(spaces);
    // Spaces inside a mark are still allowed, as they always were.
    expect(fillMacros("{{  user  }} waves at {{ char }}.", { user: "Sera", char: "Odile" }, () => 0.5)).toBe("Sera waves at Odile.");
    expect(unknownMacros("{{  getvar::x  }} and {{ user }}")).toEqual(["{{getvar}}"]);
  });

  it("cannot do it with a {{trim}} among a great many empty lines", () => {
    const lines = "\n".repeat(200_000);
    const r = timed(() => fillMacros(`One.${lines}{{trim}}${lines}Two.${lines}Three.`, { user: "", char: "" }, () => 0.5));
    expect(r.ms).toBeLessThan(500);
    expect(r.got).toBe(`One.Two.${lines}Three.`);
  });

  it("cannot do it with a pattern that takes for ever to say no: the pattern is given up on, said to be slow, and not tried again", () => {
    forgetSlowKeys();
    const hay = (raw: string) => ({ raw, low: raw.toLowerCase() });
    const long = `${"a".repeat(60)}!`;
    const first = timed(() => keyIn("/(a+)+$/", hay(long), false, false));
    expect(first.got).toBe(false);
    expect(first.ms).toBeLessThan(PATTERN_MS * 6);
    expect(isSlowKey("/(a+)+$/")).toBe(true);
    // Remembered: the second time costs nothing.
    expect(timed(() => keyIn("/(a+)+$/", hay(long), false, false)).ms).toBeLessThan(5);
    // An honest pattern is none the worse for the clock.
    expect(keyIn("/shop(keeper)?s?/i", hay("The Shopkeeper nods."), false, false)).toBe(true);
    expect(isSlowKey("/shop(keeper)?s?/i")).toBe(false);

    // In a book, the entry is held back with that as its reason, and the rest of the book is told as ever.
    forgetSlowKeys();
    const bad = entry("Never told.", "/^(\\w+\\s?)+$/");
    const good = entry("The well in Harrow Lane is dry.", "well");
    const r = timed(() => run([bad, good], "Sera walks down to the old well behind the chapel and looks in!"));
    expect(ids(r.got)).toEqual([good.id]);
    expect(r.got.held).toEqual([{ id: bad.id, bookId: 1, why: "slow" }]);
    expect(r.ms).toBeLessThan(PATTERN_MS * 6);
    forgetSlowKeys();
  });

  it("cannot do it with a whole book of such patterns either", () => {
    forgetSlowKeys();
    const many = Array.from({ length: 40 }, (_, i) => entry(`Never told ${i}.`, `/(a+)+${"b".repeat(i + 1)}$/`));
    const r = timed(() => run(many, `${"a".repeat(60)}!`));
    expect(r.got.told).toEqual([]);
    // Six may run out of time before the rest are left for later: well under a second, not forty times fifty thousandths.
    expect(r.ms).toBeLessThan(1000);
    forgetSlowKeys();
  });

  it("cannot do it with entries that bring each other in round after round: the clock ends it", () => {
    expect(MOST_MATCH_MS).toBeLessThanOrEqual(2000);
    // A chain of 200 entries, each naming the next, in a book of 3,000 more that are looked through every round.
    const chain = Array.from({ length: 200 }, (_, i) => entry(`Link ${i} names link${i + 1}x.`, i === 0 ? "start" : `link${i}x`));
    const crowd = Array.from({ length: 3000 }, (_, i) => entry(`Bystander ${i}.`, `nobody${i}, never${i}, nowhere${i}`));
    const r = timed(() => run([...chain, ...crowd], "We start here.", { set: { budget: 0, maxSteps: 0 } }));
    expect(r.got.told.length).toBeGreaterThan(0);
    expect(r.ms).toBeLessThan(MOST_MATCH_MS + 1500);
  });
});

describe("the Lorebooks page's own sheet", () => {
  it("names no colour, weight or line thickness of its own, so every theme draws it", () => {
    const css = readFileSync(fileURLToPath(new URL("../../src/web/lore/lore.css", import.meta.url)), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(css.match(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/g) ?? []).toEqual([]);
    expect(css.match(/font-weight:\s*\d+|font-family:|\b\d+px solid\b|text-decoration-thickness:\s*\d/g) ?? []).toEqual([]);
    // Every rule starts at the page's own class, or at the wide frame it asks for.
    for (const m of css.matchAll(/^([^@{}\n][^{}]*)\{/gm)) {
      for (const sel of m[1]!.split(",")) expect(sel.trim(), sel).toMatch(/^(\.lore\b|\.frame\[data-wide\])/);
    }
  });
});
