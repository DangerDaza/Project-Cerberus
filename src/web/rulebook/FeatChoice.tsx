// What a level that gives an Ability Score Improvement or an Epic Boon asks: raise scores, or take a feat (docs/rulebook.md
// R185). Asked the same way in the pages that make a character and in going up a level. Every feat can be read before it
// is taken, and one they do not qualify for says why. The rules are in src/shared/rulebook-featlist.ts.

import { BOON_LEVEL, IMPROVE, featEntry, raiseWhy, type TakenFeat } from "../../shared/rulebook-featlist.ts";
import type { FeatSlot } from "../../shared/rulebook-maker.ts";
import { ABILITIES, ABILITY_NAME } from "../../shared/rulebook-play.ts";
import type { Ability } from "../../shared/rulebook.ts";
import { Fold } from "../ui.tsx";
import { ClassPicks } from "./ClassPicks.tsx";
import { useWorldFeats } from "./worldFeats.ts";

type Pair = readonly (Ability | null)[];

export function FeatChoice({
  slot,
  pair,
  scores,
  open,
  mark,
  onPair,
  onTaken,
}: {
  slot: FeatSlot;
  /** Where the two points of the improvement go, for a level whose class gives one. */
  pair: Pair;
  /** The scores as they stand with everything chosen so far. */
  scores: Readonly<Record<Ability, number>>;
  /** The list starts open. */
  open: boolean;
  /** The name of the two boxes for the page's tests. */
  mark: (point: 0 | 1) => Record<`data-${string}`, string | number>;
  onPair: (pair: (Ability | null)[]) => void;
  /** Nothing: the improvement itself, or at level 19 nothing chosen yet. */
  onTaken: (taken: TakenFeat | undefined) => void;
}) {
  const { level, taken, options } = slot;
  const boon = level >= BOON_LEVEL;
  const feat = featEntry(taken?.id, useWorldFeats());
  const improves = !feat && (!boon || taken?.id === IMPROVE);
  const points: Pair = boon ? (taken?.points ?? []) : pair;
  const chosen = feat?.id ?? (improves ? IMPROVE : undefined);
  const name = feat?.name ?? (improves ? "Ability Score Improvement" : "nothing chosen yet");
  return (
    <div className="feat-choice" role="group" aria-label={`The feat of level ${level}`} data-feat-level={level}>
      <Fold className="maker-spells" startsOpen={open} data-feat-fold>
        <summary>
          Level {level}: {name}
        </summary>
        <ClassPicks
          picks={[{ id: "feat", feature: boon ? "An Epic Boon, or another feat" : "Raise their scores, or take a feat", says: "It is taken for good.", count: 1, options }]}
          answers={chosen ? { feat: [chosen] } : {}}
          reading={{}}
          onChange={(next) => {
            const id = next.feat?.[0];
            if (!id || (id === IMPROVE && !boon)) onTaken(undefined);
            else onTaken(id === IMPROVE ? { id, points: [null, null] } : { id });
          }}
        />
      </Fold>
      {improves && (
        <div className="maker-improve">
          <span className="fine">Level {level}</span>
          {([0, 1] as const).map((point) => (
            <select
              key={point}
              aria-label={`Level ${level}, point ${point + 1}`}
              value={points[point] ?? ""}
              onChange={(e) => {
                const ability = (e.target.value || null) as Ability | null;
                const next = point === 0 ? [ability, points[1] ?? null] : [points[0] ?? null, ability];
                if (boon) onTaken({ id: IMPROVE, points: next });
                else onPair(next);
              }}
              {...mark(point)}
            >
              <option value="">Not placed</option>
              {ABILITIES.map((a) => (
                <option key={a} value={a}>
                  {ABILITY_NAME[a]}
                </option>
              ))}
            </select>
          ))}
          <span className="field-hint">Pick the same score twice for 2. None goes above 20.</span>
        </div>
      )}
      {feat?.raises && (
        <div className="maker-improve">
          <span className="fine">{feat.name} raises by 1</span>
          <select aria-label={`${feat.name}, the score it raises`} value={taken?.ability ?? ""} onChange={(e) => onTaken({ id: feat.id, ...(e.target.value ? { ability: e.target.value as Ability } : {}) })} data-feat-raise={level}>
            <option value="">Choose</option>
            {feat.raises.among.map((a) => (
              <option key={a} value={a} disabled={taken?.ability !== a && (scores[a] >= feat.raises!.most || raiseWhy(feat, a, slot.cls) !== "")}>
                {ABILITY_NAME[a]} ({scores[a]})
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}
