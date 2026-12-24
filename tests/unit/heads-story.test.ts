// The two tests of the two heads, with the scripted stand-in.
//
// Nobody thinks here, so this measures what code decides: that both sides of
// the count test are asked the same things, that the blank page is never shown
// a piece, that repeats are counted per side from one sorting of both, and
// that the blind replay plays the same lines twice, hands the narrator
// something only where the heads are awake, and saves a page that keeps the
// answer out of plain sight. Whether material really repeats less with a real
// AI, and which telling reads better, is measured on a PC with
// `npm run heads-test` and `npm run blind-replay`.

import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MAX_MATERIAL_TEXT } from "../../src/shared/rules.ts";
import { watchRequests } from "../../src/server/ai/connect.ts";
import type { AiRequest } from "../../src/server/ai/types.ts";
import { NARRATOR_RULES_LABEL } from "../../src/server/narrator/prompt.ts";
import { BLANK_RULES_LABEL, CHAOS_RULES_LABEL, EVIL_RULES_LABEL, type HeadAsk } from "../../src/server/rules/heads.ts";
import {
  askBoth,
  blindPage,
  openKey,
  pickOne,
  playBlind,
  readBlank,
  readGroups,
  repeatsIn,
  replayCounts,
  REPLAY_TUNING,
  scoreCount,
  sealKey,
  shuffled,
  sortByWords,
  sortIdeas,
  SORT_RULES,
  type BlindPair,
  type CountedIdea,
  type CountRun,
  type HeadsScript,
} from "../../src/server/tools/headtest.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

const script = JSON.parse(readFileSync(new URL("../fixtures/heads-story.json", import.meta.url), "utf8")) as HeadsScript;
const lines = script.scenes.flatMap((s) => s.turns);

/** Dice that always come up the same: the first of anything, and a roll for Chaos that misses. */
const steady = (n: number): number => (n === 100 ? 99 : 0);

describe("the heads story, as written", () => {
  it("is one calm scene of ten lines", () => {
    expect(script.scenes).toHaveLength(1);
    expect(lines).toHaveLength(10);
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

  it("has as many chance cards for good luck as for bad", () => {
    const good = script.cards.filter((c) => c.luck === "good").length;
    expect(good).toBeGreaterThanOrEqual(4);
    expect(script.cards.length - good).toBe(good);
    for (const c of script.cards) expect(c.text.length).toBeLessThanOrEqual(MAX_MATERIAL_TEXT);
  });

  it("has lines that leave room: none of them mentions what a Knife or a card holds", () => {
    // A line that named the trouble would bring it in with the heads asleep too, and the two tellings would not differ by the heads alone.
    const said = lines.map((l) => l.say.toLowerCase()).join(" ");
    for (const word of ["bribe", "ledger", "harl", "kestrel", "licence", "purse", "rent", "inquest", "fever", "frost", "letter"]) expect(said).not.toContain(word);
  });
});

describe("reading what a sorter and a blank page wrote", () => {
  it("reads groups, counted from 1, as positions counted from 0", () => {
    expect(readGroups('Here you go: {"groups":[[1,3],[2]]}', 3)).toEqual([[0, 2], [1]]);
  });

  it("makes a group of one for a number that was left out, and keeps a number where it was first put", () => {
    expect(readGroups('{"groups":[[1,2],[2,3]]}', 5)).toEqual([[0, 1], [2], [3], [4]]);
  });

  it("ignores numbers that are not on the list", () => {
    expect(readGroups('{"groups":[[0,1,9,"x"],[2]]}', 2)).toEqual([[0], [1]]);
  });

  it("gives nothing for an answer with no groups in it", () => {
    expect(readGroups("I could not sort these.", 4)).toBeNull();
    expect(readGroups('{"groups":"none"}', 4)).toBeNull();
    expect(readGroups('{"groups":[]}', 4)).toBeNull();
    expect(readGroups('{"groups":[[1,', 4)).toBeNull();
  });

  const ask: HeadAsk = { head: "evil", luck: "", scene: { place: "A yard", storyTime: "" }, present: ["Hanne Lund"], playerName: "Hanne Lund", recent: ["arrival"], pieces: [], passage: "" };

  it("keeps a blank page's idea, and takes an idea with no number as wanted", () => {
    expect(readBlank('{"ideas":[{"idea":"A cart loses a wheel in the lane.","kind":"accident"}]}', ask)).toEqual([{ text: "A cart loses a wheel in the lane.", beat: "accident", likely: 3 }]);
  });

  it("holds a blank page to the rules that need no piece", () => {
    const answer = JSON.stringify({
      ideas: [
        { idea: "A stranger walks in.", kind: "arrival", likely: 4 },
        { idea: "Hanne Lund decides to leave.", kind: "departure", likely: 4 },
        { idea: "", kind: "threat", likely: 4 },
        { idea: "Nothing much.", kind: "news", likely: 0 },
        { idea: "x".repeat(501), kind: "news", likely: 3 },
        { idea: "The well runs dry.", kind: "no such kind", likely: 9 },
      ],
    });
    // The story has just had an arrival, the second says what the player's character does, and the next three are empty, unwanted or too long.
    expect(readBlank(answer, ask)).toEqual([{ text: "The well runs dry.", beat: "other", likely: 5 }]);
  });

  it("draws one idea by its lots, and none from nothing", () => {
    const ideas = [{ likely: 1 }, { likely: 3 }];
    expect(pickOne(ideas, () => 0)).toBe(ideas[0]);
    expect(pickOne(ideas, () => 1)).toBe(ideas[1]);
    expect(pickOne(ideas, () => 3)).toBe(ideas[1]);
    expect(pickOne([], () => 0)).toBeNull();
  });

  it("shuffles every position exactly once", () => {
    let seed = 7;
    const dice = (n: number): number => (seed = (seed * 31 + 11) % 1009) % n;
    expect([...shuffled(12, dice)].sort((a, b) => a - b)).toEqual(Array.from({ length: 12 }, (_, i) => i));
    expect(shuffled(3, () => 0)).toEqual([1, 2, 0]);
  });

  it("uses no person from a shipped world or a test story in the sorter's rules", () => {
    for (const p of script.people) expect(SORT_RULES).not.toContain(p.name);
    expect(SORT_RULES).not.toMatch(/Nine Coins|Tallow Row|Greywater/);
  });
});

describe("counting repeats", () => {
  const idea = (side: CountedIdea["side"], text: string, beat: CountedIdea["beat"] = "other", piece = ""): CountedIdea => ({ side, head: "evil", luck: "", text, beat, piece });
  const run = (ideas: CountedIdea[], asks: number): CountRun => ({ asks, ideas, empty: { material: 0, blank: 0 }, thrownOut: { of: 0, out: 0 }, material: { knives: 0, cards: 0, notes: 0 } });

  it("counts an idea as a repeat when its own side already has that group", () => {
    const ideas = [idea("material", "a"), idea("material", "b"), idea("blank", "c"), idea("blank", "c"), idea("blank", "c")];
    expect(repeatsIn([[0], [1], [2, 3, 4]], ideas)).toEqual({ material: 0, blank: 2 });
  });

  it("does not count it against a side that the other side had the same idea", () => {
    const ideas = [idea("material", "a"), idea("blank", "a"), idea("material", "b"), idea("blank", "a")];
    expect(repeatsIn([[0, 1, 3], [2]], ideas)).toEqual({ material: 0, blank: 1 });
  });

  it("passes when material repeats a smaller share of its ideas, by the middle sorting", () => {
    const ideas = [...Array.from({ length: 4 }, (_, i) => idea("material", `m${i}`, i < 2 ? "threat" : "news", `p${i}`)), ...Array.from({ length: 4 }, () => idea("blank", "same", "arrival"))];
    const none = [[0], [1], [2], [3], [4, 5, 6, 7]];
    const one = [[0, 1], [2], [3], [4, 5, 6, 7]];
    const score = scoreCount(run(ideas, 4), [one, none, none, null]);
    expect(score.readings).toEqual([
      { material: 1, blank: 3 },
      { material: 0, blank: 3 },
      { material: 0, blank: 3 },
    ]);
    expect(score.repeats).toEqual({ material: 0, blank: 3 });
    expect(score.rate).toEqual({ material: 0, blank: 75 });
    expect(score.kinds).toEqual({ material: 2, blank: 1 });
    expect(score.pieces).toBe(4);
    expect(score.passed).toBe(true);
  });

  it("does not pass on a tie, or when the blank page did better", () => {
    const ideas = [idea("material", "a"), idea("material", "a"), idea("blank", "b"), idea("blank", "b")];
    expect(scoreCount(run(ideas, 2), [[[0, 1], [2, 3]]]).passed).toBe(false);
    expect(scoreCount(run(ideas, 2), [[[0, 1], [2], [3]]]).passed).toBe(false);
  });

  it("compares shares, so giving fewer ideas does not make a side look better", () => {
    // Material: 2 repeats in 3 ideas. Blank: 3 repeats in 8. Fewer repeats, but a far bigger share.
    const ideas = [...Array.from({ length: 3 }, () => idea("material", "m")), ...Array.from({ length: 4 }, () => idea("blank", "x")), ...Array.from({ length: 4 }, (_, i) => idea("blank", `y${i}`))];
    const score = scoreCount(run(ideas, 4), [sortByWords(ideas)]);
    expect(score.repeats).toEqual({ material: 2, blank: 3 });
    expect(score.enough).toBe(true);
    expect(score.passed).toBe(false);
  });

  it("does not pass when a side gave too few ideas, or no sorting could be read", () => {
    const ideas = [idea("material", "a"), idea("blank", "b"), idea("blank", "b"), idea("blank", "b"), idea("blank", "b")];
    const few = scoreCount(run(ideas, 4), [sortByWords(ideas)]);
    expect(few.enough).toBe(false);
    expect(few.passed).toBe(false);
    const full = [...Array.from({ length: 4 }, (_, i) => idea("material", `m${i}`)), ...Array.from({ length: 4 }, () => idea("blank", "b"))];
    expect(scoreCount(run(full, 4), [null, null]).passed).toBe(false);
    expect(scoreCount(run(full, 4), [sortByWords(full)]).passed).toBe(true);
  });

  it("hands the sorter one shuffled list with no word of which side wrote what, and reads its groups back in place", async () => {
    const ideas = [idea("material", "the mill floods"), idea("blank", "a stranger comes"), idea("material", "the rent falls due"), idea("blank", "a stranger comes")];
    let sent = "";
    let rules = "";
    // A sorter that groups lines that read the same.
    const sorter = async (r: string, text: string): Promise<string> => {
      rules = r;
      sent = text;
      const seen = new Map<string, number[]>();
      for (const m of text.matchAll(/^\[(\d+)\] (.+)$/gm)) seen.set(m[2]!, [...(seen.get(m[2]!) ?? []), Number(m[1])]);
      return JSON.stringify({ groups: [...seen.values()] });
    };
    const groups = await sortIdeas(sorter, ideas, (n) => n - 1);
    expect(rules).toBe(SORT_RULES);
    expect(sent.split("\n")).toHaveLength(4);
    expect(sent).not.toMatch(/material|blank/);
    expect(groups?.map((g) => [...g].sort()).sort()).toEqual([[0], [1, 3], [2]]);
    expect(repeatsIn(groups!, ideas)).toEqual({ material: 0, blank: 1 });
  });

  it("gives nothing when the sorter fails or cannot be read", async () => {
    const ideas = [idea("material", "a"), idea("blank", "b")];
    expect(await sortIdeas(async () => "no idea", ideas, () => 0)).toBeNull();
    expect(
      await sortIdeas(
        async () => {
          throw new Error("down");
        },
        ideas,
        () => 0,
      ),
    ).toBeNull();
  });
});

describe("the count test, played with the stand-in", () => {
  let t: TestApp;
  let run: CountRun;
  let sent: AiRequest[] = [];

  beforeAll(async () => {
    t = makeTestApp();
    t.connect({});
    // Heads awake, and dice that would have Chaos strike after the opening if anything let it.
    t.app.setTuning({ on: true });
    t.play.notes.headDice = () => 0;
    sent = [];
    watchRequests((req) => sent.push(req));
    let seed = 3;
    run = await askBoth(t.play, t.worlds, script, { asks: 20, dice: (n) => (seed = (seed * 37 + 17) % 10007) % n });
    watchRequests(null);
  }, 120_000);
  afterAll(() => t.cleanup());

  const label = (req: AiRequest): string => req.prompt.system[0]?.label ?? "";
  const text = (req: AiRequest): string => req.prompt.messages.flatMap((m) => m.parts.map((p) => p.text)).join("\n");

  it("asks each side 20 times: 10 for Evil and 10 for Chaos, with good and bad luck by turns", () => {
    expect(sent.filter((r) => label(r) === EVIL_RULES_LABEL)).toHaveLength(10);
    expect(sent.filter((r) => label(r) === CHAOS_RULES_LABEL)).toHaveLength(10);
    const blank = sent.filter((r) => label(r) === BLANK_RULES_LABEL);
    expect(blank).toHaveLength(20);
    expect(blank.filter((r) => text(r).includes("trouble that someone means"))).toHaveLength(10);
    expect(blank.filter((r) => text(r).includes("it is good luck"))).toHaveLength(5);
    expect(blank.filter((r) => text(r).includes("it is bad luck"))).toHaveLength(5);
    const chaos = sent.filter((r) => label(r) === CHAOS_RULES_LABEL);
    expect(chaos.filter((r) => text(r).includes("# This time\nGood luck."))).toHaveLength(5);
    expect(chaos.filter((r) => text(r).includes("# This time\nBad luck."))).toHaveLength(5);
  });

  it("plays no turn: the narrator writes the opening and nothing more", () => {
    expect(sent.filter((r) => label(r) === NARRATOR_RULES_LABEL)).toHaveLength(1);
  });

  it("shows both sides the same calm passage, and the blank page no piece at all", () => {
    for (const r of sent.filter((x) => [EVIL_RULES_LABEL, CHAOS_RULES_LABEL, BLANK_RULES_LABEL].includes(label(x)))) expect(text(r)).toContain(script.passage);
    for (const r of sent.filter((x) => label(x) === BLANK_RULES_LABEL)) {
      expect(text(r)).not.toContain("# The pieces");
      for (const k of script.knives) expect(text(r)).not.toContain(k.text);
      for (const c of script.cards) expect(text(r)).not.toContain(c.text);
      for (const f of script.facts) expect(text(r)).not.toContain(f);
    }
  });

  it("hands Evil up to five Knives and Chaos cards of the luck that fell, with pairs of notes", () => {
    for (const r of sent.filter((x) => label(x) === EVIL_RULES_LABEL)) {
      const pieces = [...text(r).matchAll(/^\[\d+\] (.+)$/gm)].map((m) => m[1]!);
      expect(pieces).toHaveLength(5);
      for (const p of pieces) expect(script.knives.some((k) => p === `About ${k.on}: ${k.text}`), p).toBe(true);
    }
    for (const r of sent.filter((x) => label(x) === CHAOS_RULES_LABEL)) {
      const luck = text(r).includes("# This time\nGood luck.") ? "good" : "bad";
      const pieces = [...text(r).matchAll(/^\[\d+\] (.+)$/gm)].map((m) => m[1]!);
      const cards = pieces.filter((p) => p.startsWith("Chance card: "));
      expect(cards).toHaveLength(3);
      for (const c of cards) expect(script.cards.find((x) => `Chance card: ${x.text}` === c)?.luck).toBe(luck);
      expect(pieces.filter((p) => p.startsWith("Two things that are both true: "))).toHaveLength(2);
    }
  });

  it("uses nothing up between asks, because every ask is the same scene over again", () => {
    const story = t.worlds.get(t.worlds.ids().find((id) => id.startsWith("greywater"))!)!;
    expect(story.rules.all.list("head_event", {})).toHaveLength(0);
    expect(story.rules.all.list("chaos_roll", {})).toHaveLength(0);
    // The heads were only kept out for as long as the test's own story took to open.
    expect(t.play.notes.headsAsleep).toBe(false);
  });

  it("gets one idea from every ask, each from material resting on a piece of the script", () => {
    expect(run.ideas.filter((x) => x.side === "material")).toHaveLength(20);
    expect(run.ideas.filter((x) => x.side === "blank")).toHaveLength(20);
    expect(run.empty).toEqual({ material: 0, blank: 0 });
    expect(run.material).toEqual({ knives: script.knives.length, cards: script.cards.length, notes: script.facts.length });
    for (const x of run.ideas.filter((i) => i.side === "material")) expect(x.piece).not.toBe("");
    for (const x of run.ideas.filter((i) => i.side === "blank")) expect(x.piece).toBe("");
  });

  it("catches the blank page saying the same thing every time, and material saying it less", () => {
    const score = scoreCount(run, [sortByWords(run.ideas)]);
    expect(score.repeats.blank).toBe(19);
    expect(score.repeats.material).toBeLessThan(19);
    expect(score.pieces).toBe(20 - score.repeats.material);
    expect(score.passed).toBe(true);
  });
});

describe("the blind replay, played with the stand-in", () => {
  let t: TestApp;
  let pair: BlindPair;
  let sent: { label: string; all: string }[] = [];

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    t.play.notes.headDice = steady;
    sent = [];
    watchRequests((req) => sent.push({ label: req.prompt.system[0]?.label ?? "", all: req.prompt.messages.flatMap((m) => m.parts.map((p) => p.text)).join("\n") }));
  });
  afterEach(() => {
    watchRequests(null);
    t.cleanup();
  });

  const play = async (dice: (n: number) => number): Promise<void> => {
    pair = await playBlind(t.play, t.worlds, t.app, script, { standIn: true, dice });
  };

  it("plays the same ten lines twice, in worlds of their own, and lets the dice say which is A", async () => {
    await play(() => 1);
    expect(pair.sides.map((s) => s.heads)).toEqual([false, true]);
    for (const side of pair.sides) {
      expect(side.turns.map((x) => x.say)).toEqual(lines.map((l) => l.say));
      expect(side.turns.every((x) => x.reply.trim() !== "" && !x.failed)).toBe(true);
      expect(side.opening.trim()).not.toBe("");
    }
    expect(t.worlds.ids().filter((id) => id.startsWith("greywater"))).toHaveLength(2);
    await play(() => 0);
    expect(pair.sides.map((s) => s.heads)).toEqual([true, false]);
  }, 120_000);

  it("hands the narrator something only where the heads are awake", async () => {
    await play(() => 0);
    const [on, off] = pair.sides;
    expect(off.events).toEqual([]);
    expect(off.turns.some((x) => x.reply.includes("(Stand-in head)"))).toBe(false);

    // Calm from the opening on: Evil has its points after four replies, so what it chose goes with the reply to line 4.
    expect(on.events).toHaveLength(1);
    const event = on.events[0]!;
    expect(event).toMatchObject({ head: "evil", line: 4, state: "shown" });
    expect(script.knives.some((k) => event.piece === `About ${k.on}: ${k.text}`)).toBe(true);
    expect(on.turns[3]!.reply).toContain(event.idea);
    expect(on.turns.filter((x) => x.reply.includes("(Stand-in head)"))).toHaveLength(1);
    expect(event.quote).not.toBe("");
    expect(replayCounts(pair)).toEqual({ acted: 1, shown: 1, placed: 1, failed: 0, turns: 10 });

    // The narrator was told once, and no head was asked to think while they slept.
    const told = sent.filter((r) => r.label === NARRATOR_RULES_LABEL && r.all.includes("<happens>"));
    expect(told).toHaveLength(1);
    expect(sent.filter((r) => r.label === EVIL_RULES_LABEL || r.label === CHAOS_RULES_LABEL)).toHaveLength(1);
  }, 120_000);

  it("leaves the heads as the replay last set them, in the test's own settings and nowhere else", async () => {
    await play(() => 0);
    expect(t.app.getTuning()).toEqual({ ...REPLAY_TUNING, on: false });
  }, 120_000);

  it("saves one page with both tellings, and the answer out of plain sight until a choice is made", async () => {
    await play(() => 1);
    const page = blindPage(pair);
    const sealed = sealKey(pair);
    expect(openKey(sealed)).toEqual({ awake: "B", events: pair.sides[1].events });

    // Both tellings are on the page, as data and never as markup.
    const data = JSON.parse(/<script type="application\/json" id="stories">([\s\S]*?)<\/script>/.exec(page)![1]!) as { opening: string; turns: { say: string; reply: string }[] }[];
    expect(data).toHaveLength(2);
    expect(data[0]!.turns.map((x) => x.reply)).toEqual(pair.sides[0].turns.map((x) => x.reply));
    expect(data[1]!.turns.map((x) => x.reply)).toEqual(pair.sides[1].turns.map((x) => x.reply));
    expect(data[0]!.opening).toBe(pair.sides[0].opening);

    // Outside the tellings themselves, nothing readable says which had the heads awake or what they did.
    const rest = page.replace(/<script type="application\/json" id="stories">[\s\S]*?<\/script>/, "");
    expect(rest).toContain(sealed);
    expect(rest).not.toContain(pair.sides[1].events[0]!.piece);
    expect(rest).not.toMatch(/"awake"|"heads":\s*(true|false)/);
    expect(page).not.toMatch(/https?:\/\//);
  }, 120_000);

  it("cannot be broken out of by what a story wrote", () => {
    const nasty: BlindPair = {
      title: 'A "title" </script><script>alert(1)</script>',
      about: "<b>Somewhere</b>",
      sides: [
        { heads: true, opening: "</script><img src=x onerror=alert(1)>", turns: [{ say: "<i>say</i>", reply: "</script>\u2028<script>alert(2)</script>", failed: false }], events: [] },
        { heads: false, opening: "", turns: [{ say: "say", reply: "lost", failed: true }], events: [] },
      ],
    };
    const page = blindPage(nasty);
    // The page's own two script blocks and nothing more: whatever the story wrote stays inside them as text.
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
