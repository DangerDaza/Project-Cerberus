// The right-hand panel. Until the two heads wake in step 4, it shows the plain
// facts about a reply: which AI wrote it, how long it took, what it cost, and
// exactly what the narrator was sent.

import { useEffect, useState } from "react";
import type { PromptView, StoryMessage } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { useApp } from "../App.tsx";
import { count, dollars, seconds } from "../lib.ts";
import { Button, Icon, Loading, Modal, Notice } from "../ui.tsx";

export function ReplyPanel({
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
      <section className="side-section" aria-labelledby="reply-head">
        <div className="side-head">
          <h3 id="reply-head">{isLatest ? "This reply" : "That reply"}</h3>
          {message && message.variantCount > 1 && (
            <span className="badge">
              Version {message.variantIndex + 1} of {message.variantCount}
            </span>
          )}
        </div>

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
            <Button small icon="book" onClick={() => setShowPrompt(true)}>
              What the narrator was sent
            </Button>
          </>
        )}
      </section>

      <section className="side-section" aria-labelledby="heads-head">
        <div className="side-head">
          <h3 id="heads-head">The heads</h3>
        </div>
        <div className="asleep">
          <div className="asleep-heads">
            <span className="asleep-head">
              <Icon name="moon" size={14} /> Evil
            </span>
            <span className="asleep-head">
              <Icon name="moon" size={14} /> Chaos
            </span>
          </div>
          <p>
            Both are asleep until step 4 of the build. For now the narrator works alone, so what you read is the plain
            AI, which is the thing the heads will be measured against.
          </p>
        </div>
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
          <Button icon={copied ? "check" : "copy"} onClick={copy} disabled={!view} style={{ marginRight: "auto" }}>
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
          <p className="muted" style={{ marginBottom: "1rem" }}>
            Sent to {view.connectionName || "the AI"}
            {view.model && ` (${view.model})`}. Nothing else was sent. Parts marked “re-read cheaply” were unchanged from
            the reply before, so the AI could read them again at a fraction of the price.
          </p>
          <div className="prompt-side">Before the story</div>
          {view.system.map((p, i) => (
            <PromptPart key={i} label={p.label} text={p.text} cached={p.cached} />
          ))}
          <div className="prompt-side">The story so far, then this reply's instructions</div>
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
        </>
      )}
    </Modal>
  );
}

function PromptPart({ label, text, cached, open }: { label: string; text: string; cached: boolean; open?: boolean }) {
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
