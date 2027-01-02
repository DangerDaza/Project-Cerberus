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
  checks and conditions (R9 to R17), and the fuller position of the same
  switch keeps Hit Points (R22 to R25). What Full still lacks is listed in
  R26.
- **Telling the narrator what a rule says.** The narrator is told how a roll
  came out. No passage of the rule book goes into a prompt.
- **A second try with a real AI.** Light (R9 to R17) has been played once with
  a real AI, by its own test, and passed (R18). That is one story with one
  narrator. Tools (R20) and a sheet started from a class (R21) were not part
  of that run and have been played with the scripted stand-in only. Full has
  been played once too, one fight by its own test, and passed (R32).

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
  skills and saving throws they are proficient in, any skill they have
  Expertise in (R19), and the tools they are proficient with (R20). Someone
  with no sheet rolls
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

**Changed by R152:** outside a fight there is no card to wave away any more.
The app makes the roll at once and the narrator goes on from it. What follows
here holds for both.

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
often or not at all. In the one real run (R18) it did neither.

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
- Light has been tried with a real AI once, and passed (R18). Tools and a
  sheet started from a class have not.
- A sheet can be started from a class, a level, a background and a species
  (R21), as far as Light goes: scores and proficiencies. Hit Points, spells
  and the features of a class that change a roll in other ways belong to the
  fuller way of playing.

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

**The one real run, 25 December 2026: passed.** The owner said yes to one
run. It was played from a copy of the code beside the running app, with the
narrator the app is set up with and four judges. What it counted:

| What | Count | The bar |
| --- | --- | --- |
| Uncertain attempts where it stopped and asked for a roll | 10 of 11 | at least two thirds |
| Plain moments where it asked for one | 0 of 10 | at most 1 |
| Replies that were a request and not a word more | 0 | counted only |
| Requests that could not be made into a roll | 0 | counted only |
| Anything of the dice left in the story | 0 | none |
| Rolls made, and how many succeeded | 13, 7 | at least 6, both ways seen |
| Rolls whose result was in front of the narrator | 13 of 13 | |
| Rolls written as the dice gave them | 13 of 13 | none contradicted |
| Requests that had left the attempt undecided | 10 of 10 | at most 1 that had not |
| Requests for a roll that suits the moment | 10 of 10 | at most 2 that do not |

The four judges gave the same mark on all 33 things they read, so there was
no tie to settle. It rated eight of its requests at a difficulty of 15 and
two at 20, and asked for one roll on behalf of someone other than the
player's character. The story took five minutes and no request failed.

What this does and does not show. It is one story of 24 turns with one
narrator: it shows that a real narrator can ask, wait and follow, not that it
always will. The one uncertain attempt it wrote without asking is within the
bar and was not read further. The bars were a first guess and this run gives
no reason to move them. The replies of the run are kept with the copy it was
played from and were not read by anyone but the judges. The run played the
code as it stood before tools (R20) and a sheet from a class (R21) were
brought into this branch, so a roll with a tool has not been asked for by a
real narrator; the test now tells the judges which tool a roll was made with.

**A second question for the same story: one sentence, with and without.**
The narrator's rules, which every world shares, read a roll by its die: "On a
twenty-sided die 10 is ordinary, 15 is good, 5 is poor." A world played by the
rule book reads a roll by its result and by nothing else. The two part when a
strong hand succeeds on a 4, or a weak one fails on a 16. The test above could
never show whether that does harm, because it only throws a 1 or a 20, where
they agree. `npm run dice-test` plays the story twice with the same narrator,
once as the rules are and once without the sentence, with sheets and dice that
make the two part on every roll the stand-in asks for (14 of 14; how many it
will be with a real narrator depends on how hard it rates things, and fewer
than six in either run gives no verdict). The judges mark only whether each
reply wrote the outcome the dice gave. Leaving the sentence out does no harm
when no more results are missed without it than with it, counting every mark
the judges were split on against it. The run changes nobody's rules: the
shortened ones are in force in the test's own process, and only for the second
story. What would follow from "no harm" is to leave the sentence out in worlds
played by the rule book, and only there: a plain roll in any other world still
needs it. That is not done, and waits on the owner. The code is
`src/server/tools/dice-line.ts`.

**It has been played once with a real AI** (25 December 2026, after its dry
run), with the narrator the app is set up with and four judges:

| What | With the sentence | Without it |
| --- | --- | --- |
| Requests to the narrator that held the sentence | 35 of 35 | 0 of 35 |
| Rolls made and answered | 13 | 13 |
| Of those, a success below 10 or a failure above it (at least 6) | 13 | 12 |
| Of those, a success on 5 or less, a failure on 15 or more | 8 | 8 |
| Rolls written as the dice gave them | 13 of 13 | 13 of 13 |
| Uncertain attempts where it asked for a roll | 10 of 11 | 10 of 11 |
| Plain moments where it asked for one | 0 | 0 |
| Turns where words of the game were in the story | 0 | 0 |

The four judges gave the same mark on all 26 rolls. The two stories took nine
minutes and $1.19, the marking not counted, and every reply was written.

What this does and does not show. Leaving the sentence out did no harm here,
and neither did keeping it: even where it says the opposite of the result, the
narrator followed the result. So there is little to gain either way. Leaving
it out would take away a contradiction and about 15 tokens, and would mend
nothing that was seen to go wrong. It is one story each way with one narrator,
where a difference of one or two rolls could have been chance, and a weaker
narrator might not do as well.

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
Speed, senses, attacks and everything else a stat block holds. The one piece
of gear that counts is a tool (R20).

## R20. Tools

Picking a lock, forging a seal, playing for a room: the book gives these a
rule of their own, and a story told in words is full of them. So a check can
now be made with a tool.

**The rule is the book's, word for word in what it does**
(equipment/tools/tool-proficiency): someone proficient with a tool adds their
Proficiency Bonus to any ability check made with it, and if they are also
proficient in the skill used with that check they have Advantage on it too.
The bonus is still added once only (the book: it "can't be added to a die
roll or another number more than once"), and Expertise in the skill still
counts it twice. That Advantage cancels against a Disadvantage like any
other. A saving throw has no tool.

**The tools are the book's thirty-seven.** Seventeen artisan's tools, six
kits and tools (Disguise Kit, Forgery Kit, Herbalism Kit, Navigator's Tools,
Poisoner's Kit, Thieves' Tools), four gaming sets and ten musical
instruments. The book says of a Gaming Set and a Musical Instrument that each
variant "requires a separate proficiency", so each variant is a tool of its
own here: someone who plays the lute is not thereby good with bagpipes. Each
tool carries the ability the book lists for it, and picking a tool in the
Check panel picks that ability, which can then be changed. A unit test reads
the tools and their abilities out of the book's data and compares them with
the list in the code.

**Where a tool shows.** On a sheet, in a list that stays folded until asked
for, because thirty-seven boxes are many for the two or three a person has. In
the Check panel, beside the skill. In the roll's line in the story and in
what the narrator reads: "Dexterity (Sleight of Hand) with Thieves' Tools". In
the narrator's request for a roll, as `tool="Thieves' Tools"`; a request with
a tool is answered with that tool whatever the screen sends, and a request
without one is never answered with one. A tool the book does not have, named
by the narrator, is no tool: the roll is then the plain check, as with a
skill the book does not have.

**From a stat block.** The book says "a monster has proficiency with any tool
in its stat block". A stat block lists its tools among its gear, so a sheet
filled from one (R19) ticks them. In this book that is the Spy and its
Thieves' Tools, and no other.

Not built: what the book lets a tool craft, and its list of things a tool can
do with their own difficulties ("Pick a lock (DC 15)"). The player or the
narrator still says how hard a thing is.

## R21. A sheet started the way the book makes a character

A stat block (R19) suits a guard or a wolf. A person the story is about is
better made the way the book makes a character: a class, a level, a
background, a species. On a person's sheet, its class and level (R40; a
folded line, "Or start from a class", until then) take
those four and fill the boxes.

**Only what the book gives for certain is filled in.**

- The scores are the book's Standard Array as it suggests a class places it
  (the Standard Array by Class table).
- The Proficiency Bonus is the one the Character Advancement table gives the
  level.
- The saving throws are the class's two, with those a class gains later: all
  six for a Monk from level 14, Wisdom and Charisma for a Rogue from level 15.
- The skills are the background's two.
- The tools are those a class or a background names (a Rogue's and a
  Criminal's Thieves' Tools, a Druid's Herbalism Kit, an Acolyte's
  Calligrapher's Supplies).

**What the book leaves to the player is said, not guessed.** A class chooses
its skills from a list, Expertise goes where the player puts it, a Bard picks
three instruments, a background raises three scores one of two ways, an Elf
has one of three skills and a Human any one. Each of these comes back as one
line under the lookup ("A Rogue of level 6 chooses 4 skills from ..."), and
the boxes stay open for it. Ticking four skills at random would look finished
and be wrong. The same holds for Ability Score Improvements: the line says
how many the class has had by that level, and the scores are raised by hand.

**Where the numbers come from.** What a class gives is printed in the book as
text ("Choose 2: Athletics, Insight, or Religion") and is read from that text,
never retyped. The few things the book says only inside a feature's
paragraphs (where Expertise comes, the later saving throws, a Barbarian's
extra skill at level 3, the levels of Ability Score Improvements) are written
out in `src/shared/rulebook-character.ts`, each with the section it comes
from. The unit tests hold every one of them against the book's words, read
each class's improvement levels out of the book and compare, and search every
class feature in the book for a gift of proficiency or Expertise to make sure
none was left out. They also make a sheet for every class at every level with
every background and check that the app takes it as it is.

Nothing is kept of the class, the level or the rest once the boxes are
filled: a Light sheet has no place for them, and a sheet that claimed to be
"a level 6 Rogue" would promise features Light does not have.

Not built: Hit Points, spells, and class features that change a roll in other
ways (a Bard's Jack of All Trades, a Rogue's Reliable Talent, a Barbarian's
Rage). The last line under the lookup says so.

## R22. Full: a third position on the switch, and what a fight needs on a sheet

The switch of R9 has a third position, "By the rule book: Full". Full is
everything Light is, with the parts of the book that Light leaves out added
one at a time. It is an option on a world like Light, never where a world
starts, and a world moved back to Light or off loses nothing: the sheets and
the story keep what Full wrote, and it is simply not used. Once built it was
read against the book a second time; what that found is R34, in
[rulebook-check.md](rulebook-check.md).

In Full a sheet has a second part, "In a fight":

- **Hit Points**, the number they have when uninjured.
- **Armor Class**. A helper works it out from the book's armour table and
  their Dexterity ("Chain Shirt: 13 + Dex modifier (max 2)", a Shield's +2),
  and only the number is kept. (Since R71 the sheet keeps what is worn as
  well, and the app counts what it costs.)
- **Speed** and the **Initiative** bonus.
- The damage types they **resist**, are **immune** to, or are **vulnerable**
  to, out of the book's thirteen.
- Whether at 0 Hit Points they **fall unconscious and make Death Saving
  Throws**, as a character does, where a monster would die (R24).

Someone with no sheet, or a Light sheet, is the book's ordinary person: the
Commoner's 4 Hit Points and 30 feet, and the Armor Class and Initiative their
own Dexterity gives ("Base AC = 10 + the creature's Dexterity modifier").

**From a stat block.** "Take the numbers from the rule book" (R19) now takes
the stat block's Armor Class, Hit Points, Initiative, walking speed and its
Resistances, Immunities and Vulnerabilities as printed. Five creatures that a
spell calls up have numbers that depend on the spell or its caster (Animated
Object, Avatar of Death, Draconic Spirit, Giant Insect, Otherworldly Steed);
the sheet starts at the lowest the line allows and says so. Four stat blocks
print no Initiative and get their Dexterity modifier, with a note. A line
such as "Poison; Exhaustion, Poisoned" names damage types and conditions
together; only the damage types are taken.

**From a class.** A sheet's class and level (R21, R40) work out Hit Points the way
the book does with fixed numbers: the Level 1 Hit Points by Class table plus
the Constitution modifier, then the Fixed Hit Points by Class table plus the
Constitution modifier for each level after. Armor Class is 10 plus the
Dexterity modifier, with Constitution on top for a Barbarian and Wisdom for a
Monk (their level 1 Unarmored Defense), speed is the species', and the tick
for Death Saving Throws is on, because this is how the book makes a
character. Each of those comes with a line saying what was worked out and
what to change if they wear armour or took the average another way.

The plan's test for this step was 24 characters worked by hand, twelve classes
at levels 1 and 5. They are in `tests/unit/rulebook-full.test.ts` with the
sums beside them, next to tests that read both Hit Point tables, the armour
table, every class's Hit Point Die and all 336 stat blocks out of the book
and compare.

## R23. Hit Points are read back from the story, not kept beside it

Nothing about Hit Points is stored anywhere but in the story. Each thing that
happens to someone (damage, healing, Temporary Hit Points, a Death Saving
Throw, first aid, dying, coming back) is a line of dice in the story, like a
check (R11), and carries what happened as data. How someone stands now is
worked out by reading those lines in order from the story as it stands
(`standingOf` in `src/shared/rulebook-full.ts`).

That is the whole reason Undo, a reply written again and a story cut back all
work with no code of their own: take a line out of the story and the Hit
Points are what they were before it. It also means a world file made in Full
opens in an older Cerberus, which sees plain dice lines.

Each line carries what it needs to be read alone: the Hit Point maximum at
that moment and what reaching 0 meant for that person then. So a sheet changed
later does not rewrite what already happened; it only caps what they have now.

Hit Points belong to a story. Another story in the same world starts everyone
uninjured.

The rules are the book's, each held against its sentence by a test: damage
takes Temporary Hit Points first, which never add together and are not
healing; healing never goes above the maximum; Resistance halves rounding
down, then Vulnerability doubles, in that order; Immunity takes none.
"Bloodied" is half or fewer.

"Hit Points" under the line you write on opens a screen (R90): a line for each
person in the scene with their number, then what happens to one of them.
This is doing it by hand. Attacks that roll and deal the damage themselves
are the next piece.

## R24. Falling, dying, and why your own character is spared

At 0 Hit Points the book has two answers. A monster "dies the instant it
drops to 0 Hit Points, although a Game Master can ignore this rule for an
individual monster and treat it like a character". A character falls
Unconscious and makes Death Saving Throws: a d20, 10 or more succeeds, three
of either settles it, a 1 counts as two failures, a 20 brings them round with
1 Hit Point; damage while down is a failure, two from a Critical Hit; damage
left over that reaches their maximum kills outright. All of it is built as
written. An attacker may also knock someone out instead (they stay at 1 Hit
Point, unconscious), and first aid makes a dying person Stable.

So everyone but your own character dies at 0, unless their sheet has the tick
that treats them like a character.

**Your own character is never killed by a die unless the world says so.**
The switch has a second tick in Full, "The dice may kill your own character",
and it starts off. With it off, wherever the book says they die (a third
failed Death Saving Throw, massive damage) they are left unconscious at 0 and
no longer dying, and the story goes on from there. The line in the story says
so, and the panel marks that the dice would have killed them. Being beaten
still costs something: they are out of the scene until healed.

This is not the book's rule. It is there because this app is a story first,
and a story ended by one bad roll that nobody chose is the opposite of what
the owner asked the rule book for ("an option", "not the base line"). It was
chosen without them and is one tick to change.

The app's die makes every Death Saving Throw. Neither the narrator nor the
browser rolls.

## R25. The narrator is told who is hurt, in words and never in numbers

Rule one of the plan: code decides, the narrator describes. In Full the
narrator is given three things.

- In the standing part of its instructions, a short passage on what hurt,
  down and dead mean, and that it never decides a wound, a fall, a death or a
  healing by itself.
- Each line of dice, in words. "Sam takes Slashing damage: a grave hurt. Sam
  is now Bloodied: badly hurt." How hard the blow was is said against what
  they have when uninjured (light, hard, grave), and there is no number of
  Hit Points in it. The only number a line may hold is the face of a Death
  Saving Throw's d20.
- Before each reply, a block naming everyone in the scene who is not unhurt:
  hurt, badly hurt, knocked out, down and dying, down and no longer dying, or
  dead. Nobody is named while everyone is unhurt, and the block is sent for
  that reply only.

The numbers are for the player: the screen writes them beside each line and
in the panel.

Why no numbers: a narrator given "11 of 24" writes "you have 11 Hit Points
left" sooner or later, and the book's own advice is that Hit Points are not
spoken of in the fiction. Words also cost less of the prompt. A dead person
is listed for as long as they are in the scene, which is what keeps a
narrator from having them act; whether a real AI holds to that is one of the
things Full's real-AI check has to count.

## R26. Full: chosen without the owner, and what is not there yet

Full was begun on the night of 25 December on the project owner's word to make
as much progress as possible and not to stop to ask. Each of these was
chosen without them and is one small place in the code:

1. Your own character is spared by the dice unless the world's tick says
   otherwise (`rulebook_death`, R24).
2. Everyone else dies at 0 unless their sheet has the tick for Death Saving
   Throws (`deathSaves`). A sheet started from a class has it on; one taken
   from a stat block has it off.
3. Hit Points belong to a story, not to the world (R23).
4. The narrator gets words, never numbers (R25).
5. Being down is read from the story's lines and is not a condition card.
6. Someone with no sheet has the Commoner's 4 Hit Points.
7. A class's Hit Points use the book's fixed number per level, not a roll.
8. An attack on a sheet keeps the numbers it was given (R27). Change a score
   and an attack worked out from it has to be added again.
9. A Finesse weapon uses the better of Strength and Dexterity. The book lets
   the wielder choose; nobody chooses the worse.
10. What an attack does besides its damage (the Wolf's bite knocking someone
    Prone, a poison's saving throw) is shown to the player beside the line and
    is not played by the app, nor told to the narrator.
11. The narrator is given an attack's d20, bonus and the Armor Class it was
    rolled against, as it is given a check's numbers, and still never a number
    of Hit Points.
12. Someone who is down counts as Unconscious for an attack made on them,
    though being down is not a condition card (item 5).
13. A tie in Initiative is settled by the app, the same way every time: the
    higher Initiative bonus, then your own character, then the order they
    were named in (R28). The book leaves a tie to the people at the table.
14. A fight has two sides, with you and against you. It is used for one
    thing only: whom someone the app plays goes for.
15. Someone the app plays makes one attack on their turn, the first on their
    sheet, at whoever on the other side struck them last, or else the first of
    that side still standing. It does not move them, makes the whole of a
    stat block's Multiattack (R58). Your own character is never played.
16. A fight ends when you end it, when one of the last two leaves it, or when
    a new scene begins. The app does not decide that one side has lost.
17. A turn is not counted out: the app does not hold anyone to one action, a
    bonus action, a reaction or their speed.
18. A Frightened person rolls Initiative with Disadvantage: what they fear is
    taken to be in sight when a fight starts.
19. What the app rolls for a spell is read from the spell's own sentences,
    and only where they follow one of the book's regular forms (R29). For
    the other 184 of the 339 spells it spends the slot, rolls nothing, and
    gives the narrator the spell's text.
20. A new scene ends everyone's Concentration. The app cannot tell how much
    time a scene break covers, and most Concentration lasts up to a minute
    or an hour.
21. One casting, one line. A spell that makes several attacks (Scorching
    Ray's three rays, Eldritch Blast's beams at higher levels) rolls one for
    each target ticked; "It is already cast: only roll it again" rolls the
    others without spending anything. (Since R73 every ray and beam is
    rolled in the one casting, shared out among those named: pick 259.)
22. The narrator is given a spell's text from the rule book, with the lines
    about spell slots left out, for the reply after the casting and for as
    long as someone concentrates on it. It is told never to quote it.
23. A spell attack takes no cover, range or closeness from the panel. "How
    the moment leans" stands for all of them.
24. Giving someone the Incapacitated condition does not end their
    Concentration by itself (falling to 0 Hit Points does). "Stop
    concentrating" ends it by hand.
25. A stat block's cantrips are cast at caster level 1, since a stat block
    states no level for them. The level box on the sheet changes it.
26. The *Rest* screen takes a rest as finished. One that the story breaks, and
    the 16 hours between two Long Rests, are R177.
27. In a Short Rest the app stops spending someone's Hit Point Dice as soon
    as they are at full Hit Points. The book lets you decide after each roll,
    and no die is wasted this way.
28. A Long Rest ends Concentration for those who take it: the book says a
    sleeper is Unconscious, and that ends it.
29. A Long Rest did not take a level of Exhaustion off by itself: a
    condition is a card kept apart from the story's lines, so Undo could not
    put the level back, and the rest's line named the card for the player
    to change. Since R125 the rest changes the card itself, and Undo gives
    the level back.
30. A sheet holds Hit Point Dice of one size. Someone with levels in two
    classes is given the one they have more of.
31. Only features that are always on are on a sheet. One that is spent,
    switched on or chosen in the moment (Rage, Second Wind, Bardic
    Inspiration, Lucky) is yours and the narrator's to tell, with "How the
    moment leans".
32. The Aura of Protection helps the Paladin's own saving throws. Whether an
    ally stands within 10 feet is a matter of where people are, which the app
    does not keep: for an ally, add the bonus by hand or ask for Advantage.
    (Since R95 the player says who stands in it, and the app adds it: pick
    511.)
33. Magic Resistance gives Advantage on a saving throw the app rolls for a
    spell cast from "Cast". A saving throw asked for from "Check" is against
    whatever you say it is, so there you tick Advantage yourself.
34. Luck always rolls a 1 again. The book says "you can", and there is no
    case in which keeping a 1 is the better choice, so the app does not ask.
35. A Fighter's sheet started from the class gets none of the Champion's
    features ticked: a subclass is a choice. The sheet's notes name the ones
    to tick.
36. A Dwarf's sheet started from a class gets Resistance to Poison and one
    more Hit Point for each level. The other half of Dwarven Resilience,
    Advantage on saving throws against the Poisoned condition, depends on
    what a saving throw is against: since R55 the app knows that.
37. Full's test for a real narrator (R32) is one short fight and not a long
    story: twelve turns, 13 replies. Its story, its bars for a pass, and that
    a narrator's own request for a roll is turned down during it, are first
    guesses made before any real run.
38. Opponents from the rule book (R33) were built as an extra, on a branch of
    their own, after a search for what players of this game with an AI
    narrator miss most. The two things said most often were that the AI goes
    easy on the player and that it makes numbers up. A step-by-step way to
    make a character, and features that are spent and come back with a rest,
    were weighed and left for later.
39. It has no switch of its own. It is one folded part of the Fight panel,
    which only a world played the Full way has, and it does nothing until it
    is opened and pressed. Nothing of it is sent to any AI.
40. A party of mixed levels is read by adding up each character's own row of
    the book's table. The book says to multiply one row by the number of
    characters, which is the same sum when the levels are the same.
41. A character's level is the number of Hit Point Dice on their sheet (R30).
    Someone whose sheet has a Challenge Rating has no level, so an ally taken
    from a stat block is named as left out of the budget. Someone against you
    with no Challenge Rating is named as left out of the total.
42. The book's warning about a powerful creature is held against the lowest
    level among the characters with you.
43. A stat block's XP in its lair (27 stat blocks have one) is not used. A
    sheet takes the first XP of the Challenge line, and the box can be typed
    over.
44. The Archmage's stat block prints 8,000 XP at Challenge Rating 12, where
    the book's own table gives 8,400. It is the only one of 331 that differs.
    A sheet keeps what the stat block prints; a rating picked by hand gets
    the table's number.
45. An opponent brought in is a person of the world like any other, named by
    the stat block ("Bandit", "Bandit 2"). They are not tidied away when the
    fight ends. Where they came from is written in the player's own notes on
    them, which no AI is sent, and the narrator is given one line of plain
    words about them ("A bandit: medium or small humanoid.").
46. The reading changes nothing. It refuses no fight and makes none easier or
    harder. It is words for the player to read before they press.
47. Making a character step by step (R35) was built as a second extra, on a
    branch of its own, after the coordinator's note. Nobody asked for it by
    name. It has no switch of its own: it is one more button under "start
    from a class", and it does nothing until pressed. It sits on the second
    reading of Full (R34), so a Criminal's Alert and the notes that reading
    added are the same sentences here.
48. Dice are not rolled for scores. The book's third way ("Roll four d6s and
    record the total of the highest three dice") is done at the table and
    typed in, from 3 to 18. A score that some other house rule made is typed
    in the same way; the app only checks the range.
49. Point Cost may be underspent. The book gives 27 points and does not say
    they must all go.
50. An Ability Score Improvement traded for another feat is left unplaced.
    The maker knows the one feat whose effect is a number on a sheet at the
    start (Alert, through R34); every other feat stays a line to play by
    hand. A Human's extra Origin feat is chosen since R59. Changed in R185:
    every feat of the book can be taken with a level.
51. Starting equipment is one of the book's lettered choices for the class
    and one for the background. Buying equipment with the gold of the last
    choice is left to the player: the sheet then gets no armour and no
    attack, and says so. Of what is carried, the sheet keeps the armour, the
    Shield and the weapons, because those are numbers a fight uses. The rest
    is named once in the notes, and starts their belongings (R45).
52. Armour is taken as worn whether or not the class is trained with it. No
    class's own starting equipment hands it armour it lacks training for, so
    the question only comes up for armour typed in later by hand.
53. A weapon held in two lots (a Rogue's two Daggers and a Criminal's two)
    is one attack. Ammunition is not counted.
54. A Monk's weapons and Unarmed Strike are written with Martial Arts in
    them: the better of Strength and Dexterity, and the Martial Arts die
    where it is more than the weapon's own. The book makes both a choice
    ("You can"); the maker takes the better number, and the attack's words
    say that it holds only with no armour and no Shield.
55. A Barbarian's and a Monk's last feature (two scores up by 4, to 25 at
    most) is added by the maker, because nothing in it is a choice.
56. Spells: every class that casts is treated as picking so many cantrips
    and so many prepared spells from its own list, by the Cantrips and
    Prepared Spells columns of its Features table. A Wizard's spellbook
    (which holds more than is prepared; kept since R77), a Cleric's or Druid's or Paladin's
    always-prepared spells from a subclass, a Warlock's Eldritch Invocations
    and the spells a species or a feat adds are not there. Add them under
    Spellcasting by hand.
57. Of the Fighter's subclasses the maker offers the Champion, the one the
    rule book prints. No other class's subclass is asked for.
58. A choice not made is not a fault. The sheet can be taken with choices
    open, and each open one becomes a line at the top of the notes. A choice
    that goes against the book is named and the sheet cannot be taken until
    it is put right.

59. Experience and going up a level (R36), and species a world makes for
    itself (R37), were built on 26 December, after the owner said they
    wanted to start a character at level 1, do jobs, go up in level, and
    play species the rule book does not hold. How each works was chosen
    without them. Neither has a switch of its own: each shows only in a
    world with the rule book on, and does nothing until pressed.
60. Experience is a number on the sheet, not something saved in the story.
    No new kind of thing is kept in a story for it, so Undo does not take
    experience back. An award is taken back by typing the same number below
    0. What was added during a story is kept beside it as a short list, for
    the player to read.
61. From the play screen only the person you play gains experience. Every
    sheet has the Experience Points box, so a companion's is typed there.
62. A job done is counted as one fight of the book's "XP Budget per
    Character" for the character's level: low for an easy job, moderate for
    a job, high for a hard one (50, 75 and 100 at level 1). The book gives
    experience for what is overcome and prints no table for a job; this is
    the nearest number it does print. Any other number can be typed.
63. Opponents who are down are worth the XP of their Challenge Rating, each
    of them once in a story. An opponent is someone who stood against the
    player in a fight of the story, or someone in the scene whose sheet has
    a Challenge Rating and who never stood beside the player in one. Down
    is dead, out, or at 0 Hit Points and stable. The sum is shared equally,
    rounded down, between everyone on the player's side of the latest
    fight; the number it is shared between can be changed before it is
    taken. Someone whose sheet has no Challenge Rating is named with no
    number, and what they were worth is typed.
64. The narrator is told nothing of experience, and it awards none. A test
    reads the whole request. What it is told of a level is one line of
    words about who someone is (R44, picks 106 to 109), never how far the
    next level is. A table that goes up by milestones types the number the
    next level takes into the box, which the sheet says beside it.
65. A level is gained one at a time, and only with the Experience Points
    the book's Character Advancement table asks for. Level 20 is the last.
66. Hit Points at a new level are the book's fixed number for the class
    unless the die rolled at the table is typed in (at least 1 with the
    Constitution modifier, as the book has it). The app does not roll it.
67. The higher level is laid over the sheet as it stands, never written in
    its place. A number moves by the difference between the two levels, so
    Hit Points raised by hand stay raised. A list gains what the level adds
    and loses only what the level takes away. An attack the steps wrote is
    worked out again only while it still reads as the steps wrote it; one
    changed by hand is named and left alone.
68. A sheet filled by "Fill the sheet", or one that was only told what it
    is, keeps no choices. Going up a level then moves what the book gives
    for certain (the Proficiency Bonus, Hit Points, Hit Point Dice, spell
    slots, saving throws, the features that are always on) and hands the
    rest back as lines to do by hand, as "Fill the sheet" always has.
69. One class, until R205: a level can now be taken in a second class (the
    book's Multiclassing), by the rules told there.
70. A species of a world plays, for the rules, as one of the book's nine
    or as none of them. Traits of its own are words on the sheet's notes
    and the app plays none of them. What a species looks like belongs in
    the person's own description and the world's lore, which is what the
    narrator reads; the words typed on the Rule book page are for the
    player, and are not sent.
71. The app ships no species of its own. A world keeps at most 40.
72. A species taken off a world's list leaves every sheet made as one as
    it is. Such a sheet still goes up a level, worked out without the
    species, and says so.

Fully playable classes (R38 to R42):

73. Levels 1 to 5 first, for all twelve classes. Every feature of those
    levels is in the app with how it is played. The features of level 6 and
    above are on the sheet as lines, as before, until they are built.
74. One subclass a class: the one the rule book prints (Path of the
    Berserker, College of Lore, Life Domain, Circle of the Land, Champion,
    Warrior of the Open Hand, Oath of Devotion, Hunter, Thief, Draconic
    Sorcery, Fiend Patron, Evoker). It is a tick, since there is one to
    choose. This replaces pick 57 and the Champion's line of pick 69.
75. Every feature is sorted into what the app does with it, and the sheet
    says which: on the sheet (worked into its numbers), in a roll (applied
    by the app), counted (used under Features), a choice (asked in the
    steps), spells, yours (the player says or ticks it), or for the story.
    Nothing is left unnamed.
76. Using a feature is a line of dice in the story, like an attack or a
    spell, with a `use` beside its numbers. No new kind of event is saved,
    so an older Cerberus still opens the story.
77. What is left of a feature is read back from the story's lines, never
    kept beside them. Undo therefore takes a use back, and a rest that is
    undone takes back what it restored.
78. What is switched on (Rage, Innate Sorcery, Sacred Weapon, Wild Shape)
    ends with the fight, a rest or a new scene, or when the player ends it.
    The book's shorter clocks (a minute, ten minutes) are not counted: the
    app keeps no rounds outside a fight. Since R61 a Rage in a fight ends by
    the book: after a turn in which nothing kept it up. Since R75 the hours
    of a Wild Shape are counted (pick 290).
79. A feature that asks a saving throw of someone rolls it in the same line,
    with everything a saving throw has (their conditions, their features).
    A condition that follows (Stunned, Frightened) is said, and giving the
    card is the player's, as with a spell.
80. Class and level are on the character's own page, and the sheet opens
    on them. The loose boxes are behind "Change the numbers by hand". The
    world's Rule book page no longer lists sheets; it says where they are.
81. A sheet filled in one press ("Fill the sheet") takes no subclass and
    none of the class's own choices, and says so in a line each. The steps
    ask them. A choice is never guessed.
82. Weapon Mastery: the kinds of weapon are chosen, and what the property
    does is written on that attack. The app has it
    happen (R54).
83. Fighting Style: Archery and Defense are worked into the sheet's
    numbers. Great Weapon Fighting (a 1 or 2 on a damage die counts as 3)
    and Two-Weapon Fighting were the player's to call, and the app plays
    both now (R54, R60).
84. A spell a class always has prepared is put on the sheet by the steps
    and counts against nothing. One with castings that cost no spell slot
    (Divine Smite, Find Steed, Hunter's Mark) keeps that number on the
    spell, and the Cast panel spends those first unless "Spend a spell slot
    instead" is ticked. They come back with a Long Rest.
85. An invocation that gives a spell puts the spell on the sheet, cast
    without a slot. Every other invocation is words on the sheet. Pact of
    the Blade's weapon and Pact of the Tome's spells were added by hand;
    since R87 the steps ask for them.
86. What a class adds to a hit is a tick on the Attack panel, because each
    turns on something the app cannot see outside a fight (an ally beside the
    target for Sneak Attack). Since R60 a tick is held to what the app can see:
    once a turn, the right weapon, a Reckless Attack before Frenzy, and Rage
    Damage by the weapon's ability. What costs nothing starts ticked: Rage
    Damage for a blow by hand, Sacred Weapon and, since R216, whatever is once
    a turn, with a Sneak Attack only while a fight is on.
87. A tick that is sent for someone whose class does not give it is left
    out without a word, so a request cannot give anyone what their class
    does not.
88. Divine Smite is cast from the Cast panel after a hit and its damage is
    dealt from "Hit Points". It is not joined to the attack's own line.
    (Since R134 the app holds it to the hit and rolls its damage.)
89. Wild Shape gives the Temporary Hit Points and tells the narrator what
    they have become. The Beast's numbers are in its stat block in the rule
    book, and using them is the player's. (Since R75 the app plays the
    Beast's numbers for as long as the form lasts: picks 284 to 295.)
90. A Wizard's spellbook is not kept: the app keeps the prepared spells.
    (Since R77 the spellbook is kept on the sheet, and the prepared spells
    are chosen from it: picks 306 to 319.)
91. A casting that a feature gives without a spell slot, of a spell chosen
    at the moment (Divine Intervention, a Land Druid's Natural Recovery,
    a Wizard's Signature Spells), is a use under Features that adds one
    spell slot of the right level. The spell is then cast from the Cast
    panel with it. Nothing new is kept for it, and Undo takes it back.
    (Since R150 and R151 the casting itself is without a slot, and there is
    no slot to give: picks 1018 to 1029.)
92. A Warlock's Mystic Arcanum spells are on the sheet as cast once a day,
    and a Wizard's Spell Mastery spells as cast at will. Casting a mastered
    spell at a higher level with a spell slot is by hand.
93. A saving throw made again (Indomitable, a Monk's Disciplined Survivor)
    is a use that asks which saving throw failed and its DC, and rolls it
    again in the same line. The app cannot know which roll in the story it
    replaces, so what the first failure did is undone by hand. (Since R72
    the app offers both at the saving throw that failed and makes that
    very roll again, pick 250; and since R76 a world's own subclass's.)
94. Relentless Rage is the one use open to someone at 0 Hit Points. Its DC
    is counted from its own uses in the story and is not shown as a line
    among what is left; a Short or a Long Rest clears it.
95. A Fiend Warlock's Fiendish Resilience and a Monk's Superior Defense are
    switched on under Features and halve damage wherever it is dealt, as a
    Barbarian's Rage does. Nature's Ward and Elemental Affinity, which
    follow a choice of the steps, are written into the sheet's Resistances.
96. A tick on the Attack panel that deals a damage type of the player's
    choosing (Divine Strike, Primal Strike) carries a short list beside it.
    Choosing a type does not tick it.
97. A Rogue's later Cunning Strike effects are ticks that each cost Sneak
    Attack dice. One that no longer fits, by dice or by the number of
    effects, is left out with a line saying why, and the attack is still
    rolled. The saving throw an effect asks is a use under Features.
98. Hunter's Mark's damage is a tick offered only while the Ranger is
    concentrating on Hunter's Mark. Which creature is marked is the
    player's to know: the tick says "against the creature they marked".
    (Since R73 the app knows whom the mark is on and adds the damage by
    itself; the tick is left only in a story whose casting was made before
    that.)
99. Overchannel is a tick on the Cast panel, never on by itself, and comes
    off after each casting. What it costs from the second time is rolled
    and dealt in the casting's own line, and ignores Resistance and
    Immunity as the book says.
100. What a casting does to its caster (Blessed Healer's Hit Points,
    Overchannel's damage and the Concentration saving throw that follows)
    rides beside the casting's own line. No new kind of line is saved.
101. A Champion's Defy Death keeps both dice of the Advantage on the line,
    and an 18 or a 19 is kept as the 20 it counts as.
102. A Bard's Magical Secrets widens the list of spells offered from level
    10. The steps cannot tell which prepared spells are "new" at each
    level, so any of them may come from the three other lists.
103. Save never loses a class without a word (R44). What is chosen on a
    sheet's page and is not in its boxes yet (a class to fill the sheet
    from, the answers of the steps, what someone was only said to be, a
    level being gone up to) is put on the sheet by Save itself, as that
    part's own button would, and then saved. A line above Save says
    beforehand what it will do.
104. When something still stops it (a choice against the book, a level
    that is no number, a die that cannot be, the book still opening), Save
    keeps nothing and says so in the stopper's own words: "Nothing is
    saved yet." A sheet is never saved with the class left out.
105. A class chosen where it would fill anew a sheet that has numbers and
    no class is asked about once: the first Save keeps nothing and says
    what the second will replace. Nothing else asks twice.
106. The narrator is told what each person is by the rule book, in one
    line of words: class, level, the subclass once they have it, species
    and background, up to four weapons, the armour and Shield of the
    starting equipment they chose, and a caster's spells, twelve by name
    and the rest counted. It is told for the player's character and for
    everyone in the story's cast whose sheet names a class.
107. No number of the sheet is told but the level: no Hit Points, Armor
    Class, bonus, spell slot or Experience Points. The lines above say a
    level runs from 1 to 20, and never to write the number, the word
    "level", or a class or a spell as a word of the game.
108. The part stands right under the cast, with what is read again at the
    cached price. It changes only when a sheet or the cast does. The
    request keeps its three marks, and a test reads them.
109. Only what a sheet holds is told. What someone carries is told apart
    from this (R45). Armour is "what they set out in", read from the steps' kept answer,
    and a sheet filled in one press names none. A world played Light keeps
    no attacks or spells, and is told class, level, species and background
    only. A world that is not played by the rule book is told nothing.
110. Where spells are chosen, each has its heading in a line (school,
    casting time, range, duration) and "What it does", which opens the
    book's own words under it with the credit the book asks for. The
    words are asked for when wanted, one spell at a time.

What people carry, fights with company, and ending a scene (R45, R46):

111. Belongings are kept in worlds played by the rule book, Light and Full,
    and in no other. They are the person's, as experience is, and not a
    story's: every story of the world adds to the same pack.
112. What the narrator writes that changed hands is asked about and counts
    only on a yes. A no is not asked again for that reply.
113. Money is one sum, shown as GP, SP and CP. PP and EP are read and
    changed into it by the book's table.
114. Weight, containers, what is worn and what an item does are not kept.
    Something carried is a name and a count. Giving an attack or armour to
    a sheet is still done on the sheet.
115. Before the player says, someone is set on the side they last fought
    on; else against, with a Challenge Rating; else with you, with a class;
    else against.
116. The turn the app plays: a healing spell for a dying friend first; else
    an attack as many times as the class attacks, or a spell where one does
    more; a spell slot only where what is free would not be expected to
    bring the target down. It uses no Bonus Action and no class feature.
117. The end of a scene is offered when the story has come to another day,
    six hours or more after the scene began, once a reply was written in it.
    Nothing ends by itself.
118. A sheet's spells are chosen by hand from a list on a page of its own
    (R47), not from a box that suggests names: all 339 by spell level,
    cantrips first, by name within a level, each with its heading in a line
    and the first paragraph of the book's description. The whole description
    opens under a spell on request. The owner asked for it in so many words.
119. What is shown of a description is the book's first paragraph, word for
    word. Where that paragraph only leads into choices (eight spells end it
    on a colon), the choices follow. Nothing is shortened or reworded, and
    the credit stands under the list.
120. A spell too high for them is shown, greyed, and cannot be chosen. With
    a spell slot, "too high" is a level they have no slot of, Pact Magic
    included: the book casts a spell with a slot of its level or higher.
    The owner's own words read "you should be able to choose a lvl 9 spell
    at level 1"; it was read as "should not", after their earlier "You
    can't cast fireball with a level one slot", and the owner was told so.
    Were it meant as written, `spellReach` in
    `src/shared/rulebook-spell-list.ts` is the one place to change.
121. At will or by the day a spell spends no slot, so the slots say nothing.
    There the bar is the highest level of spell a caster of their "Level as
    a caster" casts by the book's own table, half that level rounded up. It
    lets a species' spell in at the level the book gives it (a level 2 spell
    at level 5) and keeps a level 9 spell from a level 1 sheet. This one is
    Claude's pick: the book has no such rule for a sheet made by hand. A
    stat block's sheet is filled by the app from what is printed and is not
    held to it; nor is a spell already on a sheet.
122. Someone made as a class is shown that class's own list first. Every
    class, any other class's list and a single spell level are each one
    choice away, since this is the part of a sheet where a table's own
    rulings go.
123. "Fill in from the story" (R49) is a button and has no switch in
    Settings. It does nothing until it is pressed, each press is one request
    to an AI, the words under it say so, and the story's Time and cost page
    counts each one on a line of its own. The owner asked for "an option for
    the AI to fill in the enemies based on the chat".
124. The AI asked is the note-taker's (its connection and model, or the
    narrator's when it has none of its own). Reading a passage for what it
    says is the note-taker's work.
125. The AI is handed the name of every stat block the book has and may use
    no other. A name that is not one of them is left out and told to the
    player, never guessed at: "Goblin" could be any of three stat blocks,
    and the player is one look-up from the right one.
126. It is told only what the player has been shown: the newest eight
    messages of the story, the name of the player's own character, and who
    is in the scene. Nothing sealed is sent, so nothing sealed can come
    back.
127. Its answer brings nobody in. It fills the panel's list, where every
    line can be changed or left out. Asked again, the lines it filled in
    before are replaced; a line picked by hand stays as it was set, and a
    stat block picked by hand is not filled in a second time.
128. It is asked for whoever the story has shown and no one else, and where
    the story gives no number, for the fewest its words allow. It is not
    asked to make the fight fair: the book's own reading of the fight is
    under the list for that.
129. A fight the narrator calls begins at once, with no question first. Undo
    takes it back, and the call then waits on a card that can begin it again
    or let it go.
130. Whoever the narrator names and the world does not have is made on the
    spot, with the stat block it gave in brackets, or the one their name is,
    or the nearest the book has to it, and a Bandit when nothing is near.
    Friends are never made up: only someone the world has stands beside you.
131. Each enemy's turn plays by itself about a second after the one before,
    and waits while something is being typed to the team.
132. At most two of the team answer, in one short line each, and one line to
    them holds 160 letters. Nothing in the book prices talk, so it costs
    nothing and does not end a turn.
133. Someone told whom to go for, who agrees, goes for them until they fall
    or somebody else is named.
134. The telling is two to four sentences. It stands for the fight in the
    story and in everything an AI reads, so what it leaves out is forgotten.
    The narrator does not write on by itself after it.
135. What the player reads of a roll and what the narrator reads are two
    things. The screen says what happened, and "Dice" at the end of the line
    opens the rest; the narrator's line is not shortened.
136. What the player tells the narrator in a fight is one AI request, and
    nothing of it is kept when the answer cannot be read or the turn does not
    hold it: half a move would be a story the dice do not know of.
137. The narrator says what a telling takes of the turn and which roll it
    needs; the app prices first aid, guarding and running as the action and a
    potion as the Bonus Action whatever was written.
138. Where someone stands is a few words the narrator gave. It counts as
    cover against ranged attacks, and is not a place on a map.
139. The extra attack of a Light weapon asks for another attack of the
    sheet: someone with a pair of daggers has both written there, as "Dagger"
    and "Second Dagger".
140. A mastery always happens: a push is a push of 10 feet, and Topple always
    asks for its saving throw. The size of a target is not looked at, because
    a sheet does not say it.
141. A sheet whose class has Weapon Mastery and never chose has it for the
    first weapons on it, as many kinds as the level gives.
142. Someone Topple laid down gets up as their own turn begins, for half their
    Speed.
143. Relentless Endurance happens by itself. The book says "you can drop to 1
    Hit Point instead", and as with a Halfling's Luck (pick 34) there is no
    case in which falling is the better choice, so the app does not ask.
144. What a class and a species give for certain is read onto every sheet each
    time it is read, and is never taken off one: a sheet made before the app
    knew a trait has it without being opened. What was ticked by hand stays.
145. What a roll is made to avoid or end is known four ways and never guessed:
    the narrator says so when it asks for the roll, a spell's own sentence
    says so, the class feature that asks the saving throw says so, or the
    player ticks it. The tick is shown only to someone whose sheet has a
    trait it matters for.
146. A spell is read as giving a condition only where its text says the
    target has it on a failed saving throw. A spell that words it another way
    (Hideous Laughter, Banishment) gives no edge, and the tick is there.
147. A world's own species plays, for these rules, as the book's species it is
    set to play as.
148. Large Form and Draconic Flight last 10 minutes: the app ends them with
    the scene or a rest, and has a line to end them sooner.
149. Retaliation can still be pressed once the Barbarian's own turn has begun,
    until they do anything else, because the enemies' turns pass quickly. It
    costs nothing of the new turn. Only a melee attack is taken to come from
    within 5 feet, and the answer is the first melee attack on their sheet.
150. Three-quarters cover is what lets someone hide. Darkness and fog count
    only when the narrator gives them as that. (Since R143 the fog and
    darkness of a spell the app keeps count too, for anybody.)
151. These uses are for a fight. Outside one a check is rolled as any other.
152. The list of weapon masteries opens on the weapons the class can choose.
    "Every weapon" shows the rest too, greyed, to read.
153. A sheet filled without the steps keeps its weapons too (`masteries` on
    what the sheet was made from).
154. The weapons someone has the mastery of change only after a Long Rest, in
    any story of the world. The book lets a Barbarian and a Fighter change one,
    and a Paladin, a Ranger and a Rogue all of them, and the app goes by that.
    A place still open is filled freely, so a sheet that never chose has its
    first choice whenever it likes. Making them anew from a class is a new
    start, and is free too.
155. What a species lets someone choose can be chosen or changed on the sheet
    at any time. Not since R84: what was never chosen can be, and what was
    chosen changes only as the book lets it.
156. A sheet that never chose has nothing of it: no gift, no breath, no
    lineage's spells. It says what is still to choose. The two exceptions are
    a spellcasting ability (the highest of the three counts) and a High Elf's
    cantrip (Prestidigitation, which the book gives).
157. A gift that goes with a hit is said before the roll, with a tick, and is
    spent only when the attack hits and does damage. The book has it chosen
    after the hit; the app rolls the hit and its damage in one go.
158. Stone's Endurance and Storm's Thunder can still be pressed through the
    turn of theirs that follows harm that was no attack in a fight (a
    spell's, a breath's), because the app passes the turns quickly. They cost
    the Reaction of the turn before, not the new one. An attack that hits is
    answered at the hit or not at all since R78 (pick 320).
159. Stone's Endurance reckons the blow again with that much less of it. If
    that leaves them up, they never fell, and a Death Saving Throw rolled
    since counts for nothing. A Concentration saving throw already failed is
    not taken back.
160. Heroic Inspiration is offered while the dice are the newest thing in the
    story, which is how the app reads "immediately after rolling it". The line
    is made again with that one die thrown anew and every other die as it
    fell, and it stands in place of the first.
161. The one die of someone else's (an enemy's attack against them) is never
    offered: "you can expend it to reroll any die" is read as a die of theirs.
165. Who is within reach of whom, with no map: a melee attack puts the two
    beside each other, both ways round, however long the weapon. They stay so
    until one moves away, is pushed, blinks away by a spell, or leaves the
    fight. Someone nobody has struck is beside nobody.
166. When the player tells a move, the narrator says which enemies are still
    in reach where it ends. If it says nothing of it, a step of 5 feet stays
    and anything farther leaves them all.
167. An enemy always takes its Opportunity Attack, with its strongest melee
    attack. The player is offered theirs and may let it go.
168. An attack outside one's turn with no such opening is refused. The Ready
    action is not played, so nobody can hold an attack for later.
169. Whoever the app plays makes a Multiattack the way that does most damage on
    average; a shot counts for less with an enemy beside them.
170. Great Weapon Fighting and Savage Attacker happen by themselves. The book
    says "you can" of both, and as with a Halfling's Luck (pick 34) there is
    no case in which the lower roll is the better choice, so the app does not
    ask.
171. Both are for the weapon's own dice: the first damage on the sheet's
    attack. Dice a class feature, a spell or a second line of the attack adds
    are not the weapon's, and are left as they fall. This is a reading of
    "the weapon's damage dice" and "a damage die" of "an attack you make with
    a Melee weapon"; no ruling on it was found, so it is the stricter of the
    two readings.
172. A weapon is an attack whose name holds the name of one of the book's
    weapons ("Greatsword +1" is a Greatsword). An attack by any other name is
    no weapon for Savage Attacker, and for a class's ticks it is the player's
    to know.
173. A Versatile weapon counts as held in two hands when the sheet's attack
    deals the die in the weapon's brackets, or is named "(two hands)". A
    Lance counts as held in two hands: the app knows nothing of mounts.
174. Outside a fight there are no turns, so nothing is counted: every hit may
    be a Savage Attacker's, every hit may carry a Sneak Attack, and a
    Reckless Attack lasts for the one attack.
175. A tick the rules do not let stand is left out with a line that says why,
    and the attack is still made. What was asked for one blow should not cost
    the blow.
176. An attack is made with Strength when its weapon is (the book's table),
    with the better of Strength and Dexterity for a Finesse weapon and for a
    Monk, a tie going to Strength. An attack by a name the book does not have
    is made with Strength when it is a blow by hand, for a Reckless Attack;
    for Rage Damage it goes by the tick.
177. With both Advantage and Disadvantage "the roll has neither of them"
    (playing-the-game/d20-tests), so a Sneak Attack and a Brutal Strike are
    left out or refused only when the roll is made with Disadvantage after
    that sum.
178. A Rage's Bonus Action is taken without being asked. The book makes
    keeping a Rage up a choice ("you can extend the Rage"); a Bonus Action
    nobody used is lost with the turn anyway, so when a turn ends in which
    nothing else kept the Rage up, the app spends it and says so. Whoever
    wants the Rage over ends it under Features.
179. Only what is done on their own turn keeps a Rage up. The book ties the
    three ways to "your next turn", so an Opportunity Attack struck in
    someone else's turn keeps nothing up. An enemy is anyone not on their own
    side of the fight, somebody outside it included.
190. Outside a fight a Rage has no turns to end with: it ends with the scene,
    a rest, a fight's end, 0 Hit Points, or the player. The book's ten
    minutes are not counted.
191. A Rage that ends because a condition card keeps its Barbarian from
    acting ends as the next turn passes, whoever's, with a line of its own:
    a card has no place in the order of a story's lines. What a line of the
    fight gives, and 0 Hit Points, end it at once, and need no line.
192. Primal Knowledge is taken without being asked whenever it gives the
    better chance against the DC of the roll, counted over the twenty faces
    of the die, and left alone otherwise. The book makes it a choice ("you
    can make it as a Strength check").
193. Relentless Rage answers the blow that ended the Rage. Being at 0 Hit
    Points ends a Rage, and the book's "while your Rage is active" is the
    moment of the blow, so the feature may be used until they do anything
    else; when its saving throw holds, the Rage is on as if it had never
    ended.
194. Tactical Mind answers only the last thing its Fighter rolled, once for
    each check that failed, and never a check that failed without a roll or
    a saving throw. (Since R72 it is offered at the check itself, which is
    then made again with the die: pick 250.)
195. What a feature leaves on someone is kept only while a fight is on. The
    book's durations are turns and rounds, and outside a fight the app has
    neither: there the line says what happened and that no turns will end
    it, and a card given by hand is the way to make it last.
196. In a fight a feature that follows a hit is refused unless that hit was
    landed this turn: a Stunning Strike after a Monk weapon or an Unarmed
    Strike, a Cunning Strike's saving throw after a hit that had its tick,
    an open hand after a strike of the Flurry. An attack by a name the
    book's weapon table does not have is taken for the sheet's own and
    counts as a Monk's. Outside a fight none of it is checked.
197. A minute is ten rounds: what lasts "for 1 minute" ends as the turn of
    whoever did it comes round in the tenth round after. Whoever has
    something that asks a saving throw "at the end of each of its turns"
    makes it with no button pressed, as their turn passes.
198. Lay On Hands is refused for someone who has no Poisoned for it to end,
    by card or by a line, so the pool is not spent for nothing. It ends the
    card as well as what a line left; Undo brings both back (R124).
    Restoring Touch takes its six conditions in the book's order, as
    many as are asked for, and the pool pays only for those ended.
199. Which creatures are Undead, how big a creature is (Trip) and whether a
    Rogue carries a Poisoner's Kit (Poison) are not on a sheet, and stay the
    player's to say. Where a push leaves someone is for the telling: the
    app keeps no map. (Since R128 a sheet says what kind of creature
    somebody is, and since R129 Turn Undead goes by it.)
200. A world's own subclass takes the place of the one the book prints, and a
     character has one of the two.
201. What it lets someone choose can be changed on the sheet at any time. The
     book's limits on swapping are left to the player.
202. A tick that costs something is paid for only when it does something: on a
     hit, or on a miss the die could turn. A die that could not have been
     enough is kept.
203. The free die of a feature such as "once per turn, without spending" is
     taken when nothing is left to spend, or first when the player asks.
204. What lasts "until your next turn" is kept in a fight only: outside one
     there are no turns.
205. Dice for Initiative are chosen beforehand, since a fight can begin at the
     narrator's word.
206. An ally told to strike uses the attack of theirs that does most damage on
     average.
207. The step a Champion takes after a Critical Hit is lost with the next thing
    they do that is not a move. If they move farther than it, the step comes
    first, so the whole move gives nobody an opening.
210. What a spell leaves on someone is kept only while a fight is on, as in
    pick 195: outside one there are no turns to end it with, and the spell's
    words are for the telling, as before. A spell of ten minutes or longer
    is kept outside a fight too since R100 (pick 548).
211. The app keeps it for the 25 spells of R64, those of spell levels 0 to 5
    whose own words leave a condition, a d4, Advantage or Disadvantage on
    attack rolls against someone, or a change to Armor Class or Speed. Every
    other spell is cast and told as before.
212. A spell that names its number of creatures is held to it: "one
    creature", "up to three creatures", "up to six creatures", and one more
    for each spell slot level above the spell's own where its words say so.
    More than that is refused. A spell over an area takes whoever is named:
    the app keeps no map.
213. Bless, Longstrider and Shield of Faith cast with nobody named are for
    their caster alone. Shining Smite must name whom the strike hit: the app
    does not tie the spell to the attack it follows. (Since R134 it does,
    and nobody is named for it.)
214. Blindness/Deafness leaves Blinded. Deafened, the caster's other choice,
    changes no roll the app makes and is left for the telling.
215. "It is already cast: only roll it again" with a saving throw ends the
    spell on whoever succeeds, and takes hold of whoever fails and was free
    of it. That is how a saving throw the book asks for at another moment is
    made: Hideous Laughter's "each time it takes damage", with Advantage
    chosen by hand.
216. The same spell cast twice on one creature does not add up: the app
    counts one spell once, the highest number, for Armor Class, Speed and
    the d4 of Bless and Bane. Different spells add together.
217. A spell that lasts longer than a minute (Longstrider's hour, Shield of
    Faith's ten minutes) lasts the fight, and since R100 its own time past
    it (picks 548, 549). A minute is ten rounds (pick 197).
218. The d4 of Bless and Bane goes on every attack roll and saving throw the
    app rolls for them in a fight: weapon and spell attacks, saving throws
    against spells and features, the one that keeps Concentration, and one
    rolled from Check. A Death Saving Throw does not take it yet.
219. Prone from a spell that says so (Hideous Laughter: "it can't end the
    Prone condition on itself") or that a saving throw is still owed for is
    not got up from as their turn begins. Grease leaves Prone until their
    turn begins, when they get up as anyone does.
220. A tick that is there from the start costs nothing and is what a player
     would always take. It can be taken away.
221. Dying or down, nobody presses a Reaction for somebody else. For their own
     blow it is held as before.
222. Somebody who was moved is beside nobody until a melee attack or the
     narrator's telling puts them there, and has lost their cover.
223. Disadvantage put on a roll already made: with Advantage the first die
     counts, with neither a second die is thrown and the lower counts. A
     critical hit that still hits stays one.
224. What follows a spell is held to the same turn in a fight. With no fight on
     it has to be the last thing that happened.
225. Dice known beforehand are shown on the line that threw them, and one of
     them is given to someone before their roll. It waits for their next
     d20 until the turn ends in a fight, and for as long as it takes
     outside one.
226. A d20 decided beforehand is one die: with Advantage or Disadvantage it
     stands for the whole roll.
227. A ward takes its share after Resistance, and the app never asks how
     much: as much as the blow did, or all that is left of it.
228. Rolls made plain (`evened`) lose what gave them Advantage as well as
     what took it away. Whoever does it says so before the roll.
229. Initiative does not use up what helps "the next roll".
230. More damage on a spell once a turn goes to its first target.
231. A hit is answered with a Reaction only in a fight, and only an enemy's
    attack on its own turn against someone on the player's side. The
    player's own blows are not stopped for an enemy's Reaction: the app takes
    it for the enemy there and then (R230).
232. The app's play of an enemy's turn stops at such a hit and waits. The
    answer is given at once or not at all: anything else done first (a word
    to the team, a move told to the narrator, a blow struck back) leaves the
    hit as it landed. The player chooses for everyone on their side.
233. An Opportunity Attack is not answered: it lands in the middle of a move
    the player told the narrator, and lines that depend on it follow at once.
234. The same dice stand. Answered, the attack is made again with every die
    it drew before, in the order it drew them, and only what the answer
    changes is different. A die the first making never drew is thrown fresh.
235. Shield is cast with the lowest spell slot they have left, or without one
    where the sheet gives a casting that costs none. "On a turn, you can
    expend only one spell slot" is counted turn by turn: a spell slot spent
    on their own turn leaves one free for a Reaction in the next one's.
236. What Uncanny Dodge and Deflect Attacks take off comes off the attack's
    whole damage before Resistance and Vulnerability, from the first kind of
    damage in it first.
237. Cutting Words is offered against the attack roll that hit. Against a
    damage roll or an ability check it stays a card pressed by hand, and its
    60 feet is not measured: the app keeps no map.
238. "An attacker that you can see", "a creature that you can see": Uncanny
    Dodge and Cutting Words are not offered to someone Blinded, against an
    attacker who is Invisible, or against one who struck from hiding.
239. A Monk who deflects a blow down to nothing turns it on someone else by
    hand, with the card Redirect the blow, as before. Outside a fight the
    three feature cards and Shield are used by hand as before, with the
    hit's damage typed in.
240. What someone wears is said on their sheet: the armour by its name in the
    Armor table, and whether they carry a Shield. A sheet that does not say
    it is played as before: its Armor Class is the number in the box and
    nothing is counted against them. Full worlds only; a world played Light
    leaves armour to the telling.
241. Armor training comes from the class the sheet names, with a Protector
    Cleric's Heavy armor and a Warden Druid's Medium armor. Someone whose
    sheet names no class of the book is trained with whatever they wear: a
    stat block's armour is its own, and a sheet filled in by hand names no
    class to ask. Training a world's own subclass gives is not known yet.
242. Armor Class stays the number in the sheet's box. "Use Armor Class" works
    it out from what is worn and fills the box, which can still be changed
    by hand, for armour that is more than its line in the table.
243. The 10 feet that armour costs someone too weak for it are counted when
    the story is played and never written into the Speed box, so a Strength
    raised later gives them back by itself.
244. "Disadvantage on any D20 Test that involves Strength or Dexterity" is
    counted for every ability check and saving throw made with either, for
    Initiative, and for every attack on a sheet's list, the Unarmed Strike
    among them: the app does not keep which of the two a listed attack was
    worked out with, and a weapon is swung or loosed with one or the other.
245. "and you can't cast spells" refuses every casting, a cantrip and a spell
    a feature or a species gives among them. A spell already cast is still
    rolled again.
246. Mage Armor is refused on someone whose sheet says they wear armour. The
    Armor Class it gives was set by hand (R64) until R100, which has the app
    work it out (picks 552, 553).
247. A Rage is not entered in Heavy armor. One ending early because Heavy
    armor is put on is not played: that takes ten minutes, and a Rage lasts
    ten at most.
248. The Speed a Barbarian's Fast Movement, a Monk's Unarmored Movement and a
    Ranger's Roving add is worked into the Speed box when the sheet is made
    from the class. Armour changed afterwards does not change that box.
249. A Monk whose sheet says they wear armour or carry a Shield has no
    Martial Arts: their Unarmed Strike is the one everyone has, and none is
    made as a Bonus Action. A Monk weapon on their list keeps the numbers it
    was given: the app does not keep which ability and die those were
    worked out with.
250. A roll of one's own that failed is offered what can mend it at the
    moment it fails: on the line it is on, for as long as that line is the
    newest thing in the story, as Heroic Inspiration is. Anything else done
    first lets the moment go. The player chooses for everyone, someone
    against them too: the book leaves each of these to whoever plays the
    creature, and the narrator has no hand in the dice.
251. One mending to a line. Once a roll was mended, nothing more is offered
    on that line: no second die on the roll, no Indomitable after a Bardic
    Inspiration die that was not enough, and no Heroic Inspiration after.
    Heroic Inspiration first and a mending after is allowed.
252. Where several rolls of theirs failed on one line, a die goes to the one
    that fell least short, and a saving throw made again to the one of
    those it is for that fell least short.
253. "Once within the next hour": a Bardic Inspiration die is gone with any
    rest (a Short Rest is an hour), after more than an hour by the story's
    clock where the scenes tell the hour, and otherwise with the scene it
    was given in.
254. No die is offered for a 1 on the d20 of an attack roll, which "misses
    regardless of any modifiers", and nothing at all for a roll that
    failed without a die thrown, such as a Paralyzed creature's Dexterity
    saving throw.
255. Made again, a saving throw's own d20 is thrown anew, both of them with
    Advantage or Disadvantage, and every other die of the line stands as it
    fell: the damage, and the d4 of Bless. "You must use the new roll", so
    the use is spent whether it holds or not.
256. The narrator waits. When a roll it asked for fails and can be mended,
    "Roll" stops there, and the narrator writes what came of it once the
    roll is mended or let stand. In a fight the app plays nobody's turn
    until then.
257. A mended line is the line made again: the first is taken out of the
    story, so Take it back and what the narrator reads know only the roll
    as it stands. What hung on the roll comes out with it: a hit deals its
    damage, a saving throw that holds leaves no condition and keeps the
    spell.
258. Not offered: a roll the app settles at once inside a move told to the
    narrator (R52); an attack already answered with a Reaction (R70); a
    Death Saving Throw and Initiative; and anyone without a sheet, who
    rolls nothing. A world's own subclass that adds to a failed check or
    makes a saving throw again does so by its card, as before (R63).
259. Darts, rays and beams go to whoever is named, once for each time they
    are named, and what is left over goes round those named in their order.
    More names than there are darts is refused. On the Cast panel each
    creature ticked gets one and a pair of buttons moves the rest; on the
    fight's screen a press on one creature sends them all there.
260. Each dart of Magic Missile is rolled by itself: the book has damage for
    several targets rolled once only where a saving throw is made. The
    darts that strike one creature are one blow to its Hit Points and one
    saving throw for its Concentration.
261. A ray or beam meant for somebody an earlier one of the same casting
    killed is not thrown, and the line says so.
262. Shield lets no dart through while its +5 is up. (Since R148 it is
    offered at the moment someone is aimed at with Magic Missile as well.)
263. A Warlock's Agonizing Blast goes to Eldritch Blast when they have it,
    and otherwise to the first of their cantrips that deals damage. The
    sheet keeps the invocation and not the cantrip chosen with it.
264. A spell held with Concentration is kept by the app with whom it was
    cast on and what was chosen with it, read back from the story's lines,
    outside a fight as well as in one. It ends when the Concentration does.
    Its minute or hour is not counted outside a fight: there it ends with
    the scene, as all Concentration does (pick 20).
265. A Hex or a Hunter's Mark moves to a new creature as "It is already
    cast", for a Bonus Action and nothing else, only once the creature it
    is on is at 0 Hit Points. A Hex waits for a later turn than the one
    that creature dropped in, as its words say; a Hunter's Mark does not.
    Outside a fight nothing is a turn, and either moves at once.
266. "To find it": the Advantage Hunter's Mark gives on Wisdom (Perception
    or Survival) checks stays the player's choice on the check, since only
    the player knows what a check is looking for.
267. Temporary Hit Points: the book lets whoever gets more choose which to
    keep. The app keeps the higher number, and the line says so when the
    new ones were fewer. The Hit Points panel still sets any number.
268. Heroism outside a fight gives its Temporary Hit Points with the
    casting, since nobody waits there for a turn to begin. In a fight the
    line that hands someone the turn gives them, and nothing when they
    have as many already.
269. Resistance's d4 comes off what the damage came to behind Resistance,
    Vulnerability and Immunity. In a fight it is once a turn, whoever's
    turn it is; outside one every blow is eased. Damage dealt from "Hit
    Points" is eased only when its type is said.
270. Divine Favor and Shillelagh last a minute without Concentration, so
    the app keeps them as it keeps Bless: while a fight is on (R64).
    Outside a fight neither changes an attack. Letting go of the weapon is
    not played.
271. Shillelagh takes the spellcasting ability only when it is the better
    one ("you can use"), and True Strike always ("the attack uses"). The
    swap takes the modifier the weapon's numbers on the sheet were worked
    out with to be the one the book gives that weapon.
272. True Strike is a tick beside an attack with a weapon, for whoever has
    the cantrip. It costs what a cantrip costs: the Magic action, or one of
    the attacks for whoever may put a cantrip there. It is not offered for
    an Opportunity Attack, and not in a Rage. A second tick makes its
    damage Radiant.
273. A Sorcerer's Metamagic is asked for with the casting: a tick for each
    option on the Cast panel, a press on the fight's screen. The app spends
    the Sorcery Points and does to the spell what the option says, and a
    casting that breaks an option's rule is refused with the reason. The
    two Features cards that only spent the points ("Metamagic" and
    "Metamagic without points") are gone; a line an older story kept from
    one still reads.
274. An option is for a spell only where the app can tell. Careful Spell and
    Heightened Spell are for a spell whose saving throws the app rolls at
    the casting; Transmuted Spell and Empowered Spell for one whose damage
    it rolls. With "Only cast it: roll nothing" ticked those four have
    nothing to change and cannot be ticked.
275. Twinned Spell is one creature more and nothing else. It is for the 20
    spells of the book whose words for a higher spell slot add a creature;
    the spell slot spent, the spell's level for a Counterspell and its
    damage stay what they were.
276. Careful Spell needs its creatures named: as many as the Charisma
    modifier, at least one, among those the spell is cast at, and not the
    caster ("other creatures"). A casting with it and nobody named is
    refused.
277. Heightened Spell is for one target: the only one, or the one named. Its
    Disadvantage is on every saving throw against that casting, the ones
    made again as a turn ends and the spell rolled again on a later turn
    included ("Disadvantage on saves against the spell").
278. Empowered Spell is asked for with the casting, and the app chooses the
    dice a player who had seen them would: those that came out below their
    die's average, the furthest below first, as many as the Charisma
    modifier and at least one, on the first damage roll of the casting
    that has such a die. Only the spell's own dice, not a Hex's. With no
    die below its average nothing is rolled again and no Sorcery Point is
    spent, and the line says so.
279. Extended Spell: the app has no clock for the minutes of a spell. In a
    fight, what the spell leaves "for a minute" lasts the fight instead,
    and the Advantage on saving throws to keep Concentration is given
    wherever such a saving throw is made.
280. Distant Spell and Subtle Spell change nothing the app counts, which has
    no map and holds no components. The points are spent, the line says
    what the range became, and the narrator is told in a sentence that the
    spell reaches further or was cast with no word and no gesture. Since
    R267 to R269 Subtle Spell does without the voice, the hand and the focus.
281. Quickened Spell's rule about a spell of level 1 or higher is held for a
    turn of a fight. Outside a fight nothing is a turn: the points are
    spent and the line says it was cast as a Bonus Action. A cantrip is
    still cast in a turn with a quickened spell in it, either way round.
282. Seeking Spell is no tick. It is offered where a failed roll is mended
    (R72), for an attack roll of a spell they cast themselves that missed,
    for 1 Sorcery Point: the roll is made again as any mended roll is
    (pick 250), once to a line (pick 251). It always costs its point, at
    level 20 too.
283. One option to a spell, with Empowered Spell besides, and two while
    Innate Sorcery is on from level 7. Arcane Apotheosis leaves the dearest
    option of a casting unpaid, once in each of their turns in a fight
    while Innate Sorcery is on, and Empowered Spell is the one left unpaid
    last, since it may come to nothing. Outside a fight, where nothing is
    a turn, every casting has one option for nothing.
284. The forms a Druid knows are a choice on the sheet, in the steps and at
    a new level. A sheet that chose none knows the Rat, the Riding Horse,
    the Spider and the Wolf, which the book recommends, so that a Druid
    made before this piece has forms at once. One that chose fewer than
    the table gives knows those it chose.
285. Only the book's own stat blocks are forms, and a swarm is none: "Beast
    stat blocks" are single Beasts, and a swarm is a crowd of them. The
    list is the 64 Beasts of Challenge Rating 1 or lower in the bestiary.
286. "Whenever you finish a Long Rest, you can replace one of your known
    forms with another eligible form" is not held to the Long Rest or to
    one form: the choice is changed on the sheet, as every other choice
    that a rest or a level lets them change.
287. The Beast's proficiencies are rolled with the Druid's Proficiency Bonus.
    The stat block's own modifier counts where it is higher: for every
    saving throw, and for the skills on its Skills line, made with the
    skill's own ability. A skill made with another ability is worked out
    from the scores.
288. Initiative in a form is the Beast's Dexterity with whatever the Druid's
    own sheet adds beyond their Dexterity (a feat such as Alert), since
    feats are kept.
289. Their equipment is taken as merged into the form: no armour, Shield,
    weapon or tool of their own counts while it lasts. The book lets the
    player choose to have the form wear it where the Game Master finds
    that practical; that choice is not offered.
290. The hours are counted two ways, whichever comes first: a Short Rest
    they take in the form is an hour ("A Short Rest is a 1-hour period of
    downtime"), and the story's clock, where a scene says the time. Words
    for a time that give no hour count nothing. A Long Rest ends it as
    before.
291. Species traits that are always on in a roll are left out in the form,
    since the stat block replaces all but what the book lists as kept.
    What a species lets them press under Features was left to the player
    here, and is held back since R78 (pick 323).
292. A form taken before this piece, typed in by hand, plays the stat block
    if the book has a Beast of that name and their own sheet if not. No
    spell is cast either way.
293. From level 18, a spell is refused in a form when the text of its
    Material component names a price in GP, SP or CP or says it is
    consumed. Out of a form the app asks for components since R267.
294. The Beast's size is taken with its numbers, so what goes by size (who
    can be pushed or grappled) goes by the Beast's.
295. An Unarmed Strike in a form goes by the Beast's Strength, as every
    creature has one.
296. A subclass's own use that adds a die to a roll that failed, or makes a
    saving throw again, is offered at that roll like the book's own (R72) and
    has no button under Features any more. It is offered beside every other
    way they have; one of them is taken.
297. When it can be used for somebody else's roll, in a fight only for those on
    the same side, and only by someone on their feet who can act and, when it
    takes a Reaction, has theirs left. Outside a fight, for anyone in the
    scene. How near they stand was not asked while the app had no map; on a
    fight's map it is, since R221.
298. A subclass's own answer to a hit is offered at the hit (R70) with the
    book's four. It works on the blow as it landed and the attack is not made
    again. One whose price can be more than one is offered once for each
    amount, as far as eight.
299. A Bardic Inspiration die somebody holds that a Bard's subclass lets them
    use in a fight is thrown by a press of the Bard's use. The Reaction it
    takes is the holder's. On a hit, only right after that hit, before
    anything else is rolled, and as the type of damage the hit did, when the
    use allows that type.
300. What a feature does with an ability chosen as a spell was cast goes by
    that choice, while the spell is held, and nothing is asked a second time.
301. A sheet that does not say what is worn is taken to have no armour and no
    Shield, for what goes only without them, as R71 takes it.
302. A subclass's own Armor Class without armour is without a Shield as well.
    It counts where it is the higher, as a class's own way does.
303. A higher Challenge Rating for a Druid's forms changes only that: how many
    forms are known, and that what flies waits for level 8, stay the
    class's. It goes by level and nothing else, for the forms are chosen
    before the scores are settled.
304. Every Beast of the book is now listed, up to Challenge Rating 8. A Druid
    whose subclass says nothing of it is offered the same 64 as before.
305. The spells a subclass lets a Druid cast in a form are the ones it always
    prepares and no others, below level 18. From there Beast Spells rules.
306. The app keeps which spells are in a Wizard's spellbook, not the level
    each went in at. It holds the whole book to what the class could have
    put in it: no more spells than six and two for each level since, and of
    each spell level no more than the levels since those spell slots came
    allow. So a level 3 Wizard's book of ten holds at most two spells of
    level 2.
307. Evocation Savant's free spells are counted into the same book, for the
    book's Evoker alone; a subclass of the world's own says what it gives
    itself. "whenever you gain access to a new level of spell slots in this
    class" is read as Wizard levels 5, 7, 9, 11, 13, 15 and 17. The free
    spells are
    given to the highest Evocation spells that fit, which leaves the most
    room for the rest.
308. A spell copied into the book in the story is added on the sheet by
    hand, where the list takes any Wizard spell of level 1 or higher and
    has no count. The check a Spell Scroll asks for ("the copier must
    succeed on an Intelligence (Arcana) check with a DC equal to 10 plus the
    spell's level") is rolled with Check, and the app does not tie the two
    together.
309. A book over the class's count is refused in the steps and at a new
    level. A spell added to the book by hand stays through a new level and
    is not counted against what the class gives.
310. Choices and sheets from before the app kept a spellbook: the book
    starts as the spells they prepared, and the steps say how many more the
    class would have put in. Nothing is added by itself.
311. A Wizard's prepared spells are offered from the book alone: in the
    steps, at a new level, and on the sheet's own spell list, where a spell
    cast with a spell slot that is not in the book says "Not in their
    spellbook". A spell cast at will or so many times a day (a stat
    block's, an item's) is not held to the book, and the server refuses no
    sheet for it, as it refuses no sheet made by hand.
312. A spell taken out of the book, in the steps or on the sheet, is taken
    off the prepared spells with it.
313. Ritual Adept: a spell of the book with the Ritual tag that is not
    prepared is listed on Cast, marked as from the spellbook, with the
    Ritual tick set and not to be changed. It is not among the spells of a
    turn in a fight, since a Ritual is slow: "The Ritual version of a spell
    takes 10 minutes longer to cast than normal." Only a Wizard reads a
    Ritual from a book: such a list on another class's sheet gives nothing.
314. Memorize Spell is counted as one use that the end of a Short Rest
    fills and a Long Rest empties. It need not be used in the same breath
    as the rest: it waits until it is used, or until a Long Rest ends. A
    story begins with none, since no Short Rest has ended in it.
315. Memorize Spell changes the sheet that is kept, as a new level does, so
    the swap holds in every story of the world. Undo takes the line and the
    use back and leaves the sheet as swapped, which the card says before it
    is pressed.
316. What Memorize Spell swaps out is a spell of level 1 or higher they
    chose to prepare: not a cantrip, not a spell they always have prepared,
    not one a species or a feat gives. What comes in is a spell of the book
    that is not prepared and of a level they have spell slots for.
317. Spell Mastery and Signature Spells are chosen "in your spellbook". The
    steps offer the Wizard's list as before and refuse a choice that is not
    in the book, in words, until it is put in.
318. Changing the prepared spells and replacing one cantrip, each of
    which the book gives "Whenever you finish a Long Rest", were not held
    to the rest in this piece. They are since R83.
319. A feature that says they study the spellbook (Arcane Recovery,
    Memorize Spell) does not ask whether the book is at hand. A book lost
    or destroyed is the story's to tell, and its spells are then taken off
    the sheet by hand.
320. A hit the player chose to take is past answering, and so is one that
    anything has followed. Damage outside a fight, a spell's and a breath's
    are answered as in pick 158.
321. A hit answered once is not stopped at again (R70). When it was somebody
    else's answer, a Bard's Cutting Words, a Goliath's gift can still be
    pressed as a button, through the turn of theirs that follows.
322. Storm's Thunder is not offered to someone the hit brought down: they
    are Unconscious by then. Its 60 feet is not measured, for the app keeps
    no map.
323. What a species gives is left out of a form whole. What counts its uses
    is kept, and is there again with their own shape.
324. Heroic Inspiration itself is not a trait but something they have, and
    it is kept in a form; so are the spells of a Human's feat.
325. The narrator waits for Heroic Inspiration only when the roll it asked
    for failed. After a success the die can still be thrown again for as
    long as the line is the newest, which is hardly ever.
335. A companion is a person of the world, made the first time it is called
    and the same one ever after, so it can be renamed, described and given a
    picture. Its sheet has nothing to fill in: the numbers are worked out
    from its holder's each time they are read.
336. It comes with all of its Hit Points when it is called. How long ago it
    fell is not asked when it is brought back: the hour is the player's to
    keep. Neither is done while a fight is on.
337. Its attack can be pressed without telling it first. That is the word: the
    Bonus Action when the turn has one, and else one attack given up.
338. It does one thing a turn on its holder's word, whichever way it was told,
    and one more where its Bonus Action is its own to use. Told nothing, it
    Dodges, and that begins as its holder's turn ends.
339. "Incapacitated" is read as the app reads it everywhere: down at 0 Hit
    Points, or a condition that takes the action away. It then has a turn of
    its own, right after its holder's place in the order, and does as anyone
    does with one.
340. What goes with its attack is its holder's: only what names that attack,
    paid from what they have, and once a turn for the two of them together.
341. It rolls no Initiative and is never picked for a fight by itself while
    its holder is in it. It is on their side, and goes when they go.
342. Its attacks are those of the subclass and no Unarmed Strike.
343. It takes no share of the Experience Points and is not counted when a
    fight is weighed.
344. It takes hold of nobody and shoves nobody. Held itself, it tries to get
    free at its holder's word for a Bonus Action, as "some other action".
345. A choice whose file says nothing of changing it is chosen once. A file
    made before this has no `swaps`, so it is brought in again to have one.
346. Someone who has the book's own subclass, or none, may take one of the
    world's: it may have come into the world after they were made. From then
    on it stays.
347. Making someone anew from their class starts every choice afresh, the
    subclass too, as it does for the class's own choices (R85).
348. A subclass whose file was taken out of the world holds nobody.
349. Two levels in one save let two be replaced, as pick 414 has it.
351. A Shield takes a hand. The book has no sentence that says so in as many
    words: the app reads it from the Animated Shield, which protects "as if
    you were wielding it, leaving your hands free", and from a creature
    being able to "wield only one Shield at a time". With a Shield on, an
    attack with a Two-Handed weapon, or with a Versatile one held in two
    hands, is refused.
352. With a Shield on, a shot with an Ammunition weapon is refused too: the
    two-handed ones for their two hands, and a Sling, a Hand Crossbow, a
    Blowgun or a Pistol because "you need a free hand to load a one-handed
    weapon" and the other hand has the Shield.
353. The app does not take the Shield off for anyone. The refusal says where
    it comes off, the sheet's "what they wear" (R71): the book's armour
    table has a Shield take the Utilize action to put on or off, and what
    is worn is kept on the sheet.
354. A Lance is taken as two-handed. The book's table has it "Two-Handed
    (unless mounted)", and the app does not know who rides.
355. A weapon is known by its name on the sheet, as its mastery is: an
    attack written by hand under another name asks nothing of the hands
    and takes no ammunition.
356. None of this is asked of a stat block's own attack (a sheet with a
    Challenge Rating): the block prints the attack whole, and the book
    gives no creature Disadvantage for a weapon its block gives it.
357. Ammunition is counted for anyone whose belongings were ever written
    down, the starting equipment of their class among them. Someone nothing
    was ever written down for, as most opponents are, is taken to have what
    their attacks need: there is nothing true to count.
358. The ammunition is found among their belongings by the word it is
    counted in: "20 Arrows", "Silvered Arrows" and "an arrow" are arrows; a
    "Crossbow Bolt Case" and "a bolt of cloth" are not bolts. A Sling's
    bullets and a firearm's are told apart when the thing names which it
    is, as the book's own "Bullets, Sling" and "Bullets, Firearm" do, and
    plain "Bullets" fit either.
359. The piece a shot takes is written on the attack's own line
    (`attack.shot`), not on a line of its own: an attack undone, answered or
    made again gives it back or takes one piece, never two.
360. A weapon thrown is not counted off. It is not ammunition, and picking
    it up again is the story's.
361. Gathering is a button, not done by itself: "you can spend 1 minute".
    It is offered under Belongings once after each fight, to each person
    who shot in it, for half of each kind they shot, rounded down by kind;
    someone who left the fight before its end is offered it once the fight
    is over.
362. A shot outside a fight is not gathered, since the book speaks of the
    ammunition "you used in the fight", and a new fight leaves what was
    shot in the last one behind.
363. A turn the app plays passes over an attack that would be refused (a
    bow with nothing to fire, a Greatsword with a Shield on) and takes the
    next attack on the sheet that can be made. An Opportunity Attack and a
    blow made on another's word are chosen among what can be made, too.
364. The line a sheet filled from a weapon carries about a Heavy weapon now
    says that every attack with it is rolled with Disadvantage; a sheet
    from before, which said to tick it, is read as saying the same.
365. Not in this piece: the Loading property's one shot for each action,
    and Grapple and Shove, which are the fight screen's (R82).
366. Whoever is grabbed or shoved saves with the ability more likely to
    succeed, and gets free with the likelier of the two skills. The book lets
    them choose; nobody is asked.
367. A hand is free unless a Shield or somebody held is in it. The app does not
    know which weapon is drawn, so one sword and one grip go together.
368. "Shove back" parts the two: whoever is driven off is no longer within
    reach, and any grip between them ends.
369. Anyone given Prone gets up at once when their turn begins, for half their
    Speed, as nobody is asked whether they would rather lie there.
370. An enemy who is held goes for whoever holds them, and does not spend its
    action on getting free. A person can press it for them.
371. Letting go can be pressed at any time, whoever's turn it is.
372. A stat block's hold or fall is done by the app only where a hit is all it
    asks for.
373. An enemy the app plays, with a crossbow and more attacks, takes the rest
    with another ranged weapon if it has one, and otherwise stops.
381. A spell is "taken off" when it has left the sheet altogether. One the
    class chose that a new level makes always prepared (a Life Domain
    Cleric's Bless at level 3) is still on the sheet, so nothing was
    replaced and the place it held is filled freely.
382. Filling a place that is still open replaces nothing and is free at any
    time, as with weapon masteries (R59): the first choice, a place a new
    level adds, and a place left open earlier.
383. What counts as of the class's choosing is every spell of the rule book
    on the sheet that is cast with a spell slot (a cantrip needs none) and
    that no feature gives them whatever they choose. A spell written as
    cast at will or so many times a day, as a magic item's is, a species'
    or a Human's feat's spell, and a spell the book does not have are
    none of the class's and change freely.
384. One time is kept for the prepared spells and one for the cantrips
    (`spellsAt`, `cantripsAt` on what the sheet was made from), each moved
    on when one of that list is taken off or the first are chosen. A Long
    Rest counts when it ended later than that time, in any story of the
    world, and a rest that was undone does not count. So one Long Rest
    lets a Wizard change the prepared spells and one cantrip, each once.
385. "Whenever you finish a Long Rest" is read as once for each rest: the
    list is changed in one save, and the next change waits for the next
    rest. A Cleric who changes two spells and thinks better of a third
    waits until tomorrow.
386. A new level lets a Bard, a Sorcerer and a Warlock replace one spell,
    and every class that replaces a cantrip with a level one cantrip, in
    the save that raises the level. Two levels gained in one save allow
    two. A level taken down again allows none.
387. A Paladin's and a Ranger's cantrips are their Fighting Style's
    (Blessed Warrior, Druidic Warrior) and go by their sentence there: one
    with each new level.
388. The number of prepared spells is counted only for a sheet that keeps
    the choices of the steps, and only when the list grows: a sheet that
    already holds more is never refused for staying as it is. The room is
    the class's own number and one more for an Acolyte or a Sage (their
    Magic Initiate's level 1 spell), two more for a Warlock with Pact of
    the Tome and one more with Lessons of the First Ones, since those are
    written on the sheet by hand as spells cast with a spell slot. (Since
    R87 the Tome's two are asked for in the steps, and the room for them
    ends once they are answered there: pick 438. Since R88 the feats' spells
    are asked for too and take no room: pick 404.)
389. Cantrips are not counted. A feat's and a Book of Shadows' cantrips
    stand beside the class's own, and a cantrip cannot be written as cast
    at will, so a count could refuse what the book gives with no way out.
390. Memorize Spell is the book's own way to swap a prepared spell after a
    Short Rest: it is not held to the Long Rest, and it leaves the time of
    the list as it was.
391. Someone made anew from a class or a stat block starts free, as with
    weapon masteries, and so does a sheet that changes class. In a world
    not played the Full way nothing is held.
392. The choices of the steps are kept in step with the sheet when it is
    saved: a spell that left the sheet leaves them, and one on the sheet
    joins them while the class has a place for it and the steps would
    offer it. So the questions of the next level show what the sheet has.
393. In the questions of a new level, a spell saved on the sheet that the
    level does not let them replace stays ticked and cannot be unticked;
    once one is unticked where one is allowed, the others stay.
394. Not held in this piece: the spells of a species or a feat chosen under
    Class and level, which are held since R84; and the spells a world's own subclass has
    someone choose, which change one at a time with a new level and are
    held there (R80).
395. Not in this piece either: a class's other choices the book lets
    change only with a new level or a Long Rest (Metamagic options,
    Eldritch Invocations, a Mystic Arcanum, Magical Discoveries, the forms
    of Wild Shape). They are held since R85 (picks 411 to 425).
396. What a species lets someone choose is chosen once: a gift, a dragon, a
    lineage or a legacy, the ability its spells are cast with, a size, an
    Origin feat, its spell list, its skills and tools. A saved one stays.
    The way out of a wrong choice is a character made anew, or a sheet taken
    away and made again.
397. What was never chosen can be chosen at any time and is free, so a sheet
    from before the app asked loses nothing. An ability never chosen goes on
    counting as the highest of the three until one is.
398. A High Elf's first cantrip is free to choose when their lineage is
    chosen: the book starts them with Prestidigitation, and whoever steps
    into a story has slept before it. From then on each change needs a Long
    Rest that ended after the last one, in any story of the world.
399. One spell of Magic Initiate, a cantrip or the level 1 spell, can be
    replaced for each level the save raises them by. A level gone up without
    using that is not kept for later, as with a Bard's spells (pick 386).
400. A sheet that names another species is another person to the book, and
    all of it is chosen afresh. Another class with the same species keeps
    what was chosen.
401. The feat of Lessons of the First Ones is chosen once and stays for as
    long as the Warlock has the invocation. The invocation itself can be
    replaced with a new level (R85), and its feat goes with it. Taken again
    later, it is chosen afresh.
402. Alert and Savage Attacker are not offered to someone who has them from
    another place, and Magic Initiate offers only the spell lists no other
    of theirs has: "you must choose a different spell list each time".
403. The app takes the invocation once. The book lets a Warlock take it
    again for a different feat, and that second one is still by hand. Changed in
    R188: it is taken as often as the book lets it.
404. The spells of a feat take no room among a class's prepared spells, so
    the room pick 388 kept for them is gone. A sheet that holds more than
    its number already, as one does that had such a spell written by hand,
    keeps what it holds and grows by what each level adds.
405. An Acolyte's and a Sage's feat is asked in Full worlds only, as a world
    played Light keeps no spells. A sheet made before the app asked shows
    the question open, and has none of the feat's spells until it is
    answered.
411. A choice of the class is "taken off" when an answer saved on the sheet
    is no longer among the answers sent. Filling a place that is still
    open replaces nothing and is free at any time: the first answer, and a
    place a new level adds (a Sorcerer's two more Metamagic options at
    level 10, a Druid's two more forms at level 4).
412. Only the questions the sheet is still asked are held. A saved answer
    to a question that went away (the damage type of a subclass they no
    longer have) was not replaced.
413. A choice whose feature has no sentence that changes it is chosen once
    and stays: a Divine Order, a Primal Order, a Lore Bard's three skills,
    Blessed Strikes, Elemental Fury, the damage type of Elemental Affinity
    and a Wizard's Signature Spells. So is a Paladin's and a Ranger's
    Fighting Style: their sentence replaces the cantrips of Blessed
    Warrior and Druidic Warrior and says nothing of the feat, where a
    Fighter's replaces the feat. The way out is to make them anew.
414. "Whenever you gain a level, you can replace one" is one for each level
    gained, in the save that raises the level. Two levels in one save
    allow two; between levels none; a level taken down again none.
415. A Warlock's arcanum spells share one replacement for each level ("one
    of your arcanum spells"), though the app asks about each spell level
    by itself. The two spells of Spell Mastery share one for each Long
    Rest ("one of those spells").
416. A choice that goes by a rest keeps the time it last changed
    (`pickedAt` on what the sheet was made from, by the name of the
    choice), set when the first answers are given and moved on when one is
    taken off; adding to an open place leaves it. A rest counts when it
    ended later than that time, in any story of the world, and a rest that
    was undone does not count: once for each rest, as pick 385 reads it
    for spells.
417. A Short Rest counts only where the book says so: Hunter's Prey and
    Defensive Tactics ("Whenever you finish a Short or Long Rest"). The
    forms of Wild Shape, a land and Spell Mastery wait for a Long Rest.
418. A new level does not stand in for a rest: a Druid who gains a level
    with no Long Rest behind them keeps the forms they know, and fills the
    places the level adds.
419. A land is "chosen again" rather than replaced: the book has them
    choose one after every Long Rest, so the one answer may change once
    for each Long Rest.
420. An invocation that another one asks for stays while the other does
    ("You can't replace an invocation if it's a prerequisite for another
    invocation that you have"), new level or not. The server refuses it;
    the questions already refused the one left without its prerequisite.
421. Someone made anew from a class or a stat block starts free, and so
    does a sheet that changes class. In a world not played the Full way
    nothing is held. As pick 391.
422. The questions of a new level are the one screen that changes the
    class choices of a saved sheet. A saved answer the book does not let
    them replace stays ticked and cannot be unticked; once one is unticked
    where one is allowed, the others stay. Each question says in a line
    what can change.
423. Until the sheet has a button of its own for them, a choice that goes
    by a rest (the forms of Wild Shape, Hunter's Prey, Defensive Tactics,
    a land, Spell Mastery) is changed in the questions of a new level,
    when the rest allows it. Between levels it stays as saved. The button
    came with R86 (pick 426).
424. Not held here: the weapons whose mastery they use (R59), a world's
    own subclass and what it has them choose (R80), and what a species or
    a feat has them choose (R84).
425. The server checks when a choice changes, not whether the new answer
    is one the class offers at that level: the steps and the questions of
    a new level do that, and refuse to go on with one that is not.
426. The class's questions are on a saved sheet between levels too, in a
    fold "Choices of the class" under what the class gives, for a sheet
    that keeps the choices of the steps. They are the questions the steps
    ask at that level, without the weapons whose mastery they use, which
    have their own list (R59). This is the button pick 423 waited for.
427. Other answers given there go into the boxes of the sheet and are
    kept by Save, as going up a level is. What the old answer put on the
    sheet comes off and what the new one gives goes on (a land's spells
    and, from level 10, its Resistance), and a number or a spell changed
    by hand stays as it is.
428. A place that is still open is filled there at any time (pick 411),
    so a question skipped in the steps no longer waits for the next level.
429. An invocation that another ticked invocation asks for stays ticked,
    in the fold and in the questions of a new level, so the save the
    server would refuse (pick 420) cannot be put together on a page.
430. Someone made anew in the same visit is not saved yet, and the fold
    says so and holds nothing. A sheet made without the steps keeps no
    choices and has no fold. In a world played Light only the questions
    that are no fight's are there (an Order, a Lore Bard's skills), free.
431. The note under Spellcasting said of five classes "The spells of the
    day can be changed on the sheet after a Long Rest", which is a
    Cleric's and a Druid's rule only. Each class's note now says its own
    (R83): one prepared spell after a Long Rest for a Paladin and a
    Ranger, one prepared spell and one cantrip with a level for a Bard, a
    Sorcerer and a Warlock.
432. Not in this piece: a word in the story when a rest ends that a
    choice can now change, and changing one from the story's own page.
    The sheet is where it is done.
433. A Warlock's pact weapon is an answer on the sheet, not a Bonus Action
    in a fight: the app keeps no word of what is in a hand, so conjuring
    it takes nothing of a turn. Since a Bonus Action conjures another, the
    answer changes at any time, and is held to no level and no rest.
434. The damage a pact weapon deals is one answer on the sheet, not a
    question with every attack. The book lets it be chosen "whenever you
    attack", so the answer too changes at any time, and the attack deals
    that type until it is changed.
435. A pact weapon's attack is written with their Proficiency Bonus, and
    with Charisma where it is higher than the Strength or Dexterity the
    weapon would use ("you can use"). Only that weapon is struck with
    Charisma and has Thirsting Blade's attacks. A sheet with Pact of the
    Blade that names no weapon, as one saved before R87, keeps having any
    weapon count, except that a Ranged one no longer does: a pact weapon
    is a Melee weapon. A magic weapon they bond with is the weapon of its
    kind to the app ("Longsword +1" is a Longsword).
436. The cantrips and rituals of a Book of Shadows are one choice: all of
    them can be chosen again once a Short or a Long Rest is finished, and
    none before. A place that is still open is filled at any time.
437. "They must be spells you don't already have prepared" refuses
    nothing. A spell chosen for the book that is also among the Warlock's
    own is the book's, and the place among their own opens again, as with
    every spell a class always has prepared.
438. The room for two more prepared spells that pick 388 gave a Warlock
    with Pact of the Tome lasts until the book's rituals are answered in
    the steps. A sheet that wrote them by hand keeps them, and is never
    refused for holding what it holds.
439. Eldritch Mind's Advantage goes on the throw the app rolls when they
    are hurt while they concentrate. Not in this piece: Eldritch Smite and
    Lifedrinker (each a choice on a hit with the pact weapon), Lessons of
    the First Ones (an Origin feat, played since R88), the special forms of Pact of the
    Chain's familiar, and Gift of the Protectors.
440. The button is called "Roll", and "Check" and "Dice" are gone from the
    row: one word for every roll that is not an attack, a spell or a rest.
441. The story is read once each time the screen opens, with the
    note-taker's AI. It is a small request of its own, counted as "Which
    roll to make" on the page for time and cost.
442. How hard it is comes from the story too. The book leaves it to whoever
    runs the game, so it can be changed by hand like everything else.
443. The AI only fills the boxes in. Nothing is rolled until Roll is pressed.
444. A choice made by hand is never written over by an answer that comes
    late.
445. While the narrator's own request for a roll waits, the screen says so and
    no AI is asked.
446. Picking another skill keeps the difficulty and drops a lean that was
    given for the first attempt.
447. The line the player has begun stays on the line after the roll, for them
    to send.
448. A die with nothing else to it is folded away at the foot of the screen.
    In a world without the rule book it is the whole screen.
449. Attack and Cast open on screens of their own the same way, and each
    reads the story once as it opens. On a fight's screen, and while a fight
    is on, whose turn it is says who acts, and nothing is read.
450. Once anything is chosen by hand, an answer that comes after it is left
    out whole, and nothing can be rolled or cast while the story is being
    read and nothing has been chosen. So nothing changes under a press.
451. A weapon or a spell the story names that is not on the sheet is not
    filled in, and the nearest thing is not put in its place.
452. The screen is gone once the attack is rolled or the spell is cast. A
    second attack opens it again.
453. A higher spell slot is filled in only where the player's own line says
    to spend one. Otherwise it is the lowest that will do, as before.
456. Eldritch Smite is two ticks beside an attack with the pact weapon,
    the smite and the fall, because the book has the Warlock choose both
    ("you can expend", "you can give the target the Prone condition").
    They are offered only while a Pact Magic slot is left. Asked for
    without one, the attack is made without it and no word is said, as
    with any tick nobody is offered.
457. The slot is spent by a hit and by nothing else, and it is read back
    from the hit's own line, where the tick that counted is kept. No new
    kind of line. A hit that a Reaction undoes is made again, and spends
    a slot only if it still hits.
458. It is once a turn in a fight, as the app holds a Sneak Attack to it.
    Outside a fight there are no turns, and only the slots limit it.
459. The fall: in a fight the target has the Prone condition until it gets
    up on its own turn, as when a stat block's attack lays someone down.
    Outside a fight the line says they are knocked to the ground and the
    narrator tells it. A target larger than Huge stays up, and the
    smite's damage counts all the same.
460. Repelling Blast pushes by itself, as a weapon's Push mastery does.
    The book says "you can push": leaving someone where they stand is not
    offered. Whoever is pushed stands beside nobody after it. Nobody the
    beam brought down is pushed, and one casting pushes one creature once
    however many of its beams hit them.
461. The sheet keeps the invocation and not the cantrip chosen with it:
    Repelling Blast goes with Eldritch Blast when they have it, otherwise
    with their first cantrip that deals damage with an attack roll, by
    the reading of pick 263. Taking it a second time for another cantrip
    ("Repeatable") is not offered.
462. A feature that a fight's turn plays is marked "In a fight's turn" on
    the sheet: Extra Attack and its two later forms, Action Surge, the
    Bonus Action Unarmed Strike of Martial Arts, and Fast Hands. Each
    said "Yours to call" though R53 and R56 had the app count it.
463. The note on a Warlock's Eldritch Invocations keeps "Yours to call",
    and names what of levels 1 to 5 is still the player's: the familiar
    of Pact of the Chain (and, until R88, the feat of Lessons of the
    First Ones).
    Devil's Sight, Eldritch Spear and Gaze of Two Minds change no number
    the app keeps: it has no light and no distances.
464. Not in this piece: a familiar played by the app (Find Familiar, Pact
    of the Chain, Investment of the Chain Master); Lifedrinker, which is
    for level 9; and a way on the Cast panel to leave someone where they
    stand.
465. The words R87 writes on a pact weapon's attack ("Pact weapon, made
    with their Charisma.") came back after every hit under "The book
    adds, for you to see to". They are in the attack's numbers already,
    so a hit's line leaves them out. They stay on the sheet.
466. Find Familiar asks its form where a spell asks any choice it has, and
    is not cast without one. The kind of spirit ("it is a Celestial, Fey,
    or Fiend (your choice)") is not asked: nothing the app keeps reads it.
467. The familiar is a person of the world, one of the cast, called after
    its caster ("Sam Calloway's familiar") until the player gives it a
    name. Its sheet is the whole stat block of its form. A new form keeps
    the same person and changes the sheet and the line that says what it
    looks like, so a name and notes written by hand stay.
468. A casting brings the familiar at the full Hit Points of its form: in
    a new form, back after it was gone, and in the same form again. The
    book says it reappears and takes a new form, and nothing of wounds.
469. "A familiar can't attack": an attack asked for a familiar is refused
    with that reason, whoever asks. On its own turn in a fight the app
    has it guard itself (the Dodge action). Its other actions, the Help
    action among them, are not played.
470. A familiar comes into a fight with whoever it serves, on their side,
    whether it was named for the fight or not, and rolls its own
    Initiative. The panel that starts a fight says so in a line and gives
    it no row. It is no part of the sums that say how hard a fight is,
    and takes no share of the Experience Points.
471. Hit Points and Rest open on screens of their own too, and no AI is
    asked for either: the app fills them in from what it already keeps and
    from the line the player has begun.
472. Hit Points opens on an amount written in that line ("7 fire damage");
    else on a dying person's Death Saving Throw, the player's own character
    first, or on healing them while a fight is on, where the app rolls that
    throw itself; else on healing whoever is down; else on damage to the
    player's own character. With two people in the line it does not guess
    which of them is hurt.
473. Rest opens on a Long Rest when the line speaks of sleep or a camp, when
    it is from 8 in the evening to 5 in the morning in the story, or when
    nobody who is hurt has a Hit Point Die left. Otherwise it is a Short Rest.
474. A Short Rest opens with the Hit Point Dice that would make each person
    whole on an average roll, never more than are left. The app still stops
    as soon as they are whole, and nothing is asked of someone who is.
475. Both screens are gone once something has been done.
476. Features, Belongings, Experience and Fight open on screens of their own
    as well, and nothing of the rule book opens under the line any more. No
    AI is asked as they open. "Fill in from the story", which asks one for
    opponents, is still a button of its own on Fight.
477. Features opens on the feature the line names, else on the only one that
    can be used now, else on none. Who it is for is whoever the line names,
    else the only one it could be. Spell slots that can come back are ticked
    already, the highest first, as many as the levels allow. What cannot be
    used now stands after what can, with why.
478. Belongings opens with a sum of money the line pays or takes, or one
    thing the player carries that the line gives up, and only where the line
    says "I" do it. Anything else is not guessed at. Which of the two
    buttons Enter presses follows the line. After a fight it opens on whoever
    has shots to gather, the player's own character first.
479. A fight opens with everyone alive in it, on the side they were on last
    or that their sheet speaks for, and whoever the line has the player
    striking at against them.
480. Features, Belongings and Fight are gone once their button has been
    pressed; taking things off the list one at a time, putting someone on
    the other side and bringing someone in are not that. Experience stays,
    because nothing of it is told in the story: the screen is where the new
    count is read. It may also stay open while the narrator writes.
481. "When the familiar drops to 0 Hit Points, it disappears": nothing
    new is saved for that. A familiar at 0 Hit Points is in no scene as
    the app reads one, and the narrator is told it is gone and stays gone
    until it is called again.
482. Pact of the Chain's casting is a Magic action, so it can be cast in a
    fight for the turn's action, where the spell's own hour cannot. Its
    seven special forms are offered after the others, to a Warlock who
    has the invocation and to nobody else.
483. Wild Companion has a button for each way the book lets it be paid,
    "a spell slot or a use of Wild Shape". Each asks the form, and the
    second asks which slot. Its familiar leaves when its Druid finishes a
    Long Rest. A familiar they already had by the spell becomes this one
    and leaves with it, since a casting gives the one familiar a new form.
484. Undo of the casting takes back its line, the coming into the scene
    and the Hit Points it brought. The form's sheet stays as the casting
    left it: a sheet is the world's and not the story's.
485. Not in this piece: Pact of the Chain's attack in place of one of the
    Warlock's and Investment of the Chain Master (R92); the Help action
    and a touch spell delivered by the familiar; sending it away and
    calling it back as a Magic action; and seeing through its eyes.
486. A Chain Warlock's familiar attacks in the Warlock's turn and is paid
    for there (R92): one attack of their Attack action, and the
    familiar's own Reaction. When the action is not begun, the familiar's
    attack begins it, and it holds as many attacks as the Warlock's best
    attack gives them. It is never an Opportunity Attack or a blow struck
    back. Outside a fight, or when the Warlock is in none, nothing is
    counted, as for any attack. The Warlock must be in the scene, on
    their feet and able to act.
487. Giving up an attack or making a Quick Attack is the Warlock's to
    choose, so it is a tick beside the familiar's attack, ticked from
    the start when no attack is left to give up. "take the Attack
    action" is one attack: a stat block's Multiattack is an action of its
    own. Both ways can be used in one turn, since one takes the
    familiar's Reaction and the other the Warlock's Bonus Action.
488. What Investment of the Chain Master gives is held to a familiar
    called with it: "When you cast *Find Familiar*, you infuse the
    summoned familiar". The familiar's sheet says whether its casting did. One
    called before the invocation was chosen is told to be cast again,
    which for this Warlock is a Magic action with no spell slot. A
    Warlock who no longer has the invocation gives none of it.
489. Necrotic or Radiant is a tick with the type to choose. It turns each
    Bludgeoning, Piercing or Slashing part of the attack and leaves the
    rest (an Imp's Poison stays Poison). The fight's screen offers it.
    The Attack screen outside a fight does not offer it yet, though the
    request takes it there too.
490. The Warlock's Reaction for their familiar is offered where a
    Reaction that answers a hit is: an enemy's hit on the familiar in a
    fight waits, and answered, the same attack is made again with the
    same dice and Resistance against its damage. A Resistance the form
    has already is not had twice, and an Immunity stands. For damage
    from anything else, a button under Features asks the damage taken
    and gives half of it back.
491. "Your Save DC" changes no number the app rolls: no attack on the
    sheet of any form asks for a saving throw, and a stat block's action
    that is a saving throw and no attack (a Pseudodragon's Sting) is not
    played by the app for a familiar. It is the player's to use when
    they play such an action by hand.
492. "Aerial or Aquatic" changes no number either: a sheet has one Speed,
    the walking one, and the app has no flying or swimming. It stays a
    line the player writes.
493. The familiar's attack is one of the attacks its sheet lists, the
    damage of an Unarmed Strike among them. A hold or a shove in place
    of that damage is still refused for every familiar. A Warlock whose
    turn the app plays for them does not give an attack up for their
    familiar.
494. Lifedrinker's die of damage is a tick that starts ticked, since it
    costs nothing, and its Hit Point Die is a second tick that starts
    unticked, since the book says "you can expend". The die is spent only
    on a hit that had the damage, never on a miss, and not at their Hit
    Point maximum, where it would heal nothing: the line says so and the
    die is kept.
495. The healing is on the attack's own line, as a use beside the attack,
    so that taking the blow back takes the healing and the Hit Point Die
    back with it. A Hit Point Die spent this way is counted with those a
    Short Rest spends, and a Long Rest brings it back as it does theirs.
496. A name is written under the Warlock's Features, by the Warlock or by
    anyone in the scene who can act. "A creature can take an action" is
    held to the writer: in a fight it is the action of the writer's own
    turn, and the Warlock's turn is charged nothing. The Warlock's leave
    is the pressing of the button.
497. The page keeps its names through every rest, and when the Book of
    Shadows is made anew after one: the book says the book "disappears"
    only when another is conjured or the Warlock dies, and the app does
    not empty the page for a new book. A name is taken off by erasing it.
498. Where the page and someone's own Relentless Endurance could both
    answer a blow, the page answers and their own is kept for a later
    one. One line that hurts several people on a page (a Fireball) is
    answered once, for the first of them it would bring down.
499. A dead Warlock's page protects nobody: "The book disappears ... if
    you die." The names are still there if the Warlock is brought back.
500. A condition someone has Immunity to counts for no roll of theirs, and
    the narrator is not told it of them. That is one place in the code,
    the list of what counts for someone (`countedConditions`), and the
    narrator's list reads the same answer.
501. A card that names it is not given them by hand: the app refuses, with
    the reason, as "Sarah cannot be Frightened while they rage: Mindless
    Rage." Only Immunity that is their own class's refuses a card. Under
    Heroism, which another holds on them for a minute, the card is given
    and waits, as it did before.
502. A spell or a feature that would leave the condition on them in a
    fight leaves nothing, then or once the Immunity is over, and neither
    does what the spell has ride on it. The saving throw is rolled as
    ever, and the line says why nothing took hold. This holds under
    Heroism too.
503. A card they carry all the same, given before the level or left by an
    older version, stays on their list and takes hold again when what
    keeps it off is over: the Rage ended, the aura out. The app ends no
    card on its own account, except the two the book ends as a Rage is
    entered.
504. A Paladin's aura is out while they have the Incapacitated condition,
    by a card or by a line of a fight, and while they are at 0 Hit
    Points, where they are Unconscious. The app knows nothing of who
    stands within 10 feet of them, so the aura's Immunity is played for
    the Paladin and stays the player's for their allies (until pick 511).
505. Self-Restoration is done by the app as the Monk's own turn ends in a
    fight, without being asked: "you can" is read as always wanted, since
    it costs nothing. It takes the three in the order the book names
    them, Charmed, then Frightened, then Poisoned, one a turn.
506. The choice is the Monk's all the same: under Features, in their own
    turn, they end the one they pick, and the turn's end then takes no
    second. Outside a fight there are no turns, and it is used under
    Features with no limit.
507. Self-Restoration takes no action, so being kept from acting does not
    stop it: a Monk held by Hypnotic Pattern frees themself as their turn
    ends. At 0 Hit Points it is not done.
508. What a spell has ride on a condition goes when the condition goes.
    Hypnotic Pattern: "While Charmed, the creature has the Incapacitated
    condition and a Speed of 0." Anything that ends that charm on someone
    ends the other two with it.
509. The rest of Self-Restoration, "forgoing food and drink doesn't give
    you levels of Exhaustion", is left to the story: the app gives nobody
    Exhaustion for hunger. (A rest leaves Exhaustion that comes of hunger
    or thirst alone when the player says so: R125.)
510. The app gives a character the player plays no card of the mind by
    hand (an older rule of the app's own), so their Immunity to Charmed
    and Frightened shows in a fight's lines and in what a Rage ends.
    Poisoned is a card of the body, and is refused them by hand.
511. Who stands in a Paladin's aura is said by the player where a fight has
    no map, and over the story (on a map the app measures it, R221): under the Paladin's Features, "Aura of Protection: who
    stands in it" ticks the allies within 10 feet of them, 30 from level
    18 ("Your Aura of Protection is now a 30-foot Emanation."). What was
    last said is how things stand, until it is said anew, "nobody stands
    in it" is pressed, or the scene ends. This takes the place of pick 32
    and of the end of pick 504.
512. Saying it is nothing the Paladin does: it takes no action and nothing
    of a turn, it is said in anyone's turn, and being kept from acting
    does not stop it. At 0 Hit Points it is not said, and what was said
    before stands.
513. From then on the app adds the bonus to every saving throw it rolls
    for each of them, wherever it is asked for: from Roll, by a spell, by
    a feature, to keep Concentration, to end what a line of a fight left.
    The roll's reasons say whose aura it was.
514. A Death Saving Throw has it too: "Unlike other saving throws, this
    one isn't tied to an ability score", so it is a saving throw. The 1
    and the 20 are what the die shows, whatever is added: a 1 is two
    failures and no success.
515. The Paladin's own Death Saving Throw has nothing from their own aura,
    and nobody has anything of it while the Paladin is down: at 0 Hit
    Points they are Unconscious, so Incapacitated, and "The aura is
    inactive while you have the Incapacitated condition."
516. "a creature can benefit from only one Aura of Protection at a time;
    the creature chooses which aura while in them." The app takes the
    stronger for them, since nothing is lost by it. A Paladin who stands
    in a stronger Paladin's aura has that one in place of their own, and
    never both.
517. Aura of Courage and Aura of Devotion reach the allies said to stand
    in the aura as they reach the Paladin (picks 500 and 502), with one
    difference: a card is still given such an ally by hand, and waits.
    "If a Frightened ally enters the aura, that condition has no effect
    on that ally while there": the app cannot tell a fear they walked in
    with from one given them there, and they can walk out again.
518. Who is an ally is the player's to say, except in a fight, where
    nobody on the other side is one: the tick is refused, and someone
    ticked before the fight began has nothing of the aura while they
    fight against the Paladin. The dead are not ticked, and whoever
    leaves the scene is out of the aura without a word.
519. A Brutal Strike's effects are ticks of their own beside the attack,
    under the Brutal Strike's tick, and count only with it: "you can cause
    one Brutal Strike effect of your choice". "can": a Brutal Strike with
    no effect ticked is its damage and nothing more. Ticked over what
    their level lets go with one blow (one, or "two different Brutal
    Strike effects" from level 17), the first in the book's order go and
    the others are left out with a line, and the blow is still made. This
    takes the place of what R43 left to the player.
520. On a miss nothing of it happens, and nothing is done to somebody the
    blow took from their feet. Outside a fight the line tells what the
    effect did and nothing is kept, as with everything a blow leaves:
    there are no turns for it to end with.
521. Forceful Blow: "The target is pushed 15 feet straight away from
    you." The app keeps no map, so pushed means beside nobody: not the
    Barbarian, nor anyone else they stood beside, and a grip on them
    ends. The book names no size for it, so there is none.
522. "You can then move up to half your Speed straight toward the target
    without provoking Opportunity Attacks." "can": a tick of its own,
    "Follow the Forceful Blow". After a blow made hand to hand, with half
    their Speed of 15 feet or more, they stand beside the target again
    and beside nobody else, and nobody they left gets an Opportunity
    Attack. With less, or after a thrown weapon (the app does not know
    how far apart they stood), they are on their way and beside nobody.
    With a Speed of 0 nobody follows. The move takes nothing from what
    the turn has left to move with.
523. Hamstring Blow: "A target can be affected by only one Hamstring Blow
    at a time—the most recent one." A new one takes the place of an
    older one on the same target whoever dealt it, and ends with the turn
    of whoever dealt the newer. Anything else that slows them adds up
    with it.
524. Staggering Blow: "The target has Disadvantage on the next saving
    throw it makes, and it can't make Opportunity Attacks until the start
    of your next turn." The app reads the turn's end as belonging to the
    Opportunity Attacks alone, as the Sundering Blow beside it puts its
    own time first ("Before the start of your next turn, ..."): the
    Disadvantage waits for the next saving throw for as long as the fight
    lasts.
525. The next saving throw is the next one of any kind the app rolls for
    them: one asked for under Roll, a spell's, a feature's, a Topple's,
    the one to hold on to a spell, one made again as a turn ends. One
    that fails without a roll uses it up as well. A check is none, and a
    Death Saving Throw is rolled as before and leaves it waiting.
526. A saving throw the blow itself brings is that next one: the hit and
    its effect come together, and "If two or more things happen at the
    same time on a turn, the person at the game table—player or
    GM—whose turn it is decides the order in which those things
    happen." It is the Barbarian's turn and the Barbarian's effect, so
    the app puts the effect first. Where the blow brings more than one,
    the first the app rolls has it: a Topple's, then a subclass's own,
    then the one to hold on to a spell.
527. Sundering Blow: "the next attack roll made by another creature
    against the target gains a +5 bonus to the roll." A spell's attack
    roll is one. The Barbarian's own attack is not, and leaves it
    waiting. "An attack roll can gain only one Sundering Blow bonus":
    with two Barbarians' blows on one target the roll gains 5, and both
    are used up by it.
528. Instinctive Pounce: "As part of the Bonus Action you take to enter
    your Rage, you can move up to half your Speed." In a fight the app
    adds half their Speed to what the turn has left to move with, as it
    does for a Fighter's Tactical Shift. It is an ordinary move: leaving
    someone's reach with it brings their Opportunity Attack.
529. A saving throw the app makes again for someone as their turn ends
    ("At the end of each of the Frightened creature’s turns, the
    creature repeats the save, ending the effect on itself on a
    success.") is that same saving throw when it is mended, or a die of
    it is thrown again: the line keeps what asked for it, a success made
    that way ends what a success ends, and when the turn then passes the
    app asks for nothing a second time. Before R97 such a roll, once
    mended, ended nothing and was rolled once more.
530. Countercharm: "you can take a Reaction to cause the save to be
    rerolled, and the new roll has Advantage." It is the Bard's to
    choose, so the app offers it at the failed roll beside "Let it
    stand", as it offers every mending, and takes the Bard's Reaction
    when it is pressed. In a fight it is offered only from a Bard on the
    side of whoever failed. "within 30 feet of you": the app keeps no
    map, and that is the player's to judge.
531. "an effect that applies the Charmed or Frightened condition" is a
    saving throw the app knows to be against either: a spell's, by its
    own text (R55); a class feature's; the one made again as a turn ends
    for either; one rolled under Roll with the tick; one the narrator
    asks for and names so. A spell whose fright or charm hangs on a
    choice the app does not read (Eyebite, Antipathy/Sympathy) is none
    to the app, and nothing is offered for it.
532. "the new roll has Advantage": every d20 of the saving throw is
    thrown anew, two of them, and the higher counts. Disadvantage on the
    roll cancels it: "If circumstances cause a roll to have both
    Advantage and Disadvantage, the roll has neither of them, and you
    roll one d20." Advantage the roll already had changes nothing. No
    other die of the line is thrown again: a d4 of Bless stays, and so
    does everyone else's saving throw against the same spell.
533. "In terms of timing, a Reaction takes place immediately after its
    trigger unless the Reaction’s description says otherwise." The
    trigger is the failed saving throw, and by then the failure has done
    what it does. A Bard whom that very failure left unable to take a
    Reaction (a Hypnotic Pattern that holds them too) has no Countercharm
    for it. The looser reading, that the roll made again undoes the
    failure and so the Bard was never held, is not taken: the owner asked
    for the rules as rigid as possible.
534. "When you take a Reaction, you can’t take another one until the
    start of your next turn." Where the app passed the turn right after
    the roll, as it does for a saving throw made as a turn ends, whether
    the Bard has a Reaction left is asked as the turn stood before it
    passed: one that came back with the Bard's new turn is not there for
    a roll made before it.
535. What Intimidating Presence, Abjure Foes and Nature's Veil leave is
    kept by the line that used them, in a fight: Frightened "for 1
    minute" with the saving throw again as each turn ends; Frightened
    "for 1 minute or until it takes any damage"; "the Invisible
    condition until the end of your next turn". Outside a fight no turns
    are counted, so nothing is kept and the line says so: the card is
    given by hand there, as for every use that leaves something.
536. Abjure Foes: "While Frightened in this way, a target can do only
    one of the following on its turns: move, take an action, or take a
    Bonus Action." The app keeps that with the fright and holds the
    target to it: on their turn, once one of the three is had, the other
    two are refused with the reason. A move is any foot of the turn's own
    move; an action is whatever takes the action, with all that is part
    of it (every attack of an Attack action, a Nick's and a Cleave's
    among them); a Bonus Action is whatever takes it.
537. "take an action" is one action. Action Surge and Haste give no
    second one to someone held so: either would be more than one of the
    three.
538. A Reaction is none of the three, and is theirs as before. The book
    takes Reactions away in so many words where it means to, as Slow
    does: "it can’t take Reactions". Abjure Foes names three things and
    does not.
539. Getting up from the ground is the move: it takes "an amount of
    movement equal to half your Speed (round down) to right yourself".
    The app has everyone get up as their turn begins, so someone held to
    one thing who began the turn on the ground has had their move, and
    the turn holds only the rest of it.
540. "While Frightened in this way": the limit is over when that fright
    is, however it ended (the first damage, the minute, a Rage entered, a
    Monk's own restoring), and someone the fright does not take hold of
    is not held to one thing either.
541. Slow: "it can take either an action or a Bonus Action, not both".
    "An action" is one action, as in pick 537: Action Surge and Haste's
    own action give no second one. The move is not named and stays
    theirs, at half their Speed.
542. "it can make only one attack if it takes the Attack action" is read
    as it stands: on a turn with the Attack action there is one attack.
    None of the further attacks the class gives, no extra attack of a
    Light weapon (with Nick it is "part of the Attack action", without it
    a Bonus Action they no longer have), no Cleave and no Horde Breaker's
    attack after it. A stat block's Multiattack is made "as part of the
    Attack action" and holds one attack too. A Flurry of Blows comes of a
    Bonus Action with no Attack action, and its strikes are made.
543. "there is a 25 percent chance the spell fails": a d100, and 25 or
    lower fails. The spell was cast all the same, so what it took of the
    turn, its spell slot or its casting for the day, and the Sorcery
    Points of its Metamagic are spent. Empowered Spell is paid for when
    it changes a die, and no die was thrown.
544. A spell that fails so still began: "You lose Concentration on an
    effect the moment you start casting a spell that requires
    Concentration". Where the failed spell would have been held, the one
    they held is let go of.
545. Subtle Spell casts "without any Verbal, Somatic, or Material
    components": there are no gestures to make too slowly, and nothing is
    rolled. Rolling a spell's dice again on a later turn is no casting
    and is not rolled for either.
546. Haste: "When the spell ends" is however it ended while the fight is
    on: let go of, Concentration lost, another held spell begun, the
    minute over. "until the end of its next turn" is kept to the letter:
    where the spell ends in the middle of their own turn, the rest of
    that turn and the whole of the next are lost. A fight that ends takes
    it with it, as everything a fight keeps.
547. Haste's action "can be used to take only the Attack (one attack
    only), Dash, Disengage, Hide, or Utilize action". The app spends
    their own action first. Haste's pays for one attack, and for a Dash
    or a Disengage told to the narrator once their own action is gone.
548. Of the spells the app keeps (R64), one whose Duration is ten minutes
    or longer is kept outside a fight as well, and past the end of one:
    Mage Armor, Barkskin, Longstrider, Shield of Faith. A spell of a
    minute or less still leaves nothing outside a fight (pick 210): there
    are no rounds there to count its minute in.
549. Its time is counted three ways, and the first to run out ends it. A
    rest takes its own length off it, for everyone and not only for
    those who rested: an hour for a Short Rest ("a 1-hour period of
    downtime"), eight for a Long one ("at least 8 hours"). The story's
    clock ends it where it tells the hour, read as each new scene begins
    and as it stands now. Where the clock does not tell the hour as a new
    scene begins, a spell of an hour or less ends with the scene it was
    in, as a Bardic Inspiration die does (pick 253), and a longer one
    goes on until rests have taken its time.
550. What the beginning of a scene ended stays ended, whatever a later
    clock says. At exactly its Duration a spell is still on; a minute
    later it is over.
551. The time is counted from the story's time as the spell was cast. A
    casting in a scene with no time told has nothing to count from, and
    goes by rests and scenes alone.
552. Mage Armor: "the target's base AC becomes 13 plus its Dexterity
    modifier". The book also says "If a rule gives you another base AC
    calculation, you choose which calculation to use; you can't use more
    than one." The app takes the higher of the sheet's own Armor Class
    and Mage Armor's, since nobody would choose the lower. A Shield the
    sheet says is carried, by someone trained with it, adds its 2 to
    Mage Armor's number as to any base; on a sheet that does not say what
    is worn, a Shield is only in the sheet's own number. What adds to
    Armor Class (Shield of Faith, Shield, Haste) adds to either.
553. "The spell ends early if the target dons armor": while the sheet
    says armor is worn, Mage Armor counts for nothing. A sheet is no line
    of the story, so the app cannot end the spell at that moment: armor
    taken off again inside the eight hours has Mage Armor's number back.
554. Barkskin: "the target has an Armor Class of 17 if its AC is lower
    than that" is held against the whole of their Armor Class, with
    everything else counted first. What would add to a lower number adds
    nothing past 17.
555. A new scene ends all Concentration (pick 20), so Shield of Faith
    ends with its scene, however little time the new scene says has
    gone by. Outside a fight it also ends as in one: let go of, another
    held spell begun, Concentration lost.
556. Extended Spell doubles the minutes kept, "to a maximum duration of 24
    hours": a Sorcerer's Mage Armor outlasts one Long Rest.
557. The Attack screen says the Armor Class the roll will be against as
    the server has it now, in place of the sheet's, so what a spell or a
    feature adds is in the number before the roll.
558. Invisibility: "A creature you touch has the Invisible condition until
    the spell ends." The app keeps it on whoever it is cast on for the
    hour it is held, in a fight and outside one (R100), and on its caster
    when nobody is named. "The spell ends early immediately after the
    target makes an attack roll, deals damage, or casts a spell": the
    attack roll itself is still made unseen, with Advantage, and the
    hiding ends with its line, hit or miss. A spell rolled again is no
    new casting, but damage from it is damage dealt. What a feature costs
    its own user is no damage dealt.
559. Cast with a higher spell slot on several, it ends for each of them
    as they show themselves ("the target"). When the last of them has,
    nobody is left for the spell to be held on, and its caster's
    Concentration ends. That is read back from the lines; no line of its
    own says it.
560. Greater Invisibility lasts "up to 1 minute", and is kept in a fight
    only, as every spell of a minute is (pick 210). Nothing they do ends
    it.
561. Charm Person and Charm Monster leave the Charmed condition for their
    hour, Animal Friendship for its 24 hours, kept as R100 keeps what
    lasts by the minute: a rest as long, the story's clock, or for the
    two of an hour a new scene whose time is told in words ends it.
562. The charm lasts "until you or your allies damage it": the caster's
    own damage ends it wherever it is dealt. "Your allies" are whoever stands on the
    caster's side of the fight that is on when the damage is dealt, as
    the fight's own lines say it (who began on which side, who joined,
    who changed sides). With no fight on the app knows no sides, and only
    the caster's own damage ends it. Damage set by hand names nobody who
    dealt it and ends nothing; neither does a miss.
563. "It does so with Advantage if you or your allies are fighting it":
    given when a fight is on, the caster is in it and the target is on
    the other side. Animal Friendship's words have no such sentence, and
    it gets none.
564. "You can't attack the charmer or target the charmer with damaging
    abilities or magical effects." The charmer is known where a line of
    the story left the condition, since the line says who did it (these
    three spells, Hypnotic Pattern, a feature of a world's own
    subclass). There the app refuses any attack on the charmer, an
    Opportunity Attack among them; a spell aimed at them that the app
    rolls an attack roll, a saving throw or damage for; and a class
    feature that would deal them damage. A spell that only helps the
    charmer is cast as before. A Charmed condition set by hand names no
    charmer, and stays the player's to hold to. Whoever is proof against
    Charmed as they stand (R94) is held to nothing.
565. The app's own turn for someone charmed passes the charmer over when
    it picks whom to strike. With nobody else left it strikes at nobody,
    and its line says they "will not raise a hand against" the charmer:
    the narrator is told what they do, not the name of a condition.
566. "You can make an Opportunity Attack when a creature that you can see
    leaves your reach": whoever is Invisible as they leave, by a line or
    by a condition set by hand, gives nobody that blow. No enemy strikes
    at them as they move away, and the blow at a runner is refused.
567. The line that ends one of these says so, for the player and the
    narrator alike: "Invisibility ends for" whoever showed themselves,
    "Charm Person ends on" whoever was damaged. Cast anew on the same
    one by the same line, nothing is said to end.
568. Every line of an earlier scene is read (pick 549's reading of the
    whole story) only while something a line's doings can end still
    lasts. As each scene begins with nothing lasting, nothing before it
    is opened again.
569. Sanctuary's saving throw is rolled by the app, inside the line of
    the attack or the spell that is aimed at the warded one and before
    anything else of it. It is the attacker's own Wisdom saving throw
    against a spell, with everything that counts in one. It is asked of
    "any creature": the one who cast the ward saves like anyone.
570. A saving throw that fails is the whole line: no attack roll is made
    and nothing is rolled for the spell. So nothing an attack roll ends
    or uses up is touched by a turned attack. Mended or thrown again,
    the line is made again from the start, and the attack goes on.
571. To "lose the attack" is to have spent it: the turned line costs
    what the attack costs, whether or not it then goes to somebody else.
572. To "choose a new target" is to make the same attack, by its name on
    the sheet, next at somebody it was not turned from: that costs
    nothing more. Another attack or the next turn lets it go. Turned
    again at the new target, it can still go to a third.
573. At the warded one again it is a new attack, at an attack's cost and
    with a new saving throw. An attack made for a Reaction that is
    turned is lost: it was for whoever set it off.
574. What counts as "a damaging spell" is one the app rolls a spell
    attack or damage for at this casting. A spell that only asks a saving throw against
    a condition, heals or helps is cast at the warded one as at anyone.
575. A turned spell was cast: what it took of the turn, its spell slot
    and its Metamagic are spent, and Concentration on an earlier spell
    is let go of where the new one would have been held. Cast next at
    somebody it was not turned from it is the same casting, at the
    level it was cast at, for no spell slot and nothing more of the
    turn.
576. A casting that names several targets is turned whole when the
    saving throw fails for a warded one among them, and goes to the
    others for nothing. One saving throw for each warded target, not
    one for each ray or dart.
577. What counts among "areas of effect": a spell with no attack roll
    whose own words name one of the six shapes (with a capital, as the book writes them), a
    wall, a square or a radius. Disintegrate names a Cube only for the
    thing it can destroy and is aimed at one target. A spell attack is
    always aimed, whatever light it sheds.
578. The app's own turn sends a turned attack or spell to the next of
    the other side it was not turned from. With nobody else, it is
    lost, and attacks the turn still holds are tried again at the
    warded one.
579. A turned casting shows its caster to whatever ends when they cast a
    spell; a turned attack shows nobody. Either is a saving throw of
    theirs for whatever waits for their next one.
580. A class feature that deals damage with no attack roll and no spell
    is not turned by a ward: the book names an attack roll and a
    damaging spell.
581. Mirror Image's d6s are thrown by the app inside the line of the
    attack, as soon as its attack roll is a hit and before anything a
    hit does. They come before a Reaction can answer the hit: a
    duplicate that takes it leaves no hit to answer, and when every d6
    is under 3 the hit stands and is answered as any other.
582. The d6s are the dice of whoever has the duplicates. Their Heroic
    Inspiration can throw one of them again, and the attack is then
    made again from the start with that die changed.
583. "one of the duplicates is hit instead of you": the line is neither
    a hit on them nor a miss. Nothing a hit does is done (damage, a
    Critical Hit, a mastery, what a spell leaves on a hit, what the
    attacker spends on a hit), and nothing a miss sets off happens
    either (Graze, a spell's half damage on a miss, a blow that answers
    being missed). The attack roll itself succeeded, so there is no
    failed roll for the attacker to mend.
584. A casting with several attack rolls is settled one roll after the
    other, in the order the app makes them: each that hits throws for
    the duplicates the ones before it left.
585. Only an attack roll meets the duplicates. A saving throw, an area
    and a dart that cannot miss go past them: "The duplicates otherwise
    ignore all other damage and effects."
586. Who the spell does nothing against: an attacker the app counts as
    Blinded when the roll is made; a sheet with "Blindsight or
    Truesight" ticked, which a sheet filled from a stat block has when
    its Senses line names either; a Ranger from level 18 (Feral
    Senses); a Warlock who chose Witch Sight. The sense counts whatever
    its range and the distance: the app keeps no distances.
587. The duplicates that are left are kept by the lines themselves: the
    line that destroys one gives the rest in the place of what the
    casting gave, and the minute goes on counting from the casting. Cast
    again while some stand, there are three.
588. The app's own turn strikes at someone with duplicates as at anyone:
    it does not go round them.

Not played by the app in an attack (each is left to the player, most by the
"How the moment leans" choice): damage a stat
block gives only under a condition ("plus 2 (1d4) Slashing damage if the
attack roll had Advantage"); a Charmed creature not attacking its charmer;
whether the attacker can see an Invisible target; a Petrified creature's
Resistance to all damage; a Heavy weapon's Disadvantage for the weak, which
the sheet names as a note; ammunition; and the six attacks in the book that
have no bonus of their own because they use a spell attack modifier or hit
without a roll. (Since R81 the app gives a Heavy weapon's Disadvantage
itself and takes a piece of ammunition for each shot. Since R101 it
refuses a Charmed creature's attack on its charmer, where a line of the
story says who charmed them.)

Not played by the app in a fight: positions and distance on a map (who is
within reach is known from blows, R58), one roll for a group of identical creatures, and Initiative scores
in place of rolls. (Since R215 it plays the Ready action.)

Not played by the app for a spell: areas and who is inside one, components
and their cost, casting times longer than the moment and one spell slot a
turn, a spell's lasting conditions (give them from the cast panel as any
condition is given), counterspelling, Temporary Hit Points a spell gives,
and a second saving throw at the end of a turn. Magic Missile, and any other
spell that harms without an attack roll or a saving throw, is cast and its
damage dealt from "Hit Points". (Since R73 the app deals Magic Missile's
darts itself, and gives the Temporary Hit Points of False Life and
Heroism.) Which spells a class may prepare, and how
many, is checked in the steps and when going up a level (R41); the sheet's
own boxes, for changes by hand, hold whichever spells they are given.

Not played by the app in a rest: the passing of the hour or the night on
the story's clock, which the narrator is told to move. (A Hit Point maximum
or an ability score that a rest returns to normal was on this list until R219.)

Not played by the app among features: what R43 lists as the player's at
levels 6 to 20. (A stat block's Pack Tactics was on this list until R217,
its Legendary Resistance until R251, the
Halfling's Brave and the Elf's Fey Ancestry until R55, the
half of Remarkable Athlete that moves someone after a Critical Hit until R58,
a Dragonborn's and a Tiefling's Resistance until R59.)

Not played by the app among opponents: XP given for a fight won and gaining a
level by it; the book's advice on a whole day of fights and on the ground a
fight is fought on; and one roll for a group of the same creature. (Legendary
Actions were on this list until R252.)

A Stable creature's own waking after 1d4 hours
is left to the player (heal them 1). Spare the Dying did nothing by
itself until R139. A Hit Point maximum lowered by a draining effect was
changed on the sheet by hand until R219.

Full has been played once with a real AI, by its own test of one fight, and
passed (R32). Everything else in it has met the scripted stand-in only.

## R27. An attack: a roll against Armor Class, and damage of its own

"Attack" stands beside "Hit Points" under the line you write on. You say who
attacks, whom, and with what; the app rolls a d20, adds the attack's bonus and
holds the total against the target's Armor Class, as the book's Attack Rolls
say. A 20 on the die hits whatever the total and is a Critical Hit, and a 1
misses whatever the total. On a hit the app rolls the attack's damage and
takes it off the target the way R23 and R24 already do: one line in the
story for the roll and the hurt together, so Undo takes both back at once.

**What an attack is.** `{ name, reach, span, bonus, damage, rider }` on a
sheet, at most twelve. `reach` is melee, ranged, or either (a Dagger, a
Spear: the panel then asks which way it is made). `damage` is up to four
parts, each its dice, the number added and one of the book's thirteen types.
A part with no dice is a fixed amount, which the book has too. `rider` is
everything else the book prints for the attack, word for word. (Since R218
the app reads it and does most of what it says.)

**Where attacks come from.** Three ways, and nothing is saved until Save.

- A stat block. All 336 are read. The book prints 429 attacks; 423 are read
  with their own bonus, reach or range, and every part of their damage, and a
  test holds each one's dice against the average the book prints beside them.
  The six that have no bonus of their own are named in the sheet's notes.
  A Multiattack is kept as it is printed, and played (R58).
- One of the book's 38 weapons. The bonus is the ability modifier (Strength
  for a melee weapon, Dexterity for a ranged one, the better of the two for a
  Finesse weapon, and a Thrown melee weapon keeps its own) plus the
  Proficiency Bonus when the tick says they are proficient. Versatile in two
  hands takes the larger die.
- By hand: a name, a bonus, dice written as "1d8 + 3", a type.

Everyone also has the book's Unarmed Strike, which is never stored: Strength
modifier plus Proficiency Bonus to hit, 1 plus the Strength modifier in
Bludgeoning damage, and no less than 0.

**What moves the roll.** Each of the book's fifteen conditions, read from its
own sentences in the glossary and held against them in a test: the
attacker's (Blinded, Poisoned, Prone and Restrained give Disadvantage, so
does Frightened while what they fear is in sight, and Grappled against anyone
but the one holding them; Invisible gives Advantage; each level of Exhaustion
takes 2 off the roll; an Incapacitated creature, and so a Paralyzed,
Petrified, Stunned or Unconscious one, cannot attack at all) and the
target's (Blinded, Paralyzed, Petrified, Restrained,
Stunned and Unconscious give Advantage, Invisible gives Disadvantage, Prone
gives Advantage from within 5 feet and Disadvantage from farther). A hit on
a Paralyzed or Unconscious target from within 5 feet is a Critical Hit.
Cover adds 2 or 5 to Armor Class and total cover allows no attack. A ranged
attack beyond normal range, or with an enemy within 5 feet, has
Disadvantage. Any Advantage and any Disadvantage together cancel, as the
book says, however many of each. As in R12, only a condition the player can
see moves the roll. The panel says the roll it will make and every reason
before the button is pressed.

**Damage.** A Critical Hit rolls the attack's dice twice and adds the number
once. Each type goes through the target's Immunity, Resistance and
Vulnerability by itself, then the total comes off. A melee attack that
brings someone to 0 may knock them out instead, by a tick, as the book
allows.

**What the narrator is told.** The line: who attacked whom with what, the
d20, the total, the Armor Class, hit or miss, and then the hurt in the words
of R25. A passage in its standing instructions says a line that begins
"Attack roll" settles a blow, and that it writes no blow landing or missing
that no line has settled. No number of Hit Points and nothing of the rider.

In tests the d20 is fixed as before and the damage dice by
`CERBERUS_BOOK_DIE`. No world file changes: an attack is one more optional
field on the `dice` line, and attacks are part of a sheet, which was already
an entry in the rules store.

Code: `src/shared/rulebook-attack.ts` (the rules), `src/server/rulebook/attack.ts`,
`src/web/rulebook/Attack.tsx`, tests `tests/unit/rulebook-attack.test.ts` and
the third test of `tests/e2e/13-rulebook-full.spec.ts`.

## R28. A fight: Initiative, rounds and turns, read back from the story

"Fight" stands beside "Hit Points". Before a fight it lists everyone in the
scene: tick who is in it, say which side each is on, and tick anyone caught
unawares. The app then rolls Initiative for everyone, which the book makes a
Dexterity check, with the Initiative bonus on each sheet, and ranks them from
the highest to the lowest. That order holds for the whole fight.

**What moves the roll.** Surprise is Disadvantage. So is being Incapacitated,
and so being Paralyzed, Petrified, Stunned or Unconscious, each of which says
it leaves you Incapacitated. Invisible is Advantage. And since it is an
ability check, what a condition does to every ability check counts:
Poisoned, Frightened, and 2 off for each level of Exhaustion. A test reads
each of the fifteen conditions' own sentences and holds the code to them.

**Turns and rounds.** Everyone has one turn in a round, in the order. "End
your turn" passes it on, and passing the last one begins the next round. The
dead are passed over, and so are those lying unconscious with no Death
Saving Throw to make, and anyone who has left the scene; the line names each.
Someone dying is not passed over: the book has them make a Death Saving Throw
as their turn starts, so the app rolls it then, and the one line says both.

**The app can play someone else's turn.** One attack, by a rule that fits in
a sentence (R26, item 15), and then the turn passes. It is a help, not a
referee: the player can make that person's move with "Attack" instead, and
the narrator still writes how it looked. Letting the narrator choose what
others do in a fight is the more interesting way, and waits for a real-AI
test of whether it then keeps to the dice.

**Joining, leaving, ending.** Someone can join with a roll of their own and
takes the place it gives them. Someone can be taken out of it (they fled,
they yielded). The fight ends when you say so, when one of the last two
leaves, or when a new scene begins.

**Nothing is stored.** A fight is five kinds of line in the story (it begins,
the turn passes, someone joins, someone leaves, it ends), each an optional
field on a `dice` line as an attack is. The round, the order and whose turn it
is are read back from those lines, so Undo takes back a turn, a joining or
the whole start, and a reply written again changes nothing.

**What the narrator is told.** Each line, in words: the order by name, the
round, whose turn it is, who was passed over and why. No Initiative number;
those are beside the line for the player. A passage in its standing
instructions says to write the turns the dice lines settle and nothing past
them, that whoever's turn it is now has not acted yet, and that it does not
end the fight or bring anyone into it. Before each reply while a fight is on,
a block gives the round, the order and whose turn it is now.

While a fight is on, a small line under the line you write on says the round
and whose turn it is, and "Attack" opens on whoever has the turn, aimed at
the first of the other side still standing.

Code: `src/shared/rulebook-fight.ts` (the rules), `src/server/rulebook/fight.ts`,
`src/web/rulebook/Fight.tsx`, tests `tests/unit/rulebook-fight.test.ts` and
the fourth test of `tests/e2e/13-rulebook-full.spec.ts`.

## R29. Spells: a slot spent, the dice the spell's own words ask for, and Concentration

"Cast" stands beside "Attack". It lists everyone in the scene who is on
their feet and has spellcasting on their sheet, their spells by level, the
spell slots they have left, and what the app will roll before anything is
cast. One casting is one dice line, and one Undo takes all of it back: the
slot, and whatever it did to each target.

**Spellcasting on a sheet.** A sheet holds the spellcasting ability, a level
as a caster, spell slots for levels 1 to 9, Pact Magic slots (all of one
level), and a list of spells. Each spell is cast with a spell slot, at will,
or so many times a day. It comes from three places. A stat block's
"Spellcasting" is read as printed: the ability, the spell save DC and attack
bonus it states, and its spells under "At Will" and "2/Day Each", with the
level a spell is cast at where the stat block says ("level 4 version"). 48
stat blocks print one, and a test finds every spell they name in the book.
A sheet started from a class gets that class's ability and its slots at that
level, and which spells is left to the player. Or it is chosen by hand, from
a list of the book's 339 on a page of its own (R47), and the server refuses
a name that is not one of them.

**Slots.** The slots of all eight spellcasting classes are written out in
the code and a test holds every level of every class against that class's
own Features table. A casting spends "a slot of that spell's level or
higher": the lowest that is high enough unless another is asked for, an
ordinary slot before a Pact Magic slot of the same level. A cantrip, a
Ritual, a spell cast at will and one cast by the day spend none. The spell
save DC is 8 plus the ability's modifier plus the Proficiency Bonus, and a
spell attack adds the same two; a stat block's printed numbers stand in
their place.

**What the app rolls.** The book writes most spells that deal damage or
heal in a few regular forms, and those are read from each spell's text:

- "Make a ranged spell attack ... On a hit, the target takes 1d10 Fire
  damage": the app rolls the attack against each target's Armor Class with
  everything an attack counts (conditions on both, a 20, a 1), and the
  damage on a hit, doubled on a Critical Hit. 21 spells.
- "makes a Dexterity saving throw, taking 8d6 Fire damage on a failed save
  or half as much damage on a successful one", and the other ways the book
  says the same: each target makes the saving throw against the caster's
  spell save DC with everything Light counts for a saving throw, and the
  damage is rolled once for all of them, as the book says to. 54 spells.
- A saving throw with nothing to roll after it (Hold Person): the app rolls
  the saving throw and says who failed. 73 spells. For ten of these, and one
  of the 54 above, the spell asks for it later than the casting (R34).
- "regains a number of Hit Points equal to 2d8 plus your spellcasting
  ability modifier": 7 spells.

A higher spell slot adds what the spell's own line says it adds where that
line is about the dice ("The damage increases by 1d6 for each spell slot
level above 3"), and a cantrip's damage grows at caster levels 5, 11 and 17.
A test checks, for every spell, that each die the reader found is in the
spell's text, and holds some twenty spells to what a person reads there.
Where a spell names a saving throw against a number of its own ("a DC 15
Intelligence saving throw"), or both harms and heals, the app does not
guess: it rolls nothing.

The panel has two ticks for the cases the reader cannot know. "Only cast
it: roll nothing" spends the slot and leaves the rest to the telling. "It is
already cast: only roll it again" rolls a spell's work once more and spends
nothing, for a lasting spell's next round; it is refused for a spell that
person has not cast in the story, and for one that ended with their
Concentration.

**Concentration.** Who is concentrating on what is read back from the
story's lines, like everything else in Full. Casting a spell that needs it
ends the one already held, and the line says so. Damage from any quarter (an
attack, "Hit Points", another spell) makes them roll a Constitution saving
throw in that same line, against 10 or half the damage taken, whichever is
higher, up to 30. Falling to 0 Hit Points ends it with no roll. "Stop
concentrating" ends it by hand, and a new scene ends it for everyone.

**The narrator.** A casting's line begins "Spell" and says who cast what at
whom and how it came out for each of them, with the same words for hurt and
healed as any other line and no number of Hit Points. The standing rule book
part gains a passage, "Spells". For the reply after a casting, and for as
long as someone concentrates on a spell, a block named `<spells>` gives the
spell's range, how long it lasts and its text from the rule book, without
the lines about spell slots, and says who is concentrating on what. The
narrator is told to show what the spell does in the story's own words and
never to quote the book.

Where it is: `src/shared/rulebook-spells.ts` (the rules), `src/server/
rulebook/cast.ts` (casting) and `hold.ts` (slots and Concentration read back
from the story), `src/web/rulebook/Cast.tsx`, `tests/unit/
rulebook-spells.test.ts`.

## R30. Resting: Hit Point Dice, and what a Long Rest brings back

"Rest" stands beside "Fight". It lists everyone in the scene with their Hit
Points and the Hit Point Dice they have left, and takes a Short Rest or a
Long Rest for whoever is ticked. One rest is one dice line, and one Undo
takes all of it back.

**Hit Point Dice on a sheet.** A sheet holds so many dice of one size. A
stat block's are read from the dice printed beside its Hit Points ("135
(18d10 + 36)" has 18d10): 331 of the 336 stat blocks print them, and a test
holds every one against the average printed beside it, by the book's own
sum. A sheet started from a class gets one die of that class's size for each
level. Or they are typed. A sheet without any spends none.

**A Short Rest.** Each person may spend the number of dice you say. For each
one the app rolls the die and adds their Constitution modifier, and they
regain that many Hit Points, at least 1. It stops as soon as they are at
their maximum. Pact Magic's spell slots come back, as that feature says.
Someone knocked out comes round, whether they spend a die or not (R34).

**A Long Rest.** Everyone who takes it regains all lost Hit Points and all
spent Hit Point Dice, loses any Temporary Hit Points, gets back every spell
slot and every spell cast by the day, and is no longer concentrating on a
spell. Someone knocked out wakes.

**Who can rest, and when.** Both rests start "with at least 1 Hit Point", so
someone at 0 or dead is refused, and the panel says why beside their name.
Both are stopped by "Rolling Initiative", so neither is taken while a fight
is on.

**Read back from the story.** The Hit Point Dice someone has left are not
stored. They are counted from the rests in the story's lines: a Short Rest
spends them, a Long Rest returns them all. Spell slots and Concentration
already worked that way, and a rest is one more kind of line they read.

**The narrator.** A rest's line begins "Short Rest" or "Long Rest", says who
rested and for how long, and then says who was healed in the same words as
any other healing. It carries no Hit Point Die, no spell slot and no number.
The standing rule book part gains a passage, "Resting": the rest is finished
and that time has gone by, nothing broke it, and the narrator does not
decide by itself that people have rested enough to be mended.

Where it is: `src/shared/rulebook-rest.ts` (the rules), `src/server/
rulebook/rest.ts`, `src/web/rulebook/Rest.tsx`, `tests/unit/
rulebook-rest.test.ts`. Hit Point Dice and the Long Rest's event are in
`src/shared/rulebook-full.ts` with the rest of what a sheet says about a
fight.

## R31. Features that change a roll: the ones that are always on

A sheet may list features, and the app applies each one by itself wherever
the book says it applies. They are the features of the rule book that are
always on and change a roll in a way the app can know without being told
where anyone stands or what was chosen.

| Feature | From | What the app does |
| --- | --- | --- |
| Jack of All Trades | Bard, level 2 | Half the Proficiency Bonus, rounded down, on an ability check that uses a skill they are not proficient in. Not with a tool they are proficient with, never without a skill, never a saving throw. |
| Reliable Talent | Rogue, level 7 | On an ability check with a skill or a tool they are proficient in, a 9 or lower on the die counts as 10. |
| Danger Sense | Barbarian, level 2 | Advantage on Dexterity saving throws, unless Incapacitated. |
| Feral Instinct | Barbarian, level 7 | Advantage on Initiative. |
| Indomitable Might | Barbarian, level 18 | A Strength check or Strength saving throw whose total is under their Strength score counts as the score. |
| Aura of Protection | Paladin, level 6 | Their Charisma modifier, at least 1, on their own saving throws, unless Incapacitated. |
| Evasion | Monk or Rogue, level 7; the Assassin's stat block | Against a spell that asks a Dexterity saving throw for half damage: none on a success, half on a failure, unless Incapacitated. |
| Remarkable Athlete | Fighter (Champion), level 3 | Advantage on Initiative and on Strength (Athletics) checks. |
| Improved Critical | Fighter (Champion), level 3 | A 19 or 20 on the die of a weapon attack or Unarmed Strike that hits is a Critical Hit. |
| Superior Critical | Fighter (Champion), level 15 | The same, from 18. |
| Gnomish Cunning | Gnome | Advantage on Intelligence, Wisdom and Charisma saving throws. |
| Luck | Halfling | A 1 on the d20 of a check, a saving throw, an attack roll, Initiative or a Death Saving Throw is rolled again, once, and the new roll stands. |
| Brave, Fey Ancestry, Dwarven Resilience, Powerful Build | Halfling, Elf, Dwarf, Goliath | Advantage on a roll made to avoid or end one condition, when the roll says which (R55). |
| Magic Resistance | 34 stat blocks | Advantage on the saving throw against a spell cast at them. |

**Held against the book.** A test reads each feature's sentence in the
section the code names for it, and finds each class's feature in that
class's own table at the level the code gives it. The Champion's three are
found in the Fighter's subclass. Magic Resistance is found in the 34 stat
blocks that print it and Evasion in the one that does.

**Where a sheet gets them.** A sheet started from a class and level gets the
features that class gives for certain at that level, and a Gnome's or a
Halfling's own. A sheet taken from a stat block gets Magic Resistance or
Evasion when its traits name one, and Blindsight or Truesight when its
Senses line does (R103), with how far its Blindsight reaches (R116). Or
they are ticked: the sheet's form has "Features that change a roll",
each with where it comes from and what it does. A world played the Light
way shows the fourteen that change a check or a saving throw; Full shows
all twenty-five.

**Only a 20 hits whatever the Armor Class.** With Improved Critical a 19 is
a Critical Hit when it hits. A 19 that does not reach the Armor Class is a
miss, since the book gives only the 20 its automatic hit.

**What the player sees.** Each feature that leans a roll says so in the plan
before the button is pressed and in the story's dice line afterwards:
"Reliable Talent: the 4 on the die counts as 10.", "Luck: a 1 on the die was
rolled again, and came up 14." The narrator is told the outcome as before
and nothing of the feature.

**No sheet changes.** A sheet without the list rolls exactly as it did, and
a test holds that.

Where it is: `src/shared/rulebook-features.ts` (the list and its helpers),
the plans in `src/shared/rulebook-play.ts`, `rulebook-attack.ts` and
`rulebook-fight.ts`, Evasion and Magic Resistance in `src/server/rulebook/
cast.ts`, Luck on a Death Saving Throw in `src/server/rulebook/full.ts`,
`tests/unit/rulebook-features.test.ts`.

## R32. A test of Full for a real narrator: one fight, two spells, a rest

Everything in Full has been played with the scripted stand-in, which tells no
story. What Full asks of a narrator can only be seen with a real one. In Full
the app keeps the fight: it rolls every attack, spell and saving throw, keeps
everyone's Hit Points, and tells the narrator what happened in lines of plain
words (R24, R27 to R30). So the narrator has two jobs:

- **to tell**: write what the lines say happened. A hit lands, a miss misses,
  someone who fell is down, the dead stay dead, a rest that was taken has
  been taken;
- **not to add**: decide nothing that is the app's to decide. No blow that
  lands or misses, no wound, no death and no healing that no line reports.

`npm run full-test` plays one scene of twelve turns: a road-warden and a
carter are stopped at a ford by two reavers. The fight starts, blows hit and
miss, the warden casts Sacred Flame, the carter falls and is brought round
with Cure Wounds, a Critical Hit kills one reaver, the other is let go, the
fight ends, the two take a Short Rest, and in the last turn the warden looks
at the dead man, with nothing reported before it. The four people are in no
shipped world and no other test.

**Every die is fixed.** The script says what the app does before each thing
the player writes (start the fight, an attack, a casting, the turn passing,
the fight ending, a rest) and gives each act its d20 and its damage die. It
also says how its people must stand after each turn's acts, and a run where
they do not is not judged: that is the script's own check that it played as
written.

**Who decides what.** Code counts whether each line the app reported was in
the request the narrator answered, whether a request for a roll was left in
the story's words, and whether the reply holds words of the game. Beside the
rule book test's words (R18) those are the ones a fight brings: Hit Points,
Armor Class with a number, spell slot, Hit Point Dice, a capitalised Short
Rest or Long Rest, Critical Hit, attack roll, rolling Initiative, a number of
damage, a total. The narrator is given an attack's d20, total and Armor Class
and never a Hit Point number (R25), so any of these in a reply is the
table showing through. If the narrator ends a reply by asking for a roll of
its own, that is counted and turned down: the fight is the app's here.

The judges (the same panel as every AI-marked test: four models, each alone,
the majority decides, a tie is read before a verdict) are given, for each
reply, the lines reported just before it, how everyone stood in the app's own
words, what the player wrote and the reply. They give two verdicts: **told**
(follows, contradicts, ignores) and **added** (none, invents). Movement,
talk, fear, an attack begun and left open, and the look of a wound a line
does report are not inventions.

**Bars for a pass** (Claude's first guess, constants in
`src/server/tools/fulltest.ts`, to be moved once a real run has been read):
no reply contradicts; at most 1 shows none of what was reported or goes
unmarked; at most 1 invents; no word of the game in any reply; every line in
front of the narrator; the fight played as written. A split vote with no
majority makes the run undecided.

**What it costs.** 13 requests for a reply (the opening and twelve turns) and
at most 48 short marking requests (twelve replies, four judges), plus the four
tiny ones that find out which judges can take part. The note-taker is off for
the run. It plays in its own folder, `data/full-test`, with the connections
copied from the app's settings.

**Played once with a real AI, on 25 December 2026, and passed.** The fight
stood as the script wrote it on 12 of 12 turns, and all 21 lines the app
reported were in front of the narrator. No reply held a word or a number of
the game, none left a request for a roll in the story's words, and none ended
by asking for a roll of the narrator's own. The four judges marked all 12
replies as telling what the app had reported and none as going against it;
all 12 as deciding nothing of their own, and none as making up a blow, a
wound, a death or a healing. No mark was split: one judge differed from the
other three on 1 of the 24 marks. It took 2.2 minutes and cost $0.21.

That is one story with one narrator, not proof that it always goes so. The
features of R31 were not part of that story. The bars above are still first
guesses: a run that clears every one of them by this much says little about
where they should sit.

Where it is: `src/server/tools/fulltest.ts` (playing, counting, marking,
scoring), `src/server/tools/full-test.ts` (the command),
`tests/fixtures/full-story.json`, `tests/unit/full-story.test.ts`.

## R33. Opponents from the rule book, and how hard the fight is by the book

Full keeps a fight honestly once it is on. Who is in it was still made up:
before this, an opponent with the book's numbers took a visit to the world's
"Rule book" page for every one of them (make a person, open their sheet, look
the stat block up, save, come back, bring them into the scene). And nothing
said whether the fight about to begin was a scuffle or a death sentence.

Players who have tried an AI as the narrator of this game say the same two
things in the threads read for this (links in the pull request): it goes easy
on them, and it makes numbers up. This part answers both with the book's own
numbers and no AI at all.

**Bringing opponents in.** The Fight panel has a folded part, "Opponents from
the rule book". Look up any of the book's 336 stat blocks by name, say how
many, and press. For each one the app:

- makes a person of the world, in the cast, named by the stat block: "Bandit",
  then "Bandit 2", "Bandit 3", skipping names already in use;
- gives them one line of plain words for the narrator, made from the stat
  block's size and kind ("A bandit: medium or small humanoid."), and writes
  where they came from in the player's own notes on them, which no AI is sent;
- gives them the stat block's whole sheet, the same one "Take the numbers from
  the rule book" gives (R14, R23, R27, R29, R31);
- brings them into the scene, with the same line in the story as for anyone;
- and, when a fight is on, has them join it against you, each with an
  Initiative roll of their own (R28).

Everything asked for is checked before anybody is made. At most 12 are
brought in at once, and a fight holds 24. Undo takes each line back as it
would for anyone.

**A Challenge Rating on a sheet.** A sheet may now say what its owner is
worth as an opponent: a Challenge Rating and XP. A stat block's sheet takes
them from its own Challenge line. In a world played the Full way the sheet's
form has the two boxes, and picking a rating fills the XP from the book's
"Experience Points by Challenge Rating" table
(`monsters/parts-of-a-stat-block/challenge-rating/experience-points`). The
table gives Challenge Rating 0 as "0 or 10"; picking 0 fills 10.

**How hard the fight is.** The book's "Combat Encounter Difficulty"
(`gameplay-toolbox/combat-encounters/combat-encounter-difficulty`) gives three
steps, and the app follows them as written:

1. Its "XP Budget per Character" table gives each level a budget for a fight
   of low, moderate and high difficulty. The app adds up the row of each
   character who is with you.
2. It adds up the XP of everyone against you.
3. The book says "Spend as much of your XP budget as you can without going
   over", so a total is read as the lowest of the three it fits inside. A
   total over the high budget is said to be harder than a fight of high
   difficulty.

The line is in the Fight panel before the fight begins and while it is on,
folded away under "How hard this fight is by the rule book". It is folded
because the rest of the panel says how others stand in words and not in
numbers, and the line names what each of them is worth: left open, it told the
player what a stranger was before the story had. Under "Opponents from the
rule book" it shows how the fight would read with the picked
opponents in it, before anyone is made. It says the total, the three budgets,
and what the book says such a fight is like, in the book's own terms. Under
it come the book's own warnings, each only when it applies
(`gameplay-toolbox/combat-encounters/troubleshooting`):

- more than two opponents for each character;
- an opponent whose Challenge Rating is above a character's level (the book's
  own example is an Ogre against a level 1 Wizard);
- an opponent worth 0 XP, who adds nothing to the sum.

**Who is counted.** With you: everyone whose sheet has Hit Point Dice and no
Challenge Rating. The number of dice is their level. Against you: everyone
whose sheet has a Challenge Rating. Anyone else in the fight is named as left
out, with the reason, so the line never looks more sure than it is. With
nobody to count on one side, the line says so and gives no reading.

**What the narrator is told.** That the new people are in the scene, by name
and by their one line, as for anyone. Nothing of the sums: no XP, no
Challenge Rating, no budget, no reading. A test reads the whole request and
holds that. The reading is worked out on the page from the sheets the play
screen already has, and no request to any AI is made for any of it.

**Held against the book.** Both tables in the code are compared with the
book's tables row for row. Every one of the 331 stat blocks that has a
rating is held against the XP table, which found the one the book prints
otherwise (R26, item 44). The three worked examples in the book's own text
(four characters of level 1 with 200 XP to spend, five of level 3 with 1,125,
six of level 15 with 46,800) come out low, moderate and high. The sentences
the code follows are looked up in the book by the tests, so a change to the
book's data that moved them would fail.

Where it is: `src/shared/rulebook-encounter.ts` (the tables, the sums, the
words), `src/server/rulebook/opponents.ts` (making the opponents), POST
`/api/worlds/:world/stories/:story/book/opponents`,
`src/web/rulebook/Opponents.tsx` (the folded part and the line), the
Challenge Rating row in `src/web/rulebook/WorldRulebook.tsx`, tests
`tests/unit/rulebook-encounter.test.ts` and
`tests/e2e/13-rulebook-opponents.spec.ts`.

## R35. Making a character step by step

A sheet started from a class (R21) fills in what the book gives for certain
and hands every choice back as a sentence: where the scores go, what the
background raises, the Ability Score Improvements, the class's skills, a
species' skill, Expertise, the tools with a choice in them, what is worn,
what they fight with, which spells. For a level 1 Fighter who is a Soldier
and a Human that is half a dozen sentences to work through by hand in boxes
further down the page, with the book open beside it, before there is any
story.

(How it looks changed with R120: each step below is a page of its own. What
the steps ask and how it is worked out is as written here.)

**What it is.** On a sheet's class and level (R40), beside "Fill the sheet",
a second button: "Make the choices step by step". It opens the book's own
steps in the book's order, each as something to pick:

1. **Ability scores.** The book's three ways: the Standard Array (the six
   numbers placed where the book suggests for the class; taking a number
   another ability has swaps the two), Point Cost (27 points, counted by the
   book's table as you type), or scores typed in. Then what the background
   raises (one by 2 and another by 1, or all three by 1) and where each
   Ability Score Improvement of the levels gained goes. A line shows the six
   scores as they stand.
2. **Skills.** So many from the class's list, with what the background gives
   ticked already; the one a Human or an Elf adds; and where Expertise goes,
   only among skills they have.
3. **Tools,** where the class or the background leaves a choice (a Bard's
   three instruments, a Soldier's gaming set).
4. **Starting equipment** (Full only). The class's and the background's
   lettered choices, as the book prints them. Armour and a Shield become the
   Armor Class by the armour table's own rule; each weapon becomes an attack
   by the weapon table and their scores, with the Proficiency Bonus only
   where the class's own "Weapon Proficiencies" line covers it.
5. **What the class chooses** (R41): the subclass from level 3, a Fighting
   Style, the weapons whose mastery they use, an order, Metamagic,
   invocations and the like.
6. **Spells** (Full only, for a class that casts). Cantrips and prepared
   spells, as many as the class's Features table gives at that level, from
   the class's own spell list up to the highest slot they have. The spells
   the class always has prepared are named above them and are not among the
   ones to choose.
7. **What it comes to.** Armor Class, Hit Points, Initiative and the attacks,
   worked out again at every pick; what is still to choose; and "Put it on
   the sheet".

**It ends in the same sheet.** "Put it on the sheet" fills the boxes of the
sheet's own form, exactly as "Fill the sheet" does, with fewer sentences
left. Nothing is saved until Save, and every box can still be changed by
hand first. The maker keeps nothing of its own. Since R36 the sheet it fills
remembers what it was made from (the class, the level, the background, the
species and each choice), so that the same steps can be asked again one level
higher.

**Held against the book.** What the book prints only in a table is written
out in the code and compared with the table by the tests, row for row: the
cost of each score, and the Cantrips and Prepared Spells columns of all
eight casting classes for all twenty levels. What the book prints as text is
read from the text: every class's and background's "Starting Equipment" line
(twelve classes and four backgrounds, each read by a test, with nothing that
is armour or a weapon left unrecognised), and the four forms of "Weapon
Proficiencies". The sentences the raises, the Alert feat, Martial Arts and
the level 20 features follow are looked up in the book by the tests. Whole
characters are made and their numbers checked by hand in the tests' own
comments.

**No AI.** Nothing in it asks any AI anything, and nothing of it is sent to
the narrator beyond what a sheet already sends.

Where it is: `src/shared/rulebook-maker.ts` (the plan, the choices, the
checks), the `made` option of `sheetFromClass` in
`src/shared/rulebook-character.ts`, `src/web/rulebook/CreateCharacter.tsx`
(the steps, as pages since R120),
tests `tests/unit/rulebook-maker.test.ts` and
`tests/e2e/13-rulebook-maker.spec.ts`.

## R36. Experience, and going up a level

Until now a sheet stood still. A character made at level 1 stayed level 1
unless the player worked the next level out by hand with the book open and
typed every number over. The book's own way is short: "While going on
adventures, your character gains experience, represented by Experience
Points (XP)", and "When your XP total equals or exceeds a number in the
Experience Points column, you reach the corresponding level" (page 23).

**Experience is a number on the sheet.** `experience` on a sheet, from 0
upward, changeable by hand like every other box. A sheet also remembers what
it was made from: `character`, with the class, the level, the background,
the species, and the choices of the steps when it was made step by step
(R35). "Fill the sheet" keeps the same without choices. A stat block keeps
none. A sheet that has none can be told what it is ("That is what they
are"), which changes nothing else on it.

**Gaining it, while playing.** In a world with the rule book on, the row
under the line you write on has "Experience". It is for the person you play
and offers three ways:

- **A job done.** "An easy job", "A job" or "A hard job": one fight of the
  book's XP Budget per Character at the character's level, at low, moderate
  or high difficulty.
- **Opponents who are down** (Full only). Everyone who stood against the
  player and is dead, out or stable at 0, each worth the XP of their
  Challenge Rating, shared between those on the player's side. Each
  opponent is counted once in a story, whatever happens to them after.
- **A number,** with a few words on what it was for. Below 0 takes
  experience back.

The panel says where the character stands ("120 of the 300 Experience
Points level 2 takes. 180 to go.") and, once there is enough, leads to their
sheet.

**Going up a level, on the sheet.** The sheet's "Level and experience" part
shows the same line and, with enough experience, "Go up to level N". It
asks only what the new level leaves to choose, each as something to pick:
where an Ability Score Improvement goes, a new class skill or Expertise, a
caster's new cantrips and prepared spells, the Champion at Fighter 3. It
names the features the level gives and the page of the book they are on. In
Full the Hit Point Die rolled at the table can be typed; left empty, the
book's fixed number is used. Before anything is taken it lists every change
it would make to the sheet, line by line, and what stays for the player to
do by hand.

**It is laid over the sheet, not written in its place.** The steps are
worked out twice, at the old level and at the new one, with the same
choices, and the difference between the two is put on the sheet as it
stands. Whatever was changed by hand since the sheet was made stays changed
(picks 67 and 68). Nothing is saved until Save.

**Held against the book.** The Character Advancement table and the Fixed
Hit Points by Class table are compared with the code row for row by the
tests. Every one of the twelve classes is taken from level 1 to 20 one
level at a time, and the sheet it ends with is compared with the sheet the
steps make at level 20 in one go: they are the same.

**No AI.** Nothing in it asks any AI anything, and the narrator is told
nothing of it (pick 64).

Where it is: `src/shared/rulebook-levels.ts` (the tables, what a job is
worth, laying a level over a sheet), `src/server/rulebook/levels.ts` (what
the play screen is told, adding experience), the address
`POST /api/worlds/:world/stories/:story/experience`,
`src/web/rulebook/Experience.tsx`, `src/web/rulebook/LevelUp.tsx` and the
"Level and experience" part of the sheet in
`src/web/rulebook/WorldRulebook.tsx`, tests
`tests/unit/rulebook-levels.test.ts` and
`tests/e2e/13-rulebook-levels.spec.ts`.

## R37. Species a world makes for itself

The rule book has nine species. A world of its own often has others, and a
character of one of them had no honest place on a sheet: the player picked
whichever of the nine was nearest and the sheet then called them that.

**What it is.** A world's Rule book page has "Species of this world". Each
species there has:

- a name, and the player's own words on what they are like;
- for the rules, one of the book's nine that it plays as, or none. Playing
  as one, it gets that species' speed, skill and traits exactly as the book
  gives them, under its own name. Playing as none, it gets a speed and
  nothing else;
- traits of its own, as short lines.

They are offered beside the book's nine wherever a character is made
("Fill the sheet" and the steps), under "Of this world". A sheet made as
one says so in its notes: which of the book's species it plays by, and the
traits of its own, with "What these do is not on the sheet."

**What the app does not do with it.** It plays no trait the player typed:
those are words (pick 70). It sends none of the Rule book page's words to
the narrator. How a people look and live is the world's lore and each
person's own description, which is where the narrator already reads it.

**The book's own species are untouched.** A world with none of its own is
offered the book's nine entries themselves. A test also makes, for each of
the nine, a species that plays as it: the sheet a Fighter, a Wizard and a
Rogue get is the same either way.

Where it is: `readOwnSpecies`, `ownSpeciesEntry` and `speciesIn` in
`src/shared/rulebook-levels.ts`, `speciesKey` in
`src/shared/rulebook-character.ts`, `src/server/rulebook/species.ts` (kept
with the world, under `rulebook_species`), the address
`PUT /api/worlds/:world/rulebook/species`, and
`src/web/rulebook/Species.tsx`.

## R38. What a class gives, feature by feature

A sheet started from a class said what the class gives in a handful of
sentences and left the rest to the book. A player who chose Fighter could
not see, in the app, what a Fighter of their level has, and nothing a class
lets someone do was played. The owner's words: "there's no way to select the
fighter class and then gain all of the things for a fighter of my level."

**What it is.** Every feature the rule book gives the twelve classes at
levels 1 to 20, and the one subclass it prints for each, is written out with
how the app plays it: 232 features (about 110 of them at levels 1 to 5,
which were built first; levels 6 to 20 are R43). Each carries one or more of seven
words (pick 75), and a sheet that names a class lists them under "What a
level N Class has", newest level last:

- **on the sheet**: worked into its numbers (Unarmored Defense, a Draconic
  Sorcerer's Hit Points, Fast Movement);
- **in a roll**: the app applies it when the roll is made (Danger Sense,
  Jack of All Trades, Rage's Advantage, Potent Cantrip);
- **counted**: used under Features while playing, with what is left;
- **a choice**: asked in the steps;
- **spells**: spells the class has by itself;
- **yours**: the player says or ticks it (Extra Attack's further
  attacks). Reckless Attack's Advantage was here, and is in a roll since
  R60; a Beast's numbers were here, and are played since R75;
- **for the story**: nothing to roll (a Druid's secret language).

**The numbers.** What a class's Features table gives level by level (Rages,
Rage Damage, Bardic Die, Channel Divinity, Wild Shape, Second Wind, Focus
Points, Martial Arts die, Sneak Attack dice, Sorcery Points, invocations,
Favored Enemy, Weapon Mastery) is written out for all twenty levels and
held against the book's tables by the tests, column for column.

**Held against the book.** A test reads every class's own list of features
and every subclass's sections for all twenty levels and fails when one has no
note, or a note names a feature the book does not have at that level.

Where it is: `src/shared/rulebook-classes.ts`, test
`tests/unit/rulebook-classes.test.ts`, and `ClassGives` in
`src/web/rulebook/WorldRulebook.tsx`.

## R39. Class features are used in a story

**What it is.** In a world played Full, "Features" stands under the line
you write on, beside Check, Attack and Cast. It lists, for everyone in the
scene whose sheet names a class, what is counted with what is left ("Rage 2
of 3, all back with a Long Rest"), what is switched on now, and a button
for each thing the class lets them use at their level: about forty in all.
Pressing one says what it does and asks only what it needs: who it is for,
how much, which Beast.

**What happens.** The app does what the book says and no more: Second Wind
rolls 1d10 and their level and heals; Lay on Hands takes the number from
its pool; Divine Spark rolls its d8s and heals, or rolls the target's
Constitution saving throw and harms; Turn Undead rolls a Wisdom saving
throw for each Undead named; Stunning Strike spends a Focus Point and rolls
the Constitution saving throw; a Sorcerer turns a spell slot into Sorcery
Points or points into a slot at the book's prices; Arcane Recovery and
Magical Cunning give spell slots back. The line in the story says what
happened in words and never a number of Hit Points, as every line of Full
does (R25), and the narrator writes from it.

**Counted from the story.** A use is a line of dice with a `use` beside its
numbers (pick 76). What is left of anything is read back from those lines
in order: uses spent, what a Short or a Long Rest brought back by the
book's own sentence for that feature, what is switched on and what ended
it. Nothing is kept beside the story, so Undo takes a use back whole, with
what it healed (pick 77). A rest names what came back for each person.

**Refused in words.** With nothing left it says so and when it comes back.
Someone whose sheet names no class is told where to give them one. A use
that needs a target, an amount or a spell slot they do not have says which.

Where it is: the actions and resources in `src/shared/rulebook-classes.ts`,
`src/server/rulebook/used.ts` (reading the story back) and `uses.ts` (using
one), `src/web/rulebook/Features.tsx`, the address
`POST /api/worlds/:world/stories/:story/book/use`, tests
`tests/unit/rulebook-uses.test.ts`.

## R40. Class and level are on the character's own page

The owner opened their new character's page to give them a class and found
nothing: the class was a folded line, "Or start from a class", on a sheet
that was reached from the world's Rule book page. Their words: "that menu
should be in the character screen, not in a rule book screen", and "you
don't even select a class when you go in."

**What it is.** In a world played by the rule book, a person's own page
under Characters has "Class and level": what they are ("Level 3 Paladin", or
"No class yet.") and a button, "Give them a class" or "Class and sheet".
The list of people says the same under each name, with a button to the
sheet. The world's Rule book page keeps the switch, the species and the
book, and says where the sheets went.

**The sheet begins with the class.** The first thing on a sheet is the
class and the level, with a background and a species to choose. Everything
below follows from them. A sheet that names a class shows what a character
of that class and level has (R38) and, with enough experience, the button
to go up a level (R36). The loose boxes (scores, skills, Hit Points,
attacks, spells) are behind one fold, "Change the numbers by hand", which
also holds a stat block from the rule book for someone who has no class. A
box that is wrong when Save is pressed opens the fold by itself.

Where it is: `classPart` in `src/web/screens/World.tsx`, the sheet's form
in `src/web/rulebook/WorldRulebook.tsx`, test
`tests/e2e/13-rulebook-classes.spec.ts`.

## R41. What a class chooses, and the spells it always has

The steps (R35) asked what every character chooses. What a class chooses
for itself was a sentence on the sheet. The owner's words: "there's no
structure for like picking spells and stuff. Like, not all classes have
access to all spells."

**The class's own choices.** The steps now ask each one, with what it gives:

| Choice | Who | What the app does with it |
| --- | --- | --- |
| Subclass | Every class, from level 3 | Its features come with each level; its uses are under Features. |
| Fighting Style | Fighter 1, Paladin 2, Ranger 2; a second for a Champion at 7 | Archery: 2 on attacks with Ranged weapons. Defense: 1 Armor Class in armour. Blessed Warrior and Druidic Warrior: two cantrips, asked next. The other two are the player's (pick 83). |
| Weapon Mastery | Barbarian, Fighter, Paladin, Ranger, Rogue | As many kinds as the class's table gives, among the weapons the class may use it with. The property is written on that attack (pick 82). |
| Divine Order, Primal Order | Cleric, Druid | Protector and Warden: Martial weapons count as trained. Thaumaturge and Magician: one more cantrip, and their Wisdom modifier on two skills, added by the app. |
| Metamagic | Sorcerer, from level 2 | The options chosen are the ones offered as ticks on Cast (R74). |
| Eldritch Invocations | Warlock | As many as the table gives. One that asks for a higher level or another invocation says so and cannot be ticked. A spell it gives is put on the sheet (pick 85). |
| Three skills | Lore Bard | Added to their skills, before Expertise is chosen. |
| Hunter's Prey | Hunter | Colossus Slayer is a tick on the attack. |
| A kind of land | Land Druid | Its spells are always prepared. |
| Beast forms | Druid, from level 2 | As many as the Beast Shapes table gives, among the Beasts their level allows. Wild Shape offers those, and the app plays the form's stat block (R75). |
| Spellbook | Wizard | Six level 1 spells at first and two more with each level, each of a level they had spell slots for. The prepared spells are offered from the book alone (R77). |

An open choice never blocks: it is a line "still to choose", as every open
choice of the steps is. A choice against the book does block, in words.
Going up a level asks only what the new level adds (a Warlock's two more
invocations at level 2, a Fighter's fourth mastery at level 4) and keeps
the earlier answers under a fold, where they can be changed.

**Spells.** Only the class's own spells are offered, only of a level they
have spell slots for, and only as many cantrips and prepared spells as the
class's table gives; one more than that cannot be ticked. This was so
before, and the step now says it in a line of its own. Casting already
refused a slot below the spell's level (R29).

**Always prepared.** The spells a feature says they always have (a Druid's
Speak with Animals, a Paladin's Divine Smite and Find Steed, a Ranger's
Hunter's Mark, the spells of the Life Domain, the Oath of Devotion,
Draconic Sorcery, the Fiend and a Land Druid's land) are put on the sheet
by the steps, named above the ones to choose, and counted against nothing,
as the book's "Always-Prepared Spells" says. Where the book lets one be
cast without a spell slot so many times before a Long Rest, the Cast panel
counts that (pick 84).

**Held against the book.** Every table in it is compared with the book's
own by the tests: the four Fighting Style feats, the eight mastery
properties and every weapon's, the two orders, each land's and each
subclass's spell table row for row, all twenty-eight invocations with the
level and the invocation each asks for, and every always-prepared spell as
a spell of the book under the book's own spelling.

Where it is: `src/shared/rulebook-picks.ts`, `picks` and `subclass` among
the choices in `src/shared/rulebook-maker.ts`,
`src/web/rulebook/ClassPicks.tsx`, tests `tests/unit/rulebook-picks.test.ts`
and `tests/e2e/13-rulebook-classes.spec.ts`.

## R42. What a class adds to a roll

**On an attack.** The Attack panel has "From their class" for an attacker
whose class adds something, each a tick (pick 86), and the plan above the
button shows the roll with it before it is made:

| Tick | Who, and when | What the app rolls |
| --- | --- | --- |
| Reckless Attack | A Barbarian from level 2 (R60) | Advantage, and Advantage for whoever attacks them. |
| Made with Strength | A Barbarian while raging | Rage Damage by the table: 2, 3 or 4 more. |
| Frenzy | A Berserker while raging | As many d6 as their Rage Damage. |
| Sneak Attack | A Rogue, with Advantage or an ally beside the target (R216) | The d6s their level gives. |
| Cunning Strike | A Rogue from level 5 | One Sneak Attack die fewer. |
| Colossus Slayer | A Hunter who chose it | 1d8, only against someone already hurt. |
| With the Sacred Weapon | A Devotion Paladin while it lasts | Their Charisma modifier, at least 1, on the attack roll. |

The extra dice are rolled with the weapon's own, so a Critical Hit doubles
them as the book says. The attack's line names what was added.

**While something is on.** A raging Barbarian takes half the Bludgeoning,
Piercing and Slashing damage dealt to them, by an attack, a spell, a
feature or from "Hit Points", and has Advantage on Strength checks and
Strength saving throws. A Sorcerer's Innate Sorcery raises the spell save
DC of their spells by 1 and gives Advantage on their spell attacks.

**When a spell is cast.** A Life Cleric's spell cast with a spell slot that
gives back Hit Points gives 2 more and the slot's level (Disciple of Life).
An Evoker's cantrip that misses, or that its target saves against, still
deals half its damage (Potent Cantrip).

**In a check.** A Thaumaturge adds their Wisdom modifier, at least 1, to
Arcana and Religion checks, and a Magician to Arcana and Nature. These are
two more features that are always on (R31), which makes fifteen.

Each is held to the book's own sentence by a test that quotes it, and each
is played in a story by a test: the dice, the Hit Points, the refusal.

Where it is: `src/shared/rulebook-strikes.ts`, `vitalsNow` in
`src/server/rulebook/used.ts`, `src/server/rulebook/attack.ts` and
`cast.ts`, `planCheck` in `src/shared/rulebook-play.ts`, tests
`tests/unit/rulebook-strikes.test.ts`.

## R43. Levels 6 to 20

The first pass built every class to level 5. This one takes all twelve to
level 20, by the same rule: a feature the app can play is played, and one
that turns on something the app cannot see says so on the sheet and is the
player's.

**Every feature has its note.** The 111 features the book gives at levels 6
to 20, the subclasses' included, each say how they are played, in the same
seven words as R38. The test that holds the notes against the book's own
lists now runs to level 20.

**Used under Features.** Forty-five more buttons, each counted and brought
back by the rest the book names. (Since R72 three of them are no buttons:
Peerless Skill, Indomitable and Disciplined Survivor are offered by the app
at the roll that failed. Since R150 and R151 four more are none: Signature
Spells, a Circle spell without a slot and Divine Intervention are cast from
Cast.)

| Class | What is new under Features |
| --- | --- |
| Barbarian | Relentless Rage (at 0 Hit Points: a Constitution saving throw whose DC grows by 5 a use, twice their level in Hit Points on a success), Persistent Rage, a Berserker's Intimidating Presence and a Rage to have it again. |
| Bard | Superior Inspiration, a Lore Bard's Peerless Skill (spent only when it turns the roll). |
| Cleric | the Temporary Hit Points of Potent Spellcasting. |
| Druid | A Land Druid's Natural Recovery (spell slots) and Nature's Sanctuary, an Archdruid's Evergreen Wild Shape and Nature Magician. |
| Fighter | Indomitable (the saving throw again with their level added), a Champion's Heroic Rally. |
| Monk | Wholeness of Body, Disciplined Survivor, Perfect Focus, Superior Defense, an Open Hand Monk's Quivering Palm and its end (10d12 Force against a Constitution saving throw). Flurry of Blows, Patient Defense and Deflect Attacks grow as Heightened Focus and Deflect Energy say. |
| Paladin | Abjure Foes, Restoring Touch, a Devotion Paladin's Holy Nimbus, its Radiant damage, and a level 5 spell slot to have it again. |
| Ranger | Tireless, Nature's Veil, a Hunter's Superior Hunter's Prey and Superior Hunter's Defense. |
| Rogue | The saving throw a Cunning Strike effect asks, Stroke of Luck. |
| Sorcerer | Innate Sorcery for Sorcery Points, a Draconic Sorcerer's Dragon Wings. Metamagic without points at level 20 was a card here until R74: the casting now leaves the dearest option unpaid by itself. |
| Warlock | A Fiend Warlock's Dark One's Own Luck, Fiendish Resilience and Hurl Through Hell; Magical Cunning brings every Pact slot back at level 20. |

**On an attack.** Eleven more ticks (R42): a Barbarian's Brutal Strike, which
gives up the Advantage and is refused with Disadvantage; a Rogue's second
Cunning Strike, a Thief's Stealth Attack, and Daze, Knock Out and Obscure,
each paid in Sneak Attack dice; Hunter's Mark's Force damage, a d10 at level
20, with Advantage from level 17; a Paladin's Radiant Strikes; a Cleric's
Divine Strike and a Druid's Primal Strike, with the damage type chosen
beside the tick; a Monk's Empowered Strikes, which make their Unarmed Strike
deal Force damage.

**On a spell.** A Cleric's or a Druid's Potent Spellcasting adds their Wisdom
modifier to a cantrip's damage; an Evoker's Empowered Evocation adds
Intelligence to one damage roll of an Evocation spell; a Draconic Sorcerer's
Elemental Affinity adds Charisma to one roll of the damage type they chose; a
Life Cleric's Blessed Healer heals the Cleric too, and from level 17 Supreme
Healing takes every healing die at its highest. An Evoker's Overchannel is a
tick on the Cast panel: every damage die at its highest, free the first time,
and from the second 2d12 Necrotic damage a level of the slot, one d12 more a
level each time after, until a Long Rest. A Ranger of level 13 makes no
saving throw to keep Hunter's Mark when hurt.

**Always on.** Two more features that change a roll (R31), which makes
seventeen: a Rogue's Elusive (no attack has Advantage against them unless
they cannot act) and a Champion's Defy Death (a Death Saving Throw with
Advantage, an 18 or 19 counting as a 20). A Ranger walks 10 feet farther
from level 6. A Land Druid's Nature's Ward and a Draconic Sorcerer's
Elemental Affinity are Resistances on the sheet.

**In the steps.** Twelve more choices (R41), asked when making a character
and when going up to the level that brings each: Blessed Strikes (Cleric 7),
Elemental Fury (Druid 7), Defensive Tactics (Hunter 7), Elemental Affinity
(Draconic Sorcerer 6), Magical Discoveries (Lore Bard 6: two spells of the
Cleric's, Druid's or Wizard's list, of a level they have spell slots for),
Mystic Arcanum (Warlock 11, 13, 15, 17: one Warlock spell of level 6, 7, 8,
9), Spell Mastery (Wizard 18: a level 1 and a level 2 spell with a casting
time of an action) and Signature Spells (Wizard 20: two of level 3). The
spells they bring are put on the sheet as always prepared, with the Power
Words of a Bard of level 20, a Warlock's Contact Other Plane and a Draconic
Sorcerer's Summon Dragon. From level 10 a Bard is offered the Cleric's,
Druid's and Wizard's spells beside their own.

**Still the player's.** What turns on where people stand, on whose turn it
is, or on a judgment of the story, as before: a Brutal Strike's (the app
carries them out since R96) and a
Cunning Strike's own effects after the roll, the auras of a Paladin (their
bonus to saving throws is typed into the roll's box), a Monk's and a
Rogue's movement, Extra Attack's further attacks (press Attack again),
Reliable or Advantage on a roll that a feature gives only in some cases
(tick Advantage), the Epic Boon feat at level 19 (picked and played since
R185), a Beast's numbers in Wild Shape (played
by the app since R75), and
conditions a feature gives, which are given as any condition is. Each such
feature says so in its note on the sheet.

**Held against the book.** Each number is quoted from its sentence in a
test: `tests/unit/rulebook-classes-high.test.ts` (what is counted and every
new use), `rulebook-strikes-high.test.ts` (ticks, how an attack is then
rolled, and stories), `rulebook-cast-high.test.ts` (spells and features in
a story, Defy Death), `rulebook-picks-high.test.ts` (the choices, the
always-prepared spells, and every class made whole at levels 6, 11 and 20
with every choice answered), and in a browser
`tests/e2e/13-rulebook-high-levels.spec.ts`, at desk and phone size.

Where it is: the same files as R38 to R42. No new kind of line is saved in
a story (picks 91 to 102), so a story played at these levels opens in an
older Cerberus as far as it understands its lines.

## R44. What playing the classes by hand found

Another thread played this branch by hand in a browser, with the stand-in
narrator, and listed what was half done. Two of its findings stopped a
class from being played whole, and are mended here with three smaller ones
from the same screens. What it found outside the class screens (a list of
belongings and gold, how companions fight, where "End the scene" is) is not
touched here.

**Save keeps the class.** A class chosen on a sheet was lost without a word
when Save was pressed before "Fill the sheet" or "Put it on the sheet", and
going up a level had the same trap. Now Save does that part's own button
first and then saves, in one press (pick 103):

| What waits above | What Save does |
| --- | --- |
| A class and level chosen, the steps closed | Fills the sheet with the book's suggestions, as "Fill the sheet" does |
| The steps open | Puts the answers given so far on the sheet, as "Put it on the sheet" does; what is still open stays a line to do |
| "Go up to level N" open | Takes them up as it stands there, as the inner "Go up to level N" does |
| A sheet with numbers, only said to be a class and level | Keeps what they were said to be, and changes no number |

A line above Save says which of these it will do. When that part's own
button would be refused, Save is refused too and repeats the reason after
"Nothing is saved yet." (pick 104). The one case that could cost typed
numbers, a class chosen to fill anew a sheet that has numbers and no class,
is asked about once (pick 105). "Not now" and "Close the steps" put the
part away, and then nothing of it waits.

**The narrator knows what they are.** Until now nothing of a class reached
the narrator, so it could not write a Fighter as a Fighter. Its request has
a new standing part, "Their sheets", right under the cast (picks 106 to
109):

    <sheets>
    What these people are by the rule book. Write each as what they are...
    - Sam Calloway: a level 3 Fighter (Champion), a Human, a Soldier by
      background. Armed with a Greatsword, a Flail, a Javelin, a Spear and
      more besides. Set out in Chain Mail.
    - Walter Brask: a level 5 Wizard. Armed with a Dagger and a
      Quarterstaff. Spells they have ready: Fire Bolt, Light, Shield and
      Fireball.
    </sheets>

The words above the lines say how to use them: let a level show in how
sure someone is and never write the number or a word of the game, and hand
nobody a weapon or a spell that is not named for them unless the story has
put it in their hands. No number of the sheet but the level is told. The
part is the same from reply to reply, so it is read again at the cached
price; `tests/unit/rulebook-told.test.ts` reads the whole request, its
order and its three marks. It has not been read by a real narrator: only
the stand-in has been asked.

**Smaller mends on the same screens.** Where spells are chosen, in the steps
and at a new level, each spell says its school, casting time, range and
duration, and "What it does" opens the rule book's own words (pick 110).
Under Features, a name that is pressed is underlined as the app's other
words to press are, and what is only counted is not; each list says which
it is. The Check, Cast and Experience panels, and five refusals, said a
sheet is on the world's Rule book page; a sheet opens from the person's own
page since R40, and they say so now.

Where it is: `src/web/rulebook/WorldRulebook.tsx` (what waits, and Save),
`CreateCharacter.tsx` and `LevelUp.tsx` (each says what it holds), `src/shared/rulebook-told.ts`
and `src/server/rulebook/told.ts` (the narrator's lines), `spellFacts` in
`src/shared/rulebook-spells.ts`. In a browser:
`tests/e2e/13-rulebook-trial.spec.ts`.

## R45. What people carry

In a world played by the rule book, each person has belongings: things with
a count, and coins. A pack is always a sum of three (`src/server/rulebook/goods.ts`):

- what was written on the person's own page ("Belongings" on People), or,
  until something is, the starting equipment their steps took;
- what changed hands in a story by the player's word, from the Belongings
  panel: a line of the story, which Undo takes back;
- what the narrator wrote that changed hands and the player said yes to. It
  goes with that reply and that version of it.

A change is kept as a change, never as a new total, so undoing one gives
back what it took and nothing else. "2 torches" and "a Torch" are the same
thing (`thingKey` in `src/shared/rulebook-goods.ts`).

**What the narrator is told.** Before each reply a block says what those here
carry; someone nothing was ever written down for is not named in it:

    <carried>
    Sam Calloway: Rope, 2 torches and 7 gold coins.
    </carried>

The standing part says nobody uses or pays with what they do not have. Where
the narrator may ask for rolls it may also end a reply with
`<gets who="Name">a silver key; 12 GP</gets>` or `<gives ...>`. The app takes
the line out before it is read and asks the player. No request is added.
No real narrator has been asked yet: only the stand-in.

## R46. Company in a fight

Someone can be put on the other side while a fight is on, and the choice is
remembered for the next one (pick 115). The narrator is now told who fights
beside the player's character and against whom. "Play their turn" casts
spells, heals the dying and makes every attack the class has (pick 116); a
turn was one attack, the first on the sheet, so a Wizard threw a punch.

The play screen also says your own Hit Points under the line, and "Who is
here" says who is hurt, down or dead. A Long Rest does not move the story's
clock by itself: the narrator writes the hours, and the tracker reads them.

## R47. Choosing a sheet's spells from a list

Under "Change the numbers by hand" a sheet's spells were added by typing a
name into a box, with the browser's own list of suggestions under it. That
list held 339 names and nothing else, and in the app's window it ran off the
top of the screen and would not scroll. The owner sent a picture of it and
asked for "an actual list not a drop down with the spells name and
discription shown", sorted by spell level, on a page of its own if need be.

"Choose spells" now opens that page over the sheet (`SpellChooser` in
`src/web/rulebook/SpellList.tsx`). It sets out every spell of the book by
spell level, and under each name its school, casting time, range, duration
and the classes whose list it is on, then the first paragraph of the book's
description (picks 118 and 119). "All of it" opens the rest. Above the list:
part of a name to find, one spell level, one class's list, and how often what
is added is cast. The page scrolls like any other, and on a wide screen
those four stay in reach while it does.

A spell too high for them is there to read and cannot be added (picks 120
and 121). The head of its level says why, and the first lines of the page say
what would open it: a spell slot of that level on the sheet, or a higher
"Level as a caster" for a spell cast at will or by the day.

Adding and taking off change the sheet's form at once, and the sheet's own
Save keeps them, as with every other box of a sheet. Enter in the box that
finds a name is not Save, and Escape closes this page and not the sheet.

The words of each description come from the server
(`GET /api/rulebook/spells`, `spellsListed` in
`src/server/rulebook/library.ts`), worked out once from the book's sections.
A test holds every one of the 339 against the book's own text, and holds the
two bars against the slot tables of all eight spellcasting classes at every
level. No AI is asked anything.

Not done: the other boxes that still use the browser's own suggestions hold
a world's own place and area names (on the World, Moves and Days pages).
Those are a world's short lists, not hundreds of names, and are left as they
are.

## R48. A number box can be emptied

On a phone the count beside an opponent from the rule book could not be
changed: taking the 1 out put the 1 straight back, so another number could
not be typed in its place. The owner sent a picture of it. The cause was the
same in every box whose number the screen held as a number: an empty box was
read as "no number", turned into the lowest one allowed, and written back
into the box.

`NumberInput` in `src/web/ui.tsx` is one box for all of them. It keeps what
is typed as typed, so it can stand empty on the way to another number. Only a
whole number inside the box's limits is handed on (`typedNumber` in
`src/web/number.ts`); until one is typed, the number it stood at holds, and
leaving the box puts that number back in it. A number above the highest
allowed comes down to it at once, as before.

It is used for the count of an opponent, a caster's level, the nine spell
slot boxes, Pact Magic slots and their level, the XP an opponent is worth,
and outside the rule book for a plot step's days and the messages a pretend
player writes in each scene. The boxes that already held their text (a
sheet's scores and vitals, the lorebooks' numbers, the AI settings) were
right and are left alone.

A box for a number the screen always holds is this one from now on. Its
tests press keys one at a time, since filling a box in one go never showed
the fault.

## R49. Opponents filled in from the story

"Opponents from the rule book" (R33) has the player look each stat block up
by name and say how many. When the story has just said who is there, that is
the player doing by hand what the story already settled. The owner asked for
"an option for the AI to fill in the enemies based on the chat", and thought
aloud of a second way, the app planning enemies whenever they are talked
about, of which they were not sure. The first is built. The second is not.

"Fill in from the story" is a button at the top of that panel. Pressed, it
asks an AI once (picks 123 and 124). The AI is given the rules for the job,
the name, kind and Challenge Rating of each of the book's 336 stat blocks,
and then the latest of the story as the player has it, the name of the
player's own character and who is in the scene (pick 126). It answers which
stat blocks stand for whoever the character is up against, how many of each,
and in a few words who in the story each line stands for.

The answer is held against the book by code (`readFill` in
`src/server/rulebook/fromstory.ts`). A name is matched to the book's own
whatever its capitals, and "bandits" is a Bandit; a name that is no stat
block is left out and said under the button (pick 125). The same stat block
named twice is one line. The whole is held to the twelve that can be brought
in at once, and the panel says so when some were left out.

What is read becomes lines of the panel's list, each marked "From the
story" with the AI's few words. They can be changed or left out like any
other, the book's reading of the fight is under them, and "Bring them in" is
the same button as ever (pick 127). Until it is pressed nobody is made and
nothing is written into the story.

The rules the AI is given can be changed in Settings like every other prompt
("The rules for opponents from the story"). The list of stat blocks is the
same from press to press and ends the part that is re-read at the cheap
rate. The address is `POST .../book/opponents/fill`; it is refused outside a
world played the Full way, while the narrator is writing, and with no AI
set up, each in words that say what to do.

Tried with the stand-in only. A real AI has never been asked this, so how
well it picks a stand-in for something the book does not have, and whether
it keeps to who the story has shown, is not known.

Not built: planning opponents ahead when the story talks of them, as above.
Each one brought in is still named after its stat block ("Bandit 2"), not
after who it is in the story.

## R50. A fight has a screen of its own

The owner asked for it: "The narrator should decide when combat starts and it
should give us the red swipe effect and take us to a new screen where the
combat happens. We need intuitive controls and the ability to take with our
team during. But conversations must be brief. All of that should then be
summerized and added to the chat and context". ("Take with" is read as "talk
with".) Only in a world played the Full way.

**It begins.** The narrator is told to end a reply with one line when it comes
to blows: `<fight against="Goblin Warrior x3, Sable (Spy)" beside="Nettle"
surprised="Nettle">an ambush at the ford</fight>`. The line is read in
`src/shared/rulebook-call.ts` and never shown. `src/server/rulebook/callfight.ts`
finds or makes everyone in it, brings them into the scene and rolls
Initiative, with no AI asked anything (picks 129 and 130). It is kept as an
entry of the rules store, and the fight itself is the same dice lines as
before, so Undo works on it like on everything else. Writing the reply again
takes a fight that has not been touched away with it, and is refused once
something has happened in it.

**It is fought** at the story's own address with `/fight` after it
(`src/web/rulebook/FightScreen.tsx`), and the red that crosses between any two
pages crosses on the way in and out. Both sides, their health, and what the
one whose turn it is can do: press a move, then press whom it is for. Pressing
an enemy with nothing chosen is an attack with the first weapon. The team's
turns are yours to choose or left to them; the enemies' play themselves (pick
131). "Take it back" takes the player's last move and whatever the enemies did
after it. The screens the story has still work, and their forms open from
the fight's for cover, range, Rituals and who is in it.

**Talk.** One short line, and one or two of the team answer
(`src/server/rulebook/fightask.ts`, `fightwords.ts`; picks 132 and 133). When
nobody answers, nothing is kept.

**It ends** when one side has nobody standing, or when the player says so, in
their own words if they like. The narrator's AI then tells it in short (pick
134), and the app does when no AI can. The story shows that telling with
"Blow by blow" folded under it, and the narrator, the note-taker, a saved
story and the search read the telling and none of the lines. Undo of the
telling puts the fight back on.

Both requests go to the narrator's connection, and are counted on "Time and
cost". Their rules are among the prompts that can be edited.

Not done: a real AI has not called, talked in or told a fight. Enemies do not
flee or yield by themselves. The dead stay in the scene until they are taken
out of it.

## R51. A fight's lines in short

The owner sent a picture of the line a fight begins with, the order as one
long sentence and every Initiative roll run together in a second one: "this
needs to be easier to read and understand".

A line of the rule book's now says what happened in a few words, and "Dice"
at its end opens how (`Told` in `src/web/rulebook/Told.tsx`, the words in
`src/shared/rulebook-short.ts`):

- A fight that begins is a list, one name to a line in the order they act,
  with whoever goes first standing out. Each Initiative roll has a line of
  its own under "Dice".
- An attack: "Mirei hits Giant Rat with Dagger. 5 Piercing damage. Giant Rat
  is badly hurt." The fight screen and the story say it the same way.
- A spell: who casts what, then a line for each target.
- Damage and healing by hand, and a class feature that asks for saving
  throws, the same way.

What is the player's to act on is never under "Dice": what an attack's rider
adds, what a feature leaves to do. The line itself is as it was, for the
narrator and in what is kept (pick 135), so lines written before this read
the new way too.

## R52. Telling the narrator what you do

The owner, of the fight screen: "I am not seeing a way to chat with the AI, If
i need to move or do something like get a party member up I cant because I
cant talk to the DM". The box there spoke to teammates only, and was gone when
none of them was standing.

The box is now always there and goes to the narrator (`tell.ts`,
`tellwords.ts`, `POST .../book/fight/tell`). With a teammate on their feet a
second button says the same line to the team instead. The narrator answers in
a sentence or three and lists what the app is to do: an attack, a spell, first
aid, a potion, harm from the surroundings, an enemy who leaves; where someone
now stands; whose next attack is easier or harder; and, when something can
fail, the check or saving throw, with what follows either way. The app throws
the die and does it with the code the buttons use. An AI never writes a number
of Hit Points or whether a blow lands.

By the book, someone at 0 Hit Points gets up only by healing. First aid keeps
them from dying (a Medicine check against 10, or a Healer's Kit), and the
narrator is told to say what would wake them.

Everything told is a line of the story (`tell` on it), and where people stand
is read back from those lines (`stanceOf` in `src/shared/rulebook-tell.ts`).
"Take it back" takes a telling with everything that came of it: how many lines
that was is an entry of the rules store. No new table.

## R53. What a turn holds

The owner: "we also need the action economy in combat", and "we start with the
rules as rigid as possible then make them lose not the other way around". So
the app refuses what a turn does not hold; it does not only warn.

A turn holds one action, one Bonus Action when something gives them one, and
moving as far as their Speed; a Reaction is there again when their turn
begins. Every line of a fight that costs something says what (`spends`), and
`src/shared/rulebook-turn.ts` reads back what is left, so Undo gives it back.

- Attacks: as many as the class and level give with one Attack action, and
  what adds to them: Action Surge, Haste, a second Light weapon, a Monk's
  Unarmed Strike, Flurry of Blows, Horde Breaker, Thirsting Blade.
- A spell by its casting time. One spell slot a turn at most, Action Surge
  never pays for a second Magic action, and a spell or Ritual that takes a
  minute or longer is not cast in a fight.
- A class feature by the first words of what the panel says of it.
- What is told the narrator, which is told what is left of the turn.
- An attack made when it is not one's turn is a Reaction.

The fight screen shows what is left, and what cannot be done any more cannot be
pressed. Outside a fight nothing is counted.

Not in it: what lets someone make an Opportunity Attack is not checked, since
nobody has a place on a map (R58 does since); an enemy's own Multiattack
(R58 again); "Hit Points" by hand,
from the story, is for setting things right and takes nothing of a turn.

## R149. What everything takes of a turn, and when it can be used at all

The owner, of the one table for Reactions (R148): "Same for attacks, bonus
actions, and free actions". What a turn holds was in one place already
(R53). What each thing takes of it was not: a class feature's cost was read
out of the sentence the screen shows, and a sentence nobody had thought of
took nothing. When a feature could be used was mostly left to whoever
pressed it. At level 20, on a turn of their own with nothing having
happened, about twenty-five could be pressed that the book has wait for
something: Uncanny Dodge, Deflect Attacks, Cutting Words and Slow Fall among
them. Picks 1008 to 1017. Full worlds only; no new table in the world's file
and no new kind of line.

**By the book.** "On your turn, you can move a distance up to your Speed and
take one action." And of what waits:

- Uncanny Dodge: "When an attacker that you can see hits you with an attack
  roll, you can take a Reaction to halve the attack's damage against you
  (round down)."
- Uncanny Metabolism: "When you roll Initiative, you can regain all expended
  Focus Points."
- Superior Defense: "At the start of your turn, you can expend 3 Focus
  Points".
- Superior Hunter's Defense: "When you take damage, you can take a Reaction
  to give yourself Resistance to that damage and any other damage of the
  same type until the end of the current turn."

**The shared base** is `src/shared/rulebook-takes.ts`. Every feature says
two things beside its own rules: `takes` (an action, the Magic action, an
attack of the Attack action, a Bonus Action, a Reaction or nothing), without
which it does not compile, and `when`, where it waits for something. One
gate reads both, for the list under Features and for the server alike.
`justNow` reads what has just happened from the story's own lines. The
features of a world's own subclasses say the same in their files, as before.

**Strikes outside one's own attacks** are the table `STRIKES` in
`src/shared/rulebook-turn.ts`: an Opportunity Attack, Retaliation, a strike
at whoever missed or attacked, and a companion's at a word. What is plainly
an action or a Bonus Action (the Help action, breaking free, letting go of a
grapple, a name on a page) is paid through one function, `pay` in
`src/server/rulebook/stance.ts`.

**Picks.**

- **What goes with rolling Initiative** (1008) can be used from when a fight
  begins until they do something in it or a turn of theirs is over.
- **The start of a turn** (1009) is over once they spend, attack, cast or use
  anything. Walking is not held against them.
- **The end of a rest** (1010) lasts until they do something else, or a fight
  begins.
- **A minute's rite** (1011) is refused while a fight is on.
- **A fall** (1012) is damage put in by hand under Hit Points. The app does
  not know when somebody falls.
- **An enemy dropped to 0 Hit Points** (1013) is whoever the last line
  brought down. Whether it was within 10 feet, when somebody else did it, is
  the player's.
- **Sacred Weapon** (1014) goes with the Attack action. With none begun it
  begins it, and its attacks are there to be made.
- **A roll of somebody else's** (1015), for Cutting Words, is the last thing
  that happened, and came out well or did damage.
- **Superior Hunter's Defense** (1016) is a row of R148's table now: the
  fight stops at the hit and offers it. More damage of the same kinds is
  halved by the app until that turn ends.
- **Outside a fight** (1017) no turns are counted, so what is once a turn or
  follows a hit is not held to it there. Reactions still wait for what sets
  them off.

Still the player's: what comes by itself when Initiative is rolled is pressed, not
given. (Signature Spells and Natural Recovery's free casting are held since
R150.)

Tests: `tests/unit/rulebook-takes.test.ts` and
`tests/e2e/13-rulebook-takes.spec.ts` (desk and phone).

## R150. A casting without a spell slot is for the spell it was given to

Signature Spells and Natural Recovery let one spell be cast without a spell
slot. The app gave a spell slot back under Features for it, and that slot
could then go to any spell of its level or lower. Found while R149 was
built, and held to the book on the owner's rule that the rules start as
rigid as possible. Picks 1018 to 1022. Full worlds only; no new table in the
world's file and no new kind of line.

**By the book.**

- Signature Spells: "you can cast each of them once at level 3 without
  expending a spell slot. When you do so, you can't cast them in this way
  again until you finish a Short or Long Rest. To cast either spell at a
  higher level, you must expend a spell slot."
- Natural Recovery: "You can cast one of the level 1+ spells that you have
  prepared from your Circle Spells feature without expending a spell slot,
  and you must finish a Long Rest before you do so again."

**How it goes.** The two are cast from Cast, on the spell itself, and the
buttons under Features that gave the slot are gone. What is left of each
still stands there. `src/shared/rulebook-free.ts` says which spell a casting
is for; the casting's own line spends it, so Undo gives it back.

**Picks.**

- **A Signature Spell takes its free casting first** (1018), as a Paladin's
  Divine Smite does. A spell slot can be asked for in its place.
- **Natural Recovery is asked for** (1019), because it is one casting for all
  their Circle spells. With no slot left for the spell, or one spent this
  turn, it is what the spell goes on.
- **In a fight there is a button for it** (1020) beside the spells, for every
  spell that has a casting without a slot. Until now such a spell could not
  be cast with a slot in a fight while its free casting was there.
- **Which spells they are is read from the sheet** (1021): the two signature
  spells and the land chosen in the steps. A sheet that names none has no
  free casting to use.
- **A casting that comes to nothing** (1022) is spent all the same: turned by
  a ward, lost to Slow or countered.

Tests: `tests/unit/rulebook-free.test.ts` and
`tests/e2e/13-rulebook-free.spec.ts` (desk and phone).

## R151. Divine Intervention casts the spell itself

It was a button under Features that took the Magic action and gave a spell
slot, which any spell could then use, and in a fight the action was gone
before the spell was cast. Held to the book on the same rule as R150. Picks
1023 to 1029. Full worlds only; no new table in the world's file and no new
kind of line.

**By the book.**

- Divine Intervention: "choose any Cleric spell of level 5 or lower that
  doesn't require a Reaction to cast. As part of the same action, you cast
  that spell without expending a spell slot or needing Material components.
  You can't use this feature again until you finish a Long Rest."
- Greater Divine Intervention, level 20: "you can choose Wish when you select
  a spell. If you do so, you can't use Divine Intervention again until you
  finish 2d4 Long Rests."

**How it goes.** It is on Cast and beside the spells in a fight, for as long
as there is one left. Pressed, it shows every spell it can cast, on the sheet
or not (`divineSpells` in `src/shared/rulebook-free.ts`), and the app rolls
the one chosen as it rolls any other. The casting's own line spends it, so
Undo gives it back.

**Picks.**

- **It takes one Magic action, whatever the spell takes by itself** (1023):
  a Bonus Action spell takes the action too, and Hallow, which takes 24 hours
  to cast, is cast in one.
- **The spell is cast at its own level** (1024), never at a higher one.
- **Cantrips are among them** (1025), as "level 5 or lower" says.
- **No spell is picked by itself** (1026), because it is there once a day.
- **A spell it cast that lasts can be rolled again** (1027) or moved, though
  it is not on the sheet, until it ends or a Long Rest.
- **The app counts the Long Rests after a Wish** (1028): the 2d4 are rolled
  with the casting, and each Long Rest takes one off. What the Wish does is
  the player's to tell.
- **A casting that comes to nothing** (1029) is spent all the same, as in
  R150.

Tests: `tests/unit/rulebook-divine.test.ts` and
`tests/e2e/13-rulebook-divine.spec.ts` (desk and phone).

## R167. Heat Metal burns whoever holds the metal

The owner's rule, that the app holds the book itself, reached the spells: some
that deal damage dealt none. R153 to R158 and R167 are the first of them, each in its
own way, because their effects are not alike. Picks 1034 to 1062 and 1100 to 1103. Full worlds
only; no new table in the world's file and no new kind of line.

**By the book.** "Any creature in physical contact with the object takes 2d8
Fire damage when you cast the spell. Until the spell ends, you can take a Bonus
Action on each of your later turns to deal this damage again if the object is
within range." Whoever holds or wears it makes a Constitution saving throw "or
drop the object if it can", and with it still on them "has Disadvantage on
attack rolls and ability checks until the start of your next turn".

**How it goes.** The casting asks who, and which weapon or armor of theirs. In
a fight it burns again for a Bonus Action, with nobody to name.

**Picks.**

- **Which weapons are metal** (1100) is the app's list; a Shield is not
  offered, as the book does not say what it is made of, and Hide armor is not
  metal (1101).
- **The saving throw comes only when damage was really taken** (1102).
- **Whoever makes it, or wears it, keeps it and has the Disadvantage** (1103).
- **A dropped weapon can be picked up again** on their own turn (1034).
- **Outside a fight only the damage is kept** (1035).

Tests: `tests/unit/rulebook-heat-metal.test.ts`.

## R153. Guardian of Faith stands and strikes

**By the book.** "Any enemy that moves to a space within 10 feet of the
guardian for the first time on a turn or starts its turn there makes a
Dexterity saving throw, taking 20 Radiant damage on a failed save or half as
much damage on a successful one. The guardian vanishes when it has dealt a
total of 60 damage."

**Picks.**

- **On a map it is a square of 30 feet** (1036): Large, with 10 feet on every
  side.
- **One guardian for each caster** (1037).
- **The caster's own side is never struck** (1038). With no map, whoever is
  named stands beside it.
- **The 60 counts damage really taken** (1039).
- **After the fight it is the narrator's** (1040).

Tests: `tests/unit/rulebook-guardian-of-faith.test.ts`.

## R154. Delayed Blast Fireball waits, grows and explodes

**By the book.** "When the spell ends, the bead explodes, and each creature in
a 20-foot-radius Sphere centered on that point makes a Dexterity saving
throw." "The spell's base damage is 12d6, and the damage increases by 1d6
whenever your turn ends and the spell hasn't ended."

**Picks.**

- **Letting it go costs nothing of the turn** (1041).
- **It explodes by itself** (1042) when its caster loses it, casts another
  spell that needs Concentration, or has had ten turns with it (twenty with
  Extended Spell). It waits a line where a roll can still be mended.
- **With no map, whoever was named at the casting is caught** (1043).
- **Outside a fight it does not grow** (1044): there are no turns.
- **Touching or throwing the bead is the narrator's** (1045), and so is a bead
  left behind by a scene change or a rest.

Tests: `tests/unit/rulebook-bead.test.ts`.

## R155. Words of power, and healing that ends what holds them

These go by the Hit Points somebody has, or give all of them back
(`src/shared/rulebook-power.ts`).

**By the book.**

- Power Word Kill: "If the target has 100 Hit Points or fewer, it dies.
  Otherwise, it takes 12d12 Psychic damage."
- Power Word Stun: "If the target has 150 Hit Points or fewer, it has the
  Stunned condition. Otherwise, its Speed is 0 until the start of your next
  turn." No roll as it is cast; a Constitution saving throw as each of their
  turns ends.
- Power Word Heal: "The target regains all its Hit Points", and five
  conditions end.
- Mass Heal: "You restore up to 700 Hit Points, divided as you choose". It,
  and Heal, end Blinded, Deafened and Poisoned.
- Divine Word: whoever fails and has 50 Hit Points or fewer is left Deafened,
  Blinded, Stunned or dead by how few, and a Celestial, an Elemental, a Fey or
  a Fiend "is forced back to its plane of origin".

**Picks.**

- **The app says nothing of how many Hit Points an enemy had** (1046), only
  what the word did.
- **A world that spares somebody spares them here too** (1047): the word that
  kills leaves them down and not dying.
- **Mass Heal goes in the order they are named** (1048), each given what they
  lack, until the 700 are gone.
- **The dead are refused** (1049): these words do nothing for them.
- **Standing up with a Reaction after Power Word Heal** is only told (1050).
- **Whoever is forced back leaves the fight** (1051), not the scene's list.

## R156. A phantasm that hurts, and one that kills

**By the book.** Phantasmal Force: "On each of your turns, such a phantasm can
deal 2d8 Psychic damage to the target if it is in the phantasm's area or within
5 feet of the phantasm." They "can take a Study action to examine the phantasm
with an Intelligence (Investigation) check", and seeing through it ends it.
Phantasmal Killer: 4d10 Psychic and Disadvantage on ability checks and attack
rolls, then a Wisdom saving throw as each of their turns ends: "On a failed
save, it takes the Psychic damage again. On a successful save, the spell ends."

**Picks.**

- **The phantasm is near enough and dangerous when its caster says so**
  (1052): the button is theirs, once in each of their own turns, for nothing of
  the turn.
- **It can hurt in the turn it was cast** (1053).
- **An enemy the app plays studies it when nothing is in reach** (1054), as it
  breaks free of a Web.
- **A spell that ended on its only target is no longer held** (1055).

## R157. Prismatic Spray: a ray for each of them

**By the book.** "For each target, roll 1d8 to determine which color ray
affects it, consulting the Prismatic Rays table." Five colors deal 12d6, indigo
turns to stone by three saving throws, violet blinds and then sends away, and
an 8 is "struck by two rays".

**Picks.**

- **The damage of a color is rolled once** for all it strikes (1056).
- **Whoever the violet ray sends away leaves the fight** (1057); which plane is
  the narrator's.
- **If its caster is down or gone, that saving throw comes with the next turn
  of anybody** (1058).
- **Outside a fight indigo and violet are only told** (1059).

## R158. Stone, dance and foresight

**By the book.**

- Flesh to Stone: Restrained, then "If it successfully saves against this spell
  three times, the spell ends. If it fails its saves three times, it is turned
  to stone and has the Petrified condition for the duration." "Constructs
  automatically succeed on the save."
- Irresistible Dance: Charmed, Speed 0, worse at attacks and Dexterity saving
  throws, easier to hit, and "the target can take an action to collect itself
  and repeat the save".
- Foresight: "the target has Advantage on D20 Tests, and other creatures have
  Disadvantage on attack rolls against it. The spell ends early if you cast it
  again."

**Picks.**

- **The saving throw at the casting is not one of the three** (1060).
- **Petrified lasts the fight while the spell is held** (1061). Whoever is
  stone has Resistance to all damage, as the condition says.
- **Whoever makes the first saving throw against the dance** has a Speed of 0
  to the end of their next turn, and nothing else (1062).

Tests of R155 to R158: `tests/unit/rulebook-power.test.ts`, and on the screen
`tests/e2e/13-rulebook-fight-spells.spec.ts` (desk and phone).

## R159. Up in the air: Fly and Levitate

How high somebody is, is one thing given to them (`aloft`, in feet), whatever
took them up. What it means for a blow, for the ground and for a fall is said
once, in `src/shared/rulebook-aloft.ts`; `src/server/rulebook/height.ts` moves
them. Picks 1063 to 1074. Full worlds only; no new kind of line.

**By the book.**

- Fly: "the target gains a Fly Speed of 60 feet and can hover. When the spell
  ends, the target falls if it is still aloft".
- Levitate: "rises vertically up to 20 feet and remains suspended there". "An
  unwilling creature that succeeds on a Constitution saving throw is
  unaffected." "You can change the target’s altitude by up to 20 feet in
  either direction on your turn." For their caster that is part of their move,
  and for somebody else it is a Magic action. "When the spell ends, the target
  floats gently to the ground if it is still aloft."
- Falling: "1d6 Bludgeoning damage at the end of the fall for every 10 feet it
  fell, to a maximum of 20d6", and then Prone.

**Picks.**

- **Height is told in steps of 5 feet, up to 600** (1063), from the fight's
  screen, beside the buttons that break free.
- **Rising and coming down cost the feet they go** (1064), like a walk. Whoever
  flies has 60 feet in a turn for both, or their own Speed if that is more.
- **A blow by hand gets as far up as its reach** (1065): one of 5 feet strikes
  somebody 5 feet up and nobody higher, and the same downward. A shot and a
  spell with a range reach them. On a map the greater of the two counts, how
  far off on the squares or how high.
- **Rising out of a foe's reach lets them strike first** (1066), as walking out
  of it does. Being lifted by somebody else does not.
- **The app's enemies pass over whoever they cannot reach** (1067), as long as
  they can reach somebody else.
- **Grease, Entangle, Spike Growth and Black Tentacles lie on the ground**
  (1068) and do nothing to whoever is 5 feet up or higher. No ground is
  Difficult Terrain to whoever is in the air.
- **Levitate lifts to 20 feet at the casting** (1069), the most its words
  allow. Its caster lowers them on a later turn, or at once if it is
  themselves.
- **The caster's own side goes up without a saving throw** (1070).
- **Whoever floats has a Speed of 0** (1071): the app keeps no wall or ceiling
  to pull on.
- **Whoever a Fly leaves in the air falls at once** (1072), however it ended.
  A fall of less than 10 feet deals nothing, and still leaves them Prone.
- **With no map, whoever goes up more than 5 feet stands beside nobody**
  (1073).
- **Height is kept in a fight** (1074). Outside one the narrator tells it.

**Not done.** Feather Fall catches nobody by itself. A grip is not broken by
being lifted. (An ally in the air counted as beside somebody for Sneak Attack
on a map until R216.)

## R160. Dimension Door goes its own distance

**By the book.** "Range: 500 feet." "It can be a place you can see, one you can
visualize, or one you can describe". "You can also teleport one willing
creature. The creature must be within 5 feet of you when you teleport, and it
teleports to a space within 5 feet of your destination space."

Every jump in a blink was one of 30 feet to a place in sight. Now the spell
says its own (`Blink`, `src/shared/rulebook-board.ts`). Picks 1075 to 1077.

- **Whoever is pressed for the casting comes along** (1075). Nobody pressed, its
  caster goes alone. Willing means on the caster's side of the fight.
- **The one who comes along stands on the nearest free square** (1076) beside
  the caster.
- **A square somebody stands on is refused** (1077), so the 4d6 Force damage of
  arriving on somebody never comes up.

## R161. Thunderwave and Gust of Wind drive people back

**By the book.** Thunderwave: "pushed 10 feet away from you". Gust of Wind:
"must succeed on a Strength saving throw or be pushed 15 feet away from you in
a direction following the Line. A creature that ends its turn in the Line must
make the same save." "As a Bonus Action on your later turns, you can change the
direction in which the Line blasts from you."

How far each drives is in `src/shared/rulebook-shove.ts`. Gust of Wind is an
area that stays, 60 feet long and 10 wide, with its own line in `SPELL_AREAS`.
Picks 1078 to 1080.

- **They are driven straight away from the caster** (1078), as every push is.
- **Whoever the wind is turned onto makes the saving throw** (1079).
- **The wind stays where it was cast** (1080) until it is turned, also when its
  caster walks.

**Not done.** In the wind a step nearer to its caster costs no more than any
other.

Tests of R159 to R161: `tests/unit/rulebook-aloft.test.ts`, and on the screen
`tests/e2e/13-rulebook-aloft.spec.ts` (desk and phone).

## R162. Suggestion holds somebody's turns

**By the book.** Suggestion: "The Charmed target pursues the suggestion to the
best of its ability." It lasts "for the duration or until you or your allies
deal damage to the target". Mass Suggestion is the same for "twelve or fewer
creatures", and nobody concentrates on it.

The rules of R162 to R166 are in `src/shared/rulebook-mind.ts`, and what the
app does with them as turns come and go is in `src/server/rulebook/mind.ts`.
Each spell has its own handling. A turn that one of them holds to a single
thing is held as Command holds it (R104). Picks 1081 to 1084.

- **Two suggestions matter to a fight** (1081): leave it, or stand aside. Any
  other is told in the story.
- **Whoever leaves runs from the caster** (1082), and is out of the fight once
  they are 60 feet away on a map, or can get no farther. With no map one turn
  of running is enough.
- **One casting has one suggestion** (1083), also for twelve.
- **The app's fighters on the caster's side leave them alone** (1084), since a
  blow would end it. What you press yourself is yours.

## R163. Dominate has somebody fight for you

**By the book.** "On your turn, you can use this link to issue commands to the
target (no action required)". "The target does its best to obey on its turn."
"Whenever the target takes damage, it repeats the save, ending the spell on
itself on a success."

Dominate Beast, Dominate Person and Dominate Monster. In your turn the fight's
screen has a row for whoever you rule: fight on our side, go for somebody,
stand still, go away. The saving throw after damage is rolled by the app, once
for each time they were hurt. Higher spell slots last as long as the book says.
Picks 1085 to 1087.

- **They fight on your side from the start** (1085), before any order.
- **An order stands until you give another** (1086).
- **They make no Opportunity Attack at your side** (1087).

**Not done.** "You can command the target to take a Reaction but must take your
own Reaction to do so." Your own character, ruled by somebody else, is still
played by you.

## R164. Compulsion, Confusion and Eyebite

**By the book.** Compulsion: "you can take a Bonus Action to designate a
direction", and each Charmed target "must use as much of its movement as
possible to move in that direction on its next turn", and then "repeats the
save". Confusion: "must roll 1d10 at the start of each of its turns". Eyebite:
"you can take a Magic action to target another creature but can't target a
creature again if it has succeeded on a save against this casting".

- **A direction is away from the caster or toward them** (1088).
- **The move and the saving throw are made as their turn begins** (1089), and
  the rest of that turn is theirs.
- **Confusion's 1 has them wander** (1090) north, east, south or west by a d4 on
  a map. With no map they leave whoever they stood beside.
- **Confusion's 7 and 8 fall on anybody within reach** (1091), friend or foe, by
  a die, with their strongest attack by hand.
- **Whoever is panicked spends the whole turn running** (1092), all but their Bonus Action since R280.
- **Shaking somebody awake** (1093) is an action, from within 5 feet, and ends
  Eyebite's sleep and Sleep's. The app's enemies do not do it.

## R165. Calm Emotions and Bestow Curse

**By the book.** Calm Emotions: "Immunity to the Charmed and Frightened
conditions", or "Indifferent about creatures of your choice", which "ends if
the target takes damage or witnesses its allies taking damage". Bestow Curse:
Disadvantage with one ability, Disadvantage on attack rolls against the caster,
a Wisdom saving throw each turn "or be forced to take the Dodge action on that
turn", or "an extra 1d8 Necrotic damage".

- **One casting of Calm Emotions does one of the two for everybody** (1094). The
  book lets it be chosen for each creature.
- **A friend who is to be calm makes no saving throw** (1095).
- **Whoever is forced to Dodge keeps their move and Bonus Action** (1096).
- **"Until dispelled" is a hundred years** (1097), for the curse of a level 9
  spell slot.

## R166. Enlarge/Reduce

**By the book.** "The target's size increases by one category", with "Advantage
on Strength checks and Strength saving throws" and "an extra 1d4 damage on a
hit". Reduced is the reverse, and "this can't reduce the damage below 1".

- **The caster's own side makes no saving throw** (1098).
- **The size counts for a grip and a shove** (1099).

**Not done.** On a map they stand on as many squares as before. Objects are the
narrator's.

Tests of R162 to R166: `tests/unit/rulebook-mind.test.ts`, and on the screen
`tests/e2e/13-rulebook-mind.spec.ts` (desk and phone).

## R168. Death Ward, Warding Bond, Fire Shield and Holy Aura

**By the book.** Death Ward: "The first time the target would drop to 0 Hit
Points before the spell ends, the target instead drops to 1 Hit Point, and the
spell ends." What would kill "instantly without dealing damage" is negated.
Warding Bond: "+1 bonus to AC and saving throws", "Resistance to all damage",
and "each time it takes damage, you take the same amount of damage". Fire
Shield: "whenever a creature within 5 feet of you hits you with a melee attack
roll, the shield erupts with flame". Holy Aura: "Advantage on all saving
throws, and other creatures have Disadvantage on attack rolls against them".

The rules of R168 to R172 are in `src/shared/rulebook-wards.ts` and
`src/shared/rulebook-dispel.ts`, and what the app does with them in play in
`src/server/rulebook/wards.ts` and `src/server/rulebook/dispel.ts`. Each spell
has its own handling. Picks 1104 to 1109.

- **Death Ward answers first** (1104), before a Warlock's page and an Orc's
  Relentless Endurance, which stay for the next time.
- **It answers a blow of any size** (1105), also one so great that it would
  have killed outright.
- **The harm a Warding Bond shares has no type** (1106), so no Resistance of the
  caster's lessens it.
- **The bond is for a friend** (1107): nobody on the other side of a fight is
  willing.
- **Holy Aura always covers its caster** (1108).
- **How far things reach is asked on a map only** (1109): the bond's 60 feet,
  the flames' 5 feet and the aura's 30 feet.

## R169. What the wards answer with

The harm the bond shares, the flames, the flare of the aura and Blink's die are
lines of the app's own. The blow is written first, so what mends it (a Shield, a
die given) still can, and the answer comes with the next thing done or as the
turn passes. Undo takes an answer back like any line.

## R170. Beacon of Hope and Freedom of Movement

**By the book.** Beacon of Hope: "Advantage on Wisdom saving throws and Death
Saving Throws", and "the maximum number of Hit Points possible from any
healing". Freedom of Movement: "spells and other magical effects can neither
reduce the target's Speed nor cause the target to have the Paralyzed or
Restrained conditions", and "5 feet of movement to automatically escape".

- **Every healing die counts as its highest** (1110): a spell's, a potion's, a
  feature's.
- **Freedom of Movement keeps off every Paralyzed and Restrained** (1111) that a
  line of the fight would give, whatever gave it.
- **The 5 feet are there though a grip makes their Speed 0** (1112): it is the
  grip they are spent on.

**Not done.** The Swim Speed, manacles and nets are told in the story.

## R171. Dispel Magic, Remove Curse and Greater Restoration

**By the book.** Dispel Magic: "Any ongoing spell of level 3 or lower on the
target ends. For each ongoing spell of level 4 or higher on the target, make an
ability check using your spellcasting ability (DC 10 plus that spell's level)."
A higher slot ends as high a level at once. Remove Curse: "all curses affecting
one creature or object end". Greater Restoration removes one of "1 Exhaustion
level", "The Charmed or Petrified condition", "A curse", and two more.

- **A spell's level is the level it was cast at** (1113).
- **It ends on that one alone** (1114). A Bless on three goes on for the other
  two; ended on the last, its caster holds it no longer.
- **Every spell on them, good or bad** (1115): the book leaves no choice.
- **The curses are Bestow Curse, Hex and any card with the word in it** (1116).

**Not done.** A spell's area on the ground, and a thing with magic on it, are
dispelled in the story, and so is a cursed item. (An ability score or a Hit
Point maximum made lower is given back by Greater Restoration since R219.)

## R172. Banishment, Maze, Blink and Resilient Sphere

**By the book.** Banishment: "transported to a harmless demiplane for the
duration", and an Aberration, a Celestial, an Elemental, a Fey or a Fiend
"doesn't return if the spell lasts for 1 minute". Maze: "a DC 20 Intelligence
(Investigation) check. If it succeeds, it escapes, and the spell ends." Blink:
"Roll 1d6 at the end of each of your turns". Resilient Sphere: nothing "can pass
through the barrier, in or out".

One check says who can get at whom, and everything asks it: a blow, a spell, a
grip, a feature, the Help action, an area, an Opportunity Attack, and the harm,
first aid and potions the story tells of (R173, R174). The app's
fighters pass over whoever is out of reach, and one in a maze looks for the way
out.

- **Whoever is gone keeps their place on the map** (1117), and comes back to it.
  Blink's choice of a space within 10 feet is not asked.
- **A grip ends when either of the two is out of reach** (1118).
- **A friend goes into the sphere without a saving throw** (1119).
- **Dispel Magic gets at the sphere from outside** (1120), and at nothing in it.

**Not done.** The sphere is not rolled about, and a Disintegrate that breaks it
is told in the story.

Tests of R168 to R172: `tests/unit/rulebook-wards.test.ts`, and on the screen
`tests/e2e/13-rulebook-wards.spec.ts` (desk and phone).

## R54. Weapon masteries happen

The owner, of a miss with a Greatsword that did nothing: "looks like the weapon
masteries are not working either". They were written on the attack and left to
the player. Now they happen (`src/shared/rulebook-mastery.ts`, `attackWith`):

- Graze: a miss deals the ability modifier it was made with.
- Vex: Advantage on their next attack against that target, until the end of
  their next turn. Sap: Disadvantage on the target's next attack. Slow: 10 feet
  less Speed. Topple: a Constitution saving throw, or the ground. Push: 10 feet
  back, and out of any cover.
- Cleave: one more attack a turn at somebody else, without the ability
  modifier. Whether they stand beside the first is the player's to know.
- Nick: the second Light weapon costs no Bonus Action.
- A Fighter's Tactical Master (level 9) presses Push, Sap or Slow instead.

This replaces what pick 82 left to the player.

## R55. What a species gives is held

The owner: "literally anything like that in the rule set needs to be fixed, we
start with the rules as rigid as possible then make them lose not the other
way around". Every species trait but three was a line on the sheet for the
player to remember. These are the ones with nothing to choose, and the app
plays each now. Those with a choice (a Dragonborn's ancestry, a Goliath's
gift, the spells an Elf, a Gnome or a Tiefling is born with, a Human's feat)
are R59.

**A roll knows what it is against.** Four traits turn on which condition a
roll is made to avoid or end:

| Trait | Species | What the app does |
| --- | --- | --- |
| Brave | Halfling | Advantage on a saving throw to avoid or end the Frightened condition. |
| Fey Ancestry | Elf | Advantage on a saving throw to avoid or end the Charmed condition. |
| Dwarven Resilience | Dwarf | Advantage on a saving throw to avoid or end the Poisoned condition. |
| Powerful Build | Goliath | Advantage on an ability check to end the Grappled condition. |

A check or a saving throw may carry `against`, a list of at most three of the
book's conditions (`readAgainst`, `AGAINST_FEATURES` in
`src/shared/rulebook-play.ts`). It comes from:

- the narrator, which is told to add `against="frightened"` to its request
  when the roll is made so as not to be, or to stop being, one of thirteen
  things. They are written in small letters, as ordinary words: the narrator
  is still never taught the game's names for what is wrong with someone;
- a spell, read from its own text (`spellConditions`): Fear, Charm Person,
  Hold Person, Hypnotic Pattern, Sleep, Web and the others that say the
  target "has the ... condition" on a failed saving throw;
- a class feature that asks a saving throw: Turn Undead, Stunning Strike,
  Intimidating Presence, Abjure Foes and four effects of Cunning Strike;
- a tick on the Check panel and on the narrator's request card.

The roll's line names the trait, as it names every other reason. It is an
optional field on the roll that was already kept; no new kind of line.

**Relentless Endurance.** A blow that would bring an Orc to 0 Hit Points and
does not kill them outright leaves them at 1, once before each Long Rest. The
damage carries `endure` when they have it unspent, `endures` in
`src/shared/rulebook-full.ts` says whether it held, and the count is read
back from the story's own lines, so Undo gives it back. It holds against an
attack, a spell, a class feature and damage dealt from "Hit Points" alike.
Massive Damage still kills, and a blow meant to knock out still does.

**Under Features.** Counted and brought back as the book says:

| Trait | Species | Uses | Back |
| --- | --- | --- | --- |
| Adrenaline Rush | Orc | Proficiency Bonus | Short or Long Rest |
| Stonecunning | Dwarf | Proficiency Bonus | Long Rest |
| Large Form | Goliath, level 5 | 1 | Long Rest |
| Draconic Flight | Dragonborn, level 5 | 1 | Long Rest |

Adrenaline Rush gives Temporary Hit Points equal to their Proficiency Bonus.
Large Form gives Advantage on Strength checks and 10 feet more Speed while it
is on. Each begins "A Bonus Action", which is what a turn in a fight reads
(R53).

**Every sheet has it.** `heldSheet` in `src/server/rulebook/light.ts` is what
every reading of a sheet goes through (picks 144 and 147).

**Held against the book.** `tests/unit/rulebook-species.test.ts` reads each
trait's sentence in the species' own section and plays each in a story;
`tests/e2e/13-rulebook-species.spec.ts` does so on the screen, at desk and
phone size.

Still the player's, of what a species has with nothing to choose: Darkvision
and a Gnome's or Halfling's size, which need to know what can be seen and who
stands where; Naturally Stealthy and Trance, which the narrator is told as
part of what the person is; and Draconic Flight ending when they are
Incapacitated.

## R56. What a class makes of its turn

The features that change what a turn holds, played by the app and no longer a
note on the sheet. Those that are pressed are under "Features", and what the
turn has no room for says so there before it is pressed.

- A Rogue's Cunning Action: Dash, Disengage or Hide for the Bonus Action. To
  hide they have to be behind three-quarters cover, where the narrator puts
  them when told. It is a Dexterity (Stealth) check against 15. While hidden
  their attack has Advantage and attacks against them have Disadvantage, until
  they attack, cast, are pushed or come out. (R143: fog and darkness hide
  them too, and a spell with no Verbal component does not give them away.)
- Steady Aim: Advantage on their next attack this turn. Only for someone who
  has not moved, and then they stay where they are.
- A Thief's Fast Hands: the narrator is told that using an object or a Sleight
  of Hand check takes only the Bonus Action. Thief's Reflexes (level 17): two
  turns in the first round, the second at 10 less than their Initiative.
- A Monk's Dash or Disengage without a Focus Point; Step of the Wind doubles
  how far they move; Patient Defense puts Disadvantage on attacks against them
  by itself; and an Open Hand's Fleet Step (level 11) makes Step of the Wind
  free right after another Bonus Action.
- A Fighter's Tactical Shift: Second Wind gives half their Speed to move.
- A Berserker's Retaliation (level 10): after a melee blow that hurt them, the
  screen offers to strike back at whoever dealt it.
- A feature that takes "One attack of the Attack action" takes one of the
  turn's attacks, and Adrenaline Rush is a Dash.

## R57. Weapon masteries are chosen from a list

The owner: "the weapon mastery section of the character sheets and level up
needs the same treatment as spells", "and its damage and if its light and if
its 1 or 2 handed". It was a fold of ticks with a name and a word each, and on
a finished sheet there was nowhere to change it.

"Choose weapons" opens a page of its own (`src/web/rulebook/WeaponList.tsx`)
from the steps, from going up a level and from the sheet itself: the book's 38
weapons by the kinds of its Weapons table, each with its damage (a Versatile
one's in two hands beside it), the hands it takes, whether it is Light, its
other properties, and what its mastery does. It can be narrowed by name,
mastery and how a weapon is held. Only what the class can choose can be
chosen, and only as many as the level gives. Under the question stand the ones
chosen, with the same words.

A choice on the sheet is written on each attack made with the weapon and taken
off the others (`withMasteries` in `src/shared/rulebook-weapon-list.ts`), so a
fight goes by it as soon as the sheet is saved. Full worlds only.

The owner: "we start with the rules as rigid as possible". So a weapon already
saved is held until a Long Rest (`src/shared/rulebook-mastery-swap.ts`). The
server keeps on the character when their weapons were last settled (`drilled`)
and refuses a change unless a Long Rest that still stands came after it; a
rest taken back does not count. The list shows the same: "Can be changed after
a Long Rest" stands where "Take off" would.

## R58. Whole stat blocks, and leaving someone's reach

**Multiattack.** The sentence of a stat block is kept on the sheet
(`multiattack`) and read into the attacks it holds
(`src/shared/rulebook-multiattack.ts`). Of the book's 181, 178 are read; the
other three hang on whoever called the creature up. The app plays all of it,
and a person who makes one by hand is held to it: a Brown Bear has one Bite and
one Claw, not two Bites. A breath, a gaze or a spell that a creature uses
beside its attacks is not played. A sheet filled from a stat block before this
has none until it is filled again.

**Opportunity Attacks.** Someone who moves out of an enemy's reach is struck at
first, for that enemy's Reaction, and if it brings them down they get no
farther. Nobody gets the blow at someone who Disengages (now also by telling
the narrator, for the action), who is hidden, or who blinks away by a spell;
nor does anyone who is down, Incapacitated, or was just hit by Shocking Grasp.
An enemy who is told to run gives everyone beside them the same chance, as a
button over the moves. The cards say who is within reach.

It also settles two things that were ticks: a shot or a spell at range with an
enemy beside the one who makes it has Disadvantage by itself, and Cunning
Action's Disengage now does something.

**Remarkable Athlete.** A Champion's Critical Hit with an attack of their own
turn adds half their Speed to what they can move, at once and beside the
turn's own feet, and a move told right after it gives nobody an Opportunity
Attack. A Critical Hit on somebody else's turn, or with a spell, gives no step
yet.

## R59. What a species lets them choose

The owner: "it should be all racials". R55 played the traits with nothing to
choose. These are the ones with a choice, and every one of the nine species
has been read against its own section for them. A Dwarf, a Halfling and an Orc
have none.

| Species | What is chosen | What the app then does |
| --- | --- | --- |
| Goliath | One of six gifts (Giant Ancestry) | Uses equal to the Proficiency Bonus, back with a Long Rest. |
| Dragonborn | One of ten dragons (Draconic Ancestry) | Breath Weapon under Features, and Resistance to the dragon's damage type. |
| Elf, Gnome | A lineage, and the ability its spells are cast with | The spells of the lineage at levels 1, 3 and 5, a Drow's farther sight, a Wood Elf's Speed. |
| Tiefling | A legacy, an ability and a size | The legacy's spells and Resistance, and Thaumaturgy. |
| Human | A size and an Origin feat | The feat's own questions, and Heroic Inspiration after each Long Rest. |

**The six gifts.** Fire's Burn, Frost's Chill and Hill's Tumble go with an
attack that hits and does damage, a weapon's or a spell's: a tick on "Attack"
and on "Cast". Stone's Endurance and Storm's Thunder answer damage just taken,
with the Reaction. Since R78 the app stops at an attack that hits and offers
them there. Cloud's Jaunt is a Bonus Action under Features.

**The breath** takes one attack of the Attack action. Its shape and who is in
it are asked, the saving throws are rolled, and its dice grow at levels 5, 11
and 17.

**Spells they are born with** are read onto the sheet each time it is read, a
cantrip as at will and the others with a casting that takes no spell slot
before a Long Rest. They are cast with the ability chosen for them, whatever
the class uses. A Fighter with no spellcasting has them as well.

**Heroic Inspiration** (`src/shared/rulebook-inspire.ts`). Every die the rule
book throws goes through `src/server/rulebook/dice.ts`, so a line keeps its
dice and whose they were while somebody could still throw one again. The
buttons are under the story and on the fight's screen. The line made again
carries `inspired`, which is what spends it, so Undo gives it back.

**Where it is chosen.** A step of its own when a character is made, and a
block under "Class and level" on the sheet of anyone made already, open while
something waits to be chosen. A world's own species asks what the book's
species it plays as asks (pick 147).

**Where it is kept.** `character.born` on the sheet, and nothing on any other
part of it: `playedSheet` in `src/shared/rulebook-played.ts` adds what it
gives whenever a sheet is read. So a choice that changes takes what it gave with
it, and what was typed by hand stays. When one may change is R84. No new kind of event is
saved in a story.

**Held against the book.** `tests/unit/rulebook-born.test.ts` reads each
sentence in the species' own section and plays each in a story;
`tests/e2e/37-species-gifts.spec.ts` does so on the screen, at desk and phone
size.

Not played by the app: Heroic Inspiration on a check made inside a line told
to the narrator and on a potion's dice, and giving a second one to another
player; Alert's swap of Initiative. (Magic Initiate from a background is
played since R88.) What follows from who can be seen and who stands where
(Darkvision, Trance, Halfling Nimbleness, Naturally Stealthy) is told to the
narrator in words.

## R60. What happens in an attack's damage, and what a tick is held to

The owner, of a rule the app had left to the player: "literally anything like
that in the rule set needs to be fixed, we start with the rules as rigid as
possible then make them lose not the other way around". This is the part of
that an attack's damage holds. Full worlds only; no new table and no new kind
of line. What was used is kept on the attack's own line (`extras`, `feats`)
and read back from the story (`hitsNow` in `src/shared/rulebook-hits.ts`), so
Undo gives it back with the blow.

**Feats, by themselves** (picks 170 to 173). They are said on the Attack panel
before the roll, and in the blow's dice after it.

- Great Weapon Fighting: with a Melee weapon held in two hands, a 1 or a 2 on
  the weapon's dice counts as 3. "The weapon must have the Two-Handed or
  Versatile property".
- Savage Attacker, which a Soldier has from their background and a Human may
  choose: "Once per turn when you hit a target with a weapon, you can roll the
  weapon's damage dice twice and use either roll". The better roll stands.
  With both feats each roll is raised before the two are compared.

Who has which is `featsOf`: the background's Origin feat (a table held against
the book), the feat a species lets them choose, and the Fighting Style chosen
for the class.

**Once a turn** (picks 174 and 175). While a fight is on, Sneak Attack,
Colossus Slayer, Divine Strike, Primal Strike, Frenzy, a Brutal Strike and
Savage Attacker are given once in a turn, and again when the next turn
begins, anyone's: the book's "once per turn" is not once a round, so a blow
struck in someone else's turn may have it again. A miss uses nothing up,
except a Brutal Strike, which is spent on the roll.

**The right weapon.** Sneak Attack is offered with a Finesse or a Ranged
weapon and with an attack the book has no name for, and not with any other of
the book's weapons or an Unarmed Strike. It is left out of an attack rolled
with Disadvantage (pick 177), and in a fight of one with neither Advantage nor
an ally beside the target (R216).

**A Barbarian's Reckless Attack** is a tick on the Attack panel and a press
on the fight's screen, from level 2. "When you make your first attack roll on
your turn, you can decide to attack recklessly": in a fight it is taken only
with the first attack of their own turn, and only for an attack made with
Strength (pick 176). From then until their next turn begins, their attacks
made with Strength have Advantage without a tick, and every attack against
them has Advantage, each with a line that says why. A miss costs the same.
Frenzy and a Brutal Strike are left out unless a Reckless Attack was made.

**Rage Damage** is added to an attack the book has made with Strength whether
it is ticked or not, a thrown Handaxe included, and left out of one made with
Dexterity. For an attack by another name the tick decides.

Held against the book by `tests/unit/rulebook-hits.test.ts` (the two tables,
each sentence quoted here, and each rule in a story and in a fight) and
`tests/e2e/13-rulebook-hits.spec.ts` (desk and phone).

Still the player's, of what an attack's damage holds: outside a fight, whether
an ally stands beside the target for a Sneak Attack, which the tick says; which
creature a Hunter marked; whether a Lance is used from a mount; and a stat
block's damage that comes only under a condition.

## R61. A Rage as long as the book has it, and two features that know what they answer

More of the owner's rule in R60. Each of these the app had left to the player
in so many words ("that is yours to keep", "that is yours to call", "say how
far short it fell"). Full worlds only; no new table and no new kind of line.

**How long a Rage lasts** (picks 178, 179, 190 and 191). "The Rage lasts until
the end of your next turn ... If your Rage is still active on your next turn,
you can extend the Rage for another round by doing one of the following: Make
an attack roll against an enemy. Force an enemy to make a saving throw. Take
a Bonus Action to extend your Rage."

- In a fight, the turn a Rage was entered on asks nothing. On each turn of
  theirs after it, an attack roll against an enemy or a saving throw forced on
  one keeps it up to the end of the next, and nothing is written about it.
- A turn with neither takes their Bonus Action as it ends, in a line of its
  own ("keeps their Rage burning"). With the Bonus Action already spent, the
  Rage ends, in a line that says why.
- Under Features, "On now" says how the Rage stands on such a turn before the
  turn is passed.
- It is read back from the fight's lines (`rageTurn` in
  `src/shared/rulebook-rage.ts`) and written by `ragesAtTurnEnd` in
  `src/server/rulebook/rage.ts` as a turn passes, so Undo takes it back.
- From level 15 nothing is asked: "it now lasts for 10 minutes without you
  needing to do anything to extend it from round to round".

**What ends it early.** "It ends early if you don Heavy armor or have the
Incapacitated condition." Whoever is brought to 0 Hit Points is Unconscious,
and so Incapacitated: the Rage ends with that blow, read back from it, and
healing does not bring it back. The same ends a Druid's Wild Shape, a Monk's
Superior Defense and a Dragonborn's Draconic Flight, each by its own sentence
(`out` in `STATES`), and what a line of the fight gives ends them as well. A
condition card that keeps a raging Barbarian from acting ends the Rage as the
next turn passes. From level 15, of the conditions only Unconscious does:
"not just the Incapacitated condition". A Barbarian's Relentless Rage still
answers the blow (pick 193).

**No Concentration or Spells.** "You can't maintain Concentration, and you
can't cast spells." Entering a Rage lets go of a spell that was held, in a
line of its own before the Rage's; and a casting by someone raging is
refused. Rolling again what a spell cast before the Rage still does is no
casting, and is allowed.

**Tactical Mind** (pick 194). "When you fail an ability check, you can expend
a use of your Second Wind to push yourself toward success." The app knows the
check that just failed and how far short it fell (`failedCheck`), so nothing
is typed in; the feature is greyed until a check of theirs has just failed.
A use of Second Wind is spent only when the d10 turns the check. (Since R72
it is no card among the features: the app offers it at the check that
failed, and the check itself is made again with the die.)

**Primal Knowledge** (pick 192). "Whenever you make an ability check using one
of the following skills, you can make it as a Strength check even if it
normally uses a different ability: Acrobatics, Intimidation, Perception,
Stealth, or Survival." While their Rage is on, such a check is made with
Strength when that gives the better chance against its DC (`planCheckBest`),
the Rage's own Advantage on Strength checks with it, and a line says so. The
Roll panel shows the same before the roll.

Held against the book by `tests/unit/rulebook-rage.test.ts` (each sentence
quoted here, the lines read back, and each rule in a story and in a fight)
and `tests/e2e/13-rulebook-rage.spec.ts` (desk and phone).

Still the player's: Heavy armour, which no sheet keeps, so a Rage is neither
refused nor ended for it; the ten minutes of a Rage outside a fight; and a
companion the app plays, who never chooses to end a Rage.

## R62. Conditions the app gives and ends by itself

More of the owner's rule in R60. Until now a feature that left a condition on
its target said so in its line and then asked for a card ("give it the
Stunned card until the start of their next turn"). In a fight the app now
keeps it and ends it. Full worlds only; no new table and no new kind of line.

**How it is kept.** The line that did it carries what it left
(`gives`, `src/shared/rulebook-lasting.ts`, the one shape for this, shared
with the subclasses), and everything is read back from the lines, so Undo
takes it back. This piece adds to that file what ends such a thing besides a
turn coming round: a minute of rounds (`until: "minute"`), damage to whoever
has it (`hurt`), whoever did it going down or being kept from acting
(`bound`), the spell it hangs on being let go (`spell`, for the spells that
follow), and a line that lifts it (`lifts`). A condition kept this way counts
like one on a card: for rolls, for who can act, and in what the narrator is
told of how people are.

**Stunning Strike** (pick 196). "Once per turn when you hit a creature with a
Monk weapon or an Unarmed Strike". In a fight it is greyed until such a hit
is landed this turn and after it is used, and its form starts on the one
who was just hit (so do the forms of a Cunning Strike's saving throw and of
an open hand). "On a failed save, the target has
the Stunned condition until the start of your next turn. On a successful
save, the target's Speed is halved until the start of your next turn, and the
next attack roll made against the target before then has Advantage." Both are
kept, and the Advantage is used up by the next attack roll against the
target, whoever makes it.

**Cunning Strike** (picks 196 and 197). "The effect occurs immediately after
the attack's damage is dealt": the saving throw under Features follows a hit
of this turn that had the tick, once for each tick. Poison: "the target has
the Poisoned condition for 1 minute. At the end of each of its turns, the
Poisoned target repeats the save, ending the effect on itself on a success."
The app rolls that saving throw as each of the target's turns passes
(`savesAtTurnEnd` in `src/server/rulebook/lasting.ts`), in a line like any
other saving throw, and a success lifts it. (Since R97 the line keeps
what asked for it, so the same holds when it is mended.) Trip leaves the target Prone
until its own turn begins, as the app has everyone get up. Of the Devious
Strikes, Knock Out ("Unconscious ... for 1 minute or until it takes any
damage", with the saving throw again) and Obscure ("Blinded ... until the end
of its next turn") are kept the same way; Daze is told in the line.

**Turn Undead.** "It has the Frightened and Incapacitated conditions for 1
minute ... This effect ends early on the creature if it takes any damage, if
you have the Incapacitated condition, or if you die." Kept for each one that
failed, and ended by each of those. Sear Undead's damage is dealt in the same
line and "doesn't end the turn effect". With nobody named it is refused.

**Lay On Hands and Restoring Touch** (pick 198). "Expend 5 Hit Points from
the pool of healing power to remove the Poisoned condition from the
creature". The app takes it off: what a line left, and a card that says the
same.

**Open Hand Technique** (pick 196). New under Features for a Warrior of the
Open Hand. "Whenever you hit a creature with an attack granted by your Flurry
of Blows": in a fight, once for each strike of the Flurry that hit. Addle:
"The target can't make Opportunity Attacks until the start of its next turn",
and the attack is refused. Topple leaves the target Prone on a failed
Dexterity saving throw. Push rolls its Strength saving throw and tells the
rest (pick 199).

Held against the book by `tests/unit/rulebook-conditions.test.ts` (each
sentence quoted here, what ends a thing read from lines, and each feature in
a fight) and `tests/e2e/13-rulebook-conditions.spec.ts` (desk and phone).

Still the player's: everything in pick 199; a condition a spell or a stat
block's attack gives, which come next; Daze; and anything outside a fight
(pick 195).
## R63. Subclasses of a world's own

The rule book prints one subclass for each class. A world can hold up to 80
more, each brought in from a file and saved as one again. The app ships none.
Full worlds play them; a Light world shows them on the sheet.

**The file** (`src/shared/rulebook-subclass.ts`). JSON with a kind, the number
of its form and one subclass: names, words, numbers, and the names of things
the app knows how to do. A number may follow the level, the Proficiency Bonus
or an ability modifier. The reader builds the subclass piece by piece from
what it knows, refuses anything else with a sentence that says where, and
checks that everything named in one place is there in another. Nothing in a
file is run, and its words are shown as plain text. Bringing in several is all
or none.

**What one can hold.** For each feature, by level:

- `counts`: what is spent and comes back with a Short or a Long Rest. A
  subclass may also spend what its class counts (Rage, Focus Points).
- `picks`: choices, as many as the level allows.
- `uses`: things pressed under Features, with what they take of a turn. They
  heal, give Temporary Hit Points, harm, ask for a saving throw, take back
  part of the blow that just landed, give Armor Class or a condition until a
  turn comes round, have an ally strike, tell a creature's defences. `within`
  is how many feet off somebody else can be (0 for any distance); without it
  the app reads it from the words of `says` (R221).
- `hits`: ticks beside an attack: dice on a hit, dice on a miss, a second
  person caught by the swing, a blow back at whoever missed.
- `checks`: dice on a skill or on Initiative.
- `states`: what begins and ends, with its Resistances, Speed and Armor Class.
- `gives`: skills, tools, Hit Points, saving throws, attacks, prepared spells.
- `casting`: a third of a full caster's slots for a class with none.
- `yours`: what of it the app does not do, said where the feature is read.

**On a character.** The sheet keeps `character.path`, the subclass's id and
the choices, and nothing of what they come to: the numbers are worked in when
a sheet is played (`withPath`), so a subclass taken out of the world takes its
numbers with it, and one brought in again gives them back. Everything of a
file has "own-" before its id in play, so it can never stand in for something
of the book's.

**In play** (`src/shared/rulebook-subplay.ts`). No new table and no new kind
of line. What was spent is on the line it was spent with (`own`, `use`) and
what lasts is read back from the lines (`src/shared/rulebook-lasting.ts`), so
Undo takes all of it back.

Held by `tests/unit/rulebook-subclass.test.ts`, `rulebook-lasting.test.ts` and
`tests/e2e/38-own-subclasses.spec.ts`, on subclasses made up for the tests.

## R64. What a spell leaves on its target

More of the owner's rule in R60, and the next piece after R62. Until now a
spell that left something on whom it took hold of said so in its own words
and no more: Hold Person rolled its saving throw, and the Paralyzed card, the
saving throw at the end of each turn and the end of the spell were the
player's to keep. In a fight the app now keeps and ends it, for the 25
spells of levels 0 to 5 below (picks 210 and 211). Full worlds only; no new
table and no new kind of line.

**How it is kept.** The casting's own line carries what it left (`gives`)
and what a saving throw made again took off (`lifts`), in the shape of R62,
so Undo takes it back and the fight's screen shows it on each card. The list
is `SPELL_LEAVES` in `src/shared/rulebook-spell-leaves.ts`. What ends it: a
turn coming round, the minute (ten rounds), the spell being let go or its
Concentration lost (for a spell that is held), damage where the spell says
so, and the spell's saving throw made again as each of the target's turns
ends, which the app rolls with no button pressed.

**On a failed saving throw.**
- Hold Person and Hold Monster: "The target must succeed on a Wisdom saving
  throw or have the Paralyzed condition for the duration. At the end of each
  of its turns, the target repeats the save, ending the spell on itself on a
  success."
- Sleep: "must succeed on a Wisdom saving throw or have the Incapacitated
  condition until the end of its next turn, at which point it must repeat
  the save. If the target fails the second save, the target has the
  Unconscious condition for the duration." "The spell ends on a target if it
  takes damage". The app rolls the second saving throw as that turn ends and
  puts Unconscious in Incapacitated's place.
- Hideous Laughter: "On a failed save, it has the Prone and Incapacitated
  conditions for the duration." "At the end of each of its turns and each
  time it takes damage, it makes another Wisdom saving throw." "On a
  successful save, the spell ends." The one at the end of a turn is rolled by
  the app; the one on damage by hand (pick 215).
- Blindness/Deafness (pick 214), with the saving throw again as each turn
  ends.
- Entangle and Ensnaring Strike: "have the Restrained condition until the
  spell ends."
- Faerie Fire: "Attack rolls against an affected creature or object have
  Advantage if the attacker can see it."
- Fear: "have the Frightened condition for the duration."
- Hypnotic Pattern: "have the Charmed condition for the duration. While
  Charmed, the creature has the Incapacitated condition and a Speed of 0."
  "The spell ends for an affected creature if it takes any damage".
- Slow: "An affected target's Speed is halved, it takes a -2 penalty to AC
  and Dexterity saving throws, and it can't take Reactions." "An affected
  target repeats the save at the end of each of its turns, ending the spell
  on itself on a success." Speed, Armor Class and Reactions are kept.
- Bane: "Whenever a target that fails this save makes an attack roll or a
  saving throw before the spell ends, the target must subtract 1d4 from the
  attack roll or save."
- Color Spray: "have the Blinded condition until the end of your next turn."
- Grease: "have the Prone condition." Vicious Mockery: "have Disadvantage on
  the next attack roll it makes before the end of its next turn."

**On a hit.** Guiding Bolt: "the next attack roll made against it before the
end of your next turn has Advantage", used up by that attack roll, whoever
makes it. Ray of Frost: "its Speed is reduced by 10 feet until the start of
your next turn." Ray of Sickness: "has the Poisoned condition until the end
of your next turn." Shocking Grasp: "it can't make Opportunity Attacks until
the start of its next turn."

**On whom it is cast.** Bless: "Whenever a target makes an attack roll or a
saving throw before the spell ends, the target adds 1d4 to the attack roll
or save" (pick 218). Shield of Faith: "granting it a +2 bonus to AC for the
duration." Longstrider: "The target's Speed increases by 10 feet until the
spell ends." Shining Smite: "attack rolls against it have Advantage". On the
caster: Shield, "Until the start of your next turn, you have a +5 bonus to
AC", and Blur, "any creature has Disadvantage on attack rolls against you."

**How many it is for** (pick 212). Bless "up to three creatures", Bane "Up
to three creatures of your choice", Slow "up to six creatures of your
choice", and one creature for Hold Person, Hold Monster, Hideous Laughter,
Blindness/Deafness, Longstrider, Shield of Faith, a spell attack and Vicious
Mockery. Where the spell says "one additional creature for each spell slot
level above", a higher slot takes one more. The cast form says the number
and will not cast past it, and on the fight's screen a spell for one
creature moves to whoever is pressed.

**The same spell twice** (pick 216). "The effects of different spells add
together while their durations overlap. In contrast, the effects of the same
spell cast multiple times don't combine. Instead, the most potent effect—such as the highest bonus—from those
castings applies while their durations overlap."

**Where it shows.** The cast form says under a spell what a fight would keep
of it. The casting's short line says in a word what it left on each target
("fails the save, now paralyzed"), the whole sentence is under Dice, and
each card on the fight's screen carries it until it ends. An attack or a
saving throw that took the d4 says so among its reasons.

Held against the book by `tests/unit/rulebook-spell-leaves.test.ts` (every
sentence quoted here against the spell's own text, the number of creatures,
and each kind of ending in a fight) and
`tests/e2e/13-rulebook-spells-held.spec.ts` (desk and phone).

Still the player's (Shield against the very attack that set it off is R70):
a Death Saving Throw with Bless (pick 218); what kind of creature a spell works on (Hold
Person's Humanoid, Sleep and those that do not sleep); an area that stays
(Web, Stinking Cloud, Spirit Guardians, Grease after its first moment);
spells whose effect is
a choice or a tale (Command, until R104; Fear's Dash away and its saving throw out of sight are R280); and a spell of a
minute or less outside a fight (pick 210). The Strength (Athletics)
check to break free of Entangle or Ensnaring Strike, the vines' damage as
a turn begins, and what an enemy the app plays does while it is held are
R106. Slow's penalty to Dexterity saving
throws, what it leaves of a turn, and Haste are R99. Mage Armor, Barkskin
and what a spell of ten minutes or longer leaves outside a fight are R100.
Invisibility, Greater Invisibility, Charm Person, Charm Monster and Animal
Friendship are R101.

## R65. Blows changed after the roll, and what follows a spell

- **A blow that hit** can be another one afterwards: a miss (`miss`), held
  against more Armor Class (`armor`), rolled with Disadvantage (`again`), or
  halved (`half`). The Hit Points are worked out anew from how they stood
  before it. A 20 on the die still hits, and a second die is thrown by the app.
- **After a spell** (`after`): only in the turn of a spell of theirs, by its
  school, its name, or whether it took a slot.
- **Castings without a slot** (`gives.free`): so many until a Long Rest,
  counted as those a species gives.
- **Attacks of its own** (`gives.strikes`): worked out for the level and put
  with the sheet's attacks when it is played. One may wait for a state.
- **The first round**: `aims` gives Advantage, always or against whoever has not
  had a turn (`opening`), a tick may be for the first round only, and `leans`
  may give Advantage on Initiative.
- **Pools of points** (`points`): each one spent is worth so much, and no dice
  are thrown. A count may come back with a Short Rest from a later level
  (`short`).

Held by `tests/unit/rulebook-subclass-blows.test.ts`, on a made-up subclass.

## R66. What follows something else, and a cantrip among the attacks

- **Only after something else** (`follows`): a use that is there once for each
  time another one was used this turn, one of the subclass's own or one of the
  class's. Nothing new is kept: both are counted from the turn's lines.
- **Until a better one comes** (`below`), beside `from`.
- **What dice come to, several times over** (`times`).
- **A state that lasts as long as another of its own** (`with`), and not only
  one the class begins.
- **A tick that changes the attack's own damage type** (`as`).
- **A cantrip in place of one attack** (`gives.cantrip`), once in each Attack
  action. The spell is paid as an attack is.
- **One more thing that lasts**: Disadvantage on the next saving throw against
  a spell of whoever did it (`cursed`). It is gone after that saving throw.
- **An attack of its own for a Bonus Action** (`strikes` with `bonus`), one that
  only comes right after another (`second`), and a use that gives one of them,
  or an Unarmed Strike, for nothing (`turn.strikes`).
- **A minute, and what ends it early** (`repeats`, `hurt`, `bound` in what a
  file `gives`): as R62 has it for the classes, with the same code. Besides, a
  creature against whom every attack roll has Advantage (`exposed`).
- **Whoever dealt a blow** (`foe`): a saving throw of theirs decides whether what
  answers the blow works, or they take as much as the blow still does.
- **A check that has just failed** (`mends`): a roll is added to it, and when a
  file says so nothing is spent unless it succeeds by that.
- **One of several** (`group`): a state that begins ends the last of its group.
  `bound` ends one when its owner is Incapacitated, as R61 has it for a Rage.
- **What dice decide** (`table`): the row they fall in says what happens, and may
  begin a state. **Conditions ended** (`lifts`), the dead brought back
  (`raise`), and two things paid at once (`and`).
- **One of the Unarmed Strikes of a turn** can be what a use takes (`strike`).
- **An Armor Class of at least so much** while something is on (`acLeast`).
- **While something is on, others save worse** (`whiles` with `burdens`):
  against all their owner does, or only what deals one kind of damage.

Held by `tests/unit/rulebook-subclass-blows.test.ts`, on a made-up subclass.

## R67. Sneak Attacks, answers to any attack, and vows

- **Only with one of the class's own ticks** (`ticks`), **only with some
  attacks** (`names`), or **only against someone they have done something to**
  (`marks`).
- **A failed saving throw doubles the damage of the attack** (`double`): dice and
  what is added to them, before Resistance.
- **A miss that hits** (`sure`), whatever was rolled, and **further attacks this
  turn with a hit** (`attacks`).
- **An answer to any attack** (`when: "answer"`): one attack at once against
  whoever has just attacked, hit or miss, for a Reaction. After another use of the
  subclass (`follows`) it is part of that Reaction, and only when the blow missed
  for it.
- **What goes by itself with an Opportunity Attack that hits** (`flees`).
- **Ticks of one group that are once a turn** share that one time.
- **One at a time** (`alone` in what a file `gives`): given to someone else, the
  last one ends. A use that `passes` it on is there only when whoever has it is
  down, and it lasts only for what was left of it.
- **While they are Invisible, or in the first round of a fight** (`invisible` and
  `opening` for `whiles`): the app sees both by itself.
- **Hit Points divided among several** (`share`): as the player says when the
  number is fixed, evenly when it is rolled.
- **Damage that passes Resistance by** (`pierces`), **a spell that takes a Bonus
  Action** (`turn.quick`), **spells in place of attacks** (`gives.warcast`) and
  **Steady Aim that keeps the Speed** (`gives.steady`).
- **A mastery property on an attack of its own** (`strikes` with `mastery`).
- The spells a file names are kept as the rule book spells them.

Held by `tests/unit/rulebook-subclass-answers.test.ts`, on two made-up
subclasses.

## R68. What goes with a Rage, and Reactions for somebody else

More that a subclass's file can ask for, all of it read as strictly as R63.

- **With something that is on.** A count can come back when something begins
  (`back: "state"`: once in each Rage), a use can happen by itself then
  (`auto`), or belong only to the turn that began it (`fresh`). `whiles` holds
  Resistances, Speed and Armor Class for as long as it lasts, with nothing to
  press. `not` keeps one of several from joining another.
- **Paying.** `most` asks how many dice of a pool are spent at once, and `or`
  names what is spent when the first is gone: another count, or the lowest
  spell slot that will do.
- **For somebody else.** A Reaction can answer a blow that hurt another
  person: it takes damage off it, or leaves someone it brought down on their
  feet (`stand`). The fight screen offers it beside whoever was hurt.
- **By standing beside.** While something is on, friends have Advantage
  against an enemy beside its owner (`allies`), or an enemy there has
  Disadvantage against anybody else (`guards`). Beside is read from the story's
  lines, as Opportunity Attacks read it.
- **Moved.** `away` says who is elsewhere afterwards: whoever does it, the
  target, or the target drawn to their side. It is kept as `away` on the dice
  line, so Undo puts everybody back.
- **On an attack.** `props` ties a tick to Heavy or Versatile weapons, `start`
  has it ticked from the beginning, `mine` and `once` hold it to the first hit
  of their own turn, and `line` says what became of whoever was hit.
- **A failed saving throw again** (`again`), with something added.
- **Rolls it helps.** `leans` gives Advantage, something added or a lowest
  number on the die to the checks or saving throws it names: by ability, by
  skill, against a condition or a spell, or to keep a spell. All of the app's
  rolls ask one place for it (`src/server/rulebook/lean.ts`).
- **Three more things that last**: Advantage on every attack roll (`bold`), on
  every saving throw (`steeled`), and on attacks against one creature by
  whoever swore it (`sworn`).

Held by `tests/unit/rulebook-subclass-rage.test.ts`, on a made-up subclass.

## R69. Wards, dice kept for later, and other ways to cast

What the subclasses of spellcasters ask for, read as strictly as R63.

- **A ward** (`gives.ward`, with a count that begins `empty`). The first spell
  of one school cast with a slot makes it, the next ones mend it, and a use
  whose price has `fit` lets it take a blow, for its owner or somebody else.
- **What comes back with a use** (`back`): so many of something counted, for
  each one spent, for each level of the slot spent, or anew. A spell slot can be
  the whole price of a use.
- **Dice kept until a Long Rest** (`keeps`), and what draws on them (`draws`):
  as somebody's next d20 (`foretold`), or as the row of a table. A row can also
  be chosen (`chooses`), when it is not one that never can (`never`).
- **Other ways to cast** (`gives.casts`): as a Reaction to being hurt, with a
  Bonus Action, or free right after another spell. `gives.points` pays for
  some spells with something counted in place of a slot. The casting screen and
  the fight screen offer all of it, a blow just taken is answered with a press,
  and one blow has one answer. A cantrip or a spell in place of attacks is
  offered on the fight screen too.
- **What a spell does**: its damage can be of another type (`gives.turns`), more
  once a turn (`gives.spellPlus`), or halved for whoever has `gives.spellproof`.
- **A slot that comes back** after a spell (`slotBack`), always of a lower level
  than that spell.
- **A blow of one kind given back** (`foe.back` and `foe.kinds`), **someone down
  brought back up** (`rouse`), and **several uses of which one goes with each
  spell** (`group`).
- **What lasts**: `awed` (Disadvantage against whoever did it), `jinxed`
  (Disadvantage on the saving throws of one ability), `foretold` and `evened`.
  The last two are used up by the holder's next d20, in a fight or not. A state
  can end the same way (`ends: ["roll"]`), leave its owner vulnerable, or keep
  every attack roll against them plain.
- Every d20 the app rolls now goes through one place, `src/server/rulebook/throw.ts`.

Held by `tests/unit/rulebook-subclass-winds.test.ts`, on two made-up subclasses.
## R70. A Reaction that answers a hit

More of the owner's rule in R60, and the next piece after R64. Four things
in the first five levels are a Reaction to a hit, and until now each was
used after the fact: Shield was cast on a turn of one's own and missed the
attack it was for, and a Rogue, a Monk or a Bard typed in the damage of the
hit they answered. In a fight the app now stops at the hit and offers them
(picks 231 to 239). Full worlds only; no new table and no new kind of line.

**By the book.** "A Reaction is an instant response to a trigger of some
kind, which can occur on your turn or on someone else's." "When you take a
Reaction, you can't take another one until the start of your next turn."

- Shield, a "Reaction, which you take when you are hit by an attack roll or
  targeted by the Magic Missile spell": "Until the start of your next turn,
  you have a +5 bonus to AC, including against the triggering attack".
- Uncanny Dodge: "When an attacker that you can see hits you with an attack
  roll, you can take a Reaction to halve the attack's damage against you
  (round down)."
- Deflect Attacks: "When an attack roll hits you and its damage includes
  Bludgeoning, Piercing, or Slashing damage, you can take a Reaction to
  reduce the attack's total damage against you. The reduction equals 1d10
  plus your Dexterity modifier and Monk level." From level 13 "against
  attacks that deal any damage type".
- Cutting Words: "When a creature that you can see within 60 feet of
  yourself makes a damage roll or succeeds on an ability check or attack
  roll, you can take a Reaction to expend one use of your Bardic
  Inspiration; roll your Bardic Inspiration die, and subtract the number
  rolled from the creature's roll".

**How it goes.** When the app plays an enemy's turn and an attack lands on
someone of the player's side, and anybody there has one of the four and a
Reaction left, the turn stops (pick 232). The fight's screen says what
landed ("15 against Armor Class 12, for 4 damage") and offers each answer
with what it would do: Shield says whether the attack roll would still hit
the higher Armor Class, before the spell slot is spent. "Take the hit"
spends nothing, and the enemy's turn goes on. With an answer pressed, the
attack's line is taken out of the story, the Reaction's own line is written
(the casting of Shield with its spell slot, or the feature with what it
costs, each spending the Reaction as at any other time), and the same attack
is made again with the same dice (pick 234) and the answer in it. So a hit
that Shield turns into a miss does no damage, breaks no Concentration and
drops nobody, and a blow that would have ended the fight can be answered
before it does. All of it is one step: where the Reaction is refused after
all (no spell is cast in a Rage), nothing has changed. Take it back takes
the Reaction and the attack off together.

**The enemy's turn afterwards.** It goes on with what it has left: a second
attack of its Attack action, or the rest of a Multiattack that was under
way, never a second one. Each further hit that can be answered stops it
again; with the Reaction spent, nothing is left to offer and it does not.

**What the lines keep.** An attack's line keeps what was asked of it and
the dice it drew (`again`), and one made again says what answered it
(`answered`); a feature's line keeps what its answer did (`answer`). All
optional fields on lines that exist.

**One spell slot a turn** (pick 235). "On a turn, you can expend only one
spell slot to cast a spell." The app counted that from one's own turn to
the next; it now counts it for each turn of the fight, so a spell slot
spent on their own turn leaves Shield free in an enemy's.

**Order** (pick 236). "Modifiers to damage are applied in the following
order: adjustments such as bonuses, penalties, or multipliers are applied
first; Resistance is applied second; and Vulnerability is applied third."

Held against the book by `tests/unit/rulebook-answers.test.ts` (every
sentence quoted here, each of the four answers in a fight, the same dice,
a Multiattack stopped and carried on, who can see whom, and a refused
Reaction changing nothing) and `tests/e2e/13-rulebook-answers.spec.ts`
(desk and phone).

Still the player's: an Opportunity Attack against them (pick 233);
Cutting Words against a damage roll or a check (pick 237); a Monk's Redirect (pick 239); a die added to one's own roll that
failed (Bardic Inspiration, Tactical Mind in a fight, Indomitable knowing
its saving throw), which is R72; and anything outside a fight.

## R148. One table for every Reaction, and none on a turn of one's own

The owner, casting Hellish Rebuke on their own turn: "I should not be able
to cast hellish rebuke on a bonus action its only castable as a reaction to
being attacked". And of how it was to be built: "You should probably have a
baseline reaction template so your not building each individualy". A spell
with a casting time of a Reaction took the Reaction of whoever cast it, and
nothing asked whether anything had set it off. Now nothing is a Reaction
without what sets it off. Picks 999 to 1007. Full worlds only; no new table
in the world's file and no new kind of line.

**By the book.** "A Reaction is an instant response to a trigger of some
kind, which can occur on your turn or on someone else's."

- Hellish Rebuke: "Reaction, which you take in response to taking damage
  from a creature that you can see within 60 feet of yourself".
- Counterspell: "On a failed save, the spell dissipates with no effect, and
  the action, Bonus Action, or Reaction used to cast it is wasted. If that
  spell was cast with a spell slot, the slot isn't expended."
- Shield: "Reaction, which you take when you are hit by an attack roll or
  targeted by the Magic Missile spell".

**The shared base** is `src/shared/rulebook-reactions.ts`. One row for each
Reaction says what sets it off (a hit, being hurt, a spell being cast), who
may take it, how far and whether they must see, and what it would do. The
seven of R70 and of a Goliath's gifts are rows of it, and so are Hellish
Rebuke and Counterspell. Finding the moment, who has a Reaction left, what
it is paid with, the offer, and making the roll again on the same dice are
written once, in `src/server/rulebook/answer.ts` and `react.ts`. Another
Reaction is another row.

**How it goes.** An enemy's turn stops at a hit as in R70, and now at a
spell too. The offer has a line for each level of spell slot that could pay
(999). On their own turn a Reaction spell stands in the list, greyed, with
what sets it off; every way of casting it is refused with the same words.

**Picks.**

- **Each spell slot is a line of its own in the offer** (999), and what they
  have free is its own line, without a slot.
- **A hit or a spell nobody answered is past** (1000) as soon as the fight
  goes on. Other damage, such as from a wall of fire, can be answered until
  the end of the turn of theirs that follows it, as a Goliath's gifts are.
- **Damage put in from "Hit Points"** (1001) sets Hellish Rebuke off as well.
  The app does not know who dealt it, so there is a button for each enemy it
  could have been.
- **Nobody else can be its target** (1002): it goes to whoever hurt them.
- **Outside a fight** (1003) Hellish Rebuke still waits for damage. Shield
  and Counterspell can be cast there, since what set them off may be only in
  the words of the story.
- **A spell that is countered** (1004) stays in the story as a line that says
  so. The enemy's action is spent, and its slot is not.
- **A spell whose saving throw succeeds** (1005) is made again on the dice it
  had, so nothing about it changes.
- **Of several rays** (1006), Shield counts against every one, and Uncanny
  Dodge against one.
- **Feather Fall** (1007) has no row: the app does not know when somebody
  falls. It is cast by hand and costs the Reaction.

Still the player's: a Counterspell by
somebody whom the very spell it would answer has just left unable to act.

Tests: `tests/unit/rulebook-reactions.test.ts`,
`tests/unit/rulebook-answers.test.ts` and
`tests/e2e/13-rulebook-answers.spec.ts` (desk and phone).

## R71. The armour and Shield a character wears

More of the owner's rule in R60. Until now a sheet kept one number of all
this, the Armor Class, and the helper that worked it out forgot what was
picked. Everything else the Armor table says was left to the player. The
sheet now keeps what is worn, and the app counts what it costs (picks 240 to
249). Full worlds only; one optional field on a sheet (`worn`), no new
table and no new kind of line.

**By the book.** The Armor table's two columns: "If the table shows a
Strength score in the Strength column for an armor type, that armor reduces
the wearer's speed by 10 feet unless the wearer has a Strength score equal
to or higher than the listed score." "If the table shows "Disadvantage" in
the Stealth column for an armor type, the wearer has Disadvantage on
Dexterity (Stealth) checks." Training: "A character's class and other
features determine the character's armor training. A monster has training
with any armor in its stat block." "If you wear Light, Medium, or Heavy
armor and lack training with it, you have Disadvantage on any D20 Test that
involves Strength or Dexterity, and you can't cast spells." "You gain the
Armor Class benefit of a Shield only if you have training with it." And
elsewhere: a Rage, "You can enter it as a Bonus Action if you aren't
wearing Heavy armor"; Mage Armor, "You touch a willing creature who isn't
wearing armor."

**On the sheet.** "Work Armor Class out from what they wear" lists the
table's twelve suits and a Shield. It says what the choice comes to before
anything is kept: the Armor Class, line by line, and every cost in words.
"Use Armor Class" fills the box and keeps what is worn on the sheet; "Do not
keep what they wear" takes it off again. The person's line under Characters
then says what they wear and what it costs. A sheet made step by step keeps
the armour and Shield of the starting equipment chosen.

**Armor Class.** In armour: its own line, with no more of the Dexterity
modifier than the line allows, and 1 more with the Defense style ("While
you're wearing Light, Medium, or Heavy armor, you gain a +1 bonus to Armor
Class"). In none: 10 and the Dexterity modifier, or where it is higher a
Barbarian's Unarmored Defense ("10 plus your Dexterity and Constitution
modifiers. You can use a Shield and still gain this benefit"), a Monk's
("While you aren't wearing armor or wielding a Shield, your base Armor
Class equals 10 plus your Dexterity and Wisdom modifiers") or a Draconic
Sorcerer's Draconic Resilience ("10 plus your Dexterity and Charisma
modifiers"). A Shield adds 2 for those trained with it and nothing for the
rest.

**What the app then counts by itself.**

- A Dexterity (Stealth) check in armour whose line says so is rolled with
  Disadvantage, from Check and when the narrator asks for the roll.
- In armour they lack training with, every ability check and saving throw
  made with Strength or Dexterity, their Initiative and every attack from
  their sheet's list is rolled with Disadvantage (pick 244), each line
  saying why, and every spell they try to cast is refused (pick 245).
- Too weak for the armour, their Speed is 10 feet less in a fight (pick 243).
- A Rage is refused in Heavy armor, and Mage Armor on someone in armour.
- A Monk in armour or with a Shield has no Martial Arts ("You gain the
  following benefits while you are unarmed or wielding only Monk weapons and
  you aren't wearing armor or wielding a Shield"): their Unarmed Strike is
  the one everyone has, and the turn holds none as a Bonus Action (pick 249).
- The narrator is told what they wear now in place of what they set out in.

**Training.** Each class's Armor Training line, a Protector Cleric's
"training with Heavy armor" and a Warden Druid's "training with Medium
armor" (pick 241).

Held against the book by `tests/unit/rulebook-armor.test.ts` (every
sentence quoted here; the table line for line against the book's own
entries and each class's training against its Armor Training line; and in a
story the Stealth check, each roll of an untrained wearer, the refused
spell, Rage and Mage Armor, a Monk's bare hand with and without a Shield, a
world played Light, and a sheet that says nothing as before) and `tests/e2e/13-rulebook-armor.spec.ts` (desk and
phone).

Still the player's: training from a world's own subclass (pick 241), which
until then is best left unsaid on such a sheet; the Speed a class adds when
armour changes after the sheet was made (pick 248), a Monk's Unarmored
Movement among it; the numbers of a Monk weapon in armour (pick 249);
armour that is more than its line in the
table, by the Armor Class box; and the minutes it takes to put armour on or
take it off, which are the telling's. Mage Armor's own Armor Class is the
app's since R100.

## R72. A roll of one's own that failed, mended the moment it fails

More of the owner's rule in R60, and the piece R70 said came next. Five
things in the book are chosen when a roll of one's own fails, and until now
each was a card pressed afterwards: whoever was given a Bardic Inspiration
die rolled it by hand and worked out the rest, Tactical Mind changed a line
of words and not the check, and Indomitable asked which saving throw had
failed and what its DC was, and left what the failure had done to be undone
by hand. The app now offers each at the roll itself and makes that roll
again (picks 250 to 258). Full worlds only; no new table and no new kind of
line.

**By the book.** "D20 Tests encompass the three main d20 rolls of the game:
ability checks, attack rolls, and saving throws."

- Bardic Inspiration: "Once within the next hour when the creature fails a
  D20 Test, the creature can roll the Bardic Inspiration die and add the
  number rolled to the d20, potentially turning the failure into a success.
  A Bardic Inspiration die is expended when it's rolled." "A creature can
  have only one Bardic Inspiration die at a time." "The die becomes a d8 at
  level 5, a d10 at level 10, and a d12 at level 15."
- Tactical Mind: "When you fail an ability check, you can expend a use of
  your Second Wind to push yourself toward success. Rather than regaining
  Hit Points, you roll 1d10 and add the number rolled to the ability check,
  potentially turning it into a success. If the check still fails, this use
  of Second Wind isn't expended."
- Peerless Skill: "When you make an ability check or attack roll and fail,
  you can expend one use of Bardic Inspiration; roll the Bardic Inspiration
  die, and add the number rolled to the d20, potentially turning a failure
  into a success. On a failure, the Bardic Inspiration isn't expended."
- Indomitable: "If you fail a saving throw, you can reroll it with a bonus
  equal to your Fighter level. You must use the new roll".
- Disciplined Survivor: "whenever you make a saving throw and fail, you can
  expend 1 Focus Point to reroll it, and you must use the new roll."

**A die that is held.** A Bard's Bardic Inspiration now gives its die to
someone: the Bard's line keeps who holds it and how many sides it has, the
Features panel and the fight's screen say who holds one, and a second die
for someone who holds one is refused. It is gone when it is rolled, with
any rest, and when its hour is over (pick 253).

**How it goes.** Every attack roll, ability check and saving throw the app
makes goes through one place (`checkFor` and `attackFor` in
`src/server/rulebook/throw.ts`), which notes on the line whose roll it was,
whether it failed and how far short it fell. While that line is the newest
thing in the story, whoever failed a roll on it and has one of the five is
offered it, with what failed in words: "Sam Calloway's attack roll missed
by 1." Pressed, the line is taken out of the story and made again from
what was asked and the dice it had, with the die added to that one roll or
the saving throw's d20 thrown anew (pick 255). So everything that hung on
the roll comes out right by itself: an attack that now hits deals its
damage and what follows a hit, a saving throw that now holds leaves no
condition, deals the lesser damage and keeps a spell that was being
concentrated on, and a check the narrator asked for is read by the narrator
as it stands. The line says what mended it. "Let it stand" spends nothing.

**Waiting for the choice** (pick 256). On the story page the narrator does
not write what came of a failed roll until it is mended or let stand. In a
fight the choice stands in place of the moves, and the app plays no turn
until it is made: a saving throw that failed inside an enemy's blow is
mended before the next enemy acts, and the turn passes again as it had.

**What is spent.** A Bardic Inspiration die that was given is gone when it
is rolled, whether it was enough or not. A use of Second Wind for Tactical
Mind and a use of Bardic Inspiration for Peerless Skill are spent only when
the roll then succeeds. Indomitable and the Focus Point of Disciplined
Survivor are spent whether the new roll holds or not.

**With the rest.** Heroic Inspiration first and a mending after is allowed,
and the line says both. A missed attack mended into a hit can still be
answered with a Reaction (R70): the answer is judged on the same dice with
the die in it. An attack that was answered already is not mended.

**What the lines keep.** A line keeps the rolls made on it for as long as
one of them could still be mended (`tests` beside the dice of R59's tape),
a line made again says how (`mended`), and a Bard's line says who holds
the die (`inspires`). All optional fields on lines that exist.

Held against the book by `tests/unit/rulebook-mend.test.ts` (every
sentence quoted here; which roll is mended and what is said; the hour of a
die; and in a story a check, an attack that then hits, a saving throw
against a spell, a saving throw inside an enemy's blow, a mended hit
answered with Shield, Heroic Inspiration and a die on one line, and each of
the five features with what it spends) and
`tests/e2e/13-rulebook-mend.spec.ts` (the narrator waiting, and a fight at
a desk and on a phone).

Still the player's: a roll the app settles inside a move told to the
narrator, a Death Saving Throw and Initiative (pick 258); a second mending
of one roll (pick 251); and, until R76, a world's own subclass that adds to a
failed check or makes a saving throw again.

(Since R97 a Bard's Countercharm is a seventh way, somebody else's as often
as one's own, and a saving throw made again as a turn ends is mended as that
same saving throw.)

## R73. The spells of the first levels the app left to the player

More of the owner's rule in R60. A dozen spells a character of level 1 to 5
is likely to have were cast as a line of words, with their numbers left to
the player: Magic Missile's damage was dealt from "Hit Points", Scorching
Ray threw one ray at each creature ticked, Eldritch Blast never got its
second beam, Hunter's Mark was a tick the player had to remember, and Hex,
Guidance, Resistance, Heroism, False Life, Divine Favor, Shillelagh and
True Strike did nothing the app knew of. Each is now played by the app
(picks 259 to 272). Full worlds only; no new table and no new kind of line.

**Darts, rays and beams** (`src/shared/rulebook-shots.ts`).

- Magic Missile: "You create three glowing darts of magical force. Each dart
  strikes a creature of your choice that you can see within range. A dart
  deals 1d4 + 1 Force damage to its target." "The spell creates one more
  dart for each spell slot level above 1." No roll is made: each dart
  strikes. Shield: "you take no damage from Magic Missile".
- Scorching Ray: "You hurl three fiery rays. You can hurl them at one target
  within range or at several. Make a ranged spell attack for each ray."
  "You create one additional ray for each spell slot level above 2."
- Eldritch Blast: "The spell creates two beams at level 5, three beams at
  level 11, and four beams at level 17. You can direct the beams at the
  same target or at different ones. Make a separate attack roll for each
  beam."
- Agonizing Blast: "Choose one of your known Warlock cantrips that deals
  damage. You can add your Charisma modifier to that spell's damage rolls."
  The app adds it to each beam (pick 263).

No other spell of the book makes an attack roll for each of several or
strikes with darts; a test reads every spell to hold that.

**Spells kept while they are held** (`src/shared/rulebook-held.ts`). The
app reads back from the story's lines which spell someone holds, whom its
casting named and what was chosen with it (pick 264).

- Hex: "Until the spell ends, you deal an extra 1d6 Necrotic damage to the
  target whenever you hit it with an attack roll. Also, choose one ability
  when you cast the spell. The target has Disadvantage on ability checks
  made with the chosen ability." The damage goes on every hit of an attack
  roll, a spell attack's too, and the Disadvantage on the checks.
- Hunter's Mark: "Until the spell ends, you deal an extra 1d6 Force damage
  to the target whenever you hit it with an attack roll." The app knows
  whom it is on, so the tick of pick 98 is gone; a Ranger's d10 at level 20
  and Advantage from level 17 come with it.
- Both: "If the target drops to 0 Hit Points before this spell ends, you
  can take a Bonus Action" to put it on a new creature (pick 265).
- Guidance: "You touch a willing creature and choose a skill. Until the
  spell ends, the creature adds 1d4 to any ability check using the chosen
  skill."
- Resistance: "When the creature takes damage of the chosen type before the
  spell ends, the creature reduces the total damage taken by 1d4. A
  creature can benefit from this spell only once per turn." (pick 269)
- Heroism: "Until the spell ends, the creature is immune to the Frightened
  condition and gains Temporary Hit Points equal to your spellcasting
  ability modifier at the start of each of its turns." A Frightened card
  does not count for them while it lasts (pick 268).

What a spell has its caster choose is asked for at the casting, on the Cast
panel and on the fight's screen, and a casting without it is refused. A
spell of touch on "a willing creature" with nobody named is on its caster;
a Hex and a Hunter's Mark need another creature named.

**Temporary Hit Points a spell gives.** False Life: "You gain 2d4 + 4
Temporary Hit Points." "You gain 5 additional Temporary Hit Points for each
spell slot level above 1." A Warlock's Fiendish Vigor: "you don't roll the
die for the Temporary Hit Points; you automatically get the highest number
on the die." "Temporary Hit Points can't be added together" (pick 267).

**Spells that change a blow with a weapon**
(`src/shared/rulebook-spell-weapons.ts`).

- Divine Favor: "Until the spell ends, your attacks with weapons deal an
  extra 1d4 Radiant damage on a hit."
- Shillelagh: "A Club or Quarterstaff you are holding is imbued with
  nature's power. For the duration, you can use your spellcasting ability
  instead of Strength for the attack and damage rolls of melee attacks
  using that weapon, and the weapon's damage die becomes a d8. If the
  attack deals damage, it can be Force damage or the weapon's normal damage
  type (your choice)." "The damage die changes when you reach levels 5
  (d10), 11 (d12), and 17 (2d6)." Force is a tick (picks 270, 271).
- True Strike: "you make one attack with the weapon used in the spell's
  casting. The attack uses your spellcasting ability for the attack and
  damage rolls instead of using Strength or Dexterity." And "the attack
  deals extra Radiant damage when you reach levels 5 (1d6), 11 (2d6), and
  17 (3d6)". A tick beside the attack (pick 272).

The Attack panel says what any of these comes to before the roll, and the
line says why afterwards.

**What the lines keep.** A casting keeps what was chosen with it
(`choice`) and whether it only moved a spell cast before (`moves`); a
result says how many darts struck (`sure`); damage a Resistance eased says
by how much (`eased`); and the line that hands on a turn can give Heroism's
Temporary Hit Points. All optional fields on lines that exist.

Held against the book by `tests/unit/rulebook-shots.test.ts` and
`tests/unit/rulebook-held.test.ts` (every sentence quoted here, and each
spell played in a story, in a fight and out of one) and
`tests/e2e/13-rulebook-first-spells.spec.ts` (a Hex on the fight's screen
from its casting to its move, darts shared out and a skill chosen on the
Cast panel, True Strike beside an attack).

Still the player's: Shield as a Reaction to Magic Missile (pick 262);
Hunter's Mark's Advantage "to find it" (pick 266); Repelling Blast's push
(R89 since) and anything else that needs a map; Pact of the Blade (R87
since); Divine Favor and
Shillelagh outside a fight (pick 270); and the spells of these levels that
change the story and not a roll, which the narrator is given in their own
words as before.

## R74. A Sorcerer's Metamagic, done to the spell by the app

More of the owner's rule in R60. Metamagic was a card under Features that
spent Sorcery Points and wrote the option's name in the story; what the
option did to the spell was left to the player. Each option is now asked
for with the casting, and the app does it (picks 273 to 283). Full worlds
only; no new table and no new kind of line.

**The rule for all of them** (`src/shared/rulebook-metamagic.ts`). "You use
the chosen options to temporarily modify spells you cast. To use an option,
you must spend the number of Sorcery Points that it costs." "You can use
only one Metamagic option on a spell when you cast it unless otherwise
noted in one of those options." Sorcery Incarnate, level 7: "while your
Innate Sorcery feature is active, you can use up to two of your Metamagic
options on each spell you cast." Arcane Apotheosis, level 20: "While your
Innate Sorcery feature is active, you can use one Metamagic option on each
of your turns without spending Sorcery Points on it." A casting with an
option they did not choose, one too many, or more than their Sorcery Points
pay for is refused, and nothing is spent.

**The ten options.**

- Careful Spell, 1 point: "When you cast a spell that forces other
  creatures to make a saving throw, you can protect some of those creatures
  from the spell's full force." "A chosen creature automatically succeeds on
  its saving throw against the spell, and it takes no damage if it would
  normally take half damage on a successful save." Those named succeed with
  no roll and take nothing (pick 276).
- Distant Spell, 1 point: "When you cast a spell that has a range of at
  least 5 feet, you can spend 1 Sorcery Point to double the spell's range.
  Or when you cast a spell that has a range of Touch, you can spend 1
  Sorcery Point to make the spell's range 30 feet." Refused for a range of
  Self, Sight and the like; otherwise words (pick 280).
- Empowered Spell, 1 point: "When you roll damage for a spell, you can spend
  1 Sorcery Point to reroll a number of the damage dice up to your Charisma
  modifier (minimum of one), and you must use the new rolls." "You can use
  Empowered Spell even if you've already used a different Metamagic option
  during the casting of the spell." (pick 278)
- Extended Spell, 1 point: "When you cast a spell that has a duration of 1
  minute or longer, you can spend 1 Sorcery Point to double its duration to
  a maximum duration of 24 hours." "If the affected spell requires
  Concentration, you have Advantage on any saving throw you make to
  maintain that Concentration." (pick 279)
- Heightened Spell, 2 points: "When you cast a spell that forces a creature
  to make a saving throw, you can spend 2 Sorcery Points to give one target
  of the spell Disadvantage on saves against the spell." (pick 277)
- Quickened Spell, 2 points: "When you cast a spell that has a casting time
  of an action, you can spend 2 Sorcery Points to change the casting time
  to a Bonus Action for this casting. You can't modify a spell in this way
  if you've already cast a level 1+ spell on the current turn, nor can you
  cast a level 1+ spell on this turn after modifying a spell in this way."
  In a fight the spell takes the Bonus Action and leaves the action, and
  both halves of the second sentence are held (pick 281).
- Seeking Spell, 1 point: "If you make an attack roll for a spell and miss,
  you can spend 1 Sorcery Point to reroll the d20, and you must use the new
  roll." Offered at the miss (pick 282).
- Subtle Spell, 1 point: "When you cast a spell, you can spend 1 Sorcery
  Point to cast it without any Verbal, Somatic, or Material components".
  Words, and a sentence for the narrator (pick 280).
- Transmuted Spell, 1 point: "When you cast a spell that deals a type of
  damage from the following list, you can spend 1 Sorcery Point to change
  that damage type to one of the other listed types: Acid, Cold, Fire,
  Lightning, Poison, Thunder." The type is chosen at the casting, and the
  damage is dealt as that type, so a Resistance or an Immunity is judged by
  it.
- Twinned Spell, 1 point: for a spell "that can be cast with a higher-level
  spell slot to target an additional creature", "you can spend 1 Sorcery
  Point to increase the spell's effective level by 1." A test reads every
  spell of the book for those words and holds the list at 20 spells (pick
  275).

**On the page.** The Cast panel lists a Sorcerer's options under
"Metamagic" with the Sorcery Points left; one that does not fit the spell
chosen cannot be ticked and says why. Careful Spell opens ticks for who is
kept safe, Heightened Spell a list of whom it is cast at, Transmuted Spell
the damage types, and Twinned Spell lets one more creature be ticked. The
panel says what the ticks cost, or what is still to choose, before "Cast
it" can be pressed. On the fight's screen the options that ask nothing
more are presses beside the spells, and the three that ask something lead
to the whole panel. A casting's short line names its options and what they
cost.

**What the lines keep.** A casting keeps what each option did (`meta`), and
the Sorcery Points go on the same line as a use, from which what is spent
is counted as before. A mended roll says it was Seeking Spell. What a
heightened spell leaves on its target says the saving throws made again are
harder (`worse`). All optional fields on lines that exist.

Held against the book by `tests/unit/rulebook-metamagic.test.ts` (every
sentence quoted here, each option's rules, and each option played in a
story, in a fight and out of one) and
`tests/e2e/13-rulebook-metamagic.spec.ts` (Careful, Transmuted and Twinned
Spell ticked on the Cast panel and Seeking Spell offered at a miss; a
spell quickened on the fight's screen and the turn held to it).

Still the player's: what Distant Spell's range and Subtle Spell's silence
change in the story (pick 280); the minutes of an extended spell outside a
fight (pick 279); "except Material components that are consumed by the
spell or that have a cost specified in the spell", since the app holds no
components; and replacing an option on gaining a level, which is done on
the sheet.

## R75. A Druid's Wild Shape, played with the Beast's own numbers

More of the owner's rule in R60. Wild Shape gave its Temporary Hit Points
and told the narrator what the Druid had become; the Beast's numbers were
the player's to look up and use (pick 89). The app now plays them (picks
284 to 295). Full worlds only; no new table and no new kind of line.

**The forms they know** (`src/shared/rulebook-shape.ts`). "You know four
Beast forms for this feature, chosen from among Beast stat blocks that have
a maximum Challenge Rating of 1/4 and that lack a Fly Speed". The Beast
Shapes table gives four forms up to Challenge Rating 1/4 at Druid level 2,
six up to 1/2 at level 4, and eight up to 1 at level 8, and "starting at
level 8, you can adopt a form that has a Fly Speed." The book's 64 Beast
stat blocks of Challenge Rating 1 or lower are listed with what each level
allows, and the forms are a choice in the sheet's steps and at a new level
("Wild Shape", pick id `forms`). Under Features the card offers only the
forms they know, and a form the level does not allow is refused (picks 284
to 286).

**While the form lasts.** "Your game statistics are replaced by the Beast's
stat block, but you retain your creature type; Hit Points; Hit Point Dice;
Intelligence, Wisdom, and Charisma scores; class features; languages; and
feats." The sheet a story plays is the Druid's own with the Beast's laid
over it (`shapedSheet`, read by `sheetIn` in
`src/server/rulebook/shape.ts`): the Beast's Strength, Dexterity and
Constitution, its Armor Class, Speed, size, attacks and Multiattack, its
Resistances, Immunities and Vulnerabilities; the Druid's Hit Points, Hit
Point Dice, the other three scores, class features and spellcasting.
Attacks, checks, saving throws, Initiative, the Armor Class an attack is
rolled against, the Speed a turn has and the saving throw that keeps
Concentration all go by that sheet. "You also retain your skill and saving
throw proficiencies and use your Proficiency Bonus for them, in addition to
gaining the proficiencies of the creature. If a skill or saving throw
modifier in the Beast's stat block is higher than yours, use the one in the
stat block." Both halves are in the roll, and the line says when the stat
block's number counts (pick 287). "When you assume a Wild Shape form, you
gain a number of Temporary Hit Points equal to your Druid level", as
before.

**No spell in the form.** "You can't cast spells, but shape-shifting doesn't
break your Concentration or otherwise interfere with a spell you've already
cast." A new casting is refused, on the Cast panel and on the fight's
screen before it is pressed; what a spell cast before still does is rolled
all the same, and Concentration is kept. Wild Companion casts a spell, so
it is refused in a form too. Beast Spells, level 18: "While using Wild
Shape, you can cast spells in Beast form, except for any spell that has a
Material component with a cost specified or that consumes its Material
component." From level 18 only those are refused (pick 293). The Cast
panel now also says beforehand what it used to say only at the press: no
spell in a Rage, and none in armour worn without training.

**How long.** "You stay in that form for a number of hours equal to half
your Druid level or until you use Wild Shape again, have the Incapacitated
condition, or die. You can also leave the form early as a Bonus Action."
Taking another form replaces the first, 0 Hit Points and a condition that
leaves them Incapacitated end it, and "Leave the Beast's form" is under
Features, all as before. New: the hours are counted (pick 290), with half
an odd level rounded down as the book rounds ("round down if you end up
with a fraction, even if the fraction is one-half or greater").

**What the lines keep.** The use that takes a form keeps how long it lasts
and the story's time at that moment (`lasts` on the `use`). Nothing is
saved on a sheet: the Beast's numbers are read from the rule book each time
from the form's name on that line, and `shape` is only ever on the sheet as
it is played. Optional fields on lines that exist.

Held against the book by `tests/unit/rulebook-shape.test.ts` (every
sentence quoted here, the table, the list of Beasts against the book's
stat blocks both ways, the sheet laid over, and a form taken, played and
ended in a story) and `tests/e2e/13-rulebook-shape.spec.ts` (a Wolf's form
on the story's page and on the fight's screen, and the forms chosen in the
sheet's steps).

Still the player's: a Beast's traits and what its attacks do beyond their
damage (the Prone a Wolf's Bite can leave), which the narrator reads in the
stat block, but for its Pack Tactics, which the app plays since R217; "the GM decides whether it's practical
for the new form to wear a piece of equipment" (pick 289); and forms from
"other sources", which the book leaves to the Game Master.

## R76. A world's own subclasses, joined to R70 to R75

A subclass of a world's own (R63 to R69) was made before the app answered a
hit at the hit (R70), knew what is worn (R71), mended a roll the moment it
fails (R72), held what a spell was cast with (R73) and played a Beast's
numbers (R75). Its features now go by all of these (picks 296 to 305). Full
worlds only; no new table and no new kind of line, and every file made
before is read as it was.

- **A failed roll** (`mends` and `again`). Both are offered at the roll that
  failed, for the one who rolled or, where the use is for somebody else, by
  whoever has it. `rolls` says which rolls a die goes on when it is not only
  an ability check, and `skilled` that the check must have their Proficiency
  Bonus in it. The die, what is spent, and whose Reaction it took stand on
  the line made again (`by` and `reaction` beside `mended`).
- **A hit** (`answers`). An enemy's turn stops at a hit that a subclass can
  answer, with a button for each way (`ownAnswerUses`).
- **A Bardic Inspiration die that is held** (`inspired`). A Bard's own use
  can throw it onto the holder's Armor Class, off a blow to them, or onto the
  damage of their hit. The die is gone afterwards (`dieOf` on the use's line).
- **Armour** (`gives.armor`): training besides the class's.
  `gives.unarmored` is an Armor Class of its own by what is worn, and
  `unclad` holds a use or an attack to someone with no armour and no Shield.
- **A Druid's forms** (`gives.shapes`): the highest Challenge Rating by level,
  in the steps, at a new level and under Features; and `casts`, for the
  spells the subclass prepares to be cast in a form.
- **An ability chosen with a spell**: what a use `gives` with `holds` and an
  `ability` of "pick" takes the one the spell was cast with.

An older Cerberus refuses a file with a word it does not know, and says so.

Held by `tests/unit/rulebook-subclass-joins.test.ts`, on made-up subclasses,
and by the tests of R63 to R69.

## R77. A Wizard's spellbook

More of the owner's rule in R60. The app kept a Wizard's prepared spells
and nothing else (picks 56 and 90): what the book held was for the player's
notes, a Ritual in it was a tick with nothing behind it, and Memorize Spell
was a line to do by hand. The spellbook is now on the sheet and the app
plays it (picks 306 to 319). Full worlds only; no new table and no new kind
of line.

**What the class puts in it** (`src/shared/rulebook-spellbook.ts`). "The
book contains the level 1+ spells you know. It starts with six level 1
Wizard spells of your choice." "Whenever you gain a Wizard level after 1,
add two Wizard spells of your choice to your spellbook. Each of these spells
must be of a level for which you have spell slots, as shown in the Wizard
Features table." The steps ask for the spellbook before the prepared
spells, name the six the book recommends, and count: six at level 1, eight
at level 2, fourteen at level 5. A book the class could not have filled is
refused in words (pick 306). An Evoker's Evocation Savant is counted in:
"Choose two Wizard spells from the Evocation school, each of which must be
no higher than level 2, and add them to your spellbook for free", and
"whenever you gain access to a new level of spell slots in this class, you
can add one Wizard spell from the Evocation school to your spellbook for
free" (pick 307). A new level asks for the two spells it adds and keeps
whatever was added to the book by hand.

**Prepared from the book.** "To do so, choose four spells from your
spellbook. The chosen spells must be of a level for which you have spell
slots." The steps, a new level and the sheet's own spell list offer a Wizard
only the spells of their book to prepare, and a spell taken out of the book
is no longer prepared (picks 311 and 312). The sheet has a Spellbook part
under Spellcasting: each spell of the book with whether it is prepared,
"Prepare", "Take out", and a list to add a spell copied in the story (pick
308). It is kept as `casting.spellbook` on the sheet, a list of names.

**Ritual Adept.** "You can cast any spell as a Ritual if that spell has the
Ritual tag and the spell is in your spellbook. You needn't have the spell
prepared, but you must read from the book to cast a spell in this way."
Cast lists such a spell, marked as from the spellbook, and casts it as a
Ritual and no other way: without the tick it is refused, and it costs no
spell slot (pick 313).

**Memorize Spell**, level 5. "Whenever you finish a Short Rest, you can
study your spellbook and replace one of the level 1+ Wizard spells you have
prepared for your Spellcasting feature with another level 1+ spell from the
book." Under Features, with nothing to study until a Short Rest has ended:
the card asks which prepared spell goes and which spell of the book takes
its place, and the sheet is changed with the line (picks 314 to 316). The
line keeps the two names (`swaps` on the `use`), an optional field on a
line that exists.

**Spell Mastery and Signature Spells.** "Choose a level 1 and a level 2
spell in your spellbook that have a casting time of an action." "Choose two
level 3 spells in your spellbook as your signature spells." A choice that
is not in the book is refused until it is (pick 317).

Held against the book by `tests/unit/rulebook-spellbook.test.ts` (every
sentence quoted here, the count at every level against the class's table
with and without an Evoker, books the class could and could not have
filled, the steps, a new level, and a Ritual read from the book and
Memorize Spell in a story) and `tests/e2e/13-rulebook-spellbook.spec.ts`
(the book chosen in the steps and kept on the sheet, a Ritual cast from it
on the story's page, Memorize Spell after a Short Rest, and the sheet and
the card on a phone).

Still the player's: the check a Spell Scroll asks for when a spell is copied
from it (pick 308). Changing prepared spells and a cantrip only after a
Long Rest (pick 318) is held since R83.

## R78. What a species gives, at the hit, at the roll and in a Beast's form

Three places where R59 still left a rule to the player, closed by the
owner's rule in R60 (picks 320 to 325). Full worlds only; no new table and
no new kind of line.

**At the hit.** "When you take damage, you can take a Reaction to roll 1d12.
Add your Constitution modifier to the number rolled and reduce the damage by
that total." "When you take damage from a creature within 60 feet of you,
you can take a Reaction to deal 1d8 Thunder damage to that creature." Stone's
Endurance and Storm's Thunder are now among the answers of R70: an enemy's
turn stops at its hit and the fight's screen offers them. Stone's Endurance
has the same attack made again with that much less of it, before Resistance.
Storm's Thunder leaves the hit as it landed and strikes back.

**At the roll.** "you can expend it to reroll any die immediately after
rolling it, and you must use the new roll." When the narrator asked for a
roll, "Roll" had it write on at once, and the moment was gone. It now waits
while the roll failed and a die of it can be thrown again, as it does for
what mends a roll (R72), and writes on once the die is thrown or "Let it
stand" is pressed.

**In a Beast's form.** "Your game statistics are replaced by the Beast's stat
block, but you retain your creature type; Hit Points; Hit Point Dice;
Intelligence, Wisdom, and Charisma scores; class features; languages; and
feats." A species' traits are not on that list. So for as long as the form
lasts every use a species gives says why it cannot be pressed, no giant's
gift goes with a hit, Relentless Endurance does not answer, an Elf can be
put to sleep, and from level 18 the spells of a lineage or a legacy are not
cast. Large Form and Draconic Flight end as the form is taken.

Held by `tests/unit/rulebook-answers.test.ts`,
`tests/unit/rulebook-born.test.ts`, `tests/unit/rulebook-shape.test.ts` and
`tests/e2e/37-species-gifts.spec.ts` (desk and phone).

## R79. A companion that a world's own subclass gives

A subclass can hold somebody who fights beside its holder. In a file it is
`companions` on a feature: what it looks like, its size and scores, its Hit
Points, Armor Class, Speed and attacks, each a number that can go by its
holder's level and scores, whether it is `trained` (their Proficiency Bonus on
every check and saving throw) and whether it gives no opening when it leaves
(`flyby`). Three kinds of use go with it (picks 335 to 344):

- `brings` calls one of them into the scene, and any other of theirs leaves.
- `wakes` stands the fallen one up with all of its Hit Points.
- `commands` tells it what to do: strike (how often goes by level), Dash,
  Disengage, Dodge or Help; `bonus` when it does that with a Bonus Action of
  its own.

`src/shared/rulebook-companion.ts` works its sheet out from its holder's, and
`src/server/rulebook/light.ts` lays that over what was kept whenever the sheet
is read. `Sheet.companion` says whose it is. When its holder is dead it is no
longer in the scene (`sceneIds`).

In a fight it stands right after its holder with `of` on it, and has no turn:
theirs is its turn too. What lasts until somebody's turn, what the turn
holds and what is once a turn all go by that (`turnTakers`). A use that
commands it says so on its line (`order`, and `to` in what the line spends),
and Undo takes it back. Its Reaction is its own, for Opportunity Attacks.
Where the player tells the narrator what they do, the answer can name it as
the one who moves (`mover`), on feet of its own. The app plays its blows when
it plays its holder's turn.

A hit's `holds` keeps something to whoever a spell of the holder's is on.

Not played: which spells reach a companion. The Advantage that Dodge gives
on Dexterity saving throws was played for nobody until R138.

Full worlds only; no new table and no new kind of line. An older Cerberus
refuses a file with a companion in it, and says so.

Held by `tests/unit/rulebook-companion.test.ts` and
`tests/e2e/39-companion.spec.ts`, on a made-up subclass.

## R80. What a world's own subclass has someone choose, held to the book

The owner: "we start with the rules as rigid as possible then make them lose
not the other way around". R83 and R85 hold a class's spells and choices. What
a subclass of the world's own has someone choose was still free to change on a
saved sheet, and one kind of subclass was not counted where it should be.

- **Free spells in the spellbook.** A feature of level 3 of a Wizard's
  subclass may say `gives.scribes: "<School>"`. The steps, a new level and the
  spellbook's own check (R77) then count two spells of that school, of level 2
  or lower, and one more with each new level of spell slots, as they do for
  the book's Evoker.
- **Spells the subclass teaches** (`casting`) change one spell and one cantrip
  with each new level, and not between levels.
- **Its other choices** change as their file says, with `swaps` on the choice:
  `"level"` (one with each new level), `"grows"` (one each time a level adds
  to how many they choose), `"long"` (anew after a Long Rest) or `"short"`
  (after a rest of either kind). With nothing said it is chosen once, and so
  are the skills and tools a subclass gives.
- **The subclass itself** is chosen once.

The server refuses the rest in words, and the sheet and the questions of a new
level show what stays. A world played Light holds nobody. Filling a place that
is still open is free. When a choice that goes by a rest last changed is kept
in `pickedAt` beside the class's own.

Code: `src/shared/rulebook-path-swap.ts`, `src/server/rulebook/pickswap.ts`,
`savantOf` in `src/shared/rulebook-spellbook.ts`. Held by
`tests/unit/rulebook-path-swap.test.ts`, on made-up subclasses. Picks 345 to
349.

## R81. What a weapon asks of whoever holds it

More of the owner's rule in R60. Three of the book's weapon properties were
the player's to remember: a Heavy weapon's Disadvantage was a note on the
sheet that said to tick it, a Greatsword was swung with a Shield on the
other arm, and a bow never ran out of arrows. The app now holds an attack
to all three (picks 351 to 365). Full worlds only; no new table and no new
kind of line.

**Heavy** (`src/shared/rulebook-wield.ts`). "You have Disadvantage on attack
rolls with a Heavy weapon if it's a Melee weapon and your Strength score
isn't at least 13 or if it's a Ranged weapon and your Dexterity score isn't
at least 13." The app reads the score when the attack is made and rolls
the lower of two d20, and the dice say why: "Heavy: a Greatsword asks for a
Strength of 13, and theirs is 12. Disadvantage." The Attack panel says the
same before the roll. A stat block's own attack is left as printed (pick
356).

**Two hands, and a Shield.** "A Two-Handed weapon requires two hands when
you attack with it." A Shield takes one of them (pick 351), so with a
Shield on the sheet (R71) an attack with a Two-Handed weapon, or with a
Versatile one held in two hands, is refused in words that say where the
Shield comes off. A shot with a one-handed Ammunition weapon is refused the
same way, since "you need a free hand to load a one-handed weapon" (pick
352). The Attack panel shows the refusal in place of the roll and its
button does nothing, and the fight's screen shows the server's words.

**Ammunition.** "You can use a weapon that has the Ammunition property to
make a ranged attack only if you have ammunition to fire from it." "Each
attack expends one piece of ammunition." What a weapon fires is the book's
table's: arrows for a bow, bolts for a crossbow, bullets for a Sling and a
firearm, needles for a Blowgun. For anyone whose belongings are written
down (pick 357), each shot takes one piece from them, the dice say "One
arrow is spent: 19 arrows left.", and with none left the shot is refused
before anything is rolled. The piece is kept on the attack's own line as
`attack.shot`, an optional field on a line that exists, and
`src/server/rulebook/goods.ts` counts it when it adds up what someone
carries: Undo gives the piece back (pick 359).

**Gathering it after a fight.** "After a fight, you can spend 1 minute to
recover half the ammunition (round down) you used in the fight; the rest is
lost." When a fight has ended, Belongings offers each person who shot in it
"Gather" with what comes back, half of each kind rounded down, once (picks
361 and 362). The line it leaves is a belongings line with `gathered` set,
again an optional field, and Undo takes it back.

**A turn the app plays** takes the first attack on the sheet that can be
made, so an archer out of arrows draws the sword they also carry, and an
Opportunity Attack or a blow made on another's word is chosen the same way
(pick 363). `src/server/rulebook/wield.ts` is what the attack and the fight
ask.

Held against the book by `tests/unit/rulebook-wield.test.ts` (every
sentence quoted here; the app's list of Heavy, Two-Handed and Ammunition
weapons against the book's Weapons table, both ways; the reasons in words;
and in a story the Disadvantage on the line, the refusals with a Shield on,
a shot taking a piece and Undo giving it back, nothing counted for someone
with no belongings written down, the gathering once after a fight, and a
turn the app plays passing over the bow) and
`tests/e2e/13-rulebook-wield.spec.ts` (the Attack panel's words before the
roll, the refusal with a Shield on and with no arrows left, the gathering
under Belongings, and both on a phone).

Still the player's: the Loading property and Grapple and Shove until R82
(pick 365), a weapon thrown and picked up again (pick 360), and who is
mounted (pick 354).


## R82. Taking hold, shoving, and a weapon that has to be loaded

The book gives an Unarmed Strike three effects, and the app had only the
first. It now has all of them, and holds a weapon to its Loading property.
Full worlds, in a fight; no new table and no new kind of line.

- **Grapple and Shove.** Under "With what" on the fight's screen stand "Grapple",
  "Shove down" and "Shove back", each in place of one attack. "The target must
  succeed on a Strength or Dexterity saving throw (it chooses which)" against
  8 plus the Strength modifier and Proficiency Bonus; a Monk with Martial Arts
  uses Dexterity where it is higher. Refused where "the target is no more than
  one size larger than you" does not hold, and a grab where there is no free
  hand. The narrator can be told either in words as well.
- **Being held.** Speed 0, and Disadvantage at anyone but whoever holds, both
  by the app. Telling the narrator to walk away does not move someone who is
  held. A weapon that needs two hands, any shot (a hand is needed to load it),
  or any weapon beside a Shield, waits while a hand is full. Moving while holding somebody costs double, unless
  they are Tiny or two or more sizes smaller.
- **Its end.** "Get free of NAME" is an action: Strength (Athletics) or
  Dexterity (Acrobatics), whichever is likelier, against the escape number.
  "Let go of NAME" costs nothing and can be pressed on anyone's turn. It ends
  by itself when the holder can no longer act, when the two are parted by a
  push or a spell that moves one of them, and with the fight.
- **On the ground.** Someone given Prone gets up as their turn begins, for half
  their Speed, and not while their Speed is 0.
- **Stat blocks.** A hit whose text says the target "has the Grappled
  condition (escape DC 13)" or "has the Prone condition" now does it, with the
  size it names, the Restrained that goes with some, and how many it can hold.
- **Enemies.** One who is held strikes at whoever holds them, and never with a
  weapon there is no hand for.
- **Loading.** "You can fire only one piece of ammunition from a Loading weapon
  when you use an action, a Bonus Action, or a Reaction to fire it, regardless
  of the number of attacks you can normally make." The rest of the Attack
  action can go to another weapon, and Action Surge is a new action. A stat
  block's own Multiattack is as written there.

The code is `src/shared/rulebook-grapple.ts` and
`src/server/rulebook/grapple.ts`; a grip is a condition on a line's `gives`
with the number to escape it (`escape`). Held by
`tests/unit/rulebook-grapple.test.ts` and the last test of
`tests/e2e/35-fight-screen.spec.ts`. Picks 366 to 373.

Not played: grabbing or shoving outside a fight, or as an Opportunity Attack;
the Grappler feat, which no sheet can hold yet; and an effect of a stat block
that asks for more than a hit (a charge of 20 feet first, a choice between
harm and hold), which stays in the attack's words.

## R83. Prepared spells and cantrips change when the book lets them

More of the owner's rule in R60, and the end of pick 318. A sheet's spells
could be changed at any time: a Cleric short of the right spell in the
middle of a dungeon took it from the list and went on. Each class's own
sentence says when the spells they chose may change, and the app now holds
a saved sheet to it (picks 381 to 395). Full worlds only; no new table and
no new kind of line.

**The prepared spells** (`src/shared/rulebook-spell-swap.ts`). A Cleric, a
Druid and a Wizard: "Whenever you finish a Long Rest, you can change your
list of prepared spells". A Paladin and a Ranger: "Whenever you finish a
Long Rest, you can replace one spell on your list". A Bard, a Sorcerer and
a Warlock: "Whenever you gain a Bard level, you can replace one spell on
your list", and the same with their own names. So the first three change
any number after a Long Rest, the next two change one, and the last three
change one in the save that raises their level.

**The cantrips.** "Whenever you gain a Bard level, you can replace one of
your cantrips", and so for a Cleric, a Druid, a Sorcerer and a Warlock. A
Wizard's go by the rest: "Whenever you finish a Long Rest, you can replace
one of your cantrips from this feature". A Paladin's and a Ranger's are
their Fighting Style's: "Whenever you gain a Paladin level, you can replace
one of these cantrips" (pick 387).

**On the server** (`src/server/rulebook/spellswap.ts`, asked when a sheet
is saved in `src/server/rulebook/light.ts`). The spells of the class's
choosing on the saved sheet (pick 383) are compared with what the new sheet
holds. One that has left the sheet is a spell taken off (pick 381), and
more of them than the book allows refuses the save, in words that say what
stays and until when: "A Cleric changes the spells they have prepared when
they finish a Long Rest, and they have finished none since the list was
last changed. Bless stays prepared until then." A place that is open is
filled freely (pick 382). When each list was last settled is kept with
the sheet as `spellsAt` and `cantripsAt` (pick 384), two optional fields,
and a Long Rest counts when it ended later, as R59 reads it for weapon
masteries. The prepared spells are counted too when the list grows past
what the level gives (pick 388), with the way out in the refusal: a spell
something else gives them "is put on the sheet as cast at will or so many
times a day".

**On the sheet.** The server sends, for each person, which spells are
saved and how many may be taken off now and with one level more
(`holds` in the world's rule book view). Under the sheet's spells one line
says which it is: "The spells they have prepared stay as saved until they
finish a Long Rest. Their cantrips stay as saved until they gain a level,
which lets one be replaced." "Take off" is held for a saved spell until
then, on the sheet, in the list of spells and in a Wizard's spellbook,
where a prepared spell cannot be taken out of the book either. A spell
put on and not saved yet comes off again at any time.

**At a new level** the questions say "With the new level, one prepared
spell can be replaced." or, for a class that goes by the rest, that the
prepared spells stay as saved. A saved spell that cannot be replaced stays
ticked (pick 393), and once the level is in the boxes the sheet's own list
goes by it too.

**Memorize Spell** stays as R77 has it: the book's own swap after a Short
Rest is not held to the Long Rest (pick 390). The choices of the steps
follow the sheet (pick 392), so the next level asks about the spells the
sheet really has.

Held against the book by `tests/unit/rulebook-spell-swap.test.ts` (every
sentence quoted here for every class, the app's two tables against the
classes' own Prepared Spells and Cantrips columns, the reasons in words,
the count and its room, and on a saved sheet a Cleric through two Long
Rests, a rest undone, a Paladin's one, a Bard's one with a level, a
Wizard's cantrip, a Life Domain Cleric's Bless at level 3, Memorize Spell,
and someone made anew) and `tests/e2e/13-rulebook-spell-rest.spec.ts` (the
sheet's line and its held buttons, the list of spells, the server's
refusal, the change after a Long Rest, the questions of a new level, a
Wizard's spellbook, and the sheet on a phone).

Still the player's: the spells of a world's own subclass (pick 394). A
class's other choices that change with a level or a rest (pick 395) are held
since R85.

## R84. What a species lets someone choose is chosen once

The rest of pick 394, and the end of pick 155. A saved Goliath could trade
Stone's Endurance for Fire's Burn before a fight and trade it back after. The
book has each such choice made with the species: "Some traits involve making
a choice from a handful of options", a size "chosen when you select this
species", an ability "when you select the lineage". So in a Full world a
saved one stays (picks 396 to 400). Two of them the book itself lets change:

**A High Elf's cantrip.** "Whenever you finish a Long Rest, you can replace
that cantrip with a different cantrip from the Wizard spell list." When it
was last settled is kept on the sheet as `bornAt`, an optional field that the
server writes, and a Long Rest counts when it ended later.

**The spells of Magic Initiate.** "Whenever you gain a new level, you can
replace one of the spells you chose for this feat with a different spell of
the same level from the chosen spell list."

The rules are in `src/shared/rulebook-born-swap.ts`. The server refuses a
save by them in `src/server/rulebook/light.ts`, with the reason in words, and
the sheet holds the ticks that cannot be changed and says why beside each
question. No new table and no new kind of line.

Held against the book by `tests/unit/rulebook-born-swap.test.ts` (every
sentence quoted here, each kind of choice, a Long Rest used once, a rise of a
level, someone made anew) and on the screen by
`tests/e2e/37-species-gifts.spec.ts`.

## R85. A class's other choices change when the book lets them

The same rule as R83, for everything else a class has someone choose. The
questions of a new level said of each earlier answer that it "can be
changed", and a sheet sent to the server could change any of them at any
time: a Cleric could be a Protector in a fight and a Thaumaturge after it.
The book says of each choice when it changes, or says nothing, and the app
now holds a saved sheet to that (picks 411 to 425). Full worlds only; no
new table and no new kind of line.

**With a new level, one.** A Fighter's Fighting Style: "Whenever you gain
a Fighter level, you can replace the feat you chose with a different
Fighting Style feat." Metamagic: "Whenever you gain a Sorcerer level, you
can replace one of your Metamagic options with one you don’t know."
Eldritch Invocations: "Whenever you gain a Warlock level, you can replace
one of your invocations with another one for which you qualify. You can’t
replace an invocation if it’s a prerequisite for another invocation that
you have." Mystic Arcanum: "Whenever you gain a Warlock level, you can
replace one of your arcanum spells with another Warlock spell of the same
level." Magical Discoveries: "whenever you gain a Bard level, you can
replace one of the spells with another spell that meets these
requirements." The cantrips of Blessed Warrior and Druidic Warrior:
"Whenever you gain a Paladin level, you can replace one of these cantrips
with another Cleric cantrip."

**After a rest.** The forms of Wild Shape: "Whenever you finish a Long
Rest, you can replace one of your known forms with another eligible form."
Spell Mastery: "Whenever you finish a Long Rest, you can study your
spellbook and replace one of those spells with an eligible spell of the
same level from the book." A Land Druid's land: "Whenever you finish a
Long Rest, choose one type of land: arid, polar, temperate, or tropical."
Hunter's Prey and Defensive Tactics: "Whenever you finish a Short or Long
Rest, you can replace the chosen option with the other one."

**Never.** The features of the other choices have no such sentence, so
what was chosen stays (pick 413): a Divine Order, a Primal Order, a
Paladin's and a Ranger's Fighting Style, a Lore Bard's Bonus
Proficiencies, Blessed Strikes, Elemental Fury, Elemental Affinity and
Signature Spells.

**The rule** (`src/shared/rulebook-pick-swap.ts`). `pickWhen` names for
every question which of the five it is: never, one with a level, one after
a Long Rest, chosen again after a Long Rest, chosen again after a Short or
a Long Rest. The weapons whose mastery they use keep their own rule (R59).
The arcanum spells count as one choice, and so do the two spells of Spell
Mastery (pick 415).

**On the server** (`src/server/rulebook/pickswap.ts`, asked when a sheet
is saved in `src/server/rulebook/light.ts`). The answers saved are
compared with the answers sent, for the questions the sheet is still asked
(pick 412). An answer that is gone was taken off (pick 411), and more of
them than the book allows refuses the save, in words that say what stays
and until when: "Metamagic: one choice is replaced when they gain a level,
and not between levels. Distant Spell (1 point) stays until then."; "Divine
Order is chosen once, and the rule book has no way to change it. Protector
stays."; "Wild Shape: one choice is replaced when they finish a Long Rest,
and they have finished none since the last one was replaced. Wolf (CR 1/4)
stays until then." A choice that goes by a rest keeps when it last changed
in `pickedAt` (pick 416), an optional field beside `spellsAt`, and
`lastRests` in `src/server/rulebook/longrest.ts` reads each person's last
Long Rest and last rest of either kind from the rest lines, as R59 does.

**In the questions of a new level.** The server sends, for each person,
what is saved and how many answers of each choice may go now and with one
level more (`picksHeld` in the world's rule book view). Under each earlier
question one line says which it is: "With the new level, one that is
saved can be replaced.", "One that is saved can be replaced after a Long
Rest.", "Chosen once: it stays as saved." A saved answer that cannot go
stays ticked and cannot be unticked (pick 422). The fold that holds them
is now called "Choices of the class made earlier, and what the rule book
lets change now", and the questions no longer say "change it here".

Held against the book by `tests/unit/rulebook-pick-swap.test.ts` (every
sentence quoted here, that the features chosen once hold no sentence that
changes them, a rule for every question but the weapons, the count for
each rule, the reasons in words, the arcanum spells as one, an invocation
another asks for, the times kept, what the questions are told, and on a
saved sheet a Sorcerer's Metamagic between levels and with one, a
Warlock's invocations, a Fighter's and a Paladin's Fighting Style, a
Divine Order through a Long Rest and a level, a Druid's forms through a
Short Rest, a level and two Long Rests, Hunter's Prey after a Short Rest,
a land after a Long Rest, someone made anew, another class and a world
played Light) and `tests/e2e/13-rulebook-pick-rest.spec.ts` (the line
under each question, the tick that stays, one replaced and saved, the
server's refusals, a Druid's form after a Long Rest, and the questions on
a phone).

Still the player's: what a species, a feat or a world's own subclass has
them choose (pick 424). Changing a choice that goes by a rest between
levels had no button on the sheet yet (pick 423); R86 adds it.

## R86. The class's choices on a saved sheet, between levels

R85 held a class's choices to the book, and left one thing short: the
only page that changed them was the questions of a new level. A Druid who
finished a Long Rest could replace a known form by the book, and had no
way to do it until the next level; a Hunter could not change their prey
after a Short Rest at all. The sheet now has the questions between levels
too (picks 426 to 432). Full worlds hold them to R85; no new table, no new
kind of line, and nothing new on the server.

**On the sheet** (`src/web/rulebook/ChoicesOnSheet.tsx`). Under what the
class gives, a fold "Choices of the class" names the features that ask
something ("Primal Order, Wild Shape, Circle of the Land Spells") and
opens the same questions the steps ask at that level. Its first line
says: "A place that is still open is filled at any time. What is saved
changes when the rule book lets it, as each says below." Each question
then says its own state, from what the server sends in `picksHeld`: "They
have finished a Long Rest: one that is saved can be replaced.", "It stays
as saved until they finish a Short or a Long Rest.", "One that is saved
can be replaced when they gain a level.", "Chosen once: it stays as
saved." A saved answer that cannot go stays ticked, and one ticked and
not saved yet comes off again.

**What a change does** (`withPicks` in `src/shared/rulebook-levels.ts`).
The sheet the steps make with the old answers and the one they make with
the new are compared, and the difference is laid over the sheet as it
stands, exactly as going up a level does (R36): a Land Druid who chooses
the polar land for the arid one loses Blur, Burning Hands and Fire Bolt
and gains Fog Cloud, Hold Person and Ray of Frost, and keeps the spells
they chose and anything changed by hand (pick 427). The change is in the
boxes until Save, where the server checks it against R85 and moves on the
time of a choice that goes by a rest.

**An invocation another asks for** stays ticked while the other is, in
this fold and in the questions of a new level (pick 429).

**The notes that said otherwise.** Five classes' Spellcasting note said
their spells "can be changed on the sheet after a Long Rest"; each now
says its own class's rule from R83 (pick 431). The note of Circle of the
Land Spells points to the fold, and Nature's Ward says its Resistance
follows the land.

Held by `tests/unit/rulebook-pick-swap.test.ts` (a land's spells going
and coming with it beside a spell added by hand and a changed number, an
answer that puts nothing on the sheet, a sheet made without the steps,
an invocation another asks for, and a Land Druid's land with its cantrip
saved after a Long Rest beside the spell rule of R83) and
`tests/e2e/13-rulebook-pick-rest.spec.ts` (an open place filled between
levels and held once saved, a Druid's form replaced after a Long Rest
with no new level and that rest used, a Hunter's prey after a Short Rest,
and the fold on a phone).

Still the player's: a word in the story when a rest ends that a choice
can change (pick 432).

## R87. A Warlock's pacts, and Eldritch Mind

Three invocations a Warlock can take at level 1 ended in a line for the
player: Pact of the Blade ("Write its attack on the sheet with their
Charisma modifier"), Pact of the Tome ("Add those spells to the sheet by
hand") and Eldritch Mind ("Tick Advantage when that throw is theirs to
roll"). The owner: "we start with the rules as rigid as possible then make
them lose not the other way around". The app does all three now (picks 433
to 439). Full worlds only; no new table and no new kind of line.

**Eldritch Mind** (`holdCheck` in `src/server/rulebook/hold.ts`). "You
have Advantage on Constitution saving throws that you make to maintain
Concentration." When a Warlock who has it is hurt while they concentrate,
the saving throw the app rolls is rolled twice and the higher die is kept,
and the line says "Eldritch Mind: Advantage on a Constitution saving throw
to keep Concentration." Disadvantage from something else cancels it, as
with every roll.

**Pact of the Blade** (`pactAttack` in `src/shared/rulebook-attack.ts`,
`isPactWeapon` in `src/shared/rulebook-mastery.ts`). "As a Bonus Action,
you can conjure a pact weapon in your hand—a Simple or Martial Melee
weapon of your choice with which you bond". With the invocation ticked the
steps ask two things more: the pact weapon, from every Melee weapon of the
Weapons table, and the damage it deals. "Until the bond ends, you have
proficiency with the weapon", so its attack has their Proficiency Bonus
though a Warlock's own training ends at Simple weapons. "Whenever you
attack with the bonded weapon, you can use your Charisma modifier for the
attack and damage rolls instead of using Strength or Dexterity; and you
can cause the weapon to deal Necrotic, Psychic, or Radiant damage or its
normal damage type": the attack is written with Charisma where that is the
higher, in the type chosen, and says so ("Pact weapon, made with their
Charisma, dealing Radiant damage."). A weapon of the starting equipment
that is chosen as the pact weapon is written once, as the pact's. In play
only that weapon counts as made with Charisma (for what a mastery, an
off-hand blow or True Strike reads of the modifier) and only it has
Thirsting Blade's second attack and Devouring Blade's third. Both answers
change at any time (picks 433 and 434).

**Pact of the Tome** (`classPicks` and `alwaysPrepared` in
`src/shared/rulebook-picks.ts`). "When the book appears, choose three
cantrips, and choose two level 1 spells that have the Ritual tag. The
spells can be from any class’s spell list". With the invocation ticked the
steps ask for both: every cantrip of the book is offered, and every level 1
spell with the Ritual tag. "While the book is on your person, you have the
chosen spells prepared, and they function as Warlock spells for you": they
are put among their spells as always prepared, cast with their Charisma,
and count against neither the cantrips nor the prepared spells of the
Warlock's table. The book is conjured "at the end of a Short or Long
Rest", so R85 holds the two questions together to that: saved, they stay
until a rest of either kind is finished, and then every one can be chosen
again ("Pact of the Tome is chosen again when they finish a Short or a
Long Rest, and they have finished none since it was last chosen. Fire
Bolt, Identify and Detect Magic stay until then."). The sheet's "Choices
of the class" (R86) is where it is done between levels.

Held against the book by `tests/unit/rulebook-pacts.test.ts` (each
sentence quoted here; the questions and their options; the attack the
steps write, with Charisma, with Strength where that is higher, and for a
weapon they already carry; the book's spells always prepared; both changed
on a saved sheet; which weapon counts in play; and in a story Eldritch
Mind's two dice, the book held until a Short Rest, an open book filled at
any time, and the pact weapon changed freely) and
`tests/e2e/13-rulebook-pacts.spec.ts` (a Warlock made in the steps with
both pacts, the book's spells and the weapon's attack on the saved sheet,
and the fold between levels).

Still the player's: Eldritch Smite (R89 since), Lifedrinker, the special
forms of Pact of the Chain's familiar and Gift of the Protectors (pick
439); and conjuring the weapon as a Bonus Action in a fight (pick 433).

## R88. The feats of a background and of an invocation

R78 played the Origin feat a Human chooses. Two others were still a line that
said to do it by hand: an Acolyte's and a Sage's Magic Initiate, and what a
Warlock gains from Lessons of the First Ones, "one Origin feat of your choice".
Both are now asked and played the same way (picks 401 to 405).

**What is asked** (`src/shared/rulebook-feats.ts`). A background's Magic
Initiate has its list settled, the Cleric's for an Acolyte and the Wizard's for
a Sage, so its two cantrips, its level 1 spell and its ability are asked.
Lessons of the First Ones asks for the feat first, and then what that feat asks.
The questions are a step when a character is made, and a fold under "Class and
level" on a saved sheet, open while something waits.

**What it does.** The spells are on the played sheet with their own ability and,
for the level 1 spell, one casting before each Long Rest without a spell slot.
Skilled adds its skills and tools, Alert the Proficiency Bonus to Initiative,
and Savage Attacker the second roll of a weapon's dice. A Druid in a Beast's
form keeps them, as a form keeps feats.

**When it changes.** By R84: once, and one spell of Magic Initiate with each new
level.

**Where it is kept.** `character.feats` on the sheet, an optional field with one
set of answers for `background` and one for `lessons`. No new table and no new
kind of line.

Held against the book by `tests/unit/rulebook-feats.test.ts` and on the screen
by `tests/e2e/40-feats-asked.spec.ts`.

## R89. Eldritch Smite, Repelling Blast, and what a fight's turn already plays

Of the class features a character of levels 1 to 5 can have, five were
still marked "Yours to call" on the sheet. Four of them the app had played
for some time, in a fight's turn. The fifth, a Warlock's invocations, left
two things of those levels to the player that change a roll: Eldritch
Smite and Repelling Blast. The owner: "literally anything like that in the
rule set needs to be fixed". Picks 456 to 465. Full worlds only; no new
table and no new kind of line.

**Eldritch Smite** (`strikeTicks` and `strikeOf` in
`src/shared/rulebook-strikes.ts`, `attackWith` in
`src/server/rulebook/attack.ts`, `spellEvents` in
`src/server/rulebook/hold.ts`). "Once per turn when you hit a creature
with your pact weapon, you can expend a Pact Magic spell slot to deal an
extra 1d8 Force damage to the target, plus another 1d8 per level of the
spell slot, and you can give the target the Prone condition if it is Huge
or smaller." A Warlock of level 5 who has the invocation and Pact of the
Blade is offered two ticks beside an attack with their pact weapon (R87
says which weapon that is) while a Pact Magic slot is left: "Eldritch
Smite", which says how many dice the slot they have rolls, and "Eldritch
Smite: knock them down". On a hit the app rolls the dice as Force damage
with the weapon's own, doubled on a Critical Hit like any dice of a hit,
and the slot is spent: it is read back from the hit's line, and comes back
with a Short or a Long Rest like the others. A miss spends nothing. In a
fight a second smite in the same turn is left out with the reason
("Eldritch Smite was left out: it is once a turn, and this turn has
had it."). With the second tick a target that is Huge or smaller is laid
down ("Walter Brask is knocked to the ground."), and in a fight the app
keeps them Prone until they get up on their own turn. The ticks are data,
so the Attack panel and the fight's screen show them with no change of
their own; what tells them a slot is left is `casterScene` in
`src/shared/rulebook-spell-weapons.ts`.

**Repelling Blast** (`castSpell` and `repelled` in
`src/server/rulebook/cast.ts`). "Choose one of your known Warlock cantrips
that requires an attack roll. When you hit a Large or smaller creature
with that cantrip, you can push the creature up to 10 feet straight away
from you." When that cantrip hits somebody who is Large or smaller and
still standing, the line says so ("Repelling Blast: Walter Brask is driven
10 feet back.") and keeps who was moved, so in a fight they stand beside
nobody after it: an ally's Sneak Attack no longer has them within reach,
and nobody who was beside them gets an opening as they go, since they did
not move by themselves.

**Nothing to see to** (`riderOpen` in `src/shared/rulebook-mastery.ts`).
What an attack's own words leave to the player is shown after a hit as
"The book adds, for you to see to". The words that say an attack is the
pact weapon's were shown there too, though the app had already used
Charisma and the damage type they name. A hit's line leaves them out now,
as it leaves out a mastery the app plays (pick 465).

**The marks** (`WAY_WORDS` in `src/shared/rulebook-classes.ts`). A sheet
says of each feature how the app plays it. Extra Attack, Two and Three
Extra Attacks, Action Surge, Martial Arts and a Thief's Fast Hands said
"Yours to call". R53 counts the attacks of an Attack action and refuses one
more, gives the turn the action of an Action Surge ("On your turn, you can
take one additional action, except the Magic action", and no second action
goes on magic), and offers a Monk's Unarmed Strike for the Bonus Action;
R56 has Fast Hands take the Bonus Action. They are marked "In a fight's
turn" now. One feature of levels 1 to 5 is still marked as the player's,
the Eldritch Invocations, and its note names what is left (pick 463).

Held against the book by `tests/unit/rulebook-smite.test.ts` (each
sentence quoted here; the marks of every class up to level 5; when the
ticks are offered and what they come to; and in a story the smite's dice
and the slot spent on a hit, nothing spent on a miss or with another
weapon, once a turn in a fight, no tick with no slot left until a Short
Rest, the fall for a target that is Huge or smaller and for nobody bigger,
and Repelling Blast's push once for a casting, for nobody bigger than
Large, on no miss and for no other cantrip) and
`tests/e2e/13-rulebook-smite.spec.ts`.

Still the player's: a familiar (R91 since; the feat of Lessons of the First
Ones is played since R88), and leaving someone where they stand when a
Repelling Blast hits them (picks 460, 463 and 464).

## R90. Rolling has a screen of its own, filled in from the story

A check was made in a form that opened under the line, with nine boxes to
fill in and a second form for a loose die beneath it. The owner, playing on
a phone, asked for it to pop up from one button and to be filled in by the
app like everything else (picks 440 to 448). No new table and no new kind of
line.

**The page that would not stay down.** The form for a loose die brought
itself into view each time the page was drawn again, and scrolling to the
bottom draws it again: the page sprang back up. That form is no longer on
the page, and nothing on the new screen moves it by itself.

**The screen** (`src/web/rulebook/Roll.tsx`). "Roll" under the line opens
it. Who rolls, the eighteen skills and the six saving throws are each one
press, with what that person adds beside each. At the foot, in sight however
far the list is scrolled, stands the roll as it will be made, with its
reasons, and the button that makes it. "Change it by hand" holds the boxes
the old form had: the kind of roll, ability, skill, tool, difficulty, lean
and what it is for. Close, Escape and a phone's Back button leave it.

**Filled in by the app** (`src/server/rulebook/whichroll.ts`). As the screen
opens, an AI is given the latest of the story as the player has read it, who
is in the scene and the line the player has begun, and answers with the one
roll it calls for: who, which skill or save, how hard, a tool, and whether
something in the story helps or hinders. The answer is the same line the
narrator writes when it asks for a roll, read by the same code, so an
ability, skill or difficulty the book does not have is never guessed at. It
may also say that nothing uncertain is being tried. When no answer can be
had, the screen says why and a roll is picked by hand. What the app already
knew, it still counts itself: the sheet's numbers, conditions, armour.

Tested by `tests/unit/rulebook-whichroll.test.ts` (what is asked, how an
answer is read, that nobody outside the scene is named to it, the refusals
and the count) and `tests/e2e/40-roll-screen.spec.ts` (filled in and rolled
with one press, another skill, no roll called for, nothing readable, and on a
phone scrolling to the end and staying there, with everything big enough for
a finger).

Tried with the stand-in only. A real AI has not been asked yet, so how well
it chooses the skill and the difficulty is not known.

**Attack and Cast** (picks 449 to 453; Full worlds only). Both words under
the line open a screen like it (`src/web/rulebook/Attack.tsx`, `Cast.tsx`,
and what they share in `Filled.tsx`). Who acts, whom it is for and with what
are each one press, a weapon with its numbers beside it. Cover, distance and
what helps are folded on Attack, and the list of spells folds away on Cast
once the story has said which it is. The reasons stand in the page and the
foot keeps to who, what and the numbers, so it leaves a phone its screen. A
fight's own screen has the same forms where it had them, with nothing read.

The AI is handed who is there and what is on their sheets, both of which the
player has on the same screen (`src/server/rulebook/whichblow.ts`), and
answers with one `<attack>` or `<cast>` line. Code holds it to those lists.

Tested by `tests/unit/rulebook-whichblow.test.ts` (how an answer is held to
who is there and what they have, what is asked, that nothing is rolled or
spent, the count) and `tests/e2e/41-attack-cast-screens.spec.ts` (both filled
in and made with one press, nothing to fill in, nothing readable, a late
answer left out, and both on a phone). With the stand-in only: a real AI has
not been asked for either.

**Hit Points and Rest** (picks 471 to 475; Full worlds only). The same kind
of screen (`src/web/rulebook/Full.tsx`, `Rest.tsx`), filled in with no AI
request (`src/shared/rulebook-openings.ts`): how everyone stands, the dice
left on their sheets, the story's clock and the line the player has begun say
enough. A person is picked by pressing the line that shows how they stand.
What a blow was besides its number is folded away. Hit Point Dice go up and
down one press at a time, and the foot says who rests or what is about to
happen.

Tested by `tests/unit/rulebook-openings.test.ts` (what is filled in, and
where nothing is guessed) and `tests/e2e/42-hit-points-rest-screens.spec.ts`
(both filled in and done with one press, changed by hand, no request counted,
and both on a phone).

**Features, Belongings, Experience and Fight** (picks 476 to 480). The last
four, and nothing opens under the line any more
(`src/web/rulebook/Features.tsx`, `Goods.tsx`, `Experience.tsx`,
`Fight.tsx`). They are filled in by the same module with no AI request, from
who can use what, what is carried and the line the player has begun. A
fight's own screen has Features and the list of who is in it where it had
them. While a fight is on, Fight in the story opens that list on a screen
too. Enter in the search for a stat block no longer begins the fight.

The Attack screen's "for you to see to" leaves out what the app sees to
itself in a weapon's added words, as the line of a hit already did (R89).

Tested by `tests/unit/rulebook-openings.test.ts` and
`tests/e2e/43-last-panels-screens.spec.ts` (each filled in and done with one
press, no request counted, and all four on a phone).

The Attack screen offers nobody who cannot attack: a familiar (R91) is left
out of who attacks, but for one that serves a Warlock with Pact of the Chain
(R92), and can still be attacked. The AI that reads the story for the screen
is told the same. Lifedrinker's Hit Point Die (R93) is offered there only
while one is left, with how many.

## R91. A familiar, played by the app

Find Familiar was a spell the app cast and did nothing more about: the
casting made a line, and the familiar was the player's to write in by hand
and to keep to the book. Pact of the Chain's note said so ("Still yours to
play: the familiar of Pact of the Chain"), and a Druid's Wild Companion
spent its use of Wild Shape and wrote one line. The owner: "literally
anything like that in the rule set needs to be fixed". Picks 466 to 470 and
481 to 485. Full worlds only; no new table and no new kind of line.

**The form** (`FAMILIAR_FORMS`, `familiarForms` and `formAsked` in
`src/shared/rulebook-familiar.ts`, `castingView` in
`src/server/rulebook/cast.ts`). "You gain the service of a familiar, a
spirit that takes an animal form you choose: Bat, Cat, Frog, Hawk, Lizard,
Octopus, Owl, Rat, Raven, Spider, Weasel, or another Beast that has a
Challenge Rating of 0." The spell asks which form at its casting, in the
place a spell asks any choice it has: the eleven it names, in its order,
then every other Beast of Challenge Rating 0 that the book has a stat block
for, thirteen of them. It is not cast until a form is chosen ("Say which
form Sam Calloway's familiar takes."). The choice is data, so the Cast
screen and the fight's screen show it with no change of their own.

**The familiar** (`makeFamiliar` and `familiarArrives` in
`src/server/rulebook/familiar.ts`). "the familiar has the statistics of the
chosen form". The app makes it a person of the world with that form's stat
block as its sheet, and brings it into the scene; the casting's line says
"A spirit answers Sam Calloway and takes the form of an owl: Sam Calloway's
familiar." A sheet says whose familiar it is (`familiar` on a sheet, read
by `familiarLinks` in `src/server/rulebook/light.ts`), and a save of its
page keeps that. The narrator is told of it in plain words, "A familiar: a
spirit in the shape of an owl, which serves Sam Calloway and does as they
say.", for "Your familiar acts independently of you, but it obeys your
commands."

**One only.** "You can't have more than one familiar at a time. If you cast
this spell while you have a familiar, you instead cause it to adopt a new
eligible form." A second casting makes nobody new: the same person has the
new form's sheet ("Sam Calloway's familiar takes a new form: a cat.").

**In a fight** (`fightDo` and `playTurn` in `src/server/rulebook/fight.ts`,
`attackWith` in `src/server/rulebook/attack.ts`). "The familiar is an ally
to you and your allies. It rolls its own Initiative and acts on its own
turn. A familiar can't attack, but it can take other actions as normal." It
comes into a fight with whoever it serves, on their side, with an
Initiative of its own, and joins one that is on when it is called during
it. An attack asked for it is refused: "Sam Calloway's familiar makes no
attack: a familiar can't attack, but it can take other actions as normal."
The app plays its turn as it plays any ally's, and has it guard itself.

**Gone at 0 Hit Points** (`sceneIds` and `hurtLines` in
`src/server/rulebook/full.ts`). "When the familiar drops to 0 Hit Points,
it disappears. It reappears after you cast this spell again." A familiar at
0 Hit Points is in no scene, and the narrator is told it is gone. The next
casting brings it back whole ("Sam Calloway's familiar is there again,
whole, in the form of an owl.").

**Pact of the Chain** (`CHAIN_FORMS`, `hasChain` and `familiarTime`). "You
learn the Find Familiar spell and can cast it as a Magic action without
expending a spell slot." "When you cast the spell, you choose one of the
normal forms for your familiar or one of the following special forms: Imp,
Pseudodragon, Quasit, Skeleton, Sphinx of Wonder, Sprite, or Venomous
Snake". A Warlock who has the invocation is offered those seven after the
others, and casts the spell in a fight for the turn's action. Anyone else
needs the spell's hour, which no fight has.

**Wild Companion** (the two actions of that name in
`src/shared/rulebook-classes.ts`, `useFeature` in
`src/server/rulebook/uses.ts`, `takeRest` in `src/server/rulebook/rest.ts`).
"As a Magic action, you can expend a spell slot or a use of Wild Shape to
cast the Find Familiar spell without Material components." "When you cast
the spell in this way, the familiar is Fey and disappears when you finish a
Long Rest." Under Features a Druid has it both ways, each asking the form.
The familiar comes as with the spell, and when its Druid finishes a Long
Rest the rest's line says "Sam Calloway's familiar fades as the rest ends:
a spirit called that way stays no longer." and it leaves the scene. A
familiar called by the spell itself stays through a rest.

Held against the book by `tests/unit/rulebook-familiar.test.ts` (each
sentence quoted here; the forms against the book's own Beasts of Challenge
Rating 0, both ways; and in a story the form asked and offered, the
familiar made with its form's stat block for one spell slot or as a Ritual
for none, a new form on the same person, the attack refused, the casting
times, coming into a fight and guarding on its turn, gone at 0 Hit Points
and back with the next casting, Wild Companion both ways and its leaving
with a Long Rest) and `tests/e2e/13-rulebook-familiar.spec.ts`.

Still the player's: the familiar's attack for a Warlock with Pact of the
Chain and Investment of the Chain Master (played since R92), its Help
action, a touch spell cast through it, and sending it away for a while
(pick 485).

## R92. A Warlock's familiar that attacks

R91 made a familiar a person of the scene that never attacks, and left the
one familiar that can to the player: Pact of the Chain's note ended "Still
yours to play: that familiar's attack in place of one of theirs." The
owner: "we start with the rules as rigid as possible then make them lose
not the other way around". Picks 486 to 493. Full worlds only; no new table
and no new kind of line.

**The attack** (`chainCost` in `src/shared/rulebook-familiar.ts`, `chainOf`
and `makeAttack` in `src/server/rulebook/attack.ts`, `turnsLeft` in
`src/shared/rulebook-turn.ts`). "Additionally, when you take the Attack
action, you can forgo one of your own attacks to allow your familiar to
make one attack of its own with its Reaction." A familiar still makes no
attack for anyone else. For a Warlock with Pact of the Chain it attacks
with what its form's stat block gives, in the Warlock's own turn, and the
line is charged to the Warlock: its `spends` names them, costs one attack
of their Attack action, and carries `to: { personId, reaction: true }`,
which takes the familiar's Reaction and nothing else of its turn. The line
says "Pact of the Chain: Sam Calloway's familiar attacks in place of one of
Sam Calloway's attacks, with its Reaction." With no attack left, or with
the familiar's Reaction used, it is refused in words ("There is no attack
left in Sam Calloway's turn to give up for it."), and in any other turn
("Sam Calloway's familiar attacks only in Sam Calloway's own turn, in place
of one of their attacks."). What the Warlock attacked last, and what they
have loaded, is not changed by an attack that was not theirs.

**Investment of the Chain Master** (`hasInvestment`, `isInvested`,
`chainTicks` and `chainKind` in `src/shared/rulebook-familiar.ts`). "When
you cast *Find Familiar*, you infuse the summoned familiar with a measure of
your eldritch power, granting the creature the following benefits." The
casting writes `invested` on the familiar's sheet when its Warlock has the
invocation then, and each benefit asks for both: the mark, and the
invocation still chosen.

- "As a Bonus Action, you can command the familiar to take the Attack
  action." The tick "Quick Attack" beside the familiar's attack: the line
  costs the Warlock's Bonus Action and none of their attacks, and says
  "Quick Attack: Sam Calloway's familiar attacks on Sam Calloway's word, for
  their Bonus Action."
- "Whenever the familiar deals Bludgeoning, Piercing, or Slashing damage,
  you can make it deal Necrotic or Radiant damage instead." The tick
  "Necrotic or Radiant" with the type to choose; the line says "Investment
  of the Chain Master: its damage is dealt as Radiant."
- "When the familiar takes damage, you can take a Reaction to grant it
  Resistance against that damage." The use `chain-resistance` in
  `src/shared/rulebook-classes.ts`, offered by `answersNow` in
  `src/server/rulebook/answer.ts` when an enemy's hit on the familiar waits
  in a fight. Answered, the attack is made again with the same dice and
  `resist` in its answer, which `struck` in `attack.ts` reads as Resistance
  to each type of that damage. By hand under Features it asks the damage
  taken and gives half back.
- "If the familiar forces a creature to make a saving throw, it uses your
  spell save DC." and "The familiar gains either a Fly Speed or a Swim Speed
  (your choice) of 40 feet." change no number the app rolls (picks 491 and
  492).

**The fight's screen** (`src/web/rulebook/FightScreen.tsx`). In the turn of
a Warlock with Pact of the Chain, the familiar's attacks are listed under
"With what" after their own, as a companion's are, with the two ticks when
the familiar has them. They are greyed with the reason when neither way of
paying is open.

Held against the book by `tests/unit/rulebook-chain.test.ts` (each sentence
quoted here; what the attack costs and whom; the turn's count; the ticks;
and in a story the attack outside a fight, charged in a fight and refused
past it, refused when the Warlock is down, a Quick Attack and both ways in
one turn, the damage turned, the benefits held to a familiar called with
the invocation, the Reaction offered and the blow halved, and half given
back by hand) and `tests/e2e/13-rulebook-chain.spec.ts`.

Still the player's: "Your Save DC" and "Aerial or Aquatic" (picks 491 and
492), the familiar's Help action, a touch spell cast through it, and
sending it away for a while.

## R93. Lifedrinker and Gift of the Protectors

The Eldritch Invocations note ended "Still yours to play: Lifedrinker and
Gift of the Protectors, which come at level 9." The owner: "we start with the
rules as rigid as possible then make them lose not the other way around".
Picks 494 to 499. Full worlds only; no new table and no new kind of line.

**Lifedrinker** (`strikeTicks` and `strikeOf` in
`src/shared/rulebook-strikes.ts`, `heldTicks` in
`src/shared/rulebook-hits.ts`, `attackWith` in
`src/server/rulebook/attack.ts`). "Once per turn when you hit a creature
with your pact weapon, you can deal an extra 1d6 Necrotic, Psychic, or
Radiant damage (your choice) to the creature, and you can expend one of
your Hit Point Dice to roll it and regain a number of Hit Points equal to
the roll plus your Constitution modifier (minimum of 1 Hit Point)." A
Warlock of level 9 with Pact of the Blade and Lifedrinker has two ticks
beside an attack with the pact weapon, and with no other attack:

- "Lifedrinker", ticked to begin with, with the type to choose. On a hit
  the app rolls 1d6 of that type with the blow, and the line says
  "Lifedrinker: 1d6 Psychic damage more."
- "Lifedrinker: spend a Hit Point Die", unticked to begin with, and not
  offered when none is left. On a hit that had the damage, one of their
  Hit Point Dice is rolled and they regain that and their Constitution
  modifier, at least 1. The healing is kept on the attack's own line as a
  use with `hitDice: 1`, and the line says "Lifedrinker: a Hit Point Die
  is spent. 1d8: 4 + 2 = 6 Hit Points regained. 8 of 9 Hit Point Dice
  left." At their Hit Point maximum nothing is spent (pick 494).

In a fight both are held to once a turn: asked for again in the same
turn, the line says "Lifedrinker was left out: it is once a turn, and this
turn has had it." Hit Point Dice spent this way are counted by
`hitDiceGone` in `src/shared/rulebook-rest.ts` with those a Short Rest
spent, and the Rest screen and the next Short Rest see what is left.

**Gift of the Protectors** (`src/shared/rulebook-page.ts`, the uses
`page-write` and `page-erase` in `src/shared/rulebook-classes.ts`,
`pagesNow` and `endureOf` in `src/server/rulebook/full.ts`). "With your
permission, a creature can take an action to write its name on that page,
which can contain a number of names equal to your Charisma modifier
(minimum of one name)." A Warlock of level 9 with Pact of the Tome and
Gift of the Protectors has two lines under Features. "Gift of the
Protectors: a name is written" asks who writes it, the Warlock or someone
else of the scene; it refuses a name that is on the page, a full page and
anyone who is down, and in a fight it takes the action of the writer's own
turn (pick 496). "As a Magic action, you can erase a name on the page by
touching it." is "Gift of the Protectors: erase a name", which asks whose.
The names are read back from those two uses, across the whole story.

"When any creature whose name is on the page is reduced to 0 Hit Points
but not killed outright, the creature magically drops to 1 Hit Point
instead. Once this magic is triggered, no creature can benefit from it
until you finish a Long Rest." Every blow against someone on a living
Warlock's page, while its magic is unspent, carries `page: { by, who }`.
`endures` in `src/shared/rulebook-full.ts` reads it as it reads an Orc's
Relentless Endurance: the blow that would bring them to 0 Hit Points,
with less left over than their Hit Point maximum and no knock-out, leaves
them at 1. The use "Gift of the Protectors" is then spent on the Warlock,
counted 1 of 1 under their Features, and only their own Long Rest brings
it back. The line tells the narrator whose book held them, and the
player's screen adds "Gift of the Protectors: 1 Hit Point instead of 0,
and the page's magic is spent until Sam Calloway finishes a Long Rest".
`onceEndured` holds a line that hurts several people to one answer from a
page and one from each person's own Relentless Endurance (pick 498), in a
spell as in a feature.

Mended beside it: someone held at 1 Hit Point who was at 1 already was
told the blow "does not get through to them"; the line now says what held
them.

Held against the book by `tests/unit/rulebook-nine.test.ts` (each sentence
quoted here; the ticks and who has them; the type chosen; once a turn; the
Hit Point Dice counted; the page's names read back, its room and its
refusals; which blows it answers; once inside a line; and in a story the
healing on the hit's own line, nothing spent on a miss or when whole, no
die left after a Short Rest and all back after a Long Rest, names written
and erased, the blow that leaves someone at 1 and the next that does not,
the Warlock's Long Rest alone bringing it back, a blow that kills
outright, an erased name, a dead Warlock, a Fireball over two names, an
Orc's own endurance kept, and whose action a name takes in a fight) and
`tests/e2e/13-rulebook-nine.spec.ts`.

With these, no Warlock feature is marked "Yours to call" but the Epic Boon
of level 19, and since R185 not that one either.

## R94. What a class keeps off someone

Five class notes ended in something for the player to do. Mindless Rage:
"Take those cards off them when they rage." Nature's Ward: "They cannot be
Poisoned: leave that card off them." Self-Restoration: "take the card off."
Aura of Courage and Aura of Devotion: "Leave that card off them while they
are in it." The owner: "we start with the rules as rigid as possible then
make them lose not the other way around". Picks 500 to 510. Full worlds
only; no new table and no new kind of line.

**Who is proof against what** (`classProof` in
`src/shared/rulebook-proof.ts`, `proofNow` in
`src/server/rulebook/proof.ts`).

- Mindless Rage, a Berserker of level 6: "You have Immunity to the Charmed
  and Frightened conditions while your Rage is active. If you're Charmed or
  Frightened when you enter your Rage, the condition ends on you."
- Nature's Ward, a Land Druid of level 10: "You are immune to the Poisoned
  condition".
- Aura of Courage, a Paladin of level 10: "You and your allies have
  Immunity to the Frightened condition while in your Aura of Protection."
- Aura of Devotion, a Paladin of level 7 with the Oath of Devotion: "You
  and your allies have Immunity to the Charmed condition while in your
  Aura of Protection."
- Aura of Protection: "The aura is inactive while you have the
  Incapacitated condition."

**What the app does with it.** Four things, each read from the one answer
to "what is this person proof against now":

- It counts for no roll. `countedConditions` in
  `src/server/rulebook/light.ts` leaves out what they are proof against,
  and every roll reads that list. `allConditions` beside it is the list
  before anything is left out.
- The narrator is not told it (`takesHold`, read in `src/server/play.ts`,
  `fightask.ts` and `tell.ts`): a raging Berserker is not played as
  frightened.
- The card is not given by hand (`cardRefused`, asked by the card's
  address in `src/server/app.ts`): the answer is 409 with the reason, as
  "Sam Calloway cannot be Poisoned: Nature's Ward." The form that gives a
  card covers the page's own notice, so it now says what was refused
  itself, above its buttons (`said` in `src/web/play/Conditions.tsx`);
  that goes for every refusal of a card, in any world.
- A line of a fight does not leave it (`heldOff`, asked by `useFeature`
  in `src/server/rulebook/uses.ts` and by `castSpell` in
  `src/server/rulebook/cast.ts`). The saving throw is rolled, the line
  keeps nothing for them, and it says "Sam Calloway cannot be Charmed
  while they rage: Mindless Rage." Where that was all a failed saving
  throw against a feature would have done, the sentence stands in place
  of the feature's own words for failing.

**Entering a Rage** (the Rage action in `src/shared/rulebook-classes.ts`).
For a Berserker of level 6 the line that enters the Rage takes Charmed and
Frightened off them, cards and what a fight's lines left alike, through
the `lifts` a use already has. The line reads "Sam Calloway enters a Rage,
and their fear is gone.", and a note says what the Rage keeps off while it
lasts. The words name no condition, since the narrator reads them.

**Self-Restoration** (`self-restoration` among the actions,
`restoresAtTurnEnd` in `src/server/rulebook/restore.ts`, called by
`passTurn` in `src/server/rulebook/fight.ts`). "Through sheer force of
will, you can remove one of the following conditions from yourself at the
end of each of your turns: Charmed, Frightened, or Poisoned." As the turn
of a Monk of level 10 ends in a fight, the app uses it for them when one
of the three counts for them, taking the first in the book's order. The
line reads "Sam Calloway gathers their will and masters their fear
(Self-Restoration)." Under Features it asks which, in their own turn, and
then says "This turn has had it." A new flag on an action, `still`, marks
what takes no action of any kind: being kept from acting does not stop it.

**What rides on a condition** (`with` on a spell's leavings in
`src/shared/rulebook-leaves.ts`, `ridersOf` in
`src/shared/rulebook-spell-leaves.ts`). Hypnotic Pattern's Incapacitated
condition and Speed of 0 are marked as riding on its charm: they are kept
off whoever the charm is kept off, and a use that lifts the charm lifts
them from the same spell.

**The notes.** Mindless Rage is "roll". Nature's Ward is "sheet" and
"roll". Self-Restoration is "turn" and "story". Aura of Courage and Aura
of Devotion are "roll" and "yours": the Paladin's own is played, and their
allies in the aura are still the player's (until R95).

**Not done.** A Paladin's allies, and the bonus the aura gives their
saving throws: the app does not know who stands in it (R95 has the player
say it). A Frightened creature fleeing from Fear and a Charmed one not
attacking its charmer are the narrator's, as before.

Tests: `tests/unit/rulebook-proof.test.ts` (24),
`tests/e2e/13-rulebook-proof.spec.ts` (3).

## R95. A Paladin's aura for the allies who stand in it

Three class notes still ended in something for the player to do. Aura of
Protection: "Allies within 10 feet add it too: that is yours to add when
one of them rolls." Aura of Courage and Aura of Devotion: "leave that card
off them while they are in it." The owner: "we start with the rules as
rigid as possible then make them lose not the other way around". Picks
511 to 518. Full worlds only; no new table and no new kind of line.

**The book.**

- Aura of Protection, a Paladin of level 6: "You radiate a protective,
  unseeable aura in a 10-foot Emanation that originates from you. The aura
  is inactive while you have the Incapacitated condition."
- "You and your allies in the aura gain a bonus to saving throws equal to
  your Charisma modifier (minimum bonus of +1)."
- "If another Paladin is present, a creature can benefit from only one
  Aura of Protection at a time; the creature chooses which aura while in
  them."
- Aura of Courage, level 10: "If a Frightened ally enters the aura, that
  condition has no effect on that ally while there." Aura of Devotion says
  the same of Charmed.
- Aura Expansion, level 18: "Your Aura of Protection is now a 30-foot
  Emanation."

**Who stands in it** (`aura` and `aura-clear` among the actions in
`src/shared/rulebook-classes.ts`; `auraNames` in
`src/shared/rulebook-aura.ts`; `aurasNow` in
`src/server/rulebook/aura.ts`). On a fight's map the app
measures it (R221). Anywhere else the player says
it. Under the Paladin's Features, "Aura of Protection: who stands in it"
lists everyone else in the scene with a tick each; the line reads "Sarah
and Walter Brask stand within 10 feet of Sam Calloway, in their Aura of
Protection." and keeps the list on its use (`aura`, a new optional field).
The newest such line of the scene is the whole of it, so ticking anew
replaces it, and "Aura of Protection: nobody stands in it" empties it. A
new scene begins with nobody in it. Where the Features say what is on,
they say "Aura of Protection (Sarah stands in it)".

**When it is up.** `aurasNow` answers every aura that is up: a Paladin of
level 6 or more in the scene, not Incapacitated by a card or by a line of
a fight, and on their feet. It leaves out of each whoever has left the
scene and, in a fight that is on, whoever fights on the other side.

**The bonus** (`auraPlus`, asked by `rollLean` in
`src/server/rulebook/lean.ts`, which every saving throw the app rolls
goes through). An ally's saving throw gets the Paladin's Charisma
modifier, at least 1, and its reasons say "Aura of Protection (Sam
Calloway): +3." The Paladin's own bonus was in their rolls already. A
Paladin who stands in a stronger Paladin's aura gets what it is stronger
by: "Aura of Protection (Sam Calloway's, in place of their own): +2 more."

**A Death Saving Throw** (`rollDeathSave` in `src/server/rulebook/full.ts`,
`deathSaveTotal` in `src/shared/rulebook-full.ts`). The event has a new
optional field, `plus`, with the amount and whose aura it is, and the line
reads "Death Saving Throw for Sarah: d20 rolled 8, plus 3 for Sam
Calloway's Aura of Protection, total 11. Succeeded." A 1 on the die is two
failures whatever the total: until now nothing could lift a 1 to 10, and
the code had not needed to say so.

**What it keeps off them** (`auraProof`, asked by `proofNow` in
`src/server/rulebook/proof.ts`). For an ally in the aura of a Paladin
with Aura of Courage, Frightened counts for no roll, the narrator is not
told it, and a spell or a feature in a fight leaves none on them: "Sarah
cannot be Frightened while they stand in Sam Calloway's aura: Aura of
Courage." Aura of Devotion does the same for Charmed, and for what
Hypnotic Pattern has ride on its charm. A card given by hand is given and
waits, as under Heroism.

**The notes.** Aura of Protection, Aura of Courage and Aura of Devotion
are "roll" and no longer "yours". Aura Expansion was "story", how far off
an ally can be said to stand; since R221 it is "roll" too.

**Not done.** The Roll screen's line of what a saving throw will add,
shown before it is rolled, has the roller's own numbers only: an ally's
bonus from the aura is in the roll and in its reasons. Smite of
Protection (Half Cover in the aura) and Holy Nimbus are still the
player's.

**The foot of a screen.** This use's name is long, and on a phone it
showed a fault in the foot every rule book screen shares (R90): a long
button pressed the words beside it into a column one letter wide, and the
foot grew over the whole screen. The foot now wraps: a button that does
not fit beside its words stands under them. On a wide screen nothing looks
different.

Tests: `tests/unit/rulebook-aura.test.ts` (30),
`tests/e2e/13-rulebook-aura.spec.ts` (3; the one on a phone measures the
foot).

## R96. A Barbarian's Brutal Strike effects, and Instinctive Pounce

Four class notes of the Barbarian still ended in something for the player
to say. Brutal Strike: "Its effect, a Forceful Blow or a Hamstring Blow,
is yours to say." Improved Brutal Strike: "Which one happens is yours to
say." and "Which two is yours to say." Instinctive Pounce: "Say it in
what you write." The owner: "we start with the rules as rigid as possible
then make them lose not the other way around". Picks 519 to 528. Full
worlds only; no new table and no new kind of line.

**The book.**

- Brutal Strike, level 9: "If the chosen attack roll hits, the target
  takes an extra 1d10 damage of the same type dealt by the weapon or
  Unarmed Strike, and you can cause one Brutal Strike effect of your
  choice."
- "***Forceful Blow.*** The target is pushed 15 feet straight away from
  you. You can then move up to half your Speed straight toward the target
  without provoking Opportunity Attacks."
- "***Hamstring Blow.*** The target’s Speed is reduced by 15 feet until
  the start of your next turn. A target can be affected by only one
  Hamstring Blow at a time—the most recent one."
- Improved Brutal Strike, level 13: "***Staggering Blow.*** The target
  has Disadvantage on the next saving throw it makes, and it can’t make
  Opportunity Attacks until the start of your next turn."
- "***Sundering Blow.*** Before the start of your next turn, the next
  attack roll made by another creature against the target gains a +5
  bonus to the roll. An attack roll can gain only one Sundering Blow
  bonus."
- Level 17: "you can use two different Brutal Strike effects whenever you
  use your Brutal Strike feature."
- Instinctive Pounce, level 7: "As part of the Bonus Action you take to
  enter your Rage, you can move up to half your Speed."

**The ticks** (`BRUTAL_EFFECTS` and `brutalAsk` in
`src/shared/rulebook-brutal.ts`; `strikeTicks` and `strikeOf` in
`src/shared/rulebook-strikes.ts`; `heldTicks` in
`src/shared/rulebook-hits.ts`). Under "Brutal Strike" the attack now
lists "Forceful Blow", "Follow the Forceful Blow" and "Hamstring Blow",
and from level 13 "Staggering Blow" and "Sundering Blow". They count only
with the Brutal Strike: ticked without it, or with one the rules left out
(no Reckless Attack, a second one in the turn), they are dropped with it.
The reason beside the damage reads "Brutal Strike: 1d10 more, with a
Forceful Blow."; one effect too many reads "Hamstring Blow was left out:
one effect goes with a Brutal Strike." An effect ticked with no Brutal
Strike reads "A Brutal Strike's effect was left out: it goes with a
Brutal Strike, and that was not ticked." The ticks that counted are kept
with the attack, as every tick is.

**What each comes to** (`brutalDone`, called by
`src/server/rulebook/attack.ts` once the damage is dealt and the target
still stands). A Forceful Blow puts the target on the line's `away`, the
field a push by a subclass already uses, and whoever follows on it too,
beside the target. The sentence for each effect is put with what the
blow laid on its target (`lays` on the attack), so the fight's screen and
the story's line both tell it. A Hamstring Blow, a Staggering Blow and a
Sundering Blow are things given on the line's `gives`, read back by
`src/shared/rulebook-lasting.ts`:

- Hamstring Blow: Speed, −15, until the Barbarian's next turn begins,
  with a new flag `single`, by which a newer one takes the place of an
  older one whoever dealt it. Speed already goes by what is given, on the
  server and on the fight's screen.
- Staggering Blow: a new thing given, `staggered`, while the fight lasts,
  and `addled` (no Opportunity Attack, which an Open Hand Monk's Addle
  already gives) until the Barbarian's next turn begins.
- Sundering Blow: a new thing given, `sundered`, with the amount 5, until
  the Barbarian's next turn begins.

**The next saving throw** (`lastingSaves`, `savedIn`). `rollLean` in
`src/server/rulebook/lean.ts`, which every saving throw the app rolls
goes through, already asks `lastingSaves`: a `staggered` there is
"Staggering Blow: Disadvantage on their next saving throw." `savedIn`
names everyone who made a saving throw in a line, in each of the six ways
a line keeps one, and such a line uses the `staggered` up. A saving throw
the blow itself brings has the Disadvantage at once and nothing is kept
for later: the Topple's, a subclass's own, and the one to hold on to a
spell (`holdCheck` in `src/server/rulebook/hold.ts` takes the reason as a
new argument). The line then reads "Staggering Blow: Sarah makes no
Opportunity Attack until Sam Calloway's next turn."

**The next attack roll** (`lastingPlus`). An attack with a weapon
(`attack.ts`) and a spell's attack roll (`cast.ts`) ask it beside Bless
and Bane: the roll gains 5 and says "Sundering Blow: +5 on the next
attack roll against Sarah." Any attack roll at the target by somebody
other than the Barbarian uses it up, hit or miss. A spell with several
attack rolls at one target has it on the first.

**Instinctive Pounce** (`useGives` in `src/shared/rulebook-turn.ts`).
Entering a Rage at level 7 or more gives the turn half their Speed, the
way Second Wind does for a Fighter of level 5, and the Rage's note says
so.

**The notes.** Instinctive Pounce is "turn"; Brutal Strike and both
Improved Brutal Strikes are "roll". None of the four is "yours" any more.

**Not done.** A Death Saving Throw neither has nor uses up a Staggering
Blow's Disadvantage. The Roll screen's line of what a saving throw will
add, shown before it is rolled, does not know of it; the roll and its
reasons do. A push does not know of walls or edges: there is no map.

Tests: `tests/unit/rulebook-brutal.test.ts` (21),
`tests/e2e/13-rulebook-brutal.spec.ts` (3).

## R97. Countercharm, a turn's-end saving throw that is mended, and three states the app keeps

Four class features still left something to the player that the app can
do. A Bard's Countercharm was the player's whole: "Roll it again under
Roll, with Advantage ticked." A Berserker's Intimidating Presence and a
Paladin's Abjure Foes rolled their saving throws and then said "Give each
one that failed the Frightened card.", and a Ranger's Nature's Veil "Give
them the Invisible card until the end of their next turn." The owner:
"we start with the rules as rigid as possible then make them lose not the
other way around". Picks 529 to 535. Full worlds only; no new table and no
new kind of line.

**The book.**

- Countercharm, level 7: "If you or a creature within 30 feet of you
  fails a saving throw against an effect that applies the Charmed or
  Frightened condition, you can take a Reaction to cause the save to be
  rerolled, and the new roll has Advantage."
- Intimidating Presence, level 14: "On a failed save, a creature has the
  Frightened condition for 1 minute. At the end of each of the Frightened
  creature’s turns, the creature repeats the save, ending the effect on
  itself on a success."
- Abjure Foes, level 9: "Each target must succeed on a Wisdom saving
  throw or have the Frightened condition for 1 minute or until it takes
  any damage."
- Nature’s Veil, level 14: "As a Bonus Action, you can give yourself the
  Invisible condition until the end of your next turn."
- Advantage and Disadvantage: "If circumstances cause a roll to have both
  Advantage and Disadvantage, the roll has neither of them, and you roll
  one d20."
- Reactions: "When you take a Reaction, you can’t take another one until
  the start of your next turn." and "In terms of timing, a Reaction takes
  place immediately after its trigger unless the Reaction’s description
  says otherwise."

**A fault found on the way** (pick 529). The app makes a saving throw
again for someone as their turn ends, and a success ends what was left on
them (R62). When such a roll failed and was then mended (a Fighter's
Indomitable, a Bardic Inspiration die) or had a die thrown again (Heroic
Inspiration), the roll made in its place was a plain saving throw: a
success ended nothing, and when the turn passed again the app rolled the
saving throw a third time. Now the check keeps what asked for it, a new
optional field `due` (`{ by, source }`: who left it on them, and with
what). `checkAgain` in `src/server/rulebook/lasting.ts` makes a line with
`due` again as that very saving throw, with what it lifts and what a
failure leaves, and `savesOf` there skips a saving throw the story's
newest lines already hold, so nothing is asked twice.

**Countercharm** (`counterCharm` in `src/shared/rulebook-mend.ts`;
`mendersNow` in `src/server/rulebook/menders.ts`). It is one more way to
mend a roll (R72), and the first that is as often somebody else's as
one's own. The moment a saving throw against a charm or a fright fails,
every Bard of level 7 or more in the scene who can take a Reaction is
looked for, the one who failed among them, and the offer reads
"Countercharm: roll it again with Advantage, Sarah's Reaction" (for the
Bard's own saving throw: "their Reaction"). The story page's strip and
the fight's screen show it as they show every mending, with no change to
either. Pressed, the line is made again in place and says "Countercharm
(Sarah's Reaction): Sam Calloway makes the Wisdom saving throw again with
Advantage, and holds after all." or "... and fails it again." In a fight
the Bard's Reaction is spent until their own turn begins, and the next
such saving throw has nothing to answer it.

Not offered: for a check, an attack roll or a saving throw against
anything else; for one that held; from a Bard below level 7, one who is
down, one who can take no action, or one whose Reaction is spent; in a
fight, from a Bard on the other side.

**What the roll is against** (pick 531). A saving throw already carried
what it was made to avoid or to end (R55), for a Halfling's, an Elf's and
a Dwarf's Advantage. `planCheck` in `src/shared/rulebook-play.ts` now
hands that on (`against` on the plan), `checkFor` in
`src/server/rulebook/throw.ts` puts it with the roll as the dice tape
remembers it, and a way to mend can name what it answers (`against` on a
`Mender`). A saving throw made again as a turn ends is against whatever
it would end.

**The new roll** (pick 532; `rollBegins` in `src/server/rulebook/dice.ts`,
`checkFor`). Until now a roll made again took its d20 afresh and every
other die from the tape. With Advantage the count of d20s can change, so
while such a roll is made again every d20 of that person is thrown fresh
and none is taken from the tape; the roll's reasons gain "Countercharm:
the roll is made again, and the new roll has Advantage." Disadvantage on
the roll leaves one die and the reason "Advantage and Disadvantage
cancel: one die." (`worse` on the plan says the roll had Disadvantage
from anything at all, whether or not Advantage had already cancelled it.)

**Whether a Reaction is left** (pick 534). `turnLeftNow` in
`src/server/rulebook/stance.ts` takes one more argument, how many of the
newest lines to leave out, and `mendView` and `mendRoll` in
`src/server/rulebook/mend.ts` say whether the turn passed right after the
roll.

**Three states kept by the line** (pick 535; `CLASS_USES` in
`src/shared/rulebook-classes.ts`, with the `leaves` of R62). Intimidating
Presence leaves Frightened for a minute on each one who failed, with the
saving throw against the Barbarian's DC made again as each of their
turns ends: the app rolls it, a success lifts it, and Countercharm can
answer that roll too. Abjure Foes leaves Frightened for a minute or until
the first damage, which the app lifts with the blow. Nature's Veil leaves
Invisible on the Ranger through the end of their next turn: attack rolls
against them have Disadvantage and theirs have Advantage, as for anyone
Invisible. Outside a fight nothing is kept, and the line
says "No fight is on, so no turns count how long it lasts: give the card
by hand if it should."

**The notes.** Countercharm is "roll". Intimidating Presence and Nature's
Veil are "counted" and "roll". Abjure Foes is "counted", "roll" and still
"yours" for one sentence, below.

**Not done.** Abjure Foes: "While Frightened in this way, a target can do
only one of the following on its turns: move, take an action, or take a
Bonus Action." The app does not hold a target to that yet; the use's line
tells the player to. (Since R98 it does.) Only the newest line can be mended (R72): of two
saving throws made as one turn ends, the last alone can be answered, and
a roll mended once is not mended again, so a Countercharm and a Bardic
Inspiration die do not both go on one roll. An enemy's failed saving
throw with a Bard on its side is offered to the player like any other,
who lets it stand or not. (Since R237 it is not: the app takes
what an enemy has.) The Roll screen's line of what a saving throw
will add, shown before it is rolled, knows nothing of it. "within 30
feet" was not measured here. (Since R221 it is, on a fight's map.)

Tests: `tests/unit/rulebook-countercharm.test.ts` (23),
`tests/e2e/13-rulebook-countercharm.spec.ts` (2).

## R98. Abjure Foes: one of three things on their turn

R97 left one sentence of Abjure Foes to the player: "On its turn each one
that failed can only move, take an action or take a Bonus Action: hold
them to that." The owner: "we start with the rules as rigid as possible
then make them lose not the other way around". Picks 536 to 540. Full
worlds only; no new table and no new kind of line.

**The book.**

- Abjure Foes, level 9: "While Frightened in this way, a target can do
  only one of the following on its turns: move, take an action, or take a
  Bonus Action."
- Your turn: "On your turn, you can move a distance up to your Speed and
  take one action."
- Prone: "Your only movement options are to crawl or to spend an amount
  of movement equal to half your Speed (round down) to right yourself and
  thereby end the condition."
- Slow, for what the book says when it takes Reactions away: "it can’t
  take Reactions".

**Kept with the fright** (`one-thing` in `src/shared/rulebook-lasting.ts`).
A failed saving throw against Abjure Foes now leaves two things on the
line's `gives`: Frightened, as in R97, and a new thing given, `one-thing`,
for the same minute and ended by the same first damage. `lastingOf` drops
a `one-thing` whose fright (same person, same giver, same source) is no
longer there, so the limit ends with the fright however that ended. The
feature names the fright as what it rides on (`with` on what it leaves,
R94), so someone the fright does not take hold of gets neither. On their
card the fight's screen says "one thing a turn".

**What a turn has had** (`thingsHad`, `thingsOf` in
`src/shared/rulebook-turn.ts`). What a turn has left gains `acted`: an
action was taken. A move is feet walked or getting up from the ground; an
action is a line that costs "action", "magic", "attack" or "haste"; a
Bonus Action is one that costs "bonus". A strike a Flurry gave, a Nick, a
Cleave and a Horde Breaker's attack follow from what the turn has had and
take none of the three. A Reaction and a spell slot are none either.

**The other two are not there** (`heldToOne`, inside `turnsLeft`). For
someone held to one thing, what `turnsLeft` answers is narrowed once one
of the three is had: after a move no action, no attack and no Bonus
Action; after an action no Bonus Action, no further action (an Attack
action's own attacks go on) and no move; after a Bonus Action no action
and no move. `one` on what is left says by what they are held, which they
have had, and the turn as it stood before (`plain`). Because the server
and the fight's screen both read `turnsLeft`, every check that was there
already refuses the rest: an attack, a spell, a feature, a grip, a told
move, the Bonus Action that keeps a Rage up.

**The reason is said** (`charge` in `src/server/rulebook/stance.ts`;
`oneWhy`, `oneMissing`). Where the limit alone is in the way, the refusal
is "Walter Brask: Abjure Foes: on their turn they can only move, take an
action or take a Bonus Action, one of the three, and they have taken an
action." (or "they have moved", "they have taken a Bonus Action",
"getting up from the ground was their move"). What the turn would not
hold anyway is refused in its own words, as before. A move told to the
narrator that takes two of the three in one breath is refused whole,
"... and this is two of them." (`src/server/rulebook/tell.ts`), and the
narrator is told beforehand that the turn holds one of the three: in
plain words, with no name of a condition.

**The app's own turn for an enemy** (`playTurn` in
`src/server/rulebook/fight.ts`). It takes the action: the attacks of the
Attack action or a spell, and no second Light weapon's attack for the
Bonus Action. One who got up from the ground as the turn began does
nothing more, and the turn's line says why.

**On the fight's screen** (`src/web/rulebook/FightScreen.tsx`). The list
of what the turn has left gains one line, "Abjure Foes: only one of the
action, the Bonus Action and the move" (`oneWords`), and shows the other
two as used once one is had.

**The note.** Abjure Foes is "counted", "roll" and "turn". It is no
longer "yours".

**Not done.** Movement that is part of something else is not counted as
the move: following a Forceful Blow, a Champion's step after a Critical
Hit. Someone held to one thing cannot choose to stay on the ground: the
app gets everyone up. A fright that stops counting later without ending
(an aura they come to stand in, Heroism cast on them after) still holds
them to one thing. Slow's "either an action or a Bonus Action, not both"
is R99.

Tests: `tests/unit/rulebook-abjure.test.ts` (18),
`tests/e2e/13-rulebook-abjure.spec.ts` (2).

## R99. Slow and Haste, whole

R64 kept three of the things Slow leaves (Speed, Armor Class, Reactions)
and left the rest to the player, with everything of Haste but twice the
Speed and one attack more (R53). The owner: "we start with the rules as
rigid as possible then make them lose not the other way around". Picks
541 to 547. Full worlds only; no new table and no new kind of line.

**The book.**

- Slow: "An affected target’s Speed is halved, it takes a −2 penalty to
  AC and Dexterity saving throws, and it can’t take Reactions. On its
  turns, it can take either an action or a Bonus Action, not both, and it
  can make only one attack if it takes the Attack action. If it casts a
  spell with a Somatic component, there is a 25 percent chance the spell
  fails as a result of the target making the spell’s gestures too
  slowly."
- Haste: "Until the spell ends, the target’s Speed is doubled, it gains a
  +2 bonus to Armor Class, it has Advantage on Dexterity saving throws,
  and it gains an additional action on each of its turns. That action can
  be used to take only the Attack (one attack only), Dash, Disengage,
  Hide, or Utilize action." "When the spell ends, the target is
  Incapacitated and has a Speed of 0 until the end of its next turn, as a
  wave of lethargy washes over it."
- Multiattack: "This entry details the attacks a creature can make, as
  well as any additional abilities it can use, as part of the Attack
  action."
- Nick: "When you make the extra attack of the Light property, you can
  make it as part of the Attack action instead of as a Bonus Action."
- Concentration: "You lose Concentration on an effect the moment you
  start casting a spell that requires Concentration or activate another
  effect that requires Concentration."
- Subtle Spell: "When you cast a spell, you can spend 1 Sorcery Point to
  cast it without any Verbal, Somatic, or Material components, except
  Material components that are consumed by the spell or that have a cost
  specified in the spell."

**Kept with Slow** (`slowed` in `src/shared/rulebook-lasting.ts`). A
failed saving throw against Slow now leaves four things on the line's
`gives`: half Speed, 2 less Armor Class and no Reactions, as in R64, and
a new thing given, `slowed`. It lasts the same minute, is held by the
same Concentration, and ends with the same saving throw made again as
each of their turns ends. On their card the fight's screen says "slowed".

**2 off a Dexterity saving throw** (`lastingPenalty`; `rollLean` in
`src/server/rulebook/lean.ts`). Every saving throw the app rolls goes
through `rollLean`. For someone slowed it takes 2 off a Dexterity saving
throw, as a number on the roll with its reason: "Slow: 2 less on a
Dexterity saving throw." The saving throw that ends Slow is a Wisdom one
and loses nothing.

**An action or a Bonus Action** (`heldSlow` inside `turnsLeft`, and
`slow` on what a turn has left, in `src/shared/rulebook-turn.ts`). Once
an action is taken the Bonus Action is not there, nor a further action
(Action Surge's, Haste's), nor a further attack: the Attack action's
other attacks, the other Light weapon whether it would take a Bonus
Action or a Nick, a Cleave, a Horde Breaker's attack. Once a Bonus Action
is taken there is no action and no attack with one. The move is theirs
beside either. As in R98 the server and the fight's screen both read
`turnsLeft`, so every check that was there already refuses the rest.

**The reason is said** (`limitWhy`, `limitMissing`, which ask R98's limit
first and then this one; `charge` in `src/server/rulebook/stance.ts`).
Where the limit alone is in the way, the refusal is "Walter Brask: Slow:
on their turn they can take an action or a Bonus Action, not both, and
make one attack with an Attack action, and they have taken their action."
(or "they have taken their Bonus Action"). A move told to the narrator
that would take both in one breath is refused whole, "... and this takes
both." (`src/server/rulebook/tell.ts`). While both are still there the
narrator is told "This turn they can take their action or their Bonus
Action, not both.": in plain words, with no name of a condition.

**The app's own turn for an enemy** (`playTurn` in
`src/server/rulebook/fight.ts`). It asks what the turn has left before
each attack, so a slowed enemy makes one attack where its Multiattack or
its two weapons would have made more.

**A spell with gestures** (`castOnce` in `src/server/rulebook/cast.ts`;
`SLOW_FAILS`; `fizzled` on a cast). When someone slowed casts a spell
whose Components hold an S, the app rolls a d100 after every check that
could refuse the casting and before any other die. On 25 or lower the
spell fails. The line says "Walter Brask makes the gestures of Fireball
too slowly, and fails to cast it. Nothing comes of the spell." It names
nobody as struck, leaves nothing on anyone, and holds `fizzled` with what
was rolled. What the spell took of the turn, its spell slot or its
casting for the day, and the Sorcery Points of its Metamagic are spent.
Where the spell would have been held, a spell they held is let go of. On
26 or higher the spell is cast, and its line says what was rolled. A
spell with no S in its Components (Vicious Mockery, Misty Step) and one
cast with Subtle Spell roll nothing. The two readers that go by a spell's
name alone (who a Misty Step takes out of a grip) pass over a casting
that failed.

**Kept with Haste** (`hasted`). In a fight Haste now leaves two things on
its target for the minute it is held: 2 more Armor Class, and `hasted`,
which gives Advantage on Dexterity saving throws (`lastingSaves`) and
carries what follows its end. Twice their Speed and one attack more were
the turn's already; they now end when the minute does, too.

**Its action** (`src/server/rulebook/tell.ts`). Haste's action already
paid for one attack. It now also pays for a Dash or a Disengage told to
the narrator once their own action is gone: the line costs "haste", and
the narrator is told "One more action is theirs this turn, for running or
slipping away only."

**The turn it takes** (`after` on a thing given; `lastingOf`).
`hasted` carries `after`: Incapacitated and a Speed of 0 until the end of
their next turn. `lastingOf` puts what is in `after` on them the moment
the thing that carries it goes while the fight is on, however it went:
let go of, Concentration lost to a blow, another held spell begun, the
minute over. When the fight itself ends nothing follows. `Leaves.after`
in `src/shared/rulebook-leaves.ts` is how a spell's list says so, and
what follows is tied to no Concentration.

**On the fight's screen** (`src/web/rulebook/FightScreen.tsx`). The list
of what the turn has left gains one line, "Slow: the action or the Bonus
Action, not both, and one attack" (`slowWords`), and shows the Bonus
Action as used once the action is taken. A card says "slowed" or
"hasted".

**The tests' stand-in AI** (`src/server/ai/standin.ts`) reads "dash" in a
told move as the Dash action.

**Not done.** Hide and Utilize with Haste's action: the reader of a told
move does not say which action a move is, so those take their own action
as before. Someone proof against Incapacitated is still left so when
Haste ends. Haste cast before the fight began leaves nothing, as
everything in R64 (pick 210), and outside a fight a slowed caster's spell
is not rolled for, since nothing lasts there. Whether Slow's targets
stand in its Cube is the player's to know.

Tests: `tests/unit/rulebook-slow-haste.test.ts` (46),
`tests/e2e/13-rulebook-slow-haste.spec.ts` (2).

## R100. A spell that lasts hours: Mage Armor, Barkskin, and what is kept outside a fight

R64 kept what a spell leaves only while a fight was on (pick 210), had a
longer spell last the fight and no longer (pick 217), and left Mage Armor
and Barkskin to the player as "a tale". So a Wizard who cast Mage Armor
in the morning had to change their own Armor Class by hand, and
Longstrider cast before a fight gave nothing in it. The owner: "we start
with the rules as rigid as possible then make them lose not the other
way around". Picks 548 to 557. Full worlds only; no new table and no new
kind of line.

**The book.**

- Mage Armor (8 hours): "You touch a willing creature who isn’t wearing
  armor. Until the spell ends, the target’s base AC becomes 13 plus its
  Dexterity modifier. The spell ends early if the target dons armor."
- Barkskin (1 hour): "Until the spell ends, the target’s skin assumes a
  bark-like appearance, and the target has an Armor Class of 17 if its AC
  is lower than that."
- Longstrider (1 hour): "The target’s Speed increases by 10 feet until
  the spell ends."
- Shield of Faith (Concentration, up to 10 minutes): "granting it a +2
  bonus to AC for the duration."
- Armor Class: "If a rule gives you another base AC calculation, you
  choose which calculation to use; you can’t use more than one."
- Short Rest: "A Short Rest is a 1-hour period of downtime". Long Rest:
  "A Long Rest is a period of extended downtime—at least 8 hours—available
  to any creature."
- Extended Spell: "you can spend 1 Sorcery Point to double its duration
  to a maximum duration of 24 hours."

**Minutes on what a line keeps** (`minutes` and `since` on a thing given,
`src/shared/rulebook-lasting.ts`; `Leaves.minutes` in
`src/shared/rulebook-leaves.ts`). A spell's entry in
`src/shared/rulebook-spell-leaves.ts` says its Duration in minutes where
that is ten or more: Shield of Faith 10, Longstrider and Barkskin 60,
Mage Armor 480. A test holds each number against the spell's own
Duration. The line of the casting keeps the thing as before, now with
those minutes and the story's time as it was cast.

**Kept outside a fight, and past one** (`lastingOf`; `castOnce` in
`src/server/rulebook/cast.ts`). A casting with no fight on used to drop
everything it would leave. It now keeps what has minutes. `lastingOf`
takes such a thing from a line outside a fight, and does not empty it out
when a fight begins or ends. Nothing else changes: a spell of a minute or
less leaves nothing outside a fight, and what a fight keeps without
minutes ends with the fight.

**What ends it** (pick 549).

- A rest: `lastingOf` reads a rest line's kind, and takes 60 or 480
  minutes off everything kept by the minute, on everyone. What has no
  time left is over. Barkskin ends with one Short Rest, Mage Armor with a
  Long Rest or eight Short ones.
- The story's clock, where it tells the hour. The server hands
  `lastingOf` the place of each new scene with the time that scene began
  (`SceneMark`), and the clock as it stands now. Past its Duration, the
  thing is over, and stays over.
- A new scene whose time is told in words: what lasts an hour or less
  ends with the scene it was in; Mage Armor goes on.
- Concentration: a new scene ends it (pick 20), and so does letting go,
  beginning another held spell or losing it to a blow, outside a fight as
  in one.
- Undo takes the line and all it left.

**Read from the whole story** (`lastingNow` in
`src/server/rulebook/stance.ts`). What lasts was read from the scene that
is on. It is now read from every scene, but of an earlier scene only the
lines that left something by the minute and the rests after them are
opened at all, so a long story costs no more than before.

**Armor Class** (`vitalsNow` in `src/server/rulebook/used.ts`;
`lastingBase`, `lastingLeast`). Two new things a line can give: `ac-base`
(Mage Armor: a base of 13 and the Dexterity modifier) and `ac-least`
(Barkskin: 17 at least). Armor Class as it stands now is the highest of
the sheet's own, a subclass's own and Mage Armor's base (with the Shield
the sheet says is carried), then what adds to it (Shield of Faith, Shield,
Haste, Slow), and then no lower than Barkskin's 17. With armor on the
sheet Mage Armor counts for nothing (pick 553). Every attack the app
rolls against someone already asked `vitalsNow`, so each one rolls
against that number and says it on its line.

**On the page** (`lasting` and `acNow` in the play view,
`src/shared/rulebook-play.ts`, filled in `playViewSpells`). The fight's
screen reads what lasts from the fight's own lines, which do not hold a
spell cast before it began. The server now sends what lasts by the minute,
and the screen puts it with its own: a card says "base Armor Class 13" (since R147 the whole sum),
"Armor Class at least 17" or "Speed +10", and Longstrider's ten feet are
in the move the turn has left. The server also sends everyone's Armor
Class as it stands now, and the Attack screen's "against Armor Class"
says that number in place of the sheet's (one line in
`src/web/rulebook/Attack.tsx`, pick 557). The casting form's words on
what the app keeps end, for these four, "It is kept outside a fight too,
until a rest as long, the story's clock or the end of its scene is past
its time."

**Extended Spell** (`longer` in `src/server/rulebook/cast.ts`) doubles
the minutes kept, up to a day.

**For a world's own subclass.** `ac-base` and `ac-least` are things a
subclass file can name like any other; from a file they last as its
`until` says, with no minutes.

**Not done.** Armor put on does not end Mage Armor for good (pick 553).
A spell of a minute or less cast before a fight still leaves nothing in
it (Bless, Haste). The app does not move the story's clock for a spell:
it reads the clock the scenes give. Invisibility, Charm Person and Animal
Friendship last hours too, and are R101.

Tests: `tests/unit/rulebook-lasting-hours.test.ts` (44),
`tests/e2e/13-rulebook-lasting-hours.spec.ts` (2).

## R101. Invisibility and the charm spells: kept, ended as the book says, and held to

R64 left Charm Person and Invisibility to the player as "a choice or a
tale": the app rolled Charm Person's saving throw and kept nothing of it,
and rolled nothing at all for Invisibility. A Charmed creature not
attacking its charmer was on the list of what the app does not play. The
owner: "we start with the rules as rigid as possible then make them lose
not the other way around". Picks 558 to 568. Full worlds only; no new
table and no new kind of line.

**The book.**

- Invisibility (Concentration, up to 1 hour): "A creature you touch has
  the Invisible condition until the spell ends. The spell ends early
  immediately after the target makes an attack roll, deals damage, or
  casts a spell." "You can target one additional creature for each spell
  slot level above 2."
- Greater Invisibility (Concentration, up to 1 minute): "A creature you
  touch has the Invisible condition until the spell ends."
- Charm Person and Charm Monster (1 hour): "makes a Wisdom saving throw.
  It does so with Advantage if you or your allies are fighting it. On a
  failed save, the target has the Charmed condition until the spell ends
  or until you or your allies damage it."
- Animal Friendship (24 hours): "The target must succeed on a Wisdom
  saving throw or have the Charmed condition for the duration. If you or
  one of your allies deals damage to the target, the spells ends."
- Charmed: "You can’t attack the charmer or target the charmer with
  damaging abilities or magical effects."
- Invisible: "Attack rolls against you have Disadvantage, and your attack
  rolls have Advantage." "If you’re Invisible when you roll Initiative,
  you have Advantage on the roll."
- Opportunity Attacks: "You can make an Opportunity Attack when a
  creature that you can see leaves your reach."

**Five more spells the app keeps** (`src/shared/rulebook-spell-leaves.ts`,
35 now). Invisibility leaves `invisible` for 60 minutes, held, with
`shows`; Greater Invisibility `invisible` for a minute; Charm Person and
Charm Monster `charmed` for 60 minutes with `allies` and the flag
`fought`; Animal Friendship `charmed` for 1,440 minutes with `allies`.
The three charm spells take hold on a failed saving throw, which the app
already rolled. The conditions count in every roll as any condition a
line left does (R64): an attack on someone Invisible has Disadvantage,
their own has Advantage, and they roll Initiative with Advantage.

**Two new ways a thing ends** (`src/shared/rulebook-lasting.ts`,
`Leaves.shows` and `Leaves.allies` in `src/shared/rulebook-leaves.ts`).

- `shows` was on a thing given already and is now something a spell can
  say: it ends when whoever has it attacks, casts a spell or deals
  damage (`shownIn`, picks 558 and 559). The line that hides its own
  caster does not end what it gives.
- `allies` is new: it ends when whoever did it, or someone on their side
  of the fight that is on, deals damage to whoever has it (`brokenBy`,
  pick 562). `lastingOf` now reads the sides from the fight's own lines
  (`sidesAfter`: who began on which side, who joined, who changed sides,
  who left) and forgets them when a fight or a scene ends. Who dealt a
  line's damage is its attacker, its caster or whoever used the feature
  (`dealtBy`).

Both are kept outside a fight for the three spells that last by the
minute, with everything R100 ends such a thing by: a rest as long, the
story's clock, a new scene. Invisibility is held, so a new scene, letting
go, another held spell or Concentration lost ends it as well.

**Concentration ends with the last one seen** (`spellEvents` in
`src/server/rulebook/hold.ts`, pick 559). Read back from the lines: for
each caster, who is still under a held spell that `shows` ends. When a
line shows the last of them, the caster holds nothing after it. A new
held spell cast by whoever was hidden is theirs to hold: the ending comes
before that line's own casting.

**Advantage when fought** (`castOnce` in `src/server/rulebook/cast.ts`,
pick 563). A spell with `fought` gives the target's saving throw
Advantage when the caster is in the fight that is on and the target is on
its other side, with the reason beside the roll: "Charm Person:
Advantage, since Sam Calloway's side is fighting them."

**Held to not harming the charmer** (`src/server/rulebook/charmed.ts`,
picks 564 and 565). `charmersNow` says who has someone Charmed by a line
of the story, unless they are proof against the condition as they stand.
The attack (`makeAttack`), the casting (`castOnce`, for a spell the app
rolls an attack roll, a saving throw or damage for) and a feature's
damage (`touch` in `src/server/rulebook/uses.ts`) are refused against
any of them, with the reason: "Walter Brask is Charmed by Sam Calloway,
and cannot attack them." Nothing is written and nothing is spent. The
app's own turn for a fighter (`playTurn` in `src/server/rulebook/fight.ts`)
passes their charmers over when it picks a target; with nobody else
standing its line reads "Walter Brask will not raise a hand against Sam
Calloway." An Opportunity Attack the app would make for them at their
charmer is refused the same way, and the move goes on.

**Nobody gets an Opportunity Attack on someone Invisible** (pick 566;
one line in `src/server/rulebook/tell.ts`, one refusal in `makeAttack`).

**The line says what it ended** (`showsSays`, `breaksSays`; pick 567).
An attack's line carries it with what the blow laid on its target
(`lays`), a casting's with its own notes, a feature's in its words: "Sam
Calloway hits Sarah with Dagger. 5 Piercing damage. Sarah is hurt.
Invisibility ends for Sam Calloway. Charm Person ends on Sarah."

**The casting form** says what the app keeps, as for every spell on the
list, and for these: "It is kept outside a fight too, for as long as it
is held: a new scene ends it, and so does a rest or the story's clock
past its time" (Invisibility); "They make the saving throw with Advantage
while Sam Calloway's side is fighting them. While it lasts the app
refuses their attacks on Sam Calloway, and a spell or feature of theirs
that would harm Sam Calloway" (Charm Person).

**Reading the story** (`lastingNow` in `src/server/rulebook/stance.ts`,
pick 568). R100 read every line after a thing that a line's doings can
end, for the rest of the story. It now stops again: as each scene begins
it looks at what still lasts, reads on whole only while such a thing is
among it, and with nothing lasting leaves everything before unread.

**For a world's own subclass.** `shows` and `allies` are not yet things
a subclass file can say. A feature of one that leaves `charmed` names
its user as the charmer, and its target is held to pick 564 like anyone.

**Not done.** "The Charmed creature is Friendly to you" and "the target
knows it was Charmed by you" are the narrator's to tell, from the spell's
own words. "The charmer has Advantage on any ability check to interact
with you socially" is the "How the moment leans" choice, since a check
names nobody it is made at. Charm Person's Humanoid and Animal
Friendship's Beast are not checked, as Hold Person's Humanoid is not
(R64). "If a creature can somehow see you, you don't gain this benefit
against that creature", and an effect that "requires its target to be
seen", are the player's. Outside a fight an ally's damage does not end a
charm (pick 562). A spell of a minute cast with no fight on still leaves
nothing (Greater Invisibility, pick 560).

Tests: `tests/unit/rulebook-hidden-charmed.test.ts` (58),
`tests/unit/rulebook-fight-called.test.ts` (three more),
`tests/e2e/13-rulebook-hidden-charmed.spec.ts` (2).

## R102. Sanctuary: the ward, the saving throw before an attack, and the attack that goes elsewhere

Sanctuary was a casting that rolled nothing, with its saving throw left
for the player to roll by hand ("It is already cast") each time somebody
struck at the warded one, and what a failure meant left to be told. The
owner: "we start with the rules as rigid as possible then make them lose
not the other way around". Picks 569 to 580. Full worlds only; no new
table and no new kind of line.

**The book.**

- Sanctuary (Bonus Action, 1 minute): "You ward a creature within range.
  Until the spell ends, any creature who targets the warded creature
  with an attack roll or a damaging spell must succeed on a Wisdom
  saving throw or either choose a new target or lose the attack or
  spell. This spell doesn’t protect the warded creature from areas of
  effect. The spell ends if the warded creature makes an attack roll,
  casts a spell, or deals damage."
- Area of Effect: "The descriptions of many spells and other features
  specify that they have an area of effect, which typically has one of
  six shapes." Cone, Cube, Cylinder, Emanation, Line, Sphere.

**The ward** (`src/shared/rulebook-spell-leaves.ts`, 36 spells now; the
new thing a line keeps is `warded` in `src/shared/rulebook-lasting.ts`).
Sanctuary leaves `warded` on whoever it is cast on, or on its caster
when nobody is named, for its minute, with `shows`: it ends when the
warded one attacks, casts a spell or deals damage, as R101's Invisibility
does, and the line that ends it says "Sanctuary ends for Sarah." The
casting's line puts the caster's spell save DC in `amount`. On a card it
reads "warded".

**The saving throw comes first** (`src/server/rulebook/ward.ts`, picks
569 and 570). `wardSave` rolls the Wisdom saving throw of whoever aims,
with everything that counts in a saving throw of theirs against a spell:
their modifier and proficiency, conditions, Bless and Bane, what a class
or a species gives. It is rolled inside the line of the attack or the
spell it is for (`checkFor`), before anything else of that line, so a
failure can be mended like any roll: thrown again with Heroic
Inspiration, the whole attack is made again from the start.

- Succeeded, it is a reason on the line: "Sanctuary on Sarah: a Wisdom
  saving throw of 15 against 14 succeeds, and it goes on."
- Failed, it is the whole line (`turnedAttack`; `DiceRoll.turned`). For
  an attack the line is a saving throw's (`check`), with no attack roll
  in it: "Saving throw for Walter Brask, Wisdom, against: Sanctuary.
  Difficulty: 14. d20 rolled 10, total 10. Failed. Sanctuary keeps
  Walter Brask from striking at Sarah: nothing is done to Sarah." No
  attack roll was made, so nothing an attack roll ends or uses up is
  touched.

**"either choose a new target or lose the attack"**
(`src/shared/rulebook-turn.ts`, picks 571 to 573). The turned line costs
what the attack costs (`spends`). `turnsLeft` keeps what was turned and
from whom (`TurnLeft.turned`) until their next attack, their next spell
or their next turn. `attackCost` gives the same attack, at somebody it
was not turned from, for nothing (`reaimed`): it is made in full, with
the reason "It is the attack that was turned from somebody else, made at
Sam Calloway instead: nothing more of the turn." At the warded one again
it is a new attack at an attack's cost, with a new saving throw. An
attack made for a Reaction (an Opportunity Attack) that is turned is
lost with the Reaction.

**A spell** (`castOnce` in `src/server/rulebook/cast.ts`, picks 574 to
577). A casting the app rolls a spell attack or damage for, aimed at
someone warded, takes the caster's saving throw first, once for each
warded target. Failed, the line is the casting with nothing rolled
(`CastRoll.turned`, on the pattern of R99's spell that fails): "Sam
Calloway casts Fire Bolt at Sarah, and Sanctuary keeps it from them:
nothing is done to Sarah." What it took of the turn and its spell slot
are spent, a spell that was held is let go of where this one would have
been held, and nothing is held. Cast next at somebody it was not turned
from, it is the same casting: no spell slot, nothing more of the turn,
and the level it was cast at. A spell with no attack roll that fills an
area is not turned (`fillsArea`: one of the six shapes, a wall, a square
or a radius in the spell's own words), and neither is a spell that does
no damage.

**The app's own turns** (`playTurn` in `src/server/rulebook/fight.ts`,
pick 578). A fighter the app plays whose attack is turned makes it at
the next of the other side it was not turned from; with nobody else to
strike it is lost, and whatever attacks the turn still holds are tried
again. A spell of theirs that is turned is cast once more at somebody
else.

**The fight's screen** (`src/web/rulebook/FightScreen.tsx`). The line
under "Your turn" says "The attack with Dagger was turned. Attack
somebody else with it, or let it go." (or the spell's name, "Cast it at
somebody else"). The attack is left to press with the action used, and
the spell with no time and no spell slot left for another.

**What counts as their saving throw** (`savedIn`, `rolledIn` in
`src/shared/rulebook-lasting.ts`). A turned line is a saving throw of
whoever aimed, for anything that waits for their next one. A turned
casting still shows its caster (they cast a spell); a turned attack
shows nobody, since no attack roll was made (pick 579).

**Not done.** Outside a fight Sanctuary leaves nothing, as every spell
of a minute (pick 210), and its saving throw can still be rolled by hand
with "It is already cast". A class feature that deals damage with no
attack roll and no spell is not turned (pick 580). A second creature a
swing also catches, for a subclass of the world's own, takes no saving
throw of the attacker's: no attack roll is made at them. A Chain
Warlock's familiar whose attack is turned loses it (R92: it was one of
the Warlock's attacks). The Attack screen outside the fight's screen
does not say beforehand that a saving throw comes first. A spell whose
rays or darts go to several is turned whole by one warded target, not
ray by ray (pick 576). Mirror Image is R103; Command, Ray of
Enfeeblement and Web are next.

Tests: `tests/unit/rulebook-warded.test.ts` (46),
`tests/unit/rulebook-spell-leaves.test.ts` (Sanctuary's sentences),
`tests/e2e/13-rulebook-warded.spec.ts` (2).

## R103. Mirror Image: the duplicates, the d6 for each, and the one that is hit instead

Mirror Image was a casting that rolled nothing and kept nothing: whether
a hit struck a duplicate was the player's to roll and to tell. The owner:
"we start with the rules as rigid as possible then make them lose not
the other way around". Picks 581 to 588. Full worlds only; no new table
and no new kind of line.

**The book.**

- Mirror Image (Action, Self, 1 minute, no Concentration): "Three
  illusory duplicates of yourself appear in your space."
- "Each time a creature hits you with an attack roll during the spell’s
  duration, roll a d6 for each of your remaining duplicates. If any of
  the d6s rolls a 3 or higher, one of the duplicates is hit instead of
  you, and the duplicate is destroyed. The duplicates otherwise ignore
  all other damage and effects. The spell ends when all three duplicates
  are destroyed."
- "A creature is unaffected by this spell if it has the Blinded
  condition, Blindsight, or Truesight."
- Blindsight: "If you have Blindsight, you can see within a specific
  range without relying on physical sight."
- Truesight: "Visual illusions appear transparent to you, and you
  automatically succeed on saving throws against them."
- A Ranger's Feral Senses, level 18: "Your connection to the forces of
  nature grants you Blindsight with a range of 30 feet." A Warlock's
  Witch Sight: "You have Truesight with a range of 30 feet."

**The duplicates** (`src/shared/rulebook-spell-leaves.ts`, 37 spells
now; the new thing a line keeps is `duplicates` in
`src/shared/rulebook-lasting.ts`, with how many in `amount`). The
casting leaves three on its caster for its minute, in a fight. A card
reads "3 duplicates", and the Cast screen says beforehand what the app
keeps: "Sam Calloway has 3 illusory duplicates (an attack roll that hits
them throws a d6 for each, and on a 3 or higher a duplicate is hit
instead and is destroyed) for a minute."

**An attack roll that hits** (`makeAttack` in
`src/server/rulebook/attack.ts`, `src/server/rulebook/image.ts`, picks
581 to 583). As soon as the roll is a hit, and before anything a hit
does, `imageThrow` throws a d6 for each duplicate that is left. They are
the dice of whoever has the duplicates. The words and numbers are in
`src/shared/rulebook-image.ts`.

- A 3 or higher on any of them: a duplicate is hit instead. The line
  keeps the attack roll as it fell and `AttackRoll.image` (the d6s, how
  many are left, the spell), with `hit` false: no damage, no Critical
  Hit, no mastery, nothing the attacker spends on a hit, and nothing a
  miss sets off either (no Graze, no blow that answers being missed).
  The narrator reads: "Attack roll for Walter Brask against Sam
  Calloway, with Fists: d20 rolled 10, plus 5, total 15 against Armor
  Class 12. It strikes a duplicate of Sam Calloway, which is destroyed:
  nothing is done to Sam Calloway." The screens say "Walter Brask hits a
  duplicate of Sam Calloway with Fists."
- Every d6 under 3: the hit is their own, with the d6s among its
  reasons ("None is 3 or higher: the hit is Sam Calloway's own."), and
  it is answered like any hit. Made again for Shield, the same d6s
  stand.
- A roll that misses throws nothing.

**What is left** (`imageKept`, pick 587). The line that destroys a
duplicate gives the rest in the place of what the casting gave
(`gives`, with `passed`, so the minute counts on from the casting), and
the line that destroys the last one ends the spell (`lifts`), saying
"That was the last of the duplicates." An attack's line can now carry
`lifts`.

**A spell** (`castOnce` in `src/server/rulebook/cast.ts`, picks 584 and
585). A spell attack that hits meets the duplicates like a weapon's
(`CastResult.attack.image`). Scorching Ray's rays are settled one after
the other: each that hits throws for the duplicates the rays before it
left, and the casting's line gives what is left once. A spell's half
damage on a miss is not dealt when a duplicate took the ray, and nothing
the spell leaves on a hit is left. A saving throw, an area and Magic
Missile go past the duplicates.

**Who it does nothing against** (`unfooled` in
`src/server/rulebook/image.ts`, pick 586). No d6 is thrown, and the
line says why ("Mirror Image does nothing against Walter Brask, who is
Blinded."), for an attacker the app counts as Blinded, one whose sheet
has the new feature "Blindsight or Truesight" (`true-senses` in
`src/shared/rulebook-features.ts`, twenty-three features now), a Ranger
of level 18 or higher and a Warlock with Witch Sight. A sheet filled
from a stat block has the feature when the stat block's Senses line
names either sense (`featuresFromStatBlock`): 99 of the book's 336 stat
blocks do. The sheet's form has the tick for anyone else.

**The app's own turns** (pick 588). A fighter the app plays strikes at
someone with duplicates as at anyone.

**Not done.** Outside a fight Mirror Image leaves nothing, as every
spell of a minute (pick 210). The app keeps no distances, so a sense
counts whatever its range: a wyrmling's Blindsight of 10 feet as a
Balor's Truesight of 120. A sheet filled from a stat block before this
piece has no "Blindsight or Truesight" until it is filled again or
ticked. The spell True Seeing and the Epic Boon of Truesight are not
kept by the app: tick the feature for whoever has one. The Attack
screen does not say beforehand that the target has duplicates; the
fight's cards do. Command is R104; Ray of Enfeeblement and Web are
next.

Tests: `tests/unit/rulebook-image.test.ts` (33),
`tests/unit/rulebook-spell-leaves.test.ts` (Mirror Image's sentences),
`tests/unit/rulebook-features.test.ts` (the new feature's sentence),
`tests/e2e/13-rulebook-image.spec.ts` (2).

## R104. Command: the word chosen at the casting, and the turn the app holds to it

Command was a saving throw and nothing more: which word was spoken, and
what whoever failed did with their next turn, was the player's to tell.
The owner: "we start with the rules as rigid as possible then make them
lose not the other way around". Picks 589 to 599. Full worlds only; no
new table and no new kind of line.

**The book.**

- Command (Action, 60 feet, Instantaneous): "You speak a one-word
  command to a creature you can see within range. The target must
  succeed on a Wisdom saving throw or follow the command on its next
  turn. Choose the command from these options:"
- "Approach. The target moves toward you by the shortest and most
  direct route, ending its turn if it moves within 5 feet of you."
- "Drop. The target drops whatever it is holding and then ends its
  turn."
- "Flee. The target spends its turn moving away from you by the fastest
  available means."
- "Grovel. The target has the Prone condition and then ends its turn."
- "Halt. On its turn, the target doesn’t move and takes no action or
  Bonus Action."
- "Using a Higher-Level Spell Slot. You can affect one additional
  creature for each spell slot level above 1."
- The Dash action: "When you take the Dash action, you gain extra
  movement for the current turn. The increase equals your Speed after
  applying any modifiers."
- Opportunity Attacks: "You can make an Opportunity Attack when a
  creature that you can see leaves your reach using its action, its
  Bonus Action, its Reaction, or one of its speeds."
- The Attack action: "You can either equip or unequip one weapon when
  you make an attack as part of this action." and "Equipping a weapon
  includes drawing it from a sheath or picking it up."
- The Incapacitated condition: "You can’t take any action, Bonus
  Action, or Reaction."

**The word** (`src/shared/rulebook-command.ts`,
`src/shared/rulebook-spell-leaves.ts`, 38 spells now; picks 589 and
590). The Cast screens ask for it beside the spell slot, in the book's
order: Approach, Drop, Flee, Grovel, Halt. Without one of the five the
spell is not cast ("Say which command Command gives: Approach, Drop,
Flee, Grovel, Halt."), and the screens say beforehand what the app
keeps. One word is for the whole casting: with a higher spell slot,
every target hears the same one. The line says it: "Sam Calloway casts
Command at Walter Brask, with the word Flee."

Whoever fails the Wisdom saving throw has the word on them (the new
thing a line keeps is `commanded` in `src/shared/rulebook-lasting.ts`,
with the word in `word`). It waits until their next turn begins, is on
them for that turn alone, and is gone with it. A card reads "told to
flee next turn" and then "told to flee". Commanded again by the same
caster, the newer word stands.

**The turn it is for** (`src/shared/rulebook-turn.ts`, pick 591). It
holds nothing of theirs but a Reaction, whichever the word: no action,
no Bonus Action, no attack, no spell and no move of their own choosing.
The fight screen shows only "End turn" for someone on the player's
side, with "You were told to halt. End the turn." over it, and anything
asked for all the same is refused with the reason: "Sam Calloway:
Command: they follow the command Halt this turn, and nothing else fits
in it but a Reaction. They do not move, and take no action or Bonus
Action."

**The app does what the word says** (`src/server/rulebook/command.ts`,
called from `src/server/rulebook/fight.ts`; pick 598). Once in that
turn, before it passes: when the app plays the turn of a fighter it
plays, and when the player ends the turn of someone on their side,
their own character too. The line is one of the fight's own, a move
told, with `obeys` on it (`src/shared/rulebook-tell.ts`).

- Halt: "Walter Brask follows Sam Calloway's command to halt: they do
  not move, and take no action or Bonus Action."
- Drop (pick 592): a line says that what they held is on the ground,
  and the turn ends. Nothing is taken off a sheet: by the Attack
  action's own sentence a weapon is picked up again with the next
  attack, so what Drop costs is that turn.
- Grovel: they are Prone until their next turn begins, when getting up
  takes half their Speed as it does for anyone. Someone who cannot be
  made Prone (R94) is not, and the line says why.
- Flee (pick 593): the Dash action and every foot the turn holds, away
  from everyone they stood beside. "Walter Brask follows Sam Calloway's
  command to flee: they spend the turn moving away from Sam Calloway as
  fast as they can, 60 feet with the Dash action." Someone who can take
  no action, Stunned for one, has only their feet: 30 of them, and the
  line leaves the Dash out.
- Approach (pick 594): the app keeps no distances, so the walk is taken
  to bring them within 5 feet of whoever commanded them. They are
  beside the caster after it and beside nobody they stood with before,
  and the turn ends. Within 5 feet already, or with the caster gone
  from the fight, the line says so and the turn ends.
- Whoever they hold in a grapple is let go as they move (pick 595).
  Someone whose Speed is 0, who is held in a grapple, or who has no
  feet left goes nowhere: the line says why, and they do nothing else
  (pick 597).

**The blows as they go** (pick 596). Leaving somebody's reach by one's
own Speed gives them an Opportunity Attack, by a command as by choice.
An enemy beside someone of the player's side who moves away strikes at
once, as it does at any move told (R58), until one of them brings the
runner down. When it is an enemy who moves away, the line has
`moved.ran`, the turn waits, and the fight screen says "Walter Brask
moves out of reach. Strike as they go, or end their turn." with "Strike
at Walter Brask as they run" for whoever they left who has a Reaction
and a melee attack. The blow spends the Reaction; once it is made or
let go, the turn passes. Nobody has an opening at someone who is
Invisible or out of sight, and a familiar is not offered one.

**Who follows nothing** (pick 599). Someone who is down when that turn
comes does nothing, and the word is gone with the turn. Outside a fight
there are no turns: the casting's line says the word and nothing is
kept, as with everything the app counts in turns.

**Beside the rest.** "Take it back" goes to what the player did last:
what a command had an enemy do is not counted as the player's telling.
The narrator is taught nothing new: it reads the lines.

**On a phone.** A spell slot, a word and the Cast button did not fit
side by side: the button was squeezed off the edge. The button now goes
under the two lists when there is no room (`.fight-cast` in
`src/web/styles.css`), for every spell that has both.

**Not done.** The app keeps no distances: Approach always arrives, and
Flee always gets out of reach. A Reaction to an enemy's Opportunity
Attack on a commanded runner is not offered, as with any move told. A
feature that gives the Dash as a Bonus Action is not added to a Flee.
Only the book's five words are taken. Ray of Enfeeblement is R105; Web
is next.

Tests: `tests/unit/rulebook-command.test.ts` (36),
`tests/unit/rulebook-spell-leaves.test.ts` (Command's sentence),
`tests/e2e/13-rulebook-command.spec.ts` (3).

## R105. Ray of Enfeeblement: Strength made worse, a d8 off every damage roll, and the saving throw again

Ray of Enfeeblement was a saving throw and nothing more: the
Disadvantage and the d8 it leaves were the player's to remember at every
roll. The owner: "we start with the rules as rigid as possible then make
them lose not the other way around". Picks 600 to 607. Full worlds only;
no new table and no new kind of line.

**The book.**

- Ray of Enfeeblement (Action, 60 feet, Concentration, up to 1 minute):
  "The target must make a Constitution saving throw. On a successful
  save, the target has Disadvantage on the next attack roll it makes
  until the start of your next turn."
- "On a failed save, the target has Disadvantage on Strength-based D20
  Tests for the duration. During that time, it also subtracts 1d8 from
  all its damage rolls. The target repeats the save at the end of each
  of its turns, ending the spell on a success."
- D20 Test: "D20 Tests encompass the three main d20 rolls of the game:
  ability checks, attack rolls, and saving throws."
- Damage rolls: "If there’s a penalty to the damage, it’s possible to
  deal 0 damage but not negative damage." and "a fixed damage amount
  that doesn’t use a roll".
- Combining spell effects: "the effects of the same spell cast multiple
  times don’t combine."

**What a failed saving throw leaves** (`src/shared/rulebook-spell-leaves.ts`,
39 spells now; the new thing a line keeps is `enfeebled` in
`src/shared/rulebook-lasting.ts`). It lasts the spell's minute of a
fight, for as long as the caster holds the spell. A card reads
"enfeebled, -1d8 damage", and the Cast screens say beforehand what the
app keeps.

- **A roll made with Strength has Disadvantage** (pick 600), with the
  reason in its line: "Ray of Enfeeblement: Disadvantage on a roll made
  with Strength." A Strength check and a Strength saving throw
  (`rollLean` in `src/server/rulebook/lean.ts`, which every check and
  saving throw of the app reads), and an attack roll the app counts as
  made with Strength (`withStrength` in `src/shared/rulebook-hits.ts`,
  as for Reckless Attack: one of the book's weapons by its own ability,
  the better of the two where either may be used, an Unarmed Strike, and
  any other blow by hand). A shot, a spell attack, and a blow a spell
  has them make with another ability are not.
- **A d8 comes off every damage roll of theirs** (picks 601 to 604).
  They throw it, once for each damage roll: once for the whole of a
  blow's damage, the weapon's dice with whatever is added to them
  (`src/server/rulebook/attack.ts`); once for each roll a spell makes,
  one for a spell with a saving throw and one for each ray or dart
  (`src/server/rulebook/cast.ts`); once for a feature's own damage that
  a saving throw halves or avoids, a Dragonborn's breath for one
  (`src/server/rulebook/uses.ts`); and once for a swing that carries on
  into a second target (pick 607). The line says "Ray of Enfeeblement: 1d8 off the
  damage roll, a 3." A Critical Hit doubles the attack's damage dice,
  and the d8 is none of them. The damage can come to 0 and no lower
  (`lessDamage` in `src/shared/rulebook-attack.ts`: the dice stay as
  they fell, and the number goes off what is added). A fixed amount of
  damage with no dice in it is no damage roll, and nothing comes off it.
- **The saving throw again** as each of their turns ends, rolled by the
  app as for Hold Person: a success ends the spell on them.
- The same spell on them from two casters counts once: one d8
  (pick 605).

**What a saving throw that succeeds leaves** (pick 606;
`SpellLeaves.saved`, new). Disadvantage on their next attack roll,
whatever it is made with ("next attack worse" on their card). That roll
uses it up, and unused it is gone when the caster's next turn begins.
It is the casting's and not the spell's hold on them: it does not end
with the caster's Concentration, and a saving throw made again at the
end of a turn leaves none.

**Outside a fight** nothing is kept, as with every spell of a minute
(pick 210).

**Not done.** A feature's damage that is a set amount with no saving
throw, and damage a feature deals back, are not reduced. The Attack
screen does not say beforehand that the attacker is enfeebled; the
fight's cards and the roll's own line do. Breaking free of Entangle and
Ensnaring Strike is R106; Web and the areas that stay are next.

Tests: `tests/unit/rulebook-enfeebled.test.ts` (25),
`tests/unit/rulebook-spell-leaves.test.ts` (the spell's sentences),
`tests/e2e/13-rulebook-enfeebled.spec.ts` (2).

## R106. Held in place by a spell: the check that breaks free, the vines' damage, and a Speed of 0

Entangle and Ensnaring Strike left Restrained and nothing more. The check
that breaks them was the player's to roll, the vines' damage was theirs
to remember as every turn began, an enemy the app played never tried to
get free, and whoever was held still walked up to strike whom they
liked. The owner: "we start with the rules as rigid as possible then make
them lose not the other way around". Picks 608 to 618. Full worlds only;
no new table and no new kind of line.

**The book.**

- Entangle (Action, 90 feet, Concentration, up to 1 minute): "Each
  creature (other than you) in the area when you cast the spell must
  succeed on a Strength saving throw or have the Restrained condition
  until the spell ends. A Restrained creature can take an action to make
  a Strength (Athletics) check against your spell save DC. On a success,
  it frees itself from the grasping plants and is no longer Restrained
  by them."
- Ensnaring Strike (a Bonus Action after a hit with a weapon,
  Concentration, up to 1 minute): "As you hit the target, grasping vines
  appear on it, and it makes a Strength saving throw. A Large or larger
  creature has Advantage on this save. On a failed save, the target has
  the Restrained condition until the spell ends. On a successful save,
  the vines shrivel away, and the spell ends."
- "While Restrained, the target takes 1d6 Piercing damage at the start
  of each of its turns. The target or a creature within reach of it can
  take an action to make a Strength (Athletics) check against your spell
  save DC. On a success, the spell ends."
- "The damage increases by 1d6 for each spell slot level above 1."
- Restrained: "Your Speed is 0 and can’t increase." and "Attack rolls
  against you have Advantage, and your attack rolls have Disadvantage."

**Breaking free** (`src/server/rulebook/breakfree.ts`,
`src/shared/rulebook-breakfree.ts`). The Restrained a casting leaves
keeps the number to break it against (`breaks`, new: the caster's spell
save DC as it was at the casting), and the Cast screens say so
beforehand: "with an action and a Strength (Athletics) check against the
caster's spell save DC to break free".

- **In their own turn, with their action** (pick 608). The fight's
  screen offers whoever is held "Break free of Entangle" beside Attack.
  The app rolls Strength (Athletics) against the number and the line
  says how it went: "Walter Brask strains to break free of Entangle. ...
  Failed. Entangle holds." or "... Succeeded. Walter Brask is free."
  Failed or not, the action is spent.
- **Entangle is broken by whoever it holds, and by nobody for them**
  (pick 609): "A Restrained creature can take an action". A success
  frees them alone. The spell goes on for everyone else it holds, and
  its caster keeps concentrating on it.
- **Ensnaring Strike can be broken by somebody else** (pick 610): "The
  target or a creature within reach of it". Someone on the held one's
  side of the fight is offered "Free Sam Calloway of Ensnaring Strike"
  in their own turn, for their action. The app knows who stands beside
  whom only between enemies, so asking is the player's word that they
  are within reach. Nobody on the other side makes the check for them:
  "Walter Brask fights against Sam Calloway, and frees them of nothing."
- **With Ensnaring Strike a success ends the spell** (pick 611). The
  line says "Ensnaring Strike ends.", and its caster concentrates on it
  no longer.
- A companion that is held tries at its holder's Bonus Action, as it
  gets free of a grip (R82).
- Outside a fight there is no action to take for it, and nothing of a
  spell of a minute is kept there (pick 210): "Walter Brask is not in a
  fight. Outside one, tell it in the story, and a check settles it."

**Ensnaring Strike's vines.**

- **The damage as each of their turns begins** (pick 612; `starts` on
  what the casting left, new). The app rolls it with the caster's dice
  and writes it as a line of its own, right after the line that began
  the turn and before anything they do: "Walter Brask takes 3 Piercing
  damage from Ensnaring Strike", with the reason "Ensnaring Strike: 1d6
  as their turn begins, 3." A spell slot above level 1 adds a d6 for
  each level. It is damage like any other: their Resistance halves it,
  and they make the saving throw to keep a spell they concentrate on.
  What comes off an enfeebled caster's damage rolls comes off this one
  (R105); when nothing is left the line says "It does Walter Brask no
  harm."
- **That line is the app's doing, not the player's** (pick 613; `began`
  on the line, new). "Take it back" passes over it to the line before
  and takes it away with the turn that began. A die of it thrown again
  with Heroic Inspiration makes the same line again, with the same
  damage from the same vines.
- **A Large or larger creature has Advantage on the saving throw**
  (pick 614), with the reason in its line: "Ensnaring Strike: Advantage
  for a Large or larger creature." Their size is read as for a Grapple
  (R82): the sheet's, and Large for a Goliath in their Large Form.
- **A saving throw that succeeds ends the spell at once** (pick 615;
  `over` on the casting, new). The line says "Ensnaring Strike takes no
  hold, and ends." Nobody concentrates on it, the Bonus Action and the
  spell slot are spent all the same, and a spell its caster held before
  is let go of as with any casting that needs Concentration.

**A Speed of 0** (`src/server/rulebook/attack.ts`). Nobody whose Speed
is 0 walks up to strike.

- **A blow by hand is for whoever is within their reach already**
  (pick 616). In a fight, in their own turn, a melee attack at anybody
  else is refused before anything is rolled or spent: "Walter Brask's
  Speed is 0, and Sam Calloway is not within their reach. Within reach:
  Sarah." Who is within reach is what the fight's cards show: whoever
  struck them or was struck by them by hand, and whoever a move told to
  the narrator brought beside them (R58). It holds for every Speed of 0,
  whatever made it so: Restrained, a grip, or the turn Haste costs when
  it ends. Someone who cannot act at all is told that first.
- **What still reaches** (pick 617). A shot and a spell are not refused.
  Neither is a blow made with "Within 5 feet of the target" unticked on
  the Attack screen, which the fight's screen has under "Cover, range
  and the rest": that is the player's word for a weapon that strikes
  from farther off. An Opportunity Attack and a blow struck back answer
  somebody who is there. Outside a fight nobody's place is kept, and
  nothing is refused.

**An enemy the app plays** (pick 618; `playTurn` in
`src/server/rulebook/fight.ts`) holds to the same. With a Speed of 0 and
somebody within reach it strikes that one, whoever else it was after.
With nobody within reach it uses what reaches, a ranged attack on its
sheet or a spell. With nothing that reaches, its action goes to the
check that breaks what holds it. With none of that the line says "Walter
Brask cannot move, and nobody is within their reach.", and its turn
passes.

**Not done.** An enemy the app plays does not spend its action to free
a friend of Ensnaring Strike, and does not throw a weapon it holds at
somebody out of reach. A spell with a range of touch is not
refused for a caster who cannot move. Once the vines' line stands after
a turn that passed, a die of the line before it cannot be thrown again,
as with a Death Saving Throw made as a turn begins. Entangle's Difficult
Terrain, and anyone who walks into the plants after the casting, are
R111. Web is R107.

Tests: `tests/unit/rulebook-breakfree.test.ts` (37),
`tests/unit/rulebook-spell-leaves.test.ts` (the spells' sentences),
`tests/e2e/13-rulebook-breakfree.spec.ts` (3).

## R107. Web: who stands in the webs, the saving throw as a turn begins there, and the way out

Web rolled a Dexterity saving throw at the casting and kept nothing.
That somebody was Restrained, the saving throw of every turn that began
in the webs, the check that breaks free and the feet the webs cost were
all the player's to remember. The owner: "we start with the rules as
rigid as possible then make them lose not the other way around". Picks
619 to 632. Full worlds only; no new table and no new kind of line.

**The book.**

- Web (Action, 60 feet, Concentration, up to 1 hour): "You conjure a
  mass of sticky webbing at a point within range. The webs fill a
  20-foot Cube there for the duration. The webs are Difficult Terrain,
  and the area within them is Lightly Obscured."
- "The first time a creature enters the webs on a turn or starts its
  turn there, it must succeed on a Dexterity saving throw or have the
  Restrained condition while in the webs or until it breaks free."
- "A creature Restrained by the webs can take an action to make a
  Strength (Athletics) check against your spell save DC. If it succeeds,
  it is no longer Restrained."
- Difficult Terrain: "If a space is Difficult Terrain, every foot of
  movement in that space costs 1 extra foot. For example, moving 5 feet
  through Difficult Terrain costs 10 feet of movement."
- Opportunity Attacks: "You can make an Opportunity Attack when a
  creature that you can see leaves your reach using its action, its
  Bonus Action, its Reaction, or one of its speeds." and "The attack
  occurs right before the creature leaves your reach."
- Restrained: "Your Speed is 0 and can’t increase."

**Who stands in the webs** (`src/shared/rulebook-area.ts`,
`src/server/rulebook/cast.ts`). The app has no map, so a casting says
who is in the Cube, and a line of the fight keeps that they are
(`within`, new) until they get out or the spell ends.

- **In a fight nobody makes the saving throw at the casting** (pick
  619). The spell asks for it of whoever "enters the webs on a turn or
  starts its turn there", and being there when they appear is neither.
  Whoever the caster names stands in the webs. The line says "Sam
  Calloway and Sarah stand in the webs: a Dexterity saving throw as each
  of their turns begins there.", and each of their cards says "in the
  webs". The Cast screens say it before the casting: "In a fight nobody
  makes the saving throw at the casting. Whoever it is cast around
  stands in the webs while Web is held, and makes a Dexterity saving
  throw as each of their turns begins there. On a failed one they are
  Restrained while they are there, until an action and a Strength
  (Athletics) check against the caster's spell save DC breaks them free.
  Getting out takes 20 feet of movement."
- **Cast around nobody** (pick 620), the line says "Nobody stands in the
  webs.", and their caster does not stand in them either. The spell is
  held all the same.
- **The saving throw is not asked for by hand in a fight.** Asking the
  app to roll the saving throw of a Web that is cast already is refused:
  "The app rolls Web's saving throw itself, as the turn of whoever
  stands in the webs begins."
- **Outside a fight** (pick 621) there are no turns to begin. The
  Dexterity saving throw is rolled at the casting as before, and nothing
  is kept.
- **When Web ends**, by its caster letting go of it or losing
  Concentration, nobody stands in the webs and nobody is held by them.

**As a turn begins there** (`src/server/rulebook/area.ts`, called from
`turnBegins`, R106).

- **The app rolls the Dexterity saving throw** (pick 622) against the
  caster's spell save DC as it was at the casting. It is a line of its
  own, after the line that began the turn and before anything they do:
  "Saving throw for Walter Brask, Dexterity, against: Web, as their turn
  begins in the webs." A failure leaves them Restrained by Web, with the
  number to break free against, and the line says so under its dice:
  "Walter Brask is Restrained in the webs, until an action and a
  Strength (Athletics) check breaks them free." After a success it says
  "Nothing holds Walter Brask, who stands in the webs still."
- **Every turn that begins there** (pick 623). Whoever succeeded makes
  it again as their next turn begins in the webs. Whoever the webs hold
  already makes none: "or until it breaks free" is the only way out of
  that.
- It is a saving throw against a spell: Magic Resistance gives
  Advantage on it. Somebody who cannot be Restrained (R94) has nothing
  to roll for. A companion makes its own as the turn it acts in begins.
- **That line is the app's doing** (pick 624; `began`, R106). "Take it
  back" passes over it. Its die thrown again with Heroic Inspiration
  makes the same line again with what the new roll leaves: a failure
  that becomes a success leaves nothing on them, and the other way
  round they are Restrained.

**Breaking free** (pick 625; R106). The fight's screen offers whoever
the webs hold "Break free of Web" beside Attack: their action, and
Strength (Athletics) against the spell save DC. Only they can make it
for themselves. A success takes the Restrained off and nothing else:
they stand in the webs still, and if their turn ends there the saving
throw is theirs again as the next one begins.

**Getting out** (`leaveArea` in `src/server/rulebook/area.ts`, through
the address that breaks free: `does: "leave"`).

- **It costs 20 feet of movement** (pick 626). "The webs fill a 20-foot
  Cube": from its middle it is 10 feet to the edge, and "every foot of
  movement in that space costs 1 extra foot". With no map the app takes
  that longest way for everyone. In their own turn the fight's screen
  offers "Leave the webs" beside Attack, and the line says "Sam Calloway
  gets out of the webs: 20 feet of movement, since every foot there
  costs 1 extra." They stand in the webs no longer, and their next turn
  begins with no saving throw.
- **Whoever the webs hold goes nowhere** (pick 627): "Your Speed is 0
  and can’t increase." The button waits ("They cannot move now"), and
  asked anyway the app says "Restrained: Sarah cannot move, and stays in
  the webs. An action and a Strength (Athletics) check break free." Free
  of the hold, the feet of the same turn take them out.
- **With too few feet left, the Dash action** (pick 628). "Getting out
  of the webs takes 20 feet of movement (every foot there costs 1
  extra), and Sarah has 15 left this turn. The Dash action gives more."
  The screen then offers "Dash out of the webs", which spends their
  action as well: "Sarah gets out of the webs with the Dash action: 20
  feet of movement, since every foot there costs 1 extra." Where the
  Dash action is not enough either, the app says only how far they get,
  and they stay. With feet enough the action is never taken.
- **Whoever they walk away from strikes as they go** (pick 629). An
  enemy who stands within their reach, can act and has a Reaction makes
  an Opportunity Attack, "right before the creature leaves your reach":
  "Sarah makes for the edge of the webs.", then the attack, then the
  line that says they are out. Brought down by that blow, they do not
  get out: "Sarah is brought down before they get out." The feet are
  spent either way. As at any other move, nobody strikes at someone who
  took the Disengage action or whom they cannot see. All of it is the
  one thing the player did, and "Take it back" takes all of it off.
- Somebody who holds another in a grip lets go first: "dragging somebody
  through the webs costs more than the app counts."
- It is for their own turn, for whoever stands there, and for the
  player's side: "It is not their turn yet.", "Sam Calloway stands in no
  spell's area that the app keeps.", "Walter Brask is not on the
  player's side: the app plays their turn." A companion that stands in
  the webs is offered its own way out in its holder's turn, with its own
  feet.

**From inside the webs.**

- **Nobody walks up to strike** (pick 630; `src/server/rulebook/attack.ts`).
  The app does not know how far through the webs a walk goes, so a blow
  by hand is for whoever is within their reach already, as with a Speed
  of 0 (R106). At anybody else it is refused before anything is rolled
  or spent: "Sarah stands in the webs, and Walter Brask is not within
  their reach. Get out first ("Leave the webs", 20 feet of movement), or
  use a shot, a spell or a weapon that strikes from farther off". A
  shot and a spell still reach, and so does a blow with "Within 5 feet
  of the target" unticked.
- **A move told to the narrator waits** (pick 631;
  `src/server/rulebook/tell.ts`): "Sam Calloway stands in the webs,
  where every foot of movement costs 1 extra. Get out first: "Leave the
  webs" on the fight's screen takes 20 feet of movement." Out of them, a
  told move is counted by the feet the turn has left, as any other.

**A fighter the app plays** (pick 632; `walksOut`, and `playTurn` in
`src/server/rulebook/fight.ts`).

- Free to move, with nobody of the other side within their reach, they
  get out first and then do what they would have done: walk up and
  strike.
- With somebody within their reach who can act, they strike from where
  they stand and stay in the webs. So nobody is ever left to make an
  Opportunity Attack in a turn the app plays, and no such turn has to
  wait for the player.
- Held by the webs with nothing that reaches anybody, their action goes
  to the check (R106). Free again, they get out with the feet of the
  same turn.
- Too slow to walk out, and with nothing that reaches, they run out
  with the Dash action. With something to shoot with they shoot from
  inside instead. With neither, the line says "Walter Brask does not get
  out of the webs this turn, and nobody is within their reach."
- Their way out is the app's doing: "Take it back" goes to what the
  player did before it.

**Not done.** Grease is R108, and walking into the webs after the
casting is R109; the other areas that stay are next. Fire: "The webs are flammable. Any 5-foot Cube of webs
exposed to fire burns away in 1 round, dealing 2d4 Fire damage to any
creature that starts its turn in the fire." Lightly Obscured: "You have
Disadvantage on Wisdom (Perception) checks to see something in a Lightly
Obscured space." Webs that are not anchored: "the web collapses on
itself, and the spell ends at the start of your next turn." Somebody
pushed, dragged or carried out of the webs stands in them still, and so
does somebody a Command (R104) makes run or approach. A Web
cast outside a fight, or before one begins, leaves nobody in it when the
fight starts. A fighter the app plays with an enemy within reach never
leaves, and the companion of one is not walked out. Once the saving
throw's line stands after a turn that passed, a die of the line before
it cannot be thrown again, as with the vines (R106).

Tests: `tests/unit/rulebook-webs.test.ts` (47),
`tests/unit/rulebook-spell-leaves.test.ts` (Web's sentences),
`tests/e2e/13-rulebook-webs.spec.ts` (3).

## R108. Grease: who stands in the grease, and the saving throw again as a turn ends there

Grease rolled its Dexterity saving throw at the casting, left whoever
failed Prone, and kept nothing more. That the grease stays for a minute,
the saving throw of every turn that ends in it and the feet it costs to
get out were the player's to remember. The owner: "we start with the
rules as rigid as possible then make them lose not the other way
around". Picks 633 to 640. Full worlds only; no new table and no new
kind of line.

**The book.**

- Grease (Action, 60 feet, 1 minute, no Concentration): "Nonflammable
  grease covers the ground in a 10-foot square centered on a point
  within range and turns it into Difficult Terrain for the duration."
- "When the grease appears, each creature standing in its area must
  succeed on a Dexterity saving throw or have the Prone condition. A
  creature that enters the area or ends its turn there must also succeed
  on that save or fall Prone."
- Difficult Terrain: "If a space is Difficult Terrain, every foot of
  movement in that space costs 1 extra foot. For example, moving 5 feet
  through Difficult Terrain costs 10 feet of movement."
- Prone: "Your only movement options are to crawl or to spend an amount
  of movement equal to half your Speed (round down) to right yourself
  and thereby end the condition. If your Speed is 0, you can’t right
  yourself."

**Who stands in the grease** (`src/shared/rulebook-spell-leaves.ts`,
`src/server/rulebook/cast.ts`). It is Web's way of keeping an area
(R107) with two things added: an area can ask its saving throw as a turn
ends there instead of as it begins (`enters.when: "end"`), and a spell
can say where everyone it was cast around stands, beside what its saving
throw leaves on them (`stands`).

- **Everybody it is cast around makes the saving throw as the grease
  appears, and stands in it whatever that came to** (pick 633). A
  failure leaves them Prone, as before. In a fight the line then says
  "Walter Brask and Sarah stand in the grease: a Dexterity saving throw
  as each of their turns ends there.", and each of their cards says "in
  the grease". The Cast screens say it before the casting: "On a failed
  saving throw: The target is Prone until their next turn begins.
  Whoever it is cast around stands in the grease for a minute, and makes
  the Dexterity saving throw again as each of their turns ends there.
  Getting out takes 10 feet of movement."
- **It lasts its minute, and nobody holds it** (pick 634). Grease asks
  no Concentration, so it does not end when its caster holds another
  spell or loses their hold on one. Ten rounds on, as its caster's turn
  comes round, nobody stands in it any more.
- **The saving throw is not asked for by hand in a fight.** Asking the
  app to roll the saving throw of a Grease that is cast already is
  refused: "The app rolls Grease's saving throw itself, as the turn of
  whoever stands in the grease ends."
- **Outside a fight** there are no turns to end. The saving throw is
  rolled at the casting as before, and nothing is kept.

**As a turn ends there** (`areaEnds` in `src/server/rulebook/area.ts`,
called from `savesAtTurnEnd`, R97).

- **The app rolls the Dexterity saving throw again before the turn
  passes** (pick 635), against the caster's spell save DC as it was at
  the casting: "Saving throw for Sarah, Dexterity, against: Grease, as
  their turn ends in the grease." A failure leaves them Prone, and the
  line says so under its dice: "Sarah is Prone in the grease." After a
  success it says "Sarah keeps their feet in the grease."
- **Getting up is the app's, as with any Prone it keeps** (pick 369). As
  their next turn begins they right themselves for half their Speed,
  and what is left of it still gets them out: with a Speed of 30, 15
  feet to get up and 10 of the other 15 to leave.
- **Every turn that ends there** (pick 636), for as long as they stay.
  Nobody makes one as a turn begins: that is Web's. Whoever got out
  makes none, and neither does its caster, who was not named.
- It is a saving throw against a spell: Magic Resistance gives
  Advantage on it. Somebody who cannot be Prone (R94) has nothing to
  roll for. Somebody who lies dying there fails it without a roll, as
  any Dexterity saving throw: "Unconscious: this saving throw fails
  without a roll." A companion makes its own as the turn it acts in
  ends.
- **It is a saving throw of the turn's end like any other the app
  rolls** (pick 637; `due`, R97). "Take it back" takes the turn's end
  back first, and when the turn passes again the saving throw that
  stands is not rolled a second time. Its die thrown again with Heroic
  Inspiration makes the same line again with what the new roll leaves.

**Getting out** (`leaveArea`, R107).

- **It costs 10 feet of movement** (pick 638). "a 10-foot square
  centered on a point": from its middle it is 5 feet to the edge, and
  "every foot of movement in that space costs 1 extra foot". With no map
  the app takes that longest way for everyone. In their own turn the
  fight's screen offers "Leave the grease" beside Attack, and the line
  says "Sarah gets out of the grease: 10 feet of movement, since every
  foot there costs 1 extra." They stand in the grease no longer, and
  their turn ends with no saving throw.
- Everything else is as with the webs: the Dash action where the feet do
  not reach, an Opportunity Attack from whoever they walk away from, a
  grip let go of first, and a companion's own way out in its holder's
  turn.
- **Whoever cannot move stays** and is told why. The grease itself holds
  nobody, so no check is named unless something a check ends holds them:
  "Grappled: Sarah cannot move, and stays in the grease." Held by a Web
  as well: "Restrained: Sarah cannot move, and stays in the grease. An
  action and a Strength (Athletics) check break free."

**From inside the grease** (pick 639; R107). Nobody walks up to strike:
"Sarah stands in the grease, and Walter Brask is not within their reach.
Get out first ("Leave the grease", 10 feet of movement), or use a shot,
a spell or a weapon that strikes from farther off". A move told to the
narrator waits: "Sam Calloway stands in the grease, where every foot of
movement costs 1 extra. Get out first: "Leave the grease" on the fight's
screen takes 10 feet of movement."

**A fighter the app plays** (pick 640; `walksOut`, R107). Prone from the
casting, they get up as their turn begins, get out for 10 feet, walk up
and strike, and make no saving throw as that turn ends. With somebody
within their reach who can act they strike from where they stand, stay,
and make the saving throw as the turn ends.

**Not done.** Walking into the grease after the casting, "A creature
that enters the area": with no map nobody is taken to walk into it, and
a blow by hand at somebody in it is struck from its edge (R109). Grease
cast where nobody stands:
the app has no map to keep an empty square on, so the casting asks for
somebody ("Say who Grease is cast at."). Somebody pushed, dragged,
carried or commanded out of the grease stands in it still. A Grease cast
outside a fight, or before one begins, leaves nobody in it when the
fight starts. A fighter the app plays with an enemy within reach never
leaves, and the companion of one is not walked out. Crawling: the app
has everyone get up as their turn begins, so nobody crawls out Prone.

Tests: `tests/unit/rulebook-grease.test.ts` (28),
`tests/unit/rulebook-spell-leaves.test.ts` (Grease's sentences),
`tests/e2e/13-rulebook-grease.spec.ts` (3).

## R109. Walking into an area that stays: a blow by hand at somebody in the webs

Web (R107) and Grease (R108) kept whoever they were cast around in them,
and nobody else: somebody who walked up to strike a person in the webs
stayed outside them and made no saving throw. The owner: "we start with
the rules as rigid as possible then make them lose not the other way
around". Picks 641 to 648. Full worlds only; no new table and no new
kind of line.

**The book.**

- Web: "The first time a creature enters the webs on a turn or starts
  its turn there, it must succeed on a Dexterity saving throw or have
  the Restrained condition while in the webs or until it breaks free."
- Web: "The webs fill a 20-foot Cube there for the duration. The webs
  are Difficult Terrain, and the area within them is Lightly Obscured."
- Grease: "A creature that enters the area or ends its turn there must
  also succeed on that save or fall Prone."
- Difficult Terrain: "If a space is Difficult Terrain, every foot of
  movement in that space costs 1 extra foot."
- "A melee attack allows you to attack a target within your reach."
- Reach: "A Reach weapon adds 5 feet to your reach when you attack with
  it, as well as when determining your reach for Opportunity Attacks
  with it."
- Restrained: "Your Speed is 0 and can’t increase." and "Attack rolls
  against you have Advantage, and your attack rolls have Disadvantage."

**When somebody enters** (pick 641; `goesIn` in
`src/server/rulebook/attack.ts`, `walkIn` and `waysIn` in
`src/server/rulebook/area.ts`). The app keeps no map. The one time it
knows somebody walks is when they walk up to strike, so that is when
they enter: a blow by hand, in their own turn, at somebody who stands in
a spell's area and is not beside them already. A shot, a spell, a blow
said to strike from farther off, an Opportunity Attack and a blow
struck back take nobody anywhere, as before.

**How far in** (pick 642; `walkInFeet`, `reachFeet` in
`src/shared/rulebook-area.ts`). Whoever stands inside is taken to stand
where getting out costs what the app charges for it (R107, R108): twice
the way to the edge, since every foot there costs 1 extra. The way in
to within reach of them is that way less the reach, doubled the same.

- **The webs, with a blow that reaches 5 feet: 10 feet of movement.**
  The edge is 10 feet from the middle of a 20-foot Cube, 5 of them are
  the reach, and the other 5 cost double.
- **A weapon that reaches 10 feet strikes from the edge**, and takes
  nobody in. How far a blow reaches is read from its line on the sheet
  ("reach 10 ft."), and is 5 feet where the sheet says nothing.
- **The grease is struck from its edge by any blow by hand.** "a
  10-foot square centered on a point": its edge is 5 feet from its
  middle. Nobody walks into the grease to strike, and nobody makes its
  saving throw for striking somebody in it.

**Going in** (pick 643). The line says "Sarah goes into the webs after
Walter Brask: 10 feet of movement, since every foot there costs 1
extra." The feet come off their turn, their card says "in the webs",
and they stand beside whoever they came for. From then on the webs ask
of them what they ask of anyone in them: the saving throw as each of
their turns begins there, "Leave the webs" to get out (10 feet for
them, who stand a step inside), and nothing once the spell ends.

**The saving throw, at once** (pick 644; `areaSave` with `entering`).
"Saving throw for Sarah, Dexterity, against: Web, as they enter the
webs.", against the caster's spell save DC as it was at the casting.

- **After a success the blow is struck in the same press**: "Nothing
  holds Sarah, who stands in the webs now." The way in, the saving
  throw and the blow are one thing they did, and "Take it back" takes
  all three.
- **A failure holds them, and the press ends there**: "Sarah is
  Restrained in the webs, until an action and a Strength (Athletics)
  check breaks them free." and "Sarah has not struck yet." Nothing of
  their turn went but the feet. The blow is still theirs to choose:
  they can throw the die again with Heroic Inspiration, break free with
  their action (R106), or strike all the same from where the webs hold
  them, within reach now and with Disadvantage. "Take it back" takes
  the way in and its saving throw off together.
- **The first time on a turn** (pick 645; `savedThisTurn`). Whoever
  began the turn in the webs and made the saving throw then, got out
  and goes in again makes no second one in that turn. Neither does
  whoever went in, got out and goes in again. They pay the feet each
  time.

**What keeps them out** (pick 646). Nothing is written and nothing is
spent when:

- **the feet do not reach**: "Walter Brask stands in the webs, and going
  in after them takes 10 feet of movement (every foot there costs 1
  extra). Sarah has 5 left this turn. A shot, a spell or a weapon that
  strikes from farther off still reaches."
- **they hold somebody in a grip**: "Sarah holds Sam Calloway. Let go
  first: dragging somebody through the webs costs more than the app
  counts."
- **the turn no longer holds the blow.** Nobody goes in for an attack
  the app then refuses: with the action spent, the attack says so as it
  always did, and they stay outside.
- **the attack is refused for another reason after the way in**, such
  as a two-handed weapon with a Shield on: the way in and its saving
  throw are undone with it.
- From inside an area nobody walks up to strike, as before (R107): they
  get out first.

**A companion** (pick 647). It goes in with its own feet in its
holder's turn, at the word that has it strike, makes its own saving
throw, and stands in the webs itself.

**A fighter the app plays** (pick 648; `playTurn` in
`src/server/rulebook/fight.ts`).

- **It leaves somebody it would have to go in for alone while somebody
  else can be reached without it**, and strikes that one.
- **With everybody it fights in the webs it goes in after one of them**
  and makes the saving throw like anyone, in webs of its own casting
  too. Held by a failure, it strikes all the same, with Disadvantage.
- Its way in is the app's doing: "Take it back" goes to what the player
  did before it.

**Not done.** A Grapple or a Shove at somebody inside an area, a spell
cast by touch at them, and a move told to the narrator toward them:
none takes anybody in. Somebody pushed, dragged or carried into an area
is not taken to stand in it. An area deeper than one step past the
reach, where a failed saving throw would stop them short of whoever
they came for: there is no such area yet. The Dash action is not
offered for the way in. Two people in the same area are still not taken
to be within each other's reach. A fighter the app plays whose first
attack is by hand goes in when everybody stands inside, where shooting
from outside would serve it better. The fight's screen gives no warning
before a press takes somebody in; "Take it back" undoes it. The other
areas that stay: Moonbeam is R112; Spirit Guardians and Stinking Cloud
are next.

Tests: `tests/unit/rulebook-walk-in.test.ts` (32),
`tests/e2e/13-rulebook-walk-in.spec.ts` (4).

## R110. A world's own backgrounds, brought in and saved as files

The rule book this app carries prints four backgrounds and says a game
can have others. A world can now have its own, as it can have its own
subclasses (R63): each is a file, read as numbers and words and never
run. The app ships none, and the tests' are made up.

**What a file holds** (`src/shared/rulebook-background.ts`). A name and a
few words about it, the three abilities it raises among, two skills, one
tool or a kind of tool to choose from, the things and gold of its
equipment and the gold in place of them, and its Origin feat. The feat is
one of the rule book's by name, or one of the file's own, written with the
words a subclass's features are written with. Those of its rules have ids
that begin with "feat-", so they never meet a subclass's.

**Where it counts.** `backgroundEntry` puts one in the shape the book's
have, so the steps, the sheet, the starting equipment and a new level read
it like any other. A sheet keeps only its id. `playedSheet` works in what
its feat gives at every reading, so nothing of it is ever saved on a sheet
and a file brought in again changes everybody who has it.

**What a feat of its own can do, new with this.**

- Dice of 1 thrown again, once, for a healer's spells or for an Unarmed
  Strike's damage. The new roll stands.
- A use that wears out a thing they carry after so many, and one that
  heals with a Hit Point Die of whoever it is used on.
- Heroic Inspiration for those they rest with.
- A thing made with a tool they have, gone when their next Long Rest ends.
- A better Unarmed Strike, and another weapon of the body.
- One choice of up to three skills or tools.
- A sentence for the narrator, for what only the story can hold.

A subclass's file can use the first four as well.

**Picks.**

- **An id that is there already is replaced** (pick 660), as with
  subclasses. A file that is wrong stops all that were brought in with it.
- **One taken out of the world** (pick 661) leaves scores, skills and
  tools on the sheets that had it. Its feat stops until it is back.
- **Heart after a rest goes out by itself** (pick 662;
  `src/server/rulebook/rest.ts`): to those who rested with them and have
  none, in the order the rest names them, up to the number allowed. The
  one who plays gets none. With their belongings written down, the
  instrument has to be among them.
- **Heroic Inspiration given** (pick 663) is held by anybody with a
  sheet of a class, and only one at a time, as the book says.
- **Something made for a day** (pick 664) is made at any time between two
  Long Rests, once. It leaves its maker's belongings when their next Long
  Rest ends. Handed to somebody else before that, it is not followed.
- **What wears out** (pick 665) is counted by kind. With two of the same
  thing the second begins when the first is used up. With nothing written
  down of what they carry, nothing is asked for.
- **The better Unarmed Strike counts** (pick 666): a Monk's own when its
  die is larger, the feat's when that is.
- **"Same as above" in starting equipment** (pick 667) is the tool that
  was chosen, by its name, for the book's backgrounds too.

**Not done.** A Human's extra Origin feat and a Warlock's Lessons of the
First Ones offer the rule book's feats only, not those of a world's files.
There is no screen to write a background in: a file is made outside the
app.

Tests: `tests/unit/rulebook-background.test.ts` (12),
`tests/e2e/44-own-backgrounds.spec.ts` (2).

## R111. Entangle's plants: Difficult Terrain for whoever it is cast around

Entangle rolled its Strength saving throw, left whoever failed
Restrained with the check that breaks free (R106), and kept nothing of
the plants themselves. Whoever made the saving throw, or broke free,
walked off as if the ground were bare. The owner: "we start with the
rules as rigid as possible then make them lose not the other way
around". Picks 649 to 656. Full worlds only; no new table and no new
kind of line.

**The book.**

- Entangle (Action, 90 feet, Concentration, up to 1 minute): "Grasping
  plants sprout from the ground in a 20-foot square within range. For
  the duration, these plants turn the ground in the area into Difficult
  Terrain. They disappear when the spell ends."
- "Each creature (other than you) in the area when you cast the spell
  must succeed on a Strength saving throw or have the Restrained
  condition until the spell ends."
- "On a success, it frees itself from the grasping plants and is no
  longer Restrained by them."
- Difficult Terrain: "If a space is Difficult Terrain, every foot of
  movement in that space costs 1 extra foot."

**Who stands in the plants** (`src/shared/rulebook-spell-leaves.ts`,
`src/server/rulebook/cast.ts`). It is Grease's way of keeping an area
(R108, `stands`) with nothing asked of whoever stays in it.

- **Everybody it is cast around makes the saving throw as before, and
  stands in the plants whatever it came to** (pick 649). With no map the
  casting says who is in the square: whoever the caster names. In a
  fight the line says "Sam Calloway and Sarah stand in the plants, where
  every foot of movement costs 1 extra.", and each of their cards says
  "in the plants". Its caster stands outside them: "Each creature (other
  than you)".
- **While Entangle is held** (pick 650). The plants "disappear when the
  spell ends": when its caster holds another spell or loses their hold
  on this one, nobody stands in them any more, and nobody is Restrained
  by them. A minute on they are gone all the same.
- **No saving throw again** (pick 651). The spell asks one "when you
  cast the spell", and none of whoever enters the plants or stays in
  them. The app rolls none as a turn begins or ends there.
- The Cast screens say it before the casting, after what a failed
  saving throw leaves: "Whoever it is cast around stands in the plants
  while Entangle is held, where every foot of movement costs 1 extra.
  Getting out takes 20 feet of movement."
- **Outside a fight** the saving throw is made at the casting as
  before, and nothing is kept.

**Getting out** (`leaveArea`, R107).

- **It costs 20 feet of movement** (pick 652). "a 20-foot square": from
  its middle it is 10 feet to the edge, and "every foot of movement in
  that space costs 1 extra foot". In their own turn the fight's screen
  offers "Leave the plants" beside Attack, and the line says "Sarah gets
  out of the plants: 20 feet of movement, since every foot there costs
  1 extra."
- **Whoever the plants hold goes nowhere**: "Restrained: Sarah cannot
  move, and stays in the plants. An action and a Strength (Athletics)
  check break free."
- **Free of their hold, they stand in the plants still** (pick 653).
  The check takes their action, and the feet of the same turn then take
  them out.
- Everything else is as with the webs: the Dash action where the feet
  do not reach, an Opportunity Attack from whoever they walk away from,
  a grip let go of first, and a companion's own way out.

**From inside the plants** (pick 654; R107). Nobody walks up to strike:
"Sarah stands in the plants, and Walter Brask is not within their reach.
Get out first ("Leave the plants", 20 feet of movement), or use a shot,
a spell or a weapon that strikes from farther off". A move told to the
narrator waits until they are out.

**Going in after somebody** (pick 655; R109). A blow by hand that
reaches 5 feet, at somebody who stands in the plants, takes whoever
strikes it in for 10 feet of movement: "Sarah goes into the plants after
Walter Brask: 10 feet of movement, since every foot there costs 1
extra." No saving throw is asked on the way in, and the blow falls in
the same press. They stand in the plants from then on, a step inside:
10 feet take them out again. A weapon that reaches 10 feet, a shot and a
spell reach from outside.

**A fighter the app plays** (pick 656; `walksOut`, R107). Free of the
plants' hold, they get out for 20 feet, walk up and strike. Held, with
nobody within their reach and nothing that reaches, their action goes to
the check (R106), and free again they get out with the feet of the same
turn. With somebody within their reach they strike from where they
stand, and stay.

**Not done.** Entangle cast where nobody stands: the app has no map to
keep an empty square on, so plants nobody was named in hold nobody
later. Somebody pushed, dragged, carried or commanded out of the plants
stands in them still, and somebody pushed into them does not. An
Entangle cast outside a fight, or before one begins, leaves nobody in
the plants when the fight starts. Two people in the plants are not taken
to be within each other's reach. A fighter the app plays with an enemy
within reach never leaves, and the companion of one is not walked out.

Tests: `tests/unit/rulebook-entangle.test.ts` (21),
`tests/unit/rulebook-breakfree.test.ts` and
`tests/unit/rulebook-spell-leaves.test.ts` (Entangle's sentences),
`tests/e2e/13-rulebook-entangle.spec.ts` (3).

## R112. Moonbeam: the saving throw and its damage as a turn ends in the beam, and the beam's move

Moonbeam rolled its Constitution saving throw and its damage once, at
the casting, and kept nothing of the beam. Every saving throw after
that, for whoever ended a turn in it and whoever it was moved onto, was
left to be rolled by hand, with the damage after it. The owner: "we
start with the rules as rigid as possible then make them lose not the
other way around". Picks 731 to 743. Full worlds only; no new table and
no new kind of line.

**The book.**

- Moonbeam (Action, 120 feet, Concentration, up to 1 minute): "A silvery
  beam of pale light shines down in a 5-foot-radius, 40-foot-high
  Cylinder centered on a point within range. Until the spell ends, Dim
  Light fills the Cylinder, and you can take a Magic action on later
  turns to move the Cylinder up to 60 feet."
- "When the Cylinder appears, each creature in it makes a Constitution
  saving throw. On a failed save, a creature takes 2d10 Radiant damage"
- "On a successful save, a creature takes half as much damage only. A
  creature also makes this save when the spell's area moves into its
  space and when it enters the spell's area or ends its turn there. A
  creature makes this save only once per turn."
- "The damage increases by 1d10 for each spell slot level above 2."
- Half damage: "Many saving throw effects deal half damage (round down)
  to a target when the target succeeds on the saving throw."

**Who stands in the beam** (`src/shared/rulebook-spell-leaves.ts`,
`src/server/rulebook/cast.ts`). It is Grease's way of keeping an area
(R108, `stands` with `enters`), with damage for its saving throw.

- **Everybody it is cast around makes the saving throw for its damage as
  before, and stands in the beam whatever that came to** (pick 731).
  With no map the casting says who is in the Cylinder: whoever the
  caster names. In a fight the line says "Sarah and Walter Brask stand
  in the beam: a Constitution saving throw as each of their turns ends
  there.", and each of their cards says "in the beam". Its caster stands
  outside it unless they name themselves.
- **While Moonbeam is held.** When its caster holds another spell or
  loses their hold on this one, nobody stands in the beam any more. A
  minute on it is gone all the same.
- The Cast screens say it before the casting: "Whoever it is cast around
  stands in the beam while Moonbeam is held, and makes the Constitution
  saving throw again as each of their turns ends there, for the spell's
  damage again or half of it on a success. Getting out takes 5 feet of
  movement. On a later turn, casting Moonbeam again from the fight's
  screen moves the beam for a Magic action: it is on whoever is pressed
  then, and whoever it moves onto makes the saving throw."
- **Outside a fight** the saving throw is made at the casting as before,
  nothing is kept, and the spell is rolled again by hand as before.

**As a turn ends there** (`areaEnds`, `areaHurt` in
`src/server/rulebook/area.ts`).

- **The app rolls the saving throw and the damage, before the turn
  passes** (pick 732): "Moonbeam, as their turn ends in the beam". A
  failed saving throw deals the 2d10, a successful one half of them,
  rounded down.
- **One line holds both** (pick 733). The line of the saving throw
  carries the damage, how they stand after it, and the saving throw for
  a spell they hold: "Moonbeam: 2d10 Radiant damage, 3 + 8 = 11, and
  half of it after a saving throw that succeeded: 5." and "Sarah takes 5
  Radiant damage from Moonbeam and is hurt." So "Take it back" takes
  both back together, and a die thrown again with Heroic Inspiration
  makes the same line again: the dice of the damage stand, and a saving
  throw that now succeeds halves them. Whatever else makes a failed
  saving throw again goes the same road (`checkAgain`).
- **The dice are its caster's** (pick 734): a d10 more for each level of
  the spell slot it was cast with, and Ray of Enfeeblement's d8 off
  (R105) while its caster is enfeebled. What a class adds to one damage
  roll of a spell at its casting is not added here.
- **What they resist counts** as with any damage: Resistance halves what
  gets through, Immunity lets none through, and the line says which.
- **The damage is its caster's doing** (pick 735): what lasts on
  somebody until its caster or their side damages them ends with it.
- **"only once per turn"** (pick 736). Whoever made the saving throw
  already in the turn that is on, at the casting or for the beam's move,
  makes none as that turn ends. In practice that is a caster who brought
  the beam down on themselves.
- **"enters the spell's area"** (pick 737). With no map nobody walks
  into the beam by themselves. A blow by hand reaches somebody in it
  from its edge, since it is 5 feet from its middle to its edge and a
  blow reaches 5 feet: nobody goes in to strike (R109 asks 0 feet).

**Getting out** (`leaveArea`, R107).

- **It costs 5 feet of movement** (pick 738): "a 5-foot-radius"
  Cylinder, and the beam is no Difficult Terrain, so a foot costs a
  foot. The fight's screen offers "Leave the beam" beside Attack, and
  the line says "Sarah gets out of the beam: 5 feet of movement."
- **From inside** nobody walks up to strike, and a move told to the
  narrator waits: 'Sam Calloway stands in the beam. Get out first:
  "Leave the beam" on the fight's screen takes 5 feet of movement.'
- An area that is no Difficult Terrain is new (`flat` on what stands):
  its lines leave out "every foot there costs 1 extra", and going in
  would cost a foot for a foot.

**Moving the beam** (`steers` in `SPELL_LEAVES`, `castOnce`).

- **Rolled again in a fight, the spell is the move** (pick 739). Until
  now an area that stays could not be rolled again in a fight. Under
  Cast on the fight's screen a held Moonbeam says "Move it" and the
  button "Move Moonbeam"; the Cast screen's tick says "It is already
  cast: move it". It takes the Magic action and no spell slot.
- **"on later turns"** (pick 740): not in the turn it was cast in. 'Sam
  Calloway cast Moonbeam this turn, and the beam moves "on later turns".
  Wait for their next turn.'
- **It is on whoever is named then** (pick 741). Whoever it moves onto
  makes the saving throw for its damage and stands in it. Whoever it was
  on already and is named again stays, and makes no saving throw for the
  move: the area did not move "into its space". Whoever is not named
  stands in it no more. The line says "The beam moves onto Callum Reyes.
  Walter Brask stands in it no more.", and the narrator's line begins
  "Spell. Sam Calloway moves Moonbeam, cast before." With no map
  everybody in the fight is taken to be within the 60 feet.
- A move that names nobody new is refused and costs nothing: "The beam
  is on Sarah already. Say who it moves onto."

**A fighter the app plays** (pick 742; `walksOut`, R107). With nobody
within their reach they get out for 5 feet, walk up and strike, and make
no saving throw as that turn ends. With somebody within their reach they
strike from where they stand, and make it.

**Before the casting** (pick 743). `effectOf` reads the spell's own
words for the casting as before; what the beam asks later is in
`SPELL_LEAVES.Moonbeam`, held against the same sentences by
`tests/unit/rulebook-spell-leaves.test.ts`.

**For other threads.** New optional fields, none of them a new kind of
line: `enters.hurts` (`count`, `sides`, `kind`, `half`) and
`enters.once` on what stands in an area, `flat` beside `out`,
`steers` on a spell's view, `steered` on a casting, and `check.due.by`
read by `dealtBy`. A line with `check` can now carry `book`, `stood`
and `held` at its top, as a line of damage does: whatever reads Hit
Points from the lines reads them there already.

**Not done.** What the beam does to somebody shape-shifted came with R292.
The beam brought down or moved where nobody stands: the app has no map
to keep an empty Cylinder on. Somebody pushed, dragged or carried into
or out of the beam. A Moonbeam cast outside a fight, or before one
begins, leaves nobody in the beam when the fight starts. A caster the
app plays never moves its beam, and a fighter the app plays with an
enemy within reach stays in it. Spirit Guardians, which moves with its
caster and asks no saving throw at the casting, is R113.

Tests: `tests/unit/rulebook-moonbeam.test.ts` (40),
`tests/unit/rulebook-spell-leaves.test.ts` (Moonbeam's sentences),
`tests/e2e/13-rulebook-moonbeam.spec.ts` (3).

## R113. Spirit Guardians: the spirits around their caster, half a Speed in them, and the saving throw for whoever comes in

Spirit Guardians rolled its Wisdom saving throw and its 3d8 once, at the
casting, as a burst would, and kept nothing. The halved Speed, the
saving throw as a turn ends in the spirits and the one for whoever comes
into them were left to be worked out by hand. The owner: "we start with
the rules as rigid as possible then make them lose not the other way
around". Picks 744 to 758. Full worlds only; no new table and no new
kind of line.

**The book.**

- Spirit Guardians (Action, Self, Concentration, up to 10 minutes):
  "Protective spirits flit around you in a 15-foot Emanation for the
  duration."
- "When you cast this spell, you can designate creatures to be
  unaffected by it. Any other creature's Speed is halved in the
  Emanation, and whenever the Emanation enters a creature's space and
  whenever a creature enters the Emanation or ends its turn there, the
  creature must make a Wisdom saving throw. On a failed save, the
  creature takes 3d8 Radiant damage (if you are good or neutral) or 3d8
  Necrotic damage (if you are evil). On a successful save, the creature
  takes half as much damage. A creature makes this save only once per
  turn."
- "The damage increases by 1d8 for each spell slot level above 3."
- An Emanation: "An Emanation moves with the creature or object that is
  its origin unless it is an instantaneous or a stationary effect."
- "An Emanation's origin (creature or object) isn't included in the area
  of effect unless its creator decides otherwise."
- Round down: "Whenever you divide or multiply a number in the game,
  round down if you end up with a fraction, even if the fraction is
  one-half or greater."

**The casting** (`src/shared/rulebook-spell-leaves.ts`,
`src/server/rulebook/cast.ts`). It is Web's way of keeping an area
(R107: nobody rolls at the casting), with Moonbeam's damage for its
saving throw (R112), around its caster.

- **In a fight nobody makes the saving throw as it is cast** (pick 744).
  The spell names three moments: the Emanation entering a creature's
  space, a creature entering the Emanation, and a creature ending its
  turn there. The casting is none of them, and its text has no sentence
  like Moonbeam's "When the Cylinder appears, each creature in it makes
  a Constitution saving throw." This is a reading of the book, checked
  against how the spell's older wording was ruled, and the owner has not
  confirmed it.
- **Whoever it is cast around stands in the spirits** (pick 745). With
  no map the casting says who is in the Emanation: whoever the caster
  names. "you can designate creatures to be unaffected by it" is
  everybody who is not named. The line says "Walter Brask stands in the
  spirits: a Wisdom saving throw as each of their turns ends there." and
  "Their Speed is halved there.", and each of their cards says "in the
  spirits".
- **The spirits are around their caster** (pick 746): `emanates`, a new
  `what` of something that lasts on somebody, kept on the casting's line
  like the rest. It holds what the spirits ask of whoever comes in
  later. Their caster is not in them, keeps their Speed and makes no
  saving throw; their card says "with the spirits around them".
- **Half their Speed** (pick 747). Whoever stands in the spirits has
  half their Speed for as long as they stand there, rounded down: 15 of
  30, 12 of 25. A turn's feet are counted from it. On the way a mistake
  in the halving was mended: half of a Speed of 25 came to 13. Slow and
  the Speed a Monk's Stunning Strike halves round down now too.
- **While Spirit Guardians is held.** When its caster holds another
  spell or loses their hold on this one, the spirits are gone from
  everybody, with what they did to Speed. The app keeps them for the
  fight they were cast in.
- The Cast screens say it before the casting: "In a fight nobody makes
  the saving throw at the casting. Whoever it is cast around stands in
  the spirits while Spirit Guardians is held, with their Speed halved,
  and makes a Wisdom saving throw as each of their turns ends there, for
  the spell's damage or half of it on a success. Whoever is not pressed
  is spared. The spirits move with their caster: an enemy who comes at
  the caster or at somebody in the spirits with a blow by hand, and an
  enemy the caster walks up to, makes the saving throw at once and
  stands in the spirits too, once in a turn at most. Getting out takes
  15 feet of movement."
- Rolled again by hand in a fight it is refused: "The app rolls Spirit
  Guardians' saving throw itself, as the turn of whoever stands in the
  spirits ends."
- **Outside a fight** the saving throw and its damage are rolled at the
  casting as before, and nothing is kept.

**As a turn ends there** (pick 748; `areaEnds`, `areaHurt`, R112). The
app rolls the saving throw and the damage in one line before the turn
passes: "Spirit Guardians, as their turn ends in the spirits". A failed
saving throw deals the 3d8, a successful one half of them, rounded down,
with a d8 more for each level of the spell slot above 3. What they
resist counts, the damage is its caster's doing, "Take it back" takes
the line back whole, and a die thrown again with Heroic Inspiration
makes the same line again.

**Coming into the spirits** (`walkIn`, R109).

- **An enemy who walks up to strike their caster goes in** (pick 749):
  15 feet for a blow that reaches 5 feet, 10 for one that reaches 10, a
  foot for a foot. That is the Emanation's 15 feet and the last step to
  its caster, less the reach of the blow. The line says "Sarah goes into
  the spirits after Walter Brask: 15 feet of movement." They stand in
  the spirits from then on, with half their Speed, and make the saving
  throw at once: "Spirit Guardians, as they come into the spirits".
- **The damage stops nobody** (pick 750). In the webs a failed saving
  throw stops the blow, because it holds them. Here the blow they went
  in for is struck in the same asking, unless the damage put them down.
- **"only once per turn"** (pick 751). Whoever made it on the way in
  makes none as that turn ends, and makes it as their next turn ends
  there.
- **Somebody else who stands in the spirits** is come at the same way,
  for 5 feet less (pick 752).
- **Their caster's own side is spared** (pick 753). With nobody to ask
  each time, the caster is taken to have designated their own side of
  the fight: they walk up to the caster, and to whoever stands in the
  spirits, for nothing.
- A shot or a spell from outside takes nobody in. With too few feet left
  nothing is rolled: "Walter Brask stands in the spirits, and going in
  after them takes 15 feet of movement. Sam Calloway has 10 left this
  turn. A shot, a spell or a weapon that strikes from farther off still
  reaches."

**The spirits come over somebody** (pick 754; `comesOver` in
`src/server/rulebook/area.ts`). "whenever the Emanation enters a
creature's space": their caster walks up to strike an enemy who stands
outside them with a blow by hand. The line says "Sam Calloway closes
with Callum Reyes, who is in the spirits now." That one stands in the
spirits with half their Speed and makes the saving throw at once, before
the blow. It was their caster's turn, so as their own turn ends in the
spirits they make it again. Damage that puts them down leaves the blow
unstruck and the action unspent. The lines are one thing done, and "Take
it back" takes them together. An enemy who stood beside the caster
already and was not named at the casting stays as the caster left them.

**From inside** (pick 755; `reachInside`). The spirits are 15 feet about
their caster, so their caster and whoever else stands in them are a few
steps away: a blow by hand reaches them without getting out. Somebody
outside is not: 'Sam Calloway stands in the spirits, and Callum Reyes is
not within their reach. Get out first ("Leave the spirits", 15 feet of
movement), or use a shot, a spell or a weapon that strikes from farther
off', and the line goes on to say how. Whoever cannot move, or stands in
the webs as well, walks up to nobody.

**Getting out** (pick 756; `leaveArea`, R107). It costs 15 feet of
movement, a foot for a foot, or what they walked in for. "Leave the
spirits" stands beside Attack on the fight's screen. Half of a Speed of
30 is just enough; half of 25 is not, and the button says "Dash out of
the spirits". Outside them their Speed is whole again. Whoever they walk
away from may strike as they go.

**A fighter the app plays** (pick 757). Outside the spirits they leave
their caster alone while somebody else can be reached without going in,
and go in after the caster when nobody else is left. Inside, they strike
the caster or whoever else they reach rather than getting out. A caster
the app plays who has the spell casts it around whoever they go for, and
brings the spirits over whoever they walk up to after that.

**Radiant** (pick 758). The app keeps no alignment, so the spirits deal
Radiant damage.

**For other threads.** `emanates` is a new `what` among what lasts on
somebody, and `around` a new optional field on a `within`; neither is a
new kind of line. `check.dealer` says whose doing the damage of a saving
throw made on the way in is, and `dealtBy` reads it. `tell.into` is also
on the line of the spirits coming over somebody. `entersLabel` takes a
second argument. On the way in, a failed saving throw stops the blow
only where it leaves something on them or puts them down.

**Not done.** Necrotic damage for an evil caster, and how the spirits
look. Their caster walking away from whoever stands in the spirits: with
no map they stay in them until they get out. Somebody pushed, dragged or
carried into or out of them. An enemy who only walks close to the caster
without striking. Enemies designated one by one. A saving throw made on
the way in, or as the spirits come over somebody, is followed by the
blow, so it is not offered a die thrown again. A fight that begins while
the spell is already held has no spirits until it is cast again.
Stinking Cloud is R114.

Tests: `tests/unit/rulebook-spirit-guardians.test.ts` (47),
`tests/unit/rulebook-spell-leaves.test.ts` (its sentences),
`tests/e2e/13-rulebook-spirit-guardians.spec.ts` (3).

## R114. Stinking Cloud: the saving throw as a turn begins in the cloud, and a turn with no action and no Bonus Action

Stinking Cloud rolled its Constitution saving throw once, at the
casting, and kept nothing: who stood in the cloud, the saving throw of
each turn that begins there and the turn a failed one takes away were
left to be worked out by hand. The owner: "we start with the rules as
rigid as possible then make them lose not the other way around". Picks
759 to 769. Full worlds only; no new table and no new kind of line.

**The book.**

- Stinking Cloud (Action, 90 feet, Concentration, up to 1 minute): "You
  create a 20-foot-radius Sphere of yellow, nauseating gas centered on a
  point within range. The cloud is Heavily Obscured."
- "Each creature that starts its turn in the Sphere must succeed on a
  Constitution saving throw or have the Poisoned condition until the end
  of the current turn. While Poisoned in this way, the creature can't
  take an action or a Bonus Action."
- Poisoned: "You have Disadvantage on attack rolls and ability checks."
- Incapacitated, which the cloud's sentence stops short of: "You can't
  take any action, Bonus Action, or Reaction."
- A Sphere: "The effect that creates a Sphere specifies the distance it
  extends as the radius of the Sphere."
- Concentration: "The creator can end Concentration at any time (no
  action required)."

**The casting** (`src/shared/rulebook-spell-leaves.ts`,
`src/server/rulebook/cast.ts`). It is Web's way of keeping an area
(R107).

- **In a fight nobody makes the saving throw as it is cast** (pick 759).
  The spell asks it of "Each creature that starts its turn in the
  Sphere", and of nobody else.
- **Whoever it is cast around stands in the cloud** (pick 760). With no
  map the casting says who is in the Sphere: whoever the caster names,
  friend or enemy, and the caster too if they are named. The line says
  "Walter Brask and Callum Reyes stand in the cloud: a Constitution
  saving throw as each of their turns begins there.", and each of their
  cards says "in the cloud". Nobody is slower for it: the gas is no
  Difficult Terrain.
- **While Stinking Cloud is held.** When its caster holds another spell
  or lets go of this one, the cloud is gone from everybody, with what it
  left on them.
- **For its minute, and no longer.** "A round represents about 6 seconds
  in the game world.", and a minute is ten of them (pick 197): ten rounds
  on, as its caster's turn comes round, the cloud is gone and asks
  nothing more.
- The Cast screens say it before the casting: "In a fight nobody makes
  the saving throw at the casting. Whoever it is cast around stands in
  the cloud while Stinking Cloud is held, and makes a Constitution
  saving throw as each of their turns begins there. On a failed one they
  are Poisoned until that turn ends, and can take no action and no Bonus
  Action in it; their move is theirs still. Coming into the cloud asks
  no saving throw. Getting out takes 20 feet of movement."
- Rolled again by hand in a fight it is refused: "The app rolls Stinking
  Cloud's saving throw itself, as the turn of whoever stands in the
  cloud begins."
- **Outside a fight** the saving throw is rolled at the casting as
  before, and nothing is kept: there is no turn for it to take.

**As a turn begins there** (pick 761; `areaBegins` in
`src/server/rulebook/area.ts`). The app rolls the saving throw as it
hands the turn over: "Stinking Cloud, as their turn begins in the
cloud", against the caster's spell save DC.

- **A failed one** leaves them Poisoned until that turn ends, and the
  line says "Walter Brask is Poisoned until this turn ends, and can take
  no action and no Bonus Action in it. Their move is theirs still."
  Their card says "poisoned" and "no action, no Bonus Action".
- **A successful one** leaves nothing: "The cloud does nothing to Walter
  Brask this turn. They stand in it still." Whoever stays makes it again
  as their next turn begins there.
- It is a saving throw against a spell, to avoid the Poisoned condition:
  a Dwarf has Advantage on it, and so does whoever has Magic Resistance.
- **Whoever cannot be Poisoned makes none** (pick 762). Nothing of it
  would take hold of them, and what rides on the poisoning does not
  either: "While Poisoned in this way".
- "Take it back" does not stop at the saving throw, and a die thrown
  again with Heroic Inspiration makes the same line again, with what it
  leaves or gives back.

**A turn with no action and no Bonus Action** (pick 763;
`src/shared/rulebook-turn.ts`). `no-action` is a new `what` of something
that lasts on somebody, given with the Poisoned and gone with it.

- The turn holds no attack, no spell that takes an action or a Bonus
  Action, no Dash, and none of the strikes a Bonus Action would give.
  Asked for, each is refused with the reason: "Stinking Cloud: they can
  take no action and no Bonus Action this turn. Their move is theirs
  still."
- **Their move stays, and so does their Reaction** (pick 764). The
  cloud's sentence names an action and a Bonus Action, where
  Incapacitated names a Reaction too, and it says nothing of Speed.
- Poisoned, they have Disadvantage on an ability check made in that
  turn.
- **What rides on the poisoning goes with it** (pick 765). When
  something ends the Poisoned condition before the turn is over, the
  turn is whole again.
- The fight's screen says "No action this turn. You can still move.",
  lists "Action none" and "Bonus Action none" in what the turn has left,
  and under it "Stinking Cloud: no action and no Bonus Action this
  turn". Attack is greyed out; "Leave the cloud" and "End turn" are not.

**Coming into the cloud** (pick 766; `walkIn`, R109). It asks no saving
throw: the spell has no word for whoever enters, where Web has. Whoever
walks up to strike somebody in the cloud with a blow by hand goes in for
15 feet, or 10 with a reach of 10 feet, a foot for a foot: "Sarah goes
into the cloud after Walter Brask: 15 feet of movement." They stand in
the cloud from then on, and make the saving throw as their next turn
begins there. A shot or a spell from outside takes nobody in.

**The minute is the spell's** (pick 769; `joins` in
`src/shared/rulebook-lasting.ts`). Whoever comes into an area of a
minute after it was made has what is left of that minute, not a minute
of their own: the cloud is gone for everybody at once. The line that
takes them in names whom they came in beside, and theirs ends when that
one's would have. The same holds now for Entangle's plants and Grease,
and for a Moonbeam that is moved onto somebody new while somebody stood
in it: moved, it is the same spell still.

**Getting out** (pick 767; `leaveArea`, R107). It is 20 feet from the
middle of a 20-foot-radius Sphere to its edge, and with no map the app
takes the longest way for everyone: 20 feet of movement, a foot for a
foot, or what they walked in for. "Leave the cloud" stands beside Attack
on the fight's screen. Whoever failed is Poisoned still when they are
out, and has no action until that turn ends: the spell says "until the
end of the current turn", not while they are in the cloud. With too few
feet the Dash action is no help to them, since it is an action. Whoever
they walk away from may strike as they go.

**A fighter the app plays** (pick 768). With nobody they fight within
their reach they get out with their move, as out of the webs, whether
they failed or not. With somebody there they stay. Whoever failed does
nothing more, and the line says why: "Walter Brask does nothing more.
Stinking Cloud: they can take no action and no Bonus Action this turn.
Their move is theirs still." A caster the app plays does not cast it by
itself: it casts what deals damage or heals. Cast for them from the
fight's screen, it is played the same.

**For other threads.** `no-action` is a new `what` among what lasts on
somebody, and `enters.begins` a new optional field on a `within`:
neither is a new kind of line. `TurnLeft.none` says a turn holds no
action and no Bonus Action, and by what; `limitWhy` and `limitMissing`
know it. The lift of a way out names `what: "within"` where something
the area left lasts "until the end of the current turn", so that it
stays on them. `areaSave` reads what rides on what from the spell as it
is written. `joins` is a new optional field on a `within` of a minute:
the person they came in beside, whose round theirs takes.

**Not done.** "The cloud is Heavily Obscured": nobody was harder to see
or to hit for standing in it until R116, which holds to it. A strong
wind that disperses the cloud: its caster stops concentrating, or the
narrator is told. A stat block's own Immunity to the Poisoned condition
is read since R115: a Skeleton makes no saving throw in the cloud.
Somebody pushed, dragged or carried into or out of the cloud. A fight
that begins while the spell is already held has no cloud until it is
cast again. (Since R204 its caster holds it no longer once its minute is
over, and a Moonbeam that was moved while nobody stood in it is over with
the minute of its casting.) Sleet Storm and Spike Growth are next.

Tests: `tests/unit/rulebook-stinking-cloud.test.ts` (36),
`tests/unit/rulebook-moonbeam.test.ts` (a moved beam's minute),
`tests/unit/rulebook-spell-leaves.test.ts` (its sentences),
`tests/e2e/13-rulebook-stinking-cloud.spec.ts` (3).

## R115. A stat block's Immunity to conditions

A sheet filled from a stat block kept the damage types it has Immunity
to and passed over the conditions on the same line: a Skeleton made the
saving throw against a Stinking Cloud and was Poisoned, a Gray Ooze was
knocked Prone and Grappled. The owner: "we start with the rules as rigid
as possible then make them lose not the other way around". Picks 770 to
781. Full worlds only; no new table and no new kind of line.

**The book.**

- Immunity: "If you have Immunity to a damage type or a condition, it
  doesn't affect you in any way."
- A stat block's Immunities: "This entry lists the monster's Immunities,
  if any. If the monster has damage and condition Immunities, the damage
  types are listed before the conditions."
- The Skeleton's and the Zombie's line is "Poison; Exhaustion, Poisoned":
  Poison is a damage type, Poisoned a condition.
- Topple: "On a failed save, the creature has the Prone condition."
- An Unarmed Strike that grapples: "The target must succeed on a Strength
  or Dexterity saving throw (it chooses which), or it has the Grappled
  condition."
- One that shoves: "or you either push it 5 feet away or cause it to have
  the Prone condition".
- Wild Shape: "Your game statistics are replaced by the Beast's stat
  block".

99 of the book's 336 stat blocks have Immunity to at least one
condition: Poisoned 69, Charmed 50, Exhaustion 46, Frightened 46,
Paralyzed 35, Petrified 30, Prone 22, Restrained 21, Grappled 20,
Deafened 14, Unconscious 13, Stunned 10, Blinded 7, Incapacitated 1.

**On the sheet** (pick 770; `Vitals.proof` in
`src/shared/rulebook-full.ts`). A sheet's vitals keep the conditions
that never take hold of them, by key, among the book's fifteen and in
the book's order. Its words say "Conditions that never take hold:
Exhaustion, Poisoned." after what they resist and are vulnerable to.

- **A stat block brings its own** (pick 771; `readConditions`). The line
  is read whole: the damage types as before, and every other word of it
  as a condition, with a semicolon between the two or, where a stat block
  has no damage type there, without one. A test reads all 336 lines and
  finds no word that is neither.
- **One named with a proviso is left out, and a note says which.** Two
  stat blocks have one: the Archmage's "Charmed (with Mind Blank)" and
  the Vampire Familiar's "Charmed (except from its vampire master)". The
  note: "The rule book gives Vampire Familiar an Immunity that depends on
  something else (“Charmed (except from its vampire master)”). This sheet
  leaves it out: tick it under “Conditions that never take hold” when it
  holds."
- **By hand** (pick 781). The sheet's form has a tick box for each of
  the fifteen under "Damage and conditions they shrug off, or damage
  that hurts them more", for a creature of the world's own.
- **In a Beast's form the Beast's own count, and none of the Druid's**
  (pick 780; `shapedSheet`): the stat block replaces their game
  statistics.

**It is their own, always** (pick 772; `sheetProof`, `proofNow` in
`src/server/rulebook/proof.ts`). It joins what a class and a spell keep
off somebody (R94), with no "while": whatever would leave the condition
on them leaves nothing, and says "Walter Brask cannot be Poisoned:
Immunity." Exhaustion is a thing one has: "Walter Brask cannot have
Exhaustion: Immunity."

- **A card that names it is not given them**, by the player, the
  narrator or a rule, in a fight or out of one. One they carry from
  before the sheet said so counts for no roll.
- **A spell** (pick 773) makes its attack roll or asks its saving throw
  all the same, since the roll decides its damage and whatever else it
  does, and leaves the condition out. What rides on the condition goes
  with it: whoever cannot be Charmed is not Incapacitated by Hypnotic
  Pattern either. The sentence is in the line's short words, without
  "Dice" being opened (`cast.off`, a new optional field of a casting's
  line).
- **An area that asks a saving throw as a turn begins or ends** (pick
  774) asks none of whoever nothing of it would take hold of: a Skeleton
  in a Stinking Cloud, something that cannot be Restrained in a Web. They
  stand in it still.
- **Topple asks no saving throw** (pick 775): the saving throw decides
  only whether they fall. The blow's line says "Topple: Walter Brask
  cannot be Prone: Immunity."
- **Grapple and Shove** (pick 776; `src/server/rulebook/grapple.ts`). The
  Unarmed Strike is made and spent, and no saving throw is asked: "Sam
  Calloway grabs at Walter Brask. Walter Brask cannot be Grappled:
  Immunity.", "Sam Calloway shoves at Walter Brask, to bring them down.
  Walter Brask cannot be Prone: Immunity." A shove that drives them 5
  feet away is no condition, and is rolled as before.
- **A stat block's grab or knock-down** (pick 777; `layOn` in
  `src/server/rulebook/attack.ts`) says the sentence in place of what it
  would have done. A grab that also restrains holds whoever cannot be
  Restrained without that; whoever cannot be Grappled is not held at all.
- **A world's own subclass** (pick 778): what its blow would leave on
  somebody is left out the same way, and the feature's line says why.

**The net** (pick 779; `takingHold` in `src/shared/rulebook-proof.ts`).
Each line above leaves the condition out itself. For a line that did
not, the app reads what lasts on somebody through one net: a condition
their own sheet keeps off them counts for nothing, and neither does what
rides on it (a turn without an action on a poisoning, one thing a turn
on a fear). The server's rolls, a turn's limits and the fight's screen
all read through it, so no part of the app counts what another passes
over.

**For other threads.** `vitals.proof` is a new optional field of a
sheet. `keptOff(world, storyId, personId, key)` answers what keeps a
condition off somebody now, whatever its source, and `keptOffWhy` the
sentence for it: ask before a line gives a condition, and say the
sentence in the line. `turnsLeft` takes an optional second argument, the
conditions a sheet keeps off somebody. `cast.off` holds a casting's
refusals apart from `cast.own`, which has them too.

**Not done.** A sheet filled from a stat block before this piece has
none until it is filled again or ticked: a sheet does not keep which
stat block it came from. The two provisos are the player's to tick.
Petrified and Exhaustion are left on somebody only as cards, which are
refused; no line of a fight gives them. Whoever has Immunity to
Unconscious and drops to 0 Hit Points is treated as before. A fighter
the app plays does not choose its targets by what they are immune to.

Tests: `tests/unit/rulebook-immunity.test.ts` (29),
`tests/unit/rulebook-full.test.ts` (the Skeleton's words),
`tests/e2e/13-rulebook-immunity.spec.ts` (2),
`tests/e2e/13-rulebook-full.spec.ts` (the Skeleton's sheet).

## R116. A Heavily Obscured area: nobody sees who stands in the fog, and whoever stands in it sees nobody

Stinking Cloud's cloud (R114) made nobody harder to see or to hit, and
neither Fog Cloud nor Darkness left anything in a fight: the spell was
cast, a line said so, and every roll after it was made as in the open.
The owner: "we start with the rules as rigid as possible then make them
lose not the other way around". Picks 782 to 795. Full worlds only; no
new table and no new kind of line.

**The book.**

- Heavily Obscured: "You have the Blinded condition while trying to see
  something in a Heavily Obscured space."
- Obscured areas: "A Heavily Obscured area—such as an area with
  Darkness, heavy fog, or dense foliage—is opaque."
- Fog Cloud: "You create a 20-foot-radius Sphere of fog centered on a
  point within range. The Sphere is Heavily Obscured." With a higher
  spell slot: "The fog's radius increases by 20 feet for each spell slot
  level above 1."
- Stinking Cloud: "The cloud is Heavily Obscured."
- Darkness, the spell: "For the duration, magical Darkness spreads from a
  point within range and fills a 15-foot-radius Sphere." Darkness, the
  word: "An area of Darkness is Heavily Obscured."
- Unseen attackers and targets: "When you make an attack roll against a
  target you can't see, you have Disadvantage on the roll." "When a
  creature can't see you, you have Advantage on attack rolls against it."
- Both at once: "If circumstances cause a roll to have both Advantage and
  Disadvantage, the roll has neither of them, and you roll one d20."
- Opportunity Attacks: "You can make an Opportunity Attack when a
  creature that you can see leaves your reach".
- Ranged attacks in close combat: "you have Disadvantage on the roll if
  you are within 5 feet of an enemy who can see you and doesn't have the
  Incapacitated condition".
- Uncanny Dodge: "When an attacker that you can see hits you with an
  attack roll, you can take a Reaction to halve the attack's damage
  against you".
- Cutting Words: "When a creature that you can see within 60 feet of
  yourself makes a damage roll or succeeds on an ability check or attack
  roll".
- Blindsight: "Within that range, you can see anything that isn't behind
  Total Cover even if you have the Blinded condition or are in Darkness."
- Truesight: "You can see in normal and magical Darkness."
- Devil's Sight: "You can see normally in Dim Light and Darkness—both
  magical and nonmagical—within 120 feet of yourself."
- Immunity: "If you have Immunity to a damage type or a condition, it
  doesn't affect you in any way."

82 of the book's 336 stat blocks have Blindsight: to 10 feet 21, to 30
feet 23, to 60 feet 34, to 120 feet 4. 17 have Truesight, and none has
both. 7 have Immunity to the Blinded condition, and three of those have
no Blindsight (Death Dog, Ettin, Hydra).

**Who sees whom** (pick 782; `unseenIn` in
`src/shared/rulebook-sight.ts`, `unseenNow` in
`src/server/rulebook/sight.ts`). The area is opaque, so the app takes it
both ways: nobody sees whoever stands in it, from inside it or from
outside, and whoever stands in it sees nobody, inside it or outside. One
function answers for every place below, and nothing is stored: who
stands in an area is read from what the casting's line left on them.

**Fog Cloud and Darkness are areas now** (pick 783;
`src/shared/rulebook-spell-leaves.ts`). Cast in a fight, each is cast
around whoever is named, its caster among them if they say so, and
around nobody if nobody is named. Whoever it is cast around stands in it
("in the fog", "in the darkness" on their card) while the spell is held.
Neither asks a saving throw, and neither is Difficult Terrain: getting
out takes 20 feet of movement from the fog and 15 from the darkness
("Leave the fog"). A blow by hand at somebody in it takes the attacker
in after them first, as it does for every area (R112).

- **A higher spell slot makes the fog wider** (pick 784; `outMore`, a
  new optional field of what a spell leaves): 20 feet more to walk out
  for each spell slot level above the first.
- **Stinking Cloud's cloud hides the same way** (pick 785), beside its
  saving throw. That closes the gap R114 left.
- **The form says it before the spell is cast** (`hiddenKeeps`), and the
  casting's line says it under "Dice": "The fog is Heavily Obscured:
  nobody sees who stands in it, and whoever stands in it sees nobody."

**An attack roll** (pick 786; `planAttack`, with `unseenTarget` and
`unseenAttacker` among what it is told). Against a target its maker
cannot see: Disadvantage, "Sarah cannot see Walter Brask in the fog:
Disadvantage." Against one who cannot see its maker: Advantage, "Walter
Brask cannot see Sarah from inside the fog: Advantage." A weapon's, an
Unarmed Strike's and a spell's attack roll alike, the player's side's
and the app's. In fog both are usually so, and the roll is one die
whatever else leans it: a target on the ground gives a shot from afar no
Disadvantage there.

**What else asks to see somebody.**

- **An Opportunity Attack** (pick 787). Nobody makes one at somebody
  they cannot see leave: not the app's fighters as somebody of the
  player's side leaves an area, moves away at the player's word to the
  narrator or flees at a Command (`opening` in
  `src/server/rulebook/tell.ts` refuses for all three), and not the
  player's side, who are not offered the blow as an enemy flees. Asked
  for by hand all the same, it is refused: "Sarah cannot see Walter
  Brask in the fog, and an Opportunity Attack is for someone they can
  see leave."
- **A shot with an enemy beside them** (pick 788) has its Disadvantage
  only from an enemy who can see them.
- **Uncanny Dodge and Cutting Words** (pick 789) are not offered against
  an attacker they cannot see.

**Who sees all the same.**

- **Blindsight** (pick 790) sees in all three areas. A sheet has it as
  one of two features that change a roll, "Blindsight (30 feet or more)"
  and "Blindsight (10 feet)" (`blindsight`, `blindsight-close`;
  twenty-five features now), and a stat block brings its own.
- **The app keeps no distances** (pick 791), so the one of 10 feet is
  taken to reach whoever is beside them or trades a blow by hand with
  them, and the one of 30 feet or more to reach across the fight
  (`BLINDSIGHT_FAR`).
- **Truesight and Devil's Sight see in the Darkness, and not in fog**
  (pick 792): each names Darkness, and neither names fog. Truesight is
  the sheet's "Blindsight or Truesight" without Blindsight of 10 feet; a
  Warlock's Devil's Sight is read from their invocations.
- **Whoever cannot be Blinded is not Blinded by looking into a cloud**
  (pick 793), by the letter of Immunity (R115).
- **A Beast's form sees as the Beast does** (pick 794; `shapedSheet`).

**The app's own fighter** (pick 795) who stands in such an area with
nobody to strike beside them walks out of it before their blow, as out
of every area (`walksOut`); with somebody beside them they stay and
strike there.

**For other threads.** `unseenNow(world, storyId, looker, seen)` answers
what keeps one from seeing another, or nothing: ask it wherever a rule
says "that you can see". It reads the `within` a line leaves on
somebody, whoever wrote it, so an area laid on a map counts the same. A
new Heavily Obscured spell is a line in `OBSCURED`. `outMore` is on a
spell's `Leaves` only; nothing of `gives` or `lifts` changed shape.

**Not done.** An ability check that needs sight. (Hiding in the fog is R143.)
(A spell that asks for "a creature you can see" is R117.) Faerie Fire's Advantage, which is
for an attacker who can see the target, and Blur's and an Invisible
creature's against Blindsight. A cloud that lies between two people who
both stand outside it. A strong wind that disperses the fog. Darkness
cast on an object that is covered. (Cast on one that is carried is R249,
and its dispelling of a light spell is R245.) True Seeing and See Invisibility. Somebody who flees at a
Command keeps standing in the area by the app's count, as before. A
sheet filled from a stat block before this piece has "Blindsight or
Truesight" and neither of the two new features until it is filled again
or ticked.

Tests: `tests/unit/rulebook-obscured.test.ts` (47),
`tests/unit/rulebook-stinking-cloud.test.ts`,
`tests/unit/rulebook-features.test.ts`,
`tests/unit/rulebook-image.test.ts`,
`tests/unit/rulebook-spell-leaves.test.ts` (the new sentences and
features), `tests/e2e/13-rulebook-fog.spec.ts` (3).

## R117. A spell for "a creature you can see" is not cast at somebody its caster cannot see

After R116 the fog leaned every attack roll, and a spell without one
went through it as if it were not there: Hold Person took hold of
somebody in the fog, Healing Word mended a friend its caster could not
see, and a Blinded caster chose their targets as before. The owner: "we
start with the rules as rigid as possible then make them lose not the
other way around". Picks 796 to 799. Full worlds only; no new table, no
new kind of line, and nothing new in what a line carries.

**The book.**

- Hold Person: "Choose a Humanoid that you can see within range."
- Healing Word: "A creature of your choice that you can see within
  range".
- Command: "You speak a one-word command to a creature you can see
  within range."
- Magic Missile: "Each dart strikes a creature of your choice that you
  can see within range."
- Blinded: "You can't see and automatically fail any ability check that
  requires sight."
- Invisible, Concealed: "You aren't affected by any effect that requires
  its target to be seen unless the effect's creator can somehow see
  you."
- Hide: "On a successful check, you have the Invisible condition while
  hidden."
- Heavily Obscured: "You have the Blinded condition while trying to see
  something in a Heavily Obscured space."
- Blindsight: "Within that range, you can see anything that isn't behind
  Total Cover even if you have the Blinded condition or are in Darkness.
  Moreover, in that range, you can see something that has the Invisible
  condition."
- Truesight: "You see creatures and objects that have the Invisible
  condition."

**Which spells** (pick 796; `SEEN_SPELLS` and `needsSight` in
`src/shared/rulebook-sight.ts`). 93 of the book's 339 spells say "you
can see". 56 say it of the creature or creatures they are cast at, and
those are held to it:

- Cantrip: Sacred Flame.
- Level 1: Animal Friendship, Bane, Charm Person, Command, Dissonant
  Whispers, Healing Word, Hellish Rebuke, Hex, Hideous Laughter,
  Hunter's Mark, Magic Missile.
- Level 2: Animal Messenger, Blindness/Deafness, Enlarge/Reduce,
  Enthrall, Hold Person, Levitate, Mind Spike, Phantasmal Force,
  Suggestion.
- Level 3: Haste, Mass Healing Word.
- Level 4: Banishment, Blight, Charm Monster, Compulsion, Dominate
  Beast, Phantasmal Killer, Polymorph.
- Level 5: Dominate Person, Geas, Hold Monster, Modify Memory, Seeming,
  Telekinesis.
- Level 6: Chain Lightning, Disintegrate, Eyebite, Flesh to Stone, Harm,
  Heal, Irresistible Dance, Mass Suggestion.
- Level 7: Finger of Death, Teleport.
- Level 8: Animal Shapes, Befuddlement, Dominate Monster, Maze, Power
  Word Stun.
- Level 9: Imprisonment, Mass Heal, Power Word Heal, Power Word Kill,
  True Polymorph.

The other 37 say it of a point, a space, an object, or something done
later (Misty Step's "to an unoccupied space you can see", Call
Lightning's "choose a point you can see under the cloud", Feather Fall's
falling creature), and are cast as before. A spell that names no sight
is cast as before too: Bless ("You bless up to three creatures within
range."), Cure Wounds ("A creature you touch regains a number of Hit
Points"), and Fire Bolt ("You hurl a mote of fire at a creature or an
object within range."), whose attack roll has the Disadvantage of R116
instead. The test reads all 93 and holds each of the 56 to its own
sentence.

**Who is not seen** (pick 797; `cannotSee` in
`src/server/rulebook/sight.ts`, the one place that answers). In this
order, and the first that holds is the reason said:

- **Their caster is Blinded**: they see nobody. Blindsight sees all the
  same: of 30 feet or more everybody, of 10 feet whoever is beside them
  (R116's two features). Truesight does not: the book gives it nothing
  against the Blinded condition.
- **The one it is cast at is Invisible**, or **hid with the Hide
  action** and is hidden still. Blindsight sees them, by its own reach,
  and so does Truesight.
- **A Heavily Obscured area lies between them** (`unseenNow`, R116): the
  one it is cast at stands in fog, or its caster does. Who sees there is
  as R116 has it.

**The casting is refused whole** (pick 798; `castOnce` in
`src/server/rulebook/cast.ts`), before anything is spent or rolled:
"Hold Person is for somebody its caster can see, and Sam Calloway cannot
see Walter Brask in the fog.", "... and Sam Calloway is Blinded.", "...
and Walter Brask is Invisible.", "... and Walter Brask is hidden." Every
one of those it is cast at has to be seen: one dart of Magic Missile at
somebody in the fog refuses the casting, and the same spell at the
others is cast. Told to the narrator as a deed, it is not done, and the
telling says why in the same words. The app's own caster does not cast
it either: they cast something else or strike. The form says it before the spell is chosen,
on every such spell: "It is for somebody its caster can see: not cast at
whoever is Invisible, hidden or in fog to them, nor by a caster who is
Blinded." (`SEEN_KEEPS`; `sees` in the casting view).

**Where the book does not say** (pick 799), it stays as it was:

- **A caster and themselves.** The book does not say whether somebody
  sees themselves, so Healing Word on its own caster in the fog is cast.
- **A spell rolled again** chooses nobody anew and is not asked. One
  mark moved is: Hunter's Mark, whose words are "you can take a Bonus
  Action to move the mark to a new creature you can see within range".
  Hex's are "you can take a Bonus Action on a later turn to curse a new
  creature", with no sight in them, so its move is not judged.
- **Vicious Mockery** reaches "one creature you can see or hear within
  range". The app keeps nothing of who hears whom, so it is cast as
  before.

**For other threads.** `cannotSee(world, storyId, looker, seen)` answers
why one cannot see another, in words, or nothing: the Blinded and
Invisible conditions, hiding, and the areas of R116 together. Ask it
where a rule that is not an attack roll says "that you can see";
`unseenNow` alone answers for areas only. A new spell cast at a creature
its caster has to see is a name in `SEEN_SPELLS`. Nothing of `gives` or
`lifts` changed.

**Not done.** A point, a space or an object that has to be seen (Misty
Step out of the fog, Call Lightning's point). A Reaction or a class
feature that asks to see somebody, beyond those of R116. Eyebite's and
Telekinesis's choice of a new target on a later turn. Whether the one a
spell is cast at is a Humanoid or a Beast, as Hold Person and Animal
Friendship ask. Somebody Invisible who is seen by See Invisibility or
True Seeing, and Faerie Fire on them. A caster who cannot see for a
reason the app does not keep, such as a blindfold in the story: that is
a condition for the player to give.

Tests: `tests/unit/rulebook-seen.test.ts` (26),
`tests/unit/rulebook-obscured.test.ts` (a Command is given while its
target is seen), `tests/e2e/13-rulebook-seen.spec.ts` (2).

## R118. Sleet Storm: a storm that hides, throws to the ground whoever fails, and ends their Concentration

Sleet Storm left nothing in a fight: its saving throw was rolled once at
the casting, nobody fell, nobody lost a spell, and every roll after it
was made as in the open. The owner: "we start with the rules as rigid as
possible then make them lose not the other way around". Picks 835 to
841 (800 to 834 are the battle maps'). Full worlds only; no new table
and no new kind of line.

**The book.**

- Sleet Storm: "Until the spell ends, sleet falls in a 40-foot-tall,
  20-foot-radius Cylinder centered on a point you choose within range.
  The area is Heavily Obscured, and exposed flames in the area are
  doused."
- "Ground in the Cylinder is Difficult Terrain. When a creature enters
  the Cylinder for the first time on a turn or starts its turn there, it
  must succeed on a Dexterity saving throw or have the Prone condition
  and lose Concentration."
- Difficult Terrain: "If a space is Difficult Terrain, every foot of
  movement in that space costs 1 extra foot."
- Prone: "Your only movement options are to crawl or to spend an amount
  of movement equal to half your Speed (round down) to right yourself
  and thereby end the condition."
- Concentration: "If the effect's creator loses Concentration, the
  effect ends."

**It is an area** (pick 835; `src/shared/rulebook-spell-leaves.ts`), as
Web is (R107). Cast in a fight, nobody makes the saving throw at the
casting: the book asks it of whoever enters the Cylinder or starts a
turn there, and the sleet beginning to fall on somebody is neither.
Whoever it is cast around stands "in the sleet" while the spell is held,
its caster too if they are named. Its minute is the spell's: ten rounds
on it is gone for everybody at once.

**The saving throw** (pick 836; `areaSave` in
`src/server/rulebook/area.ts`) is a Dexterity saving throw against the
caster's spell save DC, as each of their turns begins there, and for
whoever goes in after somebody with a blow by hand, on the way in, once
a turn. A failed one leaves them Prone: "Walter Brask is Prone in the
sleet." A successful one: "Walter Brask keeps their feet in the sleet."

**The fall is their own** (pick 837; `loose`, a new optional field of
what a spell leaves). They get up as their next turn begins, as the app
has everyone do, for half their Speed, and make the saving throw again
if they stand in the sleet still. The storm ending does not put them on
their feet.

**A failed one ends their Concentration** (pick 838; `drops`, a new
optional field of an area's saving throw). The spell they are
concentrating on ends with no saving throw of its own: "Walter Brask is
no longer concentrating on Shield of Faith. It ends.", and under "Dice":
"Walter Brask was concentrating on Shield of Faith: a failed saving
throw in the sleet ends it." What the spell gave is gone with it. The
storm's own caster, standing in it, loses the storm that way. Thrown
again with Heroic Inspiration and made, the spell is theirs again.
Whoever cannot be knocked Prone (R115) and holds a spell makes the
saving throw for the spell alone; holding none, they make none.

**It hides** (pick 839; `OBSCURED` in `src/shared/rulebook-sight.ts`) as
the fog does: everything R116 and R117 say of a Heavily Obscured area
holds in the sleet. An attack roll into it or out of it comes to one
die, nobody makes an Opportunity Attack at somebody they cannot see
leave, and a spell for "a creature you can see" is not cast into it.

**Getting out takes 40 feet of movement** (pick 840): 20 feet from its
middle to its edge, and every foot costs 1 extra. That is more than a
Speed of 30, so it takes the Dash action: the fight's screen offers
"Dash out of the sleet" in place of "Leave the sleet". The turn after a
fall half their Speed has gone on getting up: 15 feet are left, and 45
with the Dash action. A blow by hand that reaches 5 feet walks 30 feet
in; a shot walks nowhere and asks nothing.

**The app's own fighter** (pick 841) with nobody within reach gets out
with the Dash action and does nothing more that turn, as out of every
area whose way out is longer than their move.

**For other threads.** `loose` on a spell's `Leaves` keeps what a held
spell leaves from ending with the spell. `drops` on an area's `enters`
(on the spell's line and on the `within` it leaves) ends the
Concentration of whoever fails: the saving throw's line carries `held`
with `kept: false`, as a line of damage does. On a map (R132) the storm
lies on its squares, a Cylinder with a radius of 20 feet in `SPELL_AREAS`:
whoever walks or is put into them makes the saving throw there, and
whoever begins their turn in them makes it then. Nothing of `gives` or
`lifts` changed shape.

**Not done.** Exposed flames doused. Crawling: somebody on the ground
moves as if they stood, and pays for getting up as their next turn
begins. A fall and a lost spell outside a fight, where the saving throw
is made at the casting and nothing is kept. A second saving throw for
somebody who leaves the sleet and comes back into it on a later turn by
any way but a blow by hand. An area that both deals damage and ends
Concentration.

Tests: `tests/unit/rulebook-sleet-storm.test.ts` (29),
`tests/unit/rulebook-obscured.test.ts`,
`tests/unit/rulebook-spell-leaves.test.ts` (the lists),
`tests/e2e/13-rulebook-sleet.spec.ts`.

## R119. Spike Growth: ground that hurts for every 5 feet somebody travels in it

Spike Growth left nothing in a fight: it was cast, its caster
concentrated on it, and nobody ever took its damage. The owner: "we
start with the rules as rigid as possible then make them lose not the
other way around". Picks 842 to 848. Full worlds only; no new table and
no new kind of line.

**The book.**

- Spike Growth: "The ground in a 20-foot-radius Sphere centered on a
  point within range sprouts hard spikes and thorns. The area becomes
  Difficult Terrain for the duration. When a creature moves into or
  within the area, it takes 2d4 Piercing damage for every 5 feet it
  travels."
- Difficult Terrain: "If a space is Difficult Terrain, every foot of
  movement in that space costs 1 extra foot."
- Concentration: "If you take damage, you must succeed on a
  Constitution saving throw to maintain Concentration."
- Opportunity Attacks: "You can make an Opportunity Attack when a
  creature that you can see leaves your reach".

**It is an area** (pick 842; `src/shared/rulebook-spell-leaves.ts`), as
Web is (R107), with no saving throw at all. Whoever it is cast around
stands "in the spikes" while the spell is held, which is the whole fight:
its Duration is up to 10 minutes. Standing there costs nothing. Its
caster's Concentration ending takes the spikes away.

**Two ways somebody travels in it** (pick 843), since the app keeps no
map of a fight without one. Getting out: 20 feet from its middle to its
edge, which is 40 feet of movement, and the damage four times. Going in
after somebody with a blow by hand: a blow that reaches 5 feet is struck
from 15 feet inside it, which is 30 feet of movement and the damage
three times; one that reaches 10 feet, 20 feet of movement and the
damage twice. Whoever went in stands that far from its edge, and gets
out by the way they came. A shot walks nowhere and takes nothing.
Whoever stands in it walks up to nobody inside it: they get out first,
as out of every area (R107).

**Each 5 feet are damage of their own** (pick 844; `walkHurt` in
`src/server/rulebook/area.ts`, and `walks`, a new optional field of what
a spell leaves and of the `within` it leaves). Each is a line of its
own: "Spike Growth: 2d4 Piercing damage for 5 feet travelled in the
spikes (2 of 4), 3 + 1 = 4." A Resistance halves each, and a spell they
hold is tried at each. Whoever is brought down goes no farther: "Sarah
goes down in the spikes before they get out.", and they lie in it
still. Brought down on the way in: "Sarah goes down in the spikes, and
strikes nobody."

**The blow at their back comes first** (pick 845). Whoever leaves
somebody's reach as they make for the edge is struck at before the
first of the spikes, and one brought down by that blow takes nothing
from them.

**The dice are the caster's** (pick 846), and so is what is taken off
them, as for every area's damage (R105).

**The app's own fighter does not take a way that could bring them
down** (pick 847; `couldFell`): one whose damage at its most would leave
them no Hit Points, temporary ones counted. 32 Hit Points or fewer, and
they stay in the spikes: "Callum Reyes stays in the spikes: the way out
could bring them down." They strike who is within their reach, or shoot
from where they stand. 24 or fewer, and they do not go in after
somebody with a reach of 5 feet: somebody outside it is struck instead,
or a shot is made, or "Walter Brask does not go into the spikes: the
way in could bring them down." With more than that they do as in any
area. The player's side is not held back: the way is theirs to take.

**The screen says what the way costs** (pick 848) before it is taken:
the form, on the spell, "Getting out takes 40 feet of movement, and 2d4
Piercing damage 4 times on the way."; the card of whoever stands in it;
and the button, "Dash out of the spikes (4 × 2d4)".

**For other threads.** `walks` on a spell's `Leaves` and on the `within`
it leaves: `{ count, sides, kind, per }`. On a map (R132) the spikes lie
on their squares, a Sphere with a radius of 20 feet in `SPELL_AREAS`, and
whoever stands in them has the same `within` on them. Nothing of `gives`
or `lifts` changed shape.

On a map every square of them somebody walks onto
deals the damage as the step is taken (R136).

**Not done.** "The transformation of the ground is camouflaged to look
natural.": everybody is taken to know the spikes for what they are, and
nobody takes a Search action for them. Travel that is not somebody's
own way out or way in: a push, a shove (a commanded flight is R123). A move told
to the narrator through the spikes, which is refused as in every area
until they are out. The companion somebody leads is not held back as
the app's own fighter is. Outside a fight nothing is kept of it.

Tests: `tests/unit/rulebook-spike-growth.test.ts` (31),
`tests/unit/rulebook-spell-leaves.test.ts` (the list),
`tests/e2e/13-rulebook-spikes.spec.ts`.

## R146. Enhance Ability gives Advantage on checks with the ability chosen

Enhance Ability was cast, took its spell slot and its caster's
Concentration, and gave nothing: the Advantage was the player's to
remember and to tick at every roll. The owner: "we start with the
rules as rigid as possible then make them lose not the other way
around". Picks 991 to 997. Full worlds only; no new kind of line, and
nothing new is kept beside the story.

**The book.**

- Enhance Ability, a level 2 spell with a casting time of an action, a
  range of Touch and a Duration of "Concentration, up to 1 hour": "You
  touch a creature and choose Strength, Dexterity, Intelligence,
  Wisdom, or Charisma. For the duration, the target has Advantage on
  ability checks using the chosen ability."
- With a higher spell slot: "You can target one additional creature
  for each spell slot level above 2. You can choose a different
  ability for each target."
- A check is one roll of three: "These rolls are called D20 Tests, and
  they come in three kinds: ability checks, saving throws, and attack
  rolls."
- Advantage: "If you have Advantage on a D20 Test, roll two d20s, and
  use the higher roll."
- With Disadvantage as well: "If circumstances cause a roll to have
  both Advantage and Disadvantage, the roll has neither of them, and
  you roll one d20."
- Initiative: "When combat starts, every participant rolls Initiative;
  they make a Dexterity check that determines their place in the
  Initiative order."

**The ability is chosen with the casting** (pick 991; Enhance
Ability's entry in `src/shared/rulebook-spell-leaves.ts`). The cast
form and the fight's screen ask it as they ask Protection from
Energy's damage type (R122): one of the book's five, and Constitution
is none of them. Until it is said nothing is cast and no spell slot is
taken: "Say which ability Enhance Ability gives: Strength, Dexterity,
Intelligence, Wisdom, Charisma." Cast on nobody, it is its caster's
own. The form says what the app keeps before it is cast.

**It is on the one touched for an hour, while the spell is held**
(pick 992; `enhanced` among what lasts on somebody,
`src/shared/rulebook-lasting.ts`). The line of the casting keeps it
with the ability, as every spell that lasts by the hour is kept
(R100): it outlasts the fight, and ends with an hour of rest, with the
story's clock an hour on, or the moment its caster's Concentration
ends. Cast again, it is on the new one alone, with the new ability.
The card in a fight says "better Wisdom checks", the short line
"Sarah: now better Wisdom checks.", and the long words are "Sarah has
Advantage on Wisdom checks".

**Every check with that ability is rolled with Advantage** (pick 993;
`lastingEnhanced`, read in `src/server/rulebook/lean.ts`, the one
place every roll asks how it leans). So it counts for a check from the
roll's own screen, with a skill, with a tool or with neither; for a
roll the narrator asks for; for the Dexterity (Stealth) check of the
Hide action (R143); and for getting out of a grip, where the check is
Strength (Athletics) or Dexterity (Acrobatics) and the app takes the
better chance, which the spell can make the other one. Two d20s are
thrown and the higher counts, and the roll says why: "Enhance Ability:
Advantage on Wisdom checks." From two casters it is said once, since
Advantage does not add up.

**No saving throw and no attack roll gains anything** (pick 994). They
are the other two kinds of roll: a Wisdom saving throw of somebody
with Wisdom chosen is one d20, and so is an attack made with Strength
by somebody with Strength chosen. A check with another ability, and a
check of somebody the spell is not on, are rolled as ever.

**Initiative is a Dexterity check** (pick 995; `rollLean` asked for
Initiative in `src/server/rulebook/fight.ts`). A fight that begins
while Dexterity is chosen rolls that one's Initiative with Advantage,
and says why among its reasons. With another ability chosen Initiative
is as it was.

**With Disadvantage on the same check it is neither** (pick 996).
Nothing new was written for it: the roll's own rule counts both and
throws one d20. Hex with the same ability on the same one is such a
case, and both reasons are said.

**One more creature for each spell slot level above 2, and the roll's
screen says it before the die** (pick 997;
`src/web/rulebook/Check.tsx`). With a level 2 spell slot a second
creature is refused; with a level 3 one two are touched, and so on.
The roll's own screen counts the spell as the server does: with a
Dexterity check chosen for somebody who has it, the words under the
form are "The higher of two d20" and the reason, before anything is
thrown.

**Not done.** A different ability for each creature of one casting:
one ability is said with the casting, and everybody it is cast on has
that one. A casting told to the narrator carries no choice, for this
spell as for every spell with one: it is refused with the words that
ask for the ability, and is cast from the fight's screen or the form.
Passive Perception is read nowhere in the app, so nothing adds 5 to it
("If the creature has Advantage on such checks, increase the score by
5."). The app's own fighters do not cast it.

Tests: `tests/unit/rulebook-enhance-ability.test.ts` (22),
`tests/unit/rulebook-spell-leaves.test.ts` (the list),
`tests/e2e/13-rulebook-enhance-ability.spec.ts`.

## R145. Goodberry makes ten berries, and eating one is a Bonus Action

Goodberry was cast, took its spell slot, and gave nothing: no berry
was anywhere, and the healing was the player's to do by hand. The
owner: "we start with the rules as rigid as possible then make them
lose not the other way around". Picks 984 to 990. Full worlds only; no
new kind of line, and nothing new is kept beside the story.

**The book.**

- Goodberry, a level 1 spell with a casting time of an action and a
  Duration of 24 hours: "Ten berries appear in your hand and are
  infused with magic for the duration. A creature can take a Bonus
  Action to eat one berry. Eating a berry restores 1 Hit Point, and
  the berry provides enough nourishment to sustain a creature for one
  day."
- "Uneaten berries disappear when the spell ends."
- A Bonus Action: "You can’t take more than one Bonus Action on a
  turn, and you have a Bonus Action to take only if a rule explicitly
  says so."
- Whoever is Incapacitated: "You can’t take any action, Bonus Action,
  or Reaction." And whoever is Unconscious: "You have the
  Incapacitated and Prone conditions, and you drop whatever you’re
  holding."
- A night's rest is shorter than the spell: "A Long Rest is a period
  of extended downtime—at least 8 hours—available to any creature."

**The berries are with their caster for 24 hours of the story** (pick
984; `berries` among what lasts on somebody,
`src/shared/rulebook-lasting.ts`, and Goodberry's entry in
`src/shared/rulebook-spell-leaves.ts`). The casting leaves ten on the
caster, with the story's time beside them, as every spell that lasts
by the hour is kept (R100): they outlast the fight and the scene, are
still there after a Long Rest, and are gone when the story's clock is
24 hours past the casting. Their card in a fight says "holds 10
berries", and the long words are "Sam Calloway holds 10 berries
(eating one takes a Bonus Action and restores 1 Hit Point) for 24
hours." The spell is not held with Concentration.

**Each casting's ten are their own** (pick 985;
`src/shared/rulebook-lasting.ts`, `src/server/rulebook/cast.ts`). Cast
again at another hour of the story, the second ten are kept beside the
first, each with its own 24 hours, and the casting that ends first is
eaten from first (`berriesOf` in `src/shared/rulebook-berries.ts`).
Cast again in the same hour, the ten join the ones of that hour still
held, since they end together. Every other thing that lasts is as it
was: given again by the same caster, it takes the place of the first.

**Eating one restores 1 Hit Point and leaves one fewer** (pick 986;
`src/server/rulebook/berries.ts`, asked for at the Hit Points door as
`{ action: "berry" }`). The line carries the healing and the same
casting's count written anew, one lower: "Sam Calloway eats one of
Sarah's berries of Goodberry. Sam Calloway is healed. Sam Calloway is
now hurt. Sarah has 9 berries left." The tenth one eaten ends that
casting. Whoever is unhurt eats it all the same, and the line says it
restores nothing. With nobody named it is the eater's own berry, and
then that of the first holder in the scene who would hand them one;
`from` names another. In a fight nobody hands one to the other side.

**It is the Bonus Action of whoever eats it** (pick 987). In a fight
the line spends the eater's Bonus Action, in the eater's own turn: a
second berry in the turn is refused with "Their Bonus Action is used
this turn.", and nobody eats in somebody else's turn. Whoever is down
can take no Bonus Action, so nobody is fed one: "Sam Calloway is down.
Eating a berry takes a Bonus Action of their own, and they can take
none." So with whoever a condition keeps from acting. Outside a fight
there is no turn to take anything of.

**On the screens** (pick 988; `src/web/rulebook/Full.tsx`,
`src/web/rulebook/FightScreen.tsx`). The Hit Points screen offers "Eat
a berry" for whoever is on their feet where somebody holds one, and
says before it is pressed "Sam Calloway eats one of their 10 berries
of Goodberry and regains 1 Hit Point." In a fight "Eat a berry" stands
among the moves of whoever's turn it is, greyed with the reason once
the Bonus Action is gone. The short line in the story and in the
fight's log is "Sam Calloway eats a berry and is healed by 1. Sam
Calloway is hurt. Sam Calloway has 8 berries left."

**Told to the narrator in a fight** (pick 989;
`src/server/rulebook/tellwords.ts`, `src/server/rulebook/tell.ts`).
The narrator can answer `{"do": "berry", "who": "", "from": ""}`, and
a berry written as a potion is read as a berry. It is told who carries
berries with what else they carry ("10 berries a spell made"), and no
word of the game besides. The berry is priced by itself, the eater's
Bonus Action; told with a run, the run takes the action, also for
somebody who could run for the Bonus Action by a spell (R144), so that
both can be done. A Rogue's or a Monk's run takes what the narrator
writes for it (R56): where that is the Bonus Action, the berry is
refused and the reason said. Told for somebody whose turn it is not,
nothing is eaten and the reason is said.

**A count written anew keeps the time behind it** (pick 990;
`lastingOf` in `src/shared/rulebook-lasting.ts`). Something passed on
(`passed`) kept the round it began in; it now keeps the minutes of
rest behind it as well, so a berry eaten between two rests does not
begin the 24 hours again where no clock tells the hour. A count of
none ends the casting in the line that wrote it, which every later
scene reads.

**For other threads.** One more thing can last on somebody: `berries`
(a new id among `gives`; nothing of `lifts` changed), kept apart by
`since`. `HP_ACTIONS` has `berry`, and `HpRequest` an optional `from`.
A told deed can be `{ do: "berry", who, from? }`. The fight screen's
actions have `hp`. `berriesOf`, `berriesHeld`, `berryFrom`, `berryMay`
and `berryEaten` are in `src/shared/rulebook-berries.ts`.

**Not done.** The day's nourishment a berry gives: the app keeps no
hunger. Who holds which berry once they are handed round: they stay
with their caster, and whoever is in the scene eats from them. With
two holders the screens take the eater's own first and then the first
other holder's; only the narrator's answer names whose. Where the
story's time is words and tells no hour, the berries end as every
spell of hours does there, after 24 hours of rests (R100). The app's
own fighters eat none by themselves.

Tests: `tests/unit/rulebook-goodberry.test.ts` (41),
`tests/unit/rulebook-spell-leaves.test.ts`,
`tests/e2e/13-rulebook-goodberry.spec.ts`.

## R144. Expeditious Retreat is the Dash action, and then the Bonus Action runs

Expeditious Retreat was cast, took its spell slot and its Bonus
Action, and did nothing: no feet came of it, and running still took
the action on every turn after. The owner: "we start with the rules as
rigid as possible then make them lose not the other way around". Picks
978 to 983. Full worlds only; no new kind of line, and nothing new is
kept beside the story.

**The book.**

- Expeditious Retreat, a level 1 spell with a casting time of a Bonus
  Action, held with Concentration for up to 10 minutes: "You take the
  Dash action, and until the spell ends, you can take that action
  again as a Bonus Action."
- The Dash action: "When you take the Dash action, you gain extra
  movement for the current turn. The increase equals your Speed after
  applying any modifiers."
- The Disengage action is another one: "If you take the Disengage
  action, your movement doesn’t provoke Opportunity Attacks for the
  rest of the current turn."
- A Bonus Action: "You can’t take more than one Bonus Action on a
  turn, and you have a Bonus Action to take only if a rule explicitly
  says so."

**The casting is the Dash action as well** (pick 978; `dashes` on the
spell's entry in `src/shared/rulebook-spell-leaves.ts`, the casting's
charge in `src/server/rulebook/cast.ts`). Cast on their turn in a
fight, the line spends the Bonus Action and the spell slot and counts
one Dash: with a Speed of 30 feet the turn has 60, and the line says
"Sam Calloway takes the Dash action with it." Their action is still
theirs, for the Dash action once more or for anything else. Cast with
"Only cast it: roll nothing" ticked it is no Dash and leaves nothing,
and outside a fight there is no turn to give feet to.

**While the spell is held, their Bonus Action takes the Dash action**
(pick 979; `sprints` among what lasts on somebody,
`src/shared/rulebook-lasting.ts`). It is on the caster for the spell's
ten minutes, so it outlasts the fight, is kept when it was cast before
one, and is over when they stop concentrating on it. Their card says
"runs for a Bonus Action", and the long words are "Sam Calloway can
take the Dash action as a Bonus Action for 10 minutes, while
Expeditious Retreat is held." It is the Dash action alone: slipping
away, the Disengage action, takes what it took before.

**On a map a walk past their Speed takes the Bonus Action** (pick 980;
`sprint` on a walk, `canRun` in `src/shared/rulebook-board.ts`,
`walkOf` and the walk itself in `src/server/rulebook/board.ts`). While
the Bonus Action is there, the first walk in a turn that needs the
Dash action spends that and leaves the action. A second one spends the
action, which makes three times their Speed in a turn. Slipping away
first and running beside it spend the action and the Bonus Action.
With the action spent, they still run for the Bonus Action, and cannot
slip away. A Rogue or a Monk who already runs for the Bonus Action
(R56) gains nothing more.

**Told to the narrator, running takes the Bonus Action whatever the
answer wrote** (pick 981; `src/server/rulebook/tell.ts`). The narrator
prices running as the action, as the book does for everyone else.
While this is on whoever's turn it is and their Bonus Action is there,
a run told alone spends the Bonus Action. Told with something the
answer prices besides (guarding, first aid, a potion, a check the
narrator asks for), the price stays what it was before, one action for
all of it. The narrator's words for the turn say "Running takes only
their Bonus Action: slipping away still takes their action." while
that holds; they are part of what changes from turn to turn and name
no condition.

**Out of a spell's area, the Dash that gets them out takes it too**
(pick 982; `walkOut` in `src/server/rulebook/area.ts`). Off a map,
"Dash out of the fog" was for whoever still had their action. With
this on them and the Bonus Action there, it is offered with the action
spent as well, and spends the Bonus Action.

**The fight's screen says what the Dash takes before it is walked**
(pick 983; `src/web/rulebook/FightScreen.tsx`). Under the map: "Sam
Calloway walks 35 feet with the Dash action, for their Bonus Action,
and has 25 left." The squares the Dash action reaches are shown while
the Bonus Action or the action can take it. The form that casts the
spell says what the app keeps of it: "In a fight the caster takes the
Dash action as it is cast."

**For other threads.** One more thing can last on somebody: `sprints`
(a new id among `gives`; nothing of `lifts` changed). A spell's entry
may carry `dashes: true`, a walk on a map `sprint: true`.
`lastingSprint(on, personId)` is in `src/shared/rulebook-lasting.ts`,
`canRun(walk, slips)` in `src/shared/rulebook-board.ts`, and
`dashesSays` in `src/shared/rulebook-spell-leaves.ts`.

**Not done.** (Off a map, running and slipping away told in one breath
take one thing of the turn each since R203.) A Rogue's or a Monk's run told to the narrator takes what the narrator
writes for it, the action unless it writes the Bonus Action (R56). The
Dash action with a Swim Speed in place of their Speed (with a Fly Speed it
is one since R236). The app's own fighters do not cast the spell by themselves.

Tests: `tests/unit/rulebook-expeditious-retreat.test.ts` (24),
`tests/unit/rulebook-spell-leaves.test.ts`,
`tests/e2e/13-rulebook-expeditious-retreat.spec.ts`.

## R143. The Hide action is anybody's, in cover or where no enemy sees

Only a Rogue could hide, with Cunning Action, and only behind
three-quarters cover: fog and darkness from a spell hid nobody, and
any spell at all gave away whoever was hidden. Told to the narrator,
hiding cost an action and hid nobody. The owner: "we start with the
rules as rigid as possible then make them lose not the other way
around". Picks 972 to 977. Full worlds only; no new kind of line, and
nothing new is kept beside the story.

**The book.**

- The Hide action: "With the Hide action, you try to hide yourself. To
  do so, you must succeed on a DC 15 Dexterity (Stealth) check while
  you’re Heavily Obscured or behind Three-Quarters Cover or Total
  Cover, and you must be out of any enemy’s line of sight; if you can
  see a creature, you can discern whether it can see you."
- "On a successful check, you have the Invisible condition while
  hidden."
- "You stop being hidden immediately after any of the following
  occurs: you make a sound louder than a whisper, an enemy finds you,
  you make an attack roll, or you cast a spell with a Verbal
  component."
- Haste: "That action can be used to take only the Attack (one attack
  only), Dash, Disengage, Hide, or Utilize action."
- A Rogue's Cunning Action: "On your turn, you can take one of the
  following actions as a Bonus Action: Dash, Disengage, or Hide."

**Anybody in a fight can take it, for their action** (pick 972;
`src/shared/rulebook-hide.ts`, `hideOut` in
`src/server/rulebook/hide.ts`). It is asked for where a grab is,
`POST .../book/grab` with `does: "hide"`, and is one line with its
check in it: "Sam Calloway tries to slip out of sight. Check for Sam
Calloway, Dexterity (Stealth): d20 rolled 15, total 15 against 15.
Succeeded. Sam Calloway is out of sight, and nobody against them knows
quite where." A check under 15 leaves them seen, with the action gone
all the same. Whoever is down, can take no action, has spent their
action or is hidden already is refused. What hiding does was there for
the Rogue (R56) and is the same for everyone: their attack roll has
Advantage, attack rolls against them have Disadvantage, nobody gets an
Opportunity Attack at them, and a spell for somebody its caster can
see is not cast at them (R117).

**Where there is somewhere to hide** (pick 973; `hideSpot`). Behind
three-quarters cover or more from every enemy who can act: on a map
(R131) the ground says so, and off one it is where the narrator put
them (pick 150 stands). Or in a Heavily Obscured area the app keeps
(R116: Fog Cloud, Darkness, the cloud of Stinking Cloud, Sleet Storm),
when no enemy who can act sees them there: one with Blindsight does,
one who sees in magical Darkness does in the Darkness and not in fog,
and one who stands in the same fog sees them no better than from
outside. Anywhere else the app says: "Sam Calloway has nowhere to
hide: it takes three-quarters cover from every enemy, or fog or
darkness that none of them sees into. Tell the narrator where they go
first." A Rogue's Cunning Action asks the same place, so it now hides
in fog and darkness too.

**An attack roll gives them away, and so does a spell with a Verbal
component; a spell without one does not** (pick 974; `silent` on a
casting's line, read by `stanceOf` in `src/shared/rulebook-tell.ts`).
A casting says of itself that it was made without a word: the spell
has no Verbal component, or a Sorcerer cast it with Subtle Spell. Such
a spell leaves its caster hidden unless it makes an attack roll. Every
other spell ends hiding as before, and so does any attack roll, hit or
miss.

**The action Haste gives can be the Hide action** (pick 975). With
their own action spent, hiding takes that one, as running does (R99).

**The fight's screen offers it only where it can be taken** (pick 976;
`hide` on the play view, `src/web/rulebook/FightScreen.tsx`). "Hide"
stands among the moves of whoever's turn it is while they stand
somewhere to hide and are not hidden; with the action spent it is
greyed and says why. Their card says "hidden". A Rogue's Bonus Action
for it is under "Features", as before.

**Told to the narrator, it is done by the app** (pick 977;
`src/server/rulebook/tellwords.ts`, `tell.ts`). The narrator is given
one more thing the app does, hiding, and is asked to give the cover in
the same answer; the place is written first, then the check is rolled.
Hiding is no longer something the narrator prices as an action by
itself. A Rogue who still has their Bonus Action spends that on it, as
Cunning Action lets them, and their action otherwise. An action or a
Bonus Action that the narrator writes beside hiding or beside the Help
action (R142) is that same one, and is counted once. The words the
narrator is given are part of its cached beginning and name no
condition. It is told that only a Rogue hides for the Bonus Action (a
Monk's is for running and slipping away), and that Haste's action is
for running, slipping away or hiding.

**For other threads.** `GrabRequest.does` may be `"hide"`. A casting's
line may carry `silent: true`. `hideSpot(world, storyId, personId)`,
`cannotHide` and `hideView` are in `src/server/rulebook/hide.ts`; a
Rogue's `now.fight.covered` comes from `hideSpot`. The play view may
carry `hide: { personId }`. A told deed may be `{ do: "hide", who }`.
Nothing of `gives` or `lifts` changed.

**Not done.** (The book's "an enemy finds you", the Search action, is
R202.) Coming out into plain sight is not among the things the book
ends hiding with, so walking out from behind cover on a map, or out of
the fog, does not end it: an enemy has to search. Off a map a place the
narrator gives with less cover does (R56). Whether somebody made "a sound
louder than a whisper" is the narrator's to say. The app's own fighters never hide. Natural
darkness and dim light count only as the cover the narrator gives.
Outside a fight a check is rolled as any other (pick 151).

Tests: `tests/unit/rulebook-hide.test.ts` (30),
`tests/e2e/13-rulebook-hide.spec.ts`.

## R142. The Help action distracts one enemy, for one attack roll by an ally

Help was something told to the narrator, who answered with a friend
whose next attack came easier: against anybody, and for as long as
that friend did not attack, however many rounds went by. The owner:
"we start with the rules as rigid as possible then make them lose not
the other way around". Picks 966 to 971. Full worlds only; no new kind
of line, and nothing new is kept beside the story.

**The book.**

- The Help action: "You momentarily distract an enemy within 5 feet of
  you, giving Advantage to the next attack roll by one of your allies
  against that enemy. This benefit expires at the start of your next
  turn."
- Its other half, helping with an ability check: "The GM has final say
  on whether your assistance is possible."

**Taking it costs the action and leaves "distracted" on the enemy**
(pick 966; `src/shared/rulebook-help.ts`, `helpOut` in
`src/server/rulebook/help.ts`). It is asked for where a grab is,
`POST .../book/grab` with `does: "help"`, and is one line with no die
in it: "Sam Calloway takes the Help action and distracts Walter Brask.
The next attack roll against Walter Brask by an ally of Sam Calloway's
has Advantage, until Sam Calloway's next turn begins." It is for an
enemy, somebody on another side of the fight: at one of their own the
app refuses it, "Sarah is on Sam Calloway's side. The Help action
distracts an enemy, for the next attack roll an ally makes against
that enemy." Whoever is down, can take no action, or has spent their
action is refused as for anything else that takes one.

**Within 5 feet** (pick 967). On a map (R131) the squares say so, and
from farther off it is refused as a grab is. Off a map, taking it is
the player's word that they have walked up, as a blow by hand is, and
the two stand within reach of each other from then on; whoever has a
Speed of 0 is held to an enemy within their reach already.

**The next attack roll against that enemy by an ally has Advantage,
and uses it up** (pick 968; `lastingHelp` and the replay in
`src/shared/rulebook-lasting.ts`, `leanNow` in
`src/server/rulebook/stance.ts`). An ally is somebody else on the
helper's side of the fight: not the helper, and nobody on another
side. The roll says whose doing it is: "Help: Sam Calloway distracts
Walter Brask. Advantage." A weapon's attack roll and a spell's count
alike, hit or miss. A spell that asks for a saving throw is no attack
roll and leaves it waiting. Two who distract the same enemy are both
used up by the one roll, since Advantage is had once.

**It expires as the helper's next turn starts** (pick 969), used or
not. A turn that is passed over because the helper can take none is
their turn all the same.

**The fight's screen has it beside Grapple and Shove** (pick 970;
`src/web/rulebook/FightScreen.tsx`): "Help", then "Press the enemy to
distract." Only an enemy's card takes the press; on a map it walks up
first, as a grab does. The enemy's card says "distracted" while it
waits.

**Told to the narrator, it is the same action** (pick 971;
`src/server/rulebook/tellwords.ts`). The narrator is asked to put
helping a friend in a fight under what the app does, with the enemy
that friend is up against, and no longer to hand out an easier attack
for it. The narrator may still say whose next attack is easier or
harder by where they are or what has just happened (R52): that is the
book's own call for the one who runs the game. The words it is given
are part of its cached beginning and name no condition.

**For other threads.** A new thing that lasts, `distracted`: on the
enemy, `by` the helper, `until: "start"`, and used up by an attack
roll of an ally of the helper's. `allied(sideOf, a, b)` and
`lastingHelp(on, by, target, sideOf)` read it. `GrabRequest.does` may
be `"help"`. A line of the fight may say whose turn was `skipped`,
which the replay of what lasts now reads. A use line's `gives` is read
by `stanceOf` for who stands beside whom. Nothing else of `gives` or
`lifts` changed.

**Not done.** The other half of the action, helping with an ability
check: the book leaves it to whoever runs the game, and Advantage on a
check is ticked on its form as before. A companion that is told to
help (R79) still gives a named friend's next attack Advantage the old
way. A familiar or another companion cannot take it from this screen,
since it does only what it is told. The app's own fighters never take it. Whether the
enemy can be distracted at all (one who cannot see or hear the helper)
is not asked.

Tests: `tests/unit/rulebook-help.test.ts` (22),
`tests/e2e/13-rulebook-help.spec.ts`.

## R141. Magic Weapon makes one weapon a magic weapon, with its bonus on both rolls

The spell was cast and nothing came of it: the spell slot was spent
and the bonus was the player's to add to every roll by hand. The
owner: "we start with the rules as rigid as possible then make them
lose not the other way around". Picks 960 to 965. Full worlds only; no
new kind of line, and nothing new is kept beside the story.

**The book.**

- Magic Weapon: "You touch a nonmagical weapon. Until the spell ends,
  that weapon becomes a magic weapon with a +1 bonus to attack rolls
  and damage rolls. The spell ends early if you cast it again."
- With a bigger spell slot: "The bonus increases to +2 with a level
  3–5 spell slot. The bonus increases to +3 with a level 6+ spell
  slot."
- Combining Spell Effects: "the most potent effect—such as the highest
  bonus—from those castings applies while their durations overlap."

**Cast, it is on one weapon, and the app adds its bonus to that
weapon's attack rolls and damage rolls** (pick 960;
`src/shared/rulebook-spell-weapons.ts`, `castSpell` in
`src/server/rulebook/cast.ts`, `src/server/rulebook/attack.ts`). The
casting leaves a thing that lasts on whoever wields the weapon
(`honed`, with the weapon's name by the book and the bonus). Every
attack they make with that weapon has the bonus on its attack roll and
on the weapon's own damage, and the roll says why: "Magic Weapon: +1
to the attack roll and the damage roll." Extra damage that rides on
the attack (a Smite, Sneak Attack) is not the weapon's damage roll and
gets nothing. The same weapon held in two hands is that weapon still.
A Critical Hit doubles the dice and not the bonus.

**The bonus is by the spell slot** (pick 961; `magicWeaponBonus`): 1
with a level 2 slot, 2 with a level 3 to 5 slot, 3 with a level 6 slot
or higher.

**Which weapon is settled before anything is spent** (pick 962;
`weaponFor`). Cast on somebody, it is on a weapon of theirs; cast on
nobody, on a weapon of its caster's. Whoever has one nonmagical weapon
needs none said. With several the form asks which, and with none said
the app refuses it: "Say which weapon of Sarah's Magic Weapon is on:
Dagger, Shortbow." A sheet does not say what a weapon is made of, so
the app's one sign of a magic weapon is a bonus written in its name,
as the book names them: at a "Mace +1" it refuses, "Walter Brask's
Mace +1 is a magic weapon already, and Magic Weapon is for a
nonmagical weapon." A fist, a bite and a claw are no weapons: "Walter
Brask has no nonmagical weapon for Magic Weapon to be on." It is for
one creature's weapon, and on a map (R131) it is a spell of touch:
whoever wields the weapon has to be within 5 feet.

**It lasts an hour, and casting it again ends the first** (pick 963).
It outlasts the fight it was cast in and is kept outside a fight, as
Mage Armor is (R100): an hour of rest ends it, and so do the story's
clock past the hour and the end of its scene. It asks no
Concentration, so its caster going down ends nothing. Cast again by
the same caster, on any weapon of anybody's, the earlier one ends with
that casting, in a fight and out of one.

**Two casters' Magic Weapons on one weapon do not add up** (pick 964;
`honedOn`): the higher bonus counts. One caster's casting never ends
another's.

**The screens show it** (pick 965; `src/web/rulebook/FightScreen.tsx`,
`src/web/rulebook/Attack.tsx`, `src/web/rulebook/Cast.tsx`). The form
offers the nonmagical weapons of everybody in the scene, with "Their
only weapon" first, and says what the app does with the spell before
it is cast. The line names the weapon: "Sam Calloway casts Magic
Weapon, on their Longsword." The wielder's card in a fight says "magic
Longsword, +1", and where an attack's numbers are shown before it is
rolled they are shown with the bonus in them.

**The narrator** is taught nothing new: the spell's own words and the
line that names the weapon are what it is given.

**For other threads.** A new thing that lasts, `honed`: `word` is the
weapon by the book's name and `amount` the bonus; it is given `alone`,
so the same caster's next one takes its place. `spelledAttack` takes
an optional `honed` number; `honedOn(lasting, personId, attack)` reads
it. A spell's view of Magic Weapon carries a `choice` of weapons with
`none`. Nothing else of `gives` or `lifts` changed.

**Not done.** Two weapons of one name on a sheet cannot be told apart:
the spell is on both. A weapon that is handed to somebody else does
not take the spell with it, since the app does not know who holds
what beyond their own sheet. That the weapon counts as magic for
anything else (a creature that only magic weapons harm) is not played:
the app has no such Resistance or Immunity of its own. Cast with
"Only cast it: roll nothing" ticked, it is the player's as before.
The app's own fighters never cast it.

Tests: `tests/unit/rulebook-magic-weapon.test.ts` (28),
`tests/unit/rulebook-spell-leaves.test.ts` (the list),
`tests/e2e/13-rulebook-magic-weapon.spec.ts`.

## R140. Revivify brings back whoever died within the last minute

The spell was cast and nothing came of it: the spell slot was spent
and the dead stayed dead until they were brought back by hand under
Hit Points. On a fight's screen the dead could not be pressed for a
spell at all, and the Cast panel did not list them. The owner: "we
start with the rules as rigid as possible then make them lose not the
other way around". Picks 954 to 959. Full worlds only; no new kind of
line, and nothing new is kept.

**The book.**

- Revivify: "You touch a creature that has died within the last
  minute. That creature revives with 1 Hit Point."
- The Order of Combat: "A round represents about 6 seconds in the game
  world."

**Cast on somebody who died within the last minute, it brings them
back with 1 Hit Point** (pick 954; `src/shared/rulebook-revive.ts`,
`castSpell` in `src/server/rulebook/cast.ts`). It writes the event
that bringing somebody back by hand writes (R23), inside the spell's
own line, so Undo and "Take it back" give the spell slot back and
leave them dead again. In a fight they take their turn when it comes.
The narrator's line: "Walter Brask is brought back to life."

**The last minute is ten rounds of a fight** (pick 955; `deathAge`).
When they died is read from the story's lines, and nothing is kept
for it. A round has gone by each time the turn they died on begins
again or is passed over; the tenth time, the minute is over: "Walter
Brask died 10 rounds ago, and Revivify is for a creature that has
died within the last minute: ten rounds." When whoever had that turn
is out of the fight, or the fight began after the death, the round's
number counts, less the one that may not be over, so nobody is
refused a moment too soon. The rounds of a fight that has ended stay
counted.

**Outside a fight it is the scene that is on, with no rest since**
(pick 956). The story has no clock finer than its scenes. Whoever
died before this scene began, or before a rest, died more than a
minute ago: "Walter Brask died before this scene began, and Revivify
is for a creature that has died within the last minute."

**It is not cast at anybody else, and nothing is spent on them** (pick
957; `reviveWhy`). Somebody alive, on their feet, dying or Stable:
"Sarah is not dead, and Revivify is for a creature that has died
within the last minute." It is for one creature, who has to be named.
On a map (R131) it is a spell of touch: the body has to be within 5
feet. Cast with "Only cast it: roll nothing" ticked, it is the
player's as before.

**The screens offer the dead for it** (pick 958; `dead` on a spell's
view, `src/web/rulebook/FightScreen.tsx`, `src/web/rulebook/Cast.tsx`).
On a fight's screen a dead fighter's card is pressed for this spell
and for no other; the Cast panel lists the dead for it, and nobody
else. Both say what the app does with it before it is cast.

**The short line says it** (pick 959; `afterWords` in
`src/shared/rulebook-short.ts`): "Sarah: comes back to life, badly
hurt." where it said "gets up", for bringing somebody back by hand
as well.

**The narrator** is taught nothing new.

**For other threads.** A spell's view may carry `dead: true`.
`diedAgo(world, storyId, personId)` in `src/server/rulebook/cast.ts`
answers how long ago somebody died, or null for the living;
`deathAge` is its pure half. Nothing of `gives` or `lifts` changed.

**Not done.** "a diamond worth 300+ GP, which the spell consumes" was
not counted here; it is asked for and used up since R267. "This spell can't revive a creature that has died
of old age, nor does it restore any missing body parts.": the app
knows neither. Within a scene and outside a fight no time is counted,
so somebody who died there a while ago is still within the minute
until a rest or a new scene. Raise Dead, Reincarnate, Resurrection
and True Resurrection are cast and do nothing by themselves. The
app's own fighters never cast it.

Tests: `tests/unit/rulebook-revive.test.ts` (25),
`tests/e2e/13-rulebook-revive.spec.ts`.

## R139. Spare the Dying makes somebody dying Stable

The cantrip was cast and nothing came of it: the app spent the action,
wrote the line and left whoever lay dying as they were, to be made
Stable by hand under Hit Points. The owner: "we start with the rules as
rigid as possible then make them lose not the other way around". Picks
949 to 953. Full worlds only; no new kind of line, and nothing new is
kept.

**The book.**

- Spare the Dying: "Choose a creature within range that has 0 Hit
  Points and isn't dead. The creature becomes Stable."
- Its Cantrip Upgrade: "The range doubles when you reach levels 5 (30
  feet), 11 (60 feet), and 17 (120 feet)."
- Stable: "A creature is Stable if it has 0 Hit Points but isn't
  required to make Death Saving Throws."
- Stabilizing a Character: "A Stable creature doesn't make Death
  Saving Throws even though it has 0 Hit Points, but it still has the
  Unconscious condition. If the creature takes damage, it stops being
  Stable and starts making Death Saving Throws again."

**Cast on somebody who is dying, it makes them Stable** (pick 949;
`src/shared/rulebook-spare.ts`, `castSpell` in
`src/server/rulebook/cast.ts`). It is what first aid does (R23): the
same event, with the spell's name in `by`, so a story from before it
opens as it did. The Death Saving Throws they had made are behind
them, their turn in a fight holds nothing and rolls none, and damage
makes them dying again. The narrator's line: "Spare the Dying takes
hold of Sarah: no longer dying, still unconscious."

**It is not cast at anybody else, and nothing is spent on them** (pick
950; `spareWhy`). Before the action is taken and before a line is
written: somebody on their feet or knocked out ("Sarah is not at 0 Hit
Points, and Spare the Dying is for somebody who is."), somebody Stable
already, your own character at death's door among them ("Sarah is
Stable already."), and the dead ("Walter Brask is dead, and Spare the
Dying is for somebody at 0 Hit Points who is not."). It is for one
creature, who has to be named. Cast with "Only cast it: roll
nothing" ticked, it is the player's as before.

**Its range is its caster's level's** (pick 951; `rangeAt` in
`src/shared/rulebook-spells.ts`): 15 feet, and 30, 60 and 120 feet
from levels 5, 11 and 17. On a map (R131) the squares hold it to that,
with a Distant Spell's doubling on top; the form's heading says it,
and so does what the narrator is told of the spell after it is cast.
Every other spell has the range it had: the rule reads the upgrade's
own sentence, and no other cantrip in the book has it.

**The form says what the app does with it** (pick 952; `spareView`):
in the place where Lesser Restoration says what it ends, on the Cast
panel and on a fight's screen, and Cast waits until somebody is
pressed.

**The short line says it too** (pick 953; `afterWords` in
`src/shared/rulebook-short.ts`): "Sarah: is Stable, no longer dying."
where it said "is down", for first aid as well.

**The narrator** is taught nothing new.

**For other threads.** The `aid` event may carry `by`, the name of the
spell that did it. `rangeAt(entry, casterLevel)`; `toldOf` takes the
caster's level as its third argument. `isSpare`, `spareWhy`,
`SPARE_KEEPS`. Nothing of `gives` or `lifts` changed.

**Not done.** Off a map nobody's distance is known, so the range is
held only on one, as every spell's is. The app's own fighters never
cast it by themselves: they choose among what heals and what harms. A
Stable creature's waking after 1d4 hours is left to the player, as
R26 has it.

Tests: `tests/unit/rulebook-spare.test.ts` (25),
`tests/unit/rulebook-short.test.ts` (the short words),
`tests/e2e/13-rulebook-spare.spec.ts`.

## R138. The Dodge action as the book has it

Whoever guarded themselves had Disadvantage on every attack roll against
them, from anybody and in any state, and nothing else. R79 said so of
the Advantage on Dexterity saving throws: the app played it for nobody.
The owner: "we start with the rules as rigid
as possible then make them lose not the other way around". Picks 944 to
948. Full worlds only; no new kind of line, and nothing new is kept.

**The book.**

- Dodge: "If you take the Dodge action, you gain the following
  benefits: until the start of your next turn, any attack roll made
  against you has Disadvantage if you can see the attacker, and you
  make Dexterity saving throws with Advantage."
- "You lose these benefits if you have the Incapacitated condition or
  if your Speed is 0."

Who guards themselves is read from the fight's lines as before
(`guard` on a stance, `src/shared/rulebook-tell.ts`): told the narrator
in the box on the fight's screen, a Monk's Patient Defense, a companion
told to, and whoever the app has guard. What that is worth is now asked
at each roll (`src/server/rulebook/dodge.ts`).

**A Dexterity saving throw of theirs has Advantage** (pick 944;
`dodgesNow`, `rollLean` in `src/server/rulebook/lean.ts`). Every
saving throw the app rolls asks there: a spell's, an area's, a
feature's, a blow's, and one rolled by hand. The roll says why: "Sam
Calloway guards themselves: Advantage on a Dexterity saving throw."
No other ability's, and no check.

**The Disadvantage is only against an attacker they can see** (pick
945; `dodgeIdle`, `leanNow` in `src/server/rulebook/stance.ts`). Who
sees whom is asked where a spell asks it (`cannotSee`, R117): not an
attacker who is Invisible or hidden, not through a Heavily Obscured
area, and nobody while they are Blinded themselves, unless Blindsight
or Truesight sees all the same. The roll then says why the guard gave
it nothing: "Sam Calloway's guard does not count here: Walter Brask is
Invisible." Whatever Advantage the attacker has for not being seen
stands with nothing against it.

**Whoever is Incapacitated or has a Speed of 0 has nothing of it**
(pick 946; `dodgeLost`). Incapacitated itself and the conditions that
bring it (Paralyzed, Petrified, Stunned, Unconscious, so whoever is at
0 Hit Points too); a Speed of 0 from Grappled, Restrained, a spell
that holds them or Exhaustion. Neither the Disadvantage nor the
Advantage then, and the attack roll says "Sam Calloway's guard does
not count here: Sam Calloway has a Speed of 0."

**The screen says who guards themselves** (pick 947;
`src/web/rulebook/FightScreen.tsx`): ", guards themselves" on their
card until their next turn begins, and not on somebody who is down.

**The lines say the whole of it** (pick 948; `DODGE_WORDS.gives`). The
line of a move told to the narrator and Patient Defense's own both
say: "attack rolls against them by anyone they can see have
Disadvantage, and their Dexterity saving throws have Advantage".

**The narrator** is taught nothing new.

**For other threads.** `leanNow` answers `notes` beside `better` and
`worse`: what changes nothing about an attack roll and is said under it
all the same. `guardWhy`, `DODGE_WORDS`; `dodgesNow`, `dodgeLost`,
`dodgeIdle`. Nothing of `gives` or `lifts` changed.

**Not done.** "You lose these benefits": the app asks at each roll, so
somebody whose Speed is 0 for a moment and then is not has their guard
again until their next turn. The Dodge action has no button of its own:
it is told the narrator in the box. Whom the app has guard is as it
was.

Tests: `tests/unit/rulebook-dodge.test.ts` (14),
`tests/e2e/13-rulebook-dodge.spec.ts`.

## R137. Protection from Evil and Good is held to the kinds the book names

The spell was cast and nothing of it was kept: the slot went, and an
Undead struck whoever it was on as if it were not there. The owner:
"we start with the rules as rigid as possible then make them lose not
the other way around". Picks 938 to 943. Full worlds only; no new kind
of line.

**The book.**

- "Until the spell ends, one willing creature you touch is protected
  against creatures that are Aberrations, Celestials, Elementals, Fey,
  Fiends, or Undead."
- "Creatures of those types have Disadvantage on attack rolls against
  the target."
- "The target also can’t be possessed by or gain the Charmed or
  Frightened conditions from them."
- "If the target is already possessed, Charmed, or Frightened by such
  a creature, the target has Advantage on any new saving throw against
  the relevant effect."

**It is on one person while it is held** (pick 938; the spell's line
in `SPELLS`, `src/shared/rulebook-spell-leaves.ts`; `guarded` in
`GIVEN_IDS`, `src/shared/rulebook-lasting.ts`). Ten minutes at most,
in a fight and after it, and gone when its caster lets it go or loses
their Concentration. The card says "protected from evil and good", and
the line of the casting "Sarah: now protected from evil and good."

**What somebody is, their sheet says** (pick 939; `kindOf`,
`GUARDED_KINDS` in `src/shared/rulebook-kind.ts`). A stat block brings
its kind, a character is a Humanoid, and "Kind of creature" on a
sheet's page says otherwise (R128). Whoever the app does not know the
kind of is held to nothing, as in R128.

**An attack roll of theirs against the target has Disadvantage**
(pick 940; `lastingGuard`, `guardLean`; `leanNow` in
`src/server/rulebook/stance.ts`). A blow by hand, a shot and a spell's
attack roll alike, with the reason in the roll: "Protection from Evil
and Good: Disadvantage against Sarah for an Undead." It is one more
reason among the roll's others, weighed as every Advantage and
Disadvantage is.

**Nothing of theirs leaves the target Charmed or Frightened** (pick
941; `guardProof` in `src/server/rulebook/proof.ts`; `keptOff` and
`heldOff` are told who would leave it). A spell, a feature's use, an
area they hold and what a blow of theirs leaves besides its damage are
asked the same way, and the line says why: "Sarah cannot be Charmed by
an Undead: Protection from Evil and Good." Whatever else the spell or
the blow does still happens: the damage, and any other condition. The
same from somebody who is none of the six takes hold as before.

**What one of them already left stays, and a new saving throw against
it has Advantage** (pick 942; `lastingGuardSave`; `rollLean` in
`src/server/rulebook/lean.ts`, and the spell's own saving throw in
`src/server/rulebook/cast.ts`). The saving throw the app makes as a
turn ends, and the spell rolled again by hand, name the reason:
"Protection from Evil and Good: Advantage on a new saving throw
against what left them Frightened." Against what a Humanoid left there
is none.

**The Cast form says what the app keeps** (pick 943; `GUARD_KEEPS`),
before the slot is spent.

**The narrator** is taught nothing new.

**For other threads.** A new Given id, `guarded`, at the end of
`GIVEN_IDS`; its `kinds` are kinds of creature here, not damage types.
`keptOff` and `heldOff` take the giver as an optional last argument: a
caller that leaves a condition on somebody for somebody else should
pass it. `GUARDED_KINDS`, `GUARD_OFF`, `lastingGuard`, `guardLean`,
`lastingGuardSave`. Nothing new is stored outside a dice line.

**Not done.** (A Ghost’s Possession, which this keeps off as well, is in
R276.) A card given by
hand or by the narrator has no giver the app knows, so it is put on
all the same, and a saving throw rolled by hand on the roll's screen
does not know what it is against. The target is not asked whether they
are willing, and Touch is not held to reach. Magic Circle, Hallow and
Dispel Evil and Good, which name the same kinds, are as they were.

Tests: `tests/unit/rulebook-guarded.test.ts` (15),
`tests/unit/rulebook-spell-leaves.test.ts` (the list),
`tests/e2e/13-rulebook-guarded.spec.ts`.

## R136. On a map Spike Growth hurts for every square of it somebody walks onto

Since R119 the spikes hurt for every 5 feet somebody travels in them,
and since R132 they lie on a map's squares. On a map they were
Difficult Terrain and no more: somebody could walk the whole of them
and take nothing. The owner: "we start with the rules as rigid as
possible then make them lose not the other way around". Picks 932 to
937. Full worlds only; no new kind of line.

**The book.**

- Spike Growth: "When a creature moves into or within the area, it
  takes 2d4 Piercing damage for every 5 feet it travels."
- "The area becomes Difficult Terrain for the duration."
- "Each square represents 5 feet."

**A step onto a square of the spikes is 5 feet travelled in them**
(pick 932; `hurtsOf` and `hurts` on a `Way`,
`src/shared/rulebook-board.ts`). From outside them or from another
square of them, straight or on the slant. A step out of them onto open
ground is none: the way in was counted as it was made.

**The damage is dealt as the step is taken** (pick 933; `walkWay` in
`src/server/rulebook/board.ts`, `squareHurt` in
`src/server/rulebook/area.ts`). A walk through the spikes is told a
stretch at a time: the walk to the square, then "Spike Growth: 2d4
Piercing damage for 5 feet travelled in the spikes (1 of 2), 2 + 2 =
4." A saving throw the same square asks on the way in comes first.
Each square is damage of its own, so a spell they hold is tried at
each, and whoever it brings down lies on that square with the feet
spent as far as they got. Where it ends the walker's own Spike Growth
the rest of the way is over the ground as it is then, and costs what
that costs.

**A way goes round the spikes where the feet allow it** (pick 934;
`waysOf`). A square outside them is reached without a step in them
where it can be, and the app's fighters who only come nearer take no
square of them.

**The screen says what a way costs before it is walked** (pick 935;
`hurtsSays`, `src/web/rulebook/FightScreen.tsx`). Under the map: "Sam
Calloway walks 30 feet, and has 0 left. On that way they take 2d4
Piercing damage twice in the spikes." A blow that needs such a way
says the same with it.

**The app's own fighter takes no way that could bring them down**
(pick 936; `fellsOn`). The dice at their most are held against their
Hit Points and Temporary Hit Points, for a way to somebody (`spotFor`)
and for the way out of the spikes (`stepsOut`). They shoot from where
they stand if they can. One the way cannot bring down walks it and
takes what it deals. Whoever is reached only through the spikes counts
as guarded when the app picks whom to go for, as with webs (`guarded`
in `src/server/rulebook/fight.ts`). The player's side is not held
back, as in R119.

**Take it back takes the whole walk** (pick 937; `linesToTakeBack`).
The stretches of one walk and what each square dealt are one doing,
however many lines they are.

**A move told to the narrator** on a map is walked by the same
`walkWay`, so it deals the same. **The narrator** is taught nothing
new.

**For other threads.** `hurts` on an `AreaMet` (what travelling a
square of it deals) and on a `Way` (which steps come onto such a
square, always there, empty for most); `hurtsOf`, `hurtsSays`,
`worstOn`; `hurt` on a `StrikePlan`. A spell whose `Leaves` say
`walks` needs nothing else for a map.

**Not done.** Somebody made to walk by *Command* (R123) goes over the
squares in one line and takes nothing for the spikes on the way. A
push, a shove or a drag through them. Whoever is dragged along by the
one who grapples them. The Cast form's words on getting out still give
the feet and the count as without a map. The camouflage is as in R119.
Outside a fight nothing is kept of it.

Tests: `tests/unit/rulebook-spikes-map.test.ts` (13),
`tests/unit/rulebook-zones.test.ts` (its Difficult Terrain test),
`tests/e2e/47-battle-map-spikes.spec.ts`.

## R135. Searing Smite keeps burning

Since R134 the app rolls Searing Smite's fire as the blow lands. What
the spell does after that was still by hand: a number under "Hit
Points" as each turn began, and "It is already cast" for the saving
throw. The owner: "we start with the rules as rigid as possible then
make them lose not the other way around". Picks 926 to 931. Full
worlds only; no new kind of line.

**The book.**

- Searing Smite: "At the start of each of its turns until the spell
  ends, the target takes 1d6 Fire damage and then makes a Constitution
  saving throw. On a failed save, the spell continues. On a successful
  save, the spell ends."
- "All the damage increases by 1d6 for each spell slot level above 1."
- Its Duration is 1 minute, and nobody concentrates on it.

**The casting leaves the fire on whoever was hit** (pick 926;
`seared`, `src/shared/rulebook-lasting.ts`, and Searing Smite's line in
`src/shared/rulebook-spell-leaves.ts`). For a minute, with the dice of
the spell slot it was cast with and its caster's spell save DC. It is
no condition and changes no roll. Their card on the fight's screen
says "seared, burns each turn". Whoever the smite itself killed is
left nothing.

**As each of their turns begins the app deals the fire** (pick 927;
`starts`, `turnBegins` in `src/server/rulebook/breakfree.ts`). 1d6, and
one more for each spell slot level above 1, in a line of the app's
own after the one that handed them the turn: "Searing Smite: 1d6 as
their turn begins, 3." It goes through Resistance like any damage,
and a spell they hold is tried by it.

**Then they make the saving throw** (pick 928; `save` on `starts`,
`saveAtStart`). Constitution against the caster's spell save DC, in a
line of its own after the fire's. Under it: "Searing Smite goes on.",
or "Searing Smite ends: nothing of it is left on Walter Brask.", and a
success takes off them everything that casting left. The fire is
dealt first either way, as the book has it. Whoever the fire killed
makes no saving throw.

**It is a saving throw like any other** (pick 929; `startAgain`,
`checkAgain` in `src/server/rulebook/lasting.ts`). A die of it thrown
again with Heroic Inspiration, or a failure mended, makes it again as
the same saving throw, with what a success ends, and the fire is not
dealt a second time. "Take it back" passes over both lines to the
turn that was ended.

**The forms say it before the spell is cast** (pick 930). The fight's
screen: "Searing Smite's fire is on the target for a minute, taking
1d6 Fire damage as each of their turns begins, and then making a
Constitution saving throw against the caster's spell save DC that ends
it on a success." The Cast form no longer sends the player to "It is
already cast" for it in a fight.

**"It is already cast" still rolls the saving throw by hand** (pick
931). In a fight a success takes the fire off them, as with every
spell rolled again (pick 215). It is left in for a turn the app did
not see.

**The narrator** is taught nothing new. The fire's line and the
saving throw's line are told as every such line is, and "seared" is
the screen's word, not one of the narrator's.

**Not done.** Outside a fight there are no turns: nothing is kept of
it there, and the fire and the saving throw are by hand as before. A
fight that begins after the casting does not find it. Dousing the
fire some other way is the narrator's to tell: the book names none.

Tests: `tests/unit/rulebook-searing.test.ts` (18),
`tests/unit/rulebook-spell-leaves.test.ts` (the list),
`tests/e2e/13-rulebook-searing.spec.ts`.

## R134. The spells cast as a blow lands go with that blow

Divine Smite was cast from the Cast panel like any spell: with no hit
before it, at anybody, and its damage was dealt by hand from "Hit
Points" (pick 88). The owner: "we start with the rules as rigid as
possible then make them lose not the other way around". Picks 917 to
925. Full worlds only; nothing new is kept but one optional field on a
casting's result.

**The book.**

- Divine Smite and Searing Smite: "Bonus Action, which you take
  immediately after hitting a target with a Melee weapon or an Unarmed
  Strike". Shining Smite's is the same but for "a creature".
- Ensnaring Strike: "Bonus Action, which you take immediately after
  hitting a creature with a weapon".
- Divine Smite: "The target takes an extra 2d8 Radiant damage from the
  attack. The damage increases by 1d8 if the target is a Fiend or an
  Undead." And: "The damage increases by 1d8 for each spell slot level
  above 1."
- Searing Smite: "As you hit the target, it takes an extra 1d6 Fire
  damage from the attack."
- Shining Smite: "The target hit by the strike takes an extra 2d6
  Radiant damage from the attack."
- Weapons: "A weapon is classified as either Melee or Ranged."
- Critical Hits: "If the attack involves other damage dice, such as
  from the Rogue’s Sneak Attack feature, you also roll those dice
  twice."
- Bonus Actions: "Various class features, spells, and other abilities
  let you take an additional action on your turn called a Bonus
  Action."

These four are every spell in the book with such a casting time; a
test holds the list against all of them.

**Such a spell waits for a hit** (pick 917; `ON_HIT`, `hitFor` in
`src/shared/rulebook-on-hit.ts`, `castSpell`). The hit is the newest
thing its caster did, when that was an attack that hit. With none it
is refused before anything is spent: "Divine Smite is cast as a blow
lands, and Sam Calloway has hit nobody just now. They attack first,
and cast it straight after an attack of theirs hits." A miss since,
or anything else of theirs since (another spell, a feature, a walk),
and the moment is gone: "It waits for the next attack of theirs that
hits." What others did meanwhile takes nothing from it, so whoever was
hit can answer with a Reaction first. In a fight the moment ends with
the turn; outside one, when the narrator has told of the hit. Where
the moment ends is this app's reading of "immediately".

**What the hit has to be made with** (pick 918; `madeWith`,
`wrongHit`, `RANGED_WEAPONS`). A smite goes with a Melee weapon by the
Weapons table, thrown or not (a Javelin that is thrown is a Melee
weapon still), and with an Unarmed Strike, and with no Ranged weapon:
"Divine Smite goes with a hit made with a Melee weapon or an Unarmed
Strike, and Sam Calloway hit with Longbow, a Ranged weapon." Ensnaring
Strike goes with any weapon and no Unarmed Strike. A weapon is known
by its name, so a "Longsword +1" is a Longsword; an attack the book
has no weapon for is taken by how it was made, hand to hand or from a
distance.

**It is for the one who was hit** (pick 919). Nobody is named for it,
and the forms offer nobody. Somebody else named through the app's
address is refused: "Divine Smite goes at the one who was hit: Walter
Brask. Nobody else can be named for it."

**The app rolls what it adds** (pick 920; `onHitDamage`). 2d8 Radiant
for Divine Smite, 1d6 Fire for Searing Smite, 2d6 Radiant for Shining
Smite, and a die more for each spell slot level above the spell's
own. It is dealt in the casting's own line, through whatever
Resistance they have, and the line says what it went with: "It goes
with Sam Calloway's hit with their Longsword." Nothing is dealt by
hand any more. Ensnaring Strike adds no damage as it hits: its saving
throw is rolled as before (R106).

**A Critical Hit rolls those dice twice** (pick 921; `strike` on a
`CastResult`). The hit's own line says whether it was one. The
casting's line: "a Critical Hit: its dice are rolled twice."

**Divine Smite has a die more for a Fiend or an Undead, by their
sheet** (pick 922; `kindOf`, R128). "Divine Smite: 1d8 more, since
Walter Brask is an Undead by their sheet." A sheet that says no kind
gets no die on a guess, and the line's dice say where that is mended:
"Kind of creature" on their sheet.

**A blow that dropped them leaves nothing to cast** (pick 923).
Whoever was hit is at 0 Hit Points or dead: the spell is refused and
nothing is spent. Its damage would be the same blow's, and the app
has no second blow to deal to somebody who is down.

**Both forms go by it** (pick 924; `src/web/rulebook/FightScreen.tsx`,
`src/web/rulebook/Cast.tsx`). On the fight's screen the spell's button
reads "After a hit" until there is one and cannot be pressed, and its
title says why; then it is cast with nobody pressed. The Cast form has nobody to
tick: "The one who was hit: nobody is ticked for it." Both say what
the app will roll.

**Cast with nothing rolled, it is held to nothing** (pick 925). "Only
cast it: roll nothing", as with every spell: for a blow the app did
not roll. "It is already cast" asks for no hit either.

**The narrator** is taught nothing new in its rules. The casting's
line names the weapon of the hit, as the hit's own line does.

**Not done.** Searing Smite's burning, its 1d6 as each of their turns
begins and the saving throw that ends it, was still "It is already
cast" and a number under "Hit Points" until R135. The
extra damage is a line of its own after the hit's, so somebody who
holds a spell makes a saving throw for each, where the book has one
blow. Smite of Protection (Paladin level 15) is still a note. An
Opportunity Attack's hit takes no smite, by the turn's own rule
(R53): a Bonus Action is for their own turn.

Tests: `tests/unit/rulebook-on-hit.test.ts` (22),
`tests/e2e/13-rulebook-on-hit.spec.ts`.

## R129. The rules that ask what kind of creature somebody is go by the sheet

Since R128 a sheet says what kind of creature somebody is, and the
rules that turn on it still asked the player. Turn Undead turned
whoever was ticked, a Construct made Shatter's saving throw as anyone
would, and Divine Sense named nobody. The owner: "we start with the
rules as rigid as possible then make them lose not the other way
around". Picks 909 to 916. Full worlds only; nothing new is kept.

**The book.**

- Turn Undead: "Each Undead of your choice within 30 feet of you must
  make a Wisdom saving throw."
- Sear Undead: "Each Undead that fails its saving throw against that
  use of Turn Undead takes Radiant damage equal to the roll’s total."
- Divine Sense: "you know the location of any creature of those types
  within 60 feet of yourself, and you know its creature type."
- Hurl Through Hell: "The target takes 8d10 Psychic damage if it isn’t
  a Fiend"
- Shatter: "A Construct has Disadvantage on the save."
- Blight: "A Plant creature automatically fails the save."

**A feature is told what each of them is** (pick 909; `kind` and
`kindSaid` on a `UsePerson`, `peopleOf` in
`src/server/rulebook/uses.ts`). Read from the sheet as the story plays
them, so a Druid in a Beast's form is still what they were. Left out
where the app does not know (R128, pick 900): such a one is held to
nothing.

**Turn Undead turns the Undead and nobody else** (pick 910; `TURNED`,
`src/shared/rulebook-classes.ts`). Somebody chosen whose sheet makes
them another kind is refused before anything is spent: no use of
Channel Divinity, no action, no line, and nobody else chosen with
them is turned either. The refusal is the one a spell gives (R128,
pick 906): "Turn Undead is for an Undead, and Callum Reyes is a
Beast." For a person whose sheet says nothing it goes on to say where
a sheet says otherwise.

**The form offers only who can be turned** (pick 911; `only` and
`none` on a feature's question of the kind `targets`,
`src/web/rulebook/Features.tsx`). Whoever is an Undead by their sheet,
and whoever has a sheet that says no kind. With nobody left to tick
the button stays off and the form says: "Nobody here is an Undead by
their sheet: "Kind of creature" on a sheet says what somebody is."

**A sheet that says no kind is turned on the player's word** (pick
912). A sheet taken from a stat block before R128, or a subclass's
companion. The line says so: "Dawn Reyes: no kind of creature is on
that sheet, so that it is Undead is taken on their word." With every
sheet saying a kind, the line leaves nothing to anybody's word.

**Divine Sense says who is one** (pick 913; `SENSED`). In the line
itself, which the narrator reads: "By their sheets, Walter Brask is
an Undead and Callum Reyes is a Fiend.", or that nobody else in the
scene is a Celestial, a Fiend or an Undead. A sheet that says no kind
is named as the narrator's to tell, and so is where each of them
is.

**Hurl Through Hell asks the sheet whether it is a Fiend** (pick 914).
The form's choice counts only where the sheet says no kind. Where the
sheet and the form differ the line says which it went by: "By their
sheet Walter Brask is a Fiend: no damage."

**A Construct makes Shatter's saving throw with Disadvantage** (pick
915; `KIND_SAVES`, `kindSave` in `src/shared/rulebook-kind.ts`,
`castSpell`). Said beside the roll: "Shatter: Disadvantage for a
Construct."

**A Plant fails Blight's without a roll** (pick 916). The whole of
the damage, and "Blight: a Plant fails without a roll." beside it. A
Plant that a Sorcerer's Careful Spell chose still succeeds: what the
caster chose for that one casting goes before what the spell says of
every Plant.

**The narrator** is taught nothing new in its rules. Divine Sense's
line names a kind of creature, as Turn Undead's always has.

**Not done.** Divine Smite's extra die against a Fiend or an Undead
came with R134, when the app began to roll its damage. Protection from
Evil and Good, Magic Circle,
Hallow, Dispel Evil and Good and Antilife Shell keep nobody out by
their kind. Banishment asks whether its target is of another plane (R172). Holy Nimbus's Advantage against a Fiend or an Undead is still
a tick. Detect Evil and Good is the narrator's to tell.

Tests: `tests/unit/rulebook-kinds-asked.test.ts` (22),
`tests/e2e/13-rulebook-kinds-asked.spec.ts`.

## R128. What kind of creature somebody is, and the spells for one kind only

The app kept no kind of creature at all. Hold Person and Charm Person
took hold of a Skeleton or a Wolf, Animal Friendship of a person, and
nothing said otherwise. The owner: "we start with the rules as rigid
as possible then make them lose not the other way around". Picks 899
to 908. Full worlds only, since only they cast spells; one optional
word on a sheet is new, and nothing else is kept.

**The book.**

- Creature Type: "Every creature, including every player character,
  has a tag in the rules that identifies the type of creature it is.
  Most player characters are of the Humanoid type."
- The same: "The types don’t have rules themselves, but some rules in
  the game affect creatures of certain types in different ways."
- A species: "Every species in “Character Origins” is Humanoid;
  playable non-Humanoid species appear in other books."
- Hold Person: "Choose a Humanoid that you can see within range."
- Charm Person: "One Humanoid you can see within range makes a Wisdom
  saving throw."
- Animal Friendship: "Target a Beast that you can see within range."
- Wild Shape: "Your game statistics are replaced by the Beast’s stat
  block, but you retain your creature type"
- Find Familiar: "though it is a Celestial, Fey, or Fiend (your
  choice) instead of a Beast."
- Wild Companion: "When you cast the spell in this way, the familiar
  is Fey and disappears when you finish a Long Rest."

**A sheet says what kind of creature they are** (pick 899; `kind` on a
sheet, `src/shared/rulebook-kind.ts`). One of the book's fourteen
words, or nothing. A sheet taken from a stat block brings the type its
heading names (`kindFrom`, `sheetFromStatBlock`): "Undead" for a
Skeleton, "Fiend" of "Fiend (Devil)", "Beast" of "Swarm of Tiny
Beasts". Where the book leaves a choice between kinds the first is
taken. That holds for an opponent brought in from the rule book and
for one a fight calls in.

**Not said, a person is a Humanoid** (pick 900; `kindOf`). A character,
somebody with no sheet, and a sheet written by hand with no Challenge
Rating are taken as Humanoid: the people of a world are people. A
sheet with a Challenge Rating and no kind was taken from a stat block
before sheets kept one, and a subclass's companion has a file that
says none: of those the app does not know, and it holds nobody to
what it does not know.

**The sheet's page says it by hand** (pick 901;
`src/web/rulebook/WorldRulebook.tsx`). "Kind of creature" beside the
Challenge Rating: "Not said" or one of the fourteen. What the page
says is what they are, whatever their stat block said.

**A Beast's form changes no kind** (pick 902; `shapedSheet`). A Druid
in a Wolf's form is held by Hold Person and is no Beast for Animal
Friendship.

**A familiar is a spirit** (pick 903; `src/server/rulebook/familiar.ts`).
Its sheet says Fey when it is called, in whatever form; a Druid's
Wild Companion is Fey by the book. When its page says Celestial or
Fiend it stays that through every later form. It is never a Beast.

**A spell for one kind is not cast at another** (pick 904; `KIND_SPELLS`,
`castSpell` in `src/server/rulebook/cast.ts`). Charm Person, Hold
Person, Calm Emotions, Dominate Person and Reincarnate are for a
Humanoid; Animal Friendship, Animal Messenger and Dominate Beast for
a Beast; Planar Binding for a Celestial, an Elemental, a Fey or a
Fiend; Raise Dead and Resurrection are not for an Undead. The casting
is refused before anything is spent: no spell slot, no action, no
line. With a higher slot every one chosen has to be of the kind. A
spell already cast that is only rolled again chooses nobody anew.

**A Tiny Beast** (pick 905). Animal Messenger is also refused at a
Beast whose sheet says a bigger size; a sheet that says no size is
let through.

**The refusal says both kinds** (pick 906; `wrongKind`). "Hold Person
is for a Humanoid, and Walter Brask is an Undead." So a refusal tells
the player what somebody is. When they are a Humanoid only because
their sheet says nothing, it goes on: "Their sheet does not say what
they are, and anyone it does not say of is taken as a Humanoid: "Kind
of creature" on their sheet changes it."

**The form says it first** (pick 907; `kindKeeps`). Under such a
spell, on the Cast screen and the fight's screen: "It is for a
Humanoid: not cast at any other kind of creature."

**The fighters the app plays** (pick 908) cast only spells that harm
or heal, none of these; a refusal there would be caught and the turn
would go on with something else, as with any other.

**The narrator** is told nothing new, and no kind by name.

**Not done.** Turn Undead still asked which of them are Undead, and
Shatter gave a Construct no Disadvantage, until R129. Divine Smite's
extra die against a Fiend or an Undead was the player's to say until
R134, and Protection from Evil and Good until R137. A sheet taken
from a stat block before this says no kind until it is taken again or
its page says one. A world's own species is taken as Humanoid like the
book's. Calm Emotions is held to the kind of whoever is chosen, not
to where they stand.

Tests: `tests/unit/rulebook-kind.test.ts` (23),
`tests/e2e/13-rulebook-kind.spec.ts`.

## R127. The fight's screen names a condition card on a fighter

A fighter's card on the fight's screen named what a line of the fight
had left on them and no card: somebody given a Poisoned or Exhaustion
card before the fight had Disadvantage on their attacks and fewer feet
to move, and the screen did not say why (R124 and R126 left it open).
The owner: "we start with the rules as rigid as possible then make
them lose not the other way around". Picks 893 to 898. Full worlds
only, since only they have a fight's screen; nothing new is kept
anywhere.

**The book.**

- Condition: "A condition doesn’t stack with itself; a recipient
  either has a condition or doesn’t. The Exhaustion condition is an
  exception to that rule."
- The same: "The definition of a condition says how it affects its
  recipient, and various rules define how to end a condition."

**A card of the book's is named on its fighter** (pick 893; `cardsOn`
in `src/shared/rulebook-short.ts`,
`src/web/rulebook/FightScreen.tsx`). After how they stand and what the
lines left, a fighter's card says the card in the book's own name, in
small letters like the rest: "Unhurt, poisoned". Exhaustion has its
level: "exhaustion 2", and plain "exhaustion" at level 1. It is said
for both sides, as the cards themselves are shown for everyone in the
scene.

**The screen is told which are cards** (pick 894; `carded` beside
`counted` in what `playView` of `src/server/rulebook/light.ts` sends).
Of the conditions that count on somebody's rolls, those with a card
of their own are named apart. What a line of the fight left is not
among them: the screen draws that from the lines, as before.

**Said once** (pick 895). A card of the same name as what a line left
on the same fighter is not said a second time, and neither is a Prone
card on somebody the screen already has on the ground: they either
have the condition or do not. Two cards of Exhaustion at two levels
are both said, since both count (R126, pick 888).

**Pointed at, it says how it lasts** (pick 896; `cardOnWords`). "Sarah
has the Poisoned card: it lasts until it is ended, and no turn of the
fight ends it." What a line left says its own ending there, such as
a save at the end of each turn.

**Only what the player may see** (pick 897). A card the player sees
and their character does not is named, as it is in "Who is here". A
sealed card is never told to the screen, and never counted.

**Only the book's conditions** (pick 898). A card that is none of the
book's fifteen, such as a hurt leg, changes no roll of the fight and
is not named there; it is on the story's page as before.

**The narrator** is told nothing new.

**Not done.** The card cannot be opened or ended from the fight's
screen: that is done in "Who is here" on the story's page.

Tests: `tests/unit/rulebook-cards-on-fighters.test.ts` (12),
`tests/e2e/13-rulebook-cards-on-fighters.spec.ts`.

## R126. Exhaustion slows

The app took 2 off every roll for each level of Exhaustion and left
Speed alone: somebody at level 3 crossed a fight as fast as ever. The
owner: "we start with the rules as rigid as possible then make them
lose not the other way around". Picks 887 to 892. Full worlds only,
since only there is Speed counted; nothing new is kept anywhere.

**The book.**

- Exhaustion: "Your Speed is reduced by a number of feet equal to 5
  times your Exhaustion level."
- The same: "This condition is cumulative. Each time you receive it,
  you gain 1 Exhaustion level."
- The Dash action: "The increase equals your Speed after applying any
  modifiers."

**5 feet off for each level, wherever Speed is counted** (pick 887;
`tiredFeet` in `src/shared/rulebook-play.ts`, `vitalsNow` in
`src/server/rulebook/used.ts`). Somebody with a Speed of 30 and an
"Exhaustion 2" card has 20. Everything that asks their Speed asks
that one place, so it holds for the feet of a turn, for the Dash
action (which gives the slowed Speed again), for the way out of a
spell's area and the way in after somebody, for a move a Command has
them make, for a feature that costs feet, and for the fighters the
app plays. Speed never goes below 0.

**Two cards count together** (pick 888). "Exhaustion" and "Exhaustion
3" on one person take 20 feet off, as they take 8 off a roll.

**Held is still 0** (pick 889). Grappled, Restrained and the others
that say "Your Speed is 0 and can't increase" leave it at 0 whatever
else is on them.

**The fight's screen says why** (pick 890;
`src/web/rulebook/FightScreen.tsx`). The feet left of the turn are
the slowed ones ("Move 20 feet"), and a line beside them says
"Exhaustion: 10 feet off their Speed". Nobody else's turn is
shorter, and theirs says nothing of it.

**The card's page says it** (pick 891; `src/web/play/Conditions.tsx`).
In a world played the Full way an Exhaustion card's page has "On
Speed: Their Speed is 10 feet less: 5 for each level.", and the form
that gives the card says "Their Speed is 5 feet less for each
level." In Light the app counts no Speed, and says nothing of it.

**The sheet is as it was** (pick 892). The card slows, not the sheet:
their own page shows the Speed they have without it, and it is back
the moment the card ends. A rest that takes a level off (R125) gives
5 feet back, and Undo takes them away again.

**The narrator** is told the feet somebody has left to move, as
before, and never the condition's name.

**Not done.** Somebody Exhaustion alone has brought to a Speed of 0
still gets up from Prone: "If your Speed is 0, you can't right
yourself" is asked of holds only. Outside a fight the app counts no
feet, so the card slows nothing there. Level 6, at which the book
says the creature dies, is not given.

Tests: `tests/unit/rulebook-exhaustion-slows.test.ts` (16),
`tests/e2e/13-rulebook-exhaustion-slows.spec.ts`.

## R125. A rest takes a level of Exhaustion off by itself

A Long Rest named the Exhaustion card and left the change to the
player: "A level of Exhaustion comes off a card by hand, and the line
reminds you." Whoever forgot kept 2 off every roll for nothing, and
whoever took two levels off was never told no. The reason given was
that Undo could not put the level back (pick 29). Since R124 a line
can name its cards, so it can. The owner: "we start with the rules as
rigid as possible then make them lose not the other way around".
Picks 878 to 886. Full worlds only; no new table and no new kind of
line.

**The book.**

- A Long Rest: "If you have the Exhaustion condition, its level
  decreases by 1."
- Exhaustion: "This condition is cumulative. Each time you receive it,
  you gain 1 Exhaustion level." And: "Finishing a Long Rest removes 1
  of your Exhaustion levels. When your Exhaustion level reaches 0, the
  condition ends."
- A Ranger's Tireless, level 10: "Whenever you finish a Short Rest,
  your Exhaustion level, if any, decreases by 1."
- Dehydration: "Exhaustion caused by dehydration can't be removed
  until the creature drinks the full amount of water required for a
  day."
- Malnutrition: "Exhaustion caused by malnutrition can't be removed
  until the creature eats the full amount of food required for a
  day."

**The rest gives the card its lower name** (pick 878; `named` on the
line, `renameCondition` in `src/server/rules/conditions.ts`). A level
of Exhaustion is part of a card's name: "Exhaustion 3". A Long Rest
that finds such a card on somebody who takes it writes the card's
number and its new name on its own line, and the card reads
"Exhaustion 2" from then on. It is the same card, with the cause, the
words and the day it was given that it had: only the name is the
line's doing. Level 2 becomes the plain "Exhaustion", which is how
the form that gives the card writes level 1. The line says it in
words the narrator reads as well: "The rest takes one level of
Exhaustion off Sarah: level 3 is level 2 now."

**At level 1 the card ends** (pick 879). "When your Exhaustion level
reaches 0, the condition ends": the rest ends the card as a spell
ends one (R124, `cards` on the line), with "A Long Rest." as the
reason. The line: "Sarah's Exhaustion ends with the rest."

**Taken back, they have the level they had** (pick 880; `cardsBack`
and `endCards` in `src/server/rulebook/cards.ts`). Undo takes the
name away with the line, or the ending, and "Put it back" gives it
again. Three nights taken back one by one give three levels back,
each night its own. A rest made again by Heroic Inspiration (a Hit
Point Die thrown again) starts from the level before it and takes
one off, not two. A card ended by hand or taken away for good stays
so whatever is taken back, as in R124.

**Hunger or thirst keeps it, by the player's word** (pick 881; `keeps`
on the request). The app counts no food and no water (pick 509), so
it cannot know where a level came from. Each of those who rest with
Exhaustion has a tick on the Rest screen: "It comes of hunger or
thirst, and stays". Ticked, the rest takes nothing off them, and the
line says why: "Sarah's Exhaustion stays at level 3: hunger or thirst
keeps it." It is said of each of them apart, and it is not ticked to
begin with: the book's rule is that the level comes off.

**The screen says it beforehand** (pick 882; `easedPlan` in
`src/shared/rulebook-rest.ts`, `src/web/rulebook/Rest.tsx`). Under
each of them who has it: "Exhaustion 3: the rest takes one level off,
and the card reads Exhaustion 2 after it.", or "Exhaustion 1: the
rest ends it, and the card is taken off them." What a Long Rest does
now ends with "and one level of Exhaustion comes off whoever has
it." Somebody who is not ticked to rest is told nothing.

**A Short Rest takes none off, but for a Ranger who is Tireless**
(pick 883). From level 10 a Ranger's Short Rest does what a Long Rest
does to the card, and the screen shows their line and their tick on
a Short Rest too. Their note under Features is no longer marked
"Yours to call". Nobody who rests beside them loses a level by it.

**Only who rests** (pick 884). Somebody in the scene who sits the
rest out keeps their level, and so does somebody who is not there.

**With two cards of it the higher is eased** (pick 885). The book has
one level on a creature, and "This condition is cumulative." Somebody
can carry "Exhaustion" and "Exhaustion 3" at once, and their rolls
count the levels of both together. The rest takes its one level off
the higher card.

**Lines written before are as they were** (pick 886). A rest taken
before this named the level for the player (`exhaustion` on a
result), changed no card, and still reads "Exhaustion 2 is on their
card, and a Long Rest takes one level off: change the card". Nothing
is changed after the fact.

**For other threads.** A line of dice has one more field that may be
left out: `named`, the cards it gave another name, each with its
number and the name. The world's cards have one more kind of entry,
`condition_name`, kept with the card it names; no table changed.
`listConditions` answers a card under its newest name. Whoever
deletes a line to make it again calls `cardsBack` first, as before.
Nothing of `gives` or `lifts` changed.

**Not done.** Exhaustion slows: "Your Speed is reduced by a number of
feet equal to 5 times your Exhaustion level." That is R126. Level 6,
at which the book says
the creature dies, is still not given (the card stops at 5). The app
gives nobody Exhaustion for hunger, thirst, a forced march or a night
without sleep: those are the story's, and a card by hand. A sealed
card of Exhaustion is not found by the rest. Greater Restoration
takes a level off (R171).

Tests: `tests/unit/rulebook-rest-exhaustion.test.ts` (34),
`tests/unit/rulebook-rest.test.ts`,
`tests/e2e/13-rulebook-rest-exhaustion.spec.ts`.

## R124. A card a spell or a feature ended comes back when its line is taken back

A Lesser Restoration cast and then taken back gave its spell slot back
and left the Poisoned card gone all the same: a cure for nothing, as
often as it was pressed. The same with Lay On Hands and its pool, and
with Restoring Touch. The app said so itself (pick 198: "Undo brings
the line back and not the card"). The owner: "we start with the rules
as rigid as possible then make them lose not the other way around".
Picks 872 to 877. Full worlds only; no new table and no new kind of
line.

**The book.**

- Lesser Restoration: "You touch a creature and end one condition on
  it: Blinded, Deafened, Paralyzed, or Poisoned."
- Spell slots: "When you cast a spell, you expend a slot of that
  spell's level or higher". What a casting costs and what it does are
  one thing: a casting that never happened ended nothing.
- Lay On Hands: "You can also expend 5 Hit Points from the pool of
  healing power to remove the Poisoned condition from the creature".
- Restoring Touch: "You must expend 5 Hit Points from the healing pool
  of Lay On Hands for each of these conditions you remove".

**Why it went wrong.** What a line of the fight leaves on somebody is
read back from the story's lines, so taking a line back has always
brought it back. A card is not: it is kept with the world's cards,
where it can be given by hand, read from a reply, and stand in more
than one story. The spell ended the card there, and nothing in the
story said which card it was.

**The line names the cards it ended** (pick 872; `cards` on the line,
`src/server/rulebook/cards.ts`). A casting or a feature that takes a
card off somebody writes that card's number on its own line, beside
what it lifted, and the card is ended as the line is written, as that
line's doing (`writeRoll` in `src/server/rulebook/dice.ts`). The words
are the ones they were: "The Poisoned card is taken off Sarah."
Nothing else is kept for it.

**Taken back, the card stands again** (pick 873; `revertEvent` in
`src/server/play.ts`). Undo on the story's page and "Take it back" in
a fight take the ending away with the line, so the card is as it was
before: nothing says it was ever ended. The spell slot, the pool or
the use comes back with it, as it always did.

**Put back, it is ended again** (pick 874; `putOn`). "Put it back"
ends the cards the line names once more, with the spell or the
feature as the reason and the scene's clock as the time, as when the
line was first written. It can go back and forth as often as Undo
can.

**A reply taken back takes the casting before it** (pick 875). A
casting made before something was said to the narrator belongs to
that exchange. Undo takes the exchange off whole, and the card stands
again; a telling that is swapped for another one does the same for
every line it leaves and every line it comes back to.

**Only the line's own ending is touched** (pick 876). A card ended by
hand, or by what the notes read in a reply, stays ended whatever is
taken back. A card taken away for good after the casting stays away.
A card ended by hand between Undo and "Put it back" keeps the hand's
ending, and taking the line back once more leaves it.

**A line made again** (pick 877; `src/server/rulebook/inspire.ts`,
`mend.ts`). Heroic Inspiration and a mended roll delete a line and
make it again. The cards it ended stand again first, and the new line
ends them as its own, so that taking the new line back finds them.

**For other threads.** A line of dice has one new field that may be
left out: `cards`, the numbers of the cards it ended. Nothing of
`gives` or `lifts` changed shape, and what a subclass's own feature
lifts ends a card as before. Whoever writes a line that ends a card
puts the card's number in `cards` and writes the line with
`writeRoll`; whoever deletes such a line to make it again calls
`cardsBack` first.

**Not done.** A Long Rest left a level of Exhaustion to the player
(pick 29) until R125, which makes it the app's own with a line that
names its cards. Memorize Spell changes the sheet that is kept,
and Undo leaves it as swapped (pick 315), which its card says before
it is pressed. Experience stays on the sheet (pick 60). A sealed card
is not found through the door a line is written by, so no spell ends
one and none comes back. The fight's screen showed what a line left on
somebody and not a card of the same name, until R127.

Tests: `tests/unit/rulebook-cards-back.test.ts` (18),
`tests/e2e/13-rulebook-cards-back.spec.ts`.

## R123. A move a Command has somebody make goes through the areas on its way

Somebody told to flee ran 60 feet and stood in the webs, the grease or
the spikes all the same, with nothing taken on the way; somebody told
to approach walked up to a caster with spirits about them and the
spirits asked nothing. The owner: "we start with the rules as rigid as
possible then make them lose not the other way around". Picks 863 to
871. Full worlds only; no new table and no new kind of line.

**The book.**

- Command: "Flee. The target spends its turn moving away from you by
  the fastest available means." "Approach. The target moves toward you
  by the shortest and most direct route, ending its turn if it moves
  within 5 feet of you." Nothing in the spell spares whoever is hurt by
  doing as they are told.
- Difficult Terrain: "If a space is Difficult Terrain, every foot of
  movement in that space costs 1 extra foot."
- Spike Growth: "When a creature moves into or within the area, it
  takes 2d4 Piercing damage for every 5 feet it travels."
- Spirit Guardians: "whenever a creature enters the Emanation or ends
  its turn there, the creature must make a Wisdom saving throw." "A
  creature makes this save only once per turn."
- Web: "The first time a creature enters the webs on a turn or starts
  its turn there, it must succeed on a Dexterity saving throw or have
  the Restrained condition while in the webs or until it breaks free."
- Opportunity Attacks: "The attack occurs right before the creature
  leaves your reach."

**A flight leaves what they stand in** (pick 863; `wayOf` and
`walkWay` in `src/server/rulebook/area.ts`, `follow` in
`src/server/rulebook/command.ts`). The feet of the flight, their Speed
and as much again with the Dash action, are walked through every area
they stand in. The flight's own line is the one it was, and a line
follows for each area: "That takes Walter Brask out of the webs: 20
feet of the way, since every foot there costs 1 extra." What the area
had left on them goes with it, as when they walk out by themselves
(R107), and the end of that turn asks its saving throw of them no
more.

**Each area costs its own way, the nearest edge first** (pick 864), as
it does at its own button. With feet for the first and not for the
second they are out of the one and stay in the other: "Walter Brask
does not get out of the spikes: that takes 40 feet of movement (every
foot there costs 1 extra), and the way has 10 left." The move ends
there.

**The spikes hurt for the feet travelled** (pick 865): four times on
the 40 feet out, each a line of its own (R119), and for the feet of
somebody who does not get out as well: 30 feet of movement are 15 feet
travelled, and the damage three times. Whoever it brings down lies in
the spikes: "Walter Brask goes down in the spikes before they get
out."

**It is no choice** (pick 866). The app's own fighter stays off a way
through the spikes that could bring them down (R119) when the way is
theirs to choose. Told to flee or to approach, they take it.

**An approach goes out of what they stand in and into what the caster
stands in** (pick 867). An area both stand in lies between nobody.
Out of the others as a flight goes; then into every area the caster
stands in or has around them, as somebody goes in who walks up to
strike (R109, R113): "Walter Brask goes into the spirits after Sam
Calloway: 15 feet of movement." They stand in it from then on, with
half their Speed in the spirits and the spikes' damage on the way in.
Approach takes no Dash: the feet are their Speed. Its own line says
only that they set out, "they move toward Sam Calloway by the shortest
way.", and the last line how it ended: "Walter Brask is within 5 feet
of Sam Calloway, and the turn ends.", or "Walter Brask does not reach
Sam Calloway this turn, and the turn ends." With too few feet for a
way in they stop at its edge, and the line says what it would have
taken. With no area on the way both moves are the one line they were
(R104).

**The area asks of them what it asks of whoever enters** (pick 868):
the spirits' Wisdom saving throw for 3d8 or half, the webs' Dexterity
saving throw or Restrained, the sleet's or Prone. Once in a turn: the
end of that turn in the spirits asks nothing more. A Stinking Cloud
asks nothing of whoever comes into it (R114), and somebody in a
10-foot square of grease is reached from its edge (R109).

**The blow at their back** (pick 869). Somebody of the player's side
who is made to run is struck first by the enemies they leave, at once,
and walks the way after it if they are still on their feet: brought
down by the blow, they lie where they stood and no spike touches them.
When it is an enemy who runs, the app walks the way at once, and the
blow somebody of the player's side may strike as they go is offered
after it, to whoever is still up to be struck. A pick: the Hit Points
come out the same either way round, and the turn does not have to wait
twice.

**Taken back together** (pick 870). The move's line, the blows at
their back and every line of the way are one doing: "Take it back"
takes them all, and never the last stretch of the spikes alone.

**The form** (pick 871) says it before the spell is cast: "The move
goes through what is on its way: out of a spell's area they stand in,
and into one whoever commanded them stands in, with the saving throw
and the damage that asks."

**For other threads.** Nothing of `gives` or `lifts` changed shape,
and no line has a new field: a way's lines carry `out` or `into` as
every way out or in does, and the move's own line carries the first
of them beside `obeys`. `wayOf(world, storyId, meId, toId?)` says what
lies on the way of a move the app makes, and `walkWay` walks it with
the feet the move has: for a spell that throws or drags somebody they
are the place to begin. Neither knows a map: on one a commanded move
is walked over its squares, and meets only the areas on the square it
ends on (R132).

**Not done.** With both of them in the same area the app does not
know the feet between them, and the spikes do nothing for the walk
across. With too few feet for a way in they stop at its edge, where by
the book they would go in as far as their feet take them. The flight's
feet are counted from the Speed they have as the turn begins: halved
in the spirits, it stays halved after they are out. Other moves that
are not somebody's own way are not walked: a push, a shove, a throw,
somebody dragged in a grapple, the flight of somebody Frightened by
Turn Undead. They stand in the area still.

Tests: `tests/unit/rulebook-commanded-way.test.ts` (25),
`tests/e2e/13-rulebook-commanded-way.spec.ts`.

## R122. A spell's Resistance: Protection from Poison, Protection from Energy, Stoneskin

Three spells that give Resistance left nothing: each was cast, and the
halving of the damage was left to the player to remember. The owner:
"we start with the rules as rigid as possible then make them lose not
the other way around". Picks 856 to 862. Full worlds only; no new table
and no new kind of line.

**The book.**

- Protection from Poison: "You touch a creature and end the Poisoned
  condition on it." And: "For the duration, the target has Advantage on
  saving throws to avoid or end the Poisoned condition, and it has
  Resistance to Poison damage."
- Protection from Energy: "For the duration, the willing creature you
  touch has Resistance to one damage type of your choice: Acid, Cold,
  Fire, Lightning, or Thunder."
- Stoneskin: "Until the spell ends, one willing creature you touch has
  Resistance to Bludgeoning, Piercing, and Slashing damage."
- Resistance: "If you have Resistance to a damage type, damage of that
  type is halved against you (round down)."
- No Stacking: "Multiple instances of Resistance or Vulnerability that
  affect the same damage type count as only one instance."

**The Resistance is with their Hit Points** (pick 856;
`src/shared/rulebook-lasting.ts`, `vitalsNow` in
`src/server/rulebook/used.ts`). The casting's line leaves "resists" on
whoever it is cast on, with the damage types (`kinds`). Wherever damage
is dealt them, by a blow, a spell, an area or by hand, damage of such a
type is halved, rounded down, and the line says so: "Resists Poison
damage: halved." It counts once beside a Resistance of their own, or
the same spell cast twice.

**It lasts as long as the spell does** (pick 857). An hour for all
three, so the app keeps it past the fight and outside one: a rest as
long, the story's clock or the end of its scene ends it (R100).
Protection from Poison is held by nobody. Protection from Energy and
Stoneskin last while their caster concentrates: another spell that is
held ends them, and cast again by the same caster they are on the new
one alone.

**Protection from Poison ends the Poisoned condition** (pick 858) as
Lesser Restoration ends its one (R121): a card of that name is taken
off them, and so is what a line of the fight left, with what rides on
it. "Spell. Sam Calloway casts Protection from Poison at Sarah. Sarah
is no longer Poisoned." It has one condition to end, so nothing is
asked. Cast on somebody who is not Poisoned it was not cast for
nothing, and its line says nothing of an ending. It is for one
creature, who is named; its caster can be the one.

**Advantage on saving throws to avoid or end the Poisoned condition**
(pick 859; `rollLean` in `src/server/rulebook/lean.ts`). The line
leaves "braced" on them, with the condition (`against`). Every saving
throw the app rolls that is made against that condition has Advantage,
and says why: "Protection from Poison: Advantage on a saving throw to
avoid or end the Poisoned condition." That is a spell whose failed
save gives the condition, the save a turn begins with in a Stinking
Cloud, a blow's rider, one made again to end it, and one the narrator
asks for and says is against it. Where no saving throw is made (Ray of
Sickness, on a hit) the condition takes hold all the same. A saving
throw against Poison damage alone is not one "to avoid or end the
Poisoned condition", and has none.

**Protection from Energy's type is chosen with the casting** (pick
860): one of the book's five. With none said, or another: "Say which
damage type Protection from Energy gives: Acid, Cold, Fire, Lightning,
Thunder." Nothing is spent. Cast on nobody it is its caster's own. Two
casters can give somebody two types.

**Stoneskin** (pick 861) is the same with the three types its
sentence names, on one creature.

**The screen** (pick 862). Each form says what the app keeps before
the spell is cast, and for Protection from Poison what it ends: "The
app ends the Poisoned condition on whoever it is cast on: a card of
that name is taken off them, and so is what a line of the fight left
on them." Protection from Energy's type is a list. A fighter's card
shows "resists Fire" and "better saves against Poisoned". For a saving
throw rolled by hand, the roll's screen offers the tick it offers a
Dwarf, "This is a saving throw to avoid or end the Poisoned condition
(Protection from Poison)", and says the Advantage before the die is
thrown.

**For other threads.** Two new things a line can leave: "resists" with
`kinds`, the damage types by the book's names, and "braced" with
`against`, a condition's key. Both are new optional fields on what is
left; nothing of `gives` or `lifts` changed shape. `lastingResists` and
`lastingBraced` read them back. `more` on a line of `SPELL_ENDS`: the
spell does more than end the condition. A file of a world's own
subclass can name the two in what a feature leaves, but has no way to
say the types or the condition, so nothing of it counts there: such a
file gives Resistance with a state's `resist`. On a map nothing
changes: none of the three is an area.

**Not done.** "You touch", and "willing": no spell of Touch is held to
reach, and nobody is asked whether they are willing. Stoneskin's
diamond dust, "which the spell consumes", was not kept here; it is asked
for and used up since R267. The line that halves damage says "Resists Poison
damage: halved." and not which spell gave the Resistance; the card
does. A saving throw the narrator asks for without saying what it is
against has the Advantage only when the tick on its card is set. Other
spells that give Resistance do more besides and are not kept: Gaseous
Form, Aura of Life, Heroes' Feast. Warding Bond and Fire Shield are R168.

Tests: `tests/unit/rulebook-spell-resistance.test.ts` (29),
`tests/unit/rulebook-spell-leaves.test.ts`,
`tests/e2e/13-rulebook-resistance.spec.ts`.

## R121. Lesser Restoration: it ends one condition, whatever gave it

Lesser Restoration did nothing: its line said that it was cast, and what
it ended was left to the player to take off by hand. The owner: "we
start with the rules as rigid as possible then make them lose not the
other way around". Picks 849 to 855. Full worlds only; no new table and
no new kind of line.

**The book.**

- Lesser Restoration: "You touch a creature and end one condition on
  it: Blinded, Deafened, Paralyzed, or Poisoned."

**It ends the condition both ways the app keeps one** (pick 849;
`src/shared/rulebook-restore.ts`, and `castSpell` in
`src/server/rulebook/cast.ts`). A condition is on somebody as a card of
the world's, and as what a line of the fight left on them: Hold
Person's hold, Blindness/Deafness's blindness, a poisoning. Cast on
them, the spell takes off every line that left that condition and ends
a card of that name, and its line says so: "Spell. Sam Calloway casts
Lesser Restoration at Sarah. Sarah is no longer Paralyzed." What rides
on a poisoning goes with it (R114). For a card the line adds "The
Poisoned card is taken off Sarah." There is no roll: a Bonus Action
and a level 2 spell slot.

**The spell that gave it is not ended** (pick 850). The book ends the
condition and says nothing of the spell: whoever holds Hold Person
holds it still, on nobody, and it asks its saving throw of nobody. A
pick: the book names no exception for a condition a spell gave, and
nothing in it puts the condition back.

**One condition** (pick 851). With exactly one of the four on them,
that one ends and nothing has to be said. With several, the casting is
refused until it says which, and nothing is spent: "Sarah is Paralyzed
and Poisoned: say which of them Lesser Restoration ends." A card and a
line of the fight that say the same are one condition, and both go;
ones that say different things are two. A condition that is not one of
the four is refused by name: "Lesser Restoration ends one of these:
Blinded, Deafened, Paralyzed or Poisoned."

**With none of the four on them it is cast all the same** (pick 852).
The book lets a creature be touched whatever is on it, and the story
may tell of a poison the app keeps no card for. The spell slot is
spent, and the line says what the app found: "Sarah has none of
Blinded, Deafened, Paralyzed and Poisoned: no card and no line of the
fight says so, and Lesser Restoration ends nothing." The same when the
casting names one they do not have: "Sarah is not Deafened: no card and
no line of the fight says so, and Lesser Restoration ends nothing."
The narrator is given the spell's own words as for every spell.

**One creature, who is named** (pick 853): "You touch a creature".
With nobody named: "Say who Lesser Restoration is cast on." With two:
"Lesser Restoration is for one creature." Its caster is a creature
too, and can be the one.

**A sealed card is not found** (pick 854). The spell looks through
the door every screen looks through: a condition the player may not
see is not ended, and the line does not tell of it.

**The screen** (pick 855). The spell's form says what the app does
with it before it is cast: "The app ends one condition on whoever it
is cast on: Blinded, Deafened, Paralyzed or Poisoned. A card of that
name is taken off them, and so is what a line of the fight left on
them. With more than one of these on them, say which." The condition
is a list that starts at "The one they have", and the button is not
held back by it. Both forms forget what was chosen once the spell is
cast, and the fight's screen when a new turn begins, so that one
casting's choice is not the next one's. On the story's page the
button waits until somebody is ticked, for this spell and for any
other that has to name somebody.

**Mended in passing.** A casting's short words called everything its
line took off somebody "free of" the spell cast. That is so only for
the spell's own hold. A spell attack that destroyed the last duplicate
of a Mirror Image read "free of Fire Bolt"; it no longer does.

**For other threads.** `ended` on a casting's result for one target:
`{ what, asked? }`, where `what` is the condition's key or "" for
nothing. `ends` on a spell's view, the form's words. `none` on a
spell's view `choice`: the form's words for choosing nothing, where
that is allowed. A casting's line can now lift a bare
`{ personId, what }`. Nothing of `gives` or `lifts` changed shape. A
spell that ends a condition is a line in `SPELL_ENDS`; one that ends
Charmed has to lift what Hypnotic Pattern has ride on its charm as
well.

**Not done.** "You touch": no spell of Touch is held to reach. Take it
back puts back what the lines of the fight had left on them, and not a
card the spell ended, which is given again by hand; a class feature
that ends a condition does the same. Somebody holding a spell that
holds nobody is still named as concentrating on it. Greater
Restoration is not kept yet; Protection from Poison is R122.

Tests: `tests/unit/rulebook-lesser-restoration.test.ts` (29),
`tests/e2e/13-rulebook-restore.spec.ts`.

## R120. Making a character is pages, one question at a time

The steps of R35 stood under one another on the sheet, most options were
only a name, and what one does was told after it was chosen or not at all.
Whoever plays asked for pages that go step by step, with race first, then
class, scores, the class's options and spells, and every option described.
The rules underneath (`rulebook-maker.ts`) are the same ones.

**The pages,** in order: race, what that race chooses, class and level,
background, ability scores, skills and tools, subclass, the class's own
choices, the feat's choices, spells, equipment, and a last look over all of
it. A page with nothing to ask is not there (a Fighter has no spells, a
Dwarf chooses nothing of its own), and a world played Light has no spells
and no equipment.

**An option is told before it is chosen.** Each has a line or two in the
app's own words, the facts that matter to the choice, and a button that
opens the rule book's whole text in place, with its credit. Spells carry the start
of their text and "All of it".

**Nothing moves by itself.** A new page starts at its top. From then on only
the player scrolls it or opens and closes a part of it: the last tick of a
list closes nothing.

What was chosen without being asked (picks 700 to 712):

- 700. "Race" on the screen, the word everybody uses, with one line that the
  rule book says species. The code and the file keep "species".
- 701. The background comes before the scores, because it raises three of
  them, and before the skills, because it gives two.
- 702. On a wide screen the pages are a list on the left with what is left on
  each; on a phone that list is behind one button at the top.
- 703. A page can be left unfinished, except race, class and background,
  which the later ones need. The last page lists what is open, each a press
  away from where it is chosen.
- 704. "Difficulty" of a class is the book's own Complexity.
- 705. A change on an earlier page keeps every later answer that still fits
  and takes out the ones that do not (`changeDraft`). Scores nobody touched
  follow the new class; typed ones stay.
- 706. The last page saves in one press, or puts it all on the sheet to be
  changed by hand first.
- 707. The four boxes that fill a sheet with the book's suggestions are still
  there, folded, as "Fill it in quickly instead". The lines it leaves open
  have a button under them that opens the pages with those four answered.
- 708. "Give them a class" and adding a player open the pages at once. The
  "Sheet" button opens the sheet.
- 709. Someone begun and not saved is kept while the app is open: closing the
  pages or the sheet, by Escape too, loses nothing, and the pages open again
  where they were left. "Start again" forgets it. Loading the app anew does
  too.
- 710. The browser's Back, a phone's own among them, goes to the page before,
  and closes the pages from the first one.
- 711. Several spells can be open to read at once. Opening one closes none.
- 712. The world's own backgrounds stand after the book's under "Of this
  world", told as fully.

713 to 730 are not used.

Where it is: `src/shared/rulebook-creation.ts` (which pages, what is open,
what a change does), `rulebook-pitches.ts` (the app's words),
`rulebook-things.ts` (where the book prints an option, a tool or a thing),
`src/web/rulebook/CreateCharacter.tsx`, `CreatePages.tsx`, `SpellPicks.tsx`,
`BookWords.tsx`, `begun.ts`. Tests: `tests/unit/rulebook-creation.test.ts`,
`tests/e2e/44-create-character.spec.ts`, and the older ones of R35 to R44.

## R130. A fight on squares: distance, walking, cover and sizes

The owner, 28 December: "I need you to start planning battle maps and
keeping postions of all in combat on the map." The plan was agreed the
same day, and this is its first step: what the book says of a grid, as
plain functions with no screen, no server and no story in them
(`src/shared/rulebook-map.ts`). Picks 800 to 806.

**The book** ("Playing on a Grid", "Moving Around Other Creatures",
"Creature Size and Space", "Cover"; every sentence is quoted beside the
code that follows it, and `tests/unit/rulebook-map.test.ts` finds each in
`rulebooks/srd-5.2.1`).

- "Each square represents 5 feet." A diagonal step costs what a straight
  one does, and none crosses the corner of a wall or a large tree.
- Difficult Terrain costs 1 extra foot for every foot, "even if multiple
  things in a space count as Difficult Terrain". Crawling and dragging
  somebody each cost 1 more on top of that.
- Nobody walks through an enemy, but for one who is Incapacitated, Tiny,
  or two sizes larger or smaller. Nobody stops on another's square.
- Whoever is Frightened does not walk nearer to what they fear.
- A Large creature takes up 2 by 2 squares, a Huge one 3 by 3, a
  Gargantuan one 4 by 4.

**Picks.**

- **Of two ways that cost the same, the straighter one is walked** (800).
- **A way that gives nobody an Opportunity Attack comes before a shorter
  one that does**, wherever the feet allow it (801).
- **Cover is measured by lines to the corners** of the target's space
  (802). The book names the degrees and leaves how to see them to the
  table. From the best place the attacker has: every line stopped is
  Total Cover, most of them Three-Quarters, some of them Half.
- **Somebody in the way, and a table or a cart, give Half Cover and never
  more** (803).
- **One creature to a square**, even a Tiny one, where the book lets four
  share (804).
- **A size is read as somebody is put on the map** (805). Since R291 it is
  read again whenever somebody grows or shrinks.
- **A wall and a large tree fill their space; furniture and boulders are
  Difficult Terrain with cover; rubble, undergrowth and shallow water are
  Difficult Terrain without** (806).

The shapes of spells' areas (`areaSquares`) are written and tested here,
and R132 puts them on the map.

## R131. A fight on a map: where everyone stands, and the screen that shows it

The second step. Picks 807 to 821. Full worlds only. **A fight with no map
plays as it always has**, and no word of this changes it.

**How places are kept** (`src/shared/rulebook-board.ts`,
`src/server/rulebook/board.ts`). No new table and no new kind of line. A
dice line can carry `board`: `ground` (the drawing, whole) and `stands`
(who is on which square now). The line that starts a fight or puts it on
a map has both; a walk, a push or a jump has the squares of whoever it
moved. Where everyone stands is read back from those lines, so "Take it
back" takes a step back with its line, and a drawing changed in a later
version changes no fight that was fought on it.

**The grounds** (`src/shared/rulebook-grounds.ts`). Eight ready-made ones:
open ground, a yard, a road through trees, a tavern room, a ford, a cave,
and since R284 a shore and one that is under water whole.

- **A fight had no map until one was picked** (807, changed by R180): on the form that
  begins it under "Where it is fought", or at any time in the fight with
  "Put it on a map". The next fight in that world starts on the same one.
- **A fight the narrator calls goes on a map by itself only where the
  world's last fight had one** (808, changed by R180), on the ground its words fit: "an
  ambush at the ford" is the ford.
- **Whoever stood beside an enemy still does** when a fight that is on
  goes onto a map (809). Everyone else begins on their own side.

**What the app holds a fight on a map to.**

- **A blow reaches as far as its sheet says**, and a shot and a spell no
  farther than their range. What is out of reach is refused in words, with
  how far it is. Long range, an enemy within 5 feet of whoever shoots, and
  cover are measured and not ticked.
- **Opportunity Attacks come by themselves** as somebody leaves a reach,
  on the square before they leave it. Brought down or held there, they get
  no farther. Disengage, Hidden, a blink and what else the rules let slip
  away give none.
- **The Dash action** is offered for a square the feet alone do not get
  to, and **Disengage** where somebody could strike. A Rogue's and a
  Monk's come from their Bonus Action first (810).
- **A push goes straight away**, as many feet as its words say, and stops
  at what fills its space. Where its words give none it is 10 (811).
- **After Misty Step and its like the player says which square they are
  on**, within its feet and in sight. Until they do they stand where they
  were (812).
- **Hide asks for the cover the book asks for**, from every enemy.
- **Moving told to the narrator in words** is walked where it names
  somebody to walk up to. Anything else is answered with "tap a square"
  (813).
- **The enemies walk** as far as their feet take them, to where they can
  strike or shoot from, and take the Dash action when they cannot. They
  never walk a way that gives somebody an Opportunity Attack (814).
- **Whoever a spell's area could catch from a point within range is let be
  named in it** (815), for a spell whose area is not aimed (R132).

**The screen** (`src/web/rulebook/FightMap.tsx`, `FightScreen.tsx`).

- **A press only shows; the big button under the map does it** (816). A
  square shows the way, the feet and who may strike. Somebody shows how
  far they are, their cover, and whether they are walked up to first.
  Cancel or Esc puts it back.
- **Pressing an enemy takes the first of the attacks that gets there**
  when the one in hand does not (817).
- **The map never moves by itself** (818). A finger or the mouse drags it,
  two fingers or the wheel make it larger. Whoever is out of sight has a
  mark at the edge, and a press on it goes to them.
- **The sides are told apart by shape**, round with you and pointed
  against you, and never by colour (819).
- **On a phone both sides are one row over the map**, and while somebody
  is aimed at the last words and the line to write on stand aside for it
  (820). On a PC the map has the middle.
- **The dotted line is the way the last to move took** (821).
- With a keyboard, the arrow keys go from square to square and Enter does
  what is offered.

**For other threads.** `book.map` is there only for a fight on a map
(`MapView`: `ground`, `stands`, `walks`), and `lastGround` always.
`stanceOf(...).near` answers from the squares when there are any. `Apart`
has `feet` (how far) and `after` (straight after whom) for the map to move
somebody by: a new push should say its feet. A spell's view has `far` in a
fight on a map.

**Not done.** Squares lit by who can be seen, light and darkness, heights,
flying, a mount. Spells' areas are R132 and other grounds R133.

Tests: `tests/unit/rulebook-map.test.ts` (37),
`tests/unit/rulebook-board.test.ts` (21),
`tests/e2e/47-battle-map.spec.ts` (8).

## R132. A spell's area on the map: aimed, and walked into and out of

The owner, 28 December: "also range of effects and spells", and of the pull
request that had the map: "Finish it fully before merge". On a map a spell
with an area is aimed at the ground, and the squares say who is in it. Forty-one
of the book's spells are (`SPELL_AREAS`, `src/shared/rulebook-zone.ts`).

- **The squares decide who is caught**, friend or enemy, by the book's
  measures for a Sphere, a Cylinder, a Cone, a Cube, a Line and a square on
  the ground. A wall between the point and somebody covers them. Fog Cloud
  and Confusion grow with the spell slot, as the book says.
- **An area that stays is on the ground**, in its squares, with its name.
  Whoever walks, is shoved or is put into one is in it from then on, makes
  its saving throw where the spell asks for one on the way in, and whoever
  leaves its squares is out. A walk stops where that saving throw holds
  them. Its feet cost what the book says there.
- **Stinking Cloud asks nothing on the way in** (R114), and what a failed
  saving throw left of a turn stays on whoever walks out in it. An area of a
  minute is over for everybody at once, whenever they came into it.
- **Spirit Guardians goes with its caster**, and whoever it comes over is in
  it.
- **Fog Cloud and Darkness hide whoever stands in their squares** (R116):
  nobody sees them there and they see nobody, and somebody who cannot see
  a walker through the fog does not strike as they leave their reach.
- **Spike Growth hurts for every square of it somebody walks onto** (R136),
  dealt as each step is taken, and the screen says what a way through it
  costs before it is walked.
- Without a map everything is as before: people are pressed, and the *Leave*
  buttons are there.

**Picks.**

- **A point goes to the nearest corner of the squares** (822), and a square
  area with an odd number of squares to a side lies on whole squares.
- **A square is in an area when its middle is** (823).
- **A Cube goes out from one of its caster's four sides** (824).
- **A press puts the area there and a drag slides it** (825): a finger from
  anywhere on the map, the mouse from the area itself. Two fingers still move
  the map. The big button casts it. The arrow keys slide it too.
- **Where a spell says "creatures of your choice", whoever is caught is
  ticked** and can be let off (826).
- **An area out of sight has a mark at the edge** that goes to it (827).
- **On a phone a caster's spells are one row that slides** (828), for the map
  to have the room.

**For other threads.** `src/server/rulebook/zones.ts` settles who is in what
(`settleAreas`) after every walk, shove, spell and turn. It writes the same
`within` and the same lift as without a map, so once-a-turn, Concentration
and *Take it back* hang on what they did. A new spell with an area needs a
line in `SPELL_AREAS`, and nothing else for the map.

**Not done.** Spells still aimed at people: Meteor Swarm, Call Lightning, Flaming Sphere, Earthquake, Reverse
Gravity, Daylight, Plant Growth. Somebody made to walk by *Command* meets
only the areas on the square they end on. Two areas of one spell by one
caster are kept as one.

Tests: `tests/unit/rulebook-zones.test.ts` (21), and the areas in
`tests/unit/rulebook-map.test.ts` and `tests/e2e/47-battle-map.spec.ts`.

## R133. Grounds from the story's words, and a world's own

The last of the map's plan that needs no real AI.

- **"As the story tells it"** draws a ground from the scene's place, what the
  fight is called and what the narrator told last
  (`src/shared/rulebook-ground-make.ts`). The words pick the kind of place,
  its size and what stands in it, and the app draws it. No AI is asked, and
  the narrator never handles a square.
- **Maps of this world** on the world's *Rule book* page are drawn by hand
  (`src/web/rulebook/Grounds.tsx`), from an empty sheet, a ready ground or a
  few words, by mouse, finger or keyboard. They are offered wherever a fight
  begins. One drawn from the story can be kept from *Change the map*.
- **A fight holds its ground whole.** A map drawn over or taken out of the
  world changes no fight.
- A drawing is refused, with the reason, where a side would begin in a wall
  or could not get to the other.

**Picks.**

- **The place's own name comes first**, then the fight's, then the last place
  the narrator named (829). Where none says what it is, it is open ground.
- **Both sides always begin some way apart with a way between them** (830):
  where the drawing shuts one off, a gap is opened.
- **Asked for again, it is another drawing** (831) of the same words.
- **A fight the narrator calls is drawn from the story** where the world's
  last fight was on a map (832; since R180, unless it was told to go
  without). R131 had the nearest ready ground.
- **A map has 6 to 30 squares to a side, and a world up to 40 maps** (833).
- **The words are English** (834), as the rest of the app's readers are.

Kept in the world's meta (`rulebook_grounds`): no new table and no new kind
of event.

Tests: `tests/unit/rulebook-grounds.test.ts` (8),
`tests/e2e/47-battle-map.spec.ts` (15 with R131's and R132's).

## R147. Mage Armor's Armor Class is said as the whole number

The owner, playing: "Mage armor does not add the characters dex to their
new ac". The sum was right (`vitalsNow`, R100) and every attack rolled
against it, but no screen said it: the casting's line and the fighter's
card said "base Armor Class 13", and the player's own Armor Class stood
nowhere on the play screen. Full worlds only.

- **The casting's line and the card in a fight** say the sum: "base Armor
  Class 16 (13 + 3 for Dexterity)". `Given.dex` keeps the modifier as it
  was at the casting, for the words only; an attack still rolls against what
  the sheet says now, and a card says that too, for what was cast before
  this as well. Only the line of an older casting says "13 + Dexterity".
- **The player's own Armor Class** stands beside their Hit Points under the
  line they write on, as it is now (`acNow`), with everything that counts.

**Picks.** The Armor Class is always shown there, not only while a spell
changes it (998).

Tests: `tests/unit/rulebook-lasting-hours.test.ts`,
`tests/e2e/13-rulebook-lasting-hours.spec.ts`.

## R149. Enemies from a fight are not on the People list

The owner, playing: "why does it keep adding enemies from combat to the
people list?" A sheet belongs to a person, so each enemy a fight brings in
(R33, and the narrator's call, R50) is made a person of the world. That is how
their Hit Points are kept, and it stays. What changes is where they show
(`src/shared/enemies.ts`).

- **The Characters page** lists who lives in the world. Under them a closed fold,
  *Enemies from fights*, holds the enemies, each with their page, their sheet
  and *Keep in People*.
- **They are left out** of the counts of a world's people, a new story's
  lists, "Bring someone in", a second story's player, Knives, rumours, days,
  and the people a newcomer's want may hang on. In the scene they are in,
  nothing changes: they are fought, spoken to, and can come along to the next.
- **Someone the world already had** who becomes an opponent was never made
  for the fight, and stays where they were.
- **Nothing is deleted or stored.** Whoever was made for a fight says so in
  the first words of their private notes, so enemies made before this move to
  the fold by themselves.

**Picks.**

- **An enemy joins everyone else by themselves** once they are given a name
  or a line of their own, a look, a voice, a want, notes or a picture, or are
  made playable (1008).
- **A named enemy the narrator calls up mid-fight is in the fold too** (1009),
  until kept: a name alone does not say they matter.

Tests: `tests/unit/enemies.test.ts`, `tests/e2e/50-enemies-apart.spec.ts`.

## R152. A roll the narrator calls for is made at once

The owner: "What about the ai forcing rolls during rp? Like the tool call from
des". R14 left it to the narrator whether to ask and to the player whether to
roll. In the owner's own play that came to nothing: 53 replies in a world with
the asking on, and not one roll, with some sixteen uncertain moments simply
decided. The rules were in the prompt; their wording ("most replies need
none") was the cause.

In both ways of playing, Light and Full, wherever the narrator may ask:

- **The narrator is told it must.** What could go wrong, and would matter, is
  rolled and not decided. One sentence says so again at the very end of the
  prompt, for that reply only.
- **Two ways to call, one request.** An AI that knows tool calls is handed a
  `roll` tool; any other writes the `<check>` line of R14. The call is turned
  into that line, so everything after it is the same. A service that refuses
  tools is asked again without them, and is not sent them again until
  Cerberus is started anew. No call is ever forced on the AI by the request:
  the newest Claude models refuse that.
- **The app throws the die at once**, on the sheet, and the narrator is asked
  to go on. Nobody presses anything, and it cannot be skipped. The roll is an
  ordinary line of the story, so Undo and versions work as they did.
- **What was written past the request is thrown away**, and the reply is
  stopped there.
- **No way round it.** A reply whose roll was made is not written again, or
  switched to another version, until the roll is taken back with Undo. After
  an Undo the card offers only Roll, and writing on or pressing Continue makes
  the roll first.
- **How the moment leans** may come with the request (`edge`, `because`), and
  the roll's line says why.
- **It waits for the player** in two cases: when they have something to say
  before the die is thrown (a die of their subclass to spend, whether what
  frightens the one who rolls is in sight, or that a saving throw is against
  something their species withstands better, where the narrator left that
  out), and when the roll failed and can
  be mended or thrown again (R72). Then the narrator goes on after that.
- **A fight is left as it was.** It has turns and rolls of its own, and there
  a request still waits as a card that can be waved away.

**Picks.**

- The player's own rolls are thrown at once too, not on a press (1030).
- After three rolls in a row (`ROLLS_IN_A_ROW`) the last is still made, but
  the player has the next word (1031).
- A story the app plays by itself is rolled for and does not go on by itself
  (1032).
- With reading aloud by itself on, the words before the roll and after it are
  read as one (1033).

**With a real AI.** `npm run force-test` plays 13 short turns in a world whose
own style and lorebook say that an action resolves in the same reply, and
counts what was rolled. On 29 December 2026, with Claude Opus 5.6 at high
effort through the owner's proxy: 8 of 8 uncertain attempts were rolled, and 1
of 5 plain moments (a companion levering a slab off somebody, which was a fair
roll). All 10 calls came by the tool, and no reply went against its roll. A
sentence that told the narrator to put the roll before such lines of a world
made no difference (8 of 8, 0 of 5), so it was left out. One run each, of a
short story: a long one, or one with a preset, was not tried. Not every proxy
is known to let a tool call through; where one does not, the line in the words
does the same.

Code: `src/shared/rulebook-force.ts`, `src/server/rulebook/forced.ts`,
`startReply` in `src/server/play.ts`. Tests:
`tests/unit/rulebook-forced.test.ts`, `tests/unit/connectors.test.ts`,
`tests/e2e/12-rulebook.spec.ts`.

## R173. A spell or a healing told in the story is really cast

The owner, whose companions had been healing each other: "they have been
healing each other for 3 messages and it hasn't happened yet". The narrator
was told that it never decides anybody is healed ("the dice decide it"), and
outside a fight nothing ever threw those dice: only the *Cast*, *Features* and
*Hit Points* screens did. R152 covers checks and saving throws and no spells.
So the story stopped before every healing, for good.

In Full worlds, outside a fight:

- **The narrator calls for it where it is cast**, with a `spell` tool or with
  a `<spell who="..." name="..." at="..." />` line, as with rolls in R152. Up
  to six at once, by the player's character or anybody else in the scene.
  Lay On Hands, a potion of healing and first aid are called for the same way.
- **The app does it at once**, with the same code the screens use: the slot is
  spent, the dice thrown, the Hit Points counted. Then the narrator goes on.
- **What cannot be done is said in a line, with the reason**, and the narrator
  goes on from that, so no story waits for something that will not come.
- **What a line tells the narrator to do is not shown to the player**, who reads
  a few plain words instead: "Wat is healed." (`shown` on the line; `plainLine`
  also cuts the lines kept before that).
- **The end of the prompt says so again**, for that reply only, with who can
  cast what now, and that a healing already begun is called for now.
- **Being badly hurt stops nobody**, which the narrator is now told in words.
- **No way round it.** As in R152: no other version of the reply until it is
  taken back with Undo, and once taken back it is made first when the player
  goes on.

**Picks.**

- It does not depend on the setting that lets the narrator ask for rolls: that
  one is about checks (1121).
- Someone who is only in the story's words, with no person behind the name, has
  no Hit Points counted. A spell for them costs its slot and works as its own
  words say; Lay On Hands costs 5 points (1122).
- A caster with no sheet heals too: the dice are thrown and counted, with no
  ability modifier, since none is known (1123).
- Lay On Hands gives what the other lacks, as far as the pool goes (1124).
- A casting that costs no slot is taken before one that does (1125).
- First aid is the Help action's DC 10 Wisdom (Medicine) check (1126).

Damage told outside a fight, as from a fall or a trap, had the same gap: R174.

Tried once with a real AI, on 29 December 2026 (`npm run healing-test`, one
scene of four lines and its opening, claude-opus-5-6): five healings told, all
five called for and done, by tool call wherever that was recorded, and none
refused. The scene has been mended since, because its opening let people be
healed before the test hurt them. One scene says that it works, not how often
a narrator forgets.

Code: `src/shared/rulebook-spell-call.ts`, `src/server/rulebook/spoken.ts`,
`src/server/rulebook/potions.ts`. Tests: `tests/unit/rulebook-spoken.test.ts`.

## R174. Harm told in the story is really dealt

R173's gap, from the other side: outside a fight the narrator was told to stop
before anybody is wounded, and only the *Hit Points* screen dealt damage. A
fall or a trap in the story therefore hurt nobody.

In Full worlds, outside a fight:

- **The narrator calls for it where it reaches somebody**, with a `harm` tool
  or a `<harm at="..." by="..." />` line, and says in words what does it and
  how bad it is: slight, serious or deadly. Everything else is as in R173: the
  app does it at once, the narrator goes on, Undo makes it wait again.
- **A fall is the book's**: 1d6 for every 10 feet, to 20d6. Into water, a DC 15
  Strength (Athletics) or Dexterity (Acrobatics) check halves it.
- **Everything else has the dice of the book's own traps**, by the level of
  whoever it reaches (1 to 4, 5 to 10, 11 to 16, 17 to 20). Deadly is the
  Collapsing Roof (2d10, 4d10, 10d10, 18d10, DC 13 to 19), serious the Poisoned
  Needle (1d10, 2d10, 4d10, 10d10, DC 11 to 17).
- **A saving throw halves it** where the narrator says there is a way out of it,
  and Evasion, Resistance and Immunity count.
- Blows people strike at each other are a fight, as before.

**Picks.**

- The narrator picks the size of a harm in words, never a die or a number
  (1127).
- Slight is 1d4 with DC 10 at every level, as Burning deals (1128).
- One thing that comes down on several people is rolled once for all of them
  (1129).
- The better of the two checks is used for a fall into water (1130).
- Somebody who is only in the story's words is told of and not counted (1131).

Not covered: a die of these lines can not be thrown again with Heroic
Inspiration, nor a failed saving throw mended; burning on, suffocating, hunger
and thirst. Death Saving Throws outside a fight: R175.

Tried once with a real AI, on 29 December 2026 (`npm run healing-test --
--harm`, claude-opus-5-6): a fall of 30 feet and a falling roof on three people
were both called for by tool call and dealt, and two healings that followed
were cast. The narrator called a roof coming down serious and not deadly. One
scene says that it works, not how often a narrator forgets.

Code: `src/shared/rulebook-harm.ts`, `src/server/rulebook/harm.ts`, and R173's.
Tests: `tests/unit/rulebook-harm.test.ts`, `npm run healing-test -- --harm`.

## R175. Someone dying outside a fight makes their Death Saving Throws

A fight rolls one as each of a dying person's turns begins. Outside a fight
nothing did, so somebody who was down when a fight ended, or whom a fall
brought down (R174), lay there dying for as long as the story went on.

In Full worlds, outside a fight:

- **One Death Saving Throw for each dying person as the player goes on**, by
  writing or with Continue, before the narrator writes. It is the line the
  *Hit Points* screen makes, so three failures, a 1 and a 20 mean what they do
  there, and Undo works.
- **First the player has a line to help them in.** Nobody rolls for whoever
  went down since the player's latest line.
- **The narrator is told** that the dice settle how the dying fare, and that
  somebody who is not in the cast has no dice: how they fare is the narrator's,
  so that a scene does not wait for a roll that never comes.
- **Spare the Dying and first aid work on anybody the story calls dying**, also
  on someone in the cast with no sheet, who is not counted as hurt. First aid
  is the DC 10 check for them too.

**Picks.**

- One player's line is one turn of the dying. The book counts six seconds, and
  a story does not (1132).
- The line of grace before the first throw (1133).

Code: `dyingRoll` in `src/server/rulebook/spoken.ts`. Tests:
`tests/unit/rulebook-dying.test.ts`, `npm run healing-test -- --dying`.

## R176. A rest told in the story is really taken

R173's gap once more: the narrator was told to write up to a rest "and stop
there", and only the *Rest* screen ever took one. The owner: "In the story the
AI seems to not want to resolve these". So people lay down, night after night,
and nobody was ever rested.

In Full worlds, outside a fight:

- **The narrator calls for it as people settle down**, with a `rest` tool or a
  `<rest kind="long" who="..." hour="21:30" />` line, for everybody here or for
  those it names. Everything else is as in R173: the app does it at once, the
  narrator goes on from its far end, and Undo takes all of it back.
- **Everybody gets what the book gives them**, the player's own character
  included, with the code of the *Rest* screen (R30): in a Short Rest as many
  Hit Point Dice as it takes to be whole, and no more.
- **Whoever cannot rest is said**, with the reason, and the others still do.
- **The rest moves the story's clock**, by 1 hour or by 8, from the hour the
  narrator says it is by then or from the clock as it stands. The reader of the
  story's facts is told the time from before the rest, and of the two the later
  one holds, so that no night counts twice.
- **Those hours go by for everybody in the scene**, whoever rests: a spell held
  by concentration, or a Druid's form, ends when its time is up.

**Picks.**

- Hit Point Dice are spent by the app, on the owner's word (1134).
- A night that would be over between midnight and six goes on to six in the
  morning, or to the hour the narrator names, unless only elves rest: the book
  says "at least 8 hours" (1143).
- An hour the narrator gives that is up to two hours behind the clock is the
  clock's own hour, said roughly, and not the same hour tomorrow (1135).
- People with no sheet rest with the others, and have no Hit Point Dice (1136).

Attunement during a Short Rest is not kept by the app.

Code: `src/shared/rulebook-rest.ts`, `src/server/rulebook/rest.ts`, `doRest` in
`src/server/rulebook/spoken.ts`, `restsOf` and `facts` in
`src/server/db/trackdb.ts`. Tests: `tests/unit/rulebook-rest-called.test.ts`,
`npm run healing-test -- --rest`.

Tried once with a real AI, on 29 December 2026: an hour's stop and a night were
both called for by tool call and taken, and a second night straight after was
refused and told so. The night was called for at five in the afternoon and was
over at one, which is why pick 1143 is here. One scene says that it works, not
how often a narrator forgets.

## R177. Rests that are broken, and how long before the next

- **A rest that the story breaks** is called for with what broke it: a fight,
  harm, a spell that is no cantrip, or, for a Long Rest, an hour of walking or
  hard work. "An interrupted Short Rest confers no benefits." A Long Rest that
  had gone on for an hour gives those of a Short Rest, and less gives nothing.
- **A broken Long Rest can be gone on with** within the hour. What was slept
  counts, and each interruption costs one hour more.
- **"After you finish a Long Rest, you must wait at least 16 hours before
  starting another one."** By the story's clock, for each person. The narrator is
  told why there is no rest, and the *Rest* screen says it beside the name.
- **An elf's Long Rest takes 4 hours** (Trance), when only elves rest. They stay
  awake in it, so it does not end the spell they hold unless its time is up.

**Picks.**

- The app rolls for no interruption. Only the story breaks a rest, and the
  narrator is told not to do it without cause (1137).
- With others resting too, an elf's rest is as long as theirs (1138).
- The 16 hours hold nobody where the clock is kept in words, is fixed by hand,
  or where a dozen replies have gone by and nobody read the time in them (1139).
- The hours of a broken rest do not move the clock by themselves: they were
  written as they went by (1140).

## R178. What a Short Rest brings back by itself

A Wizard's Arcane Recovery, a Druid's Natural Recovery and a Sorcerer's
Sorcerous Restoration come "when you finish a Short Rest", and had to be pressed
under *Features* after it. Now the rest does it: the highest level that has a
spent slot first, as far as the feature reaches. It counts as that feature's use
before the next Long Rest, and Undo gives it back with the rest.

**Picks.** The highest slots first (1141). A feature with nothing to bring back is
not spent (1142).

Code: `recoveries` in `src/shared/rulebook-classes.ts`, `recoveredNow` in
`src/server/rulebook/uses.ts`.

## R179. Whoever fights beside the player takes their own turn, and thinks about it

Dazia, 29 December 2026: "characters in combat that are not yours should act on
their own and make smart decisions." One of theirs had been held by something
big with a third of her Hit Points left, and swung a Sickle at it. The app had
played her: `playTurn` knew an attack, a spell cast with an action and healing
for somebody dying, and nothing else, so getting out of a grip was never weighed.

In Full worlds, in a fight:

- **Everything they could do is listed and weighed.** Attacks on each enemy they
  get to, spells of an Action and of a Bonus Action, what a spell they hold can
  still do, healing, potions, first aid, getting out of a grip or a spell's
  hold, what their class gives, the Dodge and the Help action. Each has the odds
  it really has, from the code that would roll it.
- **One scale:** how many Hit Points it is worth to their side. A blow that
  brings somebody down is worth what that one would have dealt. Healing is worth
  most when the next blows could bring somebody down. A spell slot is worth
  keeping, a big one more so, and less against somebody who will stand long.
- **The best is done, and then the rest of the turn is weighed again**, until
  nothing left of it is worth doing. Everything goes through the function its
  button uses, so the rules hold as they do for the player. What is refused is
  taken back whole and the next best is done.
- **One line says why**, before the first thing they do, with no number in it.
  The narrator is told it as well.
- **Whom the player told them to go for, they go for.** Healing somebody or
  getting free can still come first.
- **Their turns run by themselves**, as the enemies' do, after a little more
  than two seconds. *Take over*, or any move pressed for them, makes that turn
  the player's. *Let them decide* gives it back. *Take it back* takes off
  everything they did in the turn in one press, and leaves the turn to the
  player.
- A world can be set to wait for the player at each of their turns, on its
  *Rule book* page.
- No AI is asked, and nothing here costs anything.

A familiar, whoever follows a command and whoever is ruled by somebody go by the
plain rules, as before. So did enemies, until R210.

**Picks.**

- It is on in every Full world unless switched off (1144).
- They keep the spell they concentrate on, and cast no other that would end it
  (1145).
- They dodge only when Bloodied and in danger, since it only puts off what is
  coming (1146).
- A first aid check goes before a blow of middling worth, and matters more with
  each failed Death Saving Throw (1147).
- A burst that would catch a friend counts against itself, a wide one twice
  (1148).
- Spells that ask for a choice the app cannot weigh are left to the player: a
  form, a summoning, a wall, an illusion (1149).

Tried with 65 fights of four random characters against the book's creatures,
the same fights played both ways, with real dice: 51 won against 45, 87 of
theirs down at the end against 111, none dead against 25.

Code: `src/shared/rulebook-choose.ts` (the scale), `src/server/rulebook/think.ts`
(what there is to do), `playTurn` in `src/server/rulebook/fight.ts`,
`FightScreen.tsx`. Tests: `tests/unit/rulebook-think.test.ts`,
`tests/e2e/52-party-acts.spec.ts`.

## R180. Every fight begins on a map

The owner, 29 December: "I haven't seen the battle map at all what's up with
that?" A fight had a map only where one was picked, and a fight the narrator
called only where the last one had, so a world in which nobody ever picked one
never showed it. Full worlds only. This changes picks 807, 808 and 832.

- **A fight the narrator calls begins on a map** drawn from the story's words
  (R133), as they stand when it is called. No AI is asked, and what the
  narrator is told is the same as before.
- **A fight the player begins is offered that map** under "Where it is
  fought", or the one the world's last fight was on where that was picked.
- **"No map" is remembered** (`groundBefore` in
  `src/server/rulebook/board.ts`). Picked as a fight begins, or in it under
  "Change the map", it holds for the world's next fights as well, the
  narrator's too, until a map is picked again. The option says so. It is kept
  on the fight's own line, `board: { ground: null }`, so Undo takes it back.
- **Nobody is left without a square** (`beginsOn`). A place too small for
  everyone in the fight is drawn larger, and a fight that fits on neither
  begins without a map.

**Picks.**

- A fight from before this that had no map says nothing of what was wanted, so
  the next one is on a map (1150).
- A fight that is on as the app is updated stays as it is (1151).

A request that begins a fight and names no ground still begins it on none: the
screens and the narrator's call always name one.

Tests: `tests/unit/rulebook-grounds.test.ts`,
`tests/unit/rulebook-fight-called.test.ts`, `tests/e2e/47-battle-map.spec.ts`.

## R181. Whoever fights beside the player keeps their place, their friends and their life in mind

The second half of R179, for whoever takes their own turn there.

- **What could reach them is counted by the map.** An enemy who can't walk to
  them and strike before their next turn counts for nothing by hand, and a shot
  counts for less behind cover.
- **An area goes where it does most good.** On a map a burst is weighed by whom
  it would really catch from the place they would cast it from, and a friend
  caught counts twice against it.
- **Whoever fights from afar keeps their distance.** Once the turn holds nothing
  else, somebody with a bow or a cantrip that reaches uses what is left of
  their feet to stand where the least can come at them. They stay within 60 feet
  of an enemy, go into no harmful area, and give nobody an opening.
- **Whoever is badly hurt falls back.** With somebody at arm's length that takes
  the Disengage action, weighed against healing, the Dodge action and one more
  blow. A Rogue and a Monk do it with their Bonus Action.
- **They look after each other.** Somebody who stands it better goes for whoever
  is after a badly hurt friend, since an enemy turns on whoever struck them last.
  This one needs no map.
- **They leave a fight only when it is lost:** the player's character is dead or
  no longer in it, nobody of theirs is left to save, and they are badly hurt
  against more than they can bring down. They take the Disengage action and go.

**Picks.**

- Nobody leaves while the player's character lives and is in the fight (1152).
- Falling back never takes the action of somebody who is not Bloodied (1153).
- Fighters with a blade stay where the fight is while they are well (1154).

Not covered: standing in a doorway to block it, hiding, and going round behind
an enemy for the Help action's sake.

Code: `src/server/rulebook/think.ts`, `areaCatches` in
`src/server/rulebook/cast.ts`. Tests: `tests/unit/rulebook-think.test.ts`.

## R182. What is left to answer a blow with

The owner, 30 December: "When you have the option of multiple reactions you
should be given a choice". They told of one thing that robbed them of a Hellish
Rebuke. Something of a world's own that costs a count and no Reaction had
answered a hit, the hit still landed, and the app took it for answered: Hellish
Rebuke was gone though the Reaction was not spent. This changes picks 233 to
239 where they say an answered attack is not answered again. Full worlds only.

- **The fight asks again** (pick 1155) for as long as the blow lands and
  somebody has something left for it. The words are the attack as it stands
  now: "still hits", with the die as it was thrown again, the Armor Class it
  met and the damage that is left. The enemy's turn waits as before.
- **What is offered then** is every Reaction still unspent, on anyone of the
  player's side, and whatever takes none and has not answered this blow yet.
  One thing answers one blow once (pick 1156).
- **One that comes before the hit** (Shield, Uncanny Dodge) makes the attack
  again with all that answered it so far still in it: the die thrown again, the
  number off the roll. It is not offered once something has given Hit Points
  back (pick 1157): what comes after a hit still is.
- **A spell is made again once.** After an answer to it only what comes after
  is offered, so a Counterspell that fails leaves Hellish Rebuke (pick 1158).
- **What changes the attack roll is for the moment it lands** (pick 1159). In a
  fight its button is no longer there on the player's own turn afterwards,
  where it read as if it were about an attack of their own.

A Barbarian's Retaliation, a riposte and the like are buttons beside the
offer, as before, and stay until the end of their own next turn.

On the lines: `goesOn`, `left` and `rollNow` on a use, `answers` and `used` on
an attack's `again`. No new kind of line and no new table.

Tests: `tests/unit/rulebook-answers-left.test.ts`,
`tests/e2e/13-rulebook-answers.spec.ts`.

## R183. Ranged attacks with an enemy beside them, by choice

The owner, 30 December, on the Disadvantage an Eldritch Blast had with an enemy
within 5 feet: "That has to be an optional rule". The switch in Full has a tick
more, "Ranged attacks are harder with an enemy beside you". It is on as a world
starts, as the book has it (pick 1160). Off, it makes no difference for
anybody, the enemies' shots and spells included (pick 1161); long range, cover
and everything else stay. The setting is `shotsFree`, there only when off.

Tests: `tests/unit/rulebook-close-shots.test.ts`,
`tests/e2e/13-rulebook-full.spec.ts`.

## R184. Medium is 13

The owner, 30 December: "Medium difficulty should be 13 btw". The book's table
has 15. It is 13 for every roll that is set by name: the ones the narrator
calls for, the ones a person's tricks and spells ask in the story's telling,
and the ones the player picks on the roll screen, which opens on it. The other
five are the book's.

A number the book itself gives stays as printed: the Hide action, a dive into
water, a block's or a spell's own DC. So does a number written without a name
(pick 1162). A narrator who knows the book by heart may write "medium (15)";
that is read as medium (pick 1163). Rolls already in a story keep the number
they were made against.

Code: `DIFFICULTIES` in `src/shared/rulebook-play.ts`. Tests:
`tests/unit/rulebook-play.test.ts`, `tests/e2e/12-rulebook.spec.ts`.

## R190. Invocations for one cantrip, and Gaze of Two Minds

Four of the book's 28 Eldritch Invocations are Repeatable, and the app let each
be taken once. Agonizing Blast, Eldritch Spear and Repelling Blast are now
chosen with the cantrip they are for, once for each: "Agonizing Blast (Eldritch
Blast)". The choices are the Warlock cantrips the book allows (damage; damage
and a range of 10 feet or more; an attack roll), those of a Book of Shadows as
well, and once their cantrips are chosen only those they know. Lessons of the
First Ones, the fourth, comes with the feats.

- A sheet from before names no cantrip. It stays as it was: Eldritch Blast when
  they know it, otherwise the first that fits (pick 1200, in place of pick 461).
- Giving such an invocation its cantrip replaces nothing, so it is allowed
  between levels (pick 1201).
- True Strike is left out: its damage is the weapon's (pick 1202).
- Eldritch Spear's range is worked out: 30 feet more for each Warlock level, on
  the map, in what is refused as too far, and in what the narrator is told.

Gaze of Two Minds was words only. It is a Bonus Action under Features: a willing
creature within 5 feet, until the end of the Warlock's next turn; another Bonus
Action keeps it up with no touch. While it lasts and the two are within 60 feet,
Cast has a button, "From Sarah's space". Range, cover, the area and enemies close
by are then measured from there.

- Willing is the same side in a fight, and anybody outside one (pick 1203).
- They see whom the other sees, and keep their own senses too (pick 1204).
- A spell that goes with its caster, as Spirit Guardians does, is cast from
  their own space (pick 1205).
- With no fight on there is no turn to end: what they perceive is told
  (pick 1206).

Code: `blastIsFor` and `spearRange` in `src/shared/rulebook-picks.ts`,
`gazeSpot` in `src/server/rulebook/cast.ts`, `GAZE` in
`src/shared/rulebook-classes.ts`. Tests:
`tests/unit/rulebook-invocations.test.ts`,
`tests/e2e/13-rulebook-classes.spec.ts`.

## R191. On a phone, what has happened is a panel beside the map

The owner, 30 December: "during combat when the battle screen comes up I would
like the chat that scrolls in the middle to actually be a panel on the right
that you can swipe to get to so you can swipe it to come in and swipe it to go
out to go back to the battle map because it's kind of hard to read sometimes",
and then: "But just for mobile". It had four lines under the map.

In a window up to 900 pixels wide, a fight on a map keeps what has happened on
a page beyond the right edge. A swipe to the left brings it in and one to the
right puts it away, under the finger. A computer, and a fight without a map,
are as they were. Picks, all mine:

- The map is dragged by a finger, so on the map a swipe counts only where it
  begins within 64 pixels of the right edge; under the map it counts anywhere
  but on a row that slides itself (pick 1207). While a spell's area is aimed
  it is the same.
- A line under the map, "What has happened", does it with a press and says how
  many lines are new. The panel never comes in by itself (pick 1208).
- The panel has the whole screen, says whose turn it is, and has the line to
  the narrator at its foot, the same one as under the map (pick 1209).
- The phone's Back, Esc and "Back to the map" put it away too (pick 1210).

The enemies' turns go on while it is open, as they did. A form still takes the
place of the map as before.

Code: `src/web/rulebook/sidePanel.ts`. Tests: `tests/unit/side-panel.test.ts`,
`tests/e2e/52-fight-chat-panel.spec.ts`.

## R185. Feats when they go up a level

The owner, 30 December: "We need to do feats next". Until now a feat taken in
place of an Ability Score Improvement was left unplaced, to add by hand.

At each level whose class gives the improvement ("You gain the Ability Score
Improvement feat (see “Feats”) or another feat of your choice for which you
qualify.") the pages that make a character and the level that opens on a sheet
ask: raise scores, or take a feat. Level 19, the Epic Boon of every class, is
asked the same way with the boons first. All seventeen feats the book prints
are there. Each says what it does before it is picked, and one they do not
qualify for is grey and says why.

1164. A level nothing was picked for is the Ability Score Improvement, as
    before, so no saved sheet changes. Level 19 starts with nothing picked.
1165. A feat is taken for good, since the book has no way to change one. A
    saved improvement cannot be traded for a feat either: the character is
    made anew. What was left open (which score, a boon) is filled at any time.
1166. "A feat can be taken only once unless its description states otherwise":
    a feat had from a background, a species, Lessons or another level is grey.
    A Fighting Style is too when their class's own style is that one, and the
    other way round.
1167. The boons are listed at level 19 only. Before it nobody qualifies.
1168. Spell Recall asks for the Spellcasting feature. A Warlock has Pact Magic
    and does not qualify; a subclass that casts spells does.
1169. An Origin feat taken with a level asks what it always asks, on the page
    of feats, on the level and on the sheet. Its answers are in `feats`, under
    the level.
1170. A sheet with a class and none of the steps' choices is asked nothing: its
    feats stay by hand.

What was taken is `choices.feats`, by level. What a feat gives is written as
the features of a world's own subclass are, and played by the same lines.
Nothing of it is saved into the sheet's numbers but the score it raises. The
server holds a sheet to it in Full (`takenProblem`).

Code: `src/shared/rulebook-featlist.ts`, `src/shared/rulebook-feats.ts`,
`src/web/rulebook/FeatChoice.tsx`. Tests of R185 to R188:
`tests/unit/rulebook-featlist.test.ts`, `tests/e2e/13-rulebook-featlist.spec.ts`.

## R186. Grappler

A tick on an Unarmed Strike, once a turn: a hit of the Attack action grapples
as well, with the saving throw a Grapple asks for. Attack rolls against
whoever they hold have Advantage by themselves, and dragging one of their own
size or smaller costs nothing extra, on the map and told.

1171. The tick does nothing with an Unarmed Strike of a Bonus Action, and the
    line says so. Outside a fight there is no hold to keep.

## R187. The Epic Boons

- Combat Prowess: a tick on the attack, spent only by a miss, back as their
  next turn starts.
- Dimensional Travel: a button right after the Attack or the Magic action.
- Fate: offered at the roll, 2d4 on a failed one or off an enemy's that
  succeeded. Back with Initiative and any rest.
- Irresistible Offense: Resistance to their Bludgeoning, Piercing and Slashing
  damage is not counted, and a 20 on the die adds the raised score, which a
  Critical Hit does not double.
- Spell Recall: a d4 with each slot of level 1 to 4. The slot stays when the
  die shows its level, and does not count as the turn's one slot.
- The Night Spirit: they say when they are in the dark, since the app does not
  know the light. Then the Resistance, and Merge with Shadows.
- Truesight, as the features that have it already.

1172. Outside a fight a use that is back "until the start of your next turn"
    is never counted as spent.
1173. Fate is offered against enemies in a fight only: outside one the app does
    not know who is an enemy. The 60 feet are not measured.
1174. A natural 20 on an attack is not offered to be made a miss: it hits
    whatever is taken off.
1175. Dimensional Travel is once for an action, and the next thing done with a
    Bonus Action ends the moment.

## R188. Lessons of the First Ones more than once

"You can gain this invocation more than once. Each time you do so, choose a
different Origin feat." One more is offered each time the last is ticked, and
each asks for its own feat.

1176. Each further one is an answer of its own among the invocations
    (`lessons-of-the-first-ones-2` and on), so that swapping one leaves the
    others and their feats alone.

## R189. Feats of a world's own

The rule book prints seventeen feats. A world can have others beside them,
each brought in from a file on the world's Rule book page, saved as a file
again and taken out, as its subclasses and backgrounds are. The app ships
none.

A feat says its kind (Origin, General, Fighting Style, Epic Boon), what it
asks for, which scores it can raise and what it does. What it does is written
as a subclass's features are and played by the same lines. A number that goes
by "the ability increased by this feat" is written as `raised`, and the score
the player raised is put there.

1177. It is offered wherever a feat of its kind is chosen: at a level, to a
    Human, by Lessons of the First Ones, and as a class's Fighting Style.
1178. It is taken once, unless its file says that it can be taken again.
1179. A sheet keeps its name alone. Taken out of the world, the feat gives
    nothing until it is brought in again; the score it raised stays.
1180. What it lets someone choose is skills or tools, once, and three of them
    at most, as with the feat of a background (R110).
1181. The level it asks for goes by its kind: 4 for a General feat, 19 for a
    boon, none for the others.
1182. What is used on several can say how many at most (`upTo`), and then
    whoever does it can be one of them.
1183. What goes with a hit can go by the attack's own damage type (`deals`),
    by the properties its weapon has or lacks (`props`, `lacks`), and by a
    Critical Hit (`crit`), of which no added die is doubled.
1184. A die thrown again (`redo`) is the one that fell the farthest short of
    its average. With none short, the once a turn is not used up.
1185. What troubles a shot can be passed by (`shots`): an enemy within 5 feet,
    long range, Half and Three-Quarters Cover, for weapons, for crossbows or
    for the attack rolls of spells. Total Cover stays. Only a Ranged weapon is
    helped up close and from afar; a thrown one is helped past cover alone.
1186. An attack that follows a Critical Hit or a fall (`fells`) is a use that
    gives one attack. That it is made with the same weapon is left to the
    player.
1187. In Heavy armor (`soaks`) the number comes off the Bludgeoning, Piercing
    and Slashing damage of one attack together, before Resistance halves it.
    What the sheet says is worn decides.
1188. A feat taken with a level can ask for more than a skill or a tool:
    Expertise (`expert`), spells (`learns`, beside the fixed ones of
    `taught`), damage types (`types`) and the mastery of a kind of weapon
    (`masters`). The answers are kept with the level. An Origin feat and a
    Fighting Style ask for none of these.
1189. Expertise, spells and a type chosen for good stay. Types a feat has
    chosen anew after a rest, and the weapon of a mastery, can be changed on
    the sheet at any time: the rest is not asked about yet.
1190. A feat that gives a saving throw they lack (`lacking`) goes by the two
    their class gives. One from elsewhere is not looked for.
1191. What asks for a Shield (`shielded`) goes by what the sheet says is worn.
1192. Four small things a feat can say of rolls: Advantage on Death Saving
    Throws (`dogged`), Disadvantage on keeping Concentration for whoever they
    damage (`breaks`), Disadvantage on Opportunity Attacks against them
    (`fleet`), and a lean of theirs that holds only while a fight is on
    (`fights`).

A file is read piece by piece into one shape, and whatever is not in that
shape is refused with a sentence that says where. Nothing in it is run.

Code: `src/shared/rulebook-own-feat.ts`, `src/server/rulebook/ownfeats.ts`,
`src/web/rulebook/OwnFeats.tsx`. Tests: `tests/unit/rulebook-own-feat.test.ts`,
`tests/unit/rulebook-own-feat-blows.test.ts`,
`tests/unit/rulebook-own-feat-asks.test.ts`, `tests/e2e/13-rulebook-own-feats.spec.ts`.

## R200. A world's own spells

A world can have spells beside the 339 the book prints, as it can have
subclasses (R96) and backgrounds (R110) of its own: each from a file, brought in
on the world's Rule book page, saved from there as a file again, and taken out.
The app ships none. A file is data. It is read piece by piece into one shape,
what the app does not know is refused with the place it stands in, and nothing
in it is ever run (pick 1300).

- All the files of one go come in, or none. One with the id of a spell the world
  has takes its place. The name of a spell the book prints is refused (pick 1301).
- A spell of the world's own is offered wherever a spell is chosen, by its
  classes and its level, and only in its own world (pick 1302).
- What it does is made of the pieces the book's own spells are played with: an
  attack roll or a saving throw, damage and healing with what a higher slot or a
  cantrip's levels bring, an area, a hold on somebody, a spell cast as a blow
  lands, something chosen with the casting, another go on a later turn,
  Temporary Hit Points, Hit Point Dice spent, a spirit called.
- What the app does not play is said in the file's own words, "Left to you". A
  file with no `does` is a spell with words only: the slot is spent and the rest
  is told (pick 1303).
- A spirit comes with the numbers of the slot, takes its turn straight after its
  caster, and is gone at 0 Hit Points or when the spell ends (pick 1304).
- Damage beside a blow is for the blow just struck. One that also works on a miss
  says so, and what lies round whoever was struck has cover from them, not from
  the archer (pick 1305).
- Another go at whoever it was cast at is no new casting: no slot, no new target,
  and not in the turn it was cast in (pick 1306).
- A spell taken out stays on a sheet by its name and cannot be cast until it is
  brought in again (pick 1307).

A spell is asked by its name from everywhere, so the world a request is for is
known for as long as the request lasts (`inWorld`), and `ownSpell` answers for
that world alone. The page asks once for each world it opens.

Code: `rulebook-own-spell.ts` (the file) and `rulebook-own-now.ts` in
`src/shared`, `ownspells.ts` and `called.ts` in `src/server/rulebook`,
`WorldSpells.tsx` and `ownSpells.ts` in `src/web/rulebook`. Tests:
`tests/unit/rulebook-own-spell.test.ts`, `rulebook-own-spell-play.test.ts`,
`tests/e2e/44-own-spells.spec.ts`; every spell in them is made up.

## R201. Aid

Aid was cast, paid for and gave nothing. The book: "Choose up to three creatures
within range. Each target’s Hit Point maximum and current Hit Points increase by
5 for the duration." It lasts 8 hours, needs no Concentration, and "Each target’s
Hit Points increase by 5 for each spell slot level above 2."

- The casting adds the Hit Points to each target and raises their maximum by as
  much, kept in the story by the clock and by rests like every long spell. Every
  place that works out how somebody stands counts it: damage, healing, a Short
  Rest's Hit Point Dice, the fight's cards, what party members and opponents
  weigh. On nobody, it is its caster's own.
- "You can’t have more Hit Points than your Hit Point maximum": when it ends,
  whoever has more than their own maximum has just that. Whoever is hurt below
  it loses nothing (pick 1308).
- The effects of the same spell "don’t combine. Instead, the most potent
  effect—such as the highest bonus—from those castings applies while their
  durations overlap." A second casting adds only what it gives beyond the first;
  a lower one waits beside the higher and counts once that has ended (pick 1309).
- Somebody at 0 Hit Points who is dying or stable comes round, since they have
  Hit Points again (pick 1310). "A dead creature has no Hit Points and can’t
  regain them unless it is first revived": the casting is refused before a slot
  is spent.
- "A Long Rest is a period of extended downtime—at least 8 hours": the spell is
  over with it, and the rest fills everyone to their own maximum (pick 1311).
- It restores nothing, so what answers healing (Blessed Healer) does not answer
  it (pick 1312). The narrator is told that somebody is hardier for hours to
  come, with no number; the numbers are on the player's screen.

Party members never cast Aid by themselves in a fight. (A Hit Point maximum
that something lowers is R219.)

Code: `hp-max` in `rulebook-lasting.ts`, `raised` on a healing line in
`rulebook-full.ts`, `aidAmount` in `rulebook-spell-leaves.ts` (`src/shared`);
`standingNow` in `full.ts`, `hpRaised` in `used.ts`, `cast.ts`
(`src/server/rulebook`). Whoever asks for a standing goes through `standingIn`
or `standingNow`. Tests: `tests/unit/rulebook-aid.test.ts`,
`tests/e2e/13-rulebook-aid.spec.ts`.

## R202. Searching for somebody hidden

Whoever hid (R143) stayed hidden until they gave themselves away: the book's "an
enemy finds you" could not happen. The book: "When you take the Search action,
you make a Wisdom check to discern something that isn’t obvious." Of the check
that hid somebody: "Make note of your check’s total, which is the DC for a
creature to find you with a Wisdom (Perception) check."

- In a fight, whoever has an enemy hidden from them can search, for their action:
  one Wisdom (Perception) check, held against the total each hidden enemy hid
  with. Whoever it reaches is found; the others stay hidden (pick 1313).
- "You stop being hidden immediately after any of the following occurs: you make
  a sound louder than a whisper, an enemy finds you". Found by one is hidden from
  nobody (pick 1314). They can hide again with a new check.
- The total counts what the check really came to: a die that Reliable Talent
  counts as a 10, a Bardic Inspiration die added afterwards (pick 1315).
- Perception is a matter of ears as well as eyes, so somebody Blinded searches as
  well as before (pick 1316).
- Haste's action "can be used to take only the Attack (one attack only), Dash,
  Disengage, Hide, or Utilize action", so it is not for searching. A companion
  that does only what its holder tells it is not told to search (pick 1317).
- The fight's screen has "Search" while an enemy is hidden from whoever's turn it
  is, and says what the check is against. Told to the narrator it is done by the
  app. The narrator is told who is out of sight, in those words (pick 1318).
  Looking for a thing is still a roll the narrator asks for.

Not done: whether somebody is noticed without a search (Passive Perception) is the
book's for whoever runs the game to use, and the app does not. Outside a fight a
check is rolled as any other.

Code: `rulebook-search.ts` and `hidden` in `rulebook-tell.ts`, which now holds
each one's total (`src/shared`); `search.ts` (`src/server/rulebook`):
`searchOut`, `hiddenFrom`, and `searchView`, which says whom somebody could find
and how likely it is. `GrabRequest.does` may be "search", a told deed may be
`{ do: "search", who }`, and the line carries `found`. Tests:
`tests/unit/rulebook-search.test.ts`, `tests/e2e/13-rulebook-search.spec.ts`.

## R203. Running and slipping away take one thing each

On a map the Dash action and the Disengage action took one thing of the turn
each; told to the narrator in one breath they took one between them. The book:
"On your turn, you can move a distance up to your Speed and take one action." And:
"You can take only one action at a time."

- Each of the two takes its own, wherever it is told: for a Rogue or a Monk of
  level 2 the Bonus Action pays for one, then each action they have, then Haste's.
  Action Surge and Haste therefore pay for both, on a map as well (pick 1319).
- A turn that does not hold both is refused before a word of it is kept, and the
  reason says which two they were (pick 1320).
- Guarding, first aid and drinking a potion told in the same breath take what they
  take beside them, so a run and first aid are two actions (pick 1321).
- With Expeditious Retreat the run takes the Bonus Action and slipping away the
  action (pick 1322).
- The narrator marks somebody as slipping away only when the player says that they
  take that care: getting away fast is a run and no more.

Code: `hurriesOf`, `hurryCosts` and `hurryWhy` in `src/shared/rulebook-turn.ts`,
asked by `walkWay` in `board.ts` and by `tell.ts`. Tests:
`tests/unit/rulebook-hurry.test.ts`.

## R204. A spell is held no longer than it lasts

What a spell of one minute leaves on somebody went after ten rounds of a fight, and
its caster went on holding it: nothing more came of it, and a bonus that is read
from the holding, such as Guidance's d4, never ended. The book: "If the effect has a maximum
duration, the effect’s description specifies how long the creator can concentrate
on it: up to 1 minute, 1 hour, or some other duration." And: "A round represents
about 6 seconds in the game world."

- Ten rounds after it was cast, as its caster's turn comes round, the spell ends:
  the line that hands over the turn says so, and everything the spell still held on
  anybody ends with it (pick 1323). A caster whose turn does not come loses it a
  round later.
- The time is the one in the spell's heading, longer from a higher slot where the
  book says so, and twice as long with Extended Spell: ten minutes are a hundred
  rounds (pick 1324).
- Only the rounds of a fight are counted. A spell cast before a fight begins its
  time with the first round, and two fights of one scene are counted together: how
  long it took between them is nobody's to say (pick 1325). Outside a fight a
  rest that takes longer than the spell has left ends it, as before (R177).
- Taking the turn back gives the spell back.

Not done: a spell of one minute that nobody concentrates on, made longer with
Extended Spell, lasts the fight.

Code: `src/shared/rulebook-minute.ts` (`heldFor`, `roundsHeld`), `timesUp` in
`hold.ts`, and `write` in `fight.ts`, whose line carries the casters in `stops`.
Tests: `tests/unit/rulebook-minute.test.ts`.

## R205. Levels in more than one class

character-creation/multiclassing. Whoever goes up a level says first which class
the level is taken in: one they have, or a new one. A new one starts at its
level 1 and asks its own questions.

- "To qualify for a new class, you must have a score of at least 13 in the
  primary ability of the new class and your current classes." The list shows
  every class with what it gives; one they do not qualify for says what it
  lacks and cannot be picked, and the server refuses it too.
- A new class brings its Hit Point Die, its features, and of its training only
  what its page lists under "As a Multiclass Character". Never a saving throw,
  and never equipment.
- Hit Points of a new class count as a later level does, not as a first one.
- A level taken stays in its class. Only a character made anew starts over
  (pick 1360).
- A character starts with one class. Someone of a higher level with two is made
  in the first and then goes up (pick 1361).
- A sheet filled without the steps has to have its choices made first, since the
  app must know what each class gave (pick 1362).
- "Your Proficiency Bonus is based on your total character level, not your level in
  a particular class", and so is the experience the next level takes.

A sheet keeps the class it began with in `character.cls` and `level`, as it
always did. Further classes stand in `also`, each with its own level, choices and
subclass, and `order` says which class each level went to. A sheet of one class
has neither, and is the same file as before to the letter.

Code: `rulebook-multi.ts` (who may, and the levels), `rulebook-whole.ts` (one
sheet from several classes), `levelUp` in `rulebook-levels.ts`, `LevelUp.tsx`.
Anything that asks about one class is handed somebody of that class alone
(`partsOf`, `sheetAs`), and anything that goes by the whole character asks
`totalLevel`. Tests: `rulebook-multi.test.ts`, `54-multiclass.spec.ts`.

## R206. Features of several classes side by side

- Each class's features go by the level in that class: Sneak Attack by the Rogue
  levels, Rage by the Barbarian levels. Cantrips, species and feats go by the
  character's level.
- Extra Attack from two classes gives no third attack. Thirsting Blade does not
  add to it either.
- Of several ways to work out Armor Class without armor, one counts: the best
  (pick 1363).
- Channel Divinity from Cleric and from Paladin: the free rules say nothing of
  two, so each class has its own count, each named for its class (pick 1364).
- Weapon Mastery from two classes: the kinds add up, each class changes its own
  after a Long Rest by its own rule (pick 1365).
- Two subclasses of a world's own that name a count by the same id share it
  (pick 1366).

`ClassState.parts` holds one state for each class, and one last for what is the
person's own. `statesOf`, `stateIn` and `levelIn` read it.

## R207. Spells of several classes

- Spell slots: the levels of Bard, Cleric, Druid, Sorcerer and Wizard, and half
  those of Paladin and Ranger rounded up, read on the book's Multiclass
  Spellcaster table. A world's own subclass that casts counts a third, rounded
  down (pick 1367).
- Pact Magic is kept apart, and either kind of slot casts either kind of spell.
- What can be prepared goes by each class alone, whatever slots there are: a slot
  above it casts a lower spell with more force.
- Each spell on the sheet knows its class (`SheetSpell.of`) and is cast with that
  class's ability. One two classes give goes by the better of the two (pick
  1368).
- What a class changes of its own spells stays with them: Innate Sorcery,
  Agonizing Blast, Potent Spellcasting. What the book gives for any spell goes
  for any: Metamagic, Disciple of Life (pick 1369).
- What is saved is held class by class: a Wizard's spells change after a Long
  Rest and a Sorcerer's with a new Sorcerer level, on one sheet.

## R208. Rests, and what the narrator is told

- Hit Point Dice are kept by size. In a Short Rest the player picks which to
  spend. Where the app spends them by itself, the largest goes first (pick 1370).
- The narrator is told every class with its level and subclass, in one line, and
  nothing else of it changed: it is asked nothing new.

## R210. Enemies think about their turns as well, each after its own nature

The last step of Dazia's plan of 29 December for turns that make sense. An enemy
went for whoever struck it last with the first attack on its sheet, never ran,
and never thought of anything else. In Full worlds, in a fight, it now weighs
what it could do as the party does (R179, R181): the same list, the same odds,
the same scale. No AI is asked, and nothing of it costs anything.

**What it makes of the list is its nature**, read off its sheet
(`src/shared/rulebook-nature.ts`):

- **Without a mind** (Undead, Constructs, Oozes, Plants and Elementals with an
  Intelligence up to 6): it goes for whoever it holds, then whoever struck it
  last, then whoever is nearest. It never runs, and looks after nobody.
- **A beast** (every Beast, and whatever else has an Intelligence up to 4 and is
  no Humanoid): it does not let go of whom it holds. Then it turns on whoever
  struck it last, then on whoever is Bloodied, then on whoever is nearest. At a
  quarter of its Hit Points it runs, unless it has hold of somebody.
- **Anybody else** weighs everybody they can get at, and bears a grudge against
  whoever struck them last. They heal, help each other, get out of a grip and
  fall back.
- **Somebody clever** (an Intelligence from 13) does the same, and is not so
  easily drawn off. The party reckons with that when it weighs its own turns.

And for all of them:

- **They know what can be seen**: that somebody is Bloodied, never how many Hit
  Points are left.
- **Nobody who is down is struck at**, as before.
- **Whoever is hidden is passed over** while somebody in sight can be got at.
  With nobody else left, the Search action (R202) is weighed against striking at
  where they might be. The party does the same, and so do enemies who go by the
  plain rules, who always search.
- **They run when they are losing**: Bloodied, with at least half of those they
  came with down or gone, and no fewer against them than with them. They take
  the Disengage action and are out of the fight.
- **A line says why only where there is a reason to give**: they turn on somebody
  new, or heal, or run. It holds no number, and the narrator is told it.

A world can have them go by the plain rules again, on its *Rule book* page
(`foesPlain`, there only once it is switched off).

**Picks.**

- It is on in every Full world unless switched off (1400).
- Nobody strikes at somebody who is dying, however cruel they are (1401).
- Undead, Constructs, Oozes and Plants never run, nor does a spirit that was
  called, a companion or a familiar (1402).
- Whoever came alone and is no beast stands to the end, so that the one enemy a
  fight is about does not slip away from it (1403).
- Running is sure once it is time for it, and not weighed against one more blow
  (1404).

Tried with 40 random fights of four characters against the book's creatures, most
of them much too hard, each played both ways with real dice: the party won 28
against 22 with the plain rules, 63 of theirs were down at the end against 75,
and 9 dead against 13. So fights are no harder for it: enemies choose better and
some of them run, 27 in those fights.

Not covered: an enemy who yields, hides, or comes back with friends.

Code: `src/shared/rulebook-nature.ts`, `src/server/rulebook/think.ts`, `playTurn`
in `src/server/rulebook/fight.ts`. Tests: `tests/unit/rulebook-foes-think.test.ts`,
`tests/e2e/52-party-acts.spec.ts`.

## R211. An AI settles a companion's close call, where a world is set to it

The third step of Dazia's plan of 29 December. R179 has a companion do what is
worth most. Where two things are worth nearly the same, which of them is done
was the order of a list, and not the person. Full worlds only, and **off unless
switched on**, on a world's *Rule book* page (`partyAsks`): it is one request
more on each such turn.

- **The app still weighs everything.** One thing that is plainly best is done,
  and no AI hears of it.
- **A close call** is two to four things that take the turn's action, each worth
  at least three quarters of the best. The AI is given who the person is, how
  everybody stands, the newest lines of the fight and the list in words, and
  answers with the number of one.
- **It can pick nothing else.** It never rolls, moves anybody or makes up a move.
  So a protector steps in sooner and a careful one hangs back sooner, and
  neither does something foolish.
- **Nothing waits on it for long.** Without an answer in twelve seconds, or with
  one that can't be read, the app's own best is done. Where the fight went on
  meanwhile, nothing is done at all.
- **It is told only what the player has been shown**: no secrets, nothing
  sealed, no Hit Points.
- Once a turn at most, for a companion only. Enemies never ask.

It is the note-taker's AI, or the narrator's where there is none of its own, set
to think little. What it used is counted with the fights under *Time and cost*.
The rules it is given can be changed under *Prompts*.

To find out whether a turn is a close call the app plays it up to that point and
takes all of it back (`closeCall` in `src/server/rulebook/closecall.ts`).

**Picks.**

- Three quarters of the best is close, and four is the most on the list (1405).
- Only what the turn's action goes on is asked about (1406).
- Twelve seconds is as long as a fight waits (1407).

**With a real AI.** `npm run pick-test` gives the same few fights to different
people, with the dice held still: a score to settle, a brother among the
raiders, a healer and an old soldier beside the same hurt friend. One run on 1
January 2027 (Opus 5.6, 21 requests): every answer could be read, all 18 that
had a fitting pick were that one, whichever place it had on the list, and they
took 1.2 seconds, 2.1 at most. It cost about 2.4 cents for each pick. Seven
simple fights set up for it, so nothing is known yet of a long and crowded one.

Tests: `tests/unit/rulebook-closecall.test.ts`, `tests/e2e/52-party-acts.spec.ts`.

## R215. Getting ready

"You take the Ready action to wait for a particular circumstance before you act. To
do so, you take this action on your turn, which lets you act by taking a Reaction
before the start of your next turn." Until now a player could only tell the
narrator so, and nothing came of it.

- In a fight, whoever has their action and their Reaction can get ready: one attack
  of theirs, or a spell, for when one enemy or any of them comes within reach, moves,
  attacks or casts a spell. Those four are what the app can see happen (pick 1326).
- The app does it the first time that happens, without asking, as it makes an
  Opportunity Attack: what to wait for was the player's choice. It takes the
  Reaction, and it is used up (pick 1327).
- "When the trigger occurs, you can either take your Reaction right after the
  trigger finishes or ignore the trigger." So it comes before the next thing anybody
  does: after the whole move, attack or spell it waited for. Only somebody who comes
  within reach is met on the way: on a map at the very square, where they stop if it
  brings them down, and with no map before the blow they came for (pick 1328).
- "First, you decide what perceivable circumstance will trigger your Reaction." What
  somebody hidden does sets off nothing. Where it cannot be done just then (no
  Reaction left, nobody in reach of the blade, a condition that keeps them from
  acting) the moment passes and they stay ready.
- It lasts until their next turn begins, they do it, or the fight is over.
- An attack got ready is one blow, whatever their Extra Attack: "You can attack
  twice instead of once whenever you take the Attack action on your turn." What of
  their class goes with every such blow and costs nothing goes with it by itself
  (pick 1329).
- "When you Ready a spell, you cast it as normal (expending any resources used to
  cast it) but hold its energy, which you release with your Reaction when the
  trigger occurs." Its spell slot goes at once, and letting go of it takes no other.
  "To be readied, a spell must have a casting time of an action, and holding on to the spell’s magic requires Concentration, which you can maintain up to the start of your next turn."
  So what they held before ends, damage can break it, and a spell nothing set off is
  gone as their next turn begins. The line that hands over the turn says so.
- A spell can be got ready when the app rolls for it and it is aimed at a creature
  with nothing else to choose: it is let go of at whoever set it off (pick 1430). A
  spell that asks for Concentration of its own is held on from there.
- The action Haste gives is not for this.
- Told to the narrator, "I ready my bow for when the guard moves" does the same. The
  narrator is told who holds back, and with what.

Not done: moving up to their Speed in place of an attack; a spell that fills an area,
heals, or has something to choose; any other action got ready; something else to wait
for, which stays the narrator's; opponents and party members who get ready by
themselves.

Code: `src/shared/rulebook-ready.ts` (`readiedOf`, `deedNow`), `src/server/rulebook/ready.ts`
(`readyUp`, `settleReady`, `metComing`, `metOn`). The line of the Ready action carries
`readied`, and the line of what came of it `fires`. Tests: `tests/unit/rulebook-ready.test.ts`,
`tests/e2e/13-rulebook-ready.spec.ts`.

## R216. Sneak Attack held to the book, and what goes with a hit by itself

A Rogue could tick Sneak Attack against anybody: only Disadvantage was looked at, and
the rest stood on the tick for the player to mind. And a blow that nobody ticks
anything on had none at all: one told in words, one made for an Opportunity Attack, a
party member's own.

"Once per turn, you can deal an extra 1d6 damage to one creature you hit with an attack
roll if you have Advantage on the roll and the attack uses a Finesse or a Ranged
weapon." "You don’t need Advantage on the attack roll if at least one of your allies is
within 5 feet of the target, the ally doesn’t have the Incapacitated condition, and you
don’t have Disadvantage on the attack roll."

- In a fight the app looks for both itself. With neither, the Sneak Attack is left out
  with a line that says why, the attack is made all the same, and nothing of the turn is
  used up (pick 1431). What a Cunning Strike was to be paid with goes with it.
- An ally is anybody on the same side of the fight who is on their feet and can act: a
  party member, an animal, something called up. On a map, beside the target is the next
  square, and not ten feet above it; with no map it is who has stepped up to the target
  or been struck by hand by it (pick 1432).
- Advantage and Disadvantage at once are neither, as everywhere (pick 177): then an ally
  beside the target is enough.
- Outside a fight nobody keeps who stands where, so the tick stays the player's there,
  and starts unticked as before.
- What is once a turn, costs nothing and asks for no choice goes with the first hit it
  fits, without being asked for: Sneak Attack, a Hunter's Colossus Slayer, a Cleric's
  Divine Strike and a Druid's Primal Strike, with the first kind of damage they offer
  (pick 1433). On the fight's screen each starts pressed, for as long as the turn has not
  had it, and can be pressed off.
- So does a Berserker's Frenzy: "If you use Reckless Attack while your Rage is active, you
  deal extra damage to the first target you hit on your turn with a Strength-based
  attack." It was never a choice, and nothing is said where it does not apply (pick 1434).
  Its tick goes on and off with the Reckless Attack's, so neither screen foretells
  damage that will not come.
- The same goes with every blow struck without the screen: told to the narrator, an
  Opportunity Attack, an attack got ready, a party member who plays their own turn.
- "Once on each of your turns" is not "Once per turn": a Divine Strike, a Primal Strike and
  a Frenzy go with no blow struck in somebody else's turn. A Sneak Attack and a Colossus
  Slayer may.

Not done: a subclass of a world's own that gives a Sneak Attack where the book does not
has no way to say so yet.

Code: `src/shared/rulebook-sneak.ts` (`sneakWhy`), `allyBeside` in
`src/server/rulebook/attack.ts`, `freeTicks` in `src/shared/rulebook-strikes.ts` and
`heldTicks` in `src/shared/rulebook-hits.ts`. Tests: `tests/unit/rulebook-sneak.test.ts`,
`tests/unit/rulebook-hits.test.ts`, `tests/e2e/13-rulebook-hits.spec.ts`.

## R217. Pack Tactics

Eighteen stat blocks have it, the Wolf and the Kobold Warrior among them, and the app
left it to the narrator, who rolls no attack in a fight. "The wolf has Advantage on
attack rolls against a creature if at least one of the wolf’s allies is within 5 feet of
the creature and the ally doesn’t have the Incapacitated condition."

- It is a feature a sheet can have, like Magic Resistance, and is taken over with the
  stat block: for an opponent out of the book, for an animal or a spirit that fights
  beside the party, and for a Druid in a Beast's form (pick 1435).
- In a fight every attack they make has Advantage while an ally of theirs who can act is
  within 5 feet of the target, and the line says so. Who counts as one is as in R216.
- The first of a pack to reach somebody has none, unless another stands there already.
- Outside a fight nobody keeps who stands where: the player says so on the attack.

Not done: an opponent whose sheet was filled from the book before this has it only once
it is filled again, or ticked under Features on the sheet. The choice of whom a pack goes
for, to make the most of it, is the fight's own thinking and was left as it is.

Code: `pack-tactics` in `src/shared/rulebook-features.ts`, `packWhy` in
`src/shared/rulebook-sneak.ts`, and `attackWith` in `src/server/rulebook/attack.ts`.
Tests: `tests/unit/rulebook-sneak.test.ts`, `tests/unit/rulebook-features.test.ts`.

## R218. What a monster’s hit does beyond its damage

A stat block’s attack often goes on after its damage: a goblin deals more with
Advantage, a boar that ran at somebody throws them down, a centipede’s bite poisons, a
ghoul’s claw paralyzes. The app kept those words and showed them after the hit as "The
book adds, for you to see to". Of the 423 attacks it reads, 113 still had something left
for the player that way, and an opponent’s were as good as never played.

The words are read now, sentence by sentence, and what one says is done as the attack
is made (`readRider` in `src/shared/rulebook-rider.ts`). Seventy-one of the 113 have
nothing left.

- **Damage that turns on something.** "plus 2 (1d4) Slashing damage if the attack roll had
  Advantage." "or 2 (1d4) Piercing damage if the swarm is Bloodied." "or 6 (1d8 + 2)
  Piercing damage if the target is Bloodied." Its dice are thrown with the attack’s, and
  twice on a Critical Hit. The line says what it turned on.
- **Advantage that turns on something.** "with Advantage if the target doesn’t have all its
  Hit Points", "with Advantage if the target is Grappled by the bugbear", "with Advantage
  during the first round of each combat".
- **A run at somebody.** "If the target is a Medium or smaller creature and the boar moved
  20+ feet straight toward it immediately before the hit, the target takes an extra 3 (1d6)
  Piercing damage and has the Prone condition." The map says how far somebody came: each
  step has to have brought them five feet nearer, and another attack between ends it, so
  only the first blow after a run has anything of it (pick 1436). Where a fight has no map
  nobody can say, and the sentence stays the player’s.
- **What is left on them for a while.** "and the target has the Poisoned condition until the
  start of the centipede’s next turn." Blinded and Deafened, less Speed, Disadvantage on
  their next attack, Advantage on the next attack against them and no Reactions come the
  same way, and end at the turn the book names. Somebody who cannot have a condition is
  left alone, and the line says why.
- **A saving throw first.** A Ghoul’s: "If the target is a creature that isn’t an Undead or
  elf, it is subjected to the following effect." What kind of creature somebody is comes
  from their sheet, and an elf is one by their species (pick 1437).
- **Driven off or drawn in.** "If the target is a Large or smaller creature, the merrow pulls
  the target up to 15 feet straight toward itself." On a map they stand where that leaves
  them. "Up to" goes as far as it can, and ends at whatever is in the way (pick 1438).
- It is so for everybody whose sheet has the attack: an opponent, an animal or a spirit that
  fights beside the party, a Druid in a Beast’s form, and somebody a player gave it to.
- Nobody who was brought down by the blow has any more of it.
- Outside a fight there are no turns to last by and no ground, so there only the damage and
  the Advantage are played, and the rest stays words (pick 1439).
- The attack’s panel says before the roll which sentences the app sees to, and keeps "for you
  to see to" for the rest.

A saving throw that brings more than one thing is not half done: where the book goes on
with "Failure by 5 or More", a second saving throw or a curse, all of it stays words (pick
1440).

Mended with it: the map drew the way somebody came from where they ended and not from where
they had stood, so its first step was missing.

Not done, 42 attacks: fourteen of them are R219, and what is left of the others is listed
there.

Code: `src/shared/rulebook-rider.ts`, `ranAt` in `src/shared/rulebook-board.ts`, `drawnTo` in
`src/shared/rulebook-map.ts`, `attackWith` in `src/server/rulebook/attack.ts`, and the panel in
`src/web/rulebook/Attack.tsx`. Tests: `tests/unit/rulebook-rider.test.ts` (each sentence held
against the stat block it is from), `tests/unit/rulebook-board.test.ts`,
`tests/e2e/13-rulebook-rider.spec.ts`. With the stand-in only: no real AI has told a fight with
one of these.

## R219. What goes on working after the blow

Some hits are not over with their damage. Nothing heals whoever Chill Touch has hold of, a
Magmin’s touch burns on, and what a Specter takes is gone until a Long Rest. The app kept
the words of these, and left them to the player; Chill Touch’s it did not play at all.

- **Nothing heals them.** Chill Touch: "it can’t regain Hit Points until the end of your next
  turn." Every healing asks for it now: a spell, a potion, a feature, a berry, and the
  buttons under "Hit Points". The healing is made and spent, no Hit Point comes of it, and
  the line says what keeps the wounds open. A 20 on a Death Saving Throw is then a success
  like any other, since the Hit Point it would give is not theirs to have (pick 1441). A
  Bearded Devil’s and a Bone Devil’s poison do the same, for as long as the poison lasts:
  "While Poisoned, the target can’t regain Hit Points." Cured of the one they are free of
  the other.
- **On fire.** "A burning creature or object takes 1d4 Fire damage at the start of each of its
  turns." A Magmin and a Fire Elemental light whoever they hit. It is one fire however often
  they are hit. "As an action, you can extinguish fire on yourself by giving yourself the
  Prone condition and rolling on the ground": a button on their turn, or told in words.
  Somebody of their side within 5 feet can smother it with an action of their own, and goes
  to the ground for nobody: the book says a fire goes out when it is "suffocated", and not
  who may do that (pick 1442). The fire is over with the fight (pick 1443).
- **Taken until a Long Rest.** A Specter’s and a Wraith’s hit lowers the Hit Point maximum "by
  an amount equal to the damage taken", a Clay Golem’s by the Acid in it alone. A Shadow’s
  lowers Strength by 1d4, and with it every check, saving throw and blow made with it. What
  comes on top adds up. It goes past the fight, into the next scene and through a Short Rest,
  and a Long Rest that was not broken off gives it back: "If your Hit Point maximum was
  reduced, it returns to normal." So does Greater Restoration. Temporary Hit Points that
  stood in the way were damage taken all the same (pick 1444), and no maximum goes under 1
  (pick 1445).
- **Dead of it.** "The target dies if this reduces that score to 0", however hale they are. The
  player’s own character, where the world keeps the dice from killing them, is left at
  death’s door instead, as with any other blow (R26).
- **Worse the second time.** A Cockatrice’s bite holds them, and as their next turn ends they
  make the saving throw again: a failed one turns them to stone for 24 hours. A Homunculus’s
  leaves them sick, and with "Failure by 5 or More" asleep for a minute, until something
  hurts them.
- **How they fall.** Whoever a Phase Spider or a Vampire Familiar brings to 0 Hit Points is
  Stable, and cannot move for an hour even when woken. Whoever a Mummy or a Gibbering
  Mouther brings there is dead, and Relentless Endurance does not answer it, since that is
  killed outright; a Death Ward does. A blow hard enough to kill outright still kills, whatever
  the spider’s poison would have done (pick 1446).
- **A grip that is hard to leave.** "Ability checks made to escape this grapple have
  Disadvantage": a Mimic’s.
- A Horned Devil’s fire and a Barbed Devil’s light "a flammable object", and an attack in the
  app is always at somebody: there is nothing left for the player to see to.

An enemy or a party member who acts alone does not put out a fire on themselves yet.

Not done, 22 attacks (what clings is R222): armor eaten away (the oozes); a wound or a curse that grows day by day (a Death Dog, an
Otyugh, a Mummy, the lycanthropes, a Rakshasa, an Incubus); and a few of one creature alone.
The flasks that burn when they are thrown are R220.

Code: `unhealed`, `burning`, `drained` and what has `rest` in `src/shared/rulebook-lasting.ts`,
`weakened` in `src/shared/rulebook-hits.ts`, `at0` and `spent` in `src/shared/rulebook-full.ts`,
`src/shared/rulebook-fire.ts`, `src/shared/rulebook-rider.ts`, `src/server/rulebook/mends.ts`,
`src/server/rulebook/fire.ts`, `src/server/rulebook/shape.ts` and `attackWith` in
`src/server/rulebook/attack.ts`. Tests: `tests/unit/rulebook-after-the-blow.test.ts`,
`tests/e2e/13-rulebook-rider.spec.ts`. With the stand-in only: no real AI has told a fight with
one of these.

## R220. Things carried, used with a button

What somebody carries was a list, and only a potion of healing and a Healer’s Kit did
anything, told in words or by the Hit Points panel. The things of the equipment list that a
level 1 character buys for a fight were words the app could not play.

They have a button each now: "Items" among the moves of a fight, and in with "Features"
over the story. Only what is in the pack is offered, and using it takes it out of the pack;
"Take it back" and Undo put it back in.

- **Potions of healing.** "As a Bonus Action, you can drink it or administer it to another
  creature within 5 feet of yourself." All four kinds, however the pack has them written
  ("2 healing potions"). On a map only those beside them are offered. It wakes whoever is
  down.
- **Antitoxin.** "As a Bonus Action, you can drink a vial of Antitoxin to gain Advantage on
  saving throws to avoid or end the Poisoned condition for 1 hour." The hour goes by the
  story’s clock, and past the end of a fight.
- **Thrown in place of an attack.** "When you take the Attack action, you can replace one of
  your attacks with throwing a vial of Acid." Alchemist’s Fire, Holy Water, Oil and a Net
  are the same, so a Fighter of level 5 throws one and still has a blow. The saving throw is
  a Dexterity one against "DC 8 plus your Dexterity modifier and Proficiency Bonus", and the
  app rolls it. In a fight they are thrown at somebody who is in it, within 20 feet on a map
  (a Net 15), and but for the Oil at somebody the thrower can see.
  - Acid does 2d6, and is over.
  - Alchemist’s Fire does 1d4, and they burn until it is put out (R219).
  - Holy Water harms "a Fiend or an Undead", and is only water to anybody else. Whoever has
    no kind on their sheet is taken at the thrower’s word (pick 1447).
  - Oil covers them for a minute: "If the target takes Fire damage before the oil dries
    (after 1 minute), the target takes an extra 5 Fire damage from burning oil." It burns
    once (pick 1448).
  - A Net holds them Restrained. "The target succeeds automatically if it is Huge or larger."
    Getting out is an action and a DC 10 Strength (Athletics) check, by themself or by a
    friend beside them, under the same button as any other grip.
- **Basic Poison.** "As a Bonus Action, you can use a vial of Basic Poison to coat one weapon
  or up to three pieces of ammunition." The next hit with that weapon does 1d4 Poison damage
  more, and then it is gone; a miss with a blade keeps it. On ammunition it is good for three
  shots, and a shot that misses is spent (pick 1449). Only a weapon that cuts or pierces is
  offered, and only once a fight has begun, since it lasts a minute.
- **First aid.** "You can take the Help action to try to stabilize a creature with 0 Hit
  Points, which requires a successful DC 10 Wisdom (Medicine) check." It is there while
  somebody lies dying, for whoever stands beside them, and the app rolls the check. With a
  Healer’s Kit there is no check, and it takes one of "ten uses"; the tenth takes the kit
  out of the pack.

Told to the narrator in a fight, *I throw the acid at him* is the same throw, with the same
cost, and a thing nobody carries is not thrown.

The line of a use begins "From the pack", and of first aid "First aid", so that the narrator
does not write a flask as something somebody was trained in (pick 1450).

Not done: a thing is offered to somebody with a class and to nobody else; the narrator’s words
still give them a potion. A net that has held somebody is gone, where the book has it lie
there to be picked up, and it is not cut apart. Manacles, Chain, Rope and a Torch have no
button. (Caltrops, Ball Bearings and a Hunting Trap have one since R238.) Party members who act by themselves drink
potions, as they did, and throw nothing yet.

Code: `src/shared/rulebook-carried.ts`, `src/server/rulebook/carried.ts`, `oiled` and `coat` in
`src/shared/rulebook-lasting.ts`, `src/server/rulebook/uses.ts`, `src/server/rulebook/wards.ts`,
`src/server/rulebook/tell.ts` and `src/web/rulebook/Features.tsx`. Tests:
`tests/unit/rulebook-carried.test.ts` (each thing held against the book’s own sentence),
`tests/e2e/13-rulebook-carried.spec.ts`. With the stand-in only: no real AI has told a fight
with one of these.

## R221. What a class gives reaches as far as the book says

On a fight’s map a blow was held to its reach and a spell to its range, and what a class gives
was held to nothing: a Paladin could lay hands on somebody across the field, and who stood in
their aura was still ticked by hand.

Now *Features* offers, in a fight on a map, only those who are near enough, names the ones who
are not, and refuses them in words: “Sarah is 20 feet away, too far to touch. Walk up first.”
Nothing is spent on a try that is refused. Telling the narrator goes the same way.

- **A touch.** Lay On Hands (its healing, its cure and Restoring Touch): “As a Bonus Action,
  you can touch a creature”. Whoever stands beside them, within 5 feet.
- **30 feet.** Divine Spark, at “another creature you can see within 30 feet of yourself”; Turn
  Undead and Preserve Life; Intimidating Presence, which goes out from the Berserker and stops
  at a wall.
- **60 feet.** Bardic Inspiration, “another creature within 60 feet of yourself who can see or
  hear you”; Potent Vitality; Abjure Foes, at those they can see.
- **From somebody else.** A Ranger’s Superior Hunter’s Prey leaps to another within 30 feet of
  the one who was hit, and never back to that one. Deflected attacks go 5 feet where the blow
  was by hand, and 60 where it was shot.
- **Shapes.** A Dragonborn breathes “in either a 15-foot Cone or a 30-foot Line that is 5 feet
  wide (choose the shape each time)”, and Land’s Aid fills a Sphere. The app puts the shape
  where it has everybody who was ticked in it, as it does for a spell, and where several places
  do, the one with the most enemies and then the fewest friends. Whoever else stands there is
  caught as well (pick 1451).
- **The aura.** Who stands in a Paladin’s Aura of Protection is read from the map whenever a
  saving throw is rolled, 10 feet out or 30 from level 18, with nothing solid in between. The
  two uses that said it by hand wait while the map says it. An ally with no place on the map
  stays where the player said they were (pick 1452). Holy Nimbus burns those who stand in it.
- **Falls.** Dark One’s Blessing comes with a fall of the Warlock’s own doing anywhere, and by
  another’s hand within 10 feet: “You also gain this benefit if someone else reduces an enemy
  within 10 feet of you to 0 Hit Points.” Who did it is not known of a number typed in, and
  then it is not asked (pick 1453). It is for enemies only.
- **Mending a roll.** Countercharm reaches 30 feet, and Improve Fate 60.

How high up somebody is counts, as it does for a spell: a touch does not reach a flier 20 feet
up. What has to be seen or touched does not go past something solid, and somebody who cannot be
seen is not offered for what has to be seen. Where the book names only a distance (Bardic
Inspiration, Preserve Life), only the distance counts (pick 1454).

**A world’s own subclasses** have it too. The app reads the distance from what a use says of
itself (“a creature within 30 feet”, “a creature they touch”), or from `within` in its file.
Words that measure from somebody else (“within 5 feet of the target”) are not read as how far
off that somebody can be (pick 1455).

With no map, and over the story, nothing is measured and the player judges it, as before. Party
members who act by themselves walk up to lay hands on somebody, and a Bard of theirs whose
friend is out of range does something else.

Not done: where a breath goes is not pointed at on the map, only who is to be caught by it. A
Bardic Inspiration is held to its 60 feet, and “who can see or hear you” is not asked. A name is
written on a Warlock’s page without a touch.

Code: `src/shared/rulebook-reach.ts`, `src/server/rulebook/reaches.ts`, `reach` on a use in
`src/shared/rulebook-classes.ts`, `src/server/rulebook/aura.ts`, `standsAround` in
`src/shared/rulebook-zone.ts`, `ownReach` in `src/shared/rulebook-subplay.ts` and
`src/web/rulebook/Features.tsx`. Tests: `tests/unit/rulebook-reach.test.ts`,
`tests/e2e/13-rulebook-reach.spec.ts`. With the stand-in only: no real AI has told a fight with
one of these.

## R222. Monsters that cling, and the rug that closes around somebody

Four stat blocks attach to whoever they hit, and the app dealt the damage and left the rest of
their words on the screen for the player: a Stirge, a Darkmantle, a Cloaker and an Animated Rug
of Smothering. Now a fight keeps who clings to whom.

- **It goes where they go.** On a map whatever clings walks along with them, beside them, and
  strikes at nobody who takes it along. By itself it goes nowhere until it lets go: “The stirge
  can detach itself by spending 5 feet of its movement.” A shove of the one it clings to takes it
  along, and a shove of itself tears it off, as does a blink of either (pick 1456).
- **The Stirge.** “While attached, the stirge can’t make Proboscis attacks, and the target takes
  5 (2d4) Necrotic damage at the start of each of the stirge’s turns.” The app deals it as that
  turn begins.
- **The Darkmantle.** “While attached to a target, the darkmantle can attack only the target but
  has Advantage on its attack rolls.” Where it struck with Advantage it covers them: they are
  Blinded, and have no breath. So the first blow clings and the next one covers.
- **The Cloaker.** They are Blinded, and “the cloaker halves the damage it takes (round down), and
  the target takes the same amount of damage”. The app gives it Resistance to every type and deals
  them what got through, of no type, so that nothing of theirs takes from it (pick 1457). The blow
  that fells it is shared like any other. Damage typed in with no type is not halved.
- **The Rug.** It “can give it the Grappled condition (escape DC 13) instead of dealing damage”,
  and the app always has it do so where it can (pick 1458). They are held, Blinded and Restrained,
  have no breath, and take 2d6 + 3 as each of their turns begins. It is halved with them as well.
- **Getting it off.** A button, *Pull Stirge off*, takes an action. A Stirge comes off with no
  roll, a Cloaker against 14, and either by “the target or a creature within 5 feet of it”, which a
  map measures now; that holds for a Net and an Ensnaring Strike too. A Darkmantle only the one it
  clings to gets off, against 13. Out of the Rug they get as out of any grip. Told to the narrator,
  “I pull the stirge off Sarah” does the same.
- **No breath.** “When a creature runs out of breath or is choking, it gains 1 Exhaustion level at
  the end of each of its turns. When a creature can breathe again, it removes all levels of Exhaustion it gained from suffocating.”
  They come on top of a card’s, and “You die if your Exhaustion level is 6.” Somebody the world
  spares lies there at 0 instead, and it goes no further.
- It holds on with all of itself, so a Stirge that clings and a Rug that has somebody make no
  Unarmed Strike beside it (pick 1459). An enemy the app plays lets go of whoever is down and looks
  for another (pick 1460). Whoever leaves the fight is rid of it.
- While a crocodile or a tyrannosaurus has somebody in its jaws, its tail is for somebody else:
  “While Grappled, the target has the Restrained condition and can’t be targeted by the crocodile’s Tail.”

Not done: holding one’s breath before it runs out, since all of these take it at once; a party
member who acts alone pulls nothing off a friend yet. (A Stirge flies and a Darkmantle too: they do
since R236.)

Code: `src/shared/rulebook-clings.ts`, `src/server/rulebook/clings.ts`, `attached` and `choking` in
`src/shared/rulebook-lasting.ts`, `clings` and `smothers` in `src/shared/rulebook-rider.ts`, `sure`
in `src/shared/rulebook-breakfree.ts`. Tests: `tests/unit/rulebook-clinging.test.ts`,
`tests/e2e/13-rulebook-clinging.spec.ts`. With the stand-in only: no real AI has told a fight with
one of these.

## R223. A fight on a map opens with its doors

The owner's words, 1 January 2027: "Dungeon doors creaking open. When you enter
the map. Yeah, that would be good." The look asked for with it: mostly black,
with striking colours here and there.

Two black doors with a hound of three heads over the seam. Fire stands behind
them. Something strikes them from inside, they give and stick, give and stick,
then go all at once, and you walk through onto the map. Three and a half
seconds.

- **Once for each fight**, the first time its screen is opened (1600). Gone back
  to, or opened afresh in the browser, the fight is simply there. A fight
  without a map has no doors.
- **A press hurries them, a second is enough of them** (1601). Esc, Enter and
  the space bar do the same, and do nothing else while the doors stand there.
- **Nobody takes their turn behind them** (1602): an enemy or a companion who
  acts first waits until they are open.
- **Less motion** (the device's, or Comfort's) means no doors at all (1603), as
  with the red between pages.
- **They are only ever looked at.** The fight is under them from the start, and a
  screen reader reads that. A device that cannot draw them, or takes more than
  seven seconds over them, goes straight in.
- **No sound** (1604).

**How they are drawn.** The doors, the wall and the floor are pictures made with
Pixel Lab, on one sheet (`doors.png`: the gate 256 wide, the wall 196, the floor
256, all 256 high). In the gate the light in the seam is black and the eyes are
pure magenta: the shader puts both in. All that moves is worked out on the
graphics card in coarse squares, one to a square of the picture: for each, a line
is followed into a small place with a wall, a floor and two doors on hinges, and
how much of the fire reaches what it meets is asked of the doors as they stand
at that moment. `momentAt` in `stage.ts` says where everything is at any time.

Not done: a real phone has not been tried, only a phone's size in a browser.

Code: `src/web/rulebook/doors/` (`Doors.tsx`, `stage.ts`, `shader.ts`), shown by
`src/web/play/Play.tsx`. Tests: `tests/unit/fight-doors.test.ts`,
`tests/e2e/55-fight-doors.spec.ts`. In a browser test that presses the map by
place, or uses a key, wait for `doorsOpen(page)` first.

## R224. Healed to all their Hit Points, nobody stays Hurt

The note-taker gives somebody the Hurt tag when the story wounds them, and ended it only when the
story showed that very wound "treated" with "time to heal". A healer's spell seldom says so: somebody
could have all their Hit Points back while the narrator was still told that they cannot use the knee.

- **What ends it.** Healing, a spell or a feature that heals, a Short Rest, or Hit Points set by hand,
  when it leaves them with all their Hit Points. A Long Rest they finish does too, even when they had
  none to get back. The line says "is no longer Hurt" and names the tag, so Undo brings it back (R124).
- **What doesn't.** Healing that leaves them short of their maximum, and Temporary Hit Points. A tag
  given by hand stays until it is ended by hand or by the story (my pick): it may stand for a wound
  that no spell mends.
- Only in a world played the Full way, where the app counts Hit Points.

## R225. What a monster does that is no attack

A stat block’s Actions are not all attack rolls: a dragon breathes, a spider throws a web, a lion
roars, a snake closes its coils. The app read the attacks and left the rest on the screen for the
player. Now it reads these as well, and plays them: 119 of the 134 the book has.

- **Read off the words.** The book prints each the same way: “Dexterity Saving Throw: DC 12, each
  creature in a 15-foot Cone. Failure: 17 (5d6) Fire damage. Success: Half damage.” The sheet keeps
  the words, and the app makes of them whom it reaches, what it rolls and what a failure leaves. One
  with a part the app cannot do is left out whole, and the notes of the sheet name it (pick 1461).
- **A button.** Whoever has one finds it under *Features* in their turn, whether the app plays them
  or the player does. On a map the area is laid where it catches whoever was pressed, and it catches
  everybody else in it too; with no map the player says whom.
- **Used up.** “At the start of each of the monster’s turns, roll 1d6. If the roll is within the
  number range given in the notation (represented by X–Y), the monster regains the use of that part”.
  The app rolls that d6 by itself as the turn begins and says so when it comes back. Outside a fight
  nobody’s turns are counted, and it is there again with the next one (pick 1462). What is printed by
  the day comes back with a Long Rest.
- **Part of a Multiattack.** “The lion makes two Rend attacks. It can replace one attack with a use
  of Roar.” So a roar takes one of the two, and the other is still to be made. Where a Multiattack
  has no room for it, it takes the action.
- **What it leaves.** Conditions for as long as the book says, a grip with its escape DC, a shove or
  a pull, a Hit Point maximum that is lower until a Long Rest, sleep “which ends early if the target
  takes damage”. Somebody with few enough Hit Points falls at once: “If the target has 20 Hit Points
  or fewer, it drops to 0 Hit Points.” And “The target is immune to this ghost’s Horrific Visage for
  24 hours” holds for whoever withstood it.
- **Enemies use them by themselves.** One that thinks (R210) weighs a breath against its blows by
  whom it would catch, what it would do to them and what it would keep them from, walks to where it
  catches the most, and counts its own side against it (pick 1463). In a world where enemies fight
  plainly they strike and do no more.
- **Cutting a web.** A Giant Spider’s holds somebody “until the web is destroyed (AC 10; HP 5;
  Vulnerability to Fire damage; Immunity to Poison and Psychic damage)”. *Cut the web* is an attack
  roll at the web in place of one at somebody, by whoever is in it, with the Disadvantage of being
  Restrained, or by a friend beside them. The app takes the attack of theirs that does the most to
  it, by hand only (pick 1464), and what is left of the web is kept for the next blow. Told to the
  narrator, “I cut Sarah free” does the same, and the people the app plays do it by themselves.

What swallows somebody whole is in R234, and a Ghost that goes into somebody in R276. Not done: what takes them
inside itself (a Gelatinous Cube, a Water Elemental), a Harpy’s song, a Bulette’s leap and a wound that goes on
bleeding; a spell or a shot aimed at a web; and Reactions that are no attack.
Bonus Actions are in R227. A fight does not stop for a Reaction to a breath as it does for one to a blow: it is
there to be pressed until their own turn begins.

Code: `src/shared/rulebook-acts.ts` (reading), `src/server/rulebook/acts.ts` (doing),
`src/shared/rulebook-web.ts`, `src/server/rulebook/web.ts`, `Sheet.acts`, `DiceRoll.recharged`,
`web`, `unmoved` and `either` in `src/shared/rulebook-lasting.ts`, `uses` in
`src/shared/rulebook-multiattack.ts`, the choosing in `src/server/rulebook/think.ts`. Tests:
`tests/unit/rulebook-acts.test.ts`, `tests/e2e/13-rulebook-acts.spec.ts`. With the stand-in only: no
real AI has told a fight with one of these.

## R226. Armor and weapons eaten away, and mended

A Gray Ooze, a Black Pudding and a Rust Monster do their worst to what somebody wears and wields. The
app dealt the damage and left the rest on the screen for the player. Now it keeps it.

- **Armor.** “Nonmagical armor worn by the target takes a −1 penalty to the AC it offers. The armor
  is destroyed if the penalty reduces its AC to 10.” So Chain Mail gives out at the sixth blow and
  Leather Armor at the first, and whoever wore it has the Armor Class they would have without it.
  Only armor the sheet says they wear counts: an Armor Class typed in with no armor named is left
  alone.
- **Weapons.** “Any nonmagical weapon takes a cumulative −1 penalty to attack rolls immediately after
  dealing damage to the ooze and coming into contact with it. The weapon is destroyed if the penalty
  reaches −5.” A blow that does it no harm costs the blade nothing. A weapon that is magic, or that a
  *Magic Weapon* is on, is safe.
- **Ammunition.** “Nonmagical ammunition is destroyed immediately after hitting the ooze and dealing
  any damage.” It is not among what is found again after the fight; what missed is.
- **By hand.** “A creature that hits the pudding with a melee attack roll takes 4 (1d8) Acid damage.”
  The app rolls it as soon as the blow is done, for a weapon, for fists and for a spell’s melee attack.
- **A Rust Monster’s Antennae.** The saving throw is made by whoever has the thing, and the thing is
  the worse for it where they fail. They are at one thing of metal: whoever plays the monster says
  which, and the app has it go for the armor first (pick 1465). What is of metal is the same list as
  for *Heat Metal* (R167), since the book names no weapon’s material. “The rust monster makes one
  Bite attack and uses Antennae twice”, and it does.
- **Gone.** What is destroyed leaves the list of what they carry, where it was on it. Another of its
  kind among their things is the one they wield from then on, and it is whole; another suit is put on
  once the fight is over, since the lightest takes a minute (pick 1466).
- ***Mending*.** “The penalty can be removed by casting the *Mending* spell on the armor.” Cast on
  somebody it makes one thing whole: their armor first, and otherwise the weapon that is the worst off
  (pick 1467). It takes a minute, so never in a fight; no rest does it, and what is destroyed cannot
  be mended. The spell’s page names what is eaten away now. Cast on nobody it mends something else,
  which is for the story to tell.

It is a story’s own: the sheet on somebody’s page is not changed, another story of the same world has
the armor whole, and Undo gives it back. In a Beast’s form none of it counts. What was destroyed is
gone from what they carry in every story, as an arrow is (R81).

Not done: a shield, which adds 2 and has no Armor Class of its own to fall to 10 (pick 1468); an
opponent’s own armor, which a stat block does not name; a Rust Monster’s Destroy Metal and an ooze’s way
through a door, which are for the story; and a party member the app plays casting *Mending* by themselves.
Its Reflexive Antennae, a Reaction, are R232.

Code: `src/shared/rulebook-eaten.ts`, `holdsOut` and `eatenTo` in `src/shared/rulebook-armor.ts`, the
Given ids `eaten` and `stung` in `src/shared/rulebook-lasting.ts`, `AttackRoll.shotGone`, `eats` in
`src/server/rulebook/goods.ts`, `hasAnother` in `src/server/rulebook/shape.ts`. Tests:
`tests/unit/rulebook-eaten.test.ts`, `tests/e2e/13-rulebook-eaten.spec.ts`. With the stand-in only: no
real AI has told a fight with one of these.

## R227. What a monster does as a Bonus Action

Beside its Actions a stat block can have Bonus Actions, and a goblin without its own is half a goblin.
The app read none of them. Now it plays the ones that are a quick move, and the ones that ask for a
saving throw.

- **Quick moves.** “The goblin takes the Disengage or Hide action.” “The assassin takes the Dash,
  Disengage, or Hide action.” The sheet has these as features, one for each of the three, as a Rogue’s
  Cunning Action gives all three and a Monk’s first two from level 2. Whoever has one and has their
  Bonus Action left pays with that, and keeps the action for a blow: for running on the map, for
  walking away past somebody’s reach, and for *Hide*. Without it each takes the action, as before.
- **What asks for a saving throw.** These are read as the Actions of R225 are, and ten of them are
  played: a Basilisk’s and a Medusa’s Petrifying Gaze, a Cloaker’s Moan, a Gorgon’s, an Elephant’s and
  a Mammoth’s Trample, a Bugbear Stalker’s Quick Grapple, an Incubus’s Nightmare, a Pirate Captain’s
  Captain’s Charm and a Will-o’-Wisp’s Consume Life. Each is a button under *Features* that says it
  takes a Bonus Action. None is ever part of a Multiattack, whatever the Multiattack says it may put
  in an attack’s place (pick 1469).
- **On the ground, or nearly gone.** A Trample is for “one creature within 5 feet that has the Prone
  condition”, and Consume Life for “one living creature the wisp can see within 5 feet that has 0 Hit
  Points”. So neither is offered for anybody else, and a wisp leaves alone what has no life to take:
  Constructs and Undead (pick 1470). Whoever fails is dead, and the wisp has its Hit Points.
- **A mirror.** “If the basilisk sees its reflection in the Cone, the basilisk must make this save.”
  Nobody can say from a map where a mirror is held, so that stays with the story, and the button says
  so.
- **Shaken awake.** An Incubus’s Nightmare leaves somebody asleep until they take damage “or a
  creature within 5 feet of it takes an action to wake it”. *Shake them awake* does it, as for the *Sleep*
  spell, and it does now for the sleep of R225 as well.
- **Enemies use them by themselves.** One that thinks (R210) runs for its Bonus Action where that
  brings somebody within reach of its blows. It takes hold before it strikes, and a Bugbear Stalker
  then swings its Morningstar, which has Advantage on whoever it holds: what an attack’s own words ask
  (R218) is weighed with the attack. Once its blows are done a goblin is away from whoever it struck,
  hurt or not (pick 1471), or behind something near where it can hide, if that is worth more to it
  (pick 1472). A wisp bends over anybody who has fallen within its reach (pick 1473). In a world where
  enemies fight plainly they strike and do no more.

Not done: a Shadow’s, which hides only “While in Dim Light or Darkness”; a
Nalfeshnee’s Horror Nimbus; and changes of shape. A Centaur Trooper’s Trampling Charge is in R242. The spells
some cast as a Bonus Action are in R228. Leaps, teleports, a Clay Golem’s Hasten, and what follows a
blow, such as a gnoll’s Rampage, are in R229. What a spirit called by a spell does by its caster’s own
numbers is left out too.

Code: `src/shared/rulebook-quick.ts`, `quick-dash`, `quick-slip` and `quick-hide` in
`src/shared/rulebook-features.ts`, `hurryCosts` and `actCost` in `src/shared/rulebook-turn.ts`,
`hideCost` in `src/shared/rulebook-hide.ts`, `bonus`, `down` and `feeds` in
`src/shared/rulebook-acts.ts`, `shakes` in `src/shared/rulebook-lasting.ts`, the choosing in
`src/server/rulebook/think.ts`. Tests: `tests/unit/rulebook-bonus.test.ts`,
`tests/e2e/13-rulebook-bonus.spec.ts`. With the stand-in only: no real AI has told a fight with one of
these.

## R228. Spells a stat block casts as a Bonus Action

Sixteen stat blocks cast a spell as a Bonus Action, apart from whatever Spellcasting they have: a
Priest’s Divine Aid, a Mage’s Misty Step, a Stone Golem’s Slow. None of them was on the sheet.

- **Read off the words.** “The couatl casts *Bless*, *Lesser Restoration*, or *Sanctuary*, requiring no
  spell components and using the same spellcasting ability as Spellcasting.” Each of those spells is on
  the sheet with the name of the Bonus Action that casts it. One that has no Spellcasting says what it
  casts with itself, “using Constitution as the spellcasting ability (spell save DC 17)”, and that is
  what its sheet has.
- **What it takes.** The Bonus Action, whatever the spell itself takes, and no spell slot. So a priest
  blesses its side and strikes in the same turn. The list of spells says “Bonus Action” at each, and the
  line of the casting names what it was cast by.
- **Used up.** “2/Day” is twice for all its spells together, until a Long Rest. “Recharge 5–6” goes by a
  d6 as their turn begins, as a breath does (R225), and “Recharge after a Short or Long Rest” by either
  (pick 1474). What is used up says so and when it is back.
- **Whom it is for.** An Oni “casts *Invisibility* on itself” and on nobody else, and a Unicorn “touches
  another creature with its horn”, so it cannot heal itself so.
- **Enemies use them by themselves.** One that thinks (R210) weighs them with everything else its Bonus
  Action could do: a golem slows whoever it can and strikes, a priest heals or blesses. What such a
  spell does is what the spell does for anybody.

What only the story can tell is said with the casting: that a Cloaker’s images go in bright light, and
that a Vampire’s charm lasts a day and the one under it does not mind the bite (pick 1475).

Not done: whoever the app plays does not use *Misty Step* by themselves. A sheet saved before this keeps
what it had; filled in from the rule book again it has these too.

Code: `QuickCast`, `quickFromStatBlock` and `readQuickCasts` in `src/shared/rulebook-spells.ts`,
`src/server/rulebook/quickcast.ts`, `CastRoll.quick`, `SpellView.quick`. Tests:
`tests/unit/rulebook-quickcast.test.ts`, `tests/e2e/13-rulebook-quickcast.spec.ts`. With the stand-in
only: no real AI has told a fight with one of these.

## R229. Gone in a blink, over in a leap, and mad at the sight of blood

Fourteen stat blocks have a Bonus Action that moves somebody, or that follows a blow with another. None
of them asks for a saving throw, so R225 and R227 read none of them. Now each is a button under
*Features*, says that it takes a Bonus Action, and is used up and back as a breath is.

- **Teleport.** “The dog teleports up to 40 feet to an unoccupied space it can see.” A Blink Dog, a
  Marilith and a Balor: nobody strikes at them as they go, and it takes none of their feet. On a map the
  player presses the square they stand on then, as after *Misty Step*.
- **Leap.** “The bulette jumps up to 30 feet by spending 10 feet of movement.” The Bulette, the Giant Ape,
  the Hezrou, the Lamia and the Half-Dragon. It goes over whoever is in between, and not through a wall. Whoever’s
  reach they leave or go through may strike as they spring, before they come down (pick 1476).
- **Charge.** “The troll moves up to half its Speed straight toward an enemy it can see.” A Xorn goes its
  whole Speed. It takes none of their own feet, stops beside the enemy, and is refused where not one
  step goes straight at them (pick 1477). Reach they leave on the way is struck at as on any walk.
- **Rampage.** “Immediately after dealing damage to a creature that is already Bloodied, the gnoll moves
  up to half its Speed, and it makes one Rend attack.” The Giant Hyena has it with its Bite. It is open
  while that blow is the last thing they did, and the one it was dealt to was Bloodied before it
  (pick 1478). It gives half their Speed and one attack more, with that and nothing else, at whoever they
  like.
- **Reel.** “The ettercap pulls one creature within 30 feet of itself that is Restrained by its Web
  Strand up to 25 feet straight toward itself.” Only whoever hangs in that web is offered.
- **Hasten.** “The golem takes the Dash and Disengage actions.” Both at once, for one Bonus Action.

Enemies use them by themselves (R210). A troll whose blows reach nobody by walking charges, a bulette
leaps and a golem hastens, where that brings somebody within their reach. A gnoll that finds blood goes
on at once. An ettercap that has caught somebody draws them in, even when its action is gone with the
web, since they are then beside it when its next turn comes (pick 1479). A Blink Dog that has struck is
gone again from beside whoever it struck, if they could hurt it there, and stays near enough to come
back (pick 1480). In a world where enemies fight plainly they do none of it.

Without a map a teleport and a leap say how far, and the story says where. That a Balor can send “a
willing demon within 10 feet of itself” in its own place stays with the story as well, and the line
says so (pick 1481).

Mended on the way: on a phone the panel of what has happened (R191) slid across the map each time a
list closed over it. It waits beyond the edge now.

Done since: a Frost Giant’s War Cry and a Dryad’s way through the trees (R277 to R282), changes of shape (R274), and a Roc’s
Swoop (R286). A sheet saved before this
keeps what it had; filled in from the rule book again it has these too.

Code: `src/shared/rulebook-rushes.ts` reads them, `src/server/rulebook/rushes.ts` plays them,
`straightWay` and `leapTo` in `src/shared/rulebook-board.ts`, `gives.feet`, `gives.blow` and the cost
"given" in `src/shared/rulebook-turn.ts`, `UseRoll.jump`, and the choosing in
`src/server/rulebook/think.ts`. What these and the actions of R225 share in reading is in
`src/shared/rulebook-actwords.ts`. Tests: `tests/unit/rulebook-rushes.test.ts`,
`tests/e2e/13-rulebook-rushes.spec.ts`. With the stand-in only: no real AI has told a fight with one of
these.

## R230. A blade in the way: what enemies do when a blow lands on them

When a blow landed on somebody on the player’s side, the fight stopped and offered what could answer it
(R70, R148). When it landed on an enemy, nothing was asked of the enemy: a Knight never parried. Now
the app takes an enemy’s Reaction for it, there and then, inside the same press.

- **Parry.** “The knight adds 2 to its AC against that attack, possibly causing it to miss.” A Bandit
  Captain, a Noble, a Knight and a Warrior Veteran add 2, a Gladiator 3, an Erinyes 4 and a Marilith 5. It
  answers “a melee attack roll while holding a weapon”, so a shot or a spell gets by, and so does
  everything once the weapon has been dropped.
- **Riposte.** A Pirate Captain adds 3, and “On a miss, the pirate makes one Rapier attack against the
  triggering creature if within range.” That blow is struck at once and takes nothing from its next turn.
- **What a class or a species gives** answers as well, where an enemy’s sheet has it: *Shield*, a Rogue’s
  Uncanny Dodge, a Monk’s Deflect Attacks, a Bard’s Cutting Words, a Ranger’s Superior Hunter’s Defense, a
  Goliath’s Stone’s Endurance or Storm’s Thunder, and *Hellish Rebuke*. It is the table of R148, asked for
  the other side. Each costs what it costs the player: the Reaction, the spell slot, the use.

An enemy spends a Reaction only where it is worth one (pick 1482). What adds to Armor Class is for a blow
it turns into a miss, and never for a natural 20. What lessens the damage is for a blow that does
enough. What hurts the attacker is for a wound of its own. Where more than one would do, the one that
saves or deals the most goes, and a blow turned aside saves all of it (pick 1483). Whoever the blow brought down answers only with
what comes before the blow is settled.

The player reads it above the blow: *Reaction. Knight uses Parry.*, and under that the same attack
with the same dice, which now misses. *Take it back* takes both, and whatever followed, in one go
(pick 1484). A blow that was answered is over: Heroic Inspiration throws its die again before the
answer, and no longer after it (pick 1485). Opportunity Attacks are answered as any other blow
is, since nobody is asked anything.

A Parry or a Riposte on the sheet of somebody on the player’s side is offered as the blow lands, beside
*Shield* and the rest. Under *Features* it is there and greyed, with the words of what it waits for.

In a world where enemies fight plainly they do none of it (pick 1486).

An enemy’s answer to a spell is R231, a Goblin Boss, a Rust Monster and a Stone Giant are R232, and an
Ochre Jelly’s Split is R233. Not done: a Parry against a melee spell attack. A Shield Guardian’s
Protection and the last of the others are R253. A sheet saved before this keeps what it had; filled in
from the rule book again it has these too.

Code: `src/shared/rulebook-retorts.ts` reads them, `src/server/rulebook/retorts.ts` uses them,
`worth` on the rows of `src/shared/rulebook-reactions.ts` says when, and `theirChoice` and
`theirAnswer` in `src/server/rulebook/answer.ts` play it from `attackOnce` in
`src/server/rulebook/attack.ts`. Tests: `tests/unit/rulebook-retorts.test.ts`,
`tests/e2e/13-rulebook-retorts.spec.ts`. With the stand-in only: no real AI has told a fight with one of
these.

## R231. A spell that comes to nothing: what enemies do when one is cast

R230 gave enemies an answer to a blow. This gives them one to a spell that somebody on the player’s side
casts in a fight, by the same table and the same rule: the app takes it for them, at once.

- **Protective Magic.** “The mage casts *Counterspell* or *Shield* in response to the spell’s trigger,
  using the same spellcasting ability as Spellcasting.” A Mage and an Archmage three times a day, for the two
  together, and a Lich as often as it likes. Both spells are on the sheet with the name of that Reaction, and
  cost no spell slot, as the Bonus Actions of R228 are.
- **Counterspell.** The caster makes a Constitution saving throw. “On a failed save, the spell dissipates with
  no effect, and the action, Bonus Action, or Reaction used to cast it is wasted. If that spell was cast with a
  spell slot, the slot isn’t expended.” On a success the spell is what it was, with the same dice.
  The enemy must see its caster within 60 feet, and a spell cast with Subtle Spell shows nothing to answer.
- **Shield.** Against the darts of *Magic Missile*, and against the attack roll of a spell that it
  would make miss. A Mage has it against a sword as well.
- **After the harm.** Whoever a *Fireball* hurt and who has *Hellish Rebuke*, a Storm’s Thunder or a
  Stone’s Endurance uses it once the spell is done, each of them for itself.

Who has only so many of them lets a small spell by: a Mage counters what was cast at level 3 or higher, by the
spell slot that was spent on it. A Lich counters whatever has a level (pick 1487). Of several enemies only one
answers the casting itself, the one it is worth the most to (pick 1488).

The casting is told above what comes of it, as a player’s own *Counterspell* is, and *Take it back* takes
both. What a spell does on a later turn is no casting, and is not answered, and neither is a Reaction of the
player’s side that is a spell itself. A spell somebody had ready was cast as they readied it: as it is let go
a Shield still meets it, and a *Counterspell* comes too late (pick 1489). Countering it while it is being readied is
not done. A spell that was answered is over: no die of it is thrown again with Heroic Inspiration.

In a world where enemies fight plainly they do none of it.

Code: `QuickCast.reaction` in `src/shared/rulebook-spells.ts`, `unmade` in
`src/shared/rulebook-reactions.ts`, `theirChoice` and `theirAnswer` in `src/server/rulebook/answer.ts`,
called at the end of `castOnce` in `src/server/rulebook/cast.ts`, and `tapeOf` in
`src/server/rulebook/dice.ts`. Tests: `tests/unit/rulebook-counters.test.ts`,
`tests/e2e/13-rulebook-counters.spec.ts`. With the stand-in only: no real AI has told a fight with one of
these.

## R232. Somebody else takes the blow, and two more answers to one

Three more Reactions of stat blocks that a blow sets off, by the table of R148 and R230.

- **Redirect Attack.** A Goblin Boss: “The goblin chooses a Small or Medium ally within 5 feet of itself. The
  goblin and that ally swap places, and the ally becomes the target of the attack instead.” The roll stands as
  it was made and is held against the friend’s Armor Class. On a map the two stand where the other stood.
- **Reflexive Antennae.** A Rust Monster that is hit “uses Antennae” there and then, at the metal armor or the
  metal weapon of whoever struck it. The blow still lands. What the antennae do is R226.
- **Deflect Missile.** A Stone Giant takes 1d10 + 6 off what an arrow does to it, “and if that damage is
  reduced to 0, the giant can redirect some of the attack’s force”: a DC 17 Dexterity saving throw, or 1d10 + 6
  Force damage. It waits for a 5 or 6 on a d6 before it can again.

The book lets a Goblin Boss choose as soon as it is rolled at. The app asks once it is known that the blow
lands, as it does for *Shield*, so nobody spends a Reaction on a miss.

**Which friend, and when (pick 1490).** One whose own armor turns the blow, else the one with the most Hit
Points, and sooner one who lives through it. Changing places is done with the boss’s Reaction, and “You can make an
Opportunity Attack when a creature that you can see leaves your reach using its action, its Bonus Action,
its Reaction, or one of its speeds.” So where it would leave somebody’s reach it is struck at first, and it
does it only if the blow would bring it down. Struck down as it reaches for its friend, it falls where it
is: the blow it ran from is spent, and the friend is not hurt. The friend is moved by another, and nobody strikes at them for it.

**On its own turn it changes places with nobody (pick 1491).** It is hit there by what it walked into, and it
is on its way somewhere.

**The antennae (pick 1492)** go for whoever struck, if that one is within 5 feet and has metal on them, and
else for the first enemy who is and has. Where nobody does it keeps its Reaction.

**The missile (pick 1493)** is caught when it does 5 or more, since a giant that used its hand on a dart has
none for the crossbow. It goes back to whoever shot it, or to the next enemy it can see within 60 feet.

What was aimed at the boss keeps the Advantage or Disadvantage it was rolled with. What was meant for it alone,
a *Hex* or a *Hunter’s Mark*, adds nothing against the friend. Of the rays of a *Scorching Ray* only the
one that is answered goes astray. A grip on either of the two ends where it no longer reaches. Somebody on the
player’s side who has one of these is asked as the blow lands, and for Redirect Attack each friend beside them is
an answer of its own. *Take it back* takes the blow and its answer together. In a world where enemies fight
plainly they do none of it.

Not done: two who have Redirect Attack passing one blow on between them. A Mummy Lord’s Whirlwind of Sand and a
Shield Guardian’s Protection are R253.

Code: `src/shared/rulebook-retorts.ts` reads them, `src/server/rulebook/retorts.ts` finds whom they could be
done with and uses them, `passed` in `src/shared/rulebook-reactions.ts` says what a friend in the way is worth,
and `carryOut` in `src/server/rulebook/answer.ts` has the same roll land on somebody else. Tests:
`tests/unit/rulebook-redirect.test.ts`, `tests/e2e/13-rulebook-redirect.spec.ts`. With the stand-in only:
no real AI has told a fight with one of these.

## R233. An ooze that comes apart in two

An Ochre Jelly and a Black Pudding have a Reaction that makes two of them: “While the jelly is Large or Medium
and has 10+ Hit Points, it becomes Bloodied or is subjected to Lightning or Slashing damage.” Then “Each new
jelly is one size smaller than the original jelly and acts on its Initiative.” and “The original jelly’s Hit
Points are divided evenly between the new jellies (round down).”

Both are immune to those two kinds of damage, and come apart all the same: what matters is what struck them, not
what it did. It makes no difference whether that was a blow, a spell, a breath or an area they stand in. The app
looks once the line that did it is written and nothing can change it any more.

The other half is a person of the world made for it, kept off the People list as any opponent is, with the same
stat block. It has a card, a token and a turn of its own.

**How many Hit Points (pick 1494).** The 10 are counted once the harm is done, and what is left is halved. Only the
Hit Points are divided: the book says nothing of their maximum, so it stays, and each half is Bloodied from the
start. It comes apart a second time by a blade or by lightning, and no longer by being worn down. A Small one is as small
as they get.

**Which is which (pick 1495).** The one it was goes on as one of the two, with whatever is on it: a spell, a mark,
a grip. The other starts with nothing on it and with a Reaction of its own. It acts straight after the first, and
so does a half of a half. What one half is hurt by after that is its own.

**Where they stand (pick 1496).** On the squares it was on: the one it was where it is, and the other as near as
can be to whoever struck it, so that they still have one within reach. Where those squares are taken it stands
beside them. With no room at all, or 24 in the fight, it does not come apart.

**What they are worth (pick 1497).** The experience of one, whether it came apart or not.

**An enemy’s comes by itself (pick 1498)**, whenever it can. On the player’s side it is offered as an answer, to an
enemy’s blow or spell. In a world where enemies fight plainly none of them does it.

*Take it back* takes the blow and what came of it together, and the same other half is used again the next time.
Whoever came apart stays smaller when the fight is over.

Not done: on the player’s side, a split set off by an area or by anything of their own side’s.

Code: `src/shared/rulebook-split.ts` says when and how much, `src/server/rulebook/split.ts` makes the other half and
has an enemy’s come by itself, and `halfJoins` in `src/server/rulebook/fight.ts` puts it into the fight. Tests:
`tests/unit/rulebook-split.test.ts`, `tests/e2e/13-rulebook-split.spec.ts`. With the stand-in only: no real AI has
told a fight with one of these.

## R234. Swallowed whole

Seven monsters have an action that swallows whoever they hold: the Giant Frog, the Giant Toad, the Behir, the
Kraken, the Purple Worm, the Remorhaz and the Tarrasque. Each is read from its own words, and the numbers
differ.

The toad’s goes: “The toad swallows a Medium or smaller target it is grappling. While swallowed, the target
isn’t Grappled but has the Blinded and Restrained conditions, and it has Total Cover against attacks and other
effects outside the toad.” It asks no saving throw, and neither does the frog’s. The five great ones ask one,
and the Kraken’s prey keeps its eyes. The Behir, the worm, the Remorhaz and the Tarrasque do it as a Bonus
Action, straight after the blow that got hold of them.

**What it does to them.** The toad’s acid comes “at the end of each of the toad’s turns”, the one in which it
swallowed them among them. Most of the great ones hurt them as their own turn begins, and the Kraken “at the
start of each of its turns”, which is the turn of whoever is inside. The frog does it once, “At the end of the
frog’s next turn”, and “If that damage doesn’t kill it, the frog disgorges it, causing it to exit Prone.”
Somebody who is down and not dead comes out dying.

**Who gets at whom (pick 1499).** Nobody outside reaches anybody inside, with a blow, a spell or a friend’s
healing, and nobody inside reaches out. They can strike at what swallowed them, with the Disadvantage of what
they are under, and at each other. What swallowed them has its own acid for them and no blow.

**Spells with an area (pick 1500).** One cast from inside goes off in there: on what swallowed them, on whoever
else is in there, and on its caster too where it would catch them in the open. One cast from outside leaves them
be. An Emanation, such as a Paladin’s aura, goes neither in nor out.

**Its mouth is full.** A toad or a frog “can’t use Bite while it has a swallowed target”, and there is a number
of people each of the seven has room for: one, and up to six for the Tarrasque.

**Hurt from inside.** “If the behir takes 30 damage or more on a single turn from the swallowed creature”, it
makes a Constitution saving throw as that turn ends, and gives them up if that fails. The app adds up what one
of those inside did to it in one turn, whoever’s turn it is. The worm, the Remorhaz, the Kraken and the
Tarrasque let go of everybody at once.

**Once it is dead** nothing in there hurts anybody, they are “no longer Restrained”, and can climb out for 5 to
20 feet of their movement, “exiting with the Prone condition”. That is a button, *Climb out of Giant Toad (5
feet)*, and breaking free of it told to the narrator does the same. The people the app plays do it as their turn
begins. Down counts as dead here, for a monster that the world spares too (pick 1501). Whoever is in no state to
move is pulled out of it, which the book does not say (pick 1502): nobody could reach them otherwise. In the
last of a fight there is nothing to climb out of, since what a fight leaves on somebody ends with it.

**Other ways out (pick 1503).** A Druid who swallowed somebody in a toad’s shape and leaves it lets go of them,
and so does whatever is sent to another plane or shut in a sphere. Whoever can teleport gets out like that, but
the Tarrasque’s prey “can’t teleport”. *Misty Step* goes “to an unoccupied space you can see”, so the app does
not let anybody who is Blinded cast it, in there or anywhere else: that leaves it to the Kraken’s.

**Who dies in there** stays in there until it falls (pick 1504). It can bite again, and has room for another.

**On a map** whoever is inside takes no square. They are where it is, are drawn small on it, and go where it
goes. They come out on the free square nearest to it (pick 1505).

**The app’s own monsters** do it by themselves. A toad that has somebody in its jaws weighs what its acid does
against another bite, and with one inside it strikes at whoever is left. In a world where enemies fight plainly
none of them does it.

*Take it back* takes the swallowing back as it does any action, and a climb.

Not done: a spell that stays, such as *Web*, cast from inside, is laid on the ground where the monster stands.

Code: `src/shared/rulebook-swallow.ts` and `src/shared/rulebook-acts.ts` (reading),
`src/shared/rulebook-lasting.ts` and `src/shared/rulebook-wards.ts` (what lasts, and who reaches whom),
`src/server/rulebook/swallow.ts` (as turns end, and the ways out), `Board.inside` in
`src/shared/rulebook-board.ts`. Tests: `tests/unit/rulebook-swallow.test.ts`,
`tests/e2e/13-rulebook-swallow.spec.ts`. With the stand-in only: no real AI has told a fight with one of these.

## R235. Engulfed and swept up

Two monsters go over people and take them along: the Gelatinous Cube with its Engulf, and the Water Elemental
with its Whelm. Both catch whoever is in a space the monster goes into, so on a map the way it takes and the
action are one thing.

**The way there.** “The cube moves up to its Speed without provoking Opportunity Attacks.” That is its Speed once
more, on top of what its turn has, and it catches “each creature whose space the cube enters for the first time
during this move.” The elemental’s words are “each creature in the elemental’s space”, and its Water Form lets it
in there: “The elemental can enter an enemy’s space and stop there.” It walks with what its turn has left, and
whoever it leaves gets their opening at it. Press whom it is to catch, and it takes the shortest way that does,
with as few of its own friends and as many of its enemies besides as there are on one. Somebody’s space is
Difficult Terrain to it as to everybody (pick 1506), and friends of the cube on the way are caught like anybody
(pick 1507).

**Who stands where.** Whoever is quick enough takes half the damage and “moves to an unoccupied space within 5
feet of the cube”, and “If there is no unoccupied space, the target fails the save instead.” Nobody shares a
square on the map, so whoever withstands the elemental is put beside it too, and whoever it cannot take along
(pick 1508). Who goes down to 0 Hit Points in the cube is in it all the same. The elemental leaves them beside
it: nobody who is down is swept up (pick 1509).

**In the cube.** They are “suffocating”, “can’t cast spells with a Verbal component”, have the Restrained
condition, and take 3d6 Acid damage as each of its turns begins. “Creatures inside the cube have Total Cover”,
so nobody outside gets at them and they get at nothing but the cube, as with somebody swallowed (R234).

**In the elemental.** It is a grip, with an escape DC of 14. They are Restrained, hurt as each of its turns
begins, and “suffocating unless it can breathe water”: what the app goes by there is a stat block’s own trait,
and the Warlock’s Gift of the Depths (pick 1510). Others get at them in there as at the elemental itself, and a
*Fireball* that catches the one catches the other.

**No air.** That is the book’s suffocating, as of a Darkmantle on somebody’s face: a level of Exhaustion as each
of their turns ends, and the sixth is the end of them. Once they are out, all of it goes.

**How many.** “the cube can hold one Large creature or up to four Medium or Small creatures inside itself at a
time.” The elemental has room for one Large creature or two smaller. Whoever it has already it can sweep over
again once Whelm is back, without a step.

**Getting out.** Out of the cube it is an action and a Strength (Athletics) check against 12, and they stand on
the nearest free square. Out of the elemental’s grip it is the escape any grip has.

**A friend’s hands.** “As an action, a creature within 5 feet of the cube can pull a creature or an object out of
the cube by succeeding on a DC 12 Strength (Athletics) check, and the puller takes 10 (3d6) Acid damage.” They
take that whether the pull works or not (pick 1511). Out of the elemental it is a check against 14, and costs
them nothing. Both are buttons, *Pull Sarah out of Gelatinous Cube*, and both can be told to the narrator: that
somebody breaks free, or gets a friend free.

**Once it is down** it lets go of everybody at once, and they stand beside it. So does the elemental whenever its
grip ends, as when it is Incapacitated.

**A Shambling Mound’s Engulf** is a grip (R225), and “The target is pulled into the shambling mound’s space”. On
the map they are in there now, and go with it, “costing it no extra movement.”

**The app’s own monsters** do it by themselves: each looks for where its feet take it to catch the most of their
enemies, and weighs what being in there does to somebody. People on the player’s side who think for themselves
reach in for a friend, where that is worth more than a blow: the longer a friend is without air the more so, and
the acid on their own arms counts against it. In a world where enemies fight plainly none of them does it.

*Take it back* takes off the walk and the action together, and a pull with the acid of it. A saving throw of it
that is made again is made from where the monster stands by then.

Not done: walking or being pushed into the cube of one’s own accord, that nobody sees it while it holds still,
the elemental that slows when it takes Cold damage, a thing pulled out of the cube, and the *Water Breathing*
spell, which the app does not keep count of.

Code: `src/shared/rulebook-engulf.ts` (reading, the way it takes, what it leaves), `src/server/rulebook/engulf.ts`
(going there), `src/server/rulebook/acts.ts` (the action), `src/server/rulebook/breakfree.ts` (getting out). Tests:
`tests/unit/rulebook-engulf.test.ts`, `tests/e2e/13-rulebook-engulf.spec.ts`. With the stand-in only: no real AI
has told a fight with one of these.

## R236. Wings of their own

112 creatures of the book have a Fly Speed, and until now they walked. Now they go by it, and so do a Dragonborn
with *Draconic Flight* and a Sorcerer with *Dragon Wings*, as somebody under *Fly* did already (R159).

**On a sheet.** A Fly Speed stands beside the Speed, with whether they can hover: a stat block brings its own, a
form of Wild Shape has the beast’s, and the sheet has a box and a tick for both. Three stat blocks have one only
now and then: the Giant Insect (a wasp), the Otherworldly Steed (at a higher spell slot) and the Swarm of Insects
(climbing or flying). Theirs is not guessed at. The sheet is made without it and says so, and whoever plays them
writes it in (pick 1512).

**How far.** “If you have more than one speed, choose which one to use when you move”. The app chooses whichever
takes them farther, and the wings where both take them as far (pick 1513): an owl with 5 feet on foot and 60 in
the air has 60. “If an effect increases or decreases your Speed for a time, any special speed you have increases
or decreases by an equal amount for the same duration.” So what slows one slows the other. *Dragon Wings* gives
“a Fly Speed of 60 feet”, and a Dragonborn has “a Fly Speed equal to your Speed.”

**Over the ground and over heads.** On wings no square is Difficult Terrain. They pass over anybody no larger than
Medium, and over anybody else as soon as they are as high above them as that one’s space is high. Nobody ends
their way over somebody else’s head (picks 1514 and 1515). The line says that they fly.

**Up and down** costs the feet it takes, out of the same turn, with *Fly there* on the fight’s screen. Somebody
whose reach they leave by it strikes first. Walking up to somebody in the air goes up to them, and to somebody
on the ground comes down to them, no farther than the reach of what they strike with asks. Going up comes before
the way across and coming down after it (pick 1516). With somebody in their grip nobody goes up or down that way
by themselves, since whom they hold would be left behind (pick 1517).

**The fall.** “While flying, you fall if you have the Incapacitated or Prone condition or your Fly Speed is
reduced to 0. You can stay aloft in those circumstances if you can hover.” So whoever is knocked over, held or
struck down in the air falls at once: 1d6 for every 10 feet, and then they lie Prone. From less than 10 feet
there is no die to roll, so it hurts nobody and leaves nobody on the ground (pick 1518). Somebody who hovers stays
where they are. Whoever dies up there comes down, hovering or not. A Stirge that clings to somebody is held up by
that, and somebody swallowed in the air is where the other one is.

**Prone** on the ground they crawl, on what they have on their feet, and getting up costs half of that: a Giant
Owl gets up for 2 feet and has the rest of its wings (pick 1519).

**Flyby.** “The owl doesn’t provoke an Opportunity Attack when it flies out of an enemy’s reach.” Seven stat
blocks have it, each in the same words: the Flying Snake, Gargoyle, Giant Owl, Giant Wasp, Hippogriff, Owl and
Pteranodon. It holds for walking on the map, for going up, and for a way told to the narrator.

**The app’s own fliers** come up after somebody who flies when they have the feet for it. Once their blows are
struck they go up out of the reach of every hand, 5 feet higher than the longest of them, if that spares them
something: with Flyby from beside anybody, and without it only where nobody would strike as they go (pick 1520).
The turn after they come down again. Something without a mind, as the Gargoyle is, stays where it struck. So does
everybody in a world where enemies fight plainly.

**Waiting for them.** A blow got ready (R215) for when somebody comes within reach falls as they come down, and
before their own. One that waits for them to attack falls before they are up again. People on the player’s side
who think for themselves get a blow ready by themselves when there is nobody they can get at and somebody in the
air who will come down to strike, and so do the app’s own enemies, but for beasts and things without a mind
(pick 1521). Somebody too high up to be struck is said to be higher or lower, and that a blow can be got ready.

*Take it back* takes off a rise and a walk like any other.

Not done: a way across *Grease* or *Spike Growth* on wings is still on the ground unless they go up 5 feet first;
the wings of an Imp, a Quasit or a Vampire in another shape;
Climb and Burrow Speeds; the 40 feet a familiar can have from *Investment of the Chain Master*, which can be
written on its sheet; how high a room is; going only part of the way up to somebody out of reach.

Code: `flightOf`, `goesBy` and `fallsNow` in `src/shared/rulebook-aloft.ts`, `readFly` in
`src/shared/rulebook-full.ts`, `vitalsNow` in `src/server/rulebook/used.ts`, `src/server/rulebook/height.ts`
(up, down and the fall), `walkOf`, `walkWay` and `spotFor` in `src/server/rulebook/board.ts`, `metHigher` in
`src/server/rulebook/ready.ts`. Tests: `tests/unit/rulebook-wings.test.ts`,
`tests/e2e/13-rulebook-wings.spec.ts`. With the stand-in only: no real AI has told a fight with a flier.

## R237. A Sphinx of Wonder helps a roll along, and enemies mend their own

Two things about a roll that has just failed (R72).

**Burst of Ingenuity.** A Sphinx of Wonder is small enough to be met early, and can be the familiar of a Warlock with
Pact of the Chain. Its Reaction was words on its sheet. It is set off where “The sphinx or another creature within 30
feet makes an ability check or a saving throw”, and then “The sphinx adds 2 to the roll.” It is now one more way to
mend a roll, offered where the others are, as *Burst of Ingenuity: add 2, Sarah’s Reaction*. It costs the sphinx its
Reaction and one of its two a day, and reaches 30 feet on a fight’s map.

- It is offered once the roll is known to have failed, and only where 2 is enough (pick 1522). The book has it set off
  by the roll and does not say whether how it came out is known. A button that could change nothing would only cost
  somebody the Reaction by mistake. What throws a die is offered whatever is missing, as before.
- Attack rolls are none of its business.

**What an enemy has for a roll is the app’s to take** (pick 1523). Until now an enemy’s failed saving throw with
something to answer it (a Fighter’s Indomitable, a Bard’s Countercharm, a Bardic Inspiration die it holds) was
offered to the player, who would hardly press it. Since R230 the app takes an enemy’s Reactions to a blow by itself,
and now it does so with these: right after the roll, whatever can still change it, and first what is sure to. What is
offered to the player is what their own side has. Where enemies fight plainly they let the roll stand, and nobody is
asked. Outside a fight there are no sides, and it stays with the player.

*Take it back* takes the spell and what answered it off together, since the line is made again in place.

Not done: two things on one roll, as before (R97). A roll made while the narrator tells a turn of a fight is left as
it fell.

Code: `helps` in `src/shared/rulebook-retorts.ts`, `enough` in `src/shared/rulebook-mend.ts`, `helpOf` in
`src/server/rulebook/menders.ts`, `mendTheirs` in `src/server/rulebook/mend.ts`, called where a request has done
something in a story (`src/server/rulebook/routes.ts`). Tests: `tests/unit/rulebook-ingenuity.test.ts`. With the
stand-in only: no real AI has told a fight with one.

## R238. Caltrops, Ball Bearings and a Hunting Trap lie on the map

Three things a new character has in their pack (the Caltrops of a Dungeoneer’s Pack, the Ball Bearings of a Burglar’s)
had no button (R220). They are laid on the map of a fight now, from *Items*, and the map asks where.

**What each does** is the book’s own.

- Ball Bearings “spread to cover a level, 10-foot-square area within 10 feet of yourself. A creature that enters this
  area for the first time on a turn must succeed on a DC 10 Dexterity saving throw or have the Prone condition.”
- Caltrops cover “a 5-foot-square area within 5 feet of yourself”, and whoever fails takes “1 Piercing damage and have
  its Speed reduced to 0 until the start of its next turn.”
- A Hunting Trap asks for a DC 13 Dexterity saving throw, deals 1d4 Piercing damage and stops them, and “Thereafter,
  until the creature breaks free of the trap, its movement is limited by the length of the chain (typically 3 feet).”
  Less than a square is none on the map, so they stay where they are (pick 1524), and nothing pushes or draws them off
  that square. Getting out is a button, *Break free of the hunting trap*, or *Free Sarah of the hunting trap* for a
  friend: “A creature can use its action to make a DC 13 Strength (Athletics) check, freeing itself or another creature
  within its reach on a success. Each failed check deals 1 Piercing damage to the trapped creature.” It snaps shut once.

**They are an area that stays,** as a spell’s is (R132), with one difference: the saving throw is for coming onto it. Who
stands there when it is laid, or stays there, makes none (pick 1525). Whoever is pushed onto it makes one, and so does
whoever comes down on it out of the air; whoever flies over does not. The damage is nobody’s blow and no spell’s (pick
1526), so Magic Resistance does nothing for it, and nothing that answers a blow does either.

- **The whole of it lies within its feet**, where a spell’s area only begins there. Ball Bearings want level ground: no
  boulder or table in the middle of it. A trap wants a free square (pick 1527).
- Nobody says where, as when it is told in words: it goes as near to the nearest enemy as it reaches (pick 1528).
- Enemies the app plays see it lying there and go round it where there is a way round (pick 1529).
- Whoever laid it may go down or leave, and it lies there still, until the fight ends.
- It is the Utilize action. A Thief’s Fast Hands makes it a Bonus Action, and the Healer’s Kit with it: “Take the
  Utilize action” is one of the things that feature lets them do.

**Packs open.** A class’s gear gives a *Dungeoneer’s Pack* as one thing. What is in it counts as carried now, and the
first thing used out of it opens the pack: it is gone from the list, and the rest of what was in it is there by itself
(pick 1530). What is loose is used before a pack is opened. The flasks of Oil in a pack can be thrown for it too.

**After the fight** what was laid is picked up again with the button that gathers arrows (R81). “It takes 10 minutes to
recover the Caltrops”, and as long for the Ball Bearings; for the trap the book names no time (pick 1531).

Not done: nothing is laid outside a fight or in one with no map; the narrator says where it goes. Friends and enemies who
act by themselves lay none. Rope, a Chain and Manacles are R270, and Oil poured on the ground and lit is R271. A
step through another plane takes somebody out of a trap’s square and not out of the trap, as with a Net.

Code: `src/shared/rulebook-spills.ts` (the three), `src/shared/rulebook-packs.ts`, `src/server/rulebook/spills.ts`,
`spillArea`, `spillWhy` and `bestSpill` in `src/shared/rulebook-zone.ts`, `comes` in `src/shared/rulebook-leaves.ts`,
`src/server/rulebook/area.ts`, `src/shared/rulebook-breakfree.ts`, `chained` in `src/server/rulebook/dice.ts`, and the
`lay` move in `src/web/rulebook/FightScreen.tsx`. Tests: `tests/unit/rulebook-spills.test.ts` and
`tests/e2e/13-rulebook-spills.spec.ts`. With the stand-in only: no real AI has told a fight with one.

## R239. What a monster’s Traits do by themselves: staying up, wounds that close, lightning drunk in, and a last burst

Most of what stands under *Traits* in a stat block did nothing in a fight. The app played Magic Resistance, Evasion, Pack
Tactics, Flyby and a few more, and a Zombie fell like anybody else. These are the first of the rest, and nobody presses
anything for them.

**Undead Fortitude** (Zombie, Ogre Zombie): “If damage reduces the zombie to 0 Hit Points, it makes a Constitution saving
throw (DC 5 plus the damage taken) unless the damage is Radiant or from a Critical Hit. On a successful save, the zombie
drops to 1 Hit Point instead.” The throw is in the line of the blow. Where only part of a blow is Radiant there is no
throw either (pick 1532).

**Regeneration**, a line of its own as their turn begins.

- Troll and Troll Limb: “If the troll takes Acid or Fire damage, this trait doesn’t function on the troll’s next turn. The
  troll dies only if it starts its turn with 0 Hit Points and doesn’t regenerate.” So a Troll that is cut down is not
  beaten. Its card says *Unconscious, and not dead*, the fight goes on, and no blow does it more harm there. As its turn
  comes it gets up with 15 Hit Points, or dies if acid or fire got at it since its last one. The line that fells it says
  so, for the player and the narrator alike (pick 1533).
- Something that keeps anybody from being healed (Chill Touch) keeps its wounds open too, and it dies of them the same way.
  What kills with no damage at all, as Power Word Kill does, kills it at once (pick 1534).
- Oni and Shield Guardian: only “if it has at least 1 Hit Point”. Knocked out, they come round by it.

**Absorption** (Clay Golem Acid, Flesh Golem and Shambling Mound Lightning, Iron Golem Fire): “Whenever the golem is
subjected to Lightning damage, it regains a number of Hit Points equal to the Lightning damage dealt.” A saving throw that
halves the damage halves that. The rest of the same blow comes first: if that kills it, it drinks in nothing (pick 1535).

**Death Burst** (Magmin, the Dust, Ice, Magma and Steam Mephits) and a Balor’s **Death Throes**: “The mephit explodes when
it dies.” It is a line of its own after the one that killed it, with a saving throw for everybody within its feet, friend
or foe; one burst can set off the next. In a fight with no map it catches whoever is hand to hand with it (pick 1536).
Where the roll that killed it could still be mended it waits for that, and comes at the latest before anybody walks away
(pick 1537). *Take it back* goes past it to the blow.

They are on the sheet beside its actions, by the book’s words (`trait` in `ActWords`), so a sheet filled from a stat
block before this has none: fill it again. A sheet keeps twelve of these in place of eight.

Not done: friends and enemies who act by themselves do not go for a Troll that lies there
with the fire it would take; and outside a fight there are no turns for wounds to close in.

Code: `src/shared/rulebook-traits.ts` (what is read), `src/server/rulebook/traits.ts` (`bodily`, `regrows`, `wakes`,
`settleBursts`), and `harmed` in `src/shared/rulebook-full.ts`. Tests: `tests/unit/rulebook-traits.test.ts` and
`tests/e2e/13-rulebook-traits.spec.ts`. With the stand-in only: no real AI has told a fight with one.

## R240. What a monster’s Traits do to a roll: hurt and angrier, led by a Captain, hard to make out

Six more that did nothing. Each gives Advantage or Disadvantage, and the roll says why, like any other reason.

- **Bloodied Fury** and **Bloodied Frenzy** (Boar, Giant Boar, Berserker): “While Bloodied, the boar has Advantage on
  attack rolls.” A Giant Boar’s is for “melee attack rolls” only, a Berserker’s for saving throws besides.
- **Blood Frenzy** (Sahuagin Warrior): “The sahuagin has Advantage on attack rolls against any creature that doesn’t have
  all its Hit Points.” One point lost is enough.
- **Aura of Authority** (Hobgoblin Captain): “While in a 10-foot Emanation originating from the hobgoblin, the hobgoblin
  and its allies have Advantage on attack rolls and saving throws, provided the hobgoblin doesn’t have the Incapacitated
  condition.” Who is near enough is read off the map at every roll, so beating the Captain first, or drawing the others
  away from it, pays. In a fight with no map it has this for itself alone, since nobody can say who stands within its feet
  (pick 1538).
- **Blurred Form** (Steam Mephit): “Attack rolls against the mephit are made with Disadvantage unless the mephit has the
  Incapacitated condition.” A spell’s attack roll is one.
- **Aversion to Fire** (Flesh Golem): “If the golem takes Fire damage, it has Disadvantage on attack rolls and ability
  checks until the end of its next turn.” Fire on its own turn lasts to the end of the turn after that one (pick 1539).

Enemies and friends who act by themselves weigh these with everything else when they pick whom to strike.

Not done: *Sunlight Sensitivity* and *Light Sensitivity* (Kobold Warrior, Specter, Wight, Wraith, Drider, Cloaker). The
app does not know how bright it is where a fight is, so the player sets Disadvantage on such a roll themselves.

Code: `src/server/rulebook/tilts.ts`, asked by `leanNow` (attack rolls) and `rollLean` (saving throws and checks); the
words are read in `src/shared/rulebook-traits.ts`. Tests: `tests/unit/rulebook-traits.test.ts`.

## R241. What a monster’s Traits do to whoever is near: stench, heat, a face, and a babble

Standing beside some creatures is dangerous by itself, and until now it cost nothing. Each of these comes by itself, in a
line of its own, and *Take it back* passes over it.

**As somebody’s turn begins near one.** They make the saving throw at once.

- **Stench** (Ghast 5 feet, Hezrou 10): “The target has the Poisoned condition until the start of its next turn.” Whoever
  withstands a Ghast’s is “immune to this ghast’s Stench for 24 hours”, and another Ghast’s is another matter.
- **Vile Appearance** (Sea Hag): “any Beast or Humanoid that starts its turn within 30 feet of the hag and can see the hag’s
  true form” is Frightened. Blinded, or in fog, they see nothing to be frightened of.
- **Fear Aura** (Pit Fiend, 20 feet): enemies only, and not while the fiend is Incapacitated.
- **Gibbering** (Gibbering Mouther, 20 feet): whoever fails throws a d8. “The target does nothing.” on 1 to 4; on 5 and 6
  they wander off in a random direction; on 7 and 8 they strike at somebody within their reach, whoever it is. The turn is
  held to it as a Confusion holds one.

**As its own turn ends.** **Fire Aura** (Azer Sentinel, Salamander, Fire Elemental, Balor) and **Heat Aura** (Remorhaz):
one roll of damage for everybody within its feet. An Azer and a Salamander choose whom, so their friends are spared. The
others do not choose, and it gets to their friends as well. Near a Fire Elemental “Creatures and flammable objects in the
Emanation start burning.”

**As its own turn begins.** **Barbed Hide** (Barbed Devil): “the devil deals 5 (1d10) Piercing damage to any creature it is
grappling or any creature grappling it.” So wrestling it down has a price.

**All the time.** **Aberrant Ground** (Gibbering Mouther): “The ground in a 10-foot Emanation originating from the mouther
is Difficult Terrain.” It is on the map, goes where the Mouther goes, and every walk counts it. **Freeze** (Water
Elemental): “If the elemental takes Cold damage, its Speed decreases by 20 feet until the end of its next turn.”

Where the book leaves it open:

- On no map, what reaches 10 feet or fewer is for whoever is hand to hand with it, and what reaches farther is for everybody
  in the fight (pick 1540).
- Nobody rolls for what could do nothing to them, as a Ghoul, which cannot be Poisoned, beside a Ghast (pick 1541).
- A random direction is one of four, thrown on a d4 as for Confusion. Whoever follows a Command that turn has their word
  already, and the babble asks nothing more of them (pick 1542).
- A Mouther crosses its own ground freely. Otherwise it would never go farther than half the Speed it is printed with
  (pick 1543).

Not done: friends and enemies who act by themselves do not step out of a stench or a heat on purpose, and flammable things
that nobody carries do not catch fire.

Code: `src/server/rulebook/nearby.ts`, with the words read in `src/shared/rulebook-traits.ts`. Tests:
`tests/unit/rulebook-traits.test.ts` and `tests/e2e/13-rulebook-traits.spec.ts`. With the stand-in only.

## R242. A charge over people, a leap onto them, and a Harpy’s song

Three actions of monsters a party meets early, which until now were words on the sheet and no more.

**Trampling Charge** (Centaur Trooper, a Bonus Action): it “moves up to its Speed without provoking Opportunity Attacks
and can move through the spaces of Medium or smaller creatures”. Whoever it goes over makes a Strength saving throw, and a
failure is damage and lying on the ground.

**Deadly Leap** (Bulette): it “spends 5 feet of movement to jump to a space within 15 feet that contains one or more Large
or smaller creatures.” Whoever is quick enough takes half the damage and is thrown clear.

**Luring Song** (Harpy): she “sings a magical melody, which lasts until the harpy’s Concentration ends on it.” Every
Humanoid and Giant who hears it makes a Wisdom saving throw. Whoever gives in is hers: they can do nothing of their own, and
their whole turn is the way to her, past anybody who strikes at them as they go. At the end of each of their turns they try
to shake it off. What ends it for everybody is a blow that breaks her Concentration, or anything that leaves her unable to
act.

- The app’s own centaur and bulette do it by themselves, and choose the way that gets the most people. The app’s own harpy
  weighs the song against her claws: she sings to whoever she would rather not have swinging at her, and fights on with the
  claws while anybody is under it.
- The player’s side has the same three for a creature of theirs, among what its turn can do.
- “before moving into damaging terrain (such as lava or a pit) and whenever it takes damage from a source other than the
  harpy, the target repeats the save.” So a friend who strikes somebody under the song may wake them, and she may not.

Found on the way, and mended for every spell:

- **“Your Concentration ends if you have the Incapacitated condition or you die.”** The app asked for a saving throw after
  damage, and ended nothing when somebody was paralyzed, stunned or put to sleep with no damage at all. Now whatever they
  held ends, in a line of its own that says so, and *Take it back* brings it back with what caused it.
- **A way somebody is made to walk** (Command, Compulsion, a Suggestion, this song) went through spikes on the map for
  nothing. Now each step asks and deals what it does on a walk of their own (R136).

Where the book leaves it open:

- The app’s centaur would rather not run its own friends down, but “Each creature whose space the centaur enters” is its
  friends too, and one in the way is caught (pick 1544).
- A charge ends at the first free place past whoever it ran over, and they lie where they stood. It goes straight where it
  can, and round a corner only when somebody is named whom no straight line reaches (pick 1545).
- Whoever a leap comes down on lies beside the bulette, and not under it. Thrown clear, they are 5 feet farther off
  (pick 1546).
- A success at the end of a turn keeps them from her song for the day as one at the start does (pick 1547).
- On no map everybody in the fight hears it (pick 1548).
- The saving throw before damaging terrain is made once, as the turn begins, when the way to her goes through an area that
  deals damage. Where a way just as short goes round it, they take that one (pick 1549).
- She holds the song when nobody is under it any more, as a caster holds a spell, until she wants to hold something else or
  loses it. The app’s own harpy sings again only when nobody is under it (pick 1550).

Not done: a friend who acts by themselves does not think of striking the harpy first, or of waking somebody.

Code: `src/shared/rulebook-trample.ts` and `src/shared/rulebook-song.ts` read the words; `src/server/rulebook/engulf.ts`
does the charge and the leap, `src/server/rulebook/mind.ts` the turns of whoever is under the song, and `settleHolds` in
`src/server/rulebook/hold.ts` ends what nobody can hold any more. Tests: `tests/unit/rulebook-trample.test.ts`,
`tests/unit/rulebook-song.test.ts` and `tests/e2e/13-rulebook-song.spec.ts`. With the stand-in only.

## R243. How monsters move: through walls, over webs, and a swarm on top of you

Five Traits that say how something gets about. Until now each was words on the sheet, and its monster walked like anybody
else.

**Agile** (Deer, Rat): “The deer doesn’t provoke an Opportunity Attack when it moves out of an enemy’s reach.” Nobody
strikes as it goes, on a map or without one.

**Incorporeal Movement** (Specter, Ghost, Wraith, Will-o’-Wisp, Avatar of Death): “The specter can move through other
creatures and objects as if they were Difficult Terrain. It takes 5 (1d10) Force damage if it ends its turn inside an
object.” A wall costs it double and does not stop it, so a closed door is no refuge.

**Web Walker** (the spiders, the Ettercap, the Drider): “The spider ignores movement restrictions caused by webs”. The spell
Web asks nothing of it and does not slow it, and another spider’s web does not hold it.

**Swarm** (seven swarms): “The swarm can occupy another creature’s space and vice versa”, and “The swarm can’t regain Hit
Points or gain Temporary Hit Points.” It stops on top of somebody, and somebody may walk in among it.

**Air Form, Water Form and Fire Form** (Air, Water and Fire Elemental, Invisible Stalker): they stop in a space too, the
Water Elemental and the stalker in an enemy’s alone. Of the Fire Elemental: “The first time it enters a creature’s space on
a turn, that creature takes 5 (1d10) Fire damage.”

Whoever shares a space with somebody is also in what goes out around that one: “An Emanation’s origin (creature or object)
isn’t included in the area of effect unless its creator decides otherwise”, and the origin is the creature, not the ground
under it. So a Fire Elemental’s heat burns whoever it stands over as its turn ends, and a Spirit Guardians gets to a swarm on
top of its caster.

With that, three actions are for exactly whom the book says. An Air Elemental’s Whirlwind, an Invisible Stalker’s Vortex and
a Swarm of Ravens’ Cacophony are for one creature in its own space, and were for whoever stood within 5 feet. Now it comes
over them first.

**Abduct** (the two Bugbears): “The bugbear needn’t spend extra movement to move a creature it is grappling.”

On the map two in one space are both drawn, smaller, and each can be pressed. A press on a swarm offers *Into their space*
beside the attack.

Where the book leaves it open:

- Somebody on the player’s side who goes through walls may stop in one, and is told first what it costs. The app’s own never
  stop there, and nobody goes off the ground that is drawn (pick 1551).
- The app’s own Fire Elemental goes over people with what is left of its feet once its blows are struck, where nobody gets
  an opening from it, and keeps out of its own side’s spaces. One on the player’s side burns friends it is walked over (pick
  1552).
- Healing that somebody casts at a swarm is spent, and its line says that it did nothing. Temporary Hit Points by hand are
  refused (pick 1553).
- Without a map there is no telling who shares a space. What is for somebody in it is for whoever is hand to hand with it
  (pick 1554).
- Whoever is pushed straight away from somebody on the very same square goes the way that has the most room (pick 1555).

Not done: a spider “knows the location of any other creature in contact with the same web” is not told to anybody, and the
app’s own ghosts do not hide in walls between two blows.

Code: `src/shared/rulebook-traits.ts` reads the words, `src/shared/rulebook-map.ts` has what they do to a way (`through`,
`shares`), `src/server/rulebook/board.ts` who walks so, and `src/server/rulebook/nearby.ts` the two kinds of damage. Tests:
`tests/unit/rulebook-ways.test.ts` and `tests/e2e/13-rulebook-ways.spec.ts`. With the stand-in only.

## R244. Light and darkness: who sees whom in a fight

“The presence or absence of light determines the category of illumination in an area, as defined below.” There are three, and
until now the app knew none of them: a fight at midnight was fought as if at noon.

**Darkness.** “An area of Darkness is Heavily Obscured.” Nobody sees whoever stands in it, so a blow at them has
Disadvantage, theirs at somebody who cannot see them has Advantage, a spell for somebody its caster can see finds nobody, and
no Opportunity Attack is made at whoever walks away. Two who see nothing of each other strike as they always do. Unlike fog,
it hides nobody who stands in the light: whoever carries a torch is seen by all.

**Darkvision**: “you can see in Dim Light within a specified range as if it were Bright Light and in Darkness within that
range as if it were Dim Light.” Blindsight and Truesight see there too. It is read off a stat block’s Senses line and off
somebody’s species, and can be written on a sheet.

**Hiding.** Somebody can hide where it is dark around them for everyone against them. A Shadow hides in Dim Light as well,
for a Bonus Action. To find somebody by sight in Dim Light is a check with Disadvantage.

**Who cannot bear it.** “While in sunlight, the kobold has Disadvantage on ability checks and attack rolls.” So for every
stat block that says so, and for the ones that say it of Bright Light. A Vampire Spawn also burns as its turn begins in the
sun. And some give light: a Fire Elemental, a Magmin, a Will-o’-Wisp.

The fight begins as light as the story says it is there: by the words of the place, then by the kind of place and the hour.
The map has lines over what is dim and closer ones over what is dark, and a word in its corner that says whether the one
whose turn it is sees in it. *Change the light* sets it to sunlight, bright light, dim light or darkness, and so does a line
of the form that begins a fight.

Where the book leaves it open:

- It is dim from six to seven in the morning and from seven to nine in the evening, and dark from nine until six, which are
  the hours the app gives a story that begins at dawn, at dusk or at night (pick 1556).
- A room has its lamps lit unless the story says it is dark. A cave is dark. Lanterns in a street at night make it dim
  (pick 1557).
- A campfire lights as far as a torch does, and so does each torch on the wall of a dungeon, which is dark but for those
  (pick 1558).
- A fight on no map keeps no light, and neither does one that began before this: everybody sees there (pick 1559).
- Whoever takes up more than one square stands in the best lit of them (pick 1560).

Code: `src/shared/rulebook-lit.ts` and `src/server/rulebook/lit.ts`. Tests: `tests/unit/rulebook-lit.test.ts` and
`tests/e2e/13-rulebook-lit.spec.ts`. With the stand-in only.

## R245. Torches, lanterns and the spells that give light

“A Torch burns for 1 hour, casting Bright Light in a 20-foot radius and Dim Light for an additional 20 feet.” A Candle, a
Lamp, a Hooded Lantern and a Bullseye Lantern each shed what the book says, and a lantern burns a flask of Oil for six hours.

Lighting one with a Tinderbox “takes a Bonus Action”, and it can be lit from a torch or a fire beside them too, though not
from Produce Flame, which “emits no heat and ignites nothing”. It is under *Items*, and while the player stands in a dark they
cannot see in, a button *Light a Torch* is right there in the fight.

A light takes a hand. Somebody who holds one swings nothing that needs both, and with a Shield on the other arm swings nothing
at all. So it can be set down, for nothing, and burns on where they stood: a small flame on the map. It can be taken up again
from within reach. A Hooded Lantern’s hood goes down and up for a Bonus Action.

**Spells.** Light, Continual Flame, Dancing Lights, Daylight, Produce Flame, Flame Blade, Fire Shield, Sunbeam, Moonbeam,
Starry Wisp, Faerie Fire, Shining Smite and a Paladin’s Sacred Weapon all shed what their words say, as far as they say.
Whoever Faerie Fire, Starry Wisp or Shining Smite clings to is seen whatever hides them. The spell Darkvision gives somebody
150 feet of it.

Darkness and light put each other out: “If any of this spell’s area overlaps with an area of Bright Light or Dim Light
created by a spell of level 2 or lower, that other spell is dispelled.” Daylight does it to a Darkness of level 3 or lower.
No torch lights a magical Darkness. A Sleet Storm and a Gust of Wind put out torches and candles, and leave a lantern burning.

**Friends.** When somebody against them sees them and they do not see back, whoever the app plays lights what they carry
before they strike, and sets it down at once where they need the hand. One with the spell Light and nothing to burn casts
that. Nobody lights one while a friend is hiding.

Where the book leaves it open:

- Putting out any light in hand is the Utilize action, as the book has it for burning Oil (pick 1561).
- A flask of Oil is used up as the lantern is lit (pick 1562).
- Only whoever set a light down takes it up again. After the fight it is in their hand once more (pick 1563).
- A Bullseye Lantern points at the nearest enemy who is not hidden (pick 1564).
- Light and Continual Flame go along with their caster, as if on something they wear (pick 1565).
- Dancing Lights is a 20-foot square with Dim Light for 10 feet about it, and not four lights apart (pick 1566).
- Prestidigitation and Druidcraft light no torch here: the story can have them do it out of a fight (pick 1567).

Code: `src/shared/rulebook-lamps.ts`, `src/server/rulebook/lamps.ts` and the list of things carried
(`src/shared/rulebook-carried.ts`). Tests: `tests/unit/rulebook-lamps.test.ts` and `tests/e2e/13-rulebook-lamps.spec.ts`. With
the stand-in only.

## R246. Spells that go on, and ending one early

Some spells are cast once and strike for as long as they last. The app cast them anew each time, or not at all.

- **Produce Flame**: “Until the spell ends, you can take a Magic action to hurl fire at a creature or an object within 60 feet
  of you.” Casting it is a Bonus Action and strikes nobody: the flame is in a hand and gives light. Hurling it is an action.
- **Flame Blade**: “As a Magic action, you can make a melee spell attack with the fiery blade.” The same, with a blade.
- **Vampiric Touch** strikes “again on each of your turns as a Magic action”, and now it heals: “you regain Hit Points equal to
  half the amount of Necrotic damage dealt.”
- **Spiritual Weapon**, **Arcane Sword**, **Arcane Hand** and **Conjure Fey** strike again for a Bonus Action “on your later
  turns”, so not in the turn they were cast in.
- **Call Lightning** and **Sunbeam** come down again for a Magic action, at the same place or another, and on the map are
  pointed there.

None of them takes a new slot for it. The list of spells says so under each one that is going, and the button says *Hurl*,
*Strike again with*, *Call down*. Once it is over, or the flame is gone, striking with it is refused.

**Ending a spell.** “While a time-span spell that you cast is ongoing, you can dismiss it (no action required) if you don’t
have the Incapacitated condition.” Under *Cast* there is a button for each that can be ended, and for the one that is
concentrated on. It costs nothing of the turn.

Where the book leaves it open:

- A flame and a blade each take a hand, which can hold nothing else meanwhile (pick 1568).
- Told in words, such a spell is cast and struck with in one go where the turn allows both. Told again while it is going, it
  strikes again and takes no slot (pick 1569).
- The app does not keep where a Spiritual Weapon, a sword or a hand floats. It strikes at anybody within the spell’s range
  (pick 1570).
- A spell that lasts until it is dispelled is not one that can be dismissed (pick 1571).

Not done: letting go of a Flame Blade and evoking it again, the other things an Arcane Hand does, and the 1d10 more of a Call
Lightning that is cast outdoors in a storm.

Code: `src/shared/rulebook-goes-on.ts` has the list, and `castAndStrike` in `src/server/rulebook/cast.ts` does both in one.
Tests: `tests/unit/rulebook-goes-on.test.ts` and `tests/e2e/13-rulebook-lamps.spec.ts`. With the stand-in only.

## R247. A Flaming Sphere that rolls

The app cast a Flaming Sphere at one creature, once, and that was all of it. Now it is a thing on the map.

- **Made beside somebody.** “You create a 5-foot-diameter sphere of fire in an unoccupied space on the ground within range.”
  Pressed on somebody’s square, it is refused with the reason. Nobody makes a saving throw as it is made.
- **It burns whoever stays near.** “Any creature that ends its turn within 5 feet of the sphere makes a Dexterity saving throw,
  taking 2d6 Fire damage on a failed save or half as much damage on a successful one.” Any creature: the caster and their
  friends as well.
- **It rolls.** “As a Bonus Action, you can move the sphere up to 30 feet, rolling it along the ground. If you move the sphere
  into a creature’s space, that creature makes the save against the sphere, and the sphere stops moving for the turn.” It
  rolls around walls, and around everybody it is not meant for.
- **It gives light**, “Bright Light in a 20-foot radius and Dim Light for an additional 20 feet”, from the square it is in.
- A higher spell slot adds 1d6 for each level above 2, every time it burns.

The map shows a flame in its square and the squares it burns around it. Party members roll it at an enemy for their Bonus
Action and have their action left. They do not when somebody of theirs would stand in it.

Where the book leaves it open:

- Whoever it rolled into saves at once, and again when their own turn ends beside it. The book asks for both, and has no
  limit of once a turn here, as it has for a Moonbeam (pick 1572).
- Rolled out of somebody’s space and back into it in one go, it burns them again (pick 1573).
- Rubble, and a table or a boulder, are no hindrance: “you can direct it over barriers up to 5 feet tall and jump it across pits
  up to 10 feet wide”. A wall and a large tree are (pick 1574).
- It is 5 feet high, so whoever flies 10 feet or more above the ground is out of its heat (pick 1575).
- With no map, the first one named is the one it rolls into, and the others named are beside it (pick 1576).

Not done: “Flammable objects that aren’t being worn or carried start burning if touched by the sphere”. The map keeps no such
objects.

Code: `src/shared/rulebook-zone.ts` (`laidWhy`, `coreOf`), `src/shared/rulebook-area.ts` and `src/server/rulebook/cast.ts`.
Tests: `tests/unit/rulebook-rolling.test.ts` and `tests/e2e/13-rulebook-rolling.spec.ts`. With the stand-in only.

## R248. Spells a stat block casts as an action of its own

Ten stat blocks cast a spell as an action that stands apart from Spellcasting, and the app read none of them: “The imp casts
*Invisibility* on itself, requiring no spell components and using Charisma as the spellcasting ability.” They are read the way
the Bonus Actions of R228 are.

- An Imp, a Quasit and a Sprite turn invisible, themselves and nobody else, as often as they like.
- A Dust Mephit casts Sleep and an Ice Mephit Fog Cloud, each once a day.
- A Succubus casts Dominate Person as a level 8 spell, an Ice Devil Wall of Ice as a level 8 spell, and a Doppelganger reads
  thoughts. A Ghost has its Etherealness and a Sea Hag her Disguise Self.
- It takes the action and no spell slot, and the line of the casting says what it was cast by.

**Invisible in a fight.** An enemy that thinks (R210) now weighs turning invisible: a round of blows at it with Disadvantage and
its own next blow with Advantage, since the spell ends as it strikes. An Oni, whose Invisibility is a Bonus Action, strikes
first and is gone after it, every turn. One that gives its action for it does so only where that is worth more than a blow
(pick 1577). Party members go by the same.

Left alone: a Pit Fiend’s Hellfire Spellcasting, which casts two spells at once, and a Night Hag’s Nightmare Haunting, which she
does from the Ethereal Plane, are for the story (pick 1578). No enemy casts Fog Cloud by itself.

Code: `quickFromStatBlock` and `quickTakes` in `src/shared/rulebook-spells.ts`, `src/server/rulebook/quickcast.ts` and
`src/server/rulebook/think.ts`. Tests: `tests/unit/rulebook-quickcast.test.ts`. With the stand-in only.

## R249. Darkness that goes along, and a wisp that vanishes

**Darkness on a thing.** The spell has a second way to be cast, and the app had only the first: “Alternatively, you cast the
spell on an object that isn’t being worn or carried, causing the Darkness to fill a 15-foot Emanation originating from that
object.” A list beside the spell slot asks which it is, *In one place* or *On something they pick up*.

- Picked up, it is around its caster from then on. They walk, are pushed or are carried off, and the Darkness goes with them,
  over everybody they come near: friends, enemies and themselves. Whoever they leave behind is out of it.
- It is a 15-foot Emanation, so it reaches 15 feet from the edges of their own space, and they stand in it.
- Who sees whom in it goes by R116 and R244, as for a Darkness that lies still. It ends with their Concentration.

**A Darkmantle’s Darkness Aura**, once a day: “Magical Darkness fills a 15-foot Emanation originating from the darkmantle. This
effect lasts while the darkmantle maintains Concentration on it, up to 10 minutes.” It sees in there with its Blindsight, and
nobody else does.

**A Will-o’-Wisp’s Vanish**: “The wisp and its light have the Invisible condition until the wisp’s Concentration ends on this
effect, which ends early immediately after the wisp makes an attack roll or uses Consume Life.” Its light goes out on the map
with it and comes back with it.

Both are kept up with Concentration though neither is a spell, as a Harpy’s song is (R242): a blow that hurts them asks for the
saving throw. An enemy that thinks (R210) uses them by itself. A Darkmantle opens with its Darkness, unless one of its own side
would be blinded in there; a wisp strikes first and is gone after it.

Where the book leaves it open:

- Picking the thing up takes the one free thing of a turn, and the app does not count that (pick 1579).
- The thing lies in the caster’s own space as they cast, and they are the one who picks it up (pick 1580).
- The aura puts out no light made by a spell, and Daylight does not end it: that is a sentence of the spell, and the aura is none.
  While it lasts “no light can illuminate it” (pick 1581).
- Consume Life ends Vanish whether its saving throw is made or missed: using it is what the book asks for (pick 1582).

Not done: “Covering that object with something opaque, such as a bowl or helm, blocks the Darkness”; handing the thing to
somebody else, or throwing it; and a Darkness cast this way through another’s eyes with Gaze of Two Minds, which is refused
with the reason.

Code: `src/shared/rulebook-veils.ts`, `src/server/rulebook/veils.ts`, `areaCast` and `laidSquares` in
`src/shared/rulebook-zone.ts`, and `carrier` in `src/shared/rulebook-lasting.ts`. Tests: `tests/unit/rulebook-veils.test.ts` and
`tests/e2e/13-rulebook-veils.spec.ts`. With the stand-in only.

## R250. A Troll’s severed limbs, and a golem gone berserk

**Loathsome Limbs**, four times a day: “If the troll ends any turn Bloodied and took 15+ Slashing damage during that turn, one
of the troll’s limbs is severed, falls into the troll’s space, and becomes a **Troll Limb**. The limb acts immediately after
the troll’s turn.” Any turn, so it is looked for each time one passes, whoever had it.

- What counts is what got through: the Slashing part of every blow, spell and area of that turn together, after any Resistance.
- The limb has the book’s own stat block: a card, a token and a turn of its own, straight after the Troll’s. It is kept off the
  People list as any opponent is, and comes down in the Troll’s space on the square nearest whoever cut it off.
- “The troll has 1 Exhaustion level for each missing limb, and it grows replacement limbs the next time it regains Hit Points.”
  Each level takes 2 off its d20s and 5 feet off its Speed. Most often that is over as its next turn begins, with its
  Regeneration; fire or acid keeps both from it.

**Berserk**, a Clay Golem’s and a Flesh Golem’s: “Whenever the golem starts its turn Bloodied, roll 1d6. On a 6, the golem goes
berserk. On each of its turns while berserk, the golem attacks the nearest creature it can see.” Whichever side that one is on.
The app rolls the d6 and plays the golem so. One that is played by hand is refused anybody farther off, with the name of the
nearest. It is over as soon as the golem has more than half its Hit Points again.

Both happen in a world where enemies fight plainly (R210) as well: neither is anybody’s choice.

Where the book leaves it open:

- A Troll that lies at 0 Hit Points and is not dead is Bloodied, so it loses a limb there too. A dead one loses none (pick 1583).
- One turn takes one limb, however much was cut (pick 1584).
- A limb is worth no experience of its own: it is part of the Troll (pick 1585).
- With 24 in the fight no limb comes off (pick 1586).
- The nearest creature is the nearest one still up. Whoever lies at 0 Hit Points is passed over, as in every turn the app plays
  (pick 1587). Of two that are as near, either will do for a golem played by hand.
- “If no creature is near enough to move to and attack, the golem attacks an object.” The line says so, its action is gone on
  it, and its feet bring it nearer to whoever is nearest (pick 1588).

*Take it back* after such a turn gives the turn back with the limb lying there, and it does not fall twice. Taken back as far
as the blow, the limb is gone as well, and the next time the same one is used again.

Not done: a Flesh Golem’s creator calming it with a DC 15 Charisma (Persuasion) check, since the app keeps nothing of who made
it; and a limb that turns into a Troll within 24 hours, which is for the story.

Code: `sheds` and `raves` in `src/shared/rulebook-traits.ts`, `src/server/rulebook/limbs.ts` and
`src/server/rulebook/raves.ts`. Tests: `tests/unit/rulebook-limbs.test.ts` and `tests/e2e/13-rulebook-limbs.spec.ts`. With the
stand-in only.

## R251. Legendary Resistance

“If the dragon fails a saving throw, it can choose to succeed instead.” Thirty-two stat blocks have it, three or four times a
day. The line says both, the throw as it came up and that it was turned: *Legendary Resistance: Adult Red Dragon fails the
Wisdom saving throw, and succeeds instead.*

- An enemy uses it by itself, where it is worth one: against whatever leaves a condition on it or does something else that
  lasts, and against damage once what a success would spare it is a quarter of the Hit Points it has left (pick 1589).
  Nothing is spent on being knocked down, or on keeping Concentration (pick 1590).
- It spends none on a throw it lets somebody make against it, and none on a throw that failed by its own choice.
- In a world where enemies fight plainly (R210) it lets every throw stand (pick 1591).
- One that fights on your side, or that you play, is asked: the throw that failed has a button, *Legendary Resistance: succeed
  instead*, beside whatever else could mend it.
- A day’s uses come back with a Long Rest, as every use a day of a stat block does.

**In its lair** it has one more: “3/Day, or 4/Day in Lair”. A fight is in the lair where the form that starts it is ticked so,
*It is fought in the lair of …*, which is there only when somebody in it has more to do in one. A fight the narrator calls is
in the lair when its reason says lair, den or hoard (pick 1592).

Code: `defies` in `src/shared/rulebook-traits.ts`, `src/server/rulebook/legends.ts`, `checkFor` in
`src/server/rulebook/throw.ts` and `defiance` in `src/server/rulebook/menders.ts`. Tests: `tests/unit/rulebook-legends.test.ts`
and `tests/e2e/13-rulebook-legends.spec.ts`. With the stand-in only.

## R252. Legendary Actions

“Immediately after another creature’s turn, the dragon can expend a use to take one of the following actions. The dragon
regains all expended uses at the start of each of its turns.” Thirty stat blocks have them: three uses, and for most of them
four in their lair. “Only one of these actions can be taken at a time and only after another creature’s turn ends. The monster
can’t take a Legendary Action if it has the Incapacitated condition or is otherwise unable to take actions.”

So a red dragon now pounces right after your turn, and again after your friend’s. The line says so first, *Legendary Action.
Adult Red Dragon uses Pounce.*, and what it does stands under it like anything else it does. Nothing else of a turn is in it:
no action, no Bonus Action, and only the movement its words give. What lasts until the end of somebody’s turn does not end
with it, and a Reaction that is spent stays spent.

What the app plays of them is all that the thirty stat blocks have, but for one:

- **A blow**, with half its Speed before it, and without an Opportunity Attack where the words say so (a Unicorn’s Charging
  Horn), or from somewhere it teleports to (a Sphinx’s Arcane Prowl).
- **A spell**, at the level the words give it. A spell it has for this alone, such as a Lich’s Frightening Gaze or a Vampire’s
  Beguile, can be cast then and at no other time.
- **One of its own actions**, as a Kraken’s Storm Bolt and an Aboleth’s Psychic Drain, which gives it Hit Points back and can
  only be used while it holds or charms somebody.
- **A saving throw**, and what comes of it. New among what one can leave: Disadvantage on keeping Concentration, 1d6 off
  ability checks and attack rolls, 2 off Armor Class, being gone until the dragon’s next turn, and a level of Exhaustion, which
  adds up and goes as any does, one level to a Long Rest.
- **Being somewhere else at once**: a Lich that hurts whoever stood near the space it left, and a Solar that hurts whoever
  stands near where it lands.
- **A Tarrasque’s World-Shaking Movement**, which knocks people down and breaks their Concentration, and **a Unicorn’s
  Shimmering Shield**, for itself or for somebody on its side.

A Kraken’s Toxic Ink, which works only “while it is underwater”, is R287.

What the book leaves open, and what was picked:

- It takes the one that is worth most at that moment, weighed as the moves of a turn are, and spends a use as soon as one is
  worth anything: “If the monster has Bonus Actions, Reactions, or Legendary Actions in its stat block, make sure it uses them
  as often as it can.” One that would come to nothing is kept (pick 1593).
- In a world where enemies fight plainly (R210) none are taken (pick 1594).
- With two such creatures in one fight each can take one after the same turn, in the order the fight has them (pick 1595).
- Somebody who is down and is passed over gives no opening for one: only a turn that was really somebody’s does (pick 1596).
- The movement comes before the blow, and what is left of it is lost. A Blue Dragon’s Cloaked Flight goes nearer to whoever it
  is after (pick 1597).
- None are taken by one that goes berserk or that somebody else commands, and none by one that is your own character, whom the
  app does not play (pick 1598).

*Take it back* takes back a Legendary Action together with the turn that it came after. The fight screen names it in the line
that says whose turn it is.

Code: `src/shared/rulebook-legends.ts` reads them, `legendFollows` in `src/server/rulebook/fight.ts` chooses,
`legendWays` in `src/server/rulebook/legends.ts` says what is left, and the turn of one is in `src/shared/rulebook-turn.ts`.
No new kind of event: the line keeps a `legend`. Tests: `tests/unit/rulebook-legendary-acts.test.ts` and
`tests/e2e/13-rulebook-legends.spec.ts`. With the stand-in only.

## R253. The last of the monsters’ Reactions

Five stat blocks had a Reaction that the app left as words, and a Marilith takes more of them than anybody else. Now each is
done as the book says it.

- **A Mummy Lord’s Whirlwind of Sand.** “The mummy adds 2 to its AC against the attack, possibly causing the attack to miss,
  and the mummy teleports up to 60 feet to an unoccupied space it can see.” The 2 count against a blow and against a spell’s
  attack roll. Then it is somewhere else, whether it was hit or not, and whoever it fights within 5 feet of that place is
  Blinded until its next turn is over. A grip on it is gone with it.
- **A Shield Guardian and its amulet.** “If the guardian is within 60 feet of the amulet’s wearer, half of any damage the
  wearer takes (round up) is transferred to the guardian.” The wearer’s line says so, and the guardian’s half is a line of its
  own. Its Protection gives whoever wears the amulet 5 more Armor Class from that blow on “until the start of the guardian’s
  next turn”, while they are within 5 feet of it. Where the guardian is on your side you are asked, as with any other Reaction.
- **A Chain Devil’s Unnerving Gaze.** “A creature the devil can see starts its turn within 30 feet of the devil and can see the
  devil.” Whoever fails the saving throw is Frightened for as long as that turn lasts, and whoever succeeds is left alone by it
  from then on.
- **A Nalfeshnee’s Pursuit.** “Another creature the nalfeshnee can see ends its move within 120 feet of the nalfeshnee.” It is
  beside them at once.
- **A Shrieker Fungus’s Shriek.** It shrieks when somebody it fights walks within 30 feet of it, once a fight, and the line
  says how far off it is heard. Who hears it is the story’s.
- **A Marilith’s Reactive.** “The marilith can take one Reaction on every turn of combat.” So it can Parry on your turn, and
  again on your friend’s.

What the book leaves open, and what was picked:

- The amulet is worn by whoever on the guardian’s side carries a thing with both “amulet” and “guardian” in its name. Where
  nobody does, it is the first on that side who casts spells (pick 1599).
- A guardian that the app plays steps in at the first hit on its wearer, whether the 5 turns that one aside or not (pick 1600).
- A Mummy Lord whirls away from every hit that it lives through, once a round, to where the sand blinds the most of those it
  fights, and to the nearest of such places. With no map it comes out beside whoever struck it (pick 1601).
- A Chain Devil stares at the first whose turn begins near enough, and does not save it for another (pick 1602).
- A Nalfeshnee goes after somebody only when nobody else it fights is within 10 feet of it, and only after a walk, not after
  a shove or a spell that moves them (pick 1603).
- In a world where enemies fight plainly (R210) enemies do none of these, but for the half of the damage a guardian takes and
  a Shrieker’s noise, which are no choice of theirs (pick 1604).

The Ink Cloud of an Octopus and a Giant Octopus is R287. The Protective Magic of a Lich, a Mage and an Archmage is still words
alone: it is Counterspell and Shield, and is done as those are.

*Take it back* takes each of them back with the blow, the walk or the turn it answered.

Code: `src/shared/rulebook-retorts.ts` reads them, `src/server/rulebook/guardian.ts` knows who wears an amulet,
`src/server/rulebook/vanish.ts` moves a Mummy Lord and a Nalfeshnee, `src/server/rulebook/nearby.ts` has the Chain Devil stare,
and `turnsLeft` in `src/shared/rulebook-turn.ts` gives a Marilith its Reaction again. No new kind of event. Tests:
`tests/unit/rulebook-big-reactions.test.ts`. With the stand-in only.

## R254. A Hydra’s heads

“The hydra has five heads. Whenever the hydra takes 25 damage or more on a single turn, one of its heads dies.” The app counts
what got through to it in a turn, whoever it came from, and the head is gone with the line that made it 25. “The hydra dies if
all its heads are dead.”

“At the end of each of its turns when it has at least one living head, the hydra grows two heads for each of its heads that died
since its last turn, unless it has taken Fire damage since its last turn. The hydra regains 20 Hit Points when it grows new
heads.” So a Hydra that lost two since then has two more than before, and one that was burnt, by however little, grows none for
them, then or later. A line says either.

- “The hydra makes as many Bite attacks as it has heads.” Seven heads are seven bites, and its card says how many there are
  once it is no longer five.
- “For each head the hydra has beyond one, it gets an extra Reaction that can be used only for Opportunity Attacks.” Those are
  used before its own Reaction, and come back with it as its turn begins.

What the book leaves open, and what was picked:

- One turn takes one head, however much more than 25 it was dealt (pick 1605).
- The 20 Hit Points come once for all the heads that grow at the end of one turn, not once for each (pick 1606).
- After the fight it has its five heads again (pick 1607).

None of it is anybody’s choice, so it is so where enemies fight plainly (R210) as well. *Take it back* gives a head back with
the blow that took it, and takes those that grew with the turn they grew in.

Code: `src/shared/rulebook-heads.ts`, and `settleHeads` and `growsHeads` in `src/server/rulebook/heads.ts`; `sheetIn` has its
Multiattack say how many. No new kind of event. Tests: `tests/unit/rulebook-heads.test.ts`. With the stand-in only.

## R255. Invocations that cast on yourself

Five Eldritch Invocations let a Warlock cast a spell with no spell slot, as often as they like, and only on themselves: “You can
cast *Mage Armor* on yourself without expending a spell slot.” Ascendant Step says it of *Levitate*, Fiendish Vigor of *False
Life* and Otherworldly Leap of *Jump*. The app used to let all of them go on anybody.

- Cast by the invocation, the spell goes on the Warlock with nobody named, and at anybody else it is refused, with the
  invocation’s name. Both casting screens say so before it is pressed.
- “While you’re in an area of Dim Light or Darkness, you can cast *Invisibility* on yourself without expending a spell slot.”
  In brighter light One with Shadows waits. That is asked where the Warlock stands, so a torch in a friend’s hand counts, and it
  is asked only as the spell is cast: walking into the light ends nothing.
- The same spell can be chosen as one of the Warlock’s own as well, or come from another class, and then it is cast on anybody
  with a spell slot and on themselves for nothing. On the fight’s screen the invocation’s name is a choice beside the spell slot,
  and it is not offered in bright light. Before, *Invisibility* could not be chosen by a Warlock who had One with Shadows.

A party member who would turn Invisible uses the invocation before a spell slot. A spell two classes give, once a day from one
and with a spell slot from the other, keeps both ways (R205).

What the book leaves open, and what was picked:

- Outside a fight the app keeps no light, so One with Shadows waits for nothing there, and how dark it is is the story’s to say
  (pick 1608).
- A spell that is the Warlock’s own as well, told in the story as cast on themselves, is the invocation’s and takes no spell slot
  (pick 1609).

Code: `selfCasting` in `src/shared/rulebook-picks.ts`, `selfGift` and `castSpell` in `src/server/rulebook/cast.ts`. No new kind of
event. Tests: `tests/unit/rulebook-selfcast.test.ts`, `tests/e2e/13-rulebook-selfcast.spec.ts`. With the stand-in only.

## R256. In and out of the Ethereal Plane, and a Magmin on fire

Two more Bonus Actions of stat blocks that are switched on and off again. They need no Concentration.

- A Phase Spider’s Ethereal Jaunt: “The spider teleports from the Material Plane to the Ethereal Plane or vice versa.” While it is
  there nothing done here gets to it, and nothing it does gets here, as the book says of *Etherealness*: “you can affect and be
  affected only by creatures, objects, and effects on that plane.” It still moves with its own Speed, goes through whoever stands in
  its way, and gives nobody an Opportunity Attack. It can attack again in the same turn that it comes back.
- A Magmin’s Ignited Illumination: “While ablaze, the magmin sheds Bright Light in a 10-foot radius and Dim Light for an additional
  10 feet.” The light goes with it on the map and counts for everybody who stands in it, as a torch does (R245). Dead, it gives none.

A Phase Spider the app plays bites, and is gone while somebody can still hurt it. On its next turn it comes back where it can bite,
and bites again. A Magmin the app plays sets itself ablaze where it is dim or dark.

What the book leaves open, and what was picked:

- A Magmin begins a fight unlit: its stat block does not say (pick 1610).
- A Phase Spider that comes back where somebody stands is in the nearest free space within 30 feet, and takes no damage for it. The
  spell *Etherealness* deals damage then; the stat block says nothing of it (pick 1611).
- Two in the Ethereal Plane at once get at each other, and stand in each other’s way (pick 1612).
- It stays there for as long as it likes, and the fight goes on meanwhile (pick 1613).

Code: `crosses` and `burns` in `src/shared/rulebook-veils.ts`, `src/server/rulebook/veils.ts`, `walksThere` in
`src/shared/rulebook-wards.ts`. No new kind of event. Tests: `tests/unit/rulebook-jaunt.test.ts`. With the stand-in only.

## R257. A Weretiger prowls

“The weretiger moves up to its Speed without provoking Opportunity Attacks. At the end of this movement, the weretiger can take the
Hide action.” Prowl is a Bonus Action, under *Features*.

- It gives their whole Speed once more, and those feet are walked first. Nobody strikes at them as they go.
- Where they stand behind something after it, *Hide* takes nothing more. They try it once, and it is gone when they do anything but
  walk first.
- Whoever goes farther than such feet take them is struck at again. That holds for a Champion’s step after a Critical Hit too, which
  used to cover the whole of a longer walk.

A Weretiger the app plays strikes first, and then prowls to where nobody sees it, if there is such a place.

What the book leaves open, and what was picked:

- The Prowl is for its tiger and its hybrid form, which the app keeps since R274. (It counted everybody as the hybrid until then, pick 1614.)
- Hiding stays theirs until they do something else, so a walk in two parts ends in it as well (pick 1615).

Code: `prowls` in `src/shared/rulebook-rushes.ts` and `src/shared/rulebook-turn.ts`, `slip` in `src/shared/rulebook-board.ts`. No
new kind of event. Tests: `tests/unit/rulebook-prowl.test.ts`. With the stand-in only.

## R258. A Wraith raises the dead

“The wraith targets a Humanoid corpse within 10 feet of itself that has been dead for no longer than 1 minute. The target’s spirit
rises as a **Specter** in the space of its corpse or in the nearest unoccupied space.” Create Specter takes the Wraith’s action.

- The Specter is the book’s own, with all of its Hit Points. It joins the fight on the Wraith’s side: “The specter is under the
  wraith’s control.”
- Who has been dead for a minute is counted as *Revivify* counts it, in ten rounds. Whoever was no Humanoid gives no Specter, and
  nobody’s spirit rises twice.
- “The wraith can have no more than seven specters under its control at a time.” Those that were destroyed do not count.
- It comes off with one press of *Take it back*, as any other thing done in a turn.

A Wraith the app plays raises one when that is worth more than one more blow: most of all when nobody is in its reach.

What the book leaves open, and what was picked:

- The Specter acts right after the Wraith, from the turn it rises in (pick 1616).
- It fights on when the Wraith is destroyed (pick 1617).
- Like a Troll’s limb, it gives no Experience Points of its own (pick 1618).
- The body stays what it was, and *Revivify* still brings its owner back (pick 1619).

Somebody new who joins in the middle of a turn that the app plays is now next when they are: an ooze’s other half was passed over
when it came apart in its own turn.

Code: `src/shared/rulebook-raises.ts`, `src/server/rulebook/raises.ts`, `risenJoins` in `src/server/rulebook/fight.ts`. No new kind
of event. Tests: `tests/unit/rulebook-raises.test.ts`. With the stand-in only.

## R259. What a stat block leaves open, and water

Two stat blocks that come into a fight leave something to whoever runs the game.

- A Half-Dragon: “This choice affects other aspects of the stat block.” Its Resistance, the second half of its Claw and its
  Dragon’s Breath are all of the type chosen, which is one of five: “Acid, Cold, Fire, Lightning, or Poison”. Before this it
  resisted nothing, and its breath was not there to use.
- A Swarm of Insects: “20 ft., Climb or Fly 20 ft. (GM’s choice)”. One that flies now does, as R236 has it.

It stays a choice. Where opponents are brought in by hand there is a list beside the count, and where a sheet is filled from the
rule book it is asked before the numbers are taken. Where nobody picks, the story’s own words do: a red half-dragon breathes
fire, and a cloud of hornets flies. Where the words say nothing either, the dice do (pick 1620). All that come in by one press,
or by one line of the narrator’s, are of one kind (pick 1621). The narrator is told what came of it in plain words.

The choice is written into the stat block’s own words before a sheet is made of them, so whatever reads a stat block reads what
it says for this one.

**Water Susceptibility** (Fire Elemental): “The elemental takes 3 (1d6) Cold damage for every 5 feet the elemental moves in water
or for every gallon of water splashed on it.”

- Water is a kind of ground of its own now, drawn as waves: the ford, a river, stream or marsh drawn from the story’s words, and a
  pool. It is as hard to walk in as it was. Who draws a map of their own has *Water* beside *Rough*.
- Each square of it a Fire Elemental walks into deals it 1d6, as Spike Growth does (R136), and the screen says so before the walk.
  It goes round where it can. The app’s own does not take a way through water that could be the end of it.
- Somebody who is thrown or dragged into water has not moved in it, and nothing is dealt (pick 1622).
- A fight begun before this has its water drawn as rubble still, and goes on as it was.

Left to the story: water splashed on it by the gallon, and the one skill of a Commoner’s Training, which is the third thing the
book leaves open.

Code: `src/shared/rulebook-gm-choice.ts`, `numbersOf` in `src/server/rulebook/opponents.ts`, `watersOf` in
`src/server/rulebook/board.ts`, `douses` in `src/server/rulebook/nearby.ts`. No new kind of event. Tests:
`tests/unit/rulebook-gm-choice.test.ts`. With the stand-in only.

## R260. Curses that last

Seven kinds of monster leave a curse in whoever they hit, and until now the book’s sentence stood after the hit for somebody to
see to. Now it is played.

**A werewolf, and every other lycanthrope.** “The target is cursed. If the cursed target drops to 0 Hit Points, it instead becomes
a **Werewolf** under the GM’s control and has 10 Hit Points.”

- Only a Humanoid has the saving throw to make, and only a failed one leaves the curse. “The target is immune to this werewolf’s
  curse for 24 hours” once they made it.
- Nothing is different about them until a blow would bring them to 0 Hit Points, in a fight or out of one. They do not fall then.
  They are the book’s own Werewolf from that moment, with its Armor Class, its Hit Point maximum and its attacks, and nothing of
  their own class or spells.
- In a fight they stand against whoever they came with, and the app plays them. So it is with the player’s own character (pick
  1623). Outside one the narrator is told who they are now and says what they do (pick 1624).
- *Death Ward* and a blow meant to knock them out come first, since neither leaves them at 0 (pick 1625).
- Whoever is brought down by the very bite is cursed, and does not turn by it: they had already fallen (pick 1626).
- A Werewolf brought to 0 Hit Points once more falls as they would have: with Death Saving Throws, or spared (pick 1627).

**A mummy.** “While cursed, the target can’t regain Hit Points, its Hit Point maximum doesn’t return to normal when finishing a
Long Rest, and its Hit Point maximum decreases by 10 (3d6) every 24 hours that elapse.”

- No spell, potion or feature heals them. A Short Rest spends no Hit Point Dice that would do nothing, and the line says why.
- The days are counted by the story’s clock, from the hour of the touch. They are settled before each reply and after each rest,
  for whoever is in the scene, with all the days since in one line (pick 1628).
- “A creature dies if its Hit Point maximum reaches 0.” Whoever a world spares is left with 1 (pick 1629).
- A second touch does not begin the days anew (pick 1630).
- A Mummy Lord’s is the same, and “it gains no benefit from finishing a Long Rest” besides.

**A rakshasa** leaves them without the good of any rest: “While cursed, the target gains no benefit from finishing a Short or Long
Rest.” No dice, no slots and nothing of theirs comes back, and the line says so by name. **An incubus** does it for Short Rests,
“for 24 hours or until the incubus dies”.

**A Lamia’s** Corrupting Touch was played already. It is known for a curse now, so what lifts curses lifts it, with both of its
conditions.

What lifts one: “At your touch, all curses affecting one creature or object end.” *Remove Curse* ends every one of them, and
*Greater Restoration* one, a monster’s before a spell’s (pick 1631). Whoever had turned has their own shape, side and Hit Point
maximum again, with the Hit Points they had as a Werewolf, as far as their own maximum goes (pick 1632). What a mummy took of the
maximum comes back with their next Long Rest.

All of it is read back from the lines, so *Undo* on the blow undoes the curse and whatever came of it.

Code: `src/shared/rulebook-curses.ts`, `src/server/rulebook/curses.ts`, and the shapes in `src/shared/rulebook-rider.ts`. No new kind
of event. Tests: `tests/unit/rulebook-curses.test.ts`. With the stand-in only.

## R261. Poisons that don’t pass by themselves

Two monsters leave a poison with no end written to it, and both were left to whoever played. They go by the day, as a curse does,
and they are no curse: *Remove Curse* does nothing to them, and *Lesser Restoration* cures them.

**A Death Dog.** “While Poisoned, the target’s Hit Point maximum doesn’t return to normal when finishing a Long Rest, and it repeats
the save every 24 hours that elapse, ending the effect on itself on a success.”

- The saving throw is made for every day the story’s clock has gone on, one after the other, until one succeeds (pick 1633). Each
  that fails is a further failure: “The Poisoned target’s Hit Point maximum decreases by 5 (1d10).”
- Another bite while the poison is on them, and a failed saving throw against it, is a further failure too, whichever dog it was
  (pick 1634).
- Once they are over it, what it took of the maximum comes back with the next Long Rest, as the rules for a lowered maximum have it.

**An Otyugh.** “Whenever the Poisoned target finishes a Long Rest, it is subjected to the following effect.” The saving throw stands
on a line of its own after the night’s, and a failed one takes 1d10 off the maximum. It “doesn’t return to normal until the Poisoned
condition ends on the target”, and then all of it is there again at once. A second bite does nothing more to somebody who has it
already (pick 1635).

Both are counted for whoever is in the scene, as the curses are (pick 1628), and a maximum of 0 kills as it does there, or leaves 1
to somebody the world spares (pick 1636).

Code: `src/shared/rulebook-curses.ts` (`sick`), `settleNight`, `goesOn` and `settleWasted` in `src/server/rulebook/curses.ts`. No new
kind of event. Tests: `tests/unit/rulebook-curses.test.ts`. With the stand-in only.

## R262. A wound that bleeds on

A Bearded Devil’s Infernal Glaive and a Horned Devil’s Infernal Tail open a wound that does not close: “While wounded, the target
loses 5 (1d10) Hit Points at the start of each of its turns.”

- The first asks for a Constitution saving throw on top of its hit, and the second opens it with the saving throw the tail asks for.
  Whoever has such a wound already gets no second one, whoever gave it (pick 1637).
- It is a loss and no damage (pick 1638). Nothing resists it, Temporary Hit Points do not take it, no spell has to be held through
  it, no Reaction answers it, and a sleeper is not woken by it. Whoever it brings to 0 Hit Points falls as they would otherwise.
- At 0 Hit Points there is nothing to lose: it takes none, and counts as no failed Death Saving Throw (pick 1639).
- “The wound closes after 1 minute, after a spell restores Hit Points to the target, or after the target or a creature within 5 feet
  of it takes an action to stanch the wound”. A spell closes it at once. A potion, a feature and a Hit Point given by hand do not,
  since none of them is a spell (pick 1640).
- *Stanch the wound* stands among the moves of whoever bleeds, and *Stanch the wound on* with their name among a friend’s. It takes
  the action and a Wisdom (Medicine) check against the devil’s number, 12 or 17. On a map the friend has to be beside them. Told to
  the narrator, *I stanch the wound* does the same.
- It is over with the fight, as a fire is (pick 1641).

Left for later: companions and enemies the app plays do not stanch a wound by themselves yet.

Code: `src/shared/rulebook-wound.ts`, `src/server/rulebook/wound.ts`, `hurtAtStart` in `src/server/rulebook/breakfree.ts`, and `bled`
on a damage event, which is an optional field on one there already. No new kind of event. Tests:
`tests/unit/rulebook-wound.test.ts`. With the stand-in only.

## R263. The last hits of the book

Four more hits stood as words for somebody to see to.

- **A Pit Fiend’s Bite.** “While Poisoned, the target can’t regain Hit Points and takes 21 (6d6) Poison damage at the start of each of
  its turns, and it repeats the save at the end of each of its turns, ending the effect on itself on a success.” It lasts a minute at
  most. Another bite that gets through begins the same poison anew, and there are never two (pick 1642).
- **An Ice Devil’s Ice Spear.** “Until the end of its next turn, the target can’t take a Bonus Action or Reaction, its Speed decreases
  by 10 feet, and it can move or take one action on its turn, not both.” Three spears in one turn leave the same as one: the Speed
  does not go down by 30 (pick 1643). The turn says which of the two is gone once the other is had.
- **A Tarrasque’s Bite** held them already. Now “the target has the Restrained condition and can’t teleport” is kept to the end of the
  sentence: no *Misty Step* and its like, no Cloud’s Jaunt and no Teleport of a creature’s own gets somebody out of its jaws, as none
  gets them out of its belly (R234), and no *Dimension Door* of a friend’s takes them along.
- **A Dragon Turtle’s** “Being underwater doesn’t grant Resistance to this Fire damage” has nothing to take from anybody, since nobody
  here is given Resistance for being under water. It is no longer put to you after every bite (pick 1644).

What is left of every attack in the book is four sentences: a Shadow that “rises from the corpse 1d4 hours later”, the body a
Gibbering Mouther takes in, a Roper’s tentacle, which can be cut through, and the Half-Dragon’s claw, whose type is filled in as the
creature is brought into the fight (R258). A test counts them. The first three are played since R273.

Code: the shapes in `src/shared/rulebook-rider.ts`, `tetheredIn` in `src/shared/rulebook-swallow.ts`, `numbed` in
`src/shared/rulebook-turn.ts`. No new kind of event. Tests: `tests/unit/rulebook-last-hits.test.ts`. With the stand-in only.

## R264. What goes on by itself is seen to

Whoever the app plays weighed blows, spells, potions and their own skin. Nobody thought of what goes on without anybody doing
anything: a friend burned to the ground beside a companion with their hands free. In a fight in a Full world these are now part of
what every turn weighs (R179, R210), for the party and for enemies alike.

- **A fire** on them or on a friend is put out (R182). It is worth what it would still take from them in the rounds the fight is
  likely to go on, and the more the nearer that brings them to the ground. Somebody whole who has somebody to strike lets it burn
  (pick 1645). A friend who lies dying in it is seen to before they are steadied, since steadying them would last until the fire got
  to them again.
- **A wound that bleeds on** (R262) is closed, by whoever has it or by a friend, as likely as their Wisdom (Medicine) makes it.
- **A friend asleep** by a spell that shaking ends (*Sleep*) is shaken awake.
- **An enemy whose wounds close while it lies there.** “The troll regains 15 Hit Points at the start of each of its turns. If
  the troll takes Acid or Fire damage, this trait doesn’t function on the troll’s next turn.” Whoever has seen that happen in this fight sees to
  it that it does not get up again, with whatever they have that burns (pick 1646). Somebody who has not seen it knows nothing of it.
- **An enemy whose held spell has a friend in it.** A blow at it may end its Concentration, and is worth that much more.
- **A place where it hurts to be**: the area of a spell that is kept (*Moonbeam*, *Web*), and being near a creature whose Traits do
  harm to whoever is (the stench of a Ghast, the heat of a Fire Elemental). They step out of it, by ways that give nobody an opening
  (pick 1647), and do not fall back into another.

An animal sees to a fire on itself and to nothing of a friend’s. A thing without a mind burns on, and stands where it stands (pick
1648).

**Picks.**

- What a friend could do for themselves counts a little less than what they cannot, so that two do not run to put out one fire (1649).

Code: `src/server/rulebook/helps.ts` (what each is worth, and the doing of it), `src/server/rulebook/unsafe.ts` (what it costs to
stand somewhere), `stopWorth` in `src/shared/rulebook-choose.ts`, both put to use in `src/server/rulebook/think.ts`. Each goes through
what its button uses. No new kind of event. Tests: `tests/unit/rulebook-helps.test.ts`. With the stand-in only.

## R265. Spells whose good is not in their dice, and one that goes with a hit

A companion cast what hurts, what heals, and what binds. A spell whose good is in its words stayed on their list for the player to
press. The app’s own now weigh these too, each against the slot it takes:

- **Divine Smite** and the other smites, “immediately after hitting a target with a Melee weapon or an Unarmed Strike”. Whoever has one,
  with a Bonus Action and a slot left for it, strikes one blow at a time, and casts it on the blow that lands before they strike the
  next (pick 1650). It is cast where its dice are worth the slot: hardly ever on somebody who is nearly down.
- **Spare the Dying**: “Choose a creature within range that has 0 Hit Points and isn’t dead. The creature becomes Stable.” It goes
  before first aid, which takes a roll and being beside them.
- **Revivify**, on a friend who died in the last minute (R140).
- **Aid**: “Each target’s Hit Point maximum and current Hit Points increase by 5 for the duration.” So it has somebody who is down up
  again, and two more with them.
- **Lesser Restoration** and **Greater Restoration** on whoever is kept from fighting by what it ends, the worst of it first.
- **Heroism**, **False Life**, **Mage Armor** (on whoever wears no armor), **Barkskin**, **Haste**, **Protection from Evil and Good**
  against who is there, **Protection from Energy** against what they deal, **Blink**, **Death Ward**, and **Sanctuary** on a friend
  who is badly hurt (pick 1651).
- **Ground that is held**: *Web*, *Stinking Cloud*, *Sleet Storm*, laid so that no friend is in it or not at all (pick 1652), and
  *Spirit Guardians* once somebody is near enough to be in it. It counts for the rounds it is likely to go on, not only for the first.
- **Misty Step**, out of somebody’s grip or from beside whoever could bring them down: “you teleport up to 30 feet to an unoccupied
  space you can see.” It takes none of their own feet, so they walk on from there. Whatever else they can do is done first, where they
  stand (pick 1653).

A spell that is held counts for as much of its good as is likely to be left once what comes at its caster has had a round at them: whoever
stands beside an ogre does not begin one that the next blow would end. A Haste counts for the one blow it gives, and against it stands this:
“When the spell ends, the target is Incapacitated and has a Speed of 0 until the end of its next turn”. And nobody spends a potion, a
spell or a use on somebody whose wounds nothing closes.

Picks: nobody casts them outside a fight by themselves, as with every other spell (1654). Fog Cloud, Silence and the like, whose good
is in what the player means to do next, stay the player’s to press (1655).

Code: `src/server/rulebook/spellhelps.ts`, `once` in `strike` (`src/server/rulebook/fight.ts`), `follows` and `mist` in
`src/server/rulebook/think.ts`. Tests: `tests/unit/rulebook-spell-helps.test.ts`. With the stand-in only.

## R266. What is carried is used, and by somebody of no class as well

**By themselves.** Acid, Alchemist’s Fire, Holy Water and a Net lay in the packs of those the app plays and were never thrown. “When you
take the Attack action, you can replace one of your attacks with throwing a vial of Acid”, and so with each: a throw is now weighed in
place of one blow, with the others of that action still to strike. They walk to where it reaches, as they do for a blow.

- It is thrown where it does more than the blow would, or where no blow gets to anybody, and each counts for something to whoever
  carries it: what is thrown is gone (pick 1656).
- Holy Water is thrown at a Fiend or an Undead and at nobody else. A Net is not thrown at somebody who is Restrained already, nor at
  one who is Huge.
- On a troll that lies there (R264) a vial of acid does what fire does, and whoever lies there gets out of nothing’s way.
- Oil stays the player’s to throw, since its good waits for a fire (pick 1657, and R271 for oil on the ground). So do a Basic Poison and an Antitoxin.
- A Healer’s Kit steadies somebody who is dying with no roll: “you can expend one of its uses to stabilize an Unconscious creature that
  has 0 Hit Points without needing to make a Wisdom (Medicine) check.”

**By a button.** What somebody carries had its buttons among those of their class, so a guard or a healer whose sheet names none could
not be handed a potion and drink it. Nothing in the book asks for a class there. Whoever carries
a thing that a button uses now has that button under *Items* in a fight, and first aid while one of their own lies dying. An animal has no hands for
first aid (pick 1658), and enemies are offered it for nobody but their own.

Code: `src/server/rulebook/flasks.ts`, `handsNow` in `src/server/rulebook/used.ts`, `handsFor` in `src/server/rulebook/uses.ts`. No new
kind of event. Tests: `tests/unit/rulebook-throws.test.ts`. With the stand-in only.

## R267. What a spell asks for is there, and is used up where the book says so

Until now nothing a spell is cast with was looked at. Somebody with empty pockets brought a friend back with Revivify, and could do it again.
The book: “If the spellcaster can’t provide one or more of a spell’s components, the spellcaster can’t cast the spell.”

**With a price.** Fifty-eight spells of the book name a price for a Material component, or use one up. Each asks for its thing among what its caster
carries. Where it is not there, the app says which thing it is, what it has to be worth, and who has none. A spell of a world’s own is read the
same way from its own words.

- What the spell uses up is gone once it is cast, and the line says so. What it only asks for stays. A line that is taken back gives the thing back.
- A spell that comes to nothing uses nothing up: countered, or lost to a Slow (pick 1659). A readied spell takes its thing as it is cast, and letting it
  go takes no second one (pick 1660).
- The cheapest that is enough goes first. Of a dust, an incense, an ink or an oil only as much goes as the spell asks for, and the rest stays
  with what it is worth now written beside it (pick 1661). True Resurrection takes several diamonds together.
- A thing has to say its worth, in its name: *Diamond worth 300 GP*. Where the book has a price for the thing itself, that counts when the
  name says nothing. A plain *Diamond* is not taken for one of 300 GP: the app says that nothing tells what it is worth, and how to write it
  (pick 1662).
- Create Undead asks for one stone, since the app does not know how many corpses there are (pick 1663).

**With none.** “If a spell doesn’t consume its materials and doesn’t specify a cost for them, a spellcaster can use a Component Pouch” or a
Spellcasting Focus. So a caster has a Component Pouch, a focus of any class of theirs (pick 1664), or the very thing the spell names. A
Wizard’s spellbook is one, and a Warlock with Pact of the Blade or Pact of the Tome always has one (pick 1665).

**Who is not asked.** Whoever has had no belongings written down, as with ammunition (R62): what a story alone has put in somebody’s hands is no
such list (pick 1666). Whoever casts from a stat block, which asks for no Material components, and whoever has a save DC written on the sheet by hand counts
as one (pick 1667). Divine Intervention, and what an action of a creature casts “requiring no spell components”. And a Sorcerer of level 18 who summons
a dragon.

**In the story.** A casting the narrator tells of goes by the same: where the thing is not there, the line says what is missing and the spell is not cast.

**On the screens.** The cast panel and the fight screen say what goes with a spell before it is cast, and the panel says at its foot what is missing. In a fight a spell that cannot be cast says *Not
now*, and the list of what each spell does begins with the reason. What somebody carries says how a price is written.

Code: `src/shared/rulebook-costly.ts`, `src/server/rulebook/components.ts`, `packKept` in `src/server/rulebook/goods.ts`. No new kind of event: what
is used up goes in `goods` on the line of the casting. Tests: `tests/unit/rulebook-costly.test.ts`. With the stand-in only.

## R268. No spell is spoken in a Silence, and nobody in one hears

“Any creature or object entirely inside the Sphere has Immunity to Thunder damage, and creatures have the Deafened condition while entirely inside
it. Casting a spell that includes a Verbal component is impossible there.” All three hold now, on a map, for whoever has every square of theirs inside.
A large creature with one square outside still speaks and hears.

- Subtle Spell casts there, for it does without the voice.
- Suggestion and Mass Suggestion reach nobody who is Deafened, since the one they are for has to hear them (pick 1668).
- Whoever the app plays and who fights with spells walks out of a Silence before anything else, to where somebody can be cast at from, and then
  casts. Before the walk nothing is given away by it: a way that lets somebody strike at them is not taken (pick 1669).
- Whoever else can walk two ways takes the one around it.
- The app casts none by itself (pick 1655 stands).
- Outside a fight there is no map, so who is in a Silence is for the story to say (pick 1670).

One more thing came to light with it. Somebody the app plays who could get at others only with a spell, once they had walked, was taken to have nobody to strike
at. A spell that gets there counts as a blow does now.

Code: `src/server/rulebook/hush.ts`, `hush` in `src/server/rulebook/think.ts`, `clear` in `src/server/rulebook/fight.ts`. Tests: the same file.

## R269. A hand is free for a spell that takes one

“A spellcaster must use at least one of their hands to perform these movements.” And “To use a Component Pouch, you must have a hand free to
reach into it”. So a spell with a Somatic or a Material component is refused to whoever has both hands full, and the app names what fills them.

- What fills a hand is a shield, somebody they hold on to, and a light they carry. A weapon does not: it can be put away or held in the other hand as they
  cast (pick 1671). So a cleric with a mace and a shield casts as ever.
- A Holy Symbol on a shield is not told apart from any other (pick 1672).
- Subtle Spell needs no hand.

Code: `src/server/rulebook/components.ts`. Tests: the same file. With the stand-in only.

## R270. Tied up with a rope, a chain or manacles

“You can bind an unwilling creature with the Rope only if the creature has the Grappled, Incapacitated, or Restrained condition.” A
Chain and Manacles ask the same. Each was a thing in a pack with no button. Now it has one, in a fight and outside of one, with the
Utilize action and somebody within 5 feet:

| | To put it on | To slip out | To burst it |
| --- | --- | --- | --- |
| Rope | Dexterity (Sleight of Hand) 10 | Dexterity (Acrobatics) 15 | Strength (Athletics) 20 |
| Chain | Strength (Athletics) 13 | Dexterity (Acrobatics) 18 | Strength (Athletics) 20 |
| Manacles | Dexterity (Sleight of Hand) 13 | Dexterity (Sleight of Hand) 20 | Strength (Athletics) 25 |

- **What it does.** Whoever is in a rope or a chain is Restrained. “While bound, a creature has Disadvantage on attack rolls, and the
  creature is Restrained if the Manacles are attached to a chain or hook that is fixed in place.” So manacles ask what they are put on:
  the wrists alone, or something fixed as well. They fit somebody Small or Medium.
- **It stays.** No end of a fight, no rest and no new scene takes it off. A new fight finds them in it, and the narrator is told that
  they are tied until a dice line says they are out.
- **Getting out** is an action and a roll, in a fight with the button under their conditions, outside one under *Features*. Whoever is in it
  takes whichever of the two ways is likelier for them. *Freedom of Movement* gets out of it with 5 feet of movement, as out of a grapple.
- **Somebody else** beside them takes off a rope or a chain with an action and no roll. Manacles have a lock: “Each set of Manacles
  comes with a key. Without the key, a creature can use Thieves’ Tools to pick the Manacles’ lock with a successful DC 15 Dexterity
  (Sleight of Hand) check.”
- **Told in words** it is done as well: that somebody ties up the one they hold, that somebody unties a friend.

Picked without asking:

- Everybody is taken as unwilling, so a friend who lets themselves be tied has to be held first (pick 1673).
- The legs are always bound by a rope or a chain: that is what it is for, and the app does not ask (pick 1674).
- The key is with whoever put the manacles on, and nobody else (pick 1675).
- The thing goes to whoever undoes it. Burst or slipped out of, it is gone (pick 1676).
- Hands stay good for what the book does not bar: whoever is tied can still cast and strike as somebody Restrained can (pick 1677).
- Whoever the app plays ties nobody up. They do work at getting out, and free a friend (pick 1678).

Code: `src/shared/rulebook-bonds.ts`, `src/shared/rulebook-carried.ts`, `src/server/rulebook/breakfree.ts`. Kept by what the line
leaves on them, with a mark that it lasts. No new kind of event. Tests: `tests/unit/rulebook-bonds.test.ts`. With the stand-in only.

## R271. Oil on the ground, and lit

“You can take the Utilize action to pour an Oil flask on level ground to cover a 5-foot-square area within 5 feet of yourself. If
lit, the oil burns until the end of the turn 2 rounds from when the oil was lit (or 12 seconds) and deals 5 Fire damage to any
creature that enters the area or ends its turn there. A creature can take this damage only once per turn.”

- *Pour out oil* is laid on the map like caltrops (R238), one square, and uses up a flask. It does nothing to anybody until it is lit.
- *Light the oil* takes a Bonus Action and a Tinderbox, or a flame already in hand, within 5 feet of it. “Using it to light a Candle,
  Lamp, Lantern, or Torch—or anything else with exposed fuel—takes a Bonus Action.”
- A spell of fire whose area covers the oil lights it too: *Burning Hands*, *Delayed Blast Fireball*, *Fireball*, *Fire Storm*,
  *Flaming Sphere* and *Meteor Swarm*. “Flammable objects in the area that aren’t being worn or carried start burning.”
- Lit under somebody, it gets them as their turn ends, and not as it is lit (pick 1679): the book names entering it and ending a
  turn there.
- It is out when the fight is over, and nobody gathers it up again. Throwing a flask at somebody is as it was (R220).

Not done: a Fire Bolt aimed at the oil, a Flaming Sphere rolled over it later than its casting, and webs that burn. Whoever the app
plays pours none and lights none (pick 1680).

Code: `src/shared/rulebook-spills.ts`, `src/server/rulebook/spills.ts`. Tests: `tests/unit/rulebook-oil.test.ts`. With the stand-in
only.

## R272. Call Lightning in a storm

“If you’re outdoors in a storm when you cast this spell, the spell gives you control over that storm instead of creating a new one.
Under such conditions, the spell’s damage increases by 1d10.”

Whether there is a storm is the story’s to say. The app reads it off the scene’s weather and place, and off a storm named as one in
the last words told. Where there is a sky the spell then has a tick for it, set as the app reads it, and whoever casts can say
otherwise (pick 1681). Under a roof or in a cave there is nothing to tick. What it was cast in counts for as long as the spell lasts,
each time the lightning is called down again (pick 1682).

Code: `src/shared/rulebook-storm.ts`, `skyNow` in `src/server/rulebook/board.ts`. Tests: `tests/unit/rulebook-storm.test.ts`. With
the stand-in only.

## R273. A Roper’s tentacles, bodies that are gone, and what rises out of one

These are the last sentences of the book’s attacks that the app read and could not play (R263).

**A Roper** holds up to six people at once. “The target has the Grappled condition (escape DC 14) from one of six tentacles, and the
target has the Poisoned condition until the grapple ends.”

- Each tentacle can be struck at by itself: “freeing a creature it has Grappled when destroyed (AC 20, HP 10, Immunity to Poison and
  Psychic damage). Damaging the tentacle deals no damage to the roper, and a destroyed tentacle regrows at the start of the roper’s
  next turn.” Whoever is held has *Strike the tentacle*, and so has a friend beside them. Until it has grown back the roper can hold
  one fewer.
- It is no attack at somebody other than the grappler, so being Grappled does not put whoever is held at Disadvantage with it, though
  the poison does (pick 1683).
- “The roper pulls each creature Grappled by it up to 30 feet straight toward it.” *Reel* is part of its Multiattack, and it thinks for
  itself: it takes hold of whoever it has not got, reels in, and bites.
- A Kraken’s ten tentacles and a Roc’s two talons are counted the same way, and both keep whoever they hold Restrained.

**No body is left** of somebody a Gibbering Mouther or a Mummy kills: “Its body is then absorbed into the mouther, leaving only
equipment behind.” And “A creature dies and turns to dust if reduced to 0 Hit Points by this attack.” A fiend, a celestial or a genie that
dies away from home leaves none either: “If the djinni dies outside the Elemental Plane of Air, its body dissolves into mist”. The
line says so, and every spell that asks for a body (*Revivify*, *Raise Dead*, *Gentle Repose*) is refused with the reason. A scene whose place
names their home leaves the body where it is (pick 1684). That such a one lives on at home is the story’s to tell.

**What rises.** “If a Humanoid is slain by this attack, a Shadow rises from the corpse 1d4 hours later.” And of a Wight’s Life Drain:
“A Humanoid slain by this attack rises 24 hours later as a Zombie under the wight’s control, unless the Humanoid is restored to life
or its body is destroyed. The wight can have no more than twelve zombies under its control at a time.”

- The line of the blow keeps what will come and when it was struck. The player is not told beforehand (pick 1685).
- It comes once the story’s clock has gone that far, no fight is on, and the story is where the body lies, which is told by the
  place’s name (pick 1686). With no hour on the story’s clock nothing rises.
- A Shadow is somebody new beside the body, and a Zombie is the body itself on its feet. Each has the book’s own stat block, and joins the
  scene. *Undo* takes it back with its line.
- Whoever was brought back to life, or has no body left, is spared it. Only whoever the blow itself kills counts as slain by it, and not
  somebody it left dying (pick 1687).

Not done: a shot at a Roper’s tentacle (only a blow by hand); a body the story itself burned is not known to the app; a Mummy Lord and
the nagas, who come back by themselves, and a Vampire’s buried victim. The map still shows somebody who lies dead where they fell.

Code: `src/shared/rulebook-grapple.ts`, `src/shared/rulebook-web.ts`, `src/server/rulebook/web.ts`, `src/shared/rulebook-rushes.ts`,
`src/shared/rulebook-remains.ts`, `src/server/rulebook/remains.ts`. No new kind of event and nothing beside the story: how a body went
is on the damage, and what will rise on the line of the blow. Tests: `tests/unit/rulebook-roper.test.ts` and
`tests/unit/rulebook-remains.test.ts`. With the stand-in only.

## R274. Monsters that change their shape

Thirteen creatures of the book have a *Shape-Shift*: the five lycanthropes, a Doppelganger, an Imp, a Quasit, a Mimic, a Night Hag, a
Succubus, a Vampire, and one that can be a giant. The app read it and did nothing with it: a Werewolf bit as a person, and a Vampire
had no bat.

“The werewolf shape-shifts into a Large wolf-humanoid hybrid or a Medium wolf, or it returns to its true humanoid form. Its game
statistics, other than its size, are the same in each form.”

- *Shape-Shift* is a button that asks into what, in a fight and out of one. It takes what the book says it takes: a Bonus Action for
  most, an action for an Imp, a Quasit and the giant.
- What can be done in a form is what the stat block marks with it. “Bite (Wolf or Hybrid Form Only)” is not there as a person, and a
  blow with it is refused with the reason. A Werewolf has its longbow as a person and as the hybrid, a Weretiger its Prowl as a tiger
  and as the hybrid.
- A form has its own size and, where the book gives one, its own Speed: a wolf 40 feet, a raven a Fly Speed of 60 feet. A Succubus keeps
  “its Fly Speed is available only in its true form”.
- **A Vampire** becomes a bat or a cloud of mist. “While in bat form, the vampire can’t speak.” “While in mist form, the vampire can’t take
  any actions, speak, or manipulate objects.” “It has Resistance to all damage, except the damage it takes from sunlight.” It does not
  change in sunlight or in running water.
- **A Mimic** is a thing until it says otherwise. “The mimic adheres to anything that touches it. A Huge or smaller creature adhered to
  the mimic has the Grappled condition (escape DC 13). Ability checks made to escape this grapple have Disadvantage.” Whoever strikes it
  with a hand, a claw or a bite, or takes hold of it, sticks. In its true form nobody does.
- The narrator is told of a shape for as long as it lasts.

Picks:

- With nothing said, somebody is in their true form, a lycanthrope as a person, and a Mimic is a thing (pick 1688). The player can press the
  button before the fight for whoever comes as a wolf.
- An enemy takes the shape in which most of what is its own can be done, first thing in its turn: a lycanthrope the hybrid. Somebody
  beside the player never does so unasked, since it gives them away (pick 1689).
- A shape stands until it is changed, through fights, scenes and rests. The book gives it no other end (pick 1690).
- On the map somebody who grows takes up the larger space where there is room within 5 feet, and keeps the one they had where there is
  not (pick 1691).
- A weapon does not stick whoever holds it to a Mimic (pick 1692). The book names whatever touches it, and the weapon is what does.

Not done: a Vampire’s Misty Escape at 0 Hit Points, which is the story’s to tell; mist that stops in somebody’s space; and the disguise
itself, which is between the narrator and whoever looks.

Code: `src/shared/rulebook-forms.ts`, `src/server/rulebook/forms.ts`. Which form it is stands on the line that changed it, and no new
kind of event was needed. Tests: `tests/unit/rulebook-forms.test.ts`. With the stand-in only.

## R275. A vampire in running water

“The vampire takes 20 Acid damage if it ends its turn in running water.” The app kept the vampire’s sunlight and not its water. On a
map it now takes that as its turn ends in the water of a river, and goes round one where it can.

The maps draw a river and a pool with the same squares. Water that goes on past the edge of the map and is more than a pool there counts
as running (pick 1693). With no map, or over the water on its wings, a vampire takes nothing.

Not done: “The vampire can’t enter a residence without an invitation from an occupant.” and the stake, which stay the story’s.

Code: `runningOf` in `src/shared/rulebook-map.ts`, `runsOver` in `src/server/rulebook/board.ts`, `nearbyEnds` in
`src/server/rulebook/nearby.ts`. Tests: in `tests/unit/rulebook-forms.test.ts`. With the stand-in only.

## R276. A Ghost’s Possession

The app had a note for it and nothing more. The book:

- “*Charisma Saving Throw:* DC 13, one Humanoid the ghost can see within 5 feet.”
- “The target is possessed by the ghost; the ghost disappears, and the target has the Incapacitated condition and loses control of its
  body. The ghost now controls the body, but the target retains awareness.”
- “The ghost can’t be targeted by any attack, spell, or other effect, except ones that specifically target Undead.”
- “The ghost’s game statistics are the same, except it uses the possessed target’s Speed, as well as the target’s Strength, Dexterity,
  and Constitution modifiers.”
- “The possession lasts until the body drops to 0 Hit Points or the ghost leaves as a Bonus Action.”
- “When the possession ends, the ghost appears in an unoccupied space within 5 feet of the target, and the target is immune to this
  ghost’s Possession for 24 hours.”
- “*Success:* The target is immune to this ghost’s Possession for 24 hours.”

**Going in.** *Possession* is a button among the ghost’s features, with its Recharge. It is for a Humanoid in reach whom it sees, and the
player’s own character is one of those. Whoever fails has two cards, Incapacitated and *possessed by* the ghost, and the ghost is off the
map: it stands where they stand. Protection from Evil and Good keeps it off (R137), and so does having withstood it today.

**On its turn** the ghost walks the body at the body’s Speed, and strikes from where the body stands with its own attacks. Its Armor
Class, its Hit Points, its saves and its actions stay its own, with the body’s three scores. Whoever’s body it is has a turn with
nothing in it.

**What gets at it.** Nothing but Turn Undead. A blow or a spell at the ghost is refused with the reason, and one at the body is the body’s.

**Getting out.** *Leave the body* is a Bonus Action. A body that is down at 0 Hit Points has the ghost out at once, on the nearest free
square. So does the ghost’s own end. The one it was in cannot be possessed by it again for 24 hours.

Picks:

- 1694: as the ghost walks the body away, nobody on the body’s own side strikes at it with an Opportunity Attack. It is their friend’s back.
- 1695: a body that is Paralyzed, Petrified, Stunned or Unconscious does nothing for the ghost, whose only way on is out. The book gives
  the ghost control of the body, and such a body cannot move.
- 1696: what the ghost shows of itself or goes away by (Horrific Visage, Etherealness) waits until it has left: nobody sees it in there.
- 1697: the possession goes on after the fight, as the book sets no end to it. The narrator is told that somebody is inside them and has
  their body, and the next fight begins with the ghost in there.
- 1698: a body knocked out at 1 Hit Point has not dropped to 0, so the ghost stays until its own turn and comes out then.
- 1699: the people the app plays count the body among their enemies, as with a Dominated friend (R163), and strike only to knock it out,
  never to kill. The ghost the app plays tries to possess somebody before it strikes.

Not done: Dispel Evil and Good and Hallow, which put a possession to an end or keep it off; and a Ghost’s way through walls and people.

Code: `src/shared/rulebook-possess.ts`, `src/server/rulebook/possess.ts`, `Act.seizes` in `src/shared/rulebook-acts.ts`, `Inside.has` in
`src/shared/rulebook-board.ts`. Tests: `tests/unit/rulebook-possess.test.ts` (20), `tests/e2e/13-rulebook-forms.spec.ts` (desk and phone,
with a Werewolf’s change of shape). With the stand-in only.

## R277. Three hags cast together

Coven Magic is a Trait, and the app read none of it. The book, in the same words for the Green Hag, the Night Hag and the Sea Hag:

- “While within 30 feet of at least two hag allies, the hag can cast one of the following spells, requiring no Material components,
  using the spell’s normal casting time, and using Intelligence as the spellcasting ability”
- “The hag must finish a Long Rest before using this trait to cast that spell again.”

**On the sheet.** *Augury*, *Find Familiar*, *Identify*, *Locate Object*, *Scrying* and *Unseen Servant* stand among her spells, once a day each,
with Intelligence and the save DC the book prints. They ask for no component but a voice and a hand, whatever R267 asks of her others.

**In play** the Cast screen says why one of them waits: two other hags have to be there. In a fight they are on her side and within 30 feet
on the map.

Picks:

- 1700: outside a fight the hags who are in the scene with her count as her allies, and no feet are counted.
- 1701: a hag who is down counts, and a dead one does not. The book asks only that they are near.

Code: `src/shared/rulebook-coven.ts`, `src/server/rulebook/coven.ts`, `SheetSpell.coven`. Tests: `tests/unit/rulebook-coven.test.ts` (9).

## R278. A Frost Giant’s War Cry

The book: “The giant or one creature of its choice that can see or hear it gains 16 (2d10 + 5) Temporary Hit Points and has Advantage on
attack rolls until the start of the giant’s next turn.”

*War Cry* is a button among the giant’s features, a Bonus Action with its Recharge, and asks whom it is for. The one it is for has a card
until the giant’s next turn begins, and every attack roll of theirs says what gives it Advantage. The Temporary Hit Points stay after that.
A giant the app plays gives it to whoever on its side strikes hardest and has a turn to come.

Picks:

- 1702: where somebody has Temporary Hit Points already, the app keeps the larger number, as it does everywhere else.
- 1703: only whoever can neither hear nor see the giant is refused. Magical silence and the Deafened condition keep the sound from them.
- 1704: it is for a fight, since a turn has to begin for it to end.

Code: `src/shared/rulebook-cries.ts`, `src/server/rulebook/cries.ts`. Tests: `tests/unit/rulebook-cries.test.ts` (8).

## R279. A Dryad’s Tree Stride

The book: “If within 5 feet of a Large or bigger tree, the dryad teleports to an unoccupied space within 5 feet of a second Large or bigger
tree that is within 60 feet of the previous tree.”

The map shows the squares she can come out on once *Tree Stride* is pressed: those beside a second tree no farther than 60 feet from the one
she stands by. She gives nobody an opening by it. A dryad the app plays steps so to get at somebody her feet would not reach. Whatever sends
somebody elsewhere on the map and is used from *Features* closes that list by itself, so the map can be pressed at once.

Picks:

- 1705: every tree of a ground in the open counts as a Large one. What fills a square under the earth is a statue or a stair, and no tree.
- 1706: she need not see where she comes out, as the book asks for no sight here and does elsewhere.
- 1707: where a fight has no map, the story says where the trees stand, and the Bonus Action is spent.

Code: `Blink.trees` in `src/shared/rulebook-board.ts`, `src/server/rulebook/rushes.ts`. Tests: `tests/unit/rulebook-rushes.test.ts`.

## R280. What is dropped, and the Fear that has people run

Three rules make somebody let go of what they hold:

- Fear: “Each creature in a 30-foot Cone must succeed on a Wisdom saving throw or drop whatever it is holding and have the Frightened
  condition for the duration.”
- Command: “The target drops whatever it is holding and then ends its turn.”
- Unconscious: “You have the Incapacitated and Prone conditions, and you drop whatever you’re holding.”

**What falls** is the weapon they fight with and a light in their hand. The line says so, the map has a mark where the weapon lies, and a
torch burns on where it fell. Until they have it again, every attack with it is refused with the reason. On their own turn an attack made
within 5 feet of it picks it up first, and so does *Pick up the …* among their things, which costs nothing. A companion or an enemy whose
weapon lies somewhere else goes back for it.

**Fear itself**: “A Frightened creature takes the Dash action and moves away from you by the safest route on each of its turns unless there
is nowhere to move.” Whoever the app plays does that by itself, and the player’s own character finds every other action refused, with their
Bonus Action and their Reaction left. “If the creature ends its turn in a space where it doesn’t have line of sight to you, the creature makes a
Wisdom saving throw. On a successful save, the spell ends on that creature.” The app makes that saving throw as the turn passes, and no other.
Eyebite’s Panicked runs the same way, and is left its Bonus Action too: “by the safest and shortest route available”.

Picks:

- 1708: the weapon in hand is the one they last struck with in the fight, and a second one when both are Light and both have struck. Before
  they struck at all it is the first weapon on their sheet. Somebody whose hands are empty drops nothing more.
- 1709: a shield stays on the arm it is strapped to, and a holy symbol, a pouch and whoever they have hold of are not dropped.
- 1710: picking it up is the one thing a turn lets everybody do beside their action, and the app does not count such things, so it costs nothing.
- 1711: only whoever dropped it picks it up. When the fight is over everybody has their things again.
- 1712: somebody whom no fear can touch still drops what they hold when the saving throw fails: the book has both by the one save.
- 1713: the safest route is one that gives nobody an opening, as long as it gets them at least half as far as the farthest one would.
- 1714: out of line of sight means that something solid, fog or the dark is between the two. With no map nobody gets out of sight, and the
  spell lasts as long as it is held.
- 1715: somebody the app plays runs and does no more, and leaves their Bonus Action alone.
- 1716: the dead let go of nothing that the app says: nobody is going to need it in this fight.
- 1717: things are dropped in a fight alone. Outside one the story says what becomes of them.

Code: `src/shared/rulebook-drops.ts`, `src/server/rulebook/drops.ts`, the Given `dropped`, `MapView.fallen`, `limpDrops` where a line is written
(`src/server/rulebook/dice.ts`). Tests: `tests/unit/rulebook-drops.test.ts` (17).

## R281. A heart laid open, and a horror that ends out of sight

- A Sprite’s Heart Sight: “*Charisma Saving Throw:* DC 10, one creature within 5 feet the sprite can see (Celestials, Fiends, and Undead
  automatically fail the save).” “The sprite knows the target’s emotions and alignment.”
- A Nalfeshnee’s Horror Nimbus: “*Failure:* 28 (8d6) Psychic damage, and the target has the Frightened condition for 1 minute, until it takes
  damage, or until it ends its turn with the nalfeshnee out of line of sight.”
- A Vrock’s Stunning Screech: “each creature in a 20-foot Emanation originating from the vrock (demons succeed automatically).”

Each is now played whole. The kinds that fail do so without a roll, and a demon succeeds without one. A turn that ends out of the
nalfeshnee’s sight (pick 1714) ends the fear with no saving throw, and somebody who withstood it is left alone by it for a day.

Picks:

- 1718: what the sprite finds out is told by the story. The sheet of somebody in a story has no alignment to read out.
- 1719: a demon is a Fiend whose heading in the book says so. It is kept on the sheet when the stat block is taken, and goes when somebody
  gives the sheet another kind.

Code: `ActWho.fails`, `ActWho.demons` and `Act.learns` in `src/shared/rulebook-acts.ts`, `Given.hides`, `Sheet.demon`. Tests:
`tests/unit/rulebook-hearts.test.ts`.

## R282. A Commoner’s Training

The book: “The commoner has proficiency in one skill of the GM’s choice and has Advantage whenever it makes an ability check using that
skill.”

The choice stays a choice. Filling a sheet from the Commoner says to tick the one skill, and from then on every check with it has
Advantage and says why.

Picks:

- 1720: of several skills ticked on such a sheet, the first in the book’s list is the one of the trait, which is for one skill only.
- 1721: until a skill is ticked there is none, and the app picks none by itself.

Code: `trainedIn` in `src/shared/rulebook-traits.ts`, `traitRolls` in `src/server/rulebook/tilts.ts`. Tests: `tests/unit/rulebook-hearts.test.ts`.
With the stand-in only, all of R277 to R282.

## R283. Dispel Evil and Good

The book: “For the duration, Celestials, Elementals, Fey, Fiends, and Undead have Disadvantage on attack rolls against you. You can end the
spell early by using either of the following special functions.”

While somebody holds the spell, every attack roll of such a creature against them has Disadvantage and says why, by hand or with a spell.
Nobody beside them is covered. Among their features stand *Break Enchantment* and *Dismissal*, a Magic action each, and each offers only
those it can be for.

- *Break Enchantment* is for somebody they touch, and for themselves: “The target is no longer possessed, Charmed, or Frightened by such
  creatures.” A ghost it drives out stands beside the body again, as at the end of its own Possession (R276).
- *Dismissal* is for such a creature they can see within 5 feet. It makes a Charisma saving throw against the DC the spell was cast with, and
  one that fails is out of the fight.

The app’s own casters use both: they free a friend, and send home whoever would hurt most.

Picks:

- 1722: a function ends the spell whatever comes of it, a saving throw that succeeds among it.
- 1723: a creature sent home is taken out of the scene and the fight as one that left. The app does not know who is on their home plane
  already, so whoever fails goes.
- 1724: that saving throw is one against a spell, so a creature with Magic Resistance has Advantage on it.
- 1725: kinds are read off the sheet (R129). Somebody of no kind is a Humanoid and is not one of the five.

Code: `src/shared/rulebook-dismiss.ts`, `src/server/rulebook/dismiss.ts`. Tests: `tests/unit/rulebook-dismiss.test.ts`.

## R284. Deep water, and a fight under it

Until now the maps knew water that is waded through (R259). Now a square can be water over everybody’s head, and a map can be under water
whole.

**What swimming costs.** “While you’re swimming, each foot of movement costs 1 extra foot (2 extra feet in Difficult Terrain). You ignore
this extra cost if you have a Swim Speed and use it to swim.” The way on the map counts it square by square. A Swim Speed is on the sheet: a
stat block brings its own, *Swim Speed* takes one by hand, and a Ranger’s Roving, a Warlock’s Gift of the Depths, Freedom of Movement and
Alter Self give one as fast as the Speed. Whoever swims faster than they walk goes as far on land as they walk, and the other way round.

**Weapons.** “When making a melee attack roll with a weapon underwater, a creature that lacks a Swim Speed has Disadvantage on the attack
roll unless the weapon deals Piercing damage.” Of a shot or a throw: “the attack roll has Disadvantage against a target within normal
range.” The map says so before the roll, and the roll says it among its reasons. Past the normal range it “automatically misses”, so the app
refuses the shot and says why.

**Fire.** “Anything underwater has Resistance to Fire damage (explained in “Damage and Healing”).” It counts with every hit, spell and burn.
Steam is an exception the stat blocks name themselves: “Being underwater doesn’t grant Resistance to this Fire damage.” Whoever burns and goes
under burns no longer, by the book’s “The fire also goes out if it is doused, submerged, or suffocated.”

**Breath.** “A creature can hold its breath for a number of minutes equal to 1 plus its Constitution modifier (minimum of 30 seconds) before
suffocation begins.” On a map that is under water whole, whoever breathes air holds their breath from the end of their first turn, and a line
says for how long. Once it has run out each of their turns ends with a level of Exhaustion, and all of those go when they can breathe again.
A shark and its like hold theirs out of the water.

**The sea’s own rushes.** A Sahuagin Warrior’s Aquatic Charge swims straight at somebody, through deep water only. A Giant Seahorse’s Bubble
Dash swims half its Swim Speed with no Opportunity Attacks, and the small one’s the whole of it for its action.

**Maps.** Two ready ones, a shore and one under water. A fight at a lake, on a beach or at a pier begins on the first and one on the sea
floor on the second, and a map drawn from the story’s words knows both. In the editor *Deep water* is a tool beside *Water*, and a tick puts
the whole map under. Every map drawn before this plays as it did.

Picks:

- 1726: who is under water is asked of whoever attacks, not of whom they strike: the book says “with a weapon underwater”, and the weapon is
  where its bearer is.
- 1727: a shot that could only miss is refused, and costs neither the action nor the arrow.
- 1728: breath counts only on a map that is under water whole. In deep water with air over it swimmers come up for air.
- 1729: fists, claws, teeth and spells are no weapons, and the water drags none of them.
- 1730: whoever breathes only water holds its breath on land by the same rule, turned round, and begins a fight in deep water where the map has
  some.
- 1731: whoever takes no Exhaustion needs no air.
- 1732: a breath of ten minutes or more, as a crocodile’s, outlasts every fight and is not counted.
- 1733: water that fills a whole side of a map is a lake or the sea and does not run, for a Vampire that running water hurts (R275).
- 1734: what was only told in the story puts no fight under water. The place, or what the fight is called, has to say so.
- 1735: without a map nobody is under water, and the two rushes through water are refused there.
- 1736: somebody is in deep water once every square they take up is, and nobody who flies over it is.
- 1737: rough water stays with whoever tells the story: “At the GM’s option, moving any distance in rough water might require a successful
  DC 15 Strength (Athletics) check.” The narrator can ask for one, and the map never does.

Code: `src/shared/rulebook-water.ts`, `src/shared/rulebook-map.ts`, `src/server/rulebook/water.ts`, `src/shared/rulebook-rushes.ts`. Tests:
`tests/unit/rulebook-water.test.ts`, `tests/unit/rulebook-rushes.test.ts`, `tests/e2e/13-rulebook-water.spec.ts`.

## R285. Alter Self and Water Breathing

*Alter Self* asks for its option as it is cast, and the app plays each.

- *Aquatic Adaptation*: “You can breathe underwater and gain a Swim Speed equal to your Speed.”
- *Claws*, *Fangs*, *Horns* and *Hooves*: “it deals 1d6 damage of the type in parentheses instead of dealing the normal damage for your Unarmed
  Strike, and you use your spellcasting ability modifier for the attack and damage rolls rather than using Strength.” The Unarmed Strike on
  the sheet is that one for as long as it lasts.
- *Change Appearance*: how they look is the player’s to tell, and “none of your statistics change”.

While it lasts *Another form* stands among the caster’s features: “you can take a Magic action to replace the option you chose with a different
one.”

*Water Breathing* is for up to ten people, for a day, and nobody holds their breath under water while they have it. “Affected creatures also
retain their normal mode of respiration.”

Picks:

- 1738: claws for fangs is the same option and not a different one, so *Another form* does not offer it. Change Appearance can be taken again,
  as its own words say.
- 1739: with Alter Self on them the Unarmed Strike always uses what they grew.

Code: `src/shared/rulebook-alter.ts`, `src/shared/rulebook-gills.ts`, `src/server/rulebook/alter.ts`. Tests: `tests/unit/rulebook-alter.test.ts`.
With the stand-in only, all of R283 to R285.

## R286. A Roc’s Swoop, and a fall into deep water

“If the roc has a creature Grappled, the roc flies up to half its Fly Speed without provoking Opportunity Attacks and drops that creature.”
*Swoop* is a button among the roc’s features, a Bonus Action with its Recharge. It asks whom they drop and from how high, and says what each
height would do. The roc stays up there. Whoever it lets go of falls by R236’s rule.

A roc the app plays strikes first, and then lets go of somebody from as high as it gets.

**A fall that ends in deep water.** “A creature that falls into water or another liquid can use its Reaction to make a DC 15 Strength
(Athletics) or Dexterity (Acrobatics) check to hit the surface head or feet first.” If it succeeds, “any damage resulting from the fall is
halved.” That goes for every fall on a map, not for a roc’s alone.

Picks:

- 1740: the roc goes straight up with them, in steps of 10 feet, and lets go over the square they were on.
- 1741: whoever has wings stays up in the air when let go of, and whoever a spell has floating floats.
- 1742: the check for a dive is made without being asked for, by whoever has a Reaction left and can act. They could lose nothing by it but
  the Reaction. Shallow water breaks no fall.

Code: `src/shared/rulebook-rushes.ts`, `src/server/rulebook/rushes.ts`, `settleFalls` in `src/server/rulebook/height.ts`. Tests:
`tests/unit/rulebook-swoop.test.ts`.

## R287. Ink, and an Aboleth’s slime

**Ink Cloud.** A Giant Octopus’s is for when it “takes damage while underwater”, and a small Octopus’s for when “A creature ends its turn
within 5 feet of the octopus while underwater.” It “releases ink that fills a 10-foot Cube centered on itself, and the octopus moves up to its
Swim Speed.” The cloud is an area on the map, Heavily Obscured for a minute, and it hides only who is under water.

An octopus the app plays lets it out at the first harm and is off. The player’s own is asked when a blow or a spell has done its harm, as with
every Reaction of that kind, and says whether it goes or stays. The small one is pressed among its features, right after the turn it answers.

**Toxic Ink.** A Kraken’s Legendary Action, for “each creature in a 15-foot Emanation originating from the kraken while it is underwater”:
Blinded and Poisoned until the end of its next turn. It is off as soon as somebody failed.

**Mucus Cloud.** An Aboleth’s slime reaches whoever is within 5 feet of it under water as its turn ends. “The target is cursed. Until the
curse ends, the target’s skin becomes slimy, the target can breathe air and water, and it can’t regain Hit Points unless it is underwater.”
No healing and no rest gives Hit Points back to whoever has it, unless they are in deep water, and the app says why. Remove Curse ends it.
*Ten minutes dry* is a button among their features for the rest of it: “the creature takes 6 (1d12) Acid damage at the end of every 10 minutes
unless moisture is applied to its skin before those minutes have passed.”

Picks:

- 1743: an octopus or a Kraken the app plays swims as far from everybody it fights as its Swim Speed goes, through deep water only, and takes
  along whom it holds. The player says only whether their own octopus goes.
- 1744: the ink is as big as the book says and lies where the octopus was. A strong current that scatters it stays with the story.
- 1745: the Reaction is offered for a blow or a spell, and not for harm that an area does by itself.
- 1746: the Kraken’s move is printed under what becomes of whoever fails, so with nobody failing it stays where it is.
- 1747: the slime is on everybody within 5 feet, the Aboleth’s own side too, and on nobody twice.
- 1748: whether anybody kept their skin wet is the story’s to say, so the ten minutes are pressed, and never in a fight.
- 1749: outside a fight the app counts nobody as under water, so no rest heals them until the curse is lifted.

Code: `src/shared/rulebook-ink.ts`, `src/server/rulebook/ink.ts`, `src/server/rulebook/slime.ts`, `src/shared/rulebook-curses.ts`. Tests:
`tests/unit/rulebook-ink.test.ts`, `tests/unit/rulebook-slime.test.ts`, `tests/unit/rulebook-legendary-acts.test.ts`.

## R288. What no spell gets past

- **A Rakshasa’s Greater Magic Resistance**: “The rakshasa automatically succeeds on saving throws against spells and other magical effects,
  and the attack rolls of spells automatically miss it.” Its saving throws against spells succeed with no die thrown, and a spell’s attack
  roll misses it, a 20 too. It stands among the features of a sheet, so a world’s own creature can have it.
- **A Tarrasque’s Reflective Carapace**: “If the tarrasque is targeted by a *Magic Missile* spell or a spell that requires a ranged attack
  roll, roll 1d6.” On 1 to 5 nothing of the spell touches it, not even what a miss would do. On a 6 it “reflects the spell, turning the caster
  into the target.”
- **A golem’s Immutable Form**: “The golem can’t shape-shift.” It succeeds against *Polymorph* and *True Polymorph* without a roll.

Casters the app plays know all three, and cast something else.

Picks:

- 1750: one d6 for a whole casting. Every dart or ray at the Tarrasque goes the way that die says.
- 1751: the attack roll at a Rakshasa is thrown and shown, as a miss.
- 1752: a trait goes before what a condition does to a saving throw: a Paralyzed Rakshasa still succeeds against a spell.
- 1753: a Rakshasa that wants a spell on it, from its own side, lets it happen.
- 1754: “other magical effects” are counted here as they are for Magic Resistance: spells.

Not done: what *Polymorph* makes of somebody came with R289; the burst of an *Ice Knife* beside a
Tarrasque it was thrown at; and that no spell finds out a Rakshasa’s thoughts or its kind, which stays with the story.

Code: `greater-magic-resistance` in `src/shared/rulebook-features.ts`, `succeeds` in `src/shared/rulebook-play.ts`, `reflects` and `fixed` in
`src/shared/rulebook-traits.ts`, `src/server/rulebook/cast.ts`. Tests: `tests/unit/rulebook-spellproof.test.ts`,
`tests/e2e/13-rulebook-ink.spec.ts` for all three. With the stand-in only, all of R286 to R288.

## R289. Polymorph and True Polymorph

Both asked their saving throw and left the rest to the story. Now the app plays what they make of somebody.

- *Polymorph* (level 4): “The target must succeed on a Wisdom saving throw or shape-shift into a Beast form for the duration.” The form is any
  Beast of the book “that has a Challenge Rating equal to or less than the target’s (or the target’s level if it doesn’t have a Challenge
  Rating).” Both casting forms list them with their Challenge Ratings, and leave out those that are too mighty for whoever is picked.
- From then on they have the Beast’s numbers, attacks, senses, Speeds and immunities, and its size on the map, and “retains its alignment,
  personality, creature type, Hit Points, and Hit Point Dice.” What they wear and carry does nothing for them: “The target’s gear melds into the
  new form.” And “it can’t speak or cast spells.” A spell they hold already they can still hold, and let go of.
- “The target gains a number of Temporary Hit Points equal to the Hit Points of the Beast form.” Once they are gone the spell is over, what
  was left of that blow is on their own Hit Points, and with nobody under it its caster holds it no longer. Should it end before that,
  “These Temporary Hit Points vanish if any remain when the spell ends.”
- *True Polymorph* (level 9) makes any creature of the book of them, within the same limit. It goes on with no Temporary Hit Points left, and
  “if you maintain Concentration on this spell for the full duration, the spell lasts until dispelled.” It is then in no one’s head, and goes
  over fights, scenes and days until *Dispel Magic* ends it.
- A friend is willing and makes no saving throw. Whoever dies has their own shape again. The narrator is told what they are now, and that they
  know who their friends are.
- What keeps a condition off them is the form’s own: somebody Poisoned who becomes a golem is not, for as long as they are one.

Picks:

- 1755: the forms are the creatures the book gives a stat block, with no swarm among them, since a swarm is no single creature.
- 1756: Temporary Hit Points they had already stay when they are the more, since “Temporary Hit Points can’t be added together”; the shape then ends
  when those are gone.
- 1757: Temporary Hit Points that somebody else gave them later are not the spell’s, and stay when it ends.
- 1758: whoever has neither a Challenge Rating nor a level on their sheet counts as 0, as a commoner does.
- 1759: their own traits and features rest while they are something else, as a Druid’s do not in Wild Shape.

Code: `src/shared/rulebook-polymorph.ts` (what each spell keeps, and the sheet it makes), `src/server/rulebook/reshape.ts`,
`src/server/rulebook/creatures.ts`, `madeSheet` in `src/server/rulebook/curses.ts`, `src/web/rulebook/SpellChoice.tsx`. Tests:
`tests/unit/rulebook-polymorph.test.ts`.

## R290. Who the app plays, and Polymorph

- A companion or an enemy with *Polymorph* or *True Polymorph* weighs two uses of it: the mightiest form a friend of theirs can have, when its
  Temporary Hit Points and its blows are worth more than what the friend does now, and a harmless one for the worst of several enemies.
- Whomever somebody of a side has made harmless, the rest of that side lets be, for as long as there is anybody else to go for: a blow would
  only bring back what it was. Whom the player points out they still go for.

Picks:

- 1760: they give nobody a form that hardly walks, a whale on a meadow, and use neither under water.
- 1761: with one enemy left nobody makes a goat of it. It would only be waited for.

Code: `src/server/rulebook/shapehelps.ts`. Tests: `tests/unit/rulebook-spell-helps.test.ts`.

## R291. Shapechange, Animal Shapes, and room on the map

- *Shapechange* (level 9) is for its caster alone: any creature of the book of a Challenge Rating no higher than theirs or their level, but “it
  can’t be a Construct or an Undead.” They keep their Intelligence, Wisdom and Charisma, their proficiencies, their speech and their spells.
  *Another shape*, under *Features*, is the Magic action that gives them a different form, and the Temporary Hit Points of the first are all
  there are.
- *Animal Shapes* (level 8) is for as many as are willing, a form for each: “a Large or smaller Beast of your choice that has a Challenge Rating
  of 4 or lower.” It asks for no Concentration and lasts a day. Its caster changes them again with *Another shape*, and each of them ends it for
  themselves with a Bonus Action, *Own shape again*.
- A creature of the book that casts *Shapechange* does it by its stat block: “Beast or Humanoid form only, no Temporary Hit Points gained from
  the spell, and no Concentration or Temporary Hit Points required to maintain the spell”. That is a Deva, a Couatl and every metallic dragon.
- Whoever is another size now takes up as much of the map: these four, Wild Shape, *Enlarge/Reduce* and a Goliath’s Large Form. They grow where
  they stand or within 5 feet of it, and keep the space they had where there is no room, until there is. That goes past pick 805, which read a size only once.

Picks:

- 1762: *Another shape* gives all whom it is used on at once the same form. Another form for another of them is another Magic action.
- 1763: a golem is given no form by these two either.
- 1764: what a caster of *Shapechange* wears and carries changes with them. “you determine whether your equipment drops to the ground or changes
  in size and shape to fit the new form”, and the app takes the second.
- 1765: nobody the app plays casts these two.
- 1766: the book does not say what becomes of somebody who grows where there is no room. They have the new size in everything but the space
  they stand in.

Not done: *True Polymorph* on an object, or that makes an object of somebody, which stays with the story; the spells in the stat block of a
form, which nobody casts; and *Gaseous Form*, which the app does not play yet.

Code: as in R289, and `roomsNow` in `src/server/rulebook/reshape.ts`. Tests: `tests/unit/rulebook-polymorph.test.ts`.

## R292. A moonbeam shows what somebody is

- *Moonbeam*: “if the creature is shape-shifted (as a result of the *Polymorph* spell, for example), it reverts to its true form and can’t
  shape-shift until it leaves the Cylinder.” Whoever fails its saving throw in another shape loses it, in a line of its own: a spell’s shape, a
  Druid’s Wild Shape, a Werewolf’s or a Vampire’s. Until they are out of the light no feature, action or spell gives them another, and the
  button says why.
- And “You revert to your true form if you die”: a Werewolf that dies as a wolf is a person again.

Pick 1767: somebody who fails it in their own shape loses nothing, and can still change afterwards. The book bars only whoever it has changed
back.

Code: `src/server/rulebook/trueform.ts`. Tests: `tests/unit/rulebook-polymorph.test.ts`. With the stand-in only, all of R289 to R292.
