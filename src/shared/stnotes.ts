// The notes a SillyTavern file may carry for its writer alone: {{// like this}}.
//
// They are taken out before anything reads the text. This is done by walking
// the text once, not by a pattern: a pattern that looks for the end of a note
// starts over at every "{{//" it meets, so a file with a great many notes
// that are never closed takes it the square of its length, and a file made
// for the purpose could keep the page busy for hours.

const SPACE = /\s/;

/** The text without its notes. A note runs from "{{//" to the first "}}" after it; one that is never closed stays as written. */
export function withoutNotes(text: string): string {
  let out = "";
  /** Everything before this is already kept or left out. */
  let kept = 0;
  let from = 0;
  for (;;) {
    const open = text.indexOf("{{", from);
    if (open < 0) break;
    let at = open + 2;
    while (at < text.length && SPACE.test(text[at]!)) at++;
    if (!text.startsWith("//", at)) {
      from = open + 1;
      continue;
    }
    const close = text.indexOf("}}", at + 2);
    // Nothing closes from here on, so no later note is closed either.
    if (close < 0) break;
    out += text.slice(kept, open);
    kept = close + 2;
    from = kept;
  }
  return kept === 0 ? text : out + text.slice(kept);
}

/**
 * The marks in a text that only SillyTavern fills in ({{getvar::mood}},
 * {{random::a::b}}), each once, by name. What is still between double braces
 * after a reader has put its own words in is sent as written, so the person
 * is told which.
 */
export function marksLeft(text: string): string[] {
  const out = new Set<string>();
  // Whatever stands between two braces and the next two, in one pass.
  for (const m of text.matchAll(/\{\{([^{}]*)\}\}/g)) {
    const name = /^[^\s:]+/.exec(m[1]!.trim())?.[0];
    if (name) out.add(`{{${name.slice(0, 40)}}}`);
  }
  return [...out];
}
