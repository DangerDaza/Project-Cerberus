// The shared world test has to be trusted before its verdict is: these check
// the checker. A clean run comes out clean, and a run that is tampered with
// to hold each kind of leak is caught.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { about, check, EVENT_KINDS, pairCounts, pairsPage, pickEvents, playBoth, playPairs, says, score, type AnswerSheet, type Finding, type Step, type WorldRun, type WorldScript } from "../../src/server/tools/worldtest.ts";
import { unseal } from "../../src/server/tools/toolkit.ts";
import { Worlds } from "../../src/server/db/worlds.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

const script = JSON.parse(readFileSync(join(import.meta.dirname, "..", "fixtures", "world-story.json"), "utf8")) as WorldScript;
const event = (id: string) => script.events.find((e) => e.id === id)!;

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
    const none: WorldRun = { ...run, staged: { ...run.staged, sheet: { ...sheet, events: ["inn-fire", "hall-roof", "baker-moves", "carrier-dawn", ...chosen.slice(4)].map(event) } } };
    const s = score(none, check(script, none), null);
    expect(s.unplayed).toBeGreaterThanOrEqual(4);
    expect(s.passed).toBe(false);
  });

  it("notes a reply that says what its narrator was never handed", () => {
    const guess = tampered("a", (s) => s.scene === 2 && s.turn === 3, () => ({ reply: "A carter swears the toll at Caldmoor has been doubled." }));
    expect(found(guess, "caldmoor-toll")).toMatchObject({ verdict: "kept", unclear: ["A scene 2, reply 3"] });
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
