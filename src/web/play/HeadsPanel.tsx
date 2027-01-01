// The heads, as the play screen shows them: how tense the story has been,
// where Evil's points and Chaos's dice stand, what each head was handed the
// last time it looked, what it made of that, what code threw out and why, how
// the dice fell, and the one thing the narrator was told.
//
// This panel is for tuning. Everything in it can be hidden, so that a story
// can also be played without knowing what is coming.

import { useState } from "react";
import { BEAT_LABEL, HEAD_LABEL, TUNING_LIMITS, type BargainNow, type EarnedKnife, type HeadEvent, type HeadIdea, type HeadVerdict, type HeadsNow, type HeadsTuning, type TensionMark } from "../../shared/rules.ts";
import type { PlayState } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { href, useApp } from "../App.tsx";
import { cx } from "../lib.ts";
import { Button, Fold, Notice } from "../ui.tsx";

const HIDE_KEY = "cerberus.heads.hidden";

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

function evilLine(h: HeadsNow): string {
  switch (h.evil.state) {
    case "off":
      return "Switched off.";
    case "waiting":
      return "What was chosen has not been shown yet.";
    case "resting":
      return `Leaving the story alone for ${plural(h.resting, "more reply", "more replies")}.`;
    case "ready":
      return "Has its points. It looks after the next reply.";
    case "paused":
      return "The story is tense, so it waits. Nothing is added and nothing is lost.";
    case "saving":
      return h.evil.gained > 0 ? `Saving up. The last reply added ${h.evil.gained}.` : "Saving up while the story is calm.";
  }
}

function chaosLine(h: HeadsNow): string {
  const roll = h.chaos.lastRoll;
  switch (h.chaos.state) {
    case "off":
      return "Switched off.";
    case "waiting":
      return "What was chosen has not been shown yet.";
    case "cooling":
      return `Sitting out ${plural(h.chaos.coolScenes, "more scene", "more scenes")}, this one included.`;
    case "resting":
      return `Leaving the story alone for ${plural(h.resting, "more reply", "more replies")}.`;
    case "rolling":
      return roll
        ? `Rolled ${roll.rolled} after the last reply and needed ${roll.needed} or less. ${roll.hit ? "It struck." : "Nothing."}`
        : `Rolls after each reply. ${h.tuning.chaosChance} in 100 to strike.`;
  }
}

const STATE_LABEL: Record<HeadEvent["state"], string> = {
  waiting: "Goes to the narrator with the next reply",
  told: "The narrator has been told",
  shown: "Shown in the story",
  missed: "Never shown, so nothing was used up",
  nothing: "Nothing was chosen",
};

function fateLabel(idea: HeadIdea): string {
  if (idea.fate === "chosen") return "Chosen by the dice";
  if (idea.fate === "passed") return "In the draw, not picked";
  if (idea.fate === "unfit") return "No place for it here";
  return `Thrown out. ${idea.why}`;
}

const VERDICTS: [HeadVerdict, string, string][] = [
  ["good", "Good", "It worked. Nothing changes."],
  ["stale", "Stale", "Puts what it was made from away, in every story of this world, until you take this back."],
  ["too_much", "Too much", "Both heads stay quiet twice as long after this one."],
];

function EventCard({ event, open, onVerdict }: { event: HeadEvent; open: boolean; onVerdict: (verdict: HeadVerdict | null) => void }) {
  const empty = event.pieces.length === 0;
  const title = `${HEAD_LABEL[event.head]} looked after reply ${event.replyNo}`;
  return (
    <Fold className="head-event" data-head={event.head} data-state={event.state} startsOpen={open}>
      <summary>
        <span className="head-event-title">{title}</span>
        <span className={cx("badge", event.state === "shown" && "badge-ok", (event.state === "waiting" || event.state === "told") && "badge-accent")}>
          {empty ? "Had nothing to work from" : STATE_LABEL[event.state]}
        </span>
      </summary>
      {empty ? (
        <p className="fine">
          {event.head === "evil"
            ? "Evil works from Knives written on people, and from debts and promises the story left broken. There were none it had not used."
            : "Chaos works from chance cards, and from pairs of notes in memory. There was nothing it had not used."}
        </p>
      ) : (
        <>
          {event.luck && <p className="fine">The luck fell {event.luck === "good" ? "well" : "badly"} this time.</p>}
          <h4>What it was handed</h4>
          <ol className="head-pieces">
            {event.pieces.map((p) => (
              <li key={p.key}>{p.text}</li>
            ))}
          </ol>
          <h4>What it made of them</h4>
          {event.ideas.length === 0 ? (
            <p className="fine">Its answer could not be read, so nothing came of it.</p>
          ) : (
            <ul className="head-ideas">
              {event.ideas.map((idea, i) => (
                <li key={i} data-fate={idea.fate}>
                  {idea.text && <p>{idea.text}</p>}
                  <p className="fine">
                    {idea.piece > 0 ? `From piece ${idea.piece}. ` : ""}
                    {idea.text ? `Its kind: ${BEAT_LABEL[idea.beat]}. Likely ${idea.likely} of 5. ` : ""}
                    <strong>{fateLabel(idea)}</strong>
                  </p>
                </li>
              ))}
            </ul>
          )}
          {event.draw && (
            <p className="fine">
              The draw had {event.draw.lots} lots, {event.draw.blank} of them for nothing at all. Lot {event.draw.rolled} came up.
            </p>
          )}
          {event.note && (
            <>
              <h4>{event.state === "waiting" ? "What the narrator will be told" : "What the narrator was told"}</h4>
              <p className="head-note">{event.note}</p>
            </>
          )}
          {event.quote && (
            <p className="fine">
              The story showed it: <q>{event.quote}</q>
            </p>
          )}
          {event.note && (
            <div className="head-verdicts" role="group" aria-label={`What you made of it: ${title}`}>
              {VERDICTS.map(([verdict, label]) => (
                <button
                  key={verdict}
                  type="button"
                  className="btn btn-small"
                  aria-pressed={event.verdict === verdict}
                  onClick={() => onVerdict(event.verdict === verdict ? null : verdict)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {event.note && (
            <ul className="told-words" aria-label="What each answer does">
              {VERDICTS.map(([verdict, label, hint]) => (
                <li key={verdict}>
                  <b>{label}.</b> {hint}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Fold>
  );
}

function Tension({ heads, onFix }: { heads: HeadsNow; onFix: (turnId: number, score: number | null) => void }) {
  const newest = heads.tension.at(-1);
  return (
    <div className="head-tension">
      <p>
        <strong>Tension {heads.average === null ? "not scored yet" : heads.average.toFixed(1)}</strong>
        {heads.average !== null && <span className="muted"> average of the last three replies, from 1 to 10</span>}
      </p>
      {heads.tension.length > 0 && (
        <div className="tension-marks">
          {heads.tension.map((m: TensionMark) => (
            <select
              key={m.turnId}
              className={cx("tension-mark", m.byHand && "tension-mark-fixed")}
              aria-label={`Tension of reply ${m.replyNo}`}
              title={m.quote ? `Reply ${m.replyNo}: “${m.quote}”` : `Reply ${m.replyNo}`}
              value={m.score === null ? "" : m.byHand ? String(m.score) : "read"}
              onChange={(e) => onFix(m.turnId, e.target.value === "read" || e.target.value === "" ? null : Number(e.target.value))}
            >
              {m.read === null ? <option value="">No score</option> : <option value="read">{m.read}</option>}
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                <option key={n} value={n}>
                  {n} (set by you)
                </option>
              ))}
            </select>
          ))}
        </div>
      )}
      {newest?.quote && (
        <p className="fine">
          The newest score rests on: <q>{newest.quote}</q>
          {newest.beat && newest.beat !== "quiet" ? ` What happened: ${BEAT_LABEL[newest.beat]}.` : ""}
        </p>
      )}
      {heads.tension.length > 0 && <p className="fine">A score is the note-taker's reading. Choose another number to correct one.</p>}
    </div>
  );
}

function Earned({ earned, onAnswer }: { earned: EarnedKnife[]; onAnswer: (id: number, yes: boolean) => void }) {
  if (earned.length === 0) return null;
  return (
    <div className="head-earned">
      <h4>Earned in the story</h4>
      <p className="fine">Things the story left broken or hanging. Evil may work from one only after you say yes.</p>
      <ul>
        {earned.map((e) => (
          <li key={e.id} data-earned={e.id}>
            <p>{e.text}</p>
            <div className="head-verdicts" role="group" aria-label="May Evil use it?">
              <button type="button" className="btn btn-small" aria-pressed={e.answer === "yes"} onClick={() => onAnswer(e.id, true)}>
                Evil may use it
              </button>
              <button type="button" className="btn btn-small" aria-pressed={e.answer === "no"} onClick={() => onAnswer(e.id, false)}>
                Leave it be
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Tune({ tuning, onChange }: { tuning: HeadsTuning; onChange: (change: Partial<HeadsTuning>) => void }) {
  const [draft, setDraft] = useState(tuning);
  const keys = Object.keys(TUNING_LIMITS) as (keyof typeof TUNING_LIMITS)[];
  return (
    <details className="head-tune">
      <summary>Tune the heads</summary>
      {keys.map((key) => {
        const limit = TUNING_LIMITS[key];
        return (
          <label key={key} className="head-slider">
            <span>
              {limit.label} <strong>{draft[key]}</strong> {limit.unit}
            </span>
            <input
              type="range"
              min={limit.min}
              max={limit.max}
              value={draft[key]}
              onChange={(e) => setDraft({ ...draft, [key]: Number(e.target.value) })}
              onPointerUp={() => draft[key] !== tuning[key] && onChange({ [key]: draft[key] })}
              onKeyUp={() => draft[key] !== tuning[key] && onChange({ [key]: draft[key] })}
              onBlur={() => draft[key] !== tuning[key] && onChange({ [key]: draft[key] })}
            />
          </label>
        );
      })}
      <p className="fine">These are starting points. A change counts from the story as it stands, for every story on this PC.</p>
    </details>
  );
}

export function HeadsPanel({
  worldId,
  storyId,
  heads,
  bargain,
  act,
}: {
  worldId: string;
  storyId: number;
  heads: HeadsNow;
  bargain: BargainNow;
  /** Runs a request that answers with the story as it now stands. */
  act: (request: () => Promise<PlayState>) => Promise<boolean>;
}) {
  const { setApp } = useApp();
  const [hidden, setHidden] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(HIDE_KEY) === "yes";
    } catch {
      return false;
    }
  });
  const [error, setError] = useState<string | null>(null);

  function hide(next: boolean): void {
    setHidden(next);
    try {
      window.localStorage.setItem(HIDE_KEY, next ? "yes" : "no");
    } catch {
      // The choice then lasts until the page is closed.
    }
  }

  function tune(change: Partial<HeadsTuning>): void {
    setError(null);
    api
      .setTuning(change)
      .then((app) => {
        setApp(app);
        return act(() => api.story(worldId, storyId));
      })
      .catch((err: unknown) => setError(messageOf(err)));
  }

  const on = heads.tuning.on;
  return (
    <section className="side-section heads" aria-labelledby="heads-head">
      <div className="side-head">
        <h3 id="heads-head">The heads</h3>
        <label className="check head-switch">
          <input type="checkbox" checked={on} onChange={(e) => tune({ on: e.target.checked })} />
          <span>{on ? "Awake" : "Asleep"}</span>
        </label>
      </div>

      {error && <Notice>{error}</Notice>}

      {/* Everything in it was read on the screen of the offer itself, so it is no news to anyone. */}
      {bargain.taken && (
        <div className="head-earned head-bargain">
          <h4>Your last bargain</h4>
          <p>{bargain.taken.gain}</p>
          <p>
            <strong>The price:</strong> {bargain.taken.price}
          </p>
          <p className="fine">{bargain.taken.paid ? "It is over." : "It is still coming."}</p>
        </div>
      )}

      {!on ? (
        <div className="asleep">
          <div className="asleep-heads">
            <span className="asleep-head">Evil</span>
            <span className="asleep-head">Chaos</span>
          </div>
          <p>Both are asleep. The narrator works alone, so what you read is the plain AI.</p>
        </div>
      ) : hidden ? (
        <div className="asleep">
          <p>Both heads are awake. What they are doing is hidden, so the story can surprise you.</p>
          <Button onClick={() => hide(false)}>Show what the heads are doing</Button>
        </div>
      ) : (
        <>
          <Tension heads={heads} onFix={(turnId, score) => void act(() => api.fixTension(worldId, storyId, turnId, score))} />

          <div className="head-row" data-head="evil" data-state={heads.evil.state}>
            <div className="head-name">
              <strong>Evil</strong>
              {heads.evil.enabled && (
                <span className="muted">
                  {heads.evil.points} of {heads.tuning.evilAt} points
                </span>
              )}
            </div>
            {heads.evil.enabled && (
              <progress className="head-meter" max={heads.tuning.evilAt} value={heads.evil.points} aria-label="Evil's points" />
            )}
            <p className="fine">{evilLine(heads)}</p>
          </div>

          <div className="head-row" data-head="chaos" data-state={heads.chaos.state}>
            <div className="head-name">
              <strong>Chaos</strong>
              {heads.chaos.enabled && <span className="muted">{heads.tuning.chaosChance} in 100 after each reply</span>}
            </div>
            <p className="fine">{chaosLine(heads)}</p>
          </div>

          {heads.working && (
            <p className="fine head-working" role="status">
              A head is thinking.
            </p>
          )}

          <Earned earned={heads.earned} onAnswer={(id, yes) => void act(() => api.answerEarned(worldId, storyId, id, yes))} />

          {heads.events.length > 0 && (
            <div className="head-events">
              <h4>The last times a head looked</h4>
              {heads.events.map((event, i) => (
                <EventCard key={event.id} event={event} open={i === 0} onVerdict={(verdict) => void act(() => api.judgeHead(worldId, storyId, event.id, verdict))} />
              ))}
            </div>
          )}

          {heads.material.low && (
            <Notice kind="info">
              The heads are running low on things to work from, so they will mostly stay quiet. Evil has {plural(heads.material.evil.fresh, "piece", "pieces")} it has not used, and Chaos has{" "}
              {plural(heads.material.chaos.fresh, "chance card", "chance cards")}. <a href={href.world(worldId, "material")}>Write more under Knives and chance</a>, on the world's own pages.
            </Notice>
          )}

          <Tune key={JSON.stringify(heads.tuning)} tuning={heads.tuning} onChange={tune} />

          <p>
            <Button onClick={() => hide(true)}>Hide what the heads are doing</Button>
          </p>
        </>
      )}
    </section>
  );
}
