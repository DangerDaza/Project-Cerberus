// The doors a fight on a map opens with: they creak, give, and you go in. What
// they do and when is in stage.ts, how they look in shader.ts.
//
// They are only ever looked at. The fight is under them from the start, so a
// screen reader reads it at once, and a press or a key sends them on their way:
// the first makes them hurry, the second is enough of them. Where less motion is
// asked for they are never shown (Play.tsx), and a device that cannot draw them
// goes straight in.

import { useEffect, useRef, useState } from "react";
import { Stage, TIMES } from "./stage.ts";
import artUrl from "./doors.png";
import "./doors.css";

/** How much faster they go once somebody has pressed. */
const HURRY = 3.5;
/** A device too slow to draw them in this many seconds has shown enough. */
const ENOUGH = TIMES.done * 2;

export function Doors({ onOpen }: { onOpen: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [drawn, setDrawn] = useState(false);
  const hurry = useRef(1);
  const openRef = useRef(onOpen);
  openRef.current = onOpen;
  const press = useRef(() => {
    if (hurry.current > 1) openRef.current();
    hurry.current = HURRY;
  });

  useEffect(() => {
    const el = canvas.current!;
    const open = (): void => openRef.current();
    let frame = 0;
    let stage: Stage | null = null;
    const lay = (): void => stage?.lay(window.innerWidth, window.innerHeight);
    const lost = (): void => open();
    el.addEventListener("webglcontextlost", lost);
    window.addEventListener("resize", lay);

    const picture = new Image();
    picture.onerror = open;
    picture.onload = () => {
      try {
        stage = new Stage(el, picture);
        lay();
        stage.step(0);
        stage.draw();
      } catch {
        open();
        return;
      }
      setDrawn(true);
      const began = performance.now();
      let was = began;
      const draw = (now: number): void => {
        const dt = Math.max(0, now - was) / 1000;
        was = Math.max(was, now);
        stage!.step(Math.min(dt, 0.1) * hurry.current);
        if (stage!.over || now - began > ENOUGH * 1000) {
          open();
          return;
        }
        stage!.draw();
        frame = requestAnimationFrame(draw);
      };
      frame = requestAnimationFrame(draw);
    };
    picture.src = artUrl;

    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== "Escape" && e.key !== "Enter" && e.key !== " ") return;
      // It is for the doors, and not for whatever stands behind them.
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) press.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      cancelAnimationFrame(frame);
      picture.onload = picture.onerror = null;
      el.removeEventListener("webglcontextlost", lost);
      window.removeEventListener("resize", lay);
      window.removeEventListener("keydown", onKey, true);
      stage?.end();
    };
  }, []);

  return (
    <div className="fight-doors" data-drawn={drawn || undefined} aria-hidden="true" onClick={() => press.current()}>
      <canvas ref={canvas} />
    </div>
  );
}
