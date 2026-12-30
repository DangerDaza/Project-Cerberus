// The feats a world has beside the ones the rule book prints: the part of the world's Rule book page that brings them in
// and saves them as files. The app ships none.

import { useRef, useState } from "react";
import { FEAT_KINDS, featAsks } from "../../shared/rulebook-featlist.ts";
import { OWN_FEATS_MOST, featFile, featFileName, ownFeatEntry, ownFeatFeatures, type OwnFeat } from "../../shared/rulebook-own-feat.ts";
import type { RulebookWorldView } from "../../shared/rulebook-play.ts";
import { api, messageOf } from "../api.ts";
import { ConfirmDelete } from "../deleting.tsx";
import { Button, Modal, Notice } from "../ui.tsx";

/** Hands one to the browser as a file. */
function saveFile(f: OwnFeat): void {
  const url = URL.createObjectURL(new Blob([featFile(f)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = featFileName(f);
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function OwnFeatsSection({ worldId, feats, onChanged }: { worldId: string; feats: OwnFeat[]; onChanged: (view: RulebookWorldView) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [open, setOpen] = useState<OwnFeat | null>(null);
  const [asking, setAsking] = useState<OwnFeat | null>(null);

  async function bring(picked: File[]): Promise<void> {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const files = await Promise.all(picked.map(async (f) => ({ name: f.name, text: await f.text() })));
      onChanged(await api.importFeats(worldId, files));
      setDone(`${files.length === 1 ? "The feat is" : `${files.length} feats are`} in this world.`);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="section" data-own-feats>
      <div className="section-head">
        <h3>Feats of this world</h3>
        <Button small disabled={busy || feats.length >= OWN_FEATS_MOST} onClick={() => file.current?.click()} data-own-feat-import>
          Bring in files
        </Button>
        <input
          ref={file}
          type="file"
          className="sr-only"
          aria-label="Feat files"
          accept=".json,application/json"
          multiple
          tabIndex={-1}
          onChange={(e) => {
            const picked = [...(e.target.files ?? [])];
            e.target.value = "";
            if (picked.length > 0) void bring(picked);
          }}
        />
      </div>
      <p className="muted">
        The rule book prints seventeen feats. A world can have others, each from a file of its own, and they are offered beside the book's wherever a feat is chosen.
        Several files can be brought in at once, and one this world has already is replaced by the new file.
      </p>
      {error && <Notice>{error}</Notice>}
      {done && !error && <Notice kind="ok">{done}</Notice>}
      {feats.length === 0 ? (
        <div className="empty">
          <p>This world has only the rule book's feats.</p>
        </div>
      ) : (
        <div className="card-list">
          {feats.map((f) => (
            <button key={f.id} type="button" className="list-row" data-own-feat={f.id} onClick={() => setOpen(f)}>
              <div className="list-row-main">
                <div className="list-row-title">{f.name}</div>
                <div className="list-row-sub">{FEAT_KINDS[f.kind]}</div>
              </div>
            </button>
          ))}
        </div>
      )}
      {open && !asking && (
        <Modal
          title={open.name}
          onClose={() => setOpen(null)}
          footer={
            <>
              <Button onClick={() => setOpen(null)}>Close</Button>
              <Button look="primary" onClick={() => saveFile(open)} data-own-feat-save>
                Save as a file
              </Button>
              <Button onClick={() => setAsking(open)} data-own-feat-remove>
                Take it out of this world
              </Button>
            </>
          }
        >
          <p>{open.does}</p>
          <div className="sheet-gives" data-own-feat-gives>
            <ul>
              <li>
                <b>{FEAT_KINDS[open.kind]}</b> <span className="gives-does">{featAsks(ownFeatEntry(open)) || "Anyone can take it."}</span>
              </li>
              {ownFeatFeatures(open, undefined).map((f, i) => (
                <li key={i}>
                  <b>{f.name}</b> <span className="gives-does">{f.does}</span>
                  {f.yours && <span className="gives-does fine">Left to you: {f.yours}</span>}
                </li>
              ))}
            </ul>
          </div>
        </Modal>
      )}
      {asking && (
        <ConfirmDelete
          title={`Take ${asking.name} out of this world?`}
          word="Take it out"
          onKeep={() => setAsking(null)}
          onDelete={async () => {
            onChanged(await api.removeFeat(worldId, asking.id));
            setAsking(null);
            setOpen(null);
            setDone(null);
          }}
        >
          <p>
            Whoever has it keeps the score it raised, and plays without the rest of it until it is brought in again. Their sheet remembers the feat and what they chose.
            Save it as a file first if you have none.
          </p>
        </ConfirmDelete>
      )}
    </section>
  );
}
