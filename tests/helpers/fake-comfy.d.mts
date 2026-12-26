import type { Graph } from "../../src/shared/pictures.ts";

export interface FakeComfy {
  url: string;
  /** Every workflow it was given, in order. */
  graphs: Graph[];
  deleted: string[];
  interrupted: string[];
  /** Every request, as "GET /queue". */
  asked: string[];
  hold: boolean;
  looks: number;
  /** Answered to the next workflows in place of taking them. */
  refuse: unknown;
  /** What it says went wrong, for every picture that finishes. */
  breaks: Record<string, string> | null;
  /** It no longer knows any of its pictures, as after a restart. */
  forget: boolean;
  release(): void;
  close(): Promise<void>;
}
export function fakeComfy(options?: { hold?: boolean; looks?: number; port?: number }): Promise<FakeComfy>;
export function flatPng(width: number, height: number, shade?: number): Buffer;
