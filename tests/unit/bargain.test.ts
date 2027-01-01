// Evil's bargain, with the scripted stand-in: what counts as a loss, who can
// be made to pay, that nothing gives the price away before the choice, and
// that the story is then told of both halves, one at a time.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { addDeath } from "../../src/server/links/deaths.ts";
import { linkByHand } from "../../src/server/links/web.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { changeHitPoints, standingNow } from "../../src/server/rulebook/full.ts";
import { setSetting } from "../../src/server/rulebook/light.ts";
import { BARGAIN_REST, BARGAIN_RULES_LABEL, readBargain, setBargains, whoPays, type BargainAsk } from "../../src/server/rules/bargain.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";
import { recordExposed } from "../../src/server/rules/heads.ts";

const PASSAGE = "The cards turned over. Sam had lost the whole purse, and the table laughed.";
const ask: BargainAsk = {
  scene: { place: "The Ferry Inn", when: "" },
  playerName: "Sam Calloway",
  present: ["Sam Calloway"],
  others: [
    { id: 2, name: "Sarah Calloway", tie: "Sarah Calloway is married to Sam Calloway", about: "Sam's wife." },
    { id: 3, name: "Walter Brask", tie: "", about: "A neighbour." },
  ],
  passage: PASSAGE,
  hurt: null,
};
const offer = (o: object = {}) => ({ gain: "The purse is yours again.", becomes: "Sam has the purse.", who: "Walter Brask", price: "Walter loses his house.", event: "Walter's house burns.", ...o });
const answer = (a: object = {}, b: object = {}, lost: object = {}) =>
  JSON.stringify({ lost: { what: "You lost the purse.", weight: 3, quote: "Sam had lost the whole purse", ...lost }, offers: [offer(a), offer({ gain: "They lose more than you did.", who: "Sarah Calloway", price: "Sarah goes blind.", event: "Sarah wakes blind.", ...b })] });

describe("reading what Evil wrote", () => {
  it("keeps two whole offers, each on somebody by their own record", () => {
    const made = readBargain(`Here.\n${answer()}`, ask)!;
    expect(made.loss).toBe("You lost the purse.");
    expect(made.offers.map((o) => [o.whoId, o.who])).toEqual([[3, "Walter Brask"], [2, "Sarah Calloway"]]);
  });

  it("offers nothing where nothing was lost, or the loss is light or not in the story", () => {
    expect(readBargain('{"lost":null}', ask)).toBeNull();
    expect(readBargain("no", ask)).toBeNull();
    expect(readBargain(answer({}, {}, { weight: 2 }), ask)).toBeNull();
    expect(readBargain(answer({}, {}, { quote: "Sam had lost an arm" }), ask)).toBeNull();
  });

  it("lets nobody pay who is not on the list, the player least of all", () => {
    for (const who of ["Your brother", "Tom Calloway", "Sam Calloway", "Calloway", ""]) expect(readBargain(answer({ who, price: `${who} loses his house.`, event: `${who} loses it.` }), ask), who).toBeNull();
    // A price that says somebody else than it names.
    expect(readBargain(answer({ price: "Your brother loses his house." }), ask)).toBeNull();
  });

  it("gives nobody kin the record knows nothing of", () => {
    expect(readBargain(answer({ price: "Walter, your brother, loses his house." }), ask)).toBeNull();
    expect(readBargain(answer({}, { price: "Your wife Sarah goes blind." }), ask)).not.toBeNull();
  });

  it("throws out an offer that gives its price away", () => {
    for (const gain of ["The purse is yours, at a price.", "Somebody else pays and you have the purse.", "Walter hands you the purse."]) expect(readBargain(answer({ gain }), ask), gain).toBeNull();
    expect(readBargain(answer({}, { gain: "The purse is yours again." }), ask)).toBeNull();
  });

  it("heals only where there is something to heal, and with one offer of the two", () => {
    expect(readBargain(answer({ heals: true }), ask)!.offers[0].heals).toBe(false);
    const made = readBargain(answer({ heals: true }, { heals: true }), { ...ask, hurt: { hp: 0, max: 9 } })!;
    expect(made.offers.map((o) => o.heals)).toEqual([true, false]);
  });
});

describe("a bargain in a story", () => {
  let t: TestApp;
  const LOST = "Sam has lost the whole purse. The tension is 6.";
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    standinHeard.length = 0;
    t.play.notes.headsAsleep = false;
    t.play.notes.headDice = () => 0;
    t.app.setTuning({ on: true, evilWait: 20, evilDice: 0, chaosWait: 20 });
  });
  afterEach(() => t.cleanup());

  const say = async (storyId: number, text: string) => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const now = (storyId: number) => t.play.getState(t.world, storyId);
  const asked = () => standinHeard.filter((h) => h.job === BARGAIN_RULES_LABEL).length;
  const told = () => standinHeard.filter((h) => h.job === "The narrator's rules").at(-1)!.last;
  /** Everything on the disk, as anybody could read it. */
  const onDisk = (dir = t.dir): string => readdirSync(dir).map((f) => join(dir, f)).map((f) => (statSync(f).isDirectory() ? onDisk(f) : readFileSync(f, "latin1"))).join("\n");

  it("offers after a loss, and says nowhere what it costs or whom", async () => {
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, "I sit down.");
    expect(asked()).toBe(0);
    await say(storyId, LOST);
    const state = now(storyId);
    expect(state.bargain.offer).toMatchObject({ loss: "You have lost whole purse.", offers: [expect.any(String), expect.any(String)] });
    expect(Object.keys(state.bargain.offer!).sort()).toEqual(["id", "loss", "offers"]);
    expect(JSON.stringify(state)).not.toContain("breaks a leg");
    expect(JSON.stringify(t.world.rules.open.list("bargain_price", { storyId }))).toBe("[]");
    expect(onDisk()).not.toContain("breaks a leg");
  });

  it("says the price once one is taken, then tells the narrator of the gain, and later of the price", async () => {
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, LOST);
    const { id } = now(storyId).bargain.offer!;
    expect(t.play.answerBargain(t.world, storyId, id, 0)).toEqual({ price: "Walter Brask breaks a leg. It will never be right." });
    expect(now(storyId).bargain).toMatchObject({ offer: null, taken: { price: "Walter Brask breaks a leg. It will never be right.", paid: false } });
    expect(() => t.play.answerBargain(t.world, storyId, id, 1)).toThrow("no longer stands");
    expect(() => t.play.regenerate(t.world, storyId)).toThrow("bargain");

    await say(storyId, "I get up.");
    expect(told()).toContain("All that was lost is back as it was.");
    expect(told()).not.toContain("breaks a leg");
    await say(storyId, "I walk on.");
    expect(told()).toContain("Walter Brask falls on the stairs");
    expect(now(storyId).bargain.taken!.paid).toBe(true);
    expect(now(storyId).marks.map((m) => m.head)).toEqual(["evil", "evil"]);
    await say(storyId, "I rest.");
    expect(told()).not.toContain("<happens>");
  });

  it("waits a reply when a secret that came out has its own thing to do", async () => {
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, LOST);
    t.play.answerBargain(t.world, storyId, now(storyId).bargain.offer!.id, 0);
    const turn = t.world.listTurns(storyId).at(-1)!;
    const exposed = { coverId: 1, personId: personId(t.world, "Walter Brask"), name: "Walter Brask", matter: "the ledger", truth: "He burned it.", lines: ["Walter locks the gate."] };
    recordExposed(t.world, { storyId, turnId: turn.id, runId: null, sceneId: turn.scene_id, exposed, line: 0 });
    await say(storyId, "I get up.");
    expect(told()).toContain("Walter locks the gate.");
    expect(told()).not.toContain("All that was lost is back as it was.");
    await say(storyId, "I look round.");
    expect(told()).toContain("All that was lost is back as it was.");
    await say(storyId, "I walk on.");
    await say(storyId, "I sit.");
    expect(now(storyId).bargain.taken!.paid).toBe(true);
  });

  it("tells it again when the story left it out, and lets it go in the end", async () => {
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, LOST);
    t.play.answerBargain(t.world, storyId, now(storyId).bargain.offer!.id, 0);
    let times = 0;
    for (let i = 0; i < 9; i++) {
      await say(storyId, "I wait. Nothing may happen now.");
      if (told().includes("falls on the stairs")) times++;
    }
    expect(times).toBe(4);
    expect(now(storyId).bargain.taken!.paid).toBe(true);
  });

  it("keeps the loss for who walks away, or goes on without an answer, and then stays away for long", async () => {
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, LOST);
    const { id } = now(storyId).bargain.offer!;
    expect(t.play.answerBargain(t.world, storyId, id, null)).toBeNull();
    expect(now(storyId).bargain).toMatchObject({ offer: null, taken: null });
    for (let i = 1; i < BARGAIN_REST; i++) await say(storyId, LOST);
    expect(asked()).toBe(1);
    await say(storyId, LOST);
    expect(now(storyId).bargain.offer).not.toBeNull();
    await say(storyId, "I go on.");
    expect(now(storyId).bargain.offer).toBeNull();
    expect(() => t.play.answerBargain(t.world, storyId, id, 0)).toThrow("no longer stands");
  });

  it("goes with its reply on Undo, and with another version of it", async () => {
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, LOST);
    const first = now(storyId).bargain.offer!.id;
    t.play.regenerate(t.world, storyId);
    await t.play.settled(t.world, storyId);
    expect(now(storyId).bargain.offer!.id).not.toBe(first);
    t.play.answerBargain(t.world, storyId, now(storyId).bargain.offer!.id, 0);
    t.play.undo(t.world, storyId);
    expect(now(storyId).bargain).toMatchObject({ offer: null, taken: null });
  });

  it("can be switched off, and sleeps when Evil does", async () => {
    setBargains(t.app, false);
    const storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, LOST);
    setBargains(t.app, true);
    t.app.setHead("evil", { ...t.app.getHead("evil"), enabled: false });
    await say(storyId, LOST);
    expect(asked()).toBe(0);
  });

  it("knows who the player's character knows by the world's own record", async () => {
    const id = (n: string) => personId(t.world, n);
    const storyId = await startStory(t, ["Walter Brask"]);
    const names = () => whoPays(t.world, storyId).map((p) => p.name).sort();
    const before = names();
    expect(before).toContain("Walter Brask");
    expect(before).not.toContain("Sam Calloway");
    const stranger = t.world.createPerson({ ...t.world.getPerson(id("Walter Brask"))!, name: "Ines Roth", summary: "" } as never).id;
    expect(names()).toEqual(before);
    linkByHand(t.world, { type: "TIE", kind: "family", from: stranger, to: id("Sam Calloway"), words: "sister" });
    expect(whoPays(t.world, storyId).find((p) => p.id === stranger)!.tie).toContain("sister");
    linkByHand(t.world, { type: "TIE", kind: "enemy", from: id("Walter Brask"), to: id("Sam Calloway") });
    expect(names()).not.toContain("Walter Brask");
    addDeath(t.world, { personId: stranger, byId: null, how: "fever", day: "", place: "", quote: "", storyId, sceneId: null, runId: null, messageId: null });
    expect(names()).not.toContain("Ines Roth");
  });

  it("gives the Hit Points back where the app counts them, and Undo takes the whole bargain off", async () => {
    setSetting(t.world, { mode: "full" });
    const storyId = await startStory(t, ["Walter Brask"]);
    const sam = personId(t.world, "Sam Calloway");
    await say(storyId, "I sit down.");
    changeHitPoints(t.world, storyId, { personId: sam, action: "damage", amount: 2 }, { writing: false });
    const hurt = standingNow(t.world, storyId, sam).hp;
    await say(storyId, LOST);
    t.play.answerBargain(t.world, storyId, now(storyId).bargain.offer!.id, 0);
    expect(standingNow(t.world, storyId, sam).hp).toBe(hurt + 2);
    t.play.undo(t.world, storyId);
    expect(standingNow(t.world, storyId, sam).hp).toBe(hurt);
    expect(now(storyId).bargain).toMatchObject({ offer: null, taken: null });
  });
});
