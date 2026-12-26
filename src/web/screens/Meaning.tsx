// The part of Settings about finding memory notes by what they mean.

import { useCallback, useEffect, useState } from "react";
import type { MeaningJob, MeaningStatus } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { useApp } from "../App.tsx";
import { Button, Field, Notice, Spinner } from "../ui.tsx";

const STATE_WORDS: Record<MeaningStatus["state"], string> = {
  off: "Off",
  starting: "Getting ready",
  on: "On",
  failed: "Not running",
};

function megabytes(bytes: number): string {
  return (bytes / 1_000_000).toFixed(0);
}

export function MeaningSection() {
  const { app } = useApp();
  const [status, setStatus] = useState<MeaningStatus | null>(null);
  const [model, setModel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const away = app.door === "outside";

  const load = useCallback(() => {
    api
      .meaning()
      .then(setStatus)
      .catch((err: unknown) => setError(messageOf(err)));
  }, []);

  useEffect(load, [load, app.connections.length]);

  // A download moves on, and the model wakes up, without anything being pressed here.
  const moving = status !== null && (status.download !== null || status.state === "starting");
  useEffect(() => {
    if (!moving) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) load();
    }, 1500);
    return () => window.clearInterval(timer);
  }, [moving, load]);

  const connectionModel = status?.job.connectionModel ?? "";
  useEffect(() => setModel(connectionModel), [connectionModel]);

  if (!status) return <div className="card">{error ? <Notice>{error}</Notice> : <Spinner label="Looking" />}</div>;

  const job = status.job;
  const save = (next: MeaningJob): void => {
    setError(null);
    setStatus({ ...status, job: next });
    api
      .setMeaning(next)
      .then(setStatus)
      .catch((err: unknown) => {
        setError(messageOf(err));
        load();
      });
  };

  const chosen = status.models.find((m) => m.id === job.builtinModel) ?? status.models[0];
  const fetching = status.download;
  // Only services that speak the OpenAI way hand out fingerprints. The stand-in does too, for trying things out.
  const usable = app.connections.filter((c) => c.kind !== "anthropic");

  return (
    <div className="card form">
      <p className="muted">
        Before each reply Cerberus hands the narrator the notes that share words with what was just said. Search by meaning is a second look behind that one. A small model reads every note once and
        keeps a fingerprint of what it means, so a note can be found when the question uses none of its words: “what did he do for a living” finds “was a signalman on the railway”. It only ever
        adds a few notes to what the words found, and never takes one away.
      </p>
      <p className="muted">It is not one of your AIs. Nothing is sent to the narrator's service, it costs nothing to use, and it opens no window of its own.</p>

      <label className="check">
        <input type="checkbox" checked={job.enabled} onChange={(e) => save({ ...job, enabled: e.target.checked })} />
        <span>
          Search memory by meaning as well
          <span className="field-hint" style={{ display: "block" }}>
            Switched off, notes are found by their words alone, as they always were.
          </span>
        </span>
      </label>

      <Field label="What does the reading">
        <select value={job.engine} onChange={(e) => save({ ...job, engine: e.target.value === "connection" ? "connection" : "builtin" })}>
          <option value="builtin">A small model inside Cerberus</option>
          <option value="connection">An AI connection, such as Ollama or LM Studio</option>
        </select>
      </Field>

      {job.engine === "builtin" && chosen && (
        <>
          <Field label="Which model" hint={`${chosen.about} Licence: ${chosen.licence}.`}>
            <select value={chosen.id} onChange={(e) => save({ ...job, builtinModel: e.target.value })}>
              {status.models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}, {m.megabytes} MB{m.downloaded ? "" : " (not downloaded)"}
                </option>
              ))}
            </select>
          </Field>
          {!status.builtinInstalled && (
            <Notice>
              This copy of Cerberus was installed without the part that runs a built-in model. Run <code>npm install</code> in the Cerberus folder on the PC, or choose an AI connection as what does the reading.
            </Notice>
          )}
          {status.builtinInstalled && !chosen.downloaded && !fetching && (
            <div>
              {away ? (
                <p className="muted">The model has not been downloaded yet. That is done at the PC Cerberus runs on.</p>
              ) : (
                <>
                  <Button
                    onClick={() => {
                      setError(null);
                      api
                        .downloadMeaning(chosen.id)
                        .then(setStatus)
                        .catch((err: unknown) => setError(messageOf(err)));
                    }}
                  >
                    Download the model ({chosen.megabytes} MB)
                  </Button>
                  <p className="fine">
                    Fetched once from huggingface.co and kept in Cerberus's data folder, under “models”. Nothing about your stories is sent anywhere, and after this it works with no internet.
                  </p>
                </>
              )}
            </div>
          )}
          {fetching && (
            <p role="status">
              Downloading: {megabytes(fetching.loaded)} of {fetching.total > 0 ? megabytes(fetching.total) : chosen.megabytes} MB.
            </p>
          )}
        </>
      )}

      {job.engine === "connection" && (
        <div className="form-two">
          <Field label="Which connection" hint="One that speaks the OpenAI way. Claude offers no fingerprints.">
            <select value={job.connectionId ?? ""} onChange={(e) => save({ ...job, connectionId: e.target.value === "" ? null : Number(e.target.value) })}>
              <option value="">Choose one</option>
              {usable.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Embedding model" hint="Its name as the service lists it, for example nomic-embed-text in Ollama.">
            <input
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              onBlur={() => model.trim() !== job.connectionModel && save({ ...job, connectionModel: model.trim() })}
              spellCheck={false}
              autoComplete="off"
            />
          </Field>
        </div>
      )}

      <p role="status" data-meaning-state={status.state}>
        <b>{STATE_WORDS[status.state]}.</b> <span className="muted">{status.detail}</span>
      </p>
      {status.last && job.enabled && (
        <p className="fine">
          Before the last reply it took {status.last.ms} thousandths of a second
          {status.last.used
            ? `, and added ${status.last.added} ${status.last.added === 1 ? "note" : "notes"} to what the words found.`
            : status.last.inTime
              ? ". It had nothing to go by yet, so that reply went by its words alone."
              : ". That was too long to wait, so that reply went by its words alone."}
        </p>
      )}
      {error && <Notice>{error}</Notice>}
      <p className="fine">Changes are saved as you make them and apply from the next reply. Notes already on record are read in the background the first time.</p>
    </div>
  );
}
