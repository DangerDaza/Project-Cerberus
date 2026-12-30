// The spells a world has beside the ones the rule book prints: the part of the world's Rule book page that brings them
// in and saves them as files. The app ships none (docs/rulebook.md R200).

import { useRef, useState } from "react";
import { SPELLS_MOST, ownSpellFile, ownSpellFileName, type OwnSpell } from "../../shared/rulebook-own-spell.ts";
import type { RulebookWorldView } from "../../shared/rulebook-play.ts";
import { api, messageOf } from "../api.ts";
import { ConfirmDelete } from "../deleting.tsx";
import { Button, Modal, Notice } from "../ui.tsx";

/** "Level 3 Conjuration. Wizard, Warlock." */
const spellSub = (s: OwnSpell): string => `${s.level === 0 ? `${s.school} cantrip` : `Level ${s.level} ${s.school}`}. ${s.classes.join(", ")}.`;

/** Hands one to the browser as a file. */
function saveFile(b: OwnSpell): void {
  const url = URL.createObjectURL(new Blob([ownSpellFile(b)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = ownSpellFileName(b);
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function SpellsSection({ worldId, spells, onChanged }: { worldId: string; spells: readonly OwnSpell[]; onChanged: (view: RulebookWorldView) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [open, setOpen] = useState<OwnSpell | null>(null);
  const [asking, setAsking] = useState<OwnSpell | null>(null);

  async function bring(picked: File[]): Promise<void> {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const files = await Promise.all(picked.map(async (f) => ({ name: f.name, text: await f.text() })));
      onChanged(await api.importSpells(worldId, files));
      setDone(`${files.length === 1 ? "The spell is" : `${files.length} spells are`} in this world.`);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="section" data-own-spells>
      <div className="section-head">
        <h3>Spells of this world</h3>
        <Button small disabled={busy || spells.length >= SPELLS_MOST} onClick={() => file.current?.click()} data-own-spell-import>
          Bring in files
        </Button>
        <input
          ref={file}
          type="file"
          className="sr-only"
          aria-label="Spell files"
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
        The rule book prints 339 spells. A world can have others, each from a file of its own, and they are offered beside the book's wherever a spell is chosen, and cast like them.
        Several files can be brought in at once, and one this world has already is replaced by the new file.
      </p>
      {error && <Notice>{error}</Notice>}
      {done && !error && <Notice kind="ok">{done}</Notice>}
      {spells.length === 0 ? (
        <div className="empty">
          <p>This world has only the rule book's spells.</p>
        </div>
      ) : (
        <div className="card-list">
          {spells.map((b) => (
            <button key={b.id} type="button" className="list-row" data-own-spell={b.id} onClick={() => setOpen(b)}>
              <div className="list-row-main">
                <div className="list-row-title">{b.name}</div>
                <div className="list-row-sub">{spellSub(b)}</div>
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
              <Button look="primary" onClick={() => saveFile(open)} data-own-spell-save>
                Save as a file
              </Button>
              <Button onClick={() => setAsking(open)} data-own-spell-remove>
                Take it out of this world
              </Button>
            </>
          }
        >
          <p className="fine">
            {spellSub(open)} {open.castingTime}. {open.range}. {open.duration}.
          </p>
          <p>{open.about}</p>
          {open.higher && <p>{open.higher}</p>}
          {open.yours && <p className="muted">Left to you: {open.yours}</p>}
        </Modal>
      )}
      {asking && (
        <ConfirmDelete
          title={`Take ${asking.name} out of this world?`}
          word="Take it out"
          onKeep={() => setAsking(null)}
          onDelete={async () => {
            onChanged(await api.removeSpell(worldId, asking.id));
            setAsking(null);
            setOpen(null);
            setDone(null);
          }}
        >
          <p>
            Whoever has it on their sheet keeps its name there, and cannot cast it until it is brought in again. Save it as a file first if you have none.
          </p>
        </ConfirmDelete>
      )}
    </section>
  );
}
