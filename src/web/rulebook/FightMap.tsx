// The map of a fight: the ground, everyone's place on it, and what a press on
// a square or on somebody would do. It only draws and hears; what is pressed
// is the fight screen's to know, and every rule is in src/shared/rulebook-board.ts.
//
// A finger moves the map and two make it larger or smaller; on a PC the mouse
// drags it and its wheel does the rest. The map never moves by itself: whoever
// is out of sight has a mark at the edge, and a press on that goes to them.
//
// While a spell's area is being aimed, a press puts it there and a drag slides
// it: a finger anywhere on the map, the mouse on the area itself. Two fingers
// still move the map.

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject } from "react";
import { standOf, type MapView, type Way } from "../../shared/rulebook-board.ts";
import type { Side } from "../../shared/rulebook-fight.ts";
import { STORY_GROUND } from "../../shared/rulebook-ground-make.ts";
import { GROUNDS, groundOf } from "../../shared/rulebook-grounds.ts";
import { LIGHTS, LIGHT_NAME, LIGHT_SAYS, lightHere, lightLine, type LightPick, type LightView } from "../../shared/rulebook-lit.ts";
import { heightOf, overlap, sameSquare, squaresOf, terrainAt, widthOf, wideOf, type Ground, type Square, type Stand } from "../../shared/rulebook-map.ts";
import type { AreaView } from "../../shared/rulebook-zone.ts";
import { asReady, type OwnGround } from "../../shared/rulebook-own-ground.ts";
import { isDungeonGround, type DungeonView } from "../../shared/dungeon.ts";
import { api, messageOf } from "../api.ts";
import { FightGround, looksIn, type Blow } from "../dungeon/FightGround.tsx";
import { Button, Notice, ToldPick } from "../ui.tsx";

/** Somebody on the map, as the screen draws them. */
export interface Token {
  personId: number;
  name: string;
  /** Two or three letters that tell them apart. */
  short: string;
  side: Side;
  turn: boolean;
  down: boolean;
  /** They are what is being aimed at. */
  marked: boolean;
}

/** What a square is lit for. */
export type Lit = "walk" | "dash" | "blink";

const SMALLEST = 20;
const LARGEST = 96;
/** The least a square is drawn at when the map opens: a finger still finds one. */
const FINGER = 38;
/** And where a mouse does the pressing. */
const MOUSE = 26;
/** Whoever is out of sight is marked under the buttons at the top of the map, and never beneath them. */
const UNDER_BUTTONS = 74;
/** How far a press may slip and still be a press, in pixels. */
const SLIP = 9;

/** The letters somebody goes by on a map: "You", "G1" for Goblin 1, and as much of a name as tells it from the others. */
export function shortNames(people: readonly { personId: number; name: string; own: boolean }[]): Map<number, string> {
  const out = new Map<number, string>();
  const plain = people.map((p) => {
    const words = p.name.trim().split(/\s+/);
    const count = /^\d+$/.test(words.at(-1) ?? "") && words.length > 1 ? words.pop()! : "";
    return { ...p, count, words };
  });
  const used = new Set<string>();
  for (const p of plain) {
    const [first = "", ...rest] = p.words;
    const initials = [first, ...rest].map((w) => w[0]?.toUpperCase() ?? "").join("").slice(0, 2);
    // "Goblin Warrior" and "Goblin Warrior 2" are G and G2 to each other: a number is what tells them apart.
    const twin = p.count !== "" || plain.some((o) => o !== p && o.count !== "" && o.words.join(" ") === p.words.join(" "));
    const tries = p.own ? ["You"] : twin ? [`${initials}${p.count || 1}`] : [first.slice(0, 3), initials, first.slice(0, 4)];
    let short = tries.find((t) => t !== "" && !used.has(t)) ?? "";
    for (let n = 2; short === ""; n++) if (!used.has(`${initials}${n}`)) short = `${initials}${n}`;
    used.add(short);
    out.set(p.personId, short);
  }
  return out;
}

/** The ground itself: it changes only when the fight goes to another. */
export const Drawn = memo(function Drawn({ ground }: { ground: Ground }) {
  const all = Array.from({ length: widthOf(ground) * heightOf(ground) }, (_, i) => ({ x: i % widthOf(ground), y: Math.floor(i / widthOf(ground)) }));
  const of = (kind: string): Square[] => all.filter((s) => terrainAt(ground, s) === kind);
  const dots = [[0.22, 0.25], [0.6, 0.2], [0.4, 0.55], [0.8, 0.6], [0.2, 0.8]] as const;
  return (
    <g>
      <path className="map-grid" d={[...Array.from({ length: widthOf(ground) + 1 }, (_, x) => `M${x} 0V${heightOf(ground)}`), ...Array.from({ length: heightOf(ground) + 1 }, (_, y) => `M0 ${y}H${widthOf(ground)}`)].join("")} />
      <path className="map-rough" d={of("~").flatMap((s) => dots.map(([x, y]) => `M${s.x + x} ${s.y + y}h0`)).join("")} />
      <path className="map-water" d={of("w").flatMap((s) => [0.28, 0.72].map((y) => `M${s.x + 0.1} ${s.y + y}q.2 -.16 .4 0t.4 0`)).join("")} data-map-water={of("w").length || undefined} />
      <path className="map-water" d={[...of("D"), ...of("d")].flatMap((s) => [0.2, 0.44, 0.68, 0.92].map((y) => `M${s.x} ${s.y + y}q.25 -.16 .5 0t.5 0`)).join("")} data-map-deep={of("D").length + of("d").length || undefined} />
      {ground.deep && <path className="map-water" d={all.filter((s) => (s.x + s.y * 2) % 5 === 0 && !"#".includes(terrainAt(ground, s))).map((s) => `M${s.x + 0.1} ${s.y + 0.5}q.2 -.16 .4 0t.4 0`).join("")} data-map-under />}
      <path className="map-wall" d={of("#").map((s) => `M${s.x} ${s.y}h1v1h-1z`).join("")} />
      {of("T").map((s) => (
        <circle key={`${s.x},${s.y}`} className="map-tree" cx={s.x + 0.5} cy={s.y + 0.5} r={0.46} />
      ))}
      <path className="map-low" d={of("o").map((s) => `M${s.x + 0.14} ${s.y + 0.14}h.72v.72h-.72zl.72 .72`).join("")} />
    </g>
  );
});

/** The edge round some squares, and the squares themselves. */
function edgeOf(squares: ReadonlySet<string>): string {
  return [...squares]
    .map((key) => key.split(",").map(Number) as [number, number])
    .flatMap(([x, y]) => [
      squares.has(`${x},${y - 1}`) ? "" : `M${x} ${y}h1`,
      squares.has(`${x},${y + 1}`) ? "" : `M${x} ${y + 1}h1`,
      squares.has(`${x - 1},${y}`) ? "" : `M${x} ${y}v1`,
      squares.has(`${x + 1},${y}`) ? "" : `M${x + 1} ${y}v1`,
    ])
    .join("");
}
const fillOf = (squares: Iterable<string>): string => [...squares].map((key) => key.split(",")).map(([x, y]) => `M${x} ${y}h1v1h-1z`).join("");

/** A flame, for a light that lies there and a sphere of fire. */
const BLADE = "M7 -9L8 -5L-1 4L1 6L-1 8L-4 5L-7 8L-9 6L-6 3L-9 0L-7 -2L-5 0L4 -9Z";
const FLAME = "M0 -9C5 -3 6 0 6 3A6 6 0 0 1 -6 3C-6 0 -4 -1 -3 -4C-1 -3 0 -5 0 -9Z";

/** The areas of spells that stay on the ground: hatched where they are Difficult Terrain. */
const Zones = memo(function Zones({ zones }: { zones: readonly AreaView[] }) {
  return (
    <g>
      <defs>
        <pattern id="map-hatch" width="0.3" height="0.3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <path className="map-hatch" d="M0 0V0.3" />
        </pattern>
      </defs>
      {zones.map((z) => (
        <g key={`${z.by}/${z.source}`} data-map-zone={z.source}>
          <path className="map-zone" d={fillOf(z.squares)} />
          {z.rough && <path fill="url(#map-hatch)" d={fillOf(z.squares)} />}
          <path className="map-zone-edge" d={edgeOf(new Set(z.squares))} />
        </g>
      ))}
    </g>
  );
});

/** How light it is: ruled lines over the squares that are dim, and closer ones over those that are dark. Where it is bright there are none. */
const Shade = memo(function Shade({ ground, light }: { ground: Ground; light: LightView }) {
  if (light.pick === "sun" || light.pick === "bright") return null;
  const lit = new Set([...light.bright, ...(light.pick === "dark" ? light.dim : [])]);
  const rest = Array.from({ length: widthOf(ground) * heightOf(ground) }, (_, i) => `${i % widthOf(ground)},${Math.floor(i / widthOf(ground))}`).filter((key) => !lit.has(key));
  return (
    <g data-map-shade={light.pick}>
      <defs>
        <pattern id="map-dusk" width="0.5" height="0.5" patternUnits="userSpaceOnUse">
          <path className="map-rule" d="M0 0.25H0.5" />
        </pattern>
        <pattern id="map-night" width="0.2" height="0.2" patternUnits="userSpaceOnUse">
          <path className="map-rule" d="M0 0.1H0.2" />
        </pattern>
      </defs>
      <path className="map-dusk" fill="url(#map-dusk)" d={fillOf(light.pick === "dim" ? rest : light.dim)} />
      {light.pick === "dark" && <path className="map-night" fill="url(#map-night)" d={fillOf(rest)} />}
    </g>
  );
});

/** The area of a spell that is about to be cast, and how it is put somewhere else. */
export interface Aiming {
  squares: ReadonlySet<string>;
  /** Where it goes: the point it is put on, or goes toward. */
  point: Square;
  /** Beyond its range, or behind something. */
  wrong: boolean;
  /** Left out when it cannot be put anywhere else: it is about its caster. */
  onPoint?: (p: Square) => void;
  /** Whether a press on somebody in it says if it is for them. */
  people: boolean;
}

interface View {
  /** Pixels to a square. */
  cell: number;
  /** The place on the ground that is at the top left of the window. */
  x: number;
  y: number;
}

/** Where on the one that swallowed them each of them is drawn, in halves of it. */
const CORNERS = [[0.6, 0.6], [-0.6, 0.6], [0.6, -0.6], [-0.6, -0.6], [0, 0.8], [0, -0.8]] as const;

/** Two of a size on the same squares, a swarm and whoever it is on: each is drawn smaller, to one side and the other. */
const SHARED = [[-0.42, -0.36], [0.42, 0.36], [0.42, -0.36], [-0.42, 0.36]] as const;

const clamp = (n: number, low: number, high: number): number => Math.max(low, Math.min(high, n));

export function FightMap({
  map,
  tokens,
  focus,
  lit,
  dim,
  way,
  walker,
  spot,
  aim,
  aiming = null,
  struck,
  came,
  blows,
  dungeon,
  onSquare,
  onPerson,
  onEnter,
  leave,
}: {
  map: MapView;
  tokens: readonly Token[];
  /** Whom the map opens on, and whom "Find" goes to. */
  focus: number;
  lit: ReadonlyMap<string, Lit>;
  /** Squares out of reach of what is being aimed. */
  dim: ReadonlySet<string>;
  way: Way | null;
  /** Whoever that way is for. */
  walker: Stand | null;
  /** The square that was pressed. */
  spot: Square | null;
  /** From whom to whom something goes, once somebody is aimed at. */
  aim: { from: Square; to: number } | null;
  aiming?: Aiming | null;
  /** Where the last spell cast went off, when it left nothing there. */
  struck: ReadonlySet<string> | null;
  /** The ways the last to move took. */
  came: readonly (readonly Square[])[];
  /** Every blow of the fight so far. */
  blows: readonly Blow[];
  /** The dungeon they are in, when they are in one. */
  dungeon: DungeonView["now"];
  onSquare: (s: Square) => void;
  onPerson: (personId: number) => void;
  /** The Enter key: does what the button under the map does. */
  onEnter: () => void;
  /** True while a finger is, or may be, bringing in the panel beside the map: the map stays where it is. */
  leave?: RefObject<boolean>;
}) {
  const { ground, stands, inside: swallowed } = map;
  const [wide, high] = [widthOf(ground), heightOf(ground)];
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<View | null>(null);
  const pictured = isDungeonGround(ground) && dungeon !== null;
  const at = view ?? { cell: FINGER, x: 0, y: 0 };
  /** In a dungeon the ground is a picture, and whoever has one in it stands there as themselves. */
  const inside = pictured ? dungeon : null;
  const looks = inside ? looksIn(inside) : null;

  const lying = tokens.flatMap((t) => (t.down ? [t.personId] : [])).join(",");
  const placeOf = useCallback((id: number): { x: number; y: number; r: number } | null => {
    const mid = (s: Stand) => ({ x: s.x + wideOf(s.size) / 2, y: s.y + wideOf(s.size) / 2, r: wideOf(s.size) / 2 });
    const s = stands.find((x) => x.personId === id);
    if (s) {
      const both = stands.filter((x) => sameSquare(x, s) && wideOf(x.size) === wideOf(s.size) && !lying.split(",").includes(String(x.personId)));
      const n = both.length > 1 ? both.indexOf(s) : -1;
      if (n < 0) return mid(s);
      const [c, [dx, dy]] = [mid(s), SHARED[n % SHARED.length]!];
      return { x: c.x + dx * c.r, y: c.y + dy * c.r, r: c.r * 0.62 };
    }
    // Whoever has been swallowed is drawn small, on the one that did it, in a corner of their own.
    const into = swallowed?.find((x) => x.personId === id);
    const by = into && stands.find((x) => x.personId === into.by);
    if (!into || !by) return null;
    const [c, n] = [mid(by), swallowed!.filter((x) => x.by === into.by).indexOf(into)];
    const [dx, dy] = CORNERS[n % CORNERS.length]!;
    return { x: c.x + dx * c.r, y: c.y + dy * c.r, r: Math.max(0.34, c.r * 0.42) };
  }, [stands, swallowed, lying]);
  /** A view with the edge of the ground no farther in than the middle of the window. */
  const kept = useCallback((v: View): View => {
    const [w, h] = [size.w / v.cell, size.h / v.cell];
    return { ...v, x: clamp(v.x, -w / 2, wide - w / 2), y: clamp(v.y, -h / 2, high - h / 2) };
  }, [size, wide, high]);
  const around = useCallback((id: number, cell: number): View => {
    const p = placeOf(id) ?? { x: wide / 2, y: high / 2 };
    // Not past an edge when there is ground to show on the other side.
    const fit = (mid: number, all: number, long: number): number => (all <= long ? (all - long) / 2 : clamp(mid - long / 2, 0, all - long));
    return { cell, x: fit(p.x, wide, size.w / cell), y: fit(p.y, high, size.h / cell) };
  }, [placeOf, size, wide, high]);
  const whole = Math.min(size.w / (wide + 0.3), size.h / (high + 0.3));

  // The window it has. A size that changes leaves the top left where it is, so nothing slides.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const look = (): void => {
      if (el.clientWidth > 0 && el.clientHeight > 0) setSize({ w: el.clientWidth, h: el.clientHeight });
    };
    look();
    const seen = new ResizeObserver(look);
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  // It opens once, on all of the ground where a finger can still find a square, and otherwise on whoever acts.
  const opened = useRef("");
  useLayoutEffect(() => {
    if (size.w === 0 || opened.current === ground.name) return;
    opened.current = ground.name;
    const cell = clamp(whole, pictured || window.matchMedia("(pointer: coarse)").matches ? FINGER : MOUSE, LARGEST);
    const v = around(focus, cell);
    // In a dungeon the fight is in one corner of a large map: as many of them as the window can hold are in it.
    const [w, h] = [size.w / cell, size.h / cell];
    const all = pictured ? stands : [];
    const mid = (at: number[], own: number, long: number): number => clamp((Math.min(...at) + Math.max(...at) + 1) / 2, own - long / 2 + 1.5, own + long / 2 - 1.5) - long / 2;
    const own = placeOf(focus);
    setView(all.length > 0 && own ? { cell, x: mid(all.map((s) => s.x), own.x, w), y: mid(all.map((s) => s.y), own.y, h) - UNDER_BUTTONS / cell / 2 } : v);
  }, [size, ground.name, around, focus, whole, pictured, stands, placeOf]);

  const zoom = useCallback((times: number, px?: number, py?: number): void => {
    setView((v) => {
      if (!v) return v;
      const [mx, my] = [px ?? size.w / 2, py ?? size.h / 2];
      const cell = clamp(v.cell * times, SMALLEST, LARGEST);
      return kept({ cell, x: v.x + mx / v.cell - mx / cell, y: v.y + my / v.cell - my / cell });
    });
  }, [kept, size]);
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const onWheel = (e: WheelEvent): void => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoom(Math.exp(-clamp(e.deltaY, -120, 120) / 600), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoom]);

  // ---- fingers and the mouse ------------------------------------------------------------
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const from = useRef({ x: 0, y: 0 });
  const slipped = useRef(false);
  /** The point the area was on as the finger came down that slides it. Null when the drag moves the map. */
  const slides = useRef<Square | null>(null);
  const spotOf = (e: PointerEvent): { x: number; y: number } => {
    const r = svg.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const onDown = (e: PointerEvent<SVGSVGElement>): void => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = spotOf(e);
    fingers.current.set(e.pointerId, p);
    if (fingers.current.size === 1) {
      from.current = p;
      slipped.current = false;
      const on = `${Math.floor(at.x + p.x / at.cell)},${Math.floor(at.y + p.y / at.cell)}`;
      slides.current = aiming?.onPoint && (e.pointerType !== "mouse" || aiming.squares.has(on)) ? aiming.point : null;
    } else {
      slipped.current = true;
      slides.current = null;
    }
  };
  const onMove = (e: PointerEvent): void => {
    const was = fingers.current.get(e.pointerId);
    if (!was) return;
    if (leave?.current) {
      // As soon as it has gone anywhere it is no press on a square either.
      const p = spotOf(e);
      if (Math.hypot(p.x - from.current.x, p.y - from.current.y) >= SLIP) slipped.current = true;
      fingers.current.set(e.pointerId, p);
      return;
    }
    const p = spotOf(e);
    if (!slipped.current && Math.hypot(p.x - from.current.x, p.y - from.current.y) < SLIP) return;
    const start = slipped.current ? was : from.current;
    slipped.current = true;
    fingers.current.set(e.pointerId, p);
    const other = [...fingers.current].find(([id]) => id !== e.pointerId)?.[1];
    if (other) {
      const [a, b] = [Math.hypot(was.x - other.x, was.y - other.y), Math.hypot(p.x - other.x, p.y - other.y)];
      setView((v) => v && kept({ ...v, x: v.x - (p.x - was.x) / 2 / v.cell, y: v.y - (p.y - was.y) / 2 / v.cell }));
      zoom(b / Math.max(1, a), (p.x + other.x) / 2, (p.y + other.y) / 2);
      return;
    }
    const slid = slides.current;
    if (slid) {
      aiming?.onPoint?.({ x: clamp(slid.x + (p.x - from.current.x) / at.cell, 0, wide), y: clamp(slid.y + (p.y - from.current.y) / at.cell, 0, high) });
      return;
    }
    setView((v) => v && kept({ ...v, x: v.x - (p.x - start.x) / v.cell, y: v.y - (p.y - start.y) / v.cell }));
  };
  const onUp = (e: PointerEvent): void => {
    if (!fingers.current.delete(e.pointerId) || slipped.current || fingers.current.size > 0) return;
    const p = spotOf(e);
    const [x, y] = [at.x + p.x / at.cell, at.y + p.y / at.cell];
    const pressed = { x: Math.floor(x), y: Math.floor(y) };
    // Somebody drawn as themselves reaches into the square above their own.
    const below = { x: pressed.x, y: pressed.y + 1 };
    const tall = looks !== null && !lit.has(`${pressed.x},${pressed.y}`) && !stands.some((s) => sameSquare(s, pressed)) && tokens.some((t) => !t.down && looks.has(t.personId) && stands.some((s) => s.personId === t.personId && sameSquare(s, below))) && y - pressed.y > 0.4;
    const square = tall ? below : pressed;
    const on = stands.filter((s) => tokens.some((t) => t.personId === s.personId) && squaresOf(s, s.size).some((q) => sameSquare(q, square)));
    // Whoever is drawn on another, inside them, comes first, and whoever still stands before whoever lies on the same square.
    const within = swallowed?.find((s) => {
      const c = tokens.some((t) => t.personId === s.personId) ? placeOf(s.personId) : null;
      return c && Math.hypot(c.x - x, c.y - y) <= c.r * 0.9;
    });
    // Of two in the same space it is the smaller one, and of two as large as each other whoever is drawn nearer.
    const offTo = (s: Stand): number => ((c) => (c ? Math.hypot(c.x - x, c.y - y) : 0))(placeOf(s.personId));
    const up = on.filter((s) => !tokens.find((t) => t.personId === s.personId)!.down).sort((a, b) => wideOf(a.size) - wideOf(b.size) || offTo(a) - offTo(b));
    const who = within ?? up[0] ?? on[0];
    if (aiming && !(who && aiming.people)) return aiming.onPoint?.({ x: clamp(x, 0, wide), y: clamp(y, 0, high) });
    if (who) return onPerson(who.personId);
    if (lit.has(`${square.x},${square.y}`)) return onSquare(square);
    // A finger that comes down just beside somebody means them.
    const near = tokens
      .flatMap((t) => {
        const c = placeOf(t.personId);
        return c ? [{ id: t.personId, off: (Math.hypot(c.x - x, c.y - y) - c.r) * at.cell }] : [];
      })
      .sort((a, b) => a.off - b.off)[0];
    if (near && near.off < 12) return onPerson(near.id);
    onSquare(square);
  };
  const onCancel = (e: PointerEvent): void => {
    fingers.current.delete(e.pointerId);
    slipped.current = true;
  };

  /** The arrow keys go from square to square, and Enter does what is offered. */
  const onKey = (e: KeyboardEvent): void => {
    const by = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    if (e.key === "Enter") {
      e.preventDefault();
      onEnter();
      return;
    }
    if (!by) return;
    e.preventDefault();
    if (aiming) {
      aiming.onPoint?.({ x: clamp(aiming.point.x + by[0], 0, wide), y: clamp(aiming.point.y + by[1], 0, high) });
      return;
    }
    const start = spot ?? standOf(map, aim?.to ?? focus) ?? { x: 0, y: 0 };
    const to = { x: clamp(start.x + by[0], 0, wide - 1), y: clamp(start.y + by[1], 0, high - 1) };
    const on = stands.find((s) => tokens.some((t) => t.personId === s.personId && !t.down) && squaresOf(s, s.size).some((q) => sameSquare(q, to)));
    if (on && on.personId !== focus) onPerson(on.personId);
    else onSquare(to);
  };

  // ---- the drawing -----------------------------------------------------------------------
  const wide1 = (t: Token): number => ((s) => (s ? wideOf(s.size) : 0))(stands.find((s) => s.personId === t.personId));
  const isInside = (t: Token): boolean => swallowed?.some((s) => s.personId === t.personId) === true;
  const { cell } = at;
  const px = (x: number): number => x * cell;
  const me = standOf(map, focus);
  const lineOf = (from: readonly Square[], half: number): string => from.map((s) => `${s.x + 0.5 + half},${s.y + 0.5 + half}`).join(" ");
  const target = aim && placeOf(aim.to);
  const lits = useMemo(() => {
    const by = (kind: Lit): string => [...lit].flatMap(([key, k]) => (k === kind ? [key.split(",")] : [])).map(([x, y]) => `M${Number(x) + 0.04} ${Number(y) + 0.04}h.92v.92h-.92z`).join("");
    return { walk: by("walk") + by("blink"), dash: by("dash") };
  }, [lit]);
  const dimmed = useMemo(() => fillOf(dim), [dim]);

  /** Whoever is out of sight, at the edge nearest to them. */
  const away = tokens.flatMap((t) => {
    const p = placeOf(t.personId);
    if (!p || t.down || !view) return [];
    const [x, y] = [(p.x - at.x) * cell, (p.y - at.y) * cell];
    if (x > 0 && y > 0 && x < size.w && y < size.h) return [];
    return [{ t, x: clamp(x, 24, size.w - 24), y: clamp(y, UNDER_BUTTONS, size.h - 24), turn: (Math.atan2(y - clamp(y, UNDER_BUTTONS, size.h - 24), x - clamp(x, 24, size.w - 24)) * 180) / Math.PI }];
  });

  /** The area being aimed, when no part of it is in sight. */
  const lost = ((): { x: number; y: number; turn: number; mid: Square } | null => {
    if (!aiming || !view || aiming.squares.size === 0) return null;
    const all = [...aiming.squares].map((key) => key.split(",").map(Number) as [number, number]);
    if (all.some(([x, y]) => (x + 1 - at.x) * cell > 8 && (y + 1 - at.y) * cell > UNDER_BUTTONS - 20 && (x - at.x) * cell < size.w - 8 && (y - at.y) * cell < size.h - 8)) return null;
    const mid = { x: all.reduce((n, [x]) => n + x + 0.5, 0) / all.length, y: all.reduce((n, [, y]) => n + y + 0.5, 0) / all.length };
    const [x, y] = [(mid.x - at.x) * cell, (mid.y - at.y) * cell];
    const edge = { x: clamp(x, 24, size.w - 24), y: clamp(y, UNDER_BUTTONS, size.h - 24) };
    const turn = (Math.atan2(y - edge.y, x - edge.x) * 180) / Math.PI;
    // Beside whoever has a mark there already.
    while (away.some((a) => Math.hypot(a.x - edge.x, a.y - edge.y) < 44) && edge.x > 68) edge.x -= 46;
    return { ...edge, turn, mid };
  })();

  return (
    <div className="fight-map" ref={box} data-fight-map={ground.id ?? ""} data-pictured={inside ? "" : undefined} data-cell={cell} data-left={at.x} data-top={at.y}>
      {inside && view && <FightGround now={inside} stands={stands} people={tokens} came={came} blows={blows} view={view} size={size} />}
      <svg
        ref={svg}
        width={size.w}
        height={size.h}
        tabIndex={0}
        role="group"
        aria-label={`The map: ${ground.name}. The arrow keys pick a square, and Enter does what is offered under the map.${aiming ? " While an area is aimed, they move it." : ""}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onCancel}
        onKeyDown={onKey}
      >
        <g transform={`translate(${-px(at.x)} ${-px(at.y)}) scale(${cell})`}>
          <path className="map-lit" d={lits.walk} />
          <path className="map-far" d={lits.dash} />
          {!inside && <Drawn ground={ground} />}
          <Zones zones={map.zones} />
          {map.light && <Shade ground={ground} light={map.light} />}
          <path className="map-dim" d={dimmed} />
          {!aiming && struck && <path className="map-struck" d={edgeOf(struck)} data-map-struck />}
          {aiming && (
            <g data-map-area={[...aiming.squares].sort().join(" ")} data-wrong={aiming.wrong ? "" : undefined}>
              <path className="map-area" d={fillOf(aiming.squares)} />
              <path className="map-area-edge" d={edgeOf(aiming.squares)} />
            </g>
          )}
          {!way && came.map((path, i) => <polyline key={i} className="map-came" points={lineOf(path, 0)} />)}
          {way && walker && <polyline className="map-way" points={lineOf([walker, ...way.path], (wideOf(walker.size) - 1) / 2)} />}
          {way && walker && <rect className="map-spot" x={way.to.x + 0.06} y={way.to.y + 0.06} width={wideOf(walker.size) - 0.12} height={wideOf(walker.size) - 0.12} data-map-ends={`${way.to.x},${way.to.y}`} />}
          {spot && !way && <rect className="map-spot" x={spot.x + 0.06} y={spot.y + 0.06} width={0.88} height={0.88} data-map-spot={`${spot.x},${spot.y}`} />}
          {aim && target && <line className="map-aim" x1={aim.from.x} y1={aim.from.y} x2={target.x} y2={target.y} />}
        </g>
        <g transform={`translate(${-px(at.x)} ${-px(at.y)})`}>
          {map.zones.map((z) => {
            const all = z.squares.map((key) => key.split(",").map(Number) as [number, number]);
            const top = Math.min(...all.map(([, y]) => y));
            const row = all.filter(([, y]) => y === top).map(([x]) => x);
            return all.length > 0 && (
              <text key={`${z.by}/${z.source}`} className="map-zone-name" x={px((Math.min(...row) + Math.max(...row) + 1) / 2)} y={px(top) + (top === 0 ? 13 : -4)}>
                {z.source}
              </text>
            );
          })}
          {[...tokens]
            .sort((a, b) => Number(b.down) - Number(a.down) || Number(isInside(a)) - Number(isInside(b)) || wide1(b) - wide1(a))
            .map((t) => {
              const p = placeOf(t.personId);
              return p && <Piece key={t.personId} t={t} x={px(p.x)} y={px(p.y)} r={px(p.r) * 0.78} square={standOf(map, t.personId)!} foot={looks?.has(t.personId) === true && !isInside(t)} />;
            })}
          {map.zones.map((z) => {
            const at = z.sits;
            if (!at) return null;
            const shared = map.stands.some((s) => overlap({ ...at, size: "medium" }, s));
            return (
              <g key={`sits/${z.by}/${z.source}`} className="map-lamp" transform={`translate(${px(at.x + (shared ? 0.84 : 0.5))} ${px(at.y + (shared ? 0.8 : 0.56))}) scale(${clamp(cell / 36, 0.7, 1.4) * (shared ? 1 : 1.5)})`} data-map-sits={z.source} data-at={`${at.x},${at.y}`}>
                <title>{z.source}</title>
                <path d={FLAME} />
              </g>
            );
          })}
          {map.fallen?.map((l) => (
            <g key={`fell/${l.who}/${l.name}`} className="map-fell" transform={`translate(${px(l.x + 0.2)} ${px(l.y + 0.8)}) scale(${clamp(cell / 36, 0.7, 1.4)})`} data-map-fell={l.name} data-at={`${l.x},${l.y}`}>
              <title>{`${l.who}'s ${l.name}, on the ground`}</title>
              <path d={BLADE} />
            </g>
          ))}
          {map.light?.lies?.map((l, i) => (
            <g key={i} className="map-lamp" transform={`translate(${px(l.x + 0.84)} ${px(l.y + 0.8)}) scale(${clamp(cell / 36, 0.7, 1.4)})`} data-map-lamp={l.name} data-at={`${l.x},${l.y}`}>
              <title>{`${l.name}, lit and lying there`}</title>
              <path d={FLAME} />
            </g>
          ))}
        </g>
      </svg>
      {away.map(({ t, x, y, turn }) => (
        <button key={t.personId} type="button" className="map-away" style={{ left: x, top: y }} aria-label={`${t.name} is out of sight: go there`} onClick={() => setView(around(t.personId, cell))} data-side={t.side}>
          <svg viewBox="-22 -22 44 44" aria-hidden="true">
            <path d="M21 0L14 -5V5z" transform={`rotate(${turn})`} />
            <Piece t={t} x={0} y={0} r={12} />
          </svg>
        </button>
      ))}
      {lost && (
        <button type="button" className="map-away" style={{ left: lost.x, top: lost.y }} aria-label="The area is out of sight: go there" onClick={() => setView((v) => v && kept({ ...v, x: lost.mid.x - size.w / v.cell / 2, y: lost.mid.y - size.h / v.cell / 2 }))} data-map-lost>
          <svg viewBox="-22 -22 44 44" aria-hidden="true">
            <path d="M21 0L14 -5V5z" transform={`rotate(${lost.turn})`} />
            <rect className="map-lost" x={-9} y={-9} width={18} height={18} />
          </svg>
        </button>
      )}
      <p className="map-scale">
        {map.light && <span data-map-light={map.light.pick}>{lightHere(map.light, tokens.find((t) => t.personId === focus)?.short === "You" ? "you" : (tokens.find((t) => t.personId === focus)?.name ?? "they"), tokens.find((t) => t.personId === focus)?.name ?? "", standOf(map, focus))}</span>}
        1 square is 5 feet
      </p>
      <div className="map-look" role="group" aria-label="The view of the map">
        <button type="button" aria-label="Closer" onClick={() => zoom(1.3)}>
          +
        </button>
        <button type="button" aria-label="Farther" onClick={() => zoom(1 / 1.3)}>
          −
        </button>
        <button type="button" onClick={() => setView({ cell: clamp(whole, SMALLEST, LARGEST), x: (wide - size.w / clamp(whole, SMALLEST, LARGEST)) / 2, y: (high - size.h / clamp(whole, SMALLEST, LARGEST)) / 2 })}>
          All
        </button>
        {me && (
          <button type="button" onClick={() => setView(around(focus, Math.max(cell, FINGER)))}>
            Find {tokens.find((t) => t.personId === focus)?.short ?? "them"}
          </button>
        )}
      </div>
    </div>
  );
}

/** Somebody: a round piece for the player's side and a pointed one for the other, so that no colour is needed. */
function Piece({ t, x, y, r, square, foot = false }: { t: Token; x: number; y: number; r: number; square?: Square; /** They are drawn as themselves: this is the mark they stand on. */ foot?: boolean }): ReactNode {
  const point = r * 1.18;
  if (foot) {
    const [down, wide, high] = [r * 0.82, r * 1.02, r * 0.5];
    return (
      <g className="map-piece map-foot" transform={`translate(${x} ${y})`} data-side={t.side} data-down={t.down ? "" : undefined} data-marked={t.marked ? "" : undefined} data-token={t.name} data-at={square ? `${square.x},${square.y}` : undefined}>
        <title>{t.name}</title>
        {!t.down && (t.side === "with" ? <ellipse cy={down} rx={wide} ry={high} /> : <path d={`M${-wide * 1.1} ${down}L0 ${down - high * 1.15}L${wide * 1.1} ${down}L0 ${down + high * 1.15}z`} />)}
        {t.turn && <ellipse className="map-turn" cy={down} rx={wide * 1.28} ry={high * 1.36} />}
        <text fontSize={Math.max(10, r * 0.62)} y={down + high + Math.max(10, r * 0.62) * 0.75}>
          {t.short}
        </text>
      </g>
    );
  }
  return (
    <g
      className="map-piece"
      transform={`translate(${x} ${y})`}
      data-side={t.side}
      data-down={t.down ? "" : undefined}
      data-marked={t.marked ? "" : undefined}
      data-token={square ? t.name : undefined}
      data-at={square ? `${square.x},${square.y}` : undefined}
    >
      <title>{t.name}</title>
      {t.side === "with" ? <circle r={r} /> : <path d={`M0 ${-point}L${point} 0L0 ${point}L${-point} 0z`} />}
      {t.turn && <circle className="map-turn" r={r * 1.26} />}
      <text fontSize={Math.max(9, r * (t.short.length > 2 ? 0.74 : 0.86))} dy="0.35em">
        {t.short}
      </text>
      {t.down && <path className="map-cross" d={`M${-r} ${-r}L${r} ${r}`} />}
    </g>
  );
}

export const NO_MAP = "none";

/** What a ground is called where one is picked. */
export const groundName = (id: string, own: readonly OwnGround[]): string => (id === STORY_GROUND ? "as the story tells it" : (groundOf(id) ?? own.find((g) => g.id === id))?.name ?? "no map");

/** Where a fight is fought: every ground with what it is, to read before one is picked. */
export function GroundPick({ value, own, onPick, disabled }: { value: string; own: readonly OwnGround[]; onPick: (id: string) => void; disabled?: boolean }) {
  return (
    <ToldPick
      label="Where it is fought"
      options={[
        { id: NO_MAP, name: "No map", about: "Distances are told in words, and you say who stands beside whom. This world's next fights go without one too, until you pick a map again." },
        { id: STORY_GROUND, name: "As the story tells it", about: "Drawn from the words of the scene and of what was told last: the kind of place, its size and what stands in it." },
        ...own.map((g) => ({ id: g.id, name: g.name, about: asReady(g).says })),
        ...GROUNDS.map((g) => ({ id: g.id, name: g.name, about: g.says })),
      ]}
      value={value}
      onPick={onPick}
      disabled={disabled ?? false}
      data-ground-pick=""
    />
  );
}

/** How light it is where a fight is: each with what it does, to read before one is picked. `story`: it can be left to the story, which is null. */
export function LightPicks({ value, onPick, story = false, disabled }: { value: LightPick | null; onPick: (light: LightPick | null) => void; story?: boolean; disabled?: boolean }) {
  return (
    <ToldPick
      label="How light it is"
      options={[
        ...(story ? [{ id: "story" as const, name: "As the story has it", about: "By the hour, the weather and the kind of place. A cave is dark, and so is the open at night." }] : []),
        ...LIGHTS.map((l) => ({ id: l, name: LIGHT_NAME[l], about: LIGHT_SAYS[l] })),
      ]}
      value={value ?? (story ? ("story" as const) : null)}
      onPick={(id) => onPick(id === "story" ? null : id)}
      disabled={disabled ?? false}
      data-light-pick=""
    />
  );
}

/** While a fight is on: somebody lit the lamps, or the sun went down. */
export function LightForm({ now, seers, onDo, onClose }: { now: LightPick | undefined; seers: readonly string[]; onDo: (light: LightPick) => Promise<boolean>; onClose: () => void }) {
  const [picked, setPicked] = useState<LightPick | null>(now ?? null);
  const [working, setWorking] = useState(false);
  const same = picked === null || picked === now;
  return (
    <form
      className="form popover"
      aria-label="The light"
      onSubmit={(e) => {
        e.preventDefault();
        if (same) return;
        setWorking(true);
        void onDo(picked).then((ok) => {
          setWorking(false);
          if (ok) onClose();
        });
      }}
    >
      <p className="muted">{now ? lightLine(now, seers) : "This fight began before the app asked how light it is, so everybody sees everywhere."}</p>
      <LightPicks value={picked} onPick={setPicked} disabled={working} />
      <div className="row">
        <Button look="primary" type="submit" disabled={working || same}>
          {same ? "It is like this now" : "Make it so"}
        </Button>
        <Button onClick={onClose}>Close</Button>
      </div>
    </form>
  );
}

/** While a fight is on: it goes onto a map, onto another, or on without one. */
export function GroundForm({ worldId, ground, own, onDo, onClose }: { worldId: string; ground: Ground | undefined; own: readonly OwnGround[]; onDo: (id: string) => Promise<boolean>; onClose: () => void }) {
  const now = ground?.id ?? NO_MAP;
  const [picked, setPicked] = useState(now);
  const [working, setWorking] = useState(false);
  const [kept, setKept] = useState<{ ok: boolean; says: string } | null>(null);
  // Another drawing from the story can always be asked for.
  const same = picked === now && picked !== STORY_GROUND;

  async function keep(from: Ground): Promise<void> {
    if (!from.begins) return;
    setWorking(true);
    const taken = new Set(own.map((g) => g.name.toLowerCase()));
    let name = from.name.slice(0, 56);
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${from.name.slice(0, 56)} ${n}`;
    try {
      await api.keepGround(worldId, { name, rows: from.rows, begins: from.begins });
      setKept({ ok: true, says: `Kept as "${name}". It can be changed on this world's Rule book page.` });
    } catch (err) {
      setKept({ ok: false, says: messageOf(err) });
    } finally {
      setWorking(false);
    }
  }

  return (
    <form
      className="form popover"
      aria-label="The map"
      onSubmit={(e) => {
        e.preventDefault();
        if (same) return;
        setWorking(true);
        void onDo(picked).then((ok) => {
          setWorking(false);
          if (ok) onClose();
        });
      }}
    >
      <p className="muted">
        {ground ? "On another map everyone starts afresh on their own side of it, and whoever stands beside an enemy still does. Take it back puts them where they were." : "Everyone is put on their own side of it, and whoever stands beside an enemy still does. After that the app measures every step, blow and shot."}
      </p>
      {ground?.id === STORY_GROUND && (
        <div className="stack">
          <p>The fight is on "{ground.name}", drawn from the story.</p>
          {kept && <Notice kind={kept.ok ? "ok" : "error"}>{kept.says}</Notice>}
          {!kept?.ok && (
            <Button onClick={() => void keep(ground)} disabled={working} data-ground-keep>
              Keep this map for the world
            </Button>
          )}
        </div>
      )}
      <GroundPick own={own} value={picked} onPick={setPicked} disabled={working} />
      <div className="row">
        <Button look="primary" type="submit" disabled={working || same}>
          {picked === NO_MAP ? (ground ? "Go on without a map" : "No map is on") : picked !== now ? "Put the fight on it" : same ? "The fight is on this one" : "Draw it again"}
        </Button>
        <Button onClick={onClose}>Close</Button>
      </div>
    </form>
  );
}
