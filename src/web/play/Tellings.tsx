// The tellings a story can be swapped over to: the turns you left when you
// took them back with Undo and played on differently. Shown under the line,
// only when its word is pressed, and only where keeping them is switched on.

import { useEffect, useRef, useState } from "react";
import type { OtherTelling } from "../../shared/types.ts";
import { ago } from "../lib.ts";
import { Button } from "../ui.tsx";
import { tellingWords } from "./tellings.ts";

export function TellingsList({ tellings, onGo, onClose }: { tellings: OtherTelling[]; onGo: (id: number) => Promise<boolean>; onClose: () => void }) {
  const [going, setGoing] = useState<number | null>(null);
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest" });
    const onKey = (e: globalThis.KeyboardEvent): void => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  /** One swap at a time. If it did not go through, the list stays for another try. */
  const go = (id: number): void => {
    if (going !== null) return;
    setGoing(id);
    void onGo(id).then((ok) => {
      setGoing(null);
      if (ok) onClose();
    });
  };

  return (
    <section ref={ref} className="popover tellings" aria-label="Other tellings" data-tellings>
      <p className="tellings-say">
        {tellings.length === 1 ? "There is another telling of this scene: the turns" : "There are other tellings of this scene: the turns"} you took back with Undo before you played on differently. Going to
        one keeps the telling you are in, so you can come back the same way. They are kept until the scene ends.
      </p>
      <ul className="tellings-list">
        {tellings.map((t) => (
          <li key={t.id} data-telling={t.id}>
            <span>{tellingWords(t, ago(t.leftAt))}</span>
            <Button look="quiet" small disabled={going !== null} onClick={() => go(t.id)}>
              Go to it
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
