// The AI's own switches, as the person set them for each job.
//
// Like the person's own prompts (src/server/edited.ts), what is in force is
// held here in memory and only the running app puts anything in. A tool that
// plays a test story never does, so a test measures the services as they
// come, whatever the settings it borrowed its connections from hold.

import {
  cleanAiOptions,
  hasAiOptions,
  type AiJobId,
  type AiOptions,
} from "../../shared/aioptions.ts";
import { THINKING_DEFAULTS, type ThinkingSettings } from "../../shared/thinking.ts";

let thinking: ThinkingSettings = THINKING_DEFAULTS;

/** How thinking is told from a reply. Like the switches, only the running app changes it. */
export function useThinking(next: ThinkingSettings): void {
  thinking = next;
}

export function thinkingNow(): ThinkingSettings {
  return thinking;
}

let inForce: ReadonlyMap<string, AiOptions> = new Map();

export function useAiOptions(byJob: Record<string, unknown>): void {
  inForce = new Map(
    Object.entries(byJob)
      .map(([job, raw]) => [job, cleanAiOptions(raw)] as const)
      .filter(([, o]) => hasAiOptions(o)),
  );
}

/** A job's switches, or nothing when none is set. */
export function aiOptions(job: AiJobId): AiOptions | undefined {
  return inForce.get(job);
}
