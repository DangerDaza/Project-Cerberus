// Small helpers the screens share.

/** A steady colour for a name, so the same person always looks the same. */
export function hueOf(name: string): number {
  let h = 0;
  for (const ch of name.trim().toLowerCase()) h = (h * 31 + ch.codePointAt(0)!) % 360;
  return h;
}

/** Up to two letters to stand in for a portrait. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const first = [...words[0]!][0] ?? "";
  const last = words.length > 1 ? ([...words.at(-1)!][0] ?? "") : "";
  return (first + last).toUpperCase();
}

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

/** "0.4 s", "12.3 s", "1 min 5 s". */
export function seconds(ms: number): string {
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  const m = Math.floor(ms / 60_000);
  const s = Math.round((ms % 60_000) / 1000);
  return s === 0 ? `${m} min` : `${m} min ${s} s`;
}

export function count(n: number): string {
  return n.toLocaleString("en-GB");
}

/** A cost small enough that cents would round to nothing still shows as something. */
export function dollars(usd: number): string {
  if (usd === 0) return "$0";
  if (usd < 0.0001) return "under $0.0001";
  if (usd < 0.1) return `$${usd.toFixed(4)}`;
  return `$${usd.toFixed(2)}`;
}

/** "just now", "5 minutes ago", "yesterday", "12 March". */
export function ago(iso: string | null): string {
  if (!iso) return "never";
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return "";
  const mins = Math.round((Date.now() - then.getTime()) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return mins === 1 ? "a minute ago" : `${mins} minutes ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return hours === 1 ? "an hour ago" : `${hours} hours ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return then.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: then.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
  });
}

/** True for "YYYY-MM-DDTHH:MM", the form the date picker writes. */
export function isPickerTime(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value);
}

/**
 * Makes a box as tall as its words. To be measured it is folded to nothing for
 * a moment, which would pull whatever scrolls around it up: that is put back
 * where it was, so typing never moves the page.
 */
export function fitHeight(box: HTMLTextAreaElement, extra = 0): void {
  const held: [HTMLElement, number][] = [];
  for (let el = box.parentElement; el; el = el.parentElement) if (el.scrollTop > 0) held.push([el, el.scrollTop]);
  box.style.height = "auto";
  box.style.height = `${box.scrollHeight + extra}px`;
  for (const [el, top] of held) if (el.scrollTop !== top) el.scrollTop = top;
}
