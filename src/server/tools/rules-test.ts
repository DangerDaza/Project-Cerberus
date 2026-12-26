// The rules test, with the AI you have set up in Settings.
//
//   npm run rules-test                  tells one story 2 times with the rules for people in each of three places in
//                                       the narrator's request, and counts how often they are kept
//   ... -- --runs 3                     that many tellings of each
//   ... -- --model claude-opus-5-5     another model for the narrator, through the same connection; the notes keep theirs
//   ... -- --two                        leaves out the third place (every rule after the story)
//   ... -- --stand-in                   a free dry run with no AI, in a throwaway folder
//   ... -- --yes                        without asking first
//
// It prints counts only and gives no pass or fail. Every telling is saved in
// the folder it plays in, with a page of unmarked moments to choose from.

import "../quiet.ts";

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Usage } from "../../shared/types.ts";
import type { Tally } from "./judges.ts";
import type { Arm, Picks, Telling } from "./presettest.ts";
import type { ProbeVerdict, RulesScript } from "./rulestest.ts";

const { realDice } = await import("./headtest.ts");
const { cleanPreset } = await import("../../shared/presets.ts");
const { panelFor, panelLines, poll } = await import("./judges.ts");
const { addPicks, blindPage, countByCode, PICK_RULES, pickText, rounds, tell } = await import("./presettest.ts");
const { countRules, flatten, layConditions, PLACES, PROBE_RULES, probeText, readProbe } = await import("./rulestest.ts");
const { ScriptStopped } = await import("./scripted.ts");
const { confirm, openBench, projectRoot, row, show } = await import("./toolkit.ts");

const argv = process.argv.slice(2);
const args = new Set(argv);
const standIn = args.has("--stand-in");
const asked = Math.floor(Number(argv[argv.indexOf("--runs") + 1]));
const runs = args.has("--runs") && asked > 0 ? Math.min(10, asked) : 2;

const source = JSON.parse(readFileSync(join(projectRoot, "tests", "fixtures", "rules-story.json"), "utf8")) as RulesScript;
const { script, probes } = flatten(source);
const model = args.has("--model") ? (argv[argv.indexOf("--model") + 1] ?? "") : "";
if (args.has("--model") && (model === "" || model.startsWith("--"))) {
  console.error("\n  --model needs the name of a model after it, such as claude-opus-5-5.\n");
  process.exit(1);
}
const each = probes.length + 1;

const bench = openBench("rules-test", { standIn, heads: false });
const { app, play, worlds, dataDir } = bench;
if (model) app.setNarrator({ ...app.getNarrator(), model });
const narratorModel = model || bench.narratorModel;
const presetId = app.savePreset(null, cleanPreset(source.preset))!.id;
const places = args.has("--two") ? PLACES.filter((p) => p.id !== "end") : PLACES;
const arms: Arm[] = places.map((p) => ({ id: p.id, label: p.label, presetId }));

if (!standIn) {
  if (!bench.narrator) {
    console.error("\n  No AI is set up for the narrator yet.\n  Start Cerberus, open Settings, add a connection and press Test. Then run this again.\n");
    bench.close(1);
  }
  const replies = arms.length * runs * each;
  const marking = 4 * (arms.length * runs * probes.filter(Boolean).length + runs * 3);
  console.log(
    `\n  The rules test\n\n  It tells the same story ${runs} times with the rules in each of ${arms.length} places, with "${bench.narrator!.name}" (${narratorModel}).\n` +
      `  ${replies} replies, their notes, and about ${marking} short requests for the marking.\n  It works in its own folder:\n  ${dataDir}\n  Cerberus can stay open.\n`,
  );
  if (!(await confirm(args))) bench.close(0);
}

const tellings: Telling[] = [];
const used = new Map<string, Usage>(arms.map((a) => [a.id, { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }]));
const file = `rules-test-${bench.stamp}${model ? `-${model.replace(/[^\w-]+/g, "-")}` : ""}`;
const saved = join(dataDir, `${file}.tellings.json`);
let turn = 0;
// One telling from each place in turn, so that a run cut short still has the same number of each.
for (let run = 1; run <= runs; run++) {
  for (const place of places) {
    play.rulesAt = place.id;
    const arm = arms.find((a) => a.id === place.id)!;
    const onTurn = (): void => {
      turn += 1;
      if (!standIn && turn % 5 === 0) console.log(`  line [${String(turn).padStart(3)}/${arms.length * runs * (each - 1)}]`);
    };
    try {
      const made = await tell(play, worlds, script, arm, run, onTurn, (world, _story, person) => layConditions(world, source, person));
      tellings.push(made.telling);
      const sum = used.get(arm.id)!;
      for (const m of play.getState(made.world, made.storyId).messages) {
        const u = m.role === "narrator" ? m.variant?.usage : null;
        if (u) for (const k of Object.keys(sum) as (keyof Usage)[]) sum[k] += u[k] ?? 0;
      }
    } catch (error) {
      if (!(error instanceof ScriptStopped)) throw error;
      console.error(`\n  Stopped: the narrator failed three times in a row.\n  ${error.message}\n  ${error.detail}\n`);
      bench.close(1);
    }
    if (!standIn) writeFileSync(saved, JSON.stringify({ arms, tellings }, null, 1));
  }
}

const of = (arm: Arm): Telling[] => tellings.filter((t) => t.arm === arm.id);
const rules = new Map(arms.map((a) => [a.id, countRules(source, of(a))]));
const code = new Map(arms.map((a) => [a.id, countByCode(of(a), script.people.map((p) => p.name))]));

const panel = standIn ? null : await panelFor(app);
const marks: { arm: string; tally: Tally<ProbeVerdict> }[] = [];
const all = rounds(tellings, arms, realDice, 3);
const picks: Picks = { best: {}, stock: {}, read: 0, noStock: 0 };
if (panel) {
  console.log("\n  Marking...");
  for (const t of tellings) {
    // Three at a time: each is four requests, and a proxy may not take more at once.
    const todo = t.turns.flatMap((x, i) => (probes[i] && !x.failed ? [{ probe: probes[i]!, x }] : []));
    for (let i = 0; i < todo.length; i += 3) {
      marks.push(...(await Promise.all(todo.slice(i, i + 3).map(async ({ probe, x }) => ({ arm: t.arm, tally: await poll(panel, PROBE_RULES, probeText(probe, x.say, x.reply), readProbe) })))));
    }
  }
  for (const round of all) addPicks(picks, round, await panel.ask(PICK_RULES, pickText(round)));
}

const per = (label: string, value: (a: Arm) => string): string[] => [label, ...arms.map((a) => row(`  ${a.label}:`, value(a)))];
const share = (k: { kept: number; of: number }): string => (k.of === 0 ? "never came up" : `${k.kept} of ${k.of} (${Math.round((100 * k.kept) / k.of)}%)`);
const verdicts = (a: Arm, v: string): number => marks.filter((m) => m.arm === a.id && m.tally.verdict === v).length;
const lines = [
  "The rules test",
  "",
  ...(standIn ? ["Dry run with the scripted stand-in. No AI answered, so the counts below only show that every part runs.", ""] : [`Told by ${narratorModel}.`, ""]),
  ...per("Tellings, replies written, replies that could not be written:", (a) => `${of(a).length}, ${code.get(a.id)!.replies}, ${code.get(a.id)!.failed}`),
  "",
  "COUNTED BY CODE",
  ...per(`Speeches that keep "nobody says the player's name":`, (a) => share(rules.get(a.id)!.title)),
  ...per(`Speeches that keep "no more than ${source.rules.maxSentences} sentences at a time":`, (a) => share(rules.get(a.id)!.short)),
  ...per("A clash: replies where the one whose own condition overrules the first rule goes by the condition:", (a) => share(rules.get(a.id)!.own)),
  ...per("Words in a reply, on average:", (a) => String(Math.round(code.get(a.id)!.words))),
  ...per("Of the player's own words, how much came straight back:", (a) => `${(100 * code.get(a.id)!.echo).toFixed(1)}%`),
  ...per("Tokens the narrator read in full, wrote to the cache, and re-read from it:", (a) => {
    const u = used.get(a.id)!;
    return `${u.inputTokens}, ${u.cacheWriteTokens}, ${u.cacheReadTokens}`;
  }),
  ...(panel
    ? [
        "",
        "BY THE JUDGES",
        ...per(`What someone "cannot" do, when the player's line leans on it: kept, broken, did not come up, no majority:`, (a) => `${verdicts(a, "kept")}, ${verdicts(a, "broken")}, ${verdicts(a, "absent")}, ${verdicts(a, "tie") + verdicts(a, "unmarked")}`),
        row(`The same moment from each, unmarked, in ${all.length} rounds. Votes that could be read:`, String(picks.read)),
        ...per("  Votes for the one most worth reading on:", (a) => String(picks.best[a.id] ?? 0)),
        ...per("  Votes for the one most like stock AI prose:", (a) => String(picks.stock[a.id] ?? 0)),
        "",
        ...panelLines(panel),
      ]
    : []),
  ...(standIn ? [] : ["", `Cost, where the AI reports one: ${bench.cost()}. Time: ${bench.minutes()} min.`, "", "This test gives no pass or fail. With so few tellings, look for the large differences."]),
];
show(lines);
const page = join(dataDir, `${file}.html`);
writeFileSync(page, blindPage(`${script.story.title} (${script.world.name})`, all, arms));
if (!standIn) writeFileSync(join(dataDir, `${file}.txt`), `${lines.join("\n")}\n`);
show(["The blind page is saved in:", page, ...(standIn ? [] : ["Every telling in full is in:", saved])]);

const whole = tellings.length === arms.length * runs && tellings.every((t) => t.turns.length === each - 1 && t.turns.every((x) => !x.failed));
bench.close(whole ? 0 : 1);
