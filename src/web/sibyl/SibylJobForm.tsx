// Settings, Sibyl: which AI she is.

import { useState } from "react";
import type { SibylJob } from "../../shared/sibyl.ts";
import type { Effort } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { useApp, useSettingsHref } from "../App.tsx";
import { ModelField, useModels } from "../screens/ModelField.tsx";
import { EFFORTS } from "../../shared/choices.ts";
import { Field, Notice } from "../ui.tsx";

export function SibylJobForm() {
  const { app, setApp } = useApp();
  const settings = useSettingsHref();
  const [job, setJob] = useState<SibylJob>(app.sibyl);
  const [error, setError] = useState<string | null>(null);
  const usedId = job.connectionId ?? app.narrator.connectionId;
  const connection = app.connections.find((c) => c.id === usedId);
  const models = useModels(usedId);

  function save(next: SibylJob): void {
    setJob(next);
    setError(null);
    api
      .setSibyl(next)
      .then(setApp)
      .catch((err: unknown) => setError(messageOf(err)));
  }

  const about = (
    <p className="muted">
      Sibyl makes things in a world when you ask her to. That can be people, places and lorebooks, changes to those you have, and the app's settings. Everything she suggests is shown to you first, nothing is
      saved until you keep it, and what you kept can be taken back. She is on each world's list of pages, and she is asked only when you write to her.
    </p>
  );
  if (app.connections.length === 0) {
    return (
      <div className="card form">
        {about}
        <p className="muted">
          <a href={`${settings}/connections`}>Connect an AI</a> first. She uses the narrator's unless you choose another.
        </p>
      </div>
    );
  }

  const usual =
    (usedId === app.narrator.connectionId && app.narrator.model) || connection?.defaultModel || (connection?.kind === "anthropic" ? "claude-opus-5-6" : connection?.kind === "standin" ? "stand-in" : "");

  return (
    <div className="card form">
      {about}
      <div className="form-two">
        <Field label="Which AI she is">
          <select value={job.connectionId ?? ""} onChange={(e) => save({ ...job, connectionId: e.target.value === "" ? null : Number(e.target.value), model: "" })}>
            <option value="">The same as the narrator</option>
            {app.connections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <ModelField value={job.model} models={models} usual={usual} hint="A smaller model is cheaper, and follows what you ask less closely." onPick={(model) => save({ ...job, model })} />
      </div>
      <Field label="Effort" hint="How long she may think before she answers. Other AIs than Claude ignore this.">
        <select value={job.effort} onChange={(e) => save({ ...job, effort: e.target.value as Effort })}>
          {EFFORTS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      {error && <Notice>{error}</Notice>}
      <p className="fine">What she costs is counted in Spent so far. Changes are saved as you make them and apply from the next thing you ask.</p>
    </div>
  );
}
