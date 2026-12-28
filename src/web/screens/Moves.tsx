// How a world moves beyond the scene: the dated list of what has happened,
// the plots that move it, and a story the app plays by itself.
//
// These are the author's pages. Nothing sealed is ever sent to them, and
// they decide nothing: what reaches which story, and when, is worked out on
// the server.

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  PLOT_LIMITS,
  PRETEND_LABEL,
  REACH,
  type Happening,
  type HappeningInput,
  type Plot,
  type PlotInput,
  type PlotState,
  type PlotStep,
  type PretendKind,
  type WorldMoves,
} from "../../shared/world.ts";
import type { WorldDetail } from "../../shared/types.ts";
import { formatStoryTime } from "../../shared/time.ts";
import { api, messageOf, type SecondInput } from "../api.ts";
import { go, href, useApp } from "../App.tsx";
import { isPickerTime } from "../lib.ts";
import { KeptLine } from "../starters.tsx";
import { TakeAway } from "../deleting.tsx";
import { Button, Field, Loading, Modal, Notice, NumberInput } from "../ui.tsx";

/** Loads how the world has moved, once, for whichever part of the page asks. */
function useMoves(worldId: string): { moves: WorldMoves | null; error: string | null; setMoves: (m: WorldMoves) => void; reload: () => Promise<void> } {
  const [moves, setMoves] = useState<WorldMoves | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setMoves(await api.moves(worldId));
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    }
  }, [worldId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { moves, error, setMoves, reload };
}

/** The names of the world's places, offered while typing a place. */
function PlaceNames({ world, id }: { world: WorldDetail; id: string }) {
  return (
    <datalist id={id}>
      {world.places.map((p) => (
        <option key={p.id} value={p.name} />
      ))}
    </datalist>
  );
}

// ---- what has happened ---------------------------------------------------------------

const STATE_LABEL: Record<Happening["state"], string> = {
  true: "",
  waiting: "Waiting for a yes",
  not_now: "Put off",
  never: "Kept out for good",
};

const FROM_LABEL: Record<Happening["from"], string> = {
  plot: "A plot moved",
  story: "A story showed it",
  hand: "Written by hand",
};

export function Happened({ world }: { world: WorldDetail }) {
  const { moves, error, setMoves } = useMoves(world.id);
  const [editing, setEditing] = useState<Happening | "new" | null>(null);

  if (error) return <Notice>{error}</Notice>;
  if (!moves) return <Loading what="what has happened" />;

  // Newest first: it is read as a record, from now backwards.
  const list = [...moves.happenings].sort((a, b) => (a.when < b.when ? 1 : a.when > b.when ? -1 : b.id - a.id));

  return (
    <section className="section" data-moves="happened">
      <div className="section-head">
        <h3>What has happened</h3>
        <Button onClick={() => setEditing("new")}>
          Add something by hand
        </Button>
      </div>
      <p className="muted">
        The world's own record, with a date on every line. A line gets here when a plot moves, when a story shows something the rest of the world could come to know, or when you write it. Each
        story is told only what would have reached its player's character: at once in the same place, after about {REACH.nearHours} hours in the same part of the world, after {REACH.tieDays} days
        when it is about someone they know, after {REACH.wideDays} days for news of the whole world, and otherwise never.
      </p>
      {list.length === 0 ? (
        <div className="empty">
          <p>Nothing is on the record yet.</p>
        </div>
      ) : (
        <ul className="memory-list">
          {list.map((h) => (
            <li key={h.id} className="card" data-happening={h.id}>
              <div className="fact-top">
                <p className="fact-text">{h.what}</p>
                <Button small onClick={() => setEditing(h)}>
                  Change
                </Button>
              </div>
              <div className="fact-meta">
                {h.where}. {formatStoryTime(h.when)}. {h.who}.
              </div>
              {h.cause && <p className="fine">What caused it: {h.cause}</p>}
              <div className="fact-badges">
                <span className="badge">{h.from === "story" && h.storyTitle ? `Shown in ${h.storyTitle}` : FROM_LABEL[h.from]}</span>
                {h.size === "big" && <span className="badge">A big change</span>}
                {h.seen === "witnessed" && <span className="badge">Only those who were there know</span>}
                {h.wide && <span className="badge">News for the whole world</span>}
                {STATE_LABEL[h.state] && <span className="badge badge-warn">{STATE_LABEL[h.state]}</span>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <HappeningForm
          world={world}
          existing={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={(next) => {
            setEditing(null);
            setMoves(next);
          }}
        />
      )}
    </section>
  );
}

function HappeningForm({ world, existing, onSaved, onClose }: { world: WorldDetail; existing?: Happening; onSaved: (next: WorldMoves) => void; onClose: () => void }) {
  const [input, setInput] = useState<HappeningInput>({
    what: existing?.what ?? "",
    who: existing?.who ?? "",
    where: existing?.where ?? "",
    when: existing?.when ?? "",
    size: existing?.size ?? "small",
    seen: existing?.seen ?? "open",
    wide: existing?.wide ?? false,
    cause: existing?.cause ?? "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(request: () => Promise<WorldMoves>): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      onSaved(await request());
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  function save(e: FormEvent): void {
    e.preventDefault();
    void run(() => (existing ? api.changeHappening(world.id, existing.id, input) : api.addHappening(world.id, input)));
  }

  const ready = input.what.trim() && input.who.trim() && input.where.trim() && isPickerTime(input.when) && (input.size === "small" || input.cause.trim());

  return (
    <Modal
      title={existing ? "Change what happened" : "Something that happened"}
      onClose={onClose}
      wide
      footer={
        <>
          {existing && (
            <TakeAway title="Take it off the record?" sure="The line goes for good. No story is told of it from now on." disabled={busy} onTake={() => void run(() => api.removeHappening(world.id, existing.id))}>
              Take it off the record
            </TakeAway>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="happening-form" disabled={busy || !ready}>
            Save
          </Button>
        </>
      }
    >
      <form id="happening-form" className="form" onSubmit={save}>
        <Field label="What changed" hint="One sentence, with the names in it, saying what is now so.">
          <textarea value={input.what} onChange={(e) => setInput({ ...input, what: e.target.value })} rows={2} maxLength={400} required autoFocus={!existing} />
        </Field>
        <div className="form-two">
          <Field label="Who" hint="Who it happened to, or who did it. A story whose character knows them hears sooner.">
            <input type="text" value={input.who} onChange={(e) => setInput({ ...input, who: e.target.value })} maxLength={200} required />
          </Field>
          <Field label="Where" hint="A place on the Places page puts it in that part of the world.">
            <input type="text" list="happening-places" value={input.where} onChange={(e) => setInput({ ...input, where: e.target.value })} maxLength={200} required />
          </Field>
        </div>
        <PlaceNames world={world} id="happening-places" />
        <Field label="When" hint="A story whose clock is earlier than this is told nothing about it.">
          <input type="datetime-local" value={isPickerTime(input.when) ? input.when.slice(0, 16) : ""} onChange={(e) => setInput({ ...input, when: e.target.value })} required />
        </Field>
        <Field label="Who could come to know">
          <select value={input.seen} onChange={(e) => setInput({ ...input, seen: e.target.value === "witnessed" ? "witnessed" : "open" })}>
            <option value="open">Anyone, once word has had time to travel</option>
            <option value="witnessed">Only those who were there</option>
          </select>
        </Field>
        <label className="check">
          <input type="checkbox" checked={input.wide} onChange={(e) => setInput({ ...input, wide: e.target.checked })} />
          <span>News for the whole world, such as a war, a ruler or a disaster</span>
        </label>
        <label className="check">
          <input type="checkbox" checked={input.size === "big"} onChange={(e) => setInput({ ...input, size: e.target.checked ? "big" : "small" })} />
          <span>A big change: a death, a war, a place destroyed</span>
        </label>
        <Field label="What caused it" hint={input.size === "big" ? "A big change has to have a cause on record." : "Optional for something small."}>
          <textarea value={input.cause} onChange={(e) => setInput({ ...input, cause: e.target.value })} rows={2} maxLength={400} required={input.size === "big"} />
        </Field>
        <p className="fine">What you write here yourself is simply so. It does not ask you again, even when it is big.</p>
        {error && <Notice>{error}</Notice>}
      </form>
    </Modal>
  );
}

// ---- plots ---------------------------------------------------------------------------

const PLOT_STATE: Record<PlotState, string> = {
  moving: "Moving",
  waiting: "Waiting on a big change",
  stopped: "Stopped",
  done: "Played out",
};

export function Plots({ world }: { world: WorldDetail }) {
  const { moves, error, setMoves } = useMoves(world.id);
  const [editing, setEditing] = useState<Plot | "new" | null>(null);

  if (error) return <Notice>{error}</Notice>;
  if (!moves) return <Loading what="the plots" />;

  return (
    <section className="section" data-moves="plots">
      <div className="section-head">
        <h3>Plots</h3>
        <Button onClick={() => setEditing("new")}>
          Add a plot
        </Button>
      </div>
      <p className="muted">
        A plot is something someone in this world is doing whether or not a story is watching: who, what they want, and the steps they will take, each a number of days after the one before. When
        a story's clock reaches a step, the step happens and goes on the record. No AI decides any of it. A step that is a big change asks first, when a scene ends.
      </p>
      <KeptLine kept={world.kept} only="plots" />
      {moves.plots.length === 0 ? (
        <div className="empty">
          <p>{world.kept?.plots ? "No plots that this page can show." : "No plots yet, so nothing in this world moves unless a story moves it."}</p>
        </div>
      ) : (
        <ul className="memory-list">
          {moves.plots.map((p) => (
            <li key={p.id} className="card" data-plot={p.id}>
              <div className="fact-top">
                <p className="fact-text">{p.title}</p>
                <Button small onClick={() => setEditing(p)}>
                  Change
                </Button>
              </div>
              <div className="fact-meta">
                Behind it: {p.who}. What they want: {p.wants}
              </div>
              <ol className="plot-steps">
                {p.steps.map((s, i) => {
                  // The newest step of a waiting plot has asked and not been answered; of a stopped one, it was kept out.
                  const held = i === p.done - 1 && (p.state === "waiting" || p.state === "stopped");
                  const stands = held ? (p.state === "waiting" ? "Waiting for a yes, dated" : "Kept out for good, dated") : i < p.done ? "Happened" : "Due";
                  return (
                    <li key={i} className={i < p.done && !held ? "plot-step plot-step-done" : "plot-step"} data-step={held ? "held" : i < p.done ? "done" : "due"}>
                      <span className="plot-step-what">{s.what}</span>
                      <span className="fine">
                        {stands} {p.dates[i] ? formatStoryTime(p.dates[i]) : `${s.afterDays} ${s.afterDays === 1 ? "day" : "days"} after the step before`}
                        {s.size === "big" ? ". A big change" : ""}
                        {s.seen === "witnessed" ? ". Seen only by those there" : ""}
                      </span>
                    </li>
                  );
                })}
              </ol>
              <div className="fact-badges">
                <span className={p.state === "moving" ? "badge" : "badge badge-warn"}>{PLOT_STATE[p.state]}</span>
                <span className="badge">
                  {p.done} of {p.steps.length} steps
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <PlotForm
          world={world}
          existing={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={(next) => {
            setEditing(null);
            setMoves(next);
          }}
        />
      )}
    </section>
  );
}

const NEW_STEP: PlotStep = { what: "", who: "", where: "", afterDays: 1, size: "small", seen: "open", wide: false };

function PlotForm({ world, existing, onSaved, onClose }: { world: WorldDetail; existing?: Plot; onSaved: (next: WorldMoves) => void; onClose: () => void }) {
  const [input, setInput] = useState<PlotInput>({
    title: existing?.title ?? "",
    who: existing?.who ?? "",
    wants: existing?.wants ?? "",
    where: existing?.where ?? "",
    starts: existing?.starts ?? "",
    steps: existing?.steps.map((s) => ({ ...s })) ?? [{ ...NEW_STEP }],
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const done = existing?.done ?? 0;

  async function run(request: () => Promise<WorldMoves>): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      onSaved(await request());
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  function save(e: FormEvent): void {
    e.preventDefault();
    void run(() => (existing ? api.changePlot(world.id, existing.id, input) : api.addPlot(world.id, input)));
  }

  const setStep = (i: number, change: Partial<PlotStep>): void => setInput({ ...input, steps: input.steps.map((s, at) => (at === i ? { ...s, ...change } : s)) });
  const ready = input.title.trim() && input.who.trim() && input.wants.trim() && isPickerTime(input.starts) && input.steps.length > 0 && input.steps.every((s) => s.what.trim());

  return (
    <Modal
      title={existing ? existing.title : "A new plot"}
      onClose={onClose}
      wide
      footer={
        <>
          {existing && (
            <TakeAway
              title={`Take away ${existing.title}?`}
              sure="The plot and the steps still to come go for good. What has already happened because of it stays on the record."
              disabled={busy}
              onTake={() => void run(() => api.removePlot(world.id, existing.id))}
            >
              Take it away
            </TakeAway>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="plot-form" disabled={busy || !ready}>
            Save
          </Button>
        </>
      }
    >
      <form id="plot-form" className="form" onSubmit={save}>
        <Field label="Name" hint="For your eyes. No story is ever told it.">
          <input type="text" value={input.title} onChange={(e) => setInput({ ...input, title: e.target.value })} maxLength={120} required autoFocus={!existing} />
        </Field>
        <div className="form-two">
          <Field label="Who is behind it">
            <input type="text" value={input.who} onChange={(e) => setInput({ ...input, who: e.target.value })} maxLength={200} required />
          </Field>
          <Field label="Where it mostly happens" hint="A step with no place of its own happens here.">
            <input type="text" list="plot-places" value={input.where} onChange={(e) => setInput({ ...input, where: e.target.value })} maxLength={200} />
          </Field>
        </div>
        <PlaceNames world={world} id="plot-places" />
        <Field label="What they want">
          <textarea value={input.wants} onChange={(e) => setInput({ ...input, wants: e.target.value })} rows={2} maxLength={PLOT_LIMITS.text} required />
        </Field>
        <Field label="The day it starts" hint="The first step is counted from here, in story time.">
          <input type="datetime-local" value={isPickerTime(input.starts) ? input.starts.slice(0, 16) : ""} onChange={(e) => setInput({ ...input, starts: e.target.value })} required />
        </Field>

        <div className="section-head">
          <h3>Steps</h3>
          <Button small onClick={() => setInput({ ...input, steps: [...input.steps, { ...NEW_STEP }] })} disabled={input.steps.length >= PLOT_LIMITS.steps}>
            Add a step
          </Button>
        </div>
        {input.steps.map((s, i) => {
          const happened = i < done;
          return (
            <fieldset key={i} className="card plot-step-form" disabled={happened} data-step-form={i}>
              <legend className="fine">
                Step {i + 1}
                {happened ? ", which has happened and stays as it happened" : ""}
              </legend>
              <Field label="What changes" hint="One sentence saying what is so once this step has happened.">
                <textarea value={s.what} onChange={(e) => setStep(i, { what: e.target.value })} rows={2} maxLength={PLOT_LIMITS.text} required />
              </Field>
              <div className="form-two">
                <Field label="Days after the step before" hint={i === 0 ? "Counted from the day the plot starts." : undefined}>
                  <NumberInput min={0} max={PLOT_LIMITS.afterDays} value={s.afterDays} onChange={(afterDays) => setStep(i, { afterDays })} required />
                </Field>
                <Field label="Where, if somewhere else">
                  <input type="text" list="plot-places" value={s.where} onChange={(e) => setStep(i, { where: e.target.value })} maxLength={200} />
                </Field>
              </div>
              <Field label="Who could come to know">
                <select value={s.seen} onChange={(e) => setStep(i, { seen: e.target.value === "witnessed" ? "witnessed" : "open" })}>
                  <option value="open">Anyone, once word has had time to travel</option>
                  <option value="witnessed">Only those who were there</option>
                </select>
              </Field>
              <label className="check">
                <input type="checkbox" checked={s.size === "big"} onChange={(e) => setStep(i, { size: e.target.checked ? "big" : "small" })} />
                <span>A big change, which asks before it is so</span>
              </label>
              <label className="check">
                <input type="checkbox" checked={s.wide} onChange={(e) => setStep(i, { wide: e.target.checked })} />
                <span>News for the whole world</span>
              </label>
              {!happened && input.steps.length > 1 && (
                <div>
                  <Button small onClick={() => setInput({ ...input, steps: input.steps.filter((_, at) => at !== i) })}>
                    Take this step out
                  </Button>
                </div>
              )}
            </fieldset>
          );
        })}
        <p className="fine">You can read every plot here, so do not write one you want to be surprised by.</p>
        {error && <Notice>{error}</Notice>}
      </form>
    </Modal>
  );
}

// ---- a story the app plays -------------------------------------------------------------

const PRETEND_BLURB: Record<PretendKind, string> = {
  wrecker: "Breaks things, picks fights and does what a careful player would not.",
  quiet: "Keeps their head down, says little and goes where the day takes them.",
  liar: "Tells people things that are not so, and tells different people different things.",
};

export function SecondStory({ world }: { world: WorldDetail }) {
  const { app } = useApp();
  const { moves, error, setMoves, reload } = useMoves(world.id);
  const [starting, setStarting] = useState(false);
  const [opening, setOpening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const second = moves?.second ?? null;
  const playing = second?.playing === true;

  // While it is playing a scene, look again every few seconds so the count moves.
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => void reload(), 4000);
    return () => window.clearInterval(timer);
  }, [playing, reload]);

  if (error) return <Notice>{error}</Notice>;
  if (!moves) return null;

  const running = second !== null && !second.opened;
  const follows = second ? (world.stories.find((s) => s.id === second.followsStoryId)?.title ?? "a story") : "";

  async function run(request: () => Promise<WorldMoves>): Promise<WorldMoves | null> {
    setBusy(true);
    setProblem(null);
    try {
      const next = await request();
      setMoves(next);
      return next;
    } catch (err) {
      setProblem(messageOf(err));
      return null;
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="section" data-moves="second">
      <div className="section-head">
        <h3>A story the app plays</h3>
        {!running && (
          <Button onClick={() => setStarting(true)} disabled={world.stories.length === 0 || world.people.length < 2}>
            Start one
          </Button>
        )}
      </div>
      <p className="muted">
        The app can play a second story in this world by itself, one scene for every scene you end, on the same dates. A pretend player writes its player's lines, and the narrator is not told the
        difference. You cannot read it until you open it. Until then all you get of it is what would reach your own character.
      </p>
      {problem && <Notice onDismiss={() => setProblem(null)}>{problem}</Notice>}
      {running && second && (
        <div className="card" data-second="running">
          <p className="fact-text">A story is running that nobody may read yet.</p>
          <div className="fact-meta">
            It keeps pace with {follows}. {second.replies} {second.replies === 1 ? "reply" : "replies"} played so far{playing ? ", and it is playing a scene now" : ""}.
          </div>
          {second.problem && (
            <Notice>
              <p>It stopped: {second.problem}</p>
              <p>
                <Button small onClick={() => void run(() => api.retrySecond(world.id))} disabled={busy}>
                  Carry on
                </Button>
              </p>
            </Notice>
          )}
          {app.pretendIsNarrator && <p className="fine">The pretend player is using the same AI as the narrator. A different one makes a harder test. You can choose it in Settings.</p>}
          <div className="fact-actions">
            <Button small onClick={() => setOpening(true)} disabled={busy || playing}>
              Open everything
            </Button>
          </div>
        </div>
      )}
      {second?.opened && <p className="fine">The last one has been opened. It is listed with the other stories above.</p>}

      {starting && (
        <SecondForm
          world={world}
          onClose={() => setStarting(false)}
          onStarted={(next) => {
            setStarting(false);
            setMoves(next);
          }}
        />
      )}
      {opening && (
        <Modal
          title="Open everything?"
          onClose={() => setOpening(false)}
          footer={
            <>
              <Button onClick={() => setOpening(false)}>Keep it sealed</Button>
              <Button
                look="primary"
                disabled={busy}
                onClick={() =>
                  void (async () => {
                    setBusy(true);
                    setProblem(null);
                    try {
                      const opened = await api.openSecond(world.id);
                      setOpening(false);
                      go(href.story(world.id, opened.storyId));
                    } catch (err) {
                      setOpening(false);
                      setProblem(messageOf(err));
                    } finally {
                      setBusy(false);
                    }
                  })()
                }
              >
                Open it
              </Button>
            </>
          }
        >
          <p>The second story, and everything it left behind in this world, becomes readable like any other story. It stops playing by itself.</p>
          <p>It cannot be sealed again.</p>
        </Modal>
      )}
    </section>
  );
}

function SecondForm({ world, onStarted, onClose }: { world: WorldDetail; onStarted: (next: WorldMoves) => void; onClose: () => void }) {
  const { app } = useApp();
  const firstStory = world.stories[0];
  const [followsStoryId, setFollows] = useState<number>(firstStory?.id ?? 0);
  const yours = world.stories.find((s) => s.id === followsStoryId)?.playerId;
  const playable = world.people.filter((p) => p.id !== yours);
  const [playerId, setPlayerId] = useState<number>(playable[0]?.id ?? 0);
  const [kind, setKind] = useState<PretendKind>("quiet");
  const [goal, setGoal] = useState("");
  const [opening, setOpening] = useState("");
  const [places, setPlaces] = useState("");
  const [turns, setTurns] = useState(4);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const placeList = places
    .split("\n")
    .map((p) => p.trim())
    .filter(Boolean);

  async function start(e: FormEvent): Promise<void> {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const input: SecondInput = { playerId: playable.some((p) => p.id === playerId) ? playerId : (playable[0]?.id ?? 0), kind, goal, opening, followsStoryId, places: placeList, turns };
      onStarted(await api.startSecond(world.id, input));
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      title="A story the app plays"
      onClose={onClose}
      wide
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="second-form" disabled={busy || !goal.trim() || placeList.length === 0}>
            Start it, sealed
          </Button>
        </>
      }
    >
      <form id="second-form" className="form" onSubmit={(e) => void start(e)}>
        <div className="form-two">
          <Field label="Which of your stories it keeps pace with" hint="It plays one scene each time you end one there, on that scene's date.">
            <select value={followsStoryId} onChange={(e) => setFollows(Number(e.target.value))}>
              {world.stories.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Who the app plays" hint="Anyone but the person you play in that story.">
            <select value={playable.some((p) => p.id === playerId) ? playerId : (playable[0]?.id ?? 0)} onChange={(e) => setPlayerId(Number(e.target.value))}>
              {playable.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="How it plays" hint={PRETEND_BLURB[kind]}>
          <select value={kind} onChange={(e) => setKind(e.target.value as PretendKind)}>
            {(Object.keys(PRETEND_LABEL) as PretendKind[]).map((k) => (
              <option key={k} value={k}>
                {PRETEND_LABEL[k]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="What that person wants" hint="The pretend player is told who it is, this, and its habits. Nothing else.">
          <textarea value={goal} onChange={(e) => setGoal(e.target.value)} rows={2} maxLength={400} required autoFocus />
        </Field>
        <Field label="How its story opens" hint="Optional. A line or two the story starts from.">
          <textarea value={opening} onChange={(e) => setOpening(e.target.value)} rows={2} maxLength={600} />
        </Field>
        <Field label="Where its scenes happen, one place to a line" hint="In order. It plays one for each scene you end, and stops when they run out.">
          <textarea value={places} onChange={(e) => setPlaces(e.target.value)} rows={4} placeholder={world.places.slice(0, 3).map((p) => p.name).join("\n")} required />
        </Field>
        <Field label="Messages the pretend player writes in each scene">
          <NumberInput min={1} max={12} value={turns} onChange={setTurns} required />
        </Field>
        <p className="fine">
          Every reply of it costs what a reply of your own story costs.{" "}
          {app.pretendIsNarrator ? "The pretend player is set to the same AI as the narrator. A different one makes a harder test: choose it in Settings first." : ""}
        </p>
        {error && <Notice>{error}</Notice>}
      </form>
    </Modal>
  );
}
