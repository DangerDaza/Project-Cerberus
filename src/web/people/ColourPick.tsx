// The colour someone's words are drawn in: one the app picks, one from a row
// of colours that can be told apart on this theme, or any colour at all.

import { useEffect, useState, type CSSProperties } from "react";
import { apart, cleanHex, seen } from "../../shared/colour.ts";
import { colourOf, pickedColour, readableOn, type ColourGround } from "../../shared/personcolour.ts";
import { inColour } from "../../shared/storylook.ts";
import { themeOf } from "../../shared/theme-list.ts";
import { useApp } from "../App.tsx";

const HOW_MANY = 12;

/** Closer than this to a head's own colour, and a line could be taken for something that head did. */
const TOO_CLOSE = 0.095;

/** Something is drawn in `--person`, the colour of whoever it is about. */
export const personColour = (colour: string): CSSProperties => ({ "--person": colour }) as CSSProperties;

/** Whether people are in colour in this copy of Cerberus, and the theme their colour has to be read on. */
export function usePeopleColour(): { on: boolean; theme: ColourGround; of: (person: { id: number; colour: string; name: string }) => string } {
  const { app } = useApp();
  const theme = themeOf(app.look);
  return { on: inColour(app.storyLook), theme, of: (person) => colourOf(person, person.name, theme) };
}

export function ColourPick({
  value,
  personId,
  name,
  onPick,
}: {
  value: string;
  /** Nobody yet: they have not been saved. */ personId: number | undefined;
  name: string;
  onPick: (hex: string) => void;
}) {
  const { on, theme } = usePeopleColour();
  const own = cleanHex(value);
  const byApp = personId === undefined ? null : colourOf({ id: personId, colour: "" }, name, theme);
  const shown = own ? readableOn(own, theme.ground) : byApp;
  const row = Array.from({ length: HOW_MANY }, (_, n) => pickedColour(n, theme)).sort((a, b) => seen(a).hue - seen(b).hue);
  const [typed, setTyped] = useState(own ?? "");
  // What is written follows the colour when it is picked anywhere else.
  useEffect(() => setTyped(own ?? ""), [own]);
  const head = own ? (["evil", "chaos"] as const).find((h) => apart(own, theme[h]) <= TOO_CLOSE) : undefined;

  return (
    <div className="field" role="group" aria-label="Dialogue colour" data-colour-pick>
      <span className="field-label">Dialogue colour</span>
      <p className="colour-say" style={shown ? personColour(shown) : undefined}>
        <b>{name.trim() || "Their name"}</b> “This is how their words look.”
      </p>
      <div className="colour-row">
        <button type="button" className="colour-auto" aria-pressed={own === null} onClick={() => onPick("")}>
          Picked by the app
        </button>
        {row.map((hex, n) => (
          <button
            key={hex}
            type="button"
            className="colour-dot"
            aria-pressed={own === hex}
            aria-label={`Colour ${n + 1}, ${hex}`}
            title={hex}
            style={personColour(hex)}
            onClick={() => onPick(hex)}
          />
        ))}
      </div>
      <span className="look-colour">
        <input type="color" aria-label="Any colour" value={own ?? shown ?? readableOn("", theme.ground)} onChange={(e) => onPick(e.target.value)} />
        <input
          type="text"
          aria-label="Any colour, as letters"
          placeholder="#rrggbb"
          spellCheck={false}
          maxLength={7}
          value={typed}
          onChange={(e) => {
            const v = e.target.value.trim();
            setTyped(v);
            if (/^#[0-9a-f]{6}$/i.test(v)) onPick(v.toLowerCase());
          }}
          onBlur={() => setTyped(own ?? "")}
        />
      </span>
      {head && <span className="field-hint">This is close to the colour that marks what {head === "evil" ? "Evil" : "Chaos"} did, so the two could be mixed up in a story.</span>}
      <span className="field-hint">
        {on
          ? "Their name and what they say in a story. A colour too dark or too light for the theme is drawn in the nearest shade that can be read."
          : "Not shown now: the story is set to only the words, without colour. It is kept for when you choose rows or cards."}
      </span>
    </div>
  );
}
