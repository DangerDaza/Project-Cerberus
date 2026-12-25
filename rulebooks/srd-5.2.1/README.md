# System Reference Document 5.2.1

This folder holds the whole of the System Reference Document 5.2.1: the part
of the fifth edition tabletop rules, as revised in 2024, that its publisher
has released for anyone to use. It is here as data Cerberus can search.

## Credit and licence

This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.

That licence, and not the notice at the top of this repository, is the one that
covers the files in this folder. The rest of Cerberus is not part of the SRD
and is not offered under it.

Cerberus is not made, endorsed or sponsored by Wizards of the Coast.

## What was changed

The words are the SRD's. The form is not:

- The PDF's pages were turned into JSON: sections, paragraphs, lists, tables,
  boxed asides and stat blocks. Page layout, columns, page footers and
  typefaces are gone. Bold and italic are kept as `**bold**` and `*italic*`.
- Words the page breaks across two lines were joined again.
- A table that carries on in the next column or on the next page is one table
  here, with its header kept once.
- The contents pages and the index of stat blocks (pages 2 to 4) are left out,
  because the data has its own way of finding things. They were used to check
  the result instead.
- The tiny "MOD" and "SAVE" labels over each stat block's ability scores are
  left out; the numbers are kept under those names.
- `entries/` reads some of the text a second time into fields (a spell's level
  and school, a creature's hit points and challenge rating, and so on). Every
  such field was read out of the text beside it. Nothing was added from
  anywhere else.

No rule was reworded, corrected or left out.

## What is here

| File | What it holds |
| --- | --- |
| `manifest.json` | What this is, the credit line, the PDF it was made from, and how much there is of everything |
| `sections/*.json` | The book, one file per chapter. Each heading is a section with the blocks of text under it, in the order of the book |
| `entries/spells.json` | 339 spells |
| `entries/creatures.json` | 336 stat blocks: the 330 of "Monsters A–Z" and "Animals", and 6 printed with a spell or a magic item |
| `entries/magic-items.json` | 258 magic items |
| `entries/classes.json` | The 12 classes, each with its one subclass and its features by level |
| `entries/feats.json`, `species.json`, `backgrounds.json` | 17 feats, 9 species, 4 backgrounds |
| `entries/rules.json` | The 155 terms of the rules glossary. Conditions, actions, areas of effect, attitudes and hazards carry their tag |
| `entries/weapons.json`, `armor.json` | The rows of the Weapons and Armor tables |

The shapes are written down in `src/shared/rulebook.ts`.

## How it was made, and how it was checked

It was converted from the publisher's own PDF, `SRD_CC_v5.2.1.pdf` (364 pages,
SHA-256 `8974902d109d6e63672d7c490bde9ccf052410503d9cfa768237154fbc5e3d87`),
by the scripts in `tools/srd`, and from nothing else. The PDF itself is not
kept in this repository; it is at the address in the credit line.

Three checks stand behind it:

1. **Nothing lost, nothing doubled.** Every letter and digit of the PDF's text
   was counted, and every letter and digit of the converted text: 1,045,147 of
   each, the same number of every single character.
2. **The book's own lists agree.** All 150 lines of the PDF's contents page
   lead to a section of that name on that page, and all 330 lines of its index
   of stat blocks lead to a creature of that name on that page.
3. **It reads right.** The tests in `tests/unit/rulebook.test.ts` hold known
   values (what Fireball does, an Aboleth's numbers, the fifteen conditions)
   and rules that must hold everywhere (every creature has six ability scores
   whose modifiers follow from the scores, every table row is as wide as its
   header, every spell can be cast by a class that exists).

## Oddities of the PDF, kept as printed

- **Telekinesis** (page 168): its last paragraph stops in the middle of a
  sentence, after "such as manipulating a simple tool,".
- **Young White Dragon** (page 340): the Intelligence save is printed as "2"
  where the modifier is −2, and the challenge line gives the experience points
  as "2,300 XP" where every other stat block writes "XP 2,300".
- **Avatar of Death** (page 232): its alignment is printed "Neutral evil", with
  a small e.
- Twelve spells print "Component:" where the others print "Components:". The
  label is kept as printed; `entries/spells.json` reads both.
- The Animals chapter has no heading per animal: each stat block's name is its
  only title. So that chapter is a single section, and its animals are found
  through `entries/creatures.json`.
- A table printed across both columns sits where the page had room for it,
  which can be under a later heading than the one that speaks of it. The
  Weapons table, for one, comes after the mastery properties.
