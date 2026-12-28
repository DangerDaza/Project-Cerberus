// Nothing pulls the page to itself, and no list shuts by itself (docs/decisions.md, P26).

import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { WorldDetail } from "../../src/shared/types.ts";
import { composer, finished, json, openSheet, openStory, replies, setNarratorModel } from "./helpers.ts";

const SCORES = { str: 10, dex: 14, con: 14, int: 10, wis: 12, cha: 16 };

/** Sam, a Warlock of level 3 with one of three invocations chosen. */
async function warlock(page: Page, request: APIRequestContext): Promise<string> {
  const { worldId } = await openStory(page, request);
  const world = await json<WorldDetail>(await request.get(`/api/worlds/${worldId}`));
  const sam = world.people.find((p) => p.name === "Sam Calloway")!.id;
  await json(await request.put(`/api/worlds/${worldId}/rulebook`, { data: { mode: "full" } }));
  await json(
    await request.put(`/api/worlds/${worldId}/people/${sam}/sheet`, {
      data: {
        scores: SCORES,
        proficiency: 2,
        experience: 2700,
        vitals: { hpMax: 24, ac: 12, speed: 30, initiative: 2, resist: [], immune: [], vulnerable: [], deathSaves: true, hitDice: { count: 3, die: 8 } },
        casting: { ability: "cha", level: 3, slots: [], pact: { count: 2, level: 2 }, spells: [{ name: "Eldritch Blast" }, { name: "Hex" }] },
        character: {
          cls: "class:warlock",
          level: 3,
          background: null,
          species: null,
          choices: { method: "own", scores: SCORES, subclass: false, picks: { invocations: ["eldritch-mind"] }, cantrips: ["Eldritch Blast"], spells: ["Hex"] },
        },
      },
    }),
  );
  return worldId;
}

const storyTop = (page: Page): Promise<number> => page.locator(".story").evaluate((el) => el.scrollTop);
const storyMost = (page: Page): Promise<number> => page.locator(".story").evaluate((el) => el.scrollHeight - el.clientHeight);

for (const size of [
  { name: "PC", width: 1280, height: 720 },
  { name: "phone", width: 390, height: 780 },
]) {
  test.describe(size.name, () => {
    test.use({ viewport: { width: size.width, height: size.height } });

    test("the Eldritch Invocations stay open when the last one is ticked, and the row stays under the finger", async ({ page, request }) => {
      const worldId = await warlock(page, request);
      const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
      const choices = sheet.locator("[data-sheet-choices]");
      await choices.locator("> summary").click();
      const ask = choices.locator('[data-pick="invocations"]');
      const fold = ask.locator("[data-pick-fold]");
      await expect(fold).toHaveAttribute("open", "");
      const tick = (id: string) => ask.locator(`[data-pick-option="${id}"] input`);
      await tick("armor-of-shadows").check();
      const last = tick("fiendish-vigor");
      await last.scrollIntoViewIfNeeded();
      const before = (await last.boundingBox())!.y;
      await last.check();
      await expect(ask.locator("[data-pick-count]")).toContainText("3 of 3 chosen");
      await expect(fold).toHaveAttribute("open", "");
      // The line above that names what is chosen may take one more row, and no more than that.
      expect(Math.abs((await last.boundingBox())!.y - before)).toBeLessThan(40);
      // Its own heading still shuts it, and a tick taken off does not open it again.
      await fold.locator("> summary").click();
      await expect(fold).not.toHaveAttribute("open");
    });

    test("why Save did not save is seen without the page moving", async ({ page, request }) => {
      const worldId = await warlock(page, request);
      const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
      const xp = sheet.getByLabel("Experience Points", { exact: false }).first();
      await xp.fill("99999999");
      await sheet.evaluate((el) => (el.scrollTop = 0));
      await xp.scrollIntoViewIfNeeded();
      const before = await sheet.evaluate((el) => el.scrollTop);
      await xp.press("Enter");
      await expect(sheet.locator("[data-sheet-error]")).toBeInViewport({ ratio: 0.9 });
      expect(await sheet.evaluate((el) => el.scrollTop)).toBe(before);
    });

    test("going up a level says so where the button was", async ({ page, request }) => {
      const worldId = await warlock(page, request);
      const sheet = await openSheet(page, worldId, "Sam Calloway", { folded: true });
      await sheet.locator("[data-level-open]").click();
      await sheet.locator("[data-level-take]").click();
      await expect(sheet.locator("[data-sheet-taken]")).toContainText("Level 4 reached");
      await expect(sheet.locator("[data-sheet-taken]")).toBeInViewport();
    });

    test("while a reply is written, a small scroll up is not pulled back", async ({ page, request }) => {
      await openStory(page, request);
      for (const line of ["Sam sits down.", "Sam gets up again."]) {
        const n = await replies(page).count();
        await composer(page).fill(line);
        await composer(page).press("Enter");
        await expect(replies(page)).toHaveCount(n + 1);
        await finished(page);
      }
      await setNarratorModel(request, "stand-in-slow");
      try {
        const n = await replies(page).count();
        await composer(page).fill("Sam waits to see what comes of it.");
        await composer(page).press("Enter");
        await expect(replies(page)).toHaveCount(n + 1);
        const most = await storyMost(page);
        await page.locator(".story").evaluate((el) => (el.scrollTop -= 40));
        const top = await storyTop(page);
        // Words go on arriving below, and the page stays.
        await expect.poll(() => storyMost(page), { timeout: 15_000 }).toBeGreaterThan(most);
        expect(await storyTop(page)).toBe(top);
        await finished(page);
        expect(await storyTop(page)).toBe(top);
      } finally {
        await setNarratorModel(request, "stand-in");
      }
    });

    test("changing a reply opens where its words were, and typing in it does not move the page", async ({ page, request }) => {
      await openStory(page, request);
      await page.getByRole("button", { name: "Edit", exact: true }).click();
      const box = page.getByLabel("Edit the text");
      await expect(box).toBeFocused();
      await box.fill(Array.from({ length: 30 }, (_, i) => `Line ${i} of a long reply.`).join("\n\n"));
      await page.locator(".story").evaluate((el) => (el.scrollTop = el.scrollHeight));
      const top = await storyTop(page);
      expect(top).toBeGreaterThan(0);
      await box.pressSequentially(" More words.");
      expect(await storyTop(page)).toBe(top);
    });
  });
}
