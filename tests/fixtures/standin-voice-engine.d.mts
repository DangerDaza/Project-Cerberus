// What standin-voice-engine.mjs holds, for the type check.

import type { VoiceRuntime } from "../../src/server/voice/builtin.ts";

export interface StandInEngineOptions {
  fileMs?: number;
  sayMs?: number;
  soundMs?: number;
  failAt?: string;
  failWith?: string;
  failVoices?: number;
  failSaying?: string;
  skipFile?: string;
}

export interface StandInEngine extends VoiceRuntime {
  fetch: typeof globalThis.fetch;
  calls: {
    pipelines: { task: string; model: string; revision: string; dtype: string; localOnly: boolean; cacheDir: string; remoteAllowed: boolean }[];
    said: { text: string; style: number[]; steps: number; speed: number }[];
    fetched: string[];
    disposed: number;
  };
}

export const MODEL_FILES: readonly (readonly [string, number])[];
export function makeEngine(opts?: StandInEngineOptions): StandInEngine;
export const env: VoiceRuntime["env"];
export const pipeline: VoiceRuntime["pipeline"];
export const fetch: typeof globalThis.fetch;
