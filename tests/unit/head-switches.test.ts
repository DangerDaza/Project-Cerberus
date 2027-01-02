// Each head has one switch, and there is none for both any more. The old
// switch for both is still kept, so a world whose heads were put to sleep
// with it stays asleep, and waking one head wakes only that one.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/server/app.ts";
import type { AppState } from "../../src/shared/types.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

let t: TestApp;
let api: ReturnType<typeof createApp>;
beforeEach(() => {
  // The tests' own start: both heads asleep under the old switch, each head's own switch on.
  t = makeTestApp();
  api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
});
afterEach(() => t.cleanup());

const awake = (): [boolean, boolean] => [t.app.headAwake("evil"), t.app.headAwake("chaos")];
async function call(method: string, path: string, body?: unknown): Promise<AppState> {
  const res = await api.request(`http://localhost${path}`, {
    method,
    headers: { host: "localhost:42070", ...(body === undefined ? {} : { "content-type": "application/json" }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  expect(res.status, `${method} ${path}`).toBe(200);
  return (await res.json()) as AppState;
}

describe("a switch for each head", () => {
  it("shows both asleep while the old switch for both is off, whatever each head's own says", async () => {
    expect(t.app.getTuning().on).toBe(false);
    expect(t.app.getHead("evil").enabled).toBe(true);
    expect(awake()).toEqual([false, false]);
    const state = await call("GET", "/api/state");
    expect([state.evil.enabled, state.chaos.enabled]).toEqual([false, false]);
  });

  it("wakes only the head that was asked for, then the other, and puts one to sleep by itself", () => {
    t.app.wakeHead("evil", true);
    expect(awake()).toEqual([true, false]);
    t.app.wakeHead("chaos", true);
    expect(awake()).toEqual([true, true]);
    t.app.wakeHead("evil", false);
    expect(awake()).toEqual([false, true]);
    t.app.wakeHead("chaos", false);
    expect(awake()).toEqual([false, false]);
    // Both asleep by their own switches now: waking one still wakes one.
    t.app.wakeHead("chaos", true);
    expect(awake()).toEqual([false, true]);
  });

  it("leaves a head asleep when only its AI is chosen, and wakes it when its switch is sent on", async () => {
    const shown = (await call("GET", "/api/state")).chaos;
    // The page sends back what it was shown, with another model: the head is not woken by that.
    let state = await call("PUT", "/api/heads/chaos", { ...shown, model: "another-model" });
    expect(state.chaos).toMatchObject({ enabled: false, model: "another-model" });
    expect(awake()).toEqual([false, false]);
    state = await call("PUT", "/api/heads/chaos", { ...state.chaos, enabled: true });
    expect([state.evil.enabled, state.chaos.enabled]).toEqual([false, true]);
    expect(state.chaos.model).toBe("another-model");
    state = await call("PUT", "/api/heads/chaos", { ...state.chaos, enabled: false });
    expect([state.evil.enabled, state.chaos.enabled]).toEqual([false, false]);
  });

  it("keeps both awake where they were, and a world put to sleep with the old switch stays so", async () => {
    t.app.setTuning({ on: true });
    expect(awake()).toEqual([true, true]);
    // The old address still takes the old switch, for a page or a tool from before.
    const state = await call("PUT", "/api/heads", { on: false });
    expect([state.evil.enabled, state.chaos.enabled]).toEqual([false, false]);
  });
});
