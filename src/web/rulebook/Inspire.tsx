// Heroic Inspiration on the play screen and in a fight: a die of theirs that
// was just thrown, thrown again. It is there only while the line is the newest
// thing in the story (src/shared/rulebook-inspire.ts). `onStand`: the narrator
// waits for the choice, and carries on once it is made.

import { dieWords, type InspireRequest } from "../../shared/rulebook-inspire.ts";
import type { RulebookPlay } from "../../shared/rulebook-play.ts";
import { Button } from "../ui.tsx";

export function InspireStrip({ book, own, disabled, onAgain, onStand }: { book: RulebookPlay; own: number | null; disabled: boolean; onAgain: (input: InspireRequest) => void; onStand?: () => void }) {
  const offers = book.inspire ?? [];
  if (offers.length === 0) return null;
  return (
    <div className="inspire" role="group" aria-label="Heroic Inspiration" data-inspire>
      {offers.map((o) => (
        <div key={o.personId} className="row">
          <span className="fine">{o.personId === own ? "Your Heroic Inspiration" : `${o.name}'s Heroic Inspiration`}:</span>
          {o.dice.map((d) => (
            <Button key={d.at} small disabled={disabled} onClick={() => onAgain({ messageId: o.messageId, at: d.at })}>
              Throw {dieWords(d)} again
            </Button>
          ))}
        </div>
      ))}
      {onStand && (
        <div className="row">
          <Button small disabled={disabled} onClick={onStand} title="The narrator carries on from the roll as it is." data-inspire-stand>
            Let it stand
          </Button>
        </div>
      )}
    </div>
  );
}
