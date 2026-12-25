import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import { createApp } from "../../src/server/app.ts";
import { edited, usePromptEdits } from "../../src/server/edited.ts";
import { NARRATOR_RULES } from "../../src/server/narrator/rules.ts";
import {
  markOf,
  PROMPT_LIST,
  PROMPT_MAX,
  promptEdits,
} from "../../src/server/promptlist.ts";
import type { PromptEdit } from "../../src/shared/types.ts";
import { makeTestApp, startStory, type TestApp } from "../helpers/app.ts";

// Every prompt the app runs on can be changed in Settings and put back.
// The texts typed here are made up for these tests.

let t: TestApp;
let api: Hono;

beforeEach(() => {
  t = makeTestApp();
  t.connect({});
  api = createApp({
    app: t.app,
    worlds: t.worlds,
    play: t.play,
    version: "test",
  });
});
afterEach(() => {
  t.cleanup();
  usePromptEdits({});
});

type Answer = { prompts: PromptEdit[]; error?: string };

async function call(
  method: string,
  path: string,
  body?: unknown,
  on: Hono = api,
): Promise<{ status: number; json: Answer }> {
  const res = await on.request(`http://localhost${path}`, {
    method,
    headers: {
      host: "localhost:42070",
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json()) as Answer };
}

function rulesOfLastReply(storyId: number): { label: string; text: string } {
  const state = t.play.getState(t.world, storyId);
  const last = state.messages.filter((m) => m.role === "narrator").at(-1)!;
  return t.play.promptView(t.world, storyId, last.id, last.variant!.id)
    .system[0]!;
}

const of = (list: PromptEdit[], id: string): PromptEdit =>
  list.find((p) => p.id === id)!;

describe("the list of prompts", () => {
  it("names every job once, each with its default and what the app leans on in it", () => {
    expect(new Set(PROMPT_LIST.map((p) => p.id)).size).toBe(PROMPT_LIST.length);
    for (const p of PROMPT_LIST) {
      expect(p.name.length).toBeGreaterThan(0);
      expect(p.about.length).toBeGreaterThan(0);
      expect(p.leansOn.length).toBeGreaterThan(0);
      expect(p.theDefault.length).toBeGreaterThan(100);
      expect(p.theDefault.length).toBeLessThan(PROMPT_MAX);
    }
    expect(of(promptEdits({}) as PromptEdit[], "narrator").theDefault).toBe(
      NARRATOR_RULES,
    );
  });

  it("starts with every prompt the default", async () => {
    const got = await call("GET", "/api/prompts");
    expect(got.status).toBe(200);
    expect(got.json.prompts).toHaveLength(PROMPT_LIST.length);
    expect(
      got.json.prompts.every((p) => p.text === null && !p.defaultChanged),
    ).toBe(true);
  });
});

describe("a prompt changed in Settings", () => {
  it("is what the narrator is sent from the next reply on, under the same label", async () => {
    const storyId = await startStory(t);
    const before = rulesOfLastReply(storyId);
    expect(before.text).toBe(NARRATOR_RULES);

    const mine = `${NARRATOR_RULES}\n\nEvery reply mentions the weather.`;
    const saved = await call("PUT", "/api/prompts/narrator", { text: mine });
    expect(saved.status).toBe(200);
    expect(of(saved.json.prompts, "narrator").text).toBe(mine);
    expect(
      saved.json.prompts.filter((p) => p.text !== null).map((p) => p.id),
    ).toEqual(["narrator"]);

    t.play.send(t.world, storyId, { text: "I hang up my coat.", note: "" });
    await t.play.settled(t.world, storyId);
    const after = rulesOfLastReply(storyId);
    expect(after.text).toBe(mine);
    expect(after.label).toBe(before.label);
  });

  it("is still there when the app starts again", async () => {
    await call("PUT", "/api/prompts/keeper", {
      text: "Answer as the keeper, briefly.",
    });
    usePromptEdits({});
    const again = createApp({
      app: t.app,
      worlds: t.worlds,
      play: t.play,
      version: "test",
    });
    expect(edited("keeper", "the default")).toBe(
      "Answer as the keeper, briefly.",
    );
    expect(
      of(
        (await call("GET", "/api/prompts", undefined, again)).json.prompts,
        "keeper",
      ).text,
    ).toBe("Answer as the keeper, briefly.");
  });

  it("goes back to the default alone, and leaves the others", async () => {
    await call("PUT", "/api/prompts/keeper", { text: "My keeper." });
    await call("PUT", "/api/prompts/evil", { text: "My evil head." });
    const back = await call("DELETE", "/api/prompts/keeper");
    expect(of(back.json.prompts, "keeper").text).toBeNull();
    expect(of(back.json.prompts, "evil").text).toBe("My evil head.");
    expect(edited("keeper", "the default")).toBe("the default");
    expect(edited("evil", "the default")).toBe("My evil head.");
  });

  it("all go back to the default at once", async () => {
    await call("PUT", "/api/prompts/keeper", { text: "My keeper." });
    await call("PUT", "/api/prompts/evil", { text: "My evil head." });
    const back = await call("DELETE", "/api/prompts");
    expect(back.json.prompts.every((p) => p.text === null)).toBe(true);
    expect(edited("evil", "the default")).toBe("the default");
  });

  it("counts as the default when it is saved with the default's own words", async () => {
    await call("PUT", "/api/prompts/narrator", { text: "Mine." });
    const same = await call("PUT", "/api/prompts/narrator", {
      text: NARRATOR_RULES.replace(/\n/g, "\r\n"),
    });
    expect(of(same.json.prompts, "narrator").text).toBeNull();
  });

  it("is refused when it is empty, too long, or for a prompt that doesn't exist", async () => {
    expect(
      (await call("PUT", "/api/prompts/narrator", { text: "   " })).status,
    ).toBe(400);
    expect(
      (
        await call("PUT", "/api/prompts/narrator", {
          text: "x".repeat(PROMPT_MAX + 1),
        })
      ).status,
    ).toBe(400);
    expect(
      (await call("PUT", "/api/prompts/nobody", { text: "Hello." })).status,
    ).toBe(404);
    expect((await call("DELETE", "/api/prompts/nobody")).status).toBe(404);
    expect(
      (await call("GET", "/api/prompts")).json.prompts.every(
        (p) => p.text === null,
      ),
    ).toBe(true);
  });

  it("is kept, and said to be older than the default, when an update rewrites the default", () => {
    const stored = {
      narrator: { text: "Mine.", base: markOf("the default as it was") },
      keeper: {
        text: "Mine too.",
        base: markOf(of(promptEdits({}), "keeper").theDefault),
      },
    };
    const list = promptEdits(stored);
    expect(of(list, "narrator")).toMatchObject({
      text: "Mine.",
      defaultChanged: true,
    });
    expect(of(list, "keeper")).toMatchObject({
      text: "Mine too.",
      defaultChanged: false,
    });
  });
});

describe("anything that doesn't start the app", () => {
  it("reads the defaults, whatever the settings hold", async () => {
    await call("PUT", "/api/prompts/narrator", { text: "Mine." });
    // A test tool borrows the settings but never puts the edits in force.
    usePromptEdits({});
    expect(t.app.getPromptEdits().narrator?.text).toBe("Mine.");
    expect(edited("narrator", NARRATOR_RULES)).toBe(NARRATOR_RULES);
  });
});
