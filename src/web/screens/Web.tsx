// The web of a world: a picture of who is tied to whom, to browse and to mend;
// who has what; who would want an answer for a death; and what someone or
// somewhere has been through.
//
// It shows what whoever plays may know: what is written on the world's open
// pages and what their own stories have shown. Nothing sealed is ever in it.

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent, type WheelEvent } from "react";
import { BOND_ENDS, BOND_KINDS, kindInfo, type Bond, type BondType, type DeathView, type End, type PastLine, type PastView, type WebView } from "../../shared/links.ts";
import { formatStoryTime, isStoryDate } from "../../shared/time.ts";
import { withoutEnemies } from "../../shared/enemies.ts";
import type { WorldDetail } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { href } from "../App.tsx";
import { initialOf, usePicture } from "../pictures.tsx";
import { Button, Field, Fold, Loading, Modal, Notice } from "../ui.tsx";
import { NODE_KINDS, SORTS, START, around, from, linesOf, nodeKey, nodesOf, sift, wayTo, type Filter, type Line, type Node, type NodeKind } from "../webfilter.ts";
import { PlaceForm } from "./PlaceForm.tsx";
import { layOut, roomFor } from "../webmap.ts";

const keyOf = (e: Pick<End, "kind" | "id">): string => `${e.kind}-${e.id}`;
const when = (day: string): string => (day.trim() ? (isStoryDate(day) ? formatStoryTime(day, { short: true }) : day) : "");

/** The web of a world, loaded, and asked for again while it is being worked out. */
function useWeb(worldId: string): { web: WebView | null; setWeb: (w: WebView) => void; error: string | null; setError: (e: string | null) => void } {
  const [web, setWeb] = useState<WebView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    api
      .web(worldId)
      .then((w) => setWeb(w))
      .catch((err: unknown) => setError(messageOf(err)));
  }, [worldId]);
  useEffect(load, [load]);
  const working = web?.working === true;
  useEffect(() => {
    if (!working) return;
    const timer = setInterval(load, 2500);
    return () => clearInterval(timer);
  }, [working, load]);
  return { web, setWeb, error, setError };
}

// ---- what someone or somewhere has been through ---------------------------------------------

const SORT_WORD: Record<PastLine["sort"], string> = { scene: "A scene", note: "", news: "Heard of", death: "A death", state: "" };

/** Where stories have been that is not on the world's list of places. Each remembers what happened there all the same. */
export function Visited({ worldId, stamp, onAdded }: { worldId: string; stamp: string; onAdded: (w: WorldDetail) => void }) {
  const [ticked, setTicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [places, setPlaces] = useState<string[]>([]);
  const [past, setPast] = useState<string | null>(null);
  useEffect(() => {
    api
      .visited(worldId)
      .then((r) => setPlaces(r.places))
      .catch(() => {});
  }, [worldId, stamp]);
  if (places.length === 0) return null;
  const picked = ticked.filter((n) => places.includes(n));
  async function add(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const w = await api.keepVisited(worldId, picked);
      setTicked([]);
      onAdded(w);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div data-visited>
      <div className="section-head">
        <h3>Other places your stories have been</h3>
        <Button onClick={() => void add()} disabled={busy || picked.length === 0}>
          Add the ticked ones
        </Button>
      </div>
      <p className="muted">Tick the ones you want among this world's places. What happened there comes along.</p>
      {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}
      <div className="card-list">
        {places.map((name) => (
          <div key={name} className="place-row">
            <label className="check">
              <input type="checkbox" checked={picked.includes(name)} onChange={(e) => setTicked(e.target.checked ? [...picked, name] : picked.filter((n) => n !== name))} />
              <span>{name}</span>
            </label>
            <Button small onClick={() => setPast(name)} aria-label={`What happened at ${name}`}>
              What happened here
            </Button>
          </div>
        ))}
      </div>
      {past && <PastOf worldId={worldId} of={{ kind: "place", id: null, name: past }} onClose={() => setPast(null)} />}
    </div>
  );
}

/** Everything that ever happened to a person or in a place, oldest first, across every story of the world. */
export function PastOf({ worldId, of, onClose }: { worldId: string; of: { kind: "person" | "place"; id: number | null; name: string }; onClose: () => void }) {
  const [past, setPast] = useState<PastView | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    (of.id === null ? api.visitedPast(worldId, of.name) : api.past(worldId, of.kind, of.id))
      .then(setPast)
      .catch((err: unknown) => setError(messageOf(err)));
  }, [worldId, of.kind, of.id, of.name]);
  return (
    <Modal title={of.kind === "place" ? `What happened at ${of.name}` : `What ${of.name} has been through`} onClose={onClose} wide>
      {error ? (
        <Notice>{error}</Notice>
      ) : !past ? (
        <Loading what="what happened" />
      ) : past.lines.length === 0 ? (
        <p className="muted">Nothing that a story has shown yet.</p>
      ) : (
        <ol className="past-lines" data-past={of.kind}>
          {past.lines.map((l, i) => (
            <li key={i} data-past-sort={l.sort}>
              <span className="fine">{[when(l.when), l.storyTitle, SORT_WORD[l.sort]].filter(Boolean).join(", ")}</span>
              <p>{l.text}</p>
              {l.storyId !== null && (
                <a className="fine" href={href.story(worldId, l.storyId)}>
                  Go to the story
                </a>
              )}
            </li>
          ))}
        </ol>
      )}
    </Modal>
  );
}

// ---- adding and mending a link -----------------------------------------------------------------

const START_KINDS: { type: BondType; kind: string }[] = (["TIE", "MEMBER", "HOME", "SIDE", "SEAT"] as const).flatMap((type) => Object.keys(BOND_KINDS[type]).map((kind) => ({ type, kind })));

function LinkForm({ world, web, from, onSaved, onClose }: { world: WorldDetail; web: WebView; from: End | null; onSaved: (w: WebView) => void; onClose: () => void }) {
  const [start, setStart] = useState(from && (from.kind === "person" || from.kind === "faction") ? keyOf(from) : "");
  const [what, setWhat] = useState("");
  const [to, setTo] = useState("");
  const [name, setName] = useState("");
  const [words, setWords] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const startKind = start.split("-")[0];
  const kinds = START_KINDS.filter((k) => BOND_ENDS[k.type][0] === startKind);
  const picked = kinds.find((k) => `${k.type}.${k.kind}` === what);
  const toKind = picked ? BOND_ENDS[picked.type][1] : null;
  const ends = toKind === "person" ? withoutEnemies(world.people) : toKind === "place" ? world.places : toKind === "faction" ? web.factions : [];
  const newFaction = toKind === "faction" && to === "new";

  async function save(e: FormEvent): Promise<void> {
    e.preventDefault();
    if (!picked) return;
    setBusy(true);
    try {
      onSaved(await api.addLink(world.id, { type: picked.type, kind: picked.kind, from: Number(start.split("-")[1]), ...(newFaction ? { toName: name } : { to: Number(to) }), words }));
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      title="A link"
      onClose={onClose}
      footer={
        <>
          <Button look="primary" type="submit" form="link-form" disabled={busy || !picked || (newFaction ? !name.trim() : !to)}>
            Save
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <form id="link-form" onSubmit={(e) => void save(e)}>
        {error && <Notice>{error}</Notice>}
        <Field label="Who">
          <select
            value={start}
            onChange={(e) => {
              setStart(e.target.value);
              setWhat("");
              setTo("");
            }}
          >
            <option value="">Pick someone</option>
            {withoutEnemies(world.people).map((p) => (
              <option key={p.id} value={`person-${p.id}`}>
                {p.name}
              </option>
            ))}
            {web.factions.map((f) => (
              <option key={`f${f.id}`} value={`faction-${f.id}`}>
                {f.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="What">
          <select
            value={what}
            disabled={!start}
            onChange={(e) => {
              setWhat(e.target.value);
              setTo("");
            }}
          >
            <option value="">Pick what holds between them</option>
            {kinds.map((k) => (
              <option key={`${k.type}.${k.kind}`} value={`${k.type}.${k.kind}`}>
                {kindInfo(k.type, k.kind)!.words}
              </option>
            ))}
          </select>
        </Field>
        <Field label={toKind === "place" ? "Where" : "To"}>
          <select value={to} disabled={!picked} onChange={(e) => setTo(e.target.value)}>
            <option value="">Pick one</option>
            {ends
              .filter((x) => `${toKind}-${x.id}` !== start)
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            {toKind === "faction" && <option value="new">A new faction</option>}
          </select>
        </Field>
        {newFaction && (
          <Field label="Its name">
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
          </Field>
        )}
        <Field label="In a few words" hint="Only if there is more to say, such as “older sister” or “three crowns”.">
          <input type="text" value={words} onChange={(e) => setWords(e.target.value)} maxLength={90} />
        </Field>
      </form>
    </Modal>
  );
}

/** One link to look at: where it comes from, and the ways to change it. */
function LinkDetail({ worldId, bond, onSaved, onClose }: { worldId: string; bond: Bond; onSaved: (w: WebView) => void; onClose: () => void }) {
  const [words, setWords] = useState(bond.words);
  const [kind, setKind] = useState(bond.kind);
  const [error, setError] = useState<string | null>(null);
  const run = (go: Promise<WebView>): void => {
    go.then(onSaved).catch((err: unknown) => setError(messageOf(err)));
  };
  const from = bond.origin === "hand" ? "You wrote this." : bond.origin === "card" ? "Read from what is written about this world." : bond.origin === "book" ? "Kept by the rule book." : `Shown in ${bond.storyTitle || "a story"}${bond.since ? `, ${when(bond.since)}` : ""}.`;
  return (
    <Modal
      title={`${bond.from.name} and ${bond.to.name}`}
      onClose={onClose}
      footer={
        bond.origin === "book" ? undefined : (
          <>
            <Button look="primary" onClick={() => run(api.mendLink(worldId, bond.key, { kind, words }))}>
              Save
            </Button>
            <Button onClick={onClose}>Cancel</Button>
            <Button onClick={() => run(api.mendLink(worldId, bond.key, { ended: !bond.ended }))}>{bond.ended ? "It still holds" : "It is over"}</Button>
            <Button onClick={() => run(api.removeLink(worldId, bond.key))}>It was never so</Button>
          </>
        )
      }
    >
      {error && <Notice>{error}</Notice>}
      <p className="muted">
        {from}
        {bond.ended && ` Over${bond.until ? ` since ${when(bond.until)}` : ""}.`}
      </p>
      {bond.quote && <blockquote className="fact-quote">{bond.quote}</blockquote>}
      {bond.origin !== "book" && (
        <>
          <Field label={`${bond.from.name} ... ${bond.to.name}`}>
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              {Object.keys(BOND_KINDS[bond.type]).map((k) => (
                <option key={k} value={k}>
                  {kindInfo(bond.type, k)!.words}
                </option>
              ))}
            </select>
          </Field>
          <Field label="In a few words">
            <input type="text" value={words} onChange={(e) => setWords(e.target.value)} maxLength={90} />
          </Field>
        </>
      )}
    </Modal>
  );
}

// ---- the picture ----------------------------------------------------------------------------------

interface View {
  x: number;
  y: number;
  scale: number;
}

/** The shape each sort of thing has, here and beside its filter, so the filters are the key to the picture as well. */
function Shape({ kind, r }: { kind: NodeKind; r: number }) {
  if (kind === "person") return <circle r={r} />;
  if (kind === "faction") return <path d={`M0 ${-r * 1.2}L${r * 1.2} 0L0 ${r * 1.2}L${-r * 1.2} 0Z`} />;
  if (kind === "place") return <rect x={-r * 0.9} y={-r * 0.9} width={r * 1.8} height={r * 1.8} />;
  if (kind === "world") return <path d={`M${-r} 0A${r} ${r} 0 1 0 ${r} 0A${r} ${r} 0 1 0 ${-r} 0ZM${-r} 0H${r}M0 ${-r}V${r}`} />;
  if (kind === "item") return <path d={`M0 ${-r}L${r} ${r * 0.8}L${-r} ${r * 0.8}Z`} />;
  return <path d={`M${-r * 0.8} ${-r}H${r * 0.8}V${r}H${-r * 0.8}ZM${-r * 0.4} ${-r * 0.4}H${r * 0.4}M${-r * 0.4} ${r * 0.1}H${r * 0.4}`} />;
}

/** A person's mark: their picture, or the first letter of their name. */
function PersonMark({ worldId, person, name, r }: { worldId: string; person: WebView["people"][number] | undefined; name: string; r: number }) {
  const src = usePicture(worldId, person);
  const clip = `web-face-${person?.id ?? 0}`;
  return (
    <>
      <Shape kind="person" r={r} />
      {src ? (
        <>
          <clipPath id={clip}>
            <circle r={r - 1} />
          </clipPath>
          <image href={src} x={-r} y={-r} width={r * 2} height={r * 2} preserveAspectRatio="xMidYMin slice" clipPath={`url(#${clip})`} />
        </>
      ) : (
        <text className="web-letter" style={{ fontSize: r * 1.05 }}>
          {initialOf(name)}
        </text>
      )}
    </>
  );
}

const LETTERS = 13;

function Picture({ worldId, people, nodes, lines, chosen, way, onChoose }: { worldId: string; people: WebView["people"]; nodes: Node[]; lines: Line[]; chosen: string | null; way: ReadonlySet<string> | null; onChoose: (key: string | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 520 });
  const tall = size.h > size.w;
  // Two can be tied in more ways than one. One line stands for all of them, and says them all.
  const pairs = useMemo(() => {
    const out = new Map<string, { key: string; a: string; z: string; lines: Line[] }>();
    for (const l of lines) {
      const [a, z] = [nodeKey(l.from), nodeKey(l.to)].sort() as [string, string];
      const key = `${a} ${z}`;
      (out.get(key) ?? out.set(key, { key, a, z, lines: [] }).get(key)!).lines.push(l);
    }
    return [...out.values()];
  }, [lines]);
  const shape = nodes.map(nodeKey).join(" ") + "|" + pairs.map((p) => p.key).join("|");
  // Laid out again only when who is tied to whom has changed, not on every word that is mended.
  const spots = useMemo(() => new Map(layOut(nodes.map(nodeKey), pairs.map((p) => [p.a, p.z] as const), tall).map((s) => [s.key, s])), [shape, tall]);
  const [view, setView] = useState<View | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const see = new ResizeObserver(() => setSize({ w: el.clientWidth || 800, h: el.clientHeight || 520 }));
    see.observe(el);
    return () => see.disconnect();
  }, []);
  // All of it in sight to begin with.
  const whole = useMemo((): View => {
    const all = [...spots.values()];
    if (all.length === 0) return { x: size.w / 2, y: size.h / 2, scale: 1 };
    const side = Math.min(70, size.w / 8);
    const [x0, x1] = [Math.min(...all.map((s) => s.x)), Math.max(...all.map((s) => s.x))];
    const [y0, y1] = [Math.min(...all.map((s) => s.y)), Math.max(...all.map((s) => s.y))];
    const scale = Math.min(1.15, Math.max(0.2, Math.min((size.w - side * 2) / (x1 - x0 || 1), (size.h - 90) / (y1 - y0 || 1))));
    return { scale, x: size.w / 2 - ((x0 + x1) / 2) * scale, y: size.h / 2 - 8 - ((y0 + y1) / 2) * scale };
  }, [spots, size]);
  useEffect(() => setView(null), [spots]);
  const at = view ?? whole;
  const near = useMemo(() => {
    if (way) return new Set(pairs.filter((p) => way.has(p.key)).flatMap((p) => [p.a, p.z]));
    return new Set(chosen === null ? [] : [chosen, ...pairs.filter((p) => p.a === chosen || p.z === chosen).map((p) => (p.a === chosen ? p.z : p.a))]);
  }, [chosen, pairs, way]);
  const ties = useMemo(() => {
    const out = new Map<string, number>();
    for (const p of pairs) for (const k of [p.a, p.z]) out.set(k, (out.get(k) ?? 0) + 1);
    return out;
  }, [pairs]);

  const zoom = (by: number, px = size.w / 2, py = size.h / 2): void =>
    setView(() => {
      const scale = Math.min(2.5, Math.max(0.2, at.scale * by));
      return { scale, x: px - ((px - at.x) / at.scale) * scale, y: py - ((py - at.y) / at.scale) * scale };
    });

  // One finger or the mouse moves it, two fingers make it bigger and smaller.
  const down = useRef(new Map<number, { x: number; y: number }>());
  const moved = useRef(false);
  const press = (e: PointerEvent): void => {
    if (down.current.size === 0) moved.current = false;
    down.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const move = (e: PointerEvent<SVGSVGElement>): void => {
    const had = down.current.get(e.pointerId);
    if (!had) return;
    const others = [...down.current].filter(([k]) => k !== e.pointerId);
    const dx = e.clientX - had.x;
    const dy = e.clientY - had.y;
    if (!moved.current && Math.hypot(dx, dy) < 4) return;
    // Held on to only once it is a drag, or a plain press on a name would never reach the name.
    if (!moved.current) e.currentTarget.setPointerCapture(e.pointerId);
    moved.current = true;
    down.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (others.length === 1) {
      const o = others[0]![1];
      const box = e.currentTarget.getBoundingClientRect();
      const before = Math.hypot(had.x - o.x, had.y - o.y) || 1;
      zoom(Math.hypot(e.clientX - o.x, e.clientY - o.y) / before, (e.clientX + o.x) / 2 - box.left, (e.clientY + o.y) / 2 - box.top);
    } else if (others.length === 0) setView({ ...at, x: at.x + dx, y: at.y + dy });
  };
  const up = (e: PointerEvent): void => {
    down.current.delete(e.pointerId);
  };
  const wheel = (e: WheelEvent<SVGSVGElement>): void => {
    // Only with Ctrl, as on a map set in a page: a plain wheel goes on scrolling the page.
    if (!e.ctrlKey) return;
    const r = e.currentTarget.getBoundingClientRect();
    zoom(Math.exp(-e.deltaY / 400), e.clientX - r.left, e.clientY - r.top);
  };

  // Further off, marks and letters shrink less than the room between them, so they can still be read and pressed.
  const px = 1 / at.scale;
  const big = at.scale < 0.62 ? 0.62 * px : 1;
  const radius = (n: Node): number => (n.kind === "item" ? 9 : n.kind === "person" ? 13 : 11) + Math.min(7, (ties.get(nodeKey(n)) ?? 0) * 0.8);
  const weigh = (k: string): number => (k === chosen ? 2000 : near.has(k) ? 1000 : 0) + (ties.get(k) ?? 0);
  const short = (name: string): string => (name.length > 26 ? `${name.slice(0, 25)}…` : name);
  const ranked = [...nodes].sort((a, b) => weigh(nodeKey(b)) - weigh(nodeKey(a)));
  const named = roomFor(
    ranked.flatMap((n) => {
      const s = spots.get(nodeKey(n));
      return s ? [{ key: s.key, name: short(n.name), x: s.x, y: s.y, r: radius(n) * big * at.scale, must: near.has(s.key) }] : [];
    }),
    at.scale,
    LETTERS,
  );

  return (
    <div className="web-box" ref={box}>
      <svg
        className="web-picture"
        width={size.w}
        height={size.h}
        role="group"
        aria-label="Who is tied to whom"
        onPointerDown={press}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onWheel={wheel}
        onClick={() => {
          if (!moved.current) onChoose(null);
        }}
      >
        <g transform={`translate(${at.x} ${at.y}) scale(${at.scale})`} style={{ fontSize: `${(LETTERS * px).toFixed(1)}px` }}>
          {pairs.map((p) => {
            const a = spots.get(p.a);
            const z = spots.get(p.z);
            if (!a || !z) return null;
            const mine = way ? way.has(p.key) : chosen !== null && (p.a === chosen || p.z === chosen);
            const look = ["web-tie", mine ? "web-tie-near" : chosen !== null ? "web-far" : "", p.lines.some((l) => l.sort === "bad" && !l.ended) ? "web-bad" : "", p.lines.every((l) => l.ended) ? "web-over" : ""].filter(Boolean).join(" ");
            return (
              <g key={p.key} className={look} data-web-tie={p.key}>
                <line x1={a.x} y1={a.y} x2={z.x} y2={z.y} />
                {mine && (
                  <text x={(a.x + z.x) / 2} y={(a.y + z.y) / 2 - 4 * px}>
                    {short(p.lines.map((l) => l.words || l.kind).join(", "))}
                  </text>
                )}
              </g>
            );
          })}
          {[...ranked].reverse().map((n) => {
            const key = nodeKey(n);
            const s = spots.get(key);
            if (!s) return null;
            const r = radius(n) * big;
            const look = [`web-name web-${n.kind}`, key === chosen ? "web-chosen" : "", chosen !== null && !near.has(key) ? "web-far" : ""].filter(Boolean).join(" ");
            return (
              <g
                key={key}
                className={look}
                transform={`translate(${s.x} ${s.y})`}
                role="button"
                tabIndex={0}
                aria-pressed={key === chosen}
                aria-label={`${n.name}, ${NODE_KINDS.find((k) => k.kind === n.kind)!.one}`}
                data-web-name={n.name}
                onClick={(ev) => {
                  ev.stopPropagation();
                  if (!moved.current) onChoose(key === chosen ? null : key);
                }}
                onKeyDown={(ev) => {
                  if (ev.key !== "Enter" && ev.key !== " ") return;
                  ev.preventDefault();
                  onChoose(key === chosen ? null : key);
                }}
              >
                {/* More to press than the mark itself, for a finger. */}
                <circle className="web-reach" r={Math.max(r, 20 * px)} />
                <g className="web-mark">{n.kind === "person" ? <PersonMark worldId={worldId} person={people.find((p) => p.id === n.id)} name={n.name} r={r} /> : <Shape kind={n.kind} r={r} />}</g>
                {named.has(key) && (
                  <text className="web-label" y={r + LETTERS * px}>
                    {short(n.name)}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>
      <div className="web-zoom">
        <Button small onClick={() => zoom(1.3)}>
          Closer
        </Button>
        <Button small onClick={() => zoom(1 / 1.3)}>
          Further
        </Button>
        <Button small onClick={() => setView(null)}>
          All of it
        </Button>
      </div>
    </div>
  );
}

// ---- what is on the picture -----------------------------------------------------------------------------

const turned = <T,>(set: ReadonlySet<T>, one: T): Set<T> => {
  const out = new Set(set);
  if (!out.delete(one)) out.add(one);
  return out;
};

function Filters({ web, lines, filter, onChange }: { web: WebView; lines: Line[]; filter: Filter; onChange: (f: Filter) => void }) {
  const kinds = NODE_KINDS.map((k) => ({ ...k, count: nodesOf(lines.filter((l) => filter.over || !l.ended)).filter((n) => n.kind === k.kind).length })).filter((k) => k.count > 0);
  // Only sorts of link that are between things the picture shows now, or a press would do nothing.
  const sorts = SORTS.filter((s) => lines.some((l) => l.sort === s.sort && (filter.over || !l.ended) && filter.kinds.has(l.from.kind) && filter.kinds.has(l.to.kind)));
  const over = lines.some((l) => l.ended);
  const narrowed = filter.without.size > 0 || filter.story !== null || filter.over;
  return (
    <div className="web-filters">
      <div className="row" role="group" aria-label="What is on the picture">
        {kinds.map((k) => (
          <button key={k.kind} type="button" className="btn web-kind web-pick" aria-pressed={filter.kinds.has(k.kind)} data-web-kind={k.kind} onClick={() => onChange({ ...filter, kinds: turned(filter.kinds, k.kind) })}>
            <svg className="web-mark" width="16" height="16" viewBox="-8 -8 16 16" aria-hidden="true">
              <Shape kind={k.kind} r={6} />
            </svg>
            {k.word} {k.count}
          </button>
        ))}
      </div>
      <Fold startsOpen={false} className="web-more">
        <summary>More filters{narrowed ? " (some are on)" : ""}</summary>
        <div className="row" role="group" aria-label="Which links are shown">
          {sorts.map((s) => (
            <button key={s.sort} type="button" className="btn btn-small web-pick" aria-pressed={!filter.without.has(s.sort)} data-web-sort={s.sort} onClick={() => onChange({ ...filter, without: turned(filter.without, s.sort) })}>
              {s.word}
            </button>
          ))}
        </div>
        <p className="fine">A broken line is bad blood.{filter.over ? " A dotted one is over." : ""}</p>
        {web.stories.length > 0 && (
          <Field label="Where it comes from">
            <select value={filter.story ?? ""} onChange={(e) => onChange({ ...filter, story: e.target.value === "" ? null : e.target.value === "world" ? "world" : Number(e.target.value) })}>
              <option value="">Everywhere</option>
              <option value="world">What is written about the world</option>
              {web.stories.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
          </Field>
        )}
        {over && (
          <label className="check">
            <input type="checkbox" checked={filter.over} onChange={(e) => onChange({ ...filter, over: e.target.checked })} />
            <span>Also what is over</span>
          </label>
        )}
        <Button small onClick={() => onChange(START)}>
          Back to how it starts
        </Button>
      </Fold>
    </div>
  );
}

// ---- the page of the web ------------------------------------------------------------------------------

const STEPS = [
  { steps: 0, word: "Everything" },
  { steps: 1, word: "Only their own ties" },
  { steps: 2, word: "One step further" },
] as const;

export function Web({ world, onWorld }: { world: WorldDetail; onWorld: (w: WorldDetail) => void }) {
  const { web, setWeb, error, setError } = useWeb(world.id);
  const [chosen, setChosen] = useState<string | null>(null);
  const [other, setOther] = useState("");
  const [steps, setSteps] = useState<number>(0);
  const [filter, setFilter] = useState<Filter>(START);
  const [find, setFind] = useState("");
  const [adding, setAdding] = useState(false);
  const [mending, setMending] = useState<Bond | null>(null);
  const [placing, setPlacing] = useState<number | null>(null);
  const [past, setPast] = useState<{ kind: "person" | "place"; id: number; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);

  const lines = useMemo(() => (web ? linesOf(web) : []), [web]);
  const fits = useMemo(() => sift(lines, filter, chosen), [lines, filter, chosen]);
  const way = useMemo(() => (chosen && other ? wayTo(fits, chosen, other) : null), [fits, chosen, other]);
  const shown = useMemo(() => {
    if (!chosen || steps === 0) return fits;
    const close = new Set([...around(fits, chosen, steps), ...(way ?? []).map((w) => w.line)]);
    return fits.filter((l) => close.has(l));
  }, [fits, chosen, steps, way]);
  const nodes = useMemo(() => {
    const on = nodesOf(shown);
    // Whoever is chosen is there to be seen, tied or not.
    const one = chosen && !on.some((n) => nodeKey(n) === chosen) ? nodesOf(lines).find((n) => nodeKey(n) === chosen) : undefined;
    return one ? [...on, one] : on;
  }, [shown, chosen, lines]);
  const wayKeys = useMemo(() => (way ? new Set(way.map((w) => [nodeKey(w.line.from), nodeKey(w.line.to)].sort().join(" "))) : null), [way]);
  if (!web) return error ? <Notice>{error}</Notice> : <Loading what="relationships" />;

  const choose = (key: string | null): void => {
    setChosen(key);
    setOther("");
  };
  const tied = new Set(nodesOf(lines).map(nodeKey));
  // An enemy out of a fight shows here once something ties them to someone, and not before.
  const own = withoutEnemies(world.people);
  const everyone: Node[] = [
    ...web.people.filter((p) => tied.has(`person-${p.id}`) || own.some((o) => o.id === p.id)).map((p) => ({ kind: "person" as const, id: p.id, name: p.name })),
    ...web.factions.map((f) => ({ kind: "faction" as const, id: f.id, name: f.name })),
    ...web.places.map((p) => ({ kind: "place" as const, id: p.id, name: p.name })),
    { kind: "world" as const, id: 0, name: web.name },
    ...web.items.filter((i) => tied.has(`item-${i.id}`)).map((i) => ({ kind: "item" as const, id: i.id, name: i.name })),
    ...web.stories.map((s) => ({ kind: "story" as const, id: s.id, name: s.title })),
  ];
  const one = everyone.find((e) => nodeKey(e) === chosen) ?? null;
  // Where a place lies comes first, before all that lies in it.
  const lies = (l: Line): number => (l.sort === "inside" && nodeKey(l.from) === chosen ? 0 : 1);
  const theirs = one ? lines.filter((l) => nodeKey(l.from) === chosen || nodeKey(l.to) === chosen).sort((a, b) => lies(a) - lies(b)) : [];
  const about = one?.kind === "person" ? web.people.find((p) => p.id === one.id)?.summary : one?.kind === "faction" ? web.factions.find((f) => f.id === one.id)?.about : "";
  const dead = one?.kind === "person" && web.people.find((p) => p.id === one.id)?.dead;
  const bound = new Set(nodesOf(lines.filter((l) => !l.ended && l.sort !== "has" && l.sort !== "told" && l.sort !== "inside")).map(nodeKey));
  const alone = own.filter((p) => !bound.has(`person-${p.id}`));
  const others = nodesOf(fits).filter((n) => nodeKey(n) !== chosen).sort((a, b) => a.name.localeCompare(b.name));
  // Places that each lie in the world and nowhere else are no web yet.
  const any = lines.some((l) => l.sort !== "inside" || l.to.kind !== "world");
  const place = world.places.find((p) => p.id === placing);

  async function work(): Promise<void> {
    setBusy(true);
    setError(null);
    setSaid(null);
    try {
      const { added, web: now } = await api.workOutLinks(world.id);
      setWeb(now);
      setSaid(added === 0 ? "Nothing new was found in what is written about this world." : `${added} new ${added === 1 ? "link" : "links"}.`);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }
  const working = busy || web.working;
  // What came of a press is said beside what was pressed.
  const tools = (
    <>
      <div className="section-head">
        <Button onClick={() => setAdding(true)}>Add a link</Button>
        <Button onClick={() => void work()} disabled={working}>
          {working ? "Working it out" : web.workedOut ? "Work it out again" : "Work it out"}
        </Button>
      </div>
      {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}
      {said && (
        <Notice kind="ok" onDismiss={() => setSaid(null)}>
          {said}
        </Notice>
      )}
    </>
  );
  const explained = (
    <p className="muted">
      Who is what to whom, in every story of this world. It is read from what you wrote about the world, and kept up by what your stories show. The narrator goes by it.{" "}
      {!web.on && "Relationships is switched off in Settings, so stories add nothing to it."}
    </p>
  );

  return (
    <section className="section" data-page="web">
      {!any ? (
        <>
          {tools}
          {explained}
          <div className="empty">
            <p>{working ? "Reading everything that is written about this world." : "Nobody is tied to anybody yet. Work it out reads what is written about this world, with one request to the AI that takes the notes."}</p>
          </div>
        </>
      ) : (
        <>
          <Filters web={web} lines={lines} filter={filter} onChange={setFilter} />
          <div className="web-split">
            {nodes.length > 0 ? (
              <Picture worldId={world.id} people={web.people} nodes={nodes} lines={shown} chosen={one ? chosen : null} way={wayKeys} onChoose={choose} />
            ) : (
              <div className="web-box web-none">
                <p className="muted">Nothing fits those filters.</p>
                <Button onClick={() => setFilter(START)}>Back to how it starts</Button>
              </div>
            )}
            <div className="web-side">
              <Field label="Find anyone or anything">
                <input
                  type="search"
                  list="web-names"
                  value={find}
                  onChange={(e) => {
                    setFind(e.target.value);
                    const hit = everyone.find((x) => x.name.toLowerCase() === e.target.value.trim().toLowerCase());
                    if (hit) choose(nodeKey(hit));
                  }}
                />
              </Field>
              <datalist id="web-names">
                {everyone.map((e) => (
                  <option key={nodeKey(e)} value={e.name} />
                ))}
              </datalist>
              {!one && <p className="muted">Press a name to see what ties them to the rest.</p>}
              {one && (
                <div className="web-one" data-web-one={one.name} aria-live="polite">
                  <div className="section-head">
                    <h3>{one.name}</h3>
                    {(one.kind === "person" || one.kind === "place") && (
                      <Button onClick={() => setPast({ kind: one.kind as "person" | "place", id: one.id, name: one.name })}>{one.kind === "place" ? "What happened here" : "What they have been through"}</Button>
                    )}
                    {one.kind === "place" && <Button onClick={() => setPlacing(one.id)}>Rename or move it</Button>}
                    {one.kind === "story" && <a href={href.story(world.id, one.id)}>Go to the story</a>}
                  </div>
                  {(about || dead) && <p className="muted">{[dead ? "Dead." : "", about].filter(Boolean).join(" ")}</p>}
                  <div className="row" role="group" aria-label="How much of the picture is shown">
                    {STEPS.map((s) => (
                      <button key={s.steps} type="button" className="btn btn-small web-pick" aria-pressed={steps === s.steps} onClick={() => setSteps(s.steps)}>
                        {s.word}
                      </button>
                    ))}
                  </div>
                  <Field label={`How is ${one.name} connected to`}>
                    <select value={other} onChange={(e) => setOther(e.target.value)}>
                      <option value="">Pick anyone or anything on the picture</option>
                      {others.map((n) => (
                        <option key={nodeKey(n)} value={nodeKey(n)}>
                          {n.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  {other &&
                    (way ? (
                      <ol className="web-way" data-web-way={way.length}>
                        {way.map(({ line, at }) => {
                          const { word, other: to } = from(line, nodeKey(at));
                          return (
                            <li key={line.key}>
                              {at.name} {word} {to.name}
                              {line.words && <span className="fine"> {line.words}</span>}
                            </li>
                          );
                        })}
                      </ol>
                    ) : (
                      <p className="muted" data-web-way="0">
                        Nothing on the picture connects them.
                      </p>
                    ))}
                  <ul className="web-links">
                    {theirs.map((l) => {
                      const { word, other: to } = from(l, chosen!);
                      return (
                        <li key={l.key} data-link={l.kind} data-over={l.ended || undefined}>
                          <span>
                            {word}{" "}
                            <button type="button" className="web-go" onClick={() => choose(nodeKey(to))}>
                              {to.name}
                            </button>
                            {l.words && <span className="fine"> {l.words}</span>}
                            {l.ended && <span className="fine"> over{l.until ? ` since ${when(l.until)}` : ""}</span>}
                          </span>
                          {l.bond && (
                            <Button small look="quiet" onClick={() => setMending(l.bond)}>
                              Look closer
                            </Button>
                          )}
                        </li>
                      );
                    })}
                    {theirs.length === 0 && <li className="muted">Nothing ties them to anyone yet.</li>}
                  </ul>
                </div>
              )}
            </div>
          </div>
          {alone.length > 0 && (
            <p className="fine">
              Tied to nobody yet: {alone.slice(0, 40).map((p) => p.name).join(", ")}
              {alone.length > 40 ? `, and ${alone.length - 40} more` : ""}.
            </p>
          )}
          {tools}
          {explained}
        </>
      )}
      {adding && (
        <LinkForm
          world={world}
          web={web}
          from={one && one.kind !== "story" && one.kind !== "world" ? { kind: one.kind, id: one.id, name: one.name } : null}
          onClose={() => setAdding(false)}
          onSaved={(w) => {
            setAdding(false);
            setWeb(w);
          }}
        />
      )}
      {mending && (
        <LinkDetail
          worldId={world.id}
          bond={mending}
          onClose={() => setMending(null)}
          onSaved={(w) => {
            setMending(null);
            setWeb(w);
          }}
        />
      )}
      {place && (
        <PlaceForm
          worldId={world.id}
          places={world.places}
          existing={place}
          onClose={() => setPlacing(null)}
          onSaved={(w) => {
            setPlacing(null);
            onWorld(w);
            api
              .web(world.id)
              .then(setWeb)
              .catch((err: unknown) => setError(messageOf(err)));
          }}
        />
      )}
      {past && <PastOf worldId={world.id} of={past} onClose={() => setPast(null)} />}
    </section>
  );
}

// ---- who has what ---------------------------------------------------------------------------------------

/** How each way of having something is headed on a character's own page. */
const HELD: [string, string[]][] = [
  ["Wearing", ["wears"]],
  ["Carrying", ["wields", "carries"]],
  ["Owns", ["owns"]],
];

/** `of` makes it one character's: what they wear, carry and own, with nobody else's. */
export function Belongings({ world, of, onChanged }: { world: WorldDetail; of?: { id: number; name: string }; onChanged?: () => void }) {
  const { web, setWeb, error, setError } = useWeb(world.id);
  const [asked, setAsked] = useState("");
  const [found, setFound] = useState<Bond[] | null>(null);
  const [who, setWho] = useState("");
  const [how, setHow] = useState("carries");
  const [what, setWhat] = useState("");
  const [mending, setMending] = useState<Bond | null>(null);

  // The answer comes from the server, which knows a sort of thing by its word: "maces" finds "Old Bitter", a mace.
  useEffect(() => {
    const q = asked.trim();
    if (!q) {
      setFound(null);
      return;
    }
    let gone = false;
    const timer = setTimeout(() => {
      api
        .whoHas(world.id, q)
        .then((r) => {
          if (!gone) setFound(r.links);
        })
        .catch((err: unknown) => setError(messageOf(err)));
    }, 200);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [asked, world.id, web, setError]);

  if (!web) return error ? <Notice>{error}</Notice> : <Loading what="the inventory" />;
  const all = web.bonds.filter((b) => b.type === "HOLDS" && !b.ended && (!of || (b.from.kind === "person" && b.from.id === of.id)));
  const shown = found ?? all;
  const holders = [...new Map(shown.map((b) => [b.from.id, b.from])).values()].sort((a, b) => a.name.localeCompare(b.name));

  async function give(e: FormEvent): Promise<void> {
    e.preventDefault();
    try {
      setWeb(await api.addLink(world.id, { type: "HOLDS", kind: how, from: of ? of.id : Number(who), toName: what }));
      setWhat("");
      setError(null);
      onChanged?.();
    } catch (err) {
      setError(messageOf(err));
    }
  }

  if (of) {
    return (
      <section className="section" data-page="things" data-things-of={of.name}>
        {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}
        {!web.has && <p className="fine">Inventory is switched off in Settings, so stories add nothing here.</p>}
        {all.length === 0 && <p className="muted">{of.name} is not known to have anything yet. Stories fill this in as they show it.</p>}
        {HELD.map(([head, kinds]) => {
          const theirs = all.filter((b) => kinds.includes(b.kind));
          return (
            theirs.length > 0 && (
              <div key={head} className="held" data-held={head}>
                <h4>{head}</h4>
                <ul className="web-links">
                  {theirs.map((b) => (
                    <li key={b.key}>
                      <span>
                        {b.kind === "wields" ? "wields " : ""}
                        {b.to.name}
                        {b.words && <span className="fine"> {b.words}</span>}
                      </span>
                      <Button small look="quiet" onClick={() => setMending(b)}>
                        Look closer
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            )
          );
        })}
        <form className="web-give" onSubmit={(e) => void give(e)}>
          <Field label="How they have it">
            <select value={how} onChange={(e) => setHow(e.target.value)}>
              {Object.keys(BOND_KINDS.HOLDS).map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </Field>
          <Field label="What it is">
            <input type="text" value={what} onChange={(e) => setWhat(e.target.value)} maxLength={120} />
          </Field>
          <Button type="submit" disabled={!what.trim()}>
            Add it
          </Button>
        </form>
        {mending && (
          <LinkDetail
            worldId={world.id}
            bond={mending}
            onClose={() => setMending(null)}
            onSaved={(w) => {
              setMending(null);
              setWeb(w);
              onChanged?.();
            }}
          />
        )}
      </section>
    );
  }

  return (
    <section className="section" data-page="things">
      <p className="muted">
        Everything people are known to wield, wear, carry and own, in every story of this world. Ask for a mace, and everyone who has one is listed.{" "}
        {!web.has && "Inventory is switched off in Settings, so stories add nothing to it."}
      </p>
      {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}
      <Field label="Who has a...">
        <input type="search" value={asked} onChange={(e) => setAsked(e.target.value)} />
      </Field>
      {shown.length === 0 ? (
        <div className="empty">
          <p>{asked.trim() ? "Nobody is known to have one." : "Nobody is known to have anything yet. Stories fill this in as they show it."}</p>
        </div>
      ) : (
        <ul className="web-links" data-holders>
          {holders.map((h) => (
            <li key={h.id} data-holder={h.name} className="web-holder">
              <span className="now-name">{h.name}</span>
              <ul className="web-links">
                {shown
                  .filter((b) => b.from.id === h.id)
                  .map((b) => (
                    <li key={b.key}>
                      <span>
                        {b.kind} {b.to.name}
                        {b.words && <span className="fine"> {b.words}</span>}
                      </span>
                      <Button small look="quiet" onClick={() => setMending(b)}>
                        Look closer
                      </Button>
                    </li>
                  ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
      <form className="web-give" onSubmit={(e) => void give(e)}>
        <Field label="Give someone something">
          <select value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">Pick someone</option>
            {withoutEnemies(world.people).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="How they have it">
          <select value={how} onChange={(e) => setHow(e.target.value)}>
            {Object.keys(BOND_KINDS.HOLDS).map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </Field>
        <Field label="What it is">
          <input type="text" value={what} onChange={(e) => setWhat(e.target.value)} maxLength={120} />
        </Field>
        <Button type="submit" disabled={!who || !what.trim()}>
          Add it
        </Button>
      </form>
      {mending && (
        <LinkDetail
          worldId={world.id}
          bond={mending}
          onClose={() => setMending(null)}
          onSaved={(w) => {
            setMending(null);
            setWeb(w);
          }}
        />
      )}
    </section>
  );
}

// ---- revenge ------------------------------------------------------------------------------------------------

const STRENGTH = ["", "Might want", "Would likely want", "Would surely want"];

export function Revenge({ world }: { world: WorldDetail }) {
  const { web, setWeb, error, setError } = useWeb(world.id);
  const [sent, setSent] = useState<string[]>([]);
  if (!web) return error ? <Notice>{error}</Notice> : <Loading what="who is dead" />;
  const run = (go: Promise<WebView>, then?: () => void): void => {
    go.then((w) => {
      setWeb(w);
      setError(null);
      then?.();
    }).catch((err: unknown) => setError(messageOf(err)));
  };
  return (
    <section className="section" data-page="revenge">
      <p className="muted">
        Whoever a story has shown die, and who would want an answer for it. Word has to reach them first: from someone who was there, from open talk, or from one person to the next along their links. The
        narrator is told of those who have heard.
      </p>
      {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}
      {web.deaths.length === 0 ? (
        <div className="empty">
          <p>Nobody has died in this world yet.</p>
        </div>
      ) : (
        <ul className="web-deaths">
          {web.deaths.map((d: DeathView) => (
            <li key={d.id} data-death={d.who.name}>
              <div className="section-head">
                <h3>{d.who.name}</h3>
                <Button small look="quiet" onClick={() => run(api.removeDeath(world.id, d.id))}>
                  They did not die
                </Button>
              </div>
              <p className="muted">{[d.by ? `Killed by ${d.by.name}` : "", d.how, d.place, when(d.when), d.storyTitle].filter(Boolean).join(", ")}</p>
              {d.quote && <blockquote className="fact-quote">{d.quote}</blockquote>}
              {d.avengers.length === 0 ? (
                <p className="fine">Nobody close to them is known. Links under Relationships say who is.</p>
              ) : (
                <ul className="web-links">
                  {d.avengers.map((a) => (
                    <li key={a.personId} data-avenger={a.name} data-heard={a.heard}>
                      <span>
                        <span className="now-name">{a.name}</span> <span className="fine">{a.why}</span>
                        <br />
                        <span className="fine">
                          {STRENGTH[a.strength]} an answer. {a.heard ? `Has heard: ${a.how}.` : `${a.how.slice(0, 1).toUpperCase()}${a.how.slice(1)}.`}
                          {a.heard && d.by ? (a.knowsWho ? ` Knows it was ${d.by.name}.` : " Does not know who did it.") : ""}
                          {a.torn ? ` Torn: ${a.name} ${a.torn}.` : ""}
                        </span>
                      </span>
                      {a.heard &&
                        (sent.includes(`${d.id}-${a.personId}`) ? (
                          <a className="fine" href={href.world(world.id, "plots")}>
                            On the way, under Plots
                          </a>
                        ) : (
                          <Button small onClick={() => run(api.revengePlot(world.id, d.id, a.personId), () => setSent((s) => [...s, `${d.id}-${a.personId}`]))}>
                            Set them on it
                          </Button>
                        ))}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
