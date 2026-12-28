// Every prompt the app runs on, for the person who wants to change one.
// It is kept behind a plain warning, because a bad change here can break a
// story in ways that restoring the default does not undo.

import { useState } from "react";
import type { PromptEdit } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { useApp } from "../App.tsx";
import { useUnsaved } from "../leaving.tsx";
import { Button, Modal, Notice, Spinner } from "../ui.tsx";

export function PromptsSection() {
  const { app } = useApp();
  const [asking, setAsking] = useState(false);
  const [prompts, setPrompts] = useState<PromptEdit[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [confirmAll, setConfirmAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const away = app.door === "outside";

  async function letIn(): Promise<void> {
    setAsking(false);
    setLoading(true);
    setError(null);
    try {
      setPrompts((await api.prompts()).prompts);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setLoading(false);
    }
  }

  async function restoreAll(): Promise<void> {
    setConfirmAll(false);
    setError(null);
    try {
      setPrompts((await api.restoreAllPrompts()).prompts);
    } catch (err) {
      setError(messageOf(err));
    }
  }

  const changed = prompts?.filter((p) => p.text !== null).length ?? 0;

  return (
    <section className="section" id="settings-prompts" data-prompts>
      <div className="section-head">
        <h3>The prompts Cerberus runs on</h3>
        {prompts && changed > 0 && (
          <Button onClick={() => setConfirmAll(true)}>
            Restore all defaults
          </Button>
        )}
      </div>
      {away ? (
        <p className="muted">
          These can only be read and changed at the PC Cerberus runs on.
        </p>
      ) : prompts === null ? (
        <>
          <p className="muted">
            The instructions behind every AI job: the narrator, the note-taker,
            the keeper, the two heads and the rest. You can change any of them,
            and put any of them back.
          </p>
          {loading ? (
            <Spinner label="Opening" />
          ) : (
            <div className="row">
              <Button onClick={() => setAsking(true)}>Open the prompts</Button>
            </div>
          )}
        </>
      ) : (
        <>
          <p className="muted">
            {changed === 0
              ? "Every prompt is the default."
              : `${changed} of ${prompts.length} ${changed === 1 ? "is" : "are"} your own version.`}{" "}
            A change is used from the next reply on. The tests that play a story
            with a real AI always use the defaults.
          </p>
          <div className="card-list">
            {prompts.map((p) => (
              <PromptCard key={p.id} prompt={p} onChange={setPrompts} />
            ))}
          </div>
        </>
      )}
      {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}

      {asking && (
        <Modal
          title="You can seriously fuck your shit up here"
          onClose={() => setAsking(false)}
          footer={
            <>
              <Button look="danger" onClick={() => void letIn()}>
                Let me in
              </Button>
              <Button onClick={() => setAsking(false)}>
                Get me out of here
              </Button>
            </>
          }
        >
          <p>
            These are the instructions Cerberus runs on. A bad edit can make
            characters spill secrets, forget things, or break your story.
          </p>
          <p>
            Restore defaults brings back the prompts. It does not bring back
            anything a story has already written, remembered or given away with
            them.
          </p>
        </Modal>
      )}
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
            Your own version of{" "}
            {changed === 1 ? "one prompt" : `${changed} prompts`} goes for
            good, and every prompt is back to how it came. This can't be
            undone.
          </p>
        </Modal>
      )}
    </section>
  );
}

function PromptCard({
  prompt: p,
  onChange,
}: {
  prompt: PromptEdit;
  onChange: (next: PromptEdit[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(p.text ?? p.theDefault);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inUse = p.text ?? p.theDefault;
  const dirty = text !== inUse;
  useUnsaved(dirty);

  async function run(
    what: () => Promise<{ prompts: PromptEdit[] }>,
  ): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const next = (await what()).prompts;
      const mine = next.find((x) => x.id === p.id);
      if (mine) setText(mine.text ?? mine.theDefault);
      onChange(next);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="card form"
      data-prompt={p.id}
      data-prompt-state={p.text === null ? "default" : "yours"}
    >
      <div className="conn">
        <div className="conn-main">
          <div className="conn-name">
            {p.name}{" "}
            <span className="badge">
              {p.text === null ? "Default" : "Your version"}
            </span>
          </div>
          <div className="conn-detail">{p.about}</div>
        </div>
        <div className="row">
          <Button small onClick={() => setOpen(!open)}>
            {open ? "Close" : "Open"}
          </Button>
        </div>
      </div>
      {open && (
        <>
          <Notice kind="info">
            What the app leans on in this one: {p.leansOn}
          </Notice>
          {p.defaultChanged && (
            <Notice kind="info">
              An update has rewritten the default since you made your version.
              Yours is still the one in use. Restore the default to see the new
              one.
            </Notice>
          )}
          <textarea
            aria-label={p.name}
            className="prompt-edit"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={18}
            spellCheck={false}
          />
          {error && <Notice>{error}</Notice>}
          <div className="row">
            <Button
              look="primary"
              disabled={busy || !dirty || !text.trim()}
              onClick={() => void run(() => api.setPrompt(p.id, text))}
            >
              Save my version
            </Button>
            <Button disabled={busy || !dirty} onClick={() => setText(inUse)}>
              Undo what I typed
            </Button>
            <Button
              disabled={busy || (p.text === null && !dirty)}
              onClick={() => void run(() => api.restorePrompt(p.id))}
            >
              Restore default
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
