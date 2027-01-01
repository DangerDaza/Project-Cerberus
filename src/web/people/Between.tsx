// How someone gets on with the others, on their own page: three numbers for
// each person they know, the line of each over the scenes they shared, what
// they have not forgiven, and how they are with strangers and with friends.
// Everything here is saved as it is changed.

import { useEffect, useState } from "react";
import { LEVEL_LABEL, LEVELS, MAX_MANNER, MEASURE_LABEL, MEASURES, type BetweenView, type Level, type Manners, type Measure, type Side } from "../../shared/between.ts";
import { formatStoryTime } from "../../shared/time.ts";
import { api, messageOf } from "../api.ts";
import { Button, Field, Loading, Notice } from "../ui.tsx";

const shown = (n: number): string => String(Math.round(n * 10) / 10);

const LEVEL_HINT: Record<Level, string> = {
  stranger: "Familiarity 1 to 3. Such as: calls them “traveller” and says nothing about the brother.",
  familiar: "Familiarity 4 to 7. Such as: uses their name, and mentions that there is a brother.",
  close: "Familiarity 8 to 10. Such as: uses a nickname, and will talk about the brother if asked.",
};

const W = 300;
const H = 110;

/** One number over time: a step for each scene, oldest first. The same facts are in the list under it. */
function Line({ side, measure }: { side: Side; measure: Measure }) {
  const [at, setAt] = useState<number | null>(null);
  const points = [side.start[measure], ...side.steps.map((s) => s.after[measure])];
  const x = (i: number): number => 6 + (i * (W - 12)) / Math.max(1, points.length - 1);
  const y = (n: number): number => H - 6 - ((n - 1) * (H - 12)) / 9;
  const i = at ?? points.length - 1;
  const step = i === 0 ? null : side.steps[i - 1]!;
  const where = step === null ? "where it began" : step.byHand ? "set by you" : [step.scene === null ? "" : `scene ${step.scene}`, step.when ? formatStoryTime(step.when, { short: true }) : ""].filter(Boolean).join(", ");
  return (
    <figure className="between-line" data-measure={measure}>
      <figcaption>
        <span>{MEASURE_LABEL[measure]}</span> <strong>{shown(points[i]!)}</strong> {points.length > 1 && <span className="fine">{at === null ? "now" : where}</span>}
      </figcaption>
      {points.length > 1 && (
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`${MEASURE_LABEL[measure]} over ${side.steps.length} ${side.steps.length === 1 ? "step" : "steps"}, from ${shown(points[0]!)} to ${shown(points.at(-1)!)}, on a scale from 1 to 10`}
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            const share = (((e.clientX - box.left) / box.width) * W - 6) / (W - 12);
            setAt(Math.min(points.length - 1, Math.max(0, Math.round(share * (points.length - 1)))));
          }}
          onPointerLeave={() => setAt(null)}
        >
          <line className="between-edge" x1="0" x2={W} y1={y(10)} y2={y(10)} />
          <line className="between-edge" x1="0" x2={W} y1={y(1)} y2={y(1)} />
          <polyline className="between-path" points={points.map((n, k) => `${x(k)},${y(n)}`).join(" ")} />
          {at !== null && <line className="between-at" x1={x(i)} x2={x(i)} y1="0" y2={H} />}
          <circle className="between-dot" cx={x(i)} cy={y(points[i]!)} r="4" />
        </svg>
      )}
    </figure>
  );
}

function OneSide({ worldId, side, name, onView, onError }: { worldId: string; side: Side; name: string; onView: (v: BetweenView) => void; onError: (e: string) => void }) {
  const set = (measure: Measure, n: number): void => {
    api.setNumbers(worldId, side.personId, side.toId, { [measure]: n }).then(onView, (err: unknown) => onError(messageOf(err)));
  };
  return (
    <details className="between-side" data-with={side.toId}>
      <summary>
        <strong>{side.toName}</strong>{" "}
        <span className="fine">
          {LEVEL_LABEL[side.level]}. {MEASURES.map((m) => `${MEASURE_LABEL[m]} ${shown(side.now[m])}`).join(", ")}
          {side.grudges.some((g) => !g.over) ? ". Holds a grudge" : ""}
        </span>
      </summary>
      <div className="between-lines">
        {MEASURES.map((m) => (
          <Line key={m} side={side} measure={m} />
        ))}
      </div>
      {side.last && (
        <p>
          The last time they met{side.last.when ? `, ${formatStoryTime(side.last.when)}` : ""}: {side.last.text}
        </p>
      )}
      {side.grudges.map((g) => (
        <div key={g.id} className="row between-grudge">
          <span className={g.over ? "muted" : undefined}>
            {g.over ? "Let go" : "Not forgiven"}: {g.text}
          </span>
          <Button onClick={() => api.setGrudge(worldId, g.id, !g.over).then(onView, (err: unknown) => onError(messageOf(err)))}>{g.over ? "Hold it again" : "Let it go"}</Button>
        </div>
      ))}
      {side.steps.length > 0 && (
        <details className="between-steps">
          <summary>Every step ({side.steps.length})</summary>
          <table>
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Scene went</th>
                {MEASURES.map((m) => (
                  <th key={m} scope="col">
                    {MEASURE_LABEL[m]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...side.steps].reverse().map((s) => (
                <tr key={s.id}>
                  <td>
                    {[s.storyTitle, s.scene === null ? "" : `scene ${s.scene}`, s.when ? formatStoryTime(s.when, { short: true }) : ""].filter(Boolean).join(", ") || "At any time"}
                    {s.why && <span className="fine"> {s.why}</span>}
                  </td>
                  <td>{s.byHand ? "Set by you" : s.score === null ? "Not read" : `${s.score} of 10`}</td>
                  {MEASURES.map((m) => (
                    <td key={m}>{shown(s.after[m])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
      <div className="between-set" role="group" aria-label={`Set how ${name} gets on with ${side.toName}`}>
        {MEASURES.map((m) => (
          <label key={m}>
            <span className="fine">Set {MEASURE_LABEL[m].toLowerCase()}</span>
            <select value="" onChange={(e) => e.target.value && set(m, Number(e.target.value))} aria-label={`Set ${MEASURE_LABEL[m].toLowerCase()} toward ${side.toName}`}>
              <option value="">{shown(side.now[m])}</option>
              {Array.from({ length: 10 }, (_, k) => (
                <option key={k} value={k + 1}>
                  {k + 1}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
    </details>
  );
}

export function Between({ worldId, personId, name }: { worldId: string; personId: number; name: string }) {
  const [view, setView] = useState<BetweenView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [typed, setTyped] = useState<Manners | null>(null);
  const [writing, setWriting] = useState(false);
  const [saved, setSaved] = useState(true);

  useEffect(() => {
    let gone = false;
    api.between(worldId, personId).then(
      (v) => {
        if (gone) return;
        setView(v);
        setTyped(v.manners);
      },
      (err: unknown) => !gone && setError(messageOf(err)),
    );
    return () => {
      gone = true;
    };
  }, [worldId, personId]);

  function keep(manners: Manners): void {
    api.setManners(worldId, personId, manners).then(
      (v) => {
        setView(v);
        setSaved(true);
      },
      (err: unknown) => setError(messageOf(err)),
    );
  }

  async function write(): Promise<void> {
    setWriting(true);
    setError(null);
    try {
      const made = await api.writeManners(worldId, personId);
      setTyped(made);
      setSaved(false);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setWriting(false);
    }
  }

  if (!view || !typed) return error ? <Notice>{error}</Notice> : <Loading what="how they get on" />;
  const had = LEVELS.some((l) => view.manners[l]);
  return (
    <div data-between data-saved-at-once>
      <div className="field">
        <span className="field-label">How they are with your character</span>
        <span className="field-hint">The narrator gets the one that fits how well they know your character by then. Never the numbers.</span>
      </div>
      {LEVELS.map((l) => (
        <Field key={l} label={`With someone ${l === "stranger" ? "they barely know" : l === "familiar" ? "they know" : "they are close to"}`} hint={LEVEL_HINT[l]}>
          <textarea
            value={typed[l]}
            rows={2}
            maxLength={MAX_MANNER}
            disabled={writing}
            onChange={(e) => {
              setTyped({ ...typed, [l]: e.target.value });
              setSaved(false);
            }}
            onBlur={() => !saved && keep(typed)}
          />
        </Field>
      ))}
      <div className="row">
        <Button onClick={() => void write()} disabled={writing}>
          {writing ? "Writing…" : had ? "Write them again" : "Write them for me"}
        </Button>
        {!saved && !writing && <Button onClick={() => keep(typed)}>Keep these</Button>}
        <span className="fine" role="status">
          {saved ? "Saved" : "Not saved yet"}
        </span>
      </div>
      {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}
      <div className="field">
        <span className="field-label">Who they know</span>
        <span className="field-hint">
          {view.on
            ? "Each number goes from 1 to 10 and moves a little after every scene they share. A betrayal costs three at once."
            : "Keeping this is switched off in Settings, so nothing moves and the narrator is told none of it."}
        </span>
      </div>
      {view.speeds.map((s) => (
        <p key={s} className="fine">
          {s}
        </p>
      ))}
      {view.sides.length === 0 && <p className="muted">Nobody yet.</p>}
      {view.sides.map((s) => (
        <OneSide key={s.toId} worldId={worldId} side={s} name={name} onView={setView} onError={setError} />
      ))}
      {view.others.length > 0 && (
        <Field label="Someone else they know">
          <select
            value=""
            onChange={(e) => {
              if (e.target.value) api.setNumbers(worldId, personId, Number(e.target.value), { knows: 4 }).then(setView, (err: unknown) => setError(messageOf(err)));
            }}
          >
            <option value="">Choose someone</option>
            {view.others.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </Field>
      )}
    </div>
  );
}
