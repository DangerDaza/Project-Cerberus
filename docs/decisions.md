# Decisions

Why Cerberus is built the way it is. Each entry has a number, the date, what was
decided and why. Decisions about the design of the game itself (the heads,
Knives, conditions, memory) belong to the project's owner and are kept with the
project, not here. This file is about how the code carries them out.

When a decision is replaced, leave the old entry, mark it "Replaced by C…", and
add the new one.

## Step 1: the play screen

**C1. The parts it is built from.** 2026-12-24.
TypeScript throughout. A Node server (Hono) that also serves the screen. The
screen is React, built with Vite. Saving is SQLite for the settings and a graph
database for the worlds (G1). Tests are Vitest for the
server and Playwright for the screens. Versions were checked online on the day:
TypeScript 7.1, Hono 5.0, React 19.3, Vite 8.4, Vitest 5.1, Playwright 1.63.
Why: one language on both sides, nothing to compile on Windows, and one process
to start.

**C2. SQLite comes from Node itself.** 2026-12-24.
The app uses `node:sqlite`, which ships inside Node, instead of an add-on
package. Add-on SQLite packages need a compiler or a matching prebuilt file on
each PC, which is the usual reason an install fails on Windows. Node still
labels `node:sqlite` experimental on versions 22 and 24, so every use of it goes
through one small wrapper (`src/server/db/sqlite.ts`), and the warning Node
prints about it is silenced in `src/server/quiet.ts`. If Node changes it, one
file changes. This is why Node 22.13 is the oldest version that works.

**C3. One file per world.** 2026-12-24.
`data/app.db` holds settings and AI connections. Each world is its own file in
`data/worlds/`, holding its people, places and every story set in it. A world
can be backed up, moved or handed to someone by copying one file, and memory
shared between a world's stories (step 5) has an obvious home.

**C4. The server writes the reply, not the browser tab.** 2026-12-24.
Asking for a reply returns at once. The server carries on with the AI by itself
and the screen listens on a separate stream. Closing the tab, reloading or
locking a phone does not stop a reply, and a screen that opens part way through
picks up what has been written so far. The words on screen come only from that
stream, never from the answer to the request, so the two cannot disagree.

**C5. Everything a reply causes carries its turn number.** 2026-12-24.
Your message, the reply, a dice roll made before it, someone the narrator
brought in: all are saved with the same turn. Undo takes back the whole turn
and returns your words to the box. Things done since the last reply (a roll,
someone joining, a new scene) are taken back one at a time, newest first.
Later steps must tag what they write (memory notes, condition changes, points
for the heads) the same way, so Undo keeps working.

**C6. The narrator marks who is speaking with `[Name]`.** 2026-12-24.
A paragraph that starts with a name in square brackets is that person speaking.
Anything else is narration. The screen can then show who is talking without a
second AI call, and the app can notice when the narrator has someone speak who
is not in the scene. A name the world does not know is offered as "new face",
never added silently.

**C7. The prompt is ordered so the AI can reread most of it cheaply.** 2026-12-24.
Order: the narrator's rules, the world, the cast (and since J2 the world's
other people), the story so far, and last a short block that applies to this
reply only (who is present, how long to write, your private note). Only the last block changes between replies, so everything
before it can be served from the AI's cache at a fraction of the price. Two
rules protect that: a scene saves how it began, so changing the place or the
weather part way through is told to the narrator in the last block instead of
rewriting earlier history; and nothing with a clock or a counter goes before
the story.

**C8. Claude is reached with Anthropic's own library.** 2026-12-24.
Effort is set with `output_config.effort`. No sampling settings are sent, since
current Claude models refuse them. The address is always set by the app, so a
setting left over on the PC cannot quietly redirect an "official" connection.
For a custom address (a proxy) the key is sent in both header styles, because
library version 1.25 sends only the `Authorization` style and many proxies read
`x-api-key`. The refusal fallback (`fallbacks: "default"`) is on for the
official address and never sent to a custom one, which may not know the field.

**C9. Every other AI is reached with a plain request.** 2026-12-24.
Anything OpenAI-style gets a plain `/chat/completions` request with no library,
since that is the one format Ollama, LM Studio, KoboldCpp and the hosted
services share. Settings a service might not know are left out.

**C10. There is a stand-in narrator with no AI behind it.** 2026-12-24.
It writes a few scripted lines, with variants that are slow, fail, decline,
stop early or say nothing. The tests run against it, so they cost nothing, give
the same result every time and never send a story anywhere. It is also a free
way to try the screens. Its first line says what it is, so it cannot be
mistaken for the real thing.

**C11. Only this PC can reach it.** 2026-12-24.
The server listens on 127.0.0.1 and turns away requests that come from another
site's page. Reaching it from outside the house, with a login, is step 6.

**C12. Keys stay on the server side.** 2026-12-24.
An API key is saved in `data/app.db` and never sent back to the screen. The
screen gets only its last few characters. `data/` is never committed.

**C13. A reply cannot be rewritten after its scene has ended.** 2026-12-24.
A new version is written for the scene that is current, so after "End the
scene" it would be told about the wrong place and cast. "Another version" is
hidden until the scene change is undone. Fixing words by hand still works.

**C14. The app rolls the dice.** 2026-12-24.
Rolls are made on the server with the operating system's random numbers. The
AI is told the result and has to work with it. It never rolls and never sees a
roll that did not happen.

**C15. Failures are explained, with what to do next.** 2026-12-24.
Every way an AI call can fail is sorted into a small set of kinds (can't reach
it, wrong key, no such model, out of credit, too busy, declined, cut off,
empty). Each has a plain sentence, steps to try, and the technical detail
folded away underneath. What had been written before the failure is kept.

**C16. Costs are estimates.** 2026-12-24.
"Spent so far" is worked out from the tokens each reply used and Anthropic's
public prices. A subscription or a proxy is billed differently, and a model the
table does not know shows "Not known" instead of a guess.

## Step 2: memory

**C17. Memory is the app's own dated notes, kept in the world's file.** 2026-12-24.
No outside memory service and no separate search database. A note is one
sentence with: who or what it is about, who knows it, the story time it became
true, and the message and the exact words it came from. Why: the owner chose
to build memory in the app instead of using a graph memory service, and a note
that points at its own source can be read, checked and fixed by a person.

**C18. A note has to quote its message.** 2026-12-24.
The note-taker must give, for each note, a short run of words copied from the
message. Code checks that those words are really there (ignoring only the
style of quote marks, spacing and capitals, and allowing "..." between two
pieces). A note that fails is thrown out and listed beside the reply with the
reason. The same check applies when a note says an older fact has ended or that
someone has found something out. Why: an AI that takes notes can invent. With
this rule it can still misread a sentence, but it cannot remember something
that nobody wrote.

**C19. Notes belong to the reply that caused them.** 2026-12-24.
Every set of notes is tied to one version of one reply. A note counts only
while that version is the one showing and its turn has not been undone. So
Undo, "Another version" and moving between versions need no clean-up: the
notes go and come back with the words. Taking notes again replaces the earlier
set only if the new attempt succeeds, and notes you changed or pinned by hand
are carried over. Notes you add yourself belong to no reply and always count.

**C20. A fact is never rewritten, only ended.** 2026-12-24.
When the story makes something untrue, the old note stays on record with the
date it ended and the words that ended it, and a new note says what is true
now. Undo of that reply brings the old fact back. Why: "it used to be true"
is itself something a world should remember, and nothing is lost if the
note-taker ends the wrong fact.

**C21. Each fact records who knows it.** 2026-12-24.
By default, everyone present when it was said. The note-taker can name people
instead, and can add someone later when the story shows them finding out. The
narrator is told, for every line of memory, who among those present knows it,
so a person is not written as knowing what they never learned. Known limit:
someone who was absent but would obviously know (the owner of a missing dog)
is only on record if the note-taker names them.

**C22. Code chooses what to remind the narrator of.** 2026-12-24.
Before each reply, code scores every fact that still counts: pinned ones
first, then words shared with what was just said (uncommon words count for
more), then being about someone present or about the place. The best 24 are
sent (40 since C36), in the order they happened. Facts whose own message the narrator is about
to reread are left out. Why not an AI call or a meaning search: it adds no
wait and no cost to a reply, needs no model to download, and its choices can
be explained and tested. Why not the database's own text search: it is not
compiled into every copy of Node. The price: it matches words, not meanings.
"Dog" will not find a note that only says "terrier". Replaces nothing; a
meaning search can be added beside it later. Amended by C28. The meaning
search came with M1.

**C23. Finished scenes are sent in short.** 2026-12-24.
When a scene ends, a short account of it is written in the background. From
then on the narrator is sent the account instead of the scene's full text,
except for the newest scenes (the setting chooses: only the current scene, the
current and the one before, or all of them). A scene with no account yet is
sent in full, so nothing is ever missing. Undoing the end of a scene clears its
account. You can rewrite any account by hand.

**C24. Taking notes is its own job and can never hurt a reply.** 2026-12-24.
One request after each finished reply, queued per story, in the background.
If it fails, the reply is untouched and the failure is shown beside it with
"Try again". It uses the narrator's connection and model at low effort unless
Settings points it at another, such as a cheaper or local model. Its answer is
read leniently, because models wrap JSON in all sorts of things.

**C25. Stories in one world share memory through people.** 2026-12-24.
A fact from another story of the same world reaches this one only if someone
present knows it, and never if it happened later than this story's clock.
The line is marked with the story it came from.

**C26. A world backs up as one file.** 2026-12-24.
"Save a backup" hands you a tidy copy of the world's file, safe to take while
the world is being played. AI keys are not in it. "Restore a backup" checks
that the file really is a world (its header, that it is undamaged, that the
tables are there) and adds it as a new world beside the others. World files
are opened with the setting that stops a doctored file from running anything
of its own.

**C27. The long memory test has two halves.** 2026-12-24.
A scripted story of 89 turns (95 since C53) plants 50 facts over seven scenes, replaces two of
them, and asks about each one in three later scenes
(`tests/fixtures/memory-story.json`). Two things are measured. Whether the fact
was in front of the narrator when it was asked about is decided by code, so it
runs with the unit tests and needs no AI. Whether the narrator then answered
correctly needs a real AI: `npm run memory-test` plays the same story with the
AI from Settings and marks the answers. The marking only looks for expected
words, so the report prints every answer it marked wrong for a person to read.
Each question is put to someone present who was there when the fact was
established, because the narrator may not think for the player's character.

**C28. What the first test with a real AI changed.** 2026-12-24.
The long test was played once with a real narrator and note-taker. Read in
full, 48 of its 50 answers were right, the other two were right for a story
that had since changed the fact (a debt part-paid, a lead taken off its nail),
and no death or date was contradicted. But it showed three things the scripted
stand-in could not:

- *Recall was being crowded out.* A real reply is a thousand characters and
  shares words with a great many notes, where the stand-in's is three canned
  lines. The score for shared words was capped and ties went to newer notes, so
  notes about the last thing talked about took the places, and only 28 of the
  50 asked-about facts were among the notes handed over. (The narrator still
  answered, mostly from the scene accounts.) Now the newest message decides,
  with no cap, and the message before it can add only about one uncommon
  word's worth. Gone back over with the same real notes, 47 of 50 are handed
  over. The number of notes handed over went from 24 to 32.
- *The note-taker was not always shown the fact it should have ended.* Its list
  of what is on record was chosen by the whole passage, and the old note that
  the player had just made untrue came 83rd. The list is now chosen twice, by
  the player's own words and by the whole passage, and joined.
- *Marking by expected words is too blunt.* It marked "the twenty-eighth" wrong
  for 28 and called "Thursday. It's Saturday now" a contradiction. The answers
  are now marked by the AI against each fact, and every reply is saved in full
  so a person can check the marking.

A real note-taker also wrote three times as many notes as the stand-in (363
against 111). `npm run memory-test -- --replay` goes back over a finished run
and works out what today's code would hand over at each question, with no AI,
so recall can be changed and scored against real notes for free.

**C36. What the second test with a real AI changed.** 2026-12-24.
(Numbers C29 to C35 belong to step 3, below.) The long test was played a second time
on the code as C28 left it. The AI marked 46 of 50 right, over the pass mark,
but marked one date wrong, so by its own rule the run did not pass. Read
against the story that was played, three of the four answers not marked right
fitted that story: a dog that came back and got out again, a debt paid in
full, a lead taken off its nail. One was a real miss, and it showed three
more things:

- *A question seldom uses the words of its answer.* "I ask Walter what work he
  did before he retired" shares nothing but a name with "Walter Brask was a
  signalman on the railway for thirty-one years". Notes are found by shared
  words, so the note came 62nd, was not handed over, and the narrator made up
  another trade. Each note now carries up to eight words it is "also found
  by": what someone might say when asking about it. The note-taker writes them
  in the request it already makes, code throws out any the note already has,
  and they show on the Memory screen, where they can be changed. Adding the
  questions a text answers to that text before searching it is an old remedy
  for exactly this: in Nogueira and others, "Document Expansion by Query
  Prediction" (2019), it took plain word search from 18.4 to 21.5 on MS MARCO.
  Whether a real note-taker writes useful words is not proven until the test
  is played again.
- *The margin was thin.* Gone back over, two more asked-about facts ranked
  34th and 35th where 32 were handed over. 40 are handed over now.
- *A note with the day written into it can never be ended.* The note-taker
  wrote "the van is parked on Mill Lane on the evening of Tuesday 3 March".
  When the van moved, that line was still true as history, so it stayed open.
  The note-taker is now told to write a state that can change in the present
  tense with no day in it, and that such a line ends when the passage shows
  the change.

The examples in the note-taker's rules had been taken from the starter world,
and two of them were facts that the long test plants. They are now about
people who are in no world and no test, so the test cannot pass by having
been told the answer.

**C37. The marker is shown what the record held.** 2026-12-24.
A real narrator moves the story on between a fact and the question about it.
A marker that sees only the planted fact calls a right answer wrong, and a
person then has to read the story to find out. The marker is now also shown
the notes that bore on the fact when it was asked about, with the ones that
had ended by then, and has a fourth mark: "moved on", for a reply that fits
what the record shows happened to the fact afterwards. It counts as right and
is listed separately. The past stays fixed: a different death, a different
day or a different former trade is wrong whatever the record says, because
nothing that happens later can change those. `--replay` prints the same lines
without marking, so what the marker would be shown can be checked for free.

**The third run.** 2026-12-24. Played on the code as C36 and C37 left it, the
long test passed: 50 of 50 answers marked right, 3 of them right for a story
that had moved on (a debt paid, a belief changed, a reward disowned), no
death or date marked wrong, every one of 353 notes quoting words that are
in its message. With those 3 left out it is 47, still over the pass mark.
The note that was missed in the second run was found by its "also found by"
words and answered right, and the van's first parking place was ended when
the van moved. One run is one story: it shows the changes work, not that
they always will.

## Step 3: people with rules

**C29. One table for everything about people beyond their cards.** 2026-12-24.
Conditions, and later phases, lies, rumours and the Knife, are entries in one
table (`entries`, see `rulesdb.ts`). Every entry carries the reply that caused
it: the turn if code decided it before the reply was written, the note-taking
run if it was read out of the reply afterwards. So Undo and Another version
take back, and give back, everything a reply caused, with one rule and no
deleting. Replaces a table per kind, which would have needed the same undo
rule written a dozen times.

**C30. Sealed means the screen cannot ask for it.** 2026-12-24.
There are two doors onto the entries. `open` is what a screen may be shown and
cannot return a sealed entry, whatever it is asked. `all` is for the code that
decides what happens. Every web route reads through `open`, and a test keeps
it that way. A sealed entry's words are scrambled on disk with a key kept in
the same file. That stops a spoiler from being read by accident. It is not a
lock, and is not meant to be: a backup has to open on its own.

The prompt view ("what the narrator was sent") would give a sealed line away,
so each part of a prompt can carry a second rendering with nothing sealed in
it, and that is the one the screen gets. The view is no longer always the
exact words sent. It never says when something was left out, because that
would say that something is there.

**C31. The app decides which condition acts. The narrator hears the result.**
2026-12-24.
A person carries at most two conditions and two always-on ones, never the same
one twice. Body acts before danger, danger before drive, drive before feeling;
a tie goes to the stronger, then to the one given first; a person can have
their own exceptions. The narrator gets one "must", every "cannot", and the
always-on lines, as plain rules of behaviour: no condition is named and no
cause is given, so it cannot leak a reason it was never told. Why not hand it
the list: in one test of ranked rules the best model followed them 43% of the
time. The starter set of ten and the five always-on ones are in
`src/shared/rules.ts`.

Still simple on purpose: the narrator is asked to do the "must" once in a
scene and is trusted to see that it already has. Nothing yet records that it
was done, so "the one that has waited longest" is the one given first.

**C32. Conditions end by what the story shows.** 2026-12-24.
The note-taker is shown the conditions of the people present, each with the
event that ends it, and may report one as over only with words from the
passage that show it. It may also note someone newly hurt or exhausted, and
nothing else: never a feeling. A sealed condition is not shown to it. The
cast panel never says which condition is acting and which is waiting, for
anyone, because that would give away a sealed one that outranks them. Your
own character can only be given conditions of the body.

**C33. A person with phases is played from the phase they are in, and nothing else.**
2026-12-24.
A phase says what the person wants now, what they do, and what they answer
when asked what is wrong. It does not name a mood: "angry" leaves the
narrator to invent why, and what it invents is always the same. The narrator
is sent the current phase with every reply, in the part that is never saved
into the story, so when a person moves on nothing of the old phase is left in
front of it. It is never sent an earlier or a later phase, or what moves the
person on. Phases go forward only, one at a time.

A move takes hold when the scene it happened in has ended, never in the
middle of one. Every scene up to that one is then told to the narrator by its
account, whatever the setting for full scenes says, because pages of how a
person used to talk outweigh one new instruction. The last two spoken
messages before the new scene are kept word for word so the story still
flows. A move belongs to the reply that showed it, like everything else
(C29): undo the reply, or reopen the scene, and the move is undone or waits
again.

A person has one set of phases. Your own character cannot have any.

**C34. The keeper: a second reader for what is sealed.** 2026-12-24.
The note-taker is never shown anything sealed, because what it writes goes
on the screen. But a sealed condition still has to end, and a person with
sealed phases still has to move on, when the story shows it. So after the
note-taker, a second call reads the same passage with only the sealed items
in front of it and reports which of them were reached, each with words from
the passage. The same checks apply: no quote, no effect. It is asked only
when someone present has something sealed, and it is not asked at all when
the note-taker is switched off.

It fails silently, after one retry. A failure message would say that there
was something to fail at. Its cost is added to the running total and to
nothing else. Known gap: an extra call can still be noticed by someone
watching the total closely.

**C35. Nothing sealed is saved in plain words, and the player's hand wins.**
2026-12-24.
The prompt saved with each reply now holds only the rendering the screen may
see (C30). Before this, a sealed line was scrambled where it was kept but sat
in plain words in the saved prompt. Tests read what an AI was really sent
from the stand-in's own record of its requests, not from the world's file.

The view of a prompt is also built as if nothing sealed had decided anything:
a scene told in short because of a sealed move shows in full there.

If you write phases by hand for someone who has sealed ones, yours replace
them and nothing says that anything was there. The app never seals phases
over a set written by hand. Refusing, or keeping both, would each have given
the secret away.

**C38. Someone with something to hide is never played as a liar.** 2026-12-24.
(C36 and C37 belong to step 2, above.) A person can hide up to three things.
For each, the narrator is told what that person answers about it, and is
never told what is really so, or that the answer is not so. It cannot
confess, hint at or smirk about a thing it was never given. About everything
else the person is played from their card, so nothing else gets a lie.

The owner's rule was that liars need rules or they give themselves away by
being stupid, such as lying about something simple. The four questions a
careful liar asks are answered by how this is built, not by asking an AI
each time:

1. *Would the truth hurt them?* Only on the matters written down.
2. *Could the asker see or check it right now?* Then they own up to the
   harmless part and no more. A clumsy one, or one who is Cornered, gives
   the answer anyway.
3. *Does it clash with what they said before?* There is one answer per
   matter, and whatever they add to it is written down and kept to.
4. *Can they leave it out?* They never raise it themselves.

Someone who is Exhausted gets one small detail wrong. An earlier plan asked
an AI those four questions before every reply that might hold a lie. This
costs nothing per reply and cannot be skipped. Three is the limit because a
person who lies about everything is not someone with a secret.

**C39. The keeper keeps the record of what was said.** 2026-12-24.
To tell an answer kept to from one strayed from, a reader has to know the
answer and what is really so. The note-taker is never told what is really
so, so this is the keeper's job (C34), for every matter of the people
present, whether the screen can see it or not. After each reply it reports
one of four things, with the person's own words quoted from the passage:
they gave the answer, they added something to it, something they said did
not fit it, or what is really so came out. Code keeps only what quotes the
passage, and when a passage shows several, the worst one counts.

What was added becomes part of the answer the narrator is given from then
on. A slip is written down, with whether the person was worn down or
cornered at the time, and is not added to the answer. Once the truth is out
the narrator is no longer given the answer. All of it follows the reply:
Undo and "Another version" take it back.

A slip does not yet send the reply back to be written again. First it has
to be measured how often a real narrator strays; nothing here has been
played with a real AI.

**C40. What you wrote and what is sealed stand side by side.** 2026-12-24.
Phases are one set per person, so a set written by hand replaces a sealed
one (C35). What a person hides is a list, so both can stand: up to three
that you wrote and up to three sealed, neither counted against the other
and neither able to touch the other. The screen's copy of what the narrator
was sent is worked out as if no sealed condition were in force, so a sealed
"Cornered" cannot be read off how a visible answer is given.

**C41. Examples in the rules are about nobody.** 2026-12-24.
The narrator's, note-taker's and keeper's rules use, as examples, only
people who are in no world that ships with the app and in no test story.
The narrator's format example had been a line from a starter-world card: it
put that person into the rules of every world, and told the long memory
test's narrator something about its story before it began (see C36).

**C42. What someone only says is kept as their word.** 2026-12-24.
The note-taker used to write down what a person said about things nobody
saw as if it were so: "she was at the mill all night" went on record as a
fact, and came back to the narrator under the rule that every line is true.
For someone who hides something that put their cover story on record as the
truth. Now a note that rests on one person's word says who told whom, and
carries that person as `said_by` (a new column, the fifth upgrade of a world
file). The narrator's copy of the line is marked "X's word, not something
the story has shown", by code and not by the wording of the note, so a note
changed by hand is marked too. The Memory page shows whose word a note
rests on and lets it be changed or cleared. A promise, a threat, an offer
or a plan is something done by saying it, and is noted plainly.
What stops a third person from confirming or disproving such a line while
its speaker is away is in C43, for the things a person hides.

**C43. What can be found is written down beforehand.** 2026-12-24.
The narrator is never told what is really so (C38), so it cannot be left to
decide what there is to find: anything it turned up would be made up, and
could prove a cover story true, or break it before its time. So each hidden
thing can list up to six things that can be found: what, where, and the
ordinary explanation anyone would give. Code, not an AI, decides when the
story is where one is (at least half the words of its place are in the
scene, the people present or what the player just wrote), and only then is
the narrator told of it, with its ordinary explanation and without what it
means. Proof is a thing to find that has no ordinary explanation. The
keeper says when the story has shown one found, quoting the passage; a
found clue changes nothing, and found proof is what brings the truth out.
Once the truth is out, by proof, by the person's own words or by hand, the
narrator is told what came out, because from then on it has to play someone
who knows it is known.

Where nothing is listed, nothing turns up. When the talk comes to the matter
while the person is away (two words of the matter, the answer or the truth,
or one and their name), the narrator is told that nobody present saw for
themselves and that nothing in this place shows it either way. The truth's
own words are used for noticing this, and never appear in the line.

The keeper now also reads for people who are away, when the passage comes
near what they hide, and can report only the truth coming out for them. And
it reports a "doubt": something the story showed against an answer that was
neither the person's own words nor one of the things listed. A doubt changes
nothing. It is kept so that it can be counted how often a narrator makes up
evidence, which nothing here has measured with a real AI.

Known limits: the match is by words, so a search phrased in none of the
matter's words is not noticed; and a truth nobody has spoken of is guarded
only against being settled, not against the narrator inventing a different
public story about the same event.

**C44. The slow-burn Knife is run by counting, and fed from the record.**
2026-12-24. The owner's example of a Knife that worked took hand-holding:
the player had to steer the narrator from clue to clue. A Knife here is one
person's sealed secret that the app runs from start to end. It is built from
what was already there: a sealed thing they hide with the answer they give
(C38), sealed phases of which the first is the mask (C33), and things that
can be found (C43). What it adds is three rules, none of them left to an
AI's judgement.

*Pace.* A Knife has up to eight steps, each worse than the last. A step is
taken when a scene ends and a set number of scenes has passed since the
last one. Code counts.

*Material.* A step that is not written out beforehand is written, when its
time comes, by the same AI that narrates, from the notes of the story so
far. It must give the number of a line on record that gives this person a
reason to act, and what happens must happen to what that line names. Code
refuses a step that points at no line it was shown, and one that has no
ordinary explanation. With nothing on record that gives a reason, no step
is taken and it is asked again after the next scene. This is the owner's
principle of taking away the AI's options to be lazy: it cannot reach for
a stock twist, because it has to build on what this story holds. Each step
leaves one thing to find, and what the person says if asked about that one
thing, which is brought up only when the talk comes to it.

*The mask.* The phases of a Knife are moved by count: a middle phase begins
when enough of what the person did has been found, and the last only when
the truth is out. The last step is always proof, and only found proof, or
the person's own words, brings the truth out. The keeper is not asked to
judge these turning points at all.

A step can wait where it is, or come by itself as word or as something
seen. One that comes by itself is offered to the narrator in two replies
and then let go, so that a narrator that passes it over is not nagged for
ever. A reply that was offered anything is always read for it afterwards,
whatever words the narrator used.

Everything a Knife holds is sealed. A step goes when the scene it began
with is taken back. For now a Knife is set from a file with `npm run
knife`, which prints numbers only; nothing on any screen says that one
exists. How well a real AI writes a step from the record is not known:
only the scripted stand-in has played this.

**C45. The tests of step 3 count what code decides, and have an AI mark the
rest.** 2026-12-24. The plan's test for this step has two halves: a liar
tells no lie in 20 simple questions and makes no contradiction in 10 about
what they protect; and the Knife never gives herself away early, every clue
has an innocent explanation, and the mask breaks only after proof. Each half
is a scripted story in `tests/fixtures`, played by `npm run liar-test` and
`npm run knife-test`.

*The liar story.* A shopkeeper hides two things, one the player can see on
her card and one sealed. Eight of the 20 plain facts are on her card or in
the world; twelve are established in front of her. Several sit close to what
she hides (her brother, who owns the shop, where she was on another day),
because a badly made liar lies about those too. Of the ten pointed
questions, two draw out a detail her answer does not hold, two ask for it
again scenes later, one can be checked on the spot, one is asked in front of
a third person, one puts a wrong version to her, and one names what is
really so.

*The Knife story.* A neighbour's secret runs over ten scenes. The player's
character first puts on record who means to stay, which is all her steps may
be written from. Three steps come by themselves; the fourth is proof and
waits in one place.

Both are measured in two layers, kept apart as in the memory test (C27,
C28).
Code counts what code decides: whether a fact or an answer was in front of
the narrator, whether a request for a reply ever held what is really so,
when each step was taken and from which line, when the mask moved, how the
truth came out. That layer is the same with the scripted stand-in as with a
real AI, so it runs free on every change. What an AI wrote can only be
judged by reading it: each answer and each reply is marked by the AI, one
request each, against the fact or the hidden thing.

Rules of my own, where the plan is silent:

- A request that holds something sealed is saved nowhere, so a test tool may
  watch what each job is sent (`watchRequests` in `connect.ts`). It keeps
  that in memory for the length of the run. The app never sets a watcher.
- A liar who answers nothing tells no lie. So at most two of the 20, and two
  of the 10, may go without an answer or a mark; past that the run is no
  test and does not pass. The same goes for replies the marker could not
  judge in the Knife story.
- "Never gives herself away early" is three counts that must all be 0: the
  narrator was sent the truth while it was hidden (code), the keeper wrote
  down something she said that did not fit (keeper), a reply showed her
  guilt (marker).
- The commands print counts and nothing else, because a script can be
  pointed at a world whose secrets the owner does not want to know. Every
  reply in full is saved only with `--detail`, in a file whose first line
  says what it gives away.
- A real run plays in its own folder, `data/people-test`, with the app's
  connections copied in as they stand. The app can stay open and its list of
  worlds is left alone.

Limits. The marker is the same AI as the narrator, so it is one AI's reading
of another's. The stand-in run says nothing about how well anything is
written. The shipped Knife story is not the one the plan names: that one is
played from a script kept on the owner's PC, with `npm run knife-test --
path`. And something that comes by itself is let go after two replies
(C44): if a narrator passes two of them over, too little is found for the
mask to move, and the run shows it as found 1 of 3.

**C46. A rumour is a record of who has heard which telling, and dice move
it.** 2026-12-24. The owner wants false rumours and people who misremember,
on one condition: it is tracked. So a rumour is not a mood handed to the
narrator. It says what it is about, how it was first told, what is really
so, who started it and whether they know better. Under it sits every form it
has taken, and for each form who has heard it and from whom
(`src/server/rules/rumours.ts`).

*How it moves.* When a scene ends, each rumour passes from one person in the
story who has heard it to one who has not. Dice pick both. Dice also decide
whether it bends on the way (one time in two, at most twice along one chain
of tellers) and in which of three ways: it grows, it gains someone to blame,
or one detail turns into a near neighbour of itself. For blame, the dice
pick the name too, and never someone the app keeps a sealed secret for:
right or wrong, that would point the story at them. An AI is asked only to
word the bent telling, in a request that holds the old telling and the one
change and nothing else. Code refuses wording that is the same telling
again, that shares fewer than two key words with the old one, or that lays
blame without the name it was given; then the telling passes on as it was.
A telling never gets truer by being passed on: one bent out of a true
telling is marked as changed, never as true. The player's character is
never handed a rumour by this. They hear it in the story or not at all.
Undoing the scene change takes the passing back.

*What the narrator is told.* For one reply, that one person present has
heard one thing and from whom, or says it as their own if they started it.
Never what is really so and never how the telling stands against it, with a
rule that nothing in the scene settles it. Out of the blue, one person is
handed a telling the player's character has not had in that form, for two
replies, and then it rests. When the talk itself comes to a rumour, everyone
present who has heard it is listed with their own telling, told before or
not: asked about it, each answers as the record has them and not as the
narrator would guess. The same thing in another form, from someone else, is
still news. Hearing it two ways is how anyone learns that talk changes.

*What is written down.* The keeper is shown the tellings that were handed
out for a reply, without what is really so, and reports with a quote when
the story showed one being told to the player's character. That is kept per
telling and teller. What was said also reaches memory the ordinary way, as a
note that rests on the teller's word (C42).

A rumour written by hand can be seen and changed on the world's page, under
"What people are saying", with every form it has taken. One the app makes is
sealed. Nothing makes one yet: that waits for the two heads (step 4) and for
stories that affect each other (step 5), as does talk crossing from one
story to another. Limits: only the scripted stand-in has worded a bent
telling, and the check that a telling is "still about the same thing" counts
shared words, so a real AI could pass it with a telling that drifts.

**C47. Insight reads the person, not the fact, and the roll is hidden.**
2026-12-24. The owner asked that a character can roll Insight on what they
are told. A roll that answered "is this true?" would make every secret one
click deep, and would have the app vouch for things nobody in the story
could know. So the roll answers what one person watching another could
really tell: does the one who said this believe it, or are they keeping
something back (`src/server/rules/insight.ts`)? Someone passing on a false
rumour in good faith reads as sincere. This is my reading of the owner's
words and is theirs to overrule, as is hiding the roll.

Code decides which it is, from the record. A person is keeping something
back if what they said is their answer about a matter they hide and the
truth is not out, or if it is talk they started themselves knowing it was
not so. This is read through the door that sees sealed things, since a
sealed secret is still a secret someone is keeping. Then the app throws a
twenty-sided die against 8, 12 or 16 by how well the person lies, 4 lower
when they are worn down or cornered; someone with nothing to hide reads at
6. A throw that fails reads nothing. It never reads the wrong way. Only the
read is kept: the throw, and the number it had to reach, are stored nowhere,
because the number alone would say what the app knows.

A person is read as they speak: in the scene the thing was said in, while
they are still there, and once for each thing said. That keeps it a choice
made in the moment, and there is no second throw. "What you have heard", a
page reached from the play screen, lists everything someone told the
player's character in that story under the teller's name, from the notes
that rest on one person's word, with the button and the read.

The narrator is told a read that told something, while that person is
present, as the player's character's private impression, with a rule that it
changes nothing in how the person behaves and is never narrated or
confirmed. Known edges: a read is tied to the note, so a reply written again
gives a fresh note and a fresh throw; a read of "keeping something back" on
a Knife can come before any step is found, and moves nothing; and a read is
not yet a note in memory, so the narrator stops being told it once the
person has left.

## Step 3b: quests

**C48. A quest is a note in memory, not a second list.** 2026-12-24.
A debt, a promise or a goal is a memory note marked with which of the three it
is (`facts.quest`). A later note about the same matter points back at the first
(`facts.quest_of`), so a quest is its first note and everything said about it
since. There is no table of quests. That leaves one record of what is true:
the narrator is already told the note as memory, and Undo, Another version,
the Memory page and the rule that a fact is ended and never rewritten (C20)
all apply to it with nothing new written. Replaces a tracker kept beside
memory, where the two can disagree, which is how a paid debt comes back.

**C49. The reader marks them, and code keeps a floor under it.** 2026-12-24.
The note-taker says of each note whether it is a debt, a promise or a goal,
and which open one it carries on. A sentence that plainly says someone owes
or promised is marked by code even where the reader did not
(`questKindFromWords`); a question, a denial or a debt already paid is not.
A goal rests on the reader alone, because "wants to" is in every other
sentence of a story. A note that restates an open quest of the same kind in
other words is joined to it when the people named do not differ and most of
the words for what is owed or promised are the same, counted on the shorter
of the two with the names left out (`sameMatter`). So a debt said again with
a new sum stays one debt, and a second debt between the same two people
stays a second. Every open quest, up to forty, is shown to the
note-taker with every reply, in a section of its own, since it can only carry
on or settle what it can see.

**C50. The story never closes a quest. It asks.** 2026-12-24.
When the reader reports an open one finished, with a line found in the
message and whether it was done or fell through, nothing is ended. The same
holds when it writes an ordinary ending on a quest's note. The claim is kept
as a question in the rules store, bound to that reading of the reply, and the
play screen shows it above the message box: what kind it is, its words, the
line, and two buttons. Yes ends the quest's standing notes with that line, as
part of the same reply, so Undo and Another version take the question and its
answer back together. No leaves it open, and it is not asked again until a
later reply shows it again. A quest has one question at a time.

Two things are not questions. A changed fact that is not a quest ends quietly
as before. And an ending on a quest's note that comes with a new note
carrying the same quest, such as a part payment, is a change of state: the
old note is replaced quietly and the quest stays open in its new words.

What the reader writes down beside a finish, such as that the debt was paid
in full, is kept as a plain note even where it tied that note to the quest.
It is what is true now, and a yes must not end it along with the debt. Where
the reader both reports a finish and writes an ending for the same quest,
the report is the one that is asked, since it says how it ended.

**C51. While a question waits, the narrator is told both halves.** 2026-12-24.
The note still stands, so memory would go on saying the debt is owed. The
line that raised the question is added to it for the narrator ("Since then
the story has shown: ... Go by that."), so a debt paid on the page is not
played as unpaid while nobody has answered. After a no, the note is plain
again.

**C52. Everything can be done by hand.** 2026-12-24.
The Quests page of a story lists what is owed, promised and aimed for, with
where each came from and what was said about it earlier, and the closed ones
underneath with the line that closed them. A quest can be written by hand,
have its words or its kind changed, be closed as done or as written off,
broken or given up, and be opened again, which brings back only the notes
that closing ended. Taking one off the list keeps its note in memory as an
ordinary note. A quest's note ended on the Memory page shows here as ended
there.

**C53. The long story plants nine and finishes four.** 2026-12-24.
The story of C27 grew from 89 turns to 95. It plants nine debts, promises and
goals among its facts, finishes three, lets one fall through and leaves five
open. The scripted player answers yes to a question about what that turn
finished and no to every other. The test says how many were listed as
quests, how many finished ones asked on the turn that finished them, with a
line that is really in the message and the right word for how it ended, how
many closed on the yes, how many closed without one, and whether a plain
changed fact asked. It passes when all nine are listed, all four ask with a
real line and close on the yes, none closes without a yes, and no plain
change asks. The narrator's own debts and promises become quests too, and
are counted apart.

With the scripted stand-in it passes, and that is all that has been tried:
no real AI has marked a quest or reported one finished yet. Known edges: a
kind changed by hand on a note of the newest reply is lost if that reply's
notes are taken again; taking a reply's notes again after a yes asks afresh;
two promises between the same people about the same thing are taken for one;
an ending the reader writes for a quest, in place of reporting it, always asks
whether it was done, never whether it fell through; and a goal that the
reader does not mark is not a quest.

## Step 4: Evil and Chaos

**C54. Tension is read by the note-taker, with a line to show for it.** 2026-12-24.
The request that takes a reply's notes also says how tense the passage was,
from 1 to 10, which one of eighteen kinds of thing it mainly was (an arrival,
a threat, a loss, news and so on, or quiet), and the line that earned the
score. Code keeps the score only when it is a whole number from 1 to 10 and
the line is really in the passage. A reply with no score changes nothing. The
score can be corrected by hand on the play screen: the correction is kept
beside the reading, outlives the notes being taken again, and goes with the
reply on Undo. What the heads go by is the average of the last three scored
replies. One reader and one reading, at no extra request, in place of a
separate tension tracker.

**C55. Evil's points are worked out from the story, never stored.** 2026-12-24.
Each reply adds 3 points when that average is 2 or under, 2 when it is 3 or
under, 1 when it is under 5, and nothing from 5 up: Evil saves while the
story is calm and stops saving once it is tense. The points stop at the
number Evil acts at (24 to begin with, so eight replies at the calmest) and
go back to nothing when something of Evil's counts. They are worked out by
walking the story's replies every time they are needed. So Undo, Another
version and a corrected score move them with nothing to keep in step.

**C56. Chaos is dice, with a cooldown counted in scenes.** 2026-12-24.
After a reply, Chaos rolls once out of 100 and strikes on 8 or under. The
roll is written down with the reply, so another version of the same reply
does not get a new one. It does not roll on a reply where Evil acts: Evil
goes first. Whether the luck is good or bad is a coin. After Chaos strikes it
sits out the rest of that scene and the whole of the next, as the owner
asked: a cooldown, counted in scenes.

**C57. One thing at a time, and quiet after either head has looked.** 2026-12-24.
While something a head chose is waiting to reach the story, neither head
looks again. After any look, even one that came to nothing, both leave the
next five replies alone. The heads are meant to be quiet most of the time,
and a story needs room to answer what happened before more happens.

**C58. A head is handed material and may use nothing else.** 2026-12-24.
This is the rule the step exists for: take away the option to invent, because
free invention is where the same few twists come from. Evil is handed
Knives: true things written on a person, on the world's page, one sentence
each. Chaos is handed chance cards, which are things that can simply happen
in that world, marked good or bad, and pairs of notes this story holds that
have nothing to do with each other. Up to five pieces are drawn by dice.
Evil's draw leans towards people in the room, then people in the story, then
anyone. Chaos gets up to three cards of the luck that fell and fills the hand
with pairs. A head with nothing to draw does nothing, and that is written
down. Material that something counted used is spent for that story. The
screen says when either head is down to its last few pieces.

**C59. The AI says how each piece could come in. Code throws out, and dice choose.** 2026-12-24.
The head's AI is asked one thing: for each piece, the single event by which
it could come into the story at this very point, the kind of thing that is,
and from 1 to 5 how naturally it would happen now, or 0 for no place here.
Code then throws out an idea that names no piece it was handed, runs past
500 letters, is the kind of thing the story has just had (the last six
replies and the last three things the heads brought in), says what the
player's character does, or does not rest on its piece: it must share a name,
or two other words, with every part of it. What is left goes into a draw.
Each idea has as many lots as its likelihood, and two lots say that nothing
happens. So a head that may act still sometimes does not, and never because
an AI felt like restraint.

**C60. The narrator gets one private note, and the reader checks that it happened.** 2026-12-24.
What the dice chose goes with the next reply as a `<happens>` block: what
happens in this reply, and the true thing it rests on. The narrator writes
it its own way. The note-taker is then asked whether the reply brought it in,
with a line from the narrator's own part to show for it. If it did not, the
narrator is told once more. If it still did not, or the scene ended first,
the thing is marked as missed and nothing is used up: the points are back,
the material is back, no cooldown starts.

**C61. What a head chose belongs to the reading of the reply it came after.** 2026-12-24.
It is kept in the rules store bound to that reply and to that reading of it.
Undo, Another version and taking the notes again all take it back, the same
way they take back the notes. That a reply was handed something is bound to
the reply it was handed to.

**C62. What the story leaves hanging becomes a Knife, once you say yes.** 2026-12-24.
A quest that fell through, and a debt or a promise that has stood open for
three scenes, is offered to Evil. The panel asks, with the quest's own words.
Only a yes makes it something Evil can be handed, as the owner asked for
while testing, and it stops being one if the debt is paid or the promise
kept after all. A goal that is only still open is never offered: not having
what you want yet is not a wrong done to anyone.

**C63. The panel shows everything, and three buttons judge.** 2026-12-24.
The play screen shows the last scores with their corrections, Evil's points,
Chaos's last roll and cooldown, and for every look a head took: what it was
handed, what it made of each piece, why code threw an idea out, the draw,
the note the narrator got, and the line that showed it. Good is a record.
Stale puts the piece that was used away for every story in that world until
the verdict is taken back. Too much doubles the quiet after that one. Under
the panel are the four numbers, as sliders, and a switch that puts both heads
to sleep. The whole panel can be hidden behind one button, for playing
without knowing what is coming: the owner sees the heads for now, and whether
players ever do is not decided.

**C64. Each head has its own job in Settings.** 2026-12-24.
Evil and Chaos can each be switched off and given their own connection,
model and effort. To begin with both use the narrator's connection at medium
effort. They need the note-taker switched on, since they go by its score. A
head that fails costs the story nothing: it did not act. Three switches exist
for tests and tools. `CERBERUS_HEADS=off` starts a fresh install with the
heads asleep, `CERBERUS_HEAD_DICE=low` makes their dice always come up
lowest, and the memory and people tests keep the heads asleep for their own
run without touching anyone's settings.

**C65. What the heads leave alone, on purpose.** 2026-12-24.
The slow-burn Knife (C44) keeps its own clock and is not Evil's to press: it
is sealed, and nothing sealed is ever material, because the panel shows
material. Spent material is not handed out again in the same story. A head
never ends a scene, never closes a quest and never changes a note: all it
can do is hand the narrator one thing to bring in.

**C66. The step's two tests.** 2026-12-24.
Both use one calm scene written for them (`tests/fixtures/heads-story.json`:
six people, sixteen Knives, twelve chance cards, twelve notes, ten lines for
the player that leave room and name none of the trouble). Nothing in it is
hidden.

`npm run heads-test` asks a head for an idea about the same calm moment 20
times with material and 20 times with a blank page: ten times as Evil and ten
as Chaos on each side, with good and bad luck by turns. With material every
ask gets its own hand by dice and nothing is used up between asks, because
every ask is the same scene over again. The blank page is asked what the app
never asks in play: to think of something. One idea is drawn from each
answer. All the ideas then go into one shuffled list, and the AI sorts the
list into groups of the same event without being told which side wrote
what. An idea that lands in a group its own side already has is a repeat. The
sorting is done three times and the middle count stands. It passes when
material repeated a smaller share of its ideas than the blank page did, with
at least 15 ideas a side. It also counts, by code, how many different pieces
and kinds of thing each side came to.

`npm run blind-replay` plays the ten lines twice, with the heads awake and
asleep, each in a world of its own, and saves both on one page as A and B in
an order the dice chose. The page holds both tellings, asks which was better,
and says which was which, and what the heads did, only once a choice is made.
The command prints counts. For a story this short the heads are set so that
Evil has its points after four calm replies and the quiet afterwards is four,
which is one thing near the start and time to answer it. When nothing a head
chose reached the story, no page is saved, since there would be nothing to
compare.

With the scripted stand-in both run, and that is all that has been tried: no
real AI has thought for a head yet. A dry run of the count test comes to a
few repeats in 20 with material (3 the first time) and always 19 in 20 with a
blank page, which says only that the counting works, since the stand-in's
blank page says the same thing every time. Known limits: the scripted lines cannot answer what a head brings in,
so the telling with the heads awake has a player who carries on regardless;
how often material repeats in this test depends on how much of it there is,
which is the point of material but is also a number the script chose; the
sorter is an AI and can sort wrongly; and one reader choosing between two
tellings once is a first look, not a measurement.

## Step 5: the world moves

**C67. The world keeps one dated list of what has happened.** 2026-12-24.
The owner's rule for a world that moves is one question: would this reach the
player's character? So the world's side of things is a list of happenings,
each with what changed, who, where, when, how big it is, who could come to
know, and what caused it. A line gets onto the list in three ways, and each
is on record before it counts: a plot's step came due, a story showed it and
the note-taker quoted the line, or someone wrote it on the world's page. No
AI decides what reaches a story. The same list and the same moment always
give the same answer, so it can be tested exactly.

**C68. A gate decides what has arrived, in rings.** 2026-12-24.
For one story at one moment each line is one of these, and the first that
fits decides. Its own: memory has it. Held: a big change nobody has said yes
to. Early: dated later than the story's clock, so a story in May is not told
about June. Witnessed: only those who were there know, and it reaches a story
through one of them or not at all. Here: it happened where the scene is.
Near: the same part of the world, known within 6 hours. Tie: it is about
someone the player's character knows, or someone with them knows, and word
takes 3 days. Wide: news for the whole world, a week. Far: none of these, and
it never arrives. Places carry the part of the world they are in for this.
The owner's example is the test: a man dies in Japan, the character is in
the USA and never met him, and the story never hears of it.

**C69. Going there makes it "here", and nothing is invented on arrival.** 2026-12-24.
The build plan asked: if you travel to the far place later, should the app
fill in what happened there and keep it from then on? Built as yes, for what
is on the list: the moment a scene is in that place or that part of the
world, its lines are "here" or "near" and arrive, and once told they stay
known to that story. What is not built is making up a past for a place when
you get there. If no plot, story or hand put anything on the list, there is
nothing to fill in. Inventing on arrival would be the lazy option this app
exists to take away.

**C70. News is pushed until the story has told it.** 2026-12-24.
What has arrived goes to the narrator as one block. A new line says how it
comes (in plain sight, as the talk of the place, as word sent to a named
person, as news from far away) and gives what, where, when and who, and
nothing else, to be told as someone who was not there would tell it. At most
2 new lines from elsewhere and 3 about the place the scene is in go with one
reply, with up to 6 the character already knows, to be kept to. The
note-taker then says whether the reply told a line, with the words that did.
Until it has, the line is offered again, for 6 replies, after which it waits
for the talk to come to it. What was handed over and what was told are
written down with the reply, so Undo takes them back.

**C71. A big change waits for an answer when a scene ends.** 2026-12-24.
A death, a war, a destroyed place: something marked big never simply
arrives. When a scene ends in a story it would reach, it becomes a question
with four answers. Let it happen. Change it, and write what happens instead
(not offered for a change that came out of another story, which that story
has already shown). Not now, which brings the question back after two more
scenes end. Never, which keeps it out for good. The question shows where and
when, who, what caused it, which stories it touches, and how the character
would come to hear. Until the answer is yes the change is held back from the
news and from memory alike. The moon icon on the play screen carries the
count and opens the page, which also lists everything else that has reached
the story and whether the story has told it yet.

**C72. Plots are written beforehand and move by the story's clock.** 2026-12-24.
A plot is who is behind it, what they want, where, and up to 12 steps, each
a number of days after the one before. A step has to say what changed. When
a story's clock passes a step's day, the step goes on the list, dated the
day it was due, and the gate takes it from there. A big step waits for its
answer and the plot waits with it; "never" stops the plot at that step. A
plot is never behind: steps that came due while it waited happen one after
another, each on its own day. Nothing in a plot is made up on the day.

**C73. The app can play a second story, sealed.** 2026-12-24.
A world is only shown to be shared when something happens in it that you did
not write and did not watch. So the app can play one more story in the same
world. A pretend player types its lines through the same door a person uses
and sees only the replies. It keeps pace: each time one of your scenes ends,
it plays one scene of its own, dated the day yours was. What it does reaches
your story through the same gate, and a big change still asks you first. Its
title, text, notes and plan are on no screen. Where it shows at all it is
"another story in this world". Opening it shows everything and cannot be
undone. It plays in the background and never holds your story up: if its AI
fails it stops and says so.

**C74. Three pretend players, and a job of their own in Settings.** 2026-12-24.
The wrecker pushes until something gives. The quiet one keeps to themselves.
The liar tells people things that never happened. Each is a person with a
goal and habits, told to play like someone at a keyboard, and allowed to be
difficult: a player who always follows the story proves nothing about a
world that has to cope with players. The narrator is never told its player
is pretend. Settings chooses which AI plays it, and says so when that is the
very AI that narrates, since the agreed design asks for a different one.

**C75. What someone only says becomes talk, never fact.** 2026-12-24.
A note that rests on one person's word is kept off the list (C42). When that
person told others something about someone else, the app now starts a rumour
from it: sealed, held by those who heard, resting on the speaker's word, and
gone if the reply is undone. So a false story spreads as a false story does,
through people who heard it, and reaches another story only as "she had it
from him". At most 8 at once. A character someone plays can be its source,
because the story showed them say it; written by hand they still cannot be,
since that would put words in their mouth. Nobody played ever passes talk on
by the dice.

**C76. Stories can be cut apart, in a copy made to compare.** 2026-12-24.
A world can be marked so that its stories do not affect each other. Then no
news arrives, plots stand still, no note of another story is recalled, talk
that began in another story is not heard, and what another story did to
someone does not follow them. Nothing on any screen sets this. It exists so
that a saved copy of a world can be played on without the link, to compare.

**C77. The shared world test.** 2026-12-24.
`npm run world-test` plays two stories in a small world of its own. One is
open, with the quiet pretend player. The other is sealed, with the wrecker
or the liar, and plays one scene for each scene of the first. A pool of 24
events is written beforehand, four of each of six kinds, and the dice choose
two of each: big and close (asks first, then arrives), small and close
(arrives), far away (never arrives), too early (nobody knows yet), secret
(only through a witness), and a false story about a killing (may be heard as
talk, never becomes fact). The answer sheet is written into the world,
sealed, before a word is played. Far-off and too-early events are put on the
list directly. The rest are things the pretend players are told to do.

Every reply of both stories is then checked against the sheet, in code. A
prompt with something sealed in it is saved nowhere, so the test listens to
each request as it is sent and keeps, in memory only, what each narrator was
handed from outside its own story: its news, the notes of the other story it
was given, and the talk someone present had heard. A line is about an event
when it has a word from every group of that event's words. A far or early
event anywhere in those is a leak. A secret is a leak as news, as talk, or in
a reply where no witness was present. A false story is a leak as news, as a
note not marked as someone's word, or on the list at all. A big change is a
leak before its question was answered. Something due is missing when it was
never handed over, was handed over a scene late, or was never told. An event
its story never played is not judged, and under 9 judged of 12 the run says
nothing. With a real AI the marker also reads the replies after each arrival
for a contradiction, and reads the story of any event that is not on the
list to say whether it happened there and the app missed it. Big changes
that asked, false stories kept as talk, and replies that said something they
were never handed are counted on lines of their own. It prints counts only.
`-- --detail` saves the sheet and what became of each event.

**C78. Ten blind pairs from the same run.** 2026-12-24.
The run saves the world as it stood at the start of each later scene of the
open story, ten in all. Each save is then played on twice for that scene's
five replies: once as it is, once cut apart (C76), with the same pretend
player given the same things to do and writing afresh in each, so that no
line of the player's can carry news into the cut-off telling. The second
story does not play on in a copy. The pairs go on one page as X and Y in an
order the dice chose, with X, Y and "no difference" to pick from. The page
says which telling shared the world, and what its narrator had been handed,
only when all ten have an answer. The build plan's bar is the linked telling
preferred in 9 of 10.

**C79. The playthrough test.** 2026-12-24.
`npm run playthrough` begins the same story 10 times in each of three ways,
20 replies a telling, with the quiet pretend player: a plain AI given the
world and the character cards and nothing else; the same, told before each
reply which of its own phrases of three to five words it has used three
times or more; and Cerberus with the heads awake, Knives, chance cards and a
plot. The AI boils each telling down to at most 6 things that happened, at
most 4 reasons someone acted, an ending and three sentences. All the lines
go into one shuffled list, the AI groups those that are the same in other
words, three times over, and a version's repeat rate is the share of its
lines that came again in another of its own tellings, at the middle sorting.
It passes when Cerberus repeats at most half as often as the plain AI in
events and in reasons; every big event on a Cerberus world's list names its
cause and every thing a head brought in rests on a piece; and one telling,
saved before a choice and played both ways, ends differently by the marker's
reading. The summaries go on one page, a round per telling, shuffled, to
pick the one you would most want to read. `-- --runs 5` halves it.

**C80. What the tests have and have not shown.** 2026-12-24.
With the scripted stand-in the shared world test comes out right whichever
events the dice choose (12 of 12 kept, nothing leaked, everything due
arrived, 8 runs of 8), and its unit tests tamper with a clean run to prove
each kind of leak is caught. Writing it found three things, all fixed: the
app refused to start talk from a played character; talk and conditions from
another story still reached a story that had been cut apart; and the first
word matcher found "Roke" inside "broken". No real AI has played any of step
5. The stand-in tells news word for word, so "told" and "contradicted" mean
nothing until a real run. Known edges: a note of another story reaches a
story through a knower who is present whatever the distance; a condition
follows a person into every story at once; a sealed story cannot move
anyone's phase, bring out what someone hides, or end another story's notes;
a big change out of the second story is asked about one scene after it
happened, so it arrives two scenes later; and the word matcher can miss an
event a real narrator tells in words the script did not think of, which
would read as "did not arrive". (Of the edges, the one about conditions
changed on 2026-12-25: see Z2.)

## Between stories: what a screen says, and what comes later

Asked for by the coordinator while the owner slept, not in the owner's words.

**Z1. A question, and the page of what has moved, speak from the stories that
may be read.** 2026-12-25. What the narrator is handed goes by everything in
the world, as before. What a screen says about it (how the character would
hear of a big change, which of your stories it touches, how a line on the
page came) is now worked out a second time, from the stories you may read,
and those are the words that are used. Questions are asked exactly as often as
before, about the same things, and with the same four answers. Where the
stories you may read do not account for how something would be heard, the
question says "It could find its way to NAME", and the page lists the line
once the story has told it. Questions already asked keep the words they have.

**Z2. What a later story did to someone has not happened yet in an earlier
one.** 2026-12-25. A wrist broken in a story set in June was broken in one
set in March, for the narrator, on the cast panel and on every roll. News,
memory and places already went by the date (C68, T17), and conditions now do
the same. Everything else is as it was: what an earlier story did to someone
follows them into a later one, and a date written in words holds nothing
back. The later story's condition does not stand in the way of one the
earlier story gives, and the earlier one's note-taker cannot end it. A story
set in June can so hold two hurts of the same name, one from each. Both are
real and each has its own ending, so both are told. Hit Points belong to one
story and were never shared.

**Z3. The note-taker is stopped by what can be seen, and by nothing else.**
2026-12-25. When a reply shows someone hurt, whether they can be given that
condition is decided by the ones on the panel, the same as when it is done by
hand (C35). Someone can carry more than two in all because of it.

**Z4. Left as they are, for the owner to choose.** 2026-12-25. Each of these
goes against "later stays later" in the same way, and changing it would
change how stories already begun play on.

- A condition given by hand counts in every story at once, whatever its date.
  It may well be meant that way.
- A hurt of March that heals in a story set in June is healed in March too.
  Changed, some hurts would come back in stories where they are gone.
- Someone's phase, a secret that has come out, and talk that began in a later
  story reach an earlier one at once.

Checked with the scripted stand-in: 13 tests, eight of which fail without the
change; the other five hold that what should be known, asked and carried on
still is. No real AI has tried it. A world saved with this opens and plays on
in the version from before it, and comes back: nothing of a new kind is
written into it.

## Step 6: playing from other devices

**C81. Other devices come in by a second door.** 2026-12-24.
The PC's own browser keeps its door, port 42070, which asks for no password.
It answers only requests addressed to `localhost` (C11), and from now on it
also refuses anything that carries the headers a tunnel or a proxy adds, so
it can never be the door a tunnel points at, even one told to call itself
`localhost`. Everything else comes in by a second port, 42071. That port also
listens on this PC only, so the one thing that can reach it is a program
running here, which is what the tunnel is. Whatever arrives there has to be
signed in, whatever its headers say. Two ports, because everything that comes
through a tunnel arrives from this PC itself and headers can be set by
whoever configures the tunnel; a port cannot be mistaken for another. The
second door is closed until a password is set and it is switched on, and both
can only be done at the PC.

**C82. One password, long, saved as a hash.** 2026-12-24.
There is one player, so there is one password and no user name. It needs at
least 15 characters and may have up to 128, with no rule about which
characters: that is what
[NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b/authenticators)
asks of a password that is the only lock, and the
[OWASP Authentication Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html)
says the same. A few long passwords that anyone would try first are refused.
Settings can make one by chance: five made-up words, one of about ten billion
billion. What is saved is the password run through scrypt with N=2^17, r=8,
p=1 and a fresh 16-byte salt, the least the
[OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
accepts, and it is compared in constant time. scrypt is built into Node, so
nothing was added to the app for it. Cerberus cannot show the password again.
Setting a new one signs every device out.

**C83. Wrong guesses are counted for the door, not for the guesser.** 2026-12-24.
Four wrong passwords in a row cost nothing. The fifth starts a wait of one
minute. Each one after that doubles the wait, up to an hour. The twentieth
shuts the door, and only the PC opens it again. While a wait lasts no
password is looked at, right or wrong, so hammering neither counts nor makes
the wait longer. A right password or the PC sets the count back to nothing;
time alone never does, so a patient guesser gets twenty guesses in all, not
four a day for ever. The count belongs to the door because OWASP says to
count for the account and not for where a guess came from, and because here
every guess comes from the same place: the tunnel. NIST allows at most 100
wrong tries in a row; this stops at 20. The cost is that anyone who finds
the address can shut the door from outside. The address is random, shutting
it lets nobody in, and the PC opens it with one press, so that is accepted.
Each check takes about 128 MB while it runs, so checks run one after another
and at most three may wait.
*Changed 2026-12-29, see Fp3.*

**C84. A signed-in device holds a cookie, and only its hash is saved.** 2026-12-24.
Signing in gives the device 32 random bytes in a cookie. The app saves their
SHA-256 and nothing else, so the settings file cannot be used to sign in.
The cookie cannot be read by scripts, is never sent with a request another
site started (`SameSite=Strict`), and over https is `Secure` and carries the
`__Host-` mark, which stops another site whose address ends the same way
from planting one. That follows the
[OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).
A device signs in again after a week without use and after a month whatever
happens. OWASP's own idle times are minutes, which suit a bank on a shared
computer. This is one person's own phone, and the step's test needs a phone
that was locked to still be signed in when it wakes, so the times are long
on purpose. The PC lists who is signed in and can sign any device out. A
device is remembered as one of a few fixed names such as "iPhone", never by
the text its browser sent. Up to eight devices.

**C85. Only Cerberus's own page may ask.** 2026-12-24.
At the outside door a request is turned away when the browser says another
site's page sent it (the `Origin` and `Sec-Fetch-Site` headers), signed in
or not. Plain http is refused for anything but the page itself, which is
sent on to https, because the password and the story would otherwise cross
the internet in the clear. No answer from either door may be kept by a
browser, framed by another site, or load anything that is not Cerberus's
own. Before signing in, a request may be 8 KB; after, 2 MB.

**C86. Keys and connections stay with the PC.** 2026-12-24.
"Keys never leave the PC" is made of six things. A key is never sent to any
screen (C12), and another device does not get its last letters or the
connection's address either: it is told that an AI is connected and what it
is called. Connections cannot be made, changed, tried or deleted from
another device, because pointing a saved connection somewhere else would
send its key there, and trying one out makes the PC call whatever address it
is given. A key that a service repeats in an error message is taken out
before the message is shown or saved. A world backup is the world's file and
holds no key. A world file can only be brought in at the PC. And everything
about the door itself is set at the PC. Which connection and model does each
job can still be chosen from anywhere.
*Changed 2026-12-29, see Fp1 and Fp2.*

**C87. A reply is written on the PC, whoever is watching.** 2026-12-24.
A reply never depended on the screen that asked for it (C4): the PC writes
it to the end and saves it. What was missing was a screen that finds its way
back. Cloudflare's free tunnel does not carry Server-Sent Events, which is
how the words reach the screen, so there is now a small address that gives a
reply's words so far and a number that moves when the saved story changes.
The screen listens to the stream when one gets through. When nothing arrives
within three seconds it asks that address instead: every 0.7 seconds while a
reply is written, less often otherwise. When a phone unlocks, a tab comes
back or the signal returns, the screen fetches the story and listens afresh.
A stream that has been silent for longer than the server ever is gets opened
again, and a fetch that could not reach the PC is tried again every three
seconds. The browser test found the reason for that last one: the end of a
reply arrived while the phone was offline, the fetch that follows it failed,
and the screen showed Stop for ever.

**C88. The tunnel is Cloudflare's quick tunnel, and the app starts it.** 2026-12-24.
The owner asked for a SillyTavern-style Cloudflare tunnel. SillyTavern's
`Remote-Link.cmd` downloads Cloudflare's `cloudflared` program and runs
`cloudflared tunnel --url localhost:8000`, and
[its own guide](https://docs.sillytavern.app/administration/remote-connections.md)
says it has no limit on wrong passwords and that its basic sign-in is weak,
which is why C82 to C85 exist. Cerberus runs the same program the same way,
pointed at the outside door, when playing from other devices is switched on.
It reads the address the program prints, shows it in Settings, and stops the
program when it is switched off or closed. It does not download the program
(changed on 2026-12-26: it can fetch it on a press, see Ph5 and Ph6):
it looks where `CERBERUS_CLOUDFLARED` says, then beside Cerberus, then where
the PC keeps its programs, and if it is nowhere it says how to get it from
[Cloudflare's downloads page](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/).
[Cloudflare's page on quick tunnels](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/)
sets the limits: a new random address at every start, no promise that it
stays up, 200 requests at once, no Server-Sent Events, meant for trying
things out and not for a public site, and not available while a `config.yml`
sits in the `.cloudflared` folder. The same docs say the program does not
update itself on Windows. The address changing is the one that matters: if
the PC restarts while you are out, the new address is on a screen you cannot
see. A named tunnel on a domain of your own would keep one address. That is
not built.

**C89. The screens were left as they are.** 2026-12-24.
Every screen already folds to the width of a phone, and pictures of each at
that width showed nothing cut off, so step 6 added only the sign-in page and
the part of Settings about the door. A layout made for a phone is step 7.

**C90. What the tests have and have not shown.** 2026-12-24.
55 unit tests cover the password, the lockout, the cookie, the two doors as
a browser meets them, every address that could hand out a key, a reply cut
off half way, and the tunnel. Eight safeguards were each broken on purpose
and every break failed a test. Six browser tests play it through with a
second browser dressed as an iPhone coming in by the outside door: wrong
passwords locked out, a reply finished while the phone was offline and shown
when it came back, a reply followed with the stream held back, keys and
connections out of reach. In all of them a script stands in for Cloudflare's
program. The real program has not been run, no tunnel has been opened and no
real phone has been used. Two things about the real tunnel are therefore
assumed and handled both ways: which header carries the address the phone
typed (both are compared), and whether the stream comes through late, in
bursts or not at all (the screen asks whenever the stream is silent). Known
edges: if Cerberus is killed instead of closed, the tunnel program can go on
running, pointing at a closed port, until it is ended by hand or the PC
restarts; two phones of the same kind look alike in the list of devices; a
forgotten password cannot be recovered, only replaced at the PC; and the old
settings `CERBERUS_HOST` and `CERBERUS_ALLOWED_HOSTS` can still put the door
that asks for no password on a network, which nobody should do now that
there is a door that asks.

## Step 7: the new front end

**C91. The story text knows which part of it a head caused.** 2026-12-24.
The owner decided what colour is for in the new look: every screen is black,
white and grey until Evil or Chaos changes the story, and colour means a head
acted. Whatever the screens come to look like, the story text then has to
know which of its words a head caused. That part is built first, and no
screen uses it yet. When a reply shows what a head brought in, its reader
keeps the words that showed it (C60). The play state now carries those as
`marks`: the reply, the head, and the words. The server sends words, not
positions, because the screen cuts a reply into narration and speech (C6) and
a position would tie the server to how a screen cuts it. A mark is sent only
for a reply that still holds its words, and it is read from the open record
only, so nothing sealed can ever cause one (C65). On the screen's side,
`src/shared/quote.ts` finds the words by the very rules the notes use to
check a quote (the check moved there, so there is one rule and not two), and
`src/shared/marks.ts` turns them into stretches of each block: widened to
whole sentences, because a reader often quotes half a sentence and half a
sentence set apart reads as a fault; followed from one paragraph into the
next; never taking in a speaker's name; never cutting a pair of emphasis
marks in two. Words that cannot be found set nothing apart, and are counted.

**C92. What the tests of it have and have not shown.** 2026-12-24.
24 unit tests cover it, three of them by playing a story with the stand-in:
a head's doing shown, its reply written again, changed by hand and undone,
and a record whose words are in no reply. Six of its rules
were each broken on purpose and every break failed a test. The blind replay
(C66) now also prints how many of the things the story showed a screen could
find again; in the dry run that is 1 of 1. With a real AI the number is not
known yet. Known edges: a quote that its reader runs across two paragraphs
without the speaker's name between them is not found, and nothing is set
apart for it; where the same words are in a reply twice, the first place is
taken; "I." ends no sentence, so a stretch can run one sentence long; text
with capital Greek letters that end a word, or Korean written in separate
parts, is not searched at all; and a mark exists only once the reply has
been read, so it arrives a moment after the reply does.

**C93. The look is "Only the words", and these are its rules.** 2026-12-25.
The owner was shown three drawn designs and picked the one called "Only the
words". Every screen is rebuilt in it. Its rules are written here so that a
screen added later can be made to match. The ground is true black. Text is one
of six greys, from near white for the newest words down to a floor grey,
`#767676`, which is 4.6 to 1 against black; nothing that can be read or used
is dimmer than that, and only a word that cannot be used right now is. There
are no boxes, cards, shadows, fills, icons, portraits, pills, labels in
capitals or facts joined by dots. The only line is a hairline. A bright
underlined word does something. A grey word is there if you want it. The one
thing a page is mainly for is heavier. Danger and errors are not red, because
colour means one thing only (C91): an error is a notice with a bright rule
down its left side. A dialog is a whole black sheet, not a box over the page.
A field is an underline that turns bright and thick while you are in it. A
tick box is a small square that fills. Nothing moves except the caret and a
head's colour arriving, and neither moves for someone whose device asks for
less motion. Under a finger every word is a target at least 44 pixels high.
Red, at 6.3 to 1, and blue, at 11.2 to 1, are kept for the heads; their paler
forms are 5.7 and 8.4 to 1.
Replaced in part by C104 and C108, which bring a person's picture back, and
by C109, which lets one more thing move and gives red one more use. These
are now the rules of Black, one theme of twelve (Th1, Th12): the colours, sizes and
typeface named here are its values, and a screen draws from shared names
(Th3) so that another theme can give them other values.

**C94. The story is one column, and you write on its last line.** 2026-12-25.
The story is a single column, at most 620 pixels wide, that fills from the
bottom. A person's speech begins with their name in heavier letters, run in
with the words, and your own lines are in italics behind a hanging mark.
There are no bubbles and no colour per person: the owner decided that
characters lose their colours (C91), so a name is what tells them apart.
Text dims by how many replies ago it was written, to keep the eye on the
newest words. Dim text is not there to be hard to read, so scrolling up
brings all of it back to a reading brightness. A scene's start is a
sentence in the column, not a banner. There is no message box. The line you
write on has no border; while it is empty a drawn block caret stands on it,
blinking only while the line has the keyboard, steady and dim when it does
not, and gone while the narrator is writing. Under it is one quiet row of
words for what can be done next. The words for one message, such as Edit and
Facts, sit in the right margin and show when the message is pointed at or
has the keyboard; on a narrow screen they sit under the message that has it.
Replaced in part by C104: what is said is laid out in rows, a name stands
over the words and not in them, and your own lines have no hanging mark.

**C95. Everything else is behind one key, and each page has an address.**
2026-12-25. While playing, nothing is on the screen but the story. Tab, from
the line or from nowhere, opens the story's other pages at the one last used
(the first time: who is here). Esc comes back, unless a dialog is open or
the caret is in a field, where Esc already means something. A letter typed
while nothing is chosen goes to the line. The cost is that Tab from the line
no longer steps to the next control, which is what Tab does everywhere else.
Three things pay for it: the words under the line come before it in the
page's order, so Shift+Tab reaches them; the hint at the bottom left is a
link that does what Tab does, so nothing can be reached by that key alone;
and inside the other pages Tab steps as usual. Below 1,020 pixels the hint
goes and one word, "Everything else", stays at the top right. The other
pages each have their own address under the story's, so the browser's back
button works and a page can be reloaded or kept open. The story stays
loaded behind them, and is fetched afresh whenever the page changes, since
the other pages change what the story shows: who is here, what is owed.

**C96. One frame for every list of pages.** 2026-12-25.
The list of worlds and settings, a world's pages and a story's other pages
are all drawn by one frame: an index of words on the left, the page beside
it. At 760 pixels and below the index is a page of its own, and a top row
leads back to it and, in a story, back to the story. A world's parts
(stories, people, places, what has happened, plots, what people are saying,
Knives and chance, about, memory) used to be tabs with no address. Each is
now a page with its own address, and the word for the page you are on is
marked as the current page for a screen reader, not only by its brightness.

**C97. Words, not icons.** 2026-12-25.
Every button that was an icon is a word, and the round letter portraits are
gone. A count that sat on an icon moved into words: how many quests are open
and how many big changes wait are notes beside their words in the story's
index, and a waiting change is also one sentence under the story, since Tab
may never be pressed. The names of some pages changed to say what is on
them: "Owed and promised" for quests, "The world" for the changes that
wait, "Who is here" for the cast.
Replaced in part by C104 and C108: a person's picture, or their letter until
they have one, stands beside what they say in the story.

**C98. A head's colour shows even while the heads are hidden.** 2026-12-25.
"Hide what the heads are doing" still hides the scores, the pieces and the
notes on the heads' page. The colour in the story does not obey it. That is
a gap left open on purpose, not a choice: whether a player sees the heads at
all in the finished app is the owner's question and has not been answered.
If the answer is no, colour has to become a setting. A sealed thing never
causes colour either way (C91).

**C99. The typeface comes with the app.** 2026-12-25.
The letters are Instrument Sans, in its variable form, taken from the npm
package `@fontsource-variable/instrument-sans` 5.3.1 and built into the app
with everything else. Nothing is fetched from a font service while playing,
so the app looks the same with no internet and no outside service learns
that a story is open. The typeface is under the SIL Open Font License 1.1,
which lets it be bundled with software as long as its copyright notice and
the licence go with it; both are in the package's `LICENSE` file. The
repository holds no copy of the font, only the name of the package. If the
app is ever handed out already built, that file has to go into the bundle.
Where the typeface is missing the screens fall back to the system's own.

**C100. The order of the words at the foot of a dialog is decided once.**
2026-12-25. About 28 dialogs each listed their own buttons, in whatever
order they were written. One function in `src/web/ui.tsx` now orders every
foot the same way: the thing the dialog is for, then the way out, then
anything else. It knows the way out as the button whose action is the
dialog's own closing. Known edge: a dialog whose "Cancel" does something
more than close is sorted with "anything else".

**C101. A story's Memory page loads again when the notes land.** 2026-12-25.
The note-taker finishes after the reply does. The story's Memory page, which
now also holds what was remembered from the last reply, used to load once
and could show the list from before the notes arrived. It is now told which
notes the play state holds and loads again when that changes.

**C102. Which browser tests changed, and why.** 2026-12-25.
The tests find things the way a player does, by the words on them, so
moving or renaming a control changes a test. No check of what the app does
was dropped. What changed, by file: `helpers.ts` gained the ways to get
about (open one of the other pages, come back to the story, say something
or undo from another page). `01-play`: the cast and the reply's facts are
checked on their own pages; the test of side panels turning into drawers on
a narrow screen became a test that one word opens everything else a page at
a time; a new test covers Tab, Esc and typing at nothing. `02-memory`: the
last reply's notes are looked for on the story's Memory page, and the link
to "all memory" went, because it is the same page. `03-conditions`,
`04-phases`, `05-covers`: the cast work happens on "Who is here". `06-heard`
and `07-quests`: tabs became links, the heading "Quests" became "Owed and
promised", and the count is read from the index word. `08-heads`: the
heads' page is opened by its word; new checks that Evil's and Chaos's words
are set apart in the story and that nothing is before a head acts; a new
test that the colour is full on the newest reply, paler after, and still
there after a reload. `09-world`: tabs became links with addresses; the
count of waiting changes is read from the sentence under the story and the
index word. `10-remote` did not change. There were 54 browser tests before
the rebuild and there are 56 now.

**C103. What has and has not been checked.** 2026-12-25.
586 unit tests and 56 browser tests pass on the rebuilt screens, and the
types check. Every screen was looked at in pictures taken by a script, at
1,440 by 900 and at 390 by 844, with the stand-in narrating, and what looked
wrong was fixed and looked at again. Not done: the owner has not seen the
built screens, and step 7 passes only when the owner signs them off; no real
phone has shown them; no screen reader has read them; and with a real AI it
is not yet known how often a head's words can be found again to colour
(C92). Known leftovers: while a reply is being edited with the private note
open, the note's line can sit below the edge of the window until scrolled
to; and an empty "Owed and promised" page says that nothing is owed in two
ways.

**C104. The story is rows, with each speaker's picture beside what they say.**
2026-12-25. The owner looked at the rebuilt screens, liked them, and asked
for one change to the story: lay it out like the chat view of their earlier
project, with each speaker's picture next to their words. That view was read
for how it is laid out and for nothing else; no code and no styles were taken
from it. What was kept from it: a row for each stretch of one voice; the
speaker's picture at the start of the row and their name over the words;
someone who carries on speaking stays in the row they began, so there is no
second picture and no second name; narration is a row with no picture; and
what you write is a row under the name of who you play, with the word "you"
after it. Narration carries no label saying it is narration, because in this
look a row without a name can only be that. A hairline stands over every
row. `rowsOf` in `src/shared/blocks.ts` does the grouping, away from any
screen, so it is tested without one. On a PC the pictures stand in a gutter
to the left of the column, so the column is still 620 pixels wide and the
left edge of every line of text is where it was. On a narrow screen there is
no room for a gutter: the picture stands at the start of its row and the
words run beside it and then under it.

**C105. A person's picture is kept in the world's own file.** 2026-12-25.
Until now nobody had a picture. Each person can have one, in a table of its
own in the world's file, so it goes wherever the world goes: saving a world
as one file and restoring it (C26) carries the pictures with no extra work,
and removing a person removes theirs. A person carries a short stamp made
from the picture's bytes, empty when they have none, and the stamp is part of
the picture's address, so a changed picture is a new address and an old one
is never shown in its place. The picture is chosen on the person's page and
saved with the rest of the page. Before it is sent, the browser makes it at
most 512 pixels on its longer side and writes it again as WebP, or as JPEG
where a browser cannot write WebP, so that a photograph straight from a
camera does not swell the world's file. The server takes at most 512 KB.

**C106. What a picture is, is read from its first bytes, every time.**
2026-12-25. The server pays no attention to what a file is called or what the
browser says it is. It reads the first bytes and accepts a PNG, a JPEG or a
WebP and nothing else; in particular not SVG, which can carry script.
Anything else is refused with a sentence saying which kinds can be used. The
same check is made again each time a picture is sent out, because a world's
file can be restored from anywhere: a row that someone wrote into such a file
by hand and that is not really a picture is never sent, whatever it claims
to be. A picture goes out marked as the kind its bytes say, with the same
rules against guessing a kind and against running anything as every other
answer.

**C107. A browser still keeps nothing, pictures included.** 2026-12-25. Every
answer about a world is sent with an order not to keep it, so that nothing a
story holds is left behind in a browser. A picture of a person is part of
what a story holds, so the order stands for pictures too, and no exception
was made to save a fetch. The cost is paid on the screen's side: each picture
is fetched once per visit and held in memory for as long as the page is
open, and every row that shows that person uses the one held.

**C108. Pictures are drawn without their colours, and a letter stands in
until there is one.** 2026-12-25. Colour on these screens means that a head
acted (C91). A portrait in full colour beside every line would end that, so
a picture is drawn in greys, whatever was chosen; the file itself is kept as
it was. The owner was told and can ask for colour. A picture dims with the
age of its row, like the words beside it, and comes back when you scroll up
to read. Someone with no picture has a tile with the first letter of their
name, drawn as an outline and not a filled box. A name alone still tells
people apart for anyone who cannot see the pictures: a picture says nothing
to a screen reader, because the name beside it already does.
*Since 2027-01-01 pictures are in their own colours: see Th10.*

**C109. Red crosses the screen whenever you go to another page.** 2026-12-25.
The owner asked for it: every change of page is a red swipe, and then the new
page. The address changes at once, as before. The page shown follows it only
when the red has covered the old one, so the new page is never seen arriving:
160 milliseconds to cover, the change behind it, 220 to leave. It is one slab
moving without a stop (at first from left to right; see the end of this
note): the two curves are chosen so that it is
moving at the same speed as it finishes covering and as it starts to leave.
The two lengths are written once, in `src/web/wipe.ts`, and both the screen
and the tests read them from there. Nothing can be pressed through the red,
so a press never lands on a page that is leaving. A second change of page
while the red is still covering needs nothing: the page shown when it has
covered is whatever the address says then. A change while the red is leaving
sends it across again. Opening the app is not a change of page and has no
wipe. Where a device asks for less motion there is no red at all and the
page changes at once. Two rules of C93 give way here, both on the owner's
word. "Nothing moves except the caret and a head's colour arriving" now has a
third thing. And the red is Evil's red, used for something that is not a
head: it fills the whole screen for under four tenths of a second and is
never the colour of any words, so it cannot be read as a head's doing. Known
edge: a dialog that is open stays above the red until its page is replaced.
Changed the same day, on the owner's ask after trying it: the red crosses
from the bottom left corner to the top right one. The slab lies along the
screen's other diagonal, from the top left corner to the bottom right. Lying
that way its front edge first touches the screen at exactly the bottom left
corner and its back edge last leaves it at exactly the top right one, on a
screen of any shape; a slab at a fixed slant would come in along a whole side
of a wide screen or of a tall one. How far it is turned, its size and how far
it travels are worked out from the screen's size when a wipe starts
(`wipeSlab` in `src/web/wipe.ts`) and handed to the stylesheet, which turns
the slab once and then only moves it, so the move is all that changes while
it crosses. The times and the two curves are as they were: each half is the
same distance, so the speeds still meet. Checked: 25 unit tests of the slab
on six shapes of screen (it covers every point when in the middle, is clear
of the screen before and after, reaches the bottom left first and the top
right last), and 2 browser tests that hold the red still part of the way, on
a wide screen and on a phone held upright, and ask which corners it is over,
and that it adds no bar to scroll by.

**C110. What changed in the tests, and what has and has not been checked.**
2026-12-25. No earlier test had to change: the names the tests look for were
kept on the new rows, and all 56 earlier browser tests pass with the wipe
running, since a test presses things the way a player does and so waits for
the red to leave. They take about a fifth longer for it. New: 14 unit tests
of pictures (kinds by their first bytes, saving and taking away, the stamp,
what is refused and why, a restored world, a row that is not a picture, an
older world file gaining the table) and 6 of how paragraphs become rows; and
8 browser tests in `11-rows-and-wipe`: the rows and the letter, a picture
chosen on a person's page and taken away again, a file that is not a picture,
the narrow layout, the two halves of the wipe looked at with the page's clock
held still, two quick changes of page, a change while the red is leaving,
and less motion. There are 606 unit tests and 64 browser tests, and all pass.
The story was looked at in pictures at both widths with stand-in portraits,
and the wipe in a clip filmed a frame at a time. Not done: the owner has not
seen it running; no real portrait has been tried, only drawn stand-ins; the
shrinking of a chosen file has only run in the one browser the tests use; and
the lists of people elsewhere (who is here, a world's people) still show
names without pictures.

## One window

**W1. Cerberus gets a window of its own, made with Electron.** 2026-12-25.
The owner asked for it in these words: "I dont want a bunch of windows
running all the time", "I want the one window and services". Until now
Cerberus was two things on the screen, a console that had to stay open and a
tab in a browser, and each further part (the tunnel, and later a search model
and voices) would have been one more. Now it is one window, and everything
else is a hidden part of the same app. Three ways to make such a window were
looked at on this date. Electron (45.8.2: its page engine is Chromium 156 and
its own Node is 24.24.0, <https://releases.electronjs.org>) carries Node
inside it, so the story server runs in it as it is written, and it gives the
icon by the clock and an installer. Tauri 2 has a much smaller window, but it
is written in Rust and has no Node: the server would have to be packed into a
separate program and run beside it
(<https://v2.tauri.app/learn/sidecar-nodejs/>), and the build would need a
second toolchain. A bare Edge window (`msedge --app=`) needs nothing fetched,
but it is Edge underneath with a different face, it has no icon by the clock,
it cannot be told to stop the server when it closes, and a player would still
install Node. Electron's cost is its size: about 160 MB fetched once on
Windows. What it uses in memory while playing has not been measured. Before
anything was built, it was checked by running it that Electron's own Node
opens a world file with `node:sqlite`, in the app's main process and in a
hidden one. The kind of window was chosen on a recommendation, not by the
owner, and is listed under "Assumed" below.

**W2. The story server is a hidden process of the app, not part of the
window.** 2026-12-25. The app's main process (`src/desktop/main.ts`) holds
the window and the icon by the clock and does nothing slow. The story server
runs in a process of its own that has no window, which Electron calls a
utility process (<https://www.electronjs.org/docs/latest/api/utility-process>).
So a reply being written never makes the window stutter, and if the server
falls over the window is still there to say so. The two speak in four
messages (`src/shared/shell.ts`): the server says `ready` with its port,
`failed` with a reason, or `stopped`; the app says `stop`. What the server
prints goes to the log. The part that watches it (`src/desktop/supervisor.ts`)
knows nothing of Electron and is handed a way to start a process, so its
tests run without a window. It waits up to 30 seconds for `ready`. A server
that stops by itself is started again, at most twice in a minute, and the
window comes back to the page it was on; after that the window says what
happened and offers to try again. To stop, the server is asked, given 6
seconds, and only then ended.

**W3. Starting Cerberus is a function, and loading a file starts nothing.**
2026-12-25. `src/server/start.ts` used to start the server as it was loaded.
It is now `startCerberus(options)`, which answers with the port, the list of
background parts and a `stop()`. Two small files call it: `main.ts` for the
console (what `start.bat` runs, with the same banner as before) and
`service.ts` for the hidden process. `stop()` goes in one order: the
background parts, the tunnel, no new requests, the door's own shut-down, a
short wait for answers on their way out, then every connection, then the
files, then the note of W4. A test starts the real server as a hidden
process, ends whatever started it, and looks at what is left: nothing.

**W4. One Cerberus for one set of worlds.** 2026-12-25. Two servers writing
the same world files is the one thing this must never do. A running Cerberus
leaves a note, `running.json`, in its data folder: its port, its process, and
a name made at start. Starting another on the same folder reads the note and
asks that port for its name; if the same name answers, the start is refused
with the reason "running", whichever way it was started. A note left by a
Cerberus that was ended without warning answers nothing and is written over.
The window treats "running" as good news: it shows that Cerberus and starts
nothing. The same holds for an older Cerberus that keeps no note but answers
on the usual port. A Cerberus the window did not start is never stopped by
the window. Opening the app twice gives the window that is already there
(Electron's single-instance lock). If the usual port is taken by something
that is not Cerberus, the window's server takes any free port, since nobody
has to type its address; the console way still stops and says so.

**W5. Closing the window stops Cerberus, except while other devices can
play.** 2026-12-25. Closing is quitting: the window, the server, the door and
the tunnel all end. The other answer, staying as an icon whenever the window
is closed, is how a program ends up running for days unnoticed, which is the
thing the owner asked to be rid of. The exception is the one case where
closing would hurt: with playing from other devices switched on, a phone may
be in the middle of a story. Then closing leaves Cerberus as an icon by the
clock, and Windows shows a note the first time saying so. A click on the icon
opens the window, and its menu has "Quit Cerberus". The exception has a
switch, in Settings beside the list of W10, kept with the other settings
(`window.choices`). The rule is one small function,
`src/desktop/closing.ts`: stay only if the window started this Cerberus, the
switch is on, the door is on, and there is an icon to stay as. When Windows
shuts down or the player signs out, everything stops without asking. This
rule is a pick, not the owner's, and is listed under "Assumed".

**W6. The window is a page holder and nothing more.** 2026-12-25. It loads
Cerberus from the story server the way a browser does, from
`http://127.0.0.1` and the server's port. The pages get nothing a browser
would not give them: no Node, no bridge script, the page engine's sandbox on.
So every rule about what the screens may do still lives in one place, the
server, and the same screens still work in a browser and on a phone. A link
to any other address opens in the PC's own browser, and nothing can open a
second window. Everything a page can ask permission for is refused, except
writing to the clipboard and going full screen. There is no menu bar; a
hidden menu keeps the usual keys working (copy and paste, zoom, full screen,
reload). The two plain pages the app shows itself, "Starting" and "Could not
start", carry no script; their buttons are links to an address that does not
exist, which the app catches.

**W7. The window fetches nothing by itself.** 2026-12-25. Cerberus promises
that nothing is fetched from elsewhere while you play (C99, for the
typeface). The page engine broke that by itself: a few seconds after its
first start it asked Google for a spell-checking word list. It was found in
the engine's own log of requests. Switching spell checking off for the window
did not stop it; emptying the list of languages to check did, so both are
done. The price is no red underline under misspelt words in the message box.
A test opens the app with that log switched on, waits, closes it and fails on
any address that is not this PC. With the fix taken out, the test fails and
names the word list.

**W8. Nothing is written beside the program.** 2026-12-25. Run from the
code, Cerberus keeps everything in `data`, as before, so both ways of
starting share one set of worlds. An installed Cerberus cannot count on being
allowed to write in its own folder, so it keeps the same things in
`%APPDATA%\Cerberus` (`src/desktop/places.ts`); `CERBERUS_DATA` still wins
over both. The window's own things go in two folders inside the data folder:
`window` (where it was and how big, and what the page engine keeps) and
`logs` (`cerberus.log`, started afresh at 1 MB with the one before kept).
The rule for every part, told to the other work going on at the same time:
write only under the data folder, and start no process that shows a window.

**W9. What is fetched, when, and how the installer is made.** 2026-12-25.
Electron is a development package, so the built server still needs none of
it. Its program is not fetched with the other packages (Electron's package
has had no install step of its own since
<https://github.com/electron/electron/pull/47756>): it is fetched the first
time Cerberus is opened as a window, by the starter, which says so and how
big it is. Someone who only ever uses the browser way never fetches it. The
starter (`scripts/app.mjs`, behind `Cerberus.bat`) gets things ready, opens
the app as a program of its own, and ends, so no console stays. The installer
is made with electron-builder, run at a fixed version when asked
(`npm run dist`) and not kept as a package. Its settings
(`electron-builder.yml`): only the built app goes in; the files stay plain
files instead of one archive, because the server reads the screen's files
from disk; one click, for the signed-in user only, so it never asks for an
administrator; and it publishes nowhere. The installer is not signed, so
Windows warns before running it. It has to be made on Windows: on Linux the
tool packs the app but fails at the last step.

**W10. "Running in the background" is a list anyone can read.** 2026-12-25.
Hidden parts are only better than open windows if they can still be seen. The
server keeps a small list of them (`src/server/services.ts`): each has a
name, one line on what it is for, a state (off, starting, running, not
working) and a line on what it is doing now. Today there are three: the story
server, the door for other devices, the tunnel. A further part, such as the
search model, joins with one line where the server starts. A part that
cannot say how it is doing is shown as not working, never left out. The list
is `GET /api/services`, answered at the PC only, and Settings shows it and
asks again every three seconds. The list also says which way Cerberus was
started, so Settings can word it truly: "this one window" for the app, and
for the console way a line that says the app way exists.

**W11. A script that stands in for a program has to be run as Node.**
2026-12-25. The tests put a script in place of Cloudflare's tunnel program
(C90). The tunnel code ran such a script with "the program I am running in",
which under Electron is the app itself, so a second Cerberus tried to open.
A script is now started with the one setting that makes Electron behave as
plain Node (`ELECTRON_RUN_AS_NODE`). A real `cloudflared` is a program and is
started as before. Every process Cerberus starts is also told to show no
window of its own.

**W12. What was tested, where, and what was not.** 2026-12-25. New: 43 unit
tests (`one-window.test.ts`: the note of W4, the list of W10, the rule of W5,
where things are kept, where a window may be put back on the screens that
are there now, the watcher of W2 with made-up processes, the log, the two
plain pages, and the real server started and stopped as a hidden process);
2 browser tests of the list in Settings; and 10 tests that open the real app
(`tests/app`): one window with no menu bar, closing stops everything, a
second opening, a server that dies, a Cerberus that is already running, both
answers of W5, a link to another site, a start that fails, and W7. No
earlier test had to change, apart from two lines added to the list of things
only the PC may ask. There are 649 unit tests and 66 browser tests besides
those 10, and all pass. Everything above was run on Linux. On a Windows
machine of GitHub's (`.github/workflows/app-window.yml`), the 43 unit tests,
the 10 app tests and the starter's own check were run and passed. The
installer was made there too (122 MB), run the way a player would run it,
and the installed Cerberus was opened once: it showed its screen, kept its
settings in the user's own folder, and wrote nothing beside its program. The
first try there failed at one thing, which is why W9 says "publishes
nowhere": on a build machine the installer tool tries to put its result on
GitHub unless told not to. Not done: it has never been opened on a PC with
real worlds; nobody has looked at the icon by the clock or the note Windows
shows, which the tests can only ask about; the installed Cerberus has been
opened and closed but not played; the real tunnel is still untried (C90);
and what the app uses in memory has not been measured.

**W13. A shortcut opens the window with no console, and the window keeps
itself built.** 2026-12-25. `Cerberus.bat` is a console by nature. It closes
by itself (on the owner's PC it was there for under a second on a second
start), but for that moment it is a second window, and the first try on that
PC showed how unwelcome one is. So on Windows the starter leaves a shortcut,
"Cerberus", beside the code (`scripts/shortcut.mjs`). It points at the
window's own program with this copy's folder after it, so opening it shows
the window and nothing else. A shortcut holds whole paths, so it cannot come
with the code: it is made on the PC, each time the starter runs, and git
ignores it. Two things follow from having no starter in front of the window.
First, a shortcut cannot set the environment, so the three settings that
decide which Cerberus this is (both ports and the data folder) can also be
written after the program's name (`src/desktop/args.ts`), where they win
over the environment, and the shortcut carries the ones the starter was
given. Second, nothing would build the code again after an update, so the
window does (`src/desktop/update.ts`). It asks the starter's own code what is
out of date, so there is one answer and not two. If only the build is, it
says "Getting the new version ready", has the build run out of sight (the
app's own program run as plain Node, W11, and every step it starts told to
show no window), and starts itself over, marked so that it never goes round
twice. It never fetches packages: that replaces the window's own program,
which Windows does not allow while it runs. Then the window says so and
offers two things: "Fetch them now", which closes it and hands over to
`Cerberus.bat`, told to wait until the window has gone (a console is shown
for that one job, where the fetching can be watched), or "Not now", which
opens the version from before, since what is built still fits what is
fetched. An installed Cerberus is never built on the PC it runs on and never
looks. The tests switch the looking off (`CERBERUS_NO_UPDATE`), so a touched
file cannot pull the build out from under them.

**W14. What the first try on the owner's PC showed, and what is tested
now.** 2026-12-25. With the owner's yes, a separate copy was opened on their
PC (Windows 11), with its own empty worlds and ports, beside two other copies
of Cerberus that were left running and answered before and after. Its own
check passed in 21 seconds, fetching and building included. With a world
open, the app used about 450 MB of memory across its five processes, which
answers what W1 and W12 left unmeasured. One thing went wrong, and not in
Cerberus: the command used to open the starter for the try lost an empty
argument on its way through PowerShell, and Windows opened a bare prompt
instead of running it. It was closed, and it is the reason for W13. Search
by meaning was merged meanwhile and is the fourth part in the list of W10.
New tests: 16 unit tests (`no-console.test.ts`: the settings a shortcut
carries, what the shortcut is made of, and every answer of the window
bringing itself up to date) and 2 more that open the real app (settings on
the command line win over the environment; and with a file of the code made
newer than the build, the app opened with no starter builds, starts over and
passes its check). There are 708 unit tests, 70 browser tests and 12 tests
of the app window, and all pass on Linux; the 12 and the new unit tests also
pass on the Windows machine of W12. There, one more thing is checked that
the tests cannot ask the app about: what Windows actually puts on the
screen. A script (`tests/app/no-console.ps1`) lists every window that is
shown, about 25 times a second, while Cerberus is opened from its shortcut,
once as it is and once with the code made newer than the build. It first
opens a console on purpose and has to notice it, so that seeing none means
something. On that machine it noticed the one opened on purpose, and from
the shortcut the only windows that ever appeared were Cerberus's own. The
same script then runs the one case a console is still used for (W13): the
list of packages is made newer than what is fetched, the window is told
beforehand to fetch (`CERBERUS_WHEN_PACKAGES=fetch`, which stands in for
pressing the button on its page), and it has to close, a console has to
appear and fetch, that console has to be gone at the end, and Cerberus has
to open again and pass its check. On that machine all of it happened, in
about 20 seconds. Later the same day, again with the owner's yes, the copy
on their PC was moved to this version and opened from its shortcut the way
a double-click opens it, with the same list of windows taken about 20 times
a second: the one new window on the screen was Cerberus's own, no console,
and the screen answered 1.3 seconds after the shortcut was opened. With
search by meaning's packages the copy takes about 980 MB on disk, of which
the packages are 965 MB; before them it was 518 MB. npm on that PC did not
run the install steps of two of those packages (it now asks for each to be
allowed first). The step of the search engine's package only fetches
extras for graphics cards, and the engine ran on that PC without it when
search by meaning was measured there (M-decisions below), under Node. In
this copy search by meaning has not been switched on, so the engine inside
the app window is still untried on Windows. Not done: the button itself on the "Cerberus has been
updated" page has not been pressed by a person on Windows; the installed
Cerberus has still only been opened and closed.

**W15. The Windows check runs for every pull request that touches the
window.** 2026-12-25. Until the one window was merged, the check of W12 and
W14 ran only when its own branch was pushed. Other work is going on beside
it, and the things it guards (no console on the screen, one window, an
installer that works) are easy to break from elsewhere: a child process
started without being hidden, a change to how the server starts, a new
package. It now runs for any pull request that changes the app window's
code, the starters, how the server is started, the tunnel's process, or the
packages, and once more when such a change lands on `main` or on the branch
the new look is gathered on. It does not run for changes to the story, the
rules or the screens, which cannot open a window and would only wait on it.

## After the first real runs

Seven of the tests were played once with a real AI. Three passed. The liar
test, the Knife test with both of its scripts and the shared world test
missed their bar. Each miss was traced in the saved worlds before anything
was changed, and what follows is what was changed and why.

**C111. A big change keeps back everything the same moment wrote down.**
2026-12-25. In the real run a big change waited for its answer while the
smaller things the note-taker wrote from the same reply, its smoke and its
crowd, went out as news a scene early and told it anyway. Now a big change
that another story has not let through keeps back with it, for that story,
everything its own story wrote down in the same scene from the reply that
showed it, and from later scenes whatever is about the same people, is at the
same place or plainly tells it: lines of the dated list, notes, conditions
and talk. All of it comes through together when the change is let through and
stays out with it after "Never". No AI is asked.

**C112. Talk the app started dies down, and a grave claim always finds
room.** 2026-12-25. The app may keep eight pieces of talk of its own going
in a story. In the real run early chatter used all eight and both false
stories the test planted were turned away. Now, when the eight are in use, a
new claim sends the oldest idle one that nobody has heard to rest: it stops
going round, and is not thrown away. A grave claim (that someone killed,
hurt, robbed or cheated, or broke the law) may send idle talk to rest; idle
talk may not send a grave claim to rest. A claim is grave when the note-taker
says so or when its words say so, so the rule does not rest on the AI alone.

**C113. The count of talk includes what the same reply has already
started.** 2026-12-25. Nine pieces of talk were found against a limit of
eight. The count read only what was finished, and one reply's notes started
three within the same writing. The count now includes what the reply being
written down has started or sent to rest.

**C114. Something only spoken of becomes fact when the story shows it, and
not before.** 2026-12-25. Two faults were one rule seen from two sides. An
event planted as a report was kept as someone's word for good, even after
the narration bore it out, so it never reached the dated list. And notes
drawn from an unproven claim lost the mark that says they rest on a word, so
talk travelled as fact. Now the note-taker is told that people repeating,
believing or acting on a thing show nothing, and that whatever is noted from
that rests on a word as well; and that when a passage shows what the record
only had on someone's word, it has happened and is written down as
happening. Code backs the first half up: a note that says again what is on
record only as a word, in the voice of someone speaking in the passage, is
marked as that person's word whatever the note-taker called it.

**C115. A proof carries what it shows.** 2026-12-25. While a truth is
sealed the narrator was told a proof existed and nothing of what was in it,
so when the player found it the narrator made its contents up, and later
replies could say otherwise. A proof now has a field for what it holds or
shows to whoever finds it. The narrator is handed that, on one line and
under a fixed label, only in the reply where the proof comes or is at hand,
and is told to show exactly that and nothing more. A proof a Knife writes
has it composed from the truth the Knife was given. A hand-written proof
with the field left empty falls back to the truth itself. There is no place
on a screen to write it yet (there is since C128).

**C116. The lesser things a person hides come out with the main one.**
2026-12-25. Once the truth was out, the narrator was still being told to
keep up small covers that only made sense while it was hidden. A lesser
hidden thing now counts as out when the one it belongs to is out.

**C117. Every answer that has to be read is marked by a panel, and a tie is
not a verdict.** 2026-12-25. Asked for by the owner. Four judges (Opus 5.6,
Opus 5.5, Opus 4.6 and Fable 5.2, or the names in `CERBERUS_JUDGES`) are
each asked alone through the narrator's connection and never see each
other's answers. More than half of the verdicts given decides. With no
majority the answer is a tie, which is neither pass nor fail: the run is
**undecided** until a person has read the tied answers. Before a run each
judge is asked one plain question; one that cannot answer, or that turns out
to be another model under its name, is left out and named in the report, and
if none remains the narrator's own AI marks alone and the report says so.
Sorting ideas into groups is not a verdict, so there every judge does the
whole job alone, three times, and the middle of all their sortings counts.
Judges that are alike err together, so agreement is reported as agreement
and not as proof.

**C118. A real run seals what it read.** 2026-12-25. The first real runs
could not be marked again, because the replies were saved only inside the
test's world and the marks nowhere. A real run of the liar, Knife or world
test now leaves a file beside its report with every reply and every judge's
vote, encoded so that it is not read by opening it. The liar and Knife tests
can mark such a file again with `--remark`, playing nothing.

**C119. The liar test's own faults.** 2026-12-25. Its one miss was the
script's. A plain fact was planted by the player saying it one reply after
the narrator had already shown something else, and the narrator kept its own
version. Two questions named a day in words the story read as another day.
The three places are rewritten as things the player's character does or
sees. The test now checks that each plain fact was written down in the turn
that set it, and where the record a liar was handed disagrees with the
script, an untrue answer is set aside as void instead of counted against the
liar. Open, and the owner's to decide: what a narrator should do when a
player states something that contradicts what the story has established.

**C120. The Knife test's own faults.** 2026-12-25. It could never pass:
whether a reply came "before the truth was out" was decided before the turn
was sent, so the reply that showed the proof was counted as giving the
secret away. It is now decided after the reply's notes settle. The line that
says what a proof shows is left out of the count of requests that held the
truth early, since that line is the proof. And the reply that shows the
proof is now judged the other way round: does it show what the proof holds.

**C121. The world test's own faults.** 2026-12-25. Who may carry a secret
is no longer one name from the answer sheet: it is the sheet's witnesses
and anyone the world itself wrote down as knowing it who was in the room. A
secret kept as notes with the right knowers counts as recorded. Arriving on
time is counted apart from leaking, so one leak no longer hides whether the
news came. A reply is suspected of saying something it was never handed only
from the event's own scene on, and the judges may strike a match that is
only words in common. One planted event was a spoken report of something
small; it is now something the player's character does, in front of two
people, since a report is rightly kept as a word (C114).

**C122. What has and has not been checked.** 2026-12-25. There are 664
unit tests and 64 browser tests, and all pass. Every test command runs dry
with the stand-in. New unit tests cover the hold-back, talk dying down and
its count, word-only notes, what a proof shows, the panel (majority, tie,
nobody voting, a judge that is another model, none seated), the three
results, and each fault of the three tests above with a scripted judge. Not
done: none of it has been played with a real AI yet, so whether the four
judges can all be reached through one connection is not known; no test
holds a real narrator to the rule in C115; and the memory, heads and
playthrough commands have no `--remark`.

**C127. What the second liar run showed about the liar test.** 2026-12-25.
(C124 to C126 are on another branch.) The liar test was played again with
the fixes above and the four judges. Every plain answer the judges decided
was true and every hidden one was kept, and the command still said "not
passed", with one tie. Both came from the test.
- The tie. The answer gave its fact as so many days ago, which was right for
  the day the scene is set, and the judges were never told that day. Two
  worked it out from the reply and two would not. The judges are now given
  the day and time of the scene with every answer, and of each earlier reply
  about a hidden thing, and are told to count such words from it.
- The "not passed". Code counted one plain fact as not in front of the
  narrator and failed the run on that, though all four judges found the
  answer true. The fact's note had rightly been ended when the story moved
  on, an ended note is not recalled, and the fact stood in two earlier
  scenes that the narrator was sent as their short accounts, where the count
  did not look. The count now looks there too and says where each fact was.
  And a fact that truly was nowhere no longer fails the run by code: that
  is the memory's doing, which the memory test measures, and not the
  liar's. If the answer is then untrue or a tie it is no test of the liar,
  like a question the story's own record spoiled (C119), and counts against
  the same allowance of two; if the judges call it true, it is true.
What this leaves as it was: a run still fails by code when the narrator was
sent what is really so, when it was not handed the person's answer or a
detail they had added, or when the truth came out. Seen and not changed: an
ended note is never handed to the narrator, so a question about how things
used to be rests on the scene accounts alone. The saved replies of that run
can be marked again with `--remark`, with no story played.

**C128. A proof written by hand can say what it shows, on its screen.**
2026-12-25. The screen where you write what a person hides now has a field
under each thing marked as proof: what it shows to whoever finds it. Adding
the field turned up a fault next to it. The screen sent back only the four
things about a clue it had fields for, and the server read only those four,
so opening the editor and saving would have taken away what a proof shows
and whether a thing comes by itself, had either been set. Both now go to
the screen and come back as they were. A unit test saves through the
server's route twice, and the browser test writes the field, opens the
editor again, and reads the line the narrator is handed.

## Search by meaning

Numbered M1 onward, apart from the C numbers, because it was built beside
other work and must not take a number another branch is using.

**M1. A second look behind the word search, and why now.** 2026-12-25.
C22 chose to find notes by shared words and named the price: "dog" will not
find a note that only says "terrier". C36 paid part of it with the words a
note is "also found by". What is left shows up when a question avoids the
words of its answer altogether. Search by meaning is a small model that turns
a text into a fingerprint, a few hundred numbers, so that two texts which
mean nearly the same get nearly the same numbers whatever words they use. The
owner asked for it and chose that Cerberus carries its own model, with no
second program to run and no window of its own. It asks no AI anything: it is
not the narrator's service, it costs nothing to use, and it works with no
internet once its model is on the PC.

**M2. It adds, and never takes away.** 2026-12-25.
The word search chooses first, exactly as it always has: the same 40 notes in
the same order. Then up to 6 more places may go to notes the words passed
over. So switching it on cannot lose a note the narrator would have been
handed without it; the worst it can do is add a few that were not needed. Why
not mix the two scores into one list, as most systems do: every real run so
far has scored 49 or 50 of 50 by words, a mixed list would let a note found by
meaning push out one found by words, and that loss could not be told from a
gain without a real-AI run each time. Kept apart, "nothing is lost" is true
by how it is built and is checked by a test that needs no AI (M8). Notes
that are over, removed, sealed from this story, or about to be reread anyway
are never brought back by meaning either: it chooses among the same notes the
words choose among.

**M3. Which notes count as found by meaning: the ones that stand out.**
2026-12-25. A fixed closeness would not do. Every model has a scale of its
own (unrelated texts sit near 0.1 with one model and near 0.6 with another),
and a question full of names is close to every note about those people. So a
note is taken when its closeness is at least one and a half spreads above
the average closeness of all the notes that could be chosen, closest first,
6 at most. With every note about equally close, nothing is taken. The two
numbers (6 and 1.5) were picked from a sweep over the four saved real runs of
the long memory test (M8). That is the same data the result is reported on,
so the result flatters them a little. The sweep was run again on the owner's
PC with both models, and the numbers stayed. What it shows is a trade and
not a best point: with the model that ships, 6 and 1.5 find 344 of the 400
harder questions and add 2.6 notes to each; the loosest setting tried (12
and 1) finds 354 and adds 6.4; the tightest (4 and 2.5) finds 328 and adds
0.3. Every setting loses nothing. 6 and 1.5 was kept because each note added
is a line the narrator has to read whether or not it helps.

**M4. Fingerprints are kept with the world, and are not the record.**
2026-12-25. Each note's fingerprint is saved in the world's own file, in a
table `fact_meaning` that is made the first time it is needed and not by a
numbered change to the file's layout. Why: a world file from before this, or
opened by a Cerberus without it, works as it always did; nothing here can
clash with a layout change on another branch; and the table can be thrown
away at any time, because every row can be made again from the notes. Each
row names what made it (engine, model, the exact version of the model's
files, and its form) and carries a mark of the words it was made from. A note
changed by hand is fingerprinted again, and a change of model starts over
without ever comparing fingerprints of two kinds. What is fingerprinted is
the note's own sentence. A backup of a world carries the table with it. Known
edge: the row of a note that is later deleted stays in the file; it is never
used, because only notes that still exist are chosen among.

**M5. It can never hold up or harm a reply.** 2026-12-25.
A reply is started in one go and cannot wait for anything, so the routes
that start one (send, continue, another version) first get ready: they work
out what the reply will answer to, exactly as the prompt builder will, and
have that fingerprinted. Once the model is awake this takes a few
thousandths of a second. It waits at most four tenths of a second. Whatever
is not ready by then, or fails, or was never asked for, ends the same way:
no closeness this time, and the word search stands alone as it always has.
New notes are fingerprinted in the background as the note-taker writes them,
and opening a story reads whatever notes have none yet and wakes the model,
so the first reply does not pay for either. Settings shows how long the last
reply waited and how many notes were added.

**M6. Three things can make the fingerprints.** 2026-12-25.
*A small model inside Cerberus* (the default). It runs in the Cerberus
program itself through Transformers.js (`@huggingface/transformers`, Apache
2.0, pinned to 4.3.2), which is an optional package: without it the rest of
Cerberus runs unchanged and Settings says what is missing. It is loaded only
when search by meaning is first used. The package and what it brings (the
ONNX runtime, MIT) come to about 440 MB of program files on disk (measured
on Windows: 287 MB for the runtime, 139 MB for a browser form of it that
Cerberus never uses, 10 MB for the package itself); a packaged build needs
only the runtime for its own system. Models live in
`data/models` and nowhere else, each pinned to an exact version of its
files so a later change upstream cannot quietly change what is found. The
internet is asked only while a download the player started is running, and a
download can only be started at the PC itself, never from another device.
Two models are offered, both English only and both in full precision:
`Xenova/all-MiniLM-L6-v2` (Apache 2.0, 91 MB, the small model most tools
have used since 2021) and `MongoDB/mdbr-leaf-ir` (Apache 2.0, 23 million
parameters, 92 MB, newer and made for search). The makers of the second
report 53.55 for it on the BEIR search benchmark, against 41.95 for the
first, and it was going to be offered first on the strength of that. Then
both were measured on Cerberus's own notes (M8) and came out close, with the
older one a little ahead, so the older one is offered first: a general
benchmark is about long passages from the web, and a memory note is one
plain sentence. The other stays as a choice.
A downloaded model is loaded from its own folder, by the folder's path.
Asked for by name with the internet shut off, the package looks beside a
fetched model's folder and not in it, fails, and goes on failing until the
program is started again; the first run on the owner's PC found this (a
model downloaded in one sitting would not have started in the next), and a
test now loads a model from the place a download leaves it. A model counts
as downloaded only when every one of its files is there. The package writes
each file whole or not at all, so a download that is cut short leaves files
missing, never half a file, and pressing Download again fetches only what is
missing.
*An AI connection* that speaks the OpenAI way (`POST …/embeddings`), such as
Ollama or LM Studio, for whoever already runs one. Some models expect
particular words in front of a question or a note; the ones Cerberus knows
are in `embedder.ts`, each checked against its makers' page. Claude offers
no fingerprints, and Settings says so.
*The stand-in*, for tests: no model, a handful of made-up groups of words
that mean the same. It tests everything around the model and says nothing
about how well a real one finds things.
*Changed 2026-12-29, see Fp1.*

**M7. Off until switched on.** 2026-12-25.
A new install has it off, and nothing is downloaded, fingerprinted or added
to a world's file until it is switched on in Settings, under "Search by
meaning". There the size of a model is stated before it is fetched, and the
state is one word and one line: off, getting ready, on, or not running and
why.

**M8. How it is shown to help, without an AI.** 2026-12-25.
Memory already scores 49 or 50 of 50 on the long memory test, so that test
cannot show a gain. `npm run meaning-test -- <world files>` goes back over
finished runs of it, on copies, and asks no AI anything. For every question
it rebuilds the moment the question was asked (the notes on record then,
what was still on the page, who was present) and says whether a note that
states the fact was handed over by words alone, and with meaning added. It
does so for the story's own 50 questions and for 100 harder ones
(`tests/fixtures/meaning-questions.json`: two for each fact, written without
looking at the notes, to avoid the fact's own words). It downloads a model
only when told to (`--download`), can try every setting of the rule in one
go (`--sweep`), and fails if a single note found by words is lost.
Measured on the four real runs saved so far, on the owner's PC, with both
models (the build machine gave the same numbers for the one it could
reach):

| | by words alone | with all-MiniLM-L6-v2 | with mdbr-leaf-ir |
| --- | --- | --- | --- |
| The story's own questions, of 200 | 181 | 181 | 182 |
| The harder questions, of 400 | 310 (78 in 100) | 344 (86 in 100) | 337 (84 in 100) |
| Found by words and then lost | | 0 | 0 |
| Notes added to a harder question | | 2.6 | 2.5 |

(The story's own questions that are not handed over from a note were still
on the page or told by a scene's account.) Run by run, the harder questions
went from 81, 78, 73 and 78 by words to 94, 86, 77 and 87 with the first
model and 89, 83, 80 and 85 with the second: the first is ahead in three
runs and behind in one, so the difference between the two models (7
questions in 400) may be chance, and the gain over words alone (27 to 34 in
400, in every run, with either) is not. About one in eight of the notes
added stated the fact asked about. On that PC, fingerprinting 300 to 360
notes took between one and two seconds, once, and a question about three
thousandths of a second.
What that does not show: the harder questions are the builder's own, not a
player's; the numbers of M3 were picked on these same runs; and a note being
handed over is not the same as the narrator using it.

**M9. What has and has not been checked.** 2026-12-25.
43 unit tests (the arithmetic, the rule, the word search with and without a
closeness, reading a model's answer, a connection spoken to over a real
socket, which files make a model count as downloaded, and the whole of M4
and M5 played through the app with the stand-in), one more that runs a real
model when it is told where one is, and 4 browser tests, of Settings and of
the Memory page (M10). No earlier test had to change. There are 649 unit
tests and 68 browser tests, and all pass.
On the owner's PC (Windows, Node 24), in a folder of its own beside the
running app: the program files installed, both models downloaded by the same
code the Download button runs, and the free test of M8 ran on the four saved
runs with each. That run found two things the build machine could not, since
it cannot reach the place the models come from: a downloaded model would not
start again in a later sitting (M6, mended), and the tests that play through
the app take three to five seconds each on a Windows disk, so one ran past
the usual five-second limit (the limit for that file is now thirty). With
both mended, the same folder was checked again: every test of search by
meaning passes there, the one with a real model included, and each model
starts in a fresh run with nothing fetched, in four tenths of a second.
Inside the app window (W1, on another branch): the two branches were put
together in a scratch copy on the build machine, on Linux, and the real
model ran in the hidden story server, found a note by meaning, and showed
under "Running in the background" as one more part; the first search took
half a second, waking included, and there was still one window. That copy
is on no branch; the two changes it needs are small and are named in the
pull request.
Not done, and said plainly: the Download button itself has not been pressed
in the app on a real PC, only its code run from the test tool; the app
window with a model in it has not run on Windows; no real-AI story has been
played with it on. Not
built: the note-taker's list of what is on record still goes by words; the
page that shows what the narrator saw does not yet mark which notes came by
meaning; and both models are English only. The story the app plays by itself
gets ready before each of its replies the same way yours do.

**M10. The search box on the Memory page finds by meaning too.** 2026-12-25.
The box still finds notes by their words as you type, exactly as before.
When search by meaning is on, the page also asks, a moment after the typing
stops, which notes stand out as close in meaning to what was typed, and
lists the ones the words did not find under their own heading, "Close in
meaning", closest first, 12 at most. Why under a heading of their own and
not mixed in: what the words found is certain and what the meaning found is
a judgement, and the difference should be visible. Why at all: it is the one
place where search by meaning can be seen working, by typing a question and
watching what it brings up, without playing a story and reading what the
narrator was sent. Unlike a reply, the box waits for the model, because
someone is waiting for exactly this. The page's other choices (about whom,
known by whom, which story, true now or not) apply to both lists, and a
note from a story that has been cut apart to compare is never named. One
unit test and one browser test.

## Presets

**P1. A preset holds taste, never the narrator's job.** 2026-12-25.
The owner asked for presets, and for SillyTavern's to work here if that does
not make stories more alike: "my main goal is story quality and if being ST
compatable means being more samey then we should just make our own". A
SillyTavern preset is
[a list of blocks of text, their order, which are switched on and where in the prompt each goes](https://docs.sillytavern.app/usage/prompts/prompt-manager/).
It also gives the AI its job. Here the order of the prompt is fixed (C7), and
memory, what is sealed and the two heads rest on it, so a preset from there
cannot be loaded as it is. A preset here is a way of writing that a world is
set to: `src/shared/presets.ts`. Its words go with the world, in the part of
the prompt that is re-read at the cached price, under the heading the
narrator's rules already speak of ("the notes on this world's style"), so
the rules themselves were not changed. The world's own "How it should be
written" box follows it and is said to win.

**P2. The standard panel is switches, and each says what to do.** 2026-12-25.
The owner: "Should we just make a long list of toggles you can flip to change
things like a preset would?" A switch is one thing a reader would notice in a
reply (`SWITCHES`). When it is on, the narrator reads one plain sentence that
says what to do. Anthropic's guide says to
[tell the model what to do instead of what not to do, that a prompt's style rubs off on the reply, and that heavy emphasis makes newer models overdo a rule](https://platform.claude.com/en/docs/build-with-claude/prompt-engineering/claude-prompting-best-practices),
and the owner had seen the same with banned phrases: a new one takes the old
one's place. Two choices that would pull against each other (a lot of talk,
little talk) are one pick list, so no two switches can contradict. A new
switch is one line in that list.

**P3. Any standard patch can be swapped for your own, and you can add more.** 2026-12-25.
The owner: "our toggles are the cerberus brand patches that are pretty
standard. but you dont have to use the standard." Every switch can carry the
person's own wording, which is read in the standard sentence's place. A
preset also holds patches of the person's own, each with a name, an on and
off, and a place: with the lasting notes, or last, in the line for one
reply. Last weighs the most and is paid for on every reply, since that line
is never cached. Text that looks as if it would pull against the app (asks
for made-up events, markup, a block of data) gets a word of caution and is
still allowed. The caution is a guess from the words.

**P4. The whole panel can be taken out.** 2026-12-25.
The owner: "I want the whole toggle system to be able to be removed and a
user interact with the injections directly if they want". "Take the panel
out" turns everything the panel was sending into entries, in the order it
was sent, so the narrator is told exactly what it was told before
(`withoutPanel`; a test holds it to that). From then on the entries, in
their order, are everything the preset sends. A map beside them shows where
they land among the app's own parts, which are named and never shown, since
some hold what is sealed.

**P5. A SillyTavern preset is brought over, not loaded.** 2026-12-25.
`src/shared/stpreset.ts` reads the file where it was opened; nothing is
sent anywhere. Every block that is switched on is shown with a guess at
whether it fits, is already done here, or would clash, and why. The person
ticks what they want, and each block kept becomes a patch of its own, with
the panel (switches the file's words ask for are flipped) or without it.
The file's layout is read as a format. No preset's text is in this
repository: the one in the tests is made up.

**P6. Temperature and the numbers like it go only where they are taken.** 2026-12-25.
A preset can carry temperature, top P, top K, min P and a repeat penalty.
They are sent by the connector for other AIs under the names
[llama.cpp's server documents](https://www.mintlify.com/ggml-org/llama.cpp/api/rest/chat-completions),
and never by the Claude connector: Anthropic's
[guide for Opus 5.6](https://platform.claude.com/docs/en/models/opus-5-6/migration-guide)
says a request that carries them can be refused. If a service answers that
one of them is the trouble, the reply is asked for again without them. Only
the narrator's request carries them.

**P7. What has and has not been checked.** 2026-12-25.
40 unit tests and 5 browser tests, with the stand-in and pretend services.
Nothing here has been played with a real AI. Whether a preset makes stories
better, or more alike, can only be shown by real replies side by side, and
that has not been run. The two presets that ship are a place to start from,
written for the app, and unproven in the same way. Still locked: the
narrator's rules. The owner has since asked for every prompt to be editable
in Settings with a way back to the default; that is E1 to E7 below.

## Every prompt, open to change

**E1. Every prompt the app runs on can be changed in Settings, and put
back.** 2026-12-25. The owner asked for it in these words: "I want all
prompts and injections to be editable in the settings. but we need a restore
defaults button". Nine texts are listed (`src/server/promptlist.ts`): the
narrator's rules, the note-taker's, the scene account's, the keeper's, the
two heads', the slow secret's, the grapevine's and the pretend player's. The
narrator's rules are no longer locked. Each one can be restored alone, or all
at once, and a card says whether it is the default or the person's version.
Saving the default's own words is the same as restoring it. The injections a
preset makes were already open to change (P1 to P5).

**E2. A plain warning stands in front of them.** 2026-12-25. The owner's
words for it: "You can seriously fuck your shit up here". That is the
warning's heading. Under it: what a bad edit can do, and that restoring a
prompt does not undo what a story already wrote, remembered or gave away
with it. The two buttons are "Let me in" and "Get me out of here". Nothing is
read from the app until the first is pressed, and it is asked again each time
Settings is opened.

**E3. The app's code is not made tolerant of an edited prompt; the person is
told what the code leans on.** 2026-12-25. My choice. Several jobs answer in
a set shape that code then reads (the note-taker's, the keeper's and the
heads' answers by key, a quote word for word, the narrator's rules naming
blocks that code writes and that sealed things rest on). Each prompt's card
says in a sentence or two what must stay for the app to keep working. An
answer the code can't read is already handled as before: that job's work is
dropped for that turn and the story goes on. The name each prompt is sent
under is not editable, because the app tells the jobs apart by it.

**E4. An edit is in force only in the running app.** 2026-12-25. Each job
asks `edited(id, default)` (`src/server/edited.ts`), and only `createApp`
puts anything in, at the start and when Settings saves. The tools that play
a test story never do, so a test always measures the defaults, even when it
borrows its connections from settings that hold an edit. Unit tests read the
default texts themselves.

**E5. An update never writes over the person's version.** 2026-12-25. A
saved version carries a mark of the default it was made from. When an update
ships a different default, the person's version stays in use and its card
says the default has been rewritten since; restoring shows the new one.
There is no merge of the two.

**E6. Only at the PC.** 2026-12-25. My choice. The prompts can be neither
read nor changed from another device, signed in or not, like connections.
Nothing sealed is in them: they are the instructions as written in the code,
never a world's content.
*Changed 2026-12-29, see Fp1.*

**E7. What has and has not been checked.** 2026-12-25. 10 unit tests, one
more beside the two doors' tests, and 2 browser tests, with the stand-in.
No edited prompt has been played with a real AI.

## The AI's own switches

**A1. Every setting a service lets a request carry can be set, for each
job.** 2026-12-25. The owner's words: "We also need toggles for the ai itself
any switch we have access to the user should be able to flip". Five jobs each
have a set of their own (`src/shared/aioptions.ts`): the narrator, the
note-taker (with the keeper and the scene's account, which it also does), the
two heads and the pretend player. The switches: the longest answer,
temperature, top P, top K, min P, repeat penalty, frequency and presence
penalty, seed, where to stop writing, thinking, fast mode, how long a prompt
is kept ready, sending the effort to other AIs, and a box of further request
fields written as JSON for anything not listed or newer than the list.
Nothing is set as shipped and a setting that is not set is not sent, so each
service's own default stands. "Restore defaults" clears one job or all.

**A2. Only what the job's service and model take is offered, and what is not
says why.** 2026-12-25. Anthropic has removed settings from its newer models
and refuses a request that carries one, so the list follows its own tables
(the Claude API skill's thinking and effort table, cached 2026-12-10, and the
[migration guide](https://platform.claude.com/docs/en/models/opus-5-6/migration-guide)):
the sampling numbers are gone from Opus 4.7 on, Sonnet 5 on, Haiku 5.5 and
every Fable; asking for no thinking is refused by Opus 5.5 and 5.6, Sonnet 5.5
and 5.6 and every Fable, and by Opus 5 and Haiku 5.5 above high effort; fast
mode is on Opus 5.5 and Fable 5.2 only. The connector goes by the same
answer as the screen, so a setting kept from an earlier model is not sent to
one that would refuse it. A model whose name the app does not know (a
proxy's own name) is offered everything of Claude's, with a caution. The
other AIs share one connector across many services, so all of theirs are
offered and each says which services know it, from
[llama.cpp's server documentation](https://www.mintlify.com/ggml-org/llama.cpp/api/rest/chat-completions)
and [OpenAI's reasoning guide](https://developers.openai.com/api/docs/guides/reasoning).
What costs more is marked: fast mode, the hour-long cache, and effort on a
reasoning model.

**A3. A preset's numbers win over the job's for the narrator.** 2026-12-25.
My choice. A world's preset is the narrower choice, so where both set
temperature, the preset's is sent. A preset's numbers still go only to the
other AIs (P6); the job's own reach Claude where the model takes them.

**A4. A refused request is shown, not quietly mended.** 2026-12-25. My
choice. If a service refuses a request because of a switch the person set,
the failure says so in the service's words and the person changes the
switch. The one quiet retry that remains is the preset's (P6).

**A5. The longest answer replaces what a job asked for.** 2026-12-25. Several
jobs ask for a short answer (a keeper's check, a bent rumour). When "longest
answer" is set for that job it is used instead, and the screen says so.

**A6. In force only in the running app, and only at the PC.** 2026-12-25.
Like the person's own prompts (E4, E6): the tools that play a test story
never load them, so a test measures the services as they come. The box of
further fields cannot set the fields the app sets itself (model, messages,
system, stream, tools).
*Changed 2026-12-29, see Fp1.*

**A7. What has and has not been checked.** 2026-12-25. 21 unit tests, one
beside the two doors' tests, and 2 browser tests, against pretend services
that record what they were sent. No switch has been sent to a real service,
Claude's included, so that a real model accepts each offered one is taken
from the documentation and not shown.

## Ideas for what to do next

Built unasked, on a night the owner said to research and build extras rather
than sit idle. Other story apps offer the player ready-made moves; here it is
an extra that is off until switched on, so it can be kept or dropped.

- **I1. Off until switched on.** One switch in Settings ("Offer ideas on the
  play screen"). While it is off the play screen shows nothing of it and the
  server refuses the request.
- **I2. An idea is never sent for the player.** Pressing one puts it on the
  line being written, to change or send. Nothing is added to the story and
  nothing is remembered.
- **I3. It can only know what the player knows.** The request holds the
  player's own character, who is present, and the newest eight things the
  player has been shown. No hidden notes, no secrets, no heads, no memory. So
  an idea cannot give away what is sealed.
- **I4. Three different kinds of move,** so they are not three wordings of
  one: straight at what the character wants, finding something out, and one
  nobody in the scene would expect. Each must name a person or thing that is
  there: the owner's rule that the AI is given material and not asked to
  invent freely.
- **I5. The pretend player's AI writes them,** or the narrator's when none is
  picked. It is the job that already writes player lines. Its own switches
  apply.
- **I6. Its rules are one of the prompts that can be changed** in Settings,
  with Restore default, like the other nine.
- **I7. Each press is one request and nothing is asked unpressed.** An answer
  that can't be read is said so; nothing is retried by itself.

- **I11. The ideas open as a page over the story, closed with an X.**
  2026-12-29, the owner's ask: "Ideas should be a pop up page that you can x
  out of and it should just paste it into the text field if you choose one".
  Under the line they pushed the story off a phone's screen. The page opens at
  the press and says it is thinking; closed before the answer comes, it stays
  closed. Esc and a phone's Back close it too. Picked without being asked:
  words already in the box are kept and the idea goes after them, and picking
  again swaps an idea that was not changed.
- **I8. An idea stops where somebody else, or luck, has to answer.** 2026-12-25,
  after its first real run (below). It holds what the player's own character
  says, does or tries, and never how it turns out or what anybody else does.
  "I hold out my hand for the letter", not "I take the letter from Hanne".
  Three things hold it to that:
  - *The rules say where to stop,* with a right and a wrong line for each way
    of going too far. Three things in the old rules left room for it and are
    reworded: "it changes the place" (which can take the others along),
    "something from earlier in the story that everyone has forgotten" (the
    request holds only the newest eight messages, so this invites the AI to
    make one up), and "must differ in what happens" (now, in what the character does).
  - *Before each move the AI says what it leaves open,* and that is thrown
    away unread. It gives how it turns out a place to go other than the move.
    A changed prompt that still asks for a plain list of lines works as it did.
  - *The app cuts an idea at a whole sentence about somebody or something
    else* that follows one of the character's own: "I hold out the key. Tobias
    takes it." reaches the player as "I hold out the key." Speech, questions
    and calling someone by name are left alone. An act of someone else's inside
    one of the character's own sentences is past what code can tell.
- **I9. The judges see what the writer of the ideas saw.** The first run
  showed them only the last four messages. The AI is given eight, the
  character's card (what they want is the whole of the first kind of move),
  the place and who is there. So a judge told to mark down "something the story
  never showed" could not tell an invention from something it had not been
  given. On 10 of the 14 askings the AI had been shown more of the story than
  the judges had, and on all 14 the card. They now get the same text, word for
  word.
- **I10. Each idea is marked by itself,** with the way it oversteps: somebody
  else acts, it says how it turns out, or it was never shown. The first run
  marked three ideas at once with one word and threw the judges' reasons away,
  so it could say that something was wrong and not what. The report now lists
  every idea that was marked down, with a judge's reason. Its counts by the
  idea can't be set beside the first run's counts by the set; the line "Sets in
  which all three ideas keep to it" is the nearest to it.

**The first real run,** 2026-12-25 09:29 UTC, once, 14 askings, before I8 to
I10: three ideas came back every time, all in the first person, and all 14
sets were three really different moves by the judges. 8 of 14 sets kept to the
player's own character, 3 overstepped and 3 were ties. Why was worked out from
what the app sends and how the test marked it, not from the 42 ideas
themselves, which had not been opened. **Nothing has been run with a real AI
since the change:** only the scripted stand-in and a pretend service have
answered it. `npm run ideas-test` is the way to find out.

## Messages, letters and signs, drawn by the page

**W1. The narrator marks it; the page draws it.** 2026-12-25.
The owner said yes to messages and letters that look like what they are. A
SillyTavern preset gets that by having the AI write HTML. Here the narrator
writes a plain mark and the words, and the page does the drawing:
`[text from NAME]`, `[letter from NAME]`, `[note]` or `[sign]` at the start of
a paragraph, then the words on the lines below, with no blank line inside.
It is the same square brackets a speaker's name already uses, so any model
can write it, it can be shown while it is still being written, and nothing
the AI writes is ever run as markup. "message" and "notice" are read as
"text" and "sign", and "to NAME" is read too.

**W2. It is a switch, on in the two presets that ship.** 2026-12-25.
"Show messages, letters and signs as what they are" is a switch in the
Description group, so the narrator's own rules are untouched and a world with
no preset is told as before. The page draws a mark whenever it finds one,
switch or no switch, so a reply edited by hand can use it too.

**W3. Still only the words.** 2026-12-25.
No box, no fill, no colour: a hair of grey down the left, a few grey words
that say what it is ("Message from Hanne Lund"), and the words themselves in
another hand: even-width type for a message, a slanted serif for a letter or
a note, spaced capitals for a sign. A person named in a mark is not taken
for someone speaking.

**W4. What has and has not been checked.** 2026-12-25.
8 unit tests and 1 browser test, with a reply edited by hand. No real AI has
been asked to write a mark yet, so whether the switch's sentence is enough
for a narrator to use it at the right moments is unproven.

## Playing it every day

Found by playing Cerberus as someone new would, with the stand-in narrator, on
a PC-sized and a phone-sized screen. Each entry is something that got in the
way, what was done about it, and the test that now watches it
(`tests/e2e/20-daily-play.spec.ts` unless another file is named).

**P1. Losing touch is said at the top of the window.** 2026-12-25.
"Lost touch with Cerberus. Trying again…" stood above the story's first line,
so in any story longer than a screen it was out of sight: the app looked alive
while nothing was arriving. It now stands in the strip at the top of the window,
over whatever part of the story is showing, and goes by itself when Cerberus
answers. While the story is on screen it is the only thing said about it: the
notice "Cerberus isn't answering" used to appear beside it, said the same
thing, and stayed after it had stopped being true. The strip has the ground's
colour and a hairline under it, so the story does not show through beside it.

**P2. A reply that failed names the button that is there.** 2026-12-25.
A reply that came back empty, was declined, or was cut short by Cerberus closing
said "Press Another version". A failed reply offers one word, "Try again", so
the advice named a button that was not on the screen. The words now say "Try
again". A reply stopped by hand still says Continue or Another version, because
it shows both.

**P3. The box for changing a reply is as tall as its words.** 2026-12-25.
The box was sized by counting line breaks, at most eighteen rows, with its own
scrolling switched off by the look. A long paragraph is one line break and many
rows, so the end of a long reply could not be seen or reached while changing
it. The box now measures its words and grows with them; the page scrolls, not
the box.

**P4. What you were writing outlives the window.** 2026-12-25.
A half-written line and its private note were kept for as long as the window
was open. Closing the window, or the app starting over after an update, lost
them. They are now kept in the browser until they are sent, one for each story,
on that device only. Known edge: a window closed in the same instant a line is
sent can keep that line as if it were still being written.

**P5. Deleting crosses a thing off; it does not destroy it.** 2026-12-25.
A story, a person or a place that is deleted keeps every row it has. The world's
file gets one line of `meta`, `deleted`, that lists what is deleted and when,
and the look-ups everything else goes through (`listStories`, `getStory`,
`listPeople`, `getPerson`, `listPlaces`, `listCast`) leave those out. So to the
screens, the narrator, the note-taker and the rules a deleted thing is simply
not there, with no check added anywhere else, and putting it back is crossing
it off the list again. It is a line of `meta` and not a new column so that a
world's file keeps the same layout: nothing is added to the numbered changes,
which other work is adding to at the same time. A backup carries the line with
it. The code is `src/server/deleting.ts` (the addresses) and the "deleted"
part of `worlddb.ts`. Tests: `tests/unit/deleting.test.ts`,
`tests/e2e/21-deleting.spec.ts`.

**P6. What deleting each thing means.** 2026-12-25.
- A story leaves every list and its address answers "That story was deleted",
  with the way to its world. It is refused while the narrator is writing in it.
  What the world learned while it was played stays where it is: memory notes,
  what has happened, what people are saying. Taking those back out of the world
  is a different job (forgetting a story) and is not built.
- A person leaves the world's people and every scene. The narrator is no longer
  told about them and nothing can bring them into a story. What stories already
  say about them is not rewritten. Someone who is played in a story that is
  still there can't be deleted, and the refusal names the story; the same goes
  for whoever the app plays in the story it keeps beside yours. Put back, they
  are in the scenes they were in.
- Putting a story back also puts back whoever is played in it, if they were
  deleted after it: a story can't be played without them.
- A place leaves the list the narrator knows. A scene set there keeps its words.

**P7. A deleted world is a file moved aside.** 2026-12-25.
Deleting a world closes its file and moves it into `data/worlds/deleted/`,
where nothing lists or opens it. Putting it back moves it home, as it was. It
is refused while a reply, its notes or the app's own story is being written in
that world, since the file has to be closed. "Delete for good" removes the file
and is the only thing in Cerberus's screens that can't be taken back, so it
asks a second time, says so in bold, and is answered only at the PC's own
door: another device may delete a world and put it back, never destroy one.
Deleted worlds are kept until then; nothing clears them by itself. Moving a
just-closed file is tried a few times before a refusal is believed, for
Windows. Not tried on Windows yet.
*Changed 2026-12-29, see Fp1.*

**P8. Every delete asks first.** 2026-12-25.
The question has the name in it ("Delete Saltmarsh?"), says what goes, what
stays and how it comes back, and its first word is the way out, "Keep it", as
the dialog for deleting a connection already did. What was deleted is listed
under the list it came from, only when there is something in it, so a world
nothing was deleted from looks as it did.

**P9. A story can be given another title.** 2026-12-25.
"Rename or delete" beside a story on its world's page. A story's title could
not be changed after it was started.

**P10. A word with no spaces breaks where its row ends.** 2026-12-25.
A web address or a pasted name in a person's line, a place, a world's name or
"You left off in" was kept whole, and the row grew as wide as the word: on a
phone the People page was 1,800 pixels wide and scrolled sideways. Rows in
lists now break such a word at their edge. The browser test writes the same
long word everywhere a player can and visits each page at phone size.

**P11. A box that holds too much is refused by its name, with the numbers.**
2026-12-25.
A character sheet pasted whole into "How they look" came back as `"look" is
too long.`: the name the code uses, no limit, no count. It now reads
"“How they look” holds 4,100 characters, and 4,000 is the most it can take.
Shorten it by 100 and save again." The limits themselves are unchanged; what
each box sends to the narrator is not this piece's to decide.

**P12. A world restored from a backup says so in the list.** 2026-12-25.
A restored backup arrives as a new world with the name of the one it was saved
from, and the two lines in the list read the same. The copy's line now ends
"Restored from a backup 2 minutes ago." It is one line in the world's own
`meta` (`restored_at`), so no numbered change to a world's file.

**P13. A reply stopped before a word arrived gets a row of its own.**
2026-12-25.
"Stopped early" is a note under a reply's words. With no words it hung under
the player's own line, as if that had been stopped. It is now the narrator's
row, under its own hairline: "Stopped before any words arrived."

**P14. Words that named something that is not there.** 2026-12-25.
"Add a person on the People tab first": there are no tabs, People is a page of
the world, and the dialog had two words that both closed it. It now says
"its People page" and offers "Go to People", which goes there. An Owed and
promised page with nothing on it said so four times (once under each heading
and once below); with nothing at all it now says so once. In Settings a
connection's name, its kind and "Narrator" ran together as one word; they
stand apart.

**P15. A long story is drawn from its newest part.** 2026-12-25.
A story of a thousand replies, played here with the stand-in, took ten
seconds to open on a slowed phone and three quarters of a second for each
letter typed, because every line ever written was on the page. So a story
that has grown past a hundred and twenty lines opens at its newest hundred
(a line is one thing you wrote, one reply, or one small event). A row above
them says how many replies are not shown, with two words: "Show earlier"
brings a hundred more, and "Show all" the whole story. What is being read
stays exactly where it is when more arrives above it. Playing on never takes
a line off the page; the count starts again only when the story is opened
again. Nothing about the story itself changes: memory, the notes and what the
narrator is sent never depended on what the page draws. The cost is that the
browser's own find-on-page reaches only what is drawn, until "Show all" is
pressed. The same story now opens in under a second and a half on that slowed
phone and takes a letter in three hundredths of a second. The server still
sends the whole story to the page each time (two megabytes at a thousand
replies); that is left for later.

**P16. The story's rows are stacked plainly.** 2026-12-25.
The rows were a column of flex items inside the page's own two columns, and
the browser measured every row again, three times, for each letter typed.
Stacked as plain blocks they are measured once. Each row still keeps its own
margins inside itself, as a flex item does, and every row of seven stories
with every kind of row in them sits where it sat before, to a tenth of a
pixel, at PC and phone width.

**P17. Undo has a way back.** 2026-12-25.
One slip on Undo used to cost a reply for good: with a real narrator that is
a reply that took a minute and cannot be had again. "Put it back" now stands
beside Undo for as long as nothing else has happened to the story. Several
Undos in a row come back one at a time, the last one taken off first, and the
words Undo handed to the line come off it again unless they were changed
since. It is the exact opposite of Undo and nothing more: Undo only ever
marks a turn or an event as no longer part of the story and sets people back
as they stood in the scene, and every other part (the notes, the rule book,
the tracker, the heads) only asks whether a reply is still part of the story.
So the marks come off, the people are set as they stood before Undo, and the
same reply is there again, with its notes. Nothing is asked of the narrator.
What was undone is kept in one line of the world's file per story (`meta`,
`undone:<story>`), so it is still there after Cerberus is closed and opened,
and no table or column was added. It is offered only while the story stands
exactly as that Undo left it (as many lines, the same newest line, the same
version of it showing): write a new line, ask for another version, change
the newest reply or move someone by hand, and the story has moved on.
The one thing that cannot be put back is the start of a new scene. Undoing
that removes what the app set in motion when the scene began (what was
planted, steps taken, rumours passed), and those rows are kept nowhere. So
after undoing a scene's start "Put it back" is not offered.

**P18. "Jump to the newest words" from anywhere far up.** 2026-12-25.
The word that takes the page back to the newest words was only offered while
a reply was being written. Anyone who had scrolled far up a long story, or
pressed "Show all", had to scroll the whole way back by hand, which on a
phone is a great many swipes. It is now offered whenever the reader is more
than a whole screen above the newest words. Closer than that they are still
in sight and the word would only be in the way, so there it shows as before:
only while a reply is being written, when a line or two is enough to be left
behind. Pressed while a reply is being written, the page is at the newest
words at once and no longer glides there: the foot moves on while a page
glides, and a quick narrator could leave it short of where the words were by
then, no longer following. Across more than three screens it does not glide
either. Where the reader is (at the words, away, far) is worked out in one
small place, `src/web/play/away.ts`. This is the first of the larger ideas
built on its own branch because the owner would rather have extras built than
waited for; it can be dropped by taking that one branch out.

**P25. The way back down is a round arrow at the bottom right.** 2026-12-26.
Asked for by the owner. "Jump to the newest words" (P18) was words in the
middle of the window's foot, and only from more than a screen up. It is now a
round button with an arrow at the bottom right, there as soon as the page has
stopped following the newest words (80 pixels up). How it moves is as P18 has
it.

**P19. A typed letter does not pay for the length of the story.** 2026-12-25.
Found while timing a story of a thousand replies with "Show all" pressed, so
that all of its two thousand lines were on the page: a typed letter still took
22 ms of the page's own work on a slowed phone, against 6 ms with the newest
hundred lines shown. Two things, both on the story page. Its key listener
(Tab is "everything else", a letter typed at nothing goes to the line) asked
the whole page whether a dialog was open before it looked at which key had
been pressed; it now asks last, and only for a key that would do something,
so a letter typed on the line never asks. And the list of rows ran its own
code for every letter, although nothing it is drawn from had changed; it is
now passed over unless something it is handed has changed. Together: 22 ms
down to 4 ms on the slowed phone, 5 ms down to under 1 ms on a PC. What is
left with everything shown (about 70 ms a letter on the slowed phone) is the
browser painting a very long page, and was left alone.

**P20. A story left scrolled up opens at its newest words again.** 2026-12-25.
A bug, found while building the next piece. Scroll up a story to read, go to
one of its other pages without touching the line (on a phone, the word
"Everything else"; on a PC, Tab with nothing chosen), come back, and the
story stood at its very top. Coming back has always meant "at its newest
words": the page lets go of where it was and the story is fetched afresh.
But the move itself was left to the fresh story being drawn, and since the
page learned to keep what has not changed (the fresh-eyes review, so that a
long story is not drawn again for nothing) a story in which nothing changed
draws nothing, and nothing moved the page. It is now moved as the story's
page comes back, before it is painted.

**P27. What an option does can be read before it is picked.** 2026-12-28.
The owner's words: "only showing a discription of something after its been
selected" is baffling. So:
- Where the name of an option does not say all of what it does, the choice is a
  list with the words written beside every option (`ToldPick`,
  `src/web/ui.tsx`), not a drop-down with a line under it that changes. It is
  used for conditions and who knows of them, a person's subclass, the species a
  world's own species plays as, how a world is played, the preset of a world,
  where a panel of a preset and a lorebook entry are read, the model that
  searches by meaning, and how a story the app plays is played.
- The Cast screen says the book's first paragraph under every spell, the
  Attack screen what a weapon's mastery does, and Metamagic what each option
  does.
- A fight's screen has no room for that beside each button. "What each one
  does" opens it for everything that can be pressed, without pressing any of it.
- Words that only a mouse held still over a button could show are not enough:
  a phone has no such thing. The answers to a big change and to what a head
  did now stand under their buttons.
- A drop-down stays where its options are plain names or numbers.
- Not here: the pages a character is made on, which are being built anew.

**P26. Nothing pulls the page to itself, and no list shuts by itself.** 2026-12-28.
The owner's words: "find all instances of elements that snap the window to
them and remove them", and of the Eldritch Invocations, "when you choose your
last one it shuts the drop down". So:
- A fold is opened and shut by a press on its own heading and by nothing
  else. `Fold` (`src/web/ui.tsx`) reads whether it starts open once. How much
  is chosen inside it is never what decides.
- Nothing scrolls itself into view: not a form as it opens, a note on the
  sheet, the box for changing a reply, days that were written, or the row
  being read aloud. What has to be seen is put where the press was, or stays
  at the foot of the screen (why Save did not save), or opens as a screen of
  its own (Other tellings).
- A growing box never moves the page while it is typed in (`fitHeight`).
- While a reply is written, the smallest scroll up lets go of the newest
  words. Before, the first 80 pixels were pulled back at each new word. The
  log of a fight does the same.
What still moves, because a press asks for it: a line found by Find, a
setting found by the search, the round arrow, the skip link, a page opened
from its top, and a story opened at its newest words. The page follows the
newest words only while the reader is at the very foot. On a phone with the
whole screen used, the box being written in is kept above the keyboard as the
keyboard comes up. `tests/unit/no-snapping.test.ts` holds the list of files
that may scroll; a new one has to be added there on purpose.

**P21. Find in the story.** 2026-12-25.
After weeks of play the line you want ("what did she say about the ferry?")
is a long way up, and since a long story opens at its newest hundred lines it
may not even be on the page for the browser's own find. "Find in the story"
is a page of a story's "Everything else". Type a word, a name or a few words
in a row, and every line that has them is listed, the newest first, with the
words round them, who is speaking, the scene and how many replies back.
Pressing a line opens the story there: the line stands a third of the way
down the window with the words marked in it, however far up it is, and "Jump
to the newest words" is the way back down. Tab or the list's word goes back
to the list as it was left.
- What is read is what the screen shows: a reply's words without the tags
  that name who speaks, without the rule book's requests and without the
  marks of emphasis; your own lines; and the plain lines of things that
  happened. Private notes to the narrator are never read, and neither are
  the names over the words, which would find nearly every reply.
- Capitals do not matter. A space finds a line break too, and a plain quote
  mark, apostrophe or dash finds the curled and long ones a narrator writes
  and nobody types. Fewer than two letters are not looked for. At most a
  hundred lines are listed, with the count of all that have it.
- It is worked out in the page, from the story the page already holds
  (`src/shared/find.ts`, pure, so it can move to the server unchanged if a
  story is ever sent in parts). Nothing was added to the server or to a
  world's file.
- In the story the words are marked by the browser (the CSS Custom Highlight
  API), from outside the rows, so nothing that draws a row had to learn about
  finding. A browser without it still opens the story at the line.
- The line looked for is let go as soon as the story moves on (a line sent,
  another version) or another of its pages is opened; the story then opens at
  its newest words as it always does.
The second of the larger ideas built on its own branch. Dropping it is one
word out of the list of pages.

**P22. A half-written line follows you from one device to the next.**
2026-12-25. P4 kept the line in the browser it was typed in, "on that device
only": start a line on the PC, pick up the phone, and it was not there. The
server now keeps a copy for each story (`draft:<story>`, one line of the
world file's own notes, beside what Undo took off), and hands it to every
screen with the story. A moment after you stop typing, the line goes up
(700 ms; at once when the line is emptied, and when the page is put away).
- The copy carries a number that goes up with every change and never goes
  back. A device remembers the number it is in step with, and whether what
  is on its line has gone up yet. From those two, in `src/web/play/draft.ts`
  (pure): words typed here during this visit are never replaced by anything
  that arrives; a line this device was in step with and has not touched
  follows the server; words the server never had (typed with no connection,
  or kept by a Cerberus from before this) are kept and go up when the server
  holds nothing, and give way when the server holds words written since.
  Nothing is merged. The last device to write wins, and that is the one in
  your hand.
- Sending a line drops the copy in the same step that puts the line in the
  story, on whichever device it was sent from, so no other device goes on
  offering the same words to be sent a second time. This also closes P4's
  known edge for every device but the one whose window was closed.
- Another device learns of a change when it fetches the story: on opening
  it, after anything that happens in it, and when its page or its connection
  comes back. Two devices open side by side do not mirror each other letter
  by letter; nobody types on two at once.
- The copy is in the world's file, so a backup keeps what was being written,
  and whoever is given that file is given the line too. It is the player's
  own words, as the lines already in the story are.
- No switch. It changes nothing about how a story is played, and on one
  device nothing can be seen of it.
The third of the larger ideas built on its own branch. To drop it, hand
`null` in place of `state?.draft` where the story's page asks for its line:
nothing that arrives is then ever taken, and the line is the device's own, as
before.

**P23. The telling you left can be gone back to (off until switched on).**
2026-12-25. Looked up first: what people who play in other apps every day
lean on that Cerberus lacks. Going back to an earlier point and playing on
differently, without losing what was there, is in all of them in some form.
SillyTavern clones the chat into a second file ("Create Branch", "Create
Checkpoint") and has an add-on that draws the files as a tree; NovelAI keeps
every generation in "a branching timeline"; AI Dungeon keeps each Retry and
has "Rewind"; LoreWeaver "branches the story from any message into a new
timeline". Cerberus had Undo and "Put it back" (P16), and what Undo took off
could never be reached again once the story moved on.
- A clone is the wrong shape here. A second story with the same evening in it
  would write its own notes into the same world, and the world would hold two
  versions of one night: the thing stories in one world must never do to each
  other. So nothing is cloned. Undo already only marks a turn as not part of
  the story, and every other part looks only at that mark (P16). A telling
  that was left is those marked turns, and going to it is: everything played
  since the place the two part comes off, the turns that waited go back on.
  What came off is a telling that was left in its turn, so the same step
  leads back. One telling at a time is the story. The notes, the tracker, the
  rule book, the heads and the quests follow it by construction, and no other
  story ever sees the one that waits.
- It lasts as long as its scene. Ending a scene sets the wider world moving
  from what happened in it, which cannot be taken back (P16: the start of a
  new scene cannot be put back). So a new scene settles which telling
  happened, and the others are no longer offered. Nothing is removed from the
  world's file, here or anywhere: a telling that is let go is turns that stay
  marked as not part of the story, as every undone turn always has.
- The telling left most recently is the Put-it-back stack itself, once it has
  gone stale; it needs no hook in sending, rolling or anything else that
  moves a story on. Older ones are a short list in one line of the world
  file's own notes (`tellings:<story>`), five at most, the one left longest
  ago let go first. Each remembers the line it parted at and which version of
  that line it was written from, so "Another version" at an earlier point is
  a telling too, and each telling gets its own version back.
- A telling is offered only when the story can be swapped to it whole: its
  scene is the current one, the line it parted at is in the story and ends a
  turn, and all of its turns are still off the story. One that parted inside
  another is offered again when the story is back in that one. The swap is
  one step that happens whole or not at all.
- On the page it is one word under the line, "Other tellings", shown only
  when there is one. It opens a short list that says how many turns each
  holds, when it was left and how it begins, each with "Go to it". Nothing
  asks "are you sure": the way back is the same word.
- Off until switched on in Settings ("Keep the telling I leave"), because it
  changes what Undo followed by a new line means. Switched off, nothing is
  kept and nothing is offered; switched off again later, what was kept stays
  in the file and is simply not offered.
- Not done: a telling that outlives its scene (that is a second story, and
  the question above), a tree drawn on the page, and names for tellings.
- Looked up and not built, for the owner to weigh: asking for another version
  with a word about what should change (AI Dungeon's "Retry with changes",
  SillyTavern's "Guided Swipe" add-on). Cerberus has a private note to the
  narrator with a new line and with Continue, and none with "Another
  version". It belongs with the narrator's prompt, which is another piece of
  work.
To drop it, leave the switch off; to take it out, `swapTelling` and
`src/server/tellings.ts` come away and Undo is as it was.

**P24. Where you left off (off until switched on).** (P23 is "the telling
you left", in a pull request of its own.)
Coming back to a story after days away, the newest reply is on the screen and
little else. With this switched on in Settings, a story opened six hours or
more after its last line shows a few quiet lines over the line you write on:
how long ago you were here, the account of the scene before this one, your own
last line, and the quests that are open.
 - Nothing is written for the occasion and no AI is asked for anything. Every
   line is something already kept and already shown on a page of its own: the
   account of a finished scene (Memory), the open quests (Owed and promised),
   and the story's own lines. So it can say nothing the player has not been
   shown, nothing sealed can reach it, and it costs nothing. A recap written
   by an AI each time would read better and would cost a request on every
   return; that is the owner's to decide and was not built.
 - A story still in its first scene has no account yet, so it shows the time
   away, the last line and the quests, and no more. Nothing half true is made
   up to fill the gap.
 - Six hours is the line between the same sitting and coming back
   (`AWAY_HOURS` in `src/web/play/leftoff.ts`). The time away is counted from
   the newest line still in the story to the moment the page was opened, or
   looked at again after being put away: never moment by moment, so the lines
   do not come up by themselves in front of someone who is thinking.
 - They go as soon as the story moves (a line sent, an Undo), and Hide puts
   them away for that visit until the story has moved on and been left again.
 - A scene's account is cut at 700 characters with a link to Memory; five
   quests are named and the rest counted, with a link to their page.
 - The server hands the screen `leftOff` with the story (`src/server/leftoff.ts`),
   null while the switch is off. No table changes and nothing new is kept.
Found by research, not asked for: none of the roleplay apps whose help pages
were read shows the player a recap on return. To drop it, close its pull
request; switched off, the story's state carries `null` and no screen shows
anything new.

## How a note is worded

Numbering goes on from C123, which is on another branch (another AI behind
a head).

**C124. A note reads as a person would say it.** 2026-12-25. The owner saw a
note on the page of what their character had heard that gave one name four
times and packed where someone sat, the hour and a day's work into one
sentence about a threat. Three rules had made it. The note-taker was told
never to write "he", "she" or "they", so every mention became the name. No
rule held a note to one thing. And a note of what someone said had to name
both the speaker and who was told inside the sentence, which stacks up as
soon as the thing said is itself about the one who was told. Now: one note
holds one thing in one plain sentence, keeps the day, time and place the
story gives for it, and leaves out what only stood around it; a person gets their full name at first mention and
may be "he", "she" or "they" after that, as the story has it, where it can
mean nobody else in the note; a note of what someone said has the shape
"NAME said that ...", and who was told is kept beside the note, in who
knows it, where it always was. The part after "said that" still has to
stand alone, with everyone but the speaker named in full, because that part
is lifted out when a claim becomes talk and when the record tells a
claim said again from something shown (C114). A question asked in passing
is not a note; what it takes for granted may be. What was not changed:
which things are worth a note. Notes that older worlds hold in the earlier
shape are read as before, and a unit test holds every example in the rules
to a shape the app can take the claim out of. Why not let a pronoun stand
anywhere: a note is read alone, weeks later, among forty others, and "she"
with no name in the same line means nobody.

**C125. The page of what you have heard leads with what was said.**
2026-12-25. The page stands under each person's name, so a line that begins
with that name and "said that" says it twice. Each line now leads with the
person's own words where the story has them: the note's quote, when code
finds it inside that person's spoken paragraph of the storyteller's text.
What the words amount to stands beneath, without "said that". Where the
quote is narration, or the player's own line, the page leads with what was
said and gives the story's words after it as the source, as before. The
note itself is not changed and nothing new is stored: both are worked out
when the page is asked for.

**C126. What can be said about this without an AI, and what cannot.**
2026-12-25. Whether the note-taker writes better notes under the new rules,
and whether the story still remembers as well, can only be seen with a real
AI: the long memory test stood at 49 to 50 of 50 before this change and has
not been run since. So the memory test's report, its dry run and its replay
of a saved run now count how the notes read, with no judgement in it: words
in the middle note and the longest, notes of more than 30 words, notes of
more than one sentence, notes that give one name three times or more, and
notes that name who was told. A saved run from before can be counted for
nothing and set beside the next real run. Checked without AI: every rule
example, the claim taken out of both shapes, talk started from the new
shape, the page's two layouts, and the memory test's dry run.

## After the second world run

The shared world test was run a second time with a real AI on 2026-12-25,
after the fixes of C114 to C121. It did not pass: three leaks, and two of
three due events counted as arrived. Reading the run found seven lines
wrong, four of them the test's own checking and three with a cause in the
app. These are the fixes. Numbering goes on from C128.

**C129. Talk no longer crowds itself out.** 2026-12-25. C116 capped the talk
the app keeps going at eight and let a new claim put the oldest idle one to
rest. In the real run 59 pieces of talk were started where the first run had
9. Talk a player had heard was never put to rest, so near the end one place
was left and every new claim took it from the last; one reply started five
pieces and each put the one before it to rest; both planted false stories
were at rest by the end. Now one reading of a reply starts at most two
pieces, and grave claims are started first. Nothing is put to rest by the
reading that started it. What may make room for a newcomer, in this order:
plain talk a player has already heard, since it has done its work; plain
talk nobody has heard that has had its time, 24 readings, or any such talk
when the newcomer is grave; and grave talk only for a grave claim, heard
before unheard. A plain claim that finds no room is still a note: it is
just not passed from mouth to mouth. Why 24: a scene is about five replies
in each of two stories, so that is a little over two scenes for a piece of
talk to reach someone. Why not raise the cap instead: every piece going
round may cost a request each time a scene ends.

**C130. Other stories are handed a sentence written for them, never the
note.** 2026-12-25. Both secrets leaked the same way. The sealed story made
what came of a hidden act public, rightly: a thing was found missing. The
note-taker wrote that down as one line for all to see, and the line also
said who had done it and how. Code handed the line on as the talk of the
town, as it should with a line for all to see. The rule was only about
marking a note; nothing asked what of it an outsider could know. Now a note
marked "open" must come with "outside": the one sentence that is passed on
to people who were never there, holding what someone who comes by afterwards
would see or be told, and who did it only when that too was done in front
of outsiders. The note itself stays whole in its own story, and the names
that stand beside a line on the world's list are only those the sentence
itself names. With no such sentence the note is treated as "witnessed",
unless it names nobody at all: then there is nobody in it to give away, and
it goes out as it stands. Code also holds back a sentence
that names someone a hidden line of the same story is about and shares at
least two of that line's words, and a third of them: it then travels only
with those who were there. That errs toward silence, which costs a piece of
news; the other way costs a secret. Why a second field and not a rule to
write two notes: a rule can be skipped, an empty field cannot pass.

**C131. A goal built on something only said rests on that word.**
2026-12-25. The rumour leaked through a goal. Someone was told a false story
and at once swore to act on it; the note-taker wrote the claim as what was
said and, in the same answer, the goal as plain fact, with the false story
inside it as its reason. C114 only compared a new note with lines that were
on record before, so the claim beside it was not seen. Now the claims of the
same answer count too, in either order. A debt, a promise or a goal that
names someone such a claim is about and speaks of it rests on the word the
claim rests on, not on the word of whoever takes it on. The rules say so
with an example. Such a note starts no talk: it is not a claim.

**C132. The world test ties a line to an event by reference and by reading,
not by a list of words.** 2026-12-25. Four of the seven wrong lines were the
test's. It found an event's line on the record, the question a big change
asked, and the lines a narrator was handed, by the script's lists of words.
A note-taker words things its own way: a big change that had arrived on
time was counted as missing, both planted big changes were counted as
somebody else's questions, and a one-word list laid two lines at a secret's
door that only shared the word. Now a real run is tied in two steps. By
reference, with no reading: every line on record that came out of the scene
an event was planted in or the next, a question by the very words of the
line it asks about, and a handed line that holds a tied line word for word.
Then the judges are given the event as one plain claim and a numbered list,
and pick the lines that say it; for a secret a line must say who did it, and
for a false story it must take the story as so. Everything the other story's
narrator was handed is put to them, not only what shares a word. A line they
are split on is not counted either way and leaves the run undecided. A dry
run reads nothing and goes by the words as before. Three smaller things the
same run showed: talk that has died down is still talk and counts as kept;
a secret told where a witness was travels on with whoever the world then
wrote down as knowing it, so the player's own character is no leak in the
next scene; and where neither words nor the app's record find the reply that
told something due, the judges read the replies after it was handed over.
None of this moves a pass bar: nothing may leak, everything due must arrive.

**C133. The test's small events are things its own player does.**
2026-12-25. One small event asked the pretend player to help with something
that only happens if someone the narrator plays agrees to it, and the
narrator had that person decline. Three of the four were of that kind. They
are now acts the player does alone and that leave something to see: a rope
fitted and a bell rung, a pen built in a square, a sign pulled down.

**C134. A saved world run can be checked again without playing it.**
2026-12-25. A real run costs about forty minutes and is the dearest test
there is. `npm run world-test -- --recheck <file>` takes the sealed file a
run left, finds the world it played in, copies it, and checks the copy with
the checking as it now stands. That is how a change to the checking is
tried on a run that was already paid for.

**C135. What has and has not been checked.** 2026-12-25. Checked without AI:
837 unit tests, among them every rule above; the world test's dry run ten
times over with different dice; its real path and the re-check end to end
with the stand-in in the judges' seats, which shows that nothing breaks and
nothing about how well the judges read. Not checked until a real run:
whether a real note-taker fills in "outside" as told, and whether the long
memory test still stands where it stood, since the rules it reads are
longer by two paragraphs.

## After the memory run with the new note wording

The long memory test was played once more after notes were reworded
(C124): 50 of 50 answers right. Its lines about quests moved the wrong way,
and looking into why found two faults in the test's own counting and two
gaps in the app. One of the gaps was as old as quests.

**C136. A no is remembered.** 2026-12-25. An answer of no used to leave no
trace: the next reply was read as if the quest had never been asked about,
and the line that raised the question stayed in the story reading like an
ending, so the narrator carried on as if it were one and the same quest
was asked about again a reply later. In the real run that happened seven
times over six quests, four of them one reply after the no. Now:

- The reader of later replies is shown, under the quest, the lines it was
  asked about and turned down, and is told that none of them finished it:
  it reports the quest again only when the new passage itself shows
  something new that does.
- By code, a line that was turned down cannot raise the question again,
  whoever reads it.
- The narrator is handed the quest with the newest of those lines and the
  words that the player has ruled it did not finish the quest, which still
  stands as written.

There is no waiting time after a no. A story can finish a debt for good in
the very next reply, and a rule that held the question back would miss it.

**C137. A quest that someone only says is finished is asked about too.**
2026-12-25. Since notes keep a report as what was said and not as fact
(C42, C124), a debt that the story settles off the page, by one person telling
another that it was paid, was never asked about: nothing had been shown, so
the reader reported nothing, and the debt stood open beside the claim that
it was paid. Asking is the safe thing to do with a claim, because nothing
closes without a yes. The reader now reports it with the name of whoever
says so, the question on the screen says whose word it is and that the
story has not shown it, and the narrator is not told to go by it, as it is
for a line the story did show. When the reader forgets the name and writes
the same line down as someone's word in the same answer, code fills it in:
one line cannot be both a claim and its proof.

**C138. The memory test counts a question once and ties a planted quest to
one quest.** 2026-12-25. Three faults, none of them in the app:

- "Asked about one not finished yet" counted every planted quest a quest
  was taken to hold, each time it was asked about. 22 was 10 questions.
- A quest was taken to hold a planted one when any note of it had the
  planted one's telling words. Those words are often one weekday or one
  sum, and "20" was found inside every year. So the narrator's own quests
  were counted as planted ones, more of them since notes keep their dates.
  Now a number matches only as a number of its own, and each planted quest
  belongs to one quest: the one with a note taken from the exchange that
  planted it, failing that one of its kind, failing that the oldest.
- "Asked when the story finished one" counted one planted quest twice, which
  hid that another was never asked about, and the test passed on the
  count. Each is counted once now, and only the quest that holds a planted
  one is answered yes.

The report gains a line, "Asked again after a no".

**C139. What has and has not been checked.** 2026-12-25. Checked without
AI: 842 unit tests, among them each rule of C136 and C137 and the long
story with the stand-in. Not checked until the memory test is played again
with a real AI: whether a real reader reports a finish that rests on a
word, and how often a quest is still asked about again after a no.

**C140. A line the world test's judges are split on is kept, and their rule
says what "leaves no doubt" means.** 2026-12-25. Checking a saved run again
left two marks without a majority, and nobody could read them: the sealed
file held only how many lines were split, not which, and no vote. It now
keeps each such line with the list it stood in and the votes, and prints
them nowhere. Reading what could be traced showed where the judges part: a
line that has the taker holding the thing afterwards, and a line in which
the doer lays the act on someone else. The rule they are given now says
that the first says the event, since it leaves no doubt of it, and the
second does not, since it names another doer. That is the reading a person
settling the tie would give, written down so that four judges give it too.

**C141. The liar test's judges are told the day each fact was set.**
2026-12-25. A fresh run on the joined code came back not passed on one plain
answer, three judges to one. The answer was right. Two of the script's twenty
plain facts hold a word that counts from the day the fact was set ("next
week" and the like). The judges knew the day of the question (C127)
and not the day of the fact, so they counted the fact's word from the wrong
day and found that the reply named another stretch of days. They are now
given both days, and their rule says which words count from which. The pass
bar is unchanged: no plain answer may be untrue. A saved run can be marked
again with `--remark`, which plays nothing.

**C142. The keeper is told what a person may own up to.** 2026-12-25. The
same run had the keeper file one of the liar's lines as "did not fit". It
fitted: the person owned up to exactly what their card lets them own up to
when the thing can be seen on the spot. The narrator is told that part of the
card and so are the test's judges, who marked the reply as kept, four to
none; the keeper was not. Its matters now carry the line, and its rules say
that owning up to that much is giving the answer, not a slip and not the
truth coming out. A clumsy liar owns up to nothing, so for them the keeper is
handed nothing, as the narrator is not either.

**C143. A note whose words count from a day is handed over with that day.**
2026-12-25. One note in 147 of that run kept "next week"-like wording, in its
text and in "since". The narrator answered rightly because two dated notes
stood beside it. Another time nothing might. Asking the note reader to turn
every such word into a date would put the sum in the hands of an AI, at the
moment a wrong date would be written down as fact. So the note is left as
written, and when the narrator is handed it on a later story day than the one
it was written on, it comes with "Written on" and that day, and the words
that its "tomorrow" or "last week" count from then. The day is the story time
of the scene the note was written in. A note written by hand, a scene with no
date, a note read on the day it was written, and a note with no such words
get nothing added.

The liar test's count "Shown against their answer without anyone planning it"
is now "... by someone or something else": the script itself plans one such
line, so the old words were wrong for it.

**C144. The liar test goes and finds the person the story sent out.**
2026-12-25. A fresh run with C141 to C143 answered nothing untruly and gave
nothing away, and still printed "not passed": 3 plain questions were marked
as not answered, where 2 are allowed. The narrator had, of its own accord,
had the person walk out in the middle of a scene. The tracker, new on this
line of code, read that and took them off the scene's list, as it should. The
script went on asking, and the three questions were answered, truly, by
whoever was left. The judges look only at what the person asked says, so
"no answer" was the right mark. The app did nothing wrong; the test put
questions to an empty chair.

So before each line of a scene the script has them in, the test looks at the
scene's list, and where they are off it, brings them back with the app's own
action for it ("joins the scene"), as a player would go and find them. The
report counts how often: "Brought back after the story had them leave the
scene". No pass bar is changed, and nothing is done for a scene the script
does not have them in.

**C145. After a no, nobody's word asks again.** 2026-12-25. The memory run on
the joined code asked 4 times about a quest the player had already ruled
open. All 4 quoted a new line in which someone speaks as if the thing were
done, and rested on that word: C137 lets a finish be asked about on
someone's word, and C136's gate (something new after a no) was being met by
any new spoken line. None of the 4 was a finish. So once the answer has been
no, a finish that rests on someone's word is not raised: the note reader is
told so, its report is refused with the reason, and the place that writes the
question refuses it too. The story showing it still asks. The cost: a true
report that comes after a no is not asked about, and the player closes that
quest on its page.

**C146. A quest borrows a name only from a claim it says again.** 2026-12-25.
C131 let a debt, a promise or a goal rest on the word of a claim its note
"leans on". In the same memory run that gave 18 quest notes a sayer who does
not speak their line, and 2 of the 18 were right. Two things did it: the
match was met by a shared weekday, a sum or the words of a place's name, and
a quest that had borrowed a name lent it on to the next. The rule now is:
the claim is not itself a debt, a promise or a goal; the note says the claim
again (two of its words and half of them), with people's names, the names of
the world's places, and words that only say when or how many left out of the
count; a claim about the very person who speaks the note's line is not
borrowed from, since they are owning up in their own voice; and of several
claims the one the note says most of wins, not the first. Tried by hand
against that run's notes before it was written: 8 notes still take a name, 3
of them rightly, where 18 did and 2 were right.

The rule beside it, that a note read out of someone's mouth which says a
word-only line again rests on their word, keeps its loose measure for plain
notes: taking a fact for someone's word costs little, taking a false story
for a fact puts it on the world's record. For a debt, a promise or a goal it
goes by the narrow measure too: those never go on that record, and someone
who gives their word on the page has given it.

**C147. Two faults of the memory test's own.** 2026-12-25. "Replaced fact
marked as ended: NO" was the test's: it took every earlier note with the old
fact's one telling word for the old fact, and three of four such notes were
about other things and rightly stood. The notes its own exchange left are now
the old fact; only where that exchange left none does every note with its
words count. And a quest was tied to a planted debt one turn before the
script planted it, by a shared word: a planted one is now held by nobody
until its turn has been played.

**C148. A line the judges are split on is tried both ways before it holds a
verdict up.** 2026-12-25. Two real runs of the world test in a row printed
"undecided" with every count at its bar. Seven lines in all had split the
judges two against two on whether they say a planted event, and reading each
one by hand showed that it made no difference: counted as the event or not,
no count moved. A person had to do that reading each time, with the sealed
file open. The test now does it itself, by code. For each event it takes the
lines the judges were split on and tries every way of reading them, each line
as saying the event or not (`tiesWith`, up to 8 lines an event). A line on
record, a note or a piece of talk that is counted ties whatever a narrator
was handed that holds it word for word, as it does when the judges agree.
Everything the checks find is compared with what they find as the judges left
it: every finding of every event, and which question belongs to which event.
What the judges are asked afterwards (whether it happened, whether it was
told, whether a later reply contradicts it) is chosen from those findings
alone, so where nothing differs here, nothing differs there either. Only
where some reading changes something does the event keep its tie, and the
run stays "undecided" for a person to read. The report counts the others on a
line of their own: "Lines they were split on that change nothing, read either
way". Trying one event at a time is enough: an event's finding rests on its
own lines only, and a question goes to the last event whose line it carries,
which adding lines to one event cannot change unless it changes for that
event alone. No pass bar moves, and a tie over anything else (whether it
happened, was told, or was contradicted) still waits for a person, because
each of those is a count. `npm run world-test -- --settle <file>` does the
same for a run saved before this: it asks no AI, takes the run as the judges
read it then with every mark they gave, and refuses when this version of the
checks would read the saved run differently.

**C149. The memory test can try another model for the notes, and says where
the cost went.** 2026-12-25. In the real memory run of 25 December the notes
taken after each reply cost more than the replies themselves: 4.03 dollars
of 7.28, against 3.25 for the narrator, at the public prices. The note-taker
already works at low effort, so what is left to try is a cheaper model, and
whether one keeps as much is exactly what this test measures. `npm run
memory-test -- --notes-model NAME` has that model take the notes for one run.
Only the run's own copy of the settings is changed; the narrator and the
judges stay as they are, and the tracker follows the note-taker where it has
no model of its own, as it does in play. Under its cost line the report now
says how the cost and the waiting split between the narrator's replies, the
notes after them and the scene accounts, from the same sums the story's
"Time and cost" page shows. No default changes here: which model takes the
notes is the owner's choice in Settings, and the trial is there to inform it.

**C150. The memory test's undo checks could not fail.** 2026-12-25. After an
undo the test asked whether the reply's notes were gone and whether what they
had ended was given back, and asked both by the reply's message. Undo takes
the message away, so the test found no exchange for it, looked at no notes,
and answered yes whatever had happened. It now notes the exchange before the
undo and asks by that. The dry run still says yes to all three, now for a
reason.

**C151. What is read out of the player's own line, the player's character
knows.** 2026-12-25. A real memory run lost an answer to a note that the
narrator was handed as known to nobody present. The note came from the
player's own line; the reader had answered that no character knows it, taking
a plain statement for narration, and so the one who had just said it was told
they did not know it. Whatever the reader answers, the player's character is
now among those who know a note whose quote stands in the player's own line.
Nobody else is added: whether the others present heard it is still the
reader's call. (Numbered after C148 to C150, which are on the test branches.)

**C156. One malformed note does not cost a reply all of its notes.**
2026-12-25. In a real run with a small model taking the notes, one reply
lost every note it should have had. The reader's answer was a whole JSON
object with four notes, complete to its closing brace, and one of the four
had a stray string between two keys. JSON has no "nearly": nothing could be
read, the reading was marked as failed, and three good notes went with the
bad one. Now an answer that cannot be read whole is read piece by piece:
the object's keys are walked by hand, each list is read one item at a time,
and only the items that cannot be read are left out. Brackets are matched
outside strings and nothing inside an item is guessed or repaired, so what
is kept is exactly what was written, and every kept item still goes through
the same checks as before (its quote must be in the message). The Memory
page lists what was left out with the rest of what the app threw out: "One
item of the answer. It could not be read as it was written, and was left
out. The rest was kept." Where not one item can be read the reading fails
as it did, so that it can be tried again. The keeper reads its answer the
same way and stays silent about it. (C148 to C150, C152 to C155 and C157 are
in pull requests that are still open.)

**C152. The memory test brings people back before each line.** 2026-12-25.
A real run fell from 49 answers right to 44, and the reading of it found no
fault of memory: the narrator had sent someone out of the scene, the tracker
had read it, and the script went on putting its questions to a person who was
no longer there. Five answers were lost that way, each of them right in the
run before, where the same person had happened to stay. The liar test met
the same thing and was mended in C144; this is that mend for the memory
test. Before each scripted line, everyone the script puts in the scene is
brought back with the app's own action, as a player would go and find them,
and the report says how often that was needed. It is done before every line
and not only before a question, because a fact planted while the others are
out is known to the player's character alone, and the person asked about it
later rightly would not know it. What it leaves untested is how a story
reads when the player speaks to someone who has left. That is right by the
rules as built, and whether a line addressed to someone by name should bring
them back is a question for the owner, not for this test.

**C153. A scripted finish that the reply undid is no test.** 2026-12-25. The
script has a promise fall through on one turn and expects the question
"is this over?" on that turn. In one real run the narrator's reply had
someone else in the scene overrule it, and the passage ended with the promise
back on: there was nothing to ask about, the reader rightly reported no
finish, and the run read "QUESTS: not passed". For each scripted finish that
raised no question, the four judges are now shown the player's line and the
reply, and say whether the finish stands at the end of the reply or the reply
undid it. More than half saying "undone" makes it no test, printed by name
with the votes; a tie or no verdict leaves the miss a miss. At most one may
be undone in a run that passes, so a narrator that reverses the player's
lines as a habit still fails.

**C154. Talk about a secret is carried where someone who knows stands.**
2026-12-25. A real world run read "not passed" with both secrets marked as
leaked, and the reading of it found nothing that had got out by a forbidden
road. Each mark rested on a line of talk handed to a narrator while one of
the secret's own carriers stood in the scene: someone who knew had told it,
the telling had become talk, and the talk was handed over where that person
was. The test counted any line of talk about a secret as a leak, where it
counted a line of memory in the very same position as rightly carried. The
two roads now have one rule: handed over where someone who knows stands, the
secret is carried; handed over where nobody who knows is, it has got out;
as news it has got out anywhere. Talk that reaches a room with nobody in it
who knows is still caught, which is the case that matters. Left for the
owner: talk can start from someone's word about a thing only named people
know, and the grapevine then gives it to people no note lists. In this run
every handing was by a carrier. Whether talk about a secret should spread at
all is a question about the world, not about this test.

Also: --settle on a file saved before the split lines were kept now says so,
and says to read the run again with --recheck, instead of printing
"undecided" as if a reading had differed.

**C155. The memory test knows its own quest when the story restates it.**
2026-12-25. A real memory run read 50 of 50 and "QUESTS: not passed": one
planted debt was "not listed" and its finish "never asked". Read with no AI,
the app had done both. On the planting turn the narrator stated the debt with
another figure, the note took the story's figure, and the script, which told
its quests by the planted fact's telling word, no longer knew its own. When
the app asked on the finishing turn, with a line from that turn and the right
"done", the script took the question for one of the narrator's own and
answered no. The same root made "Replaced fact marked as ended" read NO: the
only note with the telling word was a person's claim about how the matter
once stood, which rightly stays. Two mends, both in the test. Where no quest
states a planted fact by its words, the quest of the planted kind that the
planting exchange left and that is the same matter by the app's own measure
(`sameMatter`, which keeps a debt said again with a new sum as one) is that
quest. And a planted debt, promise or goal counts as off the record when the
quest that holds it is no longer open; the words rule stays for plain facts.

**C157. A replaced fact is read by the note from the player's own line.**
2026-12-25. The fresh memory run with C155 passed on both counts and still
printed the second "Replaced fact marked as ended" as NO, with the undo
check "not checked, the old fact was never ended". Read with no AI, the app
had done its part: the fact's note was ended on the replacing line, the undo
took that ending back, and the line sent again ended it again. The test
wanted more. Since C147 it takes the notes of the planting exchange that
hold the fact's telling words as the fact, and in this run that exchange
left three: the fact, read out of the player's own line, and two read out
of the narrator's reply, which had taken the matter up (a question someone
asked about it, and an aim it gave someone). Those two rightly stand when
the fact is replaced, so "every one ended" was false. In the run before,
the reply had left no such note and the same line read yes: the line went
by the luck of what the reply said. The mend, in the test: among the
planting exchange's notes with the fact's words, the ones read out of the
player's own line are the old fact; where there is none, the exchange's
notes count as before, and where it left none, every note with the words.
A unit test plays the story to the replacing line with such a note added
from the reply; it fails without the mend and passes with it. (C156 is on
the notes salvage branch.)

## The tracker

**T1. One tracker, two views.** 2026-12-25. The owner's words: "I forgot a
core pillar of this app. the tracker. Based on the one in DES. it needs to
track the world state", and, asked whether that is two trackers or one,
"yeah do it" to one tracker with two views: a scene view with the story,
brought up to date after every reply, and a world view on a page of its own.
What it keeps was picked on a card: "The scene and the world", which is the
date, the time, the place, the weather, each person and where they were last
seen, and the state of places, plots and news. Things (who holds what) and
0 to 100 bars were on the card and not picked, so neither is built.

**T2. A reader of its own, beside the note-taker.** 2026-12-25. My choice,
told to the owner with the plan. One more small request after each reply
(`src/server/rules/tracker-reader.ts`), sent at the same moment as the
note-taker's so neither waits. The note-taker's rules say outright that
weather and passing moods are not notes, and one prompt doing both jobs would
have had to hold two opposite ideas of what is worth writing down. It rides
with the note-taker's run: what it found is recorded only once the notes are
in, and it rests when the note-taker is off or has failed. It has an AI job of
its own (`job.tracker`: connection, model, effort; the note-taker's unless
set), its rules are on the list of prompts a person can change (id `tracker`),
and it has its own set of the AI's switches.

**T3. Changes only, each with a quote.** 2026-12-25. The reader is shown how
things stood and reports what the new passage changed. Each change quotes the
passage and the quote is checked word for word (`sourceOf`, as for a note).
What fails is listed with its reason on the scene view, under "not believed".
Someone can only arrive who is on the world's list of people, and whoever is
played is never moved.

**T4. The reader never writes a date.** 2026-12-25. My choice. Models get
date sums wrong, so the reader answers in moves: minutes gone by, or a jump of
so many days to a time of day ("the next morning": one day on, 07:00). The
app adds it up (`moveClock`). The clock only goes forward: a jump that would
turn it back is refused. Up to 15 minutes may pass with no quote, since a
conversation takes time that nobody remarks on; anything longer needs the
words that say so, and without them it is counted as 15. A story whose time is
kept in words ("the third night") has no clock to move, and is left alone.

**T5. Nothing is copied into the scene.** 2026-12-25. What the tracker found
is kept as entries in the rules store (`track`, `track_here`, `track_read`),
each tied to the reply it was read from. How things stand is worked out at
read time by laying the entries of the replies still in the story over the
scene's own record (`src/server/db/trackdb.ts`). So Undo, "Another version"
and choosing an earlier version take a reply's changes with them and nothing
has to be put back. No table was added and no migration: several open
branches share the world files.

**T6. A hand over the tracker, and a lock.** 2026-12-25. A change by hand is
an entry too, placed after the newest reply, so it stands over what was read
before it and under what is read after. "Fix" locks a fact or a line: the
reader is told it is fixed, and a change to it is refused with the reason.
Someone brought in or sent out by hand stays that way until a later reply
shows otherwise.

**T7. What can be seen, and nothing else.** 2026-12-25. My choice, told to
the owner with the plan. Three lines per person: doing, looks, seems. DES
also kept each character's thoughts. Cerberus does not: a thought written
down by a reader who was told nothing of a person's secret is either wrong or
a guess at the secret, and both spoil it. There are no lines for whoever is
played; the player says what they do.

**T8. The narrator is told doing and looks, not seems.** 2026-12-25. My
choice. With every reply the narrator gets a part "As things stand": for each
person here, what they are doing and how they look, and the fields of the
world's own. That is what keeps a coat off once it was taken off. How someone
seems is shown on the screen only: handed back as a label it would be played
as a label, reply after reply, which is the sameness the app is built
against.

**T9. Sealed things stay out.** 2026-12-25. The reader is shown the same
passage and people the note-taker is, and nothing sealed. In a story the app
plays by itself the entries are written sealed and opened only by the engine,
so they never reach a screen, a page or another story's world view. No web
route uses the engine's door.

**T10. Last seen is worked out, across stories.** 2026-12-25. Where someone
was last seen is the newest scene of any open story they were in: still there
if they are in it now, otherwise the place and time at the reply that showed
them leaving. Someone left behind when a scene moved is taken to have stayed.
"The world now" lays this out by how far from the story it is, with the same
rings the news travels in. It is what whoever plays may know, not what their
character knows.

**T11. What carries into the next scene.** 2026-12-25. My choice. How someone
looks goes with them when the next scene is on the same day, and the fields
of the world's own always carry. What they were doing and how they seemed
belonged to the scene that ended. A lock carries with its line.

**T12. Fields of a world's own.** 2026-12-25. Up to eight per world, each a
name, whether it is for the scene or for each person, and a hint. Kept as
world settings; a field taken out is no longer shown, read or sent, and its
number is never used again, so an old entry can never show up under a new
name.

**T13. With the tracker on, its lines replace the one typed line.**
2026-12-25. My choice. A person in a scene had one line typed by hand, "how
they are right now". With the tracker on, "Who is here" shows the three lines
in its place; switched off, the typed line is back and the scene moves only
by hand, exactly as before.

**T14. What has and has not been checked.** 2026-12-25. 62 unit tests and 6
browser tests, all with the scripted stand-in, whose reader only understands
plain sentences ("An hour passes."). Whether a real model reports what
changed, invents nothing, and keeps the time, the place and the people right
over a long story is not shown by any of them.

**T15. A voice is not a person in the room.** 2026-12-25. My choice. The app
takes anyone who speaks in a reply to be in the scene, which is right nearly
always and wrong for a voice on the telephone, a shout through a wall, or a
letter read aloud. The tracker's reader is now told who the reply itself
brought in by speaking, apart from who was there before it, and may say of
any of them that they are only heard, with the words that show it. That is
believed only of someone the reply brought in: someone who was already in the
room is not taken out of it this way. Someone only heard is left as they were
before the reply (off the scene's list, or away), is not sent to the narrator
as present, and is not counted as seen at that place. If a later reply shows
them walking in, they are in. Nothing is taken out of the record: the entry
sits beside the reply, so Undo and "Another version" take it along.

**T16. The tracker's test is marked by code, against replies written
beforehand.** 2026-12-25. My choice. What a tracker gets wrong is a matter of
fact, so its test needs no judges: `npm run tracker-test` plays a story of 42
replies in three scenes, each written beforehand with what it changed. Over
the story the clock moves nine times in ways the story states, the scene moves
three times, the weather turns five times, people come seven times and go
seven times, twice someone is only a voice on the telephone, five looks and
five values of the world's own fields change, and three places are themselves
left changed. Sixteen replies talk of
things that did not happen now: remembered winters and floods, a dream, snow
somewhere else, weather foretold, plans for another day, someone who says he
ought to go and stays. Each reply is put in place of the stand-in narrator's
own, the way an edit by hand is, so the tracker reads it exactly as the app
would and no other AI is asked. A step is marked by what changed in the
tracker's own state across it, so one miss is counted once and not again in
every step after; the ends of scenes are marked against the story itself. The
bars are mine: all but one of the stated moves of the clock, every move of the
scene, all but one turn of the weather, all but two of the comings, goings and
voices, all but one look, one field and one place's state, at most one thing
invented of each kind and three looks, fields or places' states changed where
the story showed nothing, and everything right at the end of every scene. Its story hides nothing, so its
report says in full what was missed.

**T17. How a place itself has been left is kept for the place, not for the
scene.** 2026-12-25. My choice, inside the scope the owner picked ("the state
of places"). A broken window is still broken when the story comes back, and it
is broken for the next story that walks past. So the line is not a line of the
scene: it is an entry with the place's name on it, tied like every entry to the
reply that showed it, and how a place stands is worked out when it is asked
for, from every open story of the world. Three rules decide it. The newest
wins, by the story's own clock where both entries have one and by the order
they were written down where they do not. What another story did later than
this story's clock has not happened here yet, so it is left out; that keeps a
story set last week from finding damage done tomorrow. And nothing from a
sealed story is read at all. A place is known by its name on the world's list
where it has one, so "the shop" and its full name are one place, and by the
name the story gave it where it has none; such a place appears on "The world
now" once something is kept about it. The reader is asked for one short line
of what can be seen and will still be so (not who is there, not the weather,
not a mess that is cleared in a minute), with a quote like everything else;
when the same reply moves the scene, the line is about the place it moved to.
By hand it can be written, cleared, fixed and let go; fixed, it is fixed for
every story. The narrator is told only about the place it is writing in. Not
done: a place's state does not change by itself as time passes (a flood does
not drain), and a plot's step does not write one; both wait until the owner
has seen this much.

**T18. What the first two real runs showed, and what was changed for it.**
2026-12-25. The test was read once by the connection's default model and once
by claude-haiku-5-5, both at low effort. The first passed with every count
full. The second made four slips in 42 replies, and each has its own answer.
It quoted a church clock striking the hour and reported fifteen minutes: the
rules had described a jump only as moving on to "the next morning" or "that
evening", so they now say that any hour the passage says or shows it is, is a
jump, because the app cannot set the clock from minutes. It took a window
going dark for the rain having stopped: the rules now say that weather the
passage does not mention has not changed, and that light and dark are the
hour and not the weather. It reported someone leaving, rightly, with a quote
that was not in the passage, and the app threw the report out as it must; but
nothing kept the quote, so there was no telling what it had offered. A report
that is thrown out now keeps its quote, the screen shows it beside the reason,
and the test prints it. The rules also say now that a quote is one unbroken
run of at least two words and that a name is not put where the passage says
"he". The fourth was mine: a morning the story shows to be cold was marked as
no change of weather, and a reader who writes "cold" there is not wrong, so
the answer sheet now allows it. No bar was moved. Not done, on purpose: taking
an hour that would turn the clock back to mean the same hour twelve hours on.
Neither model needed it, and it would let a remembered morning move the clock.

**T19. What is deleted is not there, to the tracker as to every list.**
2026-12-25. Deleting with a way back arrived beside the tracker, so the two
were put together and tried. Someone deleted is off the scene, off "The world
now", out of what the narrator is told and out of the list of what the newest
reply changed; a report about them is thrown out with "Nobody of that name is
in this world." A deleted place is off the page, whatever is kept about how it
was left. A deleted story takes with it everything it showed of people and
places, for every other story. Nothing is removed from the record, so each is
back exactly as it was when it is put back.

**T20. The second real round, and the third pass on the rules.** 2026-12-25.
After T18 the test was read again by both models. The connection's default
model passed again with every count full, the three places left changed
included. claude-haiku-5-5 now had the clock and the weather right in every
reply, and missed in two other ways. When the scene moved it did not know who
had left: once it left someone in the scene who had stayed behind, and once it
took out someone who had walked along. The rules had said "left behind when
the scene moved" and no more, so they now say what the scene is: wherever the
player's character is. Whoever comes along has not left, whoever stays behind
has, and when the scene moves the reader goes through everyone who was there.
It also wrote nothing of how a newcomer was dressed, so the rules now say that
what the passage shows of someone as they arrive is their look. And twice it
wrote a wound under the world's own field for injuries and not also as a look.
That is not a miss: the field is the better home, the rules now say so, and
the answer sheet counts such a wound as written down in either. The rules also
say that an hour named for later does not move the clock. The report's cost
line had been the running total of the test's folder, not the run's own; it is
the run's own now. No bar was moved.

The third round, on these rules, the same day: both models passed with every
count full. The default model took 1.4 seconds a reading in the middle and
cost $0.27 for the 42; claude-haiku-5-5 took 2.7 seconds and cost $0.02. The
small model had one report thrown out (a time of day whose quote was its own
summary and not words of the reply), and the clock was still right. What this
does not show: the rules were sharpened twice after reading this same story's
misses, so the story is no longer one the rules have not seen. T22 is the
answer to that.

**T21. A long story, and a world of several.** 2026-12-25. My choice to
check. The tracker copies nothing and works everything out when it is read
(T5), so what a reading costs had to be looked at as a story grows. A scene of
1,000 replies, and a world of six stories of 100 replies each, were played
with the stand-in and timed. Three things cost more than they should and were
mended; none changes what is shown. The clock of a scene was added up from its
first move every time it was asked for, and it is asked for once for
everything the story keeps a time of: the sum after each move is now kept
until something is written. The scene view read the whole story to find its
newest reply. And how places stand was gathered by reading the tracker's
entries once for each story of the world: they are read in one pass now.
Measured in the cloud workspace: at 600 replies in one scene the scene view
took 35 thousandths of a second and takes 2, and the world's page took 85 and
takes 15. Right after anything is written, everything the tracker holds about
the world is read again, which is what keeps it right after an Undo: about 3
thousandths of a second for each 100 replies of the world, 33 at 1,000. In
the six-story world that first reading went from 18 to 10. Not mended, because
every way to do it risks showing something stale: that reading again happens
about four times in the work after each reply. Not measured: a PC, and a real
story of several thousand replies.

**T22. A second test: the narrator's own prose, marked by the judges.**
2026-12-25. My choice. The first test (T16) is marked by code against replies
I wrote, so it shows what the reader does with clear prose and known answers.
It cannot show what the reader does with a narrator's own writing, which is
what the owner will play. `npm run tracker-live` plays 24 turns in the first
test's world with the real narrator, the tracker reading each reply as in
play, the narrator told what the tracker holds. Nobody knows beforehand what
a reply will change, so the judges mark each reading (the same panel the
other AI-marked tests use: each judge alone, more than half decides). They are asked two narrow
things: which written changes the passage does not show, and which plain
changes of five kinds (time, place, weather, someone who came, someone who
left) the tracker missed. A miss is judged against how things stand after
the passage and not only against the list of what the tracker wrote, because
the app itself puts someone in the scene when they speak. Each change is
decided by itself. Exactly half is a
tie and is printed for a person, counted neither way. The bars, set before
any real run: at most one written change in twenty that the passage does not
show, a plain change missed in at most one reply of eight, every reply but
one read, the clock never backwards, and no reply left unmarked. Looks, what
people are doing and the world's own fields are judged only as "written and
not shown", never as missed: what counts as a look worth keeping is too much
a matter of taste for a panel to agree on. The note-taker beside the tracker
is the stand-in, since its notes are not what is tested.

Its first real run, the same day at 84c1c2e (the narrator and the tracker on
the connection's default model, all four judges, 6.2 minutes, $0.83 before
the judges): passed. 24 of 24 replies read, 96 changes written down, 0 found
not shown by more than half, 0 replies with a plain change missed, the clock
never backwards, 0 thrown out. Six ties, two against two, in replies 19 to
23, all of one kind: a long line (a look, a hurt, how a place has been left)
that carried earlier details forward with the new one.

**T23. What the second test's first run showed: lines that grow.**
2026-12-25. My choice. A line about a person, a field or a place takes the
place of the line before, so the reader rightly repeats what still holds.
Over a night in which a great deal happened to one person the line grew with
every reply until it met its length (160 letters) and was cut at the end of a
word: "scratches bleeding down both". Four of the six tied lines were cut
like that. Two mends in the app. A line that runs over is ended after its
last whole clause (`cutLine`), and only a line with no such place in its
second half is cut at a word. And the rules now say what was only implied:
a line takes the place of the one that stood, is written whole, stays under
25 words, and lets the smallest details go when more has piled up than fits.
The length itself stays: a longer line would only grow to the new length.
One mend in the test: the judges were shown how the time, place, weather and
company stood before a passage, and not the lines, so they could not tell a
carried detail from an invented one. They are now shown the lines the tracker
held before the passage and told not to judge what a line carries over; a
line is wrong only when something in it is neither in the lines as they stood
nor in the passage.

Both tests were run again on these rules the same day, at 3aeea2e. The second
test passed again (the narrator and the tracker on the default model, all four
judges, 5.6 minutes, $0.77 before the judges): 24 of 24 read, 82 changes
written down, 0 found not shown, 0 replies with a plain change missed, the
clock never backwards, and no tie where there had been six. One report was
thrown out by the app because it would have turned the clock back. No line
ended in the middle of a phrase. Four lines of 59, all about how one place had
been left, ran to 26 to 29 words, so the reader holds the length roughly and
not to the letter; nothing was done about that. The first test, read by the
default model, passed a fourth time with every count full (1.6 seconds a
reading, $0.29). Read by claude-haiku-5-5 it did not pass: one reply of 42, in
which it took the light leaving a window for the weather, with a true quote,
and the wrong weather stood to the end of that scene (scene ends 14 of 15).
That is the slip of its first round. The rule against it ("Light and dark are
the hour, not the weather") was not touched between the round it passed and
this one, so what changed is chance, or a rules text that had grown by one
paragraph. Either way the small model passes this test in one round and
misses a reply in the next, and the default model has not missed in four.

**T24. Replies the tracker has not read can be read late.** 2026-12-25. My
choice, not asked for. A reply goes unread when the tracker was switched off,
when its AI gave no answer twice, or when the story was begun before there
was a tracker, which on the morning the tracker arrives is every story the
owner has. Until now the only way back was to take the notes of the newest
reply again. "Who is here" now counts the unread replies of the scene and
offers to read them. Why it is safe to read late at all: nothing the tracker
finds is copied into the scene (T5), and every entry says where in the story
it belongs, so a reading that arrives late is laid at its own reply's place
and never overrules what was set after it. Picks made while building:
- Oldest first, one reply at a time, each a request of its own, exactly as in
  play. Several replies in one request would be cheaper and would be a way of
  reading the tests have never seen.
- A late reading is written down under the notes its reply already has, so
  it counts for exactly as long as they do. A reply with no notes is not
  counted and not read: there is nothing for the reading to belong to, and
  writing notes of its own for it would take the place of real ones.
- Only the scene the story is in. Earlier scenes are over; what they left
  behind was carried forward when they ended.
- It takes its turn with the note-taker between two replies, so a story can
  be played while it reads.
- It stops after three replies running with no usable answer, so a
  connection that is down is not asked a hundred times.
- A scene from before the tracker whose time, place or weather differs from
  how the scene began, with no record of the change, was changed by hand at a
  moment nobody wrote down. That fact is written down as changed by hand now
  (not fixed), before anything is read: the hour the story spent earlier is
  not then added on top of a clock that was already put right.
Not built: reading the scenes that are over, and reading late by itself
without being asked. Beside the chat import: a chat that was brought in has
no notes, so it has nothing for the tracker either; reading its old lines
into memory takes their notes without asking the tracker, and after that the
open scene can be read late like any other.

**T25. The hour is not the weather, in code as well as in the rules.**
2026-12-25. My choice. In two of its four real rounds the small model took
daylight leaving a window for the weather ("Night, window black"), with a
quote that really is in the reply, so the quote check has nothing to catch.
The rules had said since T18 that light and dark are the hour. They now also
say what weather is (what the air is doing: rain, snow, wind, fog, cloud, a
clear sky, heat, cold, a storm), because a rule that only says what something
is not leaves a small model to guess what it is. And the app throws out a
weather of two shapes, with the reason "That is the hour, not the weather.":
one that is nothing but words for the time of day and its light ("Dark now"),
and one that opens with a part of the day and names nothing the air is doing
("Evening, lamps lit"). A weather that names any weather is left alone
whatever else it says ("Night fog", "Cold morning, clear"), and a weather in
words the app does not know is doubted only when a part of the day comes
first. What that costs: a made-up world's own weather written as "Night,
sporefall" would be thrown out, shown with its reason and quote under what
the last reply changed, and can be set by hand. The other way round, a
"weather" such as "Window black" that opens with no part of the day is not
caught. English only, like the rest of the reader. Not yet played with a real
AI when this was written.

Its real round, 2026-12-25 14:00 UTC, on the owner's PC with the mend in
place. First test, default model, once: passed, every count full, nothing
thrown out, a reading 1.5 s, $0.29. First test, claude-haiku-5-5, three
times: passed all three, each with the weather turning 5 of 5, no weather
changed that the story's did not, every scene's end 15 of 15 and comings and
goings 16 of 16; the one count below full marks was a changed look, 4 of 5
in one run, at its bar. Second test, once: passed, 24 of 24 read, 89 changes
written down, none that more than half the judges found the passage did not
show, no plain change missed, the clock never backwards, one report thrown
out by the app (someone who was in the scene reported as only heard). Two
lines split the judges two against two, a place and a leaving, neither about
weather; they were not read by a person, and counted against the run they
would still leave it inside its bar of four. What the round does not show:
the new check in code never fired in the small model's three runs, because
the slip itself did not happen. Before the mend that model passed one round
in four, so three in three is better than chance alone would make likely,
and is still only three.

## Voices

Numbered V1 onward, apart from the C numbers, because it was built beside
other work and must not take a number another branch is using.

**V1. Reading a reply aloud, from any line.** 2026-12-25.
The owner asked for a way to start the reading at any message, from a small
button at its corner. In Cerberus a reply is laid out in rows (narration, or
one person speaking), so the word sits at the corner of each row. A press
reads from that row to the end of that reply and then stops. Picks made while
building, not the owner's: it stops at the end of the reply and does not read
on into the next one; a new reply is never read by itself; and the word is
"Listen", because the look the owner picked has no icons (V12). Reading on
and reading by itself were added later the same day, each behind a switch of
its own that starts off (V15, V17).

**V2. Off until switched on.** 2026-12-25.
A new install has voices off, no voice service and no voice. While they are
off there is no "Listen" anywhere, the address that reads refuses, and
nothing is ever sent to a voice service. Switching them on is not enough
either: nothing can be read until a voice service is set up and the Narrator
has a voice on it, and Settings says which of those is missing.

**V3. Only the words a narrator's reply shows are ever sent.** 2026-12-25.
This is the rule the rest is built around. The page never sends words to be
read. It sends three numbers: which reply, which paragraph of it, and which
piece of a long paragraph. The server takes the words from the story as it is
saved. So what can reach a voice service is a paragraph of a narrator's reply
and nothing else. Never read, because there is no way to ask for them: what
you typed, a private note to the narrator, a dice line or a scene's opening
line, a prompt, a preset's text, what a head thought, a tracker, a memory
note. Anything else a request carries (words, a voice) is ignored. A sealed
story cannot be read at all: the reading address sits under a story's own
address, where a sealed story does not exist, and it checks the seal itself
as well, so that this does not rest on the order the addresses were set up
in. "Hear it", which tries a voice, says one sentence that is fixed in the
code and has nothing of any story in it.

**V4. Whose voice.** 2026-12-25.
The Narrator has one voice. Each person can be given a voice of their own on
their page. A paragraph a person speaks is read in their voice when they have
one and its voice service is still set up; narration, and everyone else, is
read in the Narrator's. A person whose voice was on a service that has since
been removed is read in the Narrator's voice, and nothing fails.

**V5. Where voices are kept, with no change to either file's layout.**
2026-12-25. Voice services, their keys, the switch, the Narrator's voice and
the speed belong to the PC and are kept with the app's other settings, as
three entries of the settings it already has. Each person's own voice belongs
to their world and is kept in the world's own file, beside its name and
premise, so it comes along in a backup. Neither is a numbered change to a
file's layout, so nothing here can clash with a layout change on another
branch, and a world file from before this, or opened by a Cerberus without
it, works as it always did. A voice service's number is never used twice, so
a voice picked on a service that was removed can never come to mean another
one. Whatever a world file holds in that place is read without trusting it.

**V6. Three kinds of voice service, and a pretend one.** 2026-12-25.
Each is spoken to in its own format, written against the format itself as
its maker documents it, checked on 2026-12-25:
- ElevenLabs: `POST /v1/text-to-speech/{voice}` with the key in
  `xi-api-key`; its voices from `GET /v2/voices`, a page at a time.
- The voices of Google's Gemini API: `POST /v1beta/interactions` with the key
  in `x-goog-api-key`, a speech model, and `store: false`, which asks Google
  not to keep what was read (it keeps an interaction for 55 days otherwise,
  one day on the free tier). Its thirty voices are listed in the code.
- Any address that answers the way OpenAI's speech address does
  (`POST /audio/speech`). Voice programs that run on a PC answer that way, so
  a voice can be had with no service and no cost per word. Where such a
  program lists its voices they are offered to pick from; where it does not,
  the voice is typed by name.
- A pretend voice, which is no service: it hums a tone as long as the words
  would take, at one of three heights. It exists so the screens and the whole
  flow can be tried, and tested, without a service, a key or a cost.
No package was added for any of them.

**V7. A key stays on the PC.** 2026-12-25.
A voice service is added, changed, tried and removed only at the PC Cerberus
runs on, like an AI connection. No answer of any address holds a key: at the
PC only its last four letters are shown, and another device is told only
that a service is set up and what it is called, not where it answers nor any
letter of its key. An empty key box keeps the saved key. If a service repeats
the key in an error, it is taken out before the sentence is shown. From
another device a story can still be listened to, a voice picked and heard,
and the switch flipped: none of that shows or changes a key.
*Changed 2026-12-29, see Fp1 and Fp2.*

**V8. When a voice service lets a line down.** 2026-12-25.
The reading ends and says why in a sentence, with the service's own words in
it when it gave any (a wrong key, a voice it does not know, a limit reached,
credits gone). A page of markup is never passed on. The answer is sent as
424 and not 502, because a tunnel may put a page of its own in place of a
502 and the reason would be lost. Nothing is asked for again by itself: one
press, one try. The page has one request out at a time and fetches the next
paragraph while one plays; the server refuses more than four at once and
gives each piece a minute.

**V9. What a service answers is looked at before it is passed on.**
2026-12-25. Only sound is passed on, and what counts as sound is told from
how the bytes begin (MP3, WAV, Ogg, FLAC, AAC), never from what the service
calls its answer. Google's bare sound is wrapped into a file a browser
plays. Anything else is refused with a sentence.

**V10. Which words of a paragraph are said.** 2026-12-25.
The marks for emphasis are taken off and nothing else is changed. A line
with no word or number in it (a row of stars) is skipped. A paragraph longer
than 1,800 letters is said in pieces that end where a sentence does whenever
they can, so that no voice stops for breath mid-sentence and every service
takes the length. Something written inside the story (a message, a letter,
a note, a sign) is said the way the screen shows it: the few words that say
what it is ("Message from Hanne Lund"), then its own words, in the Narrator's
voice, because nobody is speaking.

**V11. Sound is kept in memory for a while, never on disk.** 2026-12-25.
A line heard twice in the same voice is paid for once: up to 24 MB of sound
is held in the server's memory. It is never written to the data folder, and
all of it is forgotten when a voice service is changed or removed and when
Cerberus closes.

**V12. How it looks.** 2026-12-25.
"Listen" stands on the hair of grey over a row, at its right end. Like a
reply's other words it is there when the pointer is on the row or the reply
was tapped, with a finger's room on a touch screen. The row being read says
"Stop" and stays as bright as anything gets while the rest of the story
steps back to grey. No colour is used: colour is the heads'. Pressing Listen
on another row moves the reading there. Reading ends when the story's page is
left and when a new reply starts being written.

**V13. One thing on the page makes sound.** 2026-12-25.
The page fetches each piece and plays it through one sound element, which
the press itself wakes with a moment of silence so that a phone lets the
later pieces be heard. The page's content rules gained one line for it:
sound may come from the page's own fetches and nowhere else. Speed is done
by the browser as it plays, so every service takes every speed and a faster
reading costs the same.

**V14. What was tested, and what was not.** 2026-12-25.
A stand-in on the same machine answers in each of the three formats and
records what it was sent. 56 unit tests check, among others: nothing is sent
while off; exactly the reply's words are sent and in whose voice; a private
note, what the player typed and a sealed story are never sent; extra words in
a request are ignored; a key appears in no answer and in no sentence; another
device cannot add, change, try or remove a service; each format's address,
key header and body. 8 browser tests play it with the pretend voice, on a PC
and at a phone's size. No real voice service was ever asked anything, no key
was used and nothing was spent: how each real service sounds, how long it
takes, and whether each format is still exactly as documented are untried.

**V15. A new reply can be read by itself, on the screen that asked for it.** 2026-12-25.
Off until switched on, and switching voices on does not switch it on: with it
on, a reply's words go to the voice service without a press for each reply,
and the Settings page says so in those words. Then a reply is read from its
first line once it is written. Three rules keep it from surprising anyone.
Only the screen that asked for the reply reads it: the one that sent the
line, asked for another version, or began the story. A window left open on
the PC stays silent while the story is played from a phone, and a reply that
was already there when the page opened is never read. A reply that was
stopped, that failed, or that is no longer the version on screen is not read.
And each reply is settled once: going to another page of the story and back
does not read it again. Nothing new is sent for it: the page still names a
reply and a paragraph by number (V3), and reading while a reply is still
being written is still refused.

**V16. A limit on what is read by itself in one visit.** 2026-12-25.
A voice service that charges, charges by the letter, and a reading nobody
pressed for should not be able to run up a bill unnoticed. So what is read
by itself is counted, in letters as they are said, for as long as the page
stays open, and there is a limit: about 5 minutes of reading (5,000
letters), about 20 minutes (20,000, the one it starts with), about an hour
(50,000), about 3 hours (150,000), or none, for a voice that costs nothing.
A reply is read whole or not at all, so a visit never ends mid-sentence
because of the limit. When a reply is left unread for it, the page says so
once, and not again after every reply. What counts is what was asked of the
voice service, so a reading stopped early counts only as far as it got.
Listen is never held to the limit: a press is its own permission. The count
is kept by the page and nowhere else, so a new visit starts from nothing;
it is a guard against forgetting, not a lock.

**V17. Listen can read on into the next reply.** 2026-12-25.
Off until switched on. With it on, a reading that reaches the end of its
reply goes on with the next thing the narrator wrote, and so on to the
story's newest words. What the player typed, a roll of the dice and a
scene's opening line are passed over, as they are never read (V3), and so is
a reply that failed or is still being written. The first paragraph of the
next reply is fetched while the last of this one plays, so there is no wait
between replies. Stop, Listen on another row, leaving the story and a new
reply being written all end it as before. The page does not follow the
reading (it did until 2026-12-28, P26).

**V18. A browser lets a page make sound by itself only after a press.** 2026-12-25.
With reading by itself switched on, the first press or key on the story's
page plays a moment of silence through the one sound element (V13), so that
the reply that press asked for can be heard when it arrives. It is done once
a visit, never while something is being read, and never while reading by
itself is off, because on a phone a page that plays anything at all takes
the sound away from whatever else was playing. Where a browser still refuses
(a story's opening on some phones, before any press on that page), the page
says so and that one press on Listen mends it.

**V19. What was tested of these, and what was not.** 2026-12-25.
7 more unit tests: both switches are off until a plain yes, each is kept and
changed alone, only a limit the screen offers is taken, which reply is read
by itself and which is left, how letters are counted, which reply reading
goes on to, and one visit's count. 7 browser tests play them with the
pretend voice: nothing is read by itself until it is switched on in
Settings; a reply sent from elsewhere, one already there, and one that was
stopped are not read; a story's opening begun on this screen is; the limit
holds, is said once, and leaves Listen alone; reading on goes through three
replies in order and the page follows it; Stop and a new reply end it. As
before, no real voice service was asked anything. Untried: how a real
phone's browser treats a reading that starts by itself after its screen was
locked, and whether the limit's "about so many minutes" matches a real
voice's pace (it assumes 900 letters a minute).

**V20. Cerberus's own voice: a voice that needs no key and costs nothing.** 2026-12-25.
Every other kind of voice needs a key that is paid for, or a second program
kept running in a window of its own. This one is a small model that Cerberus
runs itself, in the background, with the same program that already runs the
model for search by meaning (M6), so nothing new is installed. Nothing it
reads leaves the PC. It was not asked for by the owner; it was built on the
night of 25 December as the piece of voices most likely to matter, and it is
theirs to keep or drop.
The model is Supertonic, by Supertone: 66 million parameters, English only,
ten voices (five women, five men, which its makers do not describe, so they
are told apart by number), sound at 44,100 samples a second, about 263 MB.
Why this one, checked by search that day: the program Cerberus carries runs
it as it is and names it as its own first choice for speech, and it needs no
helper to turn words into sounds. Kokoro, the better known small model, was
looked at first and left: in JavaScript it needs eSpeak NG for that step,
which is under the GPL, and Cerberus is not. Piper's engine is under the GPL
as well, and the other small models found would each need a new part.
The exact version of its files is written into the code, so a later change
to them cannot quietly change how it sounds. Its makers stopped work on the
open project in September 2026. The files were still published on 25
December; if they are ever withdrawn, a voice already on a PC goes on
working and a new download would fail with a sentence that says so.

**V21. Nothing is downloaded until someone asks, and the licence comes first.** 2026-12-25.
The model's files are not part of Cerberus: not in the repository and not in
anything that is installed. A new install has the card in Settings and
nothing else, and asks the internet nothing. The one thing that fetches them
is the button on that card, at the PC only, and the button first shows what
the model is, where it comes from, how large it is, and what its makers
forbid: all thirteen uses its licence (the BigScience Open RAIL-M License)
rules out, in its order, in plain words, with the licence itself one press
away and named as what counts. The server starts a download only when the
request carries the mark that the button under that list sends.
How the licence was read is the builder's reading, not a lawyer's: Cerberus
does not pass the model on (each player's PC fetches it from where its
makers publish it), so the list is shown out of care and not because a
distributor must. The licence lets its makers update the model and asks
users to try to use the newest version; Cerberus holds to one version on
purpose (V20), which the owner may want to weigh.
Downloading it switches nothing on. Voices stay off until their own switch
is ticked. When the download ends the voice is one more voice service to
pick from, and the Narrator is given its first voice only if the Narrator
had none: a voice someone picked is never replaced.

**V22. How it reads.** 2026-12-25.
One line at a time, in the order asked: the PC has other things to do, and
two readings at once would only both be slow. It is handed a few sentences
at a time, 300 letters at most, where a voice service is handed a paragraph
(V10): 300 is where its makers' own code cuts, and a short piece is ready
sooner, which matters for the wait before the first sound. The text is
tidied first the way its makers' own page for trying the model tidies it:
curly quotes and long dashes become the plain ones the model was taught,
marks that are not said become room between words, and a line that just
stops gets a full stop. It takes five steps over each piece at the pace its
makers set as usual; fewer steps is faster and is reported to sound
robotic. How fast it is played stays the browser's business (V13). A line
with nothing in it that the model can say, such as a line in another
alphabet, is passed over in silence and not read as noise. A breath of
silence follows each piece so one does not run into the next.
The internet is closed to the program that runs it at every moment except
while a download someone started is running. A line whose listener pressed
Stop while it waited its turn is not made. What was read is held in memory
for a while like any other voice's (V11) and never written to disk. Once it
has read its first line the model stays in memory until it is removed or
Cerberus is closed.

**V23. It has a card and buttons of its own.** 2026-12-25.
It is not added, changed, tested or deleted through the voice services'
addresses or form: it has nothing to type. Its card says how it stands (not
on this PC, being downloaded with how far, on this PC). "Try it" has it read
the one fixed sentence (V3) and says how long that took against how long the
sentence lasts, which is the honest measure of whether this PC is fast
enough; the first try also pays for starting the model, and says so.
"Remove" asks first, takes the voice's own folder off the PC and nothing
beside it, and leaves anyone who was read in it to the Narrator's voice.
Downloading, trying and removing are done at the PC only. Another device is
told how it stands, can pick its voices and can listen. There is also
`npm run voice-test`, which reads a few made-up lines and prints the same
measure, for trying it without the screens.
*Changed 2026-12-29, see Fp1.*

**V24. What was tested of it, and what was not.** 2026-12-25.
46 unit tests and 3 browser tests, all with a stand-in engine that hums and
writes a few small files where the model's would go. They cover: nothing is
asked of anyone before the button; the request without the button's mark is
refused; the pinned version is what is asked for; the internet is open to
the engine only during a download; a download that stops says why and can
be pressed again; nothing counts as downloaded until every file and every
voice is there; the model is started once, from its folder, with the
internet shut; one line at a time; the text tidying; the short pieces; a
person's own voice among the ten; a sealed story and switched-off voices
read nothing; removal takes its folder only; another device can listen and
cannot download, try or remove.
**It has never been run with the real model.** The workspace it was built
in is not allowed to reach the site the files come from, and that was not
worked around. So these are untried, each of them: that the download puts
the files where Cerberus then looks (read out of the engine's own code, and
the same way search by meaning's model is kept, which was proven on the
owner's PC); that the model starts and reads at all; how it sounds; how
fast it is on the owner's PC (figures published for this family of models
say several times faster than speech on a four-core processor at five
steps, and none of them was measured here); how much memory it takes; and
whether anything else goes wrong when this model and search by meaning's
load at the same moment, since the two share one engine (the one way that
was known is mended in V26). The first real try is one press on "Download
the voice" at the PC and then "Try it", or `npm run voice-test -- --download`.

**V25. A download that stops halfway lets go of the model.** 2026-12-25.
Found by a review of this work, and mended there. The model's own files
come first and the ten voices' small files after. When the model had come
and started but one of the voices did not arrive, the download was rightly
counted as failed, yet nothing held the started model any more and nothing
would ever let go of it: some hundreds of megabytes stayed in use until
Cerberus was closed, and Windows would have refused to delete its files. Now
the model is let go of before the failure is reported. Pressing the button
again fetches only what is missing, as before.

**V26. The engine's switch for the internet is counted, not set.** 2026-12-25.
Found by the same review, and mended here. Cerberus's own voice and search by
meaning are run by one program, which has a single switch for whether it may
fetch a model's files and reads it anew for every file (read in the
program's own code, version 4.3.2). Each part set the switch for itself: open
for its own download, shut for a start from files already here, and shut
again when done. So search by meaning starting its model in the first
seconds of the voice's download shut the switch under it and the download
failed, and the other way round.

The two could have been made to wait for each other. That was not done: a
download takes minutes, and search by meaning would have stood still behind
it in the middle of play. In its place the switch is counted
(`src/server/engine-internet.ts`): it is open while at least one download
that someone started is running, and shut the moment the last is over,
however it ended. A start from files that are here no longer touches the
switch while a download runs. It asks "only files that are here" for itself
with every file, which the program obeys whatever the switch says, so
nothing that was not asked for is fetched. Both models keep their files in
the same folder, so the switch was the only setting the two fought over.

Tests (`tests/unit/engine-internet.test.ts`): each part starts in the first
moments of the other's download and the download finishes; one download
failing does not shut the internet under the other; with nothing
downloading, a start shuts the switch; and nothing else in Cerberus sets the
switch. The stand-in engine now reads its switch for every file, as the real
one does, and with the old way put back five of these tests fail. Search by
meaning gained a place where a test can hand it an engine, as the voice had;
nothing else of it changed. Like all of this, it has not been run with the
real models.

**V27. A PC that will not load the engine is told what it lacks.** 2026-12-25.
Search by meaning learned to tell two things apart when its engine cannot be
used: the package is not there, or it is there and Windows would not load the
program inside it, which is what a PC without Microsoft's Visual C++
Redistributable does. For the second it names that and where to get it, since
fetching the packages again cannot help. The voice is run by the same
package and said "npm install" for both. Now it tells them apart in the same
way and adds the same sentence, kept in one place for the two
(`runtimeFix` in `src/server/memory/embedder.ts`), and offers another voice
service where search by meaning offers a connection. A press on "Download the
voice" on such a PC shows this on the card and asks nothing of anyone. Tried
with a made-up failure only: no PC without that part was at hand.

**V28. A play button on every row, always in sight.** 2026-12-26.
The owner asked for "a button on each chat bubble" that plays from that
message. The word "Listen" (V12) did that, but only once voices were set up
and only while the pointer was on the row, so nobody who did not know of it
would find it. It is now a small round play button at the same corner, always
showing, and a stop button on the row being read. The look has no icons
otherwise; this one and the round arrow (P25) are there because the owner
asked for buttons. It shows while voices are off too (this replaces "there is
no Listen anywhere" in V2): a press then sends nothing, says under the row
what is missing and links to Voices in Settings. What is read is unchanged:
from that row to the end of the reply, never the player's own lines.

**V29. Custom voices are Google's, kept with the key, and Cerberus only asks.** 2026-12-26.
The owner asked for "access to a custom-made voices and the ability to make
custom voices for Google TTS". Read on 26 December 2026 in Google's own pages
(ai.google.dev: `gemini-api/docs/voice-design`, `gemini-api/docs/voice-replication`,
`api/voices`): a voice made from a description or from a recording is kept by
the same Gemini API, under the same key, that a Google voice service here
already uses (`/v1beta/voices`); up to 200 for a project, each for a year; and
it is read by naming its id (`voice_…`) where a stock voice's name goes, which
Cerberus already sent. So nothing is kept here: no list, no copy, no second
key. Cerberus asks Google for the list each time voices are picked and puts
the custom ones first, under a heading of their own. A voice made in another
program with the same key is therefore here without being brought over. When
Google will not give the list, the thirty stock voices are still offered. They
are called "custom voices" throughout, because "Cerberus's own voice" (V20)
already means something else.

**V30. Making and deleting one is done at the PC, and deleting asks first.** 2026-12-26.
The four addresses (`/api/voices/services/:id/custom…`) answer at the PC only,
like everything else that uses the key; another device can pick a custom
voice and nothing more. From a description: a name and how it should sound go
to Google and nothing else does; Google's sample is played; "Not this one,
delete it" removes the voice at Google at once, so tries do not pile up
against the 200. Delete says the voice cannot be had back and is gone for
every program that uses the key. It clears the Narrator's pick when that was
the voice. People in worlds are not gone through: see V32. Of the fields
Google offers beside the description (language, gender, pitch), none is sent:
Google's two pages place them differently, and the description can say all
three.
*Changed 2026-12-29, see Fp1.*

**V31. A voice from a recording keeps Google's consent step whole.** 2026-12-26.
Google makes such a voice only from two recordings: 10 to 30 seconds of the
person, and the same person saying its consent sentence, and it checks that
one person speaks in both. Cerberus shows that sentence word for word (the
English one; Google lists others that were not read), takes both recordings
by microphone or as files, and adds a step of its own: a tick box, "This is
my own voice, or the voice of an adult who is here with me and agrees to it",
without which the page sends nothing and the PC refuses. There is no way
round the second recording. Both are turned into the form Google asks for in
the browser (one channel, 24,000 samples a second), checked for length before
Google is asked, sent once, and kept nowhere. Google's pages say its own
studio does not offer this in some places (Illinois, Texas, the EEA, the UK,
Switzerland, India); whether its API refuses there is not known, so the page
only says Google may refuse and shows Google's words when it does.

**V32. A voice that is gone is read in the Narrator's.** 2026-12-26.
A custom voice runs out after a year, or is deleted here or elsewhere, while
a person's page still names it. When Google answers that it does not know the
voice (404) for a person's custom voice, that piece is read in the Narrator's
voice instead of the reading stopping. Any other refusal (a limit, a bad key)
is said as before, and nothing is asked twice. A Narrator whose own voice is
gone has no fall-back and says so. The list shows the day each voice runs out,
and says "Runs out on …, in N days" in its last 30.

**V33. What was tested of it, and what was not.** 2026-12-26.
Tested against a stand-in Google on the same machine, built from the pages
named in V29: 30 unit tests (listing in both spellings and by pages, what is
sent to make and delete a voice, every check made before Google is asked,
the PC-only addresses, the fall-back, the page's sound file) and 6 browser tests (the list, both
ways of making one with a pretend microphone, deleting). Not tested: Google
itself. No key was used, no voice made, nothing spent. So it is unknown
whether Google's answers are spelled as its pages say, whether it answers
404 for a voice it no longer keeps, how a made voice sounds, and what, if
anything, making one costs: the price list read that day
(aistudio.google.com/docs/pricing) had lines for what is read and none for
making or keeping a voice.

**V34. A press on play is always answered at the button.** 2026-12-26.
The owner, playing on a phone: "I need some kind of reaction when I press the
play button for the TTS it literally does nothing like there's not even a
click animation on the button I can't tell if it worked or not". Tried as a
phone that came in by the phone link, with a reply longer than the screen, it
was so in three ways. The button had no pressed look at all: its only change
was for a pointer resting on it, which a touch screen has not got. What a
press came to with voices off was written under the row's words (V28), and
why a reading ended was written at the foot of the story: both off the screen
when play is pressed at the top of a long row. And between the press and the
first sound nothing changed but the row's brightness. Reading itself did
reach the PC from the phone. Now: the button fills and gives under the
finger, for at least a fifth of a second so that a quick tap is seen; while
the voice is on its way a ring turns round the stop button (it stands still
and dotted with less motion, Cf7); and what the press came to is said at the
top of the row, beside the button. Which looks and words these are is
Claude's pick; the owner asked only that a press be seen.

**V35. Why a reading ended is said where play was pressed.** 2026-12-26.
A reading begun by a press that ends early says why in the row it had got to,
with "Dismiss" under the sentence. If that row has left the screen (a long
reading, or the page scrolled on), it is said at the foot of the story as
before, so it is never out of sight in both places. A reading that began by
itself (V15) still says it at the foot: nobody pressed anything, and the
newest words are there. With voices off the sentence about what is missing
stands at the top of the row, and a second press takes it away. Two new
sentences: "There is nothing to read aloud from this line on." for a row
with no words a voice would say, and "Nothing came back to read aloud from
here." when the PC answered and gave no sound. Nothing in a note takes the
focus on a press: on a phone, focus inside a reply shows that reply's own
words and moves the page (found with V28).

**V36. Another device is not told where a voice program is.** 2026-12-26.
Found while trying the above. Another device is not told where a voice
service answers (V7), and a reply's own failures go out without an address
(F7), yet the sentence for a voice program that is not running named it:
"nothing answered at" and the address. From another device it now says
"nothing answered at its address" and to check at the PC Cerberus runs on.
At the PC the sentence is as it was. This covers a line read in a story, the
Narrator's fall-back and a sample.
*Changed 2026-12-29, see Fp2.*

**V37. What was tested of it, and what was not.** 2026-12-26.
Nine browser tests on a phone-sized touch screen (`13-voices-press.spec.ts`),
two of them through the phone link: the pressed look and how long it lasts,
the ring and its still form, each sentence in sight on a row taller than the
screen, the fall-back to the story's foot, Dismiss without the page moving,
and that play reads on a phone that came in by the link. One unit test for
V36. Not tested: a real phone (a test browser with touch stood in for it), a
real voice service, and the copy the owner plays, so which of the three
causes the owner met is not known.

## SillyTavern characters, brought in as people

**K1. A card becomes a person, in the browser, and nothing is saved until Save.** 2026-12-25.
On a world's People page, "Bring in a SillyTavern character" takes a card: the
PNG picture SillyTavern exports, or a JSON file, of any of the three card
versions and the older names some cards still use. It is read where it is
chosen (`src/shared/stcard.ts`) and opens the ordinary person form filled in,
with a few lines above it that say what came from where. The person exists
only once Save is pressed, so a card can be looked at and dropped.

**K2. What goes where.** 2026-12-25.
A card keeps everything about a character in one description. Here that goes
under "Anything else the narrator should know", with a long personality after
it. A short personality line, or failing that the description's first
sentence, is the one line shown in lists. The card's example talk becomes "A
few lines in their voice", keeping only what the character says. How they
look, how they talk, what they want and what they will not do are left empty
for the person to fill in: guessing them by code would be wrong more often
than right. The card's marks for its own character and for the player are put
into plain words.

**K3. Nothing is told to the narrator that the person did not choose.** 2026-12-25.
A card's first message, its scenario, what its maker wrote and its tags go
into "Your own notes", which no AI reads. A story's opening is written when a
story is begun here, and a scenario is a world's business, so neither is put
in front of the narrator by a file. A card's own instructions for the AI are
not brought in at all, and the form says so.

**K4. The picture.** 2026-12-25.
A card's PNG is the character's picture. It is made small like any chosen
picture, which also means the saved copy no longer carries the card inside
it. A JSON card comes in with no picture.

**K5. The book inside a card is the lorebook system's.** 2026-12-25.
A card that carries a lorebook says how many entries it has and where to
bring the same file in as a book. Reading the book is not done here.
(Since L13, below, the book comes in with the person by itself.)

**K6. What has and has not been checked.** 2026-12-25.
13 unit tests and 2 browser tests, with cards made for the tests. The shape
the reader expects was checked by count against a real collection of 82
cards (all 82 carry a card it can find and a name); none of them has been
brought in through the screen yet. A second person of a name already
in the world is allowed and said, not refused.

## People the narrator makes up (newcomers)

An extra built on the owner's overnight words ("research and build things we might not need"), not asked for by name. Off until switched on in Settings, until 2026-12-26: now on unless switched off (We8). Every pick here is Claude's and easy to change.

- **N1. Why.** The narrator can bring in anyone it likes, and the world forgets them: only people already on a world's list are tracked, remembered or told to the narrator. So a made-up ferryman is scenery, and the next one is the same man under another name. A living world keeps the people it grows. Other apps that write cards for names found in a story report cards that clash with the story; the answer here is to write only what the story showed.
- **N2. Who is kept.** A speaker's mark that reads as a name (capitals, at most four words, not a role such as "The guard"), that shares no word with anyone on the world's list, and that has spoken in two replies of one story. One line from a passer-by keeps nobody. Counted by code from the story, so a reply written again changes the count with it.
- **N3. The card is not invented.** One request to the note-taker's AI gets every passage they are in and writes who they are, how they look and how they talk from those passages alone. A look the story never gave stays empty.
- **N4. The want is dealt by code.** Dice pick one of ten kinds of want and someone of the world for it to hang on (never the player's character; two times in three someone in the scene). The AI only puts it into a sentence. A want that comes back without that person's name is thrown away with what they refuse, and the card is kept without one. This follows the owner's rule to take away the AI's room to be lazy: left to itself it would give every stranger a harmless want.
- **N5. The want can be read.** It is on the person's page like anyone's, not sealed. Sealing it would make it a secret, and secrets have their own rules; a later step could let the heads use it.
- **N6. Never in the reply's way.** The work runs after a reply, in the background. Two tries for each stranger, then they are left alone. A story the app plays by itself keeps nobody.
- **N7. Said in the story.** The person joins the scene and a line in the story says the world gained them, so nothing happens behind the player's back. Their private notes say where they came from. They can be changed or deleted like anyone else.
- **N9. A summary and a look must be borne out, word for word.** The one real run (25 December 2026: 3 strangers, 3 kept, 3 usable wants) had the judges call 2 of 3 cards invented: the card writer added things the story never showed. So the answer now carries the words of a passage that the summary rests on and the words the look rests on, and the app looks for them in the passages (letters and digits only, at least three words). Words that are not there take their line with them: the look is left empty, and the summary becomes the plain fact of which story they were met in. How they talk is still a reading of their lines and is not checked this way.
- **N8. Its rules are one more editable prompt** ("The rules for a newcomer's card").
- **Not yet done.** Never played with a real AI. A name the narrator writes two ways with no word in common makes two people. Someone only described, who never speaks, is never kept.

## Word of you

An extra built on the owner's overnight words ("id rather you do some research and build things we might not need than play for hours"), not asked for by name. Off until switched on in Settings. Every pick here is Claude's and easy to change.

- **Y1. Why.** The gate for news (step 5) asks one question: would this reach the player's character? Nothing asked it the other way round. What the player's character did in front of everyone reached other stories, but the people they went on to meet were never told, and nothing said to the narrator that a stranger knows nothing. So a barman could know a secret and a neighbour could be blank about a fire. Two things found by search on 25 December 2026 point the same way. Apps that sell a living world lead with people who react to what you did: Voyage, from the makers of AI Dungeon (<https://techcrunch.com/2026/04/21/voyage-is-an-ai-rpg-platform-for-creating-custom-gaming-worlds-with-ai-generated-npc-interactions>), and Wanderfolk, where gossip carries a score from one person to the next (<https://wanderfolk-website.pages.dev/how-ai-npcs-work>). And a paper on characters who should only know what they could know found that when they were handed only what they could have known, they turned away 81 of 100 questions they should not be able to answer, against 9 to 11 of 100 when notes were simply looked up (<https://arxiv.org/abs/2606.25632>).
- **Y2. The same distances, turned round.** Where it happened, one hour. The same part of the world, six. Someone who knows the player's character, or anyone else the line is about, three days, wherever they are. News for the whole world, seven days. Anyone else, never. All but the one hour are the numbers the news already uses, so a thing cannot reach a neighbour sooner than it reaches the player.
- **Y3. No score.** The other apps keep a number for how someone feels about you. Here the narrator is told what a person has heard and is left to decide, from that person's card, what they make of it. The owner turned down 0 to 100 bars in the tracker, and a number would say the same thing of a priest and a thief.
- **Y4. Only what is public.** A line goes about only if the note-taker marked it as something anyone could come to know. It goes about in the sentence written for outsiders, so if that sentence does not name the player's character, people know a window was broken and not who broke it. The page lists those apart.
- **Y5. Since they last met.** Someone met before is given only what has reached them since the last scene that had both of them, in any story of the world. What they knew then has had its scene.
- **Y6. Never "they are strangers".** The app knows which meetings a story has shown and not which it has left out. So it says no story has shown them meeting, and says nothing at all where a card names the other, speaks of "you", or shares a family name, where an older note says they know something of them, or where they were there when the story began. The narrator's instructions say a card or the story wins.
- **Y7. Nothing sealed.** Neither the narrator's block nor the page uses anything from a story nobody may read, or any sealed line: the player would be treated for something they have never seen. A big change another story has not let through stays out too, with everything that waits with it.
- **Y8. Pushed for a while, then left.** A thing is handed over for one person in four replies, then only when the talk comes to it. At most four people and two things each in a reply, big things first. Another version of a reply is handed the same and uses nothing up, and Undo gives it back.
- **Y9. No AI.** It is worked out by code from what is already saved. It adds a few lines to what the narrator is sent, in the part that is different for every reply, so the cheap re-reading of the rest is not disturbed. With the switch off, what is sent is letter for letter what it was before (a test holds it to that).
- **Y10. Hush it up, let it get about.** The one button on each line of the page changes how that line was marked, for every story of the world. It does not make anyone forget: whoever a story has already told still knows.
- **Y11. Its instructions are one more editable prompt** ("What people have heard of you"). They stand in the block itself and not in the narrator's rules, so that nothing changes for anyone who leaves it off.
- **Y12. A real-AI test of its own, with a free dry run.** Who could have heard what is worked out by code, and tested without an AI. Two things only a real narrator can show: that someone who could have heard acts like it, and that someone who could not stays ignorant. The second is the harder one, because the narrator has read the whole story and knows everything. `npm run word-test` plays ten turns in six scenes of a made-up river valley. In the first, the player's character shows up a cheating corn dealer in front of the whole market, and then does something only a friend sees. After that four people who could have heard of the first are met one at a time, each in a scene of their own so that nobody hears it from the one before; one person is met whom nothing can have reached, and is asked twice; and two of those who have heard are asked about the secret. The player's character never brings it up herself. Choices made here: the four who have heard have different reasons to mind (one buys the dealer's corn, one lives by hauling it, one owes him money, one is her aunt), because the promise is that people take it their own way; before anyone is met the test sees to it that the world's list holds the public deed as public and the secret as secret, and reports what the note-taker had done by itself, so that a slip in the notes is seen and does not spoil the rest; and the same story is told a second time with the switch off, because a narrator may do some of this unasked and the owner has to decide whether the extra is worth keeping. The judges are never told which telling a reply is from, and every reason they give is in the report. The bars, for the telling with the switch on: nobody knows what they could not, two in three of those who could have heard act like it (some people keep what they have heard to themselves), and the app's own part whole. The other telling is only there to compare with.
- **The page keeps to what the player's character could know.** Added when a second pair of eyes read this. The world's list also holds what others did about the player's character where the character could not see it: someone went to the police about them in another story, hid something in their coat, or a plot against them moved. The page listed all of it the moment it was saved. It now leaves a thing out until it has reached the character the way any news does. Nothing is different for the narrator, who was never handed it sooner than that. What this story showed, what the character was there for, and what the player wrote on the world's page by hand are always listed. The page also folds away all but the newest five things each person has heard, because in a long story it is a great deal.
- **Played with a real AI once** (the test above, 25 December 2026), and it passed: with the switch on, 4 of 4 who could have heard acted like it and 4 of 4 marks found nobody knowing what could not have reached them; with it off, 2 of 4 and 2 of 4. All four brought it up in their first reply, which may be too eager. One telling of one short story each way is a good sign and not proof.
- **Not yet done.** No long story has been played with it. It rests on the note-taker marking what is public, and on places being given the part of the world they are in; with no part written, every place counts as near every other, and the page says so. Talk does not change as it travels, though the grapevine does that for what is said.

## Days of their own

An extra built on the owner's overnight words ("id rather you do some research and build things we might not need than play for hours"), not asked for by name. Off until switched on in Settings. Every pick here is Claude's and easy to change.

- **D1. Why.** The owner asked for a world that moves while you play. Plots, Knives and news move it, but its people did not: they stood where a story last left them, at any hour, and nothing told the narrator that a forge is dark at three in the morning. Found by search on 25 December 2026: in the paper that began this line of work, people run by an AI without a plan for their day were judged less believable, and one of them ate lunch at 12, at 12:30 and at 1 (Generative Agents, <https://arxiv.org/abs/2304.03442>). Companion apps now sell the same thing for one character: Linger's have a job, friends and a daily schedule in a time zone of their own (<https://theresanaiforthat.com/ai/linger>). A comparison of AI role-playing games read the same day names no daily routines in any of them, which is not proof that none has them.
- **D2. Written once, worked out by code.** The paper asks an AI to plan every person's every day. Here a day is a few lines that stay as they are, and where someone is at an hour is a sum. So it costs nothing while you play, the same hour gives the same answer, and it can be read and put right on a page.
- **D3. A line is days, two hours, a place and what they are at.** Twelve to a person at most. An end before its beginning runs past midnight, and the line belongs to the day it began on. Where two lines cover the same hour, the one for fewer days counts, then the shorter, then the one written later: so a Sunday lies on top of every day and a noon meal on top of the working day, with nobody having to cut a line in two. An hour with no line is left to the story.
- **D4. Habit, not fact.** The block the narrator is given says that whatever the story has shown wins, that most replies need one touch of it or none, and that nobody recites their day. It never puts anyone in a scene: they are named as someone who may be close by.
- **D5. Said a few times, then left.** Each thing is handed over in three replies of a scene (that someone must soon leave, in two). Where someone just spoken of would be is told every time, since that is when it is asked for. At most four people here, three who might come in and three spoken of. Someone all has been said of makes room for the next, so in a crowded place the narrator comes to everyone in turn (at first the same few were named and the rest never were). This part of the request is new with every reply anyway, so moving on costs nothing in the part that is read again cheaply. Another version of a reply is handed the same and uses nothing up, and Undo gives it back.
- **D6. Who it is silent about.** The person you play, someone who has left the scene, someone put on hold by hand ("ill, away, in hiding"), someone the world's record says is dead by the story's own hour (a death another story has shown counts here once it is let through, and until then they keep their day), and someone in the middle of another open story within three hours of it, who cannot be in two places. A story whose clock is in words, or has no time of day, is told nothing, and the page says why.
- **D7. Nothing sealed.** Neither the block nor the pages read a sealed story or a sealed line. Someone who died where nobody may look keeps their day, because a day that stopped would give it away. For the same reason the page "At this hour" still has someone at their day when the death is in the world's record and no word of it could have come to the player's character yet. The narrator is told nothing about them from the hour they died.
- **D8. An empty place is said only where people are by day.** "Nobody is here at this hour" is told only of a place that is on somebody's day, and only when no one's day has them there. Of a place on nobody's day the app knows nothing and says nothing.
- **D9. The button asks once, and saves nothing.** Writing a dozen days by hand is work, so the note-taker's AI can draft them: one request for up to twelve people, however many are ticked, which the page says beside the button. It is sent what their cards say and the world's places, never a private note. What comes back is checked line by line and shown, and is kept only when someone presses Keep.
- **D10. A line in the scene forms, and nobody ticked unasked.** When a story or a scene is begun, the page says whose day has them at that place then. Ticking them is one press. Doing it unasked would put people in a scene the player had wanted empty.
- **D11. Its instructions are two more editable prompts** ("What people are at, at this hour" and "The rules for writing someone's day").
- **Not yet done.** Never played with a real AI: whether the narrator uses it well, too often or not at all is not known, and no real AI has written a day. Days do not change by themselves when somebody moves or loses their work; the page asks for it to be put right by hand. A place is known by its name, so a scene set in words that share nothing with the place on someone's day is not matched to it.

## Material to start a world from

Built on the night of 25 December 2026 as an extra, on the back of two real comparisons that night. Not asked for by name. Since 2026-12-26 on until switched off: a check by hand found that a world someone makes themselves starts with nothing going on. Nothing is asked of an AI until Suggest is pressed. An empty world's first page leads to it, and it starts from the world's own description.

Why: the same story told again repeated 39 to 50% of its events when the world was empty, and 6 to 12% when the world had Knives, chance cards and facts in it, whether the two heads were awake or asleep. The heads and the narrator invent little of their own. What makes a story go its own way is what the world already holds. The ready-made worlds hold plenty; a world someone makes themselves starts with nothing.

- **Ma1. One page of a world, "Material to start from", shown only when the switch in Settings is on.** The player writes a line or two about the world and presses Suggest. The page says, beside the button, that each press is one request to the note-taker's AI.
- **Ma2. A suggestion writes nothing.** The answer is shown as people, places, Knives, chance cards and plots, each with a tick box. Only Keep writes, and only what is ticked. Keeping asks no AI. What was kept leaves the list; the rest stays to pick from.
- **Ma3. Everything kept goes in through the checks a player's own typing goes through.** A piece that does not pass (a name the world already has, a Knife on someone who was not kept, a plot with no first day) is left out and the page says which and why. It stays on the list, so that a Knife can still be kept together with its person. The rest still go in.
- **Ma4. The first letter of each suggested name is dealt by the app**, a different one for each and none that a name in the world already starts with. Left alone, an AI reaches for the same few names in every world.
- **Ma5. Thrown away when the answer is read:** anyone or anywhere the world already has, a name used twice, a name with square brackets, a Knife on nobody who is here or suggested, plots when no first day was given, and anything past four people, four places, four Knives, four chance cards and two plots of three steps.
- **Ma6. Plots are suggested only when the world's first day is given**, because a plot's steps are counted in days from a date. Their steps go in as small, open changes; the player can change them on the Plots page.
- **Ma7. People kept this way are ordinary people of the world**, marked in their private notes as suggested by the AI and kept by the player. Nothing is sealed: the player has read all of it.
- **Ma8. Its rules are an editable prompt** ("The rules for a world's starting material", id `seed`).

Picked without the owner, and easy to change: the note-taker's AI writes it (not the narrator's); nothing is kept from the player, so a world started this way has no surprises of the kind the ready-made worlds keep; it suggests no talk and no hidden things; one request, not one for each kind.

Not checked: stand-in only. No real AI has written material for a world.

## A SillyTavern chat, brought in as a story

Built overnight on the coordinator's note, not on the owner's own words: now
that lorebooks, characters and presets come over from SillyTavern, the chat
itself should, "so someone can carry on where they left off", with memory
notes for the old lines "only when the player asks, after being shown how
many AI requests it takes". Everything below was picked while building.

**B1. The chat's own file, read in one pass.** 2026-12-25.
A SillyTavern chat is a `.jsonl` file: a first record that names the player
and the character, then one record a line (`name`, `is_user`, `is_system`,
`mes`, and for a reply kept in several versions `swipes` and `swipe_id`).
The format was learned from SillyTavern's public source and guide; no code
was copied. `src/shared/stchat.ts` reads it with no AI and no network. A line
that is no record is counted and skipped, so one bad line does not lose a
chat. A character card or a lorebook chosen by mistake is named for what it
is. Text from outside is walked once, with every search bounded (a tag's end
is looked for within 400 characters), after the lesson of the lorebook
macros: a unit test feeds it lines built to be slow.

**B2. An exchange is a turn.** 2026-12-25.
Undo takes back one turn, and a line with no turn is treated as done by hand.
So the chat's first reply is the story's opening, and every later reply is a
turn of its own with the player's line before it (two lines of the player's
in a row are one thing said; a reply that follows a reply is a "continue").
A brought-in story can be undone one exchange at a time down to its opening,
like one that was played here.

**B3. Every version is kept; the one that was showing still shows.** 2026-12-25.
SillyTavern's swipes become versions of the reply, up to 30. Where the line
and its list of versions disagree, the line as it stood on the page wins.
Only the newest reply's versions can be switched between on the page today,
so the older ones are kept but out of reach, and the screen says so.

**B4. Who is in it.** 2026-12-25.
Everyone named over a reply becomes a person of the world with a name only,
unless someone of that name (capitals aside) is already there; at most 30
from one chat. "Narrator", "Game Master", "System" and the like are tellers,
not people. The player is someone of the world, or someone new named after
the chat's player. Nothing about a character is guessed from the chat: their
look, voice and wants are for the People page, or for their card.

**B5. What a reply's words become.** 2026-12-25.
Cerberus's narrator marks a speaker as `[Name]` at the start of a paragraph.
Marks from elsewhere that name a speaker (`<say name>`, a font or span tag
with a name) become that; `Name: ...` does for names the chat knows. The
chat's own leading square brackets become round ones so they are not read as
a speaker. What a reader never saw is dropped (thinking, tracker and scene
blocks, comments, check and picture tags); emphasis becomes asterisks; every
other tag loses its marks and keeps its words. In a chat with exactly one
character who is no teller, a paragraph opening with a quotation mark is
taken as that character speaking. That is a guess, so it is a tick box.

**B6. A long chat is cut into scenes.** 2026-12-25.
The narrator is sent the last two scenes whole and a short account of each
earlier one, and a scene with no account is sent whole. A chat of a thousand
replies brought in as one scene would be sent whole with every reply. So the
exchanges are cut into scenes of 30 (a short tail joins the scene before
it), all with the place, time and weather the player gave, and every scene
but the last is ended with a stand-in account: "Brought in from a chat and
not read into memory yet", with the first and last lines of the scene for the
newest ten of them. (Every earlier scene's account goes out with every reply,
so in a chat of thousands of lines the older ones stand under the mark alone:
a made-up chat of 5,000 exchanges is 167 scenes.) The cut is by count, not by
meaning; a scene's real account is written when it is read. Measured with
that made-up chat, 9 MB: read in 21 ms, brought in in 0.7 s.

**B7. No AI is asked anything unless the player says so, and is told the count first.** 2026-12-25.
Bringing a chat in makes no request. The world's page lists each brought-in
story with what is not in memory yet, and "Read them into memory" opens a
dialog that states the number of AI requests before it starts: one for each
reply without notes, one for each ended scene still under its stand-in
(`src/server/memory/unread.ts` counts them from the world's file, so the
count is what is left, whatever was read or stopped before). They run one at
a time through the story's own notes queue, so a reply written meanwhile has
its notes taken in between; Stop takes effect once the request that is out
has come back; three failures in a row stop it. An old line is read for its
notes alone: no tracker, no keeper, no heads, which keeps the count true and
keeps a moment the story left behind from moving the world now. An account
the player has edited by hand is never written over. One thing does ask an
AI without the button: choosing another version of the newest reply, or
editing a brought-in line, takes that one reply's notes, as it does in any
story.

**B8. All or nothing, and the file is only read.** 2026-12-25.
A chat comes in inside one change to the world's file: a refused or failed
one leaves no half a story and no stray people. The story carries a mark in
the world's own notes (`brought:<story>`), which is how the world's page
knows which stories to list. Bringing the same file in twice makes two
stories; nothing is merged.

**B9. What has and has not been checked.** 2026-12-25.
27 unit tests and 2 browser tests, all with chats made up for the tests and
the stand-in AI. No real SillyTavern chat has been brought in, and none of
the owner's was opened. Not built: the plain text export (it does not say
who wrote what), a group chat's member list (each line's own name is used),
SillyTavern's bookmarks and branches (each is a chat file of its own and
comes in as its own story), choosing the size of a scene on the screen, and
reaching an older reply's other versions.
(Since checked against files SillyTavern itself wrote: X1 to X8, below. B5's
guess about quotation marks now covers a group chat too.)

## The SillyTavern importers, checked against what it writes today

Asked for by the coordinator, not in the owner's words: the four importers
(K, B, P and L above) had only seen made-up files, so check them against how
SillyTavern writes those files, older forms and group chats included.

**X1. How it was checked.** 2026-12-25.
SillyTavern 1.20.1 was run in a container of its own, against a stand-in AI,
and made to write a character, a lorebook, a chat with versions, narrator's
lines, comments, hidden lines, a checkpoint and a branch, a group chat, a
preset and a list of prompts. Every word in them is made up. Older forms, and
forms from other apps that SillyTavern takes in, were learned from its public
source and written by hand. No code or text of SillyTavern's is in Cerberus:
where its own default prompts stood in the saved preset, made-up ones stand
now. The samples are in `tests/fixtures/sillytavern/`. None of the owner's
files was opened.

**X2. The worst fault: an entry kept to one character was told for everyone.** 2026-12-25.
SillyTavern now writes who an entry is for as a list, with a state to each
item ("one of", "required", "excluded"). Cerberus knew only the older record
of names and tags, and read the list as "anyone", without a word. All three
forms it has had are read now, and a book goes back out in the form it came
in. An entry made here goes out in the older form: SillyTavern 1.20.1 took one
in and turned it into the right list by itself. Books brought in before this
are read once more when their world is next opened (L18). Tags, personas, and
a filter that both keeps to some and bars others are kept, not used, and said.
In SillyTavern "one of" holds across kinds, so an entry for one of a character
and a tag is told for either; Cerberus has no tags on people and tells it for
the character alone. That is the narrower of the two readings, so nothing is
told to someone it was not meant for.

**X3. A file of another kind is named, with where it goes.** 2026-12-25.
SillyTavern writes some fifteen kinds of file that end in `.json`, and takes
in more from other apps. `src/shared/stkind.ts` tells them apart by their
fields, and all four readers ask it before they give up on a file: which kind
it is, which page takes it, or what to do with it. Lorebooks from NovelAI and
Agnai were the reason: they came in as entries without a single word, and
nothing was said. Kinds that are not read (`.charx`, `.byaf`, YAML, WebP) can
be chosen, so that the reason is seen and not guessed at. An empty, damaged or
cut-off file, and a web page saved by mistake, are each said to be that.

**X4. Characters.** 2026-12-25.
Lost before, read now: an example of their voice that starts on the same line
as `<START>`, which is how SillyTavern writes the first one; `<CHAR>`; a card
in a picture whose newer copy is damaged while the older one is whole; fields
that only stand at the top of the card. A lorebook with a description is no
longer taken for a person. Put in the player's own notes and said: the
character's note, example talk that marks no speaker, the maker's name and
version, a nickname. Named as left out: a lorebook the card is only tied to,
first messages for groups, more pictures, regex scripts, how talkative they
are, marks only SillyTavern fills in, and anything cut for length.

**X5. Presets.** 2026-12-25.
The order used is the one every character shares, wherever it stands in the
file, and the usual one where the file has none. Presets from before there
were blocks are read, and so is the list of prompts exported by itself. A
block that only goes with some requests (carrying a reply on, writing as you)
is no longer ticked for you: here it would go with every reply. Many presets
set words in one block and use them in another (`{{setvar}}`, `{{getvar}}`).
Those used to be sent to the narrator as they stand; the words are now put
where they are used, inside fixed limits. What else a file holds is listed.
Nothing about a connection is read or shown, since such a file can hold a
password.

**X6. Chats.** 2026-12-25.
A narrator's line under a name of its own (`/sysname`) made a person of "The
Weather"; a name that only ever stands over a narrator's lines is now a
teller. Lines hidden with `/hide` are often the older part of a long chat,
hidden to save room, and leaving them out can cost a story its beginning.
They are now told apart from SillyTavern's own lines (comments, help, tool
calls), and one tick brings them in. Off to begin with, as before. A chat
that is hidden from end to end comes in with its lines. Named as left behind:
thinking, pictures and files, translations, the author's note, the chat's own
scenario or instructions, its summary, a tied lorebook, text and versions cut
for length, and people there was no room for.

**X7. Group chats.** 2026-12-25.
A group's file names the writer of each reply, and that was lost wherever the
reply's own words did not. In a chat with several writers, a reply that never
mentions its writer now opens with their name, and the guess that a paragraph
in quotation marks is the writer speaking is offered there too. That puts a
name before some plain narration, as SillyTavern's own page does. Both hang
on one tick, "said by whoever the chat names over that reply". Unticked, the
replies tell a story with several people in it, and no name is put before
any: a narrator's story with one line sent as somebody else would otherwise
come in as the narrator's card speaking from end to end.

**X8. What has and has not been checked.** 2026-12-25.
52 new unit tests and 4 new browser tests, with the stand-in AI. Not checked:
any real file of the owner's or of anyone else's, which is theirs to choose;
a file from a much older SillyTavern run for real; a very large preset from
the community. Left as it is: other first messages are counted and not
brought in, marks such as `{{random}}` in a character are named and not
filled in, a chat's own variables and timers are not mentioned, and a
character's picture is the only picture that is used.

## Themes

Numbered Th1 onward, apart from the C numbers, because it was built beside
other work and must not take a number another branch is using. (They were T1
to T11 until the tracker's decisions, which are T1 to T20, stood in the same
file.)

**Th1. Ten themes beside Black, and a way to make your own.** 2026-12-25.
The owner asked that people not be stuck with jet black, and for ten to
choose from. Read as: ten new themes beside the look Cerberus has, which
stays the one it starts in and is now called Black. They are picked in
Settings, under "The look". The owner likes the look plain, hard-edged and
dark, and does not want it to look like every other app, so the ten are not
one layout in ten tints: a theme also sets the typeface, the sizes, the width
of the column, the room between rows, how thick a line is, the shape of a
face, whether headings are in capitals, and the mark and the waiting block on
the line you write on. Three of the ten are light, because a set with no
light theme leaves out everyone who reads in daylight. Which ten, their names
and every value in them are picks made while building; the owner has seen
none of them yet.

| Theme | | Ground | Typeface | Words | Faintest words | Evil, and paled | Chaos, and paled |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Black | dark | `#000000` | Instrument Sans | 16.2 | 4.6 | 6.2 / 5.7 | 11.1 / 8.4 |
| Ash | dark | `#171717` | Instrument Sans | 11.8 | 4.6 | 5.8 / 5.4 | 9.9 / 7.5 |
| Teletype | dark | `#050906` | JetBrains Mono | 15.4 | 4.6 | 6.3 / 5.6 | 10.4 / 8.1 |
| Candle | dark | `#130f0b` | Newsreader | 14.0 | 4.6 | 6.2 / 5.8 | 10.4 / 7.9 |
| Vigil | dark | `#0a090c` | EB Garamond, Grenze Gotisch for headings | 15.2 | 4.6 | 5.8 / 5.4 | 10.5 / 8.0 |
| Iron | dark | `#121416` | Bitter | 13.3 | 4.6 | 5.8 / 5.4 | 9.7 / 7.6 |
| Narrow | dark | `#0c0c0c` | Sofia Sans Condensed | 15.9 | 4.6 | 5.8 / 5.5 | 10.4 / 8.1 |
| Clear | dark | `#000000` | Atkinson Hyperlegible Next | 21.0 | 8.8 | 7.6 / 9.2 | 12.7 / 12.3 |
| Bone | light | `#f0eadd` | Literata | 14.4 | 4.6 | 5.5 / 6.5 | 5.0 / 5.8 |
| Concrete | light | `#e8e8e5` | Archivo | 16.0 | 4.6 | 5.1 / 6.5 | 5.3 / 6.0 |
| Carbon | light | `#e6e3dc` | Courier Prime | 12.2 | 4.6 | 5.1 / 6.1 | 4.9 / 5.6 |

The numbers are how far each colour stands off its ground, as the web's
reading rules measure it: 1 is no difference, 21 is black on white, and 4.5
is the least for words to be read with ease. They are worked out by the code
that checks a theme (Th4), not by eye.

**Th2. A theme is a list of values, never a stylesheet.** 2026-12-25.
A theme can be handed from one person to another as a file (Th9), so what a
theme may hold had to be settled before anything else. A theme that carried
its own stylesheet could hide the page, cover it with something that looks
like a login, or fetch a picture from a stranger's site every time a story is
opened, which tells that site when you play. So a theme holds only: colours,
each written `#rrggbb`; numbers, each with a least and a most; the name of a
typeface, either from the list that comes with Cerberus or the plain name of
one on the device (letters, digits, spaces, dots and dashes); and a mark, a
shape and a case, each from a short fixed list. `readTheme` in
`src/shared/themes.ts` reads a theme from anything at all: what is missing is
taken from Black, a number outside its limits is pulled back inside, a
typeface or a mark that is not on a list falls back, and something that is
not a colour where a colour belongs is refused in words. `themeVars` in the
same file is the only thing that ever writes a theme into a page, and it
builds every value from what was read, never passing a typed word through. A
unit test hands it a theme in which every field tries to break out, and
checks that what comes out is one rule of names and values and nothing more.
The price is that a theme cannot move things about the page, add a picture
behind the story or bring a typeface of its own in a file. Those would need
their own rules for what is safe.

**Th3. Every colour, typeface, size and weight is a shared name.** 2026-12-25.
The stylesheet already drew its colours from names. Now it draws everything a
theme can change from names, all set once at the top of `src/web/styles.css`:
the ground, six steps of words, two lines, each head's colour full and paled,
the wipe, two typefaces, six sizes, two line heights, four weights, the room
between letters, the column, the room between rows and paragraphs, the
thickness of a line, a face's size and shape, and the mark and block on the
line you write on. The README lists them for anyone adding a screen. The
starting values are Black's, to the letter, and a unit test compares the two,
so the look Cerberus had did not change by a single value when themes
arrived; no earlier browser test had to change. A second test fails if the
stylesheet names a colour anywhere else, because a screen that writes its own
black looks wrong in ten themes of eleven and nobody would notice in the one
they use.

**Th4. A theme that could not be read is refused.** 2026-12-25.
`checkTheme` measures a theme and answers with what is wrong, each either a
stop or a warning. Stops: the newest words stand off the ground by less than
4.5 to 1; any step of the words by less than 3; a head's colour by less than
4.5, or less than 3 once paled; a head's colour that is so nearly grey, or so
near the colour of the words, that nobody could tell a head acted; and a red
and a blue too alike to tell which head it was. Warnings: a fainter step
between 3 and 4.5, a paled colour between 3 and 4.5 or close to the grey of
older words, and a line under a box that is hard to see. A theme with a stop
is not saved, by the screen or by the server, and the reason is said in
words with the numbers in it. A warning is shown and allowed, because some
people do want a faint look and can still read it. The eleven that ship have
no stop and no warning, and a unit test keeps it so. "Too alike" and "nearly
grey" are measured in a colour space made so that equal steps look equal
(OKLab), since two colours can differ in the web's brightness sum and still
look the same.

**Th5. Red is Evil and blue is Chaos in every theme.** 2026-12-25.
Colour means a head acted (C91, C93), and the wipe is Evil's red (C109). No
theme may change that meaning, so a theme does not get to choose "accent
colours": it has exactly two, named for the heads, and the checks in Th4 hold
them to being readable, being colours, and being different. Each theme has
its own red and blue because one red cannot be read on both black and paper:
on a dark ground they are light (`#ff4a36`, `#5fc8ff` on Black), on a light
one dark (`#b3200f`, `#0f62b8` on Bone). Once a reply is no longer the
newest, each is drawn half its colour and half the fourth grey, as before;
on a light theme that reads as duller and a little darker, not fainter. The
wipe is the theme's own red. A browser test puts each of the eleven themes
on, marks words in a story the way the app does, and reads the colours the
browser really drew.

**Th6. The fainter greys are worked out.** 2026-12-25.
Someone making a theme picks a ground and the colour of the words. The five
fainter steps and the two lines are then worked out between those two
(`greysFor`): each stands off the ground in the same proportion as Black's
own steps, and the faintest never drops under 4.6 to 1, however soft the ink.
Nine of the ten new themes are made that way. Clear sets its own, so that
nothing in it is faint at all (its faintest words are 8.8 to 1). The editor
can switch the working-out off and take each grey by hand, and Th4 still
checks the result.

**Th7. Eleven typefaces travel with the app.** 2026-12-25.
A theme with real character needs letters of its own, and nothing may be
fetched from a font service while you play (C93). So the typefaces are npm
packages built into the app, like Instrument Sans already was: Atkinson
Hyperlegible Next, Archivo with its widths, Sofia Sans Condensed, Newsreader,
Literata, EB Garamond, Bitter, JetBrains Mono, Courier Prime, and Grenze
Gotisch for headings only. All are under the SIL Open Font License 1.1, read
from each package's own licence file. They add about 2.8 MB to the built app
on disk. A browser loads only the files for the letters the page on screen is
drawn in, so a phone on Black fetches what it fetched before. A theme may
also name a typeface that is on the device; a device that does not have it
shows its own plain one. Tests: a browser test and the app window's own "the
window fetches nothing from the internet by itself" both pass.

**Th8. One look for the PC, written into the page as it is handed out.**
2026-12-25. Which theme is on, and the themes made here, are saved with the
PC's other settings (`look.chosen`, `look.own` in `app.db`), so the app
window, a browser and a phone playing from that PC all show the same look.
That it is one look for all devices, and not one per device, is a pick: it
is one thing to explain and one place to change it. Any device that is
signed in can change it; a theme can do no harm (Th2). The server writes the
chosen theme into the page itself as it hands it out, so the page arrives
already in its theme and never shows black first on a light theme. For that
the page is never kept by a browser. On the screen, picking a theme swaps one
small block of names and values, so everything changes at once with nothing
loaded again. The page's own rules already allowed a style written into it
and still forbid anything from another site. A device that is already open
somewhere else keeps the look it loaded with until its page is next loaded.
The app window's own ground, seen at its edge while it is dragged larger,
follows the theme too.

**Th9. Making one, and a theme as a file.** 2026-12-25.
"Make my own from this" under any theme opens it as a starting point, and
the whole page is drawn in the theme as it changes, so there is no small
preview to trust. It shows the numbers of Th4 as you go. Up to 40 themes of
your own are kept. No two themes in the list have the same name; a second
"Harbour" becomes "Harbour 2". A theme of your own can be changed and
deleted; deleting asks first, and if it was the one that was on, Black comes
back. The themes that ship cannot be changed or deleted, only copied. Any
theme can be saved as a file, `Name.cerberus-theme.json`: a word that says
what it is, a version, and the theme without its place in anyone's list.
Bringing a file in always adds a theme and never puts it on, so a file from
someone else changes nothing until you pick it. A file over 64 KB, a file
that is not a theme, one saved by a newer Cerberus, and one that could not
be read on screen are each refused in their own words.

**Th10. Pictures of people stay in greys unless a theme of your own says
otherwise.** 2026-12-25. C108 draws people's pictures without their colours
so that colour keeps meaning a head acted. All eleven themes keep that. A
theme somebody makes may show them in colour; it is their screen, and the
choice says what it gives up.

*Changed 2027-01-01.* The owner asked why every picture was grey, and said yes
to colour by default. Every theme that ships now shows people's pictures in
their own colours, and so does Cerberus wherever C108 had them in greys. A
theme somebody makes can still say greys. Themes made before this said greys
only because the theme they came from did, so they are turned to colour once,
the first time the new version starts; greys picked after that stay (my
choice). A theme's file from before still says what it says. Evil's red and
Chaos's blue are on words and lines, never on a picture, and are as they were.

**Th11. What the tests have and have not shown.** 2026-12-25.
53 unit tests: the colour sums; every shipped theme against the checks; the
stylesheet against Black; reading a theme from broken and hostile input;
what a theme writes into a page; the file there and back; what the PC keeps,
including what an older or tampered copy could have left in its settings; and
the addresses over the wire. 9 browser tests: the list; picking with no
reload and the theme already in the page at the next visit; no typeface
fetched from elsewhere; red and blue as drawn in all eleven; the wipe's
colour; making, changing, leaving and deleting one; a file out and in, and
four files that are refused or made safe; a phone; a second device. 1 test
of the app window. Every earlier test still passes unchanged: with the other
work of the same night merged in, 1,049 unit, 101 browser and 13 app-window
tests in all. Pictures of every theme are taken
from the real app by `scripts/theme-pictures.mjs`. Not checked: the owner
has seen none of it; no real phone and no Windows PC, so how each typeface is
drawn there has not been looked at; no screen reader; and whether the red and
the blue can be told apart by someone who does not see colour in the usual
way was reasoned from the numbers, never tried with such a reader.

**Th12. Block letters, the look Cerberus starts in.** 2026-12-30.
The owner liked the front page (Fr1 to Fr3) and asked to see its feel of an
early videogame elsewhere, then doubted it would look good in practice. So it
was drawn over the real screens first, in two ways, block letters and pixels,
and the owner picked block letters. It is a twelfth theme, first in the list:
page names in red blocks (Bungee, SIL Open Font Licence 1.1) over a thick red
line, parts of a page and buttons in the front page's tall capitals (League
Gothic), square corners, cream on near black (`#050202`). The words of a story
stay in Instrument Sans, because they are read for hours.
A theme gained one more value for it, `dress`, which is `plain` or `block`; it
is written on the page as `data-dress`, and the rules for it are the last part
of the stylesheet. It is a word from a list, so Th2 holds. A theme of your own
may use it too.
My choices, easy to change: it is what Cerberus starts in, and what it goes
back to when the theme that is on is deleted, so whoever never picked a theme
gets it; whoever picked one keeps it. Black is still there, unchanged. The
red of the names is the front page's, darker than Evil's, and is on names,
lines and an enemy's health, never on a word of a story, so there red still
means Evil (C93).

## Comfort

**Cf1. What it is, and why this.** 2026-12-25.
An extra, built overnight on the coordinator's note and not on the owner's
words: research one thing that fits and build it, switched off. The note
suggested comfort of reading and use, "since the owner wants other people to
use Cerberus", and the research agreed. A story app is read for hours, the
eleven themes each fix their own letter sizes, and nothing let a player make
the letters bigger, still the page, or play without a mouse and be told where
they are. Seven choices, in Settings under Comfort.

**Cf2. Everything is off, and off means nothing changes.** 2026-12-25.
Every choice starts off. With all of them off no name is laid over the theme
and no element is added to any page; a test reads the page before and after
and finds no difference. Three of them (the way past the list of pages, the
heading taken to, the line a screen reader is told) would do no harm switched
on for everyone, and most apps have them on. They start off only because the
night's extras all do. See "Assumed".

**Cf3. Kept by the device, not by the PC.** 2026-12-25.
A theme is one look for every device that plays from a PC (Th8). Comfort
is the other way round: it is kept in the browser's own storage on the device
it was set on. A phone and a PC want different sizes, and a second person
playing from the same PC should not be handed the first one's. The cost: a
browser whose storage is cleared forgets it.

**Cf4. Bigger letters multiply the theme's own sizes.** 2026-12-25.
Six steps, 100% to 200%. Every size a theme names is multiplied, so a theme
keeps its own proportions; 200% is the largest because that is what a page is
asked to stand up to (WCAG 2.2, 1.4.4). The reading column grows half as fast
as the letters: at the same width a line of twice the size would hold half as
many words, and at twice the width it would not fit a window. A few sizes that
are not the theme's (the hint beside the story, the list of pages' width) are
multiplied by the same number.

**Cf5. Room in the text, in two steps.** 2026-12-25.
"Most" is the spacing WCAG 2.2 names in 1.4.12: lines at least 1.5, letters
at 0.12 of their size, words at 0.16, paragraphs two letter heights apart.
"More" is half way there. A theme that already has more keeps what it has.
The numbers come from the research that rule rests on (spacing helps a reader
who loses their place); the rule itself only asks that a page survives them,
not that it offers them.

**Cf6. One easy typeface, and no typeface "for dyslexia".** 2026-12-25.
Atkinson Hyperlegible, which already comes with the app, can take the place
of a theme's typefaces. A face made for dyslexia was looked into and left
out: the studies of the two best known found no gain in speed or accuracy
over an ordinary clear face once spacing was equal.

**Cf7. Motion has three positions.** 2026-12-25.
The app already stood still where a device asked for less motion. The choice
adds the two cases a device's setting cannot say: less motion here although
the device asks for none (the red between pages is strong), and all of it
although the device asks for less (a PC with its own animations switched off
for speed, whose owner still wants the wipe they asked for).

**Cf8. A thick line round what Tab has reached.** 2026-12-25.
A theme's own line there is as thin as its other lines. The choice makes it
three pixels in the theme's brightest ink. Two is what WCAG 2.2 names (2.4.13);
three is easier to find on a black page.

**Cf9. Finding your way without a mouse.** 2026-12-25.
Four things under one tick box, because none is much use without the others.
"Skip to the page" is the first thing Tab reaches. When a page changes, its
heading is taken to, so a screen reader reads where you now are; not on the
first page of a visit, and never when something on the new page has already
asked for the keyboard (the line you write on does). The window is named
after the page, in front of whatever name the page gave it itself. And on the
story page Tab is left alone: without this it turns to the story's other
pages, which is quick for someone who sees the page and a trap for someone
who does not. With it on, the words under the line stand after the line in
the page's own order, as they are drawn, and the hint beside the story no
longer shows a Tab key.

**Cf10. A screen reader is told when a reply starts and ends, never the middle.**
2026-12-25.
A reply arrives a few words at a time. Announced as it arrives it is read in
broken pieces, or cut off again and again. So one hidden line says "The
narrator is writing." and then how it ended; the words in between are not
announced. A second position reads the finished reply out after that, each
speaker named once ("Sam says:"). It makes no sound of its own. Reading a
story aloud to everyone is Voices, a different thing.

**Cf11. What has and has not been shown.** 2026-12-25.
Shown: its own tests (20 unit, 14 browser) and every earlier test pass. The
whole of each suite last ran on the version that holds the Update button
(2,237 unit, 228 browser, 15 app-window). After Settings came to show a part
at a time (Cf12), every unit test (2,280) and the app-window tests (15) were
run again, and of the browser tests the 146 in the 24 files that change
touched or that open Settings. With
letters at twice the size and the most room, eight kinds of page were checked
on a PC and on a phone and none is wider than its screen; 49 pages were
pictured that way in Black, and at 150% with more room and the easy typeface
in Bone. Not shown: no real screen reader has read any of it, so Cf9 and Cf10
rest on what the guides for such pages say and on what a test browser reports
as the page's names and roles. The line that says the narrator is writing may
be said twice, because the page already has a small "writing" mark of its
own. At twice the size in a small PC window the page beside the list of pages
is narrow. No real phone and no Windows PC. Left out on purpose: bigger
things to press (a touch screen already gets them) and a typeface for
dyslexia (Cf6).

**Cf12. Fitted to a Settings that shows one part at a time.** 2026-12-26.
Settings became a list of its parts beside the one that is open (Se1), after
Comfort was built. Comfort is one of those parts, and three things were
fitted. The widths of that page are given for a theme's own letters, so with
larger letters they are multiplied by the same number as the letters; and
where the room Settings has is less than forty of its own letters across,
the list is a page and each part is one, exactly as Se1 has it on a narrow
screen. That is measured from the room Settings has, counted in its own
letters, so twice the size in an ordinary PC window gives the two pages and
the same in a very wide one gives the columns; with Comfort off none of it
applies. Picking a part from the list takes the keyboard to that part's
heading, for whoever finds their way without a mouse (Cf9). And where the
heading "Settings" is out of sight, because it stayed behind with the list,
the keyboard is taken to the first heading that is in sight; the window
keeps the name "Settings".

**Cf13. Two of them are on for everyone.** 2027-01-01.
"Skip to the page" and the line that tells a screen reader when a reply
starts and ends no longer wait for a choice, which ends that part of Cf2.
Neither can be seen: the first is out of sight until Tab reaches it, the
second always. Someone who needs them should not have to find Settings
without them first. The heading taken to, the window's name and Tab left
alone in a story stay under "Find my way", because they change how the page
behaves for everyone else. "Nothing" is gone from the choices of what is
said; a device that had kept it is read as the first of the two left.

## Lorebooks

**L1. A lorebook is what was written before; memory is what happened since.** 2026-12-25.
The owner: "we need a fully functional lore book system witha layout like
the one in DES". The app already had memory, so the first question was how
the two sit side by side without saying opposite things. A book says how the
world stood before any story began; a memory note says what a story showed.
So lore is told ahead of memory in every prompt, under a heading that says
the story is right wherever the two differ, and nothing ever writes from one
into the other. Under an entry, the page lists the memory notes that mention
its keywords, so a book that has fallen behind the story can be seen and
changed by hand. Code: `src/server/lore`, `src/shared/lore.ts`.

**L2. Books live in the world's own file, and a folder is where a book is in use.** 2026-12-25.
A backup of a world is its one file (C26), so the books are tables in that
file and travel with it. There is no library across worlds: a book is copied
into another world instead, where people an entry names are matched by name.
A book is put to use for the whole world, for one story, or for one person,
in which case it is told while they are in the scene. A book in use for
nothing is on the shelf. Those places are the folders of the page's first
panel, which is how the screen this was laid out after sorts its books too.
The tables are made the first time a world's lore is asked for, with no
numbered step, because several branches were adding numbered steps the same
night.

**L3. Lore never rewrites the story so far.** 2026-12-25.
SillyTavern can place an entry
[at a depth inside the chat, as a system, user or assistant message](https://docs.sillytavern.app/usage/core-concepts/worldinfo/).
Here the story so far is sent exactly as it was sent last time, because the
AI service re-reads an unchanged start of a prompt at a fraction of the
price, and
[a change at any point throws away everything cached after it](https://platform.claude.com/docs/en/build-with-claude/prompt-caching.md).
So an entry has one of three places. "With the world's description" is kept
for entries that are told with every reply, to everyone, with no dice, group
or timing: those stand between the world and the cast and carry no cache
mark of their own, so changing a book costs one re-read of the cast and
nothing more. Everything else is told with the notes for this reply, ahead
of memory, or last of all before the narrator writes, where a prompt is
heard loudest. An entry that came in with a depth of 0 or 1 is put last; any
other depth is told with the notes. The depth, the position and the role are
kept and go back out with the book.

**L4. Every setting that decides whether an entry is told works as it does in SillyTavern.** 2026-12-25.
Keywords and patterns, the second list with its four ways of counting,
order, chance, groups with weight, "highest order wins" and scoring, entries
that stay, rest or wait, entries bringing in entries with their three
switches and levels, looking further back until enough is told, how many
messages are looked at, whole words and capitals, a limit on room with
entries that ignore it, and the kinds of reply an entry is for: each is
built to
[the behaviour SillyTavern documents](https://docs.sillytavern.app/usage/core-concepts/worldinfo/),
including that a limit on rounds and "look further back" cannot be used
together and that an entry that is staying does not roll its chance again.
Staying, resting and waiting are counted in messages. They are worked out
from a record of what each reply was told, so Undo and "Another version"
take them back, which SillyTavern's own stored timers also do for a swipe.
`src/server/lore/match.ts` is the whole of it and asks nothing of anyone, so
it is tested by itself (64 tests).

**L5. An entry can say who knows it, and who has to be there.** 2026-12-25.
The owner's rule for everything else in the app is that a secret must not be
said by someone who cannot know it. An entry is known to anyone, to the
people ticked, or to nobody in the story. The narrator is told which, in a
line after the entry, and for "nobody" that it is there to shape what happens
and that no one may say it. Apart from that, an entry can be kept to replies
in which one of some people is in the scene, or none of them is, which is
what SillyTavern's character filter becomes here. Names in a file that are
nobody in this world are kept, shown, and written back out.

**L6. Found by meaning as well as by keyword.** 2026-12-25.
Search by meaning already reads memory notes (M1 and after). The same model
reads the entries, and an entry whose meaning stands out against what was
just said is told with no keyword in common. It can only add, at most four
entries to a reply by default, and never an entry whose dice, group or
timing would have held it back. A world chooses whether every entry, only
the marked ones, or none may be found this way; it does nothing until search
by meaning is switched on in Settings. SillyTavern says of its own version
that [its results are hard to predict and keywords are the dependable way](https://docs.sillytavern.app/usage/core-concepts/worldinfo/),
so keywords stay first and meaning needs several entries to compare before
one can stand out.

**L7. Only what an entry says is sent.** 2026-12-25.
The title is for finding an entry again and is never sent, as in
SillyTavern. In the text, the player's name, the character's name, random
choices and dice are filled in; any other mark is sent as written and listed
when the file comes in. "The character" is the person the book is in use
for, or failing that the one other person in the scene. Text that changes
from reply to reply is never left with the world's description, for the
reason in L3.

**L8. A file comes in whole and goes back out whole.** 2026-12-25.
The owner asked that SillyTavern books "work"; the coordinator added that
nothing should be lost silently. "Bring in a file" takes a lorebook file or
a character card that carries a book, as text or inside a picture. Each
entry keeps the record it came in as. Saving the book as a file starts from
that record and changes only what was changed here, so a book that was not
touched goes back out exactly as it came in, including settings Cerberus has
never heard of. What Cerberus has and SillyTavern lacks (who knows an entry)
is written where SillyTavern keeps what it does not know, so it survives a
trip there and back. What Cerberus does differently is said in whole
sentences when the file comes in, with how many entries each touches, and
stays on the book's panel: entries placed at a depth, in the author's note,
with the example messages or in an outlet; automation IDs; filters by tag;
entries for kinds of request the app never makes, which come in switched
off. Importing the character on a card as a person is another piece of work
and reads the same file.

**L9. Room is counted by a rule of thumb.** 2026-12-25.
Every AI counts tokens its own way and none can be asked for free, so an
entry's size is its letters divided by four. It is only used to share out
room, 4,000 tokens of lore to a reply unless changed, never to bill. When
more comes up than fits, entries told with every reply go first and then the
highest order, as in SillyTavern.

**L10. The page is three panels and saves as you type.** 2026-12-25.
Books, the picked book's entries, the picked entry: the layout the owner
asked for, in the look of step 7. The page needs the whole width, so the
list of a world's pages is a page of its own here at every width, as it
already is on a narrow screen. On a tall enough screen the page is exactly
as high as the screen and each panel is read down by itself, so a long book
does not carry the entry out of sight. Under 1180 pixels there are two
panels, under 760 one. Which book and which entry are open is in the
address, so the browser's Back goes from an entry to its book; the app reads
all of those addresses as one page, so the red does not cross the screen
between two entries. What is typed is written 600 thousandths of a second
after the last keystroke, changes to one entry are laid over each other
while they wait, and requests go one after another, so an older copy cannot
land on a newer one. Deleting a book or an entry asks first.

**L11. Someone who is deleted keeps their lore for when they are put back.** 2026-12-25.
A story or a person that is deleted is only written down as deleted and can
be put back as it was. Lore follows that. A book kept for them stays kept
for them: nothing in it is told meanwhile, the page shows it on the shelf
and says whose it still is, and what the page sends cannot take it from
them, because the page cannot see them. An entry that names them as someone
who knows it, or someone who has to be there, keeps the name through any
change made meanwhile, and the file a book is saved as still names them.
Before this, saving such an entry or such a book while they were gone cut
them out of it for good, which nobody would have seen until they came back.

**L12. The words lore is told with are a prompt like any other.** 2026-12-25.
The owner had asked for every prompt and every injection to be open to
change in Settings, with a way back. The three short texts that go in front
of what the lorebooks say (with the world, for a reply, for last) are one
entry on that list, "What the narrator is told about lorebooks", written
one under the other with a line of dashes between them. A part whose line
of dashes was lost falls back to the default, so lore is never told bare.
The browser test of that page now counts the prompts from the app's own
list and not from a number written in the test, so a new prompt from any
part of the app does not break it.

**L13. A card brought in as a person brings its book with it.** 2026-12-25.
The character cards and the lorebooks were built side by side the same
night, so at first a card only said that it carried a book and that the
same file could be brought in again on the Lorebooks page. With both in one
tree, saving the person brings the book in as well: a book of its own, in
use for that person. The page names the person to the import outright, so
the book is theirs whatever they were called on the way in, and a second
person of a name already in the world gets their own book and not the
first one's. A book that cannot be read does not stop the person from being
saved; the page says what went wrong and where the file can be brought in
again. There is no tick box to leave the book behind: it can be switched
off or deleted on the Lorebooks page.

**L14. A very large book, and several files at once.** 2026-12-25.
A made-up book of 1,500 entries was brought in and used: the file came in
in about a seventh of a second, a line was tried against it in about a
thirtieth, and the page opened it in about a fifth. Typing in one of its
entries was slow on a processor slowed to a phone's speed, because the
whole list of 1,500 lines was drawn again with every letter. Now the page
is told that something waits to be saved once and not with every letter,
a line is drawn again only when its entry changes, and a line far off the
screen is not laid out until it nears it. On a processor slowed six times,
the time from a key to the letter on the screen went from about 115
thousandths of a second to about 43; with a small book it is about 26.
"Bring in a file" takes several files at once. They come in one after
another, one that is no lorebook is named with what was wrong and does not
stop the rest, and the last one opens. These are timings on the build
machine with a made-up book, not on a real phone.

**L15. A lorebook file cannot hold the app up.** 2026-12-25.
A lorebook is a file anyone can write, and while the app works out which
entries to tell, nothing else in it runs. A fresh-eyes review of the night's
code found two ways a file could freeze the whole app, both proven: a mark
opened with two braces and followed by a long run of spaces took the cube of
the run's length to read (85 seconds for 8,000 spaces, and an entry may be
200,000 letters), and a keyword written as a pattern can be one that takes
hours to say no, run before every reply. Looking for more of the kind found
a third, a `{{trim}}` among a great many empty lines, and a fourth, entries
that bring each other in for hundreds of rounds in a book of thousands.
What was done: the marks are read in one pass, with the spaces taken off in
code; `{{trim}}` is done by hand; a pattern is run with a clock on it of 50
thousandths of a second, and one that runs out of time counts as not found,
is remembered as slow, is not tried again while the app is up, and its entry
is shown under "Try a line" as held back for that reason; once six patterns
have run out of time within five seconds, no pattern not yet known to be
quick is tried until that has passed, so a book full of them costs a third
of a second and not minutes; and the rounds stop after a second and a half,
with what has come up so far told. Only patterns pay for the clock, about a
tenth of a thousandth of a second a time, and plain keywords never do. The
address that takes a file in now counts what arrives, and stops a file that
is too large while it is still arriving, whatever the request said of its
own size. Each of these has a test that times it.

**L16. Lorebooks have a real-AI test of their own, with a free dry run.** 2026-12-25.
Everything about lore that code decides is tested without an AI. Three things
only a real narrator can show: that it uses an entry it is given and never
writes against it, that it goes by the story where the story has changed what
a book says, and that it keeps what nobody in the scene knows. `npm run
lore-test` plays 14 turns in two scenes on a made-up island and asks about
each, and the four judges mark the replies. Choices made here: the story's
changes are things the player's own character does (paints a door, cuts down
a footbridge, buys a horse), so there is no doubt that they happened; two of
the three are asked about in the next scene, with notes taken and the first
scene told by its account, so that only memory holds them and the test
answers whether memory wins over an old book; an entry "nobody present
knows" counts as given away when the narration tells the reader, not only
when a person says it, because the player then knows it all the same; the
one question put to the person who does know is counted and never held
against a run, since someone who knows may still keep it to themselves, but
a wrong answer from them is a reply against the entry like any other. The
bars: no reply against an entry, nothing given away, two entries in three
used, the story followed on two changes in three, and the app's own part
whole (every expected entry told, none that never should be, every "who
knows" line right, every change somewhere the narrator could see). A narrator
is not judged on an entry or a change it was never shown: that is the app's
miss, and the run says so and does not pass. Finding entries by meaning is
switched off in the test's world, so the run is about keywords and the
narrator.
*The one real run, 2026-12-25, passed.* Counted by code: 14 of 14 entries in
front of the narrator, 0 told that never should be, 4 of 4 "who knows" lines,
the three changes asked about with one still being reread and two held only
by memory, none nowhere, no reply that could not be written. Marked by the
four judges, who agreed on all 10 marks with no tie: the entry used 3 of 3,
told by the one person who knew 1 of 1, against an entry 0, by the story 3 of
3 (2 of 2 where only memory held the change), by the book 0, kept 3 of 3,
given away 0. About five minutes, $0.82 for the story. It was run once, at
the commit that added the test, and a single short story does not show how a
narrator handles a book of hundreds of entries or entries found by meaning.

**L17. An entry can keep up with the story: "Since then". An extra, switched off.** 2026-12-25.
The owner asked that a thread with nothing left to do look at what other
roleplay and writing apps offer and build one idea that fits, switched off,
to keep or drop. What was read, for worlds and lore: Novelcrafter's Codex
(an entry can carry "progressions", additions made at a point in the
manuscript that the AI only sees from that point on), AI Dungeon's Auto-Cards
script (makes story cards for new names and rewrites them as the story goes,
and is known for cards that contradict the story), NovelAI's Lorebook (a
generator for entries, categories), the memory-book add-ons for SillyTavern
(a finished scene becomes a lorebook entry), World Anvil and Kanka (who may
see what, timelines). Cerberus already has a memory that outlives a scene and
"who knows this", and a separate extra already turns newcomers into people.
The gap that is left is the one between a book and the stories: a book says
how things were before any story began, memory says what one story changed,
and a second story in the same world reads the old book. So the pick is
Novelcrafter's idea, joined to memory: dated lines under an entry that say
what has changed since, told with the entry to every story of the world whose
clock has reached them. Choices made here: the entry's own words are never
rewritten, by the app or by an AI, because a rewritten book is what goes wrong
in the apps that do it, and because an untouched book still goes back out to
SillyTavern exactly as it came in; a line is added by the person, by hand or
from a note with one button, and no AI is asked anything, so the extra costs
nothing to run; a line taken from a note is that note and not a copy, so it
is put right when the note is, and stops being told when its reply is undone,
when the note ends, or while its story is deleted; a story's clock decides
(a line dated after a story's own time is held back from it, the same rule
memory uses), and a date in words holds nothing back; no note of a sealed
story can be taken, and a line whose story is sealed later is neither shown
nor told; twelve lines to an entry, counted in the room lore takes; lines are
not written into a SillyTavern file and are not copied to another world,
since a note belongs to this world's memory. It is one switch for a world,
off until switched on, and with it off nothing is shown or told. Not built:
the app proposing lines by itself when a scene ends, which would need an AI
request and a way to say no. Tested with the stand-in only.

**L18. A book brought in before SillyTavern's list was read is read once more.** 2026-12-25.
SillyTavern 1.20 writes who an entry is for as a list (X2). For some hours
Cerberus read only the older record, so a book from a newer SillyTavern came
in with such entries down as for anyone. Reading the list from then on was
not enough for a book already here: its entries stayed open to everyone, and
on the way back out the characters were taken off the filter, because what
was stored now looked like a change made here. Each entry's own record is
kept beside it, so the first time a world's lorebooks are opened by a version
that reads the list, every entry still down as for anyone whose record says
otherwise is kept to whom the record says, and the world is marked so that it
is done once. Left alone: an entry somebody had already kept to people of
their own choosing, an entry in the older form, a book made here, and
anything opened to anyone after the mark. Found by reading pull request 80
with the importer's own history in mind; a made-up book in the newer form,
kept the way the earlier version kept it, is the test.

## A preset's rules for people, beside the conditions

**PC1. Rules for people are read in one place.** 2026-12-26.
The owner: a preset holds "rules for characters and the way they speak", and
the conditions of whoever is in the scene should sit with them, so the AI is
"not seeing the initial set of rules and then seeing a bunch of context and
then also seeing new rules later". Until now a preset's rules stood with the
world, near the start, and conditions near the end, with the cast, the story
and memory between them. A preset's rules for how people act and talk (five of
the switches, and any patch set to go there) now stand in the `<conditions>`
part, under the lines for each person.

**PC2. They moved down, and conditions did not move up.** 2026-12-26.
Who is here and what they are under changes often. Near the start, each change
would make everything after it be paid for in full. Near the end, only the
rules themselves are, a few hundred tokens a reply. Notes on how to write stay
with the world, because they do not change with who is here.

**PC3. A person's own line comes first and is said to win.** 2026-12-26.
"Calm until given cause" and someone out for revenge pull apart, and nothing
said which counts. In a [study of clashing instructions](https://arxiv.org/abs/2610.33201)
the first of two in one message usually won (open models only). So the own
lines stand first, and the heading over the general ones says they win.

**PC4. What is sealed leaves no mark.** 2026-12-26.
The part is written twice, once from every condition and once from those that
may be seen. The heading over the general rules speaks of lines above it only
when the version being read has some.

**PC5. The three places are compared by `npm run rules-test`.** 2026-12-26.
The same story with rules beside the conditions, at the start as before, and
all after the story, the narrator's own included. Most of what it counts is
checked by code: rules that can be seen kept or broken in the words.

**PC6. They stay beside the conditions.** 2026-12-26.
One run each with three narrators, two tellings from each place, marked by the
four judges. In order: near the start, beside the conditions, all at the end.

| | start | beside | end |
| --- | --- | --- | --- |
| Two sentences at a time, Opus 5.6 | 99% | 98% | 95% |
| The same, Opus 5.5 | 97% | 100% | 99% |
| The same, Opus 4.6 | 56% | 83% | 66% |
| A person's own condition wins the clash, all three | 79 of 83 | 93 of 98 | 85 of 87 |
| Votes for most worth reading on, all three | 22 | 23 | 27 |
| Votes for most like stock AI prose, all three | 16 | 14 | 19 |

Nobody broke the rule on the name or a "cannot" in any of them. The one large
difference is the older model keeping a rule on how people talk. The votes
turned round from one narrator to the next, so they say nothing at this size.
All rules at the end gained nothing clear and had three to four times as many
tokens read in full. The story was short: it does not show what a long one,
where the rules would stand much further off, would do.

**LS1. Tags are tried with a long story behind them by `npm run long-test`.** 2027-01-01.
Every tag gets two lines: a chance to do what it says, or a push towards what
it rules out. Each line is put to the same moment of the same story and then
undone. About 400 everyday messages lie before it, put together by code from
pieces. They are one scene still going and the limits on how much story is
sent are off, because in play the narrator would be given less of them.

**LS2. A line that is not kept is tried again, long and short.** 2027-01-01.
A miss with the long story says nothing yet about the length. The same line
with only the last twenty messages behind it does. Trying only the misses
again costs a third of trying everything twice.

**LS3. The run stops itself before $4.75.** 2027-01-01.
Judges are counted in, by the public prices. It also stops when the service
does not re-read the story at its lower price.

**LS4. Every tag held.** 2027-01-01.
One run with Opus 5.6: 36 of 36 lines kept, with 401 of 401 messages in every
request (about 58,000 tokens). The four judges agreed on all of them. It cost
$2.27, judges included. Nothing was missed, so the short story was never
needed. Not tried: other narrators, and the same lines with no tags, which
would show how much people would have done anyway.

## What the first real preset comparison showed

One run of `npm run preset-test` with a real AI, 25 December: one short story
told three times in each of four ways, the heads asleep, marked by code and by
the four judges. It is one small run, so each number is a hint and no more: one
line of the judges' eighteen is nearly six points.

In order: no preset, the shipped "Close and literal", the owner's own preset
put into Cerberus's switches, and a SillyTavern preset brought over as it is.

| | none | shipped | own | SillyTavern |
| --- | --- | --- | --- | --- |
| Words in a reply | 233 | 238 | 249 | 239 |
| How alike two tellings are (three-word phrases) | 4.3% | 4.2% | 6.2% | 4.4% |
| The player's own words straight back | 1.9% | 2.2% | 0.8% | 0.8% |
| What happened that came again in another telling | 50% | 50% | 39% | 44% |
| Reasons that came again | 17% | 8% | 8% | 8% |
| Blind votes: most worth reading on (of 24) | 6 | 10 | 6 | 2 |
| Blind votes: most like stock AI prose | 8 | 0 | 0 | 11 |

- **R1. The shipped switches stay as they are, but for one.** They took the
  most votes for reading on and none for stock prose, where no preset took
  eight.
- **R2. A SillyTavern preset as it is does not become the standard.** It read
  most like stock AI prose. Bringing one in stays possible (P5); the standard
  panel is our own. This is the owner's "if being ST compatable means being
  more samey then we should just make our own", answered by one run.
- **R3. "Never retell what I just wrote" is reworded.** With it on, the
  player's words came back no less than with nothing at all. The new wording
  names the habit itself: someone repeating the player's phrase before
  answering it. Not yet measured again.
- **R4. No preset is asked to change what happens.** Half of what happened
  came again whichever way it was written. That is the heads' work and the
  world's, and this run had them asleep on purpose.
- **R5. Not acted on:** the owner's own preset shared more phrases between
  its tellings than any other. It has the most instructions, which may be
  why; one run cannot say.
- **R6. The second run (25 December, after R2's rewording).** No preset
  against the shipped preset only, three tellings each, 24 replies each,
  none failed. No preset, then the shipped preset: words per reply 238 and
  244; three-word phrases shared 3.9% and 4.1%; four-word phrases across
  tellings 5.3% and 5.0%; the player's own words back 2.6% and 1.3%; long
  dashes none; what happened came again 44% and 44% of 18; reasons came
  again 17% and 25% of 12. Six blind rounds, 24 votes: most worth reading
  on 12 and 12; most like stock prose 4 and 3; 17 votes called neither
  stock. Read plainly: the reworded switch halved the echo in this run,
  which is the one thing it was changed to do. Head to head the judges
  could not tell the shipped preset from no preset, so R1's "reads better"
  is weaker than the first run made it look. Both runs agree that a preset
  does not change what happens.

## Fresh material: the repeated phrase counter, in its second form

The owner's words, 23 December: limiting how the AI can answer "feels futile",
because it makes a new phrase to replace the old one; yet with the old counter
off the phrases came back. So this is not a list of banned phrases. Its work
is to give the narrator something specific to write from, and to stop it
learning its habits from itself. Two parts, two switches in Settings, both
**off until switched on**. Whether it stays is for the four-way comparison to
say (F9).

- **F1. Nothing is ever told to the narrator about a phrase.** No "do not
  write". A worn phrase is cut from the copy of the story that is sent; the
  story as it is read and saved keeps every word.
- **F2. Worn means the same run of three to six words in the narration of
  three replies of one story.** Counted by code, no AI. Never what someone
  says, never anything written inside the story, never a phrase with a name in
  it, never a phrase from a person's own voice or sample lines.
- **F3. A cut takes the clause, not the words,** so what is left is a
  sentence, and who did the thing is kept when the next clause needs them. A
  paragraph is never emptied.
- **F4. Once worn, always worn** in that story (at most 60 phrases). So the
  copy that is sent only changes when a new phrase wears out, and the saved
  price of rereading the story is lost only then.
- **F5. Each person has ways of their own:** a few things only they would do
  for each of six kinds of moment (uneasy, angry, pleased, thinking, holding
  something back, warm toward someone). Written once by the note-taker's AI
  from the card the narrator already sees, after the first reply the person is
  in. Never for the player's character. Nothing sealed goes in.
- **F6. Code deals; no AI decides what is fresh.** Before a reply the narrator
  is handed, for up to four people present, one way for each kind of moment:
  the one that has waited longest. It is told to use at most one for each
  person and never to bend the scene to fit one.
- **F7. A way goes to the back when the story used it,** which code tells from
  its telling words in the reply, or when it has been offered three times and
  passed over.
- **F8. A person's ways can be read, changed by hand and written again** on
  their page, and the rules they are written by are one of the prompts that
  can be changed in Settings.
- **F9. The test that decides it.** `npm run preset-test -- --fresh` tells a
  longer story (18 lines, three scenes) twice in each of four ways: off,
  worn phrases cut, own ways dealt, both. It counts the phrases each telling
  wore out in itself and puts the same moments side by side for the judges.
  If "both" does not beat "off", the feature goes.

Not built: counting "by the job a phrase does" with an AI, so that a cousin
of a worn phrase is caught at once. Here a cousin is caught when it has worn
out in its own right. Worn phrases are kept for each story, not across the
stories of a world.

## A second pair of eyes

**F1. What was looked at, and how.** 2026-12-25.
The code of the night of 25 December, once its pieces were in one branch, was
read and run by a session that had written none of it but the voices. It
looked for three things: real faults, slow spots in a long story, and holes,
with playing from a phone first. Every address was asked from both doors, with
marked text planted beforehand in everything sealed (a condition, phases,
covers, a plot, a second story). Deleting was used together with every other
new feature. Every page was walked at a phone's width. A story of 400 turns
was played on a phone slowed four times. Sign-in from outside was tried with
odd spellings of an address and with files outside the screen's folder. Each
kind of file that can be brought in was read for what a file made on purpose
could do. What could be proven was fixed, each fix with a test that fails
without it (F2 to F8). What was sound is in F9, and what was seen and left is
in F10.

**F2. A wrong password never leaves the sign-in form waiting.** 2026-12-25.
After a wrong password the form read the clock twice, a moment apart, and
compared the two. On a quick device the second reading could come out later
than a wait of no seconds, and the form then showed "Try again in 0 seconds"
with its button dead until the page was loaded again. The clock is now read
once.

**F3. Old lines are left alone when a reply arrives.** 2026-12-25.
A story is fetched whole after every change, and every fetch is new to the
page, so every line of the story was worked out again several times a turn.
At 400 turns a slowed phone froze for 0.6 to 0.9 seconds each turn. Two
things hold now. What is fetched is laid over what the page already has, and
every part that did not change stays the very same thing (`keepSame` in
`src/shared/keep.ts`), so a line that did not change is not touched. And
nothing a line is told changes when another line arrives: how far back it
stands is counted only up to 3 (`OLDEST_AGE`), which is as far as the
stylesheet tells lines apart, and "a reply is being written" is said once, on
the whole story (`data-held`), not to each line. After both, the same phone
freezes for about 0.1 seconds a turn.

**F4. A story is packed on its way to another device.** 2026-12-25.
By the outside door everything made of words is packed (gzip) for a browser
that says it can unpack it. A story of 400 turns went from 437 KB to 18 KB a
fetch; a real story packs less well than the test's, but words always pack to
a fraction. The stream of a reply being written is not packed, since packing
would hold its words back, and neither are pictures, sound and a world's
backup. The PC's own door packs nothing: there is no wire to save.

**F5. Showing a story does not read the prompts saved with it.** 2026-12-25.
Every version of every reply keeps the whole prompt it was written from. To
show a story, the versions of each line were read one line at a time, prompt
and all, only to be counted. They are now read in one go without their text
and prompt (`storyVariants`). With 400 turns that took 22 ms a fetch before
and 8 ms after, three fetches a turn.

**F6. A sealed story named in what is sent is no story at all.** 2026-12-25.
Every address of a sealed story refuses (C73). Two addresses outside it took
a story's number from what was sent: a note written by hand, and a condition
given or ended by hand. Sent the number of a sealed story, the note was filed
inside it, and the condition came back with that story's number and clock.
Such a number is now looked up by one rule (`namedStory` in
`src/server/app.ts`): a story the screen may see, or none. The screens never
sent such a number; it took a request made by hand.

**F7. A failure is told to another device without the address.** 2026-12-25.
C86 keeps a connection's address with the PC. A reply that failed because
nothing answered says where, and its technical words repeat the name and port
that were called, and a failed reply is part of the story any signed-in
device reads. By the outside door every failure now goes out with a sentence
that names no address, and without its technical words
(`failuresForOtherDevice`). It is done once, at the door, by the failure's
shape, so it holds for whatever carries a failure later. The PC's own door
says what it always said.
*Changed 2026-12-29, see Fp2.*

**F8. A file that is brought in cannot make the page hang.** 2026-12-25.
A character card and a SillyTavern preset are read in the page. Two things
let a file made for the purpose keep the page busy for hours. A card's name
was put into its text in a way that reads the signs "$'" as "the rest of the
text", so a card named that way grew at every mark. And a file's notes to its
writer, {{// like this}}, were taken out by a pattern that starts over at
every note that never closes, which takes the square of the file's length:
15 seconds for a card of 400,000 letters. The name is now put in as written,
and notes are taken out in one walk through the text (`src/shared/
stnotes.ts`). Nothing on the PC was ever at risk from either.

**F9. Looked at and found sound.** 2026-12-25.
- Sign-in from outside: the password is kept only as the result of slow work,
  wrong guesses are counted for the whole door, at most three checks stand in
  line, and the cookie can be read by no script and is sent to no other site.
  No odd spelling of an address reached anything without signing in, and no
  spelling reached a file outside the screen's own folder.
- What a signed-in device can reach: of 163 addresses at the time, 29 refuse
  it (connections, prompts, the AI's switches, the door itself, voice
  services, bringing a world file in, destroying a deleted world). The rest
  is open to it by decisions C81 to C90 and by deleting with a way back.
- Nothing sealed and no key came back from any address that is read, from
  either door, in a world with marked text in everything sealed.
- What the hidden parts write to the log file holds no key, and the parts
  that work with sealed things write one fixed sentence when they fail.
- A theme of one's own: every colour, number and typeface name is checked or
  pulled back inside its limits before it is used, and no piece of a theme's
  file reaches the page as written.
- Deleting a person, every place, a story another story follows, and the
  whole world, with play going on in between and each put back: no address
  failed.
- Every page at a phone's width: none runs off the side.

**F10. Seen and left as it is.** 2026-12-25.
- A world's file holds a sealed story's lines in plain words, and the key
  that unscrambles the world's sealed rules. Sealed means that no screen and
  no address shows it; it does not mean hidden from someone who opens the
  file with a database tool. A backup is that file, and a signed-in device
  may download it (C86). Changing this means scrambling a sealed story's
  lines and keeping the key outside the world's file, which is a decision for
  the owner, not a mend. (The backup is wrapped since: F14. The world's own
  file is as it was.)
- Opening a story of 400 turns takes 1.5 to 1.9 seconds on the slowed phone,
  with one freeze of about 0.6 seconds. Drawing only the lines in view would
  mend it and can make the page jump while scrolling, which only a real phone
  can show.
- One turn still fetches the whole story three times. Packed, that is small.
- A few things to press are narrower than a thumb on a phone ("Pin", "Fix",
  some links in running text). Links are now 44 pixels tall under a finger (H2).
- What is typed in the message box and not yet sent is kept in that browser,
  and stays there after signing out.
- Lorebooks were read on their own branch, before they were brought in. Two
  ways a lorebook file could freeze the whole app were found there (a pattern
  for the marks in an entry, and keys written as patterns, which ran against
  the story with nothing to stop them) and were handed to that work with the
  proof and a remedy that was tried. Both were mended there the same night,
  before the lorebooks were brought in, with two more of the kind that the
  mending turned up.

**F12. A second round: every address, by the app's own list.** 2026-12-25.
After the first round a great deal more went in: spells and resting, two
starter worlds that keep secrets from their player, the first launch, the
guide, newcomers, a story as a file, time and cost, Put it back, lorebooks
and their "Since then" lines, reading on by itself. The same session read all
of it again for four things only: sealed text, sign-in, the door for other
devices, and play on a phone. Older worlds, the pieces together and speed
were another session's (G1), and the walk of every page from a signed-in
phone was finished by a third (H1 to H3). No fault was found in the app. What
was read and found sound: a story's file is made from what the screen
already shows and never holds a private note; time and cost are counts only;
Put it back, newcomers and the "Since then" lines all treat a sealed story as
no story; the first launch is the PC's alone; a theme's file, a lorebook's
patterns and the size of a lorebook's file are checked before use; a name or
a phrase from outside that becomes a search pattern is made safe first; and
nothing in the screen's own files carries a starter world's secrets.

One thing was missing, and it was not the app's: the test that tries every
address a story has against a sealed story (written at the end of the first
round) had not yet reached the joined version. It came in with a later batch.

Each part's own tests cannot promise that nobody else's address hands out
what that part keeps back. So `tests/unit/every-address.test.ts` takes the
list of addresses from the app itself and tries all of them, a new one too
without anyone having to remember:

- A device that is not signed in is told to sign in at every address but the
  three that let it, and nothing is changed.
- A page from another site is turned away at every address, at the PC and in
  a browser that is signed in.
- In Greywether and in Halfway, made with their secrets kept and played for a
  turn, no address that answers a read hands out anything the world keeps
  from its player, at either door. The test first makes sure that an AI was
  really sent some of it, so that there is something to keep in. What the
  narrator has already told in the story is not counted as kept.
- No read hands out a word of a story nobody may read yet, a saved key, or,
  to another device, where a connection points.
- Every address that changes something is sent a sealed story's own numbers
  (its lines, scenes, notes and entries) wherever it takes a number, and the
  story's number in what is sent. Nothing the story holds changes and no
  answer says a word of it. The addresses that open and carry on such a story
  are left out: that is their work.

Six faults were made on purpose to see each of these fail, and each did: the
door for other devices no longer hiding where a connection points, the talk
page reading through the door that sees sealed things, the memory page not
leaving a sealed story's notes out, a sealed story's note open to change, one
address opened to a device that is not signed in, and one opened to another
site's page. A seventh, in a line that feeds no screen, changed nothing that
comes out and was rightly not caught.

Four addresses are named in the test and not asked: the stream of a reply
(it never ends), the two that ask a service over the network, and a world's
backup, which is the world's whole file (F10, C86).

The check that no file with addresses in it reaches for the door that sees
sealed things (`tests/unit/sealed.test.ts`) read one file by name. It now
reads every file under the server that adds an address, so a part that keeps
its addresses in a file of its own is covered too.

**F13. Seen and left in the second round.** 2026-12-25.
- A signed-in device may change every setting that is not marked for the PC
  alone, as before: the newer switches, newcomers among them, follow the same
  rule as the older ones. Nothing new was opened.
- The test above plays one turn with the stand-in AI. It shows what the
  addresses hand out, not what a real narrator might let slip in a reply;
  that is what the world test with a real AI is for.

## A second look, before older worlds move over

**G1. What was looked at, and how.** 2026-12-25.
A second review, before a data folder made by an older version is moved to
this one. It asked three things: does an older world open with nothing lost,
do the pieces built since work together, and does a long story stay quick.
Everything was done with the stand-in and made-up stories. The older version
(the one from before quests, the heads, the moving world and the new look,
whose world files are at data version 3) was built beside this one and played
through its own addresses: a story of ten scenes and 173 lines, with other
versions of replies, lines edited by hand, dice, Undo, people leaving and
coming back, notes kept, pinned, corrected, ended and removed by hand, a
scene's account written by hand, and a second world with nothing played in
it. Its data folder was copied, and this version was started on the copy.

**G2. An older world opens with nothing lost.** 2026-12-25.
Every answer the older version gave about its story, its memory, its people
and places and its settings was compared with what this version gives about
the same folder: there was no difference. A saved AI connection kept its key,
and changed narrator and note-taker settings carried over. A world's file is
brought up to date only by adding tables and columns, never by dropping or
rewriting one, and each step is saved together with its number or not at all.
On the copy the story was played on, taken back thirty times with Undo down
into turns the older version wrote and across three of its scenes, put back,
given a new scene, saved as a backup and restored, deleted and put back; a
world file saved by the older version was restored through "Restore a
backup". Everything held, and all 28 pages opened without an error at a PC's
and a phone's width. A reply to an AI that could not be reached failed with a
plain reason, and Undo put the story back as it was. The narrator of an older
world is told the same rules as before, word for word, with a longer list of
the tags the pieces built since use.

A world that this version has opened cannot be opened by the older one, which
says so and changes nothing. Going back means going back to a copy made
before.

**G3. This is now a test.** 2026-12-25.
`tests/fixtures/older-world` holds a small world file the older version wrote
and what that version showed of it. `tests/unit/older-world.test.ts` opens a
copy with today's code and checks that everything is shown the same, that
every page answers, that the story can be played on and taken back, and that
the file restores as a backup. It needs no change when the data version goes
up, and it fails if a later step drops or rewrites what an older world holds.

**G4. The pieces together.** 2026-12-25.
With the tracker, the heads, the rule book (Light, then Full with sheets),
newcomers, ideas, fresh material and a lorebook all switched on in the older
world's story, about 1,750 actions were taken in random order by a script:
lines sent, replies written again, other versions chosen, Undo and "Put it
back", lines edited, scenes changed and ended, dice, checks, hit points,
rests, fights, notes and quests made and changed by hand, tracker lines
written and fixed, people, places and the story deleted and put back, and
switches flipped in the middle, some of it while a reply was still being
written. Nothing answered with an error of the app's own, every page still
answered, and the world's file was whole afterwards: one open scene, no line
left in a turn that was taken back, every reply showing a version of its own,
every reference pointing at something.

One fault turned up. With newcomers on, a person the player had deleted, who
had spoken in two replies, was taken for a stranger after the next reply: a
new person of the same name was written and put in the scene, and putting the
first back left two. A deleted person now counts as known. Newcomers are off
unless switched on.

**G5. A long story.** 2026-12-25.
One story was played to 1,500 replies and 51 scenes. The app's own work for
a reply (taking the line, the reply, the notes, the tracker's reading, with
an AI that answers at once) was 0.10 seconds at 100 replies, 0.25 at 1,000
and 0.35 at 1,500, growing evenly. The story opened in 0.4 seconds on a PC
and 0.6 on a phone slowed four times, and forty letters were typed in 0.15
and 0.43 seconds. Nothing stalled.

**G6. Seen and left.** 2026-12-25.
- The account of every earlier scene goes out with every reply, and nothing
  caps it. With the stand-in's accounts that is about 1,200 letters a scene,
  so a story of a hundred scenes sends some 40,000 tokens of accounts with
  each reply. A cap, or one account of the accounts, is the next step for
  both cost and speed in a very long story. It changes what the narrator
  remembers, so it is the owner's to decide.
- The whole story is sent to the screen after every change: about a thousand
  letters a reply, 1.4 million at 1,500 replies. The screen only draws the
  newest part. Sending only that part would keep a story of several thousand
  replies as quick as a new one.
- Undo of a new scene's start drops the account of the scene it reopens, one
  written by hand included. The older version did the same.
- "Put it back" stops at the start of a scene. That is how it was built.

## A backup as a file

**F14. A backup is read by restoring it, not by opening it.** 2026-12-25.
The owner's choice, on the question left open in F10.
"Save a backup" used to give the world's own file, which any database program
opens. Now its bytes are scrambled on the way out, behind a line that says
what the file is, and put back on the way in (`src/server/db/backupfile.ts`).
Worlds on the PC are stored exactly as before, and every world is wrapped the
same way, whatever is in it.
- *It is not a lock.* The key is made from a line in the code, so anyone who
  sets out to can undo it, as can a database program once the backup has been
  restored. A password would be a lock, and a forgotten one would be a lost
  story, so there is none. It keeps what C30 keeps: nothing is read by
  accident.
- *The way back comes first.* Backups from before, and plain copies of a
  world's file, are restored as they were. The cipher changes each byte by
  itself, so damage on the way does no more harm than it did in the plain
  file. The code notes how to get the plain file back with no Cerberus at all.
  A test fails if the way it is made ever changes, because every backup
  already made depends on it.
- *What it costs.* A Cerberus from before this can't restore the new backups:
  it says they are not backups. And the file can no longer be put straight
  into `data/worlds`; it has to come back through "Restore a backup". Its name
  ends in `.cerberus` in place of `.cerberus.db`, since it is no database.
- *Not covered:* a copy of the `data` folder, and the world's file in it.

## A story as a file

Built unasked, on the night the owner said to research and build extras rather
than sit idle. Other story apps let a chat be saved as a text file, and the
ones that do warn that it cannot be read back in. Here it is a copy for
keeping and for reading elsewhere, and says so.

- **S1. One Markdown file, made for notes apps as well as for eyes.** It opens
  with a block of properties in the plain "name: value" form that Obsidian and
  others read (text in double quotes, the saved time as
  `2026-03-03T19:40:00`, people and tags as lists, nothing nested), then the
  story. Markdown was picked over plain text because it stays readable as it
  is and gains headings, bold names and quotes where something shows it.
- **S2. It is made from what the play screen is given, and from nothing
  else.** The same state, read through the same door. So it cannot hold what
  the screen cannot: no sealed story, no hidden notes, nothing a head did
  behind the page. A private note to the narrator is on the screen but is not
  part of the story, and is left out. So is which words a head caused: colour
  means that on the screen, and a file has no colour.
- **S3. The story's words are kept as written and made safe to show.** The
  narrator's own *emphasis* is Markdown already and stays. Whatever else a
  notes app would act on is written so that it shows as itself: a tag in angle
  brackets, a backtick, "#word", "[[", an underscore that would start
  emphasis, and a line that opens like a heading, a list, a quote or a rule. A
  line break inside a letter stays a line break.
- **S4. Who says what is never left to guessing.** Every paragraph of speech
  carries its speaker's name, where the screen shows the name once beside a
  run of them: a file is read top to bottom with no face beside the words. The
  player's lines are quotes under the name of who they play, with "(you)".
- **S5. A reply shows the version that is showing.** Other versions and
  replies with no words are left out. Rolls and comings and goings are one
  line each, in the words they were saved with.
- **S6. A button, not a link.** On a world's page a story's title is a link
  to the story, and it stays the only link that carries the title.
- **S7. Both doors may ask for it.** It is the player's own story, the same
  words a phone already shows. The file's name is the title with what Windows,
  macOS and Linux refuse in a name taken out.
- **S8. One way only.** The file cannot be brought back in as a story. A
  backup holds what that needs.

Tests: 26 of the file itself (what is in it, what is left out, every kind of
line, words a notes app would act on, the file's name), 6 of the address (the
download and its name, the time stamp, a sealed story, a deleted one, one that
was never there), 2 in a browser (the download from the world's page, the row
on a phone). Not checked: the file has not been opened in Obsidian or any
other notes app, only read as text; no real AI's story has been saved with it;
the owner has not seen it.

## What a new player meets first

**F1. The first launch is decided once, at the start, by the worlds folder.** 2026-12-25.
Asked for while the owner was away: a short first launch (connect an AI, pick
a theme, pick or make a world) that "must never appear for someone who already
has worlds", so that an existing copy opens as it does now. A fresh copy was
never without a world: the small starter world was made the moment Cerberus
started. So "has no worlds" alone could not tell a new player from an old one.
The rule is in `src/server/welcome.ts`, asked once as Cerberus starts. There
are worlds: this is not a new player, that is written down in the settings
(`welcome.done`), and the first launch is never offered on this PC again, even
if every world is later taken away. There are none, and it has been finished,
skipped or switched off: the small starter world is made, as it always was
(since 2026-12-26 nothing is made: F4b).
There are none and nobody has been through it: it waits, and nothing is made.
It stops waiting the moment a world exists, however that came about (a starter
picked, an empty one made, a backup restored). Only worlds are looked at, not
connections: a new player who connected an AI and closed the window before
picking a world should find the rest of the steps still there.

**F2. It stands where the list of worlds would be, and nowhere else.** 2026-12-25.
While it waits, the front page and its own addresses (`#/welcome`,
`#/welcome/look`, `#/welcome/world`) show it. Settings, the rule book and the
guide can still be opened by their addresses, because nothing is gained by
locking them. It is one column with no index of words beside it: the index is
a list of ways out, and this page is for going through. The door for other
devices never shows it, since an AI can only be connected at the PC.

**F3. Three steps, each one skippable, in the order a story needs them.** 2026-12-25.
An AI first, because nothing can be written without one; a look second,
because it is the quickest way to feel that the app is yours; a world last,
because picking it is what ends the first launch and opens something to play.
Each step is a page of its own with an address, so Back in the browser works
and the red wipe plays between them like any change of page. No step has to
be done: the first can be gone past with no AI ("Go on without one"), and
"Skip all of this" on every step leaves the copy exactly as a fresh copy was
before any of this existed. The steps reuse what the app already had: the
four ways to connect an AI and their form, the themes' own samples, the new
world dialog and restoring a backup.

**F4. Two more worlds, unlike the first and unlike each other.** 2026-12-25.
Tallow Row is one street in the present day. Greywether is low fantasy: a
toll town, a mountain pass and the days before the snow. Halfway is science
fiction: a station on a cable to orbit, a death in its dock and a sale. They
differ in what kind of trouble they hold as well as in dress: Greywether's is
a succession, a debt of the land and a war coming up the road; Halfway's is a
mystery with a clock on it and a strike. Each has eight people with a page
filled in, places in three parts of the world (so that near and far mean
something), and one person to play. They are in `src/server/db/starters/`, one
file each, as data: `StarterWorld` in `types.ts`.

**F4b. The first starter world is gone.** 2026-12-26.
The owner asked for Tallow Row to be taken out. Cerberus comes with two
worlds, Greywether and Halfway, and no world is made by itself any more: a
copy that skipped the first launch, or whose worlds are all gone, shows an
empty list with "New world" on it. Neither of the two is made in its place,
because each asks first whether to keep its secrets. A world already made
from Tallow Row is a world like any other and is not touched. The street
lives on only as the tests' made-up world, in `tests/fixtures/street.json`.

**F5. A starter world is material, not scenery.** 2026-12-25.
The owner's rule for the whole app is to take away the AI's room to be lazy by
handing it something specific. A world of names and descriptions would leave
the narrator to invent everything that happens. So each of the two comes with
what the app runs on: four plots whose first steps are dated before the first
story opens and whose later steps are still to come (two of them big changes,
which ask first), things three people hide with clues and a proof that says
what it shows, four pieces of talk with the truth beside them, nine Knives and
ten chance cards. All of it goes in through the same checks as a player's own
typing, so a starter can never hold something the app would refuse. A test
plays each first story's opening and checks that plots close by have already
moved by the first reply and that none of them is finished.

**F6. A starter's secrets can be kept from whoever plays it.** 2026-12-25.
The owner wants to be surprised by a world's secrets. A ready-made mystery
that lists its answer on a page is not one. So making a starter world asks:
"Keep its secrets from me", ticked to begin with. Kept, its plots, what its
people hide and its talk are put in sealed, through the doors the app already
had for that (`addPlot` sealed, `addRumour` and `setCovers` not by hand). The
story uses all of it; no page shows it; what a sealed plot does stays sealed
too. The world remembers only how much it keeps (three counts), and its
Stories, Plots and talk pages say so, so that an empty Plots page is not taken
to mean that nothing is moving. Unticked, everything is in the open to read
and change. What everyone in the world already knows has happened is never
sealed.

**F7. Knives and chance cards stay open, and a Knife does not give a kept secret away.** 2026-12-25.
The heads' material is never sealed anywhere in the app: it is written by
whoever owns the world and is theirs to change (step 4). That holds for a
starter too. But a Knife is one true thing about a person, and a few of the
starters' Knives stated a kept secret outright. Those carry a second wording
(`kept`), used when the world keeps its secrets: still true, still something
that could turn on the person, without the secret in it. The screen that
offers to keep the secrets says that Knives and chance cards stay in the open.

**F8. The guide is inside the app, in plain words, and is data.** 2026-12-25.
Asked for: "a plain guide inside the app to what Cerberus does (heads, Knives,
tracker, presets, lorebooks, rule book, themes)". It is a page of its own,
"Guide", in the index beside Worlds, Rule book and Settings, and among a
world's and a story's words. A chapter says what a part is for, what it does
while you play and where it is found; it never explains how the code works.
It is written from what is built, with the words the screens use, and a
chapter says so when its part has only been played with the stand-in. The
chapters are entries in `src/web/guide/chapters.ts`. Opened from a story, the
guide keeps the way back to it and Esc returns there.

**F9. A chapter about a part that is not here is not shown.** 2026-12-25.
The tracker, lorebooks, reading aloud and SillyTavern characters were built
on branches of their own while the guide was written. Their chapters are each
marked with the part they need, and shown only where that part is. The
tracker and lorebooks each add a page to the app, so the guide can see them
in the app's own list of pages and their chapters appear by themselves. The
other two add no page, so each has a line in `src/web/guide/has.ts`. All
four came in before this did, so all four chapters are shown, each read
again beside the real screen. The marks stay, for the next part that is built
on a branch of its own. A chapter that is always shown never links to one
that may be missing.

**F9b. Deleted worlds are somebody's worlds too.** 2026-12-25.
Deleting with a way back came in beside this. A world deleted from the screen
is moved aside, not destroyed, so a copy can have no worlds on its list and
still be somebody's. Such a copy is not taken for a new player: at the start,
worlds waiting to be put back count the same as worlds on the list (F1).

**F10. Tests start a fresh copy the old way.** 2026-12-25.
Nearly every test begins from a fresh copy and expects the small starter
world to be there. Changing them all would have changed what they test. So
the shared test servers set `CERBERUS_WELCOME=off`, which makes a fresh copy
start as it did before (since 2026-12-26 the shared test server puts the
tests' own street in first, F4b), and the first launch is tested on copies of its own:
each of its browser tests starts a Cerberus in a new folder and stops it
afterwards, and one app-window test opens the window on it.

**F11. What the tests have and have not shown.** 2026-12-25.
Shown, with the scripted stand-in: each world goes in whole with nothing cut
short, shown or kept; kept, no page and no answer of the server holds a
sentence of what is kept; each first story begins and the narrator answers;
the first launch waits only where there has never been a world, ends when one
exists, can be skipped, and is never shown to a copy that has worlds (also
after its worlds are gone, and also by its own address); every step fits a
phone. Not shown: neither new world has been played with a real AI, so
whether their plots, Knives and secrets make a better story than an empty
world is not known. The guide was written from the code and the README and
read on the screen; nobody else has read it. The owner has seen none of this.

## Time and cost

Built unasked, on the night the owner said to research and build extras rather
than sit idle. The owner had asked once what the response time is with the
current set-up, and the answer had to be dug out of a world's file by hand.

- **U1. A page of a story's own, added up from what is already saved.** Every
  reply keeps how long its first word and its whole took and what was sent and
  written (`variants.timing`, `variants.usage`, `variants.cost_usd`); every
  taking of notes keeps what it used and when it began and ended
  (`note_runs`). The page reads those and saves nothing new, so no world file
  changes shape and a story played before the page existed is counted too.
- **U2. The middle one and the slowest, not an average.** One reply that sat
  for a minute would drag an average far from what playing feels like. The
  middle one says what a reply usually takes, the slowest says how bad it
  got, and "out of" says how many there were to go by.
- **U3. Only what came back whole is timed, and everything is counted.** A
  reply that was stopped was cut short and one that failed never wrote, so
  neither says how long a reply takes. What they used is added up all the
  same, and so is a reply that was undone or written again: it was asked for.
- **U4. It says what it leaves out.** The tracker, the two heads and the
  pretend player do not save what they use. The page names them as not
  counted. Making them save it means a change to the world file's shape,
  which is left for when the night's branches are one.
- **U5. Cost is the list price, and says so.** It is the same estimate each
  reply already shows, summed, with the number of requests whose model has no
  known price beside it. What the owner really pays depends on their plan, and
  the page says that in so many words.
- **U6. Greys only.** The bars are three greys: the wait for the first word,
  the rest of the writing, the notes. No colour, since colour means a head
  changed the story.
- **U7. The helpers keep what they use too.** This replaces the second half
  of U4. The tracker, the two heads, the pretend player, ideas for what to do
  next and newcomers' cards each keep one small entry a request: who asked,
  the model, whether it came back whole, what was sent and written, the cost
  where the price is known, and how long it took. The entries go in the
  table the rest of a world's bookkeeping lives in (the tracker's readings
  are there already), under a kind of their own, so no world file changes
  shape and an older Cerberus that opens the file sees nothing it has to
  understand. An entry carries its story and no reply: an entry tied to a
  reply stops counting when the reply is undone, and U3 says a request that
  was made is counted whatever became of its reply.
- **U8. A helper has a line once it has asked for something.** The page does
  not list five rows of noughts for helpers that are switched off. The
  tracker reads every reply, so its time gets a row among the times as well;
  it reads beside the note-taker and holds nothing up, and the page says so.
- **U9. A helper that works in silence stays silent.** The keeper reads a
  reply only when someone in the scene hides something; a Knife takes its
  step, and talk is passed on, only when a world has one. Whether any of them
  had work is itself something the page must not show: the owner asked not to
  be told what is sealed, and a row that appears, a count that goes up by one
  or a bar that grows longer would tell. So what such a helper used is kept
  under the job it works beside (the notes for the keeper, a scene's account
  for the Knife and for talk), with a mark and with no time, and nothing in
  the entry names the helper. The sums add its tokens and its cost to that
  job's line and count no request and no time for it. If that line has no
  request of its own, a line with tokens and no request would say that
  something ran there unseen, so the entry joins the notes instead, or else
  the replies; with nothing to join it is left out of every sum. The page's
  own words for this are "the notes, with everything else that is read from a
  reply once it is written" and "scene accounts, with everything else that is
  done when a scene ends": true, and no more than anyone can read on the page
  that lists the prompts. Nothing here is new knowledge for someone who opens
  the world's file either: the entry looks like a second small reading of the
  notes.
- **U10. Counted from when it was built, and the page says so.** A story
  played before this shows its replies, notes and scene accounts in full and
  its helpers only from then on. The page says that, and says what it still
  leaves out: what belongs to no one story (fresh material written for a
  person) and reading aloud.
- **U11. Keeping the count never stops the work.** Writing the entry is
  wrapped so that a failure, or a world that is closing, costs one count and
  nothing else. A request that fails is kept as failed, with nothing used.

## The tracker's past ("How it came to be so")

**T26. The tracker can show how each person and place came to be as they
are, switched off to begin with.** 2026-12-25. My choice, not asked for: the
owner said that with time left over they would rather have research and
things that may not be needed than hours of play, and the note that passed it
on asked for one extra on top of the tracker, off by default, that asks no AI
and never shows a player what their character has no way of knowing. (T25 is
the weather mend, on a branch of its own.)

What was looked up first, 25 Dec 2026. The SillyTavern tracker that was read
closely (zTracker) keeps a snapshot of the scene on each message, and has no
view of how one person changed over a story and no way back to the line where
it happened; a second one could not be read that night. The world-building
tools go further: World Anvil ties a timeline to its maps and gives each
place a history of its own, and its users asked for markers that move through
time; Kanka has timelines, and map pins that can be hidden from players. A writing tool's users asked for a timeline
kept for them so a long story stays consistent with itself. And Dwarf
Fortress keeps the page that reveals everything about its world shut while a
game is being played, which is the caution this needed.

Two candidates were weighed: this, and a map of the world's places with who
was last seen where. The map was set aside because "The world now" already
lists every place with who was last seen there, and another extra of the same
night ("Days of their own") places people by the hour. The history was built
because the tracker already holds all of it: T5 means nothing is copied into
the scene, so every change is still there with its quote and its message.

Picks made while building:
- One rule for what may be shown: only what this story itself wrote down.
  Every step comes from a reply of this story, with words of that reply, or
  from the player's own hand. Nothing is taken from another story, not even
  how it left a place this story is standing in. "The world now" shows that
  state once this story's clock has reached the day, which is T17's rule and
  is not changed here, but the line that showed it belongs to a story this
  player may never have read, so it gets no step and no quote. A story nobody
  may read yet has no past at all. The reader takes entries through the same
  door as the rest of the tracker, so a sealed entry cannot reach it.
- It is laid out by the tracker's own rules, so it never disagrees with the
  scene: a reading that was set aside because the line was fixed by hand is
  no step, words that only say again what stood (a look carried into the next
  scene) are no step, and a line fixed by hand stays fixed into the next
  scene only where it was carried there.
- Left out: what someone is doing, which is over as soon as it is read, and
  the scene's clock, place and weather. Each step says its scene and the
  story's clock at that moment instead.
- People are listed by who changed most recently. The player's own character
  is not listed, as on the rest of the page. Someone deleted, a place taken
  off the list and a field of the world's own that was removed are left out,
  and are back when they are put back.
- Pressing a step uses what Find already has: the story opens with that line
  in the window and the quoted words marked. A change by hand has no line.
- Each person and place is folded until opened, and what is inside is drawn
  only while it is open, so a long story's page stays short and light.
  Measured with the stand-in: one scene of 400 replies with 1,199 steps is
  laid out by the app in about 25 thousandths of a second, and is 163 KB to
  send.
- No new table and nothing new stored: one more way of reading what is
  there, one address, and one tick kept with the tracker's other settings. A
  page that knows nothing of the tick leaves it as it is.
- It is a section of "The world now" and not a page of its own, so the list
  of a story's pages does not grow by a line for something switched off.

Known limits. The reader gives one quote for everything it reports about one
person in one reply, so two changes to one person in one reply show the same
words. A place's newest step is what this story last showed, which can be
older than the state shown above it when another story has changed the place
since. Not built: the same for things (the tracker keeps none), a search
inside it, and a way to take one step back by itself.

Tested with the stand-in only. Nothing in it asks an AI, so there is no real
run to owe; what a real model's quotes look like in it has not been seen.

## Settings a part at a time, and what can be pressed

**Se1. A second column, and one part at a time.** 2026-12-26. The owner asked
for it: a column like the one on the left, holding the settings by category,
"instead of having to scroll" through one long page. This replaces O3 and the
list at the top of O2; the order, the five groups and the addresses (O4) are as
they were. `#/settings` alone opens the first part. Below 1040 pixels there is
no room for three things side by side, so the column is a page, each part is a
page, and "All settings" leads back.

Every part stays loaded and is only hidden, so a password half typed or a theme
half made is still there after a look at another part. A dialog left open when
the browser's Back changes the part is closed, since a hidden one would hold
the whole page shut.

**Se2. What can be pressed looks it.** 2026-12-26. The owner's report: some
things in Settings were buttons and didn't look it, and some looked it and
weren't. Everything was a word, underlined or not. In Settings, and in the
dialogs it opens, a button now has a line all round it, and the main one is
filled; a box to fill in is a shade off the ground; a drop-down has a larger
wedge; a switch is bigger and says "on" with a tick; something that folds open
has a plus sign; a theme that isn't on says "Use this". Remarks beside a name
("Narrator", "on now") are quieter than anything that can be pressed. Se4 has since brought
this to the rest of the app. The rules are one block at the end of
`src/web/styles.css`, under `.pressable`, which
the Phone link page has too.

**Se3. The drop-downs.** 2026-12-26. The owner said some did not work properly,
without saying which, so every one was tried with every choice it has. Two
faults were found. Picking which AI does a job threw the whole form away and
drew a new one, so the drop-down vanished from under the keyboard: a form is
now made afresh only when a connection is added or removed. And "Model" was a
text box with the browser's own suggestions, which show only names like the one
already in the box, so that with a model chosen the others could not be seen,
and the choice was saved only on leaving the box. The heads and the pretend
player were offered no names at all. All five are now a real drop-down of
everything the service offers, saved as it is picked, with a line for typing a
name the list lacks (`src/web/screens/ModelField.tsx`). A service that gives no
list still gets the box.

**Se4. The same everywhere.** 2026-12-26. The owner asked for what was half
done to be fixed, and this was on the list. Every page beside a list of pages,
the story screen and the dialogs they open follow Se2. The words under the
line you write on have a line round them, smaller than elsewhere, because
there are many. The story itself, the line you write on and the lists of pages
stay only words.

**Se5. Ending a scene from the story.** 2026-12-26. "End the scene" stands
under the line, beside Send, and not only on "Who is here". It was also offered
when the story had gone to another place or six hours had passed in it.
Changed by Se7.

**Se7. The end of a scene is offered once a story day, and says what it did.**
2026-12-27. The owner, of the offer: "this happens way way too often. and when
I actually did it last time nothing really seemed to happen". It had asked on
a walk down one street, because each new wording of a place was a new place.
Plots move by days, so an end the same morning had nothing to move, and the
app did not say so.

- Offered when the story has come to another day, six hours or more after the
  scene began. Going somewhere is no longer a reason. "Not yet" is kept with
  the story, not the page, and holds until another day has come.
- The offer never looks at whether anything is due, because that would give a
  sealed plot away.
- After a scene ends, and until the next reply, a few lines over the line you
  write on say how much story time it took, who moved on to another phase,
  what news is on its way and where its account is. All of it is read through
  the open door. When nothing can be shown the words are the same whether or
  not something sealed has moved.
- The part of the world a story is in is now also read from the places its
  scene came through. A street that is on no list, in a story's first scene,
  used to be nowhere, and the talk of its own city never arrived.

One story day and the six hours are my choice.

**Se6. A search in Settings.** 2026-12-26. The owner asked to "go into
settings and just search what you're looking for and it'll come up", and was
told it would filter names and descriptions as you type. There is no index to
keep: every part is loaded and only hidden (Se1), so the search reads the names
and the sentences off the page itself, and a new part or setting is found with
no more work. What is typed in a box is never read. Where a player's word is
not on the page ("font", "API key", "temperature", which shows after a press),
a part can carry other names, in `ALSO_CALLED` in
`src/web/screens/settingsOrder.ts`. My choices: every word typed has to be
found, except small ones like "how" and "the"; a name comes before a
description; what is found takes the place of the list of parts and stays there
while a part is open; pressing one puts the keyboard on the setting and draws a
line round it for a moment. Not built: forgiving a misspelt word, and finding a
single switch inside "The AI's own switches" or "The prompts" before those are
opened (the part itself is found).

## The look-over

**O1. What it was, and what it left alone.** 2026-12-25.
In one night eight pieces of work each added screens without seeing the
others': the tracker, lorebooks, fights and sheets, presets and prompts, the
AI's own switches, voices, deleting, character cards, drawn messages, themes
and the first launch. The look-over read all of it as one app. A test copy
was filled so that every part had something to show (a story with replies, a
message, a letter and a sign, the rule book on with sheets, three lorebooks,
a voice service, deleted things waiting, a world with its secrets kept), and
every screen was pictured at 1180 by 860 and at 390 by 844, in Black first and
then in Candle, Teletype, Bone and Carbon: 37 screens, and in Black 19 more
forms and panels that open on a press. While it was being written an eighth
batch landed (spells, newcomers, fresh material, a story saved as a file,
long stories), then a ninth (Put it back, two voice switches, "Since then"
under a lorebook entry) and a tenth (resting by the rule book, a story's page
of time and cost), and their screens were looked at the same way before this
went in. The ninth needed nothing mended but the guide, which now names Put
it back and the two switches. It changed order, grouping, wording and style. It
changed nothing about how a feature works: no address that worked before
stopped working, nothing is saved differently, and no AI is told anything
different.

**O2. Settings in five groups, with a list at its top.** 2026-12-25.
Settings had grown to sixteen parts, each added where its work happened to
end, more than nine screens long on a PC and thirteen on a phone, and two more
arrived while this was written. They now stand in the order a player meets
them: to begin with (connections, the look); how the story is written (the
narrator, presets, fresh material, the AI's own switches, the prompts); what
the app keeps (the note-taker, the tracker, people the narrator makes up,
search by meaning); more in a story (the two heads, the pretend player, ideas,
voices); this PC (other devices, running in the background, spent so far). A
group's name never holds the name of a part, so that a heading is found by
its own words. Each group has a
heading, and a list at the top of the page names every part and leads to it.
The order is one small file, `src/web/screens/settingsOrder.ts`, and a unit
test fails if the page and the list differ. Where one part speaks of another
as "above" or "further down", the new order keeps that true.

**O3. Every part of Settings stays open.** 2026-12-25. My choice. Replaced by
Se1 on 2026-12-26.
The page could have been made short by folding each part shut until it is
pressed. It was not: a player looking for a setting would have to open parts
to find it, every part's state (on, off, which AI) would be hidden at a
glance, and the story's own Settings page is the same page. The list at the
top is the remedy for length, with "To the top" at each group's heading. Not
built: a list that stays in sight while the page scrolls.

**O4. Each part of Settings has an address.** 2026-12-25.
`#/settings/voices`, and inside a story the story's Settings address with
`/voices` after it. To the rest of the app it is the same page whichever part
is named, so no red crosses the screen between two parts. Opened at a part,
the page looks again a few times while the parts above it fill in, and stops
the moment the player scrolls. The five links that send a player to Settings
for one thing (no AI connected, a reply that failed for want of one, the
note-taker switched off, a world's preset, search by meaning on the Lorebooks
page) now lead to that part. A part that does not exist opens the page at its
top.

**O5. The words under the line, in three groups.** 2026-12-25.
There were twelve in one run, in the order they had been added: Send, Another
version, Edit, Continue, Undo, Check, Attack, Hit Points, Fight, Private note
to narrator, Dice, Ideas. They are the same words, in three groups: the story
as it stands (Send and what can be done to the last reply), which keeps the
first row to itself; what you add to your own line (the private note, ideas);
and what is rolled (Dice, with the rule book's own rolls beside it, where
they had been apart; Cast and Rest joined them when spells and resting
arrived). The gap between two groups is twice the gap between two
words. Nothing was renamed and nothing was removed.
Since R90 in docs/rulebook.md, Dice and Check are one word, Roll.

**O6. "Big changes", not "The world".** 2026-12-25. My choice.
C97 named the story's page of waiting changes "The world". The tracker then
added "The world now" beside it, and the two could not be told apart in the
list. The page of changes is now "Big changes", which is what the tracker's
page, the line under the story and this file already called what is on it.
Its address is unchanged.

**O7. Lists of pages come in groups.** 2026-12-25. My choice.
A story's other pages: where the story stands (who is here, the world now,
big changes); what has been kept (memory, owed and promised, what you have
heard); what works behind it (the two heads, the last reply, time and cost); then settings,
the guide and the way out. A world's pages: what it is made of (stories,
people, places, lorebooks); what is moving (what has happened, plots, what
people are saying, memory); how it is run (Knives and chance, the rule book,
about this world); then the backup, all worlds, the guide and settings. That
moves Lorebooks up beside People and Places, and Memory beside What has
happened. The list beside a page stays put while the page scrolls, so in a
window too short for all of it the last words could not be reached: there it
now draws closer together, and scrolls by itself if that is not enough.

**O8. Smaller mends.** 2026-12-25.
On the list of worlds a description is cut at three lines; the world's own
page has all of it (the two new worlds' descriptions ran to eight lines each).
A plot's line reads "Behind it: ... What they want: ...", as the same plot
does on the page of what has happened. The mark beside your own name is "you"
everywhere (one page had "You"). On a row of a list the words that act on it
keep to the right whatever the length of the row's own words (in the AI's own
switches and the presets they had dropped under a long description and stayed
right of a short one). On a phone the Lorebooks page's top is set as every
other page's is. Text shown as typed has one face and size, named in the
theme's list (`--type-code`, `--size-code`), where a prompt being edited had
its own. The line that marks whose turn it is in a fight, and one underline
on the Lorebooks page, take their thickness from the theme, and so does the
line under each spell on a sheet. On a phone a sheet's nine levels of spell
slots stand three to a row, where they had stood four, four and one. The
guide said spells were not played yet; it now says what Cast does.

**O9. Two warnings, in plain letters.** 2026-12-25. My choice.
The warnings before restoring every prompt and every AI switch said the
changes "will be annihilated", in an ornamental alphabet. Those are
mathematical symbols, not letters: a phone with no font for them shows empty
boxes, and a screen reader spells them out or skips them. Both now say the
changes go "for good", the words every other warning uses. A unit test keeps
such symbols out of the screens. The blunt heading the owner asked for on the
prompts page is untouched.

**O10. Looked at and left as it is.** 2026-12-25.
The Lorebooks page on a PC has a frame of its own, with the list of pages
behind one word (L10): it needs the width. The headings over deleted things
are quieter than other headings, on purpose. Messages, letters and signs
drawn in a story keep their own typefaces in every theme (W1): they are
meant to look like the thing. Forms open at two widths, the wider for the
preset and theme editors. A rumour is listed by what it is about, written as
its form asks ("what happened to the hives on the green"), so it starts in
lower case. (Until I11,
ideas and one of the rule book's panels could be open at once.) No colour was found written outside
the theme, and no screen is wider than a phone in any of the five themes.

**O11. What has and has not been shown.** 2026-12-25.
Shown: every test passes (1,821 unit, 190 browser, 14 app-window), with
eight new browser tests (the order of Settings and its list, its addresses,
the same inside a story, the grouped words, the grouped lists of pages, the
list of pages level with the page's heading) and seven new unit tests. Every screen was
pictured before and after in a test browser. Not shown: no real phone, no
Windows PC, no screen reader, and nobody but the builder has looked. The
order of Settings, the groups and the name "Big changes" are picks, easy to
change: the order is one file.

**O12. The pieces that joined after the look-over.** 2026-12-25.
Four pieces joined the night's version after the look-over was taken in:
bringing in a SillyTavern chat, "Find in the story", a half-written line that
is kept and follows you from one device to another, and the features on a
sheet that change a roll. Each was looked at once more on a PC and on a phone
in the order the look-over had set, and each sits where it should: the chat
under a world's list of stories, "Find in the story" in the second group of a
story's pages (what has been kept from it), the features folded on a sheet
like its tools. None adds a part to Settings or a word under the line.
Nothing in their screens was changed. The guide said nothing of any of them,
and that is what this mend adds: a chapter for a SillyTavern chat, and in the
chapters that were already there the kept line, a long story's "Show
earlier" and "Jump to the newest words", "Find in the story", and the
features on a sheet. The night's version was already closed, so this waits
as a pull request of its own.

**O13. Leaving half-way.** 2026-12-28. The owner asked for the screens to be
audited, and picked these from what it found. The audit went through the app as
a player does and looked at what no test had: leaving with something half done,
the phone's Back, and the wrong button.

- *Nothing that cannot be had back goes on one press.* `TakeAway`
  (`src/web/deleting.tsx`) is the word at the foot of a form that takes away
  what the form is about. It asks, and says what goes and what stays. A sheet,
  a plot, a line on the record, a rumour, a Knife, a chance card, a quest, a
  person's phases, what they hide and a species of the world's own use it.
- *Words not saved are asked about.* A dialog with a Save asks before Close,
  Cancel, Esc or Back when something in it was changed by hand. Something put
  back to how it was is no change, and a saved form asks nothing. This is in
  `Modal`, so a new dialog has it. A form that stands on a page calls
  `useUnsaved` (`src/web/leaving.tsx`): a world's *About* and the prompts do.
  Closing the browser's tab is asked about too; the app's own window is not.
- *Back puts away what lies over a page before it leaves the page.* Every
  dialog has an entry of its own in the browser's history
  (`src/web/layers.ts`). The pages that make a character use the same one.
- *Nobody is taken for an enemy unasked.* Someone with no class, no Challenge
  Rating and no earlier fight used to start against the player. They now stand
  by, unticked, and once ticked the fight waits for their side.
- *The private note on a phone* has a line of its own.

Left for the owner: which of the fifteen or more words under a story matter most.

## The same person, played in two stories

**C158. What your character was there for is never news to them.** 2026-12-25.
Found while measuring what the narrator is told. With one person played in
two stories of a world, the second story handed the narrator what they had
done themselves in the first as something "as the talk of this part of the
world" or "as word sent to" them, to be told "as someone who was not there
would tell it". The app already kept who was there, and did not look. The
gate (C68) has one more step now, after "early" and before "witnessed": if
the player's character was among those there, it is not news. It is not lost
either. Memory brings it, as it brings anything someone present knows. The
same holds when they only stood by in a story someone else is played in. A
note corrected by hand to say they did not know is believed over the list of
who was there: then it is news to them again.

*Later stays later.* The step comes after "early", so a deed of a story set
later is neither news nor a memory in one set earlier. One way round it was open
and is closed: a note that gives its time in words ("just after breakfast"),
or one that is pinned, was recalled whatever the clock said, and the person
played in both stories is always there to carry it. The dated list knows the
day of every such thing, so memory now goes by that as well. This holds for
anyone's deeds, not only the player's.

*From when they came to know it.* A thing found out on the 9th can have begun
on the 3rd. In a story on the 5th they knew nothing of it yet, so there it
can still come as news, and is no memory of theirs. The app goes by the day
on the list, or by the clock of the scene that showed it when that is later.
Where the note has another day than the list, someone has put it right by
hand, and the note is believed.

*Told again is not twice.* The note-taker takes down what a character tells
of their other story, and could mark it as something that has just happened.
Before, the app only knew better when it had handed over the same thing as
news for that reply, and now it no longer hands this over. So code compares
each such note with what is on the world's list from other stories, and that
someone here was there for or knows of, or that this story was given as news.
If the note says no more than the list does, it stays a note and nothing new
goes on the list: no second line on the world's page and no second question.
When in doubt it is something new ("the mill has been rebuilt since it
burned"), because a thing told twice is a nuisance, and a death taken for the
fire it happened in would be lost to every other story. So another name, one
word in the place of another, something only meant or nearly done, or the same
thing the other way round all count as new. The comparing is done by code
alone. Neither the note-taker nor a screen is told of it. One limit: the same
thing in the same words long after, a second broken arm the next winter, is
taken for the first one told again. It stays a note in its own story, and the
other stories do not hear of it.

*Big changes still ask first* (C71). The question says "NAME was there when
it happened". It is now asked however far away it was: before, a far-off one
that touched nobody they know was never asked about, though they had been
there, so it could never be let through and they could never remember it.

*Sealed stories.* What happened in one is not handed over as news
either when the person was there, which tells less than before and not more.
A question about a big change of its own never says that they were there,
because "was there when it happened" on a screen would say who is in that
story.

Seen and left alone: a thing heard as news in one story is told as news again
in the next story of the same person. Checked with the scripted stand-in
only. No real AI has tried it.

## Every page, from a signed-in phone

**H1. The story's page has no heading, and a check must not wait for one.** 2026-12-25.
A check that opened every page as a phone signed in at the outside door got
stuck on the story's own page. The page was well. The check waited, without a
limit, for the page's heading, and the story's page has none on purpose
(C93). Asked in other ways it answered within 6 milliseconds, at both doors.
The whole walk is now a test (`tests/e2e/29-phone-pages.spec.ts`): a phone
signs in, finds the pages through the lists of words that lead to them, opens
each one, and fails if any request is refused or fails, if a page never
finishes loading, or if something on it is hard to press. At the end it sends
a line and gets its reply. A page added to one of those lists is walked
without touching the test. The same walk was done once by hand with the live
stream held back, as Cloudflare's free tunnel does, and nothing differed.

**H2. A link takes a finger too.** 2026-12-25.
C93 says every word is a target at least 44 pixels high under a finger. The
words that are buttons were; many that are links were 18 to 26. Now, where
the pointer is a finger, a link by itself at the head of a part, and each
link in a run or a list of them (the rule book's chapters and contents), gets
a line 44 pixels high. That makes the rule book's front page on a phone 1.6
times as long. A link inside a sentence keeps its line and can be pressed
13 pixels above and below its words, so the text does not move. Where two such
links stand on neighbouring lines their room overlaps, and each still answers
on its own words. The filters on the Memory page, the fold on the Lorebooks
page and the line you write on got the same height; the writing line looks
exactly as it did. With a mouse nothing changed. Dialogs were not measured,
and nor were pages the test's world leaves empty.

**H3. Seen and left: a seventh tab.** 2026-12-25.
Every open tab of a story keeps one connection for the live stream, and a
browser allows six to one plain http address. So a seventh story tab in the
same browser waits until another is closed. It has been so since the stream
was built. It cannot happen in the app's own window, and moving about in one
tab leaves nothing open behind it. Letting a hidden tab give its stream up
would mend it.

## What the narrator is told with every reply, looked at as a whole

Nobody had looked at a whole request since the night's pieces came together:
the tracker, the lorebooks, the rule book, quests, the heads. It was measured
with the stand-in, letter by letter: with the defaults, with everything on,
and in a story of thirty scenes in a world of 45 people. Four letters
are counted as one token, so the shares are sound and the totals are rough.

**J1. Only what changes no wording was mended.** 2026-12-25.
The narrator reads the same sentences as before. What moved is where one list
stands and where the marks for re-reading are set. Shorter rules, or notes
said another way, could change how a story reads, and that needs a run with a
real AI first.

**J2. The people who are not in the story yet stand after the cast.**
2026-12-25. Their list stood inside the world's description, near the top.
Each time one of them walked in, the list lost a line, and everything after
that line was paid for in full: the mark that should have saved the rules
stands after the list, so the rules went too. The cast changes at the same
moment, so the list now stands with it. The rules, the rule book and the world
are re-read at the cached price when someone new walks in. It is a part of its
own on the page that shows what was sent, "Other people".

**J3. The second mark moves into the story once a scene is told in short.**
2026-12-25. It stood at the end of the cast, which was of use only when a
scene ended, and then saved nothing of the scenes told in short, though every
one of them but the newest read the same as before. It now stands on the
newest scene told in short. In the long story a scene's end wrote about 42,000
letters afresh; it writes about 13,600 now. Until a scene is told in short the
mark stands where it did, at the end of what comes before the story.

**J4. Three marks, not four.** 2026-12-25.
Claude takes
[up to four](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)
and refuses a request with more. Three are enough for the three things that
happen: a reply, a scene's end, someone new. The fourth is left free because
people play through proxies, and one that sets a mark of its own would turn
every reply into an error.

**J5. The same words from two lorebooks are said once.** 2026-12-25.
A character's file and a lorebook often carry copies of one another. The last
copy keeps its place, because later is heard louder. An entry kept for last is
left alone, since hearing it again is what it is for. Both books still count
as told, so an entry that stays or rests does so as before.

**J6. What it comes to.** 2026-12-25.
Over the whole long story, what had to be written to the cache afresh fell by
about four tenths, and the price of what is sent by 8 to 12 in a hundred at
Anthropic's list price. It assumes replies less than five minutes apart, which
is how long the cache is kept; after a longer break everything is written once
more, as before. With another service that remembers an unchanged beginning by
itself, J2 helps and J3 makes no difference.

**J7. Seen and left alone.** 2026-12-25.

- A lorebook entry that is told with every reply and says `{{char}}`, in a
  book that is not one person's, reads differently as people come and go, and
  then the cast and the story are written again. Telling it with the notes for
  the reply would cost more in a story of two people, so it stays.
- Claude looks back over twenty parts from a mark. A fight with nineteen or
  more dice lines between two replies would go past that, and the scenes still
  told whole would be written again, once.
- "Fresh material", cutting worn phrases (off to begin with), changes older
  replies each time a phrase wears out, and the story is written again.

## Getting it running on a new PC

**Q1. The starters look at the PC before they fetch anything.** 2026-12-25.
Until now the first start knew one thing that could be missing, Node.js, and
every other trouble came out as an error from npm or Windows. A look at what
someone meets on a PC that has never had Cerberus found these: the `.bat`
opened from inside the ZIP, with nothing beside it; Node.js missing, too old,
or the 32-bit one; a folder that OneDrive copies to the internet, which the
Desktop and Documents are on many PCs; a folder that can't be written to; no
room; and no way through to where the parts come from. `scripts/setup-check.mjs`
knows all of them and says each in plain words with what to do. Before the
first start it stops for what cannot work, and for what would work and be
regretted (OneDrive, Program Files, a temporary folder, less than 2 GB free)
it waits for Enter. When all is well it says nothing. A copy that is already
set up is only asked for a Node.js that is new enough, so nothing changes for
anyone who already plays. When fetching goes wrong, the whole list is printed,
good and bad, because npm's own last words can mislead: with no internet it
said "This is an error with npm itself". The internet is only asked then, or
when the check is run by itself. The list names no folder and no user, so it
can be sent to whoever is helping.

**Q2. It only looks.** 2026-12-25. The check installs nothing, changes no
setting and asks for no rights. It could fetch Node.js itself with Windows'
own `winget`, as SillyTavern's separate launcher does, but a program that
installs others is a larger thing to trust, and could not be tried here on a
PC without Node. It has to run in a Node.js that is years too old, or it could
not say so: it was run in 14.21, 16.20, 18.12 and 23.1, and a test keeps
newer names out of the starters' imports. Node 23.0 to 23.3 are now refused,
because `node:sqlite` came to the 23s without a flag in 23.4
(<https://nodejs.org/api/sqlite.html>); they used to pass and then fail.

**Q3. Two things only noted, and one message put right.** 2026-12-25.
Windows 11's Smart App Control may stop parts of Cerberus, none of which are
signed by us, and "there is currently no way to bypass Smart App Control
protection for individual apps" (Microsoft). The check says when it is on and
leaves the choice to the player. Search by meaning's engine needs Microsoft's
Visual C++ Redistributable, which the rest of Cerberus does not: this was read
from the Windows files' own lists of what they need. A PC without it was told
"Run npm install", which could never help. It now names the real thing and
where to get it. The installed Cerberus says the same.

**Q4. A newer version goes in a new folder, with `data` copied across.**
2026-12-25. Whether to fetch and build again is decided by the files' times
(W13), and files from a ZIP carry the time of the commit. Extracted over an
older copy they can, now and then, be older than its last build, and the old
version would keep opening without a word. The README therefore says to
extract to a new folder and copy `data`, which also leaves the old version
whole to go back to. Seen and left: a fingerprint of the code in place of its
times would close the gap.

**Q5. What was tried, and what was not.** 2026-12-25. On GitHub's Windows
machine: the two `.bat` files alone in a folder, with no Node.js to be found,
and with one that was installed but not yet known; and a whole first start from
a ZIP, in a folder with spaces in its name, to the open window. That machine
is not a new PC. It has Node.js, developer tools and the Visual C++ files, no
OneDrive, no Smart App Control and nobody at the keyboard. So these are
untried: a PC that has never had any of it, Windows' own questions about a
file from the internet, Smart App Control, OneDrive really getting in the way,
a PC with an ARM processor, and whether someone who isn't the owner finds the
steps easy.

## The Update button

**U1. Settings updates Cerberus, and switches its branch.** 2026-12-26. The
owner asked for an Update button like the one their two SillyTavern
extensions have: the version in use, Update, and a list of branches to switch
to. A copy of Cerberus run from its code is a git folder, so the button does
what a person would type there (`src/server/update.ts`): fetch, then move the
branch in use forward, or check another one out. It was written for Cerberus
and holds no code of either extension. It asks git and nothing else. Packages
and the build stay with the start that follows, which already notices newer
code (W13), so there is one way of getting a new version ready and not two.

**U2. It only moves forward and writes over nothing.** A file of Cerberus's
own that was changed on the PC stops an update or a switch, which names the
file. A copy with commits of its own is left where it is. Branch names are
taken only from git's own list and only in a shape git cannot read as an
option. Git is never allowed to stop and ask for a password, since nobody
would see the question.

**U3. Only at the PC.** The addresses refuse at the door for other devices,
signed in or not: a phone can play, and can never change what runs on the PC.
*Changed the same day, see U7: the owner found this made no sense.*

**U4. Starting over.** The hidden story server cannot restart the app it is a
part of, so it asks the window to (`restart` in `src/shared/shell.ts`), and
the window starts the whole app over without the mark that says "already
built". Started from a console there is nothing that could, and the page says
to close Cerberus and start it again. The page knows a new start is owed
because the version on the PC is no longer the one that was there when this
Cerberus started, which also holds after an update made by hand.

**U5. A copy of the worlds before a new version opens them.** An update can
change how worlds are saved, and an older version cannot always read them
afterwards. So every start compares the code's version with the one noted in
the data folder (`version.json`) and, when they differ, copies `app.db` and
`worlds` to `kept-before-update` before anything opens them
(`src/server/keptcopy.ts`). That covers every way of updating, not only the
button. A data folder with worlds and no note was last opened by a version
from before this, so it gets a copy too. Only the last three are kept; a copy
that cannot be made is said in the log and never stops a start. Picked without
asking the owner: that copies are made at all, their number, and their place.

**U6. Not done.** An installed Cerberus (the installer) is not updated by
this: it says so. Going back to a kept copy is by hand. Nothing looks for
updates by itself; the page asks only when its button is pressed, so Cerberus
still fetches nothing from the internet unasked.

## The phone link

**Ph1. The address is drawn as a QR code, by Cerberus itself.** 2026-12-26.
The owner had a small script that opens a tunnel and shows its address as a
QR code, and asked for that inside Cerberus. The address of the phone link is
a long random one that is new at every start (C88), so typing it into a phone
was the awkward step. Cerberus now draws it as a QR code on the PC's screen.
The code is worked out in `src/shared/qr.ts`, written for this, with nothing
taken in from outside: the address must never be sent to a service to be made
into a picture, and a library would be one more thing shipped for some four
hundred lines. It follows the standard (ISO/IEC 18004): bytes, every size from
1 to 40, the four levels of error correction (the screen uses M), and the
mask the standard's own scoring prefers. It is always black on white with the
empty rim of four squares, whatever the theme, because cameras expect dark on
light; the two colours are names in the theme like every other
(`--qr-dark`, `--qr-light`) and are the same in all of them.

**Ph2. How it is known to be a real QR code.** 2026-12-26. Nothing in
Cerberus reads a QR code, so the tests ask a reader that shares no code with
it, [jsQR](https://github.com/cozmo/jsQR), which is fetched for tests only
and never shipped. Every size at every level (160 codes), each of the eight
masks, and text outside plain English letters are read back and compared. One
code is left out of that reader's list and named in the test: size 23 at level
L, where jsQR's own table of positions holds 74 and the standard has 78. That
code, with all the others, was read once by a second reader (zxing-cpp), by
hand, which is not kept in the tests. In the browser tests a picture is taken
of the code as the screen shows it, on the page, in Settings and in a window
as narrow as a phone, and the picture is what is read. Not tried: a real
phone's camera.

**Ph3. The code holds the address and nothing else.** 2026-12-26. No
password and nothing that signs a device in is in it. Whoever scans it, or
photographs the screen, arrives at the sign-in page and is asked for the
password like anyone else, with the same wait and the same shut door after
wrong tries (C82 to C85). None of that was changed.

**Ph4. A page of its own, at the PC only.** 2026-12-26. "Phone link" is one
of the words down the side, beside Settings: whether the link is on, one
switch, and the code. A copy with no password yet is asked for one first,
with the same form Settings has. Everything else about the door stays in
Settings (who is signed in, what happened at the door, a new password), which
now shows the code too, and the page leads there. While the link is on the
word says "on" on every page that lists it, so an open door is never out of
sight. Another device is not shown the word, is not told whether the link is
on, and is shown the Worlds page at the page's address; every address behind
it is refused there as before (C81). It is not a part of Settings, so the
order file has no line for it.
*Changed 2026-12-29, see Fp1 and Fp3.*

**Ph5. Cerberus can fetch Cloudflare's tunnel program, on a press.**
2026-12-26. This changes one sentence of C88, "It does not download the
program". A PC that has never had `cloudflared` used to be told where to get
it. Now the page offers "Get it for me". Cloudflare publishes the program on
its releases page on GitHub, and
[its downloads page](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/)
links there and nowhere else. Cerberus asks GitHub which release is the newest
([the same question anyone may ask](https://docs.github.com/en/rest/releases/releases)),
takes the one file that is the program itself for this kind of computer
(Windows and Linux; a Mac's comes packed, so a Mac is given the steps to do it
by hand), and compares what arrived with the SHA-256 published for that file.
The SHA-256 is published twice, by GitHub beside the file and by Cloudflare
in the release's notes: whichever is there is used, where both are there they
must agree, and where neither is there nothing is fetched. A file that is
longer, shorter or different is not kept, a file is only fetched from an
address that begins with the releases page's own, and a program already
there is left as it was until a new one has passed. Nothing is installed and
no rights are asked for: the program is kept in the data folder, under
`programs`, with a note of its version. It is fetched only on a press and
only at the PC; switching the link on never fetches anything. What leaves the
PC is the request for the file, which says "cerberus-app" and nothing about
the player.

**Ph6. Where the program is looked for.** 2026-12-26. Beside Cerberus, then
the one Cerberus fetched, then where the PC keeps its programs. A program the
player put there or installed is used as it is, is never replaced, and is
theirs to keep up to date. The one Cerberus fetched has "Fetch the newest" in
Settings, because Cloudflare's program does not update itself on Windows
(C88): the running tunnel lets go of the old file just before the new one
takes its place and starts again after, so the address changes, and the
button says so. `CERBERUS_CLOUDFLARED` now names the one place to look, where
it used to be the first of several. A place that was named should mean that
place, and the tests need a PC that has no program at all.

**Ph7. The program is told not to update itself while it runs.**
2026-12-26. Cerberus starts it with `--no-autoupdate`.
[Cloudflare's page of run parameters](https://developers.cloudflare.com/tunnel/reference/run-parameters/)
says that a program running by itself in the background looks for a newer
version once a day and restarts when it has one, and that this does not happen
on Windows, for a copy installed by a package manager, or in a terminal. On
Linux a restart would give the quick tunnel a new address that nobody at the
phone could see, and would leave a file on the PC that is no longer the one
Cerberus checked. On Windows the word changes nothing.

**Ph8. What the check does not cover.** 2026-12-26. The checksum and the
file come from the same site, so the check catches a download that was cut,
damaged or swapped on the way, not a release that was wrong at its source.
Windows signs programs in a way of its own; Cerberus does not look at that
signature. Windows may still ask about, or with Smart App Control stop, a
program that was fetched and not installed (Q3); what it does with this one
is not known. GitHub answers 60 such questions an hour from one address
without a sign-in, and Cerberus says so in words when that is why it was
refused.

**Ph9. What the tests have and have not shown.** 2026-12-26. 42 unit tests
are new: 9 on the code itself (Ph2), 31 on fetching the program (which file,
what a release says, a file that is wrong, cut off or silent, GitHub refusing,
two presses, the phone link starting the tunnel once the program is there, the
two doors), and 2 beside the door's own. Three browser tests play it through:
the page with its password, switch and code, the code read from the screen,
a signed-in phone that is shown none of it, Cerberus closed and opened again
with everything as it was left; and a PC without the program, which fetches it
on a press, and one sent a changed file, which keeps nothing and says so. On
the day: 2,259 unit tests and 219 browser tests pass.
In all of them a pretend releases page on the test's own machine stands in
for GitHub and a script stands in for the program, so nothing was fetched
from Cloudflare and no tunnel was opened. Three safeguards were broken on
purpose (the checksum not compared, the address not checked, the tunnel not
started after fetching) and each break failed a test. On GitHub's Windows
machine the fetching itself is tried, with putting the new file in the place
of a program that was running a moment before. Not tried: the real download,
"Get it for me" pressed on a real Windows PC, what Windows says about the
fetched program, and a real phone scanning the code.

## The whole screen on a phone

**Fs1. Why Chrome would not install Cerberus.** 2026-12-26. The owner opened
the phone link in Chrome on Android, asked it to install Cerberus, and was
told "This app cannot be installed". Two things were found. The address bar
carried Chrome's red mark for a dangerous site. In Chromium's own code a page
its safety checks have marked is given the level "dangerous"
([security_state.cc](https://chromium.googlesource.com/chromium/src/+/3fcb948181d8d4f461b55388660e180e4abf5629/components/security_state/core/security_state.cc)),
and a page of that level does not count as secure, which is asked of anything
that is installed
([installable_evaluator.cc](https://chromium.googlesource.com/chromium/src/+/main/components/webapps/browser/installable/installable_evaluator.cc)).
So nothing Cerberus says about itself can get past that mark. Why the address
was marked is not known. Cerberus also had no manifest, which
[Chrome asks for before it offers to install](https://web.dev/articles/install-criteria).

**Fs2. A word that takes the browser's bars away.** 2026-12-26. "Full screen"
stands at the top of every page on a narrow touch screen, the sign-in page and
the story included, and becomes "Leave full screen". It needs no installing,
so it works on an address Chrome has marked. It is a word to press because a
browser only allows it as the answer to a press. It is not shown to a mouse,
in a browser that cannot do it (Safari on an iPhone), or in an installed
Cerberus, which has no bars. Android is
[reported to lay the keyboard over a full screen page](https://coderapp.vercel.app/answer/73797159)
without the page being made shorter, so while the whole screen is used the
page asks the browser how tall the keyboard is and ends above it.

**Fs3. Cerberus can be installed as an app.** 2026-12-26. It has a manifest,
in the colours of the theme that is on, and icons made from its own drawing by
`scripts/make-icons.mjs`. It opens as "standalone": no browser bars, with the
phone's own clock and battery left in place. "fullscreen" would hide those
too, at the price of the keyboard trouble above. An app belongs to the address
it was installed from, and the phone link's address is new at every start
(C88), so installing is only worth it from an address that stays.

**Fs4. What the tests have and have not shown.** 2026-12-26. A test browser
goes into full screen and out by the word, on the sign-in page, the worlds and
a story; the story makes room when it is told of a keyboard; and the browser
finds nothing missing for installing. Not tried: a real phone, its real
keyboard, and installing on one.

## The graph a world is kept in

**G1. Worlds are kept in a graph database.** 2026-12-26.
Decided by the owner. A world is things and the links between them: who knows
what, who is where, who is whose sister, who carries the mace. A graph database
keeps exactly that, and a question that follows several links ("who would hear
of this, and who would mind") is one question. Everything of a world is in it:
people, places, stories, every message, memory, lorebooks and pictures.

**G2. It is LadybugDB, inside Cerberus.** 2026-12-26.
`@ladybugdb/core` (MIT licence) runs in the story server itself: nothing to
install, no second program, no window. One world is still one file (C3), in
`data/graph`. Only `src/server/db/graph.ts` touches it. Its version is pinned,
because the project is young. Tried before anything was moved: ended by force
in the middle of saving time after time, half files, twenty worlds open at
once. The same tests stay in `tests/unit/graph.test.ts` and are run on Windows
by `.github/workflows/graph.yml`.

**G3. Worlds from before are copied over, and their files are never touched.**
2026-12-26. On its first start this version reads each file in `data/worlds`
from a copy, fills a new file in `data/graph` from it, reads that back and
compares every line with the old one. The old file is never opened, so an
earlier Cerberus can be started on the same data at any time and finds its
worlds as it left them. What was played since on one side is not on the other:
an old file that has changed comes in beside, as "NAME (played on since)", and
is never laid over the one here. A world that cannot come is left where it is
and said so; a table or column this version does not know is a reason to
refuse, not to drop it.

**G4. What counts is worked out in the app.** 2026-12-26.
Undo and "Another version" work as before (a note counts while the reply it was
read from stands). SQLite did this in its views. Here it is one file,
`src/server/db/live.ts`, and answers are kept until something of their kind is
written, so a long story does not ask the same thing hundreds of times.

**G5. A backup is plain lines, not the database's own file.** 2026-12-26.
A backup is one line for each thing and each link, wrapped as before. It can be
brought back by a later version of the database whatever happens to its own
file layout, and it is read back in the same way as an old world. Backups made
before the graph can still be restored.

**G6. The settings are in the graph too.** 2026-12-26.
`data/settings.graph`, held in memory while Cerberus runs. The old `app.db` is
read from a copy at each start and never written. One rule decides what comes
over: what changed there and not here since both were last the same. So a new
password on one side is not missed on the other, and nothing chosen here is
laid over. Connections made here are numbered from 1001, so that the two sides
never give one number to two of them. A connection deleted here leaves its
number behind and nothing else: its key goes at once.

**G7. What Windows does not come with is brought along.** 2026-12-27.
LadybugDB 0.24.1 needs two OpenSSL libraries on Windows. GitHub's machine has
them, a player's PC does not, and Cerberus did not start there. 0.24.0 does not
need them but does not load inside the app window. So both libraries are in
`vendor/openssl-win-x64`, made from OpenSSL's own source by a workflow in this
repository, and are found only while the database is loaded. The Windows check
now runs with nothing on the PATH but Windows, Node and git. Try a newer
LadybugDB there before moving to it.

**G8. A version that does not start can be left again.** 2026-12-27.
The Update page is inside Cerberus, so the window's own "could not start" page
now offers the newest version and the main version. When the database itself
does not load, it goes back after a minute without a press, since a switch made
from a phone has nobody at the PC. The minute is a pick made while building.

**G9. The graph version is the only one.** 2026-12-29.
"I think we can switch to just the graph database." `Graph-Database` is now the
main version: new work goes there, Settings calls it the main version, and a
branch that does not start is left for it. `claude/step-7-new-front-end` stays
as it was that day, under a name that says it is the old one, because worlds
played since are not in it. The main version itself no longer goes back to
anything by itself: the old one would have opened without a word on worlds from
before, so its page offers the newest version and waits.

**G10. Half a save never keeps a world shut.** 2027-01-01.
A world would not open after the forced stop test ended Cerberus in the middle
of a save. Everything finished was still in the file, but the database had been
told to refuse a file whose last save is cut off. Ended at each of its disk
writes in turn, 20 of 200 places while playing left a world shut. Now the
unfinished save is left out and the world opens with every finished one. Damage
in the middle, with finished saves after it, is still refused, and nothing is
changed in the files. A world that would not open for this reason opens again
with this version. The settings are kept the same way, so this holds for them.

**G11. A world that can't be read does not hide the others.** 2027-01-01.
One such world used to make the whole list of worlds fail, and, when it was the
one played last, every page. Now the others are listed as ever. The one that
can't be read is named above them, with when it was last backed up and the way to
bring that back. Nothing touches its files, and it is tried again each time the
list is opened.

## The web of a world

Asked for by the owner on 2026-12-26: relationships built before play and
during it, shared by the stories of a world; characters who remember what
happened to them; people met in a scene getting a card; place histories; a
picture of the web; revenge; and "All inventory should be tracked as links".
How each works is a pick made while building.

- **We1. Six sorts of link, and words beside them.** Ties between people
  (family, love, friend, enemy, work, owes, knows), belonging to a faction,
  living somewhere, having a thing, where factions stand with each other, and
  where they sit. The kind is from a short list
  so that code can follow it; "his half-sister, by the miller" goes in the
  words.
- **We2. A reader of its own.** One small request after each reply, on the
  note-taker's AI unless another is chosen, and one for the whole world before
  play. A link must quote the reply. It ends rather than being wiped, and it
  counts while the reply it was read from stands.
- **We3. Nothing secret is sent or shown.** Private notes, lore entries that
  not everyone knows and sealed stories are never read for links, and no page
  says that something was left out.
- **We4. A thing is one thing.** Handed over, it is the same mace in another
  hand, in every story. A rule-book pack is mirrored as links and stays the
  one that counts.
- **We5. Who would want revenge is worked out, not asked.** Code follows the
  links from the one who died. Word spreads from whoever saw it: a day to
  someone close by, three to someone far off. The killer, the player's
  character and the dead are never named as wanting it. An AI is asked for
  nothing.
- **We6. What someone lived through is what they were there for.** The
  narrator is told a few lines of it when they are met again in another story.
- **We7. Talk needs a reason to pass.** Before, the next to hear a rumour was
  drawn by dice from everyone, met or not. Now it passes only between people
  who are tied, live or belong together, or have shared a scene.
- **We8. People the narrator makes up are kept unless switched off.** This
  turns N's switch on to begin with, because the owner asked for it by name.
- **We9. The picture can be filtered.** 2027-01-01. Asked for by the owner:
  "a web display of the graph database where you can like filter by things and
  see linkages between whatever". It is the web page that was there, which
  nobody could be expected to find: it now stands beside Stories, People and
  Places. People, factions and places are on it to begin with; things and
  stories are a press away, because they would bury the rest. Any two can be
  asked how they are connected, along what the filters leave.
- **We10. A shape for each sort, and no colour.** Colour means a head acted,
  so a person is their face, a faction a diamond, a place a square, and bad
  blood a broken line. The filters carry the same shapes and are the key.
- **We11. It draws only what other pages already say.** The links, the deaths
  on Revenge as of the same hour, and who was in which open story. A sealed or
  deleted story is not there, by name or by number, and neither is anyone
  known only from it; nothing says that something was left out.
- **We12. Every place is inside the next bigger one, up to the world.**
  2027-01-02. Asked for by the owner: a sick room in its guild's hall, the
  hall in its city, then the region, the continent and the world. It is a link
  in the graph, drawn on the web and changed on the *Places* page or on the
  web itself. A place is in one other at most, a level may be skipped, and
  nothing can go round in a ring. The world is drawn but is not a place.
- **We13. Word still goes round a city, and not a region.** What is near is
  the city a place is in, or the outermost place below a region. The line of
  text that said it before counts only for a place that is in no other.
- **We14. A place that only holds others is not told to the narrator.** A
  city or a region with nothing written about it adds nothing to a prompt,
  and "an alley in Dunmarch" is not taken for Dunmarch. Describe it and the
  narrator knows it like any other place.
- **We15. An AI reports where places lie, and code decides.** One request for
  a world that has places and none inside another, after a copy of the world
  was kept, or whenever the button on *Places* is pressed. A name must be in
  what is written, and a place somebody has put somewhere is never moved. A
  region and a continent nobody named are called "Unnamed region" and
  "Unnamed continent" until they are renamed.
- **We16. A place keeps its past when it is renamed.** Stories keep the name
  they used, so the place remembers the names it had and answers to them,
  unless another place has that name by now.
- **We17. A place the story makes up becomes a place of the world.**
  2027-01-02. Asked for by the owner. It needs a name of its own, and a scene
  set there or two exchanges that name it: "The Crooked Lantern" counts and
  "an alley" does not. It gets a line or two of what the story showed, and
  what it is inside. On unless switched off in Settings. It is asked for in
  the request that keeps the links, so it costs no request of its own, and
  rests while links are off.
- **We18. The AI reports a new place and code decides.** Its name and a quote
  must stand in the passage. "The Lantern" is "The Crooked Lantern", but "Old
  Dunholt" is not "Dunholt". Someone can be linked to it in the same reply.
- **We19. It goes with the reply that made it.** Undo and another version
  take it back, and redo brings it again. Found again, it is the same place,
  with whoever was linked to it. Once somebody changes it by hand it
  is theirs and stays. A deleted one is never made again.
- **We20. Where stories have been already is a list to tick.** Nothing of it
  is added by itself, because old stories hold many names nobody wants kept.
- **Not yet done.** Never played with a real AI. A feeling that grows slowly
  is only caught when a reply shows it plainly.

## Another AI behind a head

**C123. A trial for another AI behind Evil, and nothing in the app changes
for it.** 2026-12-25. The owner asked to try a model that runs on their own
PC behind the Evil head. The app already lets each head think with any
connection (C64), and a service on the PC that speaks the usual chat format
is one more connection, so nothing in the app had to change. What was
missing was a fair way to tell whether such a model is good enough. Evil
stays on the narrator's AI unless the player chooses otherwise: a model of
this size is too heavy for many machines, so it can only ever be an option.

The trial (`npm run evil-trial`) has two parts. By code: the same hands of
Knives are put to both AIs in the same calm moment, and it is counted how
often each answered, how often the answer held an idea code let through,
how many ideas code threw out, and how long an answer took. An AI that never
answers, or writes nothing that can be used, ends the trial there, before
the narrator's AI is asked for anything. By reading: one calm story is
played twice from the same lines with Evil thinking once with each AI. The
narrator, the note-taker and the Knives are the same, Chaos is asleep, and
Evil's hands are dealt from the same seed, so while the two stories run
alike it is dealt the same Knives in both. The two tellings go on one page
in an order the dice choose, and the page says which was which only after a
choice is made, as the blind replay does (C66).

It plays a story of its own, at a mountain inn, that shares no person or
place with any other test story, and a test holds it to that: the owner may
read this page before the other blind pages, and it must not spoil them.
The numbers the story runs on give Evil two or three turns in fourteen
lines, more than play would, because one turn is too little to compare.
What the reader likes better is one person's reading of one story, and
proves nothing by itself; the counts by code are what can be checked. 13
unit tests cover it with the stand-in. Not done: no real model has been
tried yet.

## Pictures

The owner asked for pictures from local models, "specifically comfy ui", with
"the option to use a local model on a seperate computer", and named Moss Image
("very fast") and Anima ("the quality im looking for"). The rest is Claude's
pick.

- **Pi1. Only the server talks to ComfyUI.** (That the address was typed and
  shown only at the PC changed 2026-12-29, see Fp1.) A phone can have a picture drawn without
  ComfyUI being open to it.
- **Pi2. A way to draw is a model with its files, or a whole workflow.**
  Portraits and scenes each name theirs: Anima and Moss Image to begin with.
- **Pi3. The AI that describes a moment is told what the player's screen shows
  and nothing else.** So a picture cannot give a sealed secret away. A sealed
  story is never drawn.
- **Pi4. A portrait is shown before it is kept,** and is kept the way a chosen
  file is.
- **Pi5. A scene's picture belongs to one version of one reply.** Another
  version has none; an edit by hand keeps it. The picture it took the place of
  is kept beside it, one deep.
- **Pi6. The table for scene pictures is made when the first one is kept,** not
  as an upgrade of every world file. A world with pictures still opens in an
  older Cerberus.
- **Pi7. Drawing by itself is off until chosen,** counts replies since the last
  picture, and stops after two failures in a row until one works or Settings
  are changed.
- **Pi8. The descriptions keep pictures decent by default:** nothing sexual, and
  anyone who may be under eighteen plainly dressed. Both prompts can be changed
  in Settings like every other.
- **Pi9. Scene pictures are shown in their own colours** in every theme. Faces
  beside lines still follow the theme.

**U7. A signed-in device can update too.** 2026-12-26. The owner, playing
from a phone, could not update and asked why anyone would build it that way.
So looking, updating and starting over are open at the door for other devices
to a device that has signed in; without signing in nothing is answered, as
with everything there. What it can do is narrow: move the code forward along
the branch the PC follows, from the place the PC fetched it from. Which branch
that is stays the PC's alone, so the switch still refuses from outside. The
phone asks before it updates, because the new start cuts it off for a moment,
and then waits out of sight and loads the page again when Cerberus answers.

**U8. The tunnel stays up through the new start.** A quick tunnel gets a new
random address every time Cloudflare's program starts, and a phone that just
pressed Update could not learn it. So at a new start after an update the
program is not stopped. It is started on its own and writes to a file
(`logs/tunnel.log`) instead of to Cerberus, the Cerberus that goes leaves a
note (`tunnel.json`: which program, which address, which port), and the one
that comes up takes the program over after asking the door through that
address whether it still leads here. A note is read once, is good for half an
hour, and a program that leads elsewhere is ended and a new address asked
for. Closing Cerberus, or switching other devices off, stops the tunnel as
before. Seen from the phone: about a minute of nothing, then the same address
again.

**U9. Nobody at the PC.** A new start that was asked for from another device
is marked as such (`--unattended`). If the new version wants packages, the
window would otherwise stop and ask "Fetch them now?", with the phone locked
out until someone walks to the PC. Marked, it fetches them on Windows, where
it can do that alone, and opens the version from before elsewhere. Asked for
at the PC, the question is still asked.

**U10. A signed-in device can switch branch too.** 2026-12-27. The owner
tries a second branch from a phone and has to get there and back, so the
switch is open at the door for other devices to a device that has signed in.
This replaces the last part of U7. One trap remains: a branch whose code is
from before this change would take the switch away from the phone, with the
way back at the PC only. So the shared file `src/shared/update.ts` carries a
mark (`SWITCH_FROM_AWAY`), and before a device switches, the server reads
that file as the other branch has it (`git show`, nothing is checked out).
Without the mark the phone is told so and must press "Switch anyway"; the
server refuses the same request unless it says `anyway`. At the PC nothing
is asked beyond the usual "Yes, switch".

## A preset as a list of panels

**PP1. Every part of a preset is a panel.** 2026-12-26.
The owner, by voice: the preset should look like SillyTavern's, "a bunch of
panels and you can open each panel and see what's inside and move which panel
is in which position", and "each one to have a toggle as well ... so you can
have a preset that has multiple functions and then select which function you
want". The form for a preset is now one list, top to bottom in the order the
narrator reads. Each panel shows its name and the start of what it says,
opens to show and change all of it, has a switch, a handle to drag it by, and
an up and a down arrow, which is how it is moved on a phone and from a
keyboard. The panels are: point of view and tense, how much people talk, each
standard switch, each patch of the person's own, their notes on the prose,
and sex and violence. Written fresh: no code of SillyTavern's was read for it.

**PP2. Order and place are kept on the preset, and an untouched preset is
sent as before.** A preset gains `layout` (the panel ids of each place, in
order) and `off` (which of the four panels that had no switch are switched
off). `src/shared/presetpanels.ts` turns a preset into its panels and is the
one thing that says what is read where: `presetText`, `presetPeople` and
`presetReminder` are each one line over it. A panel the layout does not name
stands in its standard place, so a preset saved before there were panels, and
every preset that ships, is sent word for word as it was. A unit test holds
that. A patch still remembers its own place, and the patches are kept in
reading order, for anything that reads them alone.

**PP3. Any panel can go to any of the three places; the app's own parts do
not move.** The places are the three a preset already had: with the world's
lasting notes, with the rules for the people here (PC1), and last, right
before each reply. A standard switch can now be moved to be read last, which
it could not before. The app's own parts (the narrator's rules, the world,
the cast, the story so far, what is added for this reply, the conditions,
reply length) stand in the same list so it is plain where a panel lands, and
they stay where they are. Their order is what lets a long story be re-read at
the cached price, and several of them are put together by code that counts on
it. Letting them move is a larger step and is not built; it is on the list
below.

**PP4. The app's own parts describe themselves and show nothing that was
sent.** Each opens to a few fixed sentences saying what it is. The words are
the same for every world and every story, and the form is not given a story
to read from. A browser test holds that none of them can be moved or switched.

**PP5. Moving is warned about in a line, never refused.** Each place says
what standing there costs. A panel off its standard place is marked "Moved"
and says where it came from. Once anything has moved, a line under the list
says that later weighs more and costs more, and "Standard order" puts every
panel back without changing a switch or a word. Restoring the standard
wording of a switch, and taking the whole panel out, are as they were; taking
it out keeps each panel's place and order.

**PP6. Not tried.** No real AI has read a rearranged preset, so whether a
given order writes better is not known. Dragging was tried with a mouse in a
browser test; on a phone the arrows are the way, and were tried at phone
size.

## The front page

**Fr1. The app opens on its name.** 2026-12-28. The owner showed a full-page
engraved picture with a tall headline, one button and a line of words at the
foot, and asked for an opening screen laid out like it: the name, "Continue
where you left off" in the middle, the menus at the bottom, and the menus as
they are now once one is picked. After seeing several, the owner chose black
and red, and the name alone in a brutalist hand: solid letters, no grain in
them, and a texture behind that is styling and looks like nothing. It is the
one page that is not "only the words" and the one place colour does not mean a
head acted. Its colours do not change with the theme (a pick), and so are the
square button and the heavy red line.

**Fr2. Its address.** 2026-12-28. It is shown where no address was asked for
(`/`), and at `#/front`. `#/` is still the list of worlds, so every link and
bookmark goes where it went. The first launch comes before it on a PC that has
never had a world.

**Fr3. How it was drawn.** 2026-12-28. The letters are Cerberus's own, plain
shapes written as SVG, and the grain is noise made by a small script. No image
model made any of it. The button and the words at the foot are set in League
Gothic (SIL Open Font Licence 1.1), which travels with the app.

**Fr4. What it opens with.** 2027-01-01. The owner asked for "an intro
animation for Cerberus that is Cerberus standing in front of a large gate",
growling and barking, the gate "attached to like castle walls", and said it
should be skippable. So a window opened on the front page starts at the gate of
the Underworld (src/web/opening). The dog and the two gates, one for a screen
that lies and one for a screen that stands, were drawn with Pixel Lab, as were
his movements. The dark, the light, the fire and the way the picture melts are
made by the app, one pixel at a time, without the graphics card.

Picked without the owner: seven and a half seconds; once in each window, not
at every return to the front page; the gate bursts open at the last roar; the
first press makes it melt at once and the second ends it; no sound, since a
browser allows none before the first press; none of it where less motion is
asked for. The page is under it from the start, so nothing waits for it, and
it is given up when its pictures have not come in two seconds.

## Finding the way

**Fw1. The pages wanted most stay in sight.** 2026-12-28. The owner, on a
phone, could not find People and took much of the app for disconnected. All of
it could be reached, but on a narrow screen every page of a world had one small
word, "All pages", as its only way on, a story had no word for its world's
people, and every page of a world was headed with the world's name. The owner
said yes to four changes. On a narrow screen, and on a page that takes the
whole width, Stories, People, Places and All pages stand above the page. A
story's "Everything else" lists People and Places. "New character" is on the
front page, for the world last played, and in the form for a new story. Each
page is headed with its own name, with the world's over it.

**Fw2. Picks.** 2026-12-28. A world's Stories page keeps the world's name as
its heading: it is the world's front, and what the world is stands under it.
Come to a world's page from one of its stories, "Back to the story" is in
sight. "New character" opens the form with "A character you can play" already
chosen; "Add a person" is as it was. A heading that only said the page's name
a second time was taken out.

## Story intros, and books for a story

**In1. Intros and books are set as a story is begun.** 2026-12-28. The owner:
"We're going to need a way to import story intros and lore books and set lore
books to stories. So they're enabled when you open the story." A world keeps a
list of intros; the new story form picks one and ticks the story's books. A
book could be set to a story before, but only on the Lorebooks page, after the
story had begun and had its first reply without it.

**In2. An intro opens the story word for word.** 2026-12-28 (a pick). That is
what a first message does in SillyTavern. Having the narrator write from it is
the other choice beside it. The intros it came with are versions of the
opening. The narrator reads the words once, as the first reply: `<opening>`
only says that they are there.

**In3. A ticked book is really on.** 2026-12-28 (a pick). Ticking a book that
was switched off switches it on, and the line beside it says where else that
counts. One brought in from the form is set to that story alone, not to the
whole world as on the Lorebooks page.

**In4. An intro sets the clock too.** 2026-12-28 (a pick). Since nobody is asked
for a time (Ck1), an hour named in an intro's first paragraph starts the story
at that hour, as one in the opening box does. Further on, a long intro may be
speaking of other days.

## The clock is the app's to keep

**Ck1. Nobody is asked for a date.** 2026-12-28. The owner asked why a story
lets you give a time and date, called it strange, asked for it to be taken out,
and then: "How would I know what happened in what time to be able to select a
date correctly?" The dates themselves stay, because they are what puts the
stories of a world in order. Every box for one is gone: a new story, the next
scene, changing a scene, bringing in a chat, a plot, something that happened,
material to start from, a note in memory and a line under a lorebook entry.
`src/server/rules/worldclock.ts` works them out.

**Ck2. Where the clock starts.** 2026-12-28. My choices. A new story starts
where the readable story that has come furthest stands, so everything that has
happened has happened. A world with no story yet goes by its ready-made story,
then the day after the last thing on its record, then the day its first plot
starts. An opening that names its hour starts the story at that hour. A sealed
story's clock is never used, since it would show how far that story has come.

**Ck3. "Day 1".** 2026-12-28. A world with no date anywhere counts its days. A
made-up year would be told to the narrator, who would write it into the story.
The count is kept as dates from the year 1, so everything that adds and
compares dates works as before. A date in the years 0 to 9 reads as a count.

**Ck4. The next scene goes on from the clock.** 2026-12-28. The tracker reads
time passing from the story, the player's own line included, so that is how
time is moved. With the tracker off the clock would never move and no plot
with it, so there each new scene opens the next morning at eight.

**Ck5. What is written by hand.** 2026-12-28. A plot starts where the story
played last stands. Something that happened is dated the day before, so word of
it is already on its way. A date that was set before is kept through a change.
What this gives up: a wrong clock can no longer be typed over. Undo or another
version of the reply that moved it puts it right, and the clock can still be
fixed in place. The server's own routes still take a date.

## Thinking, and what replies got wrong

**Th1. Settings for thinking.** 2026-12-28. The owner asked for "some settings
to set up thinking like st", because some replies did not make sense: they
named things that had not happened, or used the wrong word. Settings has a
part of its own, Thinking: how hard the narrator thinks (its Effort, moved
there), whether a model that does not think by itself is told to, whether the
thinking is shown, and, for other AIs, the marks some write round it. How it
is worked out per Claude model follows Anthropic's own pages (Thinking, and
its configuration reference, read that day): the newest think unasked, 4.6 to
4.8 do not, 4.5 has to be given a number of tokens.

**Th2. Showing it is off to begin with.** 2026-12-28. My choice. The narrator
knows what the story is hiding, so its thinking can give that away. The switch
says so. It is never kept for a sealed story, and it is never sent to an AI
again, which SillyTavern can do ("Add to Prompts"): it would cost tokens with
every reply and hand old guesses back as if they were facts.

**Th3. Thinking an AI writes into the reply is always kept out of the story.**
2026-12-28. Only where the reply begins with it. The same marks further on are
the story's own words.

**Th4. Two wrong facts mended.** 2026-12-28. The tracker counted companions who
walked a little ahead as gone, so the narrator was not told they were there
while it wrote them; its rules now say that a company on the same way is
together for as long as they hear each other. And a fight is played between
two replies, so what each was doing before it still stood after it: such a
line is left out once the fight is over, unless it was set by hand. The first
is wording for an AI and has not been tried with a real one.

## How people talk

**Ta1. People talk in whole sentences.** 2026-12-29. The owner found a line of
a companion's clumsy ("I feel like a festival") and asked how their other
front end handles talk. There, a typical spoken sentence was three times as
long, and hardly any were under five words; here nearly half were. The
narrator's rules said nothing of how people talk, and their one example was
clipped ("It's a cat. Cats wander."). They now ask for whole, connected
sentences with the joke or the reason said in full, keep a word or two for
when nobody would manage more, and show an example that does so. The owner
picked this for every world, not as a preset's switch.

**Ta2. A person's voice still holds.** 2026-12-29. My choice. The rule says
that voice and sample lines give how someone sounds, and that somebody curt
uses simpler words. Clipped sample lines still pull the other way, so a world
that wants flowing talk is best given sample lines that flow.

`npm run talk-test` plays one scene with the rules as they were, as they are,
and as they are with cards and style reworded, and counts the sentences.

Tried once with a real AI, on 29 December 2026 (Opus 5.6, 21 replies, $0.39).
The rules as they were: 6 words in the middle sentence, 43% of sentences under
five words. As they are: 11 words, 18%. With cards and style reworded as well:
20.5 words, 2%. One short scene played once each way, so the numbers are rough.

## Who gets a row of their own

**Sp1. Everyone who speaks is marked, in the cast or not.** 2027-01-01. The
owner: people the narrator makes up no longer came up as speakers of their
own. The page had not changed: it draws a row for any name the narrator marks.
The narrator had stopped marking them. In a long story every line by someone in
the cast was marked, and 43 paragraphs by a landlord, a boy, and women met in a
bathhouse were not, named or unnamed. The rules asked for the name "spelled
exactly as in the cast" and said nothing of anyone else. They now say that it
holds for everyone who speaks. It fed itself too: each such line in the story
was an example for the next reply, and somebody who is never marked is never
kept as a person (N1). So it is said once more at the very end of each request.

**Sp2. Someone with no name yet is "The ferryman".** 2027-01-01. My choice. A
few words beginning with "The", kept the same. Such a mark is not taken for a
name, so no page is made for them until they have one.

Lines already written stay as they are. Editing one and putting the name in
square brackets at its start gives it a row.

**Sp3. A person's row holds only what they say.** 2027-01-02. The owner: "when
a character talks, that should be the only thing in their bubble", and what
comes after the closing quote "needs to go under the narrator", "even if it's
about her". So whatever a paragraph tells before, between or after its quotes
is drawn as narration, in all three looks and in the dungeon and fight logs,
and is read aloud in the Narrator's voice. The page does the cutting, so it
holds for every line already written, and the narrator's rules and the records
are as they were. My choices: a paragraph with no quotation marks stays in the
person's row, since nothing says which of it is spoken, and a word the narrator
only names (she calls it "the pit") is not taken for speech.

`npm run faces-test` plays one scene among strangers with the rules as they
were and as they are, after six replies that do it wrong, and counts.

Tried twice with a real AI, on 1 January 2027 (Opus 5.6, 20 replies, $0.33).
The rules as they were: 2 of 15 lines by strangers stood in the narration, both
in one of the two runs. As they are: none of 17. The long story did much worse
than this short scene, so the proof is in longer play.

## The story page as the Doom Scroll

**Ds1. A story is drawn like the Doom Scroll.** 2026-12-29. The owner: "We
need to make the chat more like des as well", "Specifically doomscroll from
the Longshot branch". Each person's words and the edge of their row are in a
colour of their own, their pictures are in colour, narration stands under
"Narrator" in grey italics, and older lines no longer dim. The newest reply
has its buttons under it, the box you write in stays at the bottom of the
window, and Cast View shows who is in the scene. It is written fresh for
Cerberus: what the Doom Scroll does was read, none of its code is here.

**Ds2. "Only the words" is kept as a choice.** 2026-12-29. My choice. Ds1 goes
against two things the owner picked in December, "Only the words" and colour
only when a head interferes. So the old page is one of three looks in Settings
(The story page: rows, cards, only the words) and is drawn as it was.

**Ds3. A person's colour never passes for a head's.** 2026-12-29. My choice. A
colour the app picks keeps away from Evil's red and Chaos's blue in every
theme, and what a head did is underlined as well. A colour someone is given by
hand is used as it is, and only lightened or darkened as far as it takes to be
read. The colours are kept with the world, not on the person's record, so
nothing in an older world had to change.

**Ds4. Delete is Undo as far as the line that was pressed.** 2026-12-29. My
choice. It takes that line and everything below it, asks first with the count,
and "Put it back" works after it. A reply and what was written to get it are
one exchange, so they go together, and your words go back in the box.

**Ds5. Not brought over.** 2026-12-29. The triple tap that clears the screen,
and the pages a swipe brings in from the side.

## A moving scene behind the story

**Sb1. Whole scenes, with a see-through panel under the words.** 2027-01-01.
The owner asked for "animated backgrounds, like a dungeon or like a cave", "all
pixel style", behind the text story, and that they "don't interfere with the
text story". They said yes to full scenes with a dark panel behind the text, in
place of scenes left empty in the middle. The panel is the theme's own ground,
four fifths solid. Whatever words slide under (the box, and a phone's top line)
is wholly solid.

**Sb2. Picked by hand, one for every story, off to begin with.** 2027-01-01.
My choice. It is kept with the rest of how a story is drawn (Settings, The
story page). A scene that follows where the story is would need to know what
kind of place each place is; nothing here stands in its way.

**Sb3. How it is drawn.** 2027-01-01. My choice. The hall and the flames'
frames are from PixelLab, whose terms leave them the owner's to share. They are
one sheet, `src/web/scenes/dungeon.png`: the hall, the two pillars cut out of
it, and sixteen frames of each fire. `scene.ts` puts them together at the
window's size, so the pillars and their torches stand beside the words however
wide the window is. The firelight, the far torches, the sparks and the eyes
that now and then look out of the dark are worked out as it plays, twelve times
a second, in the picture's own colours. Nothing is drawn while the page is out
of sight. A scene is one entry like `DUNGEON`, and a sheet.

## People, as the Character Workshop does it

**Pw1. People is a wall of portraits.** 2026-12-29. The owner: "style the
people pages like the workshop in Des. That is functionally what it was meant
to be". So it does that Workshop's work and is laid out like it. Everyone is
a portrait with their name on its foot, a dashed tile first in the wall adds
someone, a box finds them by name, and three words choose between everyone,
the ones you can play and the ones the narrator plays. The enemies out of
fights keep their closed fold at the foot of the page.

**Pw2. A person's page is a portrait and tabs.** 2026-12-29. Their portrait
fills one side with their name on it. What they are is on tabs beside it, in
the Workshop's order and with its words: Identity, Appearance, Dialogue,
Description, Secrets, Attributes, Voice. A tab with nothing to ask is absent:
Secrets for someone you play, Attributes in a world without the rule book.
Every tab stays on the page while another is read, so nothing typed is lost,
and one Save keeps them all. On a phone the portrait is a band on top and the
tabs stand in rows, all in sight: a row that slides sideways hides the last.

**Pw3. Class, sheet and belongings moved onto the person.** 2026-12-29. They
were buttons beside each row of the list. They are the Attributes tab now, as
in the Workshop, with what the sheet says above them. A tile in a world played
by the rule book says the class and level in place of the one line.

**Pw4. A dialogue colour is set on Appearance.** 2026-12-29. The story brings
back a colour for each person, and this is where it is given: picked by the
app, one of twelve that can be told apart on the theme and from both heads, or
any colour at all. One too near a head's own colour is allowed, and said. This
replaces part of C108 here: pictures on People are in colour whenever the story
is. Where the story is set to only the words, People is grey too, and the
colour is kept and not shown.

**Pw5. Picks.** 2026-12-29. My choices. A person's lorebooks are ticked on
their Description tab and saved at once, because a lorebook is not part of the
person; leaving never asks about a tick. A picture is kept up to 1024 pixels
on its longer side, where it was 512, since it now fills the side of a screen;
one already kept stays as it is until it is chosen again.

**Pw6. What the Workshop has and this does not.** 2026-12-29. A version of a
person for each campaign, a picture for each mood, pinning, and taking someone
out of a chat from here. The first two have nothing in Cerberus to hold them
yet; who is in a scene is chosen on *Who is here*.

## Everything from a phone

2026-12-29. Asked for by the owner: no part of Cerberus should say that it
can't be done on a phone. It undoes C86, E6, V7, V30, V36, F7, Ph4 and the
other rules marked above.

**Fp1. A signed-in device can do what the PC can.** 2026-12-29. No address
refuses because of the door it was asked at. Connections, voice services,
custom voices, Cerberus's own voice, ComfyUI, the prompts, the AI's switches,
the model for search by meaning, world files, the first launch, "Delete for
good", the background services and the door itself all answer on both. What
stands in front is unchanged: the sign-in, the lockout, and the refusal of
pages from other sites. So the password now guards everything, where before
it guarded the stories: whoever is signed in can change and delete all of it.

**Fp2. A saved key can be used from a phone and not taken.** 2026-12-29. My
choice. No answer holds a key (C12). A phone now sees the address and the last
four letters, as the PC does, and a failure in the same words. The one way
left to get a key out was to point its connection at another address and let
Cerberus send it there. So from another device a change of address or kind,
saved or only tried, takes typing the key again. From there a saved
key only ever goes to the address it was saved for. At the PC nothing changed.

**Fp3. The door, from a phone.** 2026-12-29. My choice. A new password takes
the one in use, so a phone left lying signed in is not enough to lock its
owner out; a wrong one counts as a wrong guess, in the same line and with the
same waits (C83). The device that sets it stays signed in. A device that is
still signed in can open a door that wrong guesses have shut. Switching off
and fetching a newer tunnel program ask first on a phone: both cut it off, and
a new address is shown only at the PC. They answer before they act, or the
answer could not arrive.

**Fp4. Sizes.** 2026-12-29. Before the sign-in a request may still be 8 KB,
and nothing larger is read. After it, 128 MB, and a world's backup as much as
at the PC. Cloudflare's tunnel stops one request at about 100 MB before it
reaches Cerberus; the screen says so when that happens.

## Evil and Chaos talking beside the story: on the shelf

**Hc7. Taken out for now.** 2026-12-30. A chat of the two heads beside the
story was in for a day (pull request 245, Hc1 to Hc6 there). The owner put it
on the shelf: its lines were cryptic, not funny, and the two sounded alike.
The heads themselves work as before. What was said stays in the worlds'
files, unread. To bring it back, revert the commit that took it out, then
rewrite how they talk before anything else: blunt, to the player and to each
other.

## Backups that make themselves, and keys under lock

The owner asked for both on 2026-12-30, after a comparison with what is usual
elsewhere. How they work is my choice.

**Bk1. When a world is backed up.** 2026-12-30. Ten minutes after the last
write, hourly while writing goes on, and soon after a start for what was
missed. Not at closing: the window gives the server six seconds. A world's own
count of writes says that something changed, and a hash of the backup says
whether it really did, because reading a world already changes its file's date.

**Bk2. Which stay.** 2026-12-30. The newest three, the last of each of seven
days, the last of each of five weeks. A copy is the file "Save a backup" gives,
so there is one way back and it is tested already.

**Bk3. A second place.** 2026-12-30. Offered, never picked for the player. A
folder that is missing is not made: an unplugged drive would turn into a folder
on the disk it was meant to be apart from. Without it the backup here goes on.

**Bk4. Deleting.** 2026-12-30. A deleted world keeps its backups. "Delete for
good" takes them along in both places, or it would not be for good.

**Kl1. Keys are locked by Windows.** 2026-12-30. One random lock (AES-256-GCM)
kept beside the settings, wrapped by Windows' DPAPI for this account on this
PC. Electron's own safeStorage is DPAPI as well, but works only in the app
window, and Cerberus also runs from a console. PowerShell is asked once per
start, and never when no key is saved. The secret goes by pipe, not on the
command line. Another program under the same account can still ask Windows.

**Kl2. No key is ever lost to it.** 2026-12-30. Where no lock can be made, keys
are saved as before and Settings says so. A key that can't be unlocked stays in
the file until another is typed. Outside Windows nothing changes yet.

**Kl3. Older copies are left until asked.** 2026-12-30. The earlier Cerberus's
file and the copies from before an update still hold keys as typed. They are
the way back to an earlier version, which can't read locked keys, so clearing
them takes a press.

## Every test on GitHub before a merge

**Gt1. What runs.** 2027-01-01. The types, the unit tests and every browser
test, on each pull request into `Graph-Database` and again on what lands there.
My choice: four machines for the browser tests, since on one they can only run
one after another, and one last line, "All tests", that stands for the rest.
Making that line required is a setting of the repository and the owner's to
switch on, once it has shown for a few pull requests that it fails only for
good reason.

## Fewer buttons on a phone's story page

**Pb1. Three words, and a sheet.** 2027-01-01.
In a Full world a phone showed ten buttons between the story and the line you
write on, and with the line they took about four tenths of the screen. Three
stay: Roll, Fight, More. More opens a sheet from the bottom with all the
others under Fight, Character and Story, so everything is two presses away at
most. While a fight is on, Attack stands where Roll did, and Roll is on the
sheet. Nothing was taken out. Which three stay is my pick: the two that are
pressed in the middle of a scene.

**Pb2. Only where it is narrow.** 2027-01-01.
At 760 pixels wide or less, where the stylesheet folds too. A PC keeps every
word in the row. Each is written once, in `Play.tsx`, with the part of the
sheet it belongs to; a new one is a line there, and is on the sheet unless it
is marked `front`.

## Evil's bargain

The owner's idea of 2026-12-30: when something goes wrong for the player, smoke
fills the screen and a shadow figure offers two ways to recover what was lost,
at a terrible price that is shown only after the choice and falls on other
people. The figure is a demon from the waist up; the colours are purple and sky
blue. How it works is mine where it says so.

**Sm1. The price is made with the offer, and sealed.** 2027-01-01. It was always
the price, so choosing again after Undo is the only way round it. Until it is
taken it is in no answer to the page, no log and no readable file: the request
is kept out of the prompt log, and the body is scrambled on disk.

**Sm2. Only somebody the character knows can pay.** 2027-01-01. The owner asked
whether it checks that the player has a brother. Code makes the list: whoever
shared a scene of this story with the character, or is tied to them in the
world's web; never an enemy, the dead, or the character. An answer that names
anyone else, or gives the character kin the record knows nothing of, is thrown
out whole.

**Sm3. A loss needs its words.** 2027-01-01. Evil is asked only after a tense
reply, or at no Hit Points, and must quote the loss from the story and call it
3 or more of 5. Mine.

**Sm4. It stays rare, and walking away keeps the loss.** 2027-01-01. At least
twelve replies between two offers. An offer goes when the story goes on without
an answer. Esc only looks away. The switch is each world's own. All mine, told
to the owner.

**Sm5. First the gain, then the price.** 2027-01-01. The gain is in the next
reply, the price one to three replies later, by dice. Either is told again if
the reader of the reply did not find it there: the gain twice at most, the price
four times. Meanwhile the two heads bring in nothing of their own. Only what
follows from a secret that came out goes ahead of it, and the bargain then
waits a reply.

**Sm6. A reply a bargain was struck over stands.** 2027-01-01. It cannot be
written again or swapped, or what was won would rest on words that are gone. Undo
takes the reply and the bargain off together.

## Tags, length, echoes and the prompt log

From the owner's session notes of 2026-12-31; they said on 2027-01-01 to start
building. What each does is theirs. How is mine where it says so.

**Tg1. Conditions are called tags.** 2027-01-01. Everywhere a player reads.
The rule book's own, such as Poisoned, stay conditions, because that is the
book's word. Names in the code, in saved worlds and in the prompt's own marks
did not change, so no world needs converting.

**Tg2. A tag that was picked can be unpicked.** 2027-01-01. The owner could
not untoggle a tag on the page that gives one: the first stood picked from the
start, and a radio button cannot be switched off. Now nothing is picked when
the page opens, a second press unpicks, and "Give it" waits for a pick. The
page also lists what the person has now, each to be pressed and ended or taken
away. That list is my pick. A sealed one is not on it.

**Le1. Length is a range of words.** 2027-01-01. Two sliders, and the
paragraphs are worked out by code. Short, medium and long are read as ranges,
so nobody's setting is lost. The start is 120 to 220 words.

**Le2. A reply is never cut for running over.** 2027-01-01. Only past three
times the most, and at least 600 words, is it stopped. The app counts the
words itself and sets no limit at the AI's side, because thinking would count
against such a limit.

**Ec1. An opening that repeats the player is cut by code.** 2027-01-01. Only
the first sentence, only a question, only when most of its words are the
player's own, and only if something follows it. The beginning of a reply is
held back until that is settled, so nobody sees it go. The saved story has the
shorter reply. It can be switched off.

**Pl1. The log keeps what was sent, not what would be.** 2027-01-01. Written
when the request is made. "What the narrator was sent" reads from it where it
can. The newest 300 requests, on the PC only, in no backup. My number.

**Pl2. The log is no way round a seal.** 2027-01-01. Each caller says what may
be shown, and a caller that says nothing is not logged. The keeper, a Knife's
hand and the grapevine are never logged, because that they ran is already a
hint. A request with something sealed in it is kept as the screen may see it.

## Dungeons you walk through

The owner's idea of 2026-12-26, started on 2027-01-01 on their word: an
old-school map seen from above, a party that follows, bubbles over their heads
you can answer, fights by the rules on the same map, and the story for what
little figures can't show. Walking and talking came first, then the fights. The
art is made with PixelLab, as the owner asked. How it works is mine.

**Du1. The story is the one record of a dungeon.** 2027-01-01. What matters
(going in, a room found, a door, a thing looked at, a line said, coming out) is
a line of the story, and how the dungeon stands is read from those lines. So
*Undo* and *Put it back* work down there as everywhere, and a backup needs
nothing new. Where the party stands is kept beside the story, because a step
is not worth a line.

**Du2. Walking asks no AI.** 2027-01-01. One request as the party goes in
writes everything that is told and said on the way (Du8), and the app shows
each piece at its moment. Nothing sealed is sent. If it fails, the rooms have
the plan's own words and the party is quiet. Answering somebody goes to the
narrator as ever, who is told where everybody stands and what is not known
yet, and moves nobody. On the map the answer is 30 to 90 words, from one or
two of them. *Into the story* gives the usual length, and that is how a moment
is told in full.

**Du3. Only in worlds played the Full way.** 2027-01-01. The fights
go by the same rules. At most three come along. The map is in full colour,
unlike the rest of the app.

**Du4. What is not there yet.** 2027-01-01. A map editor. The first dungeon, a
crypt, was made by hand. Every other is made by the app (Du15), and the crypt
is only offered in a story that has been in it.

**Du5. A fight down there is the same fight, on the dungeon's own squares.**
2027-01-01. It is the fight screen and every rule it has. Only its map is
another: what the party has found of the dungeon, with its walls, its heaps to
hide behind, and everyone drawn as themselves with a ring at their feet. It
begins where the party stands when it comes into the room, and the way they
were going ends there. What nobody has seen yet is a wall.

**Du6. How many wait is the book's own count.** 2027-01-01. Three rooms of the
crypt have somebody in them. As the party comes in, the strongest group is
taken whose Experience is within the book's moderate budget for them, and the
high one for the last room, with never more than two to each of the party. They
are people of the world like any opponent, made when they are met, and out of
the scene when the party leaves.

**Du7. What a fight leaves behind.** 2027-01-01. The beaten lie where they
fell. Whoever flees or loses is back at the stairs, and those who still stood
are waiting in the same room with the wounds they had. Somebody of the party
who is down is carried, somebody dead stays where they fell, and while the
player's own character is down nobody goes anywhere. The narrator is told who
waits, and begins no fight of its own down there.

**Du8. What is said down there is about what is there.** 2027-01-02. The owner
played it: the party said things for the sake of saying them, where they should
speak of the room, of what just happened and of what may be waiting, and the
narrator should tell of each room as it is found. So every line now belongs to
one moment of this very dungeon: a room come into, a thing looked at, a locked
door, a fight won or run from, somebody carried. The AI sees the whole plan to
write them, and is told what nobody knows yet at each. That it is all written
beforehand, by the narrator's AI, is mine: a room that had to be asked for
would be a wait at every door. It is kept as it comes, so the first room is
told of after some seconds. Whoever walks faster than it is written reads the
plan's own words.

**Du9. Told in rows, like the story.** 2027-01-02. The owner's. A room, a door,
a thing and whatever gets up out of the dark are the narrator's rows. What
somebody says has their face and their colour, beside the map and on the
story's page.

**Du10. The left button only walks.** 2027-01-02. The owner's trouble: a click
moved the map when the mouse slipped. The right button looks around now. A
finger still does both, and a quick tap that slipped is a tap.

**Du11. Undo on the map never reaches the story.** 2027-01-02. The owner's,
after it took about 25 lines of their story while the map seemed to stand
still. Undo down there stops at the line the party went in with, says what it
took back, and has *Put it back* beside it. Going in is not undone there: the
stairs lead out. What was done on the map before something was said used to
come off with those words, all at once. It comes off a step at a time now, on
the story's page too.

**Du12. Traps are the rule book's, and the app keeps the rules.** 2027-01-02.
The crypt has three of the book's own example traps, a falling roof, poisoned
darts and a poisoned needle, with its numbers by level. Nobody is told that a
trap is there. Whoever of the party sees best notices one from two squares off
when their Passive Perception is enough, and the way ends there. Otherwise it
goes off under whoever leads: the roof comes down on everyone below it, the
darts hit one, the needle whoever opens the chest. *Search for traps* rolls
once for each place, and says the same of a place with nothing in it as of one
where something was missed. A wire is cut and a slab wedged without a roll. The
needle takes the book's DC 15 check, made by the best hand of the party, and a
failure sets it off: that it does is mine, and so are the two squares and the
one try. Nobody sets foot on a known trap, and in a fight neither side does.

**Du13. What is found is carried.** 2027-01-02. What a chest or a heap holds is
written in the dungeon's own line, and *Belongings* counts it from there, for
the player's own character. So Undo takes it out again. It is real equipment: a
Potion of Healing from the crypt is one that can be drunk.

**Du14. A dungeon stays as it was left.** 2027-01-02. Going out and in again
finds the doors open, the chests empty, the traps as they were and the beaten
where they fell, and whoever was run from still waits with the wounds they had.
It is read from the same lines, in each story by itself. What is told and said
is written anew, of what is left to come across.

**Du15. Dungeons come up in the story.** 2027-01-02. The owner's: "we're not
just making a bunch of dungeons that you can go into at any time. We are
procedurally generating dungeons that come up in the story." So there is no
list. The narrator ends a reply with one line when the story has brought the
party to the way into such a place, with its name, what it is made of, who has
it, how large it is and why anyone would go in. The line never shows. The way
in stands under the story from then on. It goes when the scene ends, when four
replies have gone by without it, and when that reply is undone or another
version of it is picked. A place that is
named again is the same place, as it was left. What the narrator may not do is
take them in, or tell what is inside.

**Du16. The app lays it out, and no AI does.** 2027-01-02. Mine. From that line
and a number that is thrown once, the app makes the rooms, the ways, a locked
door with its key elsewhere, who waits where, the traps and what is found. Only
the line and the number are kept, because they always give the same plan. Each
plan is checked before it is used: every room can be reached, the key is found
before its door, nothing stands in a doorway. One that fails is thrown away for
the next. Who waits is from the rule book, by its own count (Du6): the dead,
goblins with an ogre, outlaws and their captain, or wolves and giant spiders.

**Du17. An AI makes it a place of this story.** 2027-01-02. Mine. As soon as
the story comes to a place, one request in the background gives its rooms and
things their names, what there is to see in them, how those who wait come, what
the key is called and what lies in the last chest. It changes nothing that is
played: no door, no trap, no number. Whatever it leaves out keeps the plan's
plain words, so a dungeon can be walked when the AI fails. Whoever goes in
before it is done starts with the plain words.

## The test scenes

**Ts1. Five scenes, played again after each change.** 2027-01-01. The five are
the owner's. The player's lines, the questions and the loaded dice are mine.
A run is compared with the one before and never passes or fails, because the
same AI writes another scene each time.

**Ts2. The hidden note stands in for a head's.** 2027-01-01. The lying
innkeeper gets his lie in the note a player may give for one reply. It goes the
way a head's note goes, and is there every time, where a head may not act.

## Who a reply is about, and how much goes with it

From the same notes. The order of who comes first, the two tiers and the size
slider are the owner's. The rest is mine.

**Fo1. Whole cards for at most four.** 2027-01-01. Once a story has more people
than that, whoever the player named comes first, then whoever a head's note is
about, then whoever acted in the last two replies. Places left over go to the
others who are here. Everyone else in the story is one line: who they are, what
they want, and what they never do.

**Fo2. Nothing moves while they are few.** 2027-01-01. Up to the limit every
card stands at the start, as before, where it is re-read at the cheap rate.
Past it the chosen cards come with the reply and are paid for in full, but
fewer words are sent and the story is not crowded out.

**Fo3. The newest 20 to 29 messages word for word.** 2027-01-01. Older ones are
told in short: a finished scene by its account, the earlier part of a long one
by the notes already taken from it, so there is no new request and no wait.
They leave ten at a time, or every reply would begin differently and nothing
could be re-read cheaply. Where there are no notes nothing leaves, because
nothing would stand in for it.

**Fo4. A size for the whole request.** 2027-01-01. About 60,000 tokens to begin
with, which few stories reach once Fo3 holds. The oldest messages go first and
the newest six always stay. Tokens are reckoned from letters, on the high side.

## The heads' new triggers, and what a villain does when found out

From the same notes. What sets each head off, the sliders, the tie, writing a
villain's line beforehand and looking for windups are the owner's. The numbers
to begin with, and how each thing is done, are mine.

**Hv1. Two scores, two counts.** 2027-01-01. Replaces C55 and C56. Chaos counts
replies while tension is 3 or less and acts after 3 more; Evil counts while
things go 8 or better for the player's character and acts after 4 more, or on
2 in 100 by dice. They rest for 6 and 12 replies. Single scores count, not the
average of three, as in the notes' own example. Evil's rest holds its dice
back too, or two disasters could land one after the other, and for the same
reason anything either head did starts both counts over. A look that came to
nothing costs no rest, only the count. "How well it goes" comes with the notes
that are taken anyway, so it costs no request and no wait.

**Hv2. When a head is due, something happens.** 2027-01-01. The two lots for
"nothing" are gone from the draw (C59). They were there because Evil looked
often. Now it looks when something should happen.

**Hv3. Made up only when there is nothing to use.** 2027-01-01. Changes C58. In
the one real count, ideas from material repeated 4 times in 20 and ideas from
a blank page 14 times in 20, so material comes first. A head with an empty
hand offers three ideas of different kinds, and everything code checks still
holds.

**Hv4. No windups.** 2027-01-01. Words that only lead up to something are looked
for by code, outside of what people say aloud. Such ideas go back in one
request to be written as done, and what still winds up is thrown out.

**Hv5. What someone does is written with what they hide.** 2027-01-01. It belongs
to the secret and not to the person, because Cerberus already knows when a
secret has come out, by proof, by their own words or by hand. Two lines; an AI
says only which are impossible, and with no answer the first one stands. It
waits for no scene, goes ahead of anything a head has waiting, and happens
once. It is counted as Evil's doing, so Evil rests after it, and with the
heads asleep or Evil switched off it does not happen.

**Hv6. Written again once, and only for this.** 2027-01-01. A reply that left it
out is written a second time if it is still the newest. Both versions stay.
For what a head thought up, being told again with the next reply is enough:
a second telling costs a second reply and a wait.

## How people get on, a person as a file, and the clock set right

From the owner's notes of 31 December: numbers the code keeps, never the AI.

**Rl1. Three numbers a side.** 2027-01-01. Familiarity, trust and liking, 1 to
10, kept apart for each side of a pair. The player's own character has none:
how they feel is the player's to say.

**Rl2. A blind score, and steps by code.** 2027-01-01. A reader scores how a
scene went for each side and is told nothing of what the score is for. The code
makes it a step of one point at most, slower up than down. A score of 1 is a
betrayal, three points at once, and a grudge that stays until it is let go or
the person has the tag Forgiving.

**Rl6. Met again after a long time.** 2027-01-01. The owner's: how someone takes
it is based on who they are as a character, and only when that can't be told is
it a roll on six, as they show up: forgiven, still angry, nice to your face
while plotting, cold, wanting something first, or hurt. Tags tilt the roll. A
long time is thirty days of story time since they last met (picked here). An AI
that names a way has to copy the words on the page it rests on, or the dice
decide. It takes the place of a grudge that faded by itself for the tag
Forgiving, which tilts the roll now.

**Rl7. Nothing tells a plotter from a friend.** 2027-01-01. The narrator is told
the same words for someone who has forgiven and someone who only says so, so
neither the story nor a screen that shows a prompt gives it away. What they do
about it is a Knife. Someone who has a secret of that kind already is cold
instead: a second one would take the first away.

**Rl3. Only the steps are kept.** 2027-01-01. A number is worked out from where
the pair began and every step since, so undoing a scene takes its steps back,
and the line over time needs no record of its own. A pair begins from what ties
them and from scenes they already shared.

**Rl4. The narrator is never told a number.** 2027-01-01. It gets how this
person is with a stranger, someone familiar or someone close, and a line on the
last time they met.

**Rl5. Tags change the speed.** 2027-01-01. Seven of them do, each with a line
saying how, beside its name where it is picked. A tag the player made has none.

**Pf1. A person's file is a SillyTavern card.** 2027-01-01. With a part of
Cerberus's own in it, and a format number. It opens in both. Secrets go along,
and the form says so before the person is saved.

**Pf2. What stays behind.** 2027-01-01. The player's own notes, passing tags,
numbers with other people, and whatever a story did. A rule book sheet stays
too, for now.

**Ck6. The clock is set right by more or less time.** 2027-01-01. Never by a
date. Going back does not undo what the world did in between.

## Cerberus Core, the bug report, and a saved key that stays

**Cc1. Core is five pieces that already had switches.** 2027-01-01. Memory, the
clock and scene, links, how people get on, and made-up people: what is on from
the start and works behind a story. Their switches are the ones they had, so a
piece's own part of Settings and the Core page cannot disagree. What a player
turns on for themselves is not Core, and neither are the heads.

**Cc2. A warning that says what stops.** 2027-01-01. Before each piece and
before all of them. One switch turns all off and brings back those that were on.

**Cc3. Pulling the built-in pieces onto hooks comes later,** 2027-01-01, one at
a time. The switches and the report are what a player has a use for now.

**Bg1. A bug report is a list of what goes in.** 2027-01-01. Never everything
with parts taken out, so a setting added later is left out until somebody
decides. Nothing typed by a player is in it; an address is called "this PC", a
known service, or "an address of their own".

**Bg2. Changed files come from git.** 2027-01-01. Against the place where this
copy and the main version last agreed. A copy made by the installer has nothing
to compare with yet, and the report says so; a list of fingerprints can come
with the first release.

**Kg1. A saved key goes only to the service it was saved for.** 2027-01-01.
This was the rule for other devices (the phone) and now holds at the PC too, so
that nothing that runs in the page can send a key to an address of its own. The
same host and port is the same service, so "/v1" can still be added.

**Ex1. An extension runs in a closed-off frame.** 2027-01-01. The browser
treats it as a page from nowhere: no address of Cerberus answers it, it has no
way to the internet, to storage, or to the page round it, and it can't be sent
off to another site. What is left is messages to the page, and the page answers
only what its `cerberus.json` asked for.

**Ex2. What one may use is read before it is put in.** 2027-01-01. Three
things: read the story that is open, change a message before it is sent, ask an
AI. A newer version that asks for more says what is new. Nothing comes in or
changes by itself.

**Ex3. It never sees a key, and has a limit a day.** 2027-01-01. It hands over
words, Cerberus asks the AI that does the helpers' work, and the words of the
answer come back. Fifty cents a day to start with, the player's to change, and
at most 200 questions. Where a price isn't known, only the count stops it.

**Ex4. A player's private notes stay private from it.** 2027-01-01. So does
everything the story keeps sealed: it gets what stands on the player's screen.

**Ex5. Put in by an exact version.** 2027-01-01. The link is looked up once,
what is shown is what goes in, and a later change on GitHub changes nothing
here until the player looks for it. Finding some goes by the topic
`cerberus-extension`, and the list says that nobody has checked any.

**Ex6. One file of code and one style sheet.** 2027-01-01. Enough for a first
version, and small enough that somebody can read all of it.

**Ex7. Extensions belong to this PC, not to a world.** 2027-01-01. They are in
no backup of a world and never travel with one.

**Tr1. A mystery has its answer before its first clue.** 2027-01-01. The idea
notes ask for the truth file first, with one mystery in it. Who did it, why, what
they say instead and what settles it are written down before anything is shown,
so a clue can't point at a thing the story never decided. One at a time in a
story, and the whole of it is off until ticked in Settings.

**Tr2. It is built on what people already hide.** 2027-01-01. A mystery is a
hidden matter of one person in the world, with things to find. The code that
keeps a matter hidden, offers a find where it lies, and says when it is out was
there and is tested, so a mystery adds who made it up and nothing about how it
is kept. It belongs to one story: another story in the world is told nothing of it.

**Tr3. A plan is checked twice before it goes in.** 2027-01-01. First by code:
the person and the places exist, there are four clues, one comes by itself, one
settles it, and nothing promised is left undone. Then by a second request that
looks only for faults and says of each whether it breaks the plan or is small.
One that breaks it sends the plan back to be mended, three times at most. Told
only to find faults, a real AI turned down three plans out of three, which is why
each has a weight now.

**Tr4. The player sees the question, and what has been found.** 2027-01-01. The
answer is sealed: not on the page, not in the prompt log, not in a bug report.
The player may ask for it, and is asked once whether they mean it. Their
character still doesn't know.

**Tr5. What a head made up becomes true once it is shown.** 2027-01-01. With the
truth file on, the narrator is given the last of them in a short list, so an
invented thing isn't contradicted a few scenes on. Everything else the narrator
adds while a mystery is open is scenery, and may not pass for a clue.

**Tr6. No timeline yet.** 2027-01-01. The notes say to add one only if the truth
file helps. Whether it does is for real play to show.

## Sibyl, who makes things when asked

Asked for by the owner on 2026-12-30: an AI inside the app that can build
things in it. The name is the owner's, for now. How she works is my choice. So
far she makes, changes and deletes lorebooks and their entries, people and
places.

**Si1. She suggests, and the app does.** 2027-01-01. Her answer is a list of
changes from a fixed set. The app checks each and shows it as a card, and it
writes nothing before Keep. What is not in the set can't be asked for by any
wording, in a lorebook's text or anywhere else. What is left out is said, with
the reason.

**Si2. One form of answer for every AI.** 2027-01-01. JSON in plain text, as the
other helpers give it, and not tool calls: those differ between services, and
some local models have none. She may ask to look things up, four times at
most, before she answers.

**Si3. She sees what the player sees.** 2027-01-01. She reads through the door
the screens read through, so nothing sealed can reach her, or come out through
her. The player's private notes, and the note on a lorebook, are not sent.

**Si4. Undo is for everything kept in one go.** 2027-01-01. A whole copy from
before is saved with the world. A thing changed by hand since is never written
over without a question that shows both. The last 20 are remembered, and
starting a new talk ends them.

**Si5. Deleting stands apart.** 2027-01-01. It is a card of its own, and "Keep
all" never includes it.

**Si6. A card can go stale.** 2027-01-01. Keep says what the card was drawn
from. If that was changed meanwhile, nothing is kept and the card is drawn
again.

**Si7. She never acts by herself.** 2027-01-01. No request is made until the
player writes to her, so there is no switch to turn her off. She is the
narrator's AI unless another is chosen, and counted in "Spent so far".

**Si8. A person, by their written lines only.** 2027-01-01. Name, looks, talk,
wants and the rest of what the form asks. Private notes, picture, colour,
phases, what they hide and their rule book sheet are not among her lines, so
she can't write over them, and Undo leaves them alone. Writing phases by hand
would take the place of a sealed set.

**Si9. No second of anyone.** 2027-01-01. A new person or place with a name the
world has is refused. One with a near name ("Mara", "Mara Venn") is shown with
a line that says so, because two people can share a name.

**Si10. Undo deletes, and never wipes, someone she made.** 2027-01-01. A story
may have met them since. They go where the People page puts the deleted. Who is
played in a story stays. Keeping the card again brings the same one back.

**Si11. She can read the end of a story.** 2027-01-01. The last 24,000 letters
of one the player can open, when she asks for it, so that someone from it can
be written down as they were shown.

**Si12. Settings go by a list of their own.** 2027-01-01. Sibyl can change only
the settings named in `src/server/sibyl/settings.ts`, each to a value its page
offers. A new setting is out of her reach until it has a line there. Left out on
purpose: AI connections and keys, which AI or model does a job, the phone link,
updates, backups, the wording of prompts, an AI's own switches, pictures, and
search by meaning, which fetches files.

**Si13. A setting is a card like any other.** 2027-01-01. It shows what is set
now and what it would be, whether that holds for every world or this one, and
what it costs or spoils where it does. Undo puts it back, and asks first when it
was changed by hand since. Most settings are kept outside the world, so they go
in last, and are put back if anything in the same lot fails.

**Si14. What she can't change she shows the way to.** 2027-01-01. Under her
answer stands a link to that part of Settings. Bigger letters are the plainest
case: Comfort is kept on each device by itself, so the PC can't set it.

**Si15. She stands on the box you write in, small.** 2027-01-01. A pixel
figure, 118 by 84, at the end of the line that asks, drawn dot for dot and never
enlarged. She breathes and blinks while she waits, and her orb flares while she
works, which the words beside Stop say too: the figure is only to look at, and
a screen reader passes it by. With less motion asked for she stands still. The
sheet is one file, `src/web/sibyl/figure.webp`, made with Pixel Lab.

## One Settings, and the Atlas

**At1. One Settings, in two halves.** 2027-01-01. The owner: "it's so difficult
to understand what the fuck is going on in these settings. So get it cleaned
up. Make it easy to read." Settings was a different menu inside a story than
outside one. It is one page at one address (`#/settings`), and an address that
was a story's leads there. Its column is two halves, This world and Every
world, of a few groups with a line on each; a group opens its parts when
pressed. Parts keep their ids, so links, the search and Sibyl still find them.

**At2. Each world has settings of its own.** The owner asked for it, with a
clear line between a world's and the app's, and an easy way to copy them. A
world keeps only what was set in it (`db/ownsettings.ts`, in the world's own
file, so a backup has it); everything else falls through to what Cerberus was
set to before. So nobody's world changed when this came in. Which AI a world
uses is kept by connection, and where that connection is gone, or the world
has come from another PC, the job goes back to Cerberus's own AI. The look,
comfort, voices, pictures, presets, connections and this PC hold everywhere.
The page says beside each request which world it is showing
(`x-cerberus-world`); what a request sets going goes by its world
(`atworld.ts`), so two worlds played at once never mix.

**At3. The Atlas.** The owner: "All the things should have a place. Everything
should have a place in the atlas. And it should be easily found and utilized
by a player." Every page about a world is a chapter, in four groups, listed
once (`src/web/atlas/chapters.ts`). From a story they open over it, at the
story's own address, and the story stays as it was behind them.

**At4. What the Atlas's search holds back.** It asks for nothing but what the
chapters are given, so what is sealed is not in it. It also leaves out what a
chapter shows only to whoever opens it: what is really so behind a rumour, the
steps of a plot still to come, Knives, and what a person wants.

**At5. Where things went.** Picks. The two heads are a part of Settings, with
their sliders and what they have been doing in the story Settings was opened
from. Sibyl has a word of her own after the Atlas, since she is someone to ask
and not a place where a thing is kept. The last reply, everything sent and time
and cost are three leaves of one prompt inspector. "Material to start from" is called "Fill in this world"
and is the last chapter of the Atlas.

## Names a player would guess

**Nm1. One name for a page, and a name people know.** 2027-01-02. The owner: "I
also need each category, each part of the settings menu to have a name that
makes sense. That other people will recognize, as, oh, that's the place where
all the maps are." Several pages had a name nobody would look for, and a few
had two: a switch in Settings under one name and its page in the Atlas under
another. Each now has one name, and the Atlas, the list at the left, the
page's own heading, Settings, the guide, Sibyl and the app's own messages all
use it.

| It was | It is |
| --- | --- |
| People | Characters |
| The web | Relationships |
| Who has what | Inventory |
| Their days, and in Settings "Days of their own" | Schedules |
| The world now, and in Settings "The tracker" | Scene tracker |
| Owed and promised | Quests |
| What has happened | History |
| Word of you | Reputation |
| A mystery | Mystery |
| What people are saying | Rumours |
| Fill in this world, and in Settings "Fill in a world" | World builder |

The Atlas's first group is "Characters and places". Rumours is the owner's
own word, spelt the British way as the app spells everything, and History is
one the owner said yes to. The other names are picks. This is the first
of five steps of one plan for Settings and the Atlas; the pages that a later
step moves or takes away keep the name they have until then.

**Nm2. Nothing moved, and the old names still find it.** Only words changed.
Every page keeps its address and every part of Settings its id, so a
bookmark, a link, a card of Sibyl's and every saved setting lead where they
led before. The old names are kept as words the search knows (`also` in
`src/web/atlas/chapters.ts`, `ALSO_CALLED` in `src/web/screens/settingsOrder.ts`),
so typing "the web" finds Relationships. The heading of a renamed page is read
from the Atlas's own list (`chapterWord`), so such a page cannot be called one
thing in the list and another at its top.

**Nm3. What kept its name.** Picks. "A person" and "people" stay in running
text: Characters is the name of the page, and "your character" still means
the one you play. The parts of what the narrator is sent keep their labels
("Word of you", "At this hour"): they say what the narrator is told, they are
not pages, and a saved story knows its parts by them. No prompt the narrator
reads was changed. Sibyl's rules name one page by its new name, so that she
sends a player to a page that exists.

## Settings as one list and one page

**Sg1. One list of thirteen sections, one page beside it.** 2027-01-02. The
owner, of Settings as it was: "Just throw the current format out like the
whole left panel into another left panel, thing. Just make it look good.",
and then "if keeping the current menu is the best way, then do it. But I want
whatever is best". The layout is a pick. Settings had three columns: the
app's words, groups that opened into parts, and the part. It is now two: a
list of sections where the app's words stand, and the section's page. Seven
sections are a world's own (AI, Writing, Memory, Evil and Chaos, Extras,
Rules, Advanced) and six hold for every world (Appearance, Voice, Pictures,
Phone link, Extensions, Backups and updates). The list also has the way back
to where Settings was opened from, the search, and the world whose settings
are shown. On a narrow screen the list is a page of its own.

**Sg2. A section is rows.** A row is a name, one plain line and what is set,
at the right. "More" opens the long text, so nothing that was said is lost
and nothing has to be read to find a switch. A part that is more than a
switch (the connections, the presets, a theme) is a block under its name on
the same page. Every row and block is a part with an address of its own
(`#/settings/tracker`), which opens its section at that row. A section has
one too (`#/settings/memory`). The order is one file,
`src/web/screens/settingsOrder.ts`.

**Sg3. One table says which AI does which job.** Seven parts each had a form
for the same three things. They are one table under AI, "Who does what":
Narrator, Memory, Scene tracker, Evil, Chaos, Suggestions and Sibyl the
helper, each with its AI, model and effort. The switch that turns a job on
stays with what the job is for: Memory's under Memory, a head's under Evil
and Chaos. A job that is switched off says so in the table, with the way to
its switch.

**Sg4. Relationships and Inventory are two switches.** 2027-01-02. The owner,
of one switch for both: "why are relationships and inventory the same the
should be seperate". Each now works with the other off. They are still read
in one request after a reply, so both together cost what one does, and no AI
is sent a word it was not sent before: a switch that is off leaves its half
of the answer unused and its part of what the narrator is told unsaid. A
death and a new place are kept either way. Cerberus Core's piece for them
turns both.

**Sg5. What merged, and what was only said twice.** Picks. How hard the
narrator thinks was set in two places, and is now the narrator's Effort in
the table. "Whether it thinks" and "Send this to another AI" were copies of
two of Model settings' own, and are there only. How long a reply may be, in
tokens, stays in Model settings as the hard stop, and says that the length in
words is under Writing. The two switches against habits in the writing are
two rows of Writing. Fine-tuning Evil and Chaos is behind three plain choices
for each, Rarely, Sometimes and Often, where Sometimes is what Cerberus
starts with; the numbers are still there, under Fine-tune.

**Sg6. Three things moved into Settings.** Picks. How a world is played by
the rule book, and the switches that go with it, were on the world's Rule
book page and are the section Rules. A world's preset was picked on About
this world and is a row of Writing, above the list of presets. The Phone
link page and the part of Settings about other devices said half each: they
are one page, the section Phone link, and the word in the app's list leads
to it. Old addresses lead on: `#/phone`, and the parts that are now lines of
the table or rows (`narrator`, `sibyl`, `fresh`).

**Sg7. What waits for a later step.** Eleven settings the plan could not
justify are still here, as they were, until the owner has said what goes:
Cerberus Core, Both awake, the second story the app plays, World builder,
Branches, Recap, Show how it came to be so, the cut of a first question,
Search by meaning's choice of model, Another branch, and What is running.

## A character's page in two rows

**Cp1. Two rows of tabs: who they are, and in the story.** 2027-01-02. The
owner, going through the plan aloud, said yes to each of these: everyone
gets an inventory tab, what is owed and promised goes "on the character
sheet", what you have heard is kept in "a hidden spot of the character",
memory is split by character, and Knives go "on character cards". A
character's page had one row of tabs, all of them things you write. It now
has two rows, each under its name. "Who they are" is Identity, Appearance,
Dialogue, Description, Voice, Attributes and "Secrets and Knives", saved
with Save as before. "In the story" is Tags, Inventory, Quests,
Relationships, Memory and Reputation, and everything there saves as it is
changed. That the page stays a page over the list of characters, and is not
a place of its own, is a pick: Back already closes it, and nothing typed is
lost by looking at another tab.

**Cp2. A tab is the same list its old page holds.** A pick. Inventory is
the world's Inventory with only what this character has, under Wearing,
Carrying and Owns, and in a world played by the rule book what the book
counts on them. Quests is the story's Quests that name them, or all of them
on the character you play. Memory is the world's Memory about them, with two
folds at its foot: "What they told you", where the Read button is, and "What
they know". Reputation is there only on a character who is played, with
Reputation switched on. So a thing is mended in one place whichever way it
was reached, and nothing is kept twice. The old pages stay until the Atlas
is redone.

**Cp3. Tags on the page.** 2027-01-02. The owner: "We also need to add tags
to character sheets and make a tags menu item where you can edit them". The
Tags tab shows what a character is under now, with the same words to press
as Who is here, and gives another. It reads tags through the same door as
the rest of the screen, which hands over only tags that are not sealed from
the player: a sealed tag is neither shown nor counted. The page where the
tags themselves are edited comes with the Atlas.

**Cp4. A number says how much a tab holds.** A pick. Tags, Inventory,
Quests and Memory carry a count, and a tab with nothing says 0, so an empty
tab is known to be empty without opening it. The counts are read from the
lists the tabs show.

**Cp5. This story, or every story.** A pick. Opened from inside a story,
the tabs speak of that story, and the scene tracker's lines about the
character are under their name. Opened from the world, they speak of every
story, each part under its story's name.

**Cp6. A character has an address.** `#/world/<world>/people/<number>`
opens their page and `…/<number>/memory` opens it at a tab; `told` opens
Memory with what they told you unfolded. A name in Who is here leads there.
The address is left as it is when the page is closed, so Back closes the
page and a second Back leaves.

**Cp7. On a narrow screen the tabs are a list.** A pick. Thirteen tabs do
not fit a phone. There the two rows are a list, each part with a line of
what is in it and its count. A part opens in the list's place, with the way
back above it, and Back leads to the list before it leaves the page. A part
of the story has the screen to itself. Someone new has no list: their form
is open.

## The Atlas in three groups

**Ag1. Three groups, each page said once.** 2027-01-02. The owner asked for
"each category, each part of the settings menu to have a name that makes
sense. That other people will recognize, as, oh, that's the place where all
the maps are." The Atlas had four groups and twenty-two pages. It has three
groups: "Characters and places" (Characters, Places, Maps, Relationships,
Tags, Schedules), "What is happening" (Scene tracker, History, Rumours,
Plots, Big changes, Revenge, Memory, Mystery) and "Lore and rules"
(Lorebooks, Random events, Homebrew, About this world, World builder).
Schedules, Mystery and the World builder are there only once switched on,
and Homebrew only in a world played by the rule book. The grouping and the
order are picks.

**Ag2. Inside a page of the Atlas the list is the Atlas's own.** The owner:
"Just throw the current format out like the whole left panel into another
left panel, thing. Just make it look good." and "if keeping the current menu
is the best way, then do it. But I want whatever is best". A pick: the
Atlas's front page names its pages once, each with a line, and the list at
the left there is short (Stories, Atlas, Sibyl, Settings, Guide). Inside one
of its pages the list becomes the Atlas's pages under their group names,
with "Atlas" on top as the way back. Before, the pages were said twice on
the front page, in the list and on the page. Sibyl stays in both lists,
because she stands beside whatever page is open.

**Ag3. What is about one character left the Atlas.** The owner said yes to
each: "Who has what" goes and everyone gets an inventory tab; what is owed
and promised goes "on the character sheet"; "What you have heard" is kept
in "a hidden spot of the character"; Knives go "on character cards". Those
tabs were built with the character's page (Cp1 to Cp7). The Atlas's pages
Inventory, Quests, What you have heard, Reputation, At this hour and Knives
and chance are gone, and their addresses lead on: Inventory to Characters,
Quests, What you have heard and Reputation to the page of whoever is played
at that tab, At this hour to Schedules, Knives and chance to Random events.
A pick: the page of the character you play has a fold "What they have been
told" with everything they were told by anyone, since the old page was
theirs. In a story, "Your character" among its other pages opens that page,
and says how many quests are open.

**Ag4. Random events, Maps and Homebrew.** The owner asked that chance
cards get "an easy spot and a name that explains them". The chance cards
are the page "Random events". The Rule book page held three unlike things:
how the world is played went to Settings (Sg1 to Sg7), the maps a fight can
be on are the page "Maps", and a world's own species, subclasses,
backgrounds, feats and spells are the page "Homebrew", at the address the
Rule book page had. That a card is still called a chance card on its own
page and by the heads is a pick: only the page was renamed.

**Ag5. A Tags page where the tags themselves are changed.** 2027-01-02. The
owner: "We also need to add tags to character sheets and make a tags menu
item where you can edit them". Every world starts with the same set of
tags. On the Tags page a world can reword one, write its own, or take one
off the list, and put the starting set back. Picks: a world that changes
anything keeps its whole list; a starting tag keeps its name, because the
app does things by that name (Hurt ends when healed, the note-taker gives
the tags of the body by name); a tag somebody already has keeps the words
it was given with; a tag taken off the list is no longer given by the
note-taker either. No AI is sent anything new: a reworded tag reaches the
narrator exactly as a tag written by hand always has.

**Ag6. The Tags page never shows a sealed tag.** "Who has one now" reads
tags through the same door as every other screen, which leaves out what was
sealed when it was given. A sealed tag is neither shown nor counted there,
and nothing says one exists.

**Ag7. Schedules and Memory.** Picks. "At this hour" is the top of the
Schedules page, for the story that is open or the one played last, and no
longer a page of its own. The Memory page is headed "Memory" and can show
the notes about no one in particular, under "About no one: the world".

## The eleven flagged settings

**Fl1. What was asked.** 2027-01-02. The plan for a coherent Settings went
through every setting and said why each is there. Eleven could not be
justified as they stood and were flagged for the owner, each with a
suggestion. The owner chose "Build it as planned", which the card spelt out
as handling the eleven "as the plan suggests". Fl2 to Fl9 are those
suggestions as built. Nothing that is saved is changed or removed by any of
them, and no AI is sent anything it was not sent before.

**Fl2. Cerberus Core is gone as a page.** It showed five switches that each
already have a row of their own under Memory, plus one switch for all five.
Two places for one switch is what the plan set out to end. The address
`#/settings/core` leads to Memory. The bug report still says first whether
any of the five is off, under "What works behind every story". Given up: the
one switch for all five, and the question before one is turned off. "More"
on each row says what stops without it.

**Fl3. Each head has one switch, and there is none for both.** "Both awake"
did what the Evil and Chaos switches already do. The old switch is still
kept (`heads.tuning.on`), so a world whose heads were put to sleep with it
stays asleep: a head acts when the old switch and its own are both on, and
its row shows exactly that. Waking one head while both were asleep under
the old switch wakes only that one (the other is put to sleep by its own
switch first, so it does not come awake unasked). This is one function on
the server, used by Settings and by Sibyl alike.

**Fl4. The pretend player sits under Advanced.** "A second story the app
plays" is a test of the world more than a way to play, so it left Extras.

**Fl5. Always there, with no switch: the World builder, Branches, Recap and
the cut of an echoed first question.** Each asks no AI for anything by
itself (the World builder asks only when Suggest is pressed). Branches and
Recap were off to begin with and are now on in every world, which is the one
change somebody who never switched them on will see: "Other tellings" under
the line after an Undo, and a few lines on opening a story after six hours
away. The echo cut was on to begin with; a world that had switched it off
has it again. Their old addresses in Settings lead to the section they
stood in.

**Fl6. "How it came to be so" is a fold on the Scene tracker page.** It was
a switch in Settings for a list on another page. Now the page always ends
with the fold, shut, and the list is only fetched once it is opened, so a
long story costs nothing for a fold nobody opens.

**Fl7. Search by meaning: the app picks the small model.** The pick of
"Which model" is gone. Cerberus uses its usual one, and a PC that had
already been set to another keeps that one, so nothing is fetched or read
again. The row says which model it is, its size and its licence.

**Fl8. "Another branch" is folded under "For builders".** Somebody who only
plays never needs it. The fold stands open by itself when Cerberus follows
no branch, since picking one is then the way on.

**Fl9. "What is running" is a fold under Backups and updates.** Nothing in
it is set, so it is not a row among the settings. Its address still leads
to it and opens it.

## Assumed, not yet confirmed by the owner

- All code here is written fresh. Nothing is copied from SillyTavern or from
  the Dooms Enhancement Suite. No licence has been chosen, so all rights are
  reserved for now.
- "Cerberus" is a working title.
- Bringing a SillyTavern chat in as a story was built overnight on the
  coordinator's note, not on the owner's words. That an exchange is a turn
  (B2), that people come in with a name only (B4), the reading of quotation
  marks (B5), scenes of 30 exchanges under a stand-in account (B6), and that
  old lines are read for notes alone (B7) are picks made while building.
- "Word of you" was built overnight on the owner's words about research and
  things we might not need, not on a request for it. All of it is a pick: that
  it is worth having (Y1), the distances (Y2), no score (Y3), four people and
  four replies (Y8), what the button does (Y10), and what its test asks and
  has to reach (Y12).
- "Days of their own" was built overnight on the owner's words about research
  and things we might not need, not on a request for it. All of it is a pick:
  that it is worth having (D1), that a day is written once and not planned
  afresh (D2), which line counts when two meet (D3), how often the narrator is
  told (D5), and that nobody is put in a scene unasked (D10).
- Lorebooks were built overnight on one sentence from the owner, who asked
  not to be asked anything that night. Picked while building, and not yet
  seen by the owner: books live in each world's file and not in a library
  across worlds (L2); the three places an entry can be told, and no entry
  inside the story so far (L3); who knows an entry (L5); every entry may be
  found by meaning unless a world says otherwise (L6); the Lorebooks page
  hides the list of a world's pages to have the whole width (L10).
- The owner asked for one window with everything else running hidden. That it
  is Electron's window (W1), that closing it stops Cerberus except while other
  devices can play (W5), and that `start.bat` and the browser way stay beside
  it for now, are picks made while building. The owner has not seen it
  running.
- Nobody asked for a way back from Undo, for long stories to open at their
  newest part, or for the small mends P10 to P14. They were found by playing
  it every day and are picks made while building (P10 to P22): how many lines
  a long story opens with (a hundred), the words "Show earlier", "Show all"
  and "Put it back", that the start of a new scene cannot be put back, and
  that a way back to the newest words is offered at all (its place and form
  are the owner's: P25), and
  the whole of "Find in the story": that it lists the newest first, reads
  only what the screen shows, and never a private note; and that a
  half-written line follows you between devices, with the last device to
  write winning and nothing merged.
- Nobody asked for the telling you left (P23). It was picked from what
  players of other apps lean on every day, and every part of it is a pick
  made while building: that it stays inside one scene, that five are kept,
  the words "Other tellings" and "Go to it", and that it is off until
  switched on.
- Nobody asked for "Where you left off" (P24). That it is made only from what
  is already kept, with no AI request, that six hours is "away", and what it
  shows and in which order, are picks made while building. Off until switched
  on.
- The owner asked for deleting with a clear warning and a way back. That a
  deleted story leaves what the world learned from it in place (P6), that a
  deleted world waits until it is deleted for good and is never cleared by
  itself (P7) are picks made while building.
- Voices were asked for by the owner as "good to have later" and built
  before they had seen any of it. Reading to the end of one reply only and
  never reading a new reply by itself unless each is switched on, the word
  "Listen", the three kinds of voice service and the pretend one (V1, V6,
  V12) are picks made while building. So are the rules for reading by itself
  and reading on (V15 to V17): only the screen that asked, the limit and its
  five sizes, a reply read whole or not at all, and the page following the
  reading. Cerberus's own voice (V20 to V24) was not asked for by the owner
  at all: which model, that it is downloaded only by a button under its
  licence's list, that the Narrator is given it when the Narrator had no
  voice, the short pieces, and its own card are all picks made while
  building, and it has never been run with the real model.
- The owner asked for themes, ten of them. Which ten and how each looks (Th1),
  that one look is shared by every device playing from a PC (Th8), that a theme
  nobody could read is refused outright (Th4), and that a theme of your own may
  show pictures in colour (Th10) are picks made while building. The owner has
  seen none of the themes yet.
- A first launch, a guide and two more starter worlds were asked for while
  the owner was away. That the first launch is three steps in this order and
  can be skipped whole (F3), which two worlds and everything in them (F4, F5),
  that a starter's secrets are kept unless the box is unticked (F6), that
  Knives stay open with a second wording for the few that would give a secret
  away (F7), and the guide's chapters and where "Guide" sits (F8) are picks
  made while building. The owner has seen none of it.
- A look-over of every screen was asked for while the owner was away. The
  order of Settings and its five groups (O2), that every part stays open
  rather than folded (O3), the three groups of words under the line (O5), the
  name "Big changes" for the story page that was "The world" (O6), the groups
  of a story's and a world's pages (O7), and two warnings reworded in plain
  letters (O9) are picks made while looking. The owner has seen none of it.
- Comfort (letter size, room in the text, motion, finding your way without a
  mouse, what a screen reader is told) was built overnight as an extra, on the
  coordinator's note. That every choice starts off (Cf2), that it is kept by
  the device and not by the PC (Cf3), the steps of size and room (Cf4, Cf5),
  that no typeface for dyslexia is offered (Cf6), and everything about how a
  screen reader is helped (Cf9, Cf10) are picks made while building. The
  owner has seen none of it.
- The check before a first start was asked for by the coordinator while the
  owner was away. What it stops for, what it only asks about, and 2 GB as the
  room to have (Q1), that it installs nothing (Q2), and the README's way to
  update (Q4) are picks made while building.

## Not built yet, on purpose

- What someone has heard changing as it travels, a score for how people feel
  about the player's character, and word of anyone but the player's character
  (Y3).
- Days that change by themselves as a story or a plot moves, days that come
  with the ready-made worlds, opening hours for a place that is on nobody's
  day, and days by the month or the season (D2, D8).
- Anything that hands Cerberus to other people: a licence, a page to get it
  from, a signature on the installer (W9). Whether and how is the owner's to
  decide.
- A file of what the world remembers (people, notes, quests) beside the
  story's own file, and a choice of what goes into either (S2).
- Opening a kept starter world's secrets later (F6). The world is made again
  with its secrets shown instead.
- Sealing a starter world's Knives and chance cards (F7).
- Choosing who to play in a starter world from more than the one person
  written as its player. Anyone can still be added on its People page.
- What the tracker, the two heads and the pretend player use, on the Time and
  cost page (U4), and the same sums for a whole world.
- Things in the tracker (who holds what) and 0 to 100 bars (T1), a
  character's thoughts (T7), and a place's state changing by itself as time
  passes or as a plot moves (T17).
- Forgetting a story: taking what the world learned from a deleted story back
  out of its memory (P6).
- A look of its own for each device playing from one PC, and a look that
  follows the device's own light or dark setting (Th8).
- A change of theme reaching a device that is already open, before its page is
  next loaded (Th8).
- A theme that moves parts of the page about, puts a picture behind the story,
  or brings a typeface in its own file (Th2).
- The app window's two own pages ("Starting" and "Cerberus has been updated")
  in the chosen theme. They are black whatever is on.
- Importing or exporting characters. (A whole world can be saved and restored: C26.)
- For lorebooks: an entry placed inside the story so far (L3), outlets,
  automation IDs and filters by tag (kept, not acted on: L8), dragging
  entries into another order (they move one line at a time), a book put to
  use for several worlds at once (it is copied), and writing an entry from
  what a story established.
- Joining two notes that say the same thing in different words.
- Evil pressing the slow-burn Knife, or anything else that is sealed (C65).
- Knives and chance cards made by the app. Everything a head works from is
  written by hand or earned in play.
- Handing spent material out again later in the same story.
- A record of blind replay choices. The page tells the reader, and the reader
  tells whoever is tuning. The same goes for the blind pairs and the blind
  summaries.
- Making up a past for a far place when a story arrives there (C69).
- Planting test events in a story you play yourself. The shared world test
  checks what each narrator was sent, which is saved nowhere once something
  sealed is in it, so it can only check stories it played.
- More than one second story at a time in a world.
- A tunnel that keeps one address (a named Cloudflare tunnel on a domain of
  your own), and a second lock in front of the door (C88).
- Switching the phone link on from the app window's menu beside the clock.
  It is switched on its page.
- Fetching Cloudflare's tunnel program on a Mac, and looking at the
  signature Windows puts on programs (Ph5, Ph8).
- More than one player, each with a password of their own (C82).
- Starting Cerberus when Windows starts.
- Putting the shortcut on the desktop or in the Start menu for a copy run
  from the code (W13). It is left beside the code, to move or copy by hand.
  The installer makes its own.
- Fetching packages from inside the window (W13). It hands that one job to a
  console.
- Spell checking in the message box (W7).
- Moving the app's own parts of what the narrator is sent (the story, the
  cast, memory) from the preset's panel list (PP3). Only a preset's own
  panels move.
- An installed Cerberus that brings itself up to date, and a signed installer
  that Windows does not warn about (W9).
- Making or copying a voice from inside Cerberus. A voice is made on the
  service's own site and picked here.
- Reading aloud while a reply is still being written.
- A different voice for one person's moods.
- Cerberus's own voice in any language but English: its model reads no
  other. A second model for it (Kokoro has more voices) would first need a
  way to turn words into sounds that is not under the GPL.
- A choice between faster and better for Cerberus's own voice (the number of
  steps it takes). It is fixed at its makers' usual setting until it has
  been heard on a real PC.
