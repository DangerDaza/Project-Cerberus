// A person's own ways of showing a moment, on their page: read them, change
// them by hand, or have the AI write them again. Shown only while each
// person's own ways are switched on in Settings.

import { useEffect, useState } from "react";
import type { WaysView } from "../../shared/fresh.ts";
import { api, messageOf } from "../api.ts";
import { Button, Notice } from "../ui.tsx";

export function PersonWays({ worldId, personId }: { worldId: string; personId: number }) {
  const [view, setView] = useState<WaysView | null>(null);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<"saving" | "writing" | null>(null);
  const [said, setSaid] = useState<{ kind: "error" | "info"; text: string } | null>(null);

  const take = (v: WaysView): void => {
    setView(v);
    setTyped(Object.fromEntries(v.moments.map((m) => [m.id, m.lines.join("\n")])));
  };
  useEffect(() => {
    let wanted = true;
    api
      .ways(worldId, personId)
      .then((v) => {
        if (wanted) take(v);
      })
      .catch(() => {});
    return () => {
      wanted = false;
    };
  }, [worldId, personId]);

  if (!view?.on) return null;
  const count = view.moments.reduce((n, m) => n + m.lines.length, 0);
  const work = async (kind: "saving" | "writing", job: () => Promise<WaysView>, done: string): Promise<void> => {
    setBusy(kind);
    setSaid(null);
    try {
      take(await job());
      setSaid({ kind: "info", text: done });
    } catch (err) {
      setSaid({ kind: "error", text: messageOf(err) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="field" data-ways>
      <span className="field-label">Their own ways</span>
      <div className="row">
        <span className="muted">
          {count > 0
            ? `${count} things only they would do, a few for each kind of moment. The narrator is handed the one that has waited longest.`
            : "None yet. They are written from this page after the next reply this person is in."}
        </span>
        <Button onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? "Put them away" : count > 0 ? "Read or change them" : "Write them by hand"}
        </Button>
      </div>
      {open && (
        <div className="ways">
          <span className="field-hint">One to a line: something they do that a person in the room could see or hear, and that nobody else would do. The top line is dealt next.</span>
          {view.moments.map((m) => (
            <label key={m.id} className="field">
              <span className="field-label">When they are {m.says}</span>
              <textarea rows={4} value={typed[m.id] ?? ""} onChange={(e) => setTyped({ ...typed, [m.id]: e.target.value })} />
            </label>
          ))}
          <div className="row">
            <Button
              disabled={busy !== null}
              onClick={() => void work("saving", () => api.setWays(worldId, personId, Object.fromEntries(Object.entries(typed).map(([k, v]) => [k, v.split("\n")]))), "Their ways are saved.")}
            >
              {busy === "saving" ? "Saving…" : "Save their ways"}
            </Button>
            <Button disabled={busy !== null} onClick={() => void work("writing", () => api.writeWays(worldId, personId), "Written again from this person's page as it was last saved.")}>
              {busy === "writing" ? "Writing…" : "Have them written again"}
            </Button>
          </div>
          {said && (said.kind === "error" ? <Notice>{said.text}</Notice> : <Notice kind="info">{said.text}</Notice>)}
        </div>
      )}
    </div>
  );
}
