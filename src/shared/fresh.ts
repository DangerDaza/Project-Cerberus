// Fresh material, as the screens see it. How it works is in src/server/fresh.

/** One person's own ways of showing a moment: each kind of moment with its lines, in the order they will be dealt. */
export interface WaysView {
  /** Whether each person's own ways are switched on at all. */
  on: boolean;
  moments: { id: string; says: string; lines: string[] }[];
}
