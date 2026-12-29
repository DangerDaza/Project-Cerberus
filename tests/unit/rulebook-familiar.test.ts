// A familiar played by the app (docs/rulebook.md R91): Find Familiar asks its form with the casting and makes the
// familiar as a person of the world. Each rule is held against its own sentence in the rule book, then played in a story.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { CLASS_NOTES } from "../../src/shared/rulebook-classes.ts";
import { CHAIN_FORMS, FAMILIAR_FORMS, FIND_FAMILIAR, familiarForms, familiarTime, formAsked, hasChain, noAttack, readFamiliar } from "../../src/shared/rulebook-familiar.ts";
import { INVOCATIONS } from "../../src/shared/rulebook-picks.ts";
import type { PlayState } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { familiarOf } from "../../src/server/rulebook/familiar.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { hurtLines, sceneIds, standingIn } from "../../src/server/rulebook/full.ts";
import { castingNow } from "../../src/server/rulebook/hold.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet, sheetOf } from "../../src/server/rulebook/light.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { stanceNow } from "../../src/server/rulebook/stance.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
import { usesNow } from "../../src/server/rulebook/used.ts";
import { offMap } from "../helpers/offmap.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const blocksOf = (id: string): RuleBlock[] => book.section(id)?.section.blocks ?? fail(`The rule book has no section ${id}.`);
const words = (id: string): string =>
  blocksOf(id)
    .map((b) => ("text" in b ? b.text : ""))
    .join(" ")
    .replace(/\u2019/g, "'")
    .replace(/\u2013/g, "-")
    .replace(/\*/g, "");

const SPELL = "spells/spell-descriptions/find-familiar";
const CHAIN = "classes/warlock/eldritch-invocation-options/pact-of-the-chain";
const WILD = "classes/druid/druid-class-features/level-2-wild-companion";
const chained = { cls: "class:warlock", picks: { invocations: ["pact-of-the-chain"] } };
const plainWarlock = { cls: "class:warlock", picks: { invocations: ["agonizing-blast"] } };

describe("the book's words", () => {
  it("name the forms a familiar can take, and the app offers those and every other Beast of Challenge Rating 0", () => {
    const says = words(SPELL);
    expect(says).toContain("You gain the service of a familiar, a spirit that takes an animal form you choose: Bat, Cat, Frog, Hawk, Lizard, Octopus, Owl, Rat, Raven, Spider, Weasel, or another Beast that has a Challenge Rating of 0.");
    expect(FAMILIAR_FORMS.slice(0, 11).map((f) => f.name)).toEqual(["Bat", "Cat", "Frog", "Hawk", "Lizard", "Octopus", "Owl", "Rat", "Raven", "Spider", "Weasel"]);
    // Both ways: every form is such a Beast of the book, and every such Beast of the book is a form.
    const beasts = book
      .ofKind("creature")
      .flatMap((e) => (e.kind === "creature" && e.bestiary && e.type === "Beast" && e.challenge.value === 0 ? [e] : []))
      .map((e) => e.id)
      .sort();
    expect(beasts.length).toBeGreaterThan(11);
    expect(FAMILIAR_FORMS.map((f) => f.id).sort()).toEqual(beasts);
    for (const f of FAMILIAR_FORMS) expect(book.entry(f.id)?.entry.name).toBe(f.name);
  });

  it("give the special forms to a Warlock with Pact of the Chain, and to nobody else", () => {
    const says = words(CHAIN);
    expect(says).toContain("you choose one of the normal forms for your familiar or one of the following special forms: Imp, Pseudodragon, Quasit, Skeleton, Sphinx of Wonder, Sprite, or Venomous Snake");
    expect(CHAIN_FORMS.map((f) => f.name)).toEqual(["Imp", "Pseudodragon", "Quasit", "Skeleton", "Sphinx of Wonder", "Sprite", "Venomous Snake"]);
    for (const f of CHAIN_FORMS) expect(book.entry(f.id)?.entry.name).toBe(f.name);
    expect(hasChain(chained)).toBe(true);
    expect(hasChain(plainWarlock)).toBe(false);
    expect(hasChain({ cls: "class:wizard", picks: { invocations: ["pact-of-the-chain"] } })).toBe(false);
    // What the sheet says of it: the familiar comes by the app, and its attack is the one thing left to the player.
    expect(INVOCATIONS.find((i) => i.id === "pact-of-the-chain")!.does).toBe("Find Familiar as a Magic action without a spell slot, with special forms to choose from at its casting. In their turn the familiar makes one attack in place of one of theirs, with its Reaction.");
    expect(CLASS_NOTES.warlock.own.find((f) => f.name === "Eldritch Invocations")!.does).toContain("Pact of the Chain's familiar comes with the casting of Find Familiar, in the form chosen there, and its attack is offered in their turn in a fight");
    expect(hasChain(null)).toBe(false);
    expect(familiarForms(chained).map((f) => f.name)).toEqual([...FAMILIAR_FORMS, ...CHAIN_FORMS].map((f) => f.name));
    expect(familiarForms(null)).toEqual([...FAMILIAR_FORMS]);
    expect(formAsked(chained, "imp")?.id).toBe("creature:imp");
    expect(formAsked(null, "Imp")).toBeUndefined();
    expect(formAsked(null, " Owl ")?.id).toBe("creature:owl");
    expect(formAsked(null, "creature:owl")?.name).toBe("Owl");
    expect(formAsked(null, "")).toBeUndefined();
    expect(formAsked(null, "Wolf")).toBeUndefined();
  });

  it("make the casting a Magic action for Pact of the Chain, and an hour for anyone else", () => {
    expect(words(CHAIN)).toContain("You learn the Find Familiar spell and can cast it as a Magic action without expending a spell slot.");
    const printed = book.ofKind("spell").find((e) => e.name === FIND_FAMILIAR);
    expect(printed?.kind === "spell" && printed.castingTime).toBe("1 hour or Ritual");
    expect(familiarTime(chained, "1 hour or Ritual")).toBe("Action");
    expect(familiarTime(plainWarlock, "1 hour or Ritual")).toBe("1 hour or Ritual");
    expect(INVOCATIONS.find((i) => i.id === "pact-of-the-chain")?.spell).toEqual({ name: FIND_FAMILIAR, per: -1 });
  });

  it("say what a familiar is held to: one at a time, no attack, gone at 0 Hit Points", () => {
    const says = words(SPELL);
    expect(says).toContain("The familiar is an ally to you and your allies. It rolls its own Initiative and acts on its own turn. A familiar can't attack, but it can take other actions as normal.");
    expect(says).toContain("When the familiar drops to 0 Hit Points, it disappears. It reappears after you cast this spell again.");
    expect(says).toContain("You can't have more than one familiar at a time. If you cast this spell while you have a familiar, you instead cause it to adopt a new eligible form.");
    expect(noAttack("The owl")).toContain("a familiar can't attack");
  });

  it("have a Druid's Wild Companion cast it for a use of Wild Shape or a spell slot, and end it with a Long Rest", () => {
    const says = words(WILD);
    expect(says).toContain("As a Magic action, you can expend a spell slot or a use of Wild Shape to cast the Find Familiar spell without Material components.");
    expect(says).toContain("When you cast the spell in this way, the familiar is Fey and disappears when you finish a Long Rest.");
    const note = CLASS_NOTES.druid.own.find((f) => f.name === "Wild Companion");
    expect(note?.ways).toEqual(["counted"]);
    expect(note?.does).toContain("gone when they finish a Long Rest");
  });

  it("read whose familiar someone is off a sheet, and nothing else", () => {
    expect(readFamiliar({ of: 3, form: "creature:owl" })).toEqual({ of: 3, form: "creature:owl" });
    expect(readFamiliar({ of: 3, form: "creature:owl", fey: true })).toEqual({ of: 3, form: "creature:owl", fey: true });
    expect(readFamiliar({ of: 0, form: "creature:owl" })).toBeUndefined();
    expect(readFamiliar({ of: 3, form: "owl" })).toBeUndefined();
    expect(readFamiliar(null)).toBeUndefined();
  });
});

describe("in a story", () => {
  let t: TestApp;
  let d20: typeof bookDice.d20;
  let die: typeof bookDice.die;
  const quiet = { writing: false };
  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const walter = (): number => personId(t.world, "Walter Brask");
  const say = async (storyId: number, text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const state = (storyId: number): PlayState => t.play.getState(t.world, storyId);
  const lastText = (storyId: number): string => state(storyId).messages.at(-1)!.text;
  const texts = (storyId: number): string[] => state(storyId).messages.map((m) => m.text);
  const SCORES = { str: 10, dex: 14, con: 14, int: 16, wis: 12, cha: 16 };
  const vitals = (hpMax: number, initiative: number) => ({ hpMax, ac: 10, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  /** Sam with Find Familiar on his sheet and two level 1 spell slots, and no class that changes the spell. */
  const caster = (): void => {
    setSheet(t.world, sam(), { scores: SCORES, proficiency: 2, vitals: vitals(20, 9), attacks: [fists], casting: { ability: "int", level: 1, slots: [2], spells: [{ name: "Fire Bolt" }, { name: FIND_FAMILIAR }] } } as never);
    setSheet(t.world, sarah(), { vitals: vitals(40, 5), attacks: [fists] });
    setSheet(t.world, walter(), { vitals: vitals(400, 1), attacks: [fists] });
  };
  /** Sam, a Warlock of level 3 with Pact of the Chain: the spell at will, and the special forms. */
  const warlock = (): void => {
    const picks = { invocations: ["pact-of-the-chain", "agonizing-blast", "eldritch-mind"] };
    setSheet(t.world, sam(), {
      remade: true,
      scores: SCORES,
      proficiency: 2,
      vitals: vitals(24, 9),
      attacks: [fists],
      casting: { ability: "cha", level: 3, slots: [], pact: { count: 2, level: 2 }, spells: [{ name: "Eldritch Blast" }, { name: "Hex" }, { name: FIND_FAMILIAR, per: -1 }] },
      character: { cls: "class:warlock", level: 3, species: null, background: null, choices: { method: "own", scores: SCORES, subclass: false, picks, cantrips: ["Eldritch Blast"], spells: ["Hex"] } },
    } as never);
    setSheet(t.world, sarah(), { vitals: vitals(40, 5), attacks: [fists] });
    setSheet(t.world, walter(), { vitals: vitals(400, 1), attacks: [fists] });
  };
  /** Sam, a Druid of level 2: two uses of Wild Shape and three level 1 spell slots. */
  const druid = (): void => {
    setSheet(t.world, sam(), {
      remade: true,
      scores: SCORES,
      proficiency: 2,
      vitals: vitals(17, 9),
      attacks: [fists],
      casting: { ability: "wis", level: 2, slots: [3], spells: [{ name: "Druidcraft" }, { name: "Cure Wounds" }] },
      character: { cls: "class:druid", level: 2, species: null, background: null, choices: { method: "own", scores: SCORES, subclass: false, picks: {}, cantrips: ["Druidcraft"], spells: ["Cure Wounds"] } },
    } as never);
    setSheet(t.world, sarah(), { vitals: vitals(40, 5), attacks: [fists] });
    setSheet(t.world, walter(), { vitals: vitals(400, 1), attacks: [fists] });
  };
  const calm = (): Promise<number> => startStory(t, ["Sarah", "Walter Brask"]);
  const call = (storyId: number, form: string, more: Record<string, unknown> = {}) => castSpell(t.world, storyId, { personId: sam(), spell: FIND_FAMILIAR, choice: form, ...more }, quiet);
  const mine = () => familiarOf(t.world, sam()) ?? fail("Sam has no familiar.");
  const slotsSpent = (storyId: number): number => castingNow(t.world, storyId, sam()).spent[0] ?? 0;

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    d20 = bookDice.d20;
    die = bookDice.die;
    bookDice.d20 = () => 10;
    bookDice.die = () => 4;
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => {
    bookDice.d20 = d20;
    bookDice.die = die;
    t.cleanup();
  });

  it("asks the form with the casting, and offers each caster the forms that are theirs", async () => {
    caster();
    const storyId = await calm();
    const view = castingView(t.world, storyId).find((c) => c.personId === sam())!;
    const spell = view.spells.find((s) => s.name === FIND_FAMILIAR)!;
    expect(spell.choice).toEqual({ what: "form", options: FAMILIAR_FORMS.map((f) => f.name) });
    expect(spell.castingTime).toBe("1 hour or Ritual");
    expect(() => castSpell(t.world, storyId, { personId: sam(), spell: FIND_FAMILIAR }, quiet)).toThrow("Say which form Sam Calloway's familiar takes.");
    // A special form is for Pact of the Chain alone.
    expect(() => call(storyId, "Imp")).toThrow("Say which form Sam Calloway's familiar takes.");
    expect(familiarOf(t.world, sam())).toBeNull();
    expect(slotsSpent(storyId)).toBe(0);

    warlock();
    const theirs = castingView(t.world, storyId)
      .find((c) => c.personId === sam())!
      .spells.find((s) => s.name === FIND_FAMILIAR)!;
    expect(theirs.choice?.options).toEqual([...FAMILIAR_FORMS, ...CHAIN_FORMS].map((f) => f.name));
    expect(theirs.castingTime).toBe("Action");
  });

  it("makes the familiar a person of the scene with the form's stat block, for one spell slot", async () => {
    caster();
    const storyId = await calm();
    const people = t.world.listPeople().length;
    const made = call(storyId, "Owl");
    expect(made.cast).toMatchObject({ spell: FIND_FAMILIAR, how: "slot", familiar: { personId: mine().personId, form: "Owl" } });
    expect(texts(storyId).join(" ")).toContain("Spell. Sam Calloway casts Find Familiar. A spirit answers Sam Calloway and takes the form of an owl: Sam Calloway's familiar.");
    expect(slotsSpent(storyId)).toBe(1);
    expect(t.world.listPeople().length).toBe(people + 1);
    const it = mine();
    expect(it.name).toBe("Sam Calloway's familiar");
    expect(it.link).toEqual({ of: sam(), form: "creature:owl" });
    expect(sceneIds(t.world, storyId)).toContain(it.personId);
    expect(lastText(storyId)).toBe("Sam Calloway's familiar joins the scene.");
    // The Owl's own numbers, as the rule book prints them.
    const owl = book.entry("creature:owl")!.entry;
    const sheet = sheetOf(t.world, it.personId);
    expect(owl.kind === "creature" && owl.hitPoints?.average).toBe(sheet.vitals?.hpMax);
    expect(sheet.attacks?.map((a) => a.name)).toEqual(["Talons"]);
    expect(sheet.familiar).toEqual({ of: sam(), form: "creature:owl" });
    expect(t.world.getPerson(it.personId)?.summary).toBe("A familiar: a spirit in the shape of an owl, which serves Sam Calloway and does as they say.");
    // The page saving its sheet does not take away whose it is.
    setSheet(t.world, it.personId, { vitals: sheet.vitals, attacks: sheet.attacks } as never);
    expect(sheetOf(t.world, it.personId).familiar).toEqual({ of: sam(), form: "creature:owl" });
  });

  it("casts it as a Ritual for no spell slot, and gives the one familiar a new form when it is cast again", async () => {
    caster();
    const storyId = await calm();
    call(storyId, "Owl", { ritual: true });
    expect(slotsSpent(storyId)).toBe(0);
    const first = mine().personId;
    const people = t.world.listPeople().length;
    call(storyId, "Cat", { ritual: true });
    expect(texts(storyId).join(" ")).toContain("Sam Calloway's familiar takes a new form: a cat.");
    expect(mine().personId).toBe(first);
    expect(mine().link.form).toBe("creature:cat");
    expect(t.world.listPeople().length).toBe(people);
    expect(sheetOf(t.world, first).attacks?.map((a) => a.name)).toEqual(["Scratch"]);
    expect(t.world.getPerson(first)?.summary).toContain("in the shape of a cat");
    // The same form again changes nothing, and says so.
    call(storyId, "Cat", { ritual: true });
    expect(texts(storyId).join(" ")).toContain("Sam Calloway's familiar is with Sam Calloway already, and keeps the form of a cat.");
  });

  it("refuses an attack by a familiar", async () => {
    caster();
    const storyId = await calm();
    call(storyId, "Owl");
    expect(() => attackWith(t.world, storyId, { personId: mine().personId, targetId: walter(), attack: "Talons" }, quiet)).toThrow("Sam Calloway's familiar makes no attack: a familiar can't attack, but it can take other actions as normal.");
  });

  it("takes an hour outside a fight, and a Magic action in one for Pact of the Chain: the familiar joins on their side", async () => {
    caster();
    const storyId = await calm();
    await say(storyId, "This comes to blows: against Walter Brask; beside Sarah; for a brawl in the kitchen.");
    offMap(t.world, storyId);
    expect(() => call(storyId, "Owl")).toThrow("Find Familiar takes 1 hour or Ritual to cast, and a turn is six seconds. End the fight first.");

    warlock();
    const made = call(storyId, "Imp");
    expect(made.cast).toMatchObject({ how: "will", familiar: { form: "Imp" } });
    expect(castingNow(t.world, storyId, sam()).pactSpent).toBe(0);
    const it = mine();
    expect(it.link.form).toBe("creature:imp");
    const fighters = fightNow(t.world, storyId)!.fighters;
    expect(fighters.find((f) => f.personId === it.personId)).toMatchObject({ side: "with", own: false });
    expect(fighters.find((f) => f.personId === it.personId)?.of).toBeUndefined();
    // The casting was Sam's action: a second one is refused this turn.
    expect(() => call(storyId, "Quasit")).toThrow(/action/i);
  });

  it("has the app guard on a familiar's turn, with no attack", async () => {
    warlock();
    const storyId = await calm();
    call(storyId, "Imp");
    const it = mine();
    await say(storyId, "This comes to blows: against Walter Brask; beside Sarah; for a brawl in the kitchen.");
    offMap(t.world, storyId);
    // It was not named for the fight, and is in it with an Initiative of its own, on the side of whoever it serves.
    const state0 = fightNow(t.world, storyId)!;
    const rolled = state0.fighters.find((f) => f.personId === it.personId);
    expect(rolled).toMatchObject({ side: "with", own: false, surprised: false });
    expect(rolled?.dice).toHaveLength(1);
    expect(rolled?.of).toBeUndefined();
    // The turn passes round to the familiar, and the app plays it.
    for (let n = 0; n < 6 && fightNow(t.world, storyId)!.turn !== it.personId; n++) fightDo(t.world, storyId, { do: "next" }, quiet);
    expect(fightNow(t.world, storyId)!.turn).toBe(it.personId);
    // A hold or a shove is an Unarmed Strike, an attack like any other.
    for (const does of ["grapple", "prone", "push"]) {
      expect(() => grab(t.world, storyId, { personId: it.personId, targetId: walter(), does }, quiet)).toThrow("Sam Calloway's familiar makes no attack: a familiar can't attack, but it can take other actions as normal.");
    }
    const before = state(storyId).messages.length;
    fightDo(t.world, storyId, { do: "play" }, quiet);
    const after = state(storyId).messages.slice(before);
    expect(after.some((m) => m.dice?.attack)).toBe(false);
    expect(after.map((m) => m.text).join(" ")).toContain("Sam Calloway's familiar makes no attack: a familiar can't. Sam Calloway's familiar does no more than guard themselves.");
    expect(stanceNow(t.world, storyId).guard.has(it.personId)).toBe(true);
  });

  it("comes into a fight that is on when whoever it serves joins it", async () => {
    caster();
    const storyId = await calm();
    call(storyId, "Owl");
    const it = mine();
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sarah(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }] }, quiet);
    expect(fightNow(t.world, storyId)!.fighters.some((f) => f.personId === it.personId)).toBe(false);
    fightDo(t.world, storyId, { do: "join", fighter: { personId: sam(), side: "with", surprised: false } }, quiet);
    expect(fightNow(t.world, storyId)!.fighters.find((f) => f.personId === it.personId)).toMatchObject({ side: "with" });
  });

  it("is gone at 0 Hit Points, tells the narrator so, and is back whole with the next casting", async () => {
    warlock();
    const storyId = await calm();
    call(storyId, "Owl");
    const it = mine();
    expect(hurtLines(t.world, storyId)).not.toContain("familiar");
    bookDice.d20 = () => 19;
    attackWith(t.world, storyId, { personId: walter(), targetId: it.personId, attack: "Fists" }, quiet);
    expect(standingIn(t.world, storyId, it.personId).standing.hp).toBe(0);
    expect(sceneIds(t.world, storyId)).not.toContain(it.personId);
    expect(hurtLines(t.world, storyId)).toContain("- Sam Calloway's familiar: gone. The spirit vanished when it was struck down, and is not here until Sam Calloway calls it again.");
    // Nobody strikes at what is not there.
    expect(() => attackWith(t.world, storyId, { personId: walter(), targetId: it.personId, attack: "Fists" }, quiet)).toThrow("is not in the scene");

    call(storyId, "Owl");
    expect(texts(storyId).join(" ")).toContain("Sam Calloway's familiar is there again, whole, in the form of an owl.");
    expect(mine().personId).toBe(it.personId);
    expect(sceneIds(t.world, storyId)).toContain(it.personId);
    const { standing, max } = standingIn(t.world, storyId, it.personId);
    expect(standing).toMatchObject({ state: "up", hp: max });
    expect(hurtLines(t.world, storyId)).not.toContain("familiar");
  });

  it("calls a Druid's familiar with Wild Companion for a use of Wild Shape or a spell slot, and it fades with their Long Rest", async () => {
    druid();
    const storyId = await calm();
    expect(() => useFeature(t.world, storyId, { personId: sam(), action: "wild-companion" }, quiet)).toThrow("Choose the form the familiar takes.");
    useFeature(t.world, storyId, { personId: sam(), action: "wild-companion", choice: "creature:hawk" }, quiet);
    expect(texts(storyId).join(" ")).toContain("Class feature. Sam Calloway calls a nature spirit to them. A spirit answers Sam Calloway and takes the form of a hawk: Sam Calloway's familiar.");
    const it = mine();
    expect(it.link).toEqual({ of: sam(), form: "creature:hawk", fey: true });
    expect(sceneIds(t.world, storyId)).toContain(it.personId);
    expect(usesNow(t.world, storyId, sam())!.state.spent["wild-shape"]).toBe(1);

    // The other way to pay: a spell slot, and no use of Wild Shape.
    useFeature(t.world, storyId, { personId: sam(), action: "wild-companion-slot", choice: "creature:frog", other: "slot-1" }, quiet);
    expect(mine().personId).toBe(it.personId);
    expect(mine().link).toEqual({ of: sam(), form: "creature:frog", fey: true });
    expect(usesNow(t.world, storyId, sam())!.state.spent["wild-shape"]).toBe(1);
    expect(slotsSpent(storyId)).toBe(1);
    // A special form is no Druid's to choose.
    expect(() => useFeature(t.world, storyId, { personId: sam(), action: "wild-companion", choice: "creature:imp" }, quiet)).toThrow("Choose the form the familiar takes.");

    takeRest(t.world, storyId, { kind: "long", people: [{ personId: sam() }] }, quiet);
    expect(texts(storyId).join(" ")).toContain("Sam Calloway's familiar fades as the rest ends: a spirit called that way stays no longer.");
    expect(sceneIds(t.world, storyId)).not.toContain(it.personId);
    expect(lastText(storyId)).toBe("Sam Calloway's familiar leaves the scene.");
  });

  it("leaves a familiar that was cast the plain way where it is through a Long Rest", async () => {
    caster();
    const storyId = await calm();
    call(storyId, "Owl");
    takeRest(t.world, storyId, { kind: "long", people: [{ personId: sam() }] }, quiet);
    expect(sceneIds(t.world, storyId)).toContain(mine().personId);
    expect(texts(storyId).join(" ")).not.toContain("fades");
  });
});
