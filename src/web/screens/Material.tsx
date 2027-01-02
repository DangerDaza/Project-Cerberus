// What the two heads work from: Knives written on people, and chance cards
// written for the world. Neither head invents anything, so a world with
// nothing here gives them nothing to do.

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { MAX_BLADES, MAX_CHANCE_CARDS, MAX_MATERIAL_TEXT, type Blade, type ChanceCard, type Luck, type MaterialView } from "../../shared/rules.ts";
import { isOnlyEnemy } from "../../shared/enemies.ts";
import type { WorldDetail } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { href } from "../App.tsx";
import { TakeAway } from "../deleting.tsx";
import { Button, Field, Loading, Modal, Notice } from "../ui.tsx";

type Editing = { what: "knife"; knife?: Blade } | { what: "card"; card?: ChanceCard } | null;

const LUCK_LABEL: Record<Luck, string> = { good: "Good luck", bad: "Bad luck" };

/** `only` "cards" is the Random events page: the chance cards alone. Knives are written on each character's own page. */
export function Material({ world, only }: { world: WorldDetail; only?: "cards" }) {
  const [material, setMaterial] = useState<MaterialView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing>(null);

  const load = useCallback(async () => {
    try {
      setMaterial(await api.material(world.id));
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    }
  }, [world.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const nameOf = (id: number): string => world.people.find((p) => p.id === id)?.name ?? "Someone";

  if (error) return <Notice>{error}</Notice>;
  if (!material) return <Loading what="what the heads work from" />;

  const saved = (next: MaterialView): void => {
    setEditing(null);
    setMaterial(next);
  };

  return (
    <>
      {only !== "cards" && <section className="section" data-material="knives">
        <div className="section-head">
          <h3>Knives</h3>
          <Button onClick={() => setEditing({ what: "knife" })} disabled={material.knives.length >= MAX_BLADES || world.people.length === 0}>
            Add a Knife
          </Button>
        </div>
        <p className="muted">
          A Knife is one true thing about a person that could be turned against them, or against whoever stands near: a debt, an enemy, a weakness, a wrong they did. Evil works only from these and from
          what a story itself leaves broken. When it has saved enough points it is handed up to five by the dice, and it may only say how one of them could arrive now. It cannot make one up.
        </p>
        {material.knives.length === 0 ? (
          <div className="empty">
            <p>No Knives yet, so Evil has nothing to work from.</p>
          </div>
        ) : (
          <ul className="memory-list">
            {material.knives.map((k) => (
              <li key={k.id} className="card" data-knife={k.id}>
                <div className="fact-top">
                  <p className="fact-text">{k.text}</p>
                  <Button small onClick={() => setEditing({ what: "knife", knife: k })}>
                    Change
                  </Button>
                </div>
                <div className="fact-meta">On {nameOf(k.personId)}</div>
              </li>
            ))}
          </ul>
        )}
      </section>}

      <section className="section" data-material="cards">
        <div className="section-head">
          <h3>Chance cards</h3>
          <Button onClick={() => setEditing({ what: "card" })} disabled={material.cards.length >= MAX_CHANCE_CARDS}>
            Add a card
          </Button>
        </div>
        <p className="muted">
          A chance card is one thing that can simply happen in this world, by nobody's design: the river comes over the road, a fair sets up on the common. Chaos works from these, and from pairs of
          notes in a story's memory that have nothing to do with each other. Good luck is as likely as bad, so write some of each.
        </p>
        {only === "cards" && (
          <p className="fine">
            What Evil works from, the Knives, is written on each character's own page, under Secrets and Knives: <a href={href.world(world.id, "people")}>Characters</a>.
          </p>
        )}
        {material.cards.length === 0 ? (
          <div className="empty">
            <p>No chance cards yet. Chaos can still work from a story's memory once it has some.</p>
          </div>
        ) : (
          <ul className="memory-list">
            {material.cards.map((c) => (
              <li key={c.id} className="card" data-card={c.id}>
                <div className="fact-top">
                  <p className="fact-text">{c.text}</p>
                  <Button small onClick={() => setEditing({ what: "card", card: c })}>
                    Change
                  </Button>
                </div>
                <div className="fact-badges">
                  <span className="badge">{LUCK_LABEL[c.luck]}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {editing?.what === "knife" && <KnifeForm world={world} existing={editing.knife} onClose={() => setEditing(null)} onSaved={saved} />}
      {editing?.what === "card" && <CardForm world={world} existing={editing.card} onClose={() => setEditing(null)} onSaved={saved} />}
    </>
  );
}

interface FormProps<T> {
  world: WorldDetail;
  existing?: T | undefined;
  onSaved: (next: MaterialView) => void;
  onClose: () => void;
}

/** `on` is whose it is, when it is written on their own page. */
export function KnifeForm({ world, existing, on, onSaved, onClose }: FormProps<Blade> & { on?: number }) {
  const cast = world.people.filter((p) => !isOnlyEnemy(p) || p.id === existing?.personId || p.id === on);
  const [personId, setPersonId] = useState<number>(existing?.personId ?? on ?? cast.find((p) => p.role === "cast")?.id ?? cast[0]?.id ?? 0);
  const [text, setText] = useState(existing?.text ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(request: () => Promise<MaterialView>): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      onSaved(await request());
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  function save(e: FormEvent): void {
    e.preventDefault();
    void run(() => (existing ? api.changeKnife(world.id, existing.id, text) : api.addKnife(world.id, personId, text)));
  }

  return (
    <Modal
      title={existing ? "Change a Knife" : "A new Knife"}
      onClose={onClose}
      footer={
        <>
          {existing && (
            <TakeAway title="Take this Knife away?" sure="It goes for good, and Evil can no longer use it." disabled={busy} onTake={() => void run(() => api.removeKnife(world.id, existing.id))}>
              Take it away
            </TakeAway>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="knife-form" disabled={busy || !text.trim()}>
            Save
          </Button>
        </>
      }
    >
      <form id="knife-form" className="form" onSubmit={save}>
        <Field label="Who it is on" hint={existing ? "A Knife stays on the person it was written for." : undefined}>
          <select value={personId} onChange={(e) => setPersonId(Number(e.target.value))} disabled={existing !== undefined || on !== undefined}>
            {cast.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="What is true"
          hint="One sentence, with the names in it. Say what is so, not what should happen: who is owed, who was wronged, what they cannot afford to have known. Evil decides when and how it arrives."
        >
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={MAX_MATERIAL_TEXT} required autoFocus />
        </Field>
        <p className="fine">You can read every Knife here, so do not write one you want to be surprised by. The narrator is told about a Knife only in the reply where it is used.</p>
        {error && <Notice>{error}</Notice>}
      </form>
    </Modal>
  );
}

function CardForm({ world, existing, onSaved, onClose }: FormProps<ChanceCard>) {
  const [luck, setLuck] = useState<Luck>(existing?.luck ?? "bad");
  const [text, setText] = useState(existing?.text ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(request: () => Promise<MaterialView>): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      onSaved(await request());
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  function save(e: FormEvent): void {
    e.preventDefault();
    void run(() => (existing ? api.changeCard(world.id, existing.id, luck, text) : api.addCard(world.id, luck, text)));
  }

  return (
    <Modal
      title={existing ? "Change a chance card" : "A new chance card"}
      onClose={onClose}
      footer={
        <>
          {existing && (
            <TakeAway title="Take this chance card away?" sure="It goes for good, and Chaos can no longer draw it." disabled={busy} onTake={() => void run(() => api.removeCard(world.id, existing.id))}>
              Take it away
            </TakeAway>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="card-form" disabled={busy || !text.trim()}>
            Save
          </Button>
        </>
      }
    >
      <form id="card-form" className="form" onSubmit={save}>
        <Field label="Which way it falls">
          <select value={luck} onChange={(e) => setLuck(e.target.value as Luck)}>
            <option value="bad">{LUCK_LABEL.bad}</option>
            <option value="good">{LUCK_LABEL.good}</option>
          </select>
        </Field>
        <Field label="What can happen" hint="One sentence. Something that happens to a place or to anyone, and that nobody does on purpose. Chaos decides when it arrives and whom it reaches.">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={MAX_MATERIAL_TEXT} required autoFocus />
        </Field>
        {error && <Notice>{error}</Notice>}
      </form>
    </Modal>
  );
}
