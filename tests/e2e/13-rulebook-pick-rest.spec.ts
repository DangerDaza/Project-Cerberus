import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { RulebookWorldView } from "../../src/shared/rulebook-play.ts";
import type { WorldDetail } from "../../src/shared/types.ts";
import { atRest, json, openSheet, openStory } from "./helpers.ts";

// The choices a class has someone make change only when the rule book lets them: one with a new level for Metamagic
// and a Fighter's Fighting Style, one known form after a Long Rest, and never for a Divine Order. The questions of a
// new level say which it is and hold what is saved, and the server refuses what the book does not allow.

const SCORES = { str: 12, dex: 12, con: 14, int: 10, wis: 14, cha: 16 };
const vitals = { hpMax: 14, ac: 13, speed: 30, initiative: 1, resist: [], immune: [], vulnerable: [], deathSaves: true };

const person = (cls: string, level: number, picks: Record<string, string[]>, more: Record<string, unknown> = {}, subclass = false) => ({
  scores: SCORES,
  proficiency: 2,
  vitals,
  character: { cls: `class:${cls}`, level, background: null, species: null, choices: { method: "own", scores: SCORES, subclass, picks } },
  ...more,
});

async function begin(page: Page, request: APIRequestContext, sheet: Record<string, unknown>): Promise<{ worldId: string; storyId: number; sam: number }> {
  const { worldId, storyId } = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  const sam = world.people.find((p) => p.name === "Sam Calloway")!.id;
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  await json(await request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, { data: sheet }));
  return { worldId, storyId, sam };
}
const put = (request: APIRequestContext, worldId: string, sam: number, sheet: Record<string, unknown>) => request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, { data: sheet });
const refusal = async (res: { status(): number; json(): Promise<unknown> }): Promise<string> => {
  expect(res.status()).toBe(409);
  return ((await res.json()) as { error: string }).error;
};
const picksOf = async (request: APIRequestContext, worldId: string, sam: number) =>
  (await json<RulebookWorldView>(await request.get(`/api/worlds/${worldId}/rulebook`))).sheets[sam]!.character!.choices!.picks;
const rest = async (request: APIRequestContext, worldId: string, storyId: number, sam: number, kind: "short" | "long") =>
  json(await request.post(`/api/worlds/${worldId}/stories/${storyId}/book/rest`, { data: { kind, people: [{ personId: sam }] } }));
const longRest = (request: APIRequestContext, worldId: string, storyId: number, sam: number) => rest(request, worldId, storyId, sam, "long");

/** The sheet with "Choices of the class" open: the class's questions as they stand between levels. */
async function between(page: Page, worldId: string): Promise<{ sheet: Locator; fold: Locator }> {
  const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  const fold = sheet.locator("[data-sheet-choices]");
  await fold.locator("> summary").click();
  await expect(fold.locator("[data-choices-says]")).toBeVisible();
  return { sheet, fold };
}

/** The questions of the new level, with the fold of earlier answers open. */
async function rising(page: Page, worldId: string): Promise<{ sheet: Locator; rise: Locator }> {
  const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
  await sheet.locator("[data-level-open]").click();
  const rise = sheet.locator("[data-level-up]");
  const earlier = rise.locator("[data-level-earlier]");
  await expect(earlier.locator("> summary")).toHaveText("Choices of the class made earlier, and what the rule book lets change now");
  await earlier.locator("> summary").click();
  return { sheet, rise };
}
const option = (ask: Locator, id: string): Locator => ask.locator(`[data-pick-option="${id}"]`);
const tick = (ask: Locator, id: string): Locator => option(ask, id).locator("input");

test("a Sorcerer replaces one Metamagic option with a new level, and none between levels", async ({ page, request }) => {
  const saved = { metamagic: ["careful-spell", "distant-spell"] };
  const { worldId, sam } = await begin(page, request, person("sorcerer", 2, saved, { experience: 900 }));

  // Whatever a page sends, the server refuses a change between levels, and two with one level.
  expect(await refusal(await put(request, worldId, sam, person("sorcerer", 2, { metamagic: ["careful-spell", "subtle-spell"] }, { experience: 900 })))).toBe(
    "Metamagic: one choice is replaced when they gain a level, and not between levels. Distant Spell (1 point) stays until then.",
  );
  expect(await refusal(await put(request, worldId, sam, person("sorcerer", 3, { metamagic: ["quickened-spell", "subtle-spell"] }, { experience: 900 })))).toBe(
    "Metamagic: a new level lets one choice be replaced, and not more. Careful Spell (1 point) and Distant Spell (1 point) were taken off.",
  );

  // The questions of the new level say what can change, and hold the other once one is taken off.
  const { sheet, rise } = await rising(page, worldId);
  const ask = rise.locator('[data-pick="metamagic"]');
  await expect(ask.locator("[data-pick-hold]")).toHaveText("With the new level, one that is saved can be replaced.");
  await ask.locator("[data-pick-fold] > summary").click();
  await expect(option(ask, "careful-spell")).not.toHaveAttribute("data-pick-stays");
  await tick(ask, "careful-spell").uncheck();
  await expect(option(ask, "distant-spell")).toHaveAttribute("data-pick-stays");
  await expect(tick(ask, "distant-spell")).toBeDisabled();
  await tick(ask, "subtle-spell").check();
  await expect(ask.locator("[data-pick-count]")).toContainText("2 of 2 chosen: Distant Spell (1 point), Subtle Spell (1 point).");
  // One not saved yet comes off again, and the one taken off can come back.
  await expect(tick(ask, "subtle-spell")).toBeEnabled();
  await rise.locator("[data-level-take]").click();
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  expect((await picksOf(request, worldId, sam)).metamagic).toEqual(["distant-spell", "subtle-spell"]);
});

test("a Divine Order stays for good, and a Fighter changes their Fighting Style with a level", async ({ page, request }) => {
  const { worldId, sam } = await begin(page, request, person("cleric", 1, { order: ["protector"] }, { experience: 300 }));
  expect(await refusal(await put(request, worldId, sam, person("cleric", 2, { order: ["thaumaturge"] }, { experience: 300 })))).toBe(
    "Divine Order is chosen once, and the rule book has no way to change it. Protector stays.",
  );
  const first = await rising(page, worldId);
  const order = first.rise.locator('[data-pick="order"]');
  await expect(order.locator("[data-pick-hold]")).toHaveText("Chosen once: it stays as saved.");
  await expect(option(order, "protector")).toHaveAttribute("data-pick-stays");
  await expect(tick(order, "protector")).toBeChecked();
  await expect(tick(order, "protector")).toBeDisabled();
  await expect(tick(order, "thaumaturge")).toBeDisabled();
  await first.sheet.getByRole("button", { name: "Cancel" }).click();

  // Someone else, made anew: a Fighter, whose style is the one a level lets them replace.
  await json(await put(request, worldId, sam, { ...person("fighter", 1, { style: ["defense"] }, { experience: 300 }), remade: true }));
  expect(await refusal(await put(request, worldId, sam, person("fighter", 1, { style: ["archery"] }, { experience: 300 })))).toBe(
    "Fighting Style: one choice is replaced when they gain a level, and not between levels. Defense stays until then.",
  );
  await page.reload();
  const { sheet, rise } = await rising(page, worldId);
  const style = rise.locator('[data-pick="style"]');
  await expect(style.locator("[data-pick-hold]")).toHaveText("With the new level, it can be replaced.");
  await tick(style, "archery").check();
  await expect(tick(style, "defense")).not.toBeChecked();
  await rise.locator("[data-level-take]").click();
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  expect((await picksOf(request, worldId, sam)).style).toEqual(["archery"]);
});

test("a Druid replaces one known form after a Long Rest, and that rest is used", async ({ page, request }) => {
  const forms = ["creature:rat", "creature:riding-horse", "creature:spider", "creature:wolf"];
  const { worldId, storyId, sam } = await begin(page, request, person("druid", 2, { forms }, { experience: 900 }));

  // No Long Rest yet: the forms stay, new level or not.
  const before = await rising(page, worldId);
  const held = before.rise.locator('[data-pick="forms"]');
  await expect(held.locator("[data-pick-hold]")).toHaveText("One that is saved can be replaced after a Long Rest.");
  await held.locator("[data-pick-fold] > summary").click();
  for (const id of forms) await expect(tick(held, id)).toBeDisabled();
  await before.sheet.getByRole("button", { name: "Cancel" }).click();

  await longRest(request, worldId, storyId, sam);
  await page.reload();
  const { sheet, rise } = await rising(page, worldId);
  const ask = rise.locator('[data-pick="forms"]');
  await expect(ask.locator("[data-pick-hold]")).toHaveText("They have finished a Long Rest: one that is saved can be replaced.");
  await ask.locator("[data-pick-fold] > summary").click();
  await tick(ask, "creature:rat").uncheck();
  await expect(option(ask, "creature:wolf")).toHaveAttribute("data-pick-stays");
  await expect(tick(ask, "creature:spider")).toBeDisabled();
  await tick(ask, "creature:cat").check();
  await rise.locator("[data-level-take]").click();
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  const now = ["creature:cat", "creature:riding-horse", "creature:spider", "creature:wolf"];
  expect([...(await picksOf(request, worldId, sam)).forms!].sort()).toEqual(now);

  // That rest is used: another form waits for the next.
  const again = person("druid", 3, { forms: ["creature:cat", "creature:riding-horse", "creature:spider", "creature:badger"] }, { experience: 900 });
  expect(await refusal(await put(request, worldId, sam, again))).toBe(
    "Wild Shape: one choice is replaced when they finish a Long Rest, and they have finished none since the last one was replaced. Wolf (CR 1/4) stays until then.",
  );
});

test("between levels the sheet fills a place that is open, and holds what is saved", async ({ page, request }) => {
  const { worldId, sam } = await begin(page, request, person("sorcerer", 2, { metamagic: ["careful-spell"] }));
  const { sheet, fold } = await between(page, worldId);
  await expect(fold.locator("[data-choices-sum]")).toHaveText("Metamagic");
  await expect(fold.locator("[data-choices-says]")).toHaveText(
    "A place that is still open is filled at any time. What is saved changes when the rule book lets it, as each says below. Still to choose: Metamagic: 1 more to choose.",
  );
  const ask = fold.locator('[data-pick="metamagic"]');
  await expect(ask.locator("[data-pick-hold]")).toHaveText("It can be replaced when they gain a level.");
  await expect(option(ask, "careful-spell")).toHaveAttribute("data-pick-stays");
  await expect(tick(ask, "careful-spell")).toBeDisabled();
  await tick(ask, "distant-spell").check();
  await expect(fold.locator("[data-choices-says]")).not.toContainText("Still to choose");
  // Not saved yet, it comes off again.
  await expect(tick(ask, "distant-spell")).toBeEnabled();
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  expect((await picksOf(request, worldId, sam)).metamagic).toEqual(["careful-spell", "distant-spell"]);
  // Saved, both stay until the next level.
  const again = await between(page, worldId);
  await again.fold.locator("[data-pick-fold] > summary").click();
  await expect(tick(again.fold, "distant-spell")).toBeDisabled();
  await expect(again.fold.locator("[data-pick-hold]")).toHaveText("One that is saved can be replaced when they gain a level.");
});

test("a rest lets a Druid replace a form and a Hunter change their prey on the sheet, with no new level", async ({ page, request }) => {
  const forms = ["creature:rat", "creature:riding-horse", "creature:spider", "creature:wolf"];
  const { worldId, storyId, sam } = await begin(page, request, person("druid", 2, { forms }));
  const before = await between(page, worldId);
  const held = before.fold.locator('[data-pick="forms"]');
  await expect(held.locator("[data-pick-hold]")).toHaveText("One that is saved can be replaced after a Long Rest.");
  await held.locator("[data-pick-fold] > summary").click();
  for (const id of forms) await expect(tick(held, id)).toBeDisabled();
  await before.sheet.getByRole("button", { name: "Cancel" }).click();

  await longRest(request, worldId, storyId, sam);
  await page.reload();
  const { sheet, fold } = await between(page, worldId);
  const ask = fold.locator('[data-pick="forms"]');
  await expect(ask.locator("[data-pick-hold]")).toHaveText("They have finished a Long Rest: one that is saved can be replaced.");
  await ask.locator("[data-pick-fold] > summary").click();
  await tick(ask, "creature:rat").uncheck();
  await expect(tick(ask, "creature:wolf")).toBeDisabled();
  await tick(ask, "creature:cat").check();
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  expect([...(await picksOf(request, worldId, sam)).forms!].sort()).toEqual(["creature:cat", "creature:riding-horse", "creature:spider", "creature:wolf"]);
  // That rest is used.
  const used = await between(page, worldId);
  await expect(used.fold.locator('[data-pick="forms"] [data-pick-hold]')).toHaveText("One that is saved can be replaced after a Long Rest.");
  await used.sheet.getByRole("button", { name: "Cancel" }).click();
  await atRest(page);

  // Someone else, made anew: a Hunter, whose prey a Short Rest lets them change.
  await json(await put(request, worldId, sam, { ...person("ranger", 3, { prey: ["colossus-slayer"] }, {}, true), remade: true }));
  await page.reload();
  const waits = await between(page, worldId);
  await expect(waits.fold.locator('[data-pick="prey"] [data-pick-hold]')).toHaveText("It stays as saved until they finish a Short or a Long Rest.");
  await expect(tick(waits.fold.locator('[data-pick="prey"]'), "horde-breaker")).toBeDisabled();
  await waits.sheet.getByRole("button", { name: "Cancel" }).click();
  await atRest(page);
  await rest(request, worldId, storyId, sam, "short");
  await page.reload();
  const hunter = await between(page, worldId);
  const prey = hunter.fold.locator('[data-pick="prey"]');
  await expect(prey.locator("[data-pick-hold]")).toHaveText("They have finished a rest: it can be changed.");
  await tick(prey, "horde-breaker").check();
  await expect(tick(prey, "colossus-slayer")).not.toBeChecked();
  await hunter.sheet.getByRole("button", { name: "Save" }).click();
  await expect(hunter.sheet).toBeHidden();
  expect((await picksOf(request, worldId, sam)).prey).toEqual(["horde-breaker"]);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("the sheet's choices of the class fit the screen", async ({ page, request }) => {
    const { worldId } = await begin(page, request, person("sorcerer", 2, { metamagic: ["careful-spell"] }));
    const { fold } = await between(page, worldId);
    await fold.locator("[data-pick-hold]").scrollIntoViewIfNeeded();
    await expect(option(fold, "careful-spell")).toHaveAttribute("data-pick-stays");
    const over = await fold.evaluate((el) => {
      const side = document.documentElement.clientWidth;
      const out: string[] = [];
      for (const one of Array.from(el.querySelectorAll<HTMLElement>("label, span, button, li, summary, p"))) {
        const box = one.getBoundingClientRect();
        if (box.width === 0 && box.height === 0) continue;
        if (box.left < -1 || box.right > side + 1) out.push(`${(one.textContent ?? "").trim().slice(0, 40)}: ${Math.round(box.left)} to ${Math.round(box.right)}`);
      }
      return { out, wide: document.documentElement.scrollWidth - side };
    });
    expect(over.out).toEqual([]);
    expect(over.wide).toBeLessThanOrEqual(0);
  });

  test("what a new level says of the choices fits the screen", async ({ page, request }) => {
    const { worldId } = await begin(page, request, person("sorcerer", 2, { metamagic: ["careful-spell", "distant-spell"] }, { experience: 900 }));
    const { rise } = await rising(page, worldId);
    const ask = rise.locator('[data-pick="metamagic"]');
    await ask.locator("[data-pick-fold] > summary").click();
    await tick(ask, "careful-spell").uncheck();
    await ask.locator("[data-pick-hold]").scrollIntoViewIfNeeded();
    await expect(ask.locator("[data-pick-hold]")).toBeVisible();
    await expect(option(ask, "distant-spell")).toHaveAttribute("data-pick-stays");
    const over = await rise.evaluate((el) => {
      const side = document.documentElement.clientWidth;
      const out: string[] = [];
      for (const one of Array.from(el.querySelectorAll<HTMLElement>("label, span, button, li, summary"))) {
        const box = one.getBoundingClientRect();
        if (box.width === 0 && box.height === 0) continue;
        if (box.left < -1 || box.right > side + 1) out.push(`${(one.textContent ?? "").trim().slice(0, 40)}: ${Math.round(box.left)} to ${Math.round(box.right)}`);
      }
      return { out, wide: document.documentElement.scrollWidth - side };
    });
    expect(over.out).toEqual([]);
    expect(over.wide).toBeLessThanOrEqual(0);
  });
});
