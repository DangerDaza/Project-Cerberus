// What people carry, in a world played by the rule book: the panel on the
// play screen, the question asked when the narrator says something changed
// hands, and the list on a person's own page.

import { useEffect, useRef, useState, type FormEvent } from "react";
import { coinWords, goodsWords, noGoods, thingWords, type Goods, type GoodsOffer, type GoodsRequest, type GoodsView } from "../../shared/rulebook-goods.ts";
import { backWords, shotWords } from "../../shared/rulebook-wield.ts";
import type { Person } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { Button, Field, Loading, Modal, Notice } from "../ui.tsx";

/** The Belongings panel under the line you write on. */
export function GoodsForm({
  goods,
  onChange,
  onGather,
  onClose,
}: {
  goods: GoodsView[];
  onChange: (input: GoodsRequest) => Promise<boolean>;
  /** After a fight, half of what someone shot in it comes back. */
  onGather?: (personId: number) => Promise<boolean>;
  onClose: () => void;
}) {
  const [personId, setPersonId] = useState(goods[0]?.personId ?? 0);
  const [what, setWhat] = useState("");
  const [working, setWorking] = useState(false);
  const ref = useRef<HTMLFormElement>(null);
  const who = goods.find((g) => g.personId === personId) ?? goods[0];

  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest" });
    const onKey = (e: globalThis.KeyboardEvent): void => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!who) return null;
  const send = (input: Omit<GoodsRequest, "personId">, typed: boolean): void => {
    if (working) return;
    setWorking(true);
    void onChange({ personId: who.personId, ...input }).then((ok) => {
      setWorking(false);
      if (ok && typed) setWhat("");
    });
  };

  return (
    <form
      ref={ref}
      className="popover form goods-form"
      aria-label="Belongings"
      onSubmit={(e) => {
        e.preventDefault();
        if (what.trim()) send({ gains: what }, true);
      }}
    >
      {goods.length > 1 && (
        <Field label="Whose">
          <select value={who.personId} onChange={(e) => setPersonId(Number(e.target.value))}>
            {goods.map((g) => (
              <option key={g.personId} value={g.personId}>
                {g.name}
              </option>
            ))}
          </select>
        </Field>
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
        <div className="goods-gather" role="group" aria-label="Ammunition shot in the fight" data-goods-gather>
          <p className="fine">
            In the fight that just ended {who.name} shot {shotWords(who.gather)}. A minute spent looking finds half again, rounded down, and the rest is lost.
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
      <Field label="What changes hands" hint="A comma between things. Money as 12 GP, 5 SP or 3 CP.">
        <input type="text" value={what} onChange={(e) => setWhat(e.target.value)} maxLength={1000} placeholder="a silver key, 3 torches, 12 GP" />
      </Field>
      <div className="row">
        <Button look="primary" type="submit" disabled={working || !what.trim()}>
          They get it
        </Button>
        <Button disabled={working || !what.trim()} onClick={() => send({ loses: what }, true)}>
          They give or use it
        </Button>
        <Button onClick={onClose}>Close</Button>
      </div>
      <p className="fine">Each change is a line in the story, so the narrator knows. Undo takes it back.</p>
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
          <Field label="What they carry" hint="One thing to a line. Money as 12 GP, 5 SP or 3 CP.">
            <textarea rows={12} value={text} onChange={(e) => setText(e.target.value)} maxLength={10_000} autoFocus placeholder={"Longsword\n3 Torches\n12 GP"} />
          </Field>
        )}
        <p className="fine">The narrator is told this whenever they are in a scene. In a story, Belongings under the line you write on changes it.</p>
      </form>
    </Modal>
  );
}
