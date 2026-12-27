// What a number box does with what was just typed. The box keeps what is
// typed as typed, so it can be emptied on the way to another number; only a
// whole number inside its limits is handed on.

export interface TypedNumber {
  /** What the box shows now. */
  text: string;
  /** The number to hand on, or null where what is typed is not one yet. */
  value: number | null;
}

/**
 * An empty box, or one below its lowest number, hands nothing on: the number
 * it stood at holds until a real one is typed. One above its highest number
 * is brought down to it at once.
 */
export function typedNumber(text: string, min: number, max: number): TypedNumber {
  if (text.trim() === "") return { text: "", value: null };
  const n = Number(text);
  if (!Number.isFinite(n)) return { text, value: null };
  const whole = Math.round(n);
  if (whole > max) return { text: String(max), value: max };
  return { text, value: whole >= min ? whole : null };
}

/** What the box shows when another number arrives from outside: what is typed stays while it says that number. */
export function shownNumber(text: string, value: number): string {
  return text.trim() !== "" && Number(text) === value ? text : String(value);
}
