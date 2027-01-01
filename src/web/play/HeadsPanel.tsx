// The heads, as the play screen shows them: how tense the story has been and
// how well it goes, where each head's count stands, what each head was handed the
// last time it looked, what it made of that, what code threw out and why, how
// the dice fell, and the one thing the narrator was told.
//
// This panel is for tuning. Everything in it can be hidden, so that a story
// can also be played without knowing what is coming.

import { useState } from "react";
import { BEAT_LABEL, HEAD_LABEL, TUNING_LIMITS, type BargainNow, type EarnedKnife, type HeadEvent, type GoingMark, type HeadIdea, type HeadName, type HeadVerdict, type HeadsNow, type HeadsTuning } from "../../shared/rules.ts";
import type { PlayState } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { href, useApp } from "../App.tsx";
import { cx } from "../lib.ts";
import { Button, Fold, Notice } from "../ui.tsx";

const HIDE_KEY = "cerberus.heads.hidden";

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

const replies = (n: number): string => plural(n, "more reply", "more replies");

/** Where a head stands, in one line. */
function countLine(h: HeadsNow, head: HeadName): string {
  const c = h[head];
  const from = head === "evil" ? `things go ${h.tuning.evilFrom} or better` : `tension is ${h.tuning.chaosFrom} or less`;
  const wait = head === "evil" ? h.tuning.evilWait : h.tuning.chaosWait;
  switch (c.state) {
    case "off":
      return "Switched off.";
    case "waiting":
      return "What was chosen has not been shown yet.";
    case "resting":
      return `Leaving the story alone for ${replies(c.resting)}.`;
    case "watching":
      return `Starts counting once ${from}.`;
    case "counting":
      return `Counting: it acts after ${replies(wait - c.held)} where ${from}.`;
  }
}

function diceLine(h: HeadsNow): string {
  const roll = h.evil.lastRoll;
  if (h.tuning.evilDice === 0) return "";
  if (!roll) return `After each reply it also has ${h.tuning.evilDice} chances in 100 to act anyway.`;
  return `Its dice came up ${roll.rolled} after the last reply and needed ${roll.needed} or less. ${roll.hit ? "So it acted." : "Nothing."}`;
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
  ["too_much", "Too much", "That head stays quiet twice as long after this one."],
];

function EventCard({ event, open, onVerdict }: { event: HeadEvent; open: boolean; onVerdict: (verdict: HeadVerdict | null) => void }) {
  const empty = event.pieces.length === 0 && !event.made;
  const exposed = event.pieces[0]?.what === "exposed";
  const title = exposed ? `A secret came out after reply ${event.replyNo}` : `${HEAD_LABEL[event.head]} looked after reply ${event.replyNo}`;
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
          {event.made ? (
            <p className="fine">It had nothing to work from, so it made these up.</p>
          ) : (
            <>
              <h4>{exposed ? "What came out" : "What it was handed"}</h4>
              <ol className="head-pieces">
                {event.pieces.map((p) => (
                  <li key={p.key}>{p.text}</li>
                ))}
              </ol>
              <h4>{exposed ? "What was decided beforehand" : "What it made of them"}</h4>
            </>
          )}
          {event.ideas.length === 0 ? (
            <p className="fine">Its answer could not be read, so nothing came of it.</p>
          ) : (
            <ul className="head-ideas">
              {event.ideas.map((idea, i) => (
                <li key={i} data-fate={idea.fate}>
                  {idea.text && <p>{idea.text}</p>}
                  {exposed ? (
                    <p className="fine">
                      <strong>{idea.fate === "chosen" ? "This is what happens" : idea.fate === "unfit" ? "The story had made it impossible" : "Not needed"}</strong>
                    </p>
                  ) : (
                  <p className="fine">
                    {idea.piece > 0 ? `From piece ${idea.piece}. ` : ""}
                    {idea.text ? `Its kind: ${BEAT_LABEL[idea.beat]}. Likely ${idea.likely} of 5. ` : ""}
                    <strong>{fateLabel(idea)}</strong>
                  </p>
                  )}
                </li>
              ))}
            </ul>
          )}
          {event.draw && (
            <p className="fine">
              The draw had {plural(event.draw.lots, "lot", "lots")}{event.draw.blank > 0 && `, ${event.draw.blank} of them for nothing at all`}. Lot {event.draw.rolled} came up.
            </p>
          )}
          {event.note && (
            <>
              <h4>{event.state === "waiting" ? "What the narrator will be told" : "What the narrator was told"}</h4>
              <p className="head-note">{event.note}</p>
            </>
          )}
          {event.redone && <p className="fine">The first telling left it out, so that reply was written again. Both versions are kept with it.</p>}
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

function Marks({ marks, name, onFix }: { marks: (GoingMark & { quote?: string })[]; name: string; onFix: (turnId: number, score: number | null) => void }) {
  return (
    <div className="tension-marks">
      {marks.map((m) => (
        <select
          key={m.turnId}
          className={cx("tension-mark", m.byHand && "tension-mark-fixed")}
          aria-label={`${name} of reply ${m.replyNo}`}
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
  );
}

function Scores({ heads, onFix }: { heads: HeadsNow; onFix: (turnId: number, of: "tension" | "going", score: number | null) => void }) {
  const newest = heads.tension.at(-1);
  return (
    <div className="head-tension">
      <p>
        <strong>Tension {heads.chaos.score ?? "not scored yet"}</strong>
        <span className="muted"> of 10. Chaos goes by this.</span>
      </p>
      {heads.tension.length > 0 && <Marks marks={heads.tension} name="Tension" onFix={(turnId, score) => onFix(turnId, "tension", score)} />}
      {newest?.quote && (
        <p className="fine">
          The newest score rests on: <q>{newest.quote}</q>
          {newest.beat && newest.beat !== "quiet" ? ` What happened: ${BEAT_LABEL[newest.beat]}.` : ""}
        </p>
      )}
      <p>
        <strong>Going well {heads.evil.score ?? "not scored yet"}</strong>
        <span className="muted"> of 10 for your character. Evil goes by this.</span>
      </p>
      {heads.going.length > 0 && <Marks marks={heads.going} name="Going well" onFix={(turnId, score) => onFix(turnId, "going", score)} />}
      {heads.tension.length > 0 && <p className="fine">Each score is the note-taker's reading, and it is not told what they are for. Choose another number to correct one.</p>}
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
  const all = Object.keys(TUNING_LIMITS) as (keyof typeof TUNING_LIMITS)[];
  const slider = (key: (typeof all)[number]) => {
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
  };
  return (
    <details className="head-tune">
      <summary>Tune the heads</summary>
      {(["evil", "chaos"] as const).map((head) => (
        <div key={head} role="group" aria-label={HEAD_LABEL[head]}>
          <h4>{HEAD_LABEL[head]}</h4>
          {all.filter((key) => TUNING_LIMITS[key].head === head).map(slider)}
        </div>
      ))}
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
          <Scores heads={heads} onFix={(turnId, of, score) => void act(() => api.fixScore(worldId, storyId, turnId, of, score))} />

          {(["evil", "chaos"] as const).map((head) => {
            const wait = head === "evil" ? heads.tuning.evilWait : heads.tuning.chaosWait;
            return (
              <div key={head} className="head-row" data-head={head} data-state={heads[head].state}>
                <div className="head-name">
                  <strong>{HEAD_LABEL[head]}</strong>
                  {heads[head].enabled && (
                    <span className="muted">
                      {wait === 0 ? "Acts at once" : `${heads[head].held} of ${plural(wait, "reply", "replies")} counted`}
                    </span>
                  )}
                </div>
                {heads[head].enabled && <progress className="head-meter" max={Math.max(1, wait)} value={heads[head].held} aria-label={`${HEAD_LABEL[head]}'s count`} />}
                <p className="fine">
                  {countLine(heads, head)} {head === "evil" && heads.evil.enabled && heads.evil.state !== "resting" && diceLine(heads)}
                </p>
              </div>
            );
          })}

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
              The heads are running low on things to work from. A head with nothing left makes something up, and what it makes up is more alike from one time to the next. Evil has {plural(heads.material.evil.fresh, "piece", "pieces")} it has not used, and Chaos has{" "}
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
