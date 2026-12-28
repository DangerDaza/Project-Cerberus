// The backgrounds a world has beside the four the rule book prints: the part of the world's Rule book page that brings
// them in and saves them as files. The app ships none.

import { useRef, useState } from "react";
import { BACKGROUNDS_MOST, backgroundEntry, backgroundFile, backgroundFileName, groundFeatName, groundFeatWords, type OwnBackground } from "../../shared/rulebook-background.ts";
import type { RulebookWorldView } from "../../shared/rulebook-play.ts";
import { api, messageOf } from "../api.ts";
import { ConfirmDelete } from "../deleting.tsx";
import { Button, Modal, Notice } from "../ui.tsx";

const listed = (names: readonly string[]): string => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** Hands one to the browser as a file. */
function saveFile(b: OwnBackground): void {
  const url = URL.createObjectURL(new Blob([backgroundFile(b)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = backgroundFileName(b);
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function BackgroundsSection({ worldId, backgrounds, onChanged }: { worldId: string; backgrounds: OwnBackground[]; onChanged: (view: RulebookWorldView) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [open, setOpen] = useState<OwnBackground | null>(null);
  const [asking, setAsking] = useState<OwnBackground | null>(null);

  async function bring(picked: File[]): Promise<void> {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const files = await Promise.all(picked.map(async (f) => ({ name: f.name, text: await f.text() })));
      onChanged(await api.importBackgrounds(worldId, files));
      setDone(`${files.length === 1 ? "The background is" : `${files.length} backgrounds are`} in this world.`);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="section" data-own-backgrounds>
      <div className="section-head">
        <h3>Backgrounds of this world</h3>
        <Button small disabled={busy || backgrounds.length >= BACKGROUNDS_MOST} onClick={() => file.current?.click()} data-own-background-import>
          Bring in files
        </Button>
        <input
          ref={file}
          type="file"
          className="sr-only"
          aria-label="Background files"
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
        The rule book prints four backgrounds. A world can have others, each from a file of its own, and they are offered beside the book's wherever a character is made.
        Several files can be brought in at once, and one this world has already is replaced by the new file.
      </p>
      {error && <Notice>{error}</Notice>}
      {done && !error && <Notice kind="ok">{done}</Notice>}
      {backgrounds.length === 0 ? (
        <div className="empty">
          <p>This world has only the rule book's backgrounds.</p>
        </div>
      ) : (
        <div className="card-list">
          {backgrounds.map((b) => (
            <button key={b.id} type="button" className="list-row" data-own-background={b.id} onClick={() => setOpen(b)}>
              <div className="list-row-main">
                <div className="list-row-title">{b.name}</div>
                <div className="list-row-sub">{b.about || `${listed(backgroundEntry(b).abilityScores)}. ${groundFeatName(b.feat)}.`}</div>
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
              <Button look="primary" onClick={() => saveFile(open)} data-own-background-save>
                Save as a file
              </Button>
              <Button onClick={() => setAsking(open)} data-own-background-remove>
                Take it out of this world
              </Button>
            </>
          }
        >
          {open.about && <p>{open.about}</p>}
          <BackgroundGives own={open} />
        </Modal>
      )}
      {asking && (
        <ConfirmDelete
          title={`Take ${asking.name} out of this world?`}
          word="Take it out"
          onKeep={() => setAsking(null)}
          onDelete={async () => {
            onChanged(await api.removeBackground(worldId, asking.id));
            setAsking(null);
            setOpen(null);
            setDone(null);
          }}
        >
          <p>
            Whoever has it keeps their scores, skills and tools, and plays without its feat until it is brought in again. Their sheet remembers the background and what they
            chose. Save it as a file first if you have none.
          </p>
        </ConfirmDelete>
      )}
    </section>
  );
}

/** Everything one gives, for reading. */
function BackgroundGives({ own }: { own: OwnBackground }) {
  const entry = backgroundEntry(own);
  const rows: [string, string][] = [
    ["Ability scores", `${listed(entry.abilityScores)}: one of them by 2 and another by 1, or all three by 1.`],
    ["Skills", `${entry.skillProficiencies}.`],
    ["Tool", `${entry.toolProficiency}.`],
    ["Equipment", `${entry.equipment}.`],
    ...("book" in own.feat ? [[`Feat: ${groundFeatName(own.feat)}`, groundFeatWords(own.feat)] as [string, string]] : [[`Feat: ${own.feat.name}`, own.feat.about] as [string, string]]),
  ];
  return (
    <div className="sheet-gives" data-own-background-gives>
      <ul>
        {rows.map(([name, words]) => (
          <li key={name}>
            <b>{name}</b> <span className="gives-does">{words}</span>
          </li>
        ))}
        {"features" in own.feat &&
          own.feat.features.map((f) => (
            <li key={`${f.level}-${f.name}`}>
              <b>{f.name}</b> {f.level > 1 && <span className="fine">Level {f.level}.</span>}
              <span className="gives-does">{f.does}</span>
              {f.yours && <span className="gives-does fine">Left to you: {f.yours}</span>}
            </li>
          ))}
      </ul>
    </div>
  );
}
