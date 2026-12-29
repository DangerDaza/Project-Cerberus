# R34. Full, read against the rule book a second time

"Full" (R22 to R32 in [rulebook.md](rulebook.md)) was built in one night by
one writer. On 25 December 2026 its code was read against SRD 5.2.1 again by
a reader who had not written it: attacks and damage, Critical Hits, saving
throws, spells and spell slots, Concentration, Death Saving Throws, both
rests, Initiative, and the thirteen features of R31. What `rulebook.md`
already says is simplified on purpose was not counted.

This page lists what was wrong and is mended, what Full still leaves to the
player and had not been written down, and where the book itself leaves the
answer open. Each mend has a test with the book's own words beside it, in
`tests/unit/rulebook-checked.test.ts`.

## Mended

**A roll of the d20**

1. A Halfling's Luck with Advantage or Disadvantage rolled both dice again
   when both came up 1. The book: "you can reroll or replace only one die,
   not both."

**Falling and dying**

2. A Death Saving Throw rolled at the start of a turn in a fight did not
   count a Halfling's Luck, though one asked for from "Hit Points" did. Both
   are now the same roll in one place (`rollDeathSave`).
3. Exhaustion was not taken off a Death Saving Throw. "When you make a D20
   Test, the roll is reduced by 2 times your Exhaustion level", and a saving
   throw is a D20 Test. A 1 and a 20 still go by the die itself:
   "When you roll a 1 on the d20 for a Death Saving Throw, you suffer two
   failures."
4. A melee attacker who chose to knock out someone already knocked out killed
   them instead. The book gives the choice whenever a melee attack "would
   reduce a creature to 0 Hit Points", and someone knocked out has 1.
5. Someone knocked out who spent no Hit Point Die stayed unconscious after a
   Short Rest. The book: "It then starts a Short Rest, at the end of which
   that condition ends on it." R30 had been written from the glossary's
   shorter entry, which leaves that sentence out.
6. A saving throw asked for from "Check" for someone lying unconscious was
   rolled as if they were on their feet. An attack on them and a spell cast
   at them already counted it: "You automatically fail Strength and Dexterity
   saving throws."

**Concentration**

7. A caster hurt by their own new spell made the saving throw for the spell
   that casting had just ended, or none at all if they held nothing. The old
   one is lost "the moment you start casting a spell that requires
   Concentration", so it is the new one that is at stake.
8. "It is already cast: only roll it again" went on working after the
   caster's Concentration on that spell had ended, which gave castings for
   nothing. It is refused now, except for Delayed Blast Fireball, which does
   its work as it ends.
9. Bestow Curse from a level 5 spell slot, and Major Image from a level 4
   one, need no Concentration. Both ended whatever the caster was holding.
   The narrator is told how long they last then (8 hours, 24 hours, or until
   dispelled), not that they hang on anyone's Concentration.

**What is read from a spell's words**

10. Eleven spells ask for their saving throw later than the casting, or from
    somebody else, and the app rolled it at the casting against whoever was
    named: Delayed Blast Fireball, Detect Thoughts, Dispel Evil and Good,
    Dragon's Breath, Forcecage, Holy Aura, Magic Circle, Magic Jar, Power Word
    Stun, Sanctuary, Searing Smite. Casting one now spends the slot and rolls
    nothing; the panel says the saving throw comes later, and "It is already
    cast" rolls it when it does.
11. Three spells dealt the wrong damage, because the reader took a number
    from another part of the text. Conjure Elemental dealt 4d8 where the book
    has 8d8. Storm of Vengeance dealt a later round's 10d6 where the casting
    is 2d6 Thunder on a Constitution saving throw. Earthquake dealt everyone
    the 12d6 of a falling building where the first saving throw is about
    being knocked Prone.
12. Four spells that follow a regular form with a word more or less were not
    read at all, or without their damage: Conjure Fey, Dragon's Breath,
    Freezing Sphere, Spiritual Weapon. Four gained nothing from a higher
    spell slot: Arcane Hand, Spiritual Weapon, Wall of Ice, Wall of Thorns.
13. Acid Arrow did nothing on a miss. The book has it do "half as much of the
    initial damage".

**A sheet started from a class**

14. A Criminal's feat, Alert, adds the Proficiency Bonus to Initiative, and
    the sheet left it out.
15. Three things the sheet leaves to the player were not mentioned in its
    notes, so nobody would have known to add them: what a background's feat
    is, a Monk's Unarmed Strike with its Martial Arts die, and the two scores
    a Barbarian and a Monk raise by 4 at level 20. Each has its line now.

**How long a spell lasts**

16. Twelve spells last longer from a higher spell slot, and the narrator was
    always told the shortest time: Bestow Curse from a level 4 slot lasted "up
    to 1 minute" where the book has 10, Hex from a level 5 one "up to 1 hour"
    where it has 24. The others are Animal Messenger, Dominate Beast, Dominate
    Monster, Dominate Person, Geas, Hunter's Mark, Magic Circle, Major Image,
    Mass Suggestion and Planar Binding. It is told by the slot now, for as long
    as the spell is held. Read out of all 339 spells' own words.

The counts in R26 and R29 were changed to fit: 21 spells with an attack, 54
with a saving throw and damage, 73 with a saving throw only, 7 that heal, and
184 for which the app rolls nothing.

## Left to the player, and not written down before

- Half cover and three-quarters cover also help a Dexterity saving throw. The
  "Cast" panel has no cover; "How the moment leans" stands for it.
- A melee spell attack can knock someone out as a melee weapon can. "Cast"
  does not offer it.
- Someone who comes round is still Prone until they stand up. Nothing in the
  app keeps that.
- The extra attack of the Light property, and a Monk's extra Unarmed Strike.
- Features outside the thirteen that are always on: a Paladin's extra Radiant
  damage from level 11, and the Champion's Survivor from level 18 (healing at
  the start of a turn, and Advantage on Death Saving Throws).
- Speed that a class adds (Barbarian, Monk, Ranger). R22 says that speed on a
  sheet is the species'.
- A spell's second effect. Only its first attack or saving throw is rolled:
  not Ice Knife's burst, Acid Arrow's later damage, what Vampiric Touch gives
  back, Sorcerous Burst's extra dice, or Chromatic Orb's leap.
- Damage written in no regular form, after a saving throw the app does roll:
  Glyph of Warding, Searing Smite. (Delayed Blast Fireball, Guardian of Faith,
  Heat Metal and Prismatic Spray do since R153 to R157 and R167.) Deal it from "Hit Points". Symbol is read
  as its Death glyph.
- A spell that acts when someone walks into its area rolls when it is cast.
  Where nobody is inside yet, use "Only cast it" and later "It is already
  cast".

## Where the book leaves it open

What the app does is a choice here, not a rule. Each is easy to change.

- **Two endings for being knocked out.** The sidebar in "Healing" ends it with
  the Short Rest; the glossary's entry does not mention that. The app follows
  the sidebar, which says more.
- **Damage at 0 Hit Points taken up by Temporary Hit Points.** The book says
  "If you take any damage while you have 0 Hit Points" and does not say
  whether damage that Temporary Hit Points swallow whole counts. The app
  counts only what gets past them, for the failure and for damage that
  reaches the maximum.
- **Healing several people with one spell.** Damage from one spell is rolled
  once for everyone. The book says nothing either way for healing; the app
  rolls it once too.
- **Half of two kinds of damage.** Flame Strike deals two kinds. The app
  halves each and rounds each down, which can come out 1 lower than halving
  the sum.
- **Ties in Initiative.** The people at the table decide. The app has a fixed
  order (R26, item 13).

## Read and found to agree

The order of adjustments, Immunity, Resistance and Vulnerability; Critical
Hits with twice the dice and the modifier once; a 20 that always hits and a 1
that always misses; damage that kills outright; Temporary Hit Points going
first; how Death Saving Throws are counted and reset; all fifteen conditions
on attacks and saving throws; Prone from near and far; close and long range;
cover against an attack; Finesse, Thrown, Versatile and Heavy; the difficulty
of a Concentration saving throw; spell save DC and spell attack; which slot is
spent; Pact Magic; a cantrip's growth; what each rest gives back and who may
take one; the lowest a Hit Point Die can heal; Initiative with surprise and
with conditions; and the thirteen features, each beside its own text.

None of this was played with a real AI. The mends change what the app rolls
and the notes on a sheet, not what the narrator is told to do.
