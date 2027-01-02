// The maps a world has of its own to fight on (docs/rulebook.md R133): the part of the world's Rule book page that
// lists them, and the sheet of squares one is drawn on. A press or a drag, by mouse or finger, draws what is picked.

import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { groundFromWords } from "../../shared/rulebook-ground-make.ts";
import { GROUNDS } from "../../shared/rulebook-grounds.ts";
import type { Ground, Square } from "../../shared/rulebook-map.ts";
import { GROUND_LEAST, GROUND_MOST, OWN_GROUNDS_MOST, readOwnGround, type OwnGround } from "../../shared/rulebook-own-ground.ts";
import type { RulebookWorldView } from "../../shared/rulebook-play.ts";
import { api, messageOf } from "../api.ts";
import { ConfirmDelete } from "../deleting.tsx";
import { Button, Field, Fold, Modal, Notice, NumberInput } from "../ui.tsx";
import { Drawn } from "./FightMap.tsx";

type Drawing = Pick<OwnGround, "rows" | "begins" | "deep">;

const TOOLS = [
  { id: ".", name: "Floor", about: "Floor: free to walk over." },
  { id: "#", name: "Wall", about: "Wall: nobody walks or sees through it." },
  { id: "T", name: "Tree", about: "Tree: it stops a step and a look, as a wall does." },
  { id: "o", name: "Low cover", about: "Low cover: a table or a crate. Climbing over costs double, and it covers half of whoever is behind it." },
  { id: "~", name: "Rough", about: "Rough ground: mud, undergrowth or rubble. Every foot costs 1 extra." },
  { id: "w", name: "Water", about: "Shallow water. Every foot costs 1 extra, and it hurts a creature that is fire." },
  { id: "D", name: "Deep water", about: "Deep water: whoever is in it swims. Every foot costs 1 extra without a Swim Speed, and most weapons strike with Disadvantage." },
  { id: "with", name: "Your side begins", about: "Press the square your side begins around." },
  { id: "against", name: "Their side begins", about: "Press the square the other side begins around." },
  { id: "look", name: "Look around", about: "A finger moves the map and draws nothing." },
] as const;
type Tool = (typeof TOOLS)[number]["id"];

const empty = (w: number, h: number): Drawing => ({ rows: Array.from({ length: h }, () => ".".repeat(w)), begins: { with: { x: Math.floor(w / 2), y: h - 3 }, against: { x: Math.floor(w / 2), y: 2 } } });

/** The same drawing on a sheet of another size: what is beyond the right and the lower edge is cut off. */
function sized({ rows, begins, ...rest }: Drawing, w: number, h: number): Drawing {
  const inside = (s: Square): Square => ({ x: Math.min(s.x, w - 1), y: Math.min(s.y, h - 1) });
  return { ...rest, rows: Array.from({ length: h }, (_, y) => (rows[y] ?? "").slice(0, w).padEnd(w, ".")), begins: { with: inside(begins.with), against: inside(begins.against) } };
}

/** The squares from one to another in a straight line, so that a quick finger leaves no gaps. */
function between(a: Square, b: Square): Square[] {
  const n = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  return Array.from({ length: n + 1 }, (_, i) => ({ x: Math.round(a.x + ((b.x - a.x) * i) / (n || 1)), y: Math.round(a.y + ((b.y - a.y) * i) / (n || 1)) }));
}

/** A drawing with some squares drawn over, or itself when that changes nothing. */
function painted(d: Drawing, squares: readonly Square[], tool: Tool): Drawing {
  const [w, h] = [d.rows[0]!.length, d.rows.length];
  const inside = squares.filter((s) => s.x >= 0 && s.y >= 0 && s.x < w && s.y < h);
  const last = inside.at(-1);
  if (!last || tool === "look") return d;
  if (tool === "with" || tool === "against") return d.begins[tool].x === last.x && d.begins[tool].y === last.y ? d : { ...d, begins: { ...d.begins, [tool]: last } };
  if (inside.every((s) => d.rows[s.y]![s.x] === tool)) return d;
  const rows = d.rows.map((r) => [...r]);
  for (const s of inside) rows[s.y]![s.x] = tool;
  return { ...d, rows: rows.map((r) => r.join("")) };
}

/** Where a side begins, in the shape its people have in a fight. */
const Begins = ({ at, side }: { at: Square; side: "with" | "against" }) => (
  <g className="map-piece" data-side={side} transform={`translate(${at.x + 0.5} ${at.y + 0.5})`} data-begins={`${side} ${at.x},${at.y}`}>
    {side === "with" ? <circle r={0.38} /> : <path d="M0 -.46L.46 0L0 .46L-.46 0z" />}
  </g>
);

const asGround = (d: Drawing): Ground => ({ id: "", name: "", rows: d.rows, ...(d.deep ? { deep: true } : {}) });

export function GroundsSection({ worldId, grounds, onChanged }: { worldId: string; grounds: OwnGround[]; onChanged: (view: RulebookWorldView) => void }) {
  const [open, setOpen] = useState<OwnGround | "new" | null>(null);
  return (
    <section className="section" data-own-grounds>
      <div className="section-head">
        <h3>Maps of this world</h3>
        <Button small disabled={grounds.length >= OWN_GROUNDS_MOST} onClick={() => setOpen("new")} data-own-ground-new>
          Draw a map
        </Button>
      </div>
      <p className="muted">A fight can be on one of eight ready maps, on one drawn from the story's words, or on a map of your own. Yours are offered wherever a fight begins.</p>
      {grounds.length === 0 ? (
        <div className="empty">
          <p>This world has no maps of its own yet.</p>
        </div>
      ) : (
        <div className="card-list">
          {grounds.map((g) => (
            <button key={g.id} type="button" className="list-row" data-own-ground={g.name} onClick={() => setOpen(g)}>
              <span className="paper-small" aria-hidden="true">
                <Sheet drawing={g} cell={56 / Math.max(g.rows.length, g.rows[0]!.length)} />
              </span>
              <div className="list-row-main">
                <div className="list-row-title">{g.name}</div>
                <div className="list-row-sub">
                  {g.rows[0]!.length} squares by {g.rows.length}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
      {open && (
        <GroundEditor
          key={open === "new" ? "new" : open.id}
          worldId={worldId}
          ground={open === "new" ? null : open}
          onChanged={(view) => {
            onChanged(view);
            setOpen(null);
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </section>
  );
}

/** A small picture of one. */
const Sheet = ({ drawing, cell }: { drawing: Drawing; cell: number }) => (
  <svg className="paper" width={drawing.rows[0]!.length * cell} height={drawing.rows.length * cell} viewBox={`0 0 ${drawing.rows[0]!.length} ${drawing.rows.length}`}>
    <path className="map-wall" d={drawing.rows.flatMap((r, y) => [...r].map((c, x) => ("#T".includes(c) ? `M${x} ${y}h1v1h-1z` : ""))).join("")} strokeWidth={0} />
    <path className="map-low" d={drawing.rows.flatMap((r, y) => [...r].map((c, x) => (c === "o" ? `M${x} ${y}h1v1h-1z` : ""))).join("")} vectorEffect="non-scaling-stroke" />
  </svg>
);

function GroundEditor({ worldId, ground, onChanged, onClose }: { worldId: string; ground: OwnGround | null; onChanged: (view: RulebookWorldView) => void; onClose: () => void }) {
  const [start] = useState<Drawing>(() => ground ?? empty(18, 16));
  const [drawing, setDrawing] = useState<Drawing>(start);
  /** What it was before each stroke. */
  const [before, setBefore] = useState<Drawing[]>([]);
  const [name, setName] = useState(ground?.name ?? "");
  const [words, setWords] = useState("");
  const [tool, setTool] = useState<Tool>("#");
  const [cell, setCell] = useState(() => Math.max(20, Math.min(32, Math.floor((Math.min(window.innerWidth, 720) - 48) / start.rows[0]!.length))));
  const [at, setAt] = useState<Square | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stroke = useRef<{ id: number; last: Square; from: Drawing } | null>(null);
  const [w, h] = [drawing.rows[0]!.length, drawing.rows.length];
  const shown = useMemo(() => asGround(drawing), [drawing]);

  const change = (next: Drawing, from = drawing): void => {
    if (next === from) return;
    setBefore((b) => [...b.slice(-99), from]);
    setDrawing(next);
  };
  const squareAt = (e: PointerEvent<SVGSVGElement>): Square => {
    const box = e.currentTarget.getBoundingClientRect();
    return { x: Math.floor((e.clientX - box.left) / cell), y: Math.floor((e.clientY - box.top) / cell) };
  };
  const down = (e: PointerEvent<SVGSVGElement>): void => {
    if (tool === "look" || stroke.current || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const s = squareAt(e);
    stroke.current = { id: e.pointerId, last: s, from: drawing };
    setAt(null);
    setDrawing((d) => painted(d, [s], tool));
  };
  const move = (e: PointerEvent<SVGSVGElement>): void => {
    const on = stroke.current;
    if (on?.id !== e.pointerId) return;
    const s = squareAt(e);
    const over = between(on.last, s);
    on.last = s;
    setDrawing((d) => painted(d, over, tool));
  };
  const up = (e: PointerEvent<SVGSVGElement>): void => {
    const on = stroke.current;
    if (on?.id !== e.pointerId) return;
    stroke.current = null;
    if (drawing !== on.from) setBefore((b) => [...b.slice(-99), on.from]);
  };
  const key = (e: KeyboardEvent): void => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (step) {
      e.preventDefault();
      setAt((s) => (s ? { x: Math.max(0, Math.min(w - 1, s.x + step[0]!)), y: Math.max(0, Math.min(h - 1, s.y + step[1]!)) } : { x: 0, y: 0 }));
    } else if (at && (e.key === " " || e.key === "Enter")) {
      e.preventDefault();
      change(painted(drawing, [at], tool));
    }
  };

  async function save(): Promise<void> {
    const wanted = { ...(ground ? { id: ground.id } : {}), name, ...drawing };
    const wrong = readOwnGround(wanted).error;
    if (wrong) return setError(wrong);
    setBusy(true);
    setError(null);
    try {
      onChanged(await api.keepGround(worldId, wanted));
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <>
      <Modal
        wide
        title={ground ? ground.name : "Draw a map"}
        unsaved={drawing !== start || name !== (ground?.name ?? "")}
        onClose={onClose}
        footer={
          <>
            {ground && (
              <Button onClick={() => setAsking(true)} disabled={busy} data-own-ground-remove>
                Take it out of this world
              </Button>
            )}
            <Button onClick={() => setBefore((b) => (setDrawing(b.at(-1)!), b.slice(0, -1)))} disabled={before.length === 0 || busy}>
              Undo
            </Button>
            <Button look="primary" onClick={() => void save()} disabled={busy}>
              Save
            </Button>
          </>
        }
      >
        <div className="form" data-ground-editor>
          <Field label="Name">
            <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Fold startsOpen={false} className="roll-fold" data-ground-from>
            <summary>Start from something</summary>
            <p className="muted">It takes the place of what is drawn below. Undo brings that back.</p>
            <Field label="A place in your own words" hint="Such as: a large tavern with tables, barrels and a fireplace. No AI is asked.">
              <input value={words} maxLength={300} onChange={(e) => setWords(e.target.value)} />
            </Field>
            <Button
              disabled={!words.trim()}
              onClick={() => {
                const { rows, begins, deep } = groundFromWords({ place: words }, Math.random());
                change({ rows, begins, ...(deep ? { deep } : {}) });
              }}
            >
              Draw it from these words
            </Button>
            <div className="paper-tools" role="group" aria-label="A ready map">
              <button type="button" onClick={() => change(empty(w, h))}>
                An empty sheet
              </button>
              {GROUNDS.map((g) => (
                <button key={g.id} type="button" onClick={() => change({ rows: [...g.rows], begins: { with: { ...g.begins.with }, against: { ...g.begins.against } }, ...(g.deep ? { deep: true as const } : {}) })}>
                  {g.name}
                </button>
              ))}
            </div>
          </Fold>
          <div className="row">
            <Field label="Squares wide">
              <NumberInput value={w} min={GROUND_LEAST} max={GROUND_MOST} onChange={(n) => change(sized(drawing, n, h))} />
            </Field>
            <Field label="Squares high">
              <NumberInput value={h} min={GROUND_LEAST} max={GROUND_MOST} onChange={(n) => change(sized(drawing, w, n))} />
            </Field>
          </div>
          <label className="check">
            <input type="checkbox" checked={drawing.deep === true} onChange={(e) => change({ rows: drawing.rows, begins: drawing.begins, ...(e.target.checked ? { deep: true as const } : {}) })} data-ground-deep />
            <span>All of it is under water: everybody swims, and whoever breathes air holds their breath</span>
          </label>
          <div className="paper-tools" role="group" aria-label="What to draw">
            {TOOLS.map((t) => (
              <button key={t.id} type="button" aria-pressed={tool === t.id} onClick={() => setTool(t.id)}>
                {t.name}
              </button>
            ))}
          </div>
          <p className="muted" aria-live="polite">
            {TOOLS.find((t) => t.id === tool)!.about} 1 square is 5 feet.
          </p>
          <div className="paper" data-looking={tool === "look" ? "" : undefined}>
            <svg width={w * cell} height={h * cell} viewBox={`0 0 ${w} ${h}`} tabIndex={0} role="application" aria-label={`The map, ${w} squares by ${h}. The arrow keys move, Enter draws.`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key} data-paper={cell} data-rows={drawing.rows.join("/")}>
              <Drawn ground={shown} />
              <g>
                <Begins at={drawing.begins.with} side="with" />
                <Begins at={drawing.begins.against} side="against" />
                {at && <rect className="map-spot" x={at.x + 0.06} y={at.y + 0.06} width={0.88} height={0.88} />}
              </g>
            </svg>
          </div>
          <div className="paper-tools" role="group" aria-label="The size it is shown at">
            <button type="button" onClick={() => setCell((c) => Math.max(10, c - 6))}>
              Smaller
            </button>
            <button type="button" onClick={() => setCell((c) => Math.min(56, c + 6))}>
              Larger
            </button>
          </div>
          {error && <Notice>{error}</Notice>}
        </div>
      </Modal>
      {asking && ground && (
        <ConfirmDelete title={`Take ${ground.name} out of this world?`} word="Take it out" onKeep={() => setAsking(false)} onDelete={async () => onChanged(await api.removeGround(worldId, ground.id))}>
          <p>The map is gone for good. A fight that is on it, and every fight that was, stays as it is.</p>
        </ConfirmDelete>
      )}
    </>
  );
}
