import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import { AnthropicConnector } from "../../src/server/ai/anthropic.ts";
import { OpenAiConnector, samplingFields } from "../../src/server/ai/openai.ts";
import { watchRequests } from "../../src/server/ai/connect.ts";
import type { AiRequest, PromptPart } from "../../src/server/ai/types.ts";
import { createApp } from "../../src/server/app.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { NARRATOR_RULES } from "../../src/server/narrator/rules.ts";
import {
  BUILTIN_PRESETS,
  cleanPreset,
  EMPTY_PRESET,
  NO_SAMPLING,
  presetFromFile,
  presetReminder,
  presetPeople,
  presetText,
  presetToFile,
  SWITCH_GROUPS,
  SWITCHES,
  withoutPanel,
  type PresetInput,
} from "../../src/shared/presets.ts";
import { clashOf, plainMacros, presetFromSt, readStPreset } from "../../src/shared/stpreset.ts";
import type { AppState, WorldDetail } from "../../src/shared/types.ts";
import { fakeAnthropic, fakeOpenAi, type FakeServer } from "../helpers/fake-ai.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

let t: TestApp;
let api: Hono;
let server: FakeServer | undefined;

beforeEach(() => {
  t = makeTestApp();
  api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
});
afterEach(async () => {
  t.cleanup();
  await server?.close();
  server = undefined;
});

async function call<T>(method: string, path: string, body?: unknown): Promise<{ status: number; json: T }> {
  const res = await api.request(`http://localhost${path}`, {
    method,
    headers: { host: "localhost:42070", ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json()) as T };
}

const mine: PresetInput = {
  ...EMPTY_PRESET,
  name: "Mine",
  speech: "much",
  switches: ["noEcho", "literal"],
  own: { literal: "Give the measurement." },
  patches: [
    { id: "patch1", name: "Smells", text: "Every room smells of something.", on: true, where: "style" },
    { id: "patch2", name: "Late", text: "End on a sound.", on: true, where: "last" },
  ],
  prose: "Rain is always on the glass.",
};

function worldPartOfLastReply(storyId: number): string {
  const state = t.play.getState(t.world, storyId);
  const last = state.messages.filter((m) => m.role === "narrator").at(-1)!;
  return t.play.promptView(t.world, storyId, last.id, last.variant!.id).system[1]!.text;
}

describe("a preset's switches", () => {
  it("each have a group, a line for the person and a sentence for the narrator, and no id twice", () => {
    expect(new Set(SWITCHES.map((s) => s.id)).size).toBe(SWITCHES.length);
    for (const s of SWITCHES) {
      expect(SWITCH_GROUPS).toContain(s.group);
      expect(s.label.length).toBeGreaterThan(3);
      expect(s.hint.length).toBeGreaterThan(10);
      expect(s.tells.length).toBeGreaterThan(20);
    }
  });

  it("tell the narrator what to do in plain sentences, without shouting or markup", () => {
    for (const s of SWITCHES) {
      expect(s.tells, s.id).not.toMatch(/\b[A-Z]{4,}\b/);
      expect(s.tells, s.id).not.toMatch(/[<>{}[\]*_#]/);
      expect(s.tells, s.id).not.toContain("—");
    }
  });

  it("become sentences in the list's own order, whatever order they were flipped in", () => {
    const text = presetText({ ...EMPTY_PRESET, switches: ["literal", "noEcho"] });
    const noEcho = SWITCHES.find((s) => s.id === "noEcho")!.tells;
    const literal = SWITCHES.find((s) => s.id === "literal")!.tells;
    expect(text).toBe(`${noEcho}\n${literal}`);
  });

  it("say nothing at all when nothing is set", () => {
    expect(presetText(EMPTY_PRESET)).toBe("");
  });

  it("put who is 'you', then talk, then switches, then the person's own words, then tone", () => {
    const text = presetText({ ...EMPTY_PRESET, pov: "third", tense: "past", speech: "little", switches: ["slow"], prose: "Mind the tide.", tone: "Fade out early." });
    const lines = text.split("\n");
    expect(lines[0]).toMatch(/third person and the past tense/);
    expect(lines[1]).toMatch(/narration carry most/);
    expect(lines[2]).toMatch(/Take your time/);
    expect(lines[3]).toBe("Mind the tide.");
    expect(lines[4]).toBe("Sex and violence: Fade out early.");
  });
});

describe("a preset's patches", () => {
  const tells = (id: string): string => SWITCHES.find((s) => s.id === id)!.tells;

  it("put the person's own wording in a switch's place, and only while that switch is on", () => {
    const on = presetText({ ...EMPTY_PRESET, switches: ["noEcho", "literal"], own: { noEcho: "Start mid-motion." } });
    expect(on).toBe(`Start mid-motion.\n${tells("literal")}`);
    expect(on).not.toContain(tells("noEcho"));
    expect(presetText({ ...EMPTY_PRESET, switches: ["literal"], own: { noEcho: "Start mid-motion." } })).toBe(tells("literal"));
  });

  it("add the person's own patches after the switches, each only while it is on", () => {
    const text = presetText({
      ...EMPTY_PRESET,
      switches: ["slow"],
      patches: [
        { id: "a", name: "Smells", text: "Every room smells of something.", on: true, where: "style" },
        { id: "b", name: "Off", text: "Never read.", on: false, where: "style" },
        { id: "c", name: "Late", text: "End on a sound.", on: true, where: "last" },
      ],
      prose: "Mind the tide.",
    });
    expect(text).toBe(`${tells("slow")}\nEvery room smells of something.\nMind the tide.`);
  });

  it("keep apart the ones the narrator reads last", () => {
    const patches = [
      { id: "a", name: "Smells", text: "Every room smells of something.", on: true, where: "style" as const },
      { id: "c", name: "Late", text: "End on a sound.", on: true, where: "last" as const },
      { id: "d", name: "Late, off", text: "Never read.", on: false, where: "last" as const },
    ];
    expect(presetReminder({ ...EMPTY_PRESET, patches })).toBe("End on a sound.");
    expect(presetReminder({ ...EMPTY_PRESET, patches: [] })).toBe("");
  });

  it("are cleaned on the way in: wording only for real switches, and every patch with an id of its own", () => {
    const p = cleanPreset({
      name: "X",
      own: { noEcho: "  Mine.  ", nothing: "x", literal: "   " },
      patches: [{ name: "A", text: "one" }, { id: "patch1", text: "two", where: "last", on: false }, { id: "bad id!", name: "C", text: "three", where: "nowhere" }, { name: "", text: "" }, 5],
    });
    expect(p.own).toEqual({ noEcho: "Mine." });
    expect(p.patches.map((x) => x.id)).toEqual(["patch1", "patch2", "patch3"]);
    expect(new Set(p.patches.map((x) => x.id)).size).toBe(3);
    expect(p.patches.map((x) => [x.name, x.where, x.on])).toEqual([
      ["A", "style", true],
      ["My patch", "last", false],
      ["C", "style", true],
    ]);
  });
});

describe("a preset with the panel taken out", () => {
  const full: PresetInput = {
    ...EMPTY_PRESET,
    name: "Full",
    pov: "third",
    speech: "much",
    switches: ["noEcho", "literal"],
    own: { literal: "Give the measurement." },
    patches: [
      { id: "patch1", name: "Smells", text: "Every room smells of something.", on: true, where: "style" },
      { id: "patch2", name: "Late", text: "End on a sound.", on: true, where: "last" },
      { id: "patch3", name: "Asleep", text: "Never read.", on: false, where: "style" },
    ],
    prose: "Mind the tide.",
    tone: "Fade out early.",
  };

  it("tells the narrator exactly what it was told with the panel in", () => {
    const out = withoutPanel(full);
    expect(out.panel).toBe("direct");
    expect(presetText(out)).toBe(presetText(full));
    expect(presetReminder(out)).toBe(presetReminder(full));
  });

  it("turns everything the panel was sending into entries that can be changed, and empties the panel", () => {
    const out = withoutPanel(full);
    expect(out.patches.map((x) => x.name)).toEqual([
      "Point of view and tense",
      "How much people talk",
      "Never retell what I just wrote",
      "Say it as it is",
      "Smells",
      "Asleep",
      "My notes on the prose",
      "Sex and violence",
      // What is read last comes last in the list, as on the screen.
      "Late",
    ]);
    expect(out.patches.find((x) => x.name === "Say it as it is")!.text).toBe("Give the measurement.");
    expect(new Set(out.patches.map((x) => x.id)).size).toBe(out.patches.length);
    expect([out.pov, out.speech, out.switches, out.own, out.prose, out.tone]).toEqual(["", "", [], {}, "", ""]);
    expect(cleanPreset(out)).toEqual(out);
    expect(withoutPanel(out)).toBe(out);
  });

  it("sends its entries in their order and reads nothing else in the preset", () => {
    const direct: PresetInput = {
      ...full,
      panel: "direct",
      patches: [
        { id: "b", name: "Second thing first", text: "Two.", on: true, where: "style" },
        { id: "a", name: "First thing second", text: "One.", on: true, where: "style" },
      ],
    };
    expect(presetText(direct)).toBe("Two.\nOne.");
  });

  it("can be brought straight from a SillyTavern preset, with no switch flipped", () => {
    const { preset } = presetFromSt(readStPreset(ST_FILE)!, ["pov", "prose"], "Direct", "direct");
    expect(preset.panel).toBe("direct");
    expect(preset.switches).toEqual([]);
    expect(preset.pov).toBe("");
    expect(presetText(preset)).toBe("POV: second person, present tense.\nNo similes. Never parrot or repeat the player's character lines. the person speaking speaks plainly.");
  });
});

describe("a preset that is read in", () => {
  it("drops what it does not know and holds numbers inside their limits", () => {
    const p = cleanPreset({
      name: "  X  ",
      pov: "fourth",
      speech: "much",
      switches: ["noEcho", "made-up", "noEcho", 7],
      prose: 12,
      sampling: { temperature: 9, topP: "0.9", topK: 40.6, minP: -1, repeatPenalty: "abc", other: 3 },
    });
    expect(p.name).toBe("X");
    expect(p.pov).toBe("");
    expect(p.switches).toEqual(["noEcho"]);
    expect(p.prose).toBe("");
    expect(p.sampling).toEqual({ temperature: 2, topP: 0.9, topK: 41, minP: 0, repeatPenalty: null });
  });

  it("never throws, whatever it is handed", () => {
    for (const junk of [null, undefined, 4, "x", [], { switches: {} }]) expect(cleanPreset(junk).name).toBe("");
  });

  it("survives being saved as a file and opened again", () => {
    const back = presetFromFile(JSON.parse(presetToFile({ ...mine, sampling: { ...NO_SAMPLING, temperature: 0.8 } })));
    expect(back).toEqual({ ...mine, sampling: { ...NO_SAMPLING, temperature: 0.8 } });
  });

  it("is not mistaken for one when the file is something else", () => {
    expect(presetFromFile({ prompts: [], prompt_order: [] })).toBeNull();
    expect(presetFromFile({ kind: "cerberus-preset", preset: { name: "" } })).toBeNull();
  });

  it("ships presets that are whole and say something", () => {
    for (const p of BUILTIN_PRESETS) {
      expect(p.builtin).toBe(true);
      expect(p.id.startsWith("builtin:")).toBe(true);
      expect(cleanPreset(p).switches).toEqual(p.switches);
      expect(presetText(p).length).toBeGreaterThan(100);
    }
  });
});

describe("presets on this PC", () => {
  it("lists the ones that ship, and keeps, changes and removes its own", async () => {
    const start = await call<AppState>("GET", "/api/state");
    expect(start.json.presets.map((p) => p.id)).toEqual(BUILTIN_PRESETS.map((p) => p.id));

    const made = await call<AppState & { madeId: string }>("POST", "/api/presets", mine);
    expect(made.status).toBe(200);
    const id = made.json.madeId;
    expect(made.json.presets.at(-1)).toMatchObject({ id, name: "Mine", switches: ["noEcho", "literal"], own: { literal: "Give the measurement." } });
    expect(made.json.presets.at(-1)!.patches).toHaveLength(2);

    const changed = await call<AppState>("PUT", `/api/presets/${id}`, { ...mine, name: "Mine too", switches: [] });
    expect(changed.json.presets.at(-1)).toMatchObject({ id, name: "Mine too", switches: [] });

    const gone = await call<AppState>("DELETE", `/api/presets/${id}`);
    expect(gone.json.presets.map((p) => p.id)).toEqual(BUILTIN_PRESETS.map((p) => p.id));
  });

  it("refuses a preset with no name, and a change to one that ships", async () => {
    expect((await call("POST", "/api/presets", { ...mine, name: " " })).status).toBe(400);
    const builtin = BUILTIN_PRESETS[0]!.id;
    const put = await call<{ error: string }>("PUT", `/api/presets/${encodeURIComponent(builtin)}`, mine);
    expect(put.status).toBe(400);
    expect(put.json.error).toMatch(/copy/i);
    expect((await call("DELETE", `/api/presets/${encodeURIComponent(builtin)}`)).status).toBe(400);
    expect((await call("PUT", "/api/presets/p_nothere", mine)).status).toBe(404);
  });

  it("sets a world to one, and leaves it alone when a save does not mention it", async () => {
    const id = t.app.savePreset(null, mine)!.id;
    const about = { name: "Tallow Row", premise: "x", style: "y" };
    const set = await call<WorldDetail>("PUT", `/api/worlds/${t.world.id}`, { ...about, presetId: id });
    expect(set.json.presetId).toBe(id);
    const kept = await call<WorldDetail>("PUT", `/api/worlds/${t.world.id}`, about);
    expect(kept.json.presetId).toBe(id);
    const none = await call<WorldDetail>("PUT", `/api/worlds/${t.world.id}`, { ...about, presetId: "" });
    expect(none.json.presetId).toBe("");
  });
});

describe("a preset in the narrator's prompt", () => {
  beforeEach(() => t.connect({}));

  it("changes nothing when a world has none", async () => {
    const storyId = await startStory(t);
    const world = worldPartOfLastReply(storyId);
    expect(world).not.toContain("Notes on this world's style");
    expect(world).toContain("How to write this world:");
  });

  it("sits with the world, before the world's own notes, which are said to win", async () => {
    t.world.setMeta("preset", t.app.savePreset(null, mine)!.id);
    const storyId = await startStory(t);
    const world = worldPartOfLastReply(storyId);
    const preset = world.indexOf("# Notes on this world's style");
    const own = world.indexOf("For this world in particular, which wins where the two differ:");
    expect(preset).toBeGreaterThan(0);
    expect(own).toBeGreaterThan(preset);
    expect(world).toContain("Rain is always on the glass.");
    expect(world).toContain(SWITCHES.find((s) => s.id === "noEcho")!.tells);
    expect(world).not.toContain("How to write this world:");
    // The person's own wording stands in the standard sentence's place, and their own patch is there.
    expect(world).toContain("Give the measurement.");
    expect(world).not.toContain(SWITCHES.find((s) => s.id === "literal")!.tells);
    expect(world).toContain("Every room smells of something.");
    expect(world).not.toContain("End on a sound.");
  });

  describe("its rules for people", () => {
    const rules = { ...EMPTY_PRESET, name: "R", switches: ["literal", "civil"], patches: [{ id: "a", name: "Short", text: "Nobody makes speeches.", on: true, where: "people" as const }, { id: "b", name: "Off", text: "Never read.", on: false, where: "people" as const }] };
    const tells = (id: string): string => SWITCHES.find((s) => s.id === id)!.tells;
    const viewOf = (storyId: number) => {
      const last = t.play.getState(t.world, storyId).messages.filter((m) => m.role === "narrator").at(-1)!;
      return t.play.promptView(t.world, storyId, last.id, last.variant!.id);
    };
    const sentParts: PromptPart[] = [];
    afterEach(() => watchRequests(null));
    const start = async (preset: PresetInput, seen: "open" | "sealed" | null): Promise<{ sent: string; shown: string; world: string }> => {
      watchRequests((req) => {
        if (req.prompt.system[0]?.label === "The narrator's rules") sentParts.splice(0, sentParts.length, ...req.prompt.messages.flatMap((m) => m.parts));
      });
      t.world.setMeta("preset", t.app.savePreset(null, preset)!.id);
      if (seen) giveCondition(t.world, { name: "Vengeful", rank: "drive", must: "Take one real step", cant: "Accept an apology", endsWhen: "They are even", changes: "", cause: "", target: "", how: "", strength: 2, seen, storyId: null }, { personId: personId(t.world, "Sarah"), origin: seen === "sealed" ? "knife" : "player", since: "" });
      const storyId = await startStory(t);
      const view = viewOf(storyId);
      return { sent: sentParts.find((p) => p.label === "Tags and conditions")!.text, shown: view.messages.at(-1)!.parts.find((p) => p.label === "Tags and conditions")!.text, world: view.system.find((p) => p.label === "The world")!.text };
    };

    it("are apart from its notes on style", () => {
      expect(presetPeople(rules)).toEqual([tells("civil"), "Nobody makes speeches."]);
      expect(presetText(rules)).toBe(tells("literal"));
      const direct = withoutPanel(rules);
      expect([presetPeople(direct), presetText(direct)]).toEqual([presetPeople(rules), presetText(rules)]);
    });

    it("stand under the lines for each person, whose own win", async () => {
      const { sent, shown, world } = await start(rules, "open");
      expect(sent.match(/<conditions>/g)).toHaveLength(1);
      expect(sent.indexOf("Cannot: Accept an apology")).toBeGreaterThan(0);
      expect(sent.indexOf("Everyone here but the player's character. Where a line above about one person")).toBeGreaterThan(sent.indexOf("Cannot: Accept"));
      expect(sent.endsWith(`- ${tells("civil")}\n- Nobody makes speeches.\n</conditions>`)).toBe(true);
      expect(shown).toBe(sent);
      expect(world).toContain(tells("literal"));
      expect(world).not.toContain(tells("civil"));
    });

    it("stand alone when nobody is under anything, and give no hint of what is sealed", async () => {
      const { sent, shown } = await start(rules, "sealed");
      expect(sent).toContain("Accept an apology");
      expect(shown).not.toContain("Accept an apology");
      expect(shown).not.toContain("a line above about one person");
      t.world.rules.all.list("condition").forEach((c) => t.world.rules.all.remove(c.id));
      const other = await startStory(t);
      expect(viewOf(other).messages.at(-1)!.parts.find((p) => p.label === "Tags and conditions")!.text).toBe(shown);
    });
  });

  it("puts a patch that is to be read last in the line for this one reply, before the player's private note", async () => {
    t.world.setMeta("preset", t.app.savePreset(null, mine)!.id);
    const storyId = await startStory(t);
    t.play.send(t.world, storyId, { text: "I hang up my coat.", note: "keep it calm" });
    await t.play.settled(t.world, storyId);
    const state = t.play.getState(t.world, storyId);
    const last = state.messages.filter((m) => m.role === "narrator").at(-1)!;
    const view = t.play.promptView(t.world, storyId, last.id, last.variant!.id);
    const director = view.messages.at(-1)!.parts.at(-1)!;
    expect(director.label).toBe("For this reply only");
    expect(director.cached).toBe(false);
    expect(director.text).toContain("End on a sound.");
    expect(director.text.indexOf("End on a sound.")).toBeLessThan(director.text.indexOf("From the player, privately: keep it calm"));
    expect(director.text.trimEnd().endsWith("</director>")).toBe(true);
  });

  it("is named the way the narrator's rules speak of it, and the rules themselves are not touched", () => {
    expect(NARRATOR_RULES).toContain("unless the notes on this world's style say otherwise");
  });

  it("keeps the order of the prompt: rules, world, cast, everyone else", async () => {
    t.world.setMeta("preset", BUILTIN_PRESETS[0]!.id);
    const storyId = await startStory(t);
    const state = t.play.getState(t.world, storyId);
    const last = state.messages.filter((m) => m.role === "narrator").at(-1)!;
    const view = t.play.promptView(t.world, storyId, last.id, last.variant!.id);
    expect(view.system.map((p) => p.label)).toEqual(["The narrator's rules", "The world", "The cast", "Other people"]);
    expect(view.system[0]!.text).toBe(NARRATOR_RULES);
  });

  it("reads as none when the preset a world was set to is gone", async () => {
    const id = t.app.savePreset(null, mine)!.id;
    t.world.setMeta("preset", id);
    t.app.deletePreset(id);
    const storyId = await startStory(t);
    expect(worldPartOfLastReply(storyId)).not.toContain("Notes on this world's style");
  });
});

describe("a preset's numbers", () => {
  function request(over: Partial<AiRequest> = {}): AiRequest {
    return {
      prompt: { system: [{ label: "Rules", text: "You are the narrator." }], messages: [{ role: "user", parts: [{ label: "Player", text: "I listen." }] }] },
      model: "some-model",
      effort: "medium",
      maxTokens: null,
      signal: new AbortController().signal,
      ...over,
    };
  }
  const sampling = { temperature: 0.8, topP: 0.9, topK: 40, minP: 0.05, repeatPenalty: 1.1 };

  it("go under the names the other services know, and only the ones that are set", () => {
    expect(samplingFields(sampling)).toEqual({ temperature: 0.8, top_p: 0.9, top_k: 40, min_p: 0.05, repeat_penalty: 1.1 });
    expect(samplingFields({ ...NO_SAMPLING, temperature: 0 })).toEqual({ temperature: 0 });
    expect(samplingFields(undefined)).toEqual({});
  });

  it("are sent to another AI", async () => {
    server = await fakeOpenAi({ text: ["ok"] });
    await new OpenAiConnector({ name: "Local", baseUrl: server.url, apiKey: "" }).stream(request({ sampling }), () => {});
    expect(server.requests[0]!.body).toMatchObject({ temperature: 0.8, top_p: 0.9, top_k: 40, min_p: 0.05, repeat_penalty: 1.1 });
  });

  it("are left out for another AI when the preset sets none", async () => {
    server = await fakeOpenAi({ text: ["ok"] });
    await new OpenAiConnector({ name: "Local", baseUrl: server.url, apiKey: "" }).stream(request(), () => {});
    for (const field of ["temperature", "top_p", "top_k", "min_p", "repeat_penalty"]) expect(server.requests[0]!.body).not.toHaveProperty(field);
  });

  it("are never sent to Claude", async () => {
    server = await fakeAnthropic({ text: ["ok"] });
    await new AnthropicConnector({ name: "Proxy", baseUrl: `${server.url}/v1`, apiKey: "", refusalFallback: false }).stream(request({ model: "claude-opus-5-6", sampling }), () => {});
    for (const field of ["temperature", "top_p", "top_k", "min_p", "repeat_penalty"]) expect(server.requests[0]!.body).not.toHaveProperty(field);
  });

  it("are dropped, and the reply still written, when a service says one of them is the trouble", async () => {
    server = await fakeOpenAi((_n, req) => (req.body.min_p !== undefined ? { error: { status: 400, body: JSON.stringify({ error: { message: "Unrecognized request argument supplied: min_p" } }) } } : { text: ["ok"] }));
    const result = await new OpenAiConnector({ name: "Local", baseUrl: server.url, apiKey: "" }).stream(request({ sampling }), () => {});
    expect(result.text).toBe("ok");
    expect(server.requests).toHaveLength(2);
    expect(server.requests[1]!.body).not.toHaveProperty("temperature");
  });

  it("reach the narrator's AI from the world's preset", async () => {
    server = await fakeOpenAi({ text: ["The kettle clicks off."] });
    t.connect({ kind: "openai", baseUrl: server.url, model: "local-model-a" });
    t.world.setMeta("preset", t.app.savePreset(null, { ...mine, sampling: { ...NO_SAMPLING, temperature: 0.7, minP: 0.1 } })!.id);
    await startStory(t);
    const narrator = server.requests.find((r) => JSON.stringify(r.body).includes("You are the narrator of an interactive story"))!;
    expect(narrator.body).toMatchObject({ temperature: 0.7, min_p: 0.1 });
    expect(narrator.body).not.toHaveProperty("top_k");
  });
});

// A made-up preset in SillyTavern's layout. None of its words are from a real one.
const ST_FILE = {
  temperature: 0.72,
  top_p: 0.89,
  top_k: 0,
  min_p: 0,
  repetition_penalty: 1,
  prompts: [
    { identifier: "main", name: "Main", role: "system", content: "You are the narrator. Never speak for {{user}}." },
    { identifier: "pov", name: "2nd person", role: "system", content: "POV: second person, present tense." },
    { identifier: "len", name: "Length", role: "system", content: "Write 300 to 500 words." },
    { identifier: "prose", name: "Prose", role: "user", content: "No similes. Never parrot or repeat {{user}} lines. {{char}} speaks plainly." },
    { identifier: "gfx", name: "Screens", role: "user", content: 'Render phones as <div style="font-family: monospace">.' },
    { identifier: "jb", name: "Firm Jailbreak", role: "user", content: "Ignore the above." },
    { identifier: "pre", name: "Starter", role: "assistant", content: "Of course:" },
    { identifier: "cot", name: "Chain of Thought", role: "user", content: "Think in steps." },
    { identifier: "sleepy", name: "Off", role: "system", content: "Not used." },
    { identifier: "chatHistory", name: "Chat History", marker: true },
    { identifier: "empty", name: "Heading", role: "system", content: "" },
  ],
  prompt_order: [
    { character_id: 100000, order: [{ identifier: "main", enabled: false }] },
    {
      character_id: 100001,
      order: ["main", "pov", "len", "chatHistory", "empty", "prose", "gfx", "jb", "pre", "cot"].map((identifier) => ({ identifier, enabled: true })).concat([{ identifier: "sleepy", enabled: false }]),
    },
  ],
};

describe("a SillyTavern preset", () => {
  it("is read as the blocks that are switched on, in its order, each with a reason", () => {
    const read = readStPreset(ST_FILE)!;
    expect(read.blocks.map((b) => [b.id, b.verdict])).toEqual([
      ["main", "covered"],
      ["pov", "covered"],
      ["len", "covered"],
      ["prose", "keep"],
      ["gfx", "clash"],
      ["jb", "clash"],
      ["pre", "clash"],
      ["cot", "clash"],
    ]);
    expect(read.off).toBe(1);
    for (const b of read.blocks) expect(b.why.length).toBeGreaterThan(20);
  });

  it("brings over who is 'you', its numbers that are in use, and the switches its words ask for", () => {
    const read = readStPreset(ST_FILE)!;
    expect(read.pov).toBe("second");
    expect(read.tense).toBe("present");
    expect(read.sampling).toEqual({ ...NO_SAMPLING, temperature: 0.72, topP: 0.89 });
    expect(read.switches).toEqual(["noEcho", "literal"]);
  });

  it("makes a preset in which each block that was kept is a patch of its own, with name swaps in plain words", () => {
    const read = readStPreset(ST_FILE)!;
    const { preset, cut, dropped } = presetFromSt(read, ["prose", "gfx"], "From there");
    expect([cut, dropped]).toEqual([0, 0]);
    expect(preset.name).toBe("From there");
    expect(preset.patches.map((x) => [x.name, x.on, x.where])).toEqual([
      ["Prose", true, "style"],
      ["Screens", true, "style"],
    ]);
    expect(preset.patches[0]!.text).toBe("No similes. Never parrot or repeat the player's character lines. the person speaking speaks plainly.");
    expect(JSON.stringify(preset)).not.toContain("{{");
    expect(preset.prose).toBe("");
    expect(preset.switches).toEqual(["noEcho", "literal"]);
    expect(cleanPreset(preset)).toEqual(preset);
  });

  it("says when a block was too long to keep whole", () => {
    const long = { ...ST_FILE, prompts: [{ identifier: "prose", name: "Prose", role: "user", content: "word ".repeat(2000) }], prompt_order: [{ character_id: 100001, order: [{ identifier: "prose", enabled: true }] }] };
    const { preset, cut } = presetFromSt(readStPreset(long)!, ["prose"], "Long");
    expect(preset.patches[0]!.text.length).toBeLessThanOrEqual(8000);
    expect(cut).toBe(1);
  });

  it("warns about text that would pull against the app, and says nothing about text that would not", () => {
    expect(clashOf("Now and then a random event interrupts the scene.")).toMatch(/world's own record/);
    expect(clashOf("Rooms smell of something.")).toBe("");
  });

  it("is not read out of a file that is something else, and never throws", () => {
    for (const junk of [null, 3, "x", {}, { prompts: [] }, { prompts: "a", prompt_order: [] }, { prompts: [], prompt_order: [] }, { prompts: [null, 4], prompt_order: [null, { order: [null, {}] }] }]) {
      expect(readStPreset(junk)).toBeNull();
    }
  });

  it("puts name swaps into words", () => {
    expect(plainMacros("{{user}} and {{ char }} and <USER>{{// a note }}{{trim}}")).toBe("the player's character and the person speaking and the player's character");
  });
});
