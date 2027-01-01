// How much of a story goes out with each reply: how many people with their
// whole card, how many messages word for word, and how large a request may be.

export interface ContextLimits {
  /** People of the story, besides the player's, whose whole card is sent. The others get one line. */
  focusMost: number;
  /** At least this many of the newest messages are sent word for word. 0 for all that the scenes setting gives. */
  keepMessages: number;
  /** About how many tokens a request may hold. 0 for no limit. */
  mostTokens: number;
}

export const USUAL_CONTEXT: ContextLimits = { focusMost: 4, keepMessages: 20, mostTokens: 60_000 };

/** Each slider's range. One step past `max` on the last two means no limit, which is saved as 0. */
export const CONTEXT_RANGES: Record<keyof ContextLimits, { min: number; max: number; step: number }> = {
  focusMost: { min: 1, max: 12, step: 1 },
  keepMessages: { min: 10, max: 100, step: 10 },
  mostTokens: { min: 8_000, max: 200_000, step: 4_000 },
};

/** Messages leave the word-for-word part this many at a time, so that what comes before stays the same, and cheap to re-read, for a while. */
export const LEAVE_BY = 10;

export function contextFrom(raw: Partial<Record<keyof ContextLimits, unknown>>, usual: ContextLimits = USUAL_CONTEXT): ContextLimits {
  const read = (key: keyof ContextLimits): number => {
    const v = raw[key];
    if (typeof v !== "number" || !Number.isFinite(v)) return usual[key];
    if (key !== "focusMost" && v <= 0) return 0;
    const { min, max } = CONTEXT_RANGES[key];
    return Math.min(max, Math.max(min, Math.round(v)));
  };
  return { focusMost: read("focusMost"), keepMessages: read("keepMessages"), mostTokens: read("mostTokens") };
}
