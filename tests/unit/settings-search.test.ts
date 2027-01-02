import { describe, expect, it } from "vitest";
import { lookedFor, searchSettings, type Setting } from "../../src/web/screens/settingsSearch.ts";
import { ALSO_CALLED, SETTINGS_SECTIONS } from "../../src/web/screens/settingsOrder.ts";

// The search in Settings: what a few typed words find, and in what order.

const parts = SETTINGS_SECTIONS.flatMap((s) => s.parts);
const whole = (part: string, about = ""): Setting => ({ part, name: parts.find(([id]) => id === part)![1], where: "", about, also: ALSO_CALLED[part] ?? "", whole: true });
const one = (part: string, name: string, about = ""): Setting => ({ part, name, where: part, about, also: "", whole: false });

const SETTINGS: Setting[] = [
  ...parts.map(([id]) => whole(id, id === "newcomers" ? "A narrator brings in a ferryman." : id === "worn" ? "Cut worn phrases. A stale line repeats." : "")),
  one("comfort", "Size of the letters", "Every word on every page."),
  one("length", "Length of a reply", "Short: 1 or 2 paragraphs"),
  one("worn", "Cut worn phrases from what the narrator rereads", "The stale line is cut from the copy."),
  one("voices", "How fast", "The sound is slowed or hurried on this screen."),
  one("voices", "Read stories aloud"),
];
const names = (typed: string): string[] => searchSettings(SETTINGS, typed).map((f) => f.setting.name);

describe("the search in Settings", () => {
  it("finds a setting by the start of a word, whatever the capitals", () => {
    expect(names("LENG").slice(0, 2)).toEqual(["Reply length", "Length of a reply"]);
    expect(names("letters siz")).toContain("Size of the letters");
  });

  it("finds a part by a word a player has for it that the page does not say", () => {
    expect(names("api key")).toEqual(["Connections"]);
    expect(names("temperature")).toEqual(["Model settings"]);
    expect(names("dark mode")).toEqual(["Theme"]);
    expect(names("tts")).toEqual(["Voice"]);
    expect(names("how do I change the font").sort()).toEqual(["Accessibility", "Theme"]);
  });

  it("puts a name before a description, and shows the words of the description it was found by", () => {
    expect(names("tracker")[0]).toBe("Scene tracker");
    const [found] = searchSettings(SETTINGS, "ferryman");
    expect(found!.setting.name).toBe("Keep characters the narrator invents");
    expect(found!.why).toContain("ferryman");
  });

  it("puts a part before the settings that have its name in theirs", () => {
    const more = [...SETTINGS, one("voices", "Add a voice service")];
    expect(searchSettings(more, "voice").map((f) => f.setting.name).slice(0, 2)).toEqual(["Voice", "Add a voice service"]);
  });

  it("wants every word, and lets a part answer for one of them", () => {
    expect(names("voices fast")).toEqual(["How fast"]);
    expect(names("voices ferryman")).toEqual([]);
  });

  it("leaves out a part found only by its description when a setting of it was found too", () => {
    expect(names("stale")).toEqual(["Cut worn phrases from what the narrator rereads"]);
  });

  it("finds nothing for nothing, and nothing for a word that is not there", () => {
    expect(names("   ")).toEqual([]);
    expect(names("?!")).toEqual([]);
    expect(names("zeppelin")).toEqual([]);
  });

  it("drops the small words unless there is nothing else", () => {
    expect(lookedFor("How do I change the font?")).toEqual(["font"]);
    expect(lookedFor("the")).toEqual(["the"]);
  });

  it("gives other words only to parts that are there", () => {
    const ids = parts.map(([id]) => id);
    for (const id of Object.keys(ALSO_CALLED)) expect(ids).toContain(id);
  });
});
