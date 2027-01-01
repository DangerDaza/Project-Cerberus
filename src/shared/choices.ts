// The words for the choices that Settings and Sibyl both offer, so that the two never say them differently.

import type { Effort, FullScenes, ReplyLength } from "./types.ts";

/** How hard a model may be asked to think, in the words every form uses. */
export const EFFORTS: [Effort, string][] = [
  ["default", "The model's own default"],
  ["low", "Low: fastest and cheapest"],
  ["medium", "Medium"],
  ["high", "High"],
  ["xhigh", "Extra high"],
  ["max", "Maximum: slowest and dearest"],
];

/** How long the narrator's replies are. */
export const LENGTHS: [ReplyLength, string][] = [
  ["short", "Short: 1 or 2 paragraphs"],
  ["medium", "Medium: 2 to 4 paragraphs"],
  ["long", "Long: 4 to 7 paragraphs"],
];

/** How much of a story the narrator rereads word for word. */
export const FULL_SCENES: [FullScenes, string][] = [
  ["previous", "This scene and the one before it"],
  ["current", "Only the scene being played"],
  ["all", "Every scene, however long the story gets"],
];
