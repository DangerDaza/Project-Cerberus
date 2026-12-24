// Phases: who a person is for a stretch of the story. The narrator is told the
// phase they are in and never another one; a move happens when the story shows
// its turning point, and takes hold when the scene ends.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PhaseCard } from "../../src/shared/rules.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { giveCondition, listConditions } from "../../src/server/rules/conditions.ts";
import { checkPhases, listArcs, phaseLines, setArc, type ArcState } from "../../src/server/rules/phases.ts";
import { STARTER_CONDITIONS } from "../../src/shared/rules.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const THREE: PhaseCard[] = [
  { name: "Warm", wants: "ONE-WANT a quiet evening", does: "ONE-DOES asks about Sam's day", ifAsked: "ONE-ASKED only tired", movesOnWhen: "Sam mentions the letter" },
  { name: "Guarded", wants: "TWO-WANT to know what the letter said", does: "TWO-DOES keeps the talk on small things", ifAsked: "TWO-ASKED work has been long", movesOnWhen: "Sam shows her the letter" },
  { name: "Plain", wants: "THREE-WANT to have it said", does: "THREE-DOES says what she thinks", ifAsked: "THREE-ASKED the plain answer", movesOnWhen: "" },
];

function arc(more: Partial<ArcState> = {}): ArcState {
  return { id: 1, personId: 1, phases: THREE, current: 0, next: null, sealed: false, movedInScenes: [], ...more };
}

describe("phases on paper", () => {
  it("needs at least two, each with a name, something to do, and a way out", () => {
    expect(() => checkPhases([THREE[0]!])).toThrow(/at least 2 phases/);
    expect(() => checkPhases([{ ...THREE[0]!, name: "" }, THREE[2]!])).toThrow(/Phase 1 needs a name/);
    expect(() => checkPhases([{ ...THREE[0]!, does: "" }, THREE[2]!])).toThrow(/what they do/);
    expect(() => checkPhases([{ ...THREE[0]!, movesOnWhen: "" }, THREE[2]!])).toThrow(/what moves them on/);
    expect(() => checkPhases([THREE[0]!, { ...THREE[2]!, name: "warm" }])).toThrow(/its own name/);
    expect(() => checkPhases(Array.from({ length: 7 }, (_, i) => ({ ...THREE[0]!, name: `P${i}` })))).toThrow(/at most 6/);
  });

  it("drops the last phase's way out, because there is nowhere left to go", () => {
    const checked = checkPhases([THREE[0]!, { ...THREE[1]!, movesOnWhen: "something" }]);
    expect(checked[1]!.movesOnWhen).toBe("");
  });

  it("tells the narrator the phase a person is in and nothing of any other", () => {
    const people = [{ id: 1, name: "Nine Coins" }];
    const first = phaseLines(people, [arc()]).text;
    expect(first).toBe(
      "<now>\nNine Coins:\n- Wants, at this point: ONE-WANT a quiet evening.\n- What they do: ONE-DOES asks about Sam's day.\n- If asked what is wrong, or why they are acting this way, they answer along these lines: ONE-ASKED only tired.\n</now>",
    );
    const second = phaseLines(people, [arc({ current: 1 })]).text;
    expect(second).toContain("TWO-DOES");
    for (const other of ["ONE-", "THREE-", "Warm", "Guarded", "Plain", "Sam mentions", "Sam shows her"]) expect(second).not.toContain(other);
  });

  it("makes a second rendering with nothing sealed in it", () => {
    const people = [
      { id: 1, name: "Nine Coins" },
      { id: 2, name: "Walter Brask" },
    ];
    const both = phaseLines(people, [arc({ sealed: true }), arc({ id: 2, personId: 2, current: 1 })]);
    expect(both.text).toContain("ONE-DOES");
    expect(both.shown).not.toContain("ONE-");
    expect(both.shown).toContain("Walter Brask:\n- Wants, at this point: TWO-WANT");
    expect(phaseLines(people, [arc({ sealed: true })]).shown).toBe("");
  });
});

describe("phases in a world", () => {
  let t: TestApp;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    standinHeard.length = 0;
  });
  afterEach(() => t.cleanup());

  const nine = (): number => personId(t.world, "Nine Coins");
  const say = async (storyId: number, text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const nextScene = async (storyId: number): Promise<void> => {
    t.play.endScene(t.world, storyId, { scene: { place: "The kitchen at home", storyTime: "2026-03-04T08:00", weather: "" }, castIds: [nine()] });
    await t.play.settled(t.world, storyId);
  };
  /** The newest thing the narrator was sent. */
  const narrator = () => standinHeard.filter((h) => h.job === "The narrator's rules").at(-1)!;
  const keeperCalls = () => standinHeard.filter((h) => h.job === "The keeper's rules");
  /** What the screen shows of the last reply's prompt. */
  const shown = (storyId: number): string => {
    const last = t.play.getState(t.world, storyId).messages.filter((m) => m.role === "narrator").at(-1)!;
    const view = t.play.promptView(t.world, storyId, last.id, last.variant!.id);
    return view.messages.flatMap((m) => m.parts.map((p) => p.text)).join("\n");
  };
  const stateOf = (storyId: number) => t.play.getState(t.world, storyId).arcs.find((a) => a.personId === nine());
  const engine = () => listArcs(t.world, t.world.rules.all, { personId: nine() })[0];
  const count = (text: string, needle: string): number => text.split(needle).length - 1;

  it("tells the narrator only the phase she is in", async () => {
    const storyId = await startStory(t);
    t.play.setPhases(t.world, nine(), THREE);
    await say(storyId, "I sit down at the table.");
    expect(narrator().last).toContain("<now>\nNine Coins:\n- Wants, at this point: ONE-WANT");
    for (const later of ["TWO-", "THREE-", "Sam shows her the letter"]) expect(narrator().all).not.toContain(later);
    // What moves her on is for the note-taker, never for the narrator.
    expect(narrator().all).not.toContain("Sam mentions the letter");
    expect(shown(storyId)).toContain("ONE-DOES");
    expect(stateOf(storyId)).toMatchObject({ current: 0, next: null });
  });

  it("moves her on when the passage shows the turning point, and not before the scene ends", async () => {
    const storyId = await startStory(t);
    t.play.setPhases(t.world, nine(), THREE);
    await say(storyId, "Nine Coins reaches a turning point.");
    expect(stateOf(storyId)).toMatchObject({ current: 0, next: { to: 1, origin: "notes", quote: "Nine Coins reaches a turning point." } });

    // Still the same scene: she carries on as she was.
    await say(storyId, "I dry the cups.");
    expect(narrator().last).toContain("ONE-DOES");
    expect(narrator().last).not.toContain("TWO-");

    await nextScene(storyId);
    expect(stateOf(storyId)).toMatchObject({ current: 1, next: null });
    await say(storyId, "Good morning.");
    expect(narrator().last).toContain("TWO-DOES");
    expect(narrator().last).not.toContain("ONE-");
    expect(narrator().last).not.toContain("THREE-");
  });

  it("goes one phase at a time, and stops at the last", async () => {
    const storyId = await startStory(t);
    t.play.setPhases(t.world, nine(), THREE);
    await say(storyId, "Nine Coins reaches a turning point.");
    // A second turning point in the same scene has nothing to act on: one move is already waiting.
    await say(storyId, "Nine Coins reaches a turning point.");
    expect(stateOf(storyId)).toMatchObject({ current: 0, next: { to: 1 } });
    await nextScene(storyId);
    await say(storyId, "Nine Coins reaches a turning point.");
    await nextScene(storyId);
    expect(stateOf(storyId)).toMatchObject({ current: 2, next: null });
    await say(storyId, "Nine Coins reaches a turning point.");
    expect(stateOf(storyId)).toMatchObject({ current: 2, next: null });
    expect(() => t.play.moveOn(t.world, storyId, stateOf(storyId)!.id)).toThrow(/last phase/);
  });

  it("takes the move back when the reply that showed it is undone, and when the scene is reopened", async () => {
    const storyId = await startStory(t);
    t.play.setPhases(t.world, nine(), THREE);
    await say(storyId, "Nine Coins reaches a turning point.");
    t.play.undo(t.world, storyId);
    expect(stateOf(storyId)).toMatchObject({ current: 0, next: null });

    await say(storyId, "Nine Coins reaches a turning point.");
    await nextScene(storyId);
    expect(stateOf(storyId)).toMatchObject({ current: 1 });
    // Undo takes the new scene back. The old one is open again, so the move waits again.
    t.play.undo(t.world, storyId);
    expect(stateOf(storyId)).toMatchObject({ current: 0, next: { to: 1 } });
  });

  it("keeps one move, not two, when a reply's notes are taken again", async () => {
    const storyId = await startStory(t);
    t.play.setPhases(t.world, nine(), THREE);
    await say(storyId, "Nine Coins reaches a turning point.");
    t.play.retryNotes(t.world, storyId);
    await t.play.settled(t.world, storyId);
    expect(stateOf(storyId)).toMatchObject({ current: 0, next: { to: 1 } });
    await nextScene(storyId);
    expect(stateOf(storyId)).toMatchObject({ current: 1, next: null });
  });

  it("will not move her on a quote that is not in the message", async () => {
    const storyId = await startStory(t);
    t.play.setPhases(t.world, nine(), THREE);
    t.connect({ model: "stand-in-bad-notes" });
    await say(storyId, "Nine Coins reaches a turning point.");
    expect(stateOf(storyId)).toMatchObject({ current: 0, next: null });
    expect(t.play.getState(t.world, storyId).notes.rejected.map((r) => r.text)).toContain("Nine Coins reached a turning point");
  });

  it("can be moved on by hand, and that can be taken back", async () => {
    const storyId = await startStory(t);
    t.play.setPhases(t.world, nine(), THREE);
    const id = stateOf(storyId)!.id;
    t.play.moveOn(t.world, storyId, id);
    expect(stateOf(storyId)).toMatchObject({ current: 0, next: { to: 1, origin: "player" } });
    expect(() => t.play.moveOn(t.world, storyId, id)).toThrow(/already waiting/);
    t.play.stayPut(t.world, id);
    expect(stateOf(storyId)).toMatchObject({ current: 0, next: null });
    expect(() => t.play.stayPut(t.world, id)).toThrow(/No move is waiting/);
  });

  it("keeps where she stands when her phases are rewritten, and never gives phases to your own character", async () => {
    const storyId = await startStory(t);
    t.play.setPhases(t.world, nine(), THREE);
    t.play.moveOn(t.world, storyId, stateOf(storyId)!.id);
    await nextScene(storyId);
    t.play.setPhases(t.world, nine(), [THREE[0]!, { ...THREE[1]!, does: "TWO-REWRITTEN" }, THREE[2]!]);
    expect(stateOf(storyId)).toMatchObject({ current: 1 });
    expect(stateOf(storyId)!.phases[1]!.does).toBe("TWO-REWRITTEN");
    expect(() => t.play.setPhases(t.world, personId(t.world, "Sam Calloway"), THREE)).toThrow(/character you play/);
    t.play.removePhases(t.world, nine());
    expect(stateOf(storyId)).toBeUndefined();
  });

  it("tells earlier scenes in short once she has moved on, keeping the last exchange", async () => {
    const storyId = await startStory(t);
    t.play.setPhases(t.world, nine(), THREE);
    await say(storyId, "I put the kettle on.");
    await say(storyId, "Nine Coins reaches a turning point.");
    await say(storyId, "I dry the cups.");
    await nextScene(storyId);
    await say(storyId, "Good morning.");
    const all = narrator().all;
    // Of the first scene's four replies only the last is still sent word for word, with the line it answered.
    expect(count(all, "(Stand-in narrator: scripted text, no AI.)")).toBe(1);
    expect(all).toContain("<scene number=\"1\" told=\"in short\">");
    expect(all.indexOf("I dry the cups.", all.indexOf("</scene>"))).toBeGreaterThan(0);
  });

  it("sends the scene before in full when nobody has moved on", async () => {
    const storyId = await startStory(t);
    t.play.setPhases(t.world, nine(), THREE);
    await say(storyId, "I put the kettle on.");
    await nextScene(storyId);
    await say(storyId, "Good morning.");
    expect(narrator().all).not.toContain('<scene number="1" told="in short">');
    expect(count(narrator().all, "(Stand-in narrator: scripted text, no AI.)")).toBe(2);
  });

  describe("sealed", () => {
    const seal = (): void => {
      const made = setArc(t.world, nine(), THREE, { byHand: false });
      expect(made?.sealed).toBe(true);
    };

    it("plays a sealed phase without any screen being able to see it", async () => {
      const storyId = await startStory(t);
      seal();
      await say(storyId, "I sit down at the table.");
      expect(narrator().last).toContain("ONE-DOES");

      const state = t.play.getState(t.world, storyId);
      expect(state.arcs).toEqual([]);
      for (const word of ["ONE-", "TWO-", "THREE-", "Guarded", "Sam mentions the letter"]) {
        expect(JSON.stringify(state)).not.toContain(word);
        expect(shown(storyId)).not.toContain(word);
      }
      expect(shown(storyId)).not.toContain("<now>");
      // On disk: scrambled where it is kept, and absent from the prompt saved with the reply.
      const rows = t.world.db.all<{ body: string }>("SELECT body FROM entries WHERE sealed = 1");
      expect(rows.length).toBe(1);
      expect(rows[0]!.body.startsWith("s1:")).toBe(true);
      const prompts = t.world.db.all<{ prompt: string | null }>("SELECT prompt FROM variants");
      expect(prompts.map((r) => r.prompt ?? "").join("\n")).not.toContain("ONE-");
      // The screen cannot move her on or take her phases away either.
      expect(() => t.play.moveOn(t.world, storyId, engine()!.id)).toThrow(/last phase/);
      expect(() => t.play.removePhases(t.world, nine())).toThrow(/no phases/);
      expect(engine()).toMatchObject({ current: 0, sealed: true });
    });

    it("is moved on by the keeper, which the note-taker and the screen never hear about", async () => {
      const storyId = await startStory(t);
      seal();
      await say(storyId, "I sit down at the table.");
      // The note-taker is not shown a sealed turning point. The keeper is.
      const noteTaker = standinHeard.filter((h) => h.job === "The note-taker's rules").at(-1)!;
      expect(noteTaker.all).not.toContain("Sam mentions the letter");
      expect(noteTaker.last).not.toContain("# Turning points");
      expect(keeperCalls().at(-1)!.all).toContain("Nine Coins reaches a turning point when: Sam mentions the letter");

      await say(storyId, "Nine Coins reaches a turning point.");
      expect(engine()).toMatchObject({ current: 0, next: { to: 1, origin: "notes" } });
      const state = t.play.getState(t.world, storyId);
      expect(state.arcs).toEqual([]);
      expect(state.notes.rejected).toEqual([]);

      await nextScene(storyId);
      await say(storyId, "Good morning.");
      expect(narrator().last).toContain("TWO-DOES");
      expect(narrator().last).not.toContain("ONE-");
      // She has moved on, so the narrator gets the first scene in short. The screen's
      // view of the prompt does not show that anything decided so.
      expect(narrator().all).toContain('<scene number="1" told="in short">');
      expect(shown(storyId)).not.toContain('told="in short"');
      expect(shown(storyId)).not.toContain("TWO-");

      // Undo takes back the reply and the new scene with it, so the move waits again.
      t.play.undo(t.world, storyId);
      expect(engine()).toMatchObject({ current: 0, next: { to: 1 } });
      // Undo once more and the reply that showed the turning point is gone, and the move with it.
      t.play.undo(t.world, storyId);
      expect(engine()).toMatchObject({ current: 0, next: null });
    });

    it("asks the keeper nothing when nothing sealed is in the room", async () => {
      const storyId = await startStory(t);
      t.play.setPhases(t.world, nine(), THREE);
      await say(storyId, "Nine Coins reaches a turning point.");
      expect(keeperCalls()).toEqual([]);
    });

    it("lets the keeper end a sealed condition when the story shows its ending", async () => {
      const storyId = await startStory(t);
      const smitten = STARTER_CONDITIONS.find((c) => c.name === "Smitten")!;
      giveCondition(t.world, { ...smitten, cause: "", target: "", how: "", strength: 2, seen: "sealed" }, { personId: nine(), origin: "knife", since: "" });
      await say(storyId, "Nine Coins is no longer smitten.");
      expect(listConditions(t.world.rules.all, { personId: nine() })).toEqual([]);
      expect(t.play.getState(t.world, storyId).notes.rejected).toEqual([]);
      t.play.undo(t.world, storyId);
      expect(listConditions(t.world.rules.all, { personId: nine() }).map((c) => c.name)).toEqual(["Smitten"]);
    });

    it("gives way without a word when phases are written by hand, and is never sealed over them", async () => {
      const storyId = await startStory(t);
      seal();
      t.play.setPhases(t.world, nine(), [THREE[0]!, THREE[2]!]);
      expect(engine()).toMatchObject({ sealed: false, current: 0 });
      expect(engine()!.phases.length).toBe(2);
      expect(stateOf(storyId)!.phases.length).toBe(2);
      expect(setArc(t.world, nine(), THREE, { byHand: false })).toBeNull();
      expect(engine()!.phases.length).toBe(2);
    });

    it("says nothing when the keeper fails", async () => {
      const storyId = await startStory(t);
      seal();
      t.connect({ model: "stand-in-unreadable-notes" });
      await say(storyId, "Nine Coins reaches a turning point.");
      expect(engine()).toMatchObject({ current: 0, next: null });
      const notes = t.play.getState(t.world, storyId).notes;
      // The note-taker's own failure is shown. Nothing about a second reading is.
      expect(JSON.stringify(notes)).not.toContain("keeper");
      expect(JSON.stringify(notes)).not.toContain("turning point");
    });
  });
});
