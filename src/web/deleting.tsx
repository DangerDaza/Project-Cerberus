// Deleting something, and putting it back: the question that is asked first,
// and the short list of what was deleted, with the word that brings it back.

import { useState, type ReactNode } from "react";
import { messageOf } from "./api.ts";
import { ago } from "./lib.ts";
import { Button, Modal, Notice } from "./ui.tsx";

/**
 * Asked before anything is deleted. It says what goes, what stays and how it
 * comes back, and the way out ("Keep it") is the first word.
 */
export function ConfirmDelete({
  title,
  children,
  word,
  onKeep,
  onDelete,
}: {
  /** The question, with the name in it: "Delete Mara?" */
  title: string;
  /** What goes, what stays, and how it comes back. */
  children: ReactNode;
  /** The word that does it: "Delete the story". */
  word: string;
  onKeep: () => void;
  /** Does the deleting. A refusal is shown here, in the server's words. */
  onDelete: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await onDelete();
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      title={title}
      onClose={onKeep}
      footer={
        <>
          <Button onClick={onKeep}>Keep it</Button>
          <Button look="danger" disabled={busy} onClick={() => void run()}>
            {busy ? "Deleting…" : word}
          </Button>
        </>
      }
    >
      <div className="confirm-words">{children}</div>
      {error && <Notice>{error}</Notice>}
    </Modal>
  );
}

/**
 * The word at the foot of a form that takes away the whole of what the form is
 * about. Pressing it only asks: it sits beside Cancel, and what it takes cannot
 * be had back.
 */
export function TakeAway({
  children,
  title,
  sure,
  disabled,
  onTake,
}: {
  /** The word on the form: "Take the sheet away". */
  children: string;
  /** The question, with the name in it. */
  title: string;
  /** What goes, and what stays. */
  sure: ReactNode;
  disabled: boolean;
  /** Does it. The form shows a refusal, as it does for Save. */
  onTake: () => void;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button onClick={() => setAsking(true)} disabled={disabled}>
        {children}
      </Button>
      {asking && (
        <ConfirmDelete
          title={title}
          word="Yes, take it away"
          onKeep={() => setAsking(false)}
          onDelete={async () => {
            setAsking(false);
            onTake();
          }}
        >
          <p>{sure}</p>
        </ConfirmDelete>
      )}
    </>
  );
}

/**
 * What was deleted and can come back. It is not there at all until something
 * has been deleted, so a world nobody has deleted anything from looks as it did.
 */
export function DeletedList<Id extends number | string>({
  title,
  things,
  onPutBack,
  word = "Put it back",
  more,
}: {
  /** "Deleted stories" */
  title: string;
  /** The word that brings one back. "Put them back" where it is a person. */
  word?: string;
  things: readonly { id: Id; name: string; deletedAt: string }[];
  onPutBack: (id: Id) => Promise<void>;
  /** Another word on each line, after "Put it back". */
  more?: (thing: { id: Id; name: string }) => ReactNode;
}) {
  const [busy, setBusy] = useState<Id | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (things.length === 0) return null;

  async function putBack(id: Id): Promise<void> {
    setBusy(id);
    setError(null);
    try {
      await onPutBack(id);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="section deleted" aria-label={title}>
      <h3>{title}</h3>
      <p className="fine">Nothing here is destroyed. What is put back is as it was.</p>
      {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}
      <div className="card-list">
        {things.map((t) => (
          <div key={t.id} className="conn deleted-row">
            <div className="conn-main">
              <span className="deleted-name">{t.name}</span>
              <span className="conn-detail">Deleted {ago(t.deletedAt)}.</span>
            </div>
            <div className="row">
              <Button disabled={busy !== null} onClick={() => void putBack(t.id)} aria-label={`Put ${t.name} back`}>
                {busy === t.id ? "Working…" : word}
              </Button>
              {more?.(t)}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
