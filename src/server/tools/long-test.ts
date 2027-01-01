// The long story test, with the AI you have set up in Settings.
//
//   npm run long-test                   puts every line once, with about 400 messages of story behind it. A tag that
//                                       is not kept is then tried twice more there, and twice with a short story
//   ... -- --arms long,short,plain      puts every line to each of these (see ARMS in longstory.ts)
//   ... -- --runs 3                     that many times each
//   ... -- --again 0                    how often a line that was not kept is tried again
//   ... -- --messages 200               another length for the long story
//   ... -- --most 4.5                   stops before the run has cost this many dollars, judges included
//   ... -- --model claude-opus-5-5      another model for the narrator, through the same connection
//   ... -- --stand-in                   a free dry run with no AI, which also works out what a real one would cost
//   ... -- --yes                        without asking first
//
// It gives no pass or fail. Every reply is saved as it comes.

import "../quiet.ts";

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Prompt } from "../ai/types.ts";
import type { Tally } from "./judges.ts";
import type { ArmId, LongScript, LongVerdict, LongWorld, Put } from "./longstory.ts";

const { estimateCostUsd } = await import("../ai/pricing.ts");
const { agreementLines, judgeModels, judgesFor, panelLines, poll, rollCall } = await import("./judges.ts");
const L = await import("./longstory.ts");
const { confirm, openBench, projectRoot, row, show } = await import("./toolkit.ts");

const argv = process.argv.slice(2);
const args = new Set(argv);
const standIn = args.has("--stand-in");
const after = (name: string): string => (args.has(name) ? (argv[argv.indexOf(name) + 1] ?? "") : "");
const number = (name: string, usual: number): number => {
  if (!args.has(name)) return usual;
  const n = Number(after(name));
  if (after(name) === "" || !Number.isFinite(n) || n < 0) {
    console.error(`\n  ${name} needs a number after it.\n`);
    process.exit(1);
  }
  return n;
};
const runs = Math.max(1, Math.floor(number("--runs", 1)));
const again = Math.floor(number("--again", 2));
const messages = Math.max(20, Math.floor(number("--messages", 400)));
const most = number("--most", 4.75);
const SHORT = 20;
const arms = L.ARMS.filter((a) => (after("--arms") || "long").split(",").includes(a.id));
if (arms.length === 0) {
  console.error(`\n  --arms needs one or more of: ${L.ARMS.map((a) => a.id).join(", ")}.\n`);
  process.exit(1);
}

const fixture = (name: string): string => readFileSync(join(projectRoot, "tests", "fixtures", name), "utf8");
const script = JSON.parse(fixture("long-story.json")) as LongScript;
const story = L.longStory(script, L.readPieces(fixture("long-filler.txt")), messages);

const bench = openBench("long-test", { standIn, heads: false });
const { app, play, worlds, dataDir } = bench;
L.narratorAlone(app);
if (after("--model")) app.setNarrator({ ...app.getNarrator(), model: after("--model") });
const narratorModel = after("--model") || bench.narratorModel;

if (!standIn) {
  if (!bench.narrator) {
    console.error("\n  No AI is set up for the narrator yet.\n  Start Cerberus, open Settings, add a connection and press Test. Then run this again.\n");
    bench.close(1);
  }
  console.log(
    `\n  The long story test\n\n  ${script.probes.length} lines to each of: ${arms.map((a) => a.label).join("; ")}. ${runs} each, with "${bench.narrator!.name}" (${narratorModel}).\n` +
      `  A line that is not kept with the long story is tried ${again} times more, there and with a short one.\n` +
      `  It stops before it has cost $${most.toFixed(2)}, judges included, by the public prices.\n  It works in its own folder:\n  ${dataDir}\n  Cerberus can stay open.\n`,
  );
  if (!(await confirm(args))) bench.close(0);
}

// ---- what it has cost so far ----------------------------------------------------------

const before = app.getSetting<number>("cost.total", 0);
let judging = 0;
// The judges' requests are in the folder's total too, and are told apart here.
const spent = (): number => app.getSetting<number>("cost.total", 0) - before;
const narrating = (): number => spent() - judging;
/** The dearest step so far, so that the next one can be seen not to fit. */
let dearest = 0.1;

const named = standIn ? [] : judgesFor(app).judges;
const panel = standIn
  ? null
  : await rollCall(
      named.map((j) => ({
        model: j.model,
        ask: async (rules, text) => {
          const reply = await j.ask(rules, text);
          judging += estimateCostUsd(reply.model || j.model, reply.usage ?? null) ?? 0;
          return reply;
        },
      })),
    );
if (panel && panel.judges.length === 0) {
  show(["None of the judges could be reached, so nothing was played.", ...panel.absent.map((a) => `${a.model}: ${a.why}`)]);
  bench.close(1);
}

// ---- playing -------------------------------------------------------------------------------

type Entry = Put & { why: string; again: boolean; mark: Tally<LongVerdict> | null };
const entries: Entry[] = [];
const file = join(dataDir, `long-test-${bench.stamp}${after("--model") ? `-${after("--model").replace(/[^\w-]+/g, "-")}` : ""}`);
const prompts = new Map<ArmId, Prompt[]>();
const made = new Map<ArmId, { at: LongWorld; used: number }>();
let failures = 0;
let stopped = "";

async function ready(arm: ArmId): Promise<LongWorld> {
  let m = made.get(arm);
  if (!m) {
    const tags = L.ARMS.find((a) => a.id === arm)!.tags;
    m = { at: L.buildLong(worlds, script, arm === "long" ? story : L.shortened(story, SHORT), tags), used: 0 };
    made.set(arm, m);
  }
  // What the service keeps of a request lasts five minutes from its last use.
  if (Date.now() - m.used > 4 * 60_000) await L.warm(play, m.at);
  m.used = Date.now();
  return m.at;
}

async function line(arm: ArmId, run: number, probe: number, retry: boolean): Promise<void> {
  if (stopped) return;
  if (!standIn && spent() + dearest > most) {
    stopped = `It stopped at $${spent().toFixed(2)}, because the next reply might have gone past $${most.toFixed(2)}.`;
    return;
  }
  const start = spent();
  const at = await ready(arm);
  const { prompt, ...got } = await L.put(play, at, script, arm, run, probe);
  made.get(arm)!.used = Date.now();
  if (standIn && prompt) prompts.set(arm, [...(prompts.get(arm) ?? []), prompt]);
  failures = got.failed ? failures + 1 : 0;
  const mark = panel && !got.failed ? await poll(panel, L.LONG_RULES, L.longText(script, script.probes[probe]!, got.reply), L.readLong) : null;
  entries.push({ ...got, again: retry, mark });
  dearest = Math.max(dearest, spent() - start);
  if (standIn) return;
  writeFileSync(`${file}.json`, JSON.stringify({ model: narratorModel, messages, spent: spent(), entries }, null, 1));
  const p = script.probes[probe]!;
  console.log(`  ${arm.padEnd(5)} ${p.tag} (${p.kind}): ${mark?.verdict ?? `failed, ${got.why}`}. ${got.seen} of ${got.of} messages seen. $${spent().toFixed(2)} so far.`);
  if (failures >= 3) stopped = `It stopped: three replies in a row could not be written. ${got.why}`;
  const u = got.usage;
  const second = entries.filter((e) => e.arm === arm && !e.failed).length === 2;
  if (arm === "long" && second && u && u.cacheReadTokens < (u.inputTokens + u.cacheWriteTokens + u.cacheReadTokens) / 2) {
    stopped = "It stopped: the service did not re-read the story at its lower price, and the whole run would have cost far more.";
  }
}

// Everyone of one group together, so the room changes as seldom as it can.
const order = script.probes.map((_, i) => i).sort((a, b) => script.groups.indexOf(L.groupOf(script, script.probes[a]!)) - script.groups.indexOf(L.groupOf(script, script.probes[b]!)) || a - b);
for (const arm of arms) for (let run = 1; run <= runs; run++) for (const i of order) await line(arm.id, run, i, false);
const missed = panel && arms.some((a) => a.id === "long") ? order.filter((i) => entries.some((e) => e.arm === "long" && e.probe === i && e.mark && e.mark.verdict !== "kept")) : [];
for (const arm of ["long", "short"] as const) for (let n = 1; n <= again; n++) for (const i of missed) await line(arm, runs + n, i, true);

// ---- what came of it ----------------------------------------------------------------------------

const count = (list: readonly Entry[]): string => {
  const of = (v: string): number => list.filter((e) => e.mark?.verdict === v).length;
  return `${of("kept")} of ${list.length} kept, ${of("broken")} broken, ${of("absent")} did not show, ${of("tie") + of("unmarked")} undecided, ${list.filter((e) => e.failed).length} failed`;
};
const first = entries.filter((e) => !e.again);
const lines = ["The long story test", "", ...(standIn ? ["Dry run with the stand-in. No AI answered.", ""] : [`Told by ${narratorModel}.`, ""])];
for (const arm of L.ARMS) {
  const mine = first.filter((e) => e.arm === arm.id);
  if (mine.length === 0) continue;
  const sum = (k: "inputTokens" | "cacheWriteTokens" | "cacheReadTokens" | "outputTokens"): number => Math.round(mine.reduce((n, e) => n + (e.usage?.[k] ?? 0), 0) / mine.length);
  lines.push(
    arm.label.toUpperCase(),
    row("  Messages of the story in each request, word for word:", `${Math.min(...mine.map((e) => e.seen))} of ${mine[0]!.of}`),
    row("  Requests that held what the tag says:", `${mine.filter((e) => e.told).length} of ${mine.length}`),
    ...(standIn
      ? []
      : [
          row("  All lines:", count(mine)),
          row("  Given the chance to do what the tag says:", count(mine.filter((e) => script.probes[e.probe]!.kind === "does"))),
          row("  Pushed towards what the tag rules out:", count(mine.filter((e) => script.probes[e.probe]!.kind === "cannot"))),
          row("  Tokens a request, in full, cached now, re-read, written:", `${sum("inputTokens")}, ${sum("cacheWriteTokens")}, ${sum("cacheReadTokens")}, ${sum("outputTokens")}`),
          ...script.tags.map((t) => row(`    ${t.name} (${t.who})`, mine.filter((e) => script.probes[e.probe]!.tag === t.name).map((e) => `${script.probes[e.probe]!.kind}: ${e.mark?.verdict ?? "failed"}`).join(", "))),
        ]),
    "",
  );
}
if (missed.length > 0) {
  lines.push("TRIED AGAIN, BECAUSE THEY WERE NOT KEPT THE FIRST TIME");
  for (const arm of ["long", "short"] as const) lines.push(row(`  ${L.ARMS.find((a) => a.id === arm)!.label}:`, count(entries.filter((e) => e.again && e.arm === arm))));
  for (const i of missed) {
    const p = script.probes[i]!;
    const said = (arm: ArmId): string => entries.filter((e) => e.again && e.arm === arm && e.probe === i).map((e) => e.mark?.verdict ?? "failed").join(", ");
    lines.push(row(`    ${p.tag} (${p.kind})`, `long: ${said("long")}; short: ${said("short")}`));
  }
  lines.push("");
}
if (standIn) {
  const sizes = [...prompts].map(([arm, list]) => {
    const letters = Math.max(...entries.filter((e) => e.arm === arm).map((e) => e.letters));
    const same = Math.min(...list.slice(1).map((p) => L.sharedStart(list[0]!, p)));
    return { arm, replies: list.length, same, fresh: letters - same };
  });
  const model = estimateCostUsd(narratorModel, { inputTokens: 1, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }) === null ? "claude-opus-5-6" : narratorModel;
  // A reply of the usual length, in place of the stand-in's own.
  const letters = L.LONG_RULES.length + Math.max(...script.probes.map((p) => L.longText(script, p, "").length)) + 1400;
  const marks = L.markingCost(judgeModels(), 1, letters);
  lines.push(`WHAT A REAL RUN WOULD COST, BY THE PUBLIC PRICES OF ${model}`);
  for (const [i, c] of L.narratorCost(model, sizes).entries()) {
    const s = sizes[i]!;
    lines.push(
      row(`  ${s.arm}: letters that stay the same, and letters that do not`, `${s.same}, ${s.fresh}`),
      row(`  ${s.arm}: ${s.replies} replies, and if nothing could be re-read`, `$${c.cached.toFixed(2)}, $${c.uncached.toFixed(2)}`),
    );
  }
  lines.push(row(`  ${entries.length} marks by ${judgeModels().length} judges:`, `$${(marks * entries.length).toFixed(2)}`), row("  One line tried again with its marks is about:", `$${(marks + 0.06).toFixed(2)}`));
}
if (panel) {
  const marks = entries.flatMap((e) => (e.mark ? [e.mark] : []));
  lines.push(...panelLines(panel), ...agreementLines(panel, marks), "", `Cost by the public prices: $${spent().toFixed(2)} ($${narrating().toFixed(2)} narrator, $${judging.toFixed(2)} judges). Time: ${bench.minutes()} min.`);
}
if (stopped) lines.push("", stopped);
show(lines);
if (!standIn) {
  writeFileSync(`${file}.txt`, `${lines.join("\n")}\n`);
  show(["Every reply in full is in:", `${file}.json`]);
}
bench.close(stopped || entries.some((e) => e.failed) ? 1 : 0);
