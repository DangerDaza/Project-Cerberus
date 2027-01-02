// The switches of the AI services themselves, one set for each job.
// Only what the job's service and model take is offered; what is not offered
// says why. Nothing is sent until it is set.

import { useEffect, useState } from "react";
import {
  AI_OPTION_LIMITS,
  NO_AI_OPTIONS,
  hasAiOptions,
  readExtra,
  type AiOptionField,
  type AiOptions,
} from "../../shared/aioptions.ts";
import type { AiSwitches } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { useApp } from "../App.tsx";
import { Button, Field, Modal, Notice, Spinner } from "../ui.tsx";

type NumberField =
  | "maxTokens"
  | "temperature"
  | "topP"
  | "topK"
  | "minP"
  | "repeatPenalty"
  | "frequencyPenalty"
  | "presencePenalty"
  | "seed";

const NUMBERS: {
  field: NumberField;
  label: string;
  what: string;
  step: string;
}[] = [
  {
    field: "maxTokens",
    label: "Longest answer, in tokens",
    what: "The most one answer may run to: a hard stop, in the model's own count. How long the narrator's replies should be is set in words, under Writing, as Reply length. A reply ends at whichever comes first, so leave this empty unless a service needs it.",
    step: "1",
  },
  {
    field: "temperature",
    label: "Temperature",
    what: "Higher is more surprising, lower more predictable.",
    step: "0.01",
  },
  {
    field: "topP",
    label: "Top P",
    what: "Only the likeliest words that add up to this share are considered.",
    step: "0.01",
  },
  {
    field: "topK",
    label: "Top K",
    what: "Only this many of the likeliest words are considered.",
    step: "1",
  },
  {
    field: "minP",
    label: "Min P",
    what: "Words far less likely than the likeliest are dropped.",
    step: "0.01",
  },
  {
    field: "repeatPenalty",
    label: "Repeat penalty",
    what: "Above 1 makes words already used less likely.",
    step: "0.01",
  },
  {
    field: "frequencyPenalty",
    label: "Frequency penalty",
    what: "Makes a word less likely the more often it has been used.",
    step: "0.01",
  },
  {
    field: "presencePenalty",
    label: "Presence penalty",
    what: "Makes a word less likely once it has been used at all.",
    step: "0.01",
  },
  {
    field: "seed",
    label: "Seed",
    what: "A fixed number to start the dice from.",
    step: "1",
  },
];

const KIND_WORDS = {
  anthropic: "Claude",
  openai: "another AI",
  standin: "the stand-in",
} as const;

export function AiSwitchesSection() {
  const { app } = useApp();
  const [jobs, setJobs] = useState<AiSwitches[] | null>(null);
  const [open, setOpen] = useState(false);
  const [confirmAll, setConfirmAll] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // What is offered depends on each job's connection and model, so it is asked again when those change.
  const jobsKey = JSON.stringify([
    app.narrator,
    app.thinking.ask,
    app.thinking.sendEffort,
    app.noteTaker,
    app.evil,
    app.chaos,
    app.pretend,
    app.connections.map((c) => [c.id, c.kind, c.defaultModel]),
  ]);
  useEffect(() => {
    if (!open) return;
    let gone = false;
    api
      .aiSwitches()
      .then((got) => !gone && setJobs(got.jobs))
      .catch((err) => !gone && setError(messageOf(err)));
    return () => {
      gone = true;
    };
  }, [open, jobsKey]);

  const changed = jobs?.filter((j) => j.changed).length ?? 0;

  async function restoreAll(): Promise<void> {
    setConfirmAll(false);
    try {
      setJobs((await api.restoreAllAiSwitches()).jobs);
    } catch (err) {
      setError(messageOf(err));
    }
  }

  return (
    <section className="section" id="settings-switches" data-ai-switches>
      <div className="section-head">
        <h3>Model settings</h3>
        {jobs && changed > 0 && (
          <Button onClick={() => setConfirmAll(true)}>
            Restore all defaults
          </Button>
        )}
      </div>
      {!open ? (
        <>
          <p className="muted">
            Everything the AI services let a request set, for each job: answer
            length, temperature and the other sampling numbers, thinking, speed,
            and a box for any field not listed. Nothing is sent until you set
            it.
          </p>
          <div className="row">
            <Button onClick={() => setOpen(true)}>Show the switches</Button>
          </div>
        </>
      ) : jobs === null ? (
        <Spinner label="Reading" />
      ) : (
        <>
          <p className="muted">
            {changed === 0
              ? "Nothing is set: every service runs on its own defaults."
              : `${changed} of ${jobs.length} jobs ${changed === 1 ? "has" : "have"} something set.`}{" "}
            A world's preset can set the narrator's sampling numbers too, and
            where both do, the preset's are used. The tests that play a story
            with a real AI send none of this.
          </p>
          <div className="card-list">
            {jobs.map((j) => (
              <JobCard
                key={`${j.id}:${j.kind}:${j.model}:${j.effort}:${JSON.stringify(j.options)}`}
                job={j}
                onChange={setJobs}
              />
            ))}
          </div>
        </>
      )}
      {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}
      {confirmAll && (
        <Modal
          title="Restore every default?"
          onClose={() => setConfirmAll(false)}
          footer={
            <>
              <Button look="danger" onClick={() => void restoreAll()}>
                Restore all defaults
              </Button>
              <Button onClick={() => setConfirmAll(false)}>Keep mine</Button>
            </>
          }
        >
          <p>
            Everything set here for{" "}
            {changed === 1 ? "one job" : `${changed} jobs`} goes for good,
            and every service is back on its own defaults.
          </p>
        </Modal>
      )}
    </section>
  );
}

function JobCard({
  job,
  onChange,
}: {
  job: AiSwitches;
  onChange: (next: AiSwitches[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [o, setO] = useState<AiOptions>(job.options);
  // Numbers are typed as text, so a half-typed "0." is not thrown away.
  const [typed, setTyped] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      NUMBERS.map((n) => [
        n.field,
        job.options[n.field] === null ? "" : String(job.options[n.field]),
      ]),
    ),
  );
  const [stop, setStop] = useState(job.options.stop.join("\n"));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const takes = job.takes;
  const offered = (f: AiOptionField): boolean => takes[f].ok;
  const noOff = takes.thinking.note.startsWith(
    "Asking for none is not offered",
  );

  const bad = NUMBERS.filter((n) => {
    const t = (typed[n.field] ?? "").trim();
    if (!t || !offered(n.field)) return false;
    const v = Number(t);
    const lim = AI_OPTION_LIMITS[n.field];
    return !Number.isFinite(v) || v < lim.min || v > lim.max;
  });
  const extraProblem = offered("extra") ? readExtra(o.extra).problem : "";

  const built: AiOptions = {
    ...o,
    ...Object.fromEntries(
      NUMBERS.map((n) => [
        n.field,
        (typed[n.field] ?? "").trim() && offered(n.field)
          ? Number(typed[n.field])
          : null,
      ]),
    ),
    stop: stop
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean),
  };
  const dirty = JSON.stringify(built) !== JSON.stringify(job.options);
  const missing = (Object.keys(NO_AI_OPTIONS) as AiOptionField[]).filter(
    (f) => !offered(f),
  );

  async function run(
    what: () => Promise<{ jobs: AiSwitches[] }>,
  ): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      onChange((await what()).jobs);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  const note = (f: AiOptionField) => (
    <>
      {takes[f].note}
      {takes[f].dearer && <b> Costs more.</b>}
    </>
  );

  return (
    <div
      className="card form"
      data-ai-job={job.id}
      data-ai-job-state={job.changed ? "set" : "default"}
    >
      <div className="conn">
        <div className="conn-main">
          <div className="conn-name">
            {job.name}{" "}
            <span className="badge">
              {job.changed ? "Something set" : "Defaults"}
            </span>
          </div>
          <div className="conn-detail">
            {job.about}{" "}
            {job.connection === null
              ? "No connection is set up for it yet."
              : `Uses ${job.connection} (${KIND_WORDS[job.kind ?? "anthropic"]}), model ${job.model || "not chosen"}.`}
          </div>
        </div>
        <div className="row">
          <Button small onClick={() => setOpen(!open)}>
            {open ? "Close" : "Open"}
          </Button>
        </div>
      </div>
      {open && (
        <>
          <div className="preset-group">
            {NUMBERS.filter((n) => offered(n.field)).map((n) => (
              <Field
                key={n.field}
                label={n.label}
                hint={
                  <>
                    {n.what} {note(n.field)} Empty leaves it to the service.
                    From {AI_OPTION_LIMITS[n.field].min} to{" "}
                    {AI_OPTION_LIMITS[n.field].max}.
                  </>
                }
              >
                <input
                  type="number"
                  step={n.step}
                  value={typed[n.field] ?? ""}
                  onChange={(e) =>
                    setTyped({ ...typed, [n.field]: e.target.value })
                  }
                  data-ai-field={n.field}
                />
              </Field>
            ))}
            {offered("thinking") && (
              <Field label="Thinking" hint={note("thinking")}>
                <select
                  value={o.thinking}
                  onChange={(e) =>
                    setO({
                      ...o,
                      thinking: e.target.value as AiOptions["thinking"],
                    })
                  }
                >
                  <option value="">Leave it to the model</option>
                  <option value="adaptive">Ask for it</option>
                  {!noOff && <option value="off">Ask for none</option>}
                </select>
              </Field>
            )}
            {offered("speed") && (
              <Field label="Speed" hint={note("speed")}>
                <select
                  value={o.speed}
                  onChange={(e) =>
                    setO({ ...o, speed: e.target.value as AiOptions["speed"] })
                  }
                >
                  <option value="">Standard</option>
                  <option value="fast">Fast</option>
                </select>
              </Field>
            )}
            {offered("cacheTtl") && (
              <Field
                label="How long a prompt's unchanging parts are kept ready"
                hint={note("cacheTtl")}
              >
                <select
                  value={o.cacheTtl}
                  onChange={(e) =>
                    setO({
                      ...o,
                      cacheTtl: e.target.value as AiOptions["cacheTtl"],
                    })
                  }
                >
                  <option value="">Five minutes</option>
                  <option value="1h">An hour</option>
                </select>
              </Field>
            )}
            {offered("sendEffort") && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={o.sendEffort}
                  onChange={(e) => setO({ ...o, sendEffort: e.target.checked })}
                />
                <span>
                  Send this job's effort to the service{" "}
                  <span className="field-hint">{note("sendEffort")}</span>
                </span>
              </label>
            )}
            {offered("stop") && (
              <Field
                label="Stop writing at"
                hint={
                  <>
                    One per line, up to {AI_OPTION_LIMITS.stopCount}.{" "}
                    {note("stop")}
                  </>
                }
              >
                <textarea
                  rows={2}
                  value={stop}
                  onChange={(e) => setStop(e.target.value)}
                  spellCheck={false}
                />
              </Field>
            )}
            {offered("extra") && (
              <Field
                label="Further request fields"
                hint={
                  <>
                    A JSON object, for anything not listed here or newer than
                    this list. {note("extra")}
                  </>
                }
              >
                <textarea
                  rows={3}
                  className="prompt-edit"
                  value={o.extra}
                  onChange={(e) => setO({ ...o, extra: e.target.value })}
                  placeholder='{"mirostat": 2}'
                  spellCheck={false}
                />
              </Field>
            )}
          </div>
          {extraProblem && <Notice>{extraProblem}</Notice>}
          {bad.length > 0 && (
            <Notice>{bad.map((n) => n.label).join(", ")}: out of range.</Notice>
          )}
          {missing.length > 0 && (
            <details className="ai-missing" data-ai-missing>
              <summary>
                Not offered for this connection and model ({missing.length})
              </summary>
              <ul>
                {missing.map((f) => (
                  <li key={f} data-ai-missing-field={f}>
                    <b>{LABELS[f]}:</b> {takes[f].note}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {error && <Notice>{error}</Notice>}
          <div className="row">
            <Button
              look="primary"
              disabled={busy || !dirty || bad.length > 0 || !!extraProblem}
              onClick={() => void run(() => api.setAiSwitches(job.id, built))}
            >
              Save
            </Button>
            <Button
              disabled={busy || (!job.changed && !hasAiOptions(built))}
              onClick={() => void run(() => api.restoreAiSwitches(job.id))}
            >
              Restore defaults
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

const LABELS: Record<AiOptionField, string> = {
  maxTokens: "Longest answer",
  temperature: "Temperature",
  topP: "Top P",
  topK: "Top K",
  minP: "Min P",
  repeatPenalty: "Repeat penalty",
  frequencyPenalty: "Frequency penalty",
  presencePenalty: "Presence penalty",
  seed: "Seed",
  stop: "Stop writing at",
  thinking: "Thinking",
  speed: "Speed",
  cacheTtl: "How long a prompt is kept ready",
  sendEffort: "Send effort",
  extra: "Further request fields",
};
