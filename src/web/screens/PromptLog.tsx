// The prompt log: every request Cerberus made to an AI, newest first, and each
// one opened to what was sent, part by part with its size, and what came back.

import { useCallback, useEffect, useState } from "react";
import { LOG_JOBS, type LoggedPart, type LoggedRequest, type LogLine, type LogView } from "../../shared/promptlog.ts";
import { api, messageOf } from "../api.ts";
import { count, seconds } from "../lib.ts";
import { CutNote, PromptPart } from "../play/ReplyPanel.tsx";
import { Button, Field, Loading, Modal, Notice } from "../ui.tsx";

const PAGE = 30;

const when = (at: string): string => new Date(at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" });
const read = (l: LogLine): number | null => (l.usage ? l.usage.inputTokens + l.usage.cacheReadTokens + l.usage.cacheWriteTokens : null);

/** How much went and came: counted by the AI's service where it says, else in letters. */
function sizes(l: LogLine): string {
  const went = read(l);
  if (went !== null) return `${count(went)} tokens sent, ${count(l.usage!.outputTokens)} back`;
  return l.sent > 0 ? `${count(l.sent)} characters sent, ${count(l.came)} back` : "";
}

export function PromptLogSection({ open, every = false }: { open: boolean; /** Said beside its name on a page of one world's settings: the log is one for every world. */ every?: boolean }) {
  const [view, setView] = useState<LogView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [only, setOnly] = useState("");
  const [most, setMost] = useState(PAGE);
  const [reading, setReading] = useState<LogLine | null>(null);
  const [clearing, setClearing] = useState(false);

  const take = useCallback((work: Promise<LogView>): void => {
    setError(null);
    work.then(setView).catch((err: unknown) => setError(messageOf(err)));
  }, []);
  useEffect(() => {
    if (open) take(api.promptLog());
  }, [open, take]);

  const lines = view?.lines.filter((l) => only === "" || (only === "cut" ? l.cuts > 0 : l.job === only)) ?? [];
  const jobs = [...new Set(view?.lines.map((l) => l.job) ?? [])];

  return (
    <section className="section" id="settings-log">
      <h3>
        The prompt log{every && <span className="badge"> Every world</span>}
      </h3>
      <div className="card form">
        <p className="muted">
          What Cerberus sent to an AI and what came back, word for word, for the newest {view?.keeps ?? 300} requests. It stays on the PC Cerberus runs on and in no backup. What is sealed is left out of it, here as on every page, and
          nothing says where.
        </p>
        {error && <Notice>{error}</Notice>}
        {open && !view && !error && <Loading what="the log" />}
        {view && (
          <>
            <label className="check">
              <input type="checkbox" checked={view.on} onChange={(e) => take(api.setPromptLog(e.target.checked))} />
              <span>Keep the log</span>
            </label>
            {view.lines.length > 0 && (
              <Field label="Show">
                <select
                  value={only}
                  onChange={(e) => {
                    setOnly(e.target.value);
                    setMost(PAGE);
                  }}
                >
                  <option value="">Every request</option>
                  <option value="cut">Only replies with something cut</option>
                  {jobs.map((j) => (
                    <option key={j} value={j}>
                      {LOG_JOBS[j]}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <p className="row">
              <Button onClick={() => take(api.promptLog())}>Look again</Button>
              {view.lines.length > 0 && <Button onClick={() => setClearing(true)}>Empty the log</Button>}
            </p>
            {lines.length === 0 && <p className="muted">{view.lines.length === 0 ? "Nothing has been sent since the log was begun." : "None of the requests kept is of this kind."}</p>}
            {lines.length > 0 && (
              <ul className="log-list">
                {lines.slice(0, most).map((l) => (
                  <li key={l.id}>
                    <button type="button" className="log-line" onClick={() => setReading(l)}>
                      <span className="log-what">
                        {LOG_JOBS[l.job]}
                        {!l.ok && <span className="badge">Did not finish</span>}
                        {l.cuts > 0 && <span className="badge">Opening cut</span>}
                      </span>
                      <small>
                        {[when(l.at), l.storyTitle || l.worldName, l.model, sizes(l)].filter(Boolean).join(" · ")}
                      </small>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {lines.length > most && (
              <p>
                <Button onClick={() => setMost(most + PAGE)}>Show {Math.min(PAGE, lines.length - most)} more</Button>
              </p>
            )}
          </>
        )}
      </div>
      {reading && <RequestModal line={reading} onClose={() => setReading(null)} />}
      {clearing && (
        <Modal
          title="Empty the log?"
          onClose={() => setClearing(false)}
          footer={
            <>
              <Button onClick={() => setClearing(false)}>Keep it</Button>
              <Button
                look="primary"
                onClick={() => {
                  setClearing(false);
                  take(api.clearPromptLog());
                }}
              >
                Empty it
              </Button>
            </>
          }
        >
          <p>Every request in it is deleted for good. Your stories are not touched.</p>
        </Modal>
      )}
    </section>
  );
}

/** The whole request as text, to paste somewhere. */
function asText(r: LoggedRequest): string {
  const part = (p: LoggedPart): string => `=== ${p.label} (${p.text.length} characters) ===\n${p.text}`;
  return [
    `${LOG_JOBS[r.job]}, ${r.at}, ${r.connectionName}, ${r.model}`,
    ...r.system.map(part),
    ...r.messages.flatMap((m) => m.parts.map((p) => part(m.role === "assistant" ? { ...p, label: "The AI wrote" } : p))),
    `=== What came back (${r.answer.length} characters) ===\n${r.answer}`,
    ...(r.cut.length > 0 ? [`=== Cut from it ===\n${r.cut.join("\n")}`] : []),
  ].join("\n\n");
}

function RequestModal({ line, onClose }: { line: LogLine; onClose: () => void }) {
  const [r, setR] = useState<LoggedRequest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let current = true;
    api
      .loggedRequest(line.id)
      .then((got) => current && setR(got))
      .catch((err: unknown) => current && setError(messageOf(err)));
    return () => {
      current = false;
    };
  }, [line.id]);

  const went = read(line);
  return (
    <Modal
      wide
      title={LOG_JOBS[line.job]}
      onClose={onClose}
      footer={
        <>
          <Button
            look="primary"
            disabled={!r?.words}
            onClick={() =>
              r &&
              navigator.clipboard.writeText(asText(r)).then(
                () => setCopied(true),
                () => setError("Couldn't copy to the clipboard."),
              )
            }
          >
            {copied ? "Copied" : "Copy all of it"}
          </Button>
          <Button onClick={onClose}>Close</Button>
        </>
      }
    >
      {error && <Notice>{error}</Notice>}
      {!r && !error && <Loading what="the request" />}
      {r && (
        <>
          <dl className="facts">
            <dt>Sent</dt>
            <dd>{when(r.at)}</dd>
            <dt>To</dt>
            <dd>
              {r.connectionName}
              <small>{r.model}</small>
            </dd>
            {went !== null && (
              <>
                <dt>Read</dt>
                <dd>
                  {count(went)} tokens
                  {r.usage!.cacheReadTokens > 0 && <small>{count(r.usage!.cacheReadTokens)} re-read at the cheap rate</small>}
                </dd>
                <dt>Wrote</dt>
                <dd>{count(r.usage!.outputTokens)} tokens</dd>
              </>
            )}
            <dt>Took</dt>
            <dd>{seconds(r.ms)}</dd>
            {r.problem && (
              <>
                <dt>Went wrong</dt>
                <dd>{r.problem}</dd>
              </>
            )}
          </dl>
          {!r.words && <p className="muted">Its words are not kept: they would tell you what may be coming in the story.</p>}
          {r.words && (
            <>
              <div className="prompt-side">What came back</div>
              <div className="prompt-parts">
                <PromptPart label="The answer, as it came" text={r.answer} cached={false} open />
              </div>
              {r.cut.length > 0 && <CutNote cut={r.cut} />}
              {r.leftOut.length > 0 && (
                <>
                  <div className="prompt-side">Left out of what was sent</div>
                  <ul className="note-list">
                    {r.leftOut.map((l, i) => (
                      <li key={i}>{l}</li>
                    ))}
                  </ul>
                </>
              )}
              <div className="prompt-side">What was sent, in order</div>
              <div className="prompt-parts">
                {[...r.system.map((p) => ({ p, label: p.label })), ...r.messages.flatMap((m) => m.parts.map((p) => ({ p, label: m.role === "assistant" ? "The AI wrote" : p.label })))].map(({ p, label }, i) => (
                  <PromptPart key={i} label={label} text={p.text} cached={p.cached} />
                ))}
              </div>
              {r.tools.length > 0 && <p className="fine">It could also call for: {r.tools.join(", ")}.</p>}
            </>
          )}
        </>
      )}
    </Modal>
  );
}
