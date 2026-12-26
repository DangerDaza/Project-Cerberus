// The long memory test: a scripted story plants 50 facts over seven scenes,
// then asks about each of them over three more.
//
// With the scripted stand-in there is no AI to answer the questions, so this
// measures the part that code decides: whether each planted fact is in front
// of the narrator at the moment it is asked about. Whether a real narrator then
// answers correctly is measured on a PC with `npm run memory-test`.

import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { playScript, type ScriptReport, type StoryScript } from "../../src/server/tools/scripted.ts";
import { recordAbout, toMark } from "../../src/server/tools/replay.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

const script = JSON.parse(readFileSync(new URL("../fixtures/memory-story.json", import.meta.url), "utf8")) as StoryScript;

let t: TestApp;
let report: ScriptReport;

beforeAll(async () => {
  t = makeTestApp();
  t.connect({});
  report = await playScript(t.play, t.worlds, script, { standIn: true });
}, 120_000);
afterAll(() => t.cleanup());

describe("a long story with 50 planted facts", () => {
  it("asks about 50 different facts", () => {
    expect(report.asks).toHaveLength(50);
    expect(new Set(report.asks.map((a) => a.id)).size).toBe(50);
  });

  it("puts at least 45 of the 50 in front of the narrator when they are asked about", () => {
    const missing = report.asks.filter((a) => a.reached === "missing").map((a) => `${a.id}: ${a.question}`);
    // The plan asks for 45. All 50 came back when this was written, so the bar sits
    // a little above the plan's, and a slide shows up before it matters.
    expect(missing.length, `not in front of the narrator:\n${missing.join("\n")}`).toBeLessThanOrEqual(2);
    // Most of them have to come back from the notes, not from text that was still on the page.
    expect(report.asks.filter((a) => a.reached === "memory").length).toBeGreaterThanOrEqual(40);
  });

  it("brings back every death and every date", () => {
    const lost = report.asks.filter((a) => a.kind !== "other" && a.reached === "missing").map((a) => a.id);
    expect(lost).toEqual([]);
    expect(report.asks.filter((a) => a.kind === "death")).toHaveLength(2);
    expect(report.asks.filter((a) => a.kind === "date").length).toBeGreaterThanOrEqual(10);
  });

  it("marks a fact as ended when the story replaces it", () => {
    expect(report.replacedEnded).toEqual({ f19: true, f51a: true });
  });

  it("keeps only notes that quote words really in their message", () => {
    expect(report.notesOnRecord).toBeGreaterThanOrEqual(50);
    expect(report.badQuotes).toEqual([]);
    expect(report.noteFailures).toBe(0);
  });

  it("takes a reply's notes back on undo, and gives back what they had ended", () => {
    expect(report.undo).toEqual({ notesGone: true, endingBack: true, restored: true });
  });

  // Step 3b. The story plants nine debts, promises and goals. Four are
  // finished along the way: a debt paid, a promise kept, a goal reached and a
  // promise that falls through.
  describe("its debts, promises and goals", () => {
    it("lists every planted one as a quest", () => {
      expect(report.quests.planted).toHaveLength(9);
      expect([...report.quests.listed].sort()).toEqual([...report.quests.planted].sort());
    });

    it("asks about each one the story finishes, on the turn that finishes it, with a line from that turn", () => {
      const finishing = [...report.quests.finishing].sort();
      expect(finishing).toEqual(["f19", "q01", "q02", "q04"]);
      expect([...report.quests.asked].sort()).toEqual(finishing);
      expect([...report.quests.realQuote].sort()).toEqual(finishing);
      // Three were done and one fell through, and each question said which.
      expect([...report.quests.rightHow].sort()).toEqual(finishing);
    });

    it("closes none of them before the yes, and each of them on it", () => {
      expect(report.quests.closedWithoutYes).toEqual([]);
      expect([...report.quests.closedOnYes].sort()).toEqual(["f19", "q01", "q02", "q04"]);
    });

    it("never asks about one that is not finished, and never about a plain fact that changed", () => {
      // Callum paying half is a change, not an ending. The van being moved is not a quest at all.
      expect(report.quests.askedUnfinished).toEqual([]);
      expect(report.quests.plainChangesThatAsked).toBe(0);
      expect(report.replacedEnded.f51a).toBe(true);
    });

    it("leaves the unfinished ones open, and keeps a part payment with the debt it belongs to", () => {
      expect([...report.quests.stillOpen].sort()).toEqual(["f09", "f10", "f25", "f37", "q03"]);
      const world = t.worlds.get(report.worldId)!;
      const quests = t.play.quests(world, report.storyId);
      const gate = quests.find((q) => q.notes.some((n) => n.text.includes("forty pounds")));
      // One debt, two notes: what was agreed, and how it stands now.
      expect(gate?.kind).toBe("debt");
      expect(gate?.state).toBe("open");
      expect(gate?.notes).toHaveLength(2);
      expect(gate?.text).toContain("still owes twenty");
      // Nothing the stand-in says is a quest unless it is one of the nine.
      expect(report.quests.extra).toBe(0);
    });
  });

  // A real narrator moves the story on between a fact and the question about
  // it. Whoever marks the answer has to be shown that, or a right answer is
  // called wrong.
  it("can show the marker what the record held about a fact when it was asked about", () => {
    const world = t.worlds.get(report.worldId)!;
    const van = recordAbout(world, script, "f51");
    // The first place the van was parked, and that it had ended before the question.
    const old = van.find((l) => l.startsWith("My van is parked on Mill Lane."));
    expect(old, van.join("\n")).toBeDefined();
    expect(old).toContain("[ended before the question:");
    // And where it is now, which had not ended.
    expect(van).toContain("My van is parked behind the chapel.");
    expect(van.length).toBeLessThanOrEqual(12);

    // A fact nothing happened to: its own note, and nothing marked as ended.
    const rent = recordAbout(world, script, "f03");
    expect(rent.some((l) => l.includes("28th"))).toBe(true);
    expect(rent.some((l) => l.includes("[ended"))).toBe(false);

    const shown = toMark(script.facts.f51!.plant, { question: script.facts.f51!.ask!, reply: "Behind the chapel.", record: van });
    expect(shown).toContain("Fact, as first established: My van is parked behind the chapel.");
    expect(shown).toContain("What the story's record held about this when the question was asked:\n- ");
    // With nothing on record the marker is shown no empty heading.
    expect(toMark("A fact.", { question: "A question?", reply: "A reply." })).not.toContain("record");
  });
});

describe("what the runner does so that the story cannot spoil the test", () => {
  it("keeps, for each finish the script plays, the line that finished it and what was written back", () => {
    expect(Object.keys(report.quests.finishedOn).sort()).toEqual([...report.quests.finishing].sort());
    for (const on of Object.values(report.quests.finishedOn)) {
      expect(on.say.trim()).not.toBe("");
      expect(on.reply.trim()).not.toBe("");
      expect(["done", "failed"]).toContain(on.how);
    }
  });

  it("brings nobody back in a story where nobody was sent away", () => {
    expect(report.broughtBack).toBe(0);
  });

  it("brings back, before each line, someone the story sent out of a scene the script puts them in", async () => {
    const first = script.scenes[0]!;
    const short: StoryScript = { ...script, scenes: [{ ...first, turns: first.turns.slice(0, 3) }] };
    const there: boolean[] = [];
    const own = makeTestApp();
    own.connect({});
    try {
      const sendOut = (): void => {
        const world = own.worlds
          .ids()
          .map((id) => own.worlds.get(id)!)
          .find((w) => w.getWorldInput().name === script.world.name)!;
        const story = world.listStories().at(-1)!;
        const scene = world.currentScene(story.id)!;
        for (const name of first.cast) {
          const id = world.listPeople().find((x) => x.name === name)!.id;
          // Whether they were there for the line just played.
          there.push(world.getCastMember(scene.id, id)?.present === true);
          own.play.setCast(world, story.id, { personId: id, present: false, state: "" });
        }
      };
      const played = await playScript(own.play, own.worlds, short, { standIn: true, onTurn: sendOut });
      // Sent out after each of three lines, and fetched back before the second and the third.
      expect(played.broughtBack).toBe(2 * first.cast.length);
      expect(there).toEqual(new Array(3 * first.cast.length).fill(true));
    } finally {
      own.cleanup();
    }
  }, 60_000);

  it("knows its own quest when the story states it with another figure, and reads it as off the record once it is closed", async () => {
    // The story up to the line that finishes and replaces the debt f19.
    const scenes: StoryScript["scenes"] = [];
    let taken = 0;
    for (const scene of script.scenes) {
      const turns = scene.turns.slice(0, Math.max(0, 32 - taken));
      if (turns.length === 0) break;
      taken += turns.length;
      scenes.push({ ...scene, turns });
    }
    const planting = script.scenes.flatMap((x) => x.turns).find((x) => x.plants?.includes("f19"))!;
    const last = scenes.at(-1)!;
    const finishing = last.turns.at(-1)!;
    expect(finishing.finishes).toEqual(["f19"]);
    expect(finishing.replaces).toEqual(["f19"]);
    // A real narrator restated the debt with another sum on the turn that planted it. The note then has none of
    // the script's telling words, and the script once answered no to its own quest.
    const plant = script.facts.f19!.plant;
    const restated = plant.replace("sixty", "forty");
    expect(restated).not.toBe(plant);
    scenes[scenes.length - 1] = { ...last, turns: [...last.turns.slice(0, -1), { ...finishing, standInAlso: `It is no longer true that ${restated}` }] };
    const own = makeTestApp();
    own.connect({});
    try {
      const restate = (_done: number, _total: number, said: string): void => {
        if (said !== planting.say) return;
        const world = own.worlds
          .ids()
          .map((id) => own.worlds.get(id)!)
          .find((w) => w.getWorldInput().name === script.world.name)!;
        const story = world.listStories().at(-1)!;
        const note = world.memory.listFacts({ storyId: story.id }).find((f) => f.text.includes(plant))!;
        world.memory.updateFact(note.id, { text: note.text.replace(plant, restated), about: note.about, aboutIds: note.aboutIds, knowerIds: note.knowerIds, since: note.since, pinned: note.pinned });
      };
      const played = await playScript(own.play, own.worlds, { ...script, scenes }, { standIn: true, onTurn: restate });
      expect(played.quests.listed).toContain("f19");
      expect(played.quests.asked).toContain("f19");
      expect(played.quests.rightHow).toContain("f19");
      expect(played.quests.closedOnYes).toContain("f19");
      expect(played.quests.extraAsked).toBe(0);
      expect(played.replacedEnded.f19).toBe(true);
    } finally {
      own.cleanup();
    }
  }, 120_000);

  it("reads a replaced fact by the note from the player's own line, not by a note the reply to that line left", async () => {
    // The story up to the line that replaces the plain fact f51a.
    const scenes: StoryScript["scenes"] = [];
    let taken = 0;
    for (const scene of script.scenes) {
      const turns = scene.turns.slice(0, Math.max(0, 45 - taken));
      if (turns.length === 0) break;
      taken += turns.length;
      scenes.push({ ...scene, turns });
    }
    const planting = script.scenes.flatMap((x) => x.turns).find((x) => x.plants?.includes("f51a"))!;
    expect(scenes.at(-1)!.turns.at(-1)!.replaces).toEqual(["f51a"]);
    expect(script.facts.f51a!.quest).toBeUndefined();
    const words = script.facts.f51a!.expect[0]![0]!;
    const own = makeTestApp();
    own.connect({});
    try {
      let added = 0;
      // A real narrator's reply to the planting line took the matter up, and the notes read out of that reply
      // hold the fact's telling words too. They are not the fact: they stay true when the fact is replaced.
      const takeUp = (_done: number, _total: number, said: string): void => {
        if (said !== planting.say) return;
        const world = own.worlds
          .ids()
          .map((id) => own.worlds.get(id)!)
          .find((w) => w.getWorldInput().name === script.world.name)!;
        const story = world.listStories().at(-1)!;
        const fact = world.memory.listFacts({ storyId: story.id }).find((f) => f.text.includes(planting.say))!;
        const line = world.listMessages(story.id).filter((m) => m.role === "player").at(-1)!;
        const reply = world.listMessages(story.id).filter((m) => m.role === "narrator").at(-1)!;
        // The fact's own note was read out of the player's line.
        expect(fact.source?.messageId).toBe(line.id);
        const row = world.db.get<{ run_id: number; scene_id: number }>("SELECT run_id, scene_id FROM facts WHERE id = ?", fact.id)!;
        added = world.memory.addFact({
          storyId: story.id,
          sceneId: row.scene_id,
          runId: row.run_id,
          messageId: reply.id,
          text: `Someone asked whether the van on ${words} was locked.`,
          about: [],
          aboutIds: [],
          knowerIds: fact.knowerIds,
          quote: "",
          since: "",
          origin: "notes",
        });
      };
      const played = await playScript(own.play, own.worlds, { ...script, scenes }, { standIn: true, onTurn: takeUp });
      const world = own.worlds
        .ids()
        .map((id) => own.worlds.get(id)!)
        .find((w) => w.getWorldInput().name === script.world.name)!;
      const kept = world.memory.listFacts({ storyId: world.listStories().at(-1)!.id }).find((f) => f.id === added)!;
      // The note from the reply still stands, as it should, and the fact still reads as off the record.
      expect(kept.ended).toBeNull();
      expect(played.replacedEnded.f51a).toBe(true);
      expect(played.undo).toEqual({ notesGone: true, endingBack: true, restored: true });
    } finally {
      own.cleanup();
    }
  }, 120_000);
});
