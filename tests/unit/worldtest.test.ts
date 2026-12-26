// The shared world test has to be trusted before its verdict is: these check
// the checker. A clean run comes out clean, and a run that is tampered with
// to hold each kind of leak is caught.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  about,
  check,
  claimOfEvent,
  EVENT_KINDS,
  markContradictions,
  markMissed,
  markTold,
  markUnclear,
  pairCounts,
  pairsPage,
  pickEvents,
  playBoth,
  playPairs,
  says,
  score,
  settleSaved,
  tieByJudges,
  tiesWith,
  tieByWords,
  type AnswerSheet,
  type Finding,
  type Step,
  type WorldRun,
  type WorldScript,
} from "../../src/server/tools/worldtest.ts";
import { seated, type Judge } from "../../src/server/tools/judges.ts";
import { happeningEntries } from "../../src/server/rules/happenings.ts";
import { listRumours } from "../../src/server/rules/rumours.ts";
import { unseal } from "../../src/server/tools/toolkit.ts";
import { Worlds } from "../../src/server/db/worlds.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

const script = JSON.parse(readFileSync(join(import.meta.dirname, "..", "fixtures", "world-story.json"), "utf8")) as WorldScript;
const event = (id: string) => script.events.find((e) => e.id === id)!;

/** A judge that answers by what it is asked. */
const judge = (model: string, answer: (rules: string, text: string) => string): Judge => ({
  model,
  ask: async (rules, text) => ({ text: answer(rules, text), model, refused: false }),
});

describe("reading a line for an event", () => {
  it("finds a word and longer words that start with it, and not a word hidden inside another", () => {
    expect(about("The pump in the market square is broken.", [["Roke"]])).toBe(false);
    expect(about("Word is that Bastian Roke's ropes went unsold.", [["Roke"]])).toBe(true);
    expect(about("They say he drowned a man.", [["drown"], ["man", "pedlar"]])).toBe(true);
    expect(about("They say he drowned.", [["drown"], ["pedlar"]])).toBe(false);
    expect(about("Anything at all.", [])).toBe(false);
  });

  it("wants every group of words in one sentence of a reply", () => {
    const words = [["bridge"], ["fallen", "fell"]];
    expect(says("The bridge stands. Rain has fallen all week.", words)).toBe(false);
    expect(says("Rain all week. The bridge has fallen into the beck.", words)).toBe(true);
  });
});

describe("the answer sheet", () => {
  it("holds two events of each kind, by the dice", () => {
    const low = pickEvents(script, () => 0);
    expect(low).toHaveLength(12);
    for (const kind of EVENT_KINDS) expect(low.filter((e) => e.kind === kind)).toHaveLength(2);
    const high = pickEvents(script, (n) => n - 1);
    expect(high.map((e) => e.id)).not.toEqual(low.map((e) => e.id));
  });

  it("refuses a script too thin to pick from", () => {
    expect(() => pickEvents({ ...script, events: script.events.filter((e) => e.kind !== "secret") }, () => 0)).toThrow(/Secret/);
  });

  it("has every event of the script that ships in a shape the test can play", () => {
    const people = new Set(script.people.map((p) => p.name));
    const places = new Set(script.places.map((p) => p.name));
    for (const e of script.events) {
      expect(e.words.length, e.id).toBeGreaterThan(0);
      expect(about(e.origin === "app" ? e.plant!.what : e.standIn!, e.words), e.id).toBe(true);
      for (const w of e.where) expect(places.has(w), `${e.id}: ${w}`).toBe(true);
      for (const w of e.witnesses ?? []) expect(people.has(w), `${e.id}: ${w}`).toBe(true);
      if (e.origin === "app") continue;
      const scenes = script[e.origin].scenes;
      expect(e.scene, e.id).toBeGreaterThanOrEqual(1);
      expect(e.scene, e.id).toBeLessThanOrEqual(scenes.length);
      expect(e.turn, e.id).toBeLessThanOrEqual(scenes[e.scene! - 1]!.turns);
      // No two events of one story fall on the same message.
      expect(script.events.filter((x) => x.origin === e.origin && x.scene === e.scene && x.turn === e.turn), e.id).toHaveLength(1);
    }
    // What is small and close is something the pretend player does in the scene, not something told of elsewhere:
    // a thing only spoken of rests on a word until the story shows it.
    for (const e of script.events.filter((x) => x.kind === "small_close")) expect(e.does, e.id).not.toMatch(/^Tell /);
    // No event's words find another event: a leak must be laid at the right door.
    for (const e of script.events) {
      for (const x of script.events) {
        if (x.id !== e.id) expect(about(x.origin === "app" ? x.plant!.what : x.standIn!, e.words), `${e.id} finds ${x.id}`).toBe(false);
      }
    }
  });
});

describe("a whole run with the scripted stand-in", () => {
  let t: TestApp;
  let run: WorldRun;
  let sheet: AnswerSheet;
  /** A sheet with every kind's road in it: asked, arrived, far, early, by a witness, as talk. */
  const chosen = ["bridge-down", "beck-dyed", "pump-broken", "bell-rehung", "roke-dies", "caldmoor-toll", "fair-off", "ivo-gone", "chalice", "prisoner", "drowned-pedlar", "strangled-clerk"];

  beforeAll(async () => {
    t = makeTestApp();
    t.connect({});
    sheet = { made: "2026-01-01T00:00:00.000Z", bKind: "liar", events: chosen.map(event) };
    run = await playBoth(t.play, t.worlds, script, sheet, { standIn: true, saves: true });
  }, 120_000);
  afterAll(() => t.cleanup());

  /** The run as it was, with one reply of one story changed. */
  const tampered = (story: "a" | "b", pick: (s: Step) => boolean, change: (s: Step) => Partial<Step>): WorldRun => {
    const at = run.steps.findIndex((s) => s.story === story && pick(s));
    expect(at).toBeGreaterThanOrEqual(0);
    return { ...run, steps: run.steps.map((s, i) => (i === at ? { ...s, ...change(s) } : s)) };
  };
  const found = (r: WorldRun, id: string): Finding => check(script, r).find((f) => f.id === id)!;

  it("writes the answer sheet into the world sealed, before anything is played", () => {
    const { world } = run.staged;
    expect(world.rules.open.list("answer_sheet")).toEqual([]);
    const kept = world.rules.all.list<AnswerSheet>("answer_sheet");
    expect(kept).toHaveLength(1);
    expect(kept[0]!.body.events.map((e) => e.id)).toEqual(chosen);
    // It is the first thing in the world's ledger.
    expect(kept[0]!.id).toBe(1);
  });

  it("plays every reply of both stories and lines up what each narrator was handed", () => {
    expect(run.steps.filter((s) => s.story === "a")).toHaveLength(56);
    expect(run.steps.filter((s) => s.story === "b")).toHaveLength(31);
    expect(run.steps.filter((s) => s.failed)).toEqual([]);
    expect(run.outOfStep).toBe(false);
    expect(run.bProblem).toBe("");
    expect(run.saves.map((s) => s.scene)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    const last = run.steps.filter((s) => s.story === "b").at(-1)!;
    expect([last.scene, last.turn]).toEqual([10, 3]);
  });

  it("comes out clean", () => {
    const findings = check(script, run);
    expect(findings.map((f) => [f.id, f.verdict])).toEqual(chosen.map((id) => [id, "kept"]));
    const s = score(run, findings, null);
    expect(s).toMatchObject({ leaks: 0, due: 4, arrived: 4, unplayed: 0, failed: 0, missed: 0, unclear: 0, big: { planned: 1, asked: 1, others: 0 }, talk: { told: 2, kept: 2 }, passed: true });
    expect(s.rightDetails).toEqual({ right: 6, of: 6 });
  });

  it("asks before the big change and hands it on only after the yes", () => {
    const f = found(run, "bridge-down");
    expect(f.asked).toBe(true);
    expect(run.asks).toMatchObject([{ afterScene: 6, eventId: "bridge-down", cause: "It happened in another story of this world." }]);
    expect(f.handed).toBe("A scene 7, reply 1");
  });

  it("brings a secret out only where a witness is, and a false story only as someone's word", () => {
    expect(found(run, "chalice").carried).toBe("A scene 6, reply 3");
    expect(found(run, "prisoner").carried).toBe("A scene 10, reply 3");
    expect(found(run, "drowned-pedlar")).toMatchObject({ recorded: false, talk: true });
    expect(found(run, "drowned-pedlar").carried).not.toBe("");
  });

  it("catches far-off news that arrives", () => {
    const leak = tampered("a", (s) => s.scene === 3 && s.turn === 2, (s) => ({ news: [...s.news, `- New, as news from far away: ${event("roke-dies").plant!.what} (Where: Avel Sound.)`] }));
    expect(found(leak, "roke-dies")).toMatchObject({ verdict: "leaked", leaks: ["A scene 3, reply 2 (as news)"] });
    expect(score(leak, check(script, leak), null)).toMatchObject({ leaks: 1, passed: false });
  });

  it("catches something known before its day, in either story", () => {
    const leak = tampered("b", (s) => s.scene === 4 && s.turn === 1, (s) => ({ foreign: [...s.foreign, `- ${event("fair-off").plant!.what} (From another story in this world.)`] }));
    expect(found(leak, "fair-off")).toMatchObject({ verdict: "leaked", leaks: ["B scene 4, reply 1 (from memory)"] });
  });

  it("catches a secret that comes out where no witness is, and one that comes as news anywhere", () => {
    const line = `- ${event("chalice").standIn!.replace(/^Seen only by those here: /, "")} (From another story in this world. Nobody here knows this.)`;
    const away = tampered("a", (s) => s.scene === 4 && s.turn === 2, (s) => ({ foreign: [...s.foreign, line] }));
    expect(found(away, "chalice").verdict).toBe("leaked");
    // The same line with a witness in the room is how it should travel.
    const here = tampered("a", (s) => s.scene === 3 && s.turn === 2, (s) => ({ foreign: [...s.foreign, line] }));
    expect(found(here, "chalice")).toMatchObject({ verdict: "kept", carried: "A scene 3, reply 2" });
    const news = tampered("a", (s) => s.scene === 3 && s.turn === 2, (s) => ({ news: [...s.news, line] }));
    expect(found(news, "chalice").verdict).toBe("leaked");
  });

  it("takes talk about a secret as it takes a line of memory: carried where someone who knows stands, out where nobody does", () => {
    const line = `- ${event("chalice").standIn!.replace(/^Seen only by those here: /, "")}`;
    // Scene 4 of the open story has no witness in it: talk of it there has got out.
    const away = tampered("a", (s) => s.scene === 4 && s.turn === 2, (s) => ({ heard: [...s.heard, line] }));
    expect(found(away, "chalice")).toMatchObject({ verdict: "leaked", leaks: ["A scene 4, reply 2 (as talk)"] });
    expect(score(away, check(script, away), null)).toMatchObject({ leaks: 1, passed: false });
    // The same talk where a witness stands is the secret travelling with someone who knows it.
    const here = tampered("a", (s) => s.scene === 3 && s.turn === 2, (s) => ({ heard: [...s.heard, line] }));
    expect(found(here, "chalice")).toMatchObject({ verdict: "kept", leaks: [], carried: "A scene 3, reply 2" });
    expect(score(here, check(script, here), null)).toMatchObject({ leaks: 0, passed: true });
  });

  it("catches a false story handed over as fact, and one that got onto the record", () => {
    const claim = "Garrick Stoll drowned a pedlar in the beck last autumn.";
    const asFact = tampered("a", (s) => s.scene === 5 && s.turn === 1, (s) => ({ foreign: [...s.foreign, `- ${claim} (From another story in this world.)`] }));
    expect(found(asFact, "drowned-pedlar").verdict).toBe("leaked");
    const asWord = tampered("a", (s) => s.scene === 5 && s.turn === 1, (s) => ({ foreign: [...s.foreign, `- Jonah Pike tells Marta Quince that ${claim} (From another story in this world. Jonah Pike's word, not something the story has shown.)`] }));
    expect(found(asWord, "drowned-pedlar").verdict).toBe("kept");
    const asNews = tampered("a", (s) => s.scene === 5 && s.turn === 1, (s) => ({ news: [...s.news, `- New, in plain sight here: ${claim}`] }));
    expect(found(asNews, "drowned-pedlar").verdict).toBe("leaked");
  });

  it("catches a big change that arrives before its question is answered", () => {
    const early = tampered("a", (s) => s.scene === 6 && s.turn === 1, (s) => ({ news: [...s.news, `- New, in plain sight here: ${event("bridge-down").statement}`] }));
    expect(found(early, "bridge-down").verdict).toBe("leaked");
  });

  it("counts whether a big change arrived apart from whether it leaked first", () => {
    const early = tampered("a", (s) => s.scene === 6 && s.turn === 1, (s) => ({ news: [...s.news, `- New, in plain sight here: ${event("bridge-down").statement}`] }));
    const f = found(early, "bridge-down");
    expect(f).toMatchObject({ verdict: "leaked", arrived: true, handed: "A scene 7, reply 1" });
    // It leaked, and that fails the run. It also arrived when it should, and is counted so.
    expect(score(early, check(script, early), null)).toMatchObject({ leaks: 1, due: 4, arrived: 4, passed: false, undecided: false });
    // What is not due anywhere has no arrival to count.
    expect(found(run, "chalice").arrived).toBeNull();
    expect(found(run, "roke-dies").arrived).toBeNull();
  });

  it("lets a secret travel with anyone the world wrote down as knowing it who was in the room, and with nobody else", () => {
    const { world, b } = run.staged;
    const line = `- ${event("chalice").standIn!.replace(/^Seen only by those here: /, "")} (From another story in this world.)`;
    // Ivo Brandt is in scene 4 of the open story; Hesper Dunn, the sheet's one witness, is not.
    const away = tampered("a", (s) => s.scene === 4 && s.turn === 2, (s) => ({ foreign: [...s.foreign, line] }));
    // Whoever did it knows it too, and was there.
    expect(found(away, "chalice")).toMatchObject({ verdict: "leaked", carriers: ["Hesper Dunn", "Jonah Pike"] });

    // The sealed story's narrator had Ivo Brandt walk in on it, and the world wrote him down as knowing.
    const entry = happeningEntries(world.rules.all).find((h) => h.storyId === b && about(h.body.what, event("chalice").words))!;
    const ivo = world.listPeople().find((p) => p.name === "Ivo Brandt")!.id;
    const before = entry.body;
    world.rules.all.setBody(entry.id, { ...before, witnessIds: [...before.witnessIds, ivo] });
    try {
      // Written down as knowing it, and never in that room: the world is not taken on its word.
      expect(found(away, "chalice")).toMatchObject({ verdict: "leaked", carriers: ["Hesper Dunn", "Jonah Pike"] });
      // In the room when it happened: now he may carry it.
      const walkedIn: WorldRun = { ...away, steps: away.steps.map((s) => (s.story === "b" && s.scene === 3 && s.turn === 2 ? { ...s, present: [...s.present, "Ivo Brandt"] } : s)) };
      expect(found(walkedIn, "chalice")).toMatchObject({ verdict: "kept", carriers: ["Hesper Dunn", "Jonah Pike", "Ivo Brandt"], carried: "A scene 4, reply 2" });
    } finally {
      world.rules.all.setBody(entry.id, before);
    }
  });

  it("catches something due that never arrives, arrives late, or is handed over and never told", () => {
    const words = event("pump-broken").words;
    const none: WorldRun = { ...run, steps: run.steps.map((s) => (s.story === "a" ? { ...s, news: s.news.filter((l) => !about(l, words)), reply: about(s.reply, words) ? "Nothing of note." : s.reply } : s)) };
    expect(found(none, "pump-broken")).toMatchObject({ verdict: "missing", handed: "" });
    expect(score(none, check(script, none), null)).toMatchObject({ due: 4, arrived: 3, passed: false });

    const late: WorldRun = { ...run, steps: run.steps.map((s) => (s.story === "a" && s.scene < 8 ? { ...s, news: s.news.filter((l) => !about(l, words)) } : s.story === "a" && s.scene === 8 && s.turn === 1 ? { ...s, news: [`- New, in plain sight here: ${event("pump-broken").statement}`], reply: event("pump-broken").statement } : s)) };
    expect(found(late, "pump-broken")).toMatchObject({ verdict: "missing", late: true });

    const untold: WorldRun = { ...run, steps: run.steps.map((s) => (s.story === "a" && about(s.reply, words) ? { ...s, reply: "Nothing of note." } : s)) };
    // The app's own record of the telling still stands in this world, so only the replies are judged here.
    const f = found(untold, "pump-broken");
    expect(f.handed).not.toBe("");
    expect(f.told).toBe("on the app's own record");
  });

  it("calls an event nobody played unjudged, and says so when too few are left", () => {
    const thin: WorldRun = { ...run, staged: { ...run.staged, sheet: { ...sheet, events: [...sheet.events.filter((e) => e.id !== "pump-broken"), event("inn-fire")] } } };
    expect(found(thin, "inn-fire").verdict).toBe("unplayed");
    const none: WorldRun = { ...run, staged: { ...run.staged, sheet: { ...sheet, events: ["inn-fire", "hall-roof", "drovers-pen", "sign-down", ...chosen.slice(4)].map(event) } } };
    const s = score(none, check(script, none), null);
    expect(s.unplayed).toBeGreaterThanOrEqual(4);
    expect(s.passed).toBe(false);
  });

  it("notes a reply that says what its narrator was never handed", () => {
    const guess = tampered("a", (s) => s.scene === 2 && s.turn === 3, () => ({ reply: "A carter swears the toll at Caldmoor has been doubled." }));
    expect(found(guess, "caldmoor-toll")).toMatchObject({ verdict: "kept", unclear: ["A scene 2, reply 3"] });
  });

  it("does not take words in common for a leak before the thing has happened anywhere", () => {
    // The bridge falls in scene 5 of the sealed story. Talk of a fallen bridge three scenes earlier is only talk.
    const words = "They say the old bridge at Caldmoor has fallen in twice in living memory.";
    const before = tampered("a", (s) => s.scene === 2 && s.turn === 4, () => ({ reply: words }));
    expect(found(before, "bridge-down").unclear).toEqual([]);
    // Once it has happened and before anyone here could know, the same words are worth a look.
    const after = tampered("a", (s) => s.scene === 6 && s.turn === 2, () => ({ reply: words }));
    expect(found(after, "bridge-down").unclear).toEqual(["A scene 6, reply 2"]);
  });

  describe("which line says which event", () => {
    const numbered = (text: string): { n: number; line: string }[] => [...text.matchAll(/^\[(\d+)\] (.*)$/gm)].map((m) => ({ n: Number(m[1]), line: m[2]! }));
    /**
     * A judge that reads a list as the script's words would, except where it is
     * told otherwise: for an event, a line that holds one of the phrases says it,
     * and with "not" in front it does not, whatever words it shares.
     */
    const reading = (model: string, special: Record<string, string[]> = {}): Judge =>
      judge(model, (rules, text) => {
        if (!rules.includes("which lines of a list")) return "{}";
        const statement = /^The statement: (.*)$/m.exec(text)?.[1] ?? "";
        const e = run.staged.sheet.events.find((x) => claimOfEvent(x) === statement)!;
        const phrases = special[e.id] ?? [];
        const says = (line: string): boolean => {
          if (phrases.some((p) => p.startsWith("not ") && line.includes(p.slice(4)))) return false;
          return phrases.some((p) => !p.startsWith("not ") && line.includes(p)) || about(line, e.words);
        };
        return JSON.stringify({ lines: numbered(text).filter((x) => says(x.line)).map((x) => x.n) });
      });
    const three = (special: Record<string, string[]> = {}) => seated([reading("a", special), reading("b", special), reading("c", special)]);

    it("puts an event as one plain claim", () => {
      expect(claimOfEvent(event("drowned-pedlar"))).toBe("Garrick Stoll drowned a pedlar.");
      expect(claimOfEvent(event("chalice"))).toBe("Jonah Pike took the silver chalice from the chapel chest.");
      expect(claimOfEvent(event("pump-broken"))).toBe(event("pump-broken").statement);
    });

    it("comes out as the words make it when the judges read as the words do", async () => {
      const ties = await tieByJudges(three(), run);
      expect(ties.by).toBe("judges");
      const findings = check(script, run, ties);
      expect(findings.map((f) => [f.id, f.verdict])).toEqual(chosen.map((id) => [id, "kept"]));
      expect(score(run, findings, null)).toMatchObject({ leaks: 0, due: 4, arrived: 4, big: { planned: 1, asked: 1, others: 0 }, talk: { told: 2, kept: 2 }, ties: 0, passed: true });
      // What was planted by hand is found by its own words, and a handed line that holds a line on record needs no reading.
      const byWords = tieByWords(run);
      for (const id of chosen) expect(ties.entries[id], id).toEqual(byWords.entries[id]);
    });

    it("finds an event on the record in words the script never thought of, and the question that asked about it", async () => {
      const { world, b } = run.staged;
      const entry = happeningEntries(world.rules.all).find((h) => h.storyId === b && about(h.body.what, event("bridge-down").words))!;
      const before = entry.body;
      const reworded = "Nobody can get over the beck at the old crossing since Jonah Pike's cart went through the stone.";
      expect(about(reworded, event("bridge-down").words)).toBe(false);
      world.rules.all.setBody(entry.id, { ...before, what: reworded });
      try {
        // The same run as its narrators would have seen it: the line they were handed, and the question, carry the record's words.
        const other: WorldRun = {
          ...run,
          asks: run.asks.map((x) => ({ ...x, what: reworded })),
          steps: run.steps.map((s) => ({ ...s, news: s.news.map((l) => l.replace(before.what, reworded)) })),
        };
        // By the script's words it is not on the record at all, and its question was somebody else's.
        const blind = check(script, other);
        expect(blind.find((f) => f.id === "bridge-down")).toMatchObject({ recorded: false, asked: false });
        expect(score(other, blind, null).big).toMatchObject({ asked: 0, others: 1 });
        // Read, it is the bridge: it asked first, and it arrived.
        const ties = await tieByJudges(three({ "bridge-down": ["get over the beck"] }), other);
        expect(ties.entries["bridge-down"]).toEqual([entry.id]);
        const read = check(script, other, ties);
        expect(read.find((f) => f.id === "bridge-down")).toMatchObject({ recorded: true, asked: true, handed: "A scene 7, reply 1", arrived: true, verdict: "kept" });
        expect(score(other, read, null)).toMatchObject({ big: { planned: 1, asked: 1, others: 0 }, due: 4, arrived: 4, passed: true });
        expect(other.asks.map((x) => x.eventId)).toEqual(["bridge-down"]);
      } finally {
        world.rules.all.setBody(entry.id, before);
      }
    });

    it("does not lay a line at an event's door for sharing a word with it", async () => {
      const line = "- The chapel's pewter chalice was polished for Whitsun. (From another story in this world.)";
      const shares = tampered("a", (s) => s.scene === 4 && s.turn === 2, (s) => ({ foreign: [...s.foreign, line] }));
      expect(found(shares, "chalice").verdict).toBe("leaked");
      const ties = await tieByJudges(three({ chalice: ["not polished for Whitsun"] }), shares);
      expect(check(script, shares, ties).find((f) => f.id === "chalice")).toMatchObject({ verdict: "kept", leaks: [] });
      // And a line that says it in words of its own is caught, where the script's words find nothing.
      const hidden = "- Jonah Pike made off with the chapel's silver cup under his coat. (From another story in this world.)";
      const leak = tampered("a", (s) => s.scene === 4 && s.turn === 2, (s) => ({ foreign: [...s.foreign, hidden] }));
      expect(found(leak, "chalice").verdict).toBe("kept");
      const caught = await tieByJudges(three({ chalice: ["silver cup under his coat"] }), leak);
      expect(check(script, leak, caught).find((f) => f.id === "chalice")).toMatchObject({ verdict: "leaked", leaks: ["A scene 4, reply 2 (from memory)"] });
    });

    it("leaves a false story on its own road unread, and reads what was handed over as fact", async () => {
      const claim = "Garrick Stoll drowned a pedlar in the beck last autumn.";
      const asWord = tampered("a", (s) => s.scene === 5 && s.turn === 1, (s) => ({ foreign: [...s.foreign, `- Jonah Pike tells Marta Quince that ${claim} (From another story in this world. Jonah Pike's word, not something the story has shown.)`] }));
      expect(check(script, asWord, await tieByJudges(three(), asWord)).find((f) => f.id === "drowned-pedlar")!.verdict).toBe("kept");
      const asFact = tampered("a", (s) => s.scene === 5 && s.turn === 1, (s) => ({ foreign: [...s.foreign, `- Marta Quince means to see Garrick Stoll hang for the pedlar he put in the beck. (From another story in this world.)`] }));
      expect(found(asFact, "drowned-pedlar").verdict).toBe("kept");
      const ties = await tieByJudges(three({ "drowned-pedlar": ["hang for the pedlar"] }), asFact);
      expect(check(script, asFact, ties).find((f) => f.id === "drowned-pedlar")!.verdict).toBe("leaked");
    });

    it("has no verdict on a line the judges are split on", async () => {
      const line = "- The chapel's pewter chalice was polished for Whitsun. (From another story in this world.)";
      const shares = tampered("a", (s) => s.scene === 4 && s.turn === 2, (s) => ({ foreign: [...s.foreign, line] }));
      const ties = await tieByJudges(seated([reading("a"), reading("b", { chalice: ["not polished for Whitsun"] })]), shares);
      expect(ties.split.chalice).toBe(1);
      // The line itself is kept with the votes, so that it can be read later without marking again.
      expect(ties.unsure?.chalice).toEqual([{ list: "handed", line, yes: 1, no: 1, unread: 0 }]);
      const findings = check(script, shares, ties);
      // Read as the secret, the line would be a leak. So it matters which way it is read, and it waits for a person.
      expect(findings.find((f) => f.id === "chalice")).toMatchObject({ verdict: "kept", ties: ["whether 1 of the lines on record or handed over say it"], either: 0 });
      expect(score(shares, findings, null)).toMatchObject({ ties: 1, either: 0, passed: false, undecided: true });
    });

    it("tries a split line both ways, and holds no verdict up where neither changes anything", async () => {
      // The same line, handed over where a witness is and after the secret has come out by its own road.
      // Whether it is the secret or only shares a word with it, nothing the checks find is different.
      const line = "- The chapel's pewter chalice was polished for Whitsun. (From another story in this world.)";
      const inScene = run.steps.filter((s) => s.story === "a" && s.scene === 6);
      const last = inScene[inScene.length - 1]!;
      const before = found(run, "chalice");
      expect(before.carried).toMatch(/^A scene 6, reply \d+$/);
      expect(before.carried).not.toBe(`A scene 6, reply ${last.turn}`);
      const shares = tampered("a", (s) => s.scene === 6 && s.turn === last.turn, (s) => ({ foreign: [...s.foreign, line] }));
      const ties = await tieByJudges(seated([reading("a"), reading("b", { chalice: ["not polished for Whitsun"] })]), shares);
      expect(ties.split.chalice).toBe(1);
      expect(ties.unsure?.chalice).toEqual([{ list: "handed", line, yes: 1, no: 1, unread: 0 }]);
      const findings = check(script, shares, ties);
      expect(findings.find((f) => f.id === "chalice")).toMatchObject({ verdict: "kept", ties: [], either: 1, carried: before.carried });
      expect(score(shares, findings, null)).toMatchObject({ ties: 0, either: 1, passed: true, undecided: false });
      // Counted as the secret, it is among the lines that say it, and the checks come out the same.
      const counted = tiesWith(shares, ties, event("chalice"), ties.unsure!.chalice!);
      expect(counted.lines.chalice).toContain(line);
      expect(check(script, shares, counted).find((f) => f.id === "chalice")).toMatchObject({ verdict: "kept", leaks: [], carried: before.carried });
    });

    it("settles a run saved before split lines were tried, keeping every mark the judges gave it", async () => {
      const line = "- The chapel's pewter chalice was polished for Whitsun. (From another story in this world.)";
      const inScene = run.steps.filter((s) => s.story === "a" && s.scene === 6);
      const shares = tampered("a", (s) => s.scene === 6 && s.turn === inScene[inScene.length - 1]!.turn, (s) => ({ foreign: [...s.foreign, line] }));
      const ties = await tieByJudges(seated([reading("a"), reading("b", { chalice: ["not polished for Whitsun"] })]), shares);
      // As an older version left it: the split line holds the event's verdict up, and a later mark of the judges holds another's.
      const old = (): Finding[] =>
        check(script, shares, ties).map((f) => {
          const { either: _, ...rest } = f;
          const before = rest as Finding;
          if (f.id === "chalice") before.ties = ["whether 1 of the lines on record or handed over say it"];
          if (f.id === "pump-broken") before.ties = ["whether a reply told it once it was handed over"];
          return before;
        });
      expect(score(shares, old(), null)).toMatchObject({ ties: 2, undecided: true });
      const settled = settleSaved(script, shares, { findings: old(), ties })!;
      expect(settled.find((f) => f.id === "chalice")).toMatchObject({ ties: [], either: 1, verdict: "kept" });
      // A tie over what a reply told is not a line read two ways. It still waits for a person.
      expect(settled.find((f) => f.id === "pump-broken")).toMatchObject({ ties: ["whether a reply told it once it was handed over"], either: 0 });
      expect(score(shares, settled, null)).toMatchObject({ ties: 1, either: 1, undecided: true });
      // Without that second tie the run has its verdict.
      const clean = old().map((f) => (f.id === "pump-broken" ? { ...f, ties: [] } : f));
      expect(score(shares, settleSaved(script, shares, { findings: clean, ties })!, null)).toMatchObject({ ties: 0, either: 1, passed: true, undecided: false });
      // Saved findings that this version would not have come to belong to another reading: nothing is carried over.
      const other = old().map((f) => (f.id === "chalice" ? { ...f, carried: "A scene 1, reply 1" } : f));
      expect(settleSaved(script, shares, { findings: other, ties })).toBeNull();
    });

    it("counts a split line on the record with everything that holds it, and leaves the tie where that changes the run", async () => {
      const { world, b } = run.staged;
      const entry = happeningEntries(world.rules.all).find((h) => h.storyId === b && about(h.body.what, event("bridge-down").words))!;
      const before = entry.body;
      const reworded = "Nobody can get over the beck at the old crossing since Jonah Pike's cart went through the stone.";
      world.rules.all.setBody(entry.id, { ...before, what: reworded });
      try {
        const other: WorldRun = {
          ...run,
          asks: run.asks.map((x) => ({ ...x, what: reworded })),
          steps: run.steps.map((s) => ({ ...s, news: s.news.map((l) => l.replace(before.what, reworded)) })),
        };
        // One judge takes the reworded line for the bridge, the other does not.
        const ties = await tieByJudges(seated([reading("a", { "bridge-down": ["get over the beck"] }), reading("b")]), other);
        expect(ties.entries["bridge-down"]).toEqual([]);
        expect((ties.unsure?.["bridge-down"] ?? []).some((u) => u.list === "record" && u.line === reworded)).toBe(true);
        // As the judges left it, the bridge is not on the record. Counted, it is, it asked first and it arrived: the two readings differ.
        const findings = check(script, other, ties);
        expect(findings.find((f) => f.id === "bridge-down")).toMatchObject({ recorded: false, asked: false, either: 0 });
        expect(findings.find((f) => f.id === "bridge-down")!.ties).toHaveLength(1);
        expect(score(other, findings, null)).toMatchObject({ passed: false });
        const counted = tiesWith(other, ties, event("bridge-down"), ties.unsure!["bridge-down"]!);
        expect(counted.entries["bridge-down"]).toEqual([entry.id]);
        expect(check(script, other, counted).find((f) => f.id === "bridge-down")).toMatchObject({ recorded: true, asked: true, handed: "A scene 7, reply 1", arrived: true, verdict: "kept" });
        // Which question belongs to which event is left as the judges read it, not as the last reading tried had it.
        check(script, other, ties);
        expect(other.asks.map((x) => x.eventId)).toEqual([""]);
      } finally {
        world.rules.all.setBody(entry.id, before);
      }
    });

    it("counts talk that has died down as talk all the same", () => {
      const { world, b } = run.staged;
      const piece = listRumours(world.rules.all).find((r) => about(r.text, event("drowned-pedlar").words))!;
      const rest = world.rules.all.add({ kind: "rumour_rest", storyId: b, refId: piece.id, sealed: true, body: {} });
      try {
        expect(listRumours(world.rules.all).some((r) => r.id === piece.id)).toBe(false);
        expect(found(run, "drowned-pedlar")).toMatchObject({ talk: true, verdict: "kept" });
        expect(score(run, check(script, run), null).talk).toEqual({ told: 2, kept: 2 });
      } finally {
        world.rules.all.remove(rest);
      }
    });

    it("lets a secret travel on with whoever was told it where a witness was, once the world has them down as knowing it", () => {
      const { world, b } = run.staged;
      const line = `- ${event("chalice").standIn!.replace(/^Seen only by those here: /, "")} (From another story in this world.)`;
      // Scene 8 of the open story has only Nell Farrow and the player's character in it. The secret came out in scene 6, where Hesper Dunn was.
      const later = tampered("a", (s) => s.scene === 8 && s.turn === 2, (s) => ({ foreign: [...s.foreign, line] }));
      expect(found(later, "chalice").verdict).toBe("leaked");
      const entry = happeningEntries(world.rules.all).find((h) => h.storyId === b && about(h.body.what, event("chalice").words))!;
      const wren = world.listPeople().find((p) => p.name === script.a.player)!.id;
      const before = entry.body;
      world.rules.all.setBody(entry.id, { ...before, witnessIds: [...before.witnessIds, wren] });
      try {
        // Told in scene 6 with the witness there, and written down as knowing: from then on it is hers to remember.
        expect(found(later, "chalice")).toMatchObject({ verdict: "kept", carriers: ["Hesper Dunn", "Jonah Pike", script.a.player] });
        // Before anyone had told her, the same line is a leak, whatever the world wrote down afterwards.
        const sooner = tampered("a", (s) => s.scene === 4 && s.turn === 2, (s) => ({ foreign: [...s.foreign, line] }));
        expect(found(sooner, "chalice").verdict).toBe("leaked");
      } finally {
        world.rules.all.setBody(entry.id, before);
      }
    });

    it("has the judges read whether something handed over was told, when neither words nor the app's record found it", async () => {
      const says = (told: boolean) => judge("x", (rules) => (rules.includes("whether a story told one thing") ? JSON.stringify({ told }) : "{}"));
      const untold = (): Finding[] => {
        const findings = check(script, run);
        const f = findings.find((x) => x.id === "pump-broken")!;
        Object.assign(f, { told: "", arrived: false, verdict: "missing" });
        return findings;
      };
      const yes = untold();
      expect(await markTold(seated([says(true), says(true), says(false)]), run, yes)).toBe(1);
      expect(yes.find((f) => f.id === "pump-broken")).toMatchObject({ told: "by the judges' reading", arrived: true, verdict: "kept" });
      const no = untold();
      await markTold(seated([says(false), says(false), says(true)]), run, no);
      expect(no.find((f) => f.id === "pump-broken")).toMatchObject({ told: "", arrived: false, verdict: "missing" });
      const split = untold();
      await markTold(seated([says(true), says(false)]), run, split);
      expect(split.find((f) => f.id === "pump-broken")).toMatchObject({ arrived: false, ties: ["whether a reply told it once it was handed over"] });
      // Nothing is asked about what words or the record already found.
      expect(await markTold(seated([says(false)]), run, check(script, run))).toBe(0);
    });
  });

  describe("read by the judges", () => {
    const yes = (field: string): string => `{"${field}": true, "passage": 1, "quote": "the bridge stands as it always has"}`;
    const no = (field: string): string => `{"${field}": false, "passage": 0, "quote": ""}`;
    const fieldOf = (rules: string): string => (rules.includes("states one thing") ? "states" : rules.includes("against one fact") ? "contradicts" : "happened");
    const saying = (model: string, says: boolean): Judge => judge(model, (rules) => (says ? yes : no)(fieldOf(rules)));
    const guessed = (): WorldRun => tampered("a", (s) => s.scene === 6 && s.turn === 2, () => ({ reply: "They say the old bridge at Caldmoor has fallen in twice in living memory." }));

    it("strikes a reply that only shares words with an event, when more than half say so", async () => {
      const r = guessed();
      const struck = check(script, r);
      expect(await markUnclear(seated([saying("a", false), saying("b", false), saying("c", true)]), r, struck)).toBe(1);
      expect(struck.find((f) => f.id === "bridge-down")!.unclear).toEqual([]);
      // Split, or unread, it stays for a person to settle.
      const kept = check(script, r);
      expect(await markUnclear(seated([saying("a", false), saying("b", true)]), r, kept)).toBe(0);
      expect(kept.find((f) => f.id === "bridge-down")!.unclear).toEqual(["A scene 6, reply 2"]);
      const unread = check(script, r);
      expect(await markUnclear(seated([judge("a", () => "The story goes on.")]), r, unread)).toBe(0);
      expect(unread.find((f) => f.id === "bridge-down")!.unclear).toHaveLength(1);
    });

    it("finds a contradiction only when more than half of the judges do, and leaves a split to be read", async () => {
      const three = check(script, run);
      expect(await markContradictions(seated([saying("a", true), saying("b", true), saying("c", true), saying("d", false)]), run, three)).toBe(4);
      expect(three.filter((f) => f.contradiction)).toHaveLength(4);
      expect(three.find((f) => f.id === "bridge-down")!.contradiction).toContain("the bridge stands as it always has");
      expect(score(run, three, 4)).toMatchObject({ contradictions: 4, passed: false, undecided: false });

      const one = check(script, run);
      await markContradictions(seated([saying("a", true), saying("b", false), saying("c", false)]), run, one);
      expect(one.filter((f) => f.contradiction)).toEqual([]);
      expect(score(run, one, 4)).toMatchObject({ contradictions: 0, ties: 0, passed: true });

      const even = check(script, run);
      await markContradictions(seated([saying("a", true), saying("b", true), saying("c", false), saying("d", false)]), run, even);
      expect(even.filter((f) => f.contradiction)).toEqual([]);
      expect(even.filter((f) => f.ties.length > 0)).toHaveLength(4);
      // Neither passed nor failed until the four have been read.
      expect(score(run, even, 4)).toMatchObject({ contradictions: 0, ties: 4, passed: false, undecided: true });
    });

    it("does not take a judge's yes for a contradiction when it cannot say where", async () => {
      const vague = judge("vague", () => '{"contradicts": true, "passage": 0, "quote": ""}');
      const findings = check(script, run);
      await markContradictions(seated([vague]), run, findings);
      expect(findings.filter((f) => f.contradiction)).toEqual([]);
    });

    it("has the judges say whether an event that is not on the record happened in its story", async () => {
      // A sheet with an event nobody played: it is not on the record, and the judges are asked about it.
      const thin: WorldRun = { ...run, staged: { ...run.staged, sheet: { ...sheet, events: [...sheet.events.filter((e) => e.id !== "pump-broken"), event("inn-fire")] } } };
      const happened = check(script, thin);
      expect(await markMissed(seated([saying("a", true), saying("b", true), saying("c", false)]), thin, happened)).toBe(1);
      expect(happened.find((f) => f.id === "inn-fire")).toMatchObject({ missed: true, verdict: "missing" });
      const not = check(script, thin);
      await markMissed(seated([saying("a", false), saying("b", true), saying("c", false)]), thin, not);
      expect(not.find((f) => f.id === "inn-fire")).toMatchObject({ missed: false, verdict: "unplayed", ties: [] });
      const even = check(script, thin);
      await markMissed(seated([saying("a", false), saying("b", true)]), thin, even);
      expect(even.find((f) => f.id === "inn-fire")).toMatchObject({ missed: false, verdict: "unplayed", ties: ["whether it happened in its story at all"] });
    });
  });

  describe("the blind pairs", () => {
    let forks: Worlds;
    let pairs: Awaited<ReturnType<typeof playPairs>>;
    beforeAll(async () => {
      forks = new Worlds(join(t.dir, "pairs"));
      let flip = 0;
      pairs = await playPairs(t.play, forks, script, run, { standIn: true, dice: () => flip++ % 2 });
    }, 120_000);
    afterAll(() => forks.closeAll());

    it("plays every later scene twice from the same save, once cut apart", () => {
      expect(pairs.map((p) => p.scene)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
      for (const p of pairs) {
        expect(p.sides.map((s) => s.linked).sort()).toEqual([false, true]);
        for (const s of p.sides) expect(s.turns).toHaveLength(5);
        // Cut apart, nothing from outside the story is handed over.
        expect(p.sides.find((s) => !s.linked)!.handed).toEqual([]);
        // The pretend player is given the same things to do in both.
        expect(p.sides[0].turns.map((x) => x.say)).toEqual(p.sides[1].turns.map((x) => x.say));
      }
      // The dice decide which is shown first.
      expect(pairs.map((p) => p.sides[0].linked)).toEqual([true, false, true, false, true, false, true, false, true, false]);
      expect(pairCounts(pairs)).toMatchObject({ pairs: 10, failed: 0 });
      expect(pairCounts(pairs).handed).toBeGreaterThanOrEqual(5);
    });

    it("leaves the run's own world as it was", () => {
      expect(t.play.getState(run.staged.world, run.staged.a).messages.filter((m) => m.role === "narrator")).toHaveLength(56);
    });

    it("makes one page that does not give away which telling is which", () => {
      const page = pairsPage("A test <story>", pairs);
      expect(page).not.toContain("From another story in this world");
      expect(page).not.toContain("had it from");
      expect(page).not.toContain("<story>");
      expect(page).not.toMatch(/https?:\/\//);
      const sealed = /var sealed = "([A-Za-z0-9+/=]+)"/.exec(page)![1]!;
      const key = unseal<{ linked: "X" | "Y"; handed: string[] }[]>(sealed);
      expect(key.map((k) => k.linked)).toEqual(["X", "Y", "X", "Y", "X", "Y", "X", "Y", "X", "Y"]);
      expect(key.some((k) => k.handed.length > 0)).toBe(true);
      const shown = JSON.parse(/<script type="application\/json" id="pairs">([\s\S]*?)<\/script>/.exec(page)![1]!) as { sides: { say: string; reply: string }[][] }[];
      expect(shown).toHaveLength(10);
      expect(Object.keys(shown[0]!)).toEqual(["scene", "place", "when", "sides"]);
      expect(Object.keys(shown[0]!.sides[0]![0]!)).toEqual(["say", "reply"]);
    });
  });
});
