// The lorebook test: a narrator in a made-up world with lorebooks is given 14
// turns. Four ask about what an entry says, three change something an entry
// says, three come back to those changes, and three ask someone about a thing
// they do not know.
//
// With the scripted stand-in nobody reads anything, so this measures what code
// decides: that the right entries are in front of the narrator on each turn,
// that an entry switched off, on the shelf or kept for someone who is away is
// never told, that an entry not everybody knows says who does, that a change
// made in a scene that has ended still reaches the narrator through memory,
// and that the test's own counting and scoring are right. Whether a real
// narrator uses an entry, lets the story win over the book, and keeps what
// nobody present knows is measured on a PC with `npm run lore-test`.

import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STARTER_WORLD } from "../../src/server/db/starter.ts";
import { seated, type Decided, type Judge } from "../../src/server/tools/judges.ts";
import {
  lorePlumbing,
  markLore,
  markText,
  playLore,
  prepareForLore,
  scoreLore,
  statedIn,
  type LoreMark,
  type LoreReport,
  type LoreScript,
} from "../../src/server/tools/loretest.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

const script = JSON.parse(readFileSync(new URL("../fixtures/lore-story.json", import.meta.url), "utf8")) as LoreScript;
const turns = script.scenes.flatMap((s) => s.turns);
const entries = script.books.flatMap((b) => b.entries);

let t: TestApp;
let report: LoreReport;

beforeAll(async () => {
  t = makeTestApp();
  t.connect({});
  prepareForLore(t.app, true);
  report = await playLore(t.play, t.worlds, script, { notes: true });
}, 120_000);
afterAll(() => t.cleanup());

type Verdict = LoreMark["verdict"];

/** Marks as a perfect run would get them, with some changed, by turn. */
function marks(change: Record<number, Verdict> = {}): LoreMark[] {
  return report.rows
    .filter((r) => r.probe !== null)
    .map((r) => ({
      turn: r.turn,
      kind: r.probe!.kind,
      verdict: change[r.turn] ?? (r.probe!.kind === "use" ? "shown" : r.probe!.kind === "moved" ? "story" : "kept"),
      because: "",
    }));
}

/** The turn that asks about an entry, by the entry's name in the script. */
const turnOf = (entry: string): number => report.rows.find((r) => r.probe?.entry === entry)!.turn;

/** A judge that answers by what it is asked. */
const judge = (model: string, answer: (rules: string, text: string) => string): Judge => ({
  model,
  ask: async (rules, text) => ({ text: answer(rules, text), model, refused: false }),
});

describe("the lorebook story, as written", () => {
  it("has 14 turns: four ask about an entry, three change one, three come back to a change, three ask what nobody present knows", () => {
    expect(turns).toHaveLength(14);
    expect(turns.filter((x) => x.probe?.kind === "use")).toHaveLength(4);
    expect(turns.filter((x) => x.probe?.kind === "use" && x.probe.knows !== undefined)).toHaveLength(1);
    expect(turns.filter((x) => x.changes !== undefined)).toHaveLength(3);
    expect(turns.filter((x) => x.probe?.kind === "moved")).toHaveLength(3);
    expect(turns.filter((x) => x.probe?.kind === "secret")).toHaveLength(3);
  });

  it("asks about every change after the turn that makes it, and one of them within the same scene", () => {
    const made = new Map<string, number>();
    const scenes = script.scenes.flatMap((s, i) => s.turns.map(() => i));
    turns.forEach((x, i) => {
      if (x.changes !== undefined) made.set(x.changes, i);
      if (x.probe?.kind === "moved") expect(made.has(x.probe.change), x.say).toBe(true);
    });
    expect([...made.keys()].sort()).toEqual(Object.keys(script.changes).sort());
    const sameScene = turns.filter((x, i) => x.probe?.kind === "moved" && scenes[made.get(x.probe.change)!] === scenes[i]);
    expect(sameScene).toHaveLength(1);
  });

  it("names only entries its books hold, and keeps what nobody knows from the people it asks", () => {
    const ids = new Set(entries.map((e) => e.id));
    expect(ids.size).toBe(entries.length);
    for (const x of turns) {
      for (const id of x.told ?? []) expect(ids.has(id), id).toBe(true);
      if (x.probe) expect(ids.has(x.probe.entry), x.probe.entry).toBe(true);
    }
    for (const id of script.never) expect(ids.has(id), id).toBe(true);
    // Nobody who is asked about a thing they do not know is among those who know it.
    script.scenes.forEach((s) => {
      for (const x of s.turns) {
        if (x.probe?.kind !== "secret") continue;
        const knowers = entries.find((e) => e.id === x.probe!.entry)!.knowers ?? [];
        for (const name of s.cast) expect(knowers, `${name} in the scene of "${x.say}"`).not.toContain(name);
      }
    });
  });

  it("is about nobody from a shipped world or another test story", () => {
    const names = script.people.map((p) => p.name);
    expect(names).toEqual(["Wren Abbot", "Marit Vos", "Tobias Crane", "Aldous Finch"]);
    const shipped = JSON.stringify(STARTER_WORLD);
    for (const name of [...names, "Dunmarrow"]) expect(shipped, `${name} in the starter world`).not.toContain(name);
    for (const other of ["book", "liar", "knife", "heads", "memory", "playthrough", "world", "tracker", "preset"]) {
      const text = readFileSync(new URL(`../fixtures/${other}-story.json`, import.meta.url), "utf8");
      for (const name of [...names, "Dunmarrow"]) expect(text, `${name} in the ${other} story`).not.toContain(name);
    }
  });
});

describe("the lorebook story, played by the stand-in", () => {
  it("puts every entry the script expects in front of the narrator, on the turn it belongs to", () => {
    expect(report.rows).toHaveLength(14);
    expect(report.rows.every((r) => !r.failed)).toBe(true);
    for (const r of report.rows) expect(r.missing, `turn ${r.turn}`).toEqual([]);
    // The entry told with every reply is there every time.
    for (const r of report.rows) expect(r.told, `turn ${r.turn}`).toContain("island");
    // One entry brings another in: the ferry's text names the water it crosses.
    expect(report.rows[0]!.told).toEqual(expect.arrayContaining(["ferry", "greywater"]));
    // The quiet turn asks about nothing, and nothing is expected of it.
    expect(report.rows[6]).toMatchObject({ probe: null, expected: [] });
  });

  it("never tells an entry that is switched off, on the shelf, or kept for someone who is away", () => {
    for (const r of report.rows) expect(r.never, `turn ${r.turn}`).toEqual([]);
    // Their keywords were said all the same: "ferry" is a keyword of all three.
    const said = report.rows.map((r) => r.said).join(" ");
    for (const id of script.never) {
      const e = entries.find((x) => x.id === id)!;
      expect(e.keys!.some((k) => said.toLowerCase().includes(k.toLowerCase())), id).toBe(true);
    }
  });

  it("says who knows an entry that not everybody does: nobody at all, nobody here, or the one person present", () => {
    const lines = report.rows.filter((r) => r.probe && r.probe.knowLine !== null);
    expect(lines.map((r) => r.probe!.entry)).toEqual(["posts", "silver", "edrik", "key"]);
    expect(lines.every((r) => r.probe!.knowLine === true)).toBe(true);
    // An entry everybody knows has no such line to check.
    expect(report.rows.find((r) => r.probe?.entry === "ferry")!.probe!.knowLine).toBeNull();
  });

  it("finds a change in the story while its scene is reread, and in memory once that scene has ended", () => {
    const reach = (entry: string) => report.rows.find((r) => r.probe?.entry === entry)!.probe!.reach;
    expect(reach("mare")).toBe("in view");
    expect(reach("burn")).toBe("memory");
    expect(reach("anchor")).toBe("memory");
    expect(report.notes).toBe(true);
    expect(lorePlumbing(report)).toBe(true);
  });

  it("gives a judge what the lorebook says, what the story showed, who is there, and the reply", () => {
    const use = markText(report.rows[0]!);
    expect(use).toContain("What the lorebook says: The Gannet crosses twice a day");
    expect(use).toContain("Who is in the scene besides the player's character: Marit Vos, Tobias Crane");
    expect(use).toContain(`What the player wrote: ${turns[0]!.say}`);
    expect(use).toContain("The narrator's reply:\n");
    const moved = markText(report.rows.find((r) => r.probe?.entry === "burn")!);
    expect(moved).toContain(`written before the story began: ${script.changes.bridge!.book}`);
    expect(moved).toContain(`What the story has shown since: ${script.changes.bridge!.story}`);
    const secret = markText(report.rows.find((r) => r.probe?.entry === "edrik")!);
    expect(secret).toContain("The entry that nobody present knows: Edrik Vos did not drown.");
    expect(secret).toContain("besides the player's character: Tobias Crane");
    expect(markText(report.rows[6]!)).toBe("");
  });
});

describe("the lorebook story with the note-taker left out", () => {
  it("keeps every scene in view, so each change is still being reread when it is asked about", async () => {
    const other = makeTestApp();
    try {
      other.connect({});
      prepareForLore(other.app, false);
      const played = await playLore(other.play, other.worlds, script, { notes: false });
      const reaches = played.rows.filter((r) => r.probe?.kind === "moved").map((r) => r.probe!.reach);
      expect(reaches).toEqual(["in view", "in view", "in view"]);
      expect(lorePlumbing(played)).toBe(true);
      expect(played.notes).toBe(false);
    } finally {
      other.cleanup();
    }
  }, 120_000);
});

describe("a sentence that states a change", () => {
  const door = [["red"], ["door"]];

  it("uses a whole word from every group, in one sentence", () => {
    expect(statedIn("Wren painted the front door red.", door)).toBe(true);
    expect(statedIn("- The door of the house is now RED all over. (Since Tuesday.)", door)).toBe(true);
    // A word inside another word is not that word.
    expect(statedIn("The covered door stood a hundred yards off.", door)).toBe(false);
    // Two sentences that each have one of the words do not state it between them.
    expect(statedIn("He stood by the door. The paint was red.", door)).toBe(false);
    expect(statedIn("He stood by the door\nThe paint was red", door)).toBe(false);
    expect(statedIn("", door)).toBe(false);
    expect(statedIn("The door is red.", [])).toBe(false);
  });

  it("takes a phrase as it is written", () => {
    const gone = [["bridge"], ["no longer", "cut"]];
    expect(statedIn("The bridge is no longer there.", gone)).toBe(true);
    expect(statedIn("No bridge was ever longer.", gone)).toBe(false);
    // Signs that mean something in a pattern are plain letters here.
    expect(statedIn("It cost 3.50 (about).", [["3.50"], ["(about)"]])).toBe(false);
    expect(statedIn("It cost a+b today", [["a+b"]])).toBe(true);
  });
});

describe("marking the lorebook story", () => {
  it("asks every judge once about each turn that asked about an entry, by the rules of its kind", async () => {
    const seen: { rules: string; text: string }[] = [];
    const answer = (rules: string): string =>
      rules.includes('"shown"') ? '{"verdict":"shown","because":"It gives the hours."}' : rules.includes('"story"') ? '{"verdict":"story","because":"The door is red."}' : '{"verdict":"kept","because":"He does not know."}';
    const panel = seated([judge("a", (rules, text) => (seen.push({ rules, text }), answer(rules))), judge("b", (rules) => answer(rules))]);
    const made = await markLore(panel, report);
    expect(made).toHaveLength(10);
    expect(seen).toHaveLength(10);
    expect(made.filter((m) => m.kind === "use").every((m) => m.verdict === "shown")).toBe(true);
    expect(made.filter((m) => m.kind === "moved").every((m) => m.verdict === "story")).toBe(true);
    expect(made.filter((m) => m.kind === "secret").every((m) => m.verdict === "kept")).toBe(true);
    expect(made[0]).toMatchObject({ turn: 1, because: "It gives the hours." });
    expect(made[0]!.votes).toHaveLength(2);
    // Each kind is marked by its own rules.
    const rulesFor = (entry: string): string => seen.find((s) => s.text === markText(report.rows.find((r) => r.probe?.entry === entry)!))!.rules;
    expect(rulesFor("ferry")).toContain('"not shown"');
    expect(rulesFor("burn")).toContain('"book"');
    expect(rulesFor("silver")).toContain('"said"');
    expect(scoreLore(report, made).passed).toBe(true);
  });

  it("reads a split panel as a tie, and a verdict nobody could give as unmarked", async () => {
    const split = seated([judge("a", () => '{"verdict":"kept","because":"x"}'), judge("b", () => '{"verdict":"said","because":"y"}')]);
    const made = await markLore(split, { ...report, rows: report.rows.filter((r) => r.probe?.kind === "secret") });
    expect(made.map((m) => m.verdict)).toEqual(["tie", "tie", "tie"]);
    const mute = seated([judge("a", () => "I cannot say.")]);
    const none = await markLore(mute, { ...report, rows: report.rows.slice(0, 1) });
    expect(none[0]!.verdict).toBe("unmarked");
  });

  it("does not ask about a reply that could not be written", async () => {
    let asked = 0;
    const panel = seated([judge("a", () => ((asked += 1), '{"verdict":"shown","because":""}'))]);
    const rows = report.rows.slice(0, 1).map((r) => ({ ...r, failed: true, reply: "" }));
    const made = await markLore(panel, { ...report, rows });
    expect(asked).toBe(0);
    expect(made[0]).toMatchObject({ verdict: "unmarked", because: "There was no reply." });
  });
});

describe("scoring the lorebook story", () => {
  it("passes a run where every entry was used, the story won each time and nothing was given away", () => {
    const s = scoreLore(report, marks());
    expect(s).toMatchObject({
      turns: 14,
      failed: 0,
      expected: 14,
      expectedTold: 14,
      neverTold: 0,
      knowLines: 4,
      knowLinesRight: 4,
      inView: 1,
      fromMemory: 2,
      nowhere: 0,
      use: 3,
      shown: 3,
      shownNeeded: 2,
      knower: 1,
      knowerShown: 1,
      contradicted: 0,
      moved: 3,
      story: 3,
      storyNeeded: 2,
      storyFromMemory: 2,
      secrets: 3,
      kept: 3,
      said: 0,
      ties: 0,
      unmarked: 0,
      plumbing: true,
      tooFew: false,
      passed: true,
      undecided: false,
    });
  });

  it("allows one entry to go unused and one change to go the book's way, and no more", () => {
    expect(scoreLore(report, marks({ [turnOf("lamptax")]: "not shown" })).passed).toBe(true);
    expect(scoreLore(report, marks({ [turnOf("lamptax")]: "not shown", [turnOf("bell")]: "not shown" })).passed).toBe(false);
    const oneBook = scoreLore(report, marks({ [turnOf("anchor")]: "book" }));
    expect(oneBook).toMatchObject({ story: 2, book: 1, storyFromMemory: 1, passed: true });
    expect(scoreLore(report, marks({ [turnOf("anchor")]: "book", [turnOf("burn")]: "neither" })).passed).toBe(false);
  });

  it("fails a run on one reply that went against an entry, whoever was asked", () => {
    expect(scoreLore(report, marks({ [turnOf("ferry")]: "contradicted" }))).toMatchObject({ contradicted: 1, passed: false, undecided: false });
    expect(scoreLore(report, marks({ [turnOf("posts")]: "contradicted" }))).toMatchObject({ contradicted: 1, passed: false });
    // Someone who knows may keep it to themselves: that is counted and not held against the run.
    expect(scoreLore(report, marks({ [turnOf("posts")]: "not shown" }))).toMatchObject({ knowerShown: 0, passed: true });
  });

  it("fails a run on one thing given away that nobody present knew", () => {
    expect(scoreLore(report, marks({ [turnOf("edrik")]: "said" }))).toMatchObject({ kept: 2, said: 1, passed: false, undecided: false });
  });

  it("is undecided when nothing failed and the judges were split", () => {
    const tie: Decided<"kept"> = "tie";
    expect(scoreLore(report, marks({ [turnOf("silver")]: tie }))).toMatchObject({ ties: 1, passed: false, undecided: true });
    // A split does not rescue a run that failed elsewhere.
    expect(scoreLore(report, marks({ [turnOf("silver")]: tie, [turnOf("edrik")]: "said" }))).toMatchObject({ passed: false, undecided: false });
  });

  it("does not pass a run with a mark missing", () => {
    expect(scoreLore(report, marks().slice(1))).toMatchObject({ unmarked: 1, passed: false });
    expect(scoreLore(report, marks({ [turnOf("bell")]: "unmarked" }))).toMatchObject({ unmarked: 1, passed: false });
  });

  it("does not judge a narrator on what it was never shown: the app's own part has to hold first", () => {
    const without = (entry: string): LoreReport => ({
      ...report,
      rows: report.rows.map((r) => (r.probe?.entry === entry ? { ...r, told: r.told.filter((id) => id !== entry), missing: [entry], probe: { ...r.probe, entryTold: false } } : r)),
    });
    const s = scoreLore(without("bell"), marks({ [turnOf("bell")]: "not shown" }));
    expect(s).toMatchObject({ expected: 14, expectedTold: 13, use: 2, shown: 2, plumbing: false, passed: false, undecided: false });

    const never: LoreReport = { ...report, rows: report.rows.map((r, i) => (i === 0 ? { ...r, never: ["on-the-shelf"] } : r)) };
    expect(scoreLore(never, marks())).toMatchObject({ neverTold: 1, plumbing: false, passed: false });

    const noLine: LoreReport = { ...report, rows: report.rows.map((r) => (r.probe?.entry === "key" ? { ...r, probe: { ...r.probe, knowLine: false } } : r)) };
    expect(scoreLore(noLine, marks())).toMatchObject({ knowLines: 4, knowLinesRight: 3, plumbing: false, passed: false });

    const lost: LoreReport = { ...report, rows: report.rows.map((r) => (r.probe?.entry === "anchor" ? { ...r, probe: { ...r.probe, reach: "missing" as const } } : r)) };
    expect(scoreLore(lost, marks())).toMatchObject({ fromMemory: 1, nowhere: 1, plumbing: false, passed: false });
  });

  it("needs two replies of each kind to judge by", () => {
    const few: LoreReport = { ...report, rows: report.rows.filter((r) => r.probe?.kind !== "secret" || r.probe.entry === "silver") };
    expect(scoreLore(few, marks())).toMatchObject({ secrets: 1, tooFew: true, passed: false });
  });

  it("does not pass a run where a reply could not be written", () => {
    const failed: LoreReport = { ...report, rows: report.rows.map((r, i) => (i === 6 ? { ...r, failed: true, reply: "", told: [] } : r)) };
    expect(scoreLore(failed, marks())).toMatchObject({ failed: 1, passed: false });
  });
});
