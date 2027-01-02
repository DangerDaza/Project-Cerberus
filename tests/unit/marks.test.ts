// Finding the part of a reply that a head caused: where a quote is in a text,
// where sentences end, and how the blocks of a reply are cut.

import { describe, expect, it } from "vitest";
import { pageBlocks, parseBlocks } from "../../src/shared/blocks.ts";
import { cutBlock, markBlocks, sentenceSpans } from "../../src/shared/marks.ts";
import { containsQuote, flatten, locateQuote } from "../../src/shared/quote.ts";

const stretches = (text: string, quote: string): string[] | null => locateQuote(text, quote)?.map((s) => text.slice(s.start, s.end)) ?? null;

describe("where a quote is in a text", () => {
  it("gives the stretch of the text itself", () => {
    const text = "Rain ticks on the glass. Three knocks at the back door, unhurried. Nobody moves.";
    expect(stretches(text, "Three knocks at the back door")).toEqual(["Three knocks at the back door"]);
  });

  it("forgives spacing, capitals, the style of quote marks and emphasis, and still gives the text as written", () => {
    const text = "She said, \u201CIt came off the\n  *last* boat\u201D \u2014 and shut the ledger.";
    expect(stretches(text, 'it came off the last boat" - and shut')).toEqual(["It came off the\n  *last* boat\u201D \u2014 and shut"]);
  });

  it("leaves the marks forgiven at either end of a quote out of the stretch", () => {
    const text = 'Hanne looks up. "Nobody signed for it." The lamp gutters.';
    expect(stretches(text, '"Nobody signed for it."')).toEqual(["Nobody signed for it"]);
  });

  it("gives one stretch for each piece of a quote that skips the middle", () => {
    const text = "The fog bell sounds once, though there is no fog, and then the harbour is quiet again.";
    expect(stretches(text, "The fog bell sounds once ... the harbour is quiet again.")).toEqual(["The fog bell sounds once", "the harbour is quiet again"]);
    expect(stretches(text, "the harbour is quiet ... The fog bell sounds")).toBeNull();
  });

  it("takes the first place when the words are there twice", () => {
    const text = "Three knocks. Then nothing. Three knocks. Then nothing at all.";
    expect(locateQuote(text, "Then nothing")).toEqual([{ start: 14, end: 26 }]);
  });

  it("refuses what is not there, and anything shorter than two words", () => {
    expect(locateQuote("The lamp gutters.", "the lamp goes out")).toBeNull();
    expect(locateQuote("The lamp gutters.", "lamp")).toBeNull();
    expect(locateQuote("", "the lamp")).toBeNull();
  });

  it("follows letters that are written in more than one way", () => {
    // A ligature, an ellipsis as one sign, a space that does not break, an accent written apart, and a sign made of two halves.
    const text = "The o\uFB03ce door\u2026 stays\u00A0shut. Cafe\u0301 lights burn. A gull \u{1F426} cries twice.";
    expect(stretches(text, "the office door... stays shut")).toEqual(["The o\uFB03ce door\u2026 stays\u00A0shut"]);
    expect(stretches(text, "caf\u00E9 lights burn")).toEqual(["Cafe\u0301 lights burn"]);
    expect(stretches(text, "a gull \u{1F426} cries")).toEqual(["A gull \u{1F426} cries"]);
  });

  it("finds exactly what the notes accept as being there", () => {
    const text = "  \u201CNobody signed,\u201D Hanne says. *That* is the trouble \u2013 it came off the last boat\u2026 with a number chalked on the lid.\n\nPiet turns his cup.  ";
    const quotes = [
      "Nobody signed",
      '"nobody signed," hanne says',
      "that is the trouble - it came off",
      "the last boat... with a number",
      "Nobody signed ... chalked on the lid",
      "chalked on the lid. Piet turns his cup",
      "Piet turns his cup.",
      "signed",
      "nobody signed twice",
      "Piet turns ... nobody signed",
      "the lid ... cup",
      "",
    ];
    for (const quote of quotes) {
      expect(locateQuote(text, quote) !== null, quote).toBe(containsQuote(text, quote));
    }
    // And each stretch, made comparable, is the piece that was looked for.
    expect(stretches(text, "the last boat... with a number")?.map(flatten)).toEqual(["the last boat... with a number"]);
  });

  it("gives no place at all for text it cannot follow letter by letter, so that it never finds more than the notes do", () => {
    // A capital sigma at the end of a word becomes a different small letter than one in the middle.
    const text = "\u039F\u0394\u039F\u03A3 \u0395\u0399\u039D\u0391\u0399 \u0395\u0394\u03A9";
    expect(containsQuote(text, "\u03BF\u03B4\u03BF\u03C2 \u03B5\u03B9\u03BD\u03B1\u03B9")).toBe(true);
    expect(locateQuote(text, "\u03BF\u03B4\u03BF\u03C2 \u03B5\u03B9\u03BD\u03B1\u03B9")).toBeNull();
    // And it never finds what the notes would refuse: the same words with the other small letter.
    expect(containsQuote(text, "\u03BF\u03B4\u03BF\u03C3 \u03B5\u03B9\u03BD\u03B1\u03B9")).toBe(false);
    expect(locateQuote(text, "\u03BF\u03B4\u03BF\u03C3 \u03B5\u03B9\u03BD\u03B1\u03B9")).toBeNull();
  });
});

describe("where the sentences of a text end", () => {
  const sentences = (text: string): string[] => sentenceSpans(text).map((s) => text.slice(s.start, s.end));

  it("is at a full stop, a question mark, an exclamation mark or an ellipsis, with its closing marks", () => {
    expect(sentences('She waits. "Who was on the quay?" Nobody answers\u2026 The lamp gutters!')).toEqual(["She waits.", '"Who was on the quay?"', "Nobody answers\u2026", "The lamp gutters!"]);
  });

  it("is not where the words carry on in a small letter", () => {
    expect(sentences('"Stop!" she said. He waited... and then left.')).toEqual(['"Stop!" she said.', "He waited... and then left."]);
  });

  it("is not after a title or a single initial", () => {
    expect(sentences("Dr. Lund and P. Oduya left. Nobody followed.")).toEqual(["Dr. Lund and P. Oduya left.", "Nobody followed."]);
  });

  it("counts what is left at the end, and takes in emphasis marks that close a sentence", () => {
    expect(sentences("  *Not here.* Not now")).toEqual(["*Not here.*", "Not now"]);
    expect(sentences("")).toEqual([]);
    expect(sentences("   ")).toEqual([]);
  });
});

describe("the part of a reply a head caused", () => {
  const REPLY = [
    "The ferry office smells of lamp oil and wet rope.",
    '[Hanne Lund] "Shed four. Locked, and I keep the only key."',
    "She turns the ledger round so you can read it. Three knocks at the back door, unhurried. Nobody in Sallow Quay uses the back door.",
    '[Piet Oduya] "Heavier than its size. And warm."',
  ].join("\n\n");
  const blocks = parseBlocks(REPLY);
  const marked = (marks: { head: "evil" | "chaos"; quote: string }[]): { lost: number; pieces: { text: string; head: string | null }[][] } => {
    const m = markBlocks(blocks, marks);
    return { lost: m.lost, pieces: blocks.map((b, i) => cutBlock(b.text, m.spans[i]!)) };
  };

  it("is the whole of each sentence the quoted words touch, and nothing else", () => {
    const { lost, pieces } = marked([{ head: "evil", quote: "knocks at the back door" }]);
    expect(lost).toBe(0);
    expect(pieces[2]).toEqual([
      { text: "She turns the ledger round so you can read it. ", head: null },
      { text: "Three knocks at the back door, unhurried.", head: "evil" },
      { text: " Nobody in Sallow Quay uses the back door.", head: null },
    ]);
    expect(pieces[0]).toEqual([{ text: blocks[0]!.text, head: null }]);
    expect(pieces[1]).toEqual([{ text: blocks[1]!.text, head: null }]);
    expect(pieces[3]).toEqual([{ text: blocks[3]!.text, head: null }]);
  });

  it("puts every block together again as it was", () => {
    const { pieces } = marked([
      { head: "evil", quote: "Three knocks at the back door, unhurried. Nobody in Sallow Quay" },
      { head: "chaos", quote: "smells of lamp oil" },
    ]);
    pieces.forEach((p, i) => expect(p.map((x) => x.text).join("")).toBe(blocks[i]!.text));
    expect(pieces[0]).toEqual([{ text: blocks[0]!.text, head: "chaos" }]);
    expect(pieces[2]!.map((p) => p.head)).toEqual([null, "evil"]);
  });

  it("can be something a person says", () => {
    const { pieces } = marked([{ head: "chaos", quote: "I keep the only key" }]);
    expect(pieces[1]).toEqual([
      { text: '"Shed four. ', head: null },
      { text: 'Locked, and I keep the only key."', head: "chaos" },
    ]);
  });

  it("follows a quote from one paragraph into the next, and never takes in a speaker's name", () => {
    const { lost, pieces } = marked([{ head: "evil", quote: 'uses the back door. [Piet Oduya] "Heavier than its size.' }]);
    expect(lost).toBe(0);
    expect(pieces[2]!.at(-1)).toEqual({ text: "Nobody in Sallow Quay uses the back door.", head: "evil" });
    expect(pieces[3]).toEqual([
      { text: '"Heavier than its size.', head: "evil" },
      { text: ' And warm."', head: null },
    ]);
    // The same without the name, as a reader may also quote it.
    expect(marked([{ head: "evil", quote: "uses the back door. Heavier than its size." }]).lost).toBe(1);
    expect(marked([{ head: "evil", quote: "uses the back door ... Heavier than its size." }]).lost).toBe(0);
  });

  it("says how many marks it could not find, and sets nothing apart for them", () => {
    const { lost, pieces } = marked([{ head: "evil", quote: "the roof comes down" }]);
    expect(lost).toBe(1);
    pieces.forEach((p, i) => expect(p).toEqual([{ text: blocks[i]!.text, head: null }]));
  });

  it("never leaves a piece with half a pair of emphasis marks", () => {
    const thought = parseBlocks("You count the keys. *Not here. Not now.* The door stays shut.");
    const m = markBlocks(thought, [{ head: "evil", quote: "Not now" }]);
    expect(cutBlock(thought[0]!.text, m.spans[0]!)).toEqual([
      { text: "You count the keys. ", head: null },
      { text: "*Not here. Not now.*", head: "evil" },
      { text: " The door stays shut.", head: null },
    ]);
    // The same when it is the end of the stretch that falls inside the pair.
    const other = markBlocks(thought, [{ head: "chaos", quote: "Not here" }]);
    expect(cutBlock(thought[0]!.text, other.spans[0]!).map((p) => p.text)).toEqual(["You count the keys. ", "*Not here. Not now.*", " The door stays shut."]);
  });

  it("gives words that two heads claim to the one that comes first, and joins what one head claims twice", () => {
    const one = parseBlocks("The bell sounds once. The door opens. A dog barks twice.");
    const twoHeads = markBlocks(one, [
      { head: "chaos", quote: "bell sounds once. The door" },
      { head: "evil", quote: "door opens. A dog barks" },
    ]);
    expect(cutBlock(one[0]!.text, twoHeads.spans[0]!)).toEqual([
      { text: "The bell sounds once. The door opens.", head: "chaos" },
      { text: " A dog barks twice.", head: "evil" },
    ]);
    const twice = markBlocks(one, [
      { head: "evil", quote: "bell sounds once. The door" },
      { head: "evil", quote: "door opens. A dog barks" },
    ]);
    expect(cutBlock(one[0]!.text, twice.spans[0]!)).toEqual([{ text: one[0]!.text, head: "evil" }]);
  });

  it("has nothing to do for a reply no head touched", () => {
    const m = markBlocks(blocks, []);
    expect(m).toEqual({ spans: [[], [], [], []], lost: 0 });
    expect(markBlocks([], [{ head: "evil", quote: "the back door" }])).toEqual({ spans: [], lost: 1 });
  });
});

describe("a paragraph the page cuts into speech and narration", () => {
  it("still finds words that run from one into the other", () => {
    const blocks = pageBlocks('[Bruna] "It is taken." She spits. "Go home."');
    const { spans, lost } = markBlocks(blocks, [{ head: "evil", quote: 'taken." She spits. "Go' }]);
    expect(lost).toBe(0);
    expect(spans.map((s) => s.length)).toEqual([1, 1, 1]);
  });
});
