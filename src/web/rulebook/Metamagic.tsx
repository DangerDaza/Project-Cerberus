// A Sorcerer's Metamagic on the Cast form: a tick for each option they have, and what an option asks besides. What the
// ticks come to is read by the same rules the casting is held to (src/shared/rulebook-metamagic.ts).

import type { MetaAsk, MetaAsked, MetaView } from "../../shared/rulebook-metamagic.ts";
import { Field } from "../ui.tsx";

const points = (n: number): string => `${n} Sorcery Point${n === 1 ? "" : "s"}`;

export function MetaTicks({
  view,
  asked,
  ask,
  onAsk,
  aimed,
  seeking,
}: {
  view: MetaView;
  asked: MetaAsked;
  ask: MetaAsk;
  onAsk: (next: MetaAsk) => void;
  /** Whom the spell is cast at, without the caster. */
  aimed: { personId: number; name: string }[];
  /** They have Seeking Spell: it is offered when a spell attack misses. */
  seeking: boolean;
}) {
  const has = (id: string): boolean => asked.ids.includes(id);
  const harder = asked.request.heightened ?? 0;
  return (
    <div className="cast-targets" role="group" aria-label="Metamagic" data-metamagic>
      <span className="field-label">
        Metamagic
        <span className="field-hint" data-metamagic-left>
          {" "}
          {points(view.points)} left. {view.most === 2 ? "Two options" : "One option"} to a spell, with Empowered Spell besides.{view.free ? " One costs nothing this turn." : ""}
        </span>
      </span>
      <div className="row hp-ticks">
        {asked.options.map((o) => (
          <label className="check" key={o.id} title={o.does}>
            <input
              type="checkbox"
              checked={has(o.id)}
              disabled={o.why !== ""}
              onChange={(e) => onAsk({ ...ask, ids: e.target.checked ? [...ask.ids.filter((i) => i !== o.id), o.id] : ask.ids.filter((i) => i !== o.id) })}
              data-metamagic-option={o.id}
            />
            <span>
              {o.name}{" "}
              <span className="field-hint">{o.why || (asked.free === o.id ? "For nothing this turn." : `${points(o.cost)}.`)}</span>
            </span>
          </label>
        ))}
      </div>
      {has("careful-spell") && aimed.length > 0 && (
        <div className="row hp-ticks" role="group" aria-label="Kept safe by Careful Spell" data-metamagic-safe>
          <span className="field-hint">Kept safe, {view.careful === 1 ? "one creature" : `up to ${view.careful}`}:</span>
          {aimed.map((p) => (
            <label className="check" key={p.personId}>
              <input type="checkbox" checked={ask.safe.includes(p.personId)} onChange={(e) => onAsk({ ...ask, safe: e.target.checked ? [...ask.safe, p.personId] : ask.safe.filter((i) => i !== p.personId) })} />
              <span>{p.name}</span>
            </label>
          ))}
        </div>
      )}
      <div className="form-two">
        {has("heightened-spell") && aimed.length > 1 && (
          <Field label="Disadvantage on the saving throw for">
            <select value={harder} onChange={(e) => onAsk({ ...ask, harder: Number(e.target.value) })} data-metamagic-harder>
              <option value={0}>Choose one</option>
              {aimed.map((p) => (
                <option key={p.personId} value={p.personId}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        {has("transmuted-spell") && (
          <Field label="Its damage becomes">
            <select value={asked.request.transmuted ?? ""} onChange={(e) => onAsk({ ...ask, kind: e.target.value })} data-metamagic-type>
              <option value="">Choose one</option>
              {asked.kinds.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>
      {asked.ids.length > 0 && (
        <p className="fine" data-metamagic-cost data-over={asked.problem ? "" : undefined}>
          {asked.problem || (asked.total === 0 ? "It costs no Sorcery Points." : `It costs ${points(asked.total)}.`)}
          {!asked.problem && has("empowered-spell") && " Empowered Spell's point is spent only when a damage die comes out low."}
        </p>
      )}
      {seeking && <p className="fine">Seeking Spell is offered when a spell's attack roll misses.</p>}
    </div>
  );
}
