// Where the guide and Settings were opened from, so that both can offer the way back.

let before = "";
let beforeSettings = "";

/** Told of every page the app goes to. The guide's own pages are not remembered, nor are those of Settings as the place before it. */
export function notePlace(hash: string): void {
  if (/^#\/guide(\/|$)/.test(hash)) return;
  before = hash;
  // The front page has no address of its own when the app opens on it: it is remembered by the one that leads to it.
  if (!/^#\/settings(\/|$)/.test(hash)) beforeSettings = hash === "" || hash === "#" ? "#/front" : hash;
}

/** The page that was up before the guide: an address, or nothing when the guide was the first page opened. */
export function placeBefore(): string {
  return before;
}

/** The story Settings was opened from, or nothing when it was opened from anywhere else. */
export function storyBefore(): { worldId: string; storyId: number } | null {
  const found = /^#\/world\/([^/]+)\/story\/(\d+)(\/|$)/.exec(beforeSettings);
  return found ? { worldId: decodeURIComponent(found[1]!), storyId: Number(found[2]) } : null;
}

/** The page Settings was opened from: an address, or nothing when Settings was the first page opened. */
export function placeBeforeSettings(): string {
  return beforeSettings;
}
