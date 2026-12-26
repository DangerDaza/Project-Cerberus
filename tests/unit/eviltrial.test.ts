// The trial of another AI behind Evil, with the scripted stand-in.
//
// Nobody thinks here, so this measures what code decides: that both AIs are
// dealt the same hands, that an AI which cannot be reached is counted as
// silent and costs nothing else, that the same lines are played twice with
// Chaos asleep and Evil dealt the same Knives, and that the page keeps the
// answer out of plain sight until a choice is made. Whether a small AI on a
// PC really thinks well enough for Evil is found out there, with
// `npm run evil-trial`.

import { readdirSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MAX_MATERIAL_TEXT, type HeadIdea } from "../../src/shared/rules.ts";
import { watchRequests } from "../../src/server/ai/connect.ts";
import { CHAOS_RULES_LABEL, EVIL_RULES_LABEL } from "../../src/server/rules/heads.ts";
import {
  askThinker,
  countFitness,
  dealHands,
  openTrial,
  playTrial,
  sealTrial,
  seededDice,
  setThinker,
  trialCounts,
  trialPage,
  TRIAL_TUNING,
  type Asked,
  type Fitness,
  type Thinker,
  type TrialPair,
} from "../../src/server/tools/eviltrial.ts";
import type { HeadsScript } from "../../src/server/tools/headtest.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

const fixtures = new URL("../fixtures/", import.meta.url);
const script = JSON.parse(readFileSync(new URL("evil-trial-story.json", fixtures), "utf8")) as HeadsScript;
const lines = script.scenes.flatMap((s) => s.turns);

const usual: Thinker = { label: "the usual one", connectionId: null, model: "" };
const second: Thinker = { label: "the one on trial", connectionId: null, model: "" };

describe("the trial story, as written", () => {
  it("is a calm evening and morning of seven lines each", () => {
    expect(script.scenes.map((s) => s.turns.length)).toEqual([7, 7]);
    expect(script.passage.length).toBeGreaterThan(200);
  });

  it("puts every Knife on someone who is in the world, in a sentence short enough to be one", () => {
    const names = new Set(script.people.map((p) => p.name));
    expect(script.knives.length).toBeGreaterThanOrEqual(12);
    for (const k of script.knives) {
      expect(names.has(k.on), k.on).toBe(true);
      expect(k.text.length).toBeLessThanOrEqual(MAX_MATERIAL_TEXT);
      expect(k.text).toContain(k.on);
    }
    expect(new Set(script.knives.map((k) => k.text)).size).toBe(script.knives.length);
  });

  it("has lines that leave room: none of them mentions what a Knife holds", () => {
    // A line that named the trouble would bring it in whoever thought for Evil, and the two tellings would not differ by that alone.
    const said = lines.map((l) => l.say.toLowerCase()).join(" ");
    for (const word of ["wages", "meadow", "carter", "butter", "bacon", "daughter", "scald", "mail", "blind", "dealer", "fare", "straw", "letter", "figures", "dismissed", "railway"]) expect(said, word).not.toContain(word);
  });

  it("shares no person or place with any other test story, so reading it spoils none of them", () => {
    const own = new Set([...script.people.map((p) => p.name), ...script.places.map((p) => p.name), script.world.name]);
    for (const file of readdirSync(fixtures).filter((f) => f.endsWith(".json") && f !== "evil-trial-story.json")) {
      const text = readFileSync(new URL(file, fixtures), "utf8");
      for (const name of own) expect(text.includes(name), `${name} in ${file}`).toBe(false);
    }
  });
});

describe("dice that can be dealt again", () => {
  it("give the same run for the same seed, another for another, and stay inside what was asked", () => {
    const run = (seed: number): number[] => {
      const dice = seededDice(seed);
      return Array.from({ length: 40 }, (_, i) => dice((i % 7) + 2));
    };
    expect(run(12345)).toEqual(run(12345));
    expect(run(12345)).not.toEqual(run(12346));
    run(99).forEach((n, i) => {
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan((i % 7) + 2);
    });
    // All of a small range comes up, so no Knife is out of reach.
    const dice = seededDice(7);
    expect(new Set(Array.from({ length: 200 }, () => dice(5))).size).toBe(5);
  });
});

describe("counting what an AI made of the hands", () => {
  const idea = (fate: HeadIdea["fate"]): HeadIdea => ({ piece: 1, text: "Something happens.", beat: "other", likely: 3, fate, why: "" });

  it("counts answers, ideas code could read, ideas it let through and ideas it threw out, and leaves out what the AI itself set aside", () => {
    const f: Fitness = {
      label: "one",
      hands: [
        { answered: true, seconds: 4, ideas: [idea("passed"), idea("rejected"), idea("unfit")] },
        { answered: true, seconds: 2, ideas: [idea("rejected")] },
        { answered: true, seconds: 9, ideas: [] },
        { answered: false, seconds: 30, ideas: [] },
      ],
    };
    expect(countFitness(f)).toEqual({ label: "one", hands: 4, answered: 3, readable: 2, usable: 1, ideas: 3, thrownOut: 2, seconds: 4 });
  });

  it("has no time to give when nothing came", () => {
    expect(countFitness({ label: "silent", hands: [{ answered: false, seconds: 1, ideas: [] }] }).seconds).toBeNull();
  });
});

describe("the trial, played with the stand-in", () => {
  let t: TestApp;
  let sent: string[] = [];

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    sent = [];
    watchRequests((req) => sent.push(req.prompt.system[0]?.label ?? ""));
  });
  afterEach(() => {
    watchRequests(null);
    t.cleanup();
  });

  it("deals the same hands to every AI, from Knives alone, and counts an AI that cannot be reached as silent", async () => {
    const dealt = await dealHands(t.play, t.worlds, script, 4, seededDice(5));
    expect(dealt.hands).toHaveLength(4);
    for (const hand of dealt.hands) {
      expect(hand.length).toBeGreaterThan(0);
      for (const piece of hand) expect(script.knives.some((k) => piece.text === `About ${k.on}: ${k.text}`), piece.text).toBe(true);
    }
    // Dealing asked no AI anything about a head, and the story it made played no head.
    expect(sent.filter((l) => l === EVIL_RULES_LABEL || l === CHAOS_RULES_LABEL)).toHaveLength(0);

    const first = await askThinker(t.play, t.app, usual, dealt);
    expect(countFitness(first)).toMatchObject({ label: "the usual one", hands: 4, answered: 4, readable: 4, usable: 4, thrownOut: 0 });
    expect(sent.filter((l) => l === EVIL_RULES_LABEL)).toHaveLength(4);

    // Nothing listens at this address, so every ask fails, quickly and quietly.
    const nowhere = t.app.createConnection({ name: "Nowhere", kind: "openai", baseUrl: "http://127.0.0.1:9/v1", apiKey: "", defaultModel: "nothing", refusalFallback: false });
    const silent = await askThinker(t.play, t.app, { label: "nobody", connectionId: nowhere.id, model: "nothing" }, dealt);
    expect(countFitness(silent)).toMatchObject({ label: "nobody", hands: 4, answered: 0, readable: 0, usable: 0, ideas: 0, seconds: null });
  }, 120_000);

  it("puts one AI behind Evil and sends Chaos to sleep, in the test's own settings", () => {
    const other = t.app.createConnection({ name: "Other", kind: "standin", baseUrl: "", apiKey: "", defaultModel: "", refusalFallback: false });
    setThinker(t.app, { label: "x", connectionId: other.id, model: "small" });
    expect(t.app.getHead("evil")).toMatchObject({ enabled: true, connectionId: other.id, model: "small" });
    expect(t.app.getHead("chaos").enabled).toBe(false);
    setThinker(t.app, usual);
    expect(t.app.getHead("evil")).toMatchObject({ enabled: true, connectionId: null, model: "" });
  });

  describe("the two tellings", () => {
    let pair: TrialPair;
    let asked: Asked;
    const play = async (dice: (n: number) => number): Promise<void> => {
      const dealt = await dealHands(t.play, t.worlds, script, 2, seededDice(3));
      asked = { hands: dealt.hands, fitness: [await askThinker(t.play, t.app, usual, dealt), await askThinker(t.play, t.app, second, dealt)] };
      sent = [];
      pair = await playTrial(t.play, t.worlds, t.app, script, [usual, second], { standIn: true, seed: 3, dice });
    };

    it("plays the same fourteen lines once for each AI and lets the dice say which is A", async () => {
      const before = t.play.notes.headDice;
      await play(() => 1);
      expect(pair.sides.map((s) => s.label)).toEqual(["the one on trial", "the usual one"]);
      for (const side of pair.sides) {
        expect(side.heads).toBe(true);
        expect(side.turns.map((x) => x.say)).toEqual(lines.map((l) => l.say));
        expect(side.turns.every((x) => x.reply.trim() !== "" && !x.failed)).toBe(true);
      }
      expect(trialCounts(pair)).toMatchObject({ turns: 14, failed: 0, quietSides: 0 });
      // The app's own dice are back once it is over, and the numbers the story ran on were the trial's.
      expect(t.play.notes.headDice).toBe(before);
      expect(t.app.getTuning()).toEqual(TRIAL_TUNING);
      await play(() => 0);
      expect(pair.sides.map((s) => s.label)).toEqual(["the usual one", "the one on trial"]);
    }, 240_000);

    it("lets only Evil act, and deals it the same Knives in both tellings while they run alike", async () => {
      await play(() => 0);
      const [a, b] = pair.sides;
      expect(a.events.length).toBeGreaterThan(0);
      for (const side of pair.sides) expect(side.events.every((e) => e.head === "evil")).toBe(true);
      // The stand-in tells both stories alike, so Evil's first turn comes at the same line with the same Knife.
      expect(b.events[0]).toMatchObject({ line: a.events[0]!.line, piece: a.events[0]!.piece });
      expect(a.events[0]!.piece).not.toBe("");
      expect(sent.filter((l) => l === CHAOS_RULES_LABEL)).toHaveLength(0);
      expect(sent.filter((l) => l === EVIL_RULES_LABEL).length).toBeGreaterThanOrEqual(2);
    }, 240_000);

    it("saves one page with both tellings, and who thought for Evil out of plain sight until a choice is made", async () => {
      await play(() => 1);
      const page = trialPage(pair, asked);
      const sealed = sealTrial(pair, asked);
      const key = openTrial(sealed);
      expect(key.labels).toEqual(["the one on trial", "the usual one"]);
      expect(key.events).toEqual([pair.sides[0].events, pair.sides[1].events]);
      expect(key.fitness.map((f) => f.label)).toEqual(["the usual one", "the one on trial"]);
      expect(key.hands).toHaveLength(2);
      expect(key.hands[0]!.pieces).toEqual(asked.hands[0]!.map((p) => p.text));
      for (const hand of key.hands) for (const x of hand.ideas) expect(x.texts.length).toBeLessThanOrEqual(2);

      // Both tellings are on the page, as data and never as markup.
      const data = JSON.parse(/<script type="application\/json" id="stories">([\s\S]*?)<\/script>/.exec(page)![1]!) as { opening: string; turns: { say: string; reply: string }[] }[];
      expect(data).toHaveLength(2);
      expect(data[0]!.turns.map((x) => x.reply)).toEqual(pair.sides[0].turns.map((x) => x.reply));
      expect(data[1]!.turns.map((x) => x.reply)).toEqual(pair.sides[1].turns.map((x) => x.reply));

      // Outside the tellings themselves, nothing readable says which AI was where, or what Evil was dealt.
      const rest = page.replace(/<script type="application\/json" id="stories">[\s\S]*?<\/script>/, "");
      expect(rest).toContain(sealed);
      expect(rest).not.toContain("the one on trial");
      expect(rest).not.toContain("the usual one");
      for (const k of script.knives) expect(rest).not.toContain(k.text);
      expect(page).not.toMatch(/https?:\/\//);
    }, 240_000);
  });

  it("cannot be broken out of by what a story or an AI's name wrote", () => {
    const nasty: TrialPair = {
      title: 'A "title" </script><script>alert(1)</script>',
      about: "<b>Somewhere</b>",
      sides: [
        { label: "</script><script>alert(3)</script>", heads: true, opening: "</script><img src=x onerror=alert(1)>", turns: [{ say: "<i>say</i>", reply: "</script>\u2028<script>alert(2)</script>", failed: false }], events: [] },
        { label: "<b>other</b>", heads: true, opening: "", turns: [{ say: "say", reply: "lost", failed: true }], events: [] },
      ],
    };
    const page = trialPage(nasty, { hands: [], fitness: [] });
    // The page's own two script blocks and nothing more: whatever was written stays inside them as text.
    expect(page.match(/<script/g)).toHaveLength(2);
    expect(page.match(/<\/script>/g)).toHaveLength(2);
    expect(page).not.toContain("<img");
    expect(page).not.toContain("<b>");
    expect(page).not.toContain("\u2028");
    const data = JSON.parse(/<script type="application\/json" id="stories">([\s\S]*?)<\/script>/.exec(page)![1]!) as { opening: string; turns: { reply: string }[] }[];
    expect(data[0]!.opening).toBe("</script><img src=x onerror=alert(1)>");
    // A reply that could not be written is not shown as if it had been.
    expect(data[1]!.turns[0]!.reply).toBe("");
  });
});
