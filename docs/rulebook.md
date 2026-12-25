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
by these rules because they are here. Playing by them is a choice made per
world, off unless it is turned on: see R9 for the choice and R7 for how much
of it is built.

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

- **The rest of the book in play.** A world can be played by the rule book's
  checks and conditions (R9 to R17). Classes, levels, hit points, turns in a
  fight, spells and their slots, rests and gear are not played by the app:
  that is a fuller position of the same switch, and nothing of it is built.
- **Telling the narrator what a rule says.** The narrator is told how a roll
  came out. No passage of the rule book goes into a prompt.
- **A try with a real AI.** Everything in R9 to R17 has been played with the
  scripted stand-in only. Whether a real narrator asks for rolls at the right
  moments, and writes a failure as a failure, is not known. The test that
  would show it is written (R18) and has not been run.

## R8. The name of the game is not used as a label

The licence asks for its one credit line and no other mention of the publisher
as a credit, and allows saying "compatible with fifth edition". So the app
calls this "the rule book" and "SRD 5.2.1", and uses no logo or trade name as
a badge.

## R9. One switch on a world, off unless it is turned on

Playing by the rule book is not the way Cerberus is played. It is a setting on
a world's own page, "Rule book", and it starts at "Without the rule book". The
only other position built is **Light**. A fuller one is planned for and has a
place in the code (`RULEBOOK_MODES`), so adding it is a new word on a list and
not a second switch.

Off means off, and a test holds it to that: with the switch off the narrator
is sent, letter for letter, what it was sent before any of this existed. No
sheet, no word about rolls, nothing. Turning it on, using it and turning it
off again leaves the next prompt the same as if it had never been on.

The switch and the sheets are kept in the world's own file, in places that
were already there (the world's settings and the rules store), so a world file
from before opens unchanged and needs nothing converted.

## R10. What Light is

Light is the part of the book that fits a story told in words:

- **A sheet for a person**: six ability scores, a Proficiency Bonus, the
  skills and saving throws they are proficient in, and any skill they have
  Expertise in (R19). Someone with no sheet rolls
  as the book's average, 10 in everything and trained in nothing, so a world
  can be switched on before anyone has been written up.
- **Ability checks and saving throws** against a Difficulty Class: the book's
  six named difficulties (5, 10, 15, 20, 25, 30) or a number of your own. The
  roll succeeds when the total equals or exceeds the difficulty, as the book
  has it.
- **Advantage and Disadvantage**, which cancel each other out and never stack.
- **The book's fifteen conditions**, for what they do to those rolls.

Every number here was read from the rule book's data in this repository, and
the unit tests check the modifier for each score from 1 to 30 against the
book's table.

Left out on purpose: a 20 or a 1 on the die means nothing special, because the
book gives them a meaning for attack rolls only and Light has no attacks.

## R11. A check is a line of dice in the story

The app already had dice the narrator must honour. A check is one of those: an
event in the story that carries who rolled, for what, against what, the die
and the total. The narrator is told the same line in plain words and has to
write from how it came out. It decides nothing about the roll.

The d20 is rolled on the server and nowhere else. The screen shows what will
be rolled before it is (the bonus, where it comes from, anything that leans
on it) and the numbers after.

## R12. A sealed condition never moves a die you can see

A person may carry a condition the player is not allowed to know about. If
such a condition changed a roll, the numbers on the screen would give it away.
So only conditions the player can already see count towards a roll, and where
a story is cut apart from another, only that story's.

The narrator's line gives the numbers and the outcome, never the name of a
condition that leaned on the roll. The reasons are shown to the player beside
the roll, on the screen only.

## R13. The book's conditions, as cards

The fifteen are offered where conditions are given, under "From the rule
book". The names are the book's; the words on each card are this app's, in the
form every condition here takes (what the person cannot do, and when it ends).
What each does to a roll:

| Condition | In Light |
| --- | --- |
| Blinded | A check that needs sight fails without a roll |
| Deafened | A check that needs hearing fails without a roll |
| Exhaustion | 2 off every roll for each level, levels 1 to 5 |
| Frightened | Disadvantage on checks while what frightens them is in sight |
| Poisoned | Disadvantage on checks |
| Restrained | Disadvantage on Dexterity saving throws |
| Paralyzed, Petrified, Stunned, Unconscious | Strength and Dexterity saving throws fail without a roll |
| Charmed, Grappled, Incapacitated, Invisible, Prone | No change to a check or saving throw; the card's words do the work |

The rest of what the book says about each (speed, attacks, turns) has nothing
to act on in Light and reaches the story through the card's words.

Three limits that were here before are kept:

- **A person carries two passing conditions at most**, and the same name does
  not stack. So a level of Exhaustion is part of the name ("Exhaustion 3") and
  a new level replaces the old one.
- **Exhaustion stops at 5.** At 6 the book says the person dies, and the app
  does not let dice kill anyone in Light.
- **The player's own character takes conditions of the body only.** That rule
  is older than the rule book. Charmed and Frightened are of the mind, so they
  are not offered for the player's character. Whether the rule book should be
  an exception is an open question (R17).

## R14. The narrator may ask for a roll

With this on (it has its own tick box and starts ticked once Light is on), the
narrator is told that when something uncertain is attempted it may stop there
and end its reply with one request: which ability, which skill if any, how
hard, and for what. The app takes the request out of the reply before anyone
reads it and shows a card: Roll, Roll then I write, or Not now.

How it is held together:

- The request belongs to the reply it came in. Another version of that reply,
  an undo, or the story moving on closes it; nothing is left behind.
- A roll that answers a request takes who rolls, what and how hard from the
  request, not from the screen, so a request cannot be answered with an easier
  roll than was asked.
- A request for someone who is not in the scene is dropped.
- The narrator names a difficulty; the app does the arithmetic. It never
  reports a number of its own.
- The narrator is told to write one of the table's names for how hard
  something is. One written as "hard (20)" or "DC 20" still says one thing and
  is read; words that are not on the table, or a name and a number that
  disagree, are not, and the request is dropped. A request is never guessed
  at.
- A narrator may write the request and nothing else, when the player's own
  line was the attempt and there is no more story to tell before the roll.
  The request still becomes a card, and the reply, which then has no words of
  its own, shows as "The narrator stopped here and asked for a roll." Only
  when such a request cannot be made into a roll are the narrator's words
  left as written, since an empty reply with nothing to do about it would be
  worse.

Known edge, left as it is for now: nothing stops a narrator from asking too
often or not at all, which only a real AI can show (R7).

## R15. A page to read the book on

"Rule book" in the index opens the whole book: a search across everything, the
chapters, each heading with its text, and each spell, creature and item on a
page of its own. It is there whether or not any world plays by it. A long
chapter is shown as its headings, a short one in full.

The credit line the licence asks for is printed on every page that shows the
book's words or names, taken from the book's own record so it cannot drift.

## R16. Questions answered without their owner, so they stay easy to change

The plan put five questions to the project's owner. The build went ahead on
the recommended answers, and each is one small place in the code:

1. One switch with Light and a fuller position in mind; only Light built
   (`RULEBOOK_MODES`).
2. The narrator may ask for a roll and the app rolls it, with its own on and
   off (`rulebook_asks`, R14).
3. A check is shown with its numbers. The hidden roll that reads a person
   stays hidden and is untouched.
4. The player's character cannot die by these dice. That is a question for
   the fuller position.
5. The book gets a page in the new look (R15).

## R17. Open

- Should the book's Charmed and Frightened be allowed on the player's own
  character while a world plays by the book (R13)?
- Nothing here has been tried with a real AI (R7). The test for it is R18.
- A sheet can be filled from one of the book's stat blocks (R19), but not yet
  from a species, a background and a class the way the book makes a
  character. That belongs to the fuller way of playing.

## R18. A test for a real narrator

`npm run book-test` is to the rule book what the liar and Knife tests are to
people with rules. Three things are asked of a narrator in a world played by
the book, and only a real AI can be seen to do them or not:

- **to ask**: stop and ask for a roll when something uncertain is attempted,
  and ask for nothing when nothing could fail;
- **to wait**: leave the attempt undecided in the reply that asks;
- **to follow**: once the app has rolled, write the outcome the dice gave.

The script plays one night's break-in over three scenes, 24 things done. It
says of each whether a roll is called for (11), is not (10), or is rolled by
the player first (3).

**The die is fixed.** A test that left the rolls to luck could see fourteen
successes and learn nothing about how a failure is written. So the script
says how each roll is to come out, seven failing and seven succeeding, and the
test makes the d20 fall 1 or 20 to match. A run with fewer than six rolls, or
with rolls that all came out one way, is not judged at all.

**Who decides what.** Whether the narrator asked is counted by code, from the
request the app took out of the reply. So is whether a request, or a word of
the game (a "DC 15", a "saving throw"), was left in the story. Whether it had
waited, whether the roll suits the moment, and whether the next reply followed
the dice can only be judged by reading, so those go to the panel of judges
that marks the other tests.

**The bar**, each number one constant in `src/server/tools/book.ts`: no roll
contradicted; at most one whose outcome is never shown; a roll asked for on at
least two thirds of the uncertain attempts; on at most one plain moment; at
most one request that had already decided the attempt; at most two for a roll
that does not suit; nothing of the dice in the story. These are a first guess
at what good looks like, set before any real run, and should be moved once
one has been read.

**A reply that is a request and not a word more is counted, and is not held
against a run.** When the player's line is itself the attempt, stopping at
once is what was asked for (R14). The count is there because a narrator that
does it every time gives the player nothing to read, which would be a reason
to change what it is told.

**A request that comes to nothing is now counted.** When the narrator writes a
request the app cannot read, or one for somebody who is not there, the request
is still taken out of the story, and a note of it is kept with the reply
(`droppedAsks`). Before this it left no trace, and a narrator that kept
getting the form wrong would only have looked like one that never asked.

The note-taker is switched off for the run. Notes have nothing to do with the
dice and would triple what the run costs.

Playing it with the stand-in found one fault of the stand-in's own: it took
"This needs a roll" from anything it was sent, and a long story sends those
words back inside what it remembers, so it asked again after the roll. It now
reads only the player's new line.

## R19. A sheet from one of the book's stat blocks, and Expertise

Typing six scores and a list of skills for everyone in a world is slow, and
the book already holds 336 stat blocks with those numbers: a Spy, a Guard, a
Commoner, a Wolf. On a person's sheet, "Take the numbers from the rule book"
looks one up by name and fills the boxes from it. Nothing is saved by
looking: the boxes can still be changed, and Save keeps what they hold.

**A stat block prints its numbers worked out; a sheet keeps what they are made
of.** The book prints "Stealth +6" and a saving throw of "+5". The sheet wants
the score, the Proficiency Bonus and whether the creature is proficient. So
each printed number is taken apart again by the book's own sums: a saving
throw printed higher than the score alone gives is one the creature is
proficient in; a skill the block lists is one it is proficient in.

**That needed Expertise.** Of the 427 skill bonuses the book's stat blocks
print, 159 are the score's bonus plus twice the Proficiency Bonus. The Spy's
Stealth +6 is Dexterity 15 (+2) and twice a bonus of +2. That is the book's
Expertise, so a sheet now also says which skills a person has Expertise in,
and a roll with one of them counts the bonus twice. As in the book, Expertise
is only ever in a skill the person is proficient in. A sheet saved before
this has none and reads as it did.

**Where the book's own numbers do not add up, the sheet keeps to the sums and
says so.** Three stat blocks print a bonus that their score and Proficiency
Bonus do not give (the Giant Frog's and the Shambling Mound's Stealth, the
Young White Dragon's Intelligence saving throw). The book's text is kept as
printed (R5); the sheet made from it follows the rule, and a line under the
lookup says both numbers. Five summoned creatures have no Proficiency Bonus
of their own, taking that of whoever called them up; their sheet starts at +2
and says so.

The unit tests make a sheet from every one of the 336 stat blocks and check
that each saving throw and skill then rolls the number the book prints, apart
from those three.

Not taken over, because Light has no use for them: Armor Class, Hit Points,
Speed, senses, attacks and everything else a stat block holds.
