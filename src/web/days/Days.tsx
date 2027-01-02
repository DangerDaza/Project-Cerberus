// A world's page "Their days": where each person usually is and what they are
// at, by the day of the week and the hour. Written by hand, one person at a
// time, or written by the note-taker's AI when its button is pressed, and then
// looked over here before anything is kept.

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  DAY_LIMITS,
  daysWords,
  EVERY_DAY,
  hoursWords,
  WEEKDAYS,
  WEEKEND,
  type DayDraft,
  type DayLineInput,
  type DaysView,
} from "../../shared/days.ts";
import { DAYS } from "../../shared/time.ts";
import type { WorldDetail } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { href } from "../App.tsx";
import { storyFor } from "../atlas/Atlas.tsx";
import { Hour } from "./Hour.tsx";
import { Button, Field, Loading, Modal, Notice } from "../ui.tsx";
import { lineWords, listed } from "./words.ts";

function Lines({ lines }: { lines: readonly DayLineInput[] }) {
  return (
    <ul className="day-lines">
      {lines.map((l, i) => (
        <li key={i}>
          {lineWords(l)}{" "}
          <span className="fine">
            {daysWords(l.days)}, {hoursWords(l)}.
          </span>
        </li>
      ))}
    </ul>
  );
}

/** `storyId` is the story the page lies over, when it was opened from inside one. */
export function Days({ world, storyId = null }: { world: WorldDetail; storyId?: number | null }) {
  // Who would be where right now stands on top: in the story that is open, or in the one played last.
  const story = storyFor(world, storyId);
  const hour = story && <Hour worldId={world.id} storyId={story.id} stamp="" inset storyTitle={storyId === null ? story.title : undefined} />;
  const [view, setView] = useState<DaysView | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Whose day is open to be written, and the lines it opens with. */
  const [editing, setEditing] = useState<{ id: number; lines: DayLineInput[]; draft: boolean } | null>(null);
  const [ticked, setTicked] = useState<number[] | null>(null);
  const [writing, setWriting] = useState(false);
  const [drafts, setDrafts] = useState<DayDraft[]>([]);
  const [without, setWithout] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  // What comes back stands at the top of the page and the button at its foot. The page is not moved to it: a line
  // by the button says it has come, and a press on that goes there.
  const written = useRef<HTMLHeadingElement>(null);
  const [arrived, setArrived] = useState(0);

  const load = useCallback(async () => {
    try {
      setView(await api.days(world.id));
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    }
  }, [world.id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!view) return error ? <Notice>{error}</Notice> : <Loading what="schedules" />;
  const top = hour && (
    <>
      {hour}
      <div className="section">
        <h2>Everyone's schedule</h2>
      </div>
    </>
  );

  const none = view.people.filter((p) => p.lines.length === 0 && !p.gone && !drafts.some((d) => d.personId === p.id));
  // Everyone who has none is ticked to begin with, as far as one request goes. Whoever you can play is left for you to tick.
  const played = new Set(world.people.filter((p) => p.role === "player").map((p) => p.id));
  const first = none.filter((p) => !played.has(p.id)).slice(0, DAY_LIMITS.people);
  const picked = (ticked ?? first.map((p) => p.id)).filter((id) => none.some((p) => p.id === id));

  async function write(): Promise<void> {
    setWriting(true);
    setError(null);
    setWithout([]);
    setArrived(0);
    try {
      const got = await api.writeDays(world.id, picked);
      setDrafts((d) => [...d.filter((x) => !got.drafts.some((n) => n.personId === x.personId)), ...got.drafts]);
      setWithout(got.without);
      setArrived(got.drafts.length);
      setTicked(null);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setWriting(false);
    }
  }

  async function keep(which: DayDraft[]): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      for (const d of which) {
        setView(await api.setDay(world.id, d.personId, { lines: d.lines }));
        setDrafts((all) => all.filter((x) => x.personId !== d.personId));
      }
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  const open = editing ? view.people.find((p) => p.id === editing.id) : undefined;

  return (
    <>
    {top}
    <section className="section" data-days-page>
      <p className="muted">
        Where each person usually is, and what they are at. In a story the narrator is told who would be where at its hour, who has somewhere else to be, and when a place is empty. It is habit, not
        fact: what a story shows always wins. When somebody moves, changes their work or falls out of their ways, change it here.
      </p>
      {!view.on && (
        <Notice kind="info">
          The narrator is not told any of this now. You can switch it on in <a href={href.settings("days")}>Settings</a>, under Extras.
        </Notice>
      )}
      {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}
      {without.length > 0 && (
        <Notice kind="info" onDismiss={() => setWithout([])}>
          Nothing that could be used came back for {listed(without)}.
        </Notice>
      )}

      {drafts.length > 0 && (
        <div className="day-drafts" data-day-drafts>
          <div className="section-head">
            <h3 ref={written} tabIndex={-1}>
              Written for you to look over
            </h3>
            <Button look="primary" disabled={busy} onClick={() => void keep(drafts)}>
              {drafts.length === 1 ? "Keep it" : "Keep them all"}
            </Button>
          </div>
          <p className="fine">None of these are saved yet. Leaving this page lets them go.</p>
          <ul className="memory-list">
            {drafts.map((d) => (
              <li key={d.personId} className="card" data-day-draft={d.name}>
                <p className="fact-text">{d.name}</p>
                <Lines lines={d.lines} />
                <div className="fact-actions">
                  <Button small disabled={busy} onClick={() => void keep([d])} aria-label={`Keep the day of ${d.name}`}>
                    Keep
                  </Button>
                  <Button small disabled={busy} onClick={() => setEditing({ id: d.personId, lines: d.lines, draft: true })} aria-label={`Change the day of ${d.name} first`}>
                    Change it first
                  </Button>
                  <Button small disabled={busy} onClick={() => setDrafts(drafts.filter((x) => x !== d))} aria-label={`Leave out the day of ${d.name}`}>
                    Leave it out
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {view.people.length === 0 ? (
        <div className="empty">
          <p>
            Nobody lives here yet. Add characters on the world's <a href={href.world(world.id, "people")}>Characters page</a> first.
          </p>
        </div>
      ) : (
        <ul className="memory-list">
          {view.people.map((p) => (
            <li key={p.id} className="card" data-day-person={p.name}>
              <div className="fact-top">
                <p className="fact-text">{p.name}</p>
                <Button
                  small
                  onClick={() => setEditing({ id: p.id, lines: p.lines, draft: false })}
                  aria-label={p.lines.length > 0 ? `Change the day of ${p.name}` : `Write a day for ${p.name}`}
                >
                  {p.lines.length > 0 ? "Change" : "Write a day"}
                </Button>
              </div>
              {p.lines.length > 0 ? <Lines lines={p.lines} /> : <p className="fine">No day written. The narrator is told nothing about their hours.</p>}
              {p.paused && (
                <div className="fact-badges">
                  <span className="badge">Not keeping to it for now</span>
                </div>
              )}
              {p.gone && p.lines.length > 0 && <p className="fine">Their day is left alone, because the world's record says: “{p.gone}”</p>}
            </li>
          ))}
        </ul>
      )}

      {none.length > 0 && (
        <div className="day-write" data-day-write>
          <div className="section-head">
            <h3>Have days written for you</h3>
          </div>
          <p className="muted">
            For whoever is ticked, from what their cards say and the places of this world. It makes one request to the note-taker's AI each time you press the button, however many are ticked. What comes
            back is shown here first, and nothing is saved until you keep it.
          </p>
          <div className="pick-list">
            {none.map((p) => (
              <label key={p.id} className="pick">
                <input
                  type="checkbox"
                  checked={picked.includes(p.id)}
                  disabled={writing || (!picked.includes(p.id) && picked.length >= DAY_LIMITS.people)}
                  onChange={(e) => setTicked(e.target.checked ? [...picked, p.id] : picked.filter((id) => id !== p.id))}
                />
                <span className="pick-name">{p.name}</span>
              </label>
            ))}
          </div>
          {none.length > DAY_LIMITS.people && <p className="fine">At most {DAY_LIMITS.people} people at a time.</p>}
          <Button onClick={() => void write()} disabled={writing || picked.length === 0 || !view.on}>
            {writing ? "Writing…" : picked.length === 1 ? "Write a day for one person" : picked.length === 0 ? "Write days" : `Write days for ${picked.length} people`}
          </Button>
        </div>
      )}
      <p className="fine" role="status" data-days-arrived>
        {arrived > 0 && drafts.length > 0 && (
          <>
            {arrived === 1 ? "One day is written" : `${arrived} days are written`}, at the top of this page.{" "}
            <Button small onClick={() => written.current?.focus()}>
              Look at {arrived === 1 ? "it" : "them"}
            </Button>
          </>
        )}
        {without.length > 0 && ` Nothing that could be used came back for ${listed(without)}.`}
      </p>

      {editing && open && (
        <DayForm
          world={world}
          name={open.name}
          start={editing.lines}
          paused={open.paused}
          onClose={() => setEditing(null)}
          onSave={async (lines, paused) => {
            const id = editing.id;
            setView(await api.setDay(world.id, id, { lines, paused }));
            if (editing.draft) setDrafts((all) => all.filter((x) => x.personId !== id));
            setEditing(null);
          }}
        />
      )}
    </section>
    </>
  );
}

// ---- writing one person's day ------------------------------------------------------------

type Which = "every" | "weekdays" | "weekend" | "own";
const same = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && b.every((d) => a.includes(d));
const whichOf = (days: readonly number[]): Which => (same(days, EVERY_DAY) ? "every" : same(days, WEEKDAYS) ? "weekdays" : same(days, WEEKEND) ? "weekend" : "own");
/** A week as it is read, from Monday. */
const WEEK = [1, 2, 3, 4, 5, 6, 0];

interface Row extends DayLineInput {
  key: number;
  /** Days picked one by one stay that way, even while they happen to make up a whole week. */
  own: boolean;
}

function DayForm({
  world,
  name,
  start,
  paused: wasPaused,
  onSave,
  onClose,
}: {
  world: WorldDetail;
  name: string;
  start: readonly DayLineInput[];
  paused: boolean;
  onSave: (lines: DayLineInput[], paused: boolean) => Promise<void>;
  onClose: () => void;
}) {
  const blank = (key: number): Row => ({ key, own: false, days: [...EVERY_DAY], from: "08:00", to: "18:00", place: "", doing: "" });
  const [rows, setRows] = useState<Row[]>(() => (start.length > 0 ? start.map((l, i) => ({ ...l, key: i, own: whichOf(l.days) === "own" })) : [blank(0)]));
  const [next, setNext] = useState(start.length + 1);
  const [paused, setPaused] = useState(wasPaused);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const placesId = useId();

  const change = (key: number, to: Partial<Row>): void => setRows(rows.map((r) => (r.key === key ? { ...r, ...to } : r)));

  async function save(e: FormEvent): Promise<void> {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      // A line nobody wrote anything on is not a line.
      const lines = rows.filter((r) => r.place.trim() || r.doing.trim()).map(({ key: _key, own: _own, ...line }) => line);
      await onSave(lines, paused);
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      wide
      title={`The day of ${name}`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="day-form" disabled={busy}>
            Save
          </Button>
        </>
      }
    >
      <form id="day-form" className="form" onSubmit={(e) => void save(e)}>
        <p className="muted">
          Where two lines cover the same hour, the one for fewer days counts, and then the shorter one. So a noon meal can lie on top of a working day, and a Sunday on top of every day. A line whose end is
          before its beginning runs past midnight. Hours with no line are left to the story.
        </p>
        <datalist id={placesId}>
          {world.places.map((p) => (
            <option key={p.id} value={p.name} />
          ))}
        </datalist>
        {rows.map((r, i) => (
          <fieldset key={r.key} className="day-row" data-day-row aria-label={`Line ${i + 1}`}>
            <div className="day-when">
              <Field label="Days">
                <select
                  value={r.own ? "own" : whichOf(r.days)}
                  onChange={(e) => {
                    const which = e.target.value as Which;
                    change(r.key, which === "own" ? { own: true, days: [] } : { own: false, days: which === "every" ? [...EVERY_DAY] : which === "weekdays" ? [...WEEKDAYS] : [...WEEKEND] });
                  }}
                >
                  <option value="every">Every day</option>
                  <option value="weekdays">Monday to Friday</option>
                  <option value="weekend">Saturday and Sunday</option>
                  <option value="own">Days you pick</option>
                </select>
              </Field>
              <div className="day-hours">
                <Field label="From">
                  <input type="time" value={r.from} onChange={(e) => change(r.key, { from: e.target.value })} required />
                </Field>
                <Field label="To">
                  <input type="time" value={r.to} onChange={(e) => change(r.key, { to: e.target.value })} required />
                </Field>
              </div>
            </div>
            {r.own && (
              <div className="pick-list day-picks">
                {WEEK.map((d) => (
                  <label key={d} className="pick">
                    <input type="checkbox" checked={r.days.includes(d)} onChange={(e) => change(r.key, { days: e.target.checked ? [...r.days, d].sort((a, b) => a - b) : r.days.filter((x) => x !== d) })} />
                    <span className="pick-name">{DAYS[d]}</span>
                  </label>
                ))}
              </div>
            )}
            <div className="form-two">
              <Field label="Where">
                <input type="text" value={r.place} onChange={(e) => change(r.key, { place: e.target.value })} list={placesId} maxLength={DAY_LIMITS.place} placeholder="A place in this world, or home" />
              </Field>
              <Field label="What they are at">
                <input type="text" value={r.doing} onChange={(e) => change(r.key, { doing: e.target.value })} maxLength={DAY_LIMITS.doing} placeholder="Shoeing and mending" />
              </Field>
            </div>
            <Button small onClick={() => setRows(rows.filter((x) => x.key !== r.key))} aria-label={`Take out line ${i + 1}`}>
              Take this line out
            </Button>
          </fieldset>
        ))}
        <Button
          disabled={rows.length >= DAY_LIMITS.lines}
          onClick={() => {
            setRows([...rows, blank(next)]);
            setNext(next + 1);
          }}
        >
          Add a line
        </Button>
        <label className="check">
          <input type="checkbox" checked={paused} onChange={(e) => setPaused(e.target.checked)} />
          <span>They are not keeping to it for now: ill, away, in hiding</span>
        </label>
        {error && <Notice>{error}</Notice>}
      </form>
    </Modal>
  );
}
