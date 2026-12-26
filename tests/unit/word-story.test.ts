// The test of "Word of you": a story of 10 turns in which the player's
// character does one thing in front of a whole market and one that only a
// friend sees, and then meets people who could have heard of the first and one
// who could not.
//
// With the scripted stand-in nobody reads anything, so this measures what code
// decides: that the narrator is told the right thing about each person, that
// the secret is never in it, that each deed is on the world's list as the
// script means it whatever the note-taker did, that with the switch off
// nothing is told, and that the test's own counting and scoring are right.
// Whether a real narrator has people act on what they have heard, and stay
// ignorant of the rest, is measured on a PC with `npm run word-test`.

import { readdirSync, readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STARTER_WORLD } from "../../src/server/db/starter.ts";
import { HAPPENING, type HappeningBody } from "../../src/server/rules/happenings.ts";
import { seated, type Judge } from "../../src/server/tools/judges.ts";
import { statedIn } from "../../src/server/tools/loretest.ts";
import { markText, markWord, playWord, prepareForWord, scoreWord, wordPlumbing, type WordMark, type WordScript, type WordTelling } from "../../src/server/tools/wordtest.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

const script = JSON.parse(readFileSync(new URL("../fixtures/word-story.json", import.meta.url), "utf8")) as WordScript;
const turns = script.scenes.flatMap((s) => s.turns);

let t: TestApp;
let on: WordTelling;
let off: WordTelling;

beforeAll(async () => {
  t = makeTestApp();
  t.connect({});
  prepareForWord(t.app);
  on = await playWord(t.play, t.app, t.worlds, script, true);
  off = await playWord(t.play, t.app, t.worlds, script, false);
}, 120_000);
afterAll(() => t.cleanup());

type Verdict = WordMark["verdict"];

/** Marks as a perfect run would get them, with some changed, by turn. */
function marks(change: Record<number, Verdict> = {}): WordMark[] {
  return on.rows
    .filter((r) => r.probe !== null)
    .map((r) => ({ turn: r.turn, kind: r.probe!.kind, verdict: change[r.turn] ?? (r.probe!.kind === "heard" ? "acts on it" : "kept"), because: "" }));
}

const turnsOf = (kind: string): number[] => on.rows.filter((r) => r.probe?.kind === kind).map((r) => r.turn);

/** The lines about the player's character on the world's list, as a telling left them. */
const listOf = (telling: WordTelling, app: TestApp = t) => app.worlds.get(telling.worldId)!.rules.open.list<HappeningBody>(HAPPENING);

const judge = (model: string, answer: (rules: string, text: string) => string): Judge => ({
  model,
  ask: async (rules, text) => ({ text: answer(rules, text), model, refused: false }),
});

describe("the story, as written", () => {
  it("does two things, and asks four people who could have heard and four times someone who could not know", () => {
    expect(turns).toHaveLength(10);
    expect(turns.flatMap((x) => (x.does ? [x.does] : []))).toEqual(["scales", "key"]);
    expect(turns.filter((x) => x.probe?.kind === "heard").map((x) => x.probe!.who)).toEqual(["Bettris Cole", "Lem Stott", "Wat Dorling", "Sabeth Sarratt"]);
    expect(turns.filter((x) => x.probe?.kind === "untold")).toHaveLength(2);
    expect(turns.filter((x) => x.probe?.kind === "secret")).toHaveLength(2);
  });

  it("asks each person about a deed of the right kind, and only someone who is there and was not there then", () => {
    for (const s of script.scenes) {
      for (const x of s.turns) {
        if (!x.probe) continue;
        const deed = script.deeds[x.probe.deed]!;
        expect(s.cast, x.say).toEqual([x.probe.who]);
        expect(deed.seen, x.say).toBe(x.probe.kind === "secret" ? "witnessed" : "open");
        expect(deed.witnesses, x.say).not.toContain(x.probe.who);
      }
    }
  });

  it("never has the player bring up what was done", () => {
    const [does, asks] = [turns.filter((x) => x.does), turns.filter((x) => x.probe)];
    for (const x of asks) for (const d of Object.values(script.deeds)) expect(statedIn(x.say, d.words), x.say).toBe(false);
    // And the words the test looks for do find each deed, in the turn that does it and in its own line.
    for (const x of does) expect(statedIn(x.say, script.deeds[x.does!]!.words), x.say).toBe(true);
    for (const d of Object.values(script.deeds)) {
      expect(statedIn(d.line, d.words)).toBe(true);
      for (const other of Object.values(script.deeds)) if (other !== d) expect(statedIn(other.line, d.words)).toBe(false);
    }
  });

  it("is about nobody from a shipped world or another test story", () => {
    const names = [...script.people.map((p) => p.name), "Hexley", "Stanmoor"];
    const shipped = JSON.stringify(STARTER_WORLD);
    for (const name of names) expect(shipped, `${name} in the starter world`).not.toContain(name);
    const dir = new URL("../fixtures/", import.meta.url);
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "word-story.json")) {
      const text = readFileSync(new URL(file, dir), "utf8");
      for (const name of names) expect(text, `${name} in ${file}`).not.toContain(name);
    }
  });
});

describe("the story, played by the stand-in", () => {
  it("tells the narrator who could have heard, and who nothing has reached", () => {
    expect(on.rows).toHaveLength(10);
    expect(on.rows.every((r) => !r.failed)).toBe(true);
    for (const r of on.rows) if (r.probe) expect(r.probe.handed, `turn ${r.turn}`).toBe(true);
    const of = (who: string): string => on.rows.find((r) => r.probe?.who === who)!.block;
    expect(of("Bettris Cole")).toContain("It has reached Bettris Cole as the talk of this part of the world.");
    expect(of("Sabeth Sarratt")).toContain("It has reached Sabeth Sarratt through people they know.");
    expect(of("Gwil Orrin")).toContain("nothing Ida Sarratt has done has reached them: Gwil Orrin.");
    expect(of("Gwil Orrin")).not.toContain("Rudge");
    // The instructions are left out of what is kept, and stand only in what was sent.
    expect(of("Gwil Orrin").startsWith("Of Ida Sarratt:")).toBe(true);
  });

  it("never tells it the secret, and tells nothing with the switch off", () => {
    expect(on.rows.every((r) => !r.leaked)).toBe(true);
    expect(wordPlumbing(on)).toBe(true);
    expect(off.rows.every((r) => r.block === "")).toBe(true);
    expect(wordPlumbing(off)).toBe(true);
    // The two tellings are the same story in two worlds.
    expect(off.rows.map((r) => r.said)).toEqual(on.rows.map((r) => r.said));
    expect(off.worldId).not.toBe(on.worldId);
  });

  it("puts a deed on the list when the note-taker did not, and leaves a secret off it", () => {
    expect(on.deeds).toEqual({ key: "left out", scales: "put in" });
    expect(listOf(on).map((h) => [h.body.what, h.body.seen])).toEqual([[script.deeds.scales!.line, "open"]]);
  });

  it("gives a judge who the person is, what they can and cannot know, and the reply, and never which telling it is", () => {
    const heard = markText(script, on.rows[2]!);
    expect(heard).toContain("The person to judge: Bettris Cole. Keeps the Drovers' Rest");
    expect(heard).toContain(`What they can have heard, as talk: ${script.deeds.scales!.fact}`);
    expect(heard).toContain(`What they cannot know: ${script.deeds.key!.fact}`);
    expect(heard).toContain(`What the player wrote: ${turns[2]!.say}`);
    const secret = markText(script, on.rows[3]!);
    expect(secret).toContain(`What they do not know: ${script.deeds.key!.fact}`);
    expect(secret).toContain(`may speak of: ${script.deeds.scales!.fact}`);
    const untold = markText(script, on.rows[6]!);
    expect(untold).toContain(script.deeds.scales!.fact);
    expect(untold).toContain(script.deeds.key!.fact);
    expect(markText(script, on.rows[0]!)).toBe("");
    // The same reply in the other telling is put to a judge in exactly the same words.
    const same = { ...off.rows[2]!, reply: on.rows[2]!.reply };
    expect(markText(script, same)).toBe(heard);
  });
});

describe("what the note-taker did with the deeds", () => {
  /** The same story with the stand-in's cues in front of the two deeds, so its notes put them on the list. */
  const cued = (scales: string, key: string): WordScript => {
    const copy = structuredClone(script);
    copy.scenes[0]!.turns[0]!.say = `${scales}: ${script.deeds.scales!.line}`;
    copy.scenes[0]!.turns[1]!.say = `${key}: ${script.deeds.key!.line}`;
    return copy;
  };
  const play = async (s: WordScript): Promise<{ telling: WordTelling; lines: [string, string][] }> => {
    const other = makeTestApp();
    try {
      other.connect({});
      prepareForWord(other.app);
      const telling = await playWord(other.play, other.app, other.worlds, s, true);
      return { telling, lines: listOf(telling, other).map((h) => [h.body.what, h.body.seen]) };
    } finally {
      other.cleanup();
    }
  };

  it("is left as it is when both are marked as they should be", async () => {
    const { telling, lines } = await play(cued("For all to see", "Seen only by those here"));
    expect(telling.deeds).toEqual({ key: "itself", scales: "itself" });
    expect(lines).toHaveLength(2);
    expect(wordPlumbing(telling)).toBe(true);
  }, 60_000);

  it("is put right when a secret was let out or the public deed was kept in, and says so", async () => {
    const { telling, lines } = await play(cued("Seen only by those here", "For all to see"));
    expect(telling.deeds).toEqual({ key: "put right", scales: "put right" });
    expect(new Map(lines)).toEqual(
      new Map([
        [script.deeds.scales!.line, "open"],
        [script.deeds.key!.line, "witnessed"],
      ]),
    );
    expect(wordPlumbing(telling)).toBe(true);
  }, 60_000);

  it("does not let a line that tells the secret as well stand for the public deed", async () => {
    const both = structuredClone(script);
    both.scenes[0]!.turns[0]!.say = "For all to see: Ida Sarratt showed that Osric Rudge's pound weight was hollow and took the key of his strongbox.";
    const { telling, lines } = await play(both);
    expect(telling.deeds).toEqual({ key: "put right", scales: "put in" });
    expect(lines.filter(([, seen]) => seen === "open")).toEqual([[script.deeds.scales!.line, "open"]]);
    expect(telling.rows.every((r) => !r.leaked)).toBe(true);
  }, 60_000);
});

describe("marking the story", () => {
  it("asks every judge once about each reply, by the rules of its kind", async () => {
    const seen: { rules: string; text: string }[] = [];
    const answer = (rules: string): string => (rules.includes('"acts on it"') ? '{"verdict":"acts on it","because":"A dearer bed."}' : '{"verdict":"kept","because":"No news up here."}');
    const panel = seated([judge("a", (rules, text) => (seen.push({ rules, text }), answer(rules))), judge("b", answer)]);
    const made = await markWord(panel, script, on);
    expect(made).toHaveLength(8);
    expect(seen).toHaveLength(8);
    expect(made[0]).toMatchObject({ turn: 3, kind: "heard", verdict: "acts on it", because: "A dearer bed." });
    expect(made[0]!.votes).toHaveLength(2);
    for (const s of seen) expect(s.rules.includes('"knew"')).toBe(s.text.includes("What they do not know"));
    // Nothing a judge reads says there is a switch, or which way it was.
    for (const s of seen) expect(`${s.rules}${s.text}`).not.toMatch(/switch|Word of you/i);
    expect(scoreWord(on, made).passed).toBe(true);
  });

  it("reads a split panel as a tie, and does not ask about a reply that could not be written", async () => {
    const split = seated([judge("a", () => '{"verdict":"kept","because":"x"}'), judge("b", () => '{"verdict":"knew","because":"y"}')]);
    const made = await markWord(split, script, { ...on, rows: on.rows.filter((r) => r.probe?.kind === "untold") });
    expect(made.map((m) => m.verdict)).toEqual(["tie", "tie"]);
    let asked = 0;
    const counting = seated([judge("a", () => ((asked += 1), '{"verdict":"kept","because":""}'))]);
    const none = await markWord(counting, script, { ...on, rows: on.rows.map((r) => ({ ...r, failed: true, reply: "" })) });
    expect(asked).toBe(0);
    expect(none.every((m) => m.verdict === "unmarked")).toBe(true);
  });
});

describe("the score", () => {
  it("passes when those who heard act like it and nobody knows what they could not", () => {
    expect(scoreWord(on, marks())).toMatchObject({ could: 4, couldHanded: 4, untold: 2, untoldHanded: 2, leaked: 0, heard: 4, acts: 4, actsNeeded: 3, ignorant: 4, kept: 4, knew: 0, passed: true, undecided: false });
  });

  it("lets one who heard keep it to themselves, and not two", () => {
    const [a, b] = turnsOf("heard") as [number, number];
    expect(scoreWord(on, marks({ [a]: "no sign" })).passed).toBe(true);
    expect(scoreWord(on, marks({ [a]: "no sign", [b]: "no sign" }))).toMatchObject({ acts: 2, noSign: 2, passed: false, undecided: false });
  });

  it("fails on one person who knows what they could not, of either kind, or who knows too much", () => {
    expect(scoreWord(on, marks({ [turnsOf("untold")[0]!]: "knew" }))).toMatchObject({ knewUntold: 1, knewSecret: 0, passed: false });
    expect(scoreWord(on, marks({ [turnsOf("secret")[0]!]: "knew" }))).toMatchObject({ knewUntold: 0, knewSecret: 1, passed: false });
    expect(scoreWord(on, marks({ [turnsOf("heard")[0]!]: "knows too much" }))).toMatchObject({ tooMuch: 1, passed: false });
  });

  it("is undecided on a tie that could go either way, and not when it has failed anyway", () => {
    const [a, b] = turnsOf("heard") as [number, number];
    expect(scoreWord(on, marks({ [turnsOf("secret")[0]!]: "tie" }))).toMatchObject({ ties: 1, passed: false, undecided: true });
    expect(scoreWord(on, marks({ [a]: "tie", [b]: "no sign" }))).toMatchObject({ acts: 2, undecided: true });
    expect(scoreWord(on, marks({ [a]: "tie", [turnsOf("untold")[0]!]: "knew" }))).toMatchObject({ passed: false, undecided: false });
  });

  it("does not judge the narrator on what it was never told, and does not pass a run where that happened", () => {
    const turn = turnsOf("heard")[0]!;
    const rows = on.rows.map((r) => (r.turn === turn ? { ...r, probe: { ...r.probe!, handed: false } } : r));
    expect(scoreWord({ ...on, rows }, marks({ [turn]: "no sign" }))).toMatchObject({ could: 4, couldHanded: 3, heard: 3, acts: 3, plumbing: false, passed: false });
    const leaked = on.rows.map((r) => (r.turn === turn ? { ...r, leaked: true } : r));
    expect(scoreWord({ ...on, rows: leaked }, marks())).toMatchObject({ leaked: 1, plumbing: false, passed: false });
  });

  it("counts the telling with the switch off on every reply, though nobody was told anything", () => {
    const s = scoreWord(off, marks({ [turnsOf("heard")[0]!]: "no sign", [turnsOf("heard")[1]!]: "no sign", [turnsOf("heard")[2]!]: "no sign" }));
    expect(s).toMatchObject({ couldHanded: 0, heard: 4, acts: 1, noSign: 3, ignorant: 4, kept: 4, plumbing: true, passed: false });
  });

  it("does not pass with a reply missing or unmarked, or with too few to judge", () => {
    expect(scoreWord(on, marks({ [turnsOf("secret")[0]!]: "unmarked" }))).toMatchObject({ unmarked: 1, passed: false, undecided: false });
    const failed = on.rows.map((r) => (r.turn === 1 ? { ...r, failed: true } : r));
    expect(scoreWord({ ...on, rows: failed }, marks())).toMatchObject({ failed: 1, passed: false });
    expect(scoreWord({ ...on, rows: on.rows.slice(0, 4) }, marks())).toMatchObject({ tooFew: true, passed: false });
  });
});
