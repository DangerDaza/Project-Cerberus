// Where the guide was opened from, so that it can offer the way back.

let before = "";

/** Told of every page the app goes to. The guide's own pages are not remembered. */
export function notePlace(hash: string): void {
  if (!/^#\/guide(\/|$)/.test(hash)) before = hash;
}

/** The page that was up before the guide: an address, or nothing when the guide was the first page opened. */
export function placeBefore(): string {
  return before;
}
