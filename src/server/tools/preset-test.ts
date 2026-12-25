// The preset test, with the AI you have set up in Settings.
//
//   npm run preset-test                       tells the same short story 3 times with no preset and 3 times
//                                             with the preset that ships, the player's lines the same every
//                                             time, then counts how alike the tellings of each kind are
//   ... -- --preset path/to/file.json         adds a preset of your own, saved from Settings, as a third kind
//   ... -- --st path/to/sillytavern.json      adds a SillyTavern preset as it is: every block that is switched
//                                             on, in its order, and nothing of Cerberus's own panel
//   ... -- --fresh                            compares fresh material in place of presets: a longer story told with
//                                             it off, with worn phrases cut from what the narrator rereads, with
//                                             each person's own ways dealt out, and with both (2 tellings of each)
//   ... -- --heads                            compares the two heads in place of presets: a new story with Knives and
//                                             chance cards laid in, told with the heads asleep and with them awake
//                                             (3 tellings of each), to see whether what happens differs more
//   ... -- --runs 5                           that many tellings of each, in place of 3
//   ... -- --stand-in                         a free dry run with no AI, in a throwaway folder
//   ... -- --yes                              without asking first
//   ... -- --detail                           also saves the phrases each kind wore out, and every judge's reason
//
// It prints counts only. Every telling is saved in the folder it plays in,
// with one page that shows the same moments from each kind, unmarked, to
// choose from. It gives no pass or fail: it is a comparison to read.

import "../quiet.ts";

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Digest, Item, Told } from "./playthrough.ts";
import type { WorldDb } from "../db/worlddb.ts";
import type { HeadsScript } from "./headtest.ts";
import type { Arm, Line, Picks, PresetScript, Telling } from "./presettest.ts";

const { BUILTIN_PRESETS, presetFromFile } = await import("../../shared/presets.ts");
const { presetFromSt, readStPreset } = await import("../../shared/stpreset.ts");
const { layMaterial, realDice, REPLAY_TUNING } = await import("./headtest.ts");
const { headsNow } = await import("../rules/heads.ts");
const { panelFor, panelLines } = await import("./judges.ts");
const { digest, digestByWords, groupByWords, groupItems } = await import("./playthrough.ts");
const { addPicks, blindPage, countByCode, middleRate, PICK_RULES, pickText, rounds, tell } = await import("./presettest.ts");
const { ScriptStopped } = await import("./scripted.ts");
const { confirm, openBench, projectRoot, row, show } = await import("./toolkit.ts");
const { setFresh } = await import("../fresh/freshening.ts");
const { wearOf } = await import("../fresh/worn.ts");

const argv = process.argv.slice(2);
const args = new Set(argv);
const standIn = args.has("--stand-in");
const detail = args.has("--detail");
const valueOf = (flag: string): string | undefined => (argv.indexOf(flag) >= 0 ? argv[argv.indexOf(flag) + 1] : undefined);
const freshMode = args.has("--fresh");
const headsMode = args.has("--heads");
const runs = valueOf("--runs") ? Math.max(2, Math.min(10, Math.floor(Number(valueOf("--runs"))) || 3)) : freshMode ? 2 : 3;
const title = headsMode ? "The heads comparison" : freshMode ? "The fresh material test" : "The preset test";
const stem = headsMode ? "heads-compare" : freshMode ? "fresh-test" : "preset-test";

const fail = (message: string): never => {
  console.error(`\n  ${message}\n`);
  process.exit(1);
};
const readJson = (flag: string): unknown => {
  const given = valueOf(flag);
  if (!given) return undefined;
  const file = resolve(given);
  if (!existsSync(file)) return fail(`There is no file at ${file}`);
  try {
    return JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    return fail(`The file at ${file} is not JSON.`);
  }
};

const script = JSON.parse(readFileSync(join(projectRoot, "tests", "fixtures", headsMode ? "heads-compare-story.json" : freshMode ? "fresh-story.json" : "preset-story.json"), "utf8")) as PresetScript & Partial<HeadsScript>;
// One reply to each of the player's lines, and the one that opens the story.
const each = script.scenes.reduce((n, s) => n + s.says.length, 0) + 1;

// What the files hold is read before anything is opened, so a wrong path costs nothing.
const ownFile = readJson("--preset");
const own = ownFile === undefined ? null : (presetFromFile(ownFile) ?? fail("The file given with --preset is not a preset saved from Cerberus."));
const stFile = readJson("--st");
const stRead = stFile === undefined ? null : (readStPreset(stFile) ?? fail("The file given with --st is not a SillyTavern preset."));

const bench = openBench(stem, { standIn, heads: headsMode });
const { app, play, worlds, dataDir } = bench;

const shipped = BUILTIN_PRESETS[0]!;
const arms: Arm[] = headsMode
  ? [
      { id: "asleep", label: "The heads asleep", presetId: shipped.id, heads: false },
      { id: "awake", label: "The heads awake", presetId: shipped.id, heads: true },
    ]
  : freshMode
  ? [
      { id: "off", label: "Fresh material off", presetId: shipped.id, fresh: { trim: false, stock: false } },
      { id: "trim", label: "Worn phrases cut from what is reread", presetId: shipped.id, fresh: { trim: true, stock: false } },
      { id: "stock", label: "Each person's own ways dealt out", presetId: shipped.id, fresh: { trim: false, stock: true } },
      { id: "both", label: "Both", presetId: shipped.id, fresh: { trim: true, stock: true } },
    ]
  : [
      { id: "none", label: "No preset", presetId: "" },
      { id: "shipped", label: `The preset that ships ("${shipped.name}")`, presetId: shipped.id },
    ];
const keep = (input: Parameters<typeof app.savePreset>[1]): string => app.savePreset(null, input)?.id ?? fail("The preset could not be kept in the test's folder.");
if (own && !freshMode && !headsMode) arms.push({ id: "own", label: "Your own preset", presetId: keep(own) });
let stNote = "";
if (stRead && !freshMode && !headsMode) {
  const made = presetFromSt(
    stRead,
    stRead.blocks.map((b) => b.id),
    "SillyTavern, as it is",
    "direct",
  );
  arms.push({ id: "st", label: "The SillyTavern preset, as it is", presetId: keep(made.preset) });
  stNote = `${stRead.blocks.length} blocks switched on${made.cut ? `, ${made.cut} cut short` : ""}${made.dropped ? `, ${made.dropped} left out for want of room` : ""}`;
}

if (!standIn) {
  if (!bench.narrator) {
    console.error("\n  No AI is set up for the narrator yet.\n  Start Cerberus, open Settings, add a connection and press Test. Then run this again.\n");
    bench.close(1);
  }
  // A reply is one request, with its notes and now and then a reading for what is hidden. The marking: a reading of every telling, sortings, and the picks.
  const telling = arms.length * runs * each * 3;
  const marking = arms.length * runs + 4 * (3 * 2 + 2 * runs);
  console.log(
    `\n  ${title}\n\n` +
      `  It tells the same story ${runs} times in each of ${arms.length} ways with "${bench.narrator!.name}" (${bench.narratorModel}):\n` +
      arms.map((a) => `    ${a.label}\n`).join("") +
      `  ${each} replies a telling, the player's lines the same every time: ${arms.length * runs * each} replies in all.\n` +
      `  With Cerberus's notes${freshMode ? ", the writing of each person's own ways" : ""} and the marking by the judges, that is about ${telling + marking + (freshMode ? runs * 2 * (script.people.length - 1) : 0)} requests to your AI.\n` +
      `  It works in its own folder:\n  ${dataDir}\n  Cerberus can stay open.\n`,
  );
  if (!(await confirm(args))) bench.close(0);
}

const stopped = (error: unknown): never => {
  if (error instanceof ScriptStopped) {
    console.error(`\n  Stopped: the narrator failed three times in a row.\n  ${error.message}\n  ${error.detail}\n  Open Settings in Cerberus and press Test on the connection, then run this again.\n`);
    bench.close(1);
  }
  throw error;
};

const tellings: Telling[] = [];
/** For the heads comparison: in each telling, how often a head chose something to bring in, and how often the story then showed it. */
const headEvents = new Map<Telling, { chose: number; shown: number }>();
let turn = 0;
const total = arms.length * runs * each;
const onTurn = (): void => {
  turn += 1;
  if (!standIn && turn % 5 === 0) console.log(`  reply [${String(turn).padStart(3)}/${total}]`);
};
const saved = join(dataDir, `${stem}-${bench.stamp}.tellings.json`);
// One telling of each in turn, so that a run cut short still has the same number of each.
for (let run = 1; run <= runs; run++) {
  for (const arm of arms) {
    setFresh(app, arm.fresh ?? { trim: false, stock: false });
    // The heads are tuned as for the blind replay, so that in a story this short something comes in near the start.
    if (headsMode) app.setTuning(arm.heads ? REPLAY_TUNING : { ...REPLAY_TUNING, on: false });
    // The same Knives, chance cards and notes are laid into both, so the only difference is whether a head may use them.
    const lay = headsMode ? (world: WorldDb, storyId: number, person: (name: string) => number): void => layMaterial(world, storyId, script as unknown as HeadsScript, person) : undefined;
    const made = await tell(play, worlds, script, arm, run, onTurn, lay).catch(stopped);
    tellings.push(made.telling);
    if (headsMode) {
      const acted = headsNow(made.world, made.storyId, app.getTuning(), { evil: true, chaos: true }, false).events;
      headEvents.set(made.telling, { chose: acted.filter((e) => e.ideas.some((i) => i.fate === "chosen")).length, shown: acted.filter((e) => e.state === "shown").length });
    }
    // Kept as it goes, so that a run cut short still leaves what was told.
    if (!standIn) writeFileSync(saved, JSON.stringify({ arms: arms.map((a) => ({ id: a.id, label: a.label })), tellings }, null, 1));
  }
}

// ---- by code ----
const names = script.people.map((p) => p.name);
const byCode = new Map(arms.map((a) => [a.id, countByCode(tellings.filter((t) => t.arm === a.id), names)]));

// How worn each telling is in itself: phrases its narration has in three or more of its replies.
const theirs = script.people.flatMap((p) => [p.voice, p.sampleLines]);
const wear = new Map(
  arms.map((a) => {
    const each = tellings.filter((t) => t.arm === a.id).map((t) => wearOf([t.opening, ...t.turns.map((x) => x.reply)], { names, theirs }));
    const mean = (pick: (w: { phrases: number; perThousand: number }) => number): number => (each.length ? each.reduce((n, w) => n + pick(w), 0) / each.length : 0);
    return [a.id, { phrases: mean((w) => w.phrases), perThousand: mean((w) => w.perThousand) }];
  }),
);

// ---- by the judges ----
const panel = standIn ? null : await panelFor(app);
const asTold = (t: Telling): Told => ({ version: "cerberus", run: t.run, opening: t.opening, turns: t.turns, causes: null });
const digests = new Map<Telling, Digest>();
if (panel) console.log("\n  Reading every telling...");
for (const t of tellings) {
  let d: Digest | null = panel ? null : digestByWords(asTold(t));
  for (const judge of panel?.each ?? []) {
    d = await digest(judge.ask, asTold(t));
    if (d) break;
  }
  if (d) digests.set(t, d);
}
const linesOf = (pick: (d: Digest) => string[]): Line[] => tellings.flatMap((t) => (digests.get(t) ? pick(digests.get(t)!).map((text) => ({ arm: t.arm, run: t.run, text })) : []));
const eventLines = linesOf((d) => d.events);
const motiveLines = linesOf((d) => d.motives);
// The sorter reads nothing but each line's words: which kind wrote it is never shown.
const asItems = (list: Line[]): Item[] => list.map((x) => ({ version: "cerberus", run: x.run, text: x.text }));
const sortings = async (list: Line[], what: "events" | "motives"): Promise<(number[][] | null)[]> => {
  if (!panel) return [groupByWords(asItems(list))];
  const out: (number[][] | null)[] = [];
  for (let i = 0; i < 2; i++) for (const judge of panel.each) out.push(await groupItems(judge.ask, asItems(list), what, realDice));
  return out;
};
if (panel) console.log("  Sorting what happened in them...");
const eventSorts = await sortings(eventLines, "events");
const motiveSorts = motiveLines.length > 0 ? await sortings(motiveLines, "motives") : [];
// How each telling ends, one line a telling: sorted like events, to see how often two tellings of a kind end the same way.
const endingLines = headsMode ? linesOf((d) => (d.ending.trim() ? [d.ending] : [])) : [];
const endingSorts = endingLines.length > 0 ? await sortings(endingLines, "events") : [];

const all = rounds(tellings, arms, realDice);
const picks: Picks = { best: {}, stock: {}, read: 0, noStock: 0 };
const reasons: string[] = [];
if (panel) {
  console.log("  Putting the same moments side by side...");
  for (const [i, round] of all.entries()) {
    const answers = await panel.ask(PICK_RULES, pickText(round));
    addPicks(picks, round, answers);
    for (const a of answers) if (typeof a.object?.because === "string") reasons.push(`round ${i + 1}, ${a.judge}: ${a.object.because.replace(/\s+/g, " ").trim()}`);
  }
}

// ---- the report ----
const percent = (rate: number): string => `${(rate * 100).toFixed(1)}%`;
const per = (label: string, value: (a: Arm) => string): string[] => [label, ...arms.map((a) => row(`  ${a.label}:`, value(a)))];
const rate = (sorts: (number[][] | null)[], list: Line[], a: Arm): string => {
  const r = middleRate(sorts, list, a.id);
  return r === null ? "could not be read" : `${Math.round(r.rate * 100)}% of ${r.lines} lines`;
};
const lines = [
  title,
  "",
  ...(standIn ? ["Dry run with the scripted stand-in. No AI answered, so the counts below only show that every part runs.", ""] : []),
  ...(stNote ? [row("The SillyTavern preset, as brought over:", stNote), ""] : []),
  ...per("Tellings played, replies written, replies that could not be written:", (a) => `${byCode.get(a.id)!.tellings}, ${byCode.get(a.id)!.replies}, ${byCode.get(a.id)!.failed}`),
  "",
  "COUNTED BY CODE",
  ...per("Words in a reply, on average:", (a) => String(Math.round(byCode.get(a.id)!.words))),
  ...per("How alike two tellings are (three-word phrases the reply to the same line shares):", (a) => percent(byCode.get(a.id)!.alike)),
  ...per("Four-word phrases that turned up in more than one telling:", (a) => percent(byCode.get(a.id)!.shared)),
  ...per("Of the player's own words, how much came straight back:", (a) => percent(byCode.get(a.id)!.echo)),
  ...per("Long dashes for every thousand words:", (a) => byCode.get(a.id)!.dashes.toFixed(1)),
  ...per("Phrases worn out inside one telling (in three or more of its replies), on average, and for every thousand words of narration:", (a) => `${wear.get(a.id)!.phrases.toFixed(1)}, ${wear.get(a.id)!.perThousand.toFixed(1)}`),
  "",
  "BY THE JUDGES",
  ...per("What happened that came again in another telling of the same kind:", (a) => rate(eventSorts, eventLines, a)),
  ...(standIn ? ["The reasons people acted on: not read, the stand-in cannot say why anyone did anything"] : per("The reasons people acted on that came again:", (a) => rate(motiveSorts, motiveLines, a))),
  ...(headsMode && endingLines.length > 0 ? per("How things stood at the end that came again:", (a) => rate(endingSorts, endingLines, a)) : []),
  ...(headsMode
    ? [
        "",
        "WHAT THE HEADS DID",
        ...per("Times a head chose something to bring in, and times the story then showed it, over all tellings:", (a) => {
          const mine = tellings.filter((t) => t.arm === a.id).map((t) => headEvents.get(t) ?? { chose: 0, shown: 0 });
          return `${mine.reduce((n, e) => n + e.chose, 0)}, ${mine.reduce((n, e) => n + e.shown, 0)}`;
        }),
      ]
    : []),
  ...(panel
    ? [
        "",
        row(`The same moment from each, unmarked, in ${all.length} rounds. Votes that could be read:`, String(picks.read)),
        ...per("  Votes for the one most worth reading on:", (a) => String(picks.best[a.id] ?? 0)),
        ...per("  Votes for the one most like stock AI prose:", (a) => String(picks.stock[a.id] ?? 0)),
        row("  Votes that called none of them stock:", String(picks.noStock)),
        "",
        ...panelLines(panel),
      ]
    : []),
  ...(standIn ? [] : ["", `Cost, where the AI reports one: ${bench.cost()}. Time: ${bench.minutes()} min.`, "", "This test gives no pass or fail. With so few tellings, a small difference between two kinds means nothing: look for the large ones."]),
];
show(lines);

const page = join(dataDir, `${stem}-${bench.stamp}.html`);
writeFileSync(page, blindPage(`${script.story.title} (${script.world.name})`, all, arms));
if (!standIn || detail) {
  const full: string[] = [];
  if (detail) {
    for (const a of arms) full.push("", `${a.label}: four-word phrases in the most tellings`, ...byCode.get(a.id)!.worn.map((w) => `  ${w.tellings} tellings: ${w.phrase}`));
    if (reasons.length > 0) full.push("", "What set the best apart, by judge", ...reasons.map((r) => `  ${r}`));
  }
  const out = join(dataDir, `${stem}-${bench.stamp}.txt`);
  writeFileSync(out, `${[...lines, ...full].join("\n")}\n`);
  console.log(`  This report${detail ? ", with the worn phrases and the judges' reasons," : ""} is saved in ${out}\n`);
}
show([
  "The blind page",
  "",
  row("Rounds, the same moment from each kind in each:", String(all.length)),
  "",
  "It is saved on one page:",
  page,
  ...(standIn ? [] : ["Open it in a browser and choose in each round. The page says which was which once every round has an answer.", "", "Every telling in full is in:", saved]),
]);

// A dry run is right when every telling was played with no reply missing (a telling keeps its opening apart from its turns), each was read, and the page has its rounds.
const plumbing = tellings.length === arms.length * runs && tellings.every((t) => t.turns.length === each - 1 && t.turns.every((x) => !x.failed)) && digests.size === tellings.length && all.length === runs * 2;
bench.close(standIn ? (plumbing ? 0 : 1) : tellings.length === arms.length * runs ? 0 : 1);
