// Which model a job uses: a drop-down of what its AI connection offers, with
// the usual one first and a way to type a name the list doesn't have.

import { useEffect, useId, useState } from "react";
import { api } from "../api.ts";
import { Button } from "../ui.tsx";

// Several jobs on the page often share one connection. Asked at the same moment, the service hears one question.
const asked = new Map<number, Promise<string[]>>();

function modelsOf(connectionId: number): Promise<string[]> {
  const already = asked.get(connectionId);
  if (already) return already;
  const answer = api.models(connectionId).then((r) => r.models);
  asked.set(connectionId, answer);
  const forget = (): void => void asked.delete(connectionId);
  answer.then(forget, forget);
  return answer;
}

/** The models a connection offers. Empty until it has answered, and when it can't say. */
export function useModels(connectionId: number | null): string[] {
  const [models, setModels] = useState<string[]>([]);
  useEffect(() => {
    let current = true;
    setModels([]);
    if (connectionId === null) return;
    modelsOf(connectionId)
      .then((list) => current && setModels(list))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [connectionId]);
  return models;
}

/** No model is called this: it is the line of the drop-down that opens a box to type in. */
const TYPE_IT = "\n";

export function ModelField({
  value,
  models,
  usual,
  hint,
  disabled,
  label = "Model",
  bare = false,
  onPick,
}: {
  /** What the box is called, where "Model" alone would not say whose it is. */
  label?: string;
  /** The name is only said to a screen reader: a table's column already shows it. */
  bare?: boolean;
  /** The model chosen for this job, or empty for the usual one. */
  value: string;
  models: string[];
  /** The model that is used when none is chosen. */
  usual: string;
  hint?: string;
  disabled?: boolean;
  /** Called when a model has been picked, or a typed name is finished. */
  onPick: (model: string) => void;
}) {
  const id = useId();
  // Set while a name is being typed, so that a list arriving late never takes the box away from under it.
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const done = (): void => {
    if (text.trim() !== value) onPick(text.trim());
  };

  const box = typing || models.length === 0;
  return (
    <div className="field">
      <label className={bare ? "sr-only" : "field-label"} htmlFor={id}>
        {label}
      </label>
      {box ? (
        <input
          id={id}
          type="text"
          value={text}
          disabled={disabled}
          autoFocus={typing}
          onFocus={() => setTyping(true)}
          onChange={(e) => setText(e.target.value)}
          onBlur={done}
          onKeyDown={(e) => e.key === "Enter" && done()}
          placeholder={usual}
          spellCheck={false}
          autoComplete="off"
        />
      ) : (
        <select id={id} value={value} disabled={disabled} onChange={(e) => (e.target.value === TYPE_IT ? setTyping(true) : onPick(e.target.value))}>
          <option value="">{usual ? `The usual one (${usual})` : "None chosen"}</option>
          {value && !models.includes(value) && <option value={value}>{value}</option>}
          {models.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
          <option value={TYPE_IT}>Another one, typed by name…</option>
        </select>
      )}
      {box && <span className="field-hint">{usual ? (bare ? "Its name as the service lists it. Empty is the usual one." : `Type its name as the service lists it, or leave it empty to use ${usual}.`) : "Type its name as the service lists it."}</span>}
      {hint && <span className="field-hint">{hint}</span>}
      {box && models.length > 0 && !disabled && (
        <div className="row">
          <Button small onClick={() => setTyping(false)}>
            Pick from the list
          </Button>
        </div>
      )}
    </div>
  );
}
