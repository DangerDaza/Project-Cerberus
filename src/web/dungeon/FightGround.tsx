// The picture under a fight's map in a dungeon: the same floor, light and people as on the map the party walks on, with
// whoever moved walking there, blows struck, and the fallen on the ground (docs/decisions.md Du5).
//
// It only shows what the story's lines have done already. The squares to press, the ways and the names are the fight
// map's own, drawn over it (rulebook/FightMap.tsx), which also says what part of the ground is in the window.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { dungeonOf } from "../../shared/dungeon-crypt.ts";
import { roomAt, type DungeonView } from "../../shared/dungeon.ts";
import type { Side } from "../../shared/rulebook-fight.ts";
import { sameSquare, type Square, type Stand } from "../../shared/rulebook-map.ts";
import { lessMotionNow } from "../comfort.ts";
import { drawFrame, lightOf, loadPictures, paintDark, paintGround, TILE, type Look, type Pictures, type Walker } from "./draw.ts";

/** How long a square, a blow and a fall take, in milliseconds, and how far into a blow it lands. */
const STEP_MS = 150;
const BLOW_MS = 560;
const LANDS_MS = 330;
const FALL_MS = 620;

type Now = NonNullable<DungeonView["now"]>;

/** One blow of the fight, by the line that has it. */
export interface Blow {
  id: number;
  by: number;
  to: number;
}

/** What each person of a dungeon's fight looks like. Whoever is not in it has no picture, and stays a plain piece. */
export const looksIn = (now: Now): Map<number, Look> => new Map(now.looks.map((l) => [l.personId, l.look]));

interface Body {
  /** The squares they go along, the one they set out from first, and since when. */
  way: Square[];
  since: number;
  facing: Walker["facing"];
  strikes: { since: number; to: number } | null;
  /** When they fall, or fell. */
  falls: number | null;
}

const toward = (a: Square, b: Square, was: Walker["facing"]): Walker["facing"] => {
  const [x, y] = [b.x - a.x, b.y - a.y];
  return x === 0 && y === 0 ? was : Math.abs(x) >= Math.abs(y) ? (x > 0 ? 1 : 3) : y > 0 ? 0 : 2;
};

export function FightGround({ now, stands, people, came, blows, view, size }: {
  now: Now;
  stands: readonly Stand[];
  people: readonly { personId: number; side: Side; down: boolean }[];
  /** The ways the last to move took. */
  came: readonly (readonly Square[])[];
  blows: readonly Blow[];
  /** What the fight's map shows: pixels to a square, and the place at the top left of its window. */
  view: { cell: number; x: number; y: number };
  size: { w: number; h: number };
}) {
  const d = dungeonOf(now.dungeon)!;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [pictures, setPictures] = useState<Pictures | null>(null);
  const looks = [...new Set([...looksIn(now).values(), ...now.foes.map((f) => f.look)])].sort();
  const names = looks.join(" ");
  useEffect(() => {
    let gone = false;
    // Without its pictures the fight is still to be played: the pieces are drawn over this.
    loadPictures(looks, true).then((p) => !gone && setPictures(p), () => {});
    return () => void (gone = true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [names]);

  const live = useRef({ now, stands, people, view, size });
  live.current = { now, stands, people, view, size };
  const bodies = useRef(new Map<number, Body>());
  const told = useRef(blows.at(-1)?.id ?? 0);

  // What the newest lines did, set going in the order it happened: a walk, then the blow, then whoever it brings down.
  useLayoutEffect(() => {
    const ms = performance.now();
    const less = lessMotionNow();
    const all = bodies.current;
    let free = ms;
    for (const s of stands) {
      const to = { x: s.x, y: s.y };
      const b = all.get(s.personId);
      if (!b) {
        const down = people.find((p) => p.personId === s.personId)?.down;
        all.set(s.personId, { way: [to], since: ms, facing: 0, strikes: null, falls: down ? 0 : null });
        continue;
      }
      const at = b.way.at(-1)!;
      if (sameSquare(at, to)) continue;
      const way = came.find((w) => w.length > 1 && sameSquare(w[0]!, at) && sameSquare(w.at(-1)!, to)) ?? [at, to];
      [b.way, b.since] = less ? [[to], ms] : [[...way], ms];
      free = Math.max(free, b.since + (b.way.length - 1) * STEP_MS);
    }
    for (const id of [...all.keys()]) if (!stands.some((s) => s.personId === id)) all.delete(id);
    for (const blow of blows) {
      if (blow.id <= told.current) continue;
      const b = all.get(blow.by);
      if (b && !less) {
        b.strikes = { since: free, to: blow.to };
        free += BLOW_MS;
      }
    }
    told.current = Math.max(told.current, blows.at(-1)?.id ?? 0);
    for (const p of people) {
      const b = all.get(p.personId);
      if (!b) continue;
      if (!p.down) b.falls = null;
      else if (b.falls === null) b.falls = less ? 0 : Math.max(ms, free - BLOW_MS + LANDS_MS);
    }
  }, [stands, people, came, blows]);

  const draw = useRef<(ms: number) => void>(() => {});
  useEffect(() => {
    if (!pictures) return;
    const ground = paintGround(d, pictures.crypt!);
    let lit: { key: string; light: Float32Array; dark: HTMLCanvasElement } = { key: "", light: new Float32Array(0), dark: ground };
    let shown = "";
    draw.current = (ms) => {
      const { now: run, stands: all, people: who, view: v, size: s } = live.current;
      const el = canvas.current;
      const c = el?.getContext("2d");
      if (!el || !c || s.w === 0) return;
      const px = Math.min(3, window.devicePixelRatio || 1);
      const [w, h] = [Math.round(s.w * px), Math.round(s.h * px)];
      if (el.width !== w || el.height !== h) [el.width, el.height] = [w, h];
      const look = looksIn(run);
      const up = all.filter((x) => !who.find((p) => p.personId === x.personId)?.down);
      const sideOf = (id: number): Side | undefined => who.find((p) => p.personId === id)?.side;
      const walkers = all.flatMap((x): Walker[] => {
        const [l, b] = [look.get(x.personId), bodies.current.get(x.personId)];
        if (!l || !b) return [];
        const gone = Math.max(0, (ms - b.since) / STEP_MS);
        const i = Math.min(Math.floor(gone), b.way.length - 1);
        const [from, to] = [b.way[i]!, b.way[i + 1]];
        const part = to ? gone - i : 0;
        const at = to ? { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part } : from;
        const blow = b.strikes && ms >= b.strikes.since && ms < b.strikes.since + BLOW_MS ? b.strikes : null;
        // Whoever stands turns to the nearest one they fight.
        const far = (o: Square): number => Math.hypot(o.x - from.x, o.y - from.y);
        const foe = to ? undefined : (blow && all.find((o) => o.personId === blow.to)) || up.filter((o) => sideOf(o.personId) !== sideOf(x.personId)).sort((a, z) => far(a) - far(z))[0];
        if (to) b.facing = toward(from, to, b.facing);
        else if (foe) b.facing = toward(from, foe, b.facing);
        const does: Walker["does"] = b.falls !== null && ms >= b.falls ? { what: "fall", part: Math.min(1, (ms - b.falls) / FALL_MS) } : blow ? { what: "strike", part: (ms - blow.since) / BLOW_MS } : undefined;
        return [{ personId: x.personId, look: l, x: at.x, y: at.y, facing: b.facing, walking: to !== undefined, ...(does ? { does } : {}) }];
      });
      for (const f of run.foes) if (!all.some((x) => x.personId === f.personId)) walkers.push({ personId: f.personId, look: f.look, x: f.x, y: f.y, facing: 0, walking: false, ...(f.down ? { does: { what: "fall" as const, part: 1 } } : {}) });

      const lead = all.find((x) => x.personId === run.looks[0]?.personId);
      const here = lead && roomAt(d, lead)?.id;
      const key = `${here}/${run.rooms.join()}/${run.open.join()}`;
      if (key !== lit.key) {
        const light = lightOf(d, run, here);
        lit = { key, light, dark: paintDark(d, light) };
      }
      const less = lessMotionNow();
      const same = less ? `${key}/${v.cell}/${v.x}/${v.y}/${w}/${h}/${JSON.stringify(walkers)}` : "";
      if (less && same === shown) return;
      shown = same;
      const k = (v.cell / TILE) * px;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.fillStyle = "#07080c";
      c.fillRect(0, 0, w, h);
      c.setTransform(k, 0, 0, k, Math.round(-v.x * v.cell * px), Math.round(-v.y * v.cell * px));
      drawFrame(c, { d, run, pictures, ground, dark: lit.dark, light: lit.light, walkers, near: [], goal: null, ms, still: less });
    };
    let asked = 0;
    const frame = (ms: number): void => {
      asked = requestAnimationFrame(frame);
      draw.current(ms);
    };
    asked = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(asked);
      draw.current = () => {};
    };
  }, [d, pictures]);
  // With the map that is dragged over it, and not a moment after it.
  useLayoutEffect(() => draw.current(performance.now()), [view.cell, view.x, view.y, size.w, size.h]);

  return <canvas ref={canvas} aria-hidden="true" style={{ width: size.w, height: size.h }} data-fight-ground={pictures ? "ready" : ""} />;
}
