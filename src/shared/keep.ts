// Keeping what has not changed.
//
// The screen fetches a story whole, several times for every reply. Each fetch
// comes back as brand new objects, even where they say exactly what the last
// ones said, and a screen that draws from them has to treat every line as new
// and draw it again. In a long story that is hundreds of lines redrawn, over
// and over, to show that one of them changed.
//
// `keepSame` takes what was held before and what has just arrived, and gives
// back the new, with every part that says the same as before replaced by the
// very object that was held before. What is drawn from an unchanged part can
// then see that it is unchanged, and leave it alone.
//
// Pure: no server, no screen. Plain data only (what JSON can hold).

type Plain = Record<string, unknown>;

const isPlain = (v: unknown): v is Plain => typeof v === "object" && v !== null && !Array.isArray(v);

/** The number or word a thing in a list is known by, if it has one. */
const idOf = (v: unknown): string | number | undefined => {
  if (!isPlain(v)) return undefined;
  const id = v.id;
  return typeof id === "number" || typeof id === "string" ? id : undefined;
};

/**
 * `next`, sharing with `before` everything in it that says the same.
 * When nothing changed at all, it is `before` itself.
 */
export function keepSame<T>(before: unknown, next: T): T {
  if (Object.is(before, next)) return next;

  if (Array.isArray(before) && Array.isArray(next)) {
    // Things in a list are matched by what they are known by, so that one added
    // or taken out in the middle does not make everything after it look new.
    let byId: Map<string | number, unknown> | null = null;
    if (before.length > 0 && idOf(before[0]) !== undefined) {
      byId = new Map();
      for (const item of before) {
        const id = idOf(item);
        if (id === undefined || byId.has(id)) {
          byId = null;
          break;
        }
        byId.set(id, item);
      }
    }
    let same = before.length === next.length;
    const out: unknown[] = new Array(next.length);
    for (let i = 0; i < next.length; i++) {
      const id = byId ? idOf(next[i]) : undefined;
      const old: unknown = id !== undefined && byId?.has(id) ? byId.get(id) : before[i];
      out[i] = keepSame(old, next[i]);
      if (out[i] !== before[i]) same = false;
    }
    return (same ? before : out) as T;
  }

  if (isPlain(before) && isPlain(next)) {
    const keys = Object.keys(next);
    let same = keys.length === Object.keys(before).length;
    const out: Plain = {};
    for (const key of keys) {
      const kept = keepSame(before[key], next[key]);
      out[key] = kept;
      if (!Object.hasOwn(before, key) || kept !== before[key]) same = false;
    }
    return (same ? before : out) as T;
  }

  return next;
}

/**
 * How many replies ago a line was written, as far as the screen cares: the
 * newest three are each drawn in their own way, and everything older alike.
 * Counting past that would change every old line each time a reply arrives.
 */
export const OLDEST_AGE = 3;
