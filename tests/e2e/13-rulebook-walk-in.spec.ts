import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { ensureConnected, finished, json, newStreet } from "./helpers.ts";

// Walking into the webs (docs/rulebook.md R109). Sam's Web stands around Walter Brask. Sarah's blow by hand takes her
// into the webs for 10 feet of movement, and she makes the saving throw of whoever enters them at once. A failure
// holds her at their edge with the blow still hers to strike, with Disadvantage; "Take it back" takes the way in and
// its saving throw off together. A success lets the blow fall at once, and "Leave the webs" then costs her 10 feet.
// And the other way round: with everybody he fights in his own webs, Walter Brask, whom the app plays, goes in after
// one of them. At a desk and on a phone.
//
// The test server's d20 always comes up 12 and every other die 3.

const screen = (page: Page) => page.locator("[data-fight-screen]");
const button = (page: Page, name: string) => screen(page).getByRole("button", { name, exact: true });
const card = (page: Page, name: string) => page.locator(`[data-fighter-card="${name}"]`);
const turn = (page: Page) => page.locator("[data-fight-turn]");
const spell = (page: Page, name: string) => screen(page).getByRole("group", { name: "Which spell" }).getByRole("button", { name: new RegExp(`^${name}`) });
/** The rule book's lines on the screen, and what was told to the narrator or done at a command. */
const lines = (page: Page) => screen(page).locator(".book-line, [data-fight-told]");
/** The saving throws and checks the app rolled by itself. */
const checks = (page: Page) => screen(page).locator(".check-line");

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const vitals = { speed: 30, resist: [], immune: [], vulnerable: [], deathSaves: false };
const dagger = { name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus: 4, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" };
const casting = (ability: string, slots: number[], spells: string[]) => ({ ability, level: 3, slots, pact: null, dc: null, attack: null, spells: spells.map((name) => ({ name, per: 0, asLevel: 0 })) });

const WENT_IN = "Sarah goes into the webs after Walter Brask: 10 feet of movement, since every foot there costs 1 extra.";
const HELD = "Sarah is Restrained in the webs, until an action and a Strength (Athletics) check breaks them free.";
const SARAH_OUT = "Sarah gets out of the webs: 10 feet of movement, since every foot there costs 1 extra.";

interface At {
  worldId: string;
  storyId: number;
  sam: number;
  sarah: number;
  walter: number;
}

const storyOf = (at: At): string => `/api/worlds/${at.worldId}/stories/${at.storyId}`;
const stateOf = async (request: APIRequestContext, at: At): Promise<PlayState> => json<PlayState>(await request.get(storyOf(at)));
const diceOf = (state: PlayState): DiceRoll[] => state.messages.flatMap((m) => (m.dice ? [m.dice] : []));
/** The lines that took somebody into the webs, the saving throws made on the way in, and somebody's blows. */
const wentIn = (state: PlayState): DiceRoll[] => diceOf(state).filter((d) => d.tell?.into);
const entered = (state: PlayState, who: number): DiceRoll[] => diceOf(state).filter((d) => d.check?.personId === who && d.label === "Web, as they enter the webs");
const blows = (state: PlayState, who: number): DiceRoll[] => diceOf(state).filter((d) => d.attack?.personId === who);

/** A story with Sarah and Walter Brask in its scene and a fight begun, Sam and Sarah against Walter Brask. */
async function begin(page: Page, request: APIRequestContext, sheets: { sam: object; sarah: object; walter: object }, first: "sam" | "walter"): Promise<At> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: { title: "A quiet night", playerId: id("Sam Calloway"), scene: { place: "The kitchen at home", storyTime: "2026-03-03T19:40", weather: "Rain" }, castIds: [id("Sarah"), id("Walter Brask")], opening: "Sam gets home from a late shift." },
    }),
  );
  const at = { worldId: world.id, storyId, sam: id("Sam Calloway"), sarah: id("Sarah"), walter: id("Walter Brask") };
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  for (const who of ["sam", "sarah", "walter"] as const) await json(await request.put(`/api/worlds/${at.worldId}/people/${at[who]}/sheet`, { data: sheets[who] }));
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  const begun = await json<PlayState>(
    await request.post(`${storyOf(at)}/book/fight`, { data: { do: "start", fighters: [{ personId: at.sam, side: "with", surprised: false }, { personId: at.sarah, side: "with", surprised: false }, { personId: at.walter, side: "against", surprised: false }] } }),
  );
  expect(begun.rulebook!.fight!.turn).toBe(at[first]);
  return at;
}

async function open(page: Page, at: At): Promise<void> {
  await page.goto("about:blank");
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}/fight`);
  await expect(screen(page)).toBeVisible({ timeout: 15_000 });
}

/**
 * Sam acts first, and his Web is cast around Walter Brask before the screen opens: a spell save DC of 14 (8 + 3 + 3).
 * Nobody makes a saving throw at the casting. Then it is Sarah's turn, with a Dagger that reaches 5 feet.
 */
async function webbed(page: Page, request: APIRequestContext, dex: number): Promise<At> {
  const at = await begin(
    page,
    request,
    {
      sam: { scores: { ...SCORES, int: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 40, ac: 11, initiative: 9 }, attacks: [dagger], casting: casting("int", [4, 3], ["Web"]) },
      sarah: { scores: { ...SCORES, dex }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 4 }, attacks: [dagger] },
      walter: { scores: SCORES, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] },
    },
    "sam",
  );
  const cast = await json<PlayState>(await request.post(`${storyOf(at)}/book/cast`, { data: { personId: at.sam, spell: "Web", targets: [at.walter] } }));
  expect(diceOf(cast).at(-1)!.gives).toMatchObject([{ what: "within", personId: at.walter, by: at.sam, source: "Web", out: 20, enters: { ability: "dex", dc: 14 } }]);
  const next = await json<PlayState>(await request.post(`${storyOf(at)}/book/fight`, { data: { do: "next" } }));
  expect(next.rulebook!.fight!.turn).toBe(at.sarah);
  return at;
}

/** The whole of it, pressed with a mouse or a thumb. `looked` is asked while Sarah stands held at the edge of the webs. */
async function played(page: Page, request: APIRequestContext, at: At, press: (at: ReturnType<Page["locator"]>) => Promise<void>, looked: () => Promise<void> = async () => {}): Promise<void> {
  await open(page, at);
  await expect(turn(page)).toHaveText("Sarah's turn");
  await expect(card(page, "Walter Brask")).toContainText("in the webs");
  await expect(card(page, "Sarah")).not.toContainText("in the webs");

  // A press on Walter Brask's card is a blow with what is in hand. It takes her into the webs, and the saving throw
  // of whoever enters them is rolled at once: 12 against 14 fails, and the blow is not struck by that press.
  await press(card(page, "Walter Brask"));
  await expect(lines(page).filter({ hasText: WENT_IN })).toHaveCount(1, { timeout: 15_000 });
  await expect(checks(page).filter({ hasText: "Web, as they enter the webs" })).toHaveCount(1);
  await expect(checks(page).filter({ hasText: HELD })).toHaveCount(1);
  await expect(checks(page).filter({ hasText: "Sarah has not struck yet." })).toHaveCount(1);
  await expect(card(page, "Sarah")).toContainText("in the webs");
  const stopped = await stateOf(request, at);
  expect(wentIn(stopped)).toHaveLength(1);
  expect(wentIn(stopped)[0]).toMatchObject({ tell: { into: { personId: at.sarah, by: at.sam, source: "Web" } }, spends: { personId: at.sarah, costs: [], feet: 10 }, gives: [{ what: "within", personId: at.sarah, out: 10 }] });
  expect(entered(stopped, at.sarah)).toHaveLength(1);
  expect(entered(stopped, at.sarah)[0]!.check).toMatchObject({ kind: "save", ability: "dex", dc: 14, dice: [12], success: false });
  expect(blows(stopped, at.sarah)).toHaveLength(0);
  // Held, she is offered the check that breaks her free, and goes nowhere.
  await expect(button(page, "Break free of Web")).toBeEnabled();
  await expect(button(page, "Leave the webs")).toBeDisabled();
  await looked();

  // The blow is still hers: from the edge she reaches him, with Disadvantage for the webs that hold her.
  await press(card(page, "Walter Brask"));
  await expect.poll(async () => blows(await stateOf(request, at), at.sarah).length, { timeout: 15_000 }).toBe(1);
  const struck = await stateOf(request, at);
  expect(blows(struck, at.sarah)[0]!.attack).toMatchObject({ targetId: at.walter, mode: "disadvantage", dice: [12, 12] });
  expect(wentIn(struck)).toHaveLength(1);
  expect(entered(struck, at.sarah)).toHaveLength(1);

  // "Take it back" takes the blow off, and then the way in with its saving throw, which are one thing she did.
  await press(button(page, "Take it back"));
  await expect.poll(async () => blows(await stateOf(request, at), at.sarah).length, { timeout: 15_000 }).toBe(0);
  await expect(card(page, "Sarah")).toContainText("in the webs");
  await press(button(page, "Take it back"));
  await expect(card(page, "Sarah")).not.toContainText("in the webs", { timeout: 15_000 });
  await expect(lines(page).filter({ hasText: WENT_IN })).toHaveCount(0);
  const back = await stateOf(request, at);
  expect(wentIn(back)).toHaveLength(0);
  expect(entered(back, at.sarah)).toHaveLength(0);
  expect(back.rulebook!.fight!.turn).toBe(at.sarah);
}

test("a blow by hand at somebody in the webs takes them in, and a failed saving throw holds them with the blow still theirs", async ({ page, request }) => {
  const at = await webbed(page, request, 10);
  await played(page, request, at, (x) => x.click());
});

test("on a phone the same is pressed with a thumb, and nothing runs over the side", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const at = await webbed(page, request, 10);
  await played(page, request, at, (x) => x.tap(), async () => {
    for (const name of ["Sam Calloway", "Sarah", "Walter Brask"]) {
      const box = (await card(page, name).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
    for (const name of ["Break free of Web", "Leave the webs"]) {
      const box = (await button(page, name).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
  await context.close();
});

test("after a successful saving throw the blow falls at once, and the way out is 10 feet", async ({ page, request }) => {
  // Sarah adds 3 to a Dexterity saving throw: 15 against 14 succeeds.
  const at = await webbed(page, request, 16);
  await open(page, at);
  await expect(turn(page)).toHaveText("Sarah's turn");
  await card(page, "Walter Brask").click();
  await expect(lines(page).filter({ hasText: WENT_IN })).toHaveCount(1, { timeout: 15_000 });
  await expect(checks(page).filter({ hasText: "Nothing holds Sarah, who stands in the webs now." })).toHaveCount(1);
  await expect(card(page, "Sarah")).toContainText("in the webs");
  const struck = await stateOf(request, at);
  expect(diceOf(struck).slice(-3).map((d) => (d.tell?.into ? "in" : d.check ? "save" : d.attack ? "blow" : "other"))).toEqual(["in", "save", "blow"]);
  expect(entered(struck, at.sarah)[0]!.check).toMatchObject({ dc: 14, success: true });
  expect(blows(struck, at.sarah)[0]!.attack).toMatchObject({ targetId: at.walter, mode: "normal" });

  // She stands 5 feet inside the webs: 10 feet of movement take her out again.
  const out = button(page, "Leave the webs");
  await expect(out).toBeEnabled();
  await expect(out).toHaveAttribute("title", "10 feet of movement: every foot there costs 1 extra");
  await out.click();
  await expect(lines(page).filter({ hasText: SARAH_OUT })).toHaveCount(1, { timeout: 15_000 });
  await expect(card(page, "Sarah")).not.toContainText("in the webs");
});

test("an enemy the app plays goes into its own webs after somebody when everybody it fights stands in them", async ({ page, request }) => {
  // Walter Brask acts first, with a spell save DC of 15 (8 + 3 + 4), and his Web goes up around Sam and Sarah.
  const at = await begin(
    page,
    request,
    {
      sam: { scores: { ...SCORES, dex: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 40, ac: 11, initiative: 4 }, attacks: [dagger] },
      sarah: { scores: { ...SCORES, dex: 16 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 0 }, attacks: [dagger] },
      walter: { scores: { ...SCORES, cha: 18 }, proficiency: 3, vitals: { ...vitals, hpMax: 80, ac: 12, initiative: 9 }, attacks: [dagger], casting: casting("cha", [4, 3], ["Web"]) },
    },
    "walter",
  );
  await json<PlayState>(await request.post(`${storyOf(at)}/book/cast`, { data: { personId: at.walter, spell: "Web", targets: [at.sam, at.sarah] } }));
  const next = await json<PlayState>(await request.post(`${storyOf(at)}/book/fight`, { data: { do: "next" } }));
  expect(next.rulebook!.fight!.turn).toBe(at.sam);
  await open(page, at);
  await expect(turn(page)).toHaveText("Your turn");
  // Sam and Sarah each add 3: 15 against 15 succeeds as their turns begin in the webs, and they stay where they are.
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Sarah's turn", { timeout: 20_000 });
  await button(page, "End turn").click();
  await expect(turn(page)).toHaveText("Your turn", { timeout: 30_000 });

  // His turn between: he goes in after one of them, fails the saving throw of his own webs with a 12, and strikes
  // from where they hold him, with Disadvantage.
  const after = await stateOf(request, at);
  expect(wentIn(after)).toHaveLength(1);
  expect(wentIn(after)[0]!.tell).toMatchObject({ into: { personId: at.walter, by: at.walter, source: "Web" } });
  expect(wentIn(after)[0]!.tell!.says).toMatch(/^Walter Brask goes into the webs after (Sam Calloway|Sarah): 10 feet of movement, since every foot there costs 1 extra\.$/);
  expect(entered(after, at.walter)).toHaveLength(1);
  expect(entered(after, at.walter)[0]!.check).toMatchObject({ kind: "save", ability: "dex", dc: 15, dice: [12], success: false });
  expect(blows(after, at.walter).length).toBeGreaterThan(0);
  expect(blows(after, at.walter)[0]!.attack).toMatchObject({ mode: "disadvantage" });
  await expect(lines(page).filter({ hasText: /Walter Brask goes into the webs after/ })).toHaveCount(1);
  await expect(card(page, "Walter Brask")).toContainText("in the webs");
});
