// Settings: how hard the narrator thinks before it writes, and whether you see it.

import { useState } from "react";
import { MARK_MAX, type ThinkingState } from "../../shared/thinking.ts";
import type { Effort } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { useApp } from "../App.tsx";
import { Field, Notice } from "../ui.tsx";
import { EFFORTS } from "../../shared/choices.ts";

export function ThinkingForm() {
  const { app, setApp } = useApp();
  const t = app.thinking;
  const [start, setStart] = useState(t.start);
  const [end, setEnd] = useState(t.end);
  const [error, setError] = useState<string | null>(null);

  function save(change: Partial<ThinkingState>): void {
    setError(null);
    // Shown at once; what the server answers is what stands.
    setApp({ ...app, thinking: { ...t, ...change } });
    api
      .setThinking(change)
      .then((next) => {
        setApp(next);
        // Only a mark that was itself saved is put back in its box: the answer to another change must not take away one still being typed.
        if (change.start !== undefined) setStart(next.thinking.start);
        if (change.end !== undefined) setEnd(next.thinking.end);
      })
      .catch((err: unknown) => {
        setApp(app);
        setError(messageOf(err));
      });
  }

  const claude = t.kind === "anthropic";
  const resting = claude && t.leftAlone === "rests" && t.ask !== "adaptive";

  return (
    <div className="card form">
      <p className="muted">
        A model that thinks first checks its reply against the story before it writes. More thinking usually means fewer slips, and always a longer wait and a higher cost. This is for the narrator; every other
        job has an effort of its own.
      </p>
      <Field label="How hard it thinks">
        <select value={t.effort} onChange={(e) => save({ effort: e.target.value as Effort })}>
          {EFFORTS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      {t.kind === "openai" && (
        <label className="check">
          <input type="checkbox" checked={t.sendEffort} onChange={(e) => save({ sendEffort: e.target.checked })} />
          <span>
            Send this to {t.model || "the model"} <span className="field-hint">Until this is ticked the choice above does nothing for this AI. A model that doesn't think may refuse it.</span>
          </span>
        </label>
      )}
      {claude && (t.canStop || t.leftAlone !== "thinks") && (
        <Field
          label="Whether it thinks"
          hint={t.leftAlone === "thinks" ? `Left alone, ${t.model} thinks when it sees a need.` : t.leftAlone === "rests" ? `Left alone, ${t.model} does not think at all.` : "Cerberus doesn't know this model. If it refuses, leave this to the model."}
        >
          <select value={t.ask} onChange={(e) => save({ ask: e.target.value as ThinkingState["ask"] })}>
            <option value="">Leave it to the model</option>
            <option value="adaptive">Think first</option>
            {t.canStop && <option value="off">Don't think</option>}
          </select>
        </Field>
      )}
      {resting && <Notice>The narrator is not thinking before it writes. Pick "Think first" to change that.</Notice>}
      <label className="check">
        <input type="checkbox" checked={t.show} onChange={(e) => save({ show: e.target.checked })} />
        <span>
          Show me the thinking{" "}
          <span className="field-hint">
            Adds "Thinking" to the words beside each new reply. It can spoil the story: the narrator knows things your character has not found out. Claude gives a summary of its thinking, not all of it.
          </span>
        </span>
      </label>
      <label className="check">
        <input type="checkbox" checked={t.open} disabled={!t.show} onChange={(e) => save({ open: e.target.checked })} />
        <span>Open it by itself on the newest reply</span>
      </label>
      {t.kind !== "anthropic" && (
        <div className="form-two">
          <Field label="Thinking begins with" hint="Some AIs write their thinking into the reply. What stands between these two marks at the start of a reply is kept out of the story.">
            <input value={start} maxLength={MARK_MAX} spellCheck={false} onChange={(e) => setStart(e.target.value)} onBlur={() => start !== t.start && save({ start })} />
          </Field>
          <Field label="and ends with" hint="Leave a box empty to go back to the usual mark.">
            <input value={end} maxLength={MARK_MAX} spellCheck={false} onChange={(e) => setEnd(e.target.value)} onBlur={() => end !== t.end && save({ end })} />
          </Field>
        </div>
      )}
      {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}
    </div>
  );
}
