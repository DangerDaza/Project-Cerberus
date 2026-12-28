// Which attack or spell the story calls for: what the AI is told, how its
// answer is held to the sheets, and each asked once in a story with the stand-in.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { PROMPT_LIST } from "../../src/server/promptlist.ts";
import { setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { ATTACK_RULES, ATTACK_RULES_LABEL, CAST_RULES, buildAttackPrompt, buildCastPrompt, readAttack, readCast, whichAttack, whichCast } from "../../src/server/rulebook/whichblow.ts";
import { listUses } from "../../src/server/used.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const armed = [
  { id: 1, name: "Mara Quist", has: ["Longsword", "Shortbow"] },
  { id: 2, name: "Tobias Renn", has: ["Dagger"] },
];
const casters = [
  { id: 1, name: "Mara Quist", has: ["Fire Bolt", "Bless"] },
  { id: 2, name: "Tobias Renn", has: [] },
];

describe("an attack, read", () => {
  it("is what the answer says, held to who is there and what they have", () => {
    expect(readAttack('<attack target="tobias" with="shortbow" how="ranged" near="no" far="yes" crowded="yes" cover="half" gently="yes" edge="advantage" because="he is > asleep"/>', armed)).toEqual({
      fill: { personId: 1, targetId: 2, attack: "Shortbow", how: "ranged", cover: "half", close: false, longRange: true, crowded: true, knockOut: true, edge: "advantage", because: "he is > asleep" },
      why: "",
    });
    expect(readAttack('<attack who="Tobias Renn" target="Mara Quist" with="Dagger"/>', armed)?.fill).toMatchObject({ personId: 2, targetId: 1, attack: "Dagger", close: null, how: "", edge: "none" });
  });

  it("leaves out what nobody has, and never aims anyone at themselves", () => {
    expect(readAttack('<attack target="The Bandit" with="Warhammer" cover="fog"/>', armed)?.fill).toMatchObject({ targetId: 0, attack: "", cover: "none" });
    expect(readAttack('<attack target="Mara Quist"/>', armed)?.fill?.targetId).toBe(0);
    // Somebody else's weapon is not theirs.
    expect(readAttack('<attack with="Dagger"/>', armed)?.fill?.attack).toBe("");
  });

  it("is none when it names someone who makes no attack, such as a familiar", () => {
    const owl = [...armed, { id: 3, name: "Mara Quist's familiar", has: [] }];
    expect(readAttack('<attack who="Mara Quist\'s familiar" target="Tobias Renn"/>', owl)).toEqual({ fill: null, why: "Mara Quist's familiar makes no attack" });
    expect(readAttack('<attack target="Mara Quist\'s familiar" with="Longsword"/>', owl)?.fill).toMatchObject({ personId: 1, targetId: 3 });
  });

  it("says why there is none, and is not guessed at when it cannot be read", () => {
    expect(readAttack("<none>they are only talking</none>", armed)).toEqual({ fill: null, why: "they are only talking" });
    expect(readAttack("She swings.", armed)).toBeNull();
  });
});

describe("a spell, read", () => {
  it("is one the caster has, at whoever is there", () => {
    expect(readCast('<cast spell="bless" at="Mara Quist; Tobias Renn; Nobody" slot="2"/>', casters)).toEqual({
      fill: { personId: 1, spell: "Bless", targets: [1, 2], slot: 2, ritual: false, edge: "none", because: "" },
      why: "",
    });
    expect(readCast('<cast spell="Fire Bolt" slot="40" ritual="yes"/>', casters)?.fill).toMatchObject({ slot: 0, ritual: true, targets: [] });
  });

  it("says so when it is none of theirs", () => {
    expect(readCast('<cast spell="Wish"/>', casters)).toEqual({ fill: null, why: "the spell it names is not one Mara Quist can cast" });
    expect(readCast("<none/>", casters)).toEqual({ fill: null, why: "" });
    expect(readCast("Fire Bolt", casters)).toBeNull();
  });
});

describe("what the AI is asked", () => {
  it("is the story, the line begun, and who is there with what they have", () => {
    const ask = { player: "Mara Quist", present: ["Tobias Renn"], seen: [{ from: "story" as const, text: "The gate is shut." }] };
    const text = buildAttackPrompt(ask, "I swing.", armed).messages[0]!.parts[0]!.text;
    expect(text).toContain("# The line the player has begun\nI swing.");
    expect(text).toContain("- Mara Quist, the player's character, who can strike with: Longsword; Shortbow\n- Tobias Renn, who can strike with: Dagger");
    const spells = buildCastPrompt(ask, "", casters).messages[0]!.parts[0]!.text;
    expect(spells).toContain("- Mara Quist, the player's character, who can cast: Fire Bolt; Bless\n- Tobias Renn\n");
    expect(PROMPT_LIST.find((p) => p.id === "whichAttack")?.theDefault).toBe(ATTACK_RULES);
    expect(PROMPT_LIST.find((p) => p.id === "whichCast")?.theDefault).toBe(CAST_RULES);
  });
});

describe("asked in a story", () => {
  let t: TestApp;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
  });
  afterEach(() => t.cleanup());

  it("rolls and spends nothing, names nobody who is not there, and is counted", async () => {
    const storyId = await startStory(t, ["Sarah"]);
    setSetting(t.world, { mode: "light" });
    await expect(whichAttack(t.app, t.play, t.world, storyId, {})).rejects.toThrow();
    setSetting(t.world, { mode: "full" });
    await expect(whichCast(t.app, t.play, t.world, storyId, {})).rejects.toThrow("Nobody here who is on their feet has a spell to cast.");
    const sam = personId(t.world, "Sam Calloway");
    const sarah = personId(t.world, "Sarah");
    setSheet(t.world, sam, { casting: { ability: "wis", level: 1, slots: [2], spells: [{ name: "Fire Bolt" }] } });
    const lines = t.play.getState(t.world, storyId).messages.length;
    expect((await whichAttack(t.app, t.play, t.world, storyId, { line: "I hit Sarah with an Unarmed Strike." })).fill).toMatchObject({ personId: sam, targetId: sarah, attack: "Unarmed Strike" });
    expect((await whichCast(t.app, t.play, t.world, storyId, { line: "Fire Bolt, at Sarah." })).fill).toMatchObject({ personId: sam, spell: "Fire Bolt", targets: [sarah] });
    expect(t.play.getState(t.world, storyId).messages).toHaveLength(lines);
    const heard = standinHeard.filter((h) => h.job === ATTACK_RULES_LABEL).at(-1)!;
    for (const p of t.world.listPeople()) if (p.id !== sam && p.id !== sarah) expect(heard.last, p.name).not.toContain(p.name);
    expect(listUses(t.world, storyId).filter((u) => u.body.job === "rolls").map((u) => u.body.ok)).toEqual([true, true]);
  });
});
