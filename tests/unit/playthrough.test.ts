// The playthrough test counts how much a storyteller repeats itself. These
// check the counting, and that the plain storyteller really is handed nothing
// of Cerberus.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Worlds } from "../../src/server/db/worlds.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { REPLAY_TUNING } from "../../src/server/tools/headtest.ts";
import {
  digestByWords,
  middleRates,
  PLAIN_LABEL,
  plainRules,
  playOther,
  readDigest,
  repeatsOf,
  rounds,
  scorePlay,
  summariesPage,
  tellCerberus,
  tellPlain,
  wornPhrases,
  type Digest,
  type Fork,
  type Item,
  type PlayScript,
  type Told,
} from "../../src/server/tools/playthrough.ts";
import { unseal } from "../../src/server/tools/toolkit.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

const script = JSON.parse(readFileSync(join(import.meta.dirname, "..", "fixtures", "playthrough-story.json"), "utf8")) as PlayScript;

describe("worn phrases", () => {
  it("finds what a story has said three times, and keeps the longest form of it", () => {
    const worn = wornPhrases([
      "The clock ticks. She lets out a breath she did not know she was holding.",
      "He lets out a breath he did not know he was holding. The tide turns.",
      "You let out a breath. A breath she did not know she was holding, again.",
      "Somewhere a door closes. She did not know she was holding it.",
      "Nothing else. She did not know she was holding on.",
    ]);
    expect(worn[0]).toEqual({ phrase: "did not know she was", times: 4 });
    expect(worn.map((w) => w.phrase)).toContain("not know she was holding");
    // A phrase said twice is not worn, and a phrase inside a longer one that came as often is left to the longer one.
    expect(worn.map((w) => w.phrase)).not.toContain("lets out a breath");
    expect(worn.map((w) => w.phrase)).not.toContain("know she was holding");
    // A shorter one that came more often than any longer one stands on its own.
    expect(worn).toContainEqual({ phrase: "did not know", times: 5 });
    expect(wornPhrases(["One thing.", "Another thing entirely."])).toEqual([]);
  });

  it("hands back twelve at most", () => {
    const reply = Array.from({ length: 30 }, (_, i) => `Word${i} goes with other${i} and more${i} today.`).join(" ");
    expect(wornPhrases([reply, reply, reply])).toHaveLength(12);
  });
});

describe("counting what repeats", () => {
  const item = (version: Item["version"], run: number, text: string): Item => ({ version, run, text });
  const items = [
    item("plain", 1, "a stranger arrives"),
    item("plain", 2, "a stranger comes"),
    item("plain", 3, "a stranger turns up"),
    item("plain", 3, "the chain breaks"),
    item("cerberus", 1, "a stranger arrives"),
    item("cerberus", 2, "the tin is found"),
    item("cerberus", 3, "a horse goes lame"),
    item("cerberus", 3, "a horse is lame"),
  ];

  it("counts a line once for each further telling of the same kind that has it", () => {
    const groups = [[0, 1, 2, 4], [3], [5], [6, 7]];
    const r = repeatsOf(groups, items);
    // Three plain tellings had the stranger: two repeats in four lines.
    expect(r.plain).toEqual({ lines: 4, repeats: 2, rate: 0.5 });
    // Cerberus had the stranger once, and saying one thing twice in one telling is not a repeat across tellings.
    expect(r.cerberus).toEqual({ lines: 4, repeats: 0, rate: 0 });
    expect(r.counter).toEqual({ lines: 0, repeats: 0, rate: 0 });
  });

  it("takes the middle of several sortings, and says so when none could be read", () => {
    const all = [[0, 1, 2, 4], [3], [5], [6, 7]];
    const none = items.map((_, i) => [i]);
    const one = [[0, 1], [2], [3], [4], [5], [6], [7]];
    expect(middleRates([all, none, one], items)!.plain.rate).toBe(0.25);
    expect(middleRates([null, all, null], items)!.plain.rate).toBe(0.5);
    expect(middleRates([null, null], items)).toBeNull();
  });

  it("reads a digest and refuses one with nothing in it", () => {
    expect(readDigest('Here it is: {"events": ["A", " B  b "], "motives": ["C did D because E"], "ending": "F", "summary": "G. H. I."}')).toEqual({ events: ["A", "B b"], motives: ["C did D because E"], ending: "F", summary: "G. H. I." });
    expect(readDigest('{"events": [], "summary": "x"}')).toBeNull();
    expect(readDigest("no")).toBeNull();
    expect(readDigest(JSON.stringify({ events: Array.from({ length: 9 }, (_, i) => `e${i}`), motives: Array.from({ length: 9 }, (_, i) => `m${i}`) }))).toMatchObject({ events: { length: 6 }, motives: { length: 4 } });
  });
});

describe("the result", () => {
  const told = (version: Told["version"], run: number, causes: Told["causes"] = null): Told => ({ version, run, opening: "", turns: [{ say: "a", reply: "b", failed: false }], causes });
  const tellings = [1, 2, 3, 4, 5].flatMap((run) => [told("plain", run), told("counter", run), told("cerberus", run, { big: 1, bigTraced: 1, heads: 2, headsTraced: 2, plotSteps: 3 })]);
  const digests = new Map<Told, Digest>(tellings.map((t) => [t, { events: ["x"], motives: ["y"], ending: "", summary: "s" }]));
  const rates = (plain: number, cerberus: number) => ({ plain: { lines: 30, rate: plain }, counter: { lines: 30, rate: plain }, cerberus: { lines: 30, rate: cerberus } });
  const yes = { differs: true, what: "" };

  it("passes when Cerberus repeats at most half as often, every event is traced and the choice left a mark", () => {
    expect(scorePlay(tellings, digests, rates(0.6, 0.3), rates(0.5, 0.1), yes, 5)).toMatchObject({ halved: true, traced: true, passed: true, causes: { big: 5, bigTraced: 5, heads: 10, headsTraced: 10, plotSteps: 15 } });
  });

  it("does not pass on events alone, nor when the plain AI gave nothing to halve", () => {
    expect(scorePlay(tellings, digests, rates(0.6, 0.3), rates(0.5, 0.3), yes, 5)).toMatchObject({ halved: false, passed: false });
    expect(scorePlay(tellings, digests, rates(0.6, 0.31), rates(0.5, 0.1), yes, 5)).toMatchObject({ halved: false, passed: false });
    expect(scorePlay(tellings, digests, rates(0, 0), rates(0, 0), yes, 5)).toMatchObject({ halved: false, passed: false });
    expect(scorePlay(tellings, digests, rates(0.6, 0.3), null, yes, 5)).toMatchObject({ halved: false, passed: false });
  });

  it("does not pass with an event nobody can trace, a choice that left no mark, or too few tellings read", () => {
    const loose = tellings.map((t) => (t.version === "cerberus" && t.run === 2 ? { ...t, causes: { big: 2, bigTraced: 1, heads: 1, headsTraced: 1, plotSteps: 0 } } : t));
    const looseDigests = new Map<Told, Digest>(loose.map((t) => [t, { events: ["x"], motives: ["y"], ending: "", summary: "s" }]));
    expect(scorePlay(loose, looseDigests, rates(0.6, 0.3), rates(0.5, 0.1), yes, 5)).toMatchObject({ traced: false, passed: false });
    expect(scorePlay(tellings, digests, rates(0.6, 0.3), rates(0.5, 0.1), { differs: false, what: "" }, 5)).toMatchObject({ passed: false });
    expect(scorePlay(tellings, digests, rates(0.6, 0.3), rates(0.5, 0.1), null, 5)).toMatchObject({ passed: false });
    expect(scorePlay(tellings, digests, rates(0.6, 0.3), rates(0.5, 0.1), yes, 10)).toMatchObject({ halved: true, passed: false });
  });

  it("makes a round of each telling number and a page that does not say who wrote what", () => {
    let n = 0;
    const named = new Map<Told, Digest>(tellings.map((t) => [t, { events: ["x"], motives: [], ending: "", summary: `Summary <${t.version}> ${t.run}` }]));
    // One telling without a summary takes its whole round out.
    named.delete(tellings.find((t) => t.version === "counter" && t.run === 4)!);
    const all = rounds(tellings, named, (max) => n++ % max);
    expect(all).toHaveLength(4);
    for (const r of all) expect(r.cards.map((c) => c.version).sort()).toEqual(["cerberus", "counter", "plain"]);
    const page = summariesPage("A story", "It begins.", all);
    expect(page).not.toMatch(/https?:\/\//);
    const shown = JSON.parse(/<script type="application\/json" id="data">([\s\S]*?)<\/script>/.exec(page)![1]!) as string[][];
    expect(shown).toHaveLength(4);
    expect(shown[0]).toHaveLength(3);
    // The summaries are on the page as text, and which version wrote each is only in the sealed key.
    expect(page).not.toContain("<plain>");
    const key = unseal<string[][]>(/var sealed = "([A-Za-z0-9+/=]+)"/.exec(page)![1]!);
    expect(key).toEqual(all.map((r) => r.cards.map((c) => c.version)));
    expect(key.some((k, i) => k.join() !== key[0]!.join() && i > 0)).toBe(true);
  });
});

describe("the script that ships", () => {
  it("gives the plain storyteller the world and the cards, and nothing Cerberus keeps", () => {
    const rules = plainRules(script);
    expect(rules[0]!.label).toBe(PLAIN_LABEL);
    const text = rules.map((p) => p.text).join("\n");
    for (const p of script.people) expect(text).toContain(p.name);
    for (const k of script.knives) expect(text).not.toContain(k.text);
    for (const c of script.cards) expect(text).not.toContain(c.text);
    expect(text).not.toContain(String(script.plot.wants));
    for (const f of script.facts.slice(1)) expect(text).not.toContain(f);
  });

  it("has its choice inside its scenes, and people for every Knife", () => {
    const names = new Set(script.people.map((p) => p.name));
    for (const k of script.knives) expect(names.has(k.on), k.on).toBe(true);
    for (const s of script.scenes) for (const c of s.cast) expect(names.has(c), c).toBe(true);
    expect(script.choice.scene).toBeLessThanOrEqual(script.scenes.length);
    expect(script.choice.turn).toBeLessThanOrEqual(script.scenes[script.choice.scene - 1]!.turns);
    // The fork needs something left to play after the choice.
    expect(script.choice.scene).toBeLessThan(script.scenes.length);
  });
});

describe("a telling of each kind with the scripted stand-in", () => {
  let t: TestApp;
  let plain: Told;
  let counter: Told;
  let cerberus: Told;
  let fork: Fork | null;
  let plainHeard: string[];
  let counterHeard: string[];

  beforeAll(async () => {
    t = makeTestApp();
    t.connect({});
    t.app.setTuning(REPLAY_TUNING);
    standinHeard.length = 0;
    plain = await tellPlain(t.app, t.play.second, script, "plain", 1, { standIn: true });
    plainHeard = standinHeard.filter((h) => h.job === PLAIN_LABEL).map((h) => h.last);
    counter = await tellPlain(t.app, t.play.second, script, "counter", 1, { standIn: true });
    counterHeard = standinHeard.filter((h) => h.job === PLAIN_LABEL).map((h) => h.last);
    const made = await tellCerberus(t.app, t.play, t.worlds, script, 1, { standIn: true, fork: true });
    cerberus = made.told;
    fork = made.fork;
  }, 120_000);
  afterAll(() => t.cleanup());

  it("plays twenty replies of each, with the same thing chosen at the choice", () => {
    for (const told of [plain, counter, cerberus]) {
      expect(told.turns).toHaveLength(20);
      expect(told.turns.filter((x) => x.failed)).toEqual([]);
      expect(told.opening).not.toBe("");
      // Scene 3, message 2 is the eleventh message of the telling plus one.
      expect(told.turns[11]!.say).toBe(script.choice.one.standIn);
    }
  });

  it("tells the plain storyteller where each scene is, in a line of its own, and nothing else", () => {
    expect(plainHeard.some((h) => h.includes("(Montrell's tea room. "))).toBe(true);
    expect(plainHeard.join("\n")).not.toContain("<memory>");
    expect(plainHeard.join("\n")).not.toContain("<news>");
    expect(plainHeard.join("\n")).not.toContain("worn out");
  });

  it("hands the counting storyteller its worn phrases once it has some", () => {
    expect(counterHeard.some((h) => h.includes("These phrases are worn out in this story."))).toBe(true);
  });

  it("traces what brought a Cerberus telling's events in", () => {
    expect(cerberus.causes).not.toBeNull();
    const c = cerberus.causes!;
    expect(c.plotSteps).toBe(3);
    // The plot's big step asked, was let through, and names its cause.
    expect([c.big, c.bigTraced]).toEqual([1, 1]);
    expect(c.headsTraced).toBe(c.heads);
    expect(digestByWords(cerberus).events.length).toBeGreaterThan(0);
  });

  it("saves the world just before the choice and plays it on the other way", async () => {
    expect(fork).not.toBeNull();
    expect(fork!.after).toHaveLength(9);
    expect(fork!.after[0]!.say).toBe(script.choice.one.standIn);
    const forks = new Worlds(join(t.dir, "fork"));
    try {
      const other = await playOther(t.play, forks, script, fork!, { standIn: true });
      expect(other).toHaveLength(9);
      expect(other[0]!.say).toBe(script.choice.other.standIn);
      expect(other.every((x) => x.reply !== "")).toBe(true);
    } finally {
      forks.closeAll();
    }
  });
});
