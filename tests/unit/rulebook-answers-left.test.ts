// What is left to answer a blow with, once something else has answered it (docs/rulebook.md R182). The subclass is made up.

import { afterEach, beforeEach, expect, it } from "vitest";
import { subclassFile } from "../../src/shared/rulebook-subclass.ts";
import { answerHit, answersNow } from "../../src/server/rulebook/answer.ts";
import { castingView } from "../../src/server/rulebook/cast.ts";
import { fightNow } from "../../src/server/rulebook/fight.ts";
import { importSubclasses } from "../../src/server/rulebook/subclasses.ts";
import { usesView } from "../../src/server/rulebook/uses.ts";
import { coinTurner } from "../helpers/subclass.ts";
import { spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const quiet = { writing: false };
let f: SpellFight;
beforeEach(async () => {
  f = spellFight(["Hellish Rebuke", "Shield"]);
  const read = importSubclasses(f.t.world, [{ name: "Coin Turner", text: subclassFile(coinTurner) }]);
  expect(JSON.stringify(read)).not.toMatch(/"error":"[^"]/);
  const character = { cls: "class:wizard", level: 5, species: null, background: null, choices: null, path: { id: "coin-turner", picks: {} } };
  f.sheet("sam", { character });
  f.sheet("sarah", { character });
  f.sheet("walter", { vitals: vitals(200, { initiative: -5 }) });
});
afterEach(() => f.done());

const offered = (): string[] => (answersNow(f.t.world, f.storyId)?.answers ?? []).filter((a) => a.personId === f.sam).map((a) => a.id).filter((x, i, all) => all.indexOf(x) === i).sort();
const answer = (id: string, by = f.sam) => {
  const it = answersNow(f.t.world, f.storyId)!.answers.find((a) => a.id === id && a.personId === by)!;
  return answerHit(f.t.world, f.storyId, { answer: id, personId: by, ...(it.amount === undefined ? {} : { amount: it.amount }) }, quiet);
};
/** Walter's turn, and his blow at Sam. */
const struck = async (): Promise<void> => {
  await f.begin();
  f.until(f.walter);
  f.hit(f.walter, f.sam);
};

it("something that takes no Reaction leaves the Reaction for the same blow when it still lands", async () => {
  await struck();
  const at = answersNow(f.t.world, f.storyId)!.messageId;
  expect(offered()).toEqual(["hellish-rebuke", "own-dull", "own-turn", "shield"]);
  f.d20s(8);
  answer("own-turn");
  const now = answersNow(f.t.world, f.storyId)!;
  // The coin is spent on this blow and is not offered for it again. All else is, by the attack as it stands now.
  expect(offered()).toEqual(["hellish-rebuke", "own-dull", "shield"]);
  expect(now.messageId).toBeGreaterThan(at);
  expect(now.words).toMatch(/^Walter Brask still hits Sam Calloway with Fists: 13 against Armor Class 12/);
  expect(f.left(f.sam).reaction).toBe(true);
  const hp = f.hp(f.sam);
  answer("hellish-rebuke");
  expect(f.hp(f.sam)).toBe(hp);
  expect(f.hp(f.walter)).toBeLessThan(200);
  expect(answersNow(f.t.world, f.storyId)).toBeNull();
});

it("and nothing is left to answer when the blow misses now", async () => {
  await struck();
  f.d20s(3);
  answer("own-turn");
  expect(f.hp(f.sam)).toBe(60);
  expect(answersNow(f.t.world, f.storyId)).toBeNull();
  expect(castingView(f.t.world, f.storyId).find((c) => c.personId === f.sam)!.spells.find((s) => s.name === "Hellish Rebuke")!.way?.answers).toBeUndefined();
});

it("Shield after it meets the die as it was thrown again, and the blow is not answered by the same coin twice", async () => {
  // A 15 is 20 to hit, which Shield's 17 would not turn. Thrown again it is a 10, and 15 misses against 17.
  await f.begin();
  f.until(f.walter);
  f.d20s(15, 10);
  f.hit(f.walter, f.sam);
  answer("own-turn");
  expect(answersNow(f.t.world, f.storyId)!.answers.find((a) => a.id === "shield")!.would).toBe("It would miss: 15 against Armor Class 17.");
  const made = answer("shield");
  expect(made.attack).toMatchObject({ hit: false, ac: 17 });
  expect(made.attack!.because.join(" ")).toContain("Turn a Coin: the die was thrown again, and is a 10.");
  expect(made.answered).toBe("Turn a Coin and Shield");
  expect(f.hp(f.sam)).toBe(60);
  expect(f.lines().filter((l) => l.dice.attack)).toHaveLength(1);
});

it("a Reaction that was not enough leaves what takes none", async () => {
  await f.begin();
  f.until(f.walter);
  f.d20s(15, 10);
  f.hit(f.walter, f.sam);
  answer("shield");
  expect(offered()).toEqual(["own-dull", "own-turn"]);
  // 20 hit against 17. Thrown again it is 15, and a miss.
  answer("own-turn");
  expect(f.hp(f.sam)).toBe(60);
  expect(answersNow(f.t.world, f.storyId)).toBeNull();
});

it("what gave Hit Points back stands, and what comes after a blow is offered for the rest of it", async () => {
  f.dies(4);
  await struck();
  const hurt = 60 - f.hp(f.sam);
  answer("own-dull");
  expect(60 - f.hp(f.sam)).toBe(Math.floor(hurt / 2));
  expect(offered()).toContain("hellish-rebuke");
  expect(offered()).not.toContain("shield");
  answer("own-turn");
  // Thrown again it is no lower: the half that is left stands.
  expect(60 - f.hp(f.sam)).toBe(Math.floor(hurt / 2));
});

it("a friend's Reaction that was not enough leaves theirs to whoever was hit", async () => {
  await struck();
  answer("own-step", f.sarah);
  expect(answersNow(f.t.world, f.storyId)!.words).toContain("15 against Armor Class 14");
  expect(offered()).toEqual(["hellish-rebuke", "own-dull", "own-turn", "shield"]);
  expect(f.left(f.sarah).reaction).toBe(false);
  answer("hellish-rebuke");
  expect(f.hp(f.walter)).toBeLessThan(200);
});

it("nothing changes a roll once the fight has gone on, whoever's turn it is", async () => {
  await struck();
  f.next();
  f.until(f.sam);
  const actions = usesView(f.t.world, f.storyId).find((u) => u.personId === f.sam)!.actions;
  expect(actions.find((a) => a.id === "own-turn")!.why).not.toBe("");
  expect(fightNow(f.t.world, f.storyId)!.turn).toBe(f.sam);
});
