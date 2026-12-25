// Settings, Comfort: making the page easier to read and to use on this
// device, whichever theme is on. Every choice starts switched off, and
// switched off it changes nothing. What each one does and where its numbers
// come from is in src/shared/comfort.ts.

import { COMFORT_OFF, comfortIsOff, TEXT_SIZES, type Comfort, type Motion, type Room, type Say } from "../../shared/comfort.ts";
import { setComfort, useComfort } from "../comfort.ts";
import { Button } from "../ui.tsx";

const ROOM_WORDS: [Room, string][] = [
  ["theme", "As the theme has it"],
  ["more", "More room between lines, letters and words"],
  ["most", "Most: lines well apart, letters and words spaced out, a clear gap after each paragraph"],
];

const MOTION_WORDS: [Motion, string][] = [
  ["device", "As this device asks. If it is set to show less motion, Cerberus shows less"],
  ["less", "Less, whatever the device asks: no red between pages, nothing blinks or fades, the page does not glide"],
  ["full", "All of it, whatever the device asks"],
];

const SAY_WORDS: [Say, string][] = [
  ["nothing", "Nothing"],
  ["status", "That the narrator is writing, and that the reply is finished"],
  ["reply", "That, and then the finished reply itself"],
];

export function ComfortSection() {
  const comfort = useComfort();
  const set = (change: Partial<Comfort>): void => setComfort({ ...comfort, ...change });

  return (
    <>
      <p className="muted">
        For reading and playing with more ease, whichever theme is on. Everything here starts switched off. It is kept on this device only, so a phone and a PC can each have what suits them, and
        it changes at once.
      </p>

      <label className="field">
        <span className="field-label">Size of the letters</span>
        <select value={comfort.text} onChange={(e) => set({ text: Number(e.target.value) })}>
          {TEXT_SIZES.map((size) => (
            <option key={size} value={size}>
              {size === 100 ? "As the theme has it" : size === 200 ? "200%, twice the size" : `${size}%`}
            </option>
          ))}
        </select>
        <span className="field-hint">Every word on every page, the story's included. The column grows with the letters, so a line keeps a length that is easy to follow.</span>
      </label>

      <fieldset className="field">
        <legend className="field-label">Room in the text</legend>
        {ROOM_WORDS.map(([room, words]) => (
          <label key={room} className="check">
            <input type="radio" name="comfort-room" checked={comfort.room === room} onChange={() => set({ room })} />
            <span>{words}</span>
          </label>
        ))}
        <span className="field-hint">Room between letters and lines is what the studies found helps a reader who loses their place, more than any special typeface.</span>
      </fieldset>

      <label className="check">
        <input type="checkbox" checked={comfort.easyFace} onChange={(e) => set({ easyFace: e.target.checked })} />
        <span>
          Read everything in Atkinson Hyperlegible
          <span className="field-hint" style={{ display: "block" }}>
            A plain typeface drawn so that letters are hard to mistake for each other. It takes the place of the theme's typefaces, headings too.
          </span>
        </span>
      </label>

      <fieldset className="field">
        <legend className="field-label">Motion</legend>
        {MOTION_WORDS.map(([motion, words]) => (
          <label key={motion} className="check">
            <input type="radio" name="comfort-motion" checked={comfort.motion === motion} onChange={() => set({ motion })} />
            <span>{words}</span>
          </label>
        ))}
      </fieldset>

      <label className="check">
        <input type="checkbox" checked={comfort.focus} onChange={(e) => set({ focus: e.target.checked })} />
        <span>
          A thick line round whatever the keyboard is on
          <span className="field-hint" style={{ display: "block" }}>
            For playing with the Tab key. The thin line a theme draws there becomes one that can't be missed.
          </span>
        </span>
      </label>

      <label className="check">
        <input type="checkbox" checked={comfort.way} onChange={(e) => set({ way: e.target.checked })} />
        <span>
          Find my way by keyboard or screen reader
          <span className="field-hint" style={{ display: "block" }}>
            The first press of Tab offers a way past the list of pages. When a page changes, the keyboard is taken to its heading, so a screen reader says where you now are, and the window is named
            after the page. In a story, Tab moves through the page as it does everywhere else, where otherwise it turns to the story's other pages.
          </span>
        </span>
      </label>

      <fieldset className="field">
        <legend className="field-label">Say aloud, to a screen reader, as a reply is written</legend>
        {SAY_WORDS.map(([say, words]) => (
          <label key={say} className="check">
            <input type="radio" name="comfort-say" checked={comfort.say === say} onChange={() => set({ say })} />
            <span>{words}</span>
          </label>
        ))}
        <span className="field-hint">
          A reply arrives a few words at a time, which a screen reader would read in broken pieces. With this on it is told when the writing starts and when it is done, and nothing in between. It
          makes no sound of its own: for a voice that reads the story to everyone, see Voices.
        </span>
      </fieldset>

      {!comfortIsOff(comfort) && (
        <p>
          <Button onClick={() => setComfort({ ...COMFORT_OFF })}>Switch all of this off</Button>
        </p>
      )}
    </>
  );
}
