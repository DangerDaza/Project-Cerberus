// A scripted narrator with no AI behind it. It exists so the screen and the
// tests can run for free and give the same result every time. It is honest
// about what it is in every reply.
//
// The model name picks the behaviour, so each kind of failure can be tried:
//   stand-in            a normal scripted reply
//   stand-in-slow       the same, written slowly (for trying Stop)
//   stand-in-refuses    declines to write
//   stand-in-cut-off    stops at the length limit
//   stand-in-empty      answers with nothing
//   stand-in-fails      cannot be reached

import { failures } from "./failures.ts";
import { AiError, type AiEvent, type AiRequest, type AiResult, type Connector } from "./types.ts";

export const STANDIN_MODELS = [
  "stand-in",
  "stand-in-slow",
  "stand-in-refuses",
  "stand-in-cut-off",
  "stand-in-empty",
  "stand-in-fails",
];

const BEATS = [
  "holds still for a moment, the way a room does when someone has just stopped talking.",
  "has not changed, though something in it feels as if it has been moved an inch.",
  "is quiet enough that the clock can be heard from the next room.",
  "smells faintly of rain that has not arrived yet.",
];

const LINES = [
  "I'm only a script, so I can't answer what you just did. A real narrator would.",
  "That's line two of four. Try Another version and you'll get a different one.",
  "If you can read this under my name, the speaker tags are working.",
  "Last line of the script. After this I start again from the top.",
];

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException("Stopped", "AbortError"));
    const t = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = (): void => {
      clearTimeout(t);
      reject(new DOMException("Stopped", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/** Reads the director's "Present now" line to find someone who can speak. */
function findSpeaker(req: AiRequest): { speaker: string; place: string } {
  const last = req.prompt.messages.at(-1);
  const text = last ? last.parts.map((p) => p.text).join("\n") : "";
  const present = /Present now:\s*(.+)/.exec(text)?.[1] ?? "";
  const names = present
    .split(",")
    .map((n) => n.trim().replace(/\.$/, ""))
    .filter((n) => n && !/\(the player\)/i.test(n));
  const all = req.prompt.messages.flatMap((m) => m.parts.map((p) => p.text)).join("\n");
  const places = [...all.matchAll(/Place:\s*([^.\n\]]+)/g)];
  const place = places.at(-1)?.[1]?.trim() ?? "";
  return { speaker: names[0] ?? "", place };
}

export function standinReply(req: AiRequest, salt = 0): string {
  const { speaker, place } = findSpeaker(req);
  const turn = req.prompt.messages.filter((m) => m.role === "assistant").length + salt;
  const beat = BEATS[turn % BEATS.length]!;
  const line = LINES[turn % LINES.length]!;
  const where = place ? place.charAt(0).toUpperCase() + place.slice(1) : "The room";
  const parts = ["(Stand-in narrator: scripted text, no AI.)", `${where} ${beat}`];
  if (speaker) parts.push(`[${speaker}] "${line}"`);
  parts.push("Nothing else happens, because nobody is here to imagine it.");
  return parts.join("\n\n");
}

/** Counts replies since the app started, so "Another version" really gives another one. */
let calls = 0;

export class StandinConnector implements Connector {
  readonly name: string;
  private readonly delayMs: number;

  constructor(name: string, delayMs = Number(process.env.CERBERUS_STANDIN_DELAY_MS ?? 30)) {
    this.name = name;
    this.delayMs = delayMs;
  }

  async stream(req: AiRequest, onEvent: (e: AiEvent) => void): Promise<AiResult> {
    const where = { name: this.name, address: "", model: req.model };
    const delay = req.model === "stand-in-slow" ? Math.max(this.delayMs, 150) : this.delayMs;
    const inputChars = [...req.prompt.system, ...req.prompt.messages.flatMap((m) => m.parts)].reduce(
      (n, p) => n + p.text.length,
      0,
    );
    const usage = (outChars: number) => ({
      inputTokens: Math.ceil(inputChars / 4),
      outputTokens: Math.ceil(outChars / 4),
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    });

    try {
      if (req.model === "stand-in-fails") {
        throw new AiError(failures.unreachable(where, "The stand-in was asked to fail."));
      }
      onEvent({ type: "thinking" });
      await sleep(delay * 4, req.signal);

      if (req.model === "stand-in-refuses") {
        return { text: "", stopReason: "refusal", problem: "refusal", problemDetail: "The stand-in was asked to refuse.", usage: usage(0), model: req.model };
      }
      if (req.model === "stand-in-empty") {
        return { text: "", stopReason: "end_turn", problem: null, problemDetail: "", usage: usage(0), model: req.model };
      }

      let full = standinReply(req, calls++);
      if (req.model === "stand-in-cut-off") full = full.slice(0, Math.floor(full.length / 2));

      const words = full.split(/(?<=\s)/);
      let sent = "";
      for (const w of words) {
        await sleep(delay, req.signal);
        sent += w;
        onEvent({ type: "text", text: w });
      }
      const cut = req.model === "stand-in-cut-off";
      return {
        text: sent,
        stopReason: cut ? "max_tokens" : "end_turn",
        problem: cut ? "cut_off" : null,
        problemDetail: "",
        usage: usage(sent.length),
        model: req.model,
      };
    } catch (err) {
      if (err instanceof AiError) throw err;
      if (err instanceof Error && err.name === "AbortError") throw new AiError(failures.stopped());
      throw err;
    }
  }

  async listModels(): Promise<string[]> {
    return [...STANDIN_MODELS];
  }
}
