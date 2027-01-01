import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";
import type { AiSwitches, AppState } from "../../src/shared/types.ts";
import { stateNow, ensureConnected, json } from "./helpers.ts";

// The AI's own switches, as Settings shows them: a set for each job, only
// what the job's service and model take, what is missing with the reason,
// and a way back to the service's defaults. The two connections made here
// point nowhere and are never asked anything: the pretend player is set to
// them only so that Settings has a service of each kind to describe.

const section = (page: Page) => page.locator("[data-ai-switches]");
const dialog = (page: Page) => page.getByRole("dialog");
const card = (page: Page) => section(page).locator('[data-ai-job="pretend"]');

let before: AppState;
const made: number[] = [];

async function connection(
  request: APIRequestContext,
  name: string,
  kind: "openai" | "anthropic",
  defaultModel: string,
): Promise<number> {
  const app = await json<AppState>(
    await request.post("/api/connections", {
      data: {
        name,
        kind,
        baseUrl: "http://127.0.0.1:9",
        apiKey: "",
        defaultModel,
      },
    }),
  );
  const id = app.connections.find((c) => c.name === name)!.id;
  made.push(id);
  return id;
}

async function usePretend(
  request: APIRequestContext,
  connectionId: number,
): Promise<void> {
  await json(
    await request.put("/api/pretend", {
      data: { ...before.pretend, connectionId, model: "" },
    }),
  );
}

test.beforeEach(async ({ request }) => {
  await ensureConnected(request);
  before = await stateNow(request);
});

test.afterEach(async ({ request }) => {
  await json(await request.delete("/api/ai-switches"));
  await json(await request.put("/api/pretend", { data: before.pretend }));
  for (const id of made.splice(0))
    await json(await request.delete(`/api/connections/${id}`));
});

test("a local service is offered every number, and what is set is saved and restored", async ({
  page,
  request,
}) => {
  await usePretend(
    request,
    await connection(request, "Local test", "openai", "local-model"),
  );
  await page.goto("/#/settings/switches");
  await expect(section(page).locator("[data-ai-job]")).toHaveCount(0);
  await section(page)
    .getByRole("button", { name: "Show the switches" })
    .click();
  await expect(section(page).locator("[data-ai-job]")).toHaveCount(7);
  await expect(section(page)).toContainText("Nothing is set");

  await expect(card(page)).toContainText(
    "Uses Local test (another AI), model local-model.",
  );
  await expect(card(page)).toHaveAttribute("data-ai-job-state", "default");
  await card(page).getByRole("button", { name: "Open" }).click();
  for (const field of [
    "maxTokens",
    "temperature",
    "topP",
    "topK",
    "minP",
    "repeatPenalty",
    "frequencyPenalty",
    "presencePenalty",
    "seed",
  ]) {
    await expect(card(page).locator(`[data-ai-field="${field}"]`)).toHaveCount(
      1,
    );
  }
  // What is Claude's own is listed as missing, with the reason.
  await card(page).locator("[data-ai-missing] summary").click();
  await expect(
    card(page).locator('[data-ai-missing-field="thinking"]'),
  ).toContainText("a setting of Claude's own");
  await expect(
    card(page).locator('[data-ai-missing-field="speed"]'),
  ).toHaveCount(1);

  // A number out of range and fields that are not JSON can't be saved.
  await card(page).locator('[data-ai-field="temperature"]').fill("9");
  await expect(card(page)).toContainText("Temperature: out of range.");
  await expect(
    card(page).getByRole("button", { name: "Save", exact: true }),
  ).toBeDisabled();
  await card(page).locator('[data-ai-field="temperature"]').fill("0.7");
  await card(page).getByLabel("Further request fields").fill("mirostat=2");
  await expect(card(page)).toContainText("That is not JSON");
  await card(page).getByLabel("Further request fields").fill('{"mirostat": 2}');
  await card(page).getByRole("button", { name: "Save", exact: true }).click();
  await expect(card(page)).toHaveAttribute("data-ai-job-state", "set");
  await expect(section(page)).toContainText("1 of 7 jobs has something set.");
  const saved = (
    await json<{ jobs: AiSwitches[] }>(await request.get(`/api/ai-switches?of=${before.settingsOf}`))
  ).jobs.find((j) => j.id === "pretend")!;
  expect(saved.options).toMatchObject({
    temperature: 0.7,
    extra: '{"mirostat": 2}',
  });

  await section(page)
    .getByRole("button", { name: "Restore all defaults" })
    .click();
  await dialog(page)
    .getByRole("button", { name: "Restore all defaults" })
    .click();
  await expect(section(page)).toContainText("Nothing is set");
  const after = await json<{ jobs: AiSwitches[] }>(
    await request.get(`/api/ai-switches?of=${before.settingsOf}`),
  );
  expect(after.jobs.every((j) => !j.changed)).toBe(true);
});

test("a newer Claude is not offered what it would refuse, and the page says why", async ({
  page,
  request,
}) => {
  await usePretend(
    request,
    await connection(request, "Claude test", "anthropic", "claude-opus-5-6"),
  );
  await page.goto("/#/settings/switches");
  await section(page)
    .getByRole("button", { name: "Show the switches" })
    .click();
  await expect(card(page)).toContainText(
    "Uses Claude test (Claude), model claude-opus-5-6.",
  );
  await card(page).getByRole("button", { name: "Open" }).click();
  await expect(card(page).locator('[data-ai-field="temperature"]')).toHaveCount(
    0,
  );
  await expect(card(page).locator('[data-ai-field="maxTokens"]')).toHaveCount(
    1,
  );
  await card(page).locator("[data-ai-missing] summary").click();
  await expect(
    card(page).locator('[data-ai-missing-field="temperature"]'),
  ).toContainText("removed the sampling numbers");
  await expect(
    card(page).locator('[data-ai-missing-field="speed"]'),
  ).toContainText("Claude Opus 5.5 and Claude Fable 5.2 only");
  // Thinking can be asked for, but not switched off, on this model.
  const thinking = card(page).getByLabel(/^Thinking/);
  await expect(thinking.locator("option")).toHaveCount(2);
  await expect(card(page)).toContainText("This model always thinks");
  await expect(
    card(page).getByLabel(/^How long a prompt's unchanging parts/),
  ).toContainText("An hour");
});
