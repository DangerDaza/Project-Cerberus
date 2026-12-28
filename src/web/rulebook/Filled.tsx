// What the Attack and Cast screens share: the story read once as they open,
// what came of it said in a line, and the buttons a choice is made with.

import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from "react";
import type { Which } from "../../shared/rulebook-whichblow.ts";
import { Modal } from "../ui.tsx";

/** What the reading of the story came to. "off" where nothing is read: in a fight, whose turn it is says who. */
export type Reading = "off" | "asking" | "filled" | "own" | { none: string } | { error: string };

/**
 * Reads the story once, as the screen opens, and hands what it calls for to
 * `apply`. Anything chosen by hand before the answer comes is left as it is,
 * and the answer with it: nothing changes under a finger about to press.
 */
export function useFilled<T>(ask: (() => Promise<Which<T>>) | undefined, apply: (fill: T) => void): { reading: Reading; touched: () => void } {
  const [reading, setReading] = useState<Reading>(ask ? "asking" : "off");
  const first = useRef(ask);
  const applied = useRef(apply);
  const byHand = useRef(false);
  useEffect(() => {
    if (!first.current) return;
    let gone = false;
    first.current().then(
      ({ fill, why }) => {
        if (gone || byHand.current) return;
        if (fill) applied.current(fill);
        setReading(fill ? "filled" : { none: why });
      },
      (err: unknown) => {
        if (!gone && !byHand.current) setReading({ error: err instanceof Error ? err.message : "The story could not be read." });
      },
    );
    return () => {
      gone = true;
    };
  }, []);
  return {
    reading,
    touched: () => {
      byHand.current = true;
      setReading((was) => (was === "asking" ? "own" : was));
    },
  };
}

/** The line at the top that says what came of it. `what` is what is being filled in, "attack" or "spell"; `press` is the button that makes it. */
export function ReadLine({ reading, what, press }: { reading: Reading; what: string; press: string }) {
  if (reading === "off") return null;
  return (
    <div className="roll-read" role="status" data-filled-reading={typeof reading === "string" ? reading : "none" in reading ? "none" : "error"}>
      {reading === "asking" && (
        <p>
          Reading the story for the {what} it calls for… <span className="caret" aria-hidden="true" />
        </p>
      )}
      {reading === "filled" && <p>Filled in from the story. Press {press}, or change anything.</p>}
      {reading === "own" && <p>Picked by you.</p>}
      {typeof reading === "object" && "none" in reading && <p>The story calls for no {what} just now{reading.none && `: ${reading.none}`}. Pick one below.</p>}
      {typeof reading === "object" && "error" in reading && <p>{reading.error} Pick the {what} below.</p>}
    </div>
  );
}

/** A choice among a few people or ways, each one press. */
export function Pick<T extends string | number>({ label, options, value, onPick }: { label: string; options: readonly { id: T; name: string }[]; value: T | undefined; onPick: (id: T) => void }) {
  return (
    <div className="pick-one" role="group" aria-label={label}>
      <span className="field-label">{label}</span>
      <div className="roll-who">
        {options.map((o) => (
          <button key={o.id} type="button" className="die" aria-pressed={o.id === value} onClick={() => onPick(o.id)}>
            {o.name}
          </button>
        ))}
      </div>
    </div>
  );
}

/** One thing on a sheet, with its numbers beside it. */
export function Choice({ name, note, about, picked, onPick }: { name: string; note?: string; /** What it does, said under it whether or not it is picked. */ about?: string; picked: boolean; onPick: () => void }) {
  const id = useId();
  const button = (
    <button type="button" className="roll-choice" aria-pressed={picked} aria-describedby={about ? id : undefined} onClick={onPick}>
      <span>{name}</span>
      {note && <b>{note}</b>}
    </button>
  );
  if (!about) return button;
  return (
    <div className="roll-told">
      {button}
      <p className="fine" id={id} data-told-about={name}>
        {about}
      </p>
    </div>
  );
}

/** The screen one of the forms is on, over the story. */
export function OverStory({ title, onClose, notices, children }: { title: string; onClose: () => void; notices: ReactNode; children: ReactNode }) {
  return (
    <Modal title={title} onClose={onClose}>
      {children}
      {notices}
    </Modal>
  );
}

/** Whether a press was on one of the buttons a choice is made with. */
export const pressedChoice = (e: MouseEvent): boolean => (e.target as Element).closest("button[aria-pressed]") !== null;

/** "Advantage, as asked." with the story's own reason in place of the asking, where there is one. */
export const leaning = (line: string, because: string): string => (because === "" ? line : line.replace(/^(Advantage|Disadvantage), as asked\.$/, `$1: ${because}.`));
