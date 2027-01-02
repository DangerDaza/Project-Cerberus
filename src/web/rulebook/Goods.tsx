// What people carry, in a world played by the rule book: the screen over the
// story, the question asked when the narrator says something changed
// hands, and the list on a person's own page.

import { useEffect, useState, type FormEvent } from "react";
import { coinWords, goodsWords, noGoods, thingWords, type Goods, type GoodsOffer, type GoodsRequest, type GoodsView } from "../../shared/rulebook-goods.ts";
import { fillGoods } from "../../shared/rulebook-openings.ts";
import { backWords, gatherAsks } from "../../shared/rulebook-wield.ts";
import type { Person } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { Button, Field, Loading, Modal, Notice } from "../ui.tsx";
import { Pick } from "./Filled.tsx";

/** The Belongings screen over the story. What the line gives or takes is written in the box, and it is gone once that is done. */
export function GoodsForm({
  goods,
  line,
  onChange,
  onGather,
  onClose,
}: {
  goods: GoodsView[];
  /** The line the player has begun. */
  line: string;
  onChange: (input: GoodsRequest) => Promise<boolean>;
  /** After a fight, half of what someone shot in it comes back. */
  onGather?: (personId: number) => Promise<boolean>;
  onClose: () => void;
}) {
  const [filled] = useState(() => fillGoods(goods, line));
  const [personId, setPersonId] = useState(filled.personId);
  const [what, setWhat] = useState(filled.what);
  const [working, setWorking] = useState(false);
  const who = goods.find((g) => g.personId === personId) ?? goods[0];

  if (!who) return null;
  const givesFirst = filled.way === "gives";
  const send = (input: Omit<GoodsRequest, "personId">, typed: boolean): void => {
    if (working) return;
    setWorking(true);
    void onChange({ personId: who.personId, ...input }).then((ok) => {
      // One taken off the list can be the first of several, so only what was written closes the screen.
      if (ok && typed) onClose();
      else setWorking(false);
    });
  };

  return (
    <form
      className="form goods-form"
      aria-label="Belongings"
      onSubmit={(e) => {
        e.preventDefault();
        if (what.trim()) send(givesFirst ? { loses: what } : { gains: what }, true);
      }}
    >
      {goods.length > 1 && (
        <Pick label="Whose" options={goods.map((g) => ({ id: g.personId, name: g.name }))} value={who.personId} onPick={setPersonId} />
      )}
      <p className="goods-coins" data-goods-coins>
        {who.name} has {who.copper === 0 ? "no coins" : coinWords(who.copper)}.
      </p>
      {who.things.length === 0 ? (
        <p className="muted">Nothing else is written down for them yet.</p>
      ) : (
        <ul className="goods-list" aria-label={`What ${who.name} carries`}>
          {who.things.map((t) => (
            <li key={t.name} data-thing={t.name}>
              <span>{thingWords(t)}</span>
              <Button look="quiet" small disabled={working} aria-label={`${who.name} no longer has one ${t.name}`} onClick={() => send({ loses: `1 ${t.name}` }, false)}>
                {t.count > 1 ? "One less" : "Gone"}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {who.gather && onGather && (
        <div className="goods-gather" role="group" aria-label="What is left lying after the fight" data-goods-gather>
          <p className="fine">
            {gatherAsks(who.name, who.gather)}
          </p>
          <div className="row">
            <Button
              small
              disabled={working}
              onClick={() => {
                if (working) return;
                setWorking(true);
                void onGather(who.personId).then(() => setWorking(false));
              }}
              data-goods-gather-go
            >
              Gather {backWords(who.gather)}
            </Button>
          </div>
        </div>
      )}
      <Field label="What changes hands" hint="A comma between things. Money as 12 GP, 5 SP or 3 CP. Some spells ask what a thing is worth: a diamond worth 300 GP.">
        <input type="text" value={what} onChange={(e) => setWhat(e.target.value)} maxLength={1000} placeholder="a silver key, 3 torches, 12 GP" />
      </Field>
      {filled.why && what === filled.what && (
        <p className="roll-read" data-goods-why>
          {filled.why}
        </p>
      )}
      <p className="fine">Each change is a line in the story, so the narrator knows. Undo takes it back.</p>
      <div className="roll-now">
        <div className="row">
          <Button look={givesFirst ? undefined : "primary"} disabled={working || !what.trim()} onClick={() => send({ gains: what }, true)}>
            They get it
          </Button>
          <Button look={givesFirst ? "primary" : undefined} disabled={working || !what.trim()} onClick={() => send({ loses: what }, true)}>
            They give or use it
          </Button>
        </div>
      </div>
    </form>
  );
}

/** The narrator wrote that something changed hands. Nothing moves until this is answered. */
export function GoodsAsk({ offer, more, onAnswer }: { offer: GoodsOffer; more: number; onAnswer: (yes: boolean) => Promise<boolean> }) {
  const [sent, setSent] = useState(false);
  const answer = (yes: boolean): void => {
    setSent(true);
    void onAnswer(yes).then((ok) => {
      if (!ok) setSent(false);
    });
  };
  const gets = offer.way === "gets";
  return (
    <section className="quest-ask goods-ask" aria-label="Something changed hands" data-goods-ask={offer.id}>
      <div className="quest-ask-head">
        <strong>{gets ? `Does ${offer.who} have this now?` : `Has ${offer.who} given this up?`}</strong>
        <span className="badge">Belongings{more > 0 && `, 1 of ${more + 1}`}</span>
      </div>
      <p className="quest-ask-text">{goodsWords(offer.goods)}</p>
      <div className="row">
        <Button look="primary" disabled={sent} onClick={() => answer(true)}>
          {gets ? "Yes, write it down" : "Yes, take it off"}
        </Button>
        <Button disabled={sent} onClick={() => answer(false)}>
          No
        </Button>
      </div>
    </section>
  );
}

const asText = (g: Goods): string => [...g.things.map((t) => (t.count === 1 ? t.name : `${t.count} ${t.name}`)), ...(g.copper > 0 ? [coinWords(g.copper)] : [])].join("\n");

/** A person's own list, written by hand on the world's People page. */
export function PersonGoods({ worldId, person, onClose }: { worldId: string; person: Person; onClose: () => void }) {
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let gone = false;
    api
      .goods(worldId, person.id)
      .then((g) => !gone && setText(noGoods(g) ? "" : asText(g)))
      .catch((err: unknown) => !gone && setError(messageOf(err)));
    return () => {
      gone = true;
    };
  }, [worldId, person.id]);

  async function save(e: FormEvent): Promise<void> {
    e.preventDefault();
    if (text === null) return;
    setBusy(true);
    setError(null);
    try {
      await api.setGoods(worldId, person.id, text);
      onClose();
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      title={`${person.name}'s belongings`}
      onClose={onClose}
      footer={
        <>
          <Button look="primary" type="submit" form="goods-form" disabled={busy || text === null}>
            Save
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <form id="goods-form" className="form" onSubmit={(e) => void save(e)}>
        {error && <Notice>{error}</Notice>}
        {text === null ? (
          !error && <Loading what="what they carry" />
        ) : (
          <Field label="What they carry" hint="One thing to a line. Money as 12 GP, 5 SP or 3 CP. Some spells ask what a thing is worth: Diamond worth 300 GP.">
            <textarea rows={12} value={text} onChange={(e) => setText(e.target.value)} maxLength={10_000} autoFocus placeholder={"Longsword\n3 Torches\n12 GP"} />
          </Field>
        )}
        <p className="fine">The narrator is told this whenever they are in a scene. In a story, Belongings beside the line you write on changes it.</p>
      </form>
    </Modal>
  );
}
