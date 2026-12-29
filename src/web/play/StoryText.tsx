// Draws the narrator's text as rows, the way the Doom scroll lays a chat out:
// a row for each run of narration, and a row for each person who speaks, with
// their face beside what they say and their name over it. The stretches a
// head caused are set apart, and nothing else is.

import { memo, useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { drawnLabel, EMPHASIS, parseBlocks, rowsOf } from "../../shared/blocks.ts";
import { cutBlock, markBlocks } from "../../shared/marks.ts";
import { colourOf, type ColourGround } from "../../shared/personcolour.ts";
import type { HeadMark } from "../../shared/rules.ts";
import type { Person } from "../../shared/types.ts";
import { cx } from "../lib.ts";
import { Face } from "../pictures.tsx";
import { Beat } from "../voice/Listen.tsx";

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
  worldId,
  people,
  knownNames,
  streaming = false,
  marks,
  listen,
  colours = null,
}: {
  text: string;
  worldId: string;
  /** Everyone in the world, to find a speaker's face by their name. */
  people: readonly Person[];
  knownNames: readonly string[];
  /** True while the reply is still being written. */
  streaming?: boolean;
  /** What the heads caused in this reply. They keep their identity between draws when nothing changed. */
  marks?: readonly HeadMark[];
  /** The reply's own number, when it can be read aloud: each row then carries the word that reads from it. */
  listen?: number;
  /** The theme's colours, when each speaker is drawn in one of their own. */
  colours?: ColourGround | null;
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

  const paragraph = (i: number): ReactNode => (
    <p key={i}>
      {body(blocks[i]!.text, i)}
      {i === blocks.length - 1 && caret}
    </p>
  );

  return (
    <div className="story-text">
      {rowsOf(blocks).map((row) => {
        const key = row.blocks[0];
        const first = blocks[row.blocks[0]!]!;
        if (first.type === "drawn") {
          // Something written inside the story: its own words, line for line, under a few words that say what it is.
          const i = row.blocks[0]!;
          return (
            <Beat key={key} className={cx("beat", "beat-drawn", `drawn-${first.kind}`)} drawn={first.kind} listen={listen} all={blocks} blocks={row.blocks}>
              <div className="drawn-label">{drawnLabel(first)}</div>
              <p className="drawn-words">
                {body(first.text, i)}
                {i === blocks.length - 1 && caret}
              </p>
            </Beat>
          );
        }
        if (row.speaker === null) {
          return (
            <Beat key={key} className="beat beat-tell" listen={listen} all={blocks} blocks={row.blocks}>
              {row.blocks.map(paragraph)}
            </Beat>
          );
        }
        const speaker = row.speaker;
        const person = people.find((p) => p.name.toLowerCase() === speaker.toLowerCase());
        return (
          <Beat key={key} className="beat beat-say" speaker={speaker} style={colours ? ({ "--who": colourOf(person, speaker, colours) } as CSSProperties) : undefined} listen={listen} all={blocks} blocks={row.blocks}>
            <Face worldId={worldId} person={person} name={speaker} />
            <div className="beat-words">
              <div className="beat-name speech-name">{speaker}</div>
              {row.blocks.map(paragraph)}
            </div>
          </Beat>
        );
      })}
      {blocks.length === 0 && caret}
    </div>
  );
});
