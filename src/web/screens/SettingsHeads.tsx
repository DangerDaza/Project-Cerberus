// Settings, Evil and Chaos: whether each acts in this world, how often, and
// what they have been doing in the story played last.

import { useState } from "react";
import { PACE_NAMES, PACE_NUMBERS, paceOf, PACES } from "../../shared/pace.ts";
import { HEAD_LABEL, type HeadName, type HeadsTuning } from "../../shared/rules.ts";
import { api } from "../api.ts";
import { href, useApp } from "../App.tsx";
import { storyBefore } from "../guide/from.ts";
import { Tune } from "../play/HeadsPanel.tsx";
import { HeadsInStory } from "./Heads.tsx";
import { Footnote, Row, SwitchRow, useJobs, useSectionOpen, useTurn } from "./SettingsRows.tsx";

const ABOUT: Record<HeadName, { line: string; more: string }> = {
  evil: {
    line: "Brings trouble when things have gone well for too long.",
    more: "Acts when things have gone too well for your character for too long, or when its dice say so. It turns a Knife: something already true about a person that can be used against them.",
  },
  chaos: {
    line: "Brings luck, good and bad, when a story goes quiet.",
    more: "Acts when the story has been calm for a while. It brings in luck, good as often as bad, from a chance card or from two unrelated things in memory.",
  },
};

export function HeadsRows() {
  const { app } = useApp();
  const open = useSectionOpen("heads");
  const head = useJobs();
  const turn = useTurn();
  // Opened from a story, what the heads did in it is what was come for: it stands open.
  const [lately, setLately] = useState(() => storyBefore() !== null);
  const tune = (change: Partial<HeadsTuning>): void => turn(api.setTuning(change));
  const { on } = app.heads;

  return (
    <div className="set-part" id="settings-heads">
      {(["evil", "chaos"] as const).map((which) => (
        <SwitchRow
          key={which}
          name={HEAD_LABEL[which]}
          line={ABOUT[which].line}
          more={
            <>
              <p>{ABOUT[which].more}</p>
              <p>
                Neither head writes any of the story: each is handed things that are already true and says how one of them could arrive now. Only with nothing to work from does a head make something up.
                They think in the background after the notes are taken, so they rest while Remember the story is off, under <a href={href.settings("notes")}>Memory</a>.
              </p>
            </>
          }
          checked={head[which].now.enabled}
          onSet={(enabled) => head[which].save({ enabled })}
          data-head-job={which}
        />
      ))}
      <SwitchRow name="Both awake" line="One switch for the two above. Off, both sleep and the narrator works alone." checked={on} onSet={(awake) => tune({ on: awake })} data-heads-awake>
        {!on && (
          <div className="asleep">
            <div className="asleep-heads">
              <span className="asleep-head">Evil</span>
              <span className="asleep-head">Chaos</span>
            </div>
            <p>Both are asleep. The narrator works alone, so what you read is the plain AI.</p>
          </div>
        )}
      </SwitchRow>
      <SwitchRow
        name="Evil may offer a bargain"
        line="Two ways to win back a loss, each at a price somebody else pays."
        more={
          <p>
            When your character loses something that matters, smoke fills the screen and Evil holds out two ways to have it back. Each has a price, and somebody you know pays it. It is rare, you can always
            walk away, and it costs one more request to Evil's AI after a tense reply.
          </p>
        }
        checked={app.bargains}
        onSet={(bargains) => turn(api.setBargains(bargains))}
      />
      <Row name="How often they act" line="How much trouble and how much luck a story gets is a matter of taste.">
        <div className="pace-two">
          {(["evil", "chaos"] as const).map((which) => (
            <PacePick key={which} head={which} tuning={app.heads} disabled={!on} onPick={tune} />
          ))}
        </div>
        {on && <Tune key={JSON.stringify(app.heads)} tuning={app.heads} onChange={tune} />}
      </Row>
      <details className="set-fold" data-heads-lately open={lately} onToggle={(e) => setLately(e.currentTarget.open)}>
        <summary>What they are doing lately</summary>
        <HeadsInStory open={open && lately} />
        {!on && <p className="muted">Both are asleep, so there is nothing to show.</p>}
      </details>
      <Footnote>
        Which AI thinks for each of them is chosen under <a href={href.settings("jobs")}>AI</a>.
      </Footnote>
    </div>
  );
}

/** One head's pace: Rarely, Sometimes or Often. Numbers that are none of the three are somebody's own, and say so. */
function PacePick({ head, tuning, disabled, onPick }: { head: HeadName; tuning: HeadsTuning; disabled: boolean; onPick: (change: Partial<HeadsTuning>) => void }) {
  const now = paceOf(head, tuning);
  const label = `How often ${HEAD_LABEL[head]} acts`;
  return (
    <fieldset className="pace" role="radiogroup" aria-label={label} disabled={disabled} data-pace={head}>
      <legend className="field-label">{label}</legend>
      <div className="pace-options">
        {PACES.map((pace) => (
          <label key={pace} className="pick">
            <input type="radio" name={`pace-${head}`} value={pace} checked={now === pace} onChange={() => onPick(PACE_NUMBERS[head][pace])} />
            <span>{PACE_NAMES[pace]}</span>
          </label>
        ))}
      </div>
      {now === null && <p className="fine">Set by your own numbers, under Fine-tune. Picking one of the three replaces them.</p>}
    </fieldset>
  );
}
