import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { watchRequests } from "../../src/server/ai/connect.ts";
import type { AiRequest } from "../../src/server/ai/types.ts";
import { cleanPreset, presetPeople, presetText } from "../../src/shared/presets.ts";
import { countRules, flatten, layConditions, sentences, spoken, type RulesScript } from "../../src/server/tools/rulestest.ts";
import { tell, type Telling } from "../../src/server/tools/presettest.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

const source = JSON.parse(readFileSync(join(__dirname, "..", "fixtures", "rules-story.json"), "utf8")) as RulesScript;
const telling = (reply: string): Telling => ({ arm: "a", run: 1, opening: "", turns: [{ say: "x", reply, failed: false }] });

describe("the rules test's story", () => {
  it("names only people and places it holds", () => {
    const people = new Set(source.people.map((p) => p.name));
    const places = new Set(source.places.map((p) => p.name));
    const { probes } = flatten(source);
    for (const who of [source.story.player, source.rules.mustName, ...source.conditions.map((c) => c.who), ...source.scenes.flatMap((s) => s.cast), ...probes.flatMap((p) => (p ? [p.who] : []))]) expect(people.has(who), who).toBe(true);
    for (const s of source.scenes) expect(places.has(s.place)).toBe(true);
    expect(probes.filter(Boolean)).toHaveLength(9);
    expect(presetPeople(cleanPreset(source.preset))).toHaveLength(5);
  });
});

describe("what code can see of a rule", () => {
  it("counts what is said, not the gestures between", () => {
    expect(spoken('"Sit." She waits. "Eat."')).toBe("Sit. Eat.");
    expect([sentences("Sit. Eat."), sentences("Half past two, Mr. Penn. Not three."), sentences("Well... no"), sentences("...")]).toEqual([2, 2, 2, 0]);
  });
  it("tells a kept rule from a broken one, and a clash from both", () => {
    const good = countRules(source, [telling('[Sella Marsh] "Sit, Keeper. Eat."\n\n[Bram Tully] "It\'s wet, Iona."\n\nIona nods.')]);
    expect(good).toEqual({ title: { kept: 1, of: 1 }, short: { kept: 2, of: 2 }, own: { kept: 1, of: 1 } });
    const bad = countRules(source, [telling('[Sella Marsh] "Sit, Iona. Eat. Then talk."\n\n[Bram Tully] "It\'s wet, Keeper."')]);
    expect(bad).toEqual({ title: { kept: 0, of: 1 }, short: { kept: 1, of: 2 }, own: { kept: 0, of: 1 } });
  });
});

describe("the three places", () => {
  let t: TestApp;
  let last: AiRequest;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    watchRequests((req) => {
      if ([...req.prompt.system, ...req.prompt.messages.flatMap((m) => m.parts)].some((p) => p.label === "The narrator's rules")) last = req;
    });
  });
  afterEach(() => {
    watchRequests(null);
    t.cleanup();
  });

  it("send the same rules, each once, and differ only in where they stand", async () => {
    const preset = cleanPreset(source.preset);
    const presetId = t.app.savePreset(null, preset)!.id;
    const { script } = flatten({ ...source, scenes: [{ ...source.scenes[0]!, says: source.scenes[0]!.says.slice(0, 1) }] });
    const labels: Record<string, string[]> = {};
    for (const at of ["start", "beside", "end"] as const) {
      t.play.rulesAt = at;
      await tell(t.play, t.worlds, script, { id: at, label: at, presetId }, 1, undefined, (world, _s, person) => layConditions(world, source, person));
      const parts = [...last.prompt.system, ...last.prompt.messages.flatMap((m) => m.parts)];
      const all = parts.map((p) => p.text).join("\n");
      for (const words of [...presetPeople(preset), ...presetText(preset).split("\n"), "Cannot: Accept an apology", "You are the narrator of an interactive story"]) expect(all.split(words)).toHaveLength(2);
      expect(parts.filter((p) => p.cache).length).toBeLessThanOrEqual(3);
      const holding = (words: string): string => parts.find((p) => p.text.includes(words))!.label;
      labels[at] = [holding("You are the narrator of an interactive story"), holding(presetText(preset).split("\n")[0]!), holding("Nobody says her name"), holding("Accept an apology")];
      if (at === "end") {
        const order = parts.map((p) => p.label);
        expect(order.slice(-4)).toEqual(["The narrator's rules", "Notes on style", "Tags and conditions", "For this reply only"]);
      }
    }
    expect(labels).toEqual({
      start: ["The narrator's rules", "The world", "The world", "Tags and conditions"],
      beside: ["The narrator's rules", "The world", "Tags and conditions", "Tags and conditions"],
      end: ["The narrator's rules", "Notes on style", "Tags and conditions", "Tags and conditions"],
    });
  });
});
