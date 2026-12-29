import type { Effort } from "../../shared/types.ts";

/** How hard a model may be asked to think, in the words every form uses. */
export const EFFORTS: [Effort, string][] = [
  ["default", "The model's own default"],
  ["low", "Low: fastest and cheapest"],
  ["medium", "Medium"],
  ["high", "High"],
  ["xhigh", "Extra high"],
  ["max", "Maximum: slowest and dearest"],
];
