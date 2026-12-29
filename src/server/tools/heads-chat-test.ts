// The test of the two heads talking beside the story, with the AI you have set up in Settings.
//
//   npm run heads-chat-test            plays one short story. The two talk after every reply, and where the
//                                      narrator was offered something they meant (a nudge), the same reply is
//                                      written once more without it, to be read side by side
//   ... -- --other MODEL               every talk asked for once more of another model of the same connection
//   ... -- --hints                     both heads awake and hasty instead: what they tease beforehand
//   ... -- --stand-in                  a free dry run with no AI, in a throwaway folder
//   ... -- --yes                       without asking first
//
// It plays in its own folder and prints everything that was said. Code counts
// what code can: lines said twice, answers that could not be read, and whether
// a model shown the lines without their names can tell who is speaking.
// Whether a line is true of the story and worth reading is for whoever reads it.

import "../quiet.ts";

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { AiRequest, AiResult, Connector } from "../ai/types.ts";
import type { ChatAsk } from "../rules/headschat.ts";
import type { HeadName } from "../../shared/rules.ts";
import type { PresetScript } from "./presettest.ts";

const { confirm, openBench, projectRoot, readObject, row, show } = await import("./toolkit.ts");
const { makeConnector } = await import("../ai/connect.ts");
const { AnthropicConnector } = await import("../ai/anthropic.ts");
const { OpenAiConnector } = await import("../ai/openai.ts");
const { StandinConnector } = await import("../ai/standin.ts");
const { HEADS_CHAT_RULES_LABEL, chatLines, getHeadsChat, nudgeAskedOf, readChat, setHeadsChat } = await import("../rules/headschat.ts");
const { CHAOS_RULES_LABEL, EVIL_RULES_LABEL, NUDGE_RESULT, safeHint } = await import("../rules/heads.ts");
const { nameWords } = await import("../rules/quests.ts");
const { flatten } = await import("../../shared/quote.ts");
const { beginScript } = await import("./scripted.ts");

const argv = process.argv.slice(2);
const args = new Set(argv);
const standIn = args.has("--stand-in");
const hints = args.has("--hints");
const other = args.has("--other") ? (argv[argv.indexOf("--other") + 1] ?? "") : "";

const script = JSON.parse(readFileSync(join(projectRoot, "tests", "fixtures", "preset-story.json"), "utf8")) as PresetScript;
const says = script.scenes.reduce((n, s) => n + s.says.length, 0);
const bench = openBench("heads-chat-test", { standIn, heads: hints });
const { app, play, worlds } = bench;
// Where only what they tease is looked at, their talk is asked for once.
setHeadsChat(app, { on: true, every: hints ? 20 : 1, influence: true });
if (hints) app.setTuning({ on: true, evilAt: 4, chaosChance: 40, chaosCooldown: 0, rest: 1 });

if (!standIn) {
  if (!bench.narrator) {
    console.error("\n  No AI is set up for the narrator yet.\n");
    bench.close(1);
  }
  console.log(`\n  Evil and Chaos talking, with "${bench.narrator!.name}" (${bench.narratorModel}).\n  One story of ${says} lines, about ${says * (hints ? 3 : 6)} requests, in its own folder:\n  ${bench.dataDir}\n  Cerberus can stay open.\n`);
  if (!(await confirm(args))) bench.close(0);
}

// What the two were asked, seen where it goes out, so that another model can be asked the very same.
/** What a head answered when it looked for something to do. */
const looked: { about: string; text: string }[] = [];
const asked: { req: AiRequest; text: string }[] = [];
let playing = true;
for (const kind of [AnthropicConnector, OpenAiConnector, StandinConnector] as { prototype: Connector }[]) {
  const usual = kind.prototype.stream;
  kind.prototype.stream = async function (this: Connector, req, onEvent): Promise<AiResult> {
    const result = await usual.call(this, req, onEvent);
    if (req.prompt.system[0]?.label === HEADS_CHAT_RULES_LABEL && playing) asked.push({ req, text: result.text });
    const label = req.prompt.system[0]?.label;
    if (label === EVIL_RULES_LABEL || label === CHAOS_RULES_LABEL) looked.push({ about: req.prompt.messages[0]!.parts.map((p) => p.text).join("\n"), text: result.text });
    return result;
  };
}

type Said = { head: HeadName; text: string };
const out: string[] = [];
const say = (...lines: string[]): void => void out.push(...lines);
const { world, storyId, person } = await beginScript(play, worlds, script);
const state = () => play.getState(world, storyId);
const narrated = () => state().messages.filter((m) => m.role === "narrator").at(-1);
const all: Said[] = [];
let seen = new Set<string>();
let given = 0;
let taken = 0;
let failed = false;

/** The newest reply and what was said after it. */
function tell(): void {
  const reply = narrated();
  failed ||= reply?.variant?.status === "failed";
  say("", `NARRATOR: ${reply?.text ?? ""}`, ...(reply?.variant?.failure ? [`  (failed: ${reply.variant.failure.title})`] : []));
  for (const l of chatLines(world, storyId).filter((l) => !seen.has(l.id))) {
    say(`    ${l.head === "evil" ? "EVIL " : "CHAOS"} ${l.text}`);
    all.push({ head: l.head, text: l.text });
  }
  seen = new Set(chatLines(world, storyId).map((l) => l.id));
}
tell();

for (const [k, scene] of script.scenes.entries()) {
  if (k > 0) {
    play.endScene(world, storyId, { scene: { place: scene.place, storyTime: scene.storyTime, weather: scene.weather }, castIds: scene.cast.map(person) });
    await play.settled(world, storyId);
    say("", `-- ${scene.place} --`);
  }
  for (const line of scene.says) {
    if (failed) break;
    play.send(world, storyId, { text: standIn ? `${line} They may mean it.` : line, note: "" });
    await play.settled(world, storyId);
    const turn = world.listTurns(storyId).at(-1)!;
    const nudge = nudgeAskedOf(world, storyId, turn.id);
    say("", `PLAYER: ${line}`);
    if (nudge) {
      given++;
      const result = world.rules.open.list<{ shown: boolean; quote: string }>(NUDGE_RESULT, { storyId, refId: nudge.nudgeId }).at(-1)?.body;
      if (result?.shown) taken++;
      say("", `[offered to the narrator] ${nudge.note}`, `[${result?.shown ? `taken up: "${result.quote}"` : "not taken up"}]`);
    }
    tell();
    if (nudge && !failed) {
      setHeadsChat(app, { on: false });
      play.regenerate(world, storyId);
      await play.settled(world, storyId);
      say("", `[the same reply without it] ${narrated()?.text ?? ""}`);
      play.chooseVariant(world, storyId, narrated()!.id, 0);
      await play.settled(world, storyId);
      setHeadsChat(app, { on: true });
    }
  }
}

playing = false;
if (hints) {
  const events = world.rules.open.list<{ chosen: number | null }>("head_event", { storyId });
  say("", `Times a head looked for something to do, and chose something: ${events.length}, ${events.filter((e) => e.body.chosen !== null).length}`);
  say("", "What they would tease each idea with, and whether it may be said:");
  const names = nameWords(world.listPeople());
  let could = 0;
  let had = 0;
  for (const l of looked) {
    const pieces = [...l.about.matchAll(/^\[\d+\] (.+)$/gm)].map((m) => m[1]!);
    for (const idea of (readObject(l.text)?.ideas ?? []) as { piece?: number; idea?: string; hint?: string }[]) {
      if (!idea.idea) continue;
      had++;
      const fine = safeHint(idea.hint, [idea.idea, pieces[Number(idea.piece) - 1] ?? ""], names) !== "";
      if (fine) could++;
      say("", `  ${idea.idea}`, `    ${fine ? "may be said" : "thrown out "}: ${idea.hint ?? "(none given)"}`);
    }
  }
  say("", `Ideas, and those with a line that may be said: ${had}, ${could}`, "What was said:");
  for (const e of world.rules.open.list<{ kind: string; lines: Said[] }>("head_chat", { storyId }).filter((e) => e.body.kind === "hint")) say(`  ${e.body.lines[0]?.head}: "${e.body.lines[0]?.text}"`);
}

/** The one the two talk with, or the narrator's. */
const connection = app.getConnection(getHeadsChat(app).connectionId ?? app.getNarrator().connectionId!)!;
const ask = async (req: AiRequest): Promise<string> => (await makeConnector(connection).stream(req, () => {})).text;

/** How many of the lines a model tells apart with the names covered up. */
async function toldApart(lines: Said[]): Promise<string> {
  const base = asked[0]?.req;
  if (!base || lines.length === 0) return "not asked";
  // Dealt in a fixed odd order, so that neither the turn-taking nor the place in the list tells.
  const dealt = lines.map((l, i) => ({ l, at: (i * 7919 + 13) % 104729 % 97 })).sort((a, b) => a.at - b.at).map((d) => d.l);
  const text = `Two voices comment on a story. One, A, is patient, precise, dry and courteous, and notices weakness, debts and lies. The other, B, is amused, quick and loose, and loves accidents, bad timing and odd objects. For each line say who speaks. Answer with one JSON object and nothing else: {"who":["A","B",...]}, one for each line, in order.\n\n${dealt.map((l, i) => `${i + 1}. ${l.text}`).join("\n")}`;
  try {
    const who = readObject(await ask({ ...base, signal: AbortSignal.timeout(120_000), prompt: { system: [], messages: [{ role: "user", parts: [{ label: "Lines", text }] }] } }))?.who;
    if (!Array.isArray(who)) return "could not be read";
    return `${dealt.filter((l, i) => who[i] === (l.head === "evil" ? "A" : "B")).length} of ${dealt.length}`;
  } catch {
    return "failed";
  }
}
const twice = (lines: Said[]): number => lines.length - new Set(lines.map((l) => flatten(l.text))).size;

const counts = [row("Times they were asked, and lines they said:", `${asked.length}, ${all.length}`), row("Lines said twice:", String(twice(all))), row("Told apart with the names covered:", await toldApart(all)), row("Nudges the narrator was offered, and took up:", `${given}, ${taken}`)];

if (other) {
  const theirs: Said[] = [];
  let unread = 0;
  say("", `The same moments, asked of ${other}:`);
  const answers = await Promise.all(asked.map(async (a) => ask({ ...a.req, model: other, signal: AbortSignal.timeout(120_000) }).catch(() => "")));
  for (const [i, answer] of answers.entries()) {
    const text = asked[i]!.req.prompt.messages[0]!.parts.map((p) => p.text).join("\n");
    const about: ChatAsk = { player: { name: script.story.player, who: "" }, scene: { place: "", storyTime: "" }, present: [], before: "", passage: text, did: [], said: [], recent: [], mayMean: text.includes("One line may be meant") };
    const read = readChat(answer, about);
    if (!read) unread++;
    say("", `  after reply ${i + 1}`, ...(read?.lines.map((l) => `    ${l.head === "evil" ? "EVIL " : "CHAOS"} ${l.text}`) ?? ["    (could not be read)"]), ...(read?.meant ? [`    [would have offered] ${read.meant.note}`] : []));
    theirs.push(...(read?.lines ?? []));
  }
  counts.push("", row(`${other}: lines, and answers that could not be read:`, `${theirs.length}, ${unread}`), row("Lines said twice:", String(twice(theirs))), row("Told apart with the names covered:", await toldApart(theirs)));
}

show([...out, "", ...(standIn ? ["Dry run with the scripted stand-in. No AI answered.", ""] : []), ...counts, row("Minutes, and cost where the AI says:", `${bench.minutes()}, ${bench.cost()}`)]);
const file = join(bench.dataDir, `heads-chat-test-${bench.stamp}.txt`);
writeFileSync(file, [...out, "", ...counts].join("\n"));
console.log(`  Saved in ${file}\n`);
bench.close(failed ? 1 : 0);
