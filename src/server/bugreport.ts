// A bug report: a plain text file that can be posted where anyone reads it.
//
// It is built from a list of what goes in, never by taking things out of
// everything there is: a setting that is added later and not named here is
// simply not in it. What the player typed is never in it (a story, a name, a
// prompt, a theme's name, an address, a folder), only whether there is any.
// A key is neither shown nor hinted at.

import { arch, platform, release } from "node:os";
import { CORE_PIECES } from "../shared/core.ts";
import type { AppState } from "../shared/types.ts";
import type { Extension } from "../shared/extensions.ts";
import type { CoreView } from "../shared/core.ts";

/** What git knows of this copy against the official one. Null when nothing can be compared. */
export interface Against {
  branch: string;
  commit: string;
  when: string;
  files: string[];
}

export interface ReportInput {
  state: AppState;
  core: CoreView;
  logging: boolean;
  meaning: { enabled: boolean; engine: string };
  /** The ids of prompts that were changed, and of jobs whose AI has switches set. */
  prompts: string[];
  switches: string[];
  worlds: number;
  extensions: Extension[];
  against: Against | null;
  now: Date;
}

const yes = (v: boolean): string => (v ? "on" : "off");

/** Services anyone can use, by the end of their address. Any other address is the player's own business. */
const KNOWN = ["api.anthropic.com", "openrouter.ai", "api.openai.com", "generativelanguage.googleapis.com", "api.mistral.ai", "api.deepseek.com"];
function whereTo(address: string): string {
  if (!address) return "its usual address";
  try {
    const host = new URL(address).hostname;
    const known = KNOWN.find((k) => host === k || host.endsWith(`.${k}`));
    if (known) return known;
    return /^(localhost|127\.|\[?::1)/.test(host) ? "this PC" : "an address of their own";
  } catch {
    return "an address of their own";
  }
}

export function bugReport(r: ReportInput): string {
  const s = r.state;
  const off = CORE_PIECES.filter((p) => !r.core.on[p.id]);
  const files = r.against?.files ?? [];
  const why = [off.length > 0 && `${off.length} of ${CORE_PIECES.length} pieces off`, files.length > 0 && `${files.length} changed ${files.length === 1 ? "file" : "files"}`].filter(Boolean);
  const which = (id: number | null, same: string): string => (id === null ? same : `connection ${s.connections.findIndex((c) => c.id === id) + 1}`);
  const job = (name: string, j: { connectionId: number | null; model: string; effort?: string }, same: string): string =>
    `${name}: ${which(j.connectionId, same)}, model ${j.model || "the usual one"}${j.effort ? `, effort ${j.effort}` : ""}`;
  const part = (title: string, lines: (string | false)[]): string => `${title}\n${"-".repeat(title.length)}\n${lines.filter(Boolean).join("\n")}\n`;
  return [
    `Cerberus bug report`,
    `Version ${s.version}${r.against ? `, ${r.against.commit} on ${r.against.branch || "no branch"}, made ${r.against.when.slice(0, 10)}` : ""}`,
    why.length > 0 ? `Core modified (${why.join(", ")})` : "Core as it came",
    `Made ${r.now.toISOString().slice(0, 16).replace("T", " ")} UTC`,
    "",
    part("What went wrong", ["(Write it here: what you did, what you expected, and what happened.)"]),
    part("The computer", [`${platform()} ${release()}, ${arch()}`, `Node ${process.versions.node}`, `Worlds: ${r.worlds}`, `Phone link: ${yes(s.phoneLink)}`]),
    part("Cerberus Core", CORE_PIECES.map((p) => `${p.name}: ${yes(r.core.on[p.id])}`)),
    part("Connections", s.connections.length === 0 ? ["None"] : s.connections.map((c, i) => `${i + 1}. ${c.kind}, to ${whereTo(c.baseUrl)}, ${c.hasKey ? "with a key" : "no key"}, usual model ${c.defaultModel || "not set"}`)),
    part("Who does what", [
      job("Narrator", s.narrator, "no connection"),
      job("Note-taker", s.noteTaker, "the narrator's connection"),
      job("Tracker", s.tracker, "the note-taker's connection"),
      job("Evil", s.evil, "the narrator's connection"),
      job("Chaos", s.chaos, "the narrator's connection"),
      job("Pretend player", s.pretend, "the narrator's connection"),
    ]),
    part("Settings", [
      `Reply length: ${s.narrator.minWords} to ${s.narrator.maxWords} words`,
      `Cut echoes: ${yes(s.narrator.cutEchoes)}`,
      `Older scenes: ${s.narrator.fullScenes}`,
      `Whole cards: ${s.narrator.focusMost}`,
      `Newest messages word for word: ${s.narrator.keepMessages || "all"}`,
      `Largest request: ${s.narrator.mostTokens || "no limit"}`,
      `Relationships: ${yes(s.links)}`,
      `Inventory: ${yes(s.inventory)}`,
      `A scene moves a number by: ${s.between.step}`,
      `The two heads: ${yes(s.heads.on)}`,
      ...Object.entries(s.heads).flatMap(([key, v]) => (typeof v === "number" ? [`  ${key}: ${v}`] : [])),
      `Search by meaning: ${yes(r.meaning.enabled)}${r.meaning.enabled ? `, ${r.meaning.engine}` : ""}`,
      `Worn phrases cut: ${yes(s.fresh.trim)}`,
      `Each person's own ways: ${yes(s.fresh.stock)}`,
      `Ideas: ${yes(s.ideas)}`,
      `Mystery: ${yes(s.truth)}`,
      `Reputation: ${yes(s.word)}`,
      `Schedules: ${yes(s.days)}`,
      `Filling in a world: ${yes(s.seeds)}`,
      `The telling you left: ${yes(s.keepTellings)}`,
      `Where you left off: ${yes(s.leftOff)}`,
      `The prompt log: ${yes(r.logging)}`,
      `Theme: ${s.look.own.some((t) => t.id === s.look.chosen) ? "one of their own" : s.look.chosen}`,
      `Story page: ${s.storyLook.chat}`,
      `Presets of their own: ${s.presets.filter((p) => !p.id.startsWith("builtin:")).length}`,
      `Prompts changed: ${r.prompts.length > 0 ? r.prompts.join(", ") : "none"}`,
      `The AI's own switches set for: ${r.switches.length > 0 ? r.switches.join(", ") : "nobody"}`,
    ]),
    part("Extensions", r.extensions.length === 0 ? ["None"] : r.extensions.map((x) => `${x.repo || "from files on this PC"}: ${x.name} ${x.version}${x.commit ? ` (${x.commit.slice(0, 7)})` : ""}, ${yes(x.on)}`)),
    part("Changed files", r.against === null ? ["Can't be told: this copy was not fetched with git, so there is nothing to compare it with."] : files.length === 0 ? ["None"] : files.slice(0, 200)),
    "Left out on purpose: keys, stories, worlds, people, and anything else you wrote.",
    "",
  ].join("\n");
}
