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
import { Button, Field, Loading, Modal, Notice } from "../ui.tsx";
import { layOut } from "../webmap.ts";

const keyOf = (e: Pick<End, "kind" | "id">): string => `${e.kind}-${e.id}`;
const when = (day: string): string => (day.trim() ? (isStoryDate(day) ? formatStoryTime(day, { short: true }) : day) : "");

/** A link as it reads from one of its ends. */
function wordsFrom(b: Bond, key: string): { word: string; other: End } {
  const info = kindInfo(b.type, b.kind);
  const outward = keyOf(b.from) === key;
  return { word: outward ? (info?.words ?? b.kind) : (info?.back ?? info?.words ?? b.kind), other: outward ? b.to : b.from };
}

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
export function Visited({ worldId, stamp }: { worldId: string; stamp: string }) {
  const [places, setPlaces] = useState<string[]>([]);
  const [past, setPast] = useState<string | null>(null);
  useEffect(() => {
    api
      .visited(worldId)
      .then((r) => setPlaces(r.places))
      .catch(() => {});
  }, [worldId, stamp]);
  if (places.length === 0) return null;
  return (
    <div data-visited>
      <h3>Other places your stories have been</h3>
      <div className="card-list">
        {places.map((name) => (
          <div key={name} className="place-row">
            <span>{name}</span>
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

function Picture({ ends, bonds, chosen, onChoose }: { ends: End[]; bonds: Bond[]; chosen: string | null; onChoose: (key: string | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 520 });
  const tall = size.h > size.w;
  const shape = ends.map(keyOf).join(" ") + "|" + bonds.map((b) => `${keyOf(b.from)}>${keyOf(b.to)}`).join(" ");
  // Laid out again only when who is tied to whom has changed, not on every word that is mended.
  const spots = useMemo(() => new Map(layOut(ends.map(keyOf), bonds.map((b) => [keyOf(b.from), keyOf(b.to)] as const), tall).map((s) => [s.key, s])), [shape, tall]);
  const [view, setView] = useState<View | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const see = new ResizeObserver(() => setSize({ w: el.clientWidth || 800, h: el.clientHeight || 520 }));
    see.observe(el);
    return () => see.disconnect();
  }, []);
  // All of it in sight to begin with. The names keep their size as long as there is room for them.
  const whole = useMemo((): View => {
    const all = [...spots.values()];
    if (all.length === 0) return { x: size.w / 2, y: size.h / 2, scale: 1 };
    const [x0, x1] = [Math.min(...all.map((s) => s.x)) - 90, Math.max(...all.map((s) => s.x)) + 90];
    const [y0, y1] = [Math.min(...all.map((s) => s.y)) - 30, Math.max(...all.map((s) => s.y)) + 30];
    const scale = Math.min(1.1, Math.max(0.3, Math.min(size.w / (x1 - x0), size.h / (y1 - y0))));
    return { scale, x: size.w / 2 - ((x0 + x1) / 2) * scale, y: size.h / 2 - ((y0 + y1) / 2) * scale };
  }, [spots, size]);
  useEffect(() => setView(null), [spots]);
  const at = view ?? whole;
  const near = useMemo(() => new Set(chosen === null ? [] : [chosen, ...bonds.filter((b) => keyOf(b.from) === chosen || keyOf(b.to) === chosen).map((b) => (keyOf(b.from) === chosen ? keyOf(b.to) : keyOf(b.from)))]), [chosen, bonds]);

  const zoom = (by: number, px = size.w / 2, py = size.h / 2): void =>
    setView(() => {
      const scale = Math.min(2.5, Math.max(0.25, at.scale * by));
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
        <g transform={`translate(${at.x} ${at.y}) scale(${at.scale})`} style={{ fontSize: `${(14 / Math.min(1, Math.max(0.55, at.scale))).toFixed(1)}px` }}>
          {bonds.map((b) => {
            const a = spots.get(keyOf(b.from));
            const z = spots.get(keyOf(b.to));
            if (!a || !z) return null;
            const mine = chosen !== null && (keyOf(b.from) === chosen || keyOf(b.to) === chosen);
            return (
              <g key={b.key} className={mine ? "web-tie web-tie-near" : chosen === null ? "web-tie" : "web-tie web-far"}>
                <line x1={a.x} y1={a.y} x2={z.x} y2={z.y} />
                {mine && (
                  <text x={(a.x + z.x) / 2} y={(a.y + z.y) / 2 - 4}>
                    {b.words || b.kind}
                  </text>
                )}
              </g>
            );
          })}
          {ends.map((e) => {
            const s = spots.get(keyOf(e));
            if (!s) return null;
            const key = keyOf(e);
            const look = [`web-name web-${e.kind}`, key === chosen ? "web-chosen" : "", chosen !== null && !near.has(key) ? "web-far" : ""].filter(Boolean).join(" ");
            return (
              <g
                key={key}
                className={look}
                transform={`translate(${s.x} ${s.y})`}
                role="button"
                tabIndex={0}
                aria-pressed={key === chosen}
                data-web-name={e.name}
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
                <text>{e.name.length > 26 ? `${e.name.slice(0, 25)}…` : e.name}</text>
              </g>
            );
          })}
        </g>
      </svg>
      <div className="web-zoom">
        <Button small onClick={() => zoom(1.3)} aria-label="Closer">
          Closer
        </Button>
        <Button small onClick={() => zoom(1 / 1.3)} aria-label="Further">
          Further
        </Button>
        <Button small onClick={() => setView(null)}>
          All of it
        </Button>
      </div>
    </div>
  );
}

// ---- the page of the web ------------------------------------------------------------------------------

export function Web({ world }: { world: WorldDetail }) {
  const { web, setWeb, error, setError } = useWeb(world.id);
  const [chosen, setChosen] = useState<string | null>(null);
  const [find, setFind] = useState("");
  const [adding, setAdding] = useState(false);
  const [mending, setMending] = useState<Bond | null>(null);
  const [past, setPast] = useState<{ kind: "person" | "place"; id: number; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);

  const holding = useMemo(() => (web?.bonds ?? []).filter((b) => !b.ended && b.type !== "HOLDS"), [web]);
  const ends = useMemo(() => {
    const out = new Map<string, End>();
    for (const b of holding) for (const e of [b.from, b.to]) out.set(keyOf(e), e);
    return [...out.values()];
  }, [holding]);
  if (!web) return error ? <Notice>{error}</Notice> : <Loading what="the web" />;

  const everyone: End[] = [
    ...web.people.map((p) => ({ kind: "person" as const, id: p.id, name: p.name })),
    ...web.factions.map((f) => ({ kind: "faction" as const, id: f.id, name: f.name })),
    ...web.places.map((p) => ({ kind: "place" as const, id: p.id, name: p.name })),
  ];
  const one = everyone.find((e) => keyOf(e) === chosen) ?? null;
  const theirs = one ? web.bonds.filter((b) => keyOf(b.from) === chosen || keyOf(b.to) === chosen) : [];
  const about = one?.kind === "person" ? web.people.find((p) => p.id === one.id)?.summary : one?.kind === "faction" ? web.factions.find((f) => f.id === one.id)?.about : "";
  const dead = one?.kind === "person" && web.people.find((p) => p.id === one.id)?.dead;
  // An enemy out of a fight shows here once something ties them to someone, and not before.
  const alone = withoutEnemies(world.people).filter((p) => !ends.some((e) => e.kind === "person" && e.id === p.id));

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

  return (
    <section className="section" data-page="web">
      <div className="section-head">
        <Button onClick={() => setAdding(true)}>Add a link</Button>
        <Button onClick={() => void work()} disabled={working}>
          {working ? "Working it out" : web.workedOut ? "Work it out again" : "Work it out"}
        </Button>
      </div>
      <p className="muted">
        Who is what to whom, in every story of this world. It is read from what you wrote about the world, and kept up by what your stories show. The narrator goes by it.{" "}
        {!web.on && "Keeping links is switched off in Settings, so stories add nothing to it."}
      </p>
      {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}
      {said && (
        <Notice kind="ok" onDismiss={() => setSaid(null)}>
          {said}
        </Notice>
      )}
      {ends.length === 0 ? (
        <div className="empty">
          <p>{working ? "Reading everything that is written about this world." : "Nobody is tied to anybody yet. Work it out reads what is written about this world, with one request to the AI that takes the notes."}</p>
        </div>
      ) : (
        <>
          <Field label="Find someone, a place or a faction">
            <input
              type="search"
              list="web-names"
              value={find}
              onChange={(e) => {
                setFind(e.target.value);
                const hit = everyone.find((x) => x.name.toLowerCase() === e.target.value.trim().toLowerCase());
                if (hit) setChosen(keyOf(hit));
              }}
            />
          </Field>
          <datalist id="web-names">
            {everyone.map((e) => (
              <option key={keyOf(e)} value={e.name} />
            ))}
          </datalist>
          <Picture ends={ends} bonds={holding} chosen={chosen} onChoose={setChosen} />
        </>
      )}
      {one && (
        <div className="web-one" data-web-one={one.name} aria-live="polite">
          <div className="section-head">
            <h3>{one.name}</h3>
            {one.kind !== "faction" && (
              <Button onClick={() => setPast({ kind: one.kind as "person" | "place", id: one.id, name: one.name })}>{one.kind === "place" ? "What happened here" : "What they have been through"}</Button>
            )}
          </div>
          {(about || dead) && <p className="muted">{[dead ? "Dead." : "", about].filter(Boolean).join(" ")}</p>}
          <ul className="web-links">
            {theirs.map((b) => {
              const { word, other } = wordsFrom(b, chosen!);
              return (
                <li key={b.key} data-link={b.kind} data-over={b.ended || undefined}>
                  <span>
                    {word}{" "}
                    {other.kind === "item" ? (
                      other.name
                    ) : (
                      <button type="button" className="web-go" onClick={() => setChosen(keyOf(other))}>
                        {other.name}
                      </button>
                    )}
                    {b.words && <span className="fine"> {b.words}</span>}
                    {b.ended && <span className="fine"> over{b.until ? ` since ${when(b.until)}` : ""}</span>}
                  </span>
                  <Button small look="quiet" onClick={() => setMending(b)}>
                    Look closer
                  </Button>
                </li>
              );
            })}
            {theirs.length === 0 && <li className="muted">Nothing ties them to anyone yet.</li>}
          </ul>
        </div>
      )}
      {ends.length > 0 && alone.length > 0 && (
        <p className="fine">
          Tied to nobody yet: {alone.slice(0, 40).map((p) => p.name).join(", ")}
          {alone.length > 40 ? `, and ${alone.length - 40} more` : ""}.
        </p>
      )}
      {adding && (
        <LinkForm
          world={world}
          web={web}
          from={one}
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
      {past && <PastOf worldId={world.id} of={past} onClose={() => setPast(null)} />}
    </section>
  );
}

// ---- who has what ---------------------------------------------------------------------------------------

export function Belongings({ world }: { world: WorldDetail }) {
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

  if (!web) return error ? <Notice>{error}</Notice> : <Loading what="who has what" />;
  const all = web.bonds.filter((b) => b.type === "HOLDS" && !b.ended);
  const shown = found ?? all;
  const holders = [...new Map(shown.map((b) => [b.from.id, b.from])).values()].sort((a, b) => a.name.localeCompare(b.name));

  async function give(e: FormEvent): Promise<void> {
    e.preventDefault();
    try {
      setWeb(await api.addLink(world.id, { type: "HOLDS", kind: how, from: Number(who), toName: what }));
      setWhat("");
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    }
  }

  return (
    <section className="section" data-page="things">
      <p className="muted">Everything people are known to wield, wear, carry and own, in every story of this world. Ask for a mace, and everyone who has one is listed.</p>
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
        Whoever a story has shown die, and who would want an answer for it. Word has to reach them first: from someone who was there, from open talk, or from one person to the next along the web. The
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
                <p className="fine">Nobody close to them is known. Links on the web say who is.</p>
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
