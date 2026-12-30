// A panel that waits beyond the right edge of a phone's screen: a finger that
// goes to the left brings it in, one that goes to the right puts it away, and
// it goes along under the finger. A button can do both as well.
//
// Finger only: a mouse has the button. On something that a finger already
// drags (a map), a swipe counts only where it begins close to the right edge.

import { useCallback, useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";

/** How far a finger goes before it is one or the other: a swipe, or something else. */
const SLOP = 10;
/** How close to the right edge a swipe begins on something that is dragged. Wider than the strip a phone keeps for its own Back. */
export const EDGE = 64;
/** Faster than this, in pixels to a millisecond, a swipe counts however short it was. */
const QUICK = 0.4;
/** As long as the panel takes to slide (styles.css), and a little more. */
const SLIDE_MS = 260;

/** Whether a finger that has gone this far swipes in the direction that would do something. Null: too early to say. */
export function swipes(open: boolean, dx: number, dy: number): boolean | null {
  if (Math.hypot(dx, dy) < SLOP) return null;
  return Math.abs(dx) > Math.abs(dy) * 1.2 && (open ? dx > 0 : dx < 0);
}

/** Whether the panel is open once the finger is lifted: a quick one decides by its direction, a slow one by how far it went. */
export function endsOpen(open: boolean, dx: number, speed: number, width: number): boolean {
  if (Math.abs(speed) > QUICK) return speed < 0;
  return Math.abs(dx) > width / 3 ? dx < 0 : open;
}

/** Whether a finger here slides something sideways already, such as a row of cards that runs off the screen. */
function slidesItself(from: Element, root: Element): boolean {
  for (let el: Element | null = from; el && el !== root; el = el.parentElement)
    if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true;
  return false;
}

interface Swipe {
  id: number;
  x: number;
  y: number;
  /** The last place and moment, for how fast it goes. */
  lastX: number;
  lastAt: number;
  speed: number;
  taken: boolean;
}

export interface SidePanel {
  open: boolean;
  /** Open, or on its way in or out: what is in it has to be drawn. */
  near: boolean;
  setOpen: (open: boolean) => void;
  /** True while a finger may be, or is, swiping: whatever it is on leaves it alone. */
  swiping: RefObject<boolean>;
  /** For the element that holds both the page and the panel. */
  hands: Record<"onPointerDownCapture" | "onPointerMoveCapture" | "onPointerUpCapture" | "onPointerCancelCapture", (e: PointerEvent<HTMLElement>) => void>;
}

/** `usable`: whether there is a panel to bring in just now. `dragged` finds what a finger drags already. */
export function useSidePanel(panel: RefObject<HTMLElement | null>, usable: () => boolean, dragged: string): SidePanel {
  const [open, setOpen] = useState(false);
  const [near, setNear] = useState(false);
  const swiping = useRef(false);
  const swipe = useRef<Swipe | null>(null);

  useEffect(() => {
    if (open) {
      setNear(true);
      return;
    }
    if (!near) return;
    const timer = window.setTimeout(() => !swipe.current && setNear(false), SLIDE_MS);
    return () => window.clearTimeout(timer);
  }, [open, near]);

  /** The finger is done with it: the panel slides the rest of the way by itself. */
  const letGo = useCallback((): void => {
    swipe.current = null;
    swiping.current = false;
    const el = panel.current;
    if (!el) return;
    el.removeAttribute("data-swiped");
    el.style.transform = "";
  }, [panel]);

  const onPointerDownCapture = (e: PointerEvent<HTMLElement>): void => {
    // A second finger makes it something else.
    if (swipe.current) return letGo();
    if (e.pointerType !== "touch" || !e.isPrimary || !usable() || !(e.target instanceof Element)) return;
    if (e.target.closest("input, textarea, select") || slidesItself(e.target, e.currentTarget)) return;
    const onDragged = !open && !!e.target.closest(dragged);
    if (onDragged && e.clientX < window.innerWidth - EDGE) return;
    swipe.current = { id: e.pointerId, x: e.clientX, y: e.clientY, lastX: e.clientX, lastAt: e.timeStamp, speed: 0, taken: false };
    swiping.current = true;
  };
  const onPointerMoveCapture = (e: PointerEvent<HTMLElement>): void => {
    const s = swipe.current;
    if (!s || e.pointerId !== s.id) return;
    const dx = e.clientX - s.x;
    if (!s.taken) {
      const is = swipes(open, dx, e.clientY - s.y);
      if (is === null) return;
      if (!is) return letGo();
      s.taken = true;
      setNear(true);
      panel.current?.setAttribute("data-swiped", "");
    }
    const passed = e.timeStamp - s.lastAt;
    if (passed > 0) s.speed = (e.clientX - s.lastX) / passed;
    s.lastX = e.clientX;
    s.lastAt = e.timeStamp;
    const wide = panel.current?.offsetWidth ?? window.innerWidth;
    if (panel.current) panel.current.style.transform = `translateX(${Math.max(0, Math.min(wide, (open ? 0 : wide) + dx))}px)`;
  };
  const onPointerUpCapture = (e: PointerEvent<HTMLElement>): void => {
    const s = swipe.current;
    if (!s || e.pointerId !== s.id) return;
    // A finger that rested before it was lifted was not quick.
    const speed = e.timeStamp - s.lastAt > 100 ? 0 : s.speed;
    if (s.taken) setOpen(endsOpen(open, e.clientX - s.x, speed, panel.current?.offsetWidth ?? window.innerWidth));
    letGo();
  };
  const onPointerCancelCapture = (e: PointerEvent<HTMLElement>): void => {
    if (e.pointerId === swipe.current?.id) letGo();
  };
  return { open, near, setOpen, swiping, hands: { onPointerDownCapture, onPointerMoveCapture, onPointerUpCapture, onPointerCancelCapture } };
}
