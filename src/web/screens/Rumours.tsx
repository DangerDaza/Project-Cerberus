// What people are saying in this world: talk that goes round, with what is
// really so beside it, and who has heard which telling from whom.
//
// Only what you wrote yourself is ever here. Talk the app starts is not
// listed: all anyone sees of it is what someone says out loud in a story.

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { MAX_RUMOURS, type BendKind, type Rumour, type RumourInput, type RumourVersion } from "../../shared/rules.ts";
import { isOnlyEnemy } from "../../shared/enemies.ts";
import type { WorldDetail } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { KeptLine } from "../starters.tsx";
import { TakeAway } from "../deleting.tsx";
import { Button, Field, Loading, Modal, Notice } from "../ui.tsx";

const BEND_LABEL: Record<BendKind, string> = {
  bigger: "It grew",
  blame: "It gained someone to blame",
  detail: "A detail changed",
};

const STANDING_LABEL: Record<RumourVersion["standing"], string> = {
  true: "True",
  bent: "Was true, has changed",
  false: "Not so",
};

export function Rumours({ world }: { world: WorldDetail }) {
  const [rumours, setRumours] = useState<Rumour[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Rumour | "new" | null>(null);

  const load = useCallback(async () => {
    try {
      setRumours((await api.rumours(world.id)).rumours);
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    }
  }, [world.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const nameOf = (id: number | null): string => (id === null ? "" : (world.people.find((p) => p.id === id)?.name ?? "Someone"));
  const storyOf = (id: number): string => world.stories.find((s) => s.id === id)?.title ?? "a story";

  if (error) return <Notice>{error}</Notice>;
  if (!rumours) return <Loading what="what people are saying" />;

  return (
    <section className="section">
      <div className="section-head">
        <Button onClick={() => setEditing("new")} disabled={rumours.length >= MAX_RUMOURS}>
          Add a rumour
        </Button>
      </div>
      <p className="muted">
        You write what is said and what is really so. The app keeps track of who has heard it, in which form and from whom. It passes from one person to another each time a scene ends, and can
        change on the way. The narrator is told only what one person has heard, never whether it is so.
      </p>
      <KeptLine kept={world.kept} only="talk" />
      {rumours.length === 0 ? (
        <div className="empty">
          <p>{world.kept?.talk ? "Nothing that this page can show is going round." : "Nothing is going round yet."}</p>
        </div>
      ) : (
        <ul className="memory-list">
          {rumours.map((r) => (
            <li key={r.id} className="card rumour" data-rumour={r.id}>
              <div className="fact-top">
                <p className="fact-text">{r.about}</p>
                <Button small onClick={() => setEditing(r)}>
                  Change
                </Button>
              </div>
              <div className="fact-meta">
                {r.sourceId !== null ? `Started by ${nameOf(r.sourceId)}${r.sourceKnows ? ", who knows it is not so" : ""}` : "Nobody knows who started it"}
              </div>
              <p className="fine">{r.truth ? `What is really so: ${r.truth}` : "The first telling is simply true."}</p>
              <ul className="rumour-versions">
                {r.versions.map((v, i) => (
                  <li key={v.id} className="rumour-version">
                    <blockquote className="fact-quote">{v.text}</blockquote>
                    <div className="fact-badges">
                      <span className="badge">{i === 0 ? "As first told" : v.bend ? BEND_LABEL[v.bend] : "Changed"}</span>
                      <span className={v.standing === "true" ? "badge" : "badge badge-warn"}>{STANDING_LABEL[v.standing]}</span>
                    </div>
                    <div className="fact-meta">
                      {v.holders.length === 0
                        ? "Nobody has it in this form."
                        : `Heard by ${v.holders.map((h) => (h.fromId === null ? nameOf(h.personId) : `${nameOf(h.personId)} (from ${nameOf(h.fromId)})`)).join(", ")}`}
                    </div>
                  </li>
                ))}
              </ul>
              {r.heard.map((h, i) => (
                <p key={i} className="fine">
                  Your character heard it from {nameOf(h.fromId)} in {storyOf(h.storyId)}: “{h.quote}”
                </p>
              ))}
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <RumourForm
          world={world}
          existing={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={(list) => {
            setEditing(null);
            setRumours(list);
          }}
        />
      )}
    </section>
  );
}

function RumourForm({ world, existing, onSaved, onClose }: { world: WorldDetail; existing?: Rumour; onSaved: (list: Rumour[]) => void; onClose: () => void }) {
  const first = existing?.versions[0];
  const [about, setAbout] = useState(existing?.about ?? "");
  const [text, setText] = useState(existing?.text ?? "");
  const [truth, setTruth] = useState(existing?.truth ?? "");
  const [sourceId, setSourceId] = useState<number | null>(existing?.sourceId ?? null);
  const [sourceKnows, setSourceKnows] = useState(existing?.sourceKnows ?? false);
  // Only those who had it from the start are yours to change. Whoever it reached in a story keeps it.
  const [holderIds, setHolderIds] = useState<number[]>(first ? first.holders.filter((h) => !h.passed && h.personId !== existing?.sourceId).map((h) => h.personId) : []);
  const reached = new Set((existing?.versions ?? []).flatMap((v) => v.holders.filter((h) => h.passed).map((h) => h.personId)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cast = world.people.filter((p) => p.role === "cast" && (!isOnlyEnemy(p) || p.id === sourceId || holderIds.includes(p.id)));

  async function save(e: FormEvent): Promise<void> {
    e.preventDefault();
    setBusy(true);
    try {
      const input: RumourInput = { about, text, truth, sourceId, sourceKnows: sourceKnows && sourceId !== null && truth.trim() !== "", holderIds: holderIds.filter((id) => id !== sourceId) };
      const res = existing ? await api.changeRumour(world.id, existing.id, input) : await api.addRumour(world.id, input);
      onSaved(res.rumours);
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  async function remove(): Promise<void> {
    if (!existing) return;
    setBusy(true);
    try {
      onSaved((await api.removeRumour(world.id, existing.id)).rumours);
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      title={existing ? "Change a rumour" : "A new rumour"}
      onClose={onClose}
      wide
      footer={
        <>
          {existing && (
            <TakeAway title="Take this rumour away?" sure="It goes for good, with every form it has taken and who has heard it." disabled={busy} onTake={() => void remove()}>
              Take it away
            </TakeAway>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="rumour-form" disabled={busy || !about.trim() || !text.trim()}>
            Save
          </Button>
        </>
      }
    >
      <form id="rumour-form" className="form" onSubmit={(e) => void save(e)}>
        <Field label="What it is about" hint="In words that take no side, such as: what happened to the hives on the green.">
          <input type="text" value={about} onChange={(e) => setAbout(e.target.value)} maxLength={160} required autoFocus={!existing} />
        </Field>
        <Field label="How it is told" hint="One or two sentences, as someone would say it to a neighbour.">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={300} required />
        </Field>
        <Field label="What is really so" hint="Leave empty if it is simply true. This is never sent to the narrator.">
          <textarea value={truth} onChange={(e) => setTruth(e.target.value)} rows={2} maxLength={400} />
        </Field>
        <Field label="Who started it">
          <select value={sourceId ?? ""} onChange={(e) => setSourceId(e.target.value === "" ? null : Number(e.target.value))}>
            <option value="">Nobody knows</option>
            {cast.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        {sourceId !== null && truth.trim() !== "" && (
          <label className="check">
            <input type="checkbox" checked={sourceKnows} onChange={(e) => setSourceKnows(e.target.checked)} />
            <span>
              They know it is not so
              <span className="field-hint" style={{ display: "block" }}>
                Then they are keeping something back whenever they tell it, and a good read of them can show that.
              </span>
            </span>
          </label>
        )}
        <fieldset className="field">
          <legend className="field-label">Who has heard it already</legend>
          <div className="pick-list">
            {cast
              .filter((p) => p.id !== sourceId)
              .map((p) => (
                <label key={p.id} className="pick" title={reached.has(p.id) ? `It reached ${p.name} in a story. Undo that scene to take it back.` : undefined}>
                  <input
                    type="checkbox"
                    checked={holderIds.includes(p.id) || reached.has(p.id)}
                    disabled={reached.has(p.id)}
                    onChange={(e) => setHolderIds(e.target.checked ? [...holderIds, p.id] : holderIds.filter((id) => id !== p.id))}
                  />
                  <span className="pick-name">{p.name}</span>
                </label>
              ))}
          </div>
          <span className="field-hint">
            They believe it. From them it travels on by itself, one person each time a scene ends.{reached.size > 0 ? " Greyed names heard it in a story." : ""}
          </span>
        </fieldset>
        {existing && existing.versions.length > 1 && <p className="fine">The forms it has taken since stay as they are.</p>}
        {error && <Notice>{error}</Notice>}
      </form>
    </Modal>
  );
}
