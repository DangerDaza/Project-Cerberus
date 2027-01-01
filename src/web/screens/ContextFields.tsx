// How much goes out with each reply: three sliders.

import { useEffect, useState } from "react";
import { CONTEXT_RANGES, type ContextLimits } from "../../shared/context.ts";
import { count } from "../lib.ts";
import { Field } from "../ui.tsx";

interface Slider {
  key: keyof ContextLimits;
  label: (n: number) => string;
  hint: string;
}

// 0 means no limit, and stands one step past the end of its slider.
const SLIDERS: Slider[] = [
  {
    key: "focusMost",
    label: (n) => `Whole cards for at most ${n} ${n === 1 ? "person" : "people"}`,
    hint: "With more people in the story than this, the whole card goes to whoever you mention, whoever a head is about to use and whoever acted last. Everyone else is one line: who they are, what they want, and what they never do.",
  },
  {
    key: "keepMessages",
    label: (n) => (n === 0 ? "Every message of those scenes word for word" : `The newest ${n} messages word for word`),
    hint: "Older ones are told in short: a finished scene by its account, and the earlier part of a long scene by the notes taken from it. They leave ten at a time, so up to nine more are sent.",
  },
  {
    key: "mostTokens",
    label: (n) => (n === 0 ? "A request may be any size" : `A request may hold about ${count(n)} tokens`),
    hint: "When there is no room, the oldest messages go first. Lower it for an AI that can't read much at once.",
  },
];

function ContextSlider({ slider, value, onPick }: { slider: Slider; value: number; onPick: (n: number) => void }) {
  const { min, max, step } = CONTEXT_RANGES[slider.key];
  const end = slider.key === "focusMost" ? max : max + step;
  const [now, setNow] = useState(value);
  useEffect(() => setNow(value), [value]);
  // A slider says every step of the way, so it is saved once the hand has rested.
  useEffect(() => {
    if (now === value) return;
    const t = setTimeout(() => onPick(now), 350);
    return () => clearTimeout(t);
  });
  return (
    <Field label={slider.label(now)} hint={slider.hint}>
      <input type="range" min={min} max={end} step={step} value={now === 0 ? end : now} aria-valuetext={slider.label(now)} onChange={(e) => setNow(Number(e.target.value) > max ? 0 : Number(e.target.value))} />
    </Field>
  );
}

export function ContextFields({ limits, onPick }: { limits: ContextLimits; onPick: (change: Partial<ContextLimits>) => void }) {
  return SLIDERS.map((s) => <ContextSlider key={s.key} slider={s} value={limits[s.key]} onPick={(n) => onPick({ [s.key]: n })} />);
}
