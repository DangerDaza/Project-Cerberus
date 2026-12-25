# The rule book: why it is built the way it is

Decisions about the tabletop rules that Cerberus carries. They are numbered on
their own (R1, R2 ...) so this file can grow beside `docs/decisions.md`
without the two getting in each other's way.

## R1. The 2024 rules, and all of them

The rule book is the System Reference Document 5.2.1: the part of the 2024
rules its publisher released under the Creative Commons Attribution 4.0
licence. All 364 pages are brought in, not a selection, so that nothing has to
be fetched again when a later part of the app needs it. The 2014 rules
(SRD 5.1) are not brought in.

## R2. A book to look things up in, not the way the game is played

Bringing the book in changes nothing about how a story is told. No world plays
by these rules because they are here. Playing by them is meant to be a choice
made per world, off unless it is turned on, and that part is not built yet:
see R7.

## R3. Converted from the publisher's own PDF, and from nothing else

Other people have already turned the SRD into data. Those were not used. Each
has its own mistakes and its own credits to give, and the licence asks that the
only credit given to the publisher is the one line it wrote itself. Converting
from the PDF means one source, one credit line, and a result that can be
checked against the thing it came from.

## R4. Proof that nothing was lost

A conversion of 364 pages that merely looks right is not good enough, because
a missing line in a spell would not be noticed until it mattered. So the
converter counts every letter and digit in the PDF and in its result, and the
two must agree for every character. It also holds the result against the PDF's
own contents page and index of stat blocks. How to run both is in
`tools/srd/README.md`; what they found is in `rulebooks/srd-5.2.1/README.md`.

## R5. The words are kept as printed, also where the PDF slips

Where the PDF has a slip (a paragraph that stops mid-sentence, a number with
its sign missing), the data has the same slip, and the slip is written down in
the rule book's own README. Setting them right would mean guessing at what was
meant, and it would no longer be true that no rule was changed.

## R6. The text twice: as a book, and as records

`sections/` is the book in reading order, which is what a person reads and
what a search goes through. `entries/` picks out the things a game needs by
name and by number: a spell's level, a creature's hit points. Every field of a
record was read out of the text; none was typed in by hand or taken from
elsewhere. A record points at the section its words are in, so the two cannot
tell different stories.

## R7. What is not built

- **A world that plays by these rules.** Character sheets, ability checks
  against a difficulty, hit points, spell slots, turns in a fight. This waits
  until the parts of the app it leans on have been played with a real AI.
- **A page to read the rule book on.** The server answers
  (`/api/rulebook/...`) and `npm run rulebook -- fireball` looks things up from
  the command line, but no screen shows it yet. The screens are being rebuilt,
  and a new one belongs in the new look.
- **Telling the narrator what a rule says.** Nothing from the rule book goes
  into a prompt yet.

## R8. The name of the game is not used as a label

The licence asks for its one credit line and no other mention of the publisher
as a credit, and allows saying "compatible with fifth edition". So the app
calls this "the rule book" and "SRD 5.2.1", and uses no logo or trade name as
a badge.
