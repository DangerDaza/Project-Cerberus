import { describe, expect, it } from "vitest";
import { BUILTIN_PRESETS, cleanPreset, EMPTY_PRESET, presetFromFile, presetPeople, presetReminder, presetText, presetToFile, SWITCHES, withoutPanel, type PresetInput } from "../../src/shared/presets.ts";
import { allPanels, canNudge, isStandardOrder, movePanel, nudgePanel, panelsOf, presetLines, standardOrder, togglePanel } from "../../src/shared/presetpanels.ts";

const base: PresetInput = {
  ...EMPTY_PRESET,
  name: "Mine",
  pov: "third",
  speech: "much",
  switches: ["noEcho", "literal"],
  patches: [
    { id: "a", name: "Smells", text: "Every room smells of something.", on: true, where: "style" },
    { id: "b", name: "Late", text: "End on a sound.", on: true, where: "last" },
  ],
  prose: "Plain words.",
  tone: "Openly.",
};

const ids = (p: PresetInput, place: "style" | "people" | "last"): string[] => panelsOf(p)[place].map((x) => x.id);

describe("a preset as panels", () => {
  it("has a panel for every part, in the order the narrator has always read them", () => {
    const style = ids(base, "style");
    expect(style.slice(0, 2)).toEqual(["pov", "speech"]);
    const about = (people: boolean): string[] => SWITCHES.filter((s) => (s.place === "people") === people).map((s) => `sw:${s.id}`);
    expect(style.slice(2, -3)).toEqual(about(false));
    expect(style.slice(-3)).toEqual(["patch:a", "prose", "tone"]);
    // The switches about how people act and talk stand with the rules for the people here.
    expect(ids(base, "people")).toEqual(about(true));
    expect(about(true).length).toBeGreaterThan(0);
    expect(ids(base, "last")).toEqual(["patch:b"]);
    expect(isStandardOrder(base)).toBe(true);
  });

  it("a preset nobody has rearranged is sent word for word as before there were panels", () => {
    const noEcho = SWITCHES.find((s) => s.id === "noEcho")!.tells;
    const literal = SWITCHES.find((s) => s.id === "literal")!.tells;
    expect(presetText(base).split("\n")).toEqual([
      'Write in the third person, in the present tense. Call the player\'s character by name and by the pronouns their card gives, not "you".',
      "Let people talk. Where the moment allows it, between a third and a half of a reply is speech, in whole sentences.",
      noEcho,
      literal,
      "Every room smells of something.",
      "Plain words.",
      "Sex and violence: Openly.",
    ]);
    expect(presetReminder(base)).toBe("End on a sound.");
    for (const shipped of BUILTIN_PRESETS) expect(isStandardOrder(shipped)).toBe(true);
  });

  it("moves a panel among its neighbours, and the narrator reads them in the new order", () => {
    const moved = movePanel(base, "tone", "style", 0);
    expect(ids(moved, "style")[0]).toBe("tone");
    expect(presetText(moved).split("\n")[0]).toBe("Sex and violence: Openly.");
    expect(isStandardOrder(moved)).toBe(false);
    // Nothing was added, dropped or reworded.
    expect(presetText(moved).split("\n").sort()).toEqual(presetText(base).split("\n").sort());
  });

  it("moves any panel, a standard switch too, to be read last", () => {
    const moved = movePanel(base, "sw:noEcho", "last", 0);
    const noEcho = SWITCHES.find((s) => s.id === "noEcho")!.tells;
    expect(presetLines(moved, "last")).toEqual([noEcho, "End on a sound."]);
    expect(presetText(moved)).not.toContain(noEcho);
  });

  it("a patch that is moved to another place remembers the place by itself as well", () => {
    const moved = movePanel(base, "patch:a", "last", 5);
    expect(moved.patches.find((x) => x.id === "a")!.where).toBe("last");
    expect(ids(moved, "last")).toEqual(["patch:b", "patch:a"]);
  });

  it("steps up and down, and over the edge of a place into the next", () => {
    expect(canNudge(base, "pov", -1)).toBe(false);
    expect(nudgePanel(base, "pov", -1)).toBe(base);
    const down = nudgePanel(base, "pov", 1);
    expect(ids(down, "style").slice(0, 2)).toEqual(["speech", "pov"]);
    // The last panel of the first place steps into the top of the next.
    const over = nudgePanel(base, "tone", 1);
    expect(ids(over, "people")[0]).toBe("tone");
    expect(ids(over, "style")).not.toContain("tone");
    expect(presetPeople(togglePanel(over, "sw:civil", true))).toEqual(["Sex and violence: Openly.", SWITCHES.find((s) => s.id === "civil")!.tells]);
    // And back: from the top of a place into the bottom of the one before.
    const back = nudgePanel(over, "tone", -1);
    expect(ids(back, "style").at(-1)).toBe("tone");
    expect(canNudge(base, "patch:b", 1)).toBe(false);
    expect(canNudge(base, "patch:b", -1)).toBe(true);
  });

  it("switches any panel off and on again, keeping its words", () => {
    let p = togglePanel(base, "tone", false);
    expect(p.tone).toBe("Openly.");
    expect(presetText(p)).not.toContain("Sex and violence");
    p = togglePanel(p, "tone", true);
    expect(presetText(p)).toContain("Sex and violence: Openly.");
    p = togglePanel(base, "pov", false);
    expect(presetText(p)).not.toContain("third person");
    p = togglePanel(base, "sw:noEcho", false);
    expect(p.switches).toEqual(["literal"]);
    p = togglePanel(base, "sw:slow", true);
    expect(allPanels(p).find((x) => x.id === "sw:slow")!.on).toBe(true);
    p = togglePanel(base, "patch:a", false);
    expect(presetText(p)).not.toContain("smells");
    expect(togglePanel(base, "sw:nothing", true)).toBe(base);
  });

  it("goes back to the standard order without changing a word or a switch", () => {
    const messy = togglePanel(movePanel(movePanel(base, "tone", "style", 0), "sw:literal", "last", 0), "prose", false);
    const tidy = standardOrder(messy);
    expect(isStandardOrder(tidy)).toBe(true);
    expect(tidy.off).toEqual(["prose"]);
    expect(tidy.switches).toEqual(messy.switches);
  });

  it("a panel the layout does not name stands at the end of its standard place", () => {
    const p: PresetInput = { ...base, layout: { style: ["tone", "pov"], last: [] } };
    expect(ids(p, "people")).toContain("sw:voices");
    const style = ids(p, "style");
    expect(style.slice(0, 2)).toEqual(["tone", "pov"]);
    expect(style).toContain("speech");
    expect(ids(p, "last")).toEqual(["patch:b"]);
  });

  it("keeps the order through a save and through a file, and reads rubbish as nothing", () => {
    const moved = togglePanel(movePanel(base, "sw:noEcho", "last", 0), "speech", false);
    const saved = cleanPreset(JSON.parse(JSON.stringify(moved)));
    expect(presetText(saved)).toBe(presetText(moved));
    expect(presetReminder(saved)).toBe(presetReminder(moved));
    const filed = presetFromFile(JSON.parse(presetToFile(moved)))!;
    expect(presetText(filed)).toBe(presetText(moved));
    expect(filed.off).toEqual(["speech"]);
    const odd = cleanPreset({ name: "x", layout: { style: ["pov", "pov", 7, "<script>", "nobody"], nowhere: ["tone"] }, off: ["tone", "sw:noEcho", 3] });
    expect(odd.layout).toEqual({ style: ["pov", "nobody"] });
    expect(odd.off).toEqual(["tone"]);
    expect(ids(odd, "style")[0]).toBe("pov");
  });

  it("an older preset, saved before there were panels, reads the same", () => {
    const { layout: _l, off: _o, ...old } = base;
    const read = cleanPreset(old);
    expect(read.layout).toEqual({});
    expect(read.off).toEqual([]);
    expect(presetText(read)).toBe(presetText(base));
  });

  it("with the panel taken out, the narrator is told the same in the same places", () => {
    const moved = togglePanel(movePanel(movePanel(base, "tone", "style", 0), "sw:literal", "last", 1), "speech", false);
    const direct = withoutPanel(moved);
    expect(direct.panel).toBe("direct");
    expect(presetText(direct)).toBe(presetText(moved));
    expect(presetReminder(direct)).toBe(presetReminder(moved));
    const people = togglePanel(movePanel(base, "prose", "people", 0), "sw:voices", true);
    expect(presetPeople(withoutPanel(people))).toEqual(presetPeople(people));
    expect(presetPeople(people)[0]).toBe("Plain words.");
    expect(allPanels(direct).every((x) => x.kind === "patch")).toBe(true);
  });
});
