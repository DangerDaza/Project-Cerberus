// An offer out of the smoke, over the whole screen: what the figure holds out,
// and, once one is taken, what it costs. The smoke and the figure are drawn
// under this by stage.ts; the words are ordinary words on the page, so they can
// be read aloud, made larger and pressed like any others.
//
// The price is not here until it has been asked for. Nothing that reaches the
// page before the choice says that there is one in particular, or whose it is.

import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { useLayers } from "../leaving.tsx";
import { cx } from "../lib.ts";
import { Button } from "../ui.tsx";
import demonUrl from "./demon.png";
import { Stage, TIMES, type Colour } from "./stage.ts";
import "./bargain.css";

export interface Shown {
  /** What went wrong, in a few words. */
  loss: string;
  offers: readonly [string, string];
}

type Part = "coming" | "choose" | "asking" | "taken" | "price" | "going";

/** Each word comes up out of the smoke a little after the one before it. */
function Words({ text, every = 45 }: { text: string; every?: number }) {
  return (
    <>
      {text.split(/\s+/).map((word, i) => (
        <span key={i}>
          <span className="bargain-word" style={{ "--late": `${i * every}ms` } as CSSProperties}>
            {word}
          </span>{" "}
        </span>
      ))}
    </>
  );
}

/** A colour of this page's own sheet, from 0 to 1. */
function colourOf(el: HTMLElement, name: string, or: Colour): Colour {
  const spot = document.createElement("canvas").getContext("2d");
  const said = getComputedStyle(el).getPropertyValue(name).trim();
  if (!spot || !said) return or;
  spot.fillStyle = said;
  spot.fillRect(0, 0, 1, 1);
  const [r, g, b] = spot.getImageData(0, 0, 1, 1).data;
  return [r! / 255, g! / 255, b! / 255];
}

export function BargainScreen({
  shown,
  still,
  onTake,
  onRefuse,
  onAside,
  onDone,
}: {
  shown: Shown;
  /** Nothing moves: this device, or its owner, asked for less. */
  still: boolean;
  /** Takes one, and answers with what it costs. */
  onTake: (which: 0 | 1) => Promise<string>;
  onRefuse: () => Promise<void>;
  /** Esc, or a phone's Back: looked away from, and not answered. */
  onAside: () => void;
  /** The smoke has gone. */
  onDone: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const spots = [useRef<HTMLButtonElement>(null), useRef<HTMLButtonElement>(null)] as const;
  const stage = useRef<Stage | null>(null);
  const hurry = useRef(1);
  const [demon, setDemon] = useState<HTMLImageElement | null>(null);
  const [drawn, setDrawn] = useState(true);
  const [part, setPart] = useState<Part>(still ? "choose" : "coming");
  const [taken, setTaken] = useState<0 | 1 | null>(null);
  const [price, setPrice] = useState("");
  const [trouble, setTrouble] = useState("");
  const clocks = useRef<number[]>([]);
  const titleId = useId();
  const after = useCallback((seconds: number, then: () => void) => void clocks.current.push(window.setTimeout(then, seconds * 1000)), []);

  const aside = (): void => {
    if (part === "coming" || part === "choose") onAside();
    else if (part === "price") leave();
  };
  const asideRef = useRef(aside);
  asideRef.current = aside;
  useLayers(1, () => asideRef.current());

  useEffect(() => {
    const el = dialog.current!;
    if (!el.open) el.showModal();
    const onCancel = (e: Event): void => {
      e.preventDefault();
      asideRef.current();
    };
    el.addEventListener("cancel", onCancel);
    const waits = clocks.current;
    return () => {
      el.removeEventListener("cancel", onCancel);
      for (const c of waits.splice(0)) window.clearTimeout(c);
      if (el.open) el.close();
    };
  }, []);

  // The smoke. A device that cannot draw it still gets the offers, on a dark page.
  useEffect(() => {
    const picture = new Image();
    const unseen = (): void => {
      setDrawn(false);
      setPart((p) => (p === "coming" ? "choose" : p));
    };
    picture.onload = () => setDemon(picture);
    picture.onerror = unseen;
    picture.src = demonUrl;
    return () => {
      picture.onload = picture.onerror = null;
    };
  }, []);

  useEffect(() => {
    if (!demon) return;
    const el = dialog.current!;
    let s: Stage;
    try {
      s = new Stage(canvas.current!, { dusk: colourOf(el, "--bargain-dusk", [0.64, 0.3, 1]), spark: colourOf(el, "--bargain-spark", [0.37, 0.78, 1]), demon });
    } catch {
      setDrawn(false);
      setPart("choose");
      return;
    }
    stage.current = s;
    const lay = (): void => {
      const boxes = spots.flatMap((r) => {
        const b = r.current?.getBoundingClientRect();
        return b && b.width > 0 ? [{ x: b.x, y: b.y, w: b.width, h: b.height }] : [];
      });
      // Once they are gone from the page, what is left of them burns where they were.
      if (boxes.length === 2 || !laid) s.lay(el.clientWidth, el.clientHeight, boxes);
      laid = true;
      if (still) s.step(0);
    };
    let laid = false;
    lay();
    const watch = new ResizeObserver(lay);
    watch.observe(el);
    for (const r of spots) if (r.current) watch.observe(r.current);
    el.addEventListener("scroll", lay, { passive: true });
    const gone = (e: Event): void => {
      e.preventDefault();
      setDrawn(false);
      setPart((p) => (p === "coming" ? "choose" : p));
    };
    canvas.current!.addEventListener("webglcontextlost", gone);

    let frame = 0;
    if (still) {
      s.still(false);
      s.step(1);
    } else {
      s.arrive();
      let was = performance.now();
      let passed = 0;
      const draw = (now: number): void => {
        const dt = Math.max(0, (now - was) / 1000);
        was = now;
        // Pressed while it is still coming: it comes faster, and nothing is skipped over.
        const moved = Math.min(dt, 0.1) * hurry.current;
        passed += moved;
        s.step(moved);
        if (passed >= TIMES.offers) {
          hurry.current = 1;
          setPart((p) => (p === "coming" ? "choose" : p));
        }
        frame = requestAnimationFrame(draw);
      };
      frame = requestAnimationFrame(draw);
    }
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
      el.removeEventListener("scroll", lay);
      canvas.current?.removeEventListener("webglcontextlost", gone);
      stage.current = null;
    };
    // Made once: what it shows is settled as it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demon]);

  const moves = drawn && !still;

  async function take(which: 0 | 1): Promise<void> {
    if (part !== "choose") return;
    setPart("asking");
    setTrouble("");
    let cost: string;
    try {
      cost = await onTake(which);
    } catch (e) {
      setTrouble(e instanceof Error ? e.message : "That did not go through. Try again.");
      setPart("choose");
      return;
    }
    setPrice(cost);
    setTaken(which);
    setPart("taken");
    if (moves) {
      stage.current?.take(which);
      after(TIMES.price, () => setPart("price"));
    } else {
      stage.current?.still(true);
      stage.current?.step(0);
      setPart("price");
    }
  }

  async function refuse(): Promise<void> {
    if (part !== "choose") return;
    setPart("asking");
    try {
      await onRefuse();
    } catch (e) {
      setTrouble(e instanceof Error ? e.message : "That did not go through. Try again.");
      setPart("choose");
      return;
    }
    stage.current?.refused();
    end();
  }

  function leave(): void {
    if (part !== "price") return;
    stage.current?.leave();
    end();
  }

  function end(): void {
    setPart("going");
    if (moves) after(TIMES.leave, onDone);
    else onDone();
  }

  const priceRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (part === "price") priceRef.current?.focus({ preventScroll: true });
  }, [part]);

  const choosing = part === "coming" || part === "choose" || part === "asking";
  return (
    <dialog ref={dialog} className="bargain" data-part={part} data-drawn={drawn || undefined} data-still={still || undefined} aria-labelledby={titleId} onPointerDown={() => part === "coming" && (hurry.current = 4)}>
      <canvas ref={canvas} className="bargain-smoke" aria-hidden="true" />
      <div className="bargain-page">
        <h2 id={titleId} className="sr-only">
          {part === "price" ? "The price" : "An offer out of the smoke"}
        </h2>
        <div className="bargain-room" aria-hidden="true" />
        {part !== "price" && (
          <div className="bargain-offers" data-hidden={part === "coming" || part === "going" || undefined}>
            {shown.offers.map((offer, i) => (
              <button
                key={i}
                ref={spots[i as 0 | 1]}
                type="button"
                className={cx("bargain-offer", taken !== null && (taken === i ? "bargain-kept" : "bargain-burnt"))}
                disabled={part !== "choose"}
                onPointerEnter={() => stage.current?.regard(i as 0 | 1)}
                onPointerLeave={() => stage.current?.regard(null)}
                onFocus={() => stage.current?.regard(i as 0 | 1)}
                onBlur={() => stage.current?.regard(null)}
                onClick={() => void take(i as 0 | 1)}
              >
                {part === "coming" ? <span className="bargain-unsaid">{offer}</span> : <Words text={offer} />}
              </button>
            ))}
          </div>
        )}
        {choosing && (
          <div className="bargain-foot" data-hidden={part === "coming" || undefined}>
            <p>Each has a price. You learn it after.</p>
            {trouble && <p role="alert">{trouble}</p>}
            <Button look="quiet" disabled={part !== "choose"} onClick={() => void refuse()}>
              Walk away
            </Button>
            <p className="bargain-loss">{shown.loss}</p>
          </div>
        )}
        {part === "price" && (
          <div className="bargain-price" role="status">
            <p className="bargain-got">{shown.offers[taken ?? 0]}</p>
            <p className="bargain-cost">
              <Words text={price} every={130} />
            </p>
            <button ref={priceRef} type="button" className="btn btn-quiet" onClick={leave}>
              Back to the story
            </button>
          </div>
        )}
      </div>
    </dialog>
  );
}
