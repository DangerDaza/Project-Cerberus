// What Cerberus opens with: eyes in the dark, the fires catch, and there he
// stands in front of the gate, growls, barks and roars it open. Then the
// picture runs down the screen and the page is behind it. When each thing
// happens is in times.ts, how it is drawn in scene.ts.
//
// It is only ever looked at. The page is under it from the start and loads as
// it always did. A press or a key sends it on its way, a second one ends it at
// once. It comes when a window of Cerberus is opened on the front page, once,
// and never where less motion is asked for. Where its pictures are slow to
// arrive, it is left out.

import { useEffect, useRef, useState } from "react";
import { lessMotionNow } from "../comfort.ts";
import { placeFor, Scene, WIDE } from "./scene.ts";
import { TIMES } from "./times.ts";
import dogUrl from "./dog.webp";
import tallUrl from "./tall.webp";
import wideUrl from "./wide.webp";
import "./opening.css";

const SEEN = "cerberus.opening";
/** The pictures are waited for this long, and no longer. */
const PATIENCE_MS = 2000;
/** How much faster it melts once somebody has pressed. */
const HURRY = 1.6;

/** Whether this window opens with it. Asked once, as the app starts. */
export function opensAtTheGate(): boolean {
  const { hash } = window.location;
  if ((hash !== "" && hash !== "#") || lessMotionNow()) return false;
  try {
    return window.sessionStorage.getItem(SEEN) === null;
  } catch {
    // A browser that keeps nothing would show it at every reload.
    return false;
  }
}

function load(url: string): Promise<HTMLImageElement> {
  return new Promise((done, fail) => {
    const picture = new Image();
    picture.onload = () => done(picture);
    picture.onerror = () => fail(new Error(`Could not load ${url}`));
    picture.src = url;
  });
}

export function Opening({ onDone }: { onDone: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [drawn, setDrawn] = useState(false);
  const done = useRef(onDone);
  done.current = onDone;
  const press = useRef<() => void>(() => undefined);

  useEffect(() => {
    const el = canvas.current!;
    let frame = 0;
    let gone = false;
    let scene: Scene | null = null;
    let speed = 1;
    const end = (): void => {
      if (gone) return;
      gone = true;
      done.current();
    };
    press.current = () => {
      if (!scene || scene.leaving) return end();
      scene.leave();
      speed = HURRY;
    };
    try {
      window.sessionStorage.setItem(SEEN, "seen");
    } catch {
      // Then it was not going to be shown.
    }
    const lay = (): void => scene?.lay(el.clientWidth, el.clientHeight, window.devicePixelRatio || 1);
    const place = placeFor(el.clientWidth, el.clientHeight);
    const late = window.setTimeout(end, PATIENCE_MS);

    Promise.all([load(place === WIDE ? wideUrl : tallUrl), load(dogUrl)])
      .then(([wall, dog]) => {
        if (gone) return;
        window.clearTimeout(late);
        scene = new Scene(el, place, wall, dog);
        lay();
        scene.draw();
        setDrawn(true);
        const began = performance.now();
        let was = began;
        const draw = (now: number): void => {
          if (gone) return;
          const dt = Math.min(0.1, Math.max(0, now - was) / 1000);
          was = Math.max(was, now);
          scene!.step(dt * speed);
          // A device too slow for it has shown enough by now.
          if (scene!.over || now - began > TIMES.done * 2000) return end();
          scene!.draw();
          frame = requestAnimationFrame(draw);
        };
        frame = requestAnimationFrame(draw);
      })
      .catch(end);

    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== "Escape" && e.key !== "Enter" && e.key !== " ") return;
      // It is for him, and not for whatever stands on the page behind.
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) press.current();
    };
    window.addEventListener("resize", lay);
    window.addEventListener("keydown", onKey, true);
    return () => {
      gone = true;
      window.clearTimeout(late);
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", lay);
      window.removeEventListener("keydown", onKey, true);
    };
  }, []);

  return (
    <div className="opening" data-drawn={drawn || undefined} onClick={() => press.current()}>
      <canvas ref={canvas} aria-hidden="true" />
      <button type="button">Skip</button>
    </div>
  );
}
