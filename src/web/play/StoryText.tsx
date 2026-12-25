// Draws the narrator's text: a paragraph for narration, and a paragraph with
// the speaker's name run in at its start for each person who speaks. The
// stretches a head caused are set apart, and nothing else is.

import { memo, useEffect, useRef, type ReactNode } from "react";
import { EMPHASIS, parseBlocks } from "../../shared/blocks.ts";
import { cutBlock, markBlocks } from "../../shared/marks.ts";
import type { HeadMark } from "../../shared/rules.ts";
import { cx } from "../lib.ts";

/** Turns *emphasis* and **strong emphasis** into the real thing. Everything else is left as written. */
function inline(text: string, key: string): ReactNode[] {
  return text.split(new RegExp(`(${EMPHASIS})`, "g")).map((piece, i) => {
    if (piece.length > 4 && piece.startsWith("**") && piece.endsWith("**")) return <strong key={`${key}-${i}`}>{piece.slice(2, -2)}</strong>;
    if (piece.length > 2 && piece.startsWith("*") && piece.endsWith("*")) return <em key={`${key}-${i}`}>{piece.slice(1, -1)}</em>;
    return piece;
  });
}

/**
 * Colour arrives once. A reply drawn again later, after a visit to another
 * page, shows its colour straight away.
 */
const arrived = new Set<string>();

export const StoryText = memo(function StoryText({
  text,
  knownNames,
  streaming = false,
  marks,
}: {
  text: string;
  knownNames: readonly string[];
  /** True while the reply is still being written. */
  streaming?: boolean;
  /** What the heads caused in this reply. They keep their identity between draws when nothing changed. */
  marks?: readonly HeadMark[];
}) {
  const blocks = parseBlocks(text, { knownNames, streaming });
  const spans = marks && marks.length > 0 && !streaming ? markBlocks(blocks, marks).spans : null;
  const caret = streaming ? <span className="caret" aria-hidden="true" /> : null;

  // Colour arrives where it is first seen, and keeps arriving there however often this is drawn again meanwhile.
  const markKey = spans === null ? "" : marks!.map((m) => m.eventId).join(",");
  const seenHere = useRef<Set<string>>(new Set());
  if (markKey && !arrived.has(markKey)) seenHere.current.add(markKey);
  const fresh = seenHere.current.has(markKey);
  useEffect(() => {
    if (markKey) arrived.add(markKey);
  }, [markKey]);

  const body = (blockText: string, i: number): ReactNode => {
    const blockSpans = spans?.[i];
    if (!blockSpans || blockSpans.length === 0) return inline(blockText, String(i));
    return cutBlock(blockText, blockSpans).map((piece, j) =>
      piece.head === null ? (
        inline(piece.text, `${i}-${j}`)
      ) : (
        <span key={`${i}-${j}`} className={cx(`by-${piece.head}`, fresh && "arrive")} data-head={piece.head}>
          {inline(piece.text, `${i}-${j}`)}
        </span>
      ),
    );
  };

  return (
    <div className="story-text">
      {blocks.map((b, i) => {
        const last = i === blocks.length - 1;
        return (
          <p key={i}>
            {b.type === "speech" && <span className="speech-name">{b.speaker}</span>}
            {body(b.text, i)}
            {last && caret}
          </p>
        );
      })}
      {blocks.length === 0 && caret}
    </div>
  );
});
