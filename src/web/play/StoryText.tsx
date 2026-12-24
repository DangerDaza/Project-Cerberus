// Draws the narrator's text: plain paragraphs for narration, and a named,
// coloured block for each person who speaks.

import { memo, type CSSProperties, type ReactNode } from "react";
import { EMPHASIS, parseBlocks } from "../../shared/blocks.ts";
import { hueOf } from "../lib.ts";
import { Portrait } from "../ui.tsx";

/** Turns *emphasis* and **strong emphasis** into the real thing. Everything else is left as written. */
function inline(text: string): ReactNode[] {
  return text.split(new RegExp(`(${EMPHASIS})`, "g")).map((piece, i) => {
    if (piece.length > 4 && piece.startsWith("**") && piece.endsWith("**")) return <strong key={i}>{piece.slice(2, -2)}</strong>;
    if (piece.length > 2 && piece.startsWith("*") && piece.endsWith("*")) return <em key={i}>{piece.slice(1, -1)}</em>;
    return piece;
  });
}

export const StoryText = memo(function StoryText({
  text,
  knownNames,
  streaming = false,
}: {
  text: string;
  knownNames: readonly string[];
  /** True while the reply is still being written. */
  streaming?: boolean;
}) {
  const blocks = parseBlocks(text, { knownNames, streaming });
  const caret = streaming ? <span className="caret" aria-hidden="true" /> : null;
  return (
    <div className="story-text">
      {blocks.map((b, i) => {
        const last = i === blocks.length - 1;
        if (b.type === "speech") {
          return (
            <div key={i} className="speech" style={{ "--hue": hueOf(b.speaker) } as CSSProperties}>
              <Portrait name={b.speaker} size={30} />
              <div>
                <div className="speech-name">{b.speaker}</div>
                <p>
                  {inline(b.text)}
                  {last && caret}
                </p>
              </div>
            </div>
          );
        }
        return (
          <p key={i}>
            {inline(b.text)}
            {last && caret}
          </p>
        );
      })}
      {blocks.length === 0 && caret}
    </div>
  );
});
