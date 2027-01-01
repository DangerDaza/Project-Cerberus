// The moving scene behind a story (scene.ts draws it). It is a picture and
// nothing else: it takes no press, no reader says it, and a page where it
// cannot be drawn is the page as it was.

import { useEffect, useRef } from "react";
import { lessMotionNow, useComfort } from "../comfort.ts";
import { DUNGEON, PACE, Painter, readSheet, SHEET, squareFor } from "./scene.ts";
import dungeon from "./dungeon.png";

/** A moment that looks well with nothing moving. */
const STILL_AT = 3;

let sheets: Promise<Uint8Array> | null = null;

/** The sheet, read once for as long as the page is open. */
function sheetOf(): Promise<Uint8Array> {
  sheets ??= (async () => {
    const picture = new Image();
    picture.src = dungeon;
    await picture.decode();
    const canvas = document.createElement("canvas");
    canvas.width = SHEET;
    canvas.height = picture.naturalHeight;
    const on = canvas.getContext("2d", { willReadFrequently: true });
    if (!on) throw new Error("no canvas");
    on.drawImage(picture, 0, 0);
    return readSheet(DUNGEON, on.getImageData(0, 0, canvas.width, canvas.height).data);
  })();
  sheets.catch(() => (sheets = null));
  return sheets;
}

export function SceneBehind() {
  const at = useRef<HTMLCanvasElement>(null);
  const { motion } = useComfort();

  useEffect(() => {
    document.body.dataset.scene = "";
    return () => {
      delete document.body.dataset.scene;
    };
  }, []);

  useEffect(() => {
    const canvas = at.current;
    const on = canvas?.getContext("2d");
    const column = canvas?.parentElement?.querySelector<HTMLElement>(":scope > .story-col");
    if (!canvas || !on || !column) return;
    let gone = false;
    let sheet: Uint8Array | null = null;
    let painter: Painter | null = null;
    let image = new ImageData(1, 1);
    let squares = new Uint32Array(image.data.buffer);
    let timer = 0;
    let was = "";
    const asks = window.matchMedia("(prefers-reduced-motion: reduce)");

    const draw = (): void => {
      if (!painter) return;
      painter.paint(lessMotionNow() ? STILL_AT : performance.now() / 1000, squares);
      on.putImageData(image, 0, 0);
    };
    /** Goes on only while somebody can see it, and only if it may move. */
    const go = (): void => {
      window.clearInterval(timer);
      timer = 0;
      draw();
      if (painter && !document.hidden && !lessMotionNow()) timer = window.setInterval(draw, 1000 / PACE);
    };
    const lay = (): void => {
      if (!sheet) return;
      const box = canvas.parentElement!.getBoundingClientRect();
      const left = canvas.getBoundingClientRect().left;
      const wide = box.right - left;
      // A phone's keyboard makes the page shorter. The scene stays as it was, and its foot is hidden.
      const high = Math.max(window.innerHeight, was.startsWith(`${wide}/`) ? Number(was.split("/")[1]) : 0);
      const gutter = column.getBoundingClientRect().left - left;
      const now = `${wide}/${high}/${Math.round(gutter)}/${window.devicePixelRatio}`;
      if (now === was || wide < 1) return;
      was = now;
      const square = squareFor(high, DUNGEON, window.devicePixelRatio || 1);
      canvas.width = Math.ceil(wide / square);
      canvas.height = Math.ceil(high / square);
      canvas.style.width = `${canvas.width * square}px`;
      canvas.style.height = `${canvas.height * square}px`;
      painter = new Painter(DUNGEON, sheet, canvas.width, canvas.height, gutter / square);
      image = new ImageData(canvas.width, canvas.height);
      squares = new Uint32Array(image.data.buffer);
      go();
    };
    const sizes = new ResizeObserver(lay);
    sheetOf().then(
      (read) => {
        if (gone) return;
        sheet = read;
        lay();
        sizes.observe(canvas.parentElement!);
        sizes.observe(column);
      },
      () => {
        // The story is there without it.
      },
    );
    document.addEventListener("visibilitychange", go);
    asks.addEventListener("change", go);
    return () => {
      gone = true;
      window.clearInterval(timer);
      sizes.disconnect();
      document.removeEventListener("visibilitychange", go);
      asks.removeEventListener("change", go);
    };
  }, [motion]);

  return <canvas ref={at} className="scene-behind" aria-hidden="true" />;
}
