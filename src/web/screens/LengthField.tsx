// How long a reply should be: two sliders, and the line the narrator is told.

import { useEffect, useState } from "react";
import { lengthLine, runawayAt, WORDS_HIGHEST, WORDS_LOWEST, WORDS_STEP, type WordRange } from "../../shared/replylength.ts";
import { Field } from "../ui.tsx";

export function LengthField({ range, onPick }: { range: WordRange; onPick: (range: WordRange) => void }) {
  const [now, setNow] = useState<WordRange>({ minWords: range.minWords, maxWords: range.maxWords });
  const { minWords, maxWords } = now;
  useEffect(() => setNow({ minWords: range.minWords, maxWords: range.maxWords }), [range.minWords, range.maxWords]);

  // A slider says every step of the way, so it is saved once the hand has rested.
  useEffect(() => {
    if (minWords === range.minWords && maxWords === range.maxWords) return;
    const t = setTimeout(() => onPick({ minWords, maxWords }), 350);
    return () => clearTimeout(t);
  });

  const slider = (value: number, onMove: (n: number) => void) => (
    <input type="range" min={WORDS_LOWEST} max={WORDS_HIGHEST} step={WORDS_STEP} value={value} aria-valuetext={`${value} words`} onChange={(e) => onMove(Number(e.target.value))} />
  );

  return (
    <div>
      <div className="form-two">
        <Field label={`Length of a reply: at least ${minWords} words`}>{slider(minWords, (n) => setNow({ minWords: n, maxWords: Math.max(n, maxWords) }))}</Field>
        <Field label={`and at most ${maxWords} words`}>{slider(maxWords, (n) => setNow({ minWords: Math.min(n, minWords), maxWords: n }))}</Field>
      </div>
      <p className="fine" data-length-line>
        The narrator is told: “{lengthLine(now)}” A reply that runs over is never cut. Only one that passes {runawayAt(now)} words is stopped.
      </p>
    </div>
  );
}
