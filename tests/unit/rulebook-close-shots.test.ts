// The world's switch for ranged attacks with an enemy within 5 feet (docs/rulebook.md R183).

import { afterEach, beforeEach, expect, it } from "vitest";
import { getSetting, setSetting } from "../../src/server/rulebook/light.ts";
import { playViewAnswer } from "../../src/server/rulebook/answer.ts";
import { blow, spellFight, type SpellFight } from "../helpers/spellfight.ts";

let f: SpellFight;
beforeEach(() => {
  f = spellFight(["Fire Bolt"]);
  f.sheet("sam", { attacks: [blow("Fists", 4, "Bludgeoning"), blow("Shortbow", 6, "Piercing", "ranged")] });
  f.sheet("walter", { attacks: [blow("Fists", 4, "Bludgeoning"), blow("Sling", 4, "Bludgeoning", "ranged")] });
});
afterEach(() => f.done());

const modes = async () => {
  await f.begin("open");
  f.put(f.sam, 5, 5);
  f.put(f.walter, 6, 5);
  f.put(f.sarah, 1, 1);
  const bolt = f.cast("Fire Bolt", [f.walter]).cast!.results[0]!.attack!.mode;
  f.until(f.walter);
  const sling = f.hit(f.walter, f.sam, "Sling").attack!.mode;
  f.until(f.sam);
  return [bolt, sling, f.hit(f.sam, f.walter, "Shortbow").attack!.mode];
};

it("is the book's Disadvantage as a world starts", async () => {
  expect(getSetting(f.t.world).shotsFree).toBeUndefined();
  expect(await modes()).toEqual(["disadvantage", "disadvantage", "disadvantage"]);
});

it("switched off, makes no difference for anybody, and is switched on again", async () => {
  expect(setSetting(f.t.world, { shotsFree: true })).toMatchObject({ mode: "full", shotsFree: true });
  expect(setSetting(f.t.world, { ownMayDie: true }).shotsFree).toBe(true);
  expect(await modes()).toEqual(["normal", "normal", "normal"]);
  expect(playViewAnswer(f.t.world, f.storyId)?.shotsFree).toBe(true);
  expect(setSetting(f.t.world, { shotsFree: false })).not.toHaveProperty("shotsFree");
});
