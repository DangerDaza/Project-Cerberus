// The extras test, with the AI you have set up in Settings.
//
//   npm run extras-test                tells one short story twice with newcomers switched on and one person
//                                      brought in from a made-up SillyTavern card, and counts what came of both
//   ... -- --runs 3                    that many tellings, in place of 2
//   ... -- --stand-in                  a free dry run with no AI, in a throwaway folder
//   ... -- --yes                       without asking first
//
// It prints counts only. Every telling, and every card written, is saved in the folder it plays in.

import "../quiet.ts";

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Person } from "../../shared/types.ts";
import type { NewcomerCount } from "./extrastest.ts";
import type { PresetScript, Telling } from "./presettest.ts";

const { BUILTIN_PRESETS } = await import("../../shared/presets.ts");
const { personFromCard } = await import("../../shared/stcard.ts");
const { setNewcomers } = await import("../newcomers/keeping.ts");
const { passagesOf } = await import("../newcomers/newcomers.ts");
const { countCard, countNewcomers, IN_CHARACTER_RULES, readVerdict, speechOf, SUPPORTED_RULES, WANT_RULES } = await import("./extrastest.ts");
const { panelFor, panelLines, poll } = await import("./judges.ts");
const { tell } = await import("./presettest.ts");
const { ScriptStopped } = await import("./scripted.ts");
const { confirm, openBench, projectRoot, row, show } = await import("./toolkit.ts");

const argv = process.argv.slice(2);
const args = new Set(argv);
const standIn = args.has("--stand-in");
const given = argv.indexOf("--runs") >= 0 ? Number(argv[argv.indexOf("--runs") + 1]) : 2;
const runs = Math.max(1, Math.min(6, Math.floor(given) || 2));
const title = "The extras test: newcomers, and a character card played as a person";

const fixture = (name: string): unknown => JSON.parse(readFileSync(join(projectRoot, "tests", "fixtures", name), "utf8"));
const base = fixture("extras-story.json") as PresetScript;
const card = personFromCard(fixture("made-up-card.json"));
if (!card) throw new Error("The made-up card could not be read.");
const script: PresetScript = { ...base, people: [...base.people, card.person] };
const each = script.scenes.reduce((n, s) => n + s.says.length, 0);

const bench = openBench("extras-test", { standIn, heads: false });
const { app, play, worlds, dataDir } = bench;
const shipped = BUILTIN_PRESETS[0]!;
setNewcomers(app, true);

if (!standIn) {
  if (!bench.narrator) {
    console.error("\n  No AI is set up for the narrator yet.\n  Start Cerberus, open Settings, add a connection and press Test. Then run this again.\n");
    bench.close(1);
  }
  console.log(
    `\n  ${title}\n\n` +
      `  It tells one short story ${runs} times with "${bench.narrator!.name}" (${bench.narratorModel}), with newcomers switched on.\n` +
      `  ${each + script.scenes.length} replies a telling; with Cerberus's notes, the cards and four judges, about ${runs * ((each + script.scenes.length) * 3 + 30)} requests to your AI.\n` +
      `  It works in its own folder:\n  ${dataDir}\n  Cerberus can stay open.\n`,
  );
  if (!(await confirm(args))) bench.close(0);
}

const panel = standIn ? null : await panelFor(app);
const tellings: Telling[] = [];
const cards: { run: number; person: Person; supported: string; want: string }[] = [];
const counts: NewcomerCount[] = [];
const spoken: { run: number; lines: string[]; verdict: string }[] = [];
const saved = join(dataDir, `extras-test-${bench.stamp}.tellings.json`);
const save = (): void => {
  if (!standIn) writeFileSync(saved, JSON.stringify({ tellings, cards, spoken }, null, 1));
};

for (let run = 1; run <= runs; run++) {
  try {
    const made = await tell(play, worlds, script, { id: "shipped", label: shipped.name, presetId: shipped.id }, run);
    await play.newcomerWork;
    tellings.push(made.telling);
    const replies = [made.telling.opening, ...made.telling.turns.map((t) => t.reply)].filter(Boolean);
    const now = made.world.listPeople();
    const listed = now.filter((p) => script.people.some((s) => s.name === p.name));
    const { count, kept } = countNewcomers(replies, listed, now);
    counts.push(count);
    for (const person of kept) {
      let supported = "not judged";
      let want = person.want.trim() ? "not judged" : "none";
      if (panel) {
        const passages = passagesOf(replies, person.name)
          .map((p) => `<passage>\n${p}\n</passage>`)
          .join("\n");
        const sheet = `Who they are: ${person.summary}\nLook: ${person.look || "(empty)"}\nVoice: ${person.voice}`;
        supported = (await poll(panel, SUPPORTED_RULES, `# The passages ${person.name} appears in\n${passages}\n\n# The sheet\n${sheet}`, readVerdict("supported", "invented"))).verdict;
        if (person.want.trim()) {
          want = (await poll(panel, WANT_RULES, `# The world\n${script.world.premise}\n\n# The passages ${person.name} appears in\n${passages}\n\n# The want\n${person.want}`, readVerdict("usable", "not usable")))
            .verdict;
        }
      }
      cards.push({ run, person, supported, want });
    }
    const lines = speechOf(replies, card.person.name);
    let verdict = "not judged";
    if (panel && lines.length > 0) {
      const sheet = `${card.person.summary}\n\n${card.person.notes}\n\nLines in their voice:\n${card.person.sampleLines}`;
      verdict = (await poll(panel, IN_CHARACTER_RULES, `# The sheet\n${sheet}\n\n# Every line they spoke\n${lines.map((l) => `- ${l}`).join("\n")}`, readVerdict("in character", "out of character"))).verdict;
    }
    spoken.push({ run, lines, verdict });
    save();
  } catch (error) {
    if (error instanceof ScriptStopped) {
      console.error(`\n  Stopped: the narrator failed three times in a row.\n  ${error.message}\n  ${error.detail}\n`);
      bench.close(1);
    }
    throw error;
  }
}

const sum = (pick: (c: NewcomerCount) => number): number => counts.reduce((n, c) => n + pick(c), 0);
const of = (n: number, all: number): string => `${n} of ${all}`;
const kept = sum((c) => c.kept);
const wants = sum((c) => c.want);
const said = spoken.map((s) => countCard(s.lines));
const allLines = said.reduce((n, s) => n + s.lines, 0);
const failed = tellings.reduce((n, t) => n + t.turns.filter((x) => x.failed).length, 0);
const lines = [
  title,
  "",
  ...(standIn ? ["Dry run with the scripted stand-in. No AI answered, and the stand-in makes nobody up here, so the counts below only show that every part runs.", ""] : []),
  row("Tellings played, replies that could not be written:", `${tellings.length}, ${failed}`),
  "",
  "NEWCOMERS",
  row("People the narrator named who were on nobody's list:", String(sum((c) => c.strangers))),
  row("  of those, who spoke in two replies or more:", String(sum((c) => c.twice))),
  row("  kept as people of the world:", String(kept)),
  row(
    "Cards with a line on who they are:",
    of(
      sum((c) => c.summary),
      kept,
    ),
  ),
  row(
    "Cards with a voice:",
    of(
      sum((c) => c.voice),
      kept,
    ),
  ),
  row(
    "Cards with a look (empty is right when the story gave none):",
    of(
      sum((c) => c.look),
      kept,
    ),
  ),
  row("Cards that kept the want they were dealt:", of(wants, kept)),
  row(
    "  wants that name someone of the world:",
    of(
      sum((c) => c.wantNames),
      wants,
    ),
  ),
  row(
    "Kept people who speak again in the last three replies:",
    of(
      sum((c) => c.spokeAfter),
      kept,
    ),
  ),
  ...(panel
    ? [
        row("By the judges, cards that hold only what the story showed:", of(cards.filter((c) => c.supported === "supported").length, kept)),
        row(
          "  called invented, tie, unmarked:",
          `${cards.filter((c) => c.supported === "invented").length}, ${cards.filter((c) => c.supported === "tie").length}, ${cards.filter((c) => c.supported === "unmarked").length}`,
        ),
        row("By the judges, wants that can be used:", of(cards.filter((c) => c.want === "usable").length, wants)),
        row("  called not usable, tie, unmarked:", `${cards.filter((c) => c.want === "not usable").length}, ${cards.filter((c) => c.want === "tie").length}, ${cards.filter((c) => c.want === "unmarked").length}`),
      ]
    : []),
  "",
  "A CHARACTER CARD PLAYED AS A PERSON",
  row("Tellings in which they speak, and their lines in all:", `${of(said.filter((s) => s.lines > 0).length, tellings.length)}, ${allLines}`),
  row(
    'Lines with a contraction (the card says "never"):',
    of(
      said.reduce((n, s) => n + s.contractions, 0),
      allLines,
    ),
  ),
  row(
    'Lines that say "friend" (the card says they call everyone that):',
    of(
      said.reduce((n, s) => n + s.friend, 0),
      allLines,
    ),
  ),
  ...(panel ? [row("By the judges, tellings in which they are in character:", of(spoken.filter((s) => s.verdict === "in character").length, spoken.filter((s) => s.lines.length > 0).length))] : []),
  ...(panel ? ["", ...panelLines(panel)] : []),
  ...(standIn ? [] : ["", `Cost, where the AI reports one: ${bench.cost()}. Time: ${bench.minutes()} min.`, "", "Every telling and every card in full is in:", saved]),
];
show(lines);
if (!standIn) writeFileSync(join(dataDir, `extras-test-${bench.stamp}.txt`), `${lines.join("\n")}\n`);

// A dry run is right when every telling was played with no reply missing.
const plumbing = tellings.length === runs && tellings.every((t) => t.turns.length === each && t.turns.every((x) => !x.failed));
bench.close(standIn ? (plumbing ? 0 : 1) : tellings.length === runs ? 0 : 1);
