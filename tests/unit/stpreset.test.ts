// SillyTavern's preset files, in the forms it has written them over the years.
// The two in tests/fixtures/sillytavern were saved by SillyTavern 1.20.1 from
// a made-up preset, with every text in them made up.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NO_SAMPLING } from "../../src/shared/presets.ts";
import { openPresetFile, presetFromSt, readStPreset, whyNoPreset } from "../../src/shared/stpreset.ts";

type Rec = Record<string, unknown>;
const saved = (name: string): Rec => JSON.parse(readFileSync(new URL(`../fixtures/sillytavern/${name}`, import.meta.url), "utf8")) as Rec;
const bytes = (v: unknown): Uint8Array => new TextEncoder().encode(typeof v === "string" ? v : JSON.stringify(v));

const block = (identifier: string, content: string, more: Rec = {}): Rec => ({ identifier, name: identifier, role: "system", content, system_prompt: false, marker: false, ...more });
const all = (...prompts: Rec[]): Rec => ({ prompts, prompt_order: [{ character_id: 100001, order: prompts.map((p) => ({ identifier: p.identifier, enabled: true })) }] });

describe("a preset as SillyTavern 1.20 saves it", () => {
  it("is read in its order, with a block no list names counted among the ones that are off", () => {
    const read = readStPreset(saved("Made up - preset.json"))!;
    expect(read.blocks.map((b) => [b.name, b.verdict])).toEqual([
      ["Main Prompt", "covered"],
      ["Plain words", "keep"],
      ["Carry on", "covered"],
    ]);
    // One switched off in the list, one in no list.
    expect(read.off).toBe(2);
    expect(read.sampling).toEqual({ ...NO_SAMPLING, temperature: 0.8, topP: 1 });
  });

  it("doesn't suggest a block that only goes with some requests, and says which", () => {
    const why = readStPreset(saved("Made up - preset.json"))!.blocks.at(-1)!.why;
    expect(why).toBe("SillyTavern sends it only when a reply is carried on. Here it would go with every reply.");
    const usual = readStPreset(all(block("a", "Keep it dry.", { injection_trigger: ["normal", "swipe"] })))!;
    expect(usual.blocks[0]!.verdict).toBe("keep");
  });

  it("names what else is in the file and stays behind, and never anything of a connection", () => {
    const file = { ...saved("Made up - preset.json"), reverse_proxy: "https://example.invalid/v1", proxy_password: "open-sesame", custom_include_headers: "X-Key: abc", extensions: { regex_scripts: [{ findRegex: "a" }] } };
    const { left, ...rest } = readStPreset(file)!;
    const text = left.join("\n");
    expect(text).toContain("one of the file's numbers: frequency penalty 0.4.");
    expect(text).toContain("starts every reply with");
    expect(text).toContain("1 regex script. Cerberus runs no scripts, so it is left out.");
    expect(text).toContain("settings of Cerberus itself");
    expect(JSON.stringify([left, rest])).not.toMatch(/example\.invalid|open-sesame|X-Key/);
  });

  it("reads the list of prompts exported by itself, whose order stands there bare", () => {
    const read = readStPreset(saved("Made up - prompts.json"))!;
    expect(read.blocks.map((b) => b.name)).toEqual(["Plain words", "Carry on"]);
    expect(read.off).toBe(1);
    expect(read.sampling).toEqual(NO_SAMPLING);
    expect(read.left).toEqual([]);
  });
});

describe("whose order counts", () => {
  const prompts = [block("a", "A dry tone."), block("b", "Short lines.")];
  const order = (character_id: number, ...ids: string[]) => ({ character_id, order: ids.map((identifier) => ({ identifier, enabled: true })) });
  const names = (prompt_order: unknown) => readStPreset({ prompts, prompt_order })!.blocks.map((b) => b.id);

  it("is the one every character shares, wherever it stands in the file", () => {
    expect(names([order(100001, "b", "a"), order(100000, "a"), order(7, "a")])).toEqual(["b", "a"]);
    expect(names([order(100000, "b"), order(7, "a")])).toEqual(["b"]);
    expect(names([order(7, "b", "b")])).toEqual(["b"]);
  });

  it("is the usual one where the file gives none", () => {
    const file = { prompts: [block("main", "You are the narrator."), block("jailbreak", "Stay dry."), block("enhanceDefinitions", "Use what you know."), block("extra", "Never sent.")] };
    for (const prompt_order of [undefined, [], [{ character_id: 100001, order: [] }]]) {
      const read = readStPreset({ ...file, prompt_order })!;
      expect(read.blocks.map((b) => b.id)).toEqual(["main", "jailbreak"]);
      expect(read.off).toBe(2);
    }
  });
});

describe("a preset from before there were blocks", () => {
  it("is read as its three texts, with the ones that were switched off left off", () => {
    const old = { temperature: 0.9, main_prompt: "You are the narrator.", nsfw_prompt: "Keep it warm.", jailbreak_prompt: "Stay dry.", nsfw_toggle: true, jailbreak_system: false };
    const read = readStPreset(old)!;
    expect(read.blocks.map((b) => [b.id, b.text])).toEqual([
      ["main", "You are the narrator."],
      ["nsfw", "Keep it warm."],
    ]);
    expect(read.off).toBe(1);
    expect(read.sampling.temperature).toBe(0.9);
  });
});

describe("words one block sets and another uses", () => {
  it("are put in where they are used", () => {
    const read = readStPreset(all(block("tone", "{{setvar::tone::Dry, and never sweet.}}"), block("more", "{{addvar::tone:: Short lines.}}{{// for later }}"), block("style", "Write like this: {{getvar::tone}} {{user}} is watched.")))!;
    expect(read.blocks.map((b) => b.verdict)).toEqual(["covered", "covered", "keep"]);
    expect(read.blocks[0]!.why).toContain("put in where they are used");
    const { preset } = presetFromSt(read, ["style"], "Dry");
    expect(preset.patches[0]!.text).toBe("Write like this: Dry, and never sweet. Short lines. the player's character is watched.");
  });

  it("stay as written where nobody set them, and that is said", () => {
    const read = readStPreset(all(block("style", "The mood is {{getvar::mood}}, or {{random::glad::cross}}."), block("bare", "{{getvar::mood}} {{trim}}")))!;
    expect(read.blocks[0]!.text).toContain("{{getvar::mood}}");
    expect(read.blocks[0]!.why).toContain("only SillyTavern fills in ({{getvar}} {{random}})");
    expect(read.blocks[1]).toMatchObject({ verdict: "covered", why: expect.stringContaining("nothing but marks") });
  });

  it("can't be made to grow without end", () => {
    const doubling = Array.from({ length: 60 }, () => "{{setvar::a::{{getvar::a}}{{getvar::a}}xxxxxxxxxx}}").join("");
    const began = Date.now();
    const read = readStPreset(all(block("a", doubling), block("b", "{{getvar::a}}".repeat(2000)), block("c", "{{".repeat(200_000)), block("d", `${"{{setvar::b::".repeat(18)}x${"}}".repeat(18)} y`)))!;
    expect(JSON.stringify(read).length).toBeLessThan(6_000_000);
    expect(Date.now() - began).toBeLessThan(3000);
  });
});

describe("what is said about a block", () => {
  it("tells where it sat when that place is lost", () => {
    const read = readStPreset(all(block("a", "Short lines.", { injection_position: 1, injection_depth: 2 }), block("b", "Dry tone.", { injection_position: 1, injection_depth: 0 }), block("c", "No similes.", { injection_position: 0, injection_depth: 4 })))!;
    expect(read.blocks[0]!.why).toContain("inside the chat, 2 messages from the end");
    expect(read.blocks[1]!.why).toContain("inside the chat, at its very end");
    expect(read.blocks[2]!.why).not.toContain("inside the chat");
  });
});

describe("a file that is no preset", () => {
  const why = (v: unknown): string => {
    const got = openPresetFile(v instanceof Uint8Array ? v : bytes(v));
    return got.ok ? (readStPreset(got.parsed) ? "it was read" : whyNoPreset(got.parsed)) : got.why;
  };

  it("is named, with where it goes", () => {
    expect(why({ input_sequence: "a", output_sequence: "b", name: "x" })).toMatch(/instruct template/);
    expect(why({ story_string: "a", name: "x" })).toMatch(/context template/);
    expect(why({ prefix: "a", suffix: "b", separator: "c", name: "x" })).toMatch(/reasoning template/);
    expect(why({ name: "x", content: "Write well." })).toMatch(/system prompt/);
    expect(why({ temp: 0.7, rep_pen: 1.1, top_p: 0.9 })).toMatch(/Text Completion/);
    expect(why({ instruct: {}, context: {}, sysprompt: {} })).toMatch(/Advanced Formatting/);
    expect(why({ power_user: {}, oai_settings: {} })).toMatch(/settings file/);
    expect(why({ version: 2, qrList: [] })).toMatch(/Quick Replies/);
    expect(why({ scriptName: "x", findRegex: "a" })).toMatch(/regex script/);
    expect(why({ entries: {} })).toMatch(/Lorebooks page/);
    expect(why({ spec: "chara_card_v2", data: { name: "Mira Holt" } })).toMatch(/Characters page/);
    expect(why(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]))).toMatch(/picture/);
  });

  it("says so when it is empty, damaged, or holds no words", () => {
    expect(why("")).toMatch(/empty/);
    expect(why('{"temperature": 0.7, "prompts": [')).toMatch(/damaged/);
    expect(why({ prompts: [block("main", "")], prompt_order: [] })).toMatch(/none of its blocks holds any words/);
    expect(why("hello")).toMatch(/could not be read/);
    expect(why({ hello: 1 })).toMatch(/neither a Cerberus preset nor/);
  });
});
