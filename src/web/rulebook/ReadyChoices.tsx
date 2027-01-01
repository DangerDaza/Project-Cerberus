// What somebody gets ready in a fight, and what they wait for (docs/rulebook.md R215): the Ready button's choices on the
// fight's screen. The app does the rest: it strikes, or lets go of the spell, the first time that happens.

import { useState } from "react";
import type { GrabRequest } from "../../shared/rulebook-grapple.ts";
import { READY_ONS, readyOn, type ReadyOn, type ReadyView } from "../../shared/rulebook-ready.ts";
import { Button } from "../ui.tsx";

export type ReadyAsk = Pick<GrabRequest, "on" | "of" | "attack" | "how" | "spell" | "slot" | "free">;

export function ReadyChoices({ view, who, foes, held, why, onReady }: { view: ReadyView; who: string; foes: readonly { personId: number; name: string }[]; held: boolean; why: string; onReady: (ask: ReadyAsk) => void }) {
  const [on, setOn] = useState<ReadyOn>("near");
  const [of, setOf] = useState(0);
  const [doing, setDoing] = useState("");
  const [slot, setSlot] = useState<number | null>(null);
  const twice = (name: string): boolean => view.attacks.filter((a) => a.name === name).length > 1;
  const options = [
    ...view.attacks.map((a) => ({ id: `attack/${a.how}/${a.name}`, words: a.how === "ranged" && twice(a.name) ? `${a.name}, thrown` : a.name, attack: a, spell: undefined })),
    ...view.spells.map((s) => ({ id: `spell/${s.name}`, words: s.name, attack: undefined, spell: s })),
  ];
  // What they had chosen may be gone by now: then it is the first of what there is.
  const chosen = options.find((o) => o.id === doing) ?? options[0]!;
  const spell = chosen.spell;
  // 0: a casting that takes no slot, where one is left.
  const slots = spell ? [...(spell.free ? [0] : []), ...spell.slots] : [];
  const at = slot !== null && slots.includes(slot) ? slot : slots[0];
  const foe = foes.some((f) => f.personId === of) ? of : 0;
  const far = !!spell || chosen.attack?.how === "ranged";
  const ask: ReadyAsk = {
    on,
    ...(foe ? { of: foe } : {}),
    ...(spell ? { spell: spell.name, ...(at ? { slot: at } : spell.free ? { free: true } : {}) } : { attack: chosen.attack!.name, how: chosen.attack!.how }),
  };
  return (
    <div className="fight-choices" role="group" aria-label={`What ${who} gets ready`} data-ready-choices>
      <div className="fight-cast">
        <select aria-label="What they do" value={chosen.id} onChange={(e) => setDoing(e.target.value)}>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.words}
            </option>
          ))}
        </select>
        {slots.length > 1 && (
          <select aria-label="Spell slot" value={at} onChange={(e) => setSlot(Number(e.target.value))}>
            {slots.map((l) => (
              <option key={l} value={l}>
                {l === 0 ? "Without a slot" : `Level ${l} slot`}
              </option>
            ))}
          </select>
        )}
        <select aria-label="Who they wait for" value={foe} onChange={(e) => setOf(Number(e.target.value))}>
          <option value={0}>When any enemy</option>
          {foes.map((f) => (
            <option key={f.personId} value={f.personId}>
              When {f.name}
            </option>
          ))}
        </select>
        <select aria-label="What they wait for" value={on} onChange={(e) => setOn(readyOn(e.target.value) ?? "near")}>
          {READY_ONS.map((o) => (
            <option key={o.id} value={o.id}>
              {o.id === "near" && far ? "comes within range" : o.name.toLowerCase()}
            </option>
          ))}
        </select>
        <Button look="primary" disabled={held || why !== ""} title={why} onClick={() => onReady(ask)} data-ready-go>
          Get ready
        </Button>
      </div>
      <p className="fine fight-keeps" data-ready-says>
        {spell
          ? `${spell.name} is cast now${at ? ", with its spell slot" : ""}, and held back. The first time that happens before ${who}'s next turn, it is let go of, for their Reaction. If it never does, the spell is gone.`
          : `The first time that happens before ${who}'s next turn, they strike at once, for their Reaction.`}
        {spell && view.holding !== "" && ` It takes their Concentration, so ${view.holding} ends.`}
      </p>
    </div>
  );
}
