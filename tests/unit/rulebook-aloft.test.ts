// Up in the air, and moved about (docs/rulebook.md R159 to R161): Fly, Levitate, Dimension Door, Thunderwave and Gust of Wind.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FLY, LEVITATE, fallDice, heightOf } from "../../src/shared/rulebook-aloft.ts";
import { standOf } from "../../src/shared/rulebook-board.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { boardNow, mapView, walkTo } from "../../src/server/rulebook/board.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { blow, spellFight, spellSays, type SpellFight } from "../helpers/spellfight.ts";

const quiet = { writing: false };
let f: SpellFight;
const up = (who: number, feet: number, by = f.sam) => grab(f.t.world, f.storyId, { personId: by, targetId: who, does: "height", feet }, quiet);
const height = (who: number) => heightOf(lastingNow(f.t.world, f.storyId), who);
/** Sam's next turn. */
const round = () => {
  f.until(f.sarah);
  f.until(f.sam);
};
const at = (who: number) => standOf(boardNow(f.t.world, f.storyId)!, who)!;

beforeEach(() => {
  f = spellFight([FLY, LEVITATE, "Dimension Door", "Misty Step", "Thunderwave", "Gust of Wind", "Grease", "Cure Wounds"]);
});
afterEach(() => f.done());

describe("the book's words", () => {
  it("are the ones these rules quote", () => {
    expect(spellSays("fly")).toContain("the target gains a Fly Speed of 60 feet and can hover. When the spell ends, the target falls if it is still aloft unless it can stop the fall.");
    expect(spellSays("levitate")).toContain("You can change the target's altitude by up to 20 feet in either direction on your turn. If you are the target, you can move up or down as part of your move. Otherwise, you can take a Magic action to move the target");
    expect(spellSays("levitate")).toContain("the target floats gently to the ground if it is still aloft");
    expect(spellSays("dimension-door")).toContain("The creature must be within 5 feet of you when you teleport, and it teleports to a space within 5 feet of your destination space.");
    expect(spellSays("thunderwave")).toContain("takes 2d8 Thunder damage and is pushed 10 feet away from you");
    expect(spellSays("gust-of-wind")).toContain("must succeed on a Strength saving throw or be pushed 15 feet away from you in a direction following the Line. A creature that ends its turn in the Line must make the same save.");
    expect(spellSays("gust-of-wind")).toContain("As a Bonus Action on your later turns, you can change the direction in which the Line blasts from you.");
  });
  it("a fall is 1d6 for every 10 feet, 20 at the most", () => {
    expect([5, 10, 25, 60, 200, 600].map(fallDice)).toEqual([0, 1, 2, 6, 20, 20]);
  });
});

describe("Fly", () => {
  it("gives a Fly Speed, and rising costs its feet", async () => {
    await f.begin();
    f.cast(FLY, [f.sam]);
    expect(f.whats(f.sam)).toContain("flies");
    expect(() => up(f.sam, 65)).toThrow(/60 feet left/);
    up(f.sam, 40);
    expect(height(f.sam)).toBe(40);
    expect(f.last().text).toContain("rises to 40 feet");
    expect(() => up(f.sam, 10)).toThrow(/20 feet left/);
    up(f.sam, 20);
    expect(height(f.sam)).toBe(20);
  });
  it("keeps blows by hand away both ways, and not a shot", async () => {
    f.sheet("walter", { attacks: [blow("Knife"), blow("Bow", 8, "Piercing", "ranged")] });
    await f.begin();
    f.cast(FLY, [f.sam]);
    up(f.sam, 30);
    f.until(f.walter);
    expect(() => f.hit(f.walter, f.sam, "Knife")).toThrow(/30 feet up in the air/);
    f.hit(f.walter, f.sam, "Bow", { how: "ranged" });
  });
  it("ended, whoever is up falls and lies Prone", async () => {
    await f.begin();
    f.cast(FLY, [f.sam]);
    up(f.sam, 40);
    const was = f.hp(f.sam);
    round();
    f.cast("Gust of Wind", [f.walter]);
    expect(height(f.sam)).toBe(0);
    expect(f.hp(f.sam)).toBe(was - 8);
    expect(f.whats(f.sam)).toContain("prone");
    expect(f.whats(f.sam)).not.toContain("falls");
  });
  it("on the ground again, nobody falls as it ends", async () => {
    await f.begin();
    f.cast(FLY, [f.sam]);
    up(f.sam, 30);
    up(f.sam, 0);
    const was = f.hp(f.sam);
    round();
    f.cast(LEVITATE, [f.sarah]);
    expect(f.hp(f.sam)).toBe(was);
    expect(f.whats(f.sam)).not.toContain("prone");
  });
  it("Take it back takes the rise back", async () => {
    await f.begin();
    f.cast(FLY, [f.sam]);
    up(f.sam, 40);
    f.takeBack();
    expect(height(f.sam)).toBe(0);
    up(f.sam, 60);
  });
  it("rising out of a foe's reach lets them strike first", async () => {
    await f.begin();
    f.until(f.sarah);
    f.until(f.walter);
    f.hit(f.walter, f.sam);
    f.until(f.sam);
    f.cast(FLY, [f.sam]);
    const was = f.lines().length;
    f.d20s(2);
    up(f.sam, 30);
    expect(f.lines().slice(was).map((l) => l.dice.attack?.personId)).toContain(f.walter);
    expect(height(f.sam)).toBe(30);
  });
  it("the app's enemy strikes whoever its hands reach", async () => {
    await f.begin();
    f.cast(FLY, [f.sam]);
    up(f.sam, 40);
    f.until(f.walter);
    const was = f.lines().length;
    f.play();
    const struck = f.lines().slice(was).flatMap((l) => (l.dice.attack ? [l.dice.attack.targetId] : []));
    expect(struck.length).toBeGreaterThan(0);
    expect(new Set(struck)).toEqual(new Set([f.sarah]));
  });
  it("the grease on the ground has nobody who is above it", async () => {
    await f.begin();
    f.cast(FLY, [f.sam]);
    up(f.sam, 20);
    f.sheet("sarah", { casting: { ability: "int", level: 17, slots: [4, 4, 4, 4, 4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: [{ name: "Grease", per: 0, asLevel: 0 }] } });
    f.until(f.sarah);
    expect(() => f.cast("Grease", [f.sam, f.walter], {}, f.sarah)).toThrow(/up in the air, and Grease lies on the ground/);
    f.cast("Grease", [f.walter], {}, f.sarah);
    expect(f.whats(f.walter)).toContain("within");
  });
  it("nobody else flies", async () => {
    await f.begin();
    expect(() => up(f.sam, 10)).toThrow(/does not fly/);
  });
});

describe("Levitate", () => {
  it("a foe who fails goes up and stays there", async () => {
    await f.begin();
    f.cast(LEVITATE, [f.walter]);
    expect(height(f.walter)).toBe(20);
    f.until(f.sarah);
    expect(() => f.hit(f.sarah, f.walter)).toThrow(/20 feet up in the air/);
    f.until(f.sam);
    up(f.walter, 40);
    expect(height(f.walter)).toBe(40);
    expect(f.left(f.sam).actions).toBe(0);
    expect(() => up(f.walter, 60)).toThrow(/this turn already/);
  });
  it("a foe who succeeds is untouched, and an ally makes no saving throw", async () => {
    await f.begin();
    f.d20s(20);
    f.cast(LEVITATE, [f.walter]);
    expect(height(f.walter)).toBe(0);
    round();
    f.cast(LEVITATE, [f.sarah]);
    expect(height(f.sarah)).toBe(20);
  });
  it("on its caster it takes nothing of the turn, and ends without a fall", async () => {
    await f.begin();
    f.cast(LEVITATE, [f.sam]);
    up(f.sam, 40);
    const was = f.hp(f.sam);
    round();
    f.cast("Gust of Wind", [f.walter]);
    expect(height(f.sam)).toBe(0);
    expect(f.hp(f.sam)).toBe(was);
  });
});

describe("on a map", () => {
  beforeEach(async () => {
    await f.begin("open");
    f.put(f.sam, 3, 5);
    f.put(f.sarah, 3, 6);
    f.put(f.walter, 5, 5);
  });
  it("Dimension Door goes 500 feet and brings one along", () => {
    f.cast("Dimension Door", [f.sarah]);
    expect(mapView(f.t.world, f.storyId)!.walks[0]!.blink).toEqual({ feet: 500, unseen: true, brings: f.sarah });
    walkTo(f.t.world, f.storyId, { personId: f.sam, to: { x: 15, y: 5 }, blink: true }, quiet);
    expect(at(f.sam)).toMatchObject({ x: 15, y: 5 });
    expect(Math.max(Math.abs(at(f.sarah).x - 15), Math.abs(at(f.sarah).y - 5))).toBe(1);
  });
  it("Dimension Door takes nobody unwilling or far", () => {
    expect(() => f.cast("Dimension Door", [f.walter])).toThrow(/not willing/);
    f.put(f.sarah, 9, 9);
    expect(() => f.cast("Dimension Door", [f.sarah])).toThrow(/too far to come along/);
  });
  it("Misty Step still goes 30 feet", () => {
    f.cast("Misty Step");
    expect(() => walkTo(f.t.world, f.storyId, { personId: f.sam, to: { x: 15, y: 5 }, blink: true }, quiet)).toThrow(/reaches 30/);
  });
  it("Thunderwave drives whoever fails 10 feet", () => {
    f.cast("Thunderwave", [f.walter]);
    expect(at(f.walter).x).toBe(7);
  });
  it("Gust of Wind drives them 15 feet, and again as their turn ends in it", () => {
    f.cast("Gust of Wind", [f.walter]);
    expect(at(f.walter).x).toBe(8);
    expect(f.whats(f.walter)).toContain("within");
    f.until(f.walter);
    const x = at(f.walter).x;
    f.next();
    expect(at(f.walter).x).toBe(x + 3);
  });
  it("Gust of Wind turns for a Bonus Action on a later turn", () => {
    f.cast("Gust of Wind", [f.walter]);
    round();
    f.cast("Gust of Wind", [], { again: true, area: { x: 3.5, y: 13 } });
    expect(f.left(f.sam)).toMatchObject({ bonus: false, actions: 1 });
    expect(f.whats(f.walter)).not.toContain("within");
    expect(f.whats(f.sarah)).toContain("within");
  });
  it("height counts for a blow on the squares too", () => {
    f.put(f.walter, 4, 5);
    expect(mapView(f.t.world, f.storyId)!.heights).toBeUndefined();
    f.cast(LEVITATE, [f.walter]);
    // For the attack's own form, which measures as the app will.
    expect(mapView(f.t.world, f.storyId)!.heights).toEqual({ [f.walter]: 20 });
    f.until(f.sarah);
    expect(() => f.hit(f.sarah, f.walter)).toThrow(/20 feet/);
  });
});
