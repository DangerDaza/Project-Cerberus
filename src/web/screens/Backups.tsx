// The backups Cerberus makes by itself: what there is of each world, bringing
// one back, and a second place to keep them.

import { useEffect, useState } from "react";
import type { BackupsInfo, KeyLockInfo, WorldBackups } from "../../shared/backups.ts";
import { api, messageOf, thePc } from "../api.ts";
import { go, href } from "../App.tsx";
import { ConfirmDelete } from "../deleting.tsx";
import { ago } from "../lib.ts";
import { Button, Field, Modal, Notice, Spinner } from "../ui.tsx";

const size = (bytes: number): string => (bytes < 1_048_576 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1_048_576).toFixed(1)} MB`);
const when = (iso: string): string => new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function BackupsSection() {
  const [info, setInfo] = useState<BackupsInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const [doing, setDoing] = useState(false);
  const [open, setOpen] = useState<WorldBackups | null>(null);
  const [placing, setPlacing] = useState(false);

  useEffect(() => {
    api
      .backups()
      .then(setInfo)
      .catch((err: unknown) => setError(messageOf(err)));
  }, []);

  if (!info) return error ? <Notice>{error}</Notice> : <Spinner label="Loading" />;

  const backUp = async (): Promise<void> => {
    setDoing(true);
    setError(null);
    setSaid("");
    try {
      const next = await api.backUpNow();
      setInfo(next);
      if (!next.worlds.some((w) => w.problem)) {
        setSaid(next.busy > 0 ? "Backed up, except where a reply is being written. That world is backed up when it is quiet." : "Every world is backed up.");
      }
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setDoing(false);
    }
  };

  return (
    <div className="card update backups">
      <p>
        Each world is backed up by itself about ten minutes after you stop playing, and about once an hour while you play. The newest three are
        kept, then one a day for a week and one a week for a month.
      </p>
      {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}
      {said && <Notice kind="ok">{said}</Notice>}
      <div className="update-row">
        <Button onClick={() => void backUp()} disabled={doing}>
          {doing ? "Backing up…" : "Back up now"}
        </Button>
      </div>
      {info.worlds.length === 0 && <p className="muted">There is no world to back up yet.</p>}
      <ul className="backup-list">
        {info.worlds.map((w) => (
          <li key={w.id}>
            <div>
              <b>{w.name}</b>
              {!w.here && <span className="muted"> (deleted)</span>}
              <div className="fine">{w.copies.length === 0 ? "No backup yet" : `Last backup ${ago(w.copies[0]!.at)}`}</div>
              {w.problem && <Notice>The last backup failed: {w.problem}</Notice>}
            </div>
            {w.copies.length > 0 && (
              <Button onClick={() => setOpen(w)} aria-label={`Bring back ${w.name}`}>
                Bring back
              </Button>
            )}
          </li>
        ))}
      </ul>

      <h4>A second place</h4>
      {info.second.folder ? (
        <p>
          Backups are also copied to <b className="backup-path">{info.second.folder}</b>.
        </p>
      ) : (
        <p>These backups are on the same disk as your worlds. Pick another drive or a cloud folder too, so they survive if that disk fails.</p>
      )}
      {info.second.problem && <Notice>Nothing could be copied there: {info.second.problem} Cerberus keeps trying.</Notice>}
      <div className="update-row">
        <Button onClick={() => setPlacing(true)}>{info.second.folder ? "Change the second place" : "Pick a second place"}</Button>
      </div>
      <p className="fine">
        On {thePc()} they are in <span className="backup-path">{info.folder}</span>. Settings are copied only before an update, not every day.
      </p>

      {open && <BringBack world={open} onClose={() => setOpen(null)} />}
      {placing && (
        <SecondPlace
          info={info}
          onClose={() => setPlacing(false)}
          onSaved={(next) => {
            setInfo(next);
            setPlacing(false);
          }}
        />
      )}
    </div>
  );
}

function BringBack({ world, onClose }: { world: WorldBackups; onClose: () => void }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal title={`Bring back ${world.name}`} onClose={onClose}>
      <p>It comes back as a new world. The one you have now stays as it is.</p>
      {error && <Notice>{error}</Notice>}
      <ul className="backup-list">
        {world.copies.map((c) => (
          <li key={c.file}>
            <div>
              {when(c.at)}
              <div className="fine">{size(c.bytes)}</div>
            </div>
            <Button
              disabled={busy !== ""}
              aria-label={`Bring back the backup of ${when(c.at)}`}
              onClick={() => {
                setBusy(c.file);
                setError(null);
                api
                  .bringBackup(world.id, c.file)
                  .then((w) => go(href.world(w.id)))
                  .catch((err: unknown) => {
                    setError(messageOf(err));
                    setBusy("");
                  });
              }}
            >
              {busy === c.file ? "Bringing back…" : "Bring back"}
            </Button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

function SecondPlace({ info, onClose, onSaved }: { info: BackupsInfo; onClose: () => void; onSaved: (next: BackupsInfo) => void }) {
  const [folder, setFolder] = useState(info.second.folder);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (to: string): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      onSaved(await api.secondPlace(to));
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };
  return (
    <Modal
      title="A second place for backups"
      onClose={onClose}
      unsaved={folder !== info.second.folder}
      footer={
        <>
          {info.second.folder && (
            <Button disabled={busy} onClick={() => void save("")}>
              Do without one
            </Button>
          )}
          <Button look="primary" disabled={busy || !folder.trim()} onClick={() => void save(folder)}>
            {busy ? "Copying…" : "Use this folder"}
          </Button>
        </>
      }
    >
      {error && <Notice>{error}</Notice>}
      {info.suggestions.length > 0 && (
        <div className="update-row">
          {info.suggestions.map((s) => (
            <Button key={s} onClick={() => setFolder(s)}>
              {s}
            </Button>
          ))}
        </div>
      )}
      <Field label="Folder" hint={`A folder on ${thePc()}. Cerberus makes one called "Cerberus backups" in it.`}>
        <input value={folder} onChange={(e) => setFolder(e.target.value)} spellCheck={false} autoComplete="off" />
      </Field>
    </Modal>
  );
}

/** Under the connections: how the saved keys are kept, and what to do where that went wrong. */
export function KeyLockNote({ again }: { again: unknown }) {
  const [info, setInfo] = useState<KeyLockInfo | null>(null);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    // Nothing on the page waits for this, so a look that fails only leaves the note out.
    api.keyLock().then(setInfo, () => setInfo(null));
  }, [again]);

  if (!info || (info.keys === 0 && info.older === 0)) return null;
  const old = info.older === 1 ? "One older copy of your settings still holds" : `${info.older} older copies of your settings still hold`;
  return (
    <div className="key-lock">
      {info.stuck.length > 0 && (
        <Notice>
          {info.refused ? (
            <>The saved key for {info.stuck.join(", ")} was locked on another PC or Windows account. Press Change and type it again.</>
          ) : (
            <>The saved key for {info.stuck.join(", ")} can't be unlocked just now. Restart Cerberus. If that doesn't help, press Change and type it again.</>
          )}
        </Notice>
      )}
      {info.open > 0 ? (
        <p className="fine">
          {info.possible ? "Your keys are saved without encryption, because Windows couldn't lock them. Cerberus tries again at its next start." : "Your keys are saved without encryption. Cerberus can only lock them on Windows."}
        </p>
      ) : (
        info.keys > 0 && info.stuck.length === 0 && <p className="fine">Your keys are saved encrypted. Only your Windows account on {thePc()} can unlock them.</p>
      )}
      {info.older > 0 && info.possible && (
        <div className="update-row">
          <p className="fine">{old} a key that isn't encrypted.</p>
          <Button onClick={() => setAsking(true)}>Clear old keys</Button>
        </div>
      )}
      {asking && (
        <ConfirmDelete
          title="Clear the keys out of older copies?"
          word="Clear old keys"
          onKeep={() => setAsking(false)}
          onDelete={async () => {
            setInfo(await api.clearOlderKeys());
            setAsking(false);
          }}
        >
          <p>The keys you use now stay, and so do the older copies with everything else in them.</p>
          <p>If you ever go back to an earlier Cerberus, it will ask you to type your keys again.</p>
        </ConfirmDelete>
      )}
    </div>
  );
}
