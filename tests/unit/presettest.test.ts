import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AppDb } from "../../src/server/db/appdb.ts";
import { Worlds } from "../../src/server/db/worlds.ts";
import { Play } from "../../src/server/play.ts";
import { BUILTIN_PRESETS } from "../../src/shared/presets.ts";
import { addPicks, blindPage, countByCode, middleRate, overlap, phrases, pickText, repeatsFor, rounds, tell, type Arm, type Line, type Picks, type PresetScript, type Telling } from "../../src/server/tools/presettest.ts";

const script = JSON.parse(readFileSync(join(__dirname, "..", "fixtures", "preset-story.json"), "utf8")) as PresetScript;
const arms: Arm[] = [
  { id: "none", label: "No preset", presetId: "" },
  { id: "shipped", label: "Shipped", presetId: BUILTIN_PRESETS[0]!.id },
];
const telling = (arm: string, run: number, replies: string[], opening = "It opens."): Telling => ({ arm, run, opening, turns: replies.map((reply, i) => ({ say: `I do thing ${i} now`, reply, failed: reply === "" })) });

describe("the preset test's story", () => {
  it("names only people and places it holds, and gives every scene lines to say", () => {
    const people = new Set(script.people.map((p) => p.name));
    const places = new Set(script.places.map((p) => p.name));
    expect(people.has(script.story.player)).toBe(true);
    for (const scene of script.scenes) {
      expect(places.has(scene.place)).toBe(true);
      for (const name of scene.cast) expect(people.has(name)).toBe(true);
      expect(scene.says.length).toBeGreaterThan(0);
    }
    // No style of its own: how it is written is what the test varies.
    expect(script.world.style).toBe("");
  });

  it("is told in a world set to the arm's preset, with every line said in order", async () => {
    process.env.CERBERUS_STANDIN_DELAY_MS = "0";
    const dir = mkdtempSync(join(tmpdir(), "cerberus-presettest-"));
    const app = new AppDb(join(dir, "app.db"));
    const worlds = new Worlds(join(dir, "worlds"));
    const play = new Play(app);
    const made = app.createConnection({ name: "Stand-in", kind: "standin", baseUrl: "", apiKey: "", defaultModel: "", refusalFallback: false });
    app.setNarrator({ ...app.getNarrator(), connectionId: made.id });
    for (const head of ["evil", "chaos"] as const) app.setHead(head, { ...app.getHead(head), enabled: false });
    try {
      for (const arm of arms) {
        const { telling: told, world } = await tell(play, worlds, script, arm, 1);
        expect(world.getWorldInput().presetId).toBe(arm.presetId);
        expect(told.turns.map((t) => t.say)).toEqual(script.scenes.flatMap((s) => s.says));
        expect(told.turns.every((t) => !t.failed && t.reply)).toBe(true);
        expect(told.opening).not.toBe("");
      }
    } finally {
      play.stopAll();
      worlds.closeAll();
      app.db.close();
    }
  });
});

describe("counting by code", () => {
  it("takes phrases inside a sentence only", () => {
    expect([...phrases("The rain fell hard. She ran.", 3)]).toEqual(["the rain fell", "rain fell hard"]);
    expect(phrases("One two. Three four.", 3).size).toBe(0);
  });

  it("measures what two sets share", () => {
    expect(overlap(new Set(["a", "b"]), new Set(["b", "c"]))).toBeCloseTo(1 / 3);
    expect(overlap(new Set(), new Set())).toBe(0);
  });

  it("calls word-for-word tellings fully alike and unlike ones not at all", () => {
    const same = countByCode([telling("a", 1, ["The lamp swung on its hook and went out"]), telling("a", 2, ["The lamp swung on its hook and went out"])]);
    expect(same.alike).toBe(1);
    expect(same.shared).toBe(1);
    const apart = countByCode([
      telling("a", 1, ["The lamp swung on its hook and went out"], "Snow came down all night"),
      telling("a", 2, ["Nobody spoke until the kettle had boiled twice"], "A dog barked far below them"),
    ]);
    expect(apart.alike).toBe(0);
    expect(apart.shared).toBe(0);
    expect(apart.worn).toEqual([]);
  });

  it("leaves phrases with a name out, since every telling must use them", () => {
    const c = countByCode([telling("a", 1, ["Tobias Renn shut it"], "x"), telling("a", 2, ["Tobias Renn shut it"], "y")], ["Tobias Renn"]);
    expect(c.shared).toBe(0);
    expect(c.alike).toBe(0);
  });

  it("counts the player's words coming back, long dashes, and replies that failed", () => {
    const c = countByCode([telling("a", 1, ["You say you do thing 0 now — and then", ""], "It opens")]);
    // "do thing 0" and "thing 0 now" came back; "i do thing" did not.
    expect(c.echo).toBeCloseTo(2 / 3);
    expect(c.failed).toBe(1);
    expect(c.replies).toBe(2);
    expect(c.dashes).toBeGreaterThan(0);
  });
});

describe("what repeats, by a sorting", () => {
  const lines: Line[] = [
    { arm: "a", run: 1, text: "x" },
    { arm: "a", run: 2, text: "x again" },
    { arm: "a", run: 3, text: "other" },
    { arm: "b", run: 1, text: "x too" },
    { arm: "b", run: 2, text: "y" },
  ];

  it("counts a group once for every telling of the same kind beyond the first", () => {
    const groups = [[0, 1, 3], [2], [4]];
    expect(repeatsFor(groups, lines, "a")).toEqual({ lines: 3, repeats: 1, rate: 1 / 3 });
    // The other kind's line in the same group is not this kind repeating itself.
    expect(repeatsFor(groups, lines, "b").repeats).toBe(0);
  });

  it("takes the middle of several sortings and passes over the unreadable", () => {
    const r = middleRate([[[0, 1, 2], [3], [4]], null, [[0], [1], [2], [3], [4]], [[0, 1], [2], [3], [4]]], lines, "a");
    expect(r).toEqual({ lines: 3, rate: 1 / 3 });
    expect(middleRate([null], lines, "a")).toBeNull();
  });
});

describe("the same moment from every kind", () => {
  const tellings = [1, 2].flatMap((run) => arms.map((a) => telling(a.id, run, [`${a.id} first ${run}`, `${a.id} second ${run}`, `${a.id} third ${run}`], `${a.id} opens ${run}`)));
  const first = (): number => 0;

  it("makes rounds that walk through the story and hold one piece from each kind", () => {
    const all = rounds(tellings, arms, first);
    expect(all).toHaveLength(4);
    expect(all[0]!.say).toBe("");
    expect(all[1]!.say).toBe("I do thing 0 now");
    expect(all[3]!.say).toBe("I do thing 2 now");
    for (const r of all) expect(new Set(r.cards.map((c) => c.arm))).toEqual(new Set(["none", "shipped"]));
  });

  it("leaves a round out when a kind has nothing for it", () => {
    const holed = tellings.map((t) => (t.arm === "none" && t.run === 1 ? { ...t, opening: "" } : t));
    expect(rounds(holed, arms, first)).toHaveLength(3);
  });

  it("shows the judges letters and never the kind", () => {
    const text = pickText({
      say: "I knock.",
      cards: [
        { arm: "shipped", text: "one" },
        { arm: "none", text: "two" },
      ],
    });
    expect(text).toContain("PIECE A\n\none");
    expect(text).not.toMatch(/shipped|none/);
  });

  it("turns the judges' letters back into kinds", () => {
    const round = {
      say: "",
      cards: [
        { arm: "shipped", text: "one" },
        { arm: "none", text: "two" },
      ],
    };
    const picks: Picks = { best: {}, stock: {}, read: 0, noStock: 0 };
    addPicks(picks, round, [
      { judge: "j1", object: { best: "A", stock: "B" } },
      { judge: "j2", object: { best: "piece b", stock: "none" } },
      { judge: "j3", object: null },
      { judge: "j4", object: { best: "Z" } },
    ]);
    expect(picks).toEqual({ best: { shipped: 1, none: 1 }, stock: { none: 1 }, read: 2, noStock: 1 });
  });
});

describe("the blind page", () => {
  const all = [
    {
      say: "I knock.",
      cards: [
        { arm: "shipped", text: "A <script>alert(1)</script> piece" },
        { arm: "none", text: "Another piece" },
      ],
    },
  ];
  const page = blindPage("A title", all, arms);

  it("carries the story as data and never as markup", () => {
    expect(page).not.toContain("<script>alert(1)</script>");
    expect(page).toContain("Another piece");
  });

  it("does not say in plain words which kind wrote which", () => {
    const data = page.slice(page.indexOf('id="data">'), page.indexOf("</script>", page.indexOf('id="data">')));
    expect(data).not.toMatch(/shipped|"none"|arm/);
  });

  it("fetches nothing from anywhere", () => {
    expect(page).not.toMatch(/https?:\/\//);
  });
});
