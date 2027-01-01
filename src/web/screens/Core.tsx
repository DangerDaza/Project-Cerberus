// Cerberus Core: what comes with Cerberus, piece by piece. Turning one off is
// asked about first, in words that say what will stop.

import { useEffect, useState } from "react";
import { CORE_PIECES, type CoreId, type CoreView } from "../../shared/core.ts";
import { api, messageOf } from "../api.ts";
import { Button, Modal, Notice } from "../ui.tsx";

export function CoreSection({ open, onChanged }: { open: boolean; onChanged: () => void }) {
  const [view, setView] = useState<CoreView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<CoreId | "all" | null>(null);

  useEffect(() => {
    if (!open) return;
    void api.core().then(setView, (err: unknown) => setError(messageOf(err)));
  }, [open]);

  async function turn(what: CoreId | "all", on: boolean): Promise<void> {
    setError(null);
    setAsking(null);
    try {
      setView(await api.setCore(on, what === "all" ? undefined : what));
      onChanged();
    } catch (err) {
      setError(messageOf(err));
    }
  }

  const asked = CORE_PIECES.filter((p) => (asking === "all" ? view?.on[p.id] : p.id === asking));
  return (
    <section className="section" id="settings-core">
      <h3>Cerberus Core</h3>
      <p className="muted">
        The pieces that come with Cerberus and work together behind a story. Each can be switched off by itself. The two heads are not among them: they have switches of their own, because they are a
        matter of taste.
      </p>
      {error && <Notice>{error}</Notice>}
      {view && (
        <>
          <label className="check">
            <input type="checkbox" checked={view.any} onChange={(e) => (e.target.checked ? void turn("all", true) : setAsking("all"))} />
            <span>All of Cerberus Core</span>
          </label>
          <ul className="core-pieces">
            {CORE_PIECES.map((p) => (
              <li key={p.id}>
                <label className="check">
                  <input type="checkbox" checked={view.on[p.id]} onChange={(e) => (e.target.checked ? void turn(p.id, true) : setAsking(p.id))} />
                  <span>{p.name}</span>
                </label>
                <p className="fine">{p.does}</p>
                {!view.on.notes && view.on[p.id] && p.id !== "notes" && p.id !== "newcomers" && <p className="fine">Rests while the story's memory is off.</p>}
              </li>
            ))}
          </ul>
        </>
      )}
      {asking && (
        <Modal
          title={asking === "all" ? "Turn off all of Cerberus Core?" : `Turn off “${asked[0]!.name}”?`}
          onClose={() => setAsking(null)}
          footer={
            <>
              <Button onClick={() => setAsking(null)}>Keep it on</Button>
              <Button look="danger" onClick={() => void turn(asking, false)}>
                Turn it off
              </Button>
            </>
          }
        >
          <div className="confirm-words">
            <p>Turning this off changes how Cerberus works.</p>
            {asked.map((p) => (
              <p key={p.id}>{p.breaks}</p>
            ))}
            <p>Nothing already written down is lost, and you can turn it back on here{asking === "all" ? ", just as it was" : ""}.</p>
          </div>
        </Modal>
      )}
    </section>
  );
}
