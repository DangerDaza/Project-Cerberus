// Which world Settings is showing, and having it set as another world is.

import { useEffect, useId, useState } from "react";
import type { WorldSummary } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { useApp } from "../App.tsx";
import { Button, Field, Modal, Notice } from "../ui.tsx";

export function SettingsWorld({ onCopied }: { onCopied: () => void }) {
  const { app, setApp } = useApp();
  const [worlds, setWorlds] = useState<WorldSummary[]>([]);
  const [copying, setCopying] = useState(false);
  const id = useId();
  useEffect(() => {
    void api.worlds().then((w) => setWorlds(w.worlds), () => undefined);
  }, []);
  const here = worlds.find((w) => w.id === app.settingsOf);
  if (!here) return null;
  const others = worlds.filter((w) => w.id !== here.id);
  return (
    <div className="settings-world">
      <label htmlFor={id}>World</label>
      <select id={id} value={here.id} onChange={(e) => api.settingsOf(e.target.value)} data-settings-world>
        {worlds.map((w) => (
          <option key={w.id} value={w.id}>
            {w.name}
          </option>
        ))}
      </select>
      {others.length > 0 && (
        <button type="button" className="linklike" onClick={() => setCopying(true)}>
          Copy settings from another world
        </button>
      )}
      {copying && (
        <CopySettings
          to={here}
          from={others}
          onClose={() => setCopying(false)}
          onCopy={async (from) => {
            setApp(await api.copySettings(here.id, from));
            setCopying(false);
            onCopied();
          }}
        />
      )}
    </div>
  );
}

function CopySettings({ to, from, onClose, onCopy }: { to: WorldSummary; from: WorldSummary[]; onClose: () => void; onCopy: (from: string) => Promise<void> }) {
  const [picked, setPicked] = useState(from[0]!.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      title="Copy settings from another world"
      onClose={onClose}
      unsaved={false}
      footer={
        <>
          <Button
            look="primary"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              onCopy(picked).catch((err: unknown) => {
                setError(messageOf(err));
                setBusy(false);
              });
            }}
          >
            Copy them
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="form">
        <Field label="Copy from">
          <select value={picked} onChange={(e) => setPicked(e.target.value)}>
            {from.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </Field>
        <p>
          Everything under This world will be set in {to.name} as it is there. What {to.name} is set to now is replaced. Its stories, people and places are not touched.
        </p>
        {error && <Notice>{error}</Notice>}
      </div>
    </Modal>
  );
}
