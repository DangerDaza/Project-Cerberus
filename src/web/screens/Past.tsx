// How it came to be so: the past of what the scene tracker keeps.
//
// A fold at the foot of the Scene tracker page, always there and shut until
// it is opened. For each person and place of this story it lists every change
// the scene tracker wrote down, newest first, with the words of the story that
// showed it. Pressing one goes to that line of the story. It is only asked
// for once it is open, so a page nobody unfolds carries none of it.
//
// Everything on it comes from this story's own replies, or was set by hand
// in it: lines whoever plays has already read. Nothing of another story is
// here, and nothing is asked of any AI.

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { formatStoryTime } from "../../shared/time.ts";
import { PLACE_STATE_LABEL, type PastLine, type PastStep, type TrackHistory } from "../../shared/tracker.ts";
import { api } from "../api.ts";
import { count } from "../lib.ts";

function where(step: PastStep): string {
  const when = step.when.trim() ? formatStoryTime(step.when) : "";
  const how = step.by === "hand" ? "Set by hand" : step.quote.trim() ? `“${step.quote.trim()}”` : "";
  return [`Scene ${step.scene}`, when, how].filter(Boolean).join(". ");
}

function Steps({ steps, onShow }: { steps: PastStep[]; onShow: (messageId: number, query: string) => void }) {
  return (
    <div className="card-list">
      {steps.map((step, i) => {
        const inside = (
          <span className="list-row-main">
            <span className="list-row-title">{step.text || "Cleared"}</span>
            <span className="list-row-sub">{where(step)}</span>
          </span>
        );
        // A change made by hand has no line of the story to go to.
        return step.messageId !== null && step.by !== "hand" ? (
          <button key={i} type="button" className="list-row" data-past-step onClick={() => onShow(step.messageId!, step.quote)}>
            {inside}
          </button>
        ) : (
          <div key={i} className="list-row" data-past-step>
            {inside}
          </div>
        );
      })}
    </div>
  );
}

function Lines({ lines, onShow }: { lines: PastLine[]; onShow: (messageId: number, query: string) => void }) {
  return (
    <>
      {lines.map((line) => (
        <div key={line.key} data-past-line={line.label}>
          <h4>{line.label}</h4>
          <Steps steps={line.steps} onShow={onShow} />
        </div>
      ))}
    </>
  );
}

const changes = (n: number): string => (n === 1 ? "one change" : `${count(n)} changes`);

/**
 * One person, place or the scene, folded until it is opened. What is inside
 * is only drawn while it is open: a long story has thousands of steps, and
 * the page should not carry them all for a list nobody has unfolded.
 */
function Fold({ name, steps, mark, children }: { name: string; steps: number; mark: Record<string, string>; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="past-fold" {...mark} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        {name} <span className="fine">{changes(steps)}</span>
      </summary>
      {open && children}
    </details>
  );
}

export function Past({
  worldId,
  storyId,
  stamp,
  onShow,
}: {
  worldId: string;
  storyId: number;
  /** Changes whenever the story does, so the list is fetched again. */
  stamp: string;
  /** Go to the story with this line in the window, its words marked. */
  onShow: (messageId: number, query: string) => void;
}) {
  const [view, setView] = useState<TrackHistory | null>(null);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      setView(await api.trackHistory(worldId, storyId));
    } catch {
      // The rest of the page stands without it.
      setView(null);
    }
  }, [worldId, storyId]);

  useEffect(() => {
    if (open) void load();
  }, [open, load, stamp]);

  const nothing = view !== null && view.people.length === 0 && view.places.length === 0 && view.scene.length === 0;

  return (
    <details className="set-fold" data-now="past" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>How it came to be so</summary>
      <p className="fine">
        Every change the scene tracker wrote down in this story, newest first, with the words that showed it. Press one to go to its line. Only what this story's own replies showed is here, so it holds
        nothing you have not read.
      </p>
      {nothing && <p className="fine">Nothing has been written down yet.</p>}
      {view?.people.map((p) => (
        <Fold key={p.personId} name={p.name} steps={p.lines.reduce((n, l) => n + l.steps.length, 0)} mark={{ "data-past-person": p.name }}>
          <Lines lines={p.lines} onShow={onShow} />
        </Fold>
      ))}
      {view?.places.map((p) => (
        <Fold key={p.name} name={p.name} steps={p.steps.length} mark={{ "data-past-place": p.name }}>
          <Lines lines={[{ key: "stands", label: PLACE_STATE_LABEL, steps: p.steps }]} onShow={onShow} />
        </Fold>
      ))}
      {view && view.scene.length > 0 && (
        <Fold name="The scene" steps={view.scene.reduce((n, l) => n + l.steps.length, 0)} mark={{ "data-past-scene": "" }}>
          <Lines lines={view.scene} onShow={onShow} />
        </Fold>
      )}
    </details>
  );
}
