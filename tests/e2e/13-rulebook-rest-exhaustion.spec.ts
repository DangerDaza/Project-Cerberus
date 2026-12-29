import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { DiceRoll, PlayState, WorldDetail } from "../../src/shared/types.ts";
import { addHours } from "../../src/shared/time.ts";
import { choose, ensureConnected, finished, json, newStreet } from "./helpers.ts";

// A rest takes a level of Exhaustion off by itself (docs/rulebook.md R125). Sarah has an Exhaustion 3 card and Sam an
// Exhaustion card. The Rest screen says what a Long Rest will do to each, the rest changes the cards, Undo gives the
// levels back and "Put it back" takes them off again. A tick keeps Exhaustion that comes of hunger or thirst, and a
// Ranger who is Tireless loses a level on a Short Rest. At a desk and on a phone.

const SCORES = { str: 10, dex: 14, con: 12, int: 10, wis: 14, cha: 10 };
const vitals = { hpMax: 30, ac: 13, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: true };
const TIRED = { rank: "body", must: "", cant: "Keep up their usual pace or effort", endsWhen: "They have rested a full night for each level of it", changes: "", cause: "", target: "", how: "", strength: 2, seen: "open" };
const KEEPS = "It comes of hunger or thirst, and stays";

interface At {
  worldId: string;
  storyId: number;
  sam: number;
  sarah: number;
}

const storyOf = (at: At): string => `/api/worlds/${at.worldId}/stories/${at.storyId}`;
const restsOf = async (request: APIRequestContext, at: At): Promise<DiceRoll[]> => (await json<PlayState>(await request.get(storyOf(at)))).messages.flatMap((m) => (m.dice?.rest ? [m.dice] : []));
/** The cards a screen may see on somebody, by name. */
const cardsOf = async (request: APIRequestContext, at: At, who: number): Promise<string[]> =>
  (await json<{ conditions: { personId: number; name: string }[] }>(await request.get(`/api/worlds/${at.worldId}/conditions`))).conditions.filter((c) => c.personId === who).map((c) => c.name);

const form = (page: Page) => page.getByRole("form", { name: "Rest" });
const tired = (page: Page, name: string) => form(page).locator(`[data-rest-of="${name}"] [data-rest-tired]`);
const restLines = (page: Page) => page.locator(".book-line[data-rest]");

/** A story with Sarah in its scene, played the Full way, with those cards of Exhaustion and its page open. */
async function home(page: Page, request: APIRequestContext, cards: { sam?: string; sarah?: string }, ranger = 0): Promise<At> {
  await ensureConnected(request);
  const world: WorldDetail = await newStreet(request);
  const id = (name: string): number => world.people.find((p) => p.name === name)!.id;
  const { storyId } = await json<{ storyId: number }>(
    await request.post(`/api/worlds/${world.id}/stories`, {
      data: {
        title: "Three nights without sleep",
        playerId: id("Sam Calloway"),
        scene: { place: "The kitchen at home", storyTime: "2026-03-03T21:40", weather: "Rain" },
        castIds: [id("Sarah")],
        opening: "Sam gets home after three nights on the road.",
      },
    }),
  );
  const at = { worldId: world.id, storyId, sam: id("Sam Calloway"), sarah: id("Sarah") };
  await json(await request.put(`/api/worlds/${at.worldId}/rulebook`, { data: { mode: "full" } }));
  const mine =
    ranger > 0
      ? { scores: SCORES, proficiency: 4, vitals: { ...vitals, hitDice: { count: ranger, die: 10 } }, character: { cls: "class:ranger", level: ranger, background: null, species: null, choices: { method: "own", scores: SCORES, subclass: true } } }
      : { scores: SCORES, proficiency: 2, vitals };
  await json(await request.put(`/api/worlds/${at.worldId}/people/${at.sam}/sheet`, { data: mine }));
  await json(await request.put(`/api/worlds/${at.worldId}/people/${at.sarah}/sheet`, { data: { scores: SCORES, proficiency: 2, vitals } }));
  for (const who of ["sam", "sarah"] as const) {
    if (cards[who]) await json(await request.post(`/api/worlds/${at.worldId}/people/${at[who]}/conditions`, { data: { ...TIRED, name: cards[who], storyId: at.storyId } }));
  }
  await page.goto(`/#/world/${at.worldId}/story/${at.storyId}`);
  await finished(page);
  return at;
}

/** The Rest screen opened on that rest. */
async function open(page: Page, kind: "Short Rest" | "Long Rest", press: (at: ReturnType<Page["locator"]>) => Promise<void> = (x) => x.click()): Promise<void> {
  await press(page.getByRole("button", { name: "Rest", exact: true }));
  await expect(form(page)).toBeVisible();
  await choose(form(page), "Which rest", kind);
}

test("a Long Rest takes a level off each of them, Undo gives it back, and \"Put it back\" takes it off again", async ({ page, request }) => {
  const at = await home(page, request, { sam: "Exhaustion", sarah: "Exhaustion 3" });
  expect(await cardsOf(request, at, at.sarah)).toEqual(["Exhaustion 3"]);

  // A Short Rest takes none off, and the screen says nothing of it.
  await open(page, "Short Rest");
  await expect(form(page).locator("[data-rest-tired]")).toHaveCount(0);
  await expect(form(page).locator("[data-rest-plan]")).not.toContainText("Exhaustion");

  // A Long Rest says beforehand what it does to each card.
  await choose(form(page), "Which rest", "Long Rest");
  await expect(form(page).locator("[data-rest-plan]")).toContainText("and one level of Exhaustion comes off whoever has it.");
  await expect(tired(page, "Sarah").locator(".fine")).toHaveText("Exhaustion 3: the rest takes one level off, and the card reads Exhaustion 2 after it.");
  await expect(tired(page, "Sam Calloway").locator(".fine")).toHaveText("Exhaustion 1: the rest ends it, and the card is taken off them.");
  await expect(tired(page, "Sarah").getByLabel(KEEPS)).not.toBeChecked();
  // Somebody who sits it out is told nothing.
  await form(page).getByRole("checkbox", { name: "Sarah", exact: true }).uncheck();
  await expect(tired(page, "Sarah")).toHaveCount(0);
  await form(page).getByRole("checkbox", { name: "Sarah", exact: true }).check();

  await form(page).getByRole("button", { name: "Take a Long Rest" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const line = restLines(page).last();
  await expect(line).toHaveAttribute("data-rest", "long");
  await expect(line).toContainText("The rest takes one level of Exhaustion off Sarah: level 3 is level 2 now.");
  await expect(line).toContainText("Sam Calloway's Exhaustion ends with the rest.");
  await expect(line.locator(".book-numbers")).toContainText("The card reads Exhaustion 2 now.");
  await expect(line.locator(".book-numbers")).toContainText("The Exhaustion card is taken off them.");
  const made = await restsOf(request, at);
  expect(made).toHaveLength(1);
  expect(made[0]!.cards).toHaveLength(1);
  expect(made[0]!.named).toHaveLength(1);
  expect(made[0]!.named![0]!.name).toBe("Exhaustion 2");
  expect(await cardsOf(request, at, at.sarah)).toEqual(["Exhaustion 2"]);
  expect(await cardsOf(request, at, at.sam)).toEqual([]);

  // Taken back, each has the level they had: the night is not kept for nothing.
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(restLines(page)).toHaveCount(0, { timeout: 15_000 });
  expect(await cardsOf(request, at, at.sarah)).toEqual(["Exhaustion 3"]);
  expect(await cardsOf(request, at, at.sam)).toEqual(["Exhaustion"]);

  await page.getByRole("button", { name: "Put it back", exact: true }).click();
  await expect(restLines(page)).toHaveCount(1, { timeout: 15_000 });
  expect(await cardsOf(request, at, at.sarah)).toEqual(["Exhaustion 2"]);
  expect(await cardsOf(request, at, at.sam)).toEqual([]);

  // The next night, a day on, finds her at level 2, and says so.
  const path = `/api/worlds/${at.worldId}/stories/${at.storyId}`;
  const { scene } = await json<PlayState>(await request.get(path));
  await json(await request.put(`${path}/scene`, { data: { place: scene!.place, weather: scene!.weather, storyTime: addHours(scene!.storyTime, 24) } }));
  await page.reload();
  await finished(page);
  await open(page, "Long Rest");
  await expect(tired(page, "Sarah").locator(".fine")).toHaveText("Exhaustion 2: the rest takes one level off, and the card reads Exhaustion after it.");
  await expect(tired(page, "Sam Calloway")).toHaveCount(0);
  await form(page).getByRole("button", { name: "Take a Long Rest" }).click();
  await expect(restLines(page)).toHaveCount(2, { timeout: 15_000 });
  expect(await cardsOf(request, at, at.sarah)).toEqual(["Exhaustion"]);
});

test("a tick keeps Exhaustion that comes of hunger or thirst, for that one of them only", async ({ page, request }) => {
  const at = await home(page, request, { sam: "Exhaustion 2", sarah: "Exhaustion 3" });
  await open(page, "Long Rest");
  await tired(page, "Sarah").getByLabel(KEEPS).check();
  await expect(tired(page, "Sarah").locator(".fine")).toHaveText("Exhaustion 3: it stays, since hunger or thirst keeps it.");
  await expect(tired(page, "Sam Calloway").locator(".fine")).toHaveText("Exhaustion 2: the rest takes one level off, and the card reads Exhaustion after it.");
  await form(page).getByRole("button", { name: "Take a Long Rest" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const line = restLines(page).last();
  await expect(line).toContainText("Sarah's Exhaustion stays at level 3: hunger or thirst keeps it.");
  await expect(line).toContainText("The rest takes one level of Exhaustion off Sam Calloway: level 2 is level 1 now.");
  expect(await cardsOf(request, at, at.sarah)).toEqual(["Exhaustion 3"]);
  expect(await cardsOf(request, at, at.sam)).toEqual(["Exhaustion"]);
});

test("a Ranger of level 10 is Tireless: a Short Rest takes a level off them, and off nobody else", async ({ page, request }) => {
  const at = await home(page, request, { sam: "Exhaustion 2", sarah: "Exhaustion 2" }, 10);
  await open(page, "Short Rest");
  await expect(tired(page, "Sam Calloway").locator(".fine")).toHaveText("Exhaustion 2: the rest takes one level off, and the card reads Exhaustion after it.");
  await expect(tired(page, "Sarah")).toHaveCount(0);
  await form(page).getByRole("button", { name: "Take a Short Rest" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const line = restLines(page).last();
  await expect(line).toHaveAttribute("data-rest", "short");
  await expect(line).toContainText("The rest takes one level of Exhaustion off Sam Calloway: level 2 is level 1 now.");
  await expect(line).not.toContainText("Sarah's Exhaustion");
  expect(await cardsOf(request, at, at.sam)).toEqual(["Exhaustion"]);
  expect(await cardsOf(request, at, at.sarah)).toEqual(["Exhaustion 2"]);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("the Exhaustion line and its tick fit the screen, are big enough for a thumb, and the rest changes the card", async ({ page, request }) => {
    const at = await home(page, request, { sam: "Exhaustion", sarah: "Exhaustion 3" });
    await open(page, "Long Rest", (x) => x.tap());
    const dialog = page.getByRole("dialog");
    await expect(tired(page, "Sarah").locator(".fine")).toHaveText("Exhaustion 3: the rest takes one level off, and the card reads Exhaustion 2 after it.");
    for (const name of ["Sarah", "Sam Calloway"]) {
      const whole = (await tired(page, name).boundingBox())!;
      expect(whole.x).toBeGreaterThanOrEqual(0);
      expect(whole.x + whole.width).toBeLessThanOrEqual(390.5);
      const tick = (await tired(page, name).locator("label.check").boundingBox())!;
      expect(tick.height).toBeGreaterThanOrEqual(43);
      expect(tick.x + tick.width).toBeLessThanOrEqual(390.5);
    }
    expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    await tired(page, "Sam Calloway").locator("label.check").tap();
    await expect(tired(page, "Sam Calloway").locator(".fine")).toHaveText("Exhaustion 1: it stays, since hunger or thirst keeps it.");
    await expect(page.getByRole("button", { name: "Take a Long Rest" })).toBeInViewport({ ratio: 1 });
    await page.getByRole("button", { name: "Take a Long Rest" }).tap();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(restLines(page).last()).toContainText("The rest takes one level of Exhaustion off Sarah: level 3 is level 2 now.");
    await expect(restLines(page).last()).toContainText("Sam Calloway's Exhaustion stays at level 1: hunger or thirst keeps it.");
    expect(await cardsOf(request, at, at.sarah)).toEqual(["Exhaustion 2"]);
    expect(await cardsOf(request, at, at.sam)).toEqual(["Exhaustion"]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
