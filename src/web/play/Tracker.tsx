// The scene tracker's scene view: how things stand where the story is.
//
// After every reply a reader of its own brings these up to date: the time,
// the place, the weather, who is here, and what can be seen of each person.
// Anything it keeps can be written over by hand, and fixed so that it leaves
// it alone. Nothing on here is anyone's thoughts, and nothing sealed.

import { useEffect, useState, type FormEvent } from "react";
import { addHours, formatStoryTime, isStoryDate } from "../../shared/time.ts";
import {
  FACT_LABEL,
  LINE_LABEL,
  OWN_FIELD_LIMITS,
  PERSON_LINES,
  PLACE_STATE,
  PLACE_STATE_LABEL,
  SCENE_FACTS,
  TRACK_LIMITS,
  ownKey,
  type LineInput,
  type LockInput,
  type OwnField,
  type PersonNow,
  type SceneFact,
  type SceneNow,
  type TrackBehind,
  type TrackRead,
  type TrackedValue,
} from "../../shared/tracker.ts";
import type { NotesStatus } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { cx } from "../lib.ts";
import { Button, Field, Modal, Notice } from "../ui.tsx";

export interface TrackActions {
  setLine: (input: LineInput) => Promise<boolean>;
  setLock: (input: LockInput) => Promise<boolean>;
  /** Have the scene tracker read the replies of the scene it has not read. */
  readBehind: () => Promise<boolean>;
  stopBehind: () => Promise<boolean>;
}

/** Where a value came from, for whoever hovers over it. */
function fromWords(v: TrackedValue | undefined): string {
  if (!v) return "Nothing yet. Click to write it.";
  if (v.origin === "tracker") return v.quote ? `From the story: "${v.quote}". Click to change.` : "From the story. Click to change.";
  if (v.origin === "carried") return "Carried over from the scene before. Click to change.";
  return "Written by hand. Click to change.";
}

const ASK: Record<string, string> = { doing: "What are they doing?", look: "How do they look?", seems: "How do they seem?" };

/** The one line that sits with the story: when, where, the weather and who is here. */
export function NowLine({ now, to }: { now: SceneNow; to: string }) {
  const others = now.people.filter((p) => p.present && !p.player).map((p) => p.name);
  const bits = [now.storyTime ? formatStoryTime(now.storyTime, { short: true }) : "", now.place, now.weather, others.length > 0 ? `with ${others.join(", ")}` : "alone"].filter(Boolean);
  return (
    <p className="now-line" data-now-line>
      <a href={to} title="How things stand right now. Kept by the scene tracker from what the story shows.">
        {bits.join(" · ")}
      </a>
    </p>
  );
}

/** One line the scene tracker keeps: its name, what it says, and a word to fix it or let it go. */
function TrackRow({
  label,
  value,
  shown,
  ask,
  what,
  busy,
  onSave,
  onLock,
}: {
  label: string;
  value: TrackedValue | undefined;
  /** What is shown in place of the value's own words, for a time. */
  shown?: string;
  /** What an empty line says. */
  ask: string;
  /** What the line is about, for a screen reader: "Sarah, doing". */
  what: string;
  busy: boolean;
  /** Left out for a line that is changed somewhere else. */
  onSave?: (text: string) => void;
  onLock: (locked: boolean) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value?.text ?? "");
  const has = Boolean(value?.text.trim()) || Boolean(shown);

  function finish(save: boolean): void {
    setEditing(false);
    if (save && text.trim() !== (value?.text ?? "").trim()) onSave?.(text.trim());
  }

  return (
    <div className="track-row" data-track={what}>
      <span className="track-label">{label}</span>
      {editing ? (
        <input
          type="text"
          className="track-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => finish(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter") finish(true);
            if (e.key === "Escape") finish(false);
          }}
          aria-label={what}
          maxLength={TRACK_LIMITS.line}
          autoFocus
        />
      ) : onSave ? (
        <button
          type="button"
          className={cx("track-value", !has && "unset")}
          disabled={busy}
          title={fromWords(value)}
          aria-label={`${what}: ${has ? (shown ?? value?.text) : "nothing yet"}`}
          onClick={() => {
            setText(value?.text ?? "");
            setEditing(true);
          }}
        >
          {has ? (shown ?? value?.text) : ask}
        </button>
      ) : (
        <span className={cx("track-value", !has && "unset")} title={value?.quote ? `From the story: "${value.quote}"` : undefined}>
          {has ? (shown ?? value?.text) : ask}
        </span>
      )}
      {value?.locked ? (
        <span className="track-fix">
          <span className="fine">Fixed</span>
          <Button small look="quiet" disabled={busy} aria-label={`Let ${what} follow the story again`} title="The scene tracker may change it again from the next reply." onClick={() => onLock(false)}>
            Let go
          </Button>
        </span>
      ) : has ? (
        <span className="track-fix">
          <Button small look="quiet" disabled={busy} aria-label={`Fix ${what} as it is`} title="Keep it as it is. The scene tracker leaves it alone until you let it go." onClick={() => onLock(true)}>
            Fix
          </Button>
        </span>
      ) : null}
    </div>
  );
}

/** Whether a clock keeps the hour, and not only the day. */
const hasClock = (at: string): boolean => /T\d/.test(at);

/** How far one press moves the clock, in minutes. */
const SHIFTS: readonly [number, string][] = [
  [10, "10 minutes"],
  [60, "1 hour"],
  [360, "6 hours"],
  [1440, "1 day"],
];

/**
 * Sets a clock right that read the story wrongly, by more or less time and
 * never by a date. A clock kept in words has nothing to add to.
 */
export function ClockShift({ at, busy, onMove }: { at: string; busy: boolean; onMove: (storyTime: string) => Promise<unknown> }) {
  // Each press counts from the clock on the page, so the next waits until that one is there.
  const [moving, setMoving] = useState(false);
  if (!isStoryDate(at.trim())) return null;
  const steps = SHIFTS.filter(([minutes]) => hasClock(at) || minutes === 1440);
  const moved = (minutes: number): string => (hasClock(at) ? addHours(at, minutes / 60) : addHours(at, minutes / 60).slice(0, 10));
  return (
    <details className="clock-shift" data-clock-shift>
      <summary>Is the time wrong?</summary>
      {([1, -1] as const).map((way) => (
        <div key={way} className="row" role="group" aria-label={way === 1 ? "More time passed" : "Less time passed"}>
          <span className="fine">{way === 1 ? "More time passed:" : "Less time passed:"}</span>
          {steps.map(([minutes, words]) => (
            <Button
              key={minutes}
              small
              look="quiet"
              disabled={busy || moving}
              aria-label={`${words} ${way === 1 ? "more" : "less"}`}
              onClick={() => {
                setMoving(true);
                void onMove(moved(way * minutes)).finally(() => setMoving(false));
              }}
            >
              {words}
            </Button>
          ))}
        </div>
      ))}
    </details>
  );
}

/** The facts of the scene, and the fields of the world's own that are kept for it. */
export function TrackFacts({ now, busy, actions, onClock }: { now: SceneNow; busy: boolean; actions: TrackActions; onClock: (storyTime: string) => Promise<unknown> }) {
  const value = (fact: SceneFact): TrackedValue => {
    const text = fact === "time" ? now.storyTime : fact === "place" ? now.place : now.weather;
    const quote = now.moved[fact] ?? "";
    return { text, origin: quote ? "tracker" : "hand", locked: now.locked.includes(fact), quote };
  };
  return (
    <div className="track-rows" data-track-facts>
      {SCENE_FACTS.flatMap((fact) => {
        const v = value(fact);
        const row = (
          <TrackRow
            key={fact}
            label={FACT_LABEL[fact]}
            value={v}
            shown={fact === "time" && v.text ? formatStoryTime(v.text) : undefined}
            ask={fact === "place" ? "Somewhere unnamed" : "Not said"}
            what={`the ${fact}`}
            busy={busy}
            onLock={(locked) => void actions.setLock({ what: fact, locked })}
          />
        );
        if (fact === "time") return [row, <ClockShift key="shift" at={now.storyTime} busy={busy} onMove={onClock} />];
        // How the place itself has been left sits right under its name. A place with no name has nothing to keep it under.
        if (fact !== "place" || !now.place.trim()) return [row];
        return [
          row,
          <TrackRow
            key={PLACE_STATE}
            label={PLACE_STATE_LABEL}
            value={now.stands ?? undefined}
            ask="As it always was"
            what="the place's state"
            busy={busy}
            onSave={(text) => void actions.setLine({ line: PLACE_STATE, text })}
            onLock={(locked) => void actions.setLock({ what: PLACE_STATE, locked })}
          />,
        ];
      })}
      {now.fields
        .filter((f) => f.about === "scene")
        .map((f) => (
          <TrackRow
            key={f.id}
            label={f.name}
            value={now.own[ownKey(f.id)]}
            ask={f.hint || "Nothing yet"}
            what={f.name}
            busy={busy}
            onSave={(text) => void actions.setLine({ line: ownKey(f.id), text })}
            onLock={(locked) => void actions.setLock({ what: ownKey(f.id), locked })}
          />
        ))}
    </div>
  );
}

/** What the scene tracker keeps about one person in the scene. Whoever is played has only the fields of the world's own. */
export function TrackLines({ person, fields, busy, actions }: { person: PersonNow; fields: OwnField[]; busy: boolean; actions: TrackActions }) {
  const own = fields.filter((f) => f.about === "person");
  if (person.player && own.length === 0) return null;
  return (
    <div className="track-rows" data-track-person={person.name}>
      {!person.player &&
        PERSON_LINES.map((line) => (
          <TrackRow
            key={line}
            label={LINE_LABEL[line]}
            value={person.lines[line]}
            ask={ASK[line] ?? ""}
            what={`${person.name}, ${LINE_LABEL[line].toLowerCase()}`}
            busy={busy}
            onSave={(text) => void actions.setLine({ personId: person.personId, line, text })}
            onLock={(locked) => void actions.setLock({ what: line, personId: person.personId, locked })}
          />
        ))}
      {own.map((f) => (
        <TrackRow
          key={f.id}
          label={f.name}
          value={person.own[ownKey(f.id)]}
          ask={f.hint || "Nothing yet"}
          what={`${person.name}, ${f.name}`}
          busy={busy}
          onSave={(text) => void actions.setLine({ personId: person.personId, line: ownKey(f.id), text })}
          onLock={(locked) => void actions.setLock({ what: ownKey(f.id), personId: person.personId, locked })}
        />
      ))}
    </div>
  );
}

/** The replies of the scene the scene tracker has not read, and the way to have it read them. Nothing at all when it has read every one. */
export function TrackBehindNote({ behind, busy, actions }: { behind: TrackBehind; busy: boolean; actions: TrackActions }) {
  if (behind.unread === 0 && !behind.reading) return null;
  const n = behind.unread;
  const them = n === 1 ? "it" : "them";
  return (
    <section className="side-section" aria-labelledby="track-behind-head" data-track-behind={behind.reading ? "reading" : "waiting"}>
      <div className="side-head">
        <h3 id="track-behind-head">Not read yet</h3>
        {behind.reading ? (
          <Button small look="quiet" onClick={() => void actions.stopBehind()} title="What has been read so far stays.">
            Stop
          </Button>
        ) : (
          <Button small disabled={busy} onClick={() => void actions.readBehind()}>
            Read {them} now
          </Button>
        )}
      </div>
      {behind.reading ? (
        <p className="fine" role="status">
          Reading reply {Math.min(behind.reading.done + 1, behind.reading.of)} of {behind.reading.of}. The story can go on meanwhile.
        </p>
      ) : (
        <p className="fine">
          The scene tracker has not read {n === 1 ? "1 reply" : `${n} replies`} of this scene. It can read {them} now, oldest first. What it finds is laid where it belongs in the story, so anything set by hand since then still stands.
        </p>
      )}
      {!behind.reading && behind.said && <p className="fine">{behind.said}</p>}
    </section>
  );
}

/** What the scene tracker's reading of the newest reply changed, each with the words that showed it. */
export function TrackReadList({ read, notes, writing, behind }: { read: TrackRead; notes: NotesStatus; writing: boolean; behind: TrackBehind }) {
  const waiting = writing || notes.state === "writing";
  return (
    <section className="side-section" aria-labelledby="track-read-head" data-track-read={read.state}>
      <div className="side-head">
        <h3 id="track-read-head">What the last reply changed</h3>
      </div>
      {read.state === "none" ? (
        <p className="fine">
          {waiting
            ? "The scene tracker is reading the newest reply."
            : behind.unread > 0 || behind.reading
              ? "The scene tracker has not read the newest reply."
              : "The scene tracker has not read the newest reply. It reads with the note-taker: taking the notes again on the page Memory reads it again too."}
        </p>
      ) : read.changes.length === 0 ? (
        <p className="fine">Nothing. Everything stands as it stood.</p>
      ) : (
        <ul className="track-changes">
          {read.changes.map((c, i) => (
            <li key={i}>
              <span className="track-about">{c.about}</span> {c.text}
              {c.quote && <blockquote className="fact-quote">{c.quote}</blockquote>}
            </li>
          ))}
        </ul>
      )}
      {read.rejected.length > 0 && (
        <details className="track-rejected">
          <summary>
            {read.rejected.length === 1 ? "One thing it reported was not believed" : `${read.rejected.length} things it reported were not believed`}
          </summary>
          <ul className="track-changes">
            {read.rejected.map((r, i) => (
              <li key={i}>
                {r.text}{" "}
                <span className="fine">
                  {r.reason}
                  {r.quote ? ` It offered: "${r.quote}"` : ""}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

interface Draft {
  id?: number;
  name: string;
  about: "scene" | "person";
  hint: string;
}

/** The fields of a world's own: what else the scene tracker should keep, beside what it always keeps. */
export function OwnFieldsForm({ worldId, onClose, onSaved }: { worldId: string; onClose: () => void; onSaved: () => void }) {
  const [fields, setFields] = useState<Draft[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .trackerFields(worldId)
      .then((f) => setFields(f.map((x) => ({ ...x }))))
      .catch((err: unknown) => setError(messageOf(err)));
  }, [worldId]);

  function change(i: number, next: Partial<Draft>): void {
    setFields((all) => (all ?? []).map((f, at) => (at === i ? { ...f, ...next } : f)));
  }

  function save(e: FormEvent): void {
    e.preventDefault();
    if (!fields) return;
    setBusy(true);
    setError(null);
    api
      .setTrackerFields(worldId, fields)
      .then(() => {
        onSaved();
        onClose();
      })
      .catch((err: unknown) => {
        setError(messageOf(err));
        setBusy(false);
      });
  }

  const full = (fields?.length ?? 0) >= OWN_FIELD_LIMITS.fields;
  return (
    <Modal
      wide
      title="Fields of your own"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="own-fields-form" disabled={busy || fields === null}>
            Save
          </Button>
        </>
      }
    >
      <form id="own-fields-form" className="form" onSubmit={save}>
        <p className="muted">
          The scene tracker always keeps the time, the place, the weather, who is here, and what each person is doing, how they look and how they seem. Here you can have it keep more, for every story in
          this world: the moon, a wound, how much is left in the purse. Say in a few words what belongs in each, and the scene tracker fills it in when the story shows it.
        </p>
        {fields?.map((f, i) => (
          <div key={i} className="own-field" data-own-field={i}>
            <div className="form-two">
              <Field label="Name">
                <input type="text" value={f.name} onChange={(e) => change(i, { name: e.target.value })} maxLength={OWN_FIELD_LIMITS.name} placeholder="Moon" required />
              </Field>
              <Field label="Kept for">
                <select value={f.about} onChange={(e) => change(i, { about: e.target.value === "person" ? "person" : "scene" })}>
                  <option value="scene">The scene</option>
                  <option value="person">Each person in it</option>
                </select>
              </Field>
            </div>
            <Field label="What belongs in it">
              <input type="text" value={f.hint} onChange={(e) => change(i, { hint: e.target.value })} maxLength={OWN_FIELD_LIMITS.hint} placeholder="Its phase tonight, in a word or two." />
            </Field>
            <Button small look="quiet" aria-label={`Take out the field ${f.name || i + 1}`} onClick={() => setFields((all) => (all ?? []).filter((_, at) => at !== i))}>
              Take it out
            </Button>
          </div>
        ))}
        {fields !== null && fields.length === 0 && <p className="fine">No fields of your own yet.</p>}
        <div className="row">
          <Button disabled={full || fields === null} onClick={() => setFields((all) => [...(all ?? []), { name: "", about: "scene", hint: "" }])}>
            Add a field
          </Button>
          {full && <span className="fine">That is as many as the scene tracker keeps.</span>}
        </div>
        {error && <Notice>{error}</Notice>}
        <p className="fine">A field that is taken out is no longer shown or kept. What it held is not handed to the narrator any more.</p>
      </form>
    </Modal>
  );
}
