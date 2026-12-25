// Where you left off: the words, and when they are worth saying. Pure, so it
// can be tested without a page.

/** Hours away before a story says where it was left. Less than this is the same sitting. */
export const AWAY_HOURS = 6;

/** How much of a scene's account is shown before it is cut. The whole of it is on the Memory page. */
export const MOST_ACCOUNT = 700;

/** How much of your own last line is shown. */
export const MOST_LINE = 160;

/**
 * How long ago the story was last written in, in the words that follow "You
 * were last here": "8 hours ago", "a day ago", "3 days ago", "2 weeks ago",
 * "5 months ago". Null when it was not long enough ago to say, or when the
 * time cannot be read.
 */
export function awayWords(at: string, now: number): string | null {
  const then = Date.parse(at);
  if (Number.isNaN(then)) return null;
  const hours = Math.floor((now - then) / 3_600_000);
  if (hours < AWAY_HOURS) return null;
  if (hours < 24) return `${hours} hours ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "a day ago";
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.floor(days / 7)} weeks ago`;
  if (days < 365) return `${Math.floor(days / 30)} months ago`;
  const years = Math.floor(days / 365);
  return years === 1 ? "a year ago" : `${years} years ago`;
}

/**
 * Words cut to a length without breaking one in half: at the end of a
 * sentence when one ends in the last third, otherwise at a space, with "…"
 * to show there is more. Short enough words come back as they are.
 */
export function cutTo(text: string, most: number): string {
  const whole = text.trim().replace(/\s+/g, " ");
  if (whole.length <= most) return whole;
  const head = whole.slice(0, most);
  const stop = Math.max(head.lastIndexOf(". "), head.lastIndexOf("! "), head.lastIndexOf("? "));
  if (stop >= most * (2 / 3)) return head.slice(0, stop + 1);
  const space = head.lastIndexOf(" ");
  return `${(space > 0 ? head.slice(0, space) : head).replace(/[,;:]$/, "")}…`;
}

/** The newest line the player wrote that is still in the story, or nothing. */
export function lastOwnLine(messages: readonly { role: string; text: string }[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]!;
    if (m.role === "player" && m.text.trim()) return cutTo(m.text, MOST_LINE);
  }
  return "";
}
