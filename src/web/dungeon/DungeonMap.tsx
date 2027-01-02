// The map of a dungeon that the party walks on: a picture drawn many times a second, and over it the bubbles of what
// people say (docs/decisions.md Du1).
//
// Walking happens here and asks the server nothing but to remember where it ended, and what a room that was found looks
// like. A tap walks there, or up to a door or a thing. A finger that drags looks around, and so does
// the mouse with its right button: its left one only walks. Two fingers or the wheel make it larger.

import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type PointerEvent, type Ref } from "react";
import { groundNow, hiddenAt, hiddenNear, inReach, nameFor, placeAt, placesBeside, pressedAt, reaches, roomAt, wayTo, wayToReach, wordFor, type Dungeon, type DungeonView, type Pressed } from "../../shared/dungeon.ts";
import { sameSquare, solidAt, type Square } from "../../shared/rulebook-map.ts";
import { lessMotionNow } from "../comfort.ts";
import { Button } from "../ui.tsx";
import { drawFrame, lightOf, loadPictures, paintDark, paintGround, squaresLit, stoneOf, TILE, type Pictures, type Walker } from "./draw.ts";

/** How long one square takes, in milliseconds. */
const STEP_MS = 190;
/** Pixels to a square: as it opens for a finger and for a mouse, and how far it goes either way. */
const FINGER = 52;
const MOUSE = 64;
const SMALLEST = 20;
const LARGEST = 128;
/** How far a finger may slip and still be a tap, and how far when it is off again at once: a quick one is never a look around. */
const SLIP = 12;
const QUICK_SLIP = 32;
const QUICK_MS = 220;

const clamp = (n: number, low: number, high: number): number => Math.max(low, Math.min(high, n));
type Now = NonNullable<DungeonView["now"]>;

/** Something said over somebody's head. */
export interface Bubble {
  id: string;
  personId: number;
  text: string;
}

export interface MapHandle {
  focus: () => void;
}

/** Everything that moves. It changes many times a second, so none of it is React's. */
interface Moving {
  /** Where everyone stands, or steps to, the player's character first. */
  at: Square[];
  /** Where everyone stepped from, and since when. Null while they stand. */
  step: { from: Square[]; since: number } | null;
  facing: Walker["facing"][];
  way: Square[];
  /** What is done at the end of the way. */
  then: Pressed | null;
  /** The key that is held down. */
  held: Square | null;
  camera: { x: number; y: number; cell: number } | null;
  /** Whether the map goes along with the party. A drag stops it, the next step starts it again. */
  along: boolean;
  /** How many things are on their way to the server. */
  sent: number;
  /** They have come where somebody may be waiting, and stand still until the server has said so. */
  waits: boolean;
}

const idOf = (p: Pressed): string => (p.kind === "door" ? p.door.id : p.kind === "trap" ? p.trap.id : p.thing.id);

/** Somebody on the ground, for as long as they are. */
const LIES: NonNullable<Walker["does"]> = { what: "fall", part: 1 };

type Side = "over" | "right" | "left" | "under";
const SIDES: readonly Side[] = ["over", "right", "left", "under"];

/**
 * Puts each bubble beside whoever says it: over their head where that hides nobody, and otherwise where it hides the
 * least of the party and of the other bubbles. It stays on the side it is on until that is clearly worse than another.
 */
function placeBubbles(all: readonly HTMLElement[], party: readonly { id: number; x: number; y: number; cell: number }[], w: number, h: number): void {
  type Rect = [left: number, top: number, right: number, bottom: number];
  const shared = (a: Rect, b: Rect): number => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const bodies: Rect[] = party.map((p) => [p.x - p.cell * 0.45, p.y - p.cell * 1.5, p.x + p.cell * 0.45, p.y - p.cell * 0.1]);
  const laid: Rect[] = [];
  for (const el of all) {
    const p = party.find((x) => x.id === Number(el.dataset.person));
    if (!p) continue;
    const [bw, bh] = [el.offsetWidth, el.offsetHeight];
    const at: Record<Side, [number, number]> = {
      over: [p.x - bw / 2, p.y - p.cell * 1.65 - bh],
      right: [p.x + p.cell * 0.65, p.y - p.cell - bh / 2],
      left: [p.x - p.cell * 0.65 - bw, p.y - p.cell - bh / 2],
      under: [p.x - bw / 2, p.y + p.cell * 0.15],
    };
    const tries = SIDES.map((side, i) => {
      const x = clamp(at[side][0], 4, Math.max(4, w - bw - 4));
      const y = clamp(at[side][1], 4, Math.max(4, h - bh - 4));
      const r: Rect = [x, y, x + bw, y + bh];
      const hides = [...bodies, ...laid].reduce((n, b) => n + shared(r, b), 0);
      return { side, r, cost: hides + i * 40 - (el.dataset.side === side ? p.cell * p.cell * 0.3 : 0) };
    });
    const best = tries.reduce((a, b) => (b.cost < a.cost ? b : a));
    laid.push(best.r);
    if (el.dataset.side !== best.side) el.dataset.side = best.side;
    el.style.transform = `translate(${Math.round(best.r[0])}px, ${Math.round(best.r[1])}px)`;
    // The point of it is at whoever speaks, also where the edge of the window has pushed it along.
    el.style.setProperty("--point", `${Math.round(best.side === "over" || best.side === "under" ? clamp(p.x - best.r[0], 12, bw - 12) : clamp(p.y - p.cell - best.r[1], 12, bh - 12))}px`);
  }
}

const facingOf = (from: Square, to: Square, was: Walker["facing"]): Walker["facing"] => (to.x > from.x ? 1 : to.x < from.x ? 3 : to.y > from.y ? 0 : to.y < from.y ? 2 : was);

export function DungeonMap({
  ref,
  d,
  now,
  still,
  bubbles,
  onBubble,
  onMove,
  onUse,
  onSearch,
  onTold,
  onLeave,
}: {
  ref?: Ref<MapHandle>;
  d: Dungeon;
  now: Now;
  /** Nobody walks: somebody is talking, or a fight is on. */
  still: boolean;
  bubbles: readonly Bubble[];
  onBubble: (b: Bubble) => void;
  /** False when the server would not have it. */
  onMove: (to: Square) => Promise<boolean>;
  onUse: (id: string) => Promise<boolean>;
  onSearch: () => Promise<boolean>;
  /** Something the screen can say by itself: a door that is locked, or a thing looked at before. */
  onTold: (text: string) => void;
  onLeave: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [pictures, setPictures] = useState<Pictures | null>(null);
  const [failed, setFailed] = useState("");
  /** Where the player's character stands, for the button. Everything else about walking stays out of React. */
  const [stands, setStands] = useState<Square>(now.at);
  const [walking, setWalking] = useState(false);
  const overs = useRef(new Map<string, HTMLButtonElement>());

  const live = useRef({ now, still, onMove, onUse, onTold, onLeave });
  live.current = { now, still, onMove, onUse, onTold, onLeave };
  const placed = (at: Square): Square[] => [at, ...placesBeside(groundNow(d, now), at, now.walks.length - 1)];
  const m = useRef<Moving | null>(null);
  m.current ??= { at: placed(now.at), step: null, facing: now.walks.map(() => 0 as const), way: [], then: null, held: null, camera: null, along: true, sent: 0, waits: false };

  const looks = [...now.walks.map((w) => w.figure), ...now.foes.map((f) => f.look)];
  const figures = [...new Set(looks)].sort().join(" ");
  useEffect(() => {
    let gone = false;
    loadPictures(d, looks, now.foes.some((f) => f.down) || now.walks.some((w) => w.down)).then(
      (p) => !gone && setPictures(p),
      () => !gone && setFailed("The pictures of the dungeon could not be loaded."),
    );
    return () => void (gone = true);
    // The names of the figures say when others are needed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [figures, now.foes.length]);

  // ---- walking ----------------------------------------------------------------------------

  /** One at a time and in order, so that the server is never asked about a place it has not heard of. */
  const line = useRef<Promise<unknown>>(Promise.resolve());
  const send = useCallback((ask: () => Promise<boolean>): void => {
    m.current!.sent += 1;
    line.current = line.current.then(ask).then((ok) => {
      const g = m.current!;
      g.sent -= 1;
      g.waits = false;
      // It would not have it: everyone goes back to where the server has them.
      if (!ok) putAt(live.current.now.at);
    });
  }, []);
  function putAt(at: Square): void {
    const g = m.current!;
    g.at = [at, ...placesBeside(groundNow(d, live.current.now), at, live.current.now.walks.length - 1)];
    [g.step, g.way, g.then, g.along] = [null, [], null, true];
    setStands(at);
    setWalking(false);
  }

  // Undo, or another device, put the party somewhere else.
  const { x: atX, y: atY } = now.at;
  useEffect(() => {
    const g = m.current!;
    if (g.sent === 0 && !g.step && g.way.length === 0 && !sameSquare(g.at[0]!, { x: atX, y: atY })) putAt({ x: atX, y: atY });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [atX, atY, now.open.length]);

  // A trap was seen, or went off: everyone stops where the server has them, and wherever they were going is forgotten.
  const traps = now.noticed.length + now.sprung.length;
  const knew = useRef(traps);
  useEffect(() => {
    if (traps > knew.current) {
      // Also a key that is held down: it has to be pressed anew.
      m.current!.held = null;
      putAt({ x: atX, y: atY });
    }
    knew.current = traps;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [traps]);

  const press = useCallback((p: Pressed): void => {
    const { now: run } = live.current;
    if (p.kind === "door") {
      if (p.door.needs && !run.has.includes(p.door.needs)) live.current.onTold(p.door.shut ?? "It is locked.");
      send(() => live.current.onUse(p.door.id));
    } else if (p.kind === "trap") send(() => live.current.onUse(p.trap.id));
    else if (p.thing.id === d.out) live.current.onLeave();
    else if (run.used.includes(p.thing.id)) live.current.onTold(p.thing.act!.tells);
    else send(() => live.current.onUse(p.thing.id));
  }, [d, send]);

  /** Sets out for a square, or for whatever stands on it. */
  const goTo = useCallback((s: Square): void => {
    const g = m.current!;
    if (live.current.still) return;
    const ground = groundNow(d, live.current.now);
    const from = g.at[0]!;
    const p = pressedAt(d, live.current.now, s);
    const way = p ? wayToReach(ground, from, p) : solidAt(ground, s) ? null : wayTo(ground, from, s);
    if (way === null) return;
    // Nobody is told of a place they have not seen: a tap into the dark goes nowhere.
    const room = roomAt(d, s);
    if (room && !live.current.now.rooms.includes(room.id) && !d.ways.some((w) => w.joins.includes(room.id) && w.joins.some((j) => live.current.now.rooms.includes(j)))) return;
    [g.way, g.then, g.along] = [way, p, true];
    if (way.length === 0 && !g.step && p) {
      g.then = null;
      press(p);
    }
  }, [d, press]);

  const act = useCallback((): void => {
    const g = m.current!;
    if (live.current.still || g.step) return;
    const p = inReach(d, live.current.now, g.at[0]!);
    if (p) press(p);
  }, [d, press]);

  // ---- the keys ---------------------------------------------------------------------------

  useEffect(() => {
    const by: Record<string, Square> = { ArrowLeft: { x: -1, y: 0 }, a: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, d: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, w: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 }, s: { x: 0, y: 1 } };
    const keyOf = (e: KeyboardEvent): string => (e.key.length === 1 ? e.key.toLowerCase() : e.key);
    const down = (e: KeyboardEvent): void => {
      const on = e.target as Element | null;
      if (e.ctrlKey || e.metaKey || e.altKey || on?.closest("input, textarea, select, [role=dialog]")) return;
      const key = keyOf(e);
      if (by[key]) {
        e.preventDefault();
        const g = m.current!;
        if (e.repeat && !g.held) return;
        [g.held, g.way, g.then] = [by[key], [], null];
      } else if (key === "e" || (key === "Enter" && on === canvas.current)) {
        e.preventDefault();
        if (!e.repeat) act();
      }
    };
    const up = (e: KeyboardEvent): void => {
      if (by[keyOf(e)] && m.current!.held === by[keyOf(e)]) m.current!.held = null;
    };
    const away = (): void => void (m.current!.held = null);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", away);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", away);
    };
  }, [act]);
  useImperativeHandle(ref, () => ({ focus: () => canvas.current?.focus({ preventScroll: true }) }), []);

  // ---- the picture ------------------------------------------------------------------------

  const size = useRef({ w: 0, h: 0, px: 1 });
  useLayoutEffect(() => {
    const el = box.current!;
    const look = (): void => {
      const px = Math.min(3, window.devicePixelRatio || 1);
      size.current = { w: el.clientWidth, h: el.clientHeight, px };
      const c = canvas.current!;
      [c.width, c.height] = [Math.round(el.clientWidth * px), Math.round(el.clientHeight * px)];
    };
    look();
    const seen = new ResizeObserver(look);
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  const walks = useRef(now.walks);
  walks.current = now.walks;
  const foes = useRef(now.foes);
  foes.current = now.foes;
  useEffect(() => {
    if (!pictures) return;
    const ground = paintGround(d, pictures[stoneOf(d)]!);
    let asked = 0;
    let lit: { key: string; light: Float32Array; dark: HTMLCanvasElement } = { key: "", light: new Float32Array(0), dark: ground };
    let shown = "";
    /** Rooms whose finding is on its way to the server. */
    const told = new Set<string>();
    /** Traps the server was asked about, which nobody saw. */
    const missed = new Set<string>();

    const walk = (ms: number): void => {
      const g = m.current!;
      const { now: run, still: waits } = live.current;
      if (g.step && ms - g.step.since >= STEP_MS) {
        const ended = g.step.since + STEP_MS;
        g.step = null;
        const here = g.at[0]!;
        const room = roomAt(d, here);
        const found = room !== undefined && !run.rooms.includes(room.id) && !told.has(room.id);
        const goesOn = g.way.length > 0 || (g.held !== null && !solidAt(groundNow(d, run), { x: here.x + g.held.x, y: here.y + g.held.y }));
        if (found) told.add(room.id);
        // Enemies may be in there, and only the server knows: nobody goes on until it has answered.
        g.waits = room !== undefined && d.foes.some((f) => f.room === room.id) && (found || !run.met.includes(room.id) || foes.current.some((f) => !f.down && roomAt(d, f)?.id === room.id));
        // The same with a trap nobody has seen: the server knows who sees it, and whether it goes off.
        const unseen = hiddenNear(d, run, here).filter((t) => !missed.has(t.id));
        unseen.forEach((t) => missed.add(t.id));
        if (unseen.length > 0 || hiddenAt(d, run, here)) g.waits = true;
        if (found || g.waits || !goesOn || waits) send(() => live.current.onMove(here));
        if (!goesOn || waits) {
          setStands(here);
          setWalking(false);
          const p = g.then;
          [g.then, g.way] = [null, waits ? [] : g.way];
          if (p && !waits && reaches(p, here)) press(p);
          return;
        }
        if (g.waits) return;
        begin(ended);
      } else if (!g.step && !waits && !g.waits && (g.way.length > 0 || g.held)) begin(ms);
    };
    const begin = (since: number): void => {
      const g = m.current!;
      const from = g.at;
      const next = g.way.shift() ?? (g.held ? { x: from[0]!.x + g.held.x, y: from[0]!.y + g.held.y } : null);
      if (!next) return;
      g.along = true;
      if (solidAt(groundNow(d, live.current.now), next)) {
        // A key into a wall only turns them.
        g.facing[0] = facingOf(from[0]!, next, g.facing[0]!);
        g.way = [];
        return;
      }
      // Each steps to where the one in front of them stood.
      g.at = [next, ...from.slice(0, -1)];
      g.facing = g.at.map((to, i) => facingOf(from[i]!, to, g.facing[i] ?? 0));
      g.step = { from, since };
      setWalking(true);
    };

    const frame = (ms: number): void => {
      asked = requestAnimationFrame(frame);
      walk(ms);
      const g = m.current!;
      const { now: run } = live.current;
      const { w, h, px } = size.current;
      const c = canvas.current?.getContext("2d");
      if (!c || w === 0) return;
      const part = g.step ? clamp((ms - g.step.since) / STEP_MS, 0, 1) : 1;
      const walkers: Walker[] = walks.current.map((who, i) => {
        const to = g.at[i] ?? g.at[0]!;
        const from = g.step?.from[i] ?? to;
        return { personId: who.personId, look: who.figure, x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part, facing: g.facing[i] ?? 0, walking: g.step !== null && !sameSquare(from, to), ...(who.down ? { does: LIES } : {}) };
      });
      // Whoever is down is carried along, and is seen only where nobody else is left to be.
      const seen = [...walkers.filter((x, i) => i === 0 || !x.does), ...foes.current.map((f): Walker => ({ personId: f.personId, look: f.look, x: f.x, y: f.y, facing: 0, walking: false, ...(f.down ? { does: LIES } : {}) }))];
      const lead = walkers[0]!;

      // The camera: it goes along with whoever is played, and stops where the map does. It opens where it belongs.
      const opens = g.camera === null;
      g.camera ??= { x: lead.x + 0.5, y: lead.y + 0.5, cell: window.matchMedia("(pointer: coarse)").matches ? FINGER : MOUSE };
      const v = g.camera;
      const fit = (mid: number, all: number, long: number): number => (all <= long ? all / 2 : clamp(mid, long / 2, all - long / 2));
      const less = lessMotionNow();
      if (g.along) {
        const [x, y] = [fit(lead.x + 0.5, d.wide, w / v.cell), fit(lead.y + 0.5, d.high, h / v.cell)];
        const near = opens || less || Math.hypot(x - v.x, y - v.y) > 12 ? 1 : 0.14;
        v.x += (x - v.x) * near;
        v.y += (y - v.y) * near;
      }

      const here = roomAt(d, { x: Math.round(lead.x), y: Math.round(lead.y) })?.id;
      const key = `${here}/${run.rooms.join()}/${run.open.join()}`;
      if (key !== lit.key) {
        const light = lightOf(d, run, here);
        lit = { key, light, dark: paintDark(d, light) };
      }
      const reach = g.step ? null : inReach(d, run, g.at[0]!);
      const k = (v.cell / TILE) * px;
      const [left, top] = [Math.round((w * px) / 2 - v.x * TILE * k), Math.round((h * px) / 2 - v.y * TILE * k)];
      // Nothing flickers and nobody moves: the same picture is not drawn again.
      const same = `${key}/${run.noticed.length}/${run.sprung.length}/${run.safe.length}/${left}/${top}/${k}/${w}/${h}/${run.used.length}/${JSON.stringify(seen)}/${g.way.length}`;
      if (!less || g.step || same !== shown) {
        shown = same;
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.fillStyle = "#07080c";
        c.fillRect(0, 0, w * px, h * px);
        c.setTransform(k, 0, 0, k, left, top);
        const near = reach && !(reach.kind === "thing" && run.used.includes(reach.thing.id)) ? squaresLit(d, idOf(reach)) : [];
        drawFrame(c, { d, run, pictures, ground, dark: lit.dark, light: lit.light, walkers: seen, near, goal: g.way.at(-1) ?? null, ms, still: less });
      }

      placeBubbles([...overs.current.values()], walkers.map((x) => ({ id: x.personId, x: w / 2 + (x.x + 0.5 - v.x) * v.cell, y: h / 2 + (x.y + 1 - v.y) * v.cell, cell: v.cell })), w, h);
    };
    asked = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(asked);
  }, [d, pictures, press, send]);

  // ---- fingers and the mouse ----------------------------------------------------------------

  const fingers = useRef(new Map<number, { x: number; y: number }>());
  /** Where and when the first finger came down, and what the map showed then. */
  const from = useRef({ x: 0, y: 0, ms: 0, camera: null as Moving["camera"], along: true });
  const slipped = useRef(false);
  const several = useRef(false);
  const spotOf = (e: { clientX: number; clientY: number }): { x: number; y: number } => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  /** Larger or smaller, with the place under the finger staying under it. */
  const zoom = useCallback((times: number, p?: { x: number; y: number }): void => {
    const v = m.current!.camera;
    if (!v) return;
    const { w, h } = size.current;
    const cell = clamp(v.cell * times, SMALLEST, LARGEST);
    if (p && !m.current!.along) {
      v.x += (p.x - w / 2) * (1 / v.cell - 1 / cell);
      v.y += (p.y - h / 2) * (1 / v.cell - 1 / cell);
    }
    v.cell = cell;
  }, []);
  useEffect(() => {
    const el = canvas.current!;
    const wheel = (e: WheelEvent): void => {
      e.preventDefault();
      zoom(Math.exp(-clamp(e.deltaY, -120, 120) / 600), spotOf(e));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [zoom]);
  const onDown = (e: PointerEvent<HTMLCanvasElement>): void => {
    if (e.button !== 0 && !(e.pointerType === "mouse" && e.button === 2)) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId, spotOf(e));
    several.current = fingers.current.size > 1;
    slipped.current = several.current;
    if (fingers.current.size === 1) from.current = { ...spotOf(e), ms: e.timeStamp, camera: m.current!.camera && { ...m.current!.camera }, along: m.current!.along };
  };
  const onDrag = (e: PointerEvent): void => {
    const was = fingers.current.get(e.pointerId);
    const v = m.current!.camera;
    if (!was || !v) return;
    // The mouse's left button only walks, wherever it slips to.
    if (e.pointerType === "mouse" && !(e.buttons & 2)) return;
    const p = spotOf(e);
    if (!slipped.current && Math.hypot(p.x - from.current.x, p.y - from.current.y) < SLIP) return;
    const start = slipped.current ? was : from.current;
    slipped.current = true;
    m.current!.along = false;
    const other = [...fingers.current].find(([id]) => id !== e.pointerId)?.[1];
    fingers.current.set(e.pointerId, p);
    const share = other ? 2 : 1;
    v.x = clamp(v.x - (p.x - start.x) / share / v.cell, 0, d.wide);
    v.y = clamp(v.y - (p.y - start.y) / share / v.cell, 0, d.high);
    if (other) zoom(Math.hypot(p.x - other.x, p.y - other.y) / Math.max(1, Math.hypot(was.x - other.x, was.y - other.y)), { x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 });
  };
  const onUp = (e: PointerEvent): void => {
    const was = fingers.current.delete(e.pointerId);
    const g = m.current!;
    if (!was || e.button === 2 || fingers.current.size > 0 || !g.camera) return;
    let p = spotOf(e);
    const { ms, camera, along, ...began } = from.current;
    if (slipped.current) {
      if (several.current || e.timeStamp - ms > QUICK_MS || Math.hypot(p.x - began.x, p.y - began.y) > QUICK_SLIP) return;
      // A quick tap that slipped: what it pulled along goes back, and it counts where it came down.
      p = began;
      if (camera) [g.camera, g.along] = [camera, along];
    } else if (e.pointerType === "mouse") p = began;
    const v = g.camera;
    const { w, h } = size.current;
    goTo({ x: Math.floor(v.x + (p.x - w / 2) / v.cell), y: Math.floor(v.y + (p.y - h / 2) / v.cell) });
  };
  const onCancel = (e: PointerEvent): void => {
    fingers.current.delete(e.pointerId);
    slipped.current = true;
  };

  const near = walking ? null : inReach(d, now, stands);
  return (
    <div className="dungeon-map" ref={box} data-dungeon-at={`${stands.x},${stands.y}`} data-walking={walking ? "" : undefined} data-ready={pictures ? "" : undefined}>
      <canvas
        ref={canvas}
        tabIndex={0}
        role="application"
        aria-label={`The map of ${d.name}. You are in ${roomAt(d, stands)?.name ?? "a passage"}. Arrow keys walk, and E uses what is beside you.`}
        onPointerDown={onDown}
        onPointerMove={onDrag}
        onPointerUp={onUp}
        onPointerCancel={onCancel}
        onContextMenu={(e) => e.preventDefault()}
      />
      {failed && <p className="dungeon-failed">{failed}</p>}
      {bubbles.map((b) => (
        <button
          key={b.id}
          type="button"
          className="dungeon-bubble"
          data-person={b.personId}
          data-bubble={b.id}
          ref={(el) => {
            if (el) overs.current.set(b.id, el);
            return () => void overs.current.delete(b.id);
          }}
          onClick={() => onBubble(b)}
        >
          <b>{now.walks.find((w) => w.personId === b.personId)?.name.split(" ")[0]}</b> {b.text}
        </button>
      ))}
      <div className="dungeon-size">
        <button type="button" aria-label="Larger" onClick={() => zoom(1.25)}>
          +
        </button>
        <button type="button" aria-label="Smaller" onClick={() => zoom(0.8)}>
          {"\u2212"}
        </button>
      </div>
      {!walking && !still && !now.walks[0]?.down && !now.searched.includes(placeAt(d, stands)) && (
        <div className="dungeon-search">
          <Button small onClick={() => send(onSearch)}>
            Search for traps
          </Button>
        </div>
      )}
      {near && !still && (
        <div className="dungeon-act">
          <Button look="primary" onClick={act} data-dungeon-act={idOf(near)}>
            {wordFor(d, near)}: {nameFor(near)}
          </Button>
        </div>
      )}
    </div>
  );
}
