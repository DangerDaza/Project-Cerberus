// The plain facts about a reply (which AI wrote it, how long it took, what it
// cost, exactly what the narrator was sent), and what was written down from
// the latest one.

import { useEffect, useState } from "react";
import type { NotesStatus, PromptView, StoryMessage } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { useApp, useSettingsHref } from "../App.tsx";
import { FailureView } from "../forms.tsx";
import { count, dollars, seconds } from "../lib.ts";
import { Button, Loading, Modal, Notice, Spinner } from "../ui.tsx";

export function ReplyFacts({
  worldId,
  storyId,
  message,
  isLatest,
  writing,
}: {
  worldId: string;
  storyId: number;
  /** The narrator reply to describe, if there is one. */
  message: StoryMessage | null;
  isLatest: boolean;
  writing: boolean;
}) {
  const { app } = useApp();
  const [showPrompt, setShowPrompt] = useState(false);
  const v = message?.variant ?? null;
  const usage = v?.usage ?? null;
  const read = usage ? usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens : 0;

  return (
    <>
      <section className="side-section" aria-label="Facts about the reply">
        {!v ? (
          <p className="muted">Nothing has been written yet.</p>
        ) : v.edited ? (
          <p className="muted">You wrote this version yourself, so no AI was involved.</p>
        ) : (
          <>
            <dl className="facts">
              <dt>Written by</dt>
              <dd>
                {v.connectionName || "No AI connected"}
                {v.model && <small>{v.model}</small>}
              </dd>
              {message && message.variantCount > 1 && (
                <>
                  <dt>Version</dt>
                  <dd>
                    {message.variantIndex + 1} of {message.variantCount}
                  </dd>
                </>
              )}
              {writing && isLatest ? (
                <>
                  <dt>Status</dt>
                  <dd>Writing now…</dd>
                </>
              ) : (
                <>
                  {v.timing && (
                    <>
                      <dt>First word after</dt>
                      <dd>{v.timing.firstTextMs === null ? "No words came" : seconds(v.timing.firstTextMs)}</dd>
                      <dt>Whole reply took</dt>
                      <dd>{seconds(v.timing.totalMs)}</dd>
                    </>
                  )}
                  {usage && (
                    <>
                      <dt>Read</dt>
                      <dd>
                        {count(read)} tokens
                        {usage.cacheReadTokens > 0 && <small>{count(usage.cacheReadTokens)} re-read at the cheap rate</small>}
                      </dd>
                      <dt>Wrote</dt>
                      <dd>{count(usage.outputTokens)} tokens</dd>
                    </>
                  )}
                  <dt>Cost</dt>
                  <dd>{v.costUsd === null ? "Not known" : `About ${dollars(v.costUsd)}`}</dd>
                  {v.status === "stopped" && (
                    <>
                      <dt>Ended</dt>
                      <dd>You stopped it</dd>
                    </>
                  )}
                  {v.status === "failed" && (
                    <>
                      <dt>Ended</dt>
                      <dd>It failed</dd>
                    </>
                  )}
                </>
              )}
            </dl>
            {v.costUsd !== null && (
              <p className="fine">
                Cost is worked out from Anthropic's public prices. A subscription or a proxy is billed differently.
              </p>
            )}
            <p>
              <Button onClick={() => setShowPrompt(true)}>What the narrator was sent</Button>
            </p>
          </>
        )}
      </section>

      <section className="side-section" aria-labelledby="total-head">
        <div className="side-head">
          <h3 id="total-head">Spent so far</h3>
        </div>
        <p>
          {dollars(app.totalCostUsd)} <span className="muted">estimated, all stories</span>
        </p>
      </section>

      {showPrompt && message && v && (
        <PromptModal worldId={worldId} storyId={storyId} messageId={message.id} versionId={v.id} onClose={() => setShowPrompt(false)} />
      )}
    </>
  );
}

/** What the note-taker wrote down from the latest reply, and what it threw out. */
export function NotesSection({ notes, writing, onRetry }: { notes: NotesStatus; writing: boolean; onRetry: () => void }) {
  const settings = useSettingsHref();
  const nothing = notes.facts.length === 0 && notes.ended.length === 0;
  return (
    <section className="side-section" aria-labelledby="notes-head">
      <div className="side-head">
        <h3 id="notes-head">Remembered from the last reply</h3>
      </div>
      {writing ? (
        <p className="muted">Notes are taken once the reply is finished.</p>
      ) : (
        <>
          {notes.state === "writing" && (
            <div className="row muted" role="status">
              <Spinner label="Taking notes" /> Reading the reply for things to remember…
            </div>
          )}
          {notes.state === "off" && nothing && (
            <p className="muted">
              The note-taker is switched off or has no AI to use, so nothing is being written down.{" "}
              <a href={`${settings}/notes`}>Change that in Settings.</a>
            </p>
          )}
          {notes.state === "none" && nothing && <p className="muted">No notes have been taken from this reply.</p>}
          {notes.state === "done" && nothing && <p className="muted">Nothing new to remember from this reply.</p>}

          {notes.facts.length > 0 && (
            <ul className="note-list">
              {notes.facts.map((f) => (
                <li key={f.id}>
                  <span>{f.text}</span>
                  {f.source?.quote && <q>{f.source.quote}</q>}
                </li>
              ))}
            </ul>
          )}
          {notes.ended.length > 0 && (
            <ul className="note-list note-list-ended">
              {notes.ended.map((f) => (
                <li key={f.id}>
                  <span>
                    <b>No longer true:</b> {f.text}
                  </span>
                  {f.ended?.quote && <q>{f.ended.quote}</q>}
                </li>
              ))}
            </ul>
          )}
          {notes.rejected.length > 0 && (
            <details className="note-rejected">
              <summary>
                {notes.rejected.length === 1 ? "1 note was thrown out" : `${notes.rejected.length} notes were thrown out`}
              </summary>
              <ul>
                {notes.rejected.map((r, i) => (
                  <li key={i}>
                    {r.text}
                    <small>{r.reason}</small>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {notes.state === "failed" && notes.failure && (
            <Notice>
              <FailureView failure={notes.failure} />
            </Notice>
          )}
          {notes.scenesWaiting > 0 && notes.state !== "writing" && (
            <p className="fine">
              {notes.scenesWaiting === 1
                ? "1 finished scene has no account yet, so it is still sent to the narrator in full."
                : `${notes.scenesWaiting} finished scenes have no account yet, so they are still sent to the narrator in full.`}
            </p>
          )}
          {notes.state !== "writing" && notes.state !== "off" && (notes.state !== "done" || notes.scenesWaiting > 0) && (
            <p>
              <Button onClick={onRetry}>{notes.state === "failed" || notes.state === "none" ? "Try again" : "Write them now"}</Button>
            </p>
          )}
          {notes.state === "done" && notes.costUsd !== null && notes.costUsd > 0 && (
            <p className="fine">
              Taking these notes cost about {dollars(notes.costUsd)}
              {notes.model && ` (${notes.model})`}.
            </p>
          )}
        </>
      )}
    </section>
  );
}

function PromptModal({
  worldId,
  storyId,
  messageId,
  versionId,
  onClose,
}: {
  worldId: string;
  storyId: number;
  messageId: number;
  versionId: number;
  onClose: () => void;
}) {
  const [view, setView] = useState<PromptView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let current = true;
    api
      .prompt(worldId, storyId, messageId, versionId)
      .then((p) => current && setView(p))
      .catch((err: unknown) => current && setError(messageOf(err)));
    return () => {
      current = false;
    };
  }, [worldId, storyId, messageId, versionId]);

  function copy(): void {
    if (!view) return;
    const text = [
      ...view.system.map((p) => `=== ${p.label} ===\n${p.text}`),
      ...view.messages.map((m) => `=== ${m.role === "user" ? "From the app" : "The narrator"} ===\n${m.parts.map((p) => p.text).join("\n\n")}`),
    ].join("\n\n");
    navigator.clipboard.writeText(text).then(
      () => setCopied(true),
      () => setError("Couldn't copy to the clipboard."),
    );
  }

  return (
    <Modal
      wide
      title="What the narrator was sent"
      onClose={onClose}
      footer={
        <>
          <Button look="primary" onClick={copy} disabled={!view}>
            {copied ? "Copied" : "Copy all of it"}
          </Button>
          <Button onClick={onClose}>Close</Button>
        </>
      }
    >
      {error && <Notice>{error}</Notice>}
      {!view && !error && <Loading what="the prompt" />}
      {view && (
        <>
          <p className="muted">
            Sent to {view.connectionName || "the AI"}
            {view.model && ` (${view.model})`}. Nothing else was sent. Parts marked “re-read cheaply” were unchanged from
            the reply before, so the AI could read them again at a fraction of the price.
          </p>
          {view.cut && view.cut.length > 0 && <CutNote cut={view.cut} />}
          <div className="prompt-side">Before the story</div>
          <div className="prompt-parts">
            {view.system.map((p, i) => (
              <PromptPart key={i} label={p.label} text={p.text} cached={p.cached} />
            ))}
          </div>
          <div className="prompt-side">The story so far, then this reply's instructions</div>
          <div className="prompt-parts">
            {view.messages.map((m, i) =>
              m.parts.map((p, j) => (
                <PromptPart
                  key={`${i}-${j}`}
                  label={m.role === "assistant" ? "The narrator wrote" : p.label}
                  text={p.text}
                  cached={p.cached}
                  open={i === view.messages.length - 1}
                />
              )),
            )}
          </div>
        </>
      )}
    </Modal>
  );
}

/** What the app cut from the beginning of a reply, so that a wrong cut is seen. */
export function CutNote({ cut }: { cut: string[] }) {
  return (
    <div className="prompt-cut">
      <p className="muted">Cut from the beginning of the answer, because it only repeated what you had said:</p>
      <ul className="note-list">
        {cut.map((c, i) => (
          <li key={i}>
            <span>{c}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PromptPart({ label, text, cached, open }: { label: string; text: string; cached: boolean; open?: boolean }) {
  return (
    <details className="prompt-part" open={open}>
      <summary>
        <span className="grow">{label}</span>
        {cached && <span className="badge badge-ok">Re-read cheaply up to here</span>}
        <span className="faint">{count(text.length)} characters</span>
      </summary>
      <pre>{text}</pre>
    </details>
  );
}
