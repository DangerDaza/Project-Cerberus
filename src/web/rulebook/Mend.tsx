// A roll that just failed, and what can still mend it: a Bardic Inspiration
// die somebody holds, a Fighter's Tactical Mind or Indomitable, a Bard's
// Peerless Skill, a Monk's Disciplined Survivor (src/shared/rulebook-mend.ts).
// It is there only while the line is the newest thing in the story.

import type { MendOffer, MendRequest } from "../../shared/rulebook-mend.ts";
import type { RulebookPlay } from "../../shared/rulebook-play.ts";
import { Button } from "../ui.tsx";

/** The offers, one row for each roll that failed: what failed, then every way to mend it. */
export const mendRows = (offers: readonly MendOffer[]): { words: string; ways: MendOffer[] }[] => {
  const rows: { words: string; ways: MendOffer[] }[] = [];
  for (const o of offers) {
    const row = rows.find((r) => r.words === o.words && r.ways[0]!.personId === o.personId);
    if (row) row.ways.push(o);
    else rows.push({ words: o.words, ways: [o] });
  }
  return rows;
};

export const mendRequest = (o: MendOffer): MendRequest => ({ messageId: o.messageId, personId: o.personId, how: o.how, ...(o.by === undefined ? {} : { by: o.by }) });

/**
 * On the story page. `onStand` is there when the narrator waits for the
 * choice before it carries on from the roll.
 */
export function MendStrip({ book, disabled, onMend, onStand }: { book: RulebookPlay; disabled: boolean; onMend: (input: MendRequest) => void; onStand?: () => void }) {
  const offers = book.mend ?? [];
  if (offers.length === 0) return null;
  return (
    <div className="inspire" role="group" aria-label="A roll that failed" data-mend>
      {mendRows(offers).map((r) => (
        <div key={`${r.ways[0]!.personId}/${r.words}`} className="row">
          <span className="fine">{r.words}</span>
          {r.ways.map((o) => (
            <Button key={`${o.how}/${o.by ?? ""}`} small disabled={disabled} onClick={() => onMend(mendRequest(o))} data-mend-how={o.how}>
              {o.label}
            </Button>
          ))}
        </div>
      ))}
      {onStand && (
        <div className="row">
          <Button small disabled={disabled} onClick={onStand} title="The narrator carries on from the roll as it is." data-mend-stand>
            Let it stand
          </Button>
        </div>
      )}
    </div>
  );
}
