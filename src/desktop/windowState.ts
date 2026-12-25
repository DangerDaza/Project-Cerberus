// The window comes back where it was left, as long as that place still exists.

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WindowState {
  box: Box | null;
  maximized: boolean;
}

export const DEFAULT_SIZE = { width: 1280, height: 860 };
export const SMALLEST = { width: 420, height: 520 };
/** How much of the window must still be on a screen for its old place to be used. */
const MUST_SHOW = 120;

const whole = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export function parseState(text: string | null | undefined): WindowState {
  try {
    const raw = JSON.parse(text ?? "") as { box?: Partial<Box> | null; maximized?: unknown } | null;
    const b = raw?.box;
    const box =
      b && whole(b.x) && whole(b.y) && whole(b.width) && whole(b.height)
        ? { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) }
        : null;
    return { box, maximized: raw?.maximized === true };
  } catch {
    return { box: null, maximized: false };
  }
}

function overlap(a: Box, b: Box): { width: number; height: number } {
  return {
    width: Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x),
    height: Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y),
  };
}

/**
 * Where to open the window. `screens` are the usable areas of the screens
 * that are plugged in now. A saved place that no longer shows on any of them
 * (a second screen was unplugged) is dropped, and the window opens in the
 * middle of the main screen at its usual size.
 */
export function placeOn(state: WindowState, screens: Box[]): { x?: number; y?: number; width: number; height: number } {
  const first = screens[0];
  const fit = (size: { width: number; height: number }, screen: Box | undefined): { width: number; height: number } => ({
    width: Math.max(SMALLEST.width, Math.min(size.width, screen?.width ?? size.width)),
    height: Math.max(SMALLEST.height, Math.min(size.height, screen?.height ?? size.height)),
  });

  const box = state.box;
  if (box) {
    const home = screens.find((s) => {
      const o = overlap(box, s);
      return o.width >= Math.min(MUST_SHOW, box.width) && o.height >= Math.min(MUST_SHOW, box.height);
    });
    if (home) return { x: box.x, y: box.y, ...fit(box, home) };
  }
  return fit(DEFAULT_SIZE, first);
}
